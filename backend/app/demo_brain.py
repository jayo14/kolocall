"""Offline heuristic 'brain' for Nigerian English / Pidgin.

Used when no GROQ_API_KEY is set, or when the LLM call fails mid-demo, so the
call flow never dies on stage. It only EXTRACTS terms; the deterministic policy
validator still decides every outcome.
"""

import re
from datetime import datetime
from typing import Optional

from . import languages
from .disputes import find_dispute
from .timeutil import now_lagos
from .models import (
    Invoice, LanguageRegister, MerchantPolicy, NegotiationProposal, Sentiment,
)

_WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
# Grammar that marks Pidgin. Word-bounded so English ("that doesn't fit", "I know") does not trigger it.
_PIDGIN = re.compile(
    r"\b(abeg|omo|wahala|dey|wetin|abi|shey|sef|oga|pikin|comot|una|wey|dem|don(?!['’])|no be|na|make i|no too|no get"
    r"|i no|(i|we|you|e) (no )?(go|fit) (pay|send|balance|drop|give|do|run|settle|complete)"
    r"|(i|we|you|e) (no )?fit|(pay|send|give|do|balance|drop|run|settle) am|i get am|i go)\b",
    re.IGNORECASE,
)


def sounds_pidgin(text: str) -> bool:
    return bool(_PIDGIN.search(text))


_HESITANT = ["no money", "never complete", "not complete", "wait", "later", "next time", "struggling", "hard", "no get"]
_WORD_NUMS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "ten": 10, "fifteen": 15,
              "twenty": 20, "twenty five": 25, "thirty": 30, "forty": 40, "fifty": 50}

_AMOUNT = re.compile(
    r"(?:₦|ngn\s*|n\s?)?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k|thousand|naira)?", re.IGNORECASE
)
_WORD_AMOUNT = re.compile(r"\b(" + "|".join(sorted(_WORD_NUMS, key=len, reverse=True)) + r")\s*(k|thousand)\b", re.I)


def extract_amounts(text: str) -> list[float]:
    """Every naira amount the customer actually said, in order.

    Plain numbers without a currency tag are only accepted when >= 1,000
    (so "5 days" or "2" are not misparsed as naira). Amounts explicitly
    tagged with ₦ / NGN / naira / k / thousand are always accepted.
    """
    t = text.lower()
    candidates: list[float] = []
    for m in _AMOUNT.finditer(t):
        raw, suffix = m.group(1), (m.group(2) or "").lower()
        after = t[m.end():m.end() + 8]
        has_currency_tag = bool(m.group(0).strip().startswith(("₦", "n"))) or suffix in ("k", "thousand", "naira")
        if suffix == "" and not has_currency_tag and re.match(r"\s*(days?|day|am|pm|%|percent)", after):
            continue  # "5 days", "10 am"
        value = float(raw.replace(",", ""))
        if suffix in ("k", "thousand"):
            value *= 1000
        if not has_currency_tag and value < 1000:
            continue
        candidates.append(value)
    for m in _WORD_AMOUNT.finditer(t):
        candidates.append(_WORD_NUMS[m.group(1).lower()] * 1000.0)
    return candidates + languages.word_amounts(text)


def extract_amount(text: str) -> Optional[float]:
    found = extract_amounts(text)
    return found[0] if found else None


def extract_when(text: str, today: Optional[datetime] = None) -> tuple[Optional[str], Optional[int]]:
    """Return (label, days_from_today) for phrases like 'Friday', 'tomorrow', 'in 10 days'."""
    today = today or now_lagos()
    t = text.lower()
    m = re.search(r"(\d+)\s*days?", t)
    if m:
        n = int(m.group(1))
        return f"in {n} days", n
    m = re.search(r"(\d+)\s*weeks?", t)
    if m:
        n = int(m.group(1)) * 7
        return f"in {m.group(1)} weeks", n
    if "next week" in t:
        return "next week", 7
    if "next tomorrow" in t:  # Nigerian English / Pidgin: the day after tomorrow
        return "next tomorrow", 2
    if "tomorrow" in t or "tomoro" in t:
        return "tomorrow", 1
    if "weekend" in t:
        return "this weekend", (5 - today.weekday()) % 7 or 7
    if "end of the month" in t or "end of month" in t:
        return "end of the month", 25
    for i, name in enumerate(_WEEKDAYS):
        if name in t:
            return name.capitalize(), (i - today.weekday()) % 7 or 7
    return None, None


def heuristic_proposal(transcript: str, invoice: Invoice, policy: MerchantPolicy,
                       today: Optional[datetime] = None) -> NegotiationProposal:
    t = transcript.lower()
    amount = extract_amount(transcript)
    label, days = extract_when(transcript, today)
    dispute = find_dispute(transcript, policy.dispute_keywords) is not None
    pidgin = sounds_pidgin(transcript)
    hesitant = any(h in t for h in _HESITANT)

    if dispute:
        intent, sentiment = "dispute", Sentiment.DISPUTED
    elif amount is not None:
        intent, sentiment = "offer_partial", Sentiment.COOPERATIVE
    elif days is not None:
        intent, sentiment = "request_extension", Sentiment.HESITANT
    else:
        intent = "acknowledge"
        sentiment = Sentiment.HESITANT if hesitant else Sentiment.COOPERATIVE
    if amount is not None and hesitant and not dispute:
        sentiment = Sentiment.HESITANT if amount < invoice.amount_ngn * policy.min_deposit_pct / 100 else Sentiment.COOPERATIVE

    name = invoice.customer_name.split()[0]
    reply = (
        f"No wahala, {name}. Abeg, tell me how much you can pay today."
        if pidgin else
        f"I understand, {name}. How much can you pay today, and when can you clear the balance?"
    )
    return NegotiationProposal(
        intent=intent,
        offered_amount_ngn=amount,
        promised_date=label,
        promised_days=days,
        dispute_detected=dispute,
        sentiment=sentiment,
        language_register=LanguageRegister.PIDGIN_EN_MIX if pidgin else LanguageRegister.NIGERIAN_ENGLISH,
        reply_text=reply,
    )
