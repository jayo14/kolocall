"""Tests for the deterministic policy validator (FR-3.1)."""

from decimal import Decimal
from app.models import MerchantPolicy, Invoice, NegotiationProposal, InvoiceStatus
from app.policy import validate_proposal


def _invoice(amount_ngn: float = 45000.0, days_overdue: int = 12) -> Invoice:
    return Invoice(
        id="inv_test",
        customer_name="Chinedu",
        customer_phone="+2348012345678",
        item_description="Logo design",
        amount_ngn=amount_ngn,
        days_overdue=days_overdue,
        status=InvoiceStatus.OVERDUE,
    )


def _policy(min_deposit_pct: float = 50.0, max_extension_days: int = 5) -> MerchantPolicy:
    return MerchantPolicy(
        id="pol_test",
        business_name="Test Studio",
        min_deposit_pct=min_deposit_pct,
        max_extension_days=max_extension_days,
        dispute_keywords=["refund", "damaged", "wrong item", "cancel", "scam"],
    )


def _proposal(
    offered_amount_ngn: float | None = None,
    promised_days: int | None = None,
    dispute_detected: bool = False,
) -> NegotiationProposal:
    return NegotiationProposal(
        intent="offer_partial",
        offered_amount_ngn=offered_amount_ngn,
        promised_date="2026-12-20" if promised_days else None,
        promised_days=promised_days,
        dispute_detected=dispute_detected,
        sentiment="COOPERATIVE",
        language_register="PIDGIN_EN_MIX",
        reply_text="",
    )


def test_pass_when_deposit_meets_floor_and_extension_within_limit():
    inv = _invoice(45000.0)
    pol = _policy(50.0, 5)
    prop = _proposal(offered_amount_ngn=25000.0, promised_days=3)
    audit = validate_proposal(
        turn_id="turn_1",
        transcript_customer="I can pay 25k today",
        proposal=prop,
        invoice=inv,
        policy=pol,
    )
    assert audit.verdict == "PASS"
    assert abs(audit.deposit_ratio_pct - 55.56) < 0.01  # 25000/45000 * 100


def test_blocked_when_deposit_below_floor():
    inv = _invoice(45000.0)
    pol = _policy(50.0, 5)
    prop = _proposal(offered_amount_ngn=10000.0, promised_days=3)
    audit = validate_proposal(
        turn_id="turn_1",
        transcript_customer="I can only pay 10k",
        proposal=prop,
        invoice=inv,
        policy=pol,
    )
    assert audit.verdict == "BLOCKED"
    assert audit.deposit_ratio_pct < 50.0


def test_blocked_when_extension_exceeds_limit():
    inv = _invoice(45000.0)
    pol = _policy(50.0, 5)
    prop = _proposal(offered_amount_ngn=25000.0, promised_days=10)
    audit = validate_proposal(
        turn_id="turn_1",
        transcript_customer="I need 10 days to pay",
        proposal=prop,
        invoice=inv,
        policy=pol,
    )
    assert audit.verdict == "BLOCKED"
    assert audit.within_extension_limit is False


def test_escalated_when_dispute_keyword_present():
    inv = _invoice(45000.0)
    pol = _policy(50.0, 5)
    prop = _proposal(offered_amount_ngn=25000.0, promised_days=3, dispute_detected=False)
    audit = validate_proposal(
        turn_id="turn_1",
        transcript_customer="This is a scam, I want a refund",
        proposal=prop,
        invoice=inv,
        policy=pol,
    )
    assert audit.verdict == "ESCALATED"


def test_escalated_when_proposal_flags_dispute():
    inv = _invoice(45000.0)
    pol = _policy(50.0, 5)
    prop = _proposal(offered_amount_ngn=25000.0, promised_days=3, dispute_detected=True)
    audit = validate_proposal(
        turn_id="turn_1",
        transcript_customer="I want to pay",
        proposal=prop,
        invoice=inv,
        policy=pol,
    )
    assert audit.verdict == "ESCALATED"


def test_dispute_overrides_pass():
    """Dispute forces ESCALATED even when deposit meets floor."""
    inv = _invoice(45000.0)
    pol = _policy(50.0, 5)
    prop = _proposal(offered_amount_ngn=30000.0, promised_days=3)
    audit = validate_proposal(
        turn_id="turn_1",
        transcript_customer="The item was damaged, cancel this",
        proposal=prop,
        invoice=inv,
        policy=pol,
    )
    assert audit.verdict == "ESCALATED"