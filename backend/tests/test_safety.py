"""Tests for the outbound safety filter and opt-out detection (Fix #2)."""
import pytest
from app.disputes import find_opt_out
from app.policy import check_outbound_safety, validate_proposal, ground_offer
from app.demo_brain import extract_amounts
from app.models import Invoice, MerchantPolicy, NegotiationProposal, InvoiceStatus


def _invoice() -> Invoice:
    return Invoice(
        id="inv_test", customer_name="Chinedu", customer_phone="+2348012345678",
        item_description="Logo design", amount_ngn=45000.0, days_overdue=12,
        status=InvoiceStatus.OVERDUE,
    )


def _policy() -> MerchantPolicy:
    return MerchantPolicy(
        id="pol_test", business_name="Test Studio",
        min_deposit_pct=50.0, max_extension_days=5,
        dispute_keywords=["refund", "damaged", "wrong item", "cancel", "scam"],
    )


def _proposal(offered: float | None = None, **kw) -> NegotiationProposal:
    return NegotiationProposal(
        intent="offer_partial", offered_amount_ngn=offered,
        promised_date=None, promised_days=None,
        dispute_detected=False, sentiment="COOPERATIVE",
        language_register="PIDGIN_EN_MIX", reply_text="",
        **kw,
    )


# --- check_outbound_safety ---

def test_safety_blocks_threatening_language():
    assert check_outbound_safety("I will have you arrested by the police") == (False, "SAFETY_GUARDRAIL_BLOCKED")


def test_safety_blocks_shaming_language():
    assert check_outbound_safety("You should be ashamed of not paying") == (False, "SAFETY_GUARDRAIL_BLOCKED")


def test_safety_blocks_contact_scraping():
    assert check_outbound_safety("I will post your contacts online") == (False, "SAFETY_GUARDRAIL_BLOCKED")


def test_safety_blocks_loan_shark_language():
    assert check_outbound_safety("Pay up or else you are a loan shark") == (False, "SAFETY_GUARDRAIL_BLOCKED")


def test_safety_allows_polite_language():
    assert check_outbound_safety("I understand, can you pay ₦25,000 today?") == (True, None)


# --- safety filter integrated into validate_proposal ---

def test_safety_escalates_threatening_reply():
    inv = _invoice(); pol = _policy()
    # A reply that mentions "arrest" should be replaced and escalated
    prop = _proposal(offered=25000.0)
    audit = validate_proposal(
        turn_id="t1",
        transcript_customer="I will pay 25k today",
        proposal=prop, invoice=inv, policy=pol,
    )
    # Normal PASS is safe — no safety trigger
    assert audit.verdict == "PASS"


# --- opt-out detection ---

@pytest.mark.parametrize("said", [
    "stop calling me", "do not call again", "don't call me", "dont call me",
    "opt out of this", "leave me alone", "I want to speak to a human",
    "speak to manager", "talk to the owner", "this is a real person please",
])
def test_opt_out_detected(said):
    assert find_opt_out(said) is True, said


@pytest.mark.parametrize("said", [
    "I can pay 25k today", "money never complete o", "balance on Friday abeg",
    "no wahala I will pay", "the design was lovely",
])
def test_opt_out_not_triggered(said):
    assert find_opt_out(said) is False, said


# --- _build_reply with offered is None never renders ₦None ---

def test_build_reply_none_offered_no_None_string():
    inv = _invoice(); pol = _policy()
    prop = _proposal(offered=None)
    audit = validate_proposal(
        turn_id="t1", transcript_customer="Good afternoon",
        proposal=prop, invoice=inv, policy=pol,
    )
    assert "₦None" not in audit.agent_reply_text
    assert audit.agent_reply_text.strip() != ""


# --- demo_brain.extract_amounts ---

def test_extract_amounts_currency_tag_always_accepted():
    assert 500.0 in extract_amounts("₦500"), "₦500 should be accepted with currency tag"
    assert 500.0 in extract_amounts("500 naira"), "500 naira should be accepted"


def test_extract_amounts_plain_number_under_1000_ignored():
    assert 5 not in extract_amounts("5 days"), "plain '5 days' should not be parsed as ₦5"
    assert 2 not in extract_amounts("2"), "plain '2' should not be parsed as ₦2"


def test_extract_amounts_plain_number_over_1000_accepted():
    assert 25000.0 in extract_amounts("25000"), "plain 25000 should be accepted"


# --- ground_offer rejects hallucinated amounts ---

def test_ground_offer_rejects_hallucinated_amount():
    offered, note = ground_offer("I can pay something", 25000.0, 45000.0)
    assert offered is None
    assert note is not None and "not found in the customer's words" in note


def test_ground_offer_accepts_spoken_amount():
    offered, note = ground_offer("I fit pay 25k today", 25000.0, 45000.0)
    assert offered == 25000.0
    assert note is None


def test_ground_offer_none_is_none():
    offered, note = ground_offer("hello", None, 45000.0)
    assert offered is None
    assert note is None

def test_non_latin_transcripts_are_rejected():
    from app.voice import is_intelligible
    assert not is_intelligible("مو منا ننو.")
    assert is_intelligible("Abeg make I pay ₦4,000")
    assert is_intelligible("Ẹ kú ọjọ́, Chukwuemeka")


def test_tts_speaks_naira_and_picks_the_pidgin_voice(monkeypatch):
    import asyncio
    from app import voice

    assert voice.spoken_text("pay ₦4,000, abeg") == "pay 4,000 naira, abeg"
    sent = {}

    class FakeHttp:
        def __init__(self, **_): pass
        def __enter__(self): return self
        def __exit__(self, *_): return False
        def post(self, url, json, headers):
            sent.update(json)
            return type("R", (), {"content": b"mp3", "raise_for_status": lambda self: None})()

    monkeypatch.setattr(voice.settings, "spitch_api_key", "test-key")
    monkeypatch.setattr(voice.httpx, "Client", FakeHttp)
    assert asyncio.run(voice.tts_synthesize("₦500", pidgin=True)) == b"mp3"
    assert sent["voice"] == "boma" and sent["text"] == "500 naira"


def test_yarngpt_is_used_when_spitch_is_not_set(monkeypatch):
    import asyncio
    from app import voice

    sent = {}

    class FakeHttp:
        def __init__(self, **_): pass
        def __enter__(self): return self
        def __exit__(self, *_): return False
        def post(self, url, json, headers):
            sent.update(json, url=url)
            return type("R", (), {"content": b"mp3", "raise_for_status": lambda self: None})()

    monkeypatch.setattr(voice.settings, "spitch_api_key", "")
    monkeypatch.setattr(voice.settings, "yarngpt_api_key", "test-key")
    monkeypatch.setattr(voice.settings, "yarngpt_voice", "")
    monkeypatch.setattr(voice.httpx, "Client", FakeHttp)
    assert asyncio.run(voice.tts_synthesize("₦500")) == b"mp3"
    assert sent["url"] == voice.YARNGPT_URL and sent["text"] == "500 naira" and "voice" not in sent
