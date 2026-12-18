"use client";

import { useEffect, useState } from "react";
import { Logo } from "@/components/logo";
import { session, startDemo } from "@/lib/api";

const VERDICT_ROWS = [
  {
    spoken: "“I fit drop 25,000 today, balance Friday.”",
    math: "2,500,000 / 4,500,000 kobo = 55.6%",
    verdict: "POLICY PASS",
    outcome: "PROMISED + WhatsApp card",
  },
  {
    spoken: "“I go only pay 10k, delivery delayed.”",
    math: "22.2% + dispute keyword",
    verdict: "ESCALATED",
    outcome: "Declines politely and flags you",
  },
  {
    spoken: "“10k abeg” three times",
    math: "3 blocked offers (cap = 3)",
    verdict: "BLOCKED x3",
    outcome: "Auto-escalates at floor",
  },
];

const SAFETY_RULES = [
  {
    title: "Outbound safety filter",
    summary: "Blocks arrest, police, and shaming words before audio plays.",
    insetLabel: "Blocked terms",
    insetValue: "arrest · police · jail",
  },
  {
    title: "Upfront AI disclosure",
    summary: "States immediately that the call is automated.",
    insetLabel: "Opening line",
    insetValue: "Automated call notice",
  },
  {
    title: "Instant human opt-out",
    summary: "Saying stop or human ends the call immediately.",
    insetLabel: "Opt-out trigger",
    insetValue: "“human” -> ESCALATED",
  },
  {
    title: "Hard 30-turn cap",
    summary: "Stops at 30 turns. Audio is never stored.",
    insetLabel: "Call limits",
    insetValue: "30 turns · 0 audio saved",
  },
];

export default function Home() {
  const [signedIn, setSignedIn] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSignedIn(Boolean(session.get()));
  }, []);

  const primaryHref = signedIn ? "/dashboard" : "/signup";
  const primaryLabel = signedIn ? "Open dashboard" : "Create a free account";

  const handleDemo = async () => {
    setDemoError(null);
    setDemoBusy(true);
    try {
      const d = await startDemo();
      session.set(d.token);
      if (d.pair_code) localStorage.setItem("kolocall.pair", d.pair_code);
      window.location.href = "/dashboard?demo=1";
    } catch {
      setDemoError("Demo backend is waking up. Try again or create a free account.");
      setDemoBusy(false);
    }
  };

  return (
    <>
      <header className="nav">
        <div className="wrap nav__bar">
          <a className="skip-link" href="#top">
            Skip to content
          </a>
          <a className="nav__logo" href="#top">
            <Logo />
          </a>
          <nav className="nav__links" aria-label="Main">
            <div className="nav__item">
              <a className="nav__link" href="#mechanism">
                How a call works
              </a>
            </div>
            <div className="nav__item">
              <a className="nav__link" href="#guardrails">
                Guardrails
              </a>
            </div>
            <div className="nav__item">
              <a className="nav__link" href="#safety">
                Safety
              </a>
            </div>
            <div className="nav__item">
              <a className="nav__link" href="#pairing">
                Phone pairing
              </a>
            </div>
          </nav>
          <div className="nav__actions">
            {!signedIn && (
              <a className="nav__link" href="/login">
                Log in
              </a>
            )}
            <a className="btn btn--primary" href={primaryHref}>
              {primaryLabel}
            </a>
          </div>
          <button className="nav__toggle" type="button" aria-expanded="false" aria-label="Menu">
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M2 5h14M2 13h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </header>

      <main id="top">
        {/* 1. HERO */}
        <section
          className="hero hero--collage hero--peek"
          data-work-window=""
          data-enter="still"
          data-hero-scale="large"
          data-scene="screen"
          data-ground="page"
          aria-labelledby="hero-h"
        >
          <div className="wrap">
            <div className="hero-text grid hero__grid">
              <div className="hero__text span-6">
                <h1 id="hero-h">Collect invoices faster</h1>
                <p className="hero__lead text-[#0b1f4b]">
                  English and Pidgin voice agent for Nigeria: enforces kobo rules and updates your ledger.
                </p>
                <div className="btn-row">
                  <a className="btn btn--primary" href={primaryHref}>
                    {primaryLabel}
                  </a>
                  <button type="button" className="btn btn--secondary" onClick={handleDemo} disabled={demoBusy}>
                    {demoBusy ? "Starting demo..." : "Try live demo"}
                  </button>
                </div>
                {demoError && (
                  <p className="mt-3 text-sm font-medium text-[#0b1f4b]" role="alert">
                    {demoError}
                  </p>
                )}
                <p className="hero__proof text-[#0b1f4b]">
                  4 sample invoices ready in <span data-assumed="city">Lagos</span>.
                </p>
              </div>

              <div
                className="hero__art kc-hero__art span-6 start-7"
                data-scroll="scrub"
                data-range="exit"
                role="img"
                aria-label="KoloCall merchant ledger showing four invoices and a live Pidgin call passing the 50% deposit floor"
              >
                <div className="ly-piece ly-piece--main kc-win" data-ui="">
                  <div className="kc-win__bar">
                    <span className="font-semibold text-[#0b1f4b]">KoloCall · Merchant Ledger</span>
                    <span className="num">Floor 50% · Cap 5d</span>
                  </div>
                  <div>
                    <div className="kc-win__row">
                      <div>
                        <strong className="block text-[#0b1f4b]">Chinedu Okeke</strong>
                        <span className="text-xs text-[#0b1f4b]">INV-104 · 3d overdue</span>
                      </div>
                      <span className="num font-semibold">₦45,000</span>
                      <span className="kc-chip kc-chip--pass">PROMISED</span>
                    </div>
                    <div className="kc-win__row">
                      <div>
                        <strong className="block text-[#0b1f4b]">Sister Bola</strong>
                        <span className="text-xs text-[#0b1f4b]">INV-105 · 5d overdue</span>
                      </div>
                      <span className="num font-semibold">₦60,000</span>
                      <span className="kc-chip kc-chip--due">OVERDUE</span>
                    </div>
                    <div className="kc-win__row">
                      <div>
                        <strong className="block text-[#0b1f4b]">Tunde Adeyemi</strong>
                        <span className="text-xs text-[#0b1f4b]">INV-106 · 9d overdue</span>
                      </div>
                      <span className="num font-semibold">₦120,000</span>
                      <span className="kc-chip kc-chip--esc">ESCALATED</span>
                    </div>
                    <div className="kc-win__row">
                      <div>
                        <strong className="block text-[#0b1f4b]">Ada Nwosu</strong>
                        <span className="text-xs text-[#0b1f4b]">INV-107 · 1d overdue</span>
                      </div>
                      <span className="num font-semibold">₦25,000</span>
                      <span className="kc-chip kc-chip--due">OVERDUE</span>
                    </div>
                  </div>
                </div>

                <div className="ly-piece ly-piece--note d-card" aria-hidden="true">
                  <div className="d-card__row">
                    <h5>Chinedu · Live Call</h5>
                    <span className="kc-chip kc-chip--pass">55.6% PASS</span>
                  </div>
                  <p className="mt-2 text-[13px] leading-snug text-[#0b1f4b]">
                    “Omo, I fit drop 25,000 today, balance on Friday.”
                  </p>
                  <p className="mt-2 num text-xs text-[#0b1f4b]">
                    2,500,000 kobo &ge; 2,250,000 floor
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. SIGNATURE / HELD STAGE (#mechanism) */}
        <section
          className="ar-sideways"
          id="mechanism"
          data-ar-track="sideways"
          data-scene="object"
          data-ground="page"
          data-signature=""
          data-own="pidgin-call-mechanism"
          aria-labelledby="mechanism-h"
        >
          <div className="ar-sideways__pin">
            <div className="wrap ar-sideways__head">
              <h2 id="mechanism-h" className="h-statement">
                Watch one Pidgin call clear your rules
              </h2>
              <p className="ar-sideways__count" data-ar-count="" aria-hidden="true"></p>
            </div>
            <div className="ar-sideways__row" role="group" aria-labelledby="mechanism-h" tabIndex={0}>
              <article className="ar-panel">
                <figure className="ar-plate border border-[#dbe3f0] bg-white p-5 text-left sm:p-6">
                  <div className="w-full max-w-lg space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eef2fa] pb-3">
                      <span className="font-semibold text-[#0b1f4b]">Chinedu Okeke · INV-104</span>
                      <span className="kc-chip kc-chip--due">OVERDUE · 3d</span>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl bg-[#f6f8fc] p-3 sm:p-4">
                        <span className="text-xs text-[#0b1f4b]">Invoice total</span>
                        <div className="mt-1 num text-lg font-semibold text-[#0b1f4b] sm:text-xl">₦45,000</div>
                      </div>
                      <div className="rounded-xl bg-[#f6f8fc] p-3 sm:p-4">
                        <span className="text-xs text-[#0b1f4b]">Min deposit (50%)</span>
                        <div className="mt-1 num text-lg font-semibold text-[#0b1f4b] sm:text-xl">₦22,500</div>
                      </div>
                    </div>
                  </div>
                </figure>
                <div className="ar-panel__text">
                  <h3>Chinedu · ₦45,000 overdue</h3>
                  <p>50% deposit floor locked.</p>
                </div>
              </article>

              <article className="ar-panel">
                <figure className="ar-plate border border-[#dbe3f0] bg-white p-5 text-left sm:p-6">
                  <div className="w-full max-w-lg space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eef2fa] pb-3">
                      <span className="font-semibold text-[#0b1f4b]">Whisper STT · Grounding</span>
                      <span className="kc-chip kc-chip--due">PIDGIN + ENGLISH</span>
                    </div>
                    <div className="rounded-xl bg-[#eef2fa] p-4 text-sm leading-relaxed text-[#0b1f4b]">
                      “Omo, I fit drop 25,000 today then balance on Friday.”
                    </div>
                  </div>
                </figure>
                <div className="ar-panel__text">
                  <h3>Pidgin offer extracted</h3>
                  <p>Transcript grounds every figure.</p>
                </div>
              </article>

              <article className="ar-panel">
                <figure className="ar-plate kc-plate--dark border border-[#12295f] p-5 text-left sm:p-6">
                  <div className="w-full max-w-lg space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1e3a8a] pb-3">
                      <span className="font-semibold text-white">Python Kobo Validator</span>
                      <span className="kc-chip kc-chip--esc">55.6% PASS</span>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl bg-[#12295f] p-3 sm:p-4">
                        <span className="text-xs text-[#f6f8fc]">Deposit offered</span>
                        <div className="mt-1 num text-lg font-semibold text-[#a3e635] sm:text-xl">₦25,000</div>
                      </div>
                      <div className="rounded-xl bg-[#12295f] p-3 sm:p-4">
                        <span className="text-xs text-[#f6f8fc]">Ledger status</span>
                        <div className="mt-1 num text-lg font-semibold text-white sm:text-xl">PROMISED</div>
                      </div>
                    </div>
                  </div>
                </figure>
                <div className="ar-panel__text">
                  <h3>Ledger flips to PROMISED</h3>
                  <p>55.6% clears floor; card ready.</p>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* 3. PROOF (#guardrails) */}
        <section className="section" id="guardrails" data-scene="quiet" data-ground="ink" data-reveal="up" aria-labelledby="guardrails-h">
          <div className="wrap">
            <div className="section-head">
              <h2 id="guardrails-h">Three calls, three verdicts</h2>
              <p className="t-lead">
                The model extracts numbers. Python decides what the agent promises.
              </p>
            </div>
            <div>
              <table className="kc-compare-table">
                <thead>
                  <tr>
                    <th>Customer says</th>
                    <th>Kobo validator check</th>
                    <th>Verdict</th>
                    <th>Ledger outcome</th>
                  </tr>
                </thead>
                <tbody>
                  {VERDICT_ROWS.map((row) => (
                    <tr key={row.verdict}>
                      <td className="font-medium text-white">{row.spoken}</td>
                      <td className="num text-sm text-[#e2e8f0]">{row.math}</td>
                      <td>
                        <span className="kc-chip kc-chip--esc">{row.verdict}</span>
                      </td>
                      <td className="text-[#f6f8fc]">{row.outcome}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* 4. SAFETY / OBJECTION (#safety) */}
        <section className="section" id="safety" data-scene="screen" data-ground="page" data-reveal="up" aria-labelledby="safety-h">
          <div className="wrap">
            <div className="section-head">
              <h2 id="safety-h">Built against loan-app harassment</h2>
              <p className="t-lead text-[#0b1f4b]">
                Every protection runs in code before audio leaves the server.
              </p>
            </div>
            <div className="kc-grid-2x2">
              {SAFETY_RULES.map((rule) => (
                <article key={rule.title} className="kc-rule-panel">
                  <div>
                    <h3 className="text-xl font-semibold text-[#0b1f4b]">{rule.title}</h3>
                    <p className="mt-2 text-[#0b1f4b]">{rule.summary}</p>
                  </div>
                  <div className="kc-rule-inset">
                    <span className="block text-xs font-semibold text-[#0b1f4b]">{rule.insetLabel}</span>
                    <span className="mt-1 block num text-xs font-medium text-[#0b1f4b]">{rule.insetValue}</span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 5. SECOND SCALE / PAIRING (#pairing) */}
        <section className="section" id="pairing" data-scene="quiet" data-ground="band" data-reveal="up" aria-labelledby="pairing-h">
          <div className="wrap">
            <div className="grid items-center gap-10 lg:grid-cols-12">
              <div className="lg:col-span-6">
                <h2 id="pairing-h">Pair any phone in six characters</h2>
                <p className="mt-4 text-lg text-[#0b1f4b]">
                  Use the dashboard browser phone or pair any Android at /call.
                </p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <a className="btn btn--primary" href="/call">
                    Open paired phone receiver
                  </a>
                </div>
              </div>
              <div className="lg:col-span-6">
                <div className="kc-rule-panel--dark">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1e3a8a] pb-4">
                    <span className="text-sm font-semibold text-white">Customer Phone Receiver</span>
                    <span className="kc-chip kc-chip--esc">PAIRED · K7M9P2</span>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="rounded-xl bg-[#12295f] p-4">
                      <span className="text-xs text-[#e2e8f0]">WebSocket Channel</span>
                      <p className="mt-1 num text-sm font-semibold text-white">/ws/events</p>
                    </div>
                    <div className="rounded-xl bg-[#12295f] p-4">
                      <span className="text-xs text-[#e2e8f0]">Single-Use Token</span>
                      <p className="mt-1 num text-sm font-semibold text-[#a3e635]">HMAC join_token</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 6. CLOSE (#close) */}
        <section className="closing" id="close" data-scene="split" data-ground="page" data-reveal="up" aria-labelledby="close-h">
          <div className="wrap">
            <div className="closing__cta close--split">
              <div className="close__panel">
                <h2 id="close-h">Start your first call</h2>
                <p className="t-lead">
                  Launch the four-invoice demo sandbox or create your workspace.
                </p>
                <dl className="close__facts">
                  <div>
                    <dt>Demo</dt>
                    <dd>4 Nigerian invoices</dd>
                  </div>
                  <div>
                    <dt>Rules</dt>
                    <dd>Kobo-exact Python</dd>
                  </div>
                  <div>
                    <dt>Audio</dt>
                    <dd>Never stored</dd>
                  </div>
                </dl>
                <div className="btn-row mt-4">
                  <a className="btn btn--primary" href={primaryHref}>
                    {primaryLabel}
                  </a>
                  <button type="button" className="btn btn--secondary" onClick={handleDemo} disabled={demoBusy}>
                    {demoBusy ? "Starting demo..." : "Try live demo"}
                  </button>
                </div>
              </div>
              <div className="close__media kc-rule-panel--dark">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">Demo Sandbox Ready</span>
                  <span className="kc-chip kc-chip--esc">4 INVOICES</span>
                </div>
                <p className="text-sm text-[#f6f8fc]">
                  Pre-loaded with Chinedu (₦45k), Sister Bola (₦60k), Tunde (₦120k), and Ada (₦25k).
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="footer footer--statement">
        <div className="wrap py-10">
          <div className="flex flex-col gap-4">
            <p className="font-display text-lg font-semibold text-[#0b1f4b]">KoloCall</p>
            <p className="text-sm text-[#0b1f4b]">
              <span data-assumed="city">Lagos, Nigeria</span> ·{" "}
              <a className="underline" href="mailto:support@kolocall.example" data-assumed="email">
                Contact support
              </a>
            </p>
            <div className="flex flex-wrap gap-6 text-sm font-medium text-[#0b1f4b]">
              <a href="/signup">Create account</a>
              <a href="/login">Log in</a>
              <a href="/dashboard">Dashboard</a>
              <a href="/call">Phone receiver</a>
            </div>
          </div>
        </div>
      </footer>
    </>
  );
}
