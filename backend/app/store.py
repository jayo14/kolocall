"""In-memory demo workspace: Okapi Creative Studio (see supabase/schema.sql for the Postgres shape)."""

from typing import Dict

from .models import CallSession, Invoice, InvoiceStatus, MerchantPolicy


def seed_policy() -> MerchantPolicy:
    return MerchantPolicy(id="pol_001", business_name="Okapi Creative Studio",
                          min_deposit_pct=50.0, max_extension_days=5, tone_mode="WARM_BILINGUAL")


def seed_invoices() -> Dict[str, Invoice]:
    rows = [
        ("inv_001", "Chinedu", "+2348012345678", "Logo design + brand identity", 45000, 12),
        ("inv_002", "Sister Bola", "+2348012345679", "Social media management (3 months)", 60000, 8),
        ("inv_003", "Tunde", "+2348012345680", "Website development balance", 120000, 20),
        ("inv_004", "Ada", "+2348012345681", "Print flyers & business cards", 25000, 5),
    ]
    return {
        i: Invoice(id=i, customer_name=n, customer_phone=ph, item_description=d,
                   amount_ngn=float(a), days_overdue=o, status=InvoiceStatus.OVERDUE)
        for i, n, ph, d, a, o in rows
    }


class Store:
    def __init__(self) -> None:
        self.policy = seed_policy()
        self.invoices = seed_invoices()
        self.calls: Dict[str, CallSession] = {}
        self.history: Dict[str, list] = {}
        self.sockets: set[str] = set()  # call ids with a live audio socket

    def live_call(self) -> bool:
        return any(c.status in ("RINGING", "ACTIVE") for c in self.calls.values())

    def reset(self) -> None:
        self.invoices = seed_invoices()
        self.calls.clear()
        self.history.clear()

    def reset_invoice(self, invoice_id: str) -> Invoice:
        fresh = seed_invoices()[invoice_id]
        self.invoices[invoice_id] = fresh
        return fresh

    def kpis(self) -> dict:
        inv = list(self.invoices.values())
        live = sum(1 for c in self.calls.values() if c.status in ("RINGING", "ACTIVE"))
        return {
            "total_overdue_ngn": sum(i.amount_ngn for i in inv if i.status not in (InvoiceStatus.PAID,)),
            "promised_ngn": sum(i.agreed_deposit_ngn or 0 for i in inv if i.status in (InvoiceStatus.PROMISED, InvoiceStatus.PAID)),
            "active_calls": live,
            "escalations": sum(1 for i in inv if i.status == InvoiceStatus.ESCALATED),
        }


store = Store()
