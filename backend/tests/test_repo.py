"""SupabaseRepo request shapes, checked against a mock PostgREST (no network needed)."""

import json

import httpx
import pytest

from app import repo as repo_mod
from app.config import settings


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
def sb(monkeypatch):
    monkeypatch.setattr(settings, "supabase_url", "https://x.supabase.co")
    monkeypatch.setattr(settings, "supabase_service_role_key", "svc-key")
    seen = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append(req)
        if req.method == "GET" and "kc_merchants" in req.url.path and "email=eq." in str(req.url):
            return httpx.Response(200, json=[{"id": "mer_1", "email": "a@b.co", "pair_code": "ABC234"}])
        if req.method == "POST" and "kc_merchants" in req.url.path:
            return httpx.Response(201, json=[json.loads(req.content)])
        if req.method == "GET" and "kc_invoices" in req.url.path:
            return httpx.Response(200, json=[{"id": "inv_1", "amount_ngn": 100, "customer_name": "X"}])
        return httpx.Response(204)

    r = repo_mod.SupabaseRepo()
    r.http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    return r, seen


@pytest.mark.anyio
async def test_supabase_repo_requests(sb):
    r, seen = sb
    assert (await r.get_merchant_by_email("a@b.co"))["id"] == "mer_1"
    assert "email=eq.a%40b.co" in str(seen[-1].url)
    assert seen[-1].headers["apikey"] == "svc-key" and seen[-1].headers["authorization"] == "Bearer svc-key"
    created = await r.create_merchant({"id": "mer_2", "email": "c@d.co"})
    assert created["id"] == "mer_2" and seen[-1].headers["prefer"] == "return=representation"
    await r.upsert_invoice("mer_1", {"id": "inv_1", "customer_name": "X", "amount_ngn": 5, "junk": "dropped"})
    body = json.loads(seen[-1].content)
    assert body["merchant_id"] == "mer_1" and "junk" not in body and "on_conflict=id" in str(seen[-1].url)
    assert (await r.list_invoices("mer_1"))[0]["id"] == "inv_1"
    await r.delete_invoice("mer_1", "inv_1")
    assert seen[-1].method == "DELETE" and "merchant_id=eq.mer_1" in str(seen[-1].url)


@pytest.mark.anyio
async def test_choose_repo_falls_back_to_memory_when_tables_missing(monkeypatch):
    monkeypatch.setattr(settings, "supabase_url", "https://x.supabase.co")
    monkeypatch.setattr(settings, "supabase_service_role_key", "svc-key")
    monkeypatch.setattr(settings, "use_supabase_db", True)

    async def down(self):
        return False
    monkeypatch.setattr(repo_mod.SupabaseRepo, "ping", down)
    assert (await repo_mod.choose_repo()).name == "memory"
