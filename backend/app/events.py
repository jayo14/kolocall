"""Event hub: fan-out call events to dashboards (WebSocket) and Supabase Realtime."""

import asyncio
import json
import logging
from datetime import datetime, timezone
from typing import Any, Set

from fastapi import WebSocket

from .redact import redact_for_remote
from .supabase import supabase_broadcast

logger = logging.getLogger("kolocall")
CHANNEL = "kolocall"


class EventHub:
    def __init__(self) -> None:
        self.clients: Set[WebSocket] = set()
        self._tasks: set[asyncio.Task] = set()  # keep refs so tasks aren't garbage-collected
        self.history: list[dict] = []  # replayed to late joiners (e.g. /call opened after Call Now)

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self.clients.add(ws)

    def disconnect(self, ws: WebSocket) -> None:
        self.clients.discard(ws)

    async def publish(self, event: str, payload: dict[str, Any], *, remote: bool = True, keep: bool = True) -> None:
        payload = {**payload, "ts": datetime.now(timezone.utc).isoformat()}
        message = {"event": event, "payload": payload}
        if keep:
            self.history = (self.history + [message])[-300:]
        text = json.dumps(message, default=str)
        dead = []
        for ws in list(self.clients):
            try:
                await ws.send_text(text)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)
        safe = redact_for_remote(event, payload) if remote else None
        if safe is not None:  # PII-free projection only; the join token can never be in it
            self._tasks.add(t := asyncio.create_task(supabase_broadcast(CHANNEL, event, safe)))
            t.add_done_callback(self._tasks.discard)


hub = EventHub()
