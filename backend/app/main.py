"""KoloCall FastAPI backend: voice pipeline + deterministic policy + realtime event hub."""

import asyncio
import json
import time
from typing import Literal, Optional

from fastapi import Depends, FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, ValidationError

from .config import settings
from .events import hub
from .models import CallSession, Invoice, InvoiceStatus
from .policy import validate_proposal
from .security import LAN_ORIGIN_REGEX, join_token, new_call_id, require_token, verify_join_token, warn_if_open
from .store import store
from .timeutil import due_date
from .supabase import supabase_enabled
from .voice import brain_negotiate, sniff_audio, stt_transcribe, tts_synthesize

warn_if_open()
app = FastAPI(title="KoloCall Backend", version="1.0.0", dependencies=[Depends(require_token)])
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.cors_origins.split(",") if o.strip()],
    allow_origin_regex=LAN_ORIGIN_REGEX,
    allow_methods=["GET", "POST"],
    allow_headers=["Authorization", "Content-Type"],
)

MAX_BLOCKED_TURNS = 3  # after this many rejected offers the agent hands over to the merchant
MAX_STALLED_TURNS = 8  # ...or after this many turns without any binding commitment
PAYMENT_LINK = "https://paystack.com/pay/kolocall-demo"  # simulated: no live Paystack in MVP scope


def _pub(inv: Invoice) -> dict:
    return inv.model_dump(mode="json")


async def _push_invoice(inv: Invoice) -> None:
    await hub.publish("invoice_update", {"invoice": _pub(inv), "kpis": store.kpis()})


# --------------------------------------------------------------------------- health / state
@app.get("/health")
async def health():
    return {
        "status": "ok",
        "service": "kolocall-backend",
        "stt": "groq/whisper-large-v3-turbo" if settings.groq_api_key else "typed-input only (no GROQ_API_KEY)",
        "brain": "groq/gpt-oss-120b" if settings.groq_api_key else "offline heuristic brain",
        "tts": "elevenlabs" if settings.elevenlabs_api_key else "browser speechSynthesis",
        "realtime": "supabase+websocket" if supabase_enabled() else "websocket",
    }


@app.get("/state")
async def state():
    return {"invoices": [_pub(i) for i in store.invoices.values()], "policy": store.policy, "kpis": store.kpis()}


@app.get("/invoices")
async def list_invoices():
    return [_pub(i) for i in store.invoices.values()]


@app.get("/invoices/{invoice_id}")
async def get_invoice(invoice_id: str):
    inv = store.invoices.get(invoice_id)
    if not inv:
        raise HTTPException(404, "Invoice not found")
    return _pub(inv)


@app.get("/policy")
async def get_policy():
    return store.policy


class PolicyUpdateRequest(BaseModel):
    min_deposit_pct: Optional[float] = Field(default=None, ge=0, le=100)
    max_extension_days: Optional[int] = Field(default=None, ge=0, le=60)


@app.post("/policy")
async def update_policy(req: PolicyUpdateRequest):
    if req.min_deposit_pct is not None:
        store.policy.min_deposit_pct = req.min_deposit_pct
    if req.max_extension_days is not None:
        store.policy.max_extension_days = req.max_extension_days
    await hub.publish("policy_update", store.policy.model_dump(mode="json"))
    return store.policy


# --------------------------------------------------------------------------- event socket
@app.websocket("/ws/events")
async def events_socket(ws: WebSocket):
    """Dashboard + /call subscribe here (Supabase Realtime mirrors the same events)."""
    await hub.connect(ws)
    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        hub.disconnect(ws)


@app.get("/calls/ringing")
async def ringing_call():
    """Lets /call pick up a ring it opened too late to hear on the socket."""
    for c in sorted(store.calls.values(), key=lambda c: c.created_at, reverse=True):
        if c.status == "RINGING":
            return _ring_payload(c)
    return None


def _ring_payload(c: CallSession) -> dict:
    inv = store.invoices[c.invoice_id]
    return {
        "call_id": c.id, "invoice_id": inv.id, "customer_name": inv.customer_name,
        "amount_ngn": inv.amount_ngn, "item_description": inv.item_description,
        "business_name": store.policy.business_name, "status": "RINGING",
        "join_token": join_token(c.id),  # never mirrored to Supabase (see EventHub)
    }


# --------------------------------------------------------------------------- call lifecycle
class ClientFrame(BaseModel):
    """Every text frame the phone may send; anything else is rejected by validation."""
    type: Literal["text", "level", "end"]
    text: str = Field(default="", max_length=600)
    v: float = Field(default=0.0, ge=0.0, le=1.0)
    who: Literal["customer", "agent"] = "customer"


class StartCallRequest(BaseModel):
    invoice_id: str


@app.post("/calls/start")
async def start_call(req: StartCallRequest):
    inv = store.invoices.get(req.invoice_id)
    if not inv:
        raise HTTPException(404, "Invoice not found")
    if inv.status != InvoiceStatus.OVERDUE:
        raise HTTPException(409, f"Invoice is {inv.status.value}; reset it to call again")
    if store.live_call():
        raise HTTPException(409, "Another call is already in progress")

    call = CallSession(id=new_call_id(), invoice_id=inv.id,
                       customer_name=inv.customer_name, status="RINGING",
                       policy_snapshot=store.policy.model_copy(deep=True))
    store.calls[call.id] = call
    store.history[call.id] = []
    inv.status = InvoiceStatus.RINGING
    await hub.publish("call_ringing", _ring_payload(call))
    await _push_invoice(inv)
    asyncio.create_task(_ring_timeout(call.id))
    return {"call_id": call.id, "invoice_id": inv.id, "customer_name": inv.customer_name, "status": "RINGING", "join_token": join_token(call.id)}


async def _ring_timeout(call_id: str, seconds: int = 45) -> None:
    await asyncio.sleep(seconds)
    call = store.calls.get(call_id)
    if call and call.status == "RINGING":
        await _finish(call, "MISSED")


async def _finish(call: CallSession, status: str) -> None:
    """Close a call that did not end in PROMISED/ESCALATED and return the invoice to OVERDUE."""
    inv = store.invoices[call.invoice_id]
    if call.status in ("PROMISED", "ESCALATED"):
        return
    call.status = status
    if inv.status in (InvoiceStatus.RINGING, InvoiceStatus.NEGOTIATING):
        inv.status = InvoiceStatus.OVERDUE
    event = {"DECLINED": "call_declined", "MISSED": "call_ended"}.get(status, "call_ended")
    await hub.publish(event, {"call_id": call.id, "invoice_id": inv.id, "status": status})
    await _push_invoice(inv)


@app.post("/calls/{call_id}/decline")
async def decline_call(call_id: str):
    call = store.calls.get(call_id)
    if not call:
        raise HTTPException(404, "Call not found")
    await _finish(call, "DECLINED")
    return {"status": call.status}


@app.get("/calls/{call_id}")
async def get_call(call_id: str):
    call = store.calls.get(call_id)
    if not call:
        raise HTTPException(404, "Call not found")
    return call


@app.post("/invoices/{invoice_id}/mark-paid")
async def mark_paid(invoice_id: str):
    """Simulated Paystack webhook: PROMISED -> PAID."""
    inv = store.invoices.get(invoice_id)
    if not inv:
        raise HTTPException(404, "Invoice not found")
    if inv.status != InvoiceStatus.PROMISED:
        raise HTTPException(409, "Only PROMISED invoices can be marked paid")
    inv.status = InvoiceStatus.PAID
    await hub.publish("payment_received", {"invoice_id": inv.id, "amount_ngn": inv.agreed_deposit_ngn})
    await _push_invoice(inv)
    return _pub(inv)


@app.post("/invoices/{invoice_id}/reset")
async def reset_invoice(invoice_id: str):
    if invoice_id not in store.invoices:
        raise HTTPException(404, "Invoice not found")
    if store.invoices[invoice_id].status in (InvoiceStatus.RINGING, InvoiceStatus.NEGOTIATING):
        raise HTTPException(409, "Invoice is in a live call")
    inv = store.reset_invoice(invoice_id)
    await _push_invoice(inv)
    return _pub(inv)


@app.post("/demo/reset")
async def demo_reset():
    if store.live_call():
        raise HTTPException(409, "A call is in progress; end it before resetting")
    store.reset()
    await hub.publish("workspace_reset", {"invoices": [_pub(i) for i in store.invoices.values()], "kpis": store.kpis()})
    return {"ok": True}


# --------------------------------------------------------------------------- call audio socket
async def _speak(ws: WebSocket, text: str, **extra) -> None:
    """Send agent text, then audio bytes if ElevenLabs produced any (else the client uses speechSynthesis)."""
    audio = await tts_synthesize(text)
    await ws.send_text(json.dumps({"type": "agent", "text": text, "speak": "audio" if audio else "browser", **extra}))
    if audio:
        await ws.send_bytes(audio)


def _greeting(inv: Invoice, policy) -> str:
    name = inv.customer_name.split()[-1] if inv.customer_name.lower().startswith("sister") else inv.customer_name.split()[0]
    return (
        f"Hello {name}, good day! This is KoloCall, an automated assistant calling for {policy.business_name}. "
        f"This call is transcribed so your payment plan can be recorded. "
        f"Abeg, your ₦{inv.amount_ngn:,.0f} invoice for {inv.item_description.lower()} is {inv.days_overdue} days overdue. "
        f"How much can you pay today, and when can you clear the balance?"
    )


@app.websocket("/ws/call/{call_id}")
async def call_websocket(ws: WebSocket, call_id: str):
    await ws.accept()
    session = store.calls.get(call_id)
    inv = store.invoices.get(session.invoice_id) if session else None
    if not verify_join_token(call_id, ws.query_params.get("jt")):
        await ws.close(code=4003, reason="Invalid join token")
        return
    if not session or not inv or session.status not in ("RINGING", "ACTIVE"):
        await ws.close(code=4004, reason="Unknown or finished call")
        return
    if call_id in store.sockets:  # exactly one live audio socket per call
        await ws.close(code=4009, reason="Call already connected")
        return
    store.sockets.add(call_id)

    session.status = "ACTIVE"
    inv.status = InvoiceStatus.NEGOTIATING
    history = store.history.setdefault(call_id, [])
    await hub.publish("call_active", {"call_id": call_id, "status": "ACTIVE", "invoice_id": inv.id})
    await _push_invoice(inv)

    policy = session.policy_snapshot or store.policy
    greeting = _greeting(inv, policy)
    history.append({"speaker": "agent", "text": greeting})
    await hub.publish("transcript", {"call_id": call_id, "turn": 0, "speaker": "agent", "text": greeting})
    await _speak(ws, greeting, final=False)

    turn, blocked, stalled = 0, 0, 0
    closed = False
    try:
        while True:
            msg = await ws.receive()
            if msg.get("type") == "websocket.disconnect":
                break
            if closed:
                continue  # deal already settled/escalated; ignore stray audio

            if msg.get("bytes") is not None:
                audio = msg["bytes"]
                if len(audio) > settings.max_audio_bytes or len(audio) < 200:
                    await ws.send_text(json.dumps({"type": "ignored"}))
                    continue
                t0 = time.perf_counter()
                await ws.send_text(json.dumps({"type": "thinking"}))
                await hub.publish("agent_state", {"call_id": call_id, "state": "transcribing"}, remote=False, keep=False)
                filename, mime = sniff_audio(audio)
                text = await stt_transcribe(audio, filename=filename, mime=mime)
                if text is None:
                    await ws.send_text(json.dumps({"type": "stt_unavailable"}))
                    continue
            elif msg.get("text") is not None:
                try:
                    frame = ClientFrame.model_validate_json(msg["text"][:2000])
                except ValidationError:
                    continue  # malformed frame: drop it, never crash the call
                if frame.type == "level":
                    await hub.publish("audio_level", {"call_id": call_id, "v": frame.v, "who": frame.who},
                                      remote=False, keep=False)
                    continue
                if frame.type == "end":
                    break
                text, t0 = frame.text.strip(), time.perf_counter()
            else:
                continue

            if len(text) < 2:
                await ws.send_text(json.dumps({"type": "ignored"}))
                continue

            turn += 1
            if turn > settings.max_turns_per_call:
                await ws.close(code=4008, reason="Turn limit reached")
                break
            text = text[:600]
            await hub.publish("transcript", {"call_id": call_id, "turn": turn, "speaker": "customer", "text": text})
            await ws.send_text(json.dumps({"type": "customer", "text": text}))

            proposal, _ = await brain_negotiate(
                transcript_customer=text, invoice=inv, policy=policy, conversation_history=history,
            )
            history.append({"speaker": "customer", "text": text})
            def _validate(force: Optional[str] = None):
                return validate_proposal(
                    turn_id=f"turn_{turn:02d}", transcript_customer=text, proposal=proposal,
                    invoice=inv, policy=policy, force_escalate=force,
                )

            audit = _validate()
            # Hand over to the merchant after repeated dead ends, but never override a valid deal.
            if not audit.is_commitment and audit.verdict != "ESCALATED":
                if blocked >= MAX_BLOCKED_TURNS:
                    audit = _validate(f"{MAX_BLOCKED_TURNS} out-of-policy offers in a row")
                elif stalled >= MAX_STALLED_TURNS - 1:
                    audit = _validate(f"no commitment after {MAX_STALLED_TURNS} turns")
            if audit.verdict == "BLOCKED":
                blocked += 1
            elif audit.is_commitment:
                blocked = 0
            if not audit.is_commitment:
                stalled += 1
            latency_ms = int((time.perf_counter() - t0) * 1000)

            trace = audit.model_dump(mode="json")
            trace.update(call_id=call_id, latency_ms=latency_ms,
                         policy={"min_deposit_pct": policy.min_deposit_pct,
                                 "max_extension_days": policy.max_extension_days})
            await hub.publish("policy_trace", trace)
            inv.sentiment = proposal.sentiment
            history.append({"speaker": "agent", "text": audit.agent_reply_text})
            await hub.publish("transcript", {"call_id": call_id, "turn": turn, "speaker": "agent",
                                             "text": audit.agent_reply_text, "verdict": audit.verdict})

            outcome = None
            if audit.verdict == "ESCALATED":
                outcome = "ESCALATED"
                inv.status, session.status = InvoiceStatus.ESCALATED, "ESCALATED"
            elif audit.is_commitment:
                outcome = "PROMISED"
                inv.status, session.status = InvoiceStatus.PROMISED, "PROMISED"
                inv.agreed_deposit_ngn = audit.extracted_terms.offered_amount_ngn
                inv.promised_balance_date, inv.promised_balance_iso = _due_label(audit.extracted_terms)

            await _speak(ws, audit.agent_reply_text, verdict=audit.verdict, final=outcome is not None,
                         outcome=outcome, latency_ms=latency_ms)
            if outcome:
                closed = True
                await hub.publish("call_promised" if outcome == "PROMISED" else "call_escalated", {
                    "call_id": call_id, "status": outcome, "invoice_id": inv.id,
                    "agreed_deposit_ngn": inv.agreed_deposit_ngn, "promised_balance_date": inv.promised_balance_date,
                })
                await _push_invoice(inv)

    except WebSocketDisconnect:
        pass
    finally:
        store.sockets.discard(call_id)
        if session.status not in ("PROMISED", "ESCALATED"):
            await _finish(session, "COMPLETED")
        elif session.status in ("PROMISED", "ESCALATED"):
            await hub.publish("call_ended", {"call_id": call_id, "status": session.status, "invoice_id": inv.id})


def _due_label(terms) -> tuple[str, Optional[str]]:
    """(human label, ISO date in Africa/Lagos) for the balance due date."""
    if terms.offered_amount_ngn is not None and terms.promised_days is None and not terms.promised_date:
        return "Paid in full", None
    if terms.promised_days is not None:
        d = due_date(terms.promised_days)
        short = d.strftime("%a %d %b")
        label = f"{terms.promised_date} ({short})" if terms.promised_date and not terms.promised_date.startswith("in ") else short
        return label, d.date().isoformat()
    return terms.promised_date or "TBC", None


# --------------------------------------------------------------------------- FR-5 WhatsApp settlement
class WhatsAppSettlementRequest(BaseModel):
    call_id: Optional[str] = None
    invoice_id: Optional[str] = None


@app.post("/settlement/whatsapp")
async def whatsapp_settlement(req: WhatsAppSettlementRequest):
    inv: Optional[Invoice] = None
    if req.call_id and req.call_id in store.calls:
        inv = store.invoices.get(store.calls[req.call_id].invoice_id)
    elif req.invoice_id:
        inv = store.invoices.get(req.invoice_id)
    if not inv:
        raise HTTPException(404, "Call or invoice not found")
    if inv.status not in (InvoiceStatus.PROMISED, InvoiceStatus.PAID):
        raise HTTPException(409, "No payment commitment on this invoice")

    deposit = inv.agreed_deposit_ngn or inv.amount_ngn * store.policy.min_deposit_pct / 100
    balance = max(inv.amount_ngn - deposit, 0)
    due = inv.promised_balance_date or "—"
    link = f"{PAYMENT_LINK}/{inv.id}"
    first = inv.customer_name
    lines = [
        f"Hello {first}, thank you for speaking with KoloCall on behalf of {store.policy.business_name}. 🙏",
        "",
        "Here is what we agreed:",
        f"• Invoice: {inv.item_description} (₦{inv.amount_ngn:,.0f})",
        f"• Deposit today: ₦{deposit:,.0f}",
    ]
    if balance > 0:
        lines.append(f"• Balance: ₦{balance:,.0f} by {due}")
    lines += ["", f"Pay securely here: {link}", "", "Once paid, reply with your transfer reference. Thank you!"]
    return {
        "invoice_id": inv.id, "customer_name": inv.customer_name,
        "customer_phone": inv.customer_phone, "amount_ngn": inv.amount_ngn,
        "deposit_ngn": deposit, "balance_ngn": balance, "due_date": due,
        "payment_link": link, "message": "\n".join(lines), "status": inv.status.value,
    }
