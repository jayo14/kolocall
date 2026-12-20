"""KoloCall FastAPI backend: accounts, voice pipeline, deterministic policy, realtime event hub."""

from datetime import date, timedelta
import asyncio
import json
import logging
import time
from contextlib import asynccontextmanager
from typing import Literal, Optional

from fastapi import Depends, FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, ValidationError
from starlette.requests import HTTPConnection

from .accounts import (EMAIL_RE, hash_password, login_throttle, demo_throttle, make_token, new_merchant_id,
                       new_pair_code, new_demo_merchant, read_token, verify_password)
from .config import settings
from .events import hub
from .models import CallSession, Invoice, InvoiceStatus, LanguageRegister
from .policy import _address, min_deposit_floor, rephrase, remember_terms, validate_proposal
from .sms import build_sms
from .repo import choose_repo
from .security import LAN_ORIGIN_REGEX, join_token, new_call_id, verify_join_token
from .store import Workspace, new_invoice_id, sample_invoices, store
from .timeutil import due_date, now_lagos
from . import languages
from .demo_brain import extract_amounts, sounds_pidgin, says_yes, agrees
from .voice import brain_negotiate, is_intelligible, sniff_audio, stt_transcribe, tts_synthesize

logger = logging.getLogger("kolocall")


@asynccontextmanager
async def lifespan(_: FastAPI):
    if not store.repo_ready:
        store.repo, store.repo_ready = await choose_repo(), True
    logger.info("Storage: %s", store.repo.name)
    if settings.app_env == "production":
        if not settings.session_secret:
            logger.warning("APP_ENV=production but SESSION_SECRET is unset: sessions rely on a derived or random key")
        if not settings.call_secret:
            logger.warning("APP_ENV=production but CALL_SECRET is unset: call tokens will not survive a restart")
        if store.repo.name == "memory":
            logger.warning("APP_ENV=production but storage fell back to memory: data is lost on restart")
    yield


app = FastAPI(title="KoloCall Backend", version="2.0.0", lifespan=lifespan)
_cors_origins = list(dict.fromkeys([
    *(o.strip().rstrip("/") for o in settings.cors_origins.split(",") if o.strip()),
    "https://kolocall.vercel.app",
]))
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_origin_regex=LAN_ORIGIN_REGEX,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

MAX_BLOCKED_TURNS = 3  # after this many rejected offers the agent hands over to the merchant
MAX_STALLED_TURNS = 8  # ...or after this many turns without any binding commitment


def _pub(inv: Invoice) -> dict:
    return inv.model_dump(mode="json") | {"follow_up_due": _follow_up_due(inv)}


def _follow_up_due(inv: Invoice) -> bool:
    """A promise is late from the day after its date (Lagos time)."""
    return (inv.status == InvoiceStatus.PROMISED and bool(inv.promised_balance_iso)
            and inv.promised_balance_iso < now_lagos().date().isoformat())


async def _persist(wk: Workspace, inv: Invoice) -> None:
    try:
        await store.repo.upsert_invoice(wk.mid, _pub(inv))
    except Exception as exc:  # a storage blip must never break a live call
        logger.warning("Could not persist invoice %s: %s", inv.id, exc)


async def _push_invoice(wk: Workspace, inv: Invoice) -> None:
    await _persist(wk, inv)
    await hub.publish(wk.mid, "invoice_update", {"invoice": _pub(inv), "kpis": wk.kpis()})


def _bearer(conn: HTTPConnection) -> Optional[str]:
    if conn.scope["type"] == "websocket":
        return conn.query_params.get("token")
    auth = conn.headers.get("authorization", "")
    return auth[7:] if auth.lower().startswith("bearer ") else None


async def current_ws(conn: HTTPConnection) -> Workspace:
    """Dependency: the signed-in merchant's workspace, or 401."""
    mid = read_token(_bearer(conn))
    wk = await store.get(mid) if mid else None
    if not wk:
        raise HTTPException(401, "Please sign in")
    return wk


def _owner(m: dict) -> dict:
    return {"id": m["id"], "email": m["email"], "business_name": m["business_name"], "pair_code": m["pair_code"]}


# --------------------------------------------------------------------------- accounts
class SignupRequest(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(min_length=8, max_length=128)
    business_name: str = Field(min_length=2, max_length=80)
    min_deposit_pct: float = Field(default=50.0, ge=0, le=100)
    max_extension_days: int = Field(default=5, ge=0, le=60)


class LoginRequest(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=128)


@app.post("/auth/signup")
async def signup(req: SignupRequest):
    email = req.email.strip().lower()
    if not EMAIL_RE.match(email):
        raise HTTPException(422, "Enter a valid email address")
    if await store.repo.get_merchant_by_email(email):
        raise HTTPException(409, "An account with this email already exists. Log in instead.")
    rec = {
        "id": new_merchant_id(), "email": email, "password_hash": hash_password(req.password),
        "business_name": req.business_name.strip(), "min_deposit_pct": req.min_deposit_pct,
        "max_extension_days": req.max_extension_days, "pair_code": new_pair_code(),
    }
    m = await store.repo.create_merchant(rec)
    await store.load(m)
    return {"token": make_token(m["id"]), "merchant": _owner(m)}


@app.post("/auth/login")
async def login(req: LoginRequest, request: Request):
    email = req.email.strip().lower()
    key = f"{email}|{request.client.host if request.client else ''}"
    if login_throttle.blocked(key):
        raise HTTPException(429, "Too many attempts. Try again in a few minutes.")
    m = await store.repo.get_merchant_by_email(email)
    if not m or not verify_password(req.password, m["password_hash"]):
        login_throttle.fail(key)
        raise HTTPException(401, "Wrong email or password")
    login_throttle.clear(key)
    return {"token": make_token(m["id"]), "merchant": _owner(m)}


@app.post("/auth/demo")
async def demo(request: Request):
    """Zero-friction judge/demo sandbox: creates an isolated demo workspace with seeded invoices."""
    client_ip = request.client.host if request.client else "unknown"
    if demo_throttle.blocked(client_ip):
        raise HTTPException(429, "Demo limit reached. Try again in a few minutes.")
    demo_throttle.fail(client_ip)

    rec = new_demo_merchant()
    m = await store.repo.create_merchant(rec)

    # Seed the same 4 sample invoices a real merchant would load (before loading workspace cache).
    for inv in sample_invoices():
        await store.repo.upsert_invoice(m["id"], {
            "id": inv.id,
            "customer_name": inv.customer_name,
            "customer_phone": inv.customer_phone,
            "item_description": inv.item_description,
            "amount_ngn": inv.amount_ngn,
            "days_overdue": inv.days_overdue,
            "status": inv.status.value,
            "agreed_deposit_ngn": inv.agreed_deposit_ngn,
            "promised_balance_date": inv.promised_balance_date,
            "promised_balance_iso": inv.promised_balance_iso,
            "sentiment": inv.sentiment.value if inv.sentiment else None,
        })

    await store.load(m)

    return {
        "token": make_token(m["id"]),
        "merchant": _owner(m),
        "pair_code": m["pair_code"],
        "invoices_seeded": 4,
    }


@app.get("/auth/me")
async def me(wk: Workspace = Depends(current_ws)):
    m = await store.repo.get_merchant(wk.mid)
    return _owner(m)


# --------------------------------------------------------------------------- health / state
@app.api_route("/", methods=["GET", "HEAD"])
async def root():
    return {"status": "ok", "service": "kolocall-backend"}


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "service": "kolocall-backend",
        "storage": store.repo.name,
        "stt": "elevenlabs/scribe_v3" if settings.elevenlabs_api_key else "groq/whisper-large-v3" if settings.groq_api_key else "typed-input only (no GROQ_API_KEY)",
        "brain": "groq/gpt-oss-120b" if settings.groq_api_key else "offline heuristic brain",
        "tts": "elevenlabs" if settings.elevenlabs_api_key else "browser speechSynthesis",
        "realtime": "supabase+websocket" if settings.supabase_url and settings.supabase_service_role_key else "websocket",
    }


@app.get("/state")
async def state(wk: Workspace = Depends(current_ws)):
    return {"invoices": [_pub(i) for i in wk.invoices.values()], "policy": wk.policy,
            "kpis": wk.kpis(), "pair_code": wk.pair_code}


@app.get("/invoices")
async def list_invoices(wk: Workspace = Depends(current_ws)):
    return [_pub(i) for i in wk.invoices.values()]


@app.get("/invoices/{invoice_id}")
async def get_invoice(invoice_id: str, wk: Workspace = Depends(current_ws)):
    inv = wk.invoices.get(invoice_id)
    if not inv:
        raise HTTPException(404, "Invoice not found")
    return _pub(inv)


class InvoiceCreate(BaseModel):
    customer_name: str = Field(min_length=1, max_length=80)
    customer_phone: str = Field(min_length=7, max_length=20)
    item_description: str = Field(min_length=2, max_length=140)
    amount_ngn: float = Field(gt=0, le=1_000_000_000)
    days_overdue: int = Field(default=0, ge=0, le=3650)


@app.post("/invoices", status_code=201)
async def create_invoice(req: InvoiceCreate, wk: Workspace = Depends(current_ws)):
    digits = "".join(c for c in req.customer_phone if c.isdigit())
    if len(digits) < 10:
        raise HTTPException(422, "Enter a valid phone number")
    inv = Invoice(id=new_invoice_id(), customer_name=req.customer_name.strip(), customer_phone=req.customer_phone.strip(),
                  item_description=req.item_description.strip(), amount_ngn=round(req.amount_ngn, 2), days_overdue=req.days_overdue)
    wk.invoices[inv.id] = inv
    await _push_invoice(wk, inv)
    return _pub(inv)


@app.post("/invoices/sample")
async def load_sample(wk: Workspace = Depends(current_ws)):
    """Starter invoices so a new merchant can try a call straight away."""
    added = sample_invoices()
    for inv in added:
        wk.invoices[inv.id] = inv
        await _push_invoice(wk, inv)
    return [_pub(i) for i in added]


@app.delete("/invoices/{invoice_id}")
async def delete_invoice(invoice_id: str, wk: Workspace = Depends(current_ws)):
    inv = wk.invoices.get(invoice_id)
    if not inv:
        raise HTTPException(404, "Invoice not found")
    if inv.status in (InvoiceStatus.RINGING, InvoiceStatus.NEGOTIATING):
        raise HTTPException(409, "Invoice is in a live call")
    del wk.invoices[invoice_id]
    try:
        await store.repo.delete_invoice(wk.mid, invoice_id)
    except Exception as exc:
        logger.warning("Could not delete invoice %s: %s", invoice_id, exc)
    await hub.publish(wk.mid, "invoice_removed", {"invoice_id": invoice_id, "kpis": wk.kpis()})
    return {"ok": True}


@app.get("/policy")
async def get_policy(wk: Workspace = Depends(current_ws)):
    return wk.policy


class PolicyUpdateRequest(BaseModel):
    business_name: Optional[str] = Field(default=None, min_length=2, max_length=80)
    min_deposit_pct: Optional[float] = Field(default=None, ge=0, le=100)
    max_extension_days: Optional[int] = Field(default=None, ge=0, le=60)


@app.post("/policy")
async def update_policy(req: PolicyUpdateRequest, wk: Workspace = Depends(current_ws)):
    patch = req.model_dump(exclude_none=True)
    for k, v in patch.items():
        setattr(wk.policy, k, v.strip() if isinstance(v, str) else v)
    if patch:
        try:
            await store.repo.update_merchant(wk.mid, patch)
        except Exception as exc:
            logger.warning("Could not persist policy: %s", exc)
    await hub.publish(wk.mid, "policy_update", wk.policy.model_dump(mode="json"))
    return wk.policy


# --------------------------------------------------------------------------- event socket
@app.websocket("/ws/events")
async def events_socket(ws: WebSocket):
    """Dashboard (?token=) and the customer phone (?pair=) subscribe here, scoped to one merchant."""
    mid = read_token(ws.query_params.get("token"))
    wk = await store.get(mid) if mid else await store.by_pair(ws.query_params.get("pair", ""))
    if not wk:
        await ws.accept()
        await ws.close(code=4401, reason="Sign in or pair first")
        return
    await hub.connect(ws, wk.mid)
    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        hub.disconnect(ws, wk.mid)


@app.get("/calls/ringing")
async def ringing_call(pair: str = ""):
    """Lets the customer phone pick up a ring it opened too late to hear on the socket."""
    wk = await store.by_pair(pair)
    if not wk:
        raise HTTPException(404, "Unknown pairing code")
    for c in sorted(wk.calls.values(), key=lambda c: c.created_at, reverse=True):
        if c.status == "RINGING":
            return _ring_payload(wk, c)
    return None


def _ring_payload(wk: Workspace, c: CallSession) -> dict:
    inv = wk.invoices[c.invoice_id]
    return {
        "call_id": c.id, "invoice_id": inv.id, "customer_name": inv.customer_name,
        "amount_ngn": inv.amount_ngn, "item_description": inv.item_description,
        "business_name": wk.policy.business_name, "status": "RINGING",
        "join_token": join_token(c.id),  # never mirrored to Supabase (see EventHub)
    }


# --------------------------------------------------------------------------- call lifecycle
class ClientFrame(BaseModel):
    """Every text frame the phone may send; anything else is rejected by validation."""
    type: Literal["text", "level", "end", "language"]
    lang: Literal["en", "pcm", "yo", "ha", "ig"] = "en"
    text: str = Field(default="", max_length=600)
    v: float = Field(default=0.0, ge=0.0, le=1.0)
    who: Literal["customer", "agent"] = "customer"


class StartCallRequest(BaseModel):
    invoice_id: str


@app.post("/calls/start")
async def start_call(req: StartCallRequest, wk: Workspace = Depends(current_ws)):
    inv = wk.invoices.get(req.invoice_id)
    if not inv:
        raise HTTPException(404, "Invoice not found")
    if inv.status != InvoiceStatus.OVERDUE:
        raise HTTPException(409, f"Invoice is {inv.status.value}; reset it to call again")
    if wk.live_call():
        raise HTTPException(409, "Another call is already in progress")

    call = CallSession(id=new_call_id(), invoice_id=inv.id,
                       customer_name=inv.customer_name, status="RINGING",
                       policy_snapshot=wk.policy.model_copy(deep=True))
    wk.calls[call.id] = call
    wk.history[call.id] = []
    _greeting_audio[call.id] = asyncio.create_task(_voice(_greeting(inv, call.policy_snapshot)))
    inv.status = InvoiceStatus.RINGING
    await hub.publish(wk.mid, "call_ringing", _ring_payload(wk, call))
    await _push_invoice(wk, inv)
    asyncio.create_task(_ring_timeout(wk, call.id))
    return {"call_id": call.id, "invoice_id": inv.id, "customer_name": inv.customer_name, "status": "RINGING", "join_token": join_token(call.id)}


async def _ring_timeout(wk: Workspace, call_id: str, seconds: int = 45) -> None:
    await asyncio.sleep(seconds)
    call = wk.calls.get(call_id)
    if call and call.status == "RINGING":
        await _finish(wk, call, "MISSED")


async def _finish(wk: Workspace, call: CallSession, status: str) -> None:
    """Close a call that did not end in PROMISED/ESCALATED and return the invoice to OVERDUE."""
    inv = wk.invoices[call.invoice_id]
    if call.status in ("PROMISED", "ESCALATED"):
        return
    call.status = status
    _greeting_audio.pop(call.id, None)
    if inv.status in (InvoiceStatus.RINGING, InvoiceStatus.NEGOTIATING):
        inv.status = InvoiceStatus.OVERDUE
    event = {"DECLINED": "call_declined", "MISSED": "call_ended"}.get(status, "call_ended")
    await hub.publish(wk.mid, event, {"call_id": call.id, "invoice_id": inv.id, "status": status})
    await _push_invoice(wk, inv)


@app.post("/calls/{call_id}/decline")
async def decline_call(call_id: str, jt: str = ""):
    """Called by the customer phone, so it is authorised by the call's join token."""
    wk = store.find_call(call_id)
    if not wk or not verify_join_token(call_id, jt):
        raise HTTPException(404, "Call not found")
    call = wk.calls[call_id]
    await _finish(wk, call, "DECLINED")
    return {"status": call.status}


@app.post("/calls/{call_id}/end")
async def end_call(call_id: str, wk: Workspace = Depends(current_ws)):
    """The merchant's "End call" button. A deal already agreed or escalated is left as it is."""
    call = wk.calls.get(call_id)
    if not call:
        raise HTTPException(404, "Call not found")
    if call.status in ("RINGING", "ACTIVE"):
        await _finish(wk, call, "COMPLETED")
        sock = store.sockets.get(call_id)
        if sock:  # the phone hangs up when its socket closes
            try:
                await sock.close(code=4000, reason="Ended by the business")
            except RuntimeError:
                pass  # already closing
    return {"status": call.status}


@app.get("/calls/{call_id}")
async def get_call(call_id: str, wk: Workspace = Depends(current_ws)):
    call = wk.calls.get(call_id)
    if not call:
        raise HTTPException(404, "Call not found")
    return call


class Payment(BaseModel):
    amount_ngn: Optional[float] = Field(default=None, gt=0)  # blank means everything still owed


@app.post("/invoices/{invoice_id}/mark-paid")
async def mark_paid(invoice_id: str, req: Optional[Payment] = None, wk: Workspace = Depends(current_ws)):
    """Simulated Paystack webhook: PROMISED -> PAID."""
    inv = wk.invoices.get(invoice_id)
    if not inv:
        raise HTTPException(404, "Invoice not found")
    if inv.status != InvoiceStatus.PROMISED:
        raise HTTPException(409, "Only PROMISED invoices can be marked paid")
    left = inv.amount_ngn - inv.paid_ngn
    received = req.amount_ngn if req and req.amount_ngn else left
    if received > left + 0.001:
        raise HTTPException(422, f"Only ₦{left:,.0f} is still owed")
    inv.paid_ngn = round(inv.paid_ngn + received, 2)
    if inv.paid_ngn >= inv.amount_ngn - 0.001:
        inv.status = InvoiceStatus.PAID  # part payments leave the promise open
    await hub.publish(wk.mid, "payment_received", {"invoice_id": inv.id, "amount_ngn": received})
    await _push_invoice(wk, inv)
    return _pub(inv)


def _promised(wk: Workspace, invoice_id: str) -> Invoice:
    inv = wk.invoices.get(invoice_id)
    if not inv:
        raise HTTPException(404, "Invoice not found")
    if inv.status != InvoiceStatus.PROMISED:
        raise HTTPException(409, "This customer has no open promise")
    return inv


@app.get("/invoices/{invoice_id}/reminder")
async def reminder(invoice_id: str, wk: Workspace = Depends(current_ws)):
    """The follow-up message for a promise. The merchant reads it and sends it."""
    inv = _promised(wk, invoice_id)
    owed = inv.amount_ngn - inv.paid_ngn
    by = date.fromisoformat(inv.promised_balance_iso).strftime("%a %d %b") if inv.promised_balance_iso else "the agreed date"
    lines = [
        f"Hello {inv.customer_name} 👋",
        f"This is a friendly reminder from *{wk.policy.business_name}*.",
        "",
        f"You planned to pay *₦{owed:,.0f}* for {inv.item_description} by {by}, "
        "and we have not received your receipt yet.",
        "",
        "What happened, and when can you pay?",
        "",
        f"Your agreement: {_pay_link(inv)}",
        "",
        "If you have already paid, please send your payment receipt here. Thank you! 🙏",
    ]
    sms = build_sms(inv.customer_name, wk.policy.business_name, owed, by, _pay_link(inv))
    return {"customer_name": inv.customer_name, "customer_phone": inv.customer_phone, "message": "\n".join(lines), "sms": sms}


class NewDate(BaseModel):
    date: date


@app.post("/invoices/{invoice_id}/promise-date")
async def new_promise_date(invoice_id: str, req: NewDate, wk: Workspace = Depends(current_ws)):
    """The customer gave the merchant a new date; the next reminder follows it."""
    inv = _promised(wk, invoice_id)
    today = now_lagos().date()
    if not today <= req.date <= today + timedelta(days=60):
        raise HTTPException(422, "Pick a date from today to 60 days ahead")
    inv.promised_balance_date, inv.promised_balance_iso = req.date.strftime("%a %d %b"), req.date.isoformat()
    await _push_invoice(wk, inv)
    return _pub(inv)


@app.post("/invoices/{invoice_id}/reset")
async def reset_invoice(invoice_id: str, wk: Workspace = Depends(current_ws)):
    if invoice_id not in wk.invoices:
        raise HTTPException(404, "Invoice not found")
    if wk.invoices[invoice_id].status in (InvoiceStatus.RINGING, InvoiceStatus.NEGOTIATING):
        raise HTTPException(409, "Invoice is in a live call")
    inv = wk.reset_invoice(invoice_id)
    await _push_invoice(wk, inv)
    return _pub(inv)


@app.post("/demo/reset")
async def reset_all(wk: Workspace = Depends(current_ws)):
    """Put every invoice back to OVERDUE (clears promises and escalations). Invoices are kept."""
    if wk.live_call():
        raise HTTPException(409, "A call is in progress; end it before resetting")
    wk.reset_all()
    for inv in wk.invoices.values():
        await _persist(wk, inv)
    await hub.publish(wk.mid, "workspace_reset", {"invoices": [_pub(i) for i in wk.invoices.values()], "kpis": wk.kpis()})
    return {"ok": True}


# --------------------------------------------------------------------------- call audio socket
async def _speak(ws: WebSocket, text: str, pidgin: bool = False, lang: str = "en",
                 ready: Optional[asyncio.Task] = None, **extra) -> None:
    """Send agent text, then audio bytes if ElevenLabs produced any (else the client uses speechSynthesis)."""
    audio = await (ready or _voice(text, pidgin, lang))
    extra["lang"] = lang
    await ws.send_text(json.dumps({"type": "agent", "text": text, "speak": "audio" if audio else "browser", **extra}))
    if audio:
        await ws.send_bytes(audio)


def _greeting(inv: Invoice, policy) -> str:
    # Short on purpose: the customer is waiting for it, and a long one takes long to voice.
    return (
        f"Hello {_address(inv)}, this is KoloCall, an automated assistant for {policy.business_name}. "
        f"This call is transcribed. Say \"stop\" or \"human\" any time, or Pidgin, Yoruba, Hausa or Igbo to change language. "
        f"Your ₦{inv.amount_ngn:,.0f} for {inv.item_description.lower()} is {inv.days_overdue} days late. "
        f"How much can you pay today?"
    )


_greeting_audio: dict[str, asyncio.Task] = {}  # voiced while the phone is still ringing
TTS_BUDGET_S = 7  # past this the phone reads the line itself rather than leave silence


async def _voice(text: str, pidgin: bool = False, lang: str = "en") -> Optional[bytes]:
    try:
        return await asyncio.wait_for(tts_synthesize(text, pidgin, lang), TTS_BUDGET_S)
    except asyncio.TimeoutError:
        logger.warning("Voice took longer than %ss; the phone will speak instead", TTS_BUDGET_S)
        return None


@app.websocket("/ws/call/{call_id}")
async def call_websocket(ws: WebSocket, call_id: str):
    await ws.accept()
    wk = store.find_call(call_id)
    session = wk.calls.get(call_id) if wk else None
    inv = wk.invoices.get(session.invoice_id) if session else None
    if not verify_join_token(call_id, ws.query_params.get("jt")):
        await ws.close(code=4003, reason="Invalid join token")
        return
    if not session or not inv or session.status not in ("RINGING", "ACTIVE"):
        await ws.close(code=4004, reason="Unknown or finished call")
        return
    if call_id in store.sockets:  # exactly one live audio socket per call
        await ws.close(code=4009, reason="Call already connected")
        return
    store.sockets[call_id] = ws

    session.status = "ACTIVE"
    inv.status = InvoiceStatus.NEGOTIATING
    history = wk.history.setdefault(call_id, [])
    await hub.publish(wk.mid, "call_active", {"call_id": call_id, "status": "ACTIVE", "invoice_id": inv.id})
    await _push_invoice(wk, inv)

    policy = session.policy_snapshot or wk.policy
    greeting = _greeting(inv, policy)
    history.append({"speaker": "agent", "text": greeting})
    await hub.publish(wk.mid, "transcript", {"call_id": call_id, "turn": 0, "speaker": "agent", "text": greeting})
    await _speak(ws, greeting, ready=_greeting_audio.pop(call_id, None), final=False)

    turn, blocked, stalled = 0, 0, 0
    terms = None  # deposit/date already accepted in this call
    pidgin_call = False  # once the customer speaks Pidgin, the agent stays in Pidgin
    lang = "en"  # "en" (English or Pidgin), "yo", "ha" or "ig"
    closed = False

    async def switch_to(new: str) -> None:
        nonlocal lang, pidgin_call
        lang, pidgin_call = ("en" if new == "pcm" else new), new == "pcm"
        if new in languages.LOCAL:
            line = languages.say(new, "switch", name=inv.customer_name.split()[0], amount=float(inv.amount_ngn))
        elif new == "pcm":
            line = f"No wahala, we fit talk Pidgin. Out of the ₦{inv.amount_ngn:,.0f}, how much you fit pay today?"
        else:
            line = f"Okay, we can continue in English. Out of the ₦{inv.amount_ngn:,.0f}, how much can you pay today?"
        history.append({"speaker": "agent", "text": line})
        await hub.publish(wk.mid, "transcript", {"call_id": call_id, "turn": turn, "speaker": "agent", "text": line})
        await _speak(ws, line, pidgin=pidgin_call, lang=lang, final=False)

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
                await hub.publish(wk.mid, "agent_state", {"call_id": call_id, "state": "transcribing"}, remote=False, keep=False)
                filename, mime = sniff_audio(audio)
                text = await stt_transcribe(audio, filename=filename, mime=mime, lang=lang)
                if text is None:
                    await ws.send_text(json.dumps({"type": "stt_unavailable"}))
                    continue
                if not text or not is_intelligible(text):  # say so, and don't count it as a turn
                    sorry = (languages.say(lang, "unclear") if lang in languages.LOCAL
                             else "Sorry, I no hear you well. Abeg say am again.")
                    await _speak(ws, sorry, pidgin=True, lang=lang, final=False)
                    continue
            elif msg.get("text") is not None:
                try:
                    frame = ClientFrame.model_validate_json(msg["text"][:2000])
                except ValidationError:
                    continue  # malformed frame: drop it, never crash the call
                if frame.type == "level":
                    await hub.publish(wk.mid, "audio_level", {"call_id": call_id, "v": frame.v, "who": frame.who},
                                      remote=False, keep=False)
                    continue
                if frame.type == "end":
                    break
                if frame.type == "language":
                    if frame.lang != lang:
                        await switch_to(frame.lang)
                    continue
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
            await hub.publish(wk.mid, "transcript", {"call_id": call_id, "turn": turn, "speaker": "customer", "text": text})
            await ws.send_text(json.dumps({"type": "customer", "text": text}))

            asked = languages.requested(text)
            current = "pcm" if lang == "en" and pidgin_call else lang
            if asked and asked != current:  # "speak Yoruba" is a request, not an offer
                await switch_to(asked)
                continue
            if lang == "en":
                lang = languages.detect(text) or lang

            proposal, _ = await brain_negotiate(
                transcript_customer=text, invoice=inv, policy=policy, conversation_history=history,
            )
            # follow the customer between languages; short or number-only answers are too little to go on
            if len(text.split()) >= 3:
                if lang == "en" and proposal.language in languages.LOCAL:
                    lang = proposal.language
                elif (lang in languages.LOCAL and proposal.language in ("en", "pcm")
                        and not languages.detect(text) and not languages.word_amounts(text)):
                    lang, pidgin_call = "en", proposal.language == "pcm"
            pidgin_call = pidgin_call or sounds_pidgin(text) or proposal.language_register == LanguageRegister.PIDGIN_EN_MIX
            if pidgin_call:
                proposal.language_register = LanguageRegister.PIDGIN_EN_MIX
            if lang in languages.LOCAL:  # our word lists beat the model's guess for these languages
                heard = extract_amounts(text)
                label, days = languages.local_days(text, lang, now_lagos().weekday())
                update = {}
                if proposal.offered_amount_ngn is None and heard:
                    update["offered_amount_ngn"] = heard[0]
                if days is not None:
                    update |= {"promised_days": days, "promised_date": label}
                proposal = proposal.model_copy(update=update)
            if session.status != "ACTIVE":  # the merchant hung up while the agent was thinking
                break
            # did they just say yes to the smallest deposit we asked about?
            floor = min_deposit_floor(inv.amount_ngn, policy.min_deposit_pct)
            asked_floor = bool(history) and f"₦{floor:,.0f}" in history[-1]["text"] and "?" in history[-1]["text"]
            yes = says_yes(text) or (proposal.intent == "agree" and agrees(text))
            accepted = floor if asked_floor and yes else None
            history.append({"speaker": "customer", "text": text})
            def _validate(force: Optional[str] = None):
                return validate_proposal(
                    turn_id=f"turn_{turn:02d}", transcript_customer=text, proposal=proposal, lang=lang, accepted=accepted,
                    invoice=inv, policy=policy, force_escalate=force, prior=terms,
                )

            audit = _validate()
            # Hand over to the merchant after repeated dead ends, but never override a valid deal.
            if not audit.is_commitment and audit.verdict != "ESCALATED":
                if blocked >= MAX_BLOCKED_TURNS:
                    audit = _validate(f"{MAX_BLOCKED_TURNS} out-of-policy offers in a row")
                elif stalled >= MAX_STALLED_TURNS - 1:
                    audit = _validate(f"no commitment after {MAX_STALLED_TURNS} turns")
            terms = remember_terms(terms, audit)
            if audit.verdict == "BLOCKED":
                blocked += 1
            elif audit.is_commitment:
                blocked = 0
            if not audit.is_commitment:
                stalled += 1
            last_said = next((h["text"] for h in reversed(history) if h["speaker"] == "agent"), "")
            if lang == "en" and audit.verdict == "PASS" and audit.agent_reply_text == last_said:
                audit.agent_reply_text = rephrase(inv, policy, pidgin_call)
            latency_ms = int((time.perf_counter() - t0) * 1000)

            trace = audit.model_dump(mode="json")
            trace.update(call_id=call_id, latency_ms=latency_ms,
                         policy={"min_deposit_pct": policy.min_deposit_pct,
                                 "max_extension_days": policy.max_extension_days})
            await hub.publish(wk.mid, "policy_trace", trace)
            inv.sentiment = proposal.sentiment
            history.append({"speaker": "agent", "text": audit.agent_reply_text})
            await hub.publish(wk.mid, "transcript", {"call_id": call_id, "turn": turn, "speaker": "agent",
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

            await _speak(ws, audit.agent_reply_text, lang=lang,
                         pidgin=proposal.language_register == LanguageRegister.PIDGIN_EN_MIX,
                         verdict=audit.verdict, final=outcome is not None,
                         outcome=outcome, latency_ms=latency_ms)
            if outcome:
                closed = True
                await hub.publish(wk.mid, "call_promised" if outcome == "PROMISED" else "call_escalated", {
                    "call_id": call_id, "status": outcome, "invoice_id": inv.id,
                    "agreed_deposit_ngn": inv.agreed_deposit_ngn, "promised_balance_date": inv.promised_balance_date,
                })
                await _push_invoice(wk, inv)

    except WebSocketDisconnect:
        pass
    finally:
        store.sockets.pop(call_id, None)
        if session.status not in ("PROMISED", "ESCALATED"):
            await _finish(wk, session, "COMPLETED")
        elif session.status in ("PROMISED", "ESCALATED"):
            await hub.publish(wk.mid, "call_ended", {"call_id": call_id, "status": session.status, "invoice_id": inv.id})


def _due_label(terms) -> tuple[str, Optional[str]]:
    """(human label, ISO date in Africa/Lagos) for the balance due date."""
    if terms.offered_amount_ngn is not None and terms.promised_days is None and not terms.promised_date:
        return "Paid in full", due_date(0).date().isoformat()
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


def _agreed_terms(wk: Workspace, inv: Invoice) -> tuple[float, float, str]:
    deposit = inv.agreed_deposit_ngn or inv.amount_ngn * wk.policy.min_deposit_pct / 100
    return deposit, max(inv.amount_ngn - deposit, 0), inv.promised_balance_date or "—"


def _pay_link(inv: Invoice) -> str:
    return f"{settings.frontend_url.rstrip('/')}/pay/{inv.id}"


@app.get("/pay/{invoice_id}")
async def payment_summary(invoice_id: str):
    """Public page behind the link in the WhatsApp message. The unguessable invoice id is the key,
    so it returns only what the customer agreed to: never their name or phone number."""
    mid = await store.repo.find_invoice_owner(invoice_id)
    wk = await store.get(mid) if mid else None
    inv = wk.invoices.get(invoice_id) if wk else None
    if not inv or inv.status not in (InvoiceStatus.PROMISED, InvoiceStatus.PAID):
        raise HTTPException(404, "No payment is waiting at this link")
    deposit, balance, due = _agreed_terms(wk, inv)
    return {"business_name": wk.policy.business_name, "item_description": inv.item_description,
            "amount_ngn": inv.amount_ngn, "deposit_ngn": deposit, "balance_ngn": balance,
            "due_date": due, "paid": inv.status == InvoiceStatus.PAID, "received_ngn": inv.paid_ngn}


@app.post("/settlement/whatsapp")
async def whatsapp_settlement(req: WhatsAppSettlementRequest, wk: Workspace = Depends(current_ws)):
    inv: Optional[Invoice] = None
    if req.call_id and req.call_id in wk.calls:
        inv = wk.invoices.get(wk.calls[req.call_id].invoice_id)
    elif req.invoice_id:
        inv = wk.invoices.get(req.invoice_id)
    if not inv:
        raise HTTPException(404, "Call or invoice not found")
    if inv.status not in (InvoiceStatus.PROMISED, InvoiceStatus.PAID):
        raise HTTPException(409, "No payment commitment on this invoice")

    deposit, balance, due = _agreed_terms(wk, inv)
    link = _pay_link(inv)
    first = inv.customer_name
    lines = [
        f"Hello {first} 👋",
        f"Thank you for speaking with KoloCall on behalf of *{wk.policy.business_name}*.",
        "",
        "*What we agreed*",
        f"• For: {inv.item_description} (₦{inv.amount_ngn:,.0f})",
        f"• Pay today: *₦{deposit:,.0f}*",
    ]
    if balance > 0:
        lines.append(f"• Balance: *₦{balance:,.0f}* by {due}")
    lines += ["", f"See your agreement: {link}", "",
              "After you pay, please send your payment receipt here. Thank you! 🙏"]
    return {
        "invoice_id": inv.id, "customer_name": inv.customer_name,
        "customer_phone": inv.customer_phone, "amount_ngn": inv.amount_ngn,
        "deposit_ngn": deposit, "balance_ngn": balance, "due_date": due,
        "payment_link": link, "message": "\n".join(lines), "status": inv.status.value,
        "due_iso": inv.promised_balance_iso,
    }
