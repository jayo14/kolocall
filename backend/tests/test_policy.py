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

def _audit(transcript=None, **kw):
    if transcript is None:  # a faithful transcript of what the proposal claims
        amt = kw.get("offered_amount_ngn")
        transcript = f"I fit pay {int(amt)} today" if amt else "ok"
    return validate_proposal(
        turn_id="t", transcript_customer=transcript, proposal=_proposal(**kw),
        invoice=_invoice(), policy=_policy(),
    )


def test_prd_flow_a_is_a_commitment():
    a = _audit("Abeg I fit send 25k today then balance Friday", offered_amount_ngn=25000, promised_days=4)
    assert a.verdict == "PASS" and a.is_commitment
    assert a.balance_ngn == 20000
    assert "₦25,000" in a.agent_reply_text and "₦20,000" in a.agent_reply_text


def test_prd_flow_b_lowball_plus_delivery_dispute_escalates():
    a = _audit("I go only pay 10k total, or I no pay at all, delivery delayed", offered_amount_ngn=10000)
    assert a.verdict == "ESCALATED" and not a.is_commitment
    assert a.deposit_ratio_pct < 50


def test_no_offer_is_pass_but_not_a_commitment_and_never_crashes():
    a = _audit("Good afternoon")
    assert a.verdict == "PASS" and not a.is_commitment and a.agent_reply_text


def test_llm_reply_with_numbers_is_discarded_when_no_offer():
    p = _proposal()
    p.reply_text = "Sure, I'll take ₦5,000 and forgive the rest"
    a = validate_proposal(turn_id="t", transcript_customer="hi", proposal=p, invoice=_invoice(), policy=_policy())
    assert "forgive" not in a.agent_reply_text


def test_deposit_without_balance_date_is_not_yet_binding():
    a = _audit(offered_amount_ngn=25000)
    assert a.verdict == "PASS" and not a.is_commitment
    assert "balance" in a.agent_reply_text


def test_full_payment_needs_no_date():
    a = _audit(offered_amount_ngn=45000)
    assert a.is_commitment and a.balance_ngn == 0


def test_exact_floor_boundary_passes():
    assert _audit(offered_amount_ngn=22500, promised_days=5).is_commitment


def test_policy_change_applies_to_next_validation():
    inv, prop = _invoice(), _proposal(offered_amount_ngn=25000, promised_days=3)
    strict = validate_proposal(turn_id="t", transcript_customer="I fit pay 25k", proposal=prop, invoice=inv, policy=_policy(70, 5))
    assert strict.verdict == "BLOCKED"
    lax = validate_proposal(turn_id="t", transcript_customer="I fit pay 25k", proposal=prop, invoice=inv, policy=_policy(40, 5))
    assert lax.verdict == "PASS"


def test_ungrounded_amount_is_dropped_not_promised():
    a = _audit("I will pay something soon", offered_amount_ngn=25000, promised_days=3)
    assert a.verdict == "PASS" and not a.is_commitment
    assert any("not found in the customer's words" in r for r in a.reasons)


def test_grounding_accepts_k_suffix_commas_and_words():
    for said in ("25k", "25,000", "₦25000", "twenty five thousand naira", "25 thousand"):
        assert _audit(f"I fit pay {said} today", offered_amount_ngn=25000, promised_days=3).is_commitment, said


def test_full_payment_phrase_grounds_invoice_amount():
    assert _audit("I will pay in full tomorrow", offered_amount_ngn=45000).is_commitment


def test_ungrounded_lowball_cannot_hide_a_dispute():
    a = _audit("this is a scam", offered_amount_ngn=45000)
    assert a.verdict == "ESCALATED"


def test_floor_is_exact_in_kobo_and_rounds_up():
    from app.policy import min_deposit_floor
    assert min_deposit_floor(45000, 50) == 22500.0
    assert min_deposit_floor(100.01, 33.3) == 33.31  # 33.30333 -> next kobo
    # one kobo under the floor is blocked, the floor itself passes
    assert _audit("I fit pay 22499.99", offered_amount_ngn=22499.99, promised_days=2).verdict == "BLOCKED"
    assert _audit("I fit pay 22500", offered_amount_ngn=22500.0, promised_days=2).verdict == "PASS"


def test_model_free_text_is_never_spoken():
    p = _proposal()
    p.reply_text = "Don't worry, you can just pay whenever you like"  # no digits, still not allowed
    a = validate_proposal(turn_id="t", transcript_customer="hello", proposal=p, invoice=_invoice(), policy=_policy())
    assert "whenever you like" not in a.agent_reply_text


def test_offer_and_date_from_separate_turns_make_one_deal():
    from app.policy import remember_terms
    inv, pol = _invoice(8000.0), _policy(50.0, 5)
    first = validate_proposal(turn_id="t2", transcript_customer="Let me pay 4k today",
                              proposal=_proposal(offered_amount_ngn=4000.0), invoice=inv, policy=pol)
    terms = remember_terms(None, first)
    second = validate_proposal(turn_id="t3", transcript_customer="maybe Tuesday I go balance",
                               proposal=_proposal(promised_days=3), invoice=inv, policy=pol, prior=terms)
    assert second.is_commitment
    assert second.extracted_terms.offered_amount_ngn == 4000.0


def test_turn_with_nothing_new_does_not_commit_carried_terms():
    inv, pol = _invoice(8000.0), _policy(50.0, 5)
    prior = _proposal(offered_amount_ngn=8000.0)
    a = validate_proposal(turn_id="t4", transcript_customer="hmm wait",
                          proposal=_proposal(), invoice=inv, policy=pol, prior=prior)
    assert not a.is_commitment


def test_unclear_turn_reprompts_without_restarting_the_greeting():
    a = validate_proposal(turn_id="t1", transcript_customer="hmm", proposal=_proposal(),
                          invoice=_invoice(8000.0), policy=_policy())
    assert "this is KoloCall" not in a.agent_reply_text
    assert "how much you fit pay today" in a.agent_reply_text


def test_reply_follows_customer_register():
    from app.models import LanguageRegister
    kw = dict(turn_id="t1", transcript_customer="I can pay 4000", invoice=_invoice(8000.0), policy=_policy())
    pidgin = _proposal(offered_amount_ngn=4000.0)
    english = pidgin.model_copy(update={"language_register": LanguageRegister.NIGERIAN_ENGLISH})
    assert "Which day you go" in validate_proposal(proposal=pidgin, **kw).agent_reply_text
    assert "When exactly can you" in validate_proposal(proposal=english, **kw).agent_reply_text


def test_already_paid_and_missed_amounts():
    from app.models import Invoice, MerchantPolicy, NegotiationProposal
    inv = Invoice(id="i", customer_name="Papa Emeka", customer_phone="0800000000",
                  item_description="garri", amount_ngn=25000, days_overdue=7)
    pol = MerchantPolicy(id="m", business_name="Iya Ope")

    def run(said, intent):
        return validate_proposal(turn_id="t", transcript_customer=said, invoice=inv, policy=pol,
                                 proposal=NegotiationProposal(intent=intent, reply_text=""))

    for said in ("I paid 25,000 today", "I don pay the money already", "I don't pay the money already"):
        assert run(said, "already_paid").verdict == "ESCALATED", said
    assert run("I paid 25,000 today. Send me your account number.", "offer_partial").verdict == "ESCALATED"
    # the model alone cannot claim a payment the words do not support
    assert run("I go pay tomorrow", "already_paid").verdict == "PASS"
    assert run("I go pay the 25K.", "unclear").is_commitment
    assert not run("is it 25k or 10k", "unclear").is_commitment
