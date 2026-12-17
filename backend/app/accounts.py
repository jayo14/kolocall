"""Merchant accounts: password hashing, stateless session tokens, pairing codes, login throttling."""

import base64
import hashlib
import hmac
import re
import secrets
import time
from typing import Optional

from .config import settings

SESSION_TTL = 60 * 60 * 24 * 14  # 14 days
EMAIL_RE = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,255}\.[^@\s]{2,}$")
_PAIR_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # no 0/O/1/I/L: easy to read out loud


def _secret() -> bytes:
    """Stable across restarts when SESSION_SECRET or the Supabase key is set; random otherwise."""
    base = settings.session_secret or settings.supabase_service_role_key
    if base:
        return hashlib.sha256(b"kolocall-session|" + base.encode()).digest()
    return _RANDOM


_RANDOM = secrets.token_bytes(32)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1, dklen=32)
    return f"scrypt${base64.b64encode(salt).decode()}${base64.b64encode(dk).decode()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, salt_b64, dk_b64 = stored.split("$")
        if scheme != "scrypt":
            return False
        salt, want = base64.b64decode(salt_b64), base64.b64decode(dk_b64)
        got = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1, dklen=32)
        return hmac.compare_digest(got, want)
    except Exception:
        return False


def make_token(merchant_id: str, now: Optional[float] = None) -> str:
    exp = int((now or time.time()) + SESSION_TTL)
    body = f"{merchant_id}.{exp}"
    sig = hmac.new(_secret(), body.encode(), hashlib.sha256).hexdigest()[:40]
    return f"{body}.{sig}"


def read_token(token: Optional[str], now: Optional[float] = None) -> Optional[str]:
    """Merchant id for a valid, unexpired token, else None."""
    if not token:
        return None
    try:
        mid, exp, sig = token.rsplit(".", 2)
        good = hmac.new(_secret(), f"{mid}.{exp}".encode(), hashlib.sha256).hexdigest()[:40]
        if hmac.compare_digest(good, sig) and int(exp) > (now or time.time()):
            return mid
    except Exception:
        pass
    return None


def new_merchant_id() -> str:
    return f"mer_{secrets.token_hex(8)}"


def new_pair_code() -> str:
    return "".join(secrets.choice(_PAIR_ALPHABET) for _ in range(6))


class Throttle:
    """Tiny in-memory brute-force guard: N failures per key per window."""

    def __init__(self, limit: int = 8, window: int = 600) -> None:
        self.limit, self.window, self.hits = limit, window, {}

    def blocked(self, key: str) -> bool:
        now = time.time()
        self.hits[key] = [t for t in self.hits.get(key, []) if now - t < self.window]
        return len(self.hits[key]) >= self.limit

    def fail(self, key: str) -> None:
        self.hits.setdefault(key, []).append(time.time())

    def clear(self, key: str) -> None:
        self.hits.pop(key, None)


login_throttle = Throttle()
demo_throttle = Throttle(limit=12, window=600)  # max 12 demo workspaces per IP per 10 minutes


def new_demo_merchant() -> dict:
    """Create an isolated demo merchant record (no PII, no real credentials)."""
    return {
        "id": f"demo_{secrets.token_hex(8)}",
        "email": f"demo-{secrets.token_hex(4)}@kolocall.local",
        "password_hash": hash_password(secrets.token_urlsafe(32)),
        "business_name": "Okapi Creative Studio (Demo)",
        "min_deposit_pct": 50,
        "max_extension_days": 5,
        "pair_code": new_pair_code(),
        "created_at": None,  # repo layer fills default now()
    }
