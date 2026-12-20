"""Plain-SMS reminder text: GSM-safe (no naira sign, emoji or accents) and at most 160 characters.

The merchant sends it from their own phone through an `sms:` link. No SMS API is involved.
"""

import re
import unicodedata

SMS_MAX = 160


def gsm_safe(text: str) -> str:
    """Plain ASCII: the naira sign becomes NGN, accents are dropped, emoji and markup are removed."""
    text = text.replace("₦", "NGN ")
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    text = re.sub(r"[\^{}\\\[\]~|`*_<>]", "", text)  # extended or markup characters cost extra or look odd
    return re.sub(r"\s+", " ", text).strip()


def build_sms(name: str, business: str, owed: float, by: str, link: str) -> str:
    """One SMS segment: who, how much, by when, and the agreement link. Trims the business name to fit."""
    first = gsm_safe(name).split(" ")[0] or "Customer"
    biz = gsm_safe(business) or "your vendor"
    tail = f" Pay or send your receipt: {link}"

    def compose(b: str) -> str:
        return f"Hi {first}, reminder from {b}: NGN {owed:,.0f} was due {gsm_safe(by)}.{tail}"

    msg = compose(biz)
    while len(msg) > SMS_MAX and len(biz) > 3:
        biz = biz[:-1]
        msg = compose(biz.rstrip())
    return msg if len(msg) <= SMS_MAX else f"Hi {first}, NGN {owed:,.0f} is overdue.{tail}"[:SMS_MAX]
