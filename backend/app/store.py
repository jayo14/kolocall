"""Per-merchant workspaces held in memory, backed by a Repo (Supabase or memory).

Merchant accounts and invoices persist; calls, transcripts and sockets are live-only state.
"""

import logging
import secrets
from typing import Dict, Optional

from .models import CallSession, Invoice, InvoiceStatus, MerchantPolicy
from .repo import MemoryRepo, Repo

logger = logging.getLogger("kolocall")

# ILLUSTRATIVE DEMO DATA ONLY. These four rows are invented examples of different kinds of small
# business so the demo shows more than one use case. The names, numbers and phone numbers do not
# belong to real people or shops. Rows: (customer, phone, what is owed for, amount in NGN, days late)
SAMPLE_ROWS = [
    # freelancer: unpaid design work (the demo call script and judge guide use this row)
    ("Chinedu", "+2348012345678", "Logo design + brand identity (freelance work)", 45000, 12),
    # wholesale distributor: a retailer owes for a bulk restock
    ("Alhaji Musa", "+2348012345679", "Wholesale restock: 30 cartons of drinks and noodles", 150000, 20),
    # provisions / electronics shop: goods taken on credit
    ("Mrs Adaeze", "+2348012345680", "Phone chargers and power banks supplied on credit", 60000, 8),
    # artisan / vendor: a custom order delivered, balance unpaid
    ("Kemi", "+2348012345681", "Hand-woven aso-oke fabric, balance on custom order", 25000, 5),
]


def new_invoice_id() -> str:
    return f"inv_{secrets.token_hex(6)}"


def sample_invoices(prefix: Optional[str] = None) -> list[Invoice]:
    """Starter invoices a new merchant can load. `prefix` gives deterministic ids (tests)."""
    return [
        Invoice(id=f"{prefix}_{n:03d}" if prefix else new_invoice_id(), customer_name=name, customer_phone=ph,
                item_description=desc, amount_ngn=float(amt), days_overdue=days)
        for n, (name, ph, desc, amt, days) in enumerate(SAMPLE_ROWS, start=1)
    ]


class Workspace:
    def __init__(self, merchant: dict, invoices: list[Invoice]) -> None:
        self.mid: str = merchant["id"]
        self.pair_code: str = merchant["pair_code"]
        self.policy = MerchantPolicy(id=merchant["id"], business_name=merchant["business_name"],
                                     min_deposit_pct=float(merchant["min_deposit_pct"]),
                                     max_extension_days=int(merchant["max_extension_days"]))
        self.invoices: Dict[str, Invoice] = {i.id: i for i in invoices}
        self.calls: Dict[str, CallSession] = {}
        self.history: Dict[str, list] = {}

    def live_call(self) -> bool:
        return any(c.status in ("RINGING", "ACTIVE") for c in self.calls.values())

    def reset_invoice(self, invoice_id: str) -> Invoice:
        old = self.invoices[invoice_id]
        fresh = Invoice(id=old.id, customer_name=old.customer_name, customer_phone=old.customer_phone,
                        item_description=old.item_description, amount_ngn=old.amount_ngn, days_overdue=old.days_overdue)
        self.invoices[invoice_id] = fresh
        return fresh

    def reset_all(self) -> None:
        for iid in list(self.invoices):
            self.reset_invoice(iid)
        self.calls.clear()
        self.history.clear()

    def kpis(self) -> dict:
        inv = list(self.invoices.values())
        live = sum(1 for c in self.calls.values() if c.status in ("RINGING", "ACTIVE"))
        return {
            "total_overdue_ngn": sum(i.amount_ngn for i in inv if i.status != InvoiceStatus.PAID),
            "promised_ngn": sum(i.agreed_deposit_ngn or 0 for i in inv if i.status in (InvoiceStatus.PROMISED, InvoiceStatus.PAID)),
            "active_calls": live,
            "escalations": sum(1 for i in inv if i.status == InvoiceStatus.ESCALATED),
        }


class Store:
    def __init__(self) -> None:
        self.repo: Repo = MemoryRepo()
        self.repo_ready = False  # set once the real repo has been chosen at startup
        self.workspaces: Dict[str, Workspace] = {}
        self.sockets: dict = {}  # call id -> its live audio socket

    async def load(self, merchant: dict) -> Workspace:
        ws = self.workspaces.get(merchant["id"])
        if ws is None:
            rows = await self.repo.list_invoices(merchant["id"])
            invs = []
            for r in rows:
                if r.get("paid_ngn") is None:
                    r.pop("paid_ngn", None)
                for k in ("amount_ngn", "agreed_deposit_ngn", "paid_ngn"):
                    if r.get(k) is not None:
                        r[k] = float(r[k])
                invs.append(Invoice(**r))
            ws = self.workspaces[merchant["id"]] = Workspace(merchant, invs)
        return ws

    async def get(self, mid: str) -> Optional[Workspace]:
        if mid in self.workspaces:
            return self.workspaces[mid]
        m = await self.repo.get_merchant(mid)
        return await self.load(m) if m else None

    async def by_pair(self, code: str) -> Optional[Workspace]:
        code = (code or "").strip().upper()
        for ws in self.workspaces.values():
            if ws.pair_code == code:
                return ws
        m = await self.repo.get_merchant_by_pair(code) if code else None
        return await self.load(m) if m else None

    def find_call(self, call_id: str) -> Optional[Workspace]:
        return next((w for w in self.workspaces.values() if call_id in w.calls), None)

    def reset_memory(self) -> None:
        """Tests: drop every cached workspace and start from an empty in-memory repo."""
        self.repo, self.repo_ready, self.workspaces, self.sockets = MemoryRepo(), True, {}, {}


store = Store()
