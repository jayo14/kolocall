"""Supabase Realtime bridge: server-side broadcast over the Realtime REST API."""

import logging

import httpx

from .config import settings

logger = logging.getLogger("kolocall")

_http: httpx.AsyncClient | None = None


def supabase_enabled() -> bool:
    return bool(settings.supabase_url and settings.supabase_service_role_key)


def _client() -> httpx.AsyncClient:
    global _http
    if _http is None:
        _http = httpx.AsyncClient(timeout=4.0)
    return _http


async def supabase_broadcast(channel: str, event: str, payload: dict) -> bool:
    """POST one Broadcast message to Supabase Realtime. Never raises."""
    if not supabase_enabled():
        return False
    url = f"{settings.supabase_url.rstrip('/')}/realtime/v1/api/broadcast"
    key = settings.supabase_service_role_key
    body = {"messages": [{"topic": channel, "event": event, "payload": payload, "private": False}]}
    try:
        resp = await _client().post(
            url, json=body, headers={"apikey": key, "Authorization": f"Bearer {key}"}
        )
        resp.raise_for_status()
        return True
    except Exception as exc:  # network blips must never break a live call
        logger.warning("Supabase broadcast failed (non-fatal): %s", exc)
        return False
