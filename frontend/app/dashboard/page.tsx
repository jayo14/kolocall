"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, BadgeCheck, Gauge, MessageCircle, Mic, PhoneCall, RotateCcw, ShieldCheck, Wifi, WifiOff, Zap } from "lucide-react";
import { StatusBadge } from "@/components/status-badge";
import { VerdictPill } from "@/components/verdict-pill";
import { WhatsAppSettlementCard } from "@/components/whatsapp-settlement-card";
import { Button } from "@/components/ui/button";
import { Slider, SliderRange, SliderThumb, SliderTrack } from "@/components/ui/slider";
import { api, inr, wsUrl, type Invoice, type Policy, type PolicyTrace, type Settlement } from "@/lib/api";
import { useRealtime } from "@/lib/realtime";
import { speakWithBrowser } from "@/lib/voice";

type FeedItem =
  | { kind: "agent" | "customer"; text: string; turn: number; id: number }
  | { kind: "trace"; trace: PolicyTrace; id: number };
type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;
interface CallInfo { call_id: string; invoice_id: string; customer_name: string; amount_ngn: number; item_description: string; status: string }

const BARS = 36;
const IDLE_BARS = Array(BARS).fill(0.05);

/** Shift+D fail-safe: the dashboard plays the customer through the REAL backend pipeline. */
function weekdayIn(days: number) {
  return new Date(Date.now() + days * 864e5).toLocaleDateString("en-US", { weekday: "long" });
}
const scripts = () => ({
  A: { label: "Flow A · ₦25k split", lines: ["Good afternoon, who is this?", `Omo, money never complete o, I fit drop 25,000 today then balance on ${weekdayIn(4)}.`] },
  B: { label: "Flow B · lowball + dispute", lines: ["I go only pay 10k total, or I no pay at all, delivery delayed."] },
});

function Kpi({ label, value, tone, sub }: { label: string; value: string; tone?: string; sub?: string }) {
return (
  <div className="rounded-2xl border border-white/10 bg-surface/80 p-4">
    <div className="text-[10px] uppercase tracking-widest text-slate-400">{label}</div>
    <div className={`num mt-1 text-2xl font-bold ${tone ?? ""}`}>{value}</div>
    {sub && <div className="mt-1 text-[11px] text-slate-500">{sub}</div>}
  </div>
);
}

export default function Dashboard() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [policy, setPolicy] = useState<Policy>({ business_name: "Okapi Creative Studio", min_deposit_pct: 50, max_extension_days: 5 });
  const [call, setCall] = useState<CallInfo | null>(null);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [bars, setBars] = useState<number[]>(IDLE_BARS);
  const [agentState, setAgentState] = useState<string>("");
  const [settlement, setSettlement] = useState<Settlement | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [failSafe, setFailSafe] = useState(false);
  const [script, setScript] = useState<"A" | "B">("A");
  const [step, setStep] = useState(0);
  const [health, setHealth] = useState<Record<string, string> | null>(null);

  const idRef = useRef(0);
  const callRef = useRef<CallInfo | null>(null);
  const botWs = useRef<WebSocket | null>(null);
  const feedEnd = useRef<HTMLDivElement>(null);
  const lastLevel = useRef(0);
  useEffect(() => { callRef.current = call; }, [call]);

  const notify = (m: string) => { setToast(m); setTimeout(() => setToast(null), 3500); };
  const push = useCallback((item: DistributiveOmit<FeedItem, "id">) => setFeed((f) => [...f, { ...item, id: ++idRef.current } as FeedItem]), []);

  const loadState = useCallback(async () => {
    const s = await api<{ invoices: Invoice[]; policy: Policy }>("/state");
    setInvoices(s.invoices); setPolicy(s.policy);
  }, []);

  const loadSettlement = useCallback(async (invoice_id: string) => {
    try { setSettlement(await api<Settlement>("/settlement/whatsapp", { method: "POST", body: JSON.stringify({ invoice_id }) })); } catch (e) { notify((e as Error).message); }
  }, []);

  const link = useRealtime((event, p) => {
    switch (event) {
      case "call_ringing": setCall({ ...p }); setFeed([]); setSettlement(null); break;
      case "call_active": setCall((c) => (c ? { ...c, status: "ACTIVE" } : c)); break;
      case "transcript": setAgentState(""); if (p.speaker === "customer" || p.speaker === "agent") push({ kind: p.speaker, text: p.text, turn: p.turn }); break;
      case "policy_trace": push({ kind: "trace", trace: p }); break;
      case "call_promised": setCall((c) => (c ? { ...c, status: "PROMISED" } : c)); loadSettlement(p.invoice_id); break;
      case "call_escalated": setCall((c) => (c ? { ...c, status: "ESCALATED" } : c)); notify("Escalation: the AI handed this to you."); break;
      case "call_declined": case "call_ended": setCall((c) => (c && c.call_id === p.call_id && c.status !== "PROMISED" && c.status !== "ESCALATED" ? { ...c, status: p.status } : c)); break;
      case "invoice_update":
        setInvoices((list) => list.map((i) => (i.id === p.invoice.id ? p.invoice : i)));
        setFlash(p.invoice.id); setTimeout(() => setFlash(null), 1400); break;
      case "policy_update": setPolicy((x) => ({ ...x, ...p })); break;
      case "payment_received": notify(`Payment received · ${inr(p.amount_ngn)}`); break;
      case "workspace_reset": setInvoices(p.invoices); setCall(null); setFeed([]); setSettlement(null); break;
      case "agent_state": setAgentState(p.state); break;
      case "audio_level": {
        const now = performance.now();
        if (now - lastLevel.current < 60) break;
        lastLevel.current = now;
        setBars((b) => [...b.slice(1), Math.max(0.05, Math.min(1, p.v))]);
        break;
      }
    }
  });

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => { loadState().catch(() => notify("Backend unreachable. Start it on :8000")); api<Record<string, string>>("/health").then(setHealth).catch(() => {}); }, [loadState]);
  useEffect(() => { if (link === "live") loadState().catch(() => {}); }, [link, loadState]);
  /* eslint-enable react-hooks/set-state-in-effect */
  useEffect(() => { feedEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [feed]);
  // equalizer settles back to idle
  useEffect(() => { const t = setInterval(() => setBars((b) => b.map((v) => Math.max(0.05, v * 0.82))), 120); return () => clearInterval(t); }, []);

  // ------------------------------------------------------------ actions
  const startCall = (id: string) => api("/calls/start", { method: "POST", body: JSON.stringify({ invoice_id: id }) }).catch((e) => notify(e.message));
  const commitPolicy = (patch: Partial<Policy>) => api("/policy", { method: "POST", body: JSON.stringify(patch) }).catch((e) => notify(e.message));
  const markPaid = (id: string) => api(`/invoices/${id}/mark-paid`, { method: "POST" }).catch((e) => notify(e.message));
  const resetInvoice = (id: string) => api(`/invoices/${id}/reset`, { method: "POST" }).catch((e) => notify(e.message));
  const resetAll = () => api("/demo/reset", { method: "POST" }).then(() => notify("Demo workspace reset")).catch((e) => notify(e.message));

  // ------------------------------------------------------------ fail-safe (Shift+D)
  const stepFailSafe = useCallback(async () => {
    const lines = scripts()[script].lines;
    if (step >= lines.length) return notify("Script finished. Press R to reset, or switch scenario.");
    let ws = botWs.current;
    if (!ws || ws.readyState > 1) {
      await api("/invoices/inv_001/reset", { method: "POST" }).catch(() => {});
      const c = await api<{ call_id: string; join_token: string }>("/calls/start", { method: "POST", body: JSON.stringify({ invoice_id: "inv_001" }) }).catch((e) => { notify(e.message); return null; });
      if (!c) return;
      ws = new WebSocket(wsUrl(`/ws/call/${c.call_id}`, { jt: c.join_token }));
      botWs.current = ws;
      ws.onmessage = (e) => { if (typeof e.data === "string") { const m = JSON.parse(e.data); if (m.type === "agent") speakWithBrowser(m.text, () => {}); } };
      await new Promise<void>((res) => { ws!.onopen = () => res(); });
      await new Promise((r) => setTimeout(r, 1400)); // let the greeting land
    }
    ws.send(JSON.stringify({ type: "text", text: lines[step] }));
    setStep((s) => s + 1);
  }, [script, step]);

  const closeFailSafe = useCallback(() => { botWs.current?.close(); botWs.current = null; window.speechSynthesis?.cancel(); setFailSafe(false); setStep(0); }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el && /input|textarea/i.test(el.tagName)) return;
      if (e.shiftKey && e.key.toLowerCase() === "d") { e.preventDefault(); if (failSafe) closeFailSafe(); else setFailSafe(true); return; }
      if (!failSafe) return;
      if (e.key === "ArrowRight" || e.key === " ") { e.preventDefault(); stepFailSafe(); }
      if (e.key === "1") { setScript("A"); setStep(0); botWs.current?.close(); botWs.current = null; }
      if (e.key === "2") { setScript("B"); setStep(0); botWs.current?.close(); botWs.current = null; }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [failSafe, stepFailSafe, closeFailSafe]);

  // ------------------------------------------------------------ derived
  const kpi = useMemo(() => ({
    outstanding: invoices.filter((i) => i.status !== "PAID").reduce((s, i) => s + i.amount_ngn, 0),
    promised: invoices.filter((i) => i.status === "PROMISED" || i.status === "PAID").reduce((s, i) => s + (i.agreed_deposit_ngn ?? 0), 0),
    escalations: invoices.filter((i) => i.status === "ESCALATED").length,
    live: call && (call.status === "RINGING" || call.status === "ACTIVE") ? 1 : 0,
  }), [invoices, call]);
  const queue = invoices.filter((i) => i.status === "OVERDUE");
  const lastTrace = [...feed].reverse().find((f): f is Extract<FeedItem, { kind: "trace" }> => f.kind === "trace")?.trace;
  const busy = !!call && (call.status === "RINGING" || call.status === "ACTIVE");

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/10 bg-background/80 px-5 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500 text-sm font-black text-black">K</div>
          <h1 className="text-lg font-bold tracking-tight">Kolo<span className="text-emerald-400">Call</span></h1>
          <span className="hidden text-xs text-slate-500 md:inline">Merchant Command Center · {policy.business_name}</span>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-400">
          {health && <span className="hidden items-center gap-1 lg:flex" title={`STT: ${health.stt}\nBrain: ${health.brain}\nTTS: ${health.tts}`}><Gauge className="h-3.5 w-3.5" /> {health.brain.startsWith("groq") ? "Groq live" : "Offline brain"}</span>}
          <span className="flex items-center gap-1.5">{link === "live" ? <Wifi className="h-3.5 w-3.5 text-emerald-400" /> : <WifiOff className="h-3.5 w-3.5 text-amber-400" />}{link === "live" ? "Realtime live" : "Reconnecting…"}</span>
          <Button variant="outline" size="sm" onClick={resetAll}><RotateCcw className="h-3.5 w-3.5" /> Reset demo</Button>
          <Button variant={failSafe ? "destructive" : "ghost"} size="sm" onClick={() => (failSafe ? closeFailSafe() : setFailSafe(true))} title="Shift + D"><Zap className="h-3.5 w-3.5" />{failSafe ? "Fail-safe ON" : "Fail-safe"}</Button>
        </div>
      </header>

      {failSafe && (
        <div className="shrink-0 border-b border-amber-500/30 bg-amber-500/10 px-5 py-2 text-xs text-amber-300" role="status">
          <b>DEMO FAIL-SAFE</b> · scenario <b>{scripts()[script].label}</b> · step {Math.min(step, scripts()[script].lines.length)}/{scripts()[script].lines.length}. Press <kbd className="rounded bg-black/40 px-1">→</kbd> or <kbd className="rounded bg-black/40 px-1">Space</kbd> to send the next scripted customer line through the real pipeline · <kbd className="rounded bg-black/40 px-1">1</kbd>/<kbd className="rounded bg-black/40 px-1">2</kbd> switch scenario · Shift+D exits.
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[65fr_35fr]">
        {/* ------------------------------------------------ left 65% */}
        <main className="min-h-0 space-y-5 overflow-y-auto p-5">
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Kpi label="Total overdue" value={inr(kpi.outstanding)} sub={`${invoices.filter((i) => i.status !== "PAID").length} open invoices`} />
            <Kpi label="Recovered / promised" value={inr(kpi.promised)} tone="text-emerald-400" sub="deposits committed" />
            <Kpi label="Active calls" value={String(kpi.live)} tone={kpi.live ? "text-amber-400" : ""} sub={kpi.live ? call?.status : "idle"} />
            <Kpi label="Escalations" value={String(kpi.escalations)} tone={kpi.escalations ? "text-crimson-400" : ""} sub={kpi.escalations ? "needs your review" : "none"} />
          </div>

          <section className="rounded-2xl border border-white/10 bg-surface/80 p-5" aria-label="Guardrail policy controls">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="h-4 w-4 text-emerald-400" /> Guardrail policy</h2>
              <span className="text-[11px] text-slate-500">Applies to the very next call · enforced in code, not by the LLM</span>
            </div>
            <div className="grid gap-6 md:grid-cols-2">
              {([["min_deposit_pct", "Minimum upfront deposit", "%", 100, 5, "emerald"], ["max_extension_days", "Maximum extension for balance", " days", 30, 1, "amber"]] as const).map(([key, label, unit, max, stepSize, tone]) => (
                <div key={key}>
                  <div className="mb-2 flex justify-between text-sm"><span>{label}</span><span className={`num font-semibold ${tone === "emerald" ? "text-emerald-400" : "text-amber-400"}`}>{policy[key]}{unit}</span></div>
                  <Slider value={[policy[key]]} max={max} step={stepSize} aria-label={label}
                    onValueChange={(v) => setPolicy((p) => ({ ...p, [key]: v[0] }))}
                    onValueCommit={(v) => commitPolicy({ [key]: v[0] })}>
                    <SliderTrack><SliderRange className={tone === "amber" ? "bg-amber-500" : ""} /></SliderTrack>
                    <SliderThumb className={tone === "amber" ? "bg-amber-500 ring-amber-500/20" : ""} />
                  </Slider>
                </div>
              ))}
            </div>
            {invoices[0] && <p className="num mt-4 text-[11px] text-slate-500">e.g. on {inr(invoices[0].amount_ngn)}: minimum deposit {inr(invoices[0].amount_ngn * policy.min_deposit_pct / 100)}, balance due within {policy.max_extension_days} days.</p>}
          </section>

          <section aria-label="Overdue invoices">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Overdue invoices ledger</h2>
              <span className="text-[11px] text-slate-500">{queue.length ? `Queue: ${queue.map((q) => q.customer_name).join(" → ")}` : "Queue empty"}</span>
            </div>
            <div className="overflow-hidden rounded-2xl border border-white/10 bg-surface/60">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-white/10 text-left text-[10px] uppercase tracking-widest text-slate-500">
                  <th className="px-4 py-3 font-medium">Customer</th><th className="px-2 py-3 text-right font-medium">Amount</th><th className="px-2 py-3 text-right font-medium">Overdue</th><th className="px-3 py-3 font-medium">Status</th><th className="px-4 py-3 text-right font-medium">Action</th>
                </tr></thead>
                <tbody>
                  {invoices.map((inv) => (
                    <tr key={inv.id} className={`border-b border-white/5 last:border-0 hover:bg-white/[.03] ${flash === inv.id ? "row-flash" : ""}`}>
                      <td className="px-4 py-3"><div className="font-medium">{inv.customer_name}</div><div className="max-w-[16rem] truncate text-[11px] text-slate-500">{inv.item_description}</div></td>
                      <td className="num px-2 py-3 text-right">{inr(inv.amount_ngn)}</td>
                      <td className="num px-2 py-3 text-right text-slate-400">{inv.days_overdue}d</td>
                      <td className="px-3 py-3"><StatusBadge status={inv.status} />
                        {inv.status === "PROMISED" && <div className="num mt-1 text-[10px] text-emerald-400/80">{inr(inv.agreed_deposit_ngn)} · {inv.promised_balance_date}</div>}
                        {inv.sentiment && <div className="mt-0.5 text-[10px] text-slate-500">{inv.sentiment.toLowerCase()}</div>}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          {inv.status === "OVERDUE" && <Button size="sm" onClick={() => startCall(inv.id)} disabled={busy} className="bg-emerald-500 text-black hover:bg-emerald-400"><PhoneCall className="h-3.5 w-3.5" /> Call Now</Button>}
                          {inv.status === "PROMISED" && <>
                            <Button size="sm" variant="outline" onClick={() => loadSettlement(inv.id)}><MessageCircle className="h-3.5 w-3.5" /> Card</Button>
                            <Button size="sm" variant="outline" onClick={() => markPaid(inv.id)} title="Simulated Paystack webhook"><BadgeCheck className="h-3.5 w-3.5" /> Mark paid</Button></>}
                          {(inv.status === "ESCALATED" || inv.status === "PAID") && <Button size="sm" variant="ghost" onClick={() => resetInvoice(inv.id)}><RotateCcw className="h-3.5 w-3.5" /> Reset</Button>}
                          {(inv.status === "RINGING" || inv.status === "NEGOTIATING") && <span className="text-xs text-slate-500">in call…</span>}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!invoices.length && <tr><td colSpan={5} className="p-8 text-center text-slate-500">Loading ledger…</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </main>

        {/* ------------------------------------------------ right 35% */}
        <aside className="flex min-h-0 flex-col border-l border-white/10 bg-black/25" aria-label="Live call inspector">
          <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold"><Mic className="h-4 w-4 text-emerald-400" /> Live call inspector</h2>
            {call && <span className="num rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-slate-400">{call.status}</span>}
          </div>

          {call ? (
            <div className="border-b border-white/10 px-5 py-3">
              <div className="flex items-start justify-between gap-2">
                <div><div className="font-semibold">{call.customer_name}</div><div className="text-xs text-slate-500">{inr(call.amount_ngn)} · {call.item_description}</div></div>
                <div className="flex flex-wrap justify-end gap-1.5">
                  {lastTrace && <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${lastTrace.extracted_terms.sentiment === "COOPERATIVE" ? "border-emerald-500/40 text-emerald-400" : lastTrace.extracted_terms.sentiment === "DISPUTED" ? "border-crimson-500/40 text-crimson-400" : "border-amber-500/40 text-amber-400"}`}>{lastTrace.extracted_terms.sentiment.toLowerCase()}</span>}
                  {lastTrace && <span className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-slate-400">{lastTrace.extracted_terms.language_register.replace(/_/g, " ").toLowerCase()}</span>}
                </div>
              </div>
              <div className="mt-3 flex h-14 items-center justify-center gap-[3px]" aria-hidden>
                {bars.map((h, i) => <span key={i} className={`eq-bar w-[5px] rounded-full ${call.status === "ESCALATED" ? "bg-crimson-500/70" : call.status === "PROMISED" ? "bg-emerald-400" : "bg-amber-400"}`} style={{ height: `${h * 100}%` }} />)}
              </div>
              <div className="mt-1 text-center text-[10px] uppercase tracking-widest text-slate-500">{call.status === "RINGING" ? "Ringing the customer's phone…" : agentState === "transcribing" ? "Transcribing…" : call.status === "ACTIVE" ? "Live audio" : call.status}</div>
            </div>
          ) : null}

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
            {!call && <div className="grid h-full place-items-center text-center text-sm text-slate-500"><div><PhoneCall className="mx-auto mb-3 h-8 w-8 text-slate-600" />No active call.<br />Press <b className="text-slate-300">Call Now</b> on an invoice.<br /><span className="text-[11px]">Open <span className="num text-slate-300">/call</span> on your phone first.</span></div></div>}
            {call?.status === "RINGING" && <p className="text-center text-sm text-sky-300">Phone is ringing… waiting for the customer to accept.</p>}
            {feed.map((f) => f.kind === "trace" ? (
              <div key={f.id} className="slide-in rounded-xl border border-white/10 bg-black/40 p-3">
                <div className="flex items-center justify-between">
                  <span className="num text-[10px] text-slate-500">{f.trace.turn_id}{f.trace.latency_ms ? ` · ${(f.trace.latency_ms / 1000).toFixed(2)}s` : ""}</span>
                  <VerdictPill verdict={f.trace.verdict} extra={f.trace.extracted_terms.offered_amount_ngn != null ? `${f.trace.deposit_ratio_pct.toFixed(1)}%` : undefined} />
                </div>
                <div className="num mt-2 grid grid-cols-3 gap-2 text-center text-[10px] text-slate-400">
                  <div className="rounded-lg bg-white/5 py-1.5"><div className="text-slate-500">OFFER</div><div className="text-slate-200">{f.trace.extracted_terms.offered_amount_ngn != null ? inr(f.trace.extracted_terms.offered_amount_ngn) : "—"}</div></div>
                  <div className="rounded-lg bg-white/5 py-1.5"><div className="text-slate-500">FLOOR</div><div className="text-slate-200">{f.trace.min_required_pct}%</div></div>
                  <div className="rounded-lg bg-white/5 py-1.5"><div className="text-slate-500">BALANCE</div><div className={f.trace.within_extension_limit ? "text-slate-200" : "text-crimson-400"}>{f.trace.extracted_terms.promised_days != null ? `${f.trace.extracted_terms.promised_days}d ${f.trace.within_extension_limit ? "✓" : "✗"}` : "—"}</div></div>
                </div>
                {f.trace.reasons.map((r, i) => <p key={i} className="mt-2 text-[11px] leading-snug text-slate-400">↳ {r}</p>)}
              </div>
            ) : (
              <div key={f.id} className={`slide-in flex ${f.kind === "customer" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[88%] rounded-2xl px-3.5 py-2 text-sm leading-snug ${f.kind === "customer" ? "rounded-br-sm bg-sky-500/20 text-sky-50" : "rounded-bl-sm bg-emerald-500/15 text-emerald-50"}`}>
                  <div className="mb-0.5 text-[9px] font-bold uppercase tracking-widest opacity-60">{f.kind === "customer" ? call?.customer_name : "KoloCall AI"}</div>{f.text}
                </div>
              </div>
            ))}
            {call?.status === "ESCALATED" && (
              <div className="slide-in flex items-start gap-3 rounded-xl border border-crimson-500/40 bg-crimson-500/10 p-3 text-sm text-crimson-400" role="alert">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><div><b>Escalated to you.</b><div className="text-xs text-crimson-400/80">The agent declined to concede and promised that {policy.business_name} would follow up personally. Invoice flagged on the ledger.</div></div>
              </div>
            )}
            {settlement && <WhatsAppSettlementCard s={settlement} onClose={() => setSettlement(null)} />}
            <div ref={feedEnd} />
          </div>
        </aside>
      </div>

      {toast && <div className="slide-in fixed bottom-5 left-1/2 -translate-x-1/2 rounded-full border border-white/10 bg-slate-900 px-4 py-2 text-sm shadow-xl" role="status">{toast}</div>}
    </div>
  );
}
