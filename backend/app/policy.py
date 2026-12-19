"""Deterministic policy validator (FR-3.1).

Pure Python, no LLM. Every LLM-proposed commitment passes through here BEFORE the
agent speaks a confirmation, so the model can never promise a discount, an
over-long extension, or wave away a dispute.
"""

import re
from decimal import Decimal, ROUND_CEILING
from typing import List

from . import languages
from .demo_brain import detect_intent, extract_amounts
from .disputes import find_dispute, find_opt_out, find_refusal
from .models import Invoice, LanguageRegister, MerchantPolicy, NegotiationProposal, PolicyAudit

# "I can pay half" names an amount without saying a number
_HALF = re.compile(r"\b(pay|drop|give|send|do|manage|balance)( you| am)? half\b|\bhalf (now|today|first|of (it|am|the money))\b", re.I)
_HONORIFICS = {"sister", "brother", "mr", "mrs", "aunty", "uncle", "iya", "baba", "mama", "papa", "mummy", "daddy", "oga", "alhaji", "alhaja", "chief"}


_FULL_PAYMENT = re.compile(r"\b(in full|full (amount|payment)|everything|all of it|the whole|entire)\b", re.I)

# The customer's own words for "the money has gone already" ("I don pay" is often transcribed "I don't pay")
_PAID = re.compile(r"\b(i(['’]ve| have)?( already| just)? (paid|sent|transferred)|don (pay|send|transfer)"
                   r"|already (paid|sent|transferred)|pa(y|id) [\w ]{0,20}already)\b", re.I)
_PROMISE = re.compile(r"\b(i|we)( go| fit| will| can| wan| want to|['’]ll) (pay|drop|send|give|transfer|balance)\b", re.I)


def says_already_paid(text: str) -> bool:
    return bool(_PAID.search(text))


# Outbound safety: deterministic blocklist for anything the agent is about to say.
# Coercive, threatening, shaming, or contact-scraping language is never allowed.
_UNSAFE = (
    "arrest", "police", "jail", "court threat", "sue you", "shame",
    "post your", "expose", "contacts", "family", "friends", "blacklist",
    "bvn", "curse", "or else", "loan shark",
)
_UNSAFE_RE = re.compile("|".join(re.escape(w) for w in _UNSAFE), re.I)


def check_outbound_safety(text: str) -> tuple[bool, str | None]:
    """Return (is_safe, reason). If unsafe, the reply must be replaced and escalated."""
    if _UNSAFE_RE.search(text or ""):
        return False, "SAFETY_GUARDRAIL_BLOCKED"
    return True, None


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


def _kobo(naira: float) -> int:
    """Integer kobo, so comparisons are exact (no float epsilon games)."""
    return int((Decimal(str(naira)) * 100).to_integral_value())


def min_deposit_floor(amount_ngn: float, pct: float) -> float:
    """Smallest acceptable deposit, rounded UP to the next kobo."""
    kobo = (Decimal(str(amount_ngn)) * 100 * Decimal(str(pct)) / 100).to_integral_value(rounding=ROUND_CEILING)
    return float(kobo / 100)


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
    prior: NegotiationProposal | None = None,
    lang: str = "en",
    accepted: float | None = None,
) -> PolicyAudit:
    """`prior` holds terms already validated earlier in the same call, so a deposit
    named in one turn and a date named in the next add up to one deal."""
    reasons: List[str] = []
    verdict = "PASS"
    if force_escalate:
        verdict = "ESCALATED"
        reasons.append(force_escalate)

    # Asking for a person, or refusing to pay, always ends with the owner, whatever the model thinks.
    if verdict != "ESCALATED" and find_opt_out(transcript_customer):
        verdict = "ESCALATED"
        reasons.append("customer asked to stop or to speak to a person")
    elif verdict != "ESCALATED" and find_refusal(transcript_customer):
        verdict = "ESCALATED"
        reasons.append("customer refused to pay or complained about delivery")

    # Dispute escalation: forced regardless of the LLM's tone.
    hit = find_dispute(transcript_customer, policy.dispute_keywords)
    dispute = proposal.dispute_detected or hit is not None
    if dispute and verdict != "ESCALATED":
        verdict = "ESCALATED"
        reasons.append(f"dispute keyword “{hit}” detected in customer utterance" if hit
                       else "model flagged a dispute (escalating conservatively)")

    # their words must say it; the model's reading is only needed when a promise is in there too
    already_paid = says_already_paid(transcript_customer) and (
        proposal.intent == "already_paid" or not _PROMISE.search(transcript_customer))
    if already_paid and verdict != "ESCALATED":
        verdict = "ESCALATED"
        reasons.append("customer says they have already paid; check before asking again")

    amount = invoice.amount_ngn
    grounded, note = ground_offer(transcript_customer, proposal.offered_amount_ngn, amount)
    if note:
        reasons.append(note)
        proposal = proposal.model_copy(update={"offered_amount_ngn": None})
    if proposal.offered_amount_ngn is None:
        # a "yes" to the amount we just named, or "half": both are the customer's own words
        named = accepted or (round(amount / 2, 2) if _HALF.search(transcript_customer) else None)
        # "I go pay the 25K": one amount with a plain promise counts even if the model missed it
        said = set(extract_amounts(transcript_customer))
        if not named and len(said) == 1 and _PROMISE.search(transcript_customer):
            named = said.pop()
        if named:
            proposal = proposal.model_copy(update={"offered_amount_ngn": named})
    if prior is not None:
        said_amount = (proposal.offered_amount_ngn or 0) > 0
        said_date = proposal.promised_days is not None or bool(proposal.promised_date)
        # Only carry terms into a turn that adds something: silence never seals a deal.
        if said_amount or said_date:
            carried = {}
            if not said_amount:
                carried["offered_amount_ngn"] = prior.offered_amount_ngn
            if not said_date:
                carried["promised_days"] = prior.promised_days
                carried["promised_date"] = prior.promised_date
            proposal = proposal.model_copy(update=carried)
    min_required = min_deposit_floor(amount, policy.min_deposit_pct)
    offered = proposal.offered_amount_ngn
    if offered is not None and offered <= 0:
        offered = None
    ratio = (offered / amount * 100.0) if offered is not None and amount > 0 else 0.0

    if offered is not None and _kobo(offered) < _kobo(min_required):
        if verdict != "ESCALATED":
            verdict = "BLOCKED"
        reasons.append(
            f"offered ₦{offered:,.0f} ({ratio:.1f}%) below deposit floor "
            f"₦{min_required:,.0f} ({policy.min_deposit_pct:g}%)"
        )

    paying_in_full = offered is not None and _kobo(offered) >= _kobo(amount)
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
        carried_offer=prior.offered_amount_ngn if prior else None,
        lang=lang, already_paid=already_paid, intent=detect_intent(transcript_customer) or proposal.intent,
    )

    # Outbound safety filter: never let a coercive/threatening/shaming reply reach TTS.
    safe, safety_reason = check_outbound_safety(reply)
    if not safe:
        verdict = "ESCALATED"
        reasons.append(safety_reason)
        reply = (
            "I want to keep this respectful. I am pausing this call and asking "
            "the business owner to follow up with you directly."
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


def remember_terms(prior: NegotiationProposal | None, audit: PolicyAudit) -> NegotiationProposal | None:
    """Terms to carry to the next turn. Rejected offers and dates are never kept."""
    if audit.verdict != "PASS":
        return prior
    new = audit.extracted_terms
    if prior is None:
        return new
    update = {}
    if new.offered_amount_ngn is not None:
        update["offered_amount_ngn"] = new.offered_amount_ngn
    if new.promised_days is not None or new.promised_date:
        update.update(promised_days=new.promised_days, promised_date=new.promised_date)
    return prior.model_copy(update=update)


def rephrase(invoice: Invoice, policy: MerchantPolicy, pidgin: bool) -> str:
    """Used instead of saying the very same "I no catch that" twice in a row."""
    least = f"₦{min_deposit_floor(invoice.amount_ngn, policy.min_deposit_pct):,.0f}"
    if pidgin:
        return f"Make we do am simple, {_address(invoice)}. You fit pay {least} today? Answer yes or no."
    return f"Let's keep it simple, {_address(invoice)}. Can you pay {least} today? Yes or no."


def _build_reply(*, verdict, proposal, invoice, policy, offered, balance, is_commitment,
                 paying_in_full, over_ext, carried_offer=None, lang="en", intent="",
                 already_paid=False) -> str:
    """Fixed, audited wording only, in the register the customer is using."""
    name = _address(invoice)
    biz = policy.business_name
    pidgin = proposal.language_register == LanguageRegister.PIDGIN_EN_MIX
    say = lambda pcm, en: pcm if pidgin else en  # noqa: E731

    if lang in languages.LOCAL:
        floor = min_deposit_floor(invoice.amount_ngn, policy.min_deposit_pct)
        values = {"name": name, "biz": biz, "days": policy.max_extension_days, "floor": float(floor),
                  "amount": float(invoice.amount_ngn), "offered": float(offered or 0), "balance": float(balance)}
        if verdict == "ESCALATED":
            key = "escalated"
        elif verdict == "BLOCKED":
            key = "too_long" if over_ext and (offered is None or offered >= floor) else "too_low"
            values["what"] = f"₦{offered:,.0f}" if offered is not None else f"₦{0:,.0f}"
        elif is_commitment:
            key = "full" if paying_in_full else "deal"
            values["when"] = languages.day_phrase(lang, proposal.promised_date)
        elif offered is not None:
            key, values["balance"] = "ask_date", float(invoice.amount_ngn - offered)
        elif carried_offer is not None:
            key = "again_date"
            values |= {"offered": float(carried_offer), "balance": float(invoice.amount_ngn - carried_offer)}
        else:
            key = "again"
        return languages.say(lang, key, **values)

    if verdict == "ESCALATED" and already_paid:
        return say(
            f"Thank you, {name}. I go tell {biz} make dem check your payment and reach you. Abeg keep your receipt.",
            f"Thank you, {name}. I'll ask {biz} to check your payment and reach you. Please keep your receipt.",
        )

    if verdict == "ESCALATED":
        return say(
            f"I hear you, {name}, sorry for the wahala. I no fit change anything for this call, "
            f"so I go pass am give {biz} make dem check am and reach you. Thank you.",
            f"I hear you, {name}, and I'm sorry for the stress. I can't change anything on this call, "
            f"so I'll pass this straight to {biz} to review personally, and they'll reach out to you. "
            f"Thank you for your time.",
        )

    if verdict == "BLOCKED":
        floor = min_deposit_floor(invoice.amount_ngn, policy.min_deposit_pct)
        if over_ext and (offered is None or offered >= floor):
            return say(
                f"No wahala, {name}, I understand. But the balance must enter within "
                f"{policy.max_extension_days} days. You fit do am, or make I tell {biz}?",
                f"I understand, {name}. But the balance must come within "
                f"{policy.max_extension_days} days. Can you do that, or should I flag it for {biz}?",
            )
        what = f"₦{offered:,.0f}" if offered is not None else "that amount"
        return say(
            f"I understand, {name}, but I no fit accept {what} as deposit. The minimum na "
            f"₦{floor:,.0f}, that's {policy.min_deposit_pct:g}% of the ₦{invoice.amount_ngn:,.0f}. "
            f"Abeg, you fit do am today?",
            f"I understand, {name}, but I can't accept {what} as the deposit. The minimum is "
            f"₦{floor:,.0f}, that's {policy.min_deposit_pct:g}% of the ₦{invoice.amount_ngn:,.0f}. "
            f"Can you do that today?",
        )

    if is_commitment:
        link = say("I dey send your payment link go WhatsApp now now.",
                   "I'm sending your payment link to WhatsApp right now.")
        if paying_in_full:
            return say(f"Correct, {name}. ₦{offered:,.0f} complete clear everything. {link}",
                       f"That's great, {name}. ₦{offered:,.0f} in full clears everything. {link}")
        when = f" on {proposal.promised_date}" if proposal.promised_date else ""
        return say(
            f"No wahala at all, {name}. ₦{offered:,.0f} today dey okay, then ₦{balance:,.0f} balance{when}. {link}",
            f"Thank you, {name}. ₦{offered:,.0f} today works, with the ₦{balance:,.0f} balance{when}. {link}",
        )

    if offered is not None:  # deposit is fine but no balance date yet
        return say(
            f"₦{offered:,.0f} today dey okay, {name}. Which day you go clear the ₦{balance:,.0f} "
            f"balance? E must be within {policy.max_extension_days} days.",
            f"₦{offered:,.0f} today is fine, {name}. When exactly can you clear the "
            f"₦{balance:,.0f} balance? It has to be within {policy.max_extension_days} days.",
        )

    # No money on the table. The model's free text is never spoken: a fixed, audited prompt only.
    # The greeting already introduced the call, so never restart it mid-conversation.
    if carried_offer is not None:
        rest = invoice.amount_ngn - carried_offer
        return say(
            f"Sorry {name}, I no catch that. I get ₦{carried_offer:,.0f} for today. "
            f"Which day you go clear the ₦{rest:,.0f} balance?",
            f"Sorry {name}, I didn't get that. I have ₦{carried_offer:,.0f} today. "
            f"Which day can you clear the ₦{rest:,.0f} balance?",
        )
    total = f"₦{invoice.amount_ngn:,.0f}"
    least = f"₦{min_deposit_floor(invoice.amount_ngn, policy.min_deposit_pct):,.0f}"
    if intent == "ask_who":
        return say(
            f"I be KoloCall, automated assistant for {biz}. I dey call about your {total}. How much you fit pay today?",
            f"I'm KoloCall, an automated assistant for {biz}, calling about your {total}. How much can you pay today?",
        )
    if intent == "ask_how_to_pay":
        return say(
            f"I go send the payment details for WhatsApp once we agree, {name}. You fit pay {least} today?",
            f"I'll send the payment details on WhatsApp once we agree, {name}. Can you pay {least} today?",
        )
    if intent == "ask_amount":
        return say(
            f"Na {total} for {invoice.item_description.lower()}, {name}. You fit start with {least} today?",
            f"It's {total} for {invoice.item_description.lower()}, {name}. Can you start with {least} today?",
        )
    if intent == "cant_pay":
        return say(
            f"I understand, {name}, things no easy. You no need pay everything now. You fit manage {least} today?",
            f"I understand, {name}. You don't have to pay it all today. Can you manage {least} now?",
        )
    if intent == "request_extension":
        return say(
            f"We fit arrange time for the balance, {name}. But something first: you fit pay {least} today?",
            f"We can arrange time for the balance, {name}. Can you pay {least} today first?",
        )
    return say(
        f"Sorry {name}, I no catch that. You fit pay {least} today? Or tell me how much you fit pay today.",
        f"Sorry {name}, I didn't catch that. Can you pay {least} today? Or tell me how much you can pay.",
    )
