"""Supabase client (service role) for writing call state + broadcasting via Realtime."""

import asyncio
import logging
from typing import Optional

from supabase import create_client, Client

from .config import settings

logger = logging.getLogger("kolocall")

_supabase: Optional[Client] = None


def get_supabase() -> Optional[Client]:
    global _supabase
    if _supabase is None:
        if not settings.supabase_url or not settings.supabase_service_role_key:
            logger.warning("Supabase credentials not configured — Realtime broadcasts disabled")
            return None
        try:
            _supabase = create_client(settings.supabase_url, settings.supabase_service_role_key)
        except Exception as exc:
            logger.warning(f"Supabase client init failed: {exc} — Realtime broadcasts disabled")
            return None
    return _supabase


async def broadcast_call_event(channel: str, event: str, payload: dict) -> None:
    """Publish a Realtime event so /dashboard and /call stay in sync.
    Silently no-ops if Supabase is not configured."""
    supabase = get_supabase()
    if supabase is None:
        return

    def _publish() -> None:
        try:
            supabase.rpc(
                "broadcast",
                {
                    "channel": channel,
                    "event": event,
                    "payload": payload,
                },
            ).execute()
        except Exception as exc:
            logger.debug(f"Supabase broadcast failed (non-fatal): {exc}")

    await asyncio.to_thread(_publish)
