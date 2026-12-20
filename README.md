# KoloCall

> **Update (20 Dec, final push):** sample data now shows 4 different small businesses (marked as illustrative demo data); the reminder dialog gets a "no smartphone? send as SMS" option (plain `sms:` link, no SMS API); the Overview gets a recovery panel (overdue, reminders sent, recovered, promised) and a safety-check counter (checks passed, bad deals blocked), both computed from live workspace state with no hard-coded figures. See [Illustrative SME scenario](#illustrative-sme-scenario) and [Phase plan](#phase-plan).

**An AI voice agent that politely calls customers who owe you money, and can't be talked into a bad deal.**

Built for **Zura Hack: Beta Edition, Track 01: AI and Agents** · `#zurahack` `@zura_hack`

[![Watch the 2-minute demo](docs/demo-thumbnail.png)](https://x.com/JohnASamue24013/status/2134481973728911416)

| | |
|---|---|
| ▶ **Demo video (2 min)** | [Watch on X](https://x.com/JohnASamue24013/status/2134481973728911416) |
| 🌐 **Live app** | [kolocall.vercel.app](https://kolocall.vercel.app) (use **Try live demo**, no signup) |
| ⚙️ **Backend health** | [kolocall-api.onrender.com/health](https://kolocall-api.onrender.com/health) (free tier: the first request can take about a minute to wake) |
| 💻 **Code** | [github.com/jayo14/kolocall](https://github.com/jayo14/kolocall) |


> ### 🔑 Judge login (ready to use)
>
> | | |
> |---|---|
> | **Email** | `folake@mail.com` |
> | **Password** | `Frill@00` |
> | **Where** | [kolocall.vercel.app/login](https://kolocall.vercel.app/login) |
>
> This is a shared test account, so other judges may be in it at the same time. If you want a private workspace, click **Try live demo** instead (no signup, nothing to type).

---

## The problem

Small vendors, freelancers and campus businesses in Nigeria lose money to *"I go send am tomorrow"*. Chasing on WhatsApp is awkward and gets ignored, and many people give up rather than damage a relationship. The builder lost ₦2,000 this way to a senior in his department: asking again felt like disturbing him, so he let it go. For vendors with bigger invoices, the same story costs far more.

## What KoloCall does

1. **Calls the customer for you.** It says upfront that it is an automated assistant and that the call is transcribed. The customer can say "stop" or "human" at any time.
2. **Negotiates inside your rules.** You set a minimum first payment and a maximum extension. The agent talks in Nigerian English or Pidgin, and in Yoruba, Hausa or Igbo.
3. **Cannot be talked into a bad deal.** A deterministic validator, not the LLM, decides what the agent may promise.
4. **Recovers the money or hands the case back.** (A reminder can go by WhatsApp, or by plain SMS from the merchant's own phone for customers without a smartphone.)
   - **Customer agrees:** you get a ready-to-send WhatsApp message with the agreement and a payment link, and a follow-up reminder for the promised date that asks for a payment receipt.
   - **Customer refuses or disputes:** the agent never argues or threatens. It passes the customer to you with a "Please call this customer yourself" alert.
5. **Lets you watch live.** Every word appears in the dashboard transcript as it is spoken.

**In the demo video:** Papa Emeka (₦25,000, 7 days late) agrees to pay in full and the payment message is prepared. Ade (₦45,000) insists on paying less than the floor and then refuses, so the case is passed to the merchant. KoloCall handles both calls.

---

## Try it in 60 seconds (no signup)

1. Open [kolocall.vercel.app](https://kolocall.vercel.app) and click **Try live demo**. This creates an isolated practice workspace with 4 sample customers of different kinds of small business (Chinedu, a freelancer, ₦45k; Alhaji Musa, a wholesale distributor, ₦150k; Mrs Adaeze, a provisions/electronics shop, ₦60k; Kemi, an artisan, ₦25k). **These are illustrative demo data**: invented names, amounts and phone numbers, not real customers or shops.
2. In the dashboard open **Phone** and switch on the **test phone** (or scan the QR code with a real phone to use two devices).
3. Open **Customers** and press **Call** on Chinedu. Accept on the phone, then speak or type, for example:
   - *"Omo, money never complete o, I fit drop 25,000 today then balance on Friday."* → the customer becomes **Promised** and the WhatsApp message is ready.
   - *"I go only pay 10k total, or I no pay at all, delivery delayed."* → the customer becomes **Needs you** and the agent does not concede.
4. **Reminders and recovery:** once a customer is **Promised** and the date passes, press **Send reminder**. Choose **Send on WhatsApp** or **No smartphone? Send as SMS** (a plain `sms:` link, 160 characters or fewer, NGN instead of the naira sign, no SMS API). The Overview then shows a **Recovery so far** panel (total overdue, reminders sent, recovered, promised) and a count of safety checks passed and bad deals blocked, all worked out from the live workspace.
5. **Fail-safe:** press `Shift + D` on the dashboard (or **More options → Play a demo call**) to run both scenarios without a microphone.

| Customer says (₦45k invoice) | Guardrail verdict | Result |
|---|---|---|
| *"I fit drop 25,000 today, balance on Friday"* | `POLICY PASS (55.6%)` | `PROMISED` + WhatsApp payment message |
| *"I go only pay 10k, delivery delayed"* | `ESCALATED (22.2%)` | Agent declines politely, flags you |
| *"10k abeg"* three times | `BLOCKED` ×3, then auto-escalate | Never concedes the floor |

---

## Illustrative SME scenario

*Illustrative only: an invented example to show the workflow, not a customer story and not a measured result.*

A small distributor has ₦280,000 outstanding across four customers (the four demo rows above). With KoloCall the merchant sets a floor (say 50% upfront) once, calls each customer from the dashboard, and gets one of two outcomes per call: a **Promised** deal inside the rules with a WhatsApp (or SMS) message ready to send, or a **Needs you** hand-back. Anything below the floor is blocked by the validator, so the merchant never has to review a bad deal. The Overview panel then shows, from the live workspace, how much is overdue, how many reminders were sent and how much has been promised or received.

## Phase plan

- **Phase 1 (today, working in this repo):** browser voice call, `wa.me` WhatsApp message, and a GSM-safe `sms:` reminder (160 characters or fewer) for customers without a smartphone.
- **Phase 2 (not built):** live telco voice and SMS short code, where a customer's "PAID" reply only sets *pending merchant verification* and never marks an invoice paid automatically.

---

## How it works

```
/dashboard (merchant)  <== per-merchant WebSocket ==>  /call (customer phone, paired by QR or code)
        │ REST                                                │ WebSocket per call
        ▼                                                     ▼
   FastAPI:  speech-to-text → LLM → POLICY VALIDATOR → fixed reply templates → text-to-speech
```

| Step | What | Where |
|---|---|---|
| Hear | ElevenLabs Scribe v3 (with the other call languages declared), then Groq Whisper as a fallback. With a Spitch key, Spitch hears Yoruba, Hausa and Igbo first. No prompt is sent, so the transcriber cannot echo it back as words. | `backend/app/voice.py` |
| Understand | Groq `gpt-oss-120b` (with a `gpt-oss-20b` fallback) extracts what the customer offered, as strict JSON. A heuristic fallback runs when there is no API key. | `backend/app/demo_brain.py` |
| **Decide** | **Pure Python validator.** Enforces the deposit floor, the extension cap and dispute escalation. Money is compared exactly in kobo. | `backend/app/policy.py` |
| Speak | **Model free text is never spoken.** Every reply comes from validator templates. Voice: Spitch → YarnGPT → ElevenLabs → the browser's own speech. | `backend/app/languages.py`, `voice.py` |
| Show | Live events reach the dashboard and phone over authenticated WebSockets. | `backend/app/events.py` |

### Why it can't be talked into a bad deal

- The LLM only **extracts** what the customer said. The validator decides what the agent may promise.
- Every amount or date the LLM reports must literally appear in the customer's transcript (grounding check), so it cannot invent a discount.
- If the agent can't make out an amount, it **asks again** instead of guessing.

### Responsible collections ("anti-loan-shark")

All of these are enforced in code, not left to the model:

| Guardrail | How it's enforced |
|---|---|
| No threats or shaming | An outbound safety filter blocks arrest, police, jail, shame and contact-scraping language before anything is spoken |
| AI disclosed upfront | The greeting says the call is automated, transcribed, and on behalf of the business |
| Customer can opt out any time | "stop", "human" or "leave me alone" ends the call and escalates |
| Hard turn limits | 30 turns per call; auto-escalate after 3 blocked offers or 8 stalled turns |
| No invented discounts | Grounding check on every amount and date |
| Merchant floor and extension cap | Kobo-exact Python math |

A short **polite-calls promise** is shown on the Rules screen and on the customer's phone screen.

---

## Tech stack

| Layer | Tools |
|---|---|
| Backend | FastAPI, Uvicorn, Pydantic, WebSockets (Python 3.12) |
| AI | ElevenLabs Scribe v3 (speech-to-text), Groq `gpt-oss-120b` / `gpt-oss-20b` (extraction), Groq Whisper (fallback speech-to-text) |
| Voice | Spitch (Nigerian voices, Yoruba/Hausa/Igbo speech-to-text), YarnGPT, ElevenLabs, browser speech fallback |
| Frontend | Next.js 16, React 19, Tailwind CSS 4, TypeScript, Radix UI |
| Data | Supabase Postgres + Realtime (in-memory fallback when not configured) |
| Deploy | Render (backend, `render.yaml`) and Vercel (frontend) |

## Languages

The agent replies in Pidgin or English to match the caller, and follows the caller into Yoruba, Hausa or Igbo and back: by what they speak, by naming the language, or with the buttons on the call screen. Set `SPITCH_API_KEY` for Nigerian voices and for hearing those three languages first. The replies in `backend/app/languages.py` are short and fixed, and still need review by native speakers.

---

## Run it locally (about 2 minutes)

```bash
# backend (Python 3.12+, uv)
cd backend && cp .env.example .env
# Optional keys: ELEVENLABS_API_KEY, GROQ_API_KEY, SPITCH_API_KEY, YARNGPT_API_KEY, SUPABASE_*, SESSION_SECRET
uv sync && uv run python main.py      # http://localhost:8000

# frontend (pnpm)
cd frontend && pnpm install && pnpm dev   # http://localhost:3000
```

Everything is optional: without keys the backend falls back to its heuristic brain, browser speech and in-memory storage, so judges can still run it. `GET /health` shows which storage is active. For Supabase, run `supabase/accounts.sql` once and then `supabase/grant_service_role.sql`.

**Production:** `backend/Dockerfile` and `render.yaml` for the backend, `frontend/vercel.json` for the frontend. Set `NEXT_PUBLIC_BACKEND_URL` so WebSockets connect directly over `wss://`.

## Tests

```bash
cd backend && uv run pytest     # 148 tests: validator, safety filter, opt-out, grounding, languages, accounts, demo
cd frontend && pnpm build       # type-check and production build
```

---

## Honest scope

- **No real phone network (PSTN).** The `/call` page is the customer's phone, so there is no Twilio or carrier trunking.
- **No real payments.** The payment link opens a real agreement page on the site (`/pay/{id}`) that shows the agreed amounts but takes no money. **Mark paid** simulates the payment webhook.
- **Messages are sent by the merchant.** KoloCall prepares the WhatsApp message and reminder (or an `sms:` link opened in the merchant's own phone); the merchant taps send. No SMS API is used.
- **Sample customers are illustrative.** They are invented demo data, and no real shop or customer is represented.
- **Speech-to-text can mishear Pidgin.** When it does, the agent asks again instead of guessing, and the transcript shows exactly what it heard.
- **Yoruba, Hausa and Igbo replies** are unreviewed by native speakers.
- **Next steps:** real payment links (Paystack), a carrier integration, native-speaker review, and Supabase Realtime RLS.

## Security notes

- Per-merchant signed bearer tokens (14-day TTL; passwords are scrypt-hashed) protect all REST routes.
- Pair codes gate the customer phone, and a single-use signed `join_token` gates each call socket, with exactly one socket per call.
- The demo workspace is isolated and rate-limited (12 creations per IP per 10 minutes). The server never stores calls, transcripts or audio.
- There is deliberately no global static API token, because it would break the public judge demo. `.env` is git-ignored.
- `AUDIT.md` records the security and reliability review and what was fixed.

---

## Credits

Everything used is credited, per Zura Hack Rule 03. All application code was written during the Zura Hack build window (7–20 Dec 2026).

- **Frameworks:** Next.js, React, Tailwind CSS, TypeScript, FastAPI, Uvicorn, Pydantic
- **UI:** Radix UI, Lucide icons, clsx, tailwind-merge, class-variance-authority
- **Python libraries:** groq SDK, supabase SDK, httpx, python-dotenv, pydantic-settings, tzdata, websockets
- **AI and voice APIs:** ElevenLabs (Scribe speech-to-text, text-to-speech), Groq (gpt-oss-120b / 20b, Whisper fallback), Spitch, YarnGPT
- **Database and realtime:** Supabase
- **Fonts:** Onest, Unbounded, JetBrains Mono (via `next/font/google`)
- **Ringtone:** original, generated by `frontend/scripts/make_ringtone.py`
- **AI tools used while building:** Claude (Anthropic)

Built by **John Samuel** ([@JohnASamue24013](https://x.com/JohnASamue24013))
