"""KoloCall FastAPI backend — voice + policy + WebSocket audio transport."""

import asyncio
import json
import uuid
from datetime import datetime, timedelta
from typing import Dict, Optional

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from .config import settings
from .models import (
    Invoice,
    MerchantPolicy,
    CallSession,
    NegotiationProposal,
    InvoiceStatus,
)
from .policy import validate_proposal
from .voice import stt_transcribe, brain_negotiate, tts_synthesize
from .supabase import broadcast_call_event

app = FastAPI(title="KoloCall Backend", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
# ---------------------------------------------------------------------------
# In-memory demo state (pre-seeded workspace: Okapi Creative Studio)
# In production this lives in Supabase PostgreSQL.
# ---------------------------------------------------------------------------
MERCHANT_POLICY = MerchantPolicy(
    id="pol_001",
    business_name="Okapi Creative Studio",
    min_deposit_pct=50.0,
    max_extension_days=5,
    tone_mode="WARM_BILINGUAL",
    dispute_keywords=["refund", "damaged", "wrong item", "cancel", "scam"],
)

INVOICES: Dict[str, Invoice] = {
    "inv_001": Invoice(
        id="inv_001",
        customer_name="Chinedu",
        customer_phone="+2348012345678",
        item_description="Logo design + brand identity",
        amount_ngn=45000.0,
        days_overdue=12,
        status=InvoiceStatus.OVERDUE,
    ),
    "inv_002": Invoice(
        id="inv_002",
        customer_name="Sister Bola",
        customer_phone="+2348012345679",
        item_description="Social media management (3 months)",
        amount_ngn=60000.0,
        days_overdue=8,
        status=InvoiceStatus.OVERDUE,
    ),
    "inv_003": Invoice(
        id="inv_003",
        customer_name="Tunde",
        customer_phone="+2348012345680",
        item_description="Website development deposit",
        amount_ngn=120000.0,
        days_overdue=20,
        status=InvoiceStatus.OVERDUE,
    ),
    "inv_004": Invoice(
        id="inv_004",
        customer_name="Ada",
        customer_phone="+2348012345681",
        item_description="Print flyers & business cards",
        amount_ngn=25000.0,
        days_overdue=5,
        status=InvoiceStatus.OVERDUE,
    ),
}

# Active call sessions: call_id -> CallSession
CALL_SESSIONS: Dict[str, CallSession] = {}
# Per-call conversation history for context
CONVERSATION_HISTORY: Dict[str, list] = {}
# WebSocket connections per call_id: call_id -> WebSocket
ACTIVE_WEBSOCKETS: Dict[str, WebSocket] = {}


# ---------------------------------------------------------------------------
# REST models
# ---------------------------------------------------------------------------
class StartCallRequest(BaseModel):
    invoice_id: str


class PolicyUpdateRequest(BaseModel):
    min_deposit_pct: Optional[float] = None
    max_extension_days: Optional[int] = None
# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------
@app.get("/health")
async def health():
    return {"status": "ok", "service": "kolocall-backend"}


# ---------------------------------------------------------------------------
# Invoices (FR-4.1: ledger data for dashboard)
# ---------------------------------------------------------------------------
@app.get("/invoices")
async def list_invoices():
    return list(INVOICES.values())


@app.get("/invoices/{invoice_id}")
async def get_invoice(invoice_id: str):
    inv = INVOICES.get(invoice_id)
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")
    return inv


# ---------------------------------------------------------------------------
# Policy controls (FR-4.2 — dynamically alter agent behavior)
# ---------------------------------------------------------------------------
@app.get("/policy")
async def get_policy():
    return MERCHANT_POLICY


@app.post("/policy")
async def update_policy(req: PolicyUpdateRequest):
    global MERCHANT_POLICY
    if req.min_deposit_pct is not None:
        MERCHANT_POLICY.min_deposit_pct = req.min_deposit_pct
    if req.max_extension_days is not None:
        MERCHANT_POLICY.max_extension_days = req.max_extension_days
    return MERCHANT_POLICY
# ---------------------------------------------------------------------------
# Start a call — creates CallSession + rings /call via Supabase Realtime (FR-1.1)
# ---------------------------------------------------------------------------
@app.post("/calls/start")
async def start_call(req: StartCallRequest):
    invoice = INVOICES.get(req.invoice_id)
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")

    call_id = f"call_{uuid.uuid4().hex[:8]}"
    session = CallSession(
        id=call_id,
        invoice_id=invoice.id,
        customer_name=invoice.customer_name,
        status="RINGING",
    )
    CALL_SESSIONS[call_id] = session
    CONVERSATION_HISTORY[call_id] = []

    invoice.status = InvoiceStatus.RINGING

    await broadcast_call_event(
        channel="kolocall",
        event="call_ringing",
        payload={
            "call_id": call_id,
            "invoice_id": invoice.id,
            "customer_name": invoice.customer_name,
            "amount_ngn": invoice.amount_ngn,
            "item_description": invoice.item_description,
            "status": "RINGING",
        },
    )

    return {
        "call_id": call_id,
        "invoice_id": invoice.id,
        "customer_name": invoice.customer_name,
        "status": "RINGING",
    }
# ---------------------------------------------------------------------------
# WebSocket — audio transport from /call (FR-1.3)
# ---------------------------------------------------------------------------
@app.websocket("/ws/call/{call_id}")
async def call_websocket(websocket: WebSocket, call_id: str):
    await websocket.accept()
    ACTIVE_WEBSOCKETS[call_id] = websocket

    session = CALL_SESSIONS.get(call_id)
    if not session:
        await websocket.close(code=4004, reason="Unknown call")
        return

    invoice = INVOICES.get(session.invoice_id)
    if not invoice:
        await websocket.close(code=4005, reason="Invoice missing")
        return

    session.status = "ACTIVE"
    invoice.status = InvoiceStatus.NEGOTIATING

    await broadcast_call_event(
        channel="kolocall",
        event="call_active",
        payload={"call_id": call_id, "status": "ACTIVE", "invoice_id": invoice.id},
    )

    turn = 0
    try:
        while True:
            message = await websocket.receive_bytes()
            turn += 1

            # --- STT ---
            transcript = await stt_transcribe(message, filename=f"turn_{turn}.webm")

            await broadcast_call_event(
                channel="kolocall",
                event="transcript",
                payload={
                    "call_id": call_id,
                    "turn": turn,
                    "transcript_customer": transcript,
                    "speaker": "customer",
                },
            )

            # --- Brain ---
            proposal, _ = await brain_negotiate(
                transcript_customer=transcript,
                invoice=invoice,
                policy=MERCHANT_POLICY,
                conversation_history=CONVERSATION_HISTORY[call_id],
            )
            CONVERSATION_HISTORY[call_id].append(
                {"speaker": "customer", "text": transcript, "turn": turn}
            )

            # --- Deterministic Policy Validator ---
            audit = validate_proposal(
                turn_id=f"turn_{turn}",
                transcript_customer=transcript,
                proposal=proposal,
                invoice=invoice,
                policy=MERCHANT_POLICY,
            )

            await broadcast_call_event(
                channel="kolocall",
                event="policy_trace",
                payload=audit.model_dump(),
            )

            if audit.verdict == "ESCALATED":
                invoice.status = InvoiceStatus.ESCALATED
                session.status = "ESCALATED"
                reply_text = audit.agent_reply_text
                audio_bytes = await tts_synthesize(reply_text)
                await websocket.send_bytes(audio_bytes)
                await broadcast_call_event(
                    channel="kolocall",
                    event="call_escalated",
                    payload={"call_id": call_id, "status": "ESCALATED", "invoice_id": invoice.id},
                )
                break

            if audit.verdict == "PASS" and proposal.offered_amount_ngn is not None:
                invoice.status = InvoiceStatus.PROMISED
                session.status = "PROMISED"
                invoice.agreed_deposit_ngn = proposal.offered_amount_ngn
                invoice.promised_balance_date = proposal.promised_date
                invoice.sentiment = proposal.sentiment

                reply_text = audit.agent_reply_text
                CONVERSATION_HISTORY[call_id].append(
                    {"speaker": "agent", "text": reply_text, "turn": turn}
                )
                audio_bytes = await tts_synthesize(reply_text)
                await websocket.send_bytes(audio_bytes)
                await broadcast_call_event(
                    channel="kolocall",
                    event="call_promised",
                    payload={
                        "call_id": call_id,
                        "status": "PROMISED",
                        "invoice_id": invoice.id,
                        "agreed_deposit_ngn": invoice.agreed_deposit_ngn,
                        "promised_balance_date": invoice.promised_balance_date,
                    },
                )
                break

            # BLOCKED — TTS reply and continue
            reply_text = audit.agent_reply_text
            CONVERSATION_HISTORY[call_id].append(
                {"speaker": "agent", "text": reply_text, "turn": turn}
            )
            audio_bytes = await tts_synthesize(reply_text)
            await websocket.send_bytes(audio_bytes)
            await broadcast_call_event(
                channel="kolocall",
                event="agent_reply",
                payload={
                    "call_id": call_id,
                    "turn": turn,
                    "reply_text": reply_text,
                    "verdict": audit.verdict,
                },
            )

    except WebSocketDisconnect:
        pass
    finally:
        ACTIVE_WEBSOCKETS.pop(call_id, None)
        if session.status not in ("PROMISED", "ESCALATED"):
            session.status = "COMPLETED"
            invoice.status = InvoiceStatus.OVERDUE


@app.get("/calls/{call_id}")
async def get_call(call_id: str):
    session = CALL_SESSIONS.get(call_id)
    if not session:
        raise HTTPException(status_code=404, detail="Call not found")
    return session


# --------------------------------------------------------------------------- #
# WhatsApp Settlement Card (FR-5) — generates formatted payment message       #
# --------------------------------------------------------------------------- #
class WhatsAppSettlementRequest(BaseModel):
    call_id: str


class WhatsAppSettlementResponse(BaseModel):
    call_id: str
    customer_name: str
    amount_ngn: float
    deposit_ngn: float
    due_date: str
    payment_link: str
    message: str


@app.post("/settlement/whatsapp", response_model=WhatsAppSettlementResponse)
async def whatsapp_settlement(req: WhatsAppSettlementRequest):
    session = CALL_SESSIONS.get(req.call_id)
    if not session:
        raise HTTPException(status_code=404, detail="Call not found")
    invoice = INVOICES.get(session.invoice_id)
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")
    if invoice.status != InvoiceStatus.PROMISED:
        raise HTTPException(status_code=400, detail="Call is not in PROMISED state")

    deposit = invoice.agreed_deposit_ngn or (invoice.amount_ngn * MERCHANT_POLICY.min_deposit_pct / 100)
    due_date = invoice.promised_balance_date or (
        datetime.utcnow() + timedelta(days=7)
    ).strftime("%d %b %Y")

    message = (
        f"Hello {invoice.customer_name}, thank you for speaking with KoloCall.\n\n"
        f"Payment commitment confirmed:\n"
        f"• Invoice amount: ₦{invoice.amount_ngn:,.0f}\n"
        f"• Deposit to pay now: ₦{deposit:,.0f}\n"
        f"• Balance due by: {due_date}\n\n"
        f"Pay here: https://paystack.com/pay/kolocall-demo\n\n"
        f"Once paid, reply with your teller number or transfer reference. Thank you!"
    )

    return WhatsAppSettlementResponse(
        call_id=req.call_id,
        customer_name=invoice.customer_name,
        amount_ngn=invoice.amount_ngn,
        deposit_ngn=deposit,
        due_date=due_date,
        payment_link="https://paystack.com/pay/kolocall-demo",
        message=message,
    )