"""Authentication helpers: merchant API token, per-call join tokens, input limits."""

import hmac
import logging
import secrets
from hashlib import sha256
from typing import Optional

from .config import settings

logger = logging.getLogger("kolocall")

_CALL_SECRET = (settings.call_secret or secrets.token_hex(32)).encode()
LAN_ORIGIN_REGEX = (
    r"https?://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|"
    r"172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?"
)


def new_call_id() -> str:
    return f"call_{secrets.token_hex(16)}"  # 128-bit, not guessable


def join_token(call_id: str) -> str:
    """Capability that lets exactly one party open the audio socket for this call."""
    return hmac.new(_CALL_SECRET, call_id.encode(), sha256).hexdigest()[:32]


def verify_join_token(call_id: str, token: Optional[str]) -> bool:
    return bool(token) and hmac.compare_digest(join_token(call_id), token or "")
