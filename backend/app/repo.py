"""Persistence for merchant accounts and invoices.

SupabaseRepo talks to Postgres through PostgREST with the service-role key (server-side only).
MemoryRepo is the fallback used when Supabase is not configured or not reachable, and in tests.
Calls, transcripts and audio are never persisted.
"""

import logging
from typing import Any, Optional, Protocol
from urllib.parse import quote

import httpx

from .config import settings
from .supabase import supabase_enabled

logger = logging.getLogger("kolocall")
INVOICE_COLS = ("id", "customer_name", "customer_phone", "item_description", "amount_ngn", "days_overdue",
                "status", "agreed_deposit_ngn", "paid_ngn", "promised_balance_date", "promised_balance_iso", "sentiment")


class Repo(Protocol):
    name: str
    async def ping(self) -> bool: ...
    async def get_merchant(self, mid: str) -> Optional[dict]: ...
    async def get_merchant_by_email(self, email: str) -> Optional[dict]: ...
    async def get_merchant_by_pair(self, code: str) -> Optional[dict]: ...
    async def create_merchant(self, rec: dict) -> dict: ...
    async def update_merchant(self, mid: str, patch: dict) -> None: ...
    async def list_invoices(self, mid: str) -> list[dict]: ...
    async def find_invoice_owner(self, iid: str) -> Optional[str]: ...
    async def upsert_invoice(self, mid: str, inv: dict) -> None: ...
    async def delete_invoice(self, mid: str, iid: str) -> None: ...


class MemoryRepo:
    name = "memory"

    def __init__(self) -> None:
        self.merchants: dict[str, dict] = {}
        self.invoices: dict[str, dict[str, dict]] = {}

    async def ping(self) -> bool:
        return True

    async def get_merchant(self, mid):
        return dict(self.merchants[mid]) if mid in self.merchants else None

    async def get_merchant_by_email(self, email):
        return next((dict(m) for m in self.merchants.values() if m["email"] == email), None)

    async def get_merchant_by_pair(self, code):
        return next((dict(m) for m in self.merchants.values() if m["pair_code"] == code), None)

    async def create_merchant(self, rec):
        self.merchants[rec["id"]] = dict(rec)
        return dict(rec)

    async def update_merchant(self, mid, patch):
        self.merchants[mid].update(patch)

    async def list_invoices(self, mid):
        return [dict(i) for i in self.invoices.get(mid, {}).values()]

    async def find_invoice_owner(self, iid):
        return next((mid for mid, invs in self.invoices.items() if iid in invs), None)

    async def upsert_invoice(self, mid, inv):
        self.invoices.setdefault(mid, {})[inv["id"]] = {k: inv.get(k) for k in INVOICE_COLS}

    async def delete_invoice(self, mid, iid):
        self.invoices.get(mid, {}).pop(iid, None)


class SupabaseRepo:
    name = "supabase"
    M, I = "kc_merchants", "kc_invoices"

    def __init__(self) -> None:
        key = settings.supabase_service_role_key
        self.base = f"{settings.supabase_url.rstrip('/')}/rest/v1"
        self.headers = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"}
        self.http = httpx.AsyncClient(timeout=8.0)

    async def _req(self, method: str, path: str, *, prefer: str = "", **kw) -> Any:
        h = dict(self.headers)
        if prefer:
            h["Prefer"] = prefer
        r = await self.http.request(method, f"{self.base}/{path}", headers=h, **kw)
        r.raise_for_status()
        return r.json() if r.content else None

    async def ping(self) -> bool:
        try:
            await self._req("GET", f"{self.M}?select=id&limit=1")
            await self._req("GET", f"{self.I}?select=id&limit=1")
            return True
        except Exception as exc:
            logger.warning("Supabase tables not reachable (%s); using in-memory storage", exc)
            return False

    async def _one(self, query: str) -> Optional[dict]:
        rows = await self._req("GET", f"{self.M}?select=*&limit=1&{query}")
        return rows[0] if rows else None

    async def get_merchant(self, mid):
        return await self._one(f"id=eq.{quote(mid, safe='')}")

    async def get_merchant_by_email(self, email):
        return await self._one(f"email=eq.{quote(email, safe='')}")

    async def get_merchant_by_pair(self, code):
        return await self._one(f"pair_code=eq.{quote(code, safe='')}")

    async def create_merchant(self, rec):
        rows = await self._req("POST", self.M, prefer="return=representation", json=rec)
        return rows[0]

    async def update_merchant(self, mid, patch):
        await self._req("PATCH", f"{self.M}?id=eq.{quote(mid, safe='')}", json=patch)

    async def list_invoices(self, mid):
        rows = await self._req("GET", f"{self.I}?select=*&merchant_id=eq.{quote(mid, safe='')}&order=created_at.asc")
        return [{k: r.get(k) for k in INVOICE_COLS} for r in rows or []]

    async def find_invoice_owner(self, iid):
        rows = await self._req("GET", f"{self.I}?select=merchant_id&limit=1&id=eq.{quote(iid, safe='')}")
        return rows[0]["merchant_id"] if rows else None

    async def upsert_invoice(self, mid, inv):
        row = {k: inv.get(k) for k in INVOICE_COLS} | {"merchant_id": mid}
        send = lambda body: self._req("POST", f"{self.I}?on_conflict=id", prefer="resolution=merge-duplicates", json=body)
        try:
            await send(row)
        except httpx.HTTPStatusError as exc:
            if "paid_ngn" not in exc.response.text:
                raise
            logger.warning("Run supabase/add_paid_ngn.sql: payments received are not being saved")
            await send({k: v for k, v in row.items() if k != "paid_ngn"})

    async def delete_invoice(self, mid, iid):
        await self._req("DELETE", f"{self.I}?id=eq.{quote(iid, safe='')}&merchant_id=eq.{quote(mid, safe='')}")


async def choose_repo() -> Repo:
    if settings.use_supabase_db and supabase_enabled():
        repo = SupabaseRepo()
        if await repo.ping():
            return repo
    return MemoryRepo()
