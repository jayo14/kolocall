from typing import List
from .models import MerchantPolicy, Invoice, NegotiationProposal, PolicyAudit


DISPUTE_TRIGGERS = ["refund", "damaged", "wrong item", "cancel", "scam"]


def _has_dispute_trigger(text: str, keywords: List[str]) -> bool:
    lowered = text.lower()
    return any(kw.lower() in lowered for kw in keywords)


def validate_proposal(
    *,
    turn_id: str,
    transcript_customer: str,
    proposal: NegotiationProposal,
    invoice: Invoice,
    policy: MerchantPolicy,
) -> PolicyAudit:
    """
    Deterministic policy validator. Runs BEFORE the agent speaks confirmation.
    Pure Python — no LLM involved — so it cannot be hallucinated around.
    """
    reasons: List[str] = []
    verdict = "PASS"

    # --- Dispute Escalation Rule (FR-3.1) ---
    # Any utterance containing dispute triggers forces ESCALATE regardless of LLM tone.
    dispute_detected = proposal.dispute_detected or _has_dispute_trigger(
        transcript_customer, policy.dispute_keywords
    )
    if dispute_detected:
        verdict = "ESCALATED"
        reasons.append("dispute keyword detected in customer utterance")

    # --- Deposit Floor Check (FR-3.1) ---
    min_required = invoice.amount_ngn * (policy.min_deposit_pct / 100.0)
    deposit_ratio_pct = 0.0
    if proposal.offered_amount_ngn is not None and invoice.amount_ngn > 0:
        deposit_ratio_pct = (proposal.offered_amount_ngn / invoice.amount_ngn) * 100.0

    if proposal.offered_amount_ngn is not None:
        if proposal.offered_amount_ngn < min_required:
            if verdict != "ESCALATED":
                verdict = "BLOCKED"
            reasons.append(
                f"offered ₦{proposal.offered_amount_ngn:,.0f} ({deposit_ratio_pct:.1f}%) "
                f"below minimum deposit floor ₦{min_required:,.0f} ({policy.min_deposit_pct}%)"
            )

    # --- Extension Window Check (FR-3.1) ---
    min_required_pct = (min_required / invoice.amount_ngn) * 100.0 if invoice.amount_ngn > 0 else 0.0
    within_extension_limit = True
    if proposal.promised_days is not None:
        within_extension_limit = proposal.promised_days <= policy.max_extension_days
        if not within_extension_limit:
            if verdict != "ESCALATED":
                verdict = "BLOCKED"
            reasons.append(
                f"promised {proposal.promised_days} days exceeds max extension "
                f"{policy.max_extension_days} days"
            )

    # --- Build agent reply based on verdict ---
    agent_reply_text = _build_reply(
        verdict=verdict,
        proposal=proposal,
        invoice=invoice,
        policy=policy,
        deposit_ratio_pct=deposit_ratio_pct,
    )

    return PolicyAudit(
        turn_id=turn_id,
        transcript_customer=transcript_customer,
        extracted_terms=proposal,
        deposit_ratio_pct=deposit_ratio_pct,
        min_required_pct=min_required_pct,
        within_extension_limit=within_extension_limit,
        verdict=verdict,
        agent_reply_text=agent_reply_text,
    )


def _build_reply(
    *,
    verdict: str,
    proposal: NegotiationProposal,
    invoice: Invoice,
    policy: MerchantPolicy,
    deposit_ratio_pct: float,
) -> str:
    """Generate the verbal reply the agent speaks, consistent with the verdict."""
    name = invoice.customer_name.split()[0] if invoice.customer_name else "there"

    if verdict == "ESCALATED":
        return (
            f"I understand, {name}. I'm not able to adjust that on this call. "
            f"I'll let {policy.business_name} review this directly and get back to you. "
            f"Your invoice of ₦{invoice.amount_ngn:,.0f} has been flagged for escalation."
        )

    if verdict == "BLOCKED":
        if proposal.dispute_detected:
            return (
                f"No wahala, {name}. I hear you, but I can't accept that offer on this call. "
                f"I'll flag this for {policy.business_name} to review directly."
            )
        return (
            f"Sorry {name}, I can't agree to ₦{proposal.offered_amount_ngn:,.0f} upfront. "
            f"Our policy requires at least {policy.min_deposit_pct}% (₦{invoice.amount_ngn * policy.min_deposit_pct / 100:,.0f}) "
            f"as a deposit. Would you be able to meet that, or shall I escalate to {policy.business_name}?"
        )

    # verdict == PASS
    balance = invoice.amount_ngn - (proposal.offered_amount_ngn or 0)
    date_part = f" with the balance of ₦{balance:,.0f} on {proposal.promised_date}" if proposal.promised_date else ""
    return (
        f"No wahala at all, {name}. ₦{proposal.offered_amount_ngn:,.0f} today works{date_part}. "
        f"I'm sending your payment link to WhatsApp right now."
    )