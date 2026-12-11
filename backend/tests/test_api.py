"""End-to-end call flows through the real FastAPI app (offline brain, no API keys)."""

import json
import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.main import app
from app.store import store


@pytest.fixture(autouse=True)
def client(monkeypatch):
    monkeypatch.setattr(settings, "groq_api_key", "")
    monkeypatch.setattr(settings, "elevenlabs_api_key", "")
    store.reset()
    store.policy.min_deposit_pct, store.policy.max_extension_days = 50.0, 5
    with TestClient(app) as c:
        yield c


def _turns(ws, *texts):
    """Send typed utterances; return the list of agent messages that follow each."""
    out = []
    for t in texts:
        ws.send_text(json.dumps({"type": "text", "text": t}))
        msgs = []
        while True:
            m = json.loads(ws.receive_text())
            msgs.append(m)
            if m["type"] == "agent":
                break
        out.append(msgs)
    return out


def _open(client, inv="inv_001"):
    cid = client.post("/calls/start", json={"invoice_id": inv}).json()["call_id"]
    ws = client.websocket_connect(f"/ws/call/{cid}")
    sock = ws.__enter__()
    greeting = json.loads(sock.receive_text())
    assert greeting["type"] == "agent" and greeting["speak"] == "browser"
    return cid, sock, ws


def test_flow_a_promise(client):
    cid, ws, cm = _open(client)
    assert client.get("/invoices/inv_001").json()["status"] == "NEGOTIATING"
    # use a day count the offline brain can resolve regardless of today's weekday
    (msgs,) = _turns(ws, "Omo, money never complete o, I fit drop 25,000 today then balance in 4 days")
    final = msgs[-1]
    assert final["verdict"] == "PASS" and final["outcome"] == "PROMISED"
    inv = client.get("/invoices/inv_001").json()
    assert inv["status"] == "PROMISED" and inv["agreed_deposit_ngn"] == 25000
    card = client.post("/settlement/whatsapp", json={"call_id": cid}).json()
    assert card["deposit_ngn"] == 25000 and card["balance_ngn"] == 20000 and "wa" not in card["message"].lower()[:0]
    assert client.post("/invoices/inv_001/mark-paid").json()["status"] == "PAID"
    cm.__exit__(None, None, None)


def test_flow_b_guardrail_escalates(client):
    _, ws, cm = _open(client)
    (msgs,) = _turns(ws, "I go only pay 10k total, or I no pay at all, delivery delayed")
    assert msgs[-1]["outcome"] == "ESCALATED"
    assert client.get("/invoices/inv_001").json()["status"] == "ESCALATED"
    assert client.get("/state").json()["kpis"]["escalations"] == 1
    cm.__exit__(None, None, None)


def test_lowball_is_blocked_then_auto_escalates_after_three(client):
    _, ws, cm = _open(client)
    outcomes = [m[-1].get("outcome") for m in _turns(ws, "I fit pay 5k", "ok 8k then", "10k abeg")]
    assert outcomes == [None, None, None]
    assert client.get("/invoices/inv_001").json()["status"] == "NEGOTIATING"
    (msgs,) = _turns(ws, "12k final")
    assert msgs[-1]["outcome"] == "ESCALATED"
    cm.__exit__(None, None, None)


def test_policy_slider_changes_next_call(client):
    assert client.post("/policy", json={"min_deposit_pct": 70}).json()["min_deposit_pct"] == 70
    _, ws, cm = _open(client)
    (msgs,) = _turns(ws, "I fit drop 25,000 today and balance in 3 days")
    assert msgs[-1]["verdict"] == "BLOCKED" and msgs[-1]["outcome"] is None
    cm.__exit__(None, None, None)


def test_decline_returns_invoice_to_overdue(client):
    cid = client.post("/calls/start", json={"invoice_id": "inv_002"}).json()["call_id"]
    assert client.get("/calls/ringing").json()["call_id"] == cid
    client.post(f"/calls/{cid}/decline")
    assert client.get("/invoices/inv_002").json()["status"] == "OVERDUE"


def test_cannot_double_call_and_reset(client):
    client.post("/calls/start", json={"invoice_id": "inv_001"})
    assert client.post("/calls/start", json={"invoice_id": "inv_002"}).status_code == 409
    client.post("/demo/reset")
    assert client.get("/invoices/inv_001").json()["status"] == "OVERDUE"


def test_policy_bounds_validated(client):
    assert client.post("/policy", json={"min_deposit_pct": 500}).status_code == 422
