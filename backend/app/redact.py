"""What may leave the server for the third-party Supabase Realtime channel.

The authenticated /ws/events socket carries full events to the merchant's own pages.
Supabase gets an allow-listed, PII-free projection: ids, statuses and amounts only, never
names, phone numbers, item descriptions, transcripts or the call's join token.
"""

from typing import Any, Optional

_SAFE: dict[str, tuple[str, ...]] = {
    "call_ringing": ("call_id", "invoice_id", "amount_ngn", "status"),
    "call_active": ("call_id", "invoice_id", "status"),
    "call_declined": ("call_id", "invoice_id", "status"),
    "call_ended": ("call_id", "invoice_id", "status"),
    "call_promised": ("call_id", "invoice_id", "status", "agreed_deposit_ngn", "promised_balance_date"),
    "call_escalated": ("call_id", "invoice_id", "status"),
    "transcript": ("call_id", "turn", "speaker", "verdict"),  # metadata only, no text
    "policy_trace": ("call_id", "turn_id", "verdict", "deposit_ratio_pct", "min_required_pct",
                     "within_extension_limit", "is_commitment", "latency_ms"),
    "policy_update": ("min_deposit_pct", "max_extension_days"),
    "payment_received": ("invoice_id", "amount_ngn"),
}
_SAFE_INVOICE = ("id", "status", "amount_ngn", "days_overdue", "agreed_deposit_ngn", "promised_balance_date")


def redact_for_remote(event: str, payload: dict[str, Any]) -> Optional[dict[str, Any]]:
    if event == "invoice_update":
        inv = payload.get("invoice", {})
        return {"invoice": {k: inv.get(k) for k in _SAFE_INVOICE}, "kpis": payload.get("kpis")}
    keys = _SAFE.get(event)
    if keys is None:
        return None  # unknown / high-frequency events (audio_level, workspace_reset...) never leave
    return {k: payload[k] for k in keys if k in payload} | {"ts": payload.get("ts")}
