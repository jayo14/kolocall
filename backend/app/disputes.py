"""Dispute detection for FR-3.1: robust to transcription noise, still conservative.

Substring matching had both false positives ("cancellation fee is fine") and false
negatives (Whisper writes "refunt", "scamm"). This matcher uses word boundaries,
tolerates small spelling variants of single-word triggers, and ignores a trigger
only when it is clearly negated right before it ("not a scam", "no refund needed").
"""

import re
from difflib import SequenceMatcher
from typing import Iterable, Optional

from . import languages

# Phrase triggers shipped with the product; merchant keywords are merged on top.
DISPUTE_TRIGGERS = (
    "refund", "damaged", "wrong item", "cancel", "scam",
    "delivery delayed", "delayed delivery", "never received", "fraud",
)

_NEGATORS = {"no", "not", "never", "dont", "don't", "wont", "won't", "without", "nothing", "nobody", "hardly"}
_GAP = {"a", "an", "any", "the", "be", "is", "was", "need", "of", "for", "my", "want", "wan", "to", "wanna", "really"}
_MAX_GAP = 3  # filler words allowed between a negator and the trigger ("not a scam", "don't want to cancel")
_TOKEN = re.compile(r"[a-z0-9']+")
_FUZZY_MIN_LEN = 5  # don't fuzzy-match very short words ("cancel" ok, "wrong" ok, "fraud" ok)
_FUZZY_RATIO = 0.8


def _tokens(text: str) -> list[str]:
    return _TOKEN.findall(text.lower().replace("’", "'"))


def _word_match(token: str, trigger: str) -> bool:
    if token == trigger:
        return True
    # plurals / tenses: refunds, cancelled, cancelling, scammed
    if len(trigger) >= 4 and token.startswith(trigger[: max(4, len(trigger) - 1)]) and len(token) <= len(trigger) + 4:
        return True
    if len(trigger) >= _FUZZY_MIN_LEN and abs(len(token) - len(trigger)) <= 2:
        return SequenceMatcher(None, token, trigger).ratio() >= _FUZZY_RATIO
    return False


def _negated(toks: list[str], i: int) -> bool:
    """True if the trigger at toks[i] is directly negated: negator + only filler words + trigger.
    "I no pay, scam" is NOT negated (the 'no' belongs to 'pay'), "this is not a scam" is."""
    j, skipped = i - 1, 0
    while j >= 0 and toks[j] in _GAP and skipped < _MAX_GAP:
        j -= 1
        skipped += 1
    return j >= 0 and toks[j] in _NEGATORS


def find_dispute(text: str, keywords: Iterable[str] = ()) -> Optional[str]:
    """Return the first un-negated dispute trigger found in `text`, else None."""
    toks = _tokens(text)
    triggers = {t.lower().strip() for t in (*DISPUTE_TRIGGERS, *keywords) if t and t.strip()}
    folded = languages.fold(text)
    for phrase in languages.DISPUTE:
        if re.search(rf"\b{phrase}\b", folded):
            return phrase
    for trig in sorted(triggers):
        parts = _tokens(trig)
        n = len(parts)
        if not n:
            continue
        for i in range(len(toks) - n + 1):
            window = toks[i : i + n]
            if all(_word_match(w, p) for w, p in zip(window, parts)):
                if _negated(toks, i):
                    continue
                return trig
    return None


# Opt-out / human-handoff detection for responsible collections (FR-3.3).
_OPT_OUT = (
    "stop calling", "do not call", "don't call me", "dont call me",
    "opt out", "leave me alone", "human", "real person",
    "speak to manager", "talk to manager", "owner",
)
_OPT_OUT_RE = re.compile("|".join(re.escape(p) for p in _OPT_OUT), re.I)


# The greeting tells people to say "stop"; on its own or in a sentence, that is enough.
_STOP_RE = re.compile(r"\bstop\b", re.I)

# Refusing to pay, or saying the goods came late or not at all, goes to the owner.
# "I no fit pay today" is an inability to pay, not a refusal, so it is not matched.
_REFUSAL_RE = re.compile(
    r"\b((i ?['’]?m|i am|we are) not paying(?! (the )?(full|all|everything|today|now|more|that))"
    r"|i (will not|won['’]?t) pay(?! (the )?(full|all|everything|today|now|more|that))"
    r"|i no (go|dey) pay(?! (the )?(full|all|everything|today|now|more|that))"
    r"|(didn['’]?t|did not|never|no) (deliver|supply|bring (am|it|them))"
    r"|deliver(ed)? (very )?late|late delivery)\b",
    re.I,
)


def find_refusal(text: str) -> bool:
    return bool(_REFUSAL_RE.search(text or ""))


def find_opt_out(text: str) -> bool:
    """Return True if the customer asks to stop being called or speak to a human."""
    folded = languages.fold(text or "")
    return bool(_OPT_OUT_RE.search(folded) or _STOP_RE.search(folded)) or any(p in folded for p in languages.OPT_OUT)
