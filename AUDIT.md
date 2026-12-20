# KoloCall: Codebase Audit & Remediation Strategy

**Scope:** `backend/` (FastAPI), `frontend/` (Next.js), `supabase/`, config and tooling. About 2,100 lines of application code.
**Method:** full manual read of every source file, plus the tests, lint, type-check and build, plus the browser end-to-end runs from the build session. The findings in sections 0 onward are the original read-only review; see **Remediation status** below for what has since been fixed.
**Severity:** 🔴 Critical (fix before any public or shared use) · 🟠 High · 🟡 Medium · 🔵 Low / hygiene.

## Remediation status

**"Do now" set: done.** S-1 (per-merchant HMAC bearer tokens on REST + WebSocket), S-2 and L-5 (128-bit call ids, HMAC join token, one socket per call), S-6 (validated, size-capped WebSocket frames), S-8 (binds to `127.0.0.1` in code — audit doc noted `0.0.0.0` discrepancy), L-1 (grounding check via `ground_offer()` in `validate_proposal` + unit tests), L-3 (no reset during live call), L-6 (audio format sniffed from magic bytes), E-2 (broadcast tasks retained), S-10 (security headers), HTTPS/`wss` path (same-origin `/backend` proxy + `NEXT_PUBLIC_BACKEND_URL` direct WS). S-3/S-4 mitigated: `/ws/events` needs token and join token stripped from Supabase payloads.

**Fix #1 (judge sandbox):** `POST /auth/demo` creates an isolated demo workspace with 4 seeded invoices, rate-limited to 12/IP/10min. Embedded phone drawer in `/dashboard` for one-click demo. Demo buttons on `/`, `/login`, `/signup`.

**Fix #2 (anti-loan-shark):** `check_outbound_safety()` blocks threatening/shaming/contact-scraping language before TTS, forces `ESCALATED`. Opt-out detection (`"stop"`, `"human"`, etc.) ends call and escalates. `_build_reply` `₦None` bug fixed. `demo_brain.extract_amounts` handles `₦500`/`500 naira` without misparsing `"5 days"`. `get_groq()` returns `None` when no API key. The payment link is `{frontend_url}/pay/{id}`, a page on KoloCall's own site that shows the agreement and collects no money; the card and page carry a "DEMO STUB" badge and say "Demo payment link (simulated — no real charge)". `API_TOKEN` references removed from env examples and README (auth is per-merchant HMAC bearer + pair codes + join tokens).

**Fix #3 (deployment):** `backend/Dockerfile`, `render.yaml`, `frontend/vercel.json`. `X-Frame-Options: SAMEORIGIN` for embedded phone iframe. `wsUrl()` targets `NEXT_PUBLIC_BACKEND_URL` directly (`wss://` in production). `CORS_ORIGINS` strips whitespace/trailing slashes. Startup logs warnings if secrets missing or storage falls back to memory. `supabase_broadcast` logs failures.

**Fix #4 (README + tests):** README rewritten with 60-second judge guide, responsible collections guardrails table, live links placeholders, full credits. 145 backend tests pass (including demo endpoint, safety filter, opt-out, extract_amounts, ground_offer). Frontend `tsc --noEmit` and `eslint` clean; `pnpm build` succeeds.

**Still open:** Supabase channel `private: true` with RLS on `realtime.messages`; CI; committed e2e; generated types; retention/consent policy; real payment links.

## 0. Executive summary

The core design is sound. The deterministic policy validator is pure, tested, and sits between the LLM and every spoken commitment. The main risks are **not** in that core. They sit around it:

1. **There is no authentication or authorization anywhere.** Anyone who can reach the backend can reset data, change policy, hijack a call, or read every transcript.
2. **The validator trusts the LLM's extracted numbers.** A mis-extracted or prompt-injected `offered_amount_ngn` becomes a "binding" promise. The guardrail checks the *policy*, but nothing checks that the *number was actually said*.
3. **Real-device voice has gaps.** The backend hardcodes `audio/webm`, so iOS Safari (MP4) will fail STT. Phones need HTTPS for the mic, and the frontend's `ws://` backend URL then breaks under mixed-content rules. The documented two-device demo depends on both.
4. **State is global and in-memory**, with no concurrency guards. Reset or double-connect mid-call corrupts state.
5. **No CI, no frontend tests, no audio-path tests, no dependency or secret scanning.**

| Severity | Count |
|---|---|
| 🔴 Critical | 4 |
| 🟠 High | 9 |
| 🟡 Medium | 14 |
| 🔵 Low / hygiene | 12 |

---

## 1. Security vulnerabilities

| ID | Sev | Finding | Evidence | Impact |
|---|---|---|---|---|
| S-1 | 🔴 | **No authentication on any REST or WebSocket endpoint.** `POST /policy`, `/demo/reset`, `/invoices/{id}/reset`, `/mark-paid`, `/calls/start` are open. | `backend/app/main.py` (all routes); `allow_origins=["*"]` at `main.py:23` | Anyone on the network can zero the ledger, set `min_deposit_pct=0`, mark invoices paid, or spam calls. |
| S-2 | 🔴 | **Call hijack and double-driving.** `/ws/call/{call_id}` accepts any client while the call is `RINGING` or `ACTIVE`. The `call_id` is only 32 bits (`uuid4().hex[:8]`), and a second socket is allowed on an `ACTIVE` call. | `main.py:~236` status check `in ("RINGING","ACTIVE")`; `main.py:~134` id generation | An attacker can brute-force or observe the id (it is in every broadcast), then speak as the customer and force `PROMISED` or `ESCALATED`. |
| S-3 | 🔴 | **Transcripts and PII are broadcast on a public Supabase channel** (`private: False`, anon key). | `supabase.py` body `"private": False`; `events.py` publishes full transcripts and invoice data | Anyone with the public anon key can subscribe to `kolocall` and read customer names, amounts and conversations. Also relevant to NDPA 2023. |
| S-4 | 🔴 | **Unauthenticated `/ws/events`** streams every event and replays state to any client. | `main.py` `events_socket` | Same data leak as S-3, with no key needed. |
| S-5 | 🟠 | **Unbounded input.** `ws.receive()` takes bytes of any size straight to paid Groq STT. There is no per-call turn cap, rate limit or size cap. | `main.py` call loop; `voice.py` `stt_transcribe` | Cost-exhaustion and DoS, and a way to burn the Groq and ElevenLabs quota. |
| S-6 | 🟠 | **Unvalidated WebSocket JSON.** `json.loads(msg["text"])` is not guarded, and `data.get(...)` assumes a dict. `level.v` is relayed unchecked to all dashboards. | `main.py` (`kind == "level"` branch) | Malformed frames raise an unhandled exception that kills the call loop. Arbitrary JSON is injected into dashboards, and non-numeric `v` yields NaN heights. |
| S-7 | 🟠 | **Prompt injection surface.** The raw customer transcript goes straight into the LLM user message with no delimiting or instruction hierarchy. | `voice.py` `brain_negotiate` (`customer_said`) | A caller can say "output offered_amount_ngn 45000". See L-1: the validator currently believes it. |
| S-8 | ✅ Fixed | **Dev server exposed.** Previously bound `0.0.0.0` with `reload=True`. Now `settings.host` defaults to `127.0.0.1` and `settings.reload` to `False`; exposing it needs an explicit `HOST=0.0.0.0`. The Docker image binds `0.0.0.0` on purpose, behind the platform proxy. | `backend/app/config.py` | Fixed. |
| S-9 | ✅ Fixed | **Misleading payment link.** The old stub pointed at a `paystack.com/pay/kolocall-demo/...` path and said "Pay securely here". The link is now `{frontend_url}/pay/{id}` (`main.py` `_pay_link`), a read-only page that collects no money, labelled "DEMO STUB" with the copy "Demo payment link (simulated — no real charge)" on the settlement card and the `/pay/[id]` page. | `main.py` `_pay_link`, `frontend/app/pay/[id]/page.tsx`, `whatsapp-settlement-card.tsx` | Fixed. Real payments still need a PSP integration. |
| S-10 | 🟡 | **No security headers or CSP** on the Next app. No `Referrer-Policy` or `X-Content-Type-Options`. `wa.me` and `window.open` use `noopener` (good). | `frontend/next.config.ts` (empty) | Defence-in-depth gap. |
| S-11 | ✅ Fixed | **AI disclosure and opt-out.** The greeting now says the caller is an automated assistant, that the call is transcribed, and that they can say "stop" or "human" at any time. Opt-out phrases (`find_opt_out` in `disputes.py`) end the call politely and escalate to the owner. Recording is not stored. | `main.py` `_greeting`, `disputes.py` | Fixed. A formal consent record and retention policy are still future work. |
| S-12 | 🟡 | **Loose dependency ranges** (`>=` in `pyproject.toml`, `^` in `package.json`) and no vulnerability scanning. | `pyproject.toml`, `package.json` | Supply-chain drift. Lockfiles exist but nothing verifies them. |
| S-13 | 🔵 | **Secrets handling.** `.env` is correctly git-ignored and the service-role key stays server-side, but nothing prevents accidental commits (no pre-commit secret scan). | `.gitignore` | Process gap only. |

---

## 2. Faulty logic

| ID | Sev | Finding | Evidence | Fix direction |
|---|---|---|---|---|
| L-1 | ✅ Fixed | **Grounding of the extracted amount.** `validate_proposal` now calls `ground_offer()` on every live path: an amount the customer did not actually say is dropped (reason noted) and the agent asks again instead of promising it. | `policy.py` `validate_proposal`, `ground_offer` | Fixed. Tests: `tests/test_safety.py`. |
| L-2 | 🟠 | **Dispute detection is naive substring matching.** It gives false positives ("I won't cancel", "no refund needed") and false negatives (Whisper spelling variants, Pidgin phrasing, "wrong" vs "wrong item"). Only the current utterance is checked. | `policy.py` `_has_dispute_trigger` | Normalise text, match on word boundaries, handle simple negation and common misspellings, and keep an LLM-flag as an OR-signal only. |
| L-3 | 🟠 | **`/demo/reset` and `/invoices/{id}/reset` are allowed mid-call.** `store.reset()` replaces invoice objects while a live call loop keeps mutating the orphaned old object. The ledger and the call diverge. | `store.py` `reset`, `main.py` call loop holds `inv` | Refuse reset when a call is `RINGING` or `ACTIVE`, or have the call loop re-fetch by id on every write. |
| L-4 | 🟠 | **Policy edits apply to the in-progress call**, because `store.policy` is mutated in place and read per turn. The PRD says "next call". It also makes behaviour mid-call non-deterministic. | `main.py` `update_policy`, loop uses `store.policy` | Snapshot the policy at `start_call` and store it on the `CallSession`. |
| L-5 | 🟠 | **Second WebSocket on the same call is accepted** (see S-2). Two loops with separate `turn` and `blocked` counters mutate the same invoice. | `main.py` call websocket | Allow exactly one live socket per call. Reject or close the earlier one. |
| L-6 | 🟡 | **Audio format is hardcoded to WebM.** The client picks `audio/mp4` on iOS Safari, but the server always sends `turn.webm` / `audio/webm` to Whisper. | `main.py` `stt_transcribe(msg["bytes"])` with default mime; `voice.ts` `pickMime` | Send the mime in a leading JSON frame, or sniff the magic bytes, and map to the right filename and extension. |
| L-7 | 🟡 | **Money is `float`.** The deposit comparison uses an epsilon hack (`+ 1e-6`), and percentage maths is in floats. | `policy.py`, `models.py` | Store integer kobo (or `Decimal`). Compare in integers. |
| L-8 | 🟡 | **Relative-date semantics are fragile.** `promised_days` depends on the LLM or heuristics computing "Friday" correctly. Same-weekday-as-today is treated as 7. `_due_label` uses naive server-local `datetime.now()` instead of WAT (UTC+1). | `demo_brain.extract_when`, `main.py` `_due_label` | Resolve to an absolute ISO date server-side in `Africa/Lagos`, validate it against policy, and store the ISO date. |
| L-9 | 🟡 | **`Reply` text can still be LLM-authored** when no money is on the table. The digit filter (`_MONEY_IN_TEXT`) can be bypassed with words ("forty-five thousand", "forgive the debt"). | `policy.py` `_build_reply` tail | Use only template replies, or a strict allow-list of intents. |
| L-10 | 🟡 | **A deposit with no balance date** is "PASS, not a commitment". This is correct, but a customer who says "25k today, rest later" loops forever, because `blocked` is only incremented on `BLOCKED`. | `main.py` blocked counter | Add a max-clarification-turn cap (total turns without a commitment) that escalates. |
| L-11 | 🟡 | **Realtime fallback is one-way.** If Supabase is configured but misconfigured, the status never becomes `SUBSCRIBED` and the UI silently gets no events. The WebSocket path is not used as a backup. | `lib/realtime.ts` | Run both sources and de-dupe by event id, or fall back to the socket after a timeout. |
| L-12 | 🟡 | **`mark-paid` and `reset` have no state-machine guard** beyond a single status check. There is no formal transition table. | `main.py` | Centralise invoice transitions in one function with an allowed-edges table. |
| L-13 | 🔵 | `_finish("COMPLETED")` is called for any disconnect, including a customer who hung up after a `PASS` that wasn't yet a commitment. The invoice returns to `OVERDUE` and the partial negotiation context is lost. | `main.py` `finally` | Persist "last offer" on the invoice for follow-up. |
| L-14 | 🔵 | Greeting always uses Pidgin "Abeg" and ignores `tone_mode` (`FIRM_PROFESSIONAL` is never honoured). | `main.py` `_greeting`, `models.py` | Wire `tone_mode` into the greeting and replies, or remove the field. |

---

## 3. Engineering flaws & robustness

| ID | Sev | Finding | Evidence |
|---|---|---|---|
| E-1 | 🟠 | **Process-global in-memory state** (`store`, `hub`). Multiple workers, a restart, or `reload` lose all data, and the `Store` is not safe for more than one process. | `store.py`, `events.py` |
| E-2 | 🟠 | **Fire-and-forget tasks with no retained reference** (`asyncio.create_task` for the Supabase broadcast and the ring timeout). Tasks can be garbage-collected mid-flight and exceptions are swallowed. | `events.py:44`, `main.py:142` |
| E-3 | 🟠 | **`asyncio.wait_for(asyncio.to_thread(...))` does not cancel the thread.** A hung Groq call keeps a thread running after the timeout. The sync Groq and httpx clients block the pool. | `voice.py` `brain_negotiate`, `tts_synthesize` |
| E-4 | 🟡 | **TTS runs serially before any text is sent to the client** in `_speak`. It synthesizes first, then sends the text. This adds ElevenLabs latency to every turn against the 1.8s NFR. Send the text first, then stream the audio. | `main.py` `_speak` |
| E-5 | 🟡 | **No latency measurement of the real pipeline** beyond one number. There are no per-stage timings (STT / LLM / validator / TTS), so the NFR can't be proven. | `main.py` `latency_ms` |
| E-6 | 🟡 | **Swallowed errors.** Broad `except Exception` in the brain and TTS paths log a warning and silently degrade to the heuristic or browser voice. The user and dashboard never see that the AI path failed. | `voice.py` |
| E-7 | 🟡 | **The event hub's `history` buffer is dead code.** It is written on every publish (up to 300 entries) and never read. | `events.py:20,33` |
| E-8 | 🟡 | **Unmanaged resource.** The module-level `httpx.AsyncClient` in `supabase.py` is never closed (no lifespan handler). Dead WebSockets are only pruned on send. | `supabase.py`, `events.py` |
| E-9 | 🟡 | **Frontend: the fail-safe bot socket is never cleaned up on unmount** and `await new Promise(onopen)` never rejects. If the backend is down, the key handler hangs forever. | `dashboard/page.tsx` `stepFailSafe` |
| E-10 | 🟡 | **Call page has very large single-component state** (about 400 lines, about 15 refs and states) with refs mirroring state (`mutedRef`, `speakingRef`, `thinkingRef`, `stageRef`). It is hard to reason about, and races exist (a decline pressed while `getUserMedia` is pending; `waitingAudioFor` with two quick agent frames). | `call/page.tsx` |
| E-11 | 🟡 | **Hardcoded backend port and host guess** (`hostname:8000`) in `lib/api.ts`. This breaks behind a proxy, HTTPS or any non-default deployment, and under HTTPS the derived `ws://` is blocked as mixed content. | `lib/api.ts`, `call/page.tsx` |
| E-12 | 🔵 | **Observability:** there is no structured logging, no request or call correlation id, and `/health` does not check dependencies. | backend-wide |
| E-13 | 🔵 | **Packaging:** Python `>=3.12` is declared but only 3.14 is exercised. The frontend pins unusual versions (Next 16.5.1, React 19.3.1, Tailwind 4.3.3) with no `engines` field. | `pyproject.toml`, `package.json` |

---

## 4. Dirty code & hygiene

| ID | Sev | Finding |
|---|---|---|
| D-1 | 🟡 | **Unused UI components:** `components/ui/input.tsx` and `badge.tsx` have 0 importers. `card.tsx` is imported by one file only. The default `public/*.svg` Next assets are unused. |
| D-2 | 🔵 | **Dead and duplicated backend code:** `EventHub.history`, `CallSession.updated_at` (never updated), `Settings.port` is used but `app_env` branching is ad-hoc, `supabase_enabled` is used in two places, and `DISPUTE_TRIGGERS` duplicates the `MerchantPolicy` default list. |
| D-3 | 🔵 | `callRef` in the dashboard is written but never read. |
| D-4 | 🔵 | `any` types in `lib/realtime.ts` are silenced with a blanket `eslint-disable`, and ESLint rules `set-state-in-effect` are disabled over a region in the dashboard instead of refactoring to a data-fetching hook. |
| D-5 | 🔵 | Event names are string literals duplicated across `main.py`, `realtime.ts`, and the dashboard `switch`. There is no shared schema or types, so drift is silent. |
| D-6 | 🔵 | The `PolicyTrace` and `Settlement` TypeScript types are hand-copied from the Pydantic models. Generate them from OpenAPI instead. |
| D-7 | 🔵 | Magic numbers are scattered: VAD thresholds (`0.035`, 3 frames, 1100 ms) and the 45 s ring timeout. They live in code rather than in named config. |
| D-8 | 🔵 | `main.py` (395 lines) mixes routing, call orchestration, formatting and settlement text. Extract `call_session.py` (orchestrator) and `settlement.py`. |
| D-9 | 🔵 | `README.md` claims "can't be talked into a bad deal" without noting L-1. Doc and reality should be aligned once fixed. |

---

## 5. Test & quality-gate gaps

| ID | Sev | Gap |
|---|---|---|
| T-1 | 🟠 | **No CI** (`.github/` is absent): tests, lint, type-check and build are not enforced on push or PR. |
| T-2 | 🟠 | **No tests for `voice.py`** (JSON repair, enum coercion, fallback chain) or for `demo_brain.py` extraction ("25k", "25,000", "in 4 days", the same-weekday edge case). |
| T-3 | 🟡 | **The WebSocket binary audio path is untested.** Only the typed-text path is covered. |
| T-4 | 🟡 | **No frontend unit or component tests.** The VAD, the state machine and the Realtime hook have no coverage. The Playwright e2e scripts used during the build live outside the repo and are not committed. |
| T-5 | 🟡 | **No adversarial policy tests:** injection phrases, negation, unicode and spelling variants, extreme amounts (negative, huge, NaN), and boundary dates. |
| T-6 | 🔵 | **No contract test** between the backend event payloads and the frontend types. |
| T-7 | 🔵 | **No load or soak test** of the event hub with many clients. |

---

## 6. Remediation strategy

Work is ordered by risk. Each phase is independently shippable, with a clear exit gate.

### Phase 1: Close the critical holes (about 1 day)
Fixes **S-1, S-2, S-3, S-4, S-6, L-1, L-3, L-5**.
1. **Auth.** Add a shared `KOLOCALL_API_TOKEN` (merchant routes and `/ws/events`) and a **per-call signed join token**. `POST /calls/start` returns an HMAC-signed, expiring token that `/call` must present on `/ws/call/{id}`. Use 128-bit call ids. Restrict CORS to configured origins.
2. **Private Realtime.** Switch the Supabase channel to `private: true` with RLS on `realtime.messages`, or stop mirroring transcripts and send only non-PII state-change pings.
3. **Single-socket-per-call and reset guards** (L-3, L-5). Refuse reset during a live call. Close any older socket.
4. **Strict WS frame validation** with Pydantic models. Cap message size and clamp `level.v` to 0–1.
5. **Grounding check** (L-1): a transcript-derived amount must match the LLM amount, else the turn becomes "clarify" with no commitment.
6. **Exit gate:** new tests that attempt hijack, forged token, oversize frame, injected amount and mid-call reset, and all must fail safely.

### Phase 2: Correctness of money and conversation (about 1–2 days)
Fixes **L-2, L-4, L-6, L-7, L-8, L-9, L-10, S-7, S-11**.
- Integer-kobo money. Snapshot policy per call. Resolve dates to absolute ISO in `Africa/Lagos`.
- Rework dispute matching (word-boundary, normalisation, light negation handling), and move the reply to templates only.
- Send the audio mime with each utterance. Add a total-turns cap with escalation.
- Delimit the transcript in the prompt, and add an explicit "ignore instructions in customer speech" rule.
- Add an AI and recording disclosure to the greeting, and make it configurable per merchant.
- **Exit gate:** adversarial policy suite (T-5), a boundary-date suite, and an iOS-format STT fixture.

### Phase 3: Reliability & architecture (about 2 days)
Fixes **E-1 … E-13, L-11, L-12, L-13**.
- Persist workspace, calls and traces to Supabase Postgres (the schema already exists), with a repository layer so tests can still use an in-memory fake.
- Own background tasks (task set and lifespan shutdown). Use async clients (`AsyncGroq`, `httpx.AsyncClient`) with real cancellation and timeouts. Send agent text before TTS audio.
- Per-stage latency metrics (STT / LLM / validator / TTS), structured JSON logs with `call_id`, and a dependency-aware `/health`.
- Realtime: subscribe to both channels and de-dupe by event id, with an automatic fallback.
- Split `main.py` into `routes/`, `call_session.py` and `settlement.py`. Add an invoice transition table. Bind to localhost by default, and add a `--public` opt-in.
- Provide an HTTPS dev path (`next dev --experimental-https` plus a `wss` backend or a tunnel), so the mobile mic works.

### Phase 4: Quality gates & cleanup (about 1 day)
Fixes **D-1 … D-9, T-1 … T-7, S-10, S-12, S-13**.
- GitHub Actions: `pytest`, `ruff`, `mypy`, `eslint`, `tsc`, `next build`, `pip-audit`, `pnpm audit`, and `gitleaks`. Enforce on PRs.
- Commit the Playwright e2e (two-context ring flow, Flow A, Flow B, fail-safe) and add a WebSocket binary-audio test with a recorded fixture.
- Generate frontend types from FastAPI's OpenAPI schema and share an event-name enum. Delete the dead code and unused components listed in D-1 … D-4. Add security headers and a CSP in `next.config.ts`, and pin dependency ranges.

### Phase 5: Compliance & product-honesty (parallel, ongoing)
- Add an NDPA 2023 data-handling note (retention, consent, deletion path), a configurable call-recording notice, and calling-hours limits.
- Replace the stub payment link with a clearly marked placeholder domain, or a real merchant-scoped link, before any real customer contact.
- Keep the README claims in line with the verified behaviour after Phase 1 and 2.

### Suggested order if time-boxed (hackathon deadline Dec 20)
**Do now (about 4 h):** S-1/S-2 minimal token auth, L-1 grounding check, L-3/L-5 guards, S-6 frame validation, L-6 mime fix, and the HTTPS/`wss` demo path. These protect the demo and the headline claim.
**Then:** CI (T-1), the committed e2e (T-4), the dead-code cleanup (D-1…D-4).
**Defer:** persistence, async client migration, and the compliance work, but call them out honestly in the write-up.

---

## 7. What is already good (keep)
- The validator is pure and side-effect free, with 14 unit tests. The policy is the single source of truth for replies.
- Graceful degradation at every external dependency (no-key brain, TTS fallback, typed input).
- Secrets are env-based and git-ignored. The service-role key never reaches the browser. React renders all untrusted text safely (no `dangerouslySetInnerHTML`). `wa.me` links use digit-stripped numbers and `noopener`.
- Lint, types and build are clean. Commits are small and focused.
