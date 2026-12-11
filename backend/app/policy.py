"""Deterministic policy validator (FR-3.1).

Pure Python, no LLM. Every LLM-proposed commitment passes through here BEFORE the
agent speaks a confirmation, so the model can never promise a discount, an
over-long extension, or wave away a dispute.
"""

import re
from typing import List

from .demo_brain import extract_amounts
from .models import Invoice, MerchantPolicy, NegotiationProposal, PolicyAudit

# Always-on triggers from the PRD; merchant keywords are merged on top.
DISPUTE_TRIGGERS = [
    "refund", "damaged", "wrong item", "cancel", "scam",
    "delivery delayed", "delayed delivery", "never received", "fraud",
]

_MONEY_IN_TEXT = re.compile(r"[\d₦]|naira|\bk\b", re.IGNORECASE)
_HONORIFICS = {"sister", "brother", "mr", "mrs", "aunty", "uncle"}


def _has_dispute_trigger(text: str, keywords: List[str]) -> bool:
    lowered = text.lower()
    return any(kw.lower() in lowered for kw in {*DISPUTE_TRIGGERS, *keywords})


_FULL_PAYMENT = re.compile(r"\b(in full|full (amount|payment)|everything|all of it|the whole|entire)\b", re.I)


def ground_offer(transcript: str, offered: float | None, invoice_amount: float) -> tuple[float | None, str | None]:
    """The LLM only *extracts*; a number it reports must be one the customer actually said.

    Returns (offered_or_None, note). An ungrounded amount (hallucinated or injected
    through the transcript) is dropped, so it can never become a commitment.
    """
    if offered is None:
        return None, None
    if any(abs(a - offered) < 1.0 for a in extract_amounts(transcript)):
        return offered, None
    if abs(offered - invoice_amount) < 1.0 and _FULL_PAYMENT.search(transcript):
        return offered, None
    return None, f"amount ₦{offered:,.0f} reported by the model was not found in the customer's words; ignored"


def _address(invoice: Invoice) -> str:
    parts = invoice.customer_name.split()
    if not parts:
        return "there"
    return " ".join(parts[:2]) if parts[0].lower() in _HONORIFICS and len(parts) > 1 else parts[0]


def validate_proposal(
    *,
    turn_id: str,
    transcript_customer: str,
    proposal: NegotiationProposal,
    invoice: Invoice,
    policy: MerchantPolicy,
    force_escalate: str | None = None,
) -> PolicyAudit:
    reasons: List[str] = []
    verdict = "PASS"
    if force_escalate:
        verdict = "ESCALATED"
        reasons.append(force_escalate)

    # Dispute escalation: forced regardless of the LLM's tone.
    dispute = proposal.dispute_detected or _has_dispute_trigger(
        transcript_customer, policy.dispute_keywords
    )
    if dispute:
        verdict = "ESCALATED"
        reasons.append("dispute keyword detected in customer utterance")

    amount = invoice.amount_ngn
    grounded, note = ground_offer(transcript_customer, proposal.offered_amount_ngn, amount)
    if note:
        reasons.append(note)
        proposal = proposal.model_copy(update={"offered_amount_ngn": None})
    min_required = amount * policy.min_deposit_pct / 100.0
    offered = proposal.offered_amount_ngn
    if offered is not None and offered <= 0:
        offered = None
    ratio = (offered / amount * 100.0) if offered is not None and amount > 0 else 0.0

    if offered is not None and offered + 1e-6 < min_required:
        if verdict != "ESCALATED":
            verdict = "BLOCKED"
        reasons.append(
            f"offered ₦{offered:,.0f} ({ratio:.1f}%) below deposit floor "
            f"₦{min_required:,.0f} ({policy.min_deposit_pct:g}%)"
        )

    paying_in_full = offered is not None and offered >= amount
    days = proposal.promised_days
    if days is not None and days < 0:
        days = 0
    within_ext = True
    if days is not None and not paying_in_full:
        within_ext = days <= policy.max_extension_days
        if not within_ext:
            if verdict != "ESCALATED":
                verdict = "BLOCKED"
            reasons.append(
                f"balance in {days} days exceeds max extension of {policy.max_extension_days} days"
            )

    has_date = days is not None or bool(proposal.promised_date)
    is_commitment = verdict == "PASS" and offered is not None and (paying_in_full or has_date)
    balance = max(amount - offered, 0.0) if offered is not None else None
    if verdict == "PASS":
        if is_commitment:
            reasons.append(
                f"deposit {ratio:.1f}% ≥ {policy.min_deposit_pct:g}% floor; "
                f"balance within {policy.max_extension_days}-day window"
            )
        else:
            reasons.append("no binding commitment yet")

    reply = _build_reply(
        verdict=verdict, proposal=proposal, invoice=invoice, policy=policy,
        offered=offered, balance=balance or 0.0, is_commitment=is_commitment,
        paying_in_full=paying_in_full, over_ext=not within_ext,
    )

    return PolicyAudit(
        turn_id=turn_id,
        transcript_customer=transcript_customer,
        extracted_terms=proposal,
        deposit_ratio_pct=ratio,
        min_required_pct=policy.min_deposit_pct,
        within_extension_limit=within_ext,
        verdict=verdict,
        is_commitment=is_commitment,
        balance_ngn=balance,
        reasons=reasons,
        agent_reply_text=reply,
    )


def _build_reply(*, verdict, proposal, invoice, policy, offered, balance, is_commitment,
                 paying_in_full, over_ext) -> str:
    name = _address(invoice)
    biz = policy.business_name

    if verdict == "ESCALATED":
        return (
            f"I hear you, {name}, and I'm sorry for the stress. I can't change anything on this call, "
            f"so I'll pass this straight to {biz} to review personally, and they'll reach out to you. "
            f"Thank you for your time."
        )

    if verdict == "BLOCKED":
        floor = invoice.amount_ngn * policy.min_deposit_pct / 100.0
        if over_ext and (offered is None or offered >= floor):
            return (
                f"No wahala, {name}, I understand. But the balance must come within "
                f"{policy.max_extension_days} days. Can you do that, or should I flag it for {biz}?"
            )
        return (
            f"I understand, {name}, but I can't accept ₦{offered:,.0f} as the deposit. "
            f"The minimum is ₦{floor:,.0f}, that's {policy.min_deposit_pct:g}% of the "
            f"₦{invoice.amount_ngn:,.0f}. Abeg, can you do that today?"
        )

    if is_commitment:
        if paying_in_full:
            return (
                f"That's great, {name}. ₦{offered:,.0f} in full clears everything. "
                f"I'm sending your payment link to WhatsApp right now."
            )
        when = f" on {proposal.promised_date}" if proposal.promised_date else ""
        return (
            f"No wahala at all, {name}. ₦{offered:,.0f} today works, with the "
            f"₦{balance:,.0f} balance{when}. I'm sending your payment link to WhatsApp right now."
        )

    if offered is not None:  # deposit is fine but no balance date yet
        return (
            f"₦{offered:,.0f} today is fine, {name}. When exactly can you clear the "
            f"₦{balance:,.0f} balance? It has to be within {policy.max_extension_days} days."
        )

    # No money on the table: keep the LLM's warm reply unless it tries to state numbers.
    text = (proposal.reply_text or "").strip()
    if text and not _MONEY_IN_TEXT.search(text):
        return text
    return (
        f"Hello {name}, this is KoloCall for {biz}. Your ₦{invoice.amount_ngn:,.0f} invoice is "
        f"{invoice.days_overdue} days overdue. How much can you pay today?"
    )
