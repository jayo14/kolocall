"""All user-facing dates are Nigerian local time (WAT, no DST)."""

from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

try:
    LAGOS = ZoneInfo("Africa/Lagos")
except Exception:  # tzdata missing: WAT is a fixed UTC+1
    LAGOS = timezone(timedelta(hours=1), "WAT")


def now_lagos() -> datetime:
    return datetime.now(LAGOS)


def due_date(days: int) -> datetime:
    return now_lagos() + timedelta(days=max(days, 0))
