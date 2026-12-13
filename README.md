# KoloCall

**An autonomous bilingual voice collections agent for Nigeria.** KoloCall rings overdue customers, negotiates in natural Nigerian English or Pidgin, and secures a payment commitment inside strict merchant-defined guardrails. A *deterministic* validator, not the LLM, decides what the agent may promise. The ledger updates live.

Built for **Zura Hack: Beta Edition · Track 01 (AI & Agents)**. `#zurahack` `@zura_hack`

## The 30-second pitch

Freelancers and campus vendors lose cash to *"I go send am tomorrow"*. Chasing on WhatsApp is awkward and gets ignored. KoloCall makes the call for you, and it can't be talked into a bad deal:

| Customer says | Guardrail verdict | Result |
|---|---|---|
| "I fit drop 25,000 today, balance on Friday" (₦45k invoice) | `POLICY PASS (55.6%)` | `PROMISED` + WhatsApp payment card |
| "I go only pay 10k, delivery delayed" | `ESCALATED (22.2%)` | Agent declines politely, flags you |
| "10k abeg" ×3 | `BLOCKED` ×3, then auto-escalate | Never concedes the floor |

## Accounts and data

Merchants sign up at `/signup` (business name, email, password, collection rules) and log in at `/login`. Each account has its own workspace: its own invoices, guardrails, calls and realtime events, and nobody can read another merchant's data. New accounts start empty; add invoices by hand or load four sample ones.

- **Storage:** accounts and invoices live in Supabase Postgres. Run `supabase/accounts.sql` once in the Supabase SQL editor. If Supabase is not configured or the tables are missing, the backend logs a warning and falls back to in-memory storage (data is lost on restart); `GET /health` shows which one is active under `storage`.
- **Sessions:** the backend issues a signed 14-day token on signup/login (passwords are scrypt-hashed). Set `SESSION_SECRET` in `backend/.env` to control the signing key.
- **Customer phone:** open `/call?code=XXXXXX` (the dashboard shows the code and a copy-link button) or type the code on `/call`. A phone only hears calls from the account it is paired with. Calls, transcripts and audio are never stored.

## Architecture

```
/dashboard (signed-in merchant)  <== per-merchant WS /ws/events (+ redacted Supabase mirror) ==>  /call (phone paired by code)
        │ REST                                                          │ WS /ws/call/{id}
        ▼                                                               ▼
              FastAPI: Whisper STT → gpt-oss-120b → POLICY VALIDATOR → ElevenLabs TTS
```

1. **STT**: Groq `whisper-large-v3-turbo`, prompted with Nigerian/Pidgin vocabulary.
2. **Brain**: Groq `openai/gpt-oss-120b` with a `gpt-oss-20b` fallback, using strict JSON extraction (`intent`, `offered_amount_ngn`, `promised_days`, `dispute_detected`, `sentiment`, register).
3. **Guardrail** (`backend/app/policy.py`): pure Python. It enforces the deposit floor, extension cap and dispute escalation (`refund`, `damaged`, `wrong item`, `cancel`, `scam`, `delivery delayed`…, matched on word boundaries with spelling-variant and negation handling). Money is compared exactly in kobo. A number the LLM reports must literally appear in what the customer said, or it is ignored. Everything the agent says after a customer turn comes from the validator's templates, never from model free text, and rules are frozen when a call starts, so the model **cannot hallucinate or be talked into a concession**. The agent also opens by saying it is automated and that the call is transcribed.
4. **TTS**: ElevenLabs `eleven_v4_turbo` → `eleven_flash_v2_5`, then browser `speechSynthesis` as the final fallback.
5. **Realtime**: every event (ring, transcript, policy trace, invoice update) reaches the dashboard and phone over the authenticated backend `/ws/events` socket. When Supabase is configured, the backend also mirrors a **PII-free projection** (ids, statuses, amounts: no names, phones, transcripts or join tokens; see `backend/app/redact.py`) to Supabase Realtime Broadcast for external consumers.

## Run it (≈2 minutes)

```bash
# backend (Python 3.12+, uv)
cd backend && cp .env.example .env     # add GROQ_API_KEY / ELEVENLABS_API_KEY / SUPABASE_* (all optional)
uv sync && uv run python main.py      # http://localhost:8000

# frontend (pnpm)
cd frontend && pnpm install && pnpm dev   # http://localhost:3000
```

* **Two-device demo:** phones only allow the microphone over HTTPS. Both pages talk to the backend through the Next.js `/backend` proxy (REST and WebSockets), so a single tunnel is enough, and the backend stays on `127.0.0.1`:
  ```bash
  cloudflared tunnel --url http://localhost:3000   # or: ngrok http 3000
  ```
  Open `https://<tunnel>/dashboard` on the laptop and `https://<tunnel>/call` on the phone. Tap **Go online**, then press **Call Now**.
* **Security (set before sharing any URL):** put the same random value in `backend/.env` as `API_TOKEN` and in `frontend/.env.local` as `NEXT_PUBLIC_API_TOKEN`. With it set, every REST route and socket needs the token. Each call also gets a 128-bit id and an HMAC join token, so only the phone that received the ring can open the audio socket. The join token is never mirrored to Supabase. With no token set the API is open (dev mode) and logs a warning.
* **Zero keys needed:** without API keys KoloCall runs with an offline Pidgin/English heuristic brain and browser speech. The phone screen has a *Type* box and quick-reply chips, so the whole flow works on a plane.
* **Fail-safe (`Shift + D` on `/dashboard`):** the dashboard itself plays the customer through the real pipeline. `→`/`Space` sends the next scripted line, and `1`/`2` switch between Flow A and Flow B. Use it if the mic or internet misbehaves while filming.
* **Reset between takes:** the **Reset demo** button in the header.

## Feature map (PRD → code)

| PRD | Where |
|---|---|
| FR-1 two-device ring, accept/decline, mic + silence detection + push-to-speak | `frontend/app/call`, `frontend/lib/voice.ts`, `POST /calls/start` |
| FR-2 STT → LLM JSON → TTS with fallbacks | `backend/app/voice.py`, `demo_brain.py` |
| FR-3 deterministic validator + visible policy trace | `backend/app/policy.py`, dashboard inspector |
| FR-4 KPI strip, live sliders, live inspector (equalizer, transcript, sentiment, pills) | `frontend/app/dashboard` |
| FR-5 WhatsApp settlement card (Copy / Open WhatsApp) | `POST /settlement/whatsapp`, `components/whatsapp-settlement-card.tsx` |
| §2 simulated "Mark paid via webhook", queue status, scenario reset | ledger actions, `/invoices/{id}/mark-paid`, `/demo/reset` |

## Tests

```bash
cd backend && uv run pytest        # validator unit tests + end-to-end call flows (Flow A, Flow B, auto-escalation…)
cd frontend && pnpm build
```

## Scope notes (honest MVP boundary, as in the PRD)

No live PSTN (the `/call` page *is* the `CallTransport`), no KYC, no real Paystack: the payment link is a stub and **Mark paid** simulates the webhook. The workspace is seeded in memory (`backend/app/store.py`); the Postgres shape is in `supabase/schema.sql`.

## Attribution

Next.js, React, Tailwind CSS, shadcn/ui patterns + Radix UI Slider, Lucide, FastAPI, Pydantic, Uvicorn, httpx, `groq` SDK, `supabase` Python SDK. APIs: Groq (Whisper large-v3-turbo, gpt-oss-120b/20b), ElevenLabs, Supabase Realtime. Fonts: Inter and JetBrains Mono. All application code was written during the Zura Hack build window.
