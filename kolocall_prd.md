# Product Requirements Document (PRD): KoloCall

**Event:** Zura Hack: Beta Edition (Track 01: AI and Agents)  
**Build Window:** Dec 7 – Dec 20, 2026 (11:59 PM WAT)  
**Submission Artifacts:** Public GitHub Repository + 2-Minute Max Demo Video on X (`#zurahack` `@zura_hack`) + Project Write-Up  
**Document Status:** Locked for Sprint Execution  

---

## 1. Product Overview & Strategic Alignment

### 1.1 Problem Statement
Independent freelancers, campus vendors, and small businesses across Nigeria lose significant cash flow to overdue invoices and informal credit (*"I go send am tomorrow"*). Chasing payments manually via text or calls is time-consuming, socially awkward, and easily ignored—while generic accounting apps require manual data entry and fail to handle natural bilingual conversations in **Nigerian English and Pidgin**.

### 1.2 One-Sentence Value Proposition
**KoloCall** is an autonomous bilingual voice collections agent that places live calls to overdue customers in natural Nigerian English or Pidgin, negotiates a binding payment commitment within strict merchant-defined policy guardrails, and updates the merchant's settlement ledger in real time.

### 1.3 Zura Hack Rubric Alignment (Equal 25/25/25/25 Split)

| Judging Criterion (Weight) | KoloCall Winning Lever |
| :--- | :--- |
| **Impact (25%)** | Directly solves cash-flow recovery for Nigerian freelancers, student vendors, and micro-SMEs using natural code-switching (English + Pidgin) with zero app install required on the customer side. |
| **Execution (25%)** | Sub-second voice pipeline (`whisper-large-v3-turbo` → `openai/gpt-oss-120b` → `eleven_v4_turbo`) paired with a **deterministic policy validator** that prevents AI hallucinations on discounts, extensions, and disputes. |
| **Design (25%)** | Dual-surface fintech UX: a high-contrast dark-mode **Merchant Command Center** on desktop paired with an authentic mobile **Incoming Call Receiver** featuring live audio waveforms, sentiment pills, and instant ledger transitions. |
| **Pitch (25%)** | Engineered around a 15-second scroll-stopping X video hook: two real devices side by side, live phone ring on camera, real-time Pidgin negotiation, and instant guardrail enforcement. |

---

## 2. Scope & Build-to-Wow MVP Boundary

To guarantee a rock-solid, repeatable 110-second live demo on X without carrier delays or backend bloat, the MVP enforces a strict boundary:

| In-Scope (Must Work Live on Camera) | Out-of-Scope / Stubbed for Speed |
| :--- | :--- |
| **Two-Device Live Ring ("KoloCall Ring"):** Triggering a call from desktop `/dashboard` immediately rings a mobile browser at `/call` over WebSockets/Realtime. | **Live PSTN / Telco Carrier Trunking:** Avoids Twilio/Vapi `+234` trial verification delays and carrier latency; keep a clean `CallTransport` adapter interface for post-hackathon PSTN hookup. |
| **Bilingual Voice Loop:** Real-time speech-to-text, Pidgin/English code-switched negotiation, and expressive voice playback with live waveform visualization. | **Full User Registration & KYC:** Pre-seeded merchant workspace (*Okapi Creative Studio*) with 4 realistic invoices and instant one-click scenario switching. |
| **Deterministic Policy Guardrail Engine:** Hard rule checks on minimum upfront deposit %, maximum extension days, and dispute keyword escalation. | **Live Bank Direct Debit / Paystack Settlement:** Generates a realistic payment summary card and supports a simulated *"Mark Paid via Webhook"* toggle for demo completion. |
| **Live Transcript & Ledger Sync:** Real-time transcript stream, extracted commitment terms, and automatic invoice status updates (`OVERDUE` → `NEGOTIATING` → `PROMISED` or `ESCALATED`). | **Bulk Cron Campaign Scheduler:** Single *"Call Now"* live trigger plus visual queue status for remaining overdue invoices. |

---

## 3. Target Personas & Core User Flows

### 3.1 Personas
* **Merchant (Primary User — "Tunde, Freelance Designer / Campus Vendor"):** Wants overdue balances collected politely without damaging client relationships or wasting hours chasing people on WhatsApp.
* **Customer (Call Recipient — "Chinedu / Sister Bola"):** Busy customer who speaks a mix of Nigerian English and Pidgin, wants flexible partial-payment options, and responds better to a warm voice conversation than cold automated emails.

### 3.2 Primary User Flows

#### Flow A: Cooperative Partial-Payment Negotiation (Happy Path)
1. Merchant opens `/dashboard`, sets policy rules (`Min Upfront Deposit: 50%`, `Max Extension: 5 days`), and clicks **Call Now** on Chinedu's overdue **₦45,000** invoice.
2. Mobile phone at `/call` rings with an incoming call screen (`KoloCall • Okapi Studio`) and vibrates/plays ringtone.
3. Customer taps **Accept**, hears KoloCall's warm bilingual greeting, and responds in Pidgin/English: *"Omo, money never complete o, I fit drop 25,000 today then balance on Friday."*
4. Agent extracts `{ proposed_deposit: 25000, balance_date: "Friday", sentiment: "cooperative" }`, runs the **Deterministic Policy Validator** (`25,000 / 45,000 = 55.5%`, which satisfies the 50% minimum floor; Friday is within 5 days), approves the split, confirms the agreement verbally, and pushes a WhatsApp payment card to the dashboard.

#### Flow B: Out-of-Policy Discount or Dispute (Guardrail Path)
1. Customer pushes back aggressively or requests an unauthorized concession: *"I go only pay 10k total, or I no pay at all—delivery delayed."*
2. Policy Validator flags `proposed_pct` (22.2%, below the 50% floor) and detects dispute keyword (`"delivery delayed"`).
3. Agent politely declines the unauthorized write-off without arguing, informs the customer that Tunde will review directly, sets invoice status to `ESCALATED`, and logs an alert badge on the merchant dashboard.

---

## 4. Functional Requirements

### FR-1: Two-Device Live Ring & Audio Transport
* **FR-1.1:** Clicking **Call Now** on `/dashboard` creates a `CallSession` in `RINGING` state and broadcasts an event over Supabase Realtime to `/call`.
* **FR-1.2:** `/call` renders a realistic mobile incoming-call UI with caller identity, invoice badge, ringtone audio, and **Accept / Decline** actions.
* **FR-1.3:** Upon **Accept**, `/call` captures microphone audio using `MediaRecorder` / Web Audio API with automatic silence detection (push-to-talk override button included as a physical safety net during video recording) and streams audio chunks to the FastAPI backend.

### FR-2: Bilingual Voice & Negotiation Pipeline
* **FR-2.1 (STT):** Backend transcribes incoming audio via Groq `whisper-large-v3-turbo` with language prompting tuned for Nigerian English and Pidgin vocabulary (*abeg, balance, alert, network, weekend, transfer*).
* **FR-2.2 (Agent Reasoning):** Backend invokes Groq `openai/gpt-oss-120b` (with `openai/gpt-oss-20b` low-latency fallback) using structured JSON output to generate:
  * Conversational reply matching the customer's register (natural Nigerian English or light Pidgin without caricature).
  * Extracted structured negotiation proposal (`intent`, `offered_amount_ngn`, `promised_date`, `dispute_detected`, `sentiment`).
* **FR-2.3 (TTS):** Backend synthesizes the approved response via ElevenLabs (`eleven_v4_turbo` or `eleven_flash_v2_5`) and streams audio back to `/call`, with automatic browser `speechSynthesis` fallback if API quota or network latency spikes.

### FR-3: Deterministic Guardrail & Policy Engine
* **FR-3.1:** Every LLM-proposed commitment MUST pass a pure deterministic validator before the agent speaks confirmation:
  * **Deposit Floor Check:** `offered_amount_ngn` must be at least `(invoice_amount * min_deposit_pct / 100)`.
  * **Extension Window Check:** `promised_days` must not exceed `max_extension_days`.
  * **Dispute Escalation Rule:** Any utterance containing dispute triggers (`refund`, `damaged`, `wrong item`, `cancel`, `scam`) immediately forces `decision = "ESCALATE"` regardless of LLM tone.
* **FR-3.2:** Every turn logs a visible **Policy Check Trace** (`PASS` / `BLOCKED` / `ESCALATED`) to the dashboard so judges can verify safe autonomy live.

### FR-4: Merchant Command Center & Live Ledger (`/dashboard`)
* **FR-4.1:** KPI summary strip showing *Total Overdue (₦)*, *Recovered / Promised Today (₦)*, *Active Calls*, and *Escalations*.
* **FR-4.2:** Interactive **Guardrail Policy Controls** (sliders/inputs for Minimum Deposit % and Max Extension Days) that dynamically alter agent behavior on the very next call.
* **FR-4.3:** Live **Call Monitor Drawer** displaying real-time bi-directional transcript bubbles, live audio waveform bars, customer sentiment tag, and deterministic policy check badges.

### FR-5: WhatsApp Settlement Card Generator
* **FR-5.1:** When a call concludes with `PROMISED`, KoloCall auto-generates a formatted WhatsApp follow-up message containing the agreed deposit amount, due date, virtual account/payment link, and a one-click **Copy / Open WhatsApp** button.

---

## 5. Non-Functional Requirements & Reliability

* **End-to-End Turn Latency:** Target under 1.8 seconds from end-of-speech to first audio byte playback (`whisper-large-v3-turbo` + Groq LPU inference + `eleven_v4_turbo`).
* **Demo Fail-Safe Mode:** Include a hidden keyboard shortcut (`Shift + D`) on `/dashboard` that can step through pre-cached audio responses if microphone noise or internet drops occur during recording.
* **Compliance with Zura Hack Rules:** 100% fresh codebase created between Dec 7 and Dec 20, 2026; public GitHub repository with clear attribution of open-source libraries and APIs in `README.md` (Rule 03 & Rule 06).

---

## 6. System Architecture & Verified Stack

```text
+-----------------------------------+       Supabase Realtime        +----------------------------------+
|  Merchant Command Center (Web)    | <============================> |  Customer Phone Receiver (/call) |
|  Next.js App Router + Tailwind    |   (Call State, Transcripts,    |  Mobile Web UI + Web Audio Mic   |
+-----------------------------------+    Policy Traces, Ledger)      +----------------------------------+
                 |                                                                    |
                 | REST / WebSocket                                                   | Audio Blob / Stream
                 v                                                                    v
+-------------------------------------------------------------------------------------------------------+
|                                  FastAPI Voice & Policy Backend (Python / uv)                         |
|                                                                                                       |
|  1. STT: Groq whisper-large-v3-turbo (Multilingual EN + Pidgin transcription)                         |
|  2. Brain: Groq openai/gpt-oss-120b (Structured JSON extraction + bilingual response)                 |
|  3. Guardrail: Deterministic Policy Validator (Deposit Floor, Extension Cap, Dispute Trigger)         |
|  4. TTS: ElevenLabs eleven_v4_turbo / eleven_flash_v2_5 (with Browser Web Speech fallback)            |
+-------------------------------------------------------------------------------------------------------+
                 |
                 v
+-----------------------------------+
|  Supabase PostgreSQL              |
|  (invoices, policies, sessions)   |
+-----------------------------------+
```

### Package & Runtime Standards
* **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS, `shadcn/ui`, Lucide Icons, `@supabase/supabase-js` — managed with **`pnpm`**.
* **Backend:** Python 3.12, FastAPI, Pydantic v2, `groq`, `httpx`, `supabase` — managed with **`uv`**.

---

## 7. Data Models & Policy Contract

### 7.1 Core Entities

```typescript
export type InvoiceStatus =
  | "OVERDUE"
  | "RINGING"
  | "NEGOTIATING"
  | "PROMISED"
  | "ESCALATED"
  | "PAID";

export interface MerchantPolicy {
  id: string;
  business_name: string;
  min_deposit_pct: number;      // e.g., 50 (50% minimum upfront)
  max_extension_days: number;   // e.g., 5 days max for balance
  tone_mode: "WARM_BILINGUAL" | "FIRM_PROFESSIONAL";
  dispute_keywords: string[];   // ["refund", "damaged", "wrong", "cancel"]
}

export interface Invoice {
  id: string;
  customer_name: string;
  customer_phone: string;
  item_description: string;
  amount_ngn: number;
  days_overdue: number;
  status: InvoiceStatus;
  agreed_deposit_ngn?: number;
  promised_balance_date?: string;
  sentiment?: "COOPERATIVE" | "HESITANT" | "DISPUTED";
}
```

### 7.2 Deterministic Policy Validator Output

```json
{
  "turn_id": "turn_02",
  "transcript_customer": "Abeg I fit send 25k today then balance Friday.",
  "extracted_terms": {
    "offered_amount_ngn": 25000,
    "promised_days": 4,
    "dispute_detected": false,
    "language_register": "PIDGIN_EN_MIX"
  },
  "policy_audit": {
    "deposit_ratio_pct": 55.56,
    "min_required_pct": 50.0,
    "within_extension_limit": true,
    "verdict": "APPROVED"
  },
  "agent_reply_text": "No wahala at all, Chinedu. ₦25,000 today works, with the ₦20,000 balance on Friday. I'm sending your payment link to WhatsApp right now."
}
```

---

## 8. UI/UX & Design Specifications (25% Design Weight)

* **Visual Direction:** Crisp dark-slate fintech aesthetic (`#090D16` canvas, `#111827` elevated cards, `#10B981` emerald for verified promises, `#F59E0B` amber for live negotiation, `#EF4444` crimson for policy escalations) using **Inter** + **JetBrains Mono** for currency figures and timestamps.
* **Screen 1 — Merchant Command Center (`/dashboard`):**
  * Left/Center (65% width): Overdue Invoices Ledger Table + Active Guardrail Sliders.
  * Right Dock (35% width): Live Call Inspector with animated SVG voice equalizer, real-time chat-style transcript, and inline `POLICY PASS` / `POLICY BLOCK` audit pills.
* **Screen 2 — Customer Mobile Call Screen (`/call`):**
  * Full-bleed mobile viewport mimicking an authentic native incoming/active call interface: pulsing avatar ring, live call timer (`00:24`), speaker waveform, and large tactile **Mute / End Call / Push-to-Speak** controls.

---

## 9. 2-Minute X Submission & Execution Checklist

| Timestamp | Video Segment | Visual & Audio Action |
| :--- | :--- | :--- |
| **0:00 – 0:15** | **The Hook** | Real camera shot of laptop (`/dashboard`) and smartphone (`/call`) side by side. Click **Call Now** → smartphone rings live on desk. |
| **0:15 – 0:55** | **Live Pidgin Negotiation** | Pick up phone on speaker. Speak Pidgin/English offering a ₦25k split on a ₦45k invoice. Show live transcript, waveform, and `POLICY PASS (55.5%)` badge updating in real time. |
| **0:55 – 1:25** | **Deterministic Guardrail Proof** | Lower policy or test a lowball/dispute utterance → show `POLICY BLOCKED` + automatic `ESCALATED` status so judges see zero-hallucination financial safety. |
| **1:25 – 1:50** | **WhatsApp Summary & Stack** | Show one-tap WhatsApp payment card + 5-second architecture overlay (`Groq Whisper + GPT-OSS-120B + ElevenLabs + Supabase`). Tag `@zura_hack` `#zurahack`. |