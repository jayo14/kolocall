"""Voice pipeline: STT (Groq Whisper) -> Brain (Groq gpt-oss-120b) -> TTS (ElevenLabs)."""

import asyncio
import json
import os
from typing import Optional, Tuple

import httpx
from groq import Groq

from .config import settings
from .models import NegotiationProposal, MerchantPolicy, Invoice, Sentiment, LanguageRegister


# ---------------------------------------------------------------------------
# Groq client (shared)
# ---------------------------------------------------------------------------
_groq_client: Optional[Groq] = None


def get_groq() -> Groq:
    global _groq_client
    if _groq_client is None:
        _groq_client = Groq(api_key=settings.groq_api_key)
    return _groq_client

# ---------------------------------------------------------------------------
# STT — Groq whisper-large-v3-turbo (FR-2.1)
# ---------------------------------------------------------------------------
async def stt_transcribe(audio_bytes: bytes, filename: str = "audio.webm") -> str:
    """Transcribe audio via Groq Whisper, tuned for Nigerian English + Pidgin."""
    client = get_groq()

    def _transcribe() -> str:
        resp = client.audio.transcriptions.create(
            file=(filename, audio_bytes, "audio/webm"),
            model="whisper-large-v3-turbo",
            prompt=(
                "Transcribe Nigerian English and Pidgin conversation. "
                "Vocabulary: abeg, balance, alert, network, weekend, transfer, "
                "no wahala, omo, fit, send, today, Friday, balance, kobo, naira."
            ),
            response_format="json",
        )
        return resp.text

    return await asyncio.to_thread(_transcribe)

# ---------------------------------------------------------------------------
# Brain — Groq openai/gpt-oss-120b with 20b fallback (FR-2.2)
# ---------------------------------------------------------------------------
SYSTEM_PROMPT = """You are KoloCall, an autonomous bilingual voice collections agent for Nigerian freelancers and small businesses.

You speak naturally in Nigerian English or light Pidgin, matching the customer's register. No caricature, no offense.

You are negotiating payment for an OVERDUE invoice. You must:
1. Reply conversationally in one short spoken sentence (this will be read aloud via TTS).
2. Extract a structured negotiation proposal as JSON.

Your JSON output must have exactly these keys:
- intent: "offer_partial" | "request_extension" | "dispute" | "acknowledge" | "escalate"
- offered_amount_ngn: number or null
- promised_date: string or null
- promised_days: integer or null (days from today)
- dispute_detected: boolean
- sentiment: "COOPERATIVE" | "HESITANT" | "DISPUTED"
- language_register: "PIDGIN_EN_MIX" | "NIGERIAN_ENGLISH" | "MIXED"
- reply_text: your spoken reply (one short sentence, natural Nigerian English/Pidgin)

Rules:
- Be warm but firm. Never promise anything outside merchant policy — the deterministic validator will block you anyway.
- If the customer is aggressive or mentions refund/damaged/wrong/cancel/scam, set dispute_detected=true.
- Keep reply_text under 40 words for low latency.

Output ONLY valid JSON, no markdown fences, no extra text.
"""


async def brain_negotiate(
    *,
    transcript_customer: str,
    invoice: Invoice,
    policy: MerchantPolicy,
    conversation_history: list,
) -> Tuple[NegotiationProposal, str]:
    """
    Run the LLM brain to get a negotiation proposal + spoken reply.
    Returns (proposal, raw_reply_text).
    """
    user_prompt = json.dumps(
        {
            "customer_said": transcript_customer,
            "invoice": {
                "amount_ngn": invoice.amount_ngn,
                "customer_name": invoice.customer_name,
                "days_overdue": invoice.days_overdue,
            },
            "policy": {
                "min_deposit_pct": policy.min_deposit_pct,
                "max_extension_days": policy.max_extension_days,
                "tone_mode": policy.tone_mode,
            },
            "conversation_history": conversation_history[-6:],
        },
        ensure_ascii=False,
    )

    client = get_groq()

    def _call() -> str:
        last_error = None
        for model in ["openai/gpt-oss-120b", "openai/gpt-oss-20b"]:
            try:
                resp = client.chat.completions.create(
                    model=model,
                    messages=[
                        {"role": "system", "content": SYSTEM_PROMPT},
                        {"role": "user", "content": user_prompt},
                    ],
                    response_format={"type": "json_object"},
                    temperature=0.4,
                    max_completion_tokens=300,
                )
                return resp.choices[0].message.content or "{}"
            except Exception as exc:
                last_error = exc
                continue
        raise last_error

    raw = await asyncio.to_thread(_call)

    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        data = {
            "intent": "escalate",
            "offered_amount_ngn": None,
            "promised_date": None,
            "promised_days": None,
            "dispute_detected": True,
            "sentiment": "DISPUTED",
            "language_register": "MIXED",
            "reply_text": "I'll need to flag this for review.",
        }

    proposal = NegotiationProposal(
        intent=data.get("intent", "acknowledge"),
        offered_amount_ngn=data.get("offered_amount_ngn"),
        promised_date=data.get("promised_date"),
        promised_days=data.get("promised_days"),
        dispute_detected=bool(data.get("dispute_detected", False)),
        sentiment=Sentiment(data.get("sentiment", "COOPERATIVE")),
        language_register=LanguageRegister(data.get("language_register", "MIXED")),
        reply_text=data.get("reply_text", "Thank you."),
    )
    return proposal, raw

# ---------------------------------------------------------------------------
# TTS — ElevenLabs eleven_v4_turbo with browser speechSynthesis fallback (FR-2.3)
# ---------------------------------------------------------------------------
async def tts_synthesize(text: str) -> bytes:
    """Synthesize speech via ElevenLabs. Returns MP3 audio bytes."""
    import asyncio

    url = f"https://api.elevenlabs.io/v1/text-to-speech/{settings.elevenlabs_voice_id}"

    def _call() -> bytes:
        headers = {
            "xi-api-key": settings.elevenlabs_api_key,
            "Content-Type": "application/json",
        }
        payload = {
            "text": text,
            "model_id": "eleven_v4_turbo",
            "output_format": "mp3_44100_128",
        }
        with httpx.Client(timeout=30.0) as http:
            resp = http.post(url, headers=headers, json=payload)
            resp.raise_for_status()
            return resp.content

    return await asyncio.to_thread(_call)