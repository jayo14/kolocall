# KoloCall

**An AI voice agent that politely calls customers who owe you money, and can't be talked into a bad deal.**

Built for **Zura Hack: Beta Edition, Track 01: AI and Agents** · `#zurahack` `@zura_hack`

[![Watch the 2-minute demo](docs/demo-thumbnail.png)](https://x.com/JohnASamue24013/status/2134481973728911416)

| | |
|---|---|
| ▶ **Demo video (2 min)** | [Watch on X](https://x.com/JohnASamue24013/status/2134481973728911416) |
| 🌐 **Live app** | [kolocall.vercel.app](https://kolocall.vercel.app) (use **Try live demo**, no signup) |
| ⚙️ **Backend health** | [kolocall-api.onrender.com/health](https://kolocall-api.onrender.com/health) (free tier: the first request can take about a minute to wake) |
| 💻 **Code** | [github.com/jayo14/kolocall](https://github.com/jayo14/kolocall) |

---

## The problem

Small vendors, freelancers and campus businesses in Nigeria lose money to *"I go send am tomorrow"*. Chasing on WhatsApp is awkward and gets ignored, and many people give up rather than damage a relationship. The builder lost ₦2,000 this way to a senior in his department: asking again felt like disturbing him, so he let it go. For vendors with bigger invoices, the same story costs far more.

## What KoloCall does

1. **Calls the customer for you.** It says upfront that it is an automated assistant and that the call is transcribed. The customer can say "stop" or "human" at any time.
2. **Negotiates inside your rules.** You set a minimum first payment and a maximum extension. The agent talks in Nigerian English or Pidgin, and in Yoruba, Hausa or Igbo.
3. **Cannot be talked into a bad deal.** A deterministic validator, not the LLM, decides what the agent may promise.
4. **Recovers the money or hands the case back.**
   - **Customer agrees:** you get a ready-to-send WhatsApp message with the agreement and a payment link, and a follow-up reminder for the promised date that asks for a payment receipt.
   - **Customer refuses or disputes:** the agent never argues or threatens. It passes the customer to you with a "Please call this customer yourself" alert.
5. **Lets you watch live.** Every word appears in the dashboard transcript as it is spoken.

**In the demo video:** Papa Emeka (₦25,000, 7 days late) agrees to pay in full and the payment message is prepared. Ade (₦45,000) insists on paying less than the floor and then refuses, so the case is passed to the merchant. KoloCall handles both calls.

---

## Try It in 60 Seconds (For Judges)

**No signup required.**

1. **Open the landing page** and click **"Try Live Demo (No Signup)"**. This creates an isolated demo workspace with 4 pre-loaded Nigerian invoices (Chinedu ₦45k, Sister Bola ₦60k, Tunde ₦120k, Ada ₦25k) and logs you in instantly.
2. **Test phone (Flow A):** In the dashboard open **Phone**, tap **Open test phone**, then **Go online** inside it. Open **Customers** and tap **Call** on Chinedu. Answer, then speak or type: *"Omo, money never complete o, I fit drop 25,000 today then balance on Friday."* The customer flips to **Promised** and the WhatsApp message is ready.
3. **Flow B (lowball + dispute):** type *"I go only pay 10k total, or I no pay at all, delivery delayed."* The customer flips to **Needs you** instead of the agent conceding. **More options → Play a demo call** (or `Shift + D`) runs both without a microphone.
4. **Real two-device mode:** Copy the 6-char pair code from the dashboard's **Phone** screen, open `https://<your-domain>/call?code=XXXXXX` on a phone, enter the code, go online, and ring it from the dashboard. Use **Shift + D** on the dashboard as the fail-safe backup if the mic or internet misbehaves.

---

## The 30-second pitch

Freelancers and campus vendors lose cash to *"I go send am tomorrow"*. Chasing on WhatsApp is awkward and gets ignored. KoloCall makes the call for you, and it can't be talked into a bad deal:

| Customer says | Guardrail verdict | Result |
|---|---|---|
| *"I fit drop 25,000 today, balance on Friday"* (₦45k invoice) | `POLICY PASS (55.6%)` | `PROMISED` + WhatsApp payment card |
| *"I go only pay 10k, delivery delayed"* | `ESCALATED (22.2%)` | Agent declines politely, flags you |
| *"10k abeg"* ×3 | `BLOCKED` ×3, then auto-escalate | Never concedes the floor |

---

## Responsible Collections ("Anti-Loan-Shark") Guardrails

KoloCall is built to kill Nigerian loan-app skepticism. Every protection is enforced in deterministic code, not left to the LLM's judgment:

| Guardrail | How it's enforced |
|---|---|
| No threats or shaming | Outbound safety filter blocks arrest/police/jail/shame/contact-scraping language before anything is spoken |
| AI disclosed upfront | Greeting states the call is automated, transcribed, and on behalf of the business |
| Customer can opt out anytime | Saying "stop", "human", or "leave me alone" ends the call and escalates |
| Hard turn limits | Max 30 turns per call; auto-escalate after 3 blocked offers or 8 stalled turns |
| Zero hallucinated discounts | Every amount/date the LLM reports must literally appear in the customer's transcript (grounding check) |
| Deposit floor + extension cap | Merchant-set minimums enforced in kobo-exact Python math |

A short **polite-calls promise** card is shown under **Rules** and on the `/call` receiver screen.

---

## The 60-second judge flow

1. Click **"Try Live Demo (No Signup)"** on the landing page
2. **Phone → Open test phone → Go online**
3. **Customers → Call** on Chinedu (₦45,000), then **Accept**
4. Speak or type a Pidgin reply and watch the conversation and payment message appear

---

## Accounts and data

Merchants sign up at `/signup` (business name, email, password, collection rules) and log in at `/login`. Each account has its own workspace: its own invoices, guardrails, calls and realtime events, and nobody can read another merchant's data. New accounts start empty; add invoices by hand or load four sample ones.

- **Storage:** accounts and invoices live in Supabase Postgres. Run `supabase/accounts.sql` once in the Supabase SQL editor, then grant table access to `service_role` (`supabase/grant_service_role.sql`). If Supabase is not configured, the backend falls back to in-memory storage (data is lost on restart); `GET /health` shows which one is active under `storage`.
- **Sessions:** the backend issues a signed 14-day token on signup/login (passwords are scrypt-hashed). Set `SESSION_SECRET` in `backend/.env` to control the signing key.
- **Customer phone:** open `/call?code=XXXXXX` (the dashboard shows the code and a copy-link button) or type the code on `/call`. A phone only hears calls from the account it is paired with. The server never stores calls, transcripts or audio; the dashboard keeps the last 30 calls in the merchant's own browser.
- **Demo sandbox:** `POST /auth/demo` creates an isolated demo merchant with 4 seeded invoices — no signup needed. Rate-limited to 12 creations per IP per 10 minutes.

---

## Voice and language

- **Voice:** set `SPITCH_API_KEY` for Nigerian voices. Voices are tried in this order: Spitch, YarnGPT (`YARNGPT_API_KEY`), ElevenLabs, then the browser's own speech.
- **Language:** the agent replies in Pidgin or English to match the caller, and follows the caller into Yoruba, Hausa or Igbo and back (by what they speak, by naming the language, or with the buttons on the call screen). Speech is heard by ElevenLabs Scribe (`ELEVENLABS_API_KEY`), with Groq Whisper as fallback; with `SPITCH_API_KEY` set, Spitch hears Yoruba, Hausa and Igbo first and provides their voices. The replies in `backend/app/languages.py` still need review by native speakers.
- **Ringtone:** `frontend/public/ringtone.wav` is original, generated by `frontend/scripts/make_ringtone.py`.

## Architecture

```
/dashboard (signed-in merchant)  <== per-merchant WS /ws/events ==>  /call (phone paired by code)
        │ REST                                                          │ WS /ws/call/{id}
        ▼                                                               ▼
              FastAPI: Scribe STT → gpt-oss-120b → POLICY VALIDATOR → ElevenLabs TTS
```

1. **STT**: ElevenLabs `scribe_v3` with the other call languages declared, then Groq `whisper-large-v3`. No prompt is sent, so it cannot be echoed back as words.
2. **Brain**: Groq `openai/gpt-oss-120b` with a `gpt-oss-20b` fallback, using strict JSON extraction. Heuristic fallback when no API key.
3. **Guardrail** (`backend/app/policy.py`): pure Python. Enforces deposit floor, extension cap, dispute escalation, and outbound safety. Money compared exactly in kobo. Model free text is never spoken — every reply comes from validator templates.
4. **TTS**: ElevenLabs `eleven_v4_turbo` → `eleven_flash_v2_5`, then browser `speechSynthesis` fallback.
5. **Realtime**: every event reaches dashboard and phone over authenticated `/ws/events`. PII-free projection mirrored to Supabase Realtime.

---

## Run it (≈2 minutes)

```bash
# backend (Python 3.12+, uv)
cd backend && cp .env.example .env
# Add GROQ_API_KEY / ELEVENLABS_API_KEY / SUPABASE_* (all optional)
uv sync && uv run python main.py      # http://localhost:8000

# frontend (pnpm)
cd frontend && pnpm install && pnpm dev   # http://localhost:3000
```

**Production:** `backend/Dockerfile` + `render.yaml` for the FastAPI backend; `frontend/vercel.json` for the Next.js frontend. Set `NEXT_PUBLIC_BACKEND_URL` on the frontend so WebSockets connect directly (`wss://`) in production.

---

## Security Notes

- Per-merchant HMAC bearer tokens (14-day TTL) gate all REST routes.
- Pair codes gate `/ws/events` for the customer phone.
- Single-use HMAC `join_token` gates `/ws/call/{call_id}` — exactly one socket per call.
- **No global `API_TOKEN`**: auth is enforced via per-merchant session tokens, pair codes, and join tokens. A static global token would break the public judge demo. Do not add one.
- `.env` is git-ignored; never commit it.

---

## Feature map (PRD → code)

| PRD | Where |
|---|---|
| FR-1 two-device ring, accept/decline, mic + silence detection + push-to-speak | `frontend/app/call`, `frontend/lib/voice.ts`, `POST /calls/start` |
| FR-2 STT → LLM JSON → TTS with fallbacks | `backend/app/voice.py`, `demo_brain.py` |
| FR-3 deterministic validator + visible policy trace | `backend/app/policy.py`, dashboard inspector |
| FR-4 KPI strip, live sliders, live inspector (equalizer, transcript, sentiment, pills) | `frontend/app/dashboard` |
| FR-5 WhatsApp settlement card (Copy / Open WhatsApp) | `POST /settlement/whatsapp`, `components/whatsapp-settlement-card.tsx` |
| §2 simulated "Mark paid via webhook", queue status, scenario reset | ledger actions, `/invoices/{id}/mark-paid`, `/demo/reset` |

---

## Tests

```bash
cd backend && uv run pytest        # validator unit tests + demo + safety + opt-out + grounding
cd frontend && pnpm build          # TypeScript + production build
```

---

## Scope notes (honest MVP boundary)

No live PSTN (the `/call` page *is* the `CallTransport` — no Twilio/Vapi carrier trunking). No KYC. No real Paystack: the payment link opens `/pay/{id}` on the website (set `FRONTEND_URL`), which shows the agreed amounts but takes no money and **Mark paid** simulates the webhook.

---

## Open-Source, API & AI Tool Credits

Per Zura Hack Rule 03, everything used is credited:

- **Frameworks:** Next.js 16.5.1, React 19.3.1, Tailwind CSS 4.3.3, TypeScript 5, FastAPI, Uvicorn, Pydantic
- **UI:** Radix UI Slider, Lucide icons, clsx/tailwind-merge/class-variance-authority
- **Backend Python deps:** groq SDK, supabase Python SDK, httpx, python-dotenv, pydantic-settings, tzdata, websockets
- **AI APIs:** ElevenLabs (Scribe STT, TTS), Groq (Whisper fallback, gpt-oss-120b/20b brain)
- **Database/Realtime:** Supabase Postgres + Realtime Broadcast
- **Fonts:** Inter, JetBrains Mono, Fraunces (via next/font/google)
- **All application code** was written during the Zura Hack build window.
