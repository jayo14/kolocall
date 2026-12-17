"""Tests for the zero-friction demo sandbox endpoint POST /auth/demo."""
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def _post_demo():
    return client.post("/auth/demo")


def test_demo_creates_workspace_with_4_invoices():
    r = _post_demo()
    assert r.status_code == 200, r.text
    body = r.json()
    assert "token" in body
    assert "merchant" in body
    assert body["merchant"]["business_name"] == "Okapi Creative Studio (Demo)"
    assert body["pair_code"] and len(body["pair_code"]) == 6
    assert body["invoices_seeded"] == 4


def test_demo_token_is_valid_for_state():
    r = _post_demo()
    body = r.json()
    headers = {"Authorization": f"Bearer {body['token']}"}
    s = client.get("/state", headers=headers)
    assert s.status_code == 200, s.text
    state = s.json()
    assert len(state["invoices"]) == 4
    names = {i["customer_name"] for i in state["invoices"]}
    assert names == {"Chinedu", "Sister Bola", "Tunde", "Ada"}
    assert state["pair_code"] == body["pair_code"]


def test_demo_is_isolated_per_call():
    r1 = _post_demo(); r2 = _post_demo()
    assert r1.json()["merchant"]["id"] != r2.json()["merchant"]["id"]
    assert r1.json()["pair_code"] != r2.json()["pair_code"]


def test_demo_rate_limit():
    # 12 should succeed, 13th should be 429
    codes = []
    for i in range(13):
        codes.append(_post_demo().status_code)
    assert codes.count(200) == 12
    assert codes[-1] == 429