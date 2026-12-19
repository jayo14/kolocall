from datetime import datetime, timezone
from enum import Enum
from typing import Optional, List
from pydantic import BaseModel, Field


class InvoiceStatus(str, Enum):
    OVERDUE = "OVERDUE"
    RINGING = "RINGING"
    NEGOTIATING = "NEGOTIATING"
    PROMISED = "PROMISED"
    ESCALATED = "ESCALATED"
    PAID = "PAID"


class Sentiment(str, Enum):
    COOPERATIVE = "COOPERATIVE"
    HESITANT = "HESITANT"
    DISPUTED = "DISPUTED"


class LanguageRegister(str, Enum):
    PIDGIN_EN_MIX = "PIDGIN_EN_MIX"
    NIGERIAN_ENGLISH = "NIGERIAN_ENGLISH"
    MIXED = "MIXED"


class MerchantPolicy(BaseModel):
    id: str
    business_name: str
    min_deposit_pct: float = 50.0
    max_extension_days: int = 5
    tone_mode: str = "WARM_BILINGUAL"
    dispute_keywords: List[str] = [
        "refund", "damaged", "wrong item", "cancel", "scam",
        "delivery delayed", "never received", "fraud",
    ]


class Invoice(BaseModel):
    id: str
    customer_name: str
    customer_phone: str
    item_description: str
    amount_ngn: float
    days_overdue: int
    status: InvoiceStatus = InvoiceStatus.OVERDUE
    agreed_deposit_ngn: Optional[float] = None
    paid_ngn: float = 0  # money the business says it has received
    promised_balance_date: Optional[str] = None
    promised_balance_iso: Optional[str] = None  # absolute date, Africa/Lagos
    sentiment: Optional[Sentiment] = None


class CallSession(BaseModel):
    id: str
    invoice_id: str
    customer_name: str
    status: str = "RINGING"  # RINGING | ACTIVE | COMPLETED | ESCALATED
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    policy_snapshot: Optional[MerchantPolicy] = None  # rules are frozen when the call starts


class NegotiationProposal(BaseModel):
    intent: str  # "offer_partial" | "request_extension" | "dispute" | "acknowledge" | "escalate"
    offered_amount_ngn: Optional[float] = None
    promised_date: Optional[str] = None
    promised_days: Optional[int] = None
    dispute_detected: bool = False
    sentiment: Sentiment = Sentiment.COOPERATIVE
    language_register: LanguageRegister = LanguageRegister.MIXED
    reply_text: str
    language: Optional[str] = None  # what the customer is speaking: en, pcm, yo, ha or ig


class PolicyAudit(BaseModel):
    turn_id: str
    transcript_customer: str
    extracted_terms: NegotiationProposal
    deposit_ratio_pct: float = 0.0
    min_required_pct: float = 0.0
    within_extension_limit: bool = True
    verdict: str = "PASS"  # PASS | BLOCKED | ESCALATED
    is_commitment: bool = False  # True only when a complete, in-policy deal is on the table
    balance_ngn: Optional[float] = None
    reasons: List[str] = []
    agent_reply_text: str