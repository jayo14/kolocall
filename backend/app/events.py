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
        self.clients: dict[str, Set[WebSocket]] = {}
        self._tasks: set[asyncio.Task] = set()  # keep refs so tasks aren't garbage-collected
        self.history: dict[str, list[dict]] = {}  # per merchant; replayed to late joiners

    async def connect(self, ws: WebSocket, mid: str) -> None:
        await ws.accept()
        self.clients.setdefault(mid, set()).add(ws)

    def disconnect(self, ws: WebSocket, mid: str) -> None:
        self.clients.get(mid, set()).discard(ws)

    async def publish(self, mid: str, event: str, payload: dict[str, Any], *, remote: bool = True, keep: bool = True) -> None:
        payload = {**payload, "ts": datetime.now(timezone.utc).isoformat()}
        message = {"event": event, "payload": payload}
        if keep:
            self.history[mid] = (self.history.get(mid, []) + [message])[-300:]
        text = json.dumps(message, default=str)
        dead = []
        for ws in list(self.clients.get(mid, ())):
            try:
                await ws.send_text(text)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws, mid)
        safe = redact_for_remote(event, payload) if remote else None
        if safe is not None:  # PII-free projection only; the join token can never be in it
            self._tasks.add(t := asyncio.create_task(supabase_broadcast(f"{CHANNEL}-{mid}", event, safe)))
            t.add_done_callback(self._tasks.discard)


hub = EventHub()
