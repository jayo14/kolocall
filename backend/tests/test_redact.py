from app.redact import redact_for_remote


def test_ring_drops_name_item_and_join_token():
    out = redact_for_remote("call_ringing", {"call_id": "c", "invoice_id": "i", "customer_name": "Chinedu",
                                              "item_description": "Logo", "join_token": "SECRET", "amount_ngn": 45000,
                                              "status": "RINGING", "ts": "t"})
    assert "SECRET" not in str(out) and "Chinedu" not in str(out) and "Logo" not in str(out)
    assert out["amount_ngn"] == 45000


def test_transcripts_and_traces_carry_no_speech():
    t = redact_for_remote("transcript", {"call_id": "c", "turn": 1, "speaker": "customer", "text": "my bvn is 123"})
    p = redact_for_remote("policy_trace", {"call_id": "c", "turn_id": "turn_01", "verdict": "PASS",
                                           "transcript_customer": "my bvn is 123", "agent_reply_text": "hi"})
    assert "bvn" not in str(t) and "bvn" not in str(p) and "hi" not in str(p)


def test_invoice_update_strips_pii_and_unknown_events_never_leave():
    out = redact_for_remote("invoice_update", {"invoice": {"id": "i", "customer_name": "Bola", "customer_phone": "+234",
                                                            "status": "PROMISED", "amount_ngn": 1}, "kpis": {}})
    assert "Bola" not in str(out) and "+234" not in str(out)
    assert redact_for_remote("audio_level", {"v": 1}) is None
    assert redact_for_remote("something_new", {"secret": 1}) is None
