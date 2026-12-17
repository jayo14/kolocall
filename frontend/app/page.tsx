"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, MessageCircle, Mic, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { Logo } from "@/components/logo";
import { session } from "@/lib/api";
import { startDemo } from "@/lib/api";

const STEPS = [
  { icon: SlidersHorizontal, title: "Set your rules", body: "Pick a minimum deposit and a maximum extension. They are frozen when each call starts.", tone: "bg-lime-100 text-navy-700" },
  { icon: Mic, title: "It makes the call", body: "Speech is transcribed and answered in a warm Nigerian voice. It says up front that it is automated.", tone: "bg-navy-100 text-navy-700" },
  { icon: MessageCircle, title: "You get the promise", body: "The ledger updates live and a WhatsApp settlement card is ready to send.", tone: "bg-lime-100 text-lime-800" },
];

const VERDICTS = [
  { said: "“I fit drop 25,000 today, balance on Friday”", pill: "POLICY PASS · 55.6%", style: "bg-lime-100 text-lime-800" },
  { said: "“I go only pay 10k, delivery delayed”", pill: "ESCALATED · 22.2%", style: "bg-navy-800 text-white" },
  { said: "“10k abeg”, three times", pill: "BLOCKED × 3", style: "bg-lime-100 text-navy-800" },
];

export default function Home() {
  const [signedIn, setSignedIn] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setSignedIn(!!session.get()); }, []);
  const start = signedIn ? "/dashboard" : "/signup";
  const handleDemo = async () => {
    try {
      const d = await startDemo();
      session.set(d.token);
      if (d.pair_code) localStorage.setItem("kolocall.pair", d.pair_code);
      window.location.href = "/dashboard?demo=1";
    } catch (e) {
      alert("Demo unavailable. Try signing up instead.");
    }
  };
  return (
    <div className="mx-auto w-full max-w-6xl px-5 sm:px-8">
      <nav className="flex items-center justify-between py-6">
        <Logo />
        <div className="flex items-center gap-2">
          {!signedIn && <Link href="/login" className="rounded-full px-4 py-2.5 text-sm font-medium transition hover:bg-white">Log in</Link>}
          <Link href={start} className="rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-white transition hover:-translate-y-0.5">{signedIn ? "Open dashboard" : "Get started"}</Link>
        </div>
      </nav>

      <section className="relative grid items-center gap-12 py-14 lg:grid-cols-[1.1fr_.9fr] lg:py-24">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-3.5 py-1.5 text-xs font-medium text-navy-800">
            <span className="h-2 w-2 rounded-full bg-lime-400" /> Voice collections agent for Nigeria
          </span>
          <h1 className="font-display mt-7 text-5xl font-semibold leading-[1.02] sm:text-7xl">
            The call that gets you <em className="rounded-2xl bg-lime-300 px-2 [box-decoration-break:clone]">paid</em>, politely.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-700">
            KoloCall rings overdue customers, talks in natural English or Pidgin, and secures a payment promise. It stays inside the rules you set, and no one can talk it into a bad deal.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Link href={start} className="inline-flex items-center gap-2 rounded-full bg-lime-400 px-7 py-4 font-semibold text-ink shadow-lg shadow-lime-500/30 transition hover:-translate-y-0.5 hover:bg-lime-300">{signedIn ? "Open your dashboard" : "Create a free account"} <ArrowRight className="h-4 w-4" /></Link>
            <Link href="#how" className="rounded-full border border-line bg-white px-7 py-4 font-medium transition hover:-translate-y-0.5">How it works</Link>
            <button onClick={handleDemo} className="rounded-full border border-line bg-white px-7 py-4 font-medium transition hover:-translate-y-0.5">Try Live Demo (No Signup)</button>
          </div>
        </div>

        <div className="relative mx-auto w-full max-w-sm">
          <div className="rounded-[2.5rem] bg-ink p-3.5 shadow-2xl shadow-navy-900/30">
            <div className="space-y-3 rounded-[2rem] bg-background p-5">
              <div className="text-center">
                <div className="ring-pulse mx-auto mb-2 grid h-14 w-14 place-items-center rounded-full bg-lime-400"><Mic className="h-6 w-6 text-ink" /></div>
                <div className="font-semibold">Live call</div>
                <div className="num text-xs text-slate-600">negotiating</div>
              </div>
              <p className="max-w-[88%] rounded-2xl rounded-bl-sm border border-line bg-white px-3.5 py-2.5 text-[13px] leading-snug">Good afternoon. This is an automated call. It is transcribed.</p>
              <p className="ml-auto max-w-[88%] rounded-2xl rounded-br-sm bg-navy-100 px-3.5 py-2.5 text-[13px] leading-snug text-navy-900">Omo, money never complete o. I fit drop 25,000 today, balance on Friday.</p>
              <div className="rounded-2xl border border-lime-600/40 bg-lime-50 p-3">
                <div className="num text-[11px] font-bold text-lime-800">POLICY PASS · 55.6%</div>
                <div className="mt-1 text-[13px]">Deposit is above the floor. Extension is within the cap.</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-[2rem] bg-ink px-8 py-10 text-white sm:px-12">
        <p className="font-display max-w-2xl text-3xl leading-snug">“I go send am tomorrow” is not a payment plan.</p>
        <p className="mt-3 max-w-lg text-sm text-navy-200">Built for freelancers and campus vendors who lose cash to polite delay and hate chasing on WhatsApp.</p>
      </section>

      <section id="how" className="py-24">
        <div className="num text-xs font-semibold tracking-[.14em] text-navy-700">HOW IT WORKS</div>
        <h2 className="font-display mt-3 max-w-2xl text-4xl font-semibold leading-tight sm:text-5xl">Three steps from overdue to promised.</h2>
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {STEPS.map(({ icon: Icon, title, body, tone }, i) => (
            <div key={title} className="rounded-[2rem] border border-line bg-white p-8 shadow-sm shadow-navy-900/5">
              <span className={`grid h-14 w-14 place-items-center rounded-2xl ${tone}`}><Icon className="h-6 w-6" /></span>
              <div className="num mt-6 text-xs text-slate-600">0{i + 1}</div>
              <h3 className="font-display mt-1 text-2xl font-semibold">{title}</h3>
              <p className="mt-2 leading-relaxed text-slate-700">{body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="grid items-center gap-12 pb-24 lg:grid-cols-2">
        <div>
          <div className="num text-xs font-semibold tracking-[.14em] text-navy-700">GUARDRAILS</div>
          <h2 className="font-display mt-3 text-4xl font-semibold leading-tight sm:text-5xl">The code decides. Not the model.</h2>
          <p className="mt-5 flex gap-3 text-lg leading-relaxed text-slate-700"><ShieldCheck className="mt-1 h-6 w-6 shrink-0 text-navy-700" />A deterministic validator enforces your deposit floor, extension cap and dispute escalation. Money is compared exactly in kobo, and every reply comes from a template.</p>
        </div>
        <div className="space-y-3">
          {VERDICTS.map((v) => (
            <div key={v.said} className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-line bg-white px-6 py-5">
              <span className="text-[15px]">{v.said}</span>
              <span className={`num rounded-full px-3.5 py-1.5 text-xs font-bold ${v.style}`}>{v.pill}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="mb-20 rounded-[2.5rem] bg-navy-900 px-8 py-16 text-center text-white sm:px-12">
        <h2 className="font-display mx-auto max-w-2xl text-4xl font-semibold leading-tight sm:text-6xl">Stop chasing. Start getting paid.</h2>
        <Link href={start} className="mt-8 inline-block rounded-full bg-lime-400 px-8 py-4 font-semibold text-ink transition hover:-translate-y-0.5">{signedIn ? "Open dashboard" : "Create your account"}</Link>
      </section>

      <footer className="flex flex-wrap justify-between gap-4 border-t border-line py-8 text-sm text-slate-600">
        <Logo markClassName="h-7 w-7" />
        <span>Built for Zura Hack: Beta Edition · Track 01, AI and agents</span>
      </footer>
    </div>
  );
}
