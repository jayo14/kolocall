"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, BadgeCheck, Check, Copy, Gauge, LayoutDashboard, LogOut, MessageCircle, Mic, PhoneCall, PhoneOff, Plus, ReceiptText, RotateCcw, ShieldCheck, Smartphone, Trash2, Wifi, WifiOff, Zap } from "lucide-react";
import { Logo } from "@/components/logo";
import { StatusBadge } from "@/components/status-badge";
import { VerdictPill } from "@/components/verdict-pill";
import { WhatsAppSettlementCard } from "@/components/whatsapp-settlement-card";
import { EmbeddedPhone } from "@/components/call/embedded-phone";
import { ResponsibleAIBanner } from "@/components/dashboard/responsible-ai-banner";
import { Button } from "@/components/ui/button";
import { Slider, SliderRange, SliderThumb, SliderTrack } from "@/components/ui/slider";
import { api, inr, session, wsUrl, type Invoice, type InvoiceInput, type Policy, type PolicyTrace, type Settlement } from "@/lib/api";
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

function Kpi({ label, value, tone, sub, accent }: { label: string; value: string; tone?: string; sub?: string; accent?: string }) {
  return (
    <div className={`rounded-3xl border border-line p-4 shadow-sm shadow-navy-900/5 sm:p-5 ${accent ?? "bg-surface"}`}>
      <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-600">{label}</div>
      <div className={`num mt-1.5 text-xl font-semibold sm:text-2xl ${tone ?? "text-ink"}`}>{value}</div>
      {sub && <div className="mt-1 text-[11px] text-slate-600">{sub}</div>}
    </div>
  );
}

type Tab = "overview" | "ledger" | "call";

export default function Dashboard() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const router = useRouter();
  const [authed, setAuthed] = useState(false);
  const [pairCode, setPairCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [policy, setPolicy] = useState<Policy>({ business_name: "", min_deposit_pct: 50, max_extension_days: 5 });
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ customer_name: "", customer_phone: "", item_description: "", amount_ngn: "", days_overdue: "0" });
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
  const [tab, setTab] = useState<Tab>("overview");
  const [demoMode, setDemoMode] = useState(false);
  const [embeddedPhoneActive, setEmbeddedPhoneActive] = useState(false);

  const idRef = useRef(0);
  const callRef = useRef<CallInfo | null>(null);
  const botWs = useRef<WebSocket | null>(null);
  const feedEnd = useRef<HTMLDivElement>(null);
  const lastLevel = useRef(0);
  useEffect(() => { callRef.current = call; }, [call]);

  const notify = (m: string) => { setToast(m); setTimeout(() => setToast(null), 3500); };
  const push = useCallback((item: DistributiveOmit<FeedItem, "id">) => setFeed((f) => [...f, { ...item, id: ++idRef.current } as FeedItem]), []);

  const loadState = useCallback(async () => {
    const s = await api<{ invoices: Invoice[]; policy: Policy; pair_code: string }>("/state");
    setInvoices(s.invoices); setPolicy(s.policy); setPairCode(s.pair_code);
  }, []);

  const loadSettlement = useCallback(async (invoice_id: string) => {
    try { setSettlement(await api<Settlement>("/settlement/whatsapp", { method: "POST", body: JSON.stringify({ invoice_id }) })); } catch (e) { notify((e as Error).message); }
  }, []);

  const link = useRealtime((event, p) => {
    switch (event) {
      case "call_ringing": setCall({ ...p }); setFeed([]); setSettlement(null); setTab("call"); break;
      case "call_active": setCall((c) => (c ? { ...c, status: "ACTIVE" } : c)); break;
      case "transcript": setAgentState(""); if (p.speaker === "customer" || p.speaker === "agent") push({ kind: p.speaker, text: p.text, turn: p.turn }); break;
      case "policy_trace": push({ kind: "trace", trace: p }); break;
      case "call_promised": setCall((c) => (c ? { ...c, status: "PROMISED" } : c)); loadSettlement(p.invoice_id); break;
      case "call_escalated": setCall((c) => (c ? { ...c, status: "ESCALATED" } : c)); notify("Escalation: the AI handed this to you."); break;
      case "call_declined": case "call_ended": setCall((c) => (c && c.call_id === p.call_id && c.status !== "PROMISED" && c.status !== "ESCALATED" ? { ...c, status: p.status } : c)); break;
      case "invoice_update":
        setInvoices((list) => (list.some((i) => i.id === p.invoice.id) ? list.map((i) => (i.id === p.invoice.id ? p.invoice : i)) : [...list, p.invoice]));
        setFlash(p.invoice.id); setTimeout(() => setFlash(null), 1400); break;
      case "policy_update": setPolicy((x) => ({ ...x, ...p })); break;
      case "invoice_removed": setInvoices((list) => list.filter((i) => i.id !== p.invoice_id)); break;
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
  }, authed ? undefined : "");

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => { if (session.get()) setAuthed(true); else router.replace("/login"); }, [router]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setDemoMode(params.get("demo") === "1");
    setEmbeddedPhoneActive(params.get("demo") === "1"); // default embedded phone ON for judges
  }, []);
  useEffect(() => { if (!authed) return; loadState().catch(() => notify("Backend unreachable. Start it on :8000")); api<Record<string, string>>("/health").then(setHealth).catch(() => {}); }, [authed, loadState]);
  useEffect(() => { if (authed && link === "live") loadState().catch(() => {}); }, [authed, link, loadState]);
  /* eslint-enable react-hooks/set-state-in-effect */
  useEffect(() => { feedEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [feed]);
  // equalizer settles back to idle
  useEffect(() => { const t = setInterval(() => setBars((b) => b.map((v) => Math.max(0.05, v * 0.82))), 120); return () => clearInterval(t); }, []);

  // ------------------------------------------------------------ actions
  const startCall = (id: string) => api("/calls/start", { method: "POST", body: JSON.stringify({ invoice_id: id }) }).catch((e) => notify(e.message));
  const commitPolicy = (patch: Partial<Policy>) => api("/policy", { method: "POST", body: JSON.stringify(patch) }).catch((e) => notify(e.message));
  const markPaid = (id: string) => api(`/invoices/${id}/mark-paid`, { method: "POST" }).catch((e) => notify(e.message));
  const resetInvoice = (id: string) => api(`/invoices/${id}/reset`, { method: "POST" }).catch((e) => notify(e.message));
  const resetAll = () => api("/demo/reset", { method: "POST" }).then(() => notify("All invoices set back to overdue")).catch((e) => notify(e.message));
  const removeInvoice = (inv: Invoice) => { if (window.confirm(`Delete the ${inr(inv.amount_ngn)} invoice for ${inv.customer_name}?`)) api(`/invoices/${inv.id}`, { method: "DELETE" }).catch((e) => notify(e.message)); };
  const loadSamples = () => api<Invoice[]>("/invoices/sample", { method: "POST" }).then(() => notify("Sample invoices added")).catch((e) => notify(e.message));
  const logout = () => { session.clear(); router.replace("/login"); };
  const addInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const body: InvoiceInput = { ...form, amount_ngn: Number(form.amount_ngn), days_overdue: Number(form.days_overdue) || 0 };
    try {
      await api("/invoices", { method: "POST", body: JSON.stringify(body) });
      setForm({ customer_name: "", customer_phone: "", item_description: "", amount_ngn: "", days_overdue: "0" });
      setAdding(false); notify("Invoice added"); setTab("ledger");
    } catch (err) { notify((err as Error).message); }
  };
  const receiverLink = typeof window === "undefined" ? "" : `${window.location.origin}/call?code=${pairCode}`;
  const copyLink = async () => { try { await navigator.clipboard.writeText(receiverLink); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { notify(receiverLink); } };

  // ------------------------------------------------------------ fail-safe (Shift+D)
  const stepFailSafe = useCallback(async () => {
    const lines = scripts()[script].lines;
    if (step >= lines.length) return notify("Script finished. Press R to reset, or switch scenario.");
    let ws = botWs.current;
    if (!ws || ws.readyState > 1) {
      const target = invoices.find((i) => i.status === "OVERDUE") ?? invoices.find((i) => i.status !== "RINGING" && i.status !== "NEGOTIATING");
      if (!target) return notify("Add an invoice first, then use the fail-safe.");
      if (target.status !== "OVERDUE") await api(`/invoices/${target.id}/reset`, { method: "POST" }).catch(() => {});
      const c = await api<{ call_id: string; join_token: string }>("/calls/start", { method: "POST", body: JSON.stringify({ invoice_id: target.id }) }).catch((e) => { notify(e.message); return null; });
      if (!c) return;
      ws = new WebSocket(wsUrl(`/ws/call/${c.call_id}`, { jt: c.join_token }));
      botWs.current = ws;
      ws.onmessage = (e) => { if (typeof e.data === "string") { const m = JSON.parse(e.data); if (m.type === "agent") speakWithBrowser(m.text, () => {}); } };
      await new Promise<void>((res) => { ws!.onopen = () => res(); });
      await new Promise((r) => setTimeout(r, 1400)); // let the greeting land
    }
    ws.send(JSON.stringify({ type: "text", text: lines[step] }));
    setStep((s) => s + 1);
  }, [script, step, invoices]);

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
  const totalBilled = invoices.reduce((t, i) => t + i.amount_ngn, 0);
  const recoveredPct = totalBilled ? Math.min(100, Math.round((kpi.promised / totalBilled) * 100)) : 0;
  const queue = invoices.filter((i) => i.status === "OVERDUE");
  const lastTrace = [...feed].reverse().find((f): f is Extract<FeedItem, { kind: "trace" }> => f.kind === "trace")?.trace;
  const busy = !!call && (call.status === "RINGING" || call.status === "ACTIVE");

  const actions = (inv: Invoice) => (
    <div className="flex flex-wrap justify-end gap-1.5">
      {inv.status === "OVERDUE" && <Button size="sm" onClick={() => startCall(inv.id)} disabled={busy}><PhoneCall className="h-3.5 w-3.5" /> Call now</Button>}
      {inv.status === "PROMISED" && <>
        <Button size="sm" variant="outline" onClick={() => { loadSettlement(inv.id); setTab("call"); }}><MessageCircle className="h-3.5 w-3.5" /> Card</Button>
        <Button size="sm" variant="outline" onClick={() => markPaid(inv.id)} title="Simulated Paystack webhook"><BadgeCheck className="h-3.5 w-3.5" /> Mark paid</Button></>}
      {(inv.status === "ESCALATED" || inv.status === "PAID") && <Button size="sm" variant="ghost" onClick={() => resetInvoice(inv.id)}><RotateCcw className="h-3.5 w-3.5" /> Reset</Button>}
      {inv.status !== "RINGING" && inv.status !== "NEGOTIATING" && <Button size="icon" variant="ghost" className="h-9 w-9" onClick={() => removeInvoice(inv)} aria-label={`Delete invoice for ${inv.customer_name}`}><Trash2 className="h-3.5 w-3.5" /></Button>}
      {(inv.status === "RINGING" || inv.status === "NEGOTIATING") && <span className="text-xs text-slate-600">in call…</span>}
    </div>
  );
  const show = (t: Tab) => (tab === t ? "" : "hidden lg:block");

  if (!authed) return null;

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <header className="flex h-16 shrink-0 items-center justify-between border-b border-line bg-background px-4 lg:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <a href="/" className="rounded-lg"><Logo markClassName="h-9 w-9" /></a>
          <span className="hidden truncate border-l border-line pl-3 text-sm font-medium md:inline">{policy.business_name || "Your business"}</span>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-600 lg:gap-3">
          {health && <span className="hidden items-center gap-1 xl:flex" title={`STT: ${health.stt}\nBrain: ${health.brain}\nTTS: ${health.tts}`}><Gauge className="h-3.5 w-3.5" /> {health.brain.startsWith("groq") ? "Groq live" : "Offline brain"}</span>}
          <span className="flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5">{link === "live" ? <Wifi className="h-3.5 w-3.5 text-lime-700" /> : <WifiOff className="h-3.5 w-3.5 text-navy-700" />}<span className="hidden sm:inline">{link === "live" ? "Realtime live" : "Reconnecting…"}</span></span>
          <Button variant="outline" size="sm" onClick={() => { if (window.confirm("Set every invoice back to overdue? Promises and escalations will be cleared.")) resetAll(); }} aria-label="Set all invoices back to overdue" title="Set all invoices back to overdue"><RotateCcw className="h-3.5 w-3.5" /><span className="hidden sm:inline"> Reset all</span></Button>
          <Button variant={failSafe ? "destructive" : "ghost"} size="sm" onClick={() => (failSafe ? closeFailSafe() : setFailSafe(true))} title="Shift + D" aria-label="Toggle fail-safe"><Zap className="h-3.5 w-3.5" /><span className="hidden sm:inline">{failSafe ? "Fail-safe ON" : "Fail-safe"}</span></Button>
          <Button variant="ghost" size="sm" onClick={logout} aria-label="Log out" title="Log out"><LogOut className="h-3.5 w-3.5" /></Button>
        </div>
      </header>

      {failSafe && (
        <div className="shrink-0 border-b border-lime-300 bg-lime-100 px-5 py-2 text-xs text-navy-900" role="status">
          <b>DEMO FAIL-SAFE</b> · scenario <b>{scripts()[script].label}</b> · step {Math.min(step, scripts()[script].lines.length)}/{scripts()[script].lines.length}. Press <kbd className="rounded bg-white px-1">→</kbd> or <kbd className="rounded bg-white px-1">Space</kbd> to send the next scripted customer line through the real pipeline · <kbd className="rounded bg-white px-1">1</kbd>/<kbd className="rounded bg-white px-1">2</kbd> switch scenario · Shift+D exits.
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_26rem] xl:grid-cols-[minmax(0,1fr)_30rem]">
        {/* ------------------------------------------------ main column */}
        <main className={`min-h-0 space-y-5 overflow-y-auto p-4 lg:p-6 ${tab === "call" ? "hidden lg:block" : ""}`}>
          <section className={`${show("overview")} space-y-5`} aria-label="Overview">
            <div className="relative overflow-hidden rounded-[2rem] bg-ink p-6 text-white sm:p-8">
              <div className="relative">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-lime-200">Promised so far</div>
                <div className="num mt-2 text-4xl font-semibold sm:text-5xl">{inr(kpi.promised)}</div>
                <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-lime-300 transition-all duration-700" style={{ width: `${recoveredPct}%` }} /></div>
                <div className="mt-2 text-xs text-lime-100/80">{recoveredPct}% of {inr(totalBilled)} billed · {invoices.filter((i) => i.status !== "PAID").length} invoices still open</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              <Kpi label="Total overdue" value={inr(kpi.outstanding)} sub={`${invoices.filter((i) => i.status !== "PAID").length} open invoices`} />
              <Kpi label="Deposits committed" value={inr(kpi.promised)} tone="text-lime-800" sub="recovered / promised" accent="bg-lime-50" />
              <Kpi label="Active calls" value={String(kpi.live)} tone={kpi.live ? "text-navy-700" : undefined} sub={kpi.live ? call?.status : "idle"} accent={kpi.live ? "bg-navy-50" : undefined} />
              <Kpi label="Escalations" value={String(kpi.escalations)} tone={kpi.escalations ? "text-navy-800" : undefined} sub={kpi.escalations ? "needs your review" : "none"} accent={kpi.escalations ? "bg-navy-50" : undefined} />
            </div>

            <section className="rounded-3xl border border-line bg-surface p-5 shadow-sm shadow-navy-900/5 sm:p-6" aria-label="Guardrail policy controls">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-1">
                <h2 className="font-display flex items-center gap-2 text-xl font-semibold"><ShieldCheck className="h-5 w-5 text-navy-700" /> Guardrails</h2>
                <span className="text-[11px] text-slate-600">Applies to the very next call · enforced in code, not by the LLM</span>
              </div>
              <div className="grid gap-6 md:grid-cols-2">
                {([["min_deposit_pct", "Minimum upfront deposit", "%", 100, 5, "lime"], ["max_extension_days", "Maximum extension for balance", " days", 30, 1, "navy"]] as const).map(([key, label, unit, max, stepSize, tone]) => (
                  <div key={key}>
                    <div className="mb-3 flex justify-between text-sm"><span>{label}</span><span className={`num font-semibold ${tone === "lime" ? "text-lime-800" : "text-navy-700"}`}>{policy[key]}{unit}</span></div>
                    <Slider value={[policy[key]]} max={max} step={stepSize} aria-label={label}
                      onValueChange={(v) => setPolicy((p) => ({ ...p, [key]: v[0] }))}
                      onValueCommit={(v) => commitPolicy({ [key]: v[0] })}>
                      <SliderTrack className={tone === "navy" ? "bg-navy-100" : ""}><SliderRange className={tone === "navy" ? "bg-navy-700" : ""} /></SliderTrack>
                      <SliderThumb className={tone === "navy" ? "bg-navy-700 ring-navy-700/20" : ""} />
                    </Slider>
                  </div>
                ))}
              </div>
              {invoices[0] && <p className="num mt-5 rounded-2xl bg-navy-50 px-4 py-3 text-[11px] text-slate-700">e.g. on {inr(invoices[0].amount_ngn)}: minimum deposit {inr(invoices[0].amount_ngn * policy.min_deposit_pct / 100)}, balance due within {policy.max_extension_days} days.</p>}
            </section>
            <ResponsibleAIBanner />
            {demoMode && (
              <div className="rounded-3xl border border-lime-500/40 bg-lime-50 p-4 shadow-sm shadow-navy-900/5" role="status">
                <h3 className="font-display text-sm font-semibold text-lime-800 mb-2">Judge guidance · 60-second demo</h3>
                <ol className="text-xs text-lime-900/80 leading-relaxed space-y-1 list-disc pl-5">
                  <li>Tap <b>Go online & enable ringtone</b> in the phone panel below</li>
                  <li>Click <b>Call now</b> on Chinedu (₦45,000) on the Ledger tab</li>
                  <li>Speak or tap a Pidgin reply: <i>“Omo, money never complete o, I fit drop 25,000 today then balance on Friday.”</i></li>
                </ol>
                <p className="mt-2 text-[10px] text-slate-600">Only one receiver listens at a time — unmount the simulator to ring a physical phone.</p>
              </div>
            )}

            <section className="flex flex-wrap items-center gap-4 rounded-3xl border border-line bg-surface p-5 shadow-sm shadow-navy-900/5" aria-label="Customer phone pairing">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-lime-100 text-lime-800"><Smartphone className="h-5 w-5" /></span>
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-lg font-semibold">Customer phone</h2>
                <p className="text-xs text-slate-600">Open this link on a phone that plays the customer, or enter the code there. Calls ring only on phones paired with your account.</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="num rounded-xl bg-navy-50 px-4 py-2.5 text-lg font-semibold tracking-[.25em]">{pairCode || "······"}</span>
                <Button variant="outline" size="sm" onClick={copyLink} disabled={!pairCode}>{copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{copied ? "Copied" : "Copy link"}</Button>
              </div>
              <button
                onClick={() => setEmbeddedPhoneActive((a) => !a)}
                className={`ml-3 flex items-center gap-1.5 rounded-xl border border-line bg-white px-4 py-2 text-sm font-medium transition hover:bg-navy-50 ${embeddedPhoneActive ? "bg-navy-100 text-navy-700 border-navy-700" : ""}`}
              >
                {embeddedPhoneActive ? <PhoneOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                {embeddedPhoneActive ? "Pair Real Phone" : "Embedded Phone"}
              </button>
              {embeddedPhoneActive && pairCode && <EmbeddedPhone code={pairCode} />}
            </section>
          </section>

          <section className={show("ledger")} aria-label="Overdue invoices">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-1">
              <h2 className="font-display text-xl font-semibold">Overdue invoices</h2>
              <div className="flex items-center gap-3">
                <span className="hidden text-[11px] text-slate-600 sm:inline">{queue.length ? `Queue: ${queue.map((q) => q.customer_name).join(" → ")}` : ""}</span>
                <Button size="sm" onClick={() => setAdding((a) => !a)}><Plus className="h-3.5 w-3.5" /> {adding ? "Close" : "Add invoice"}</Button>
              </div>
            </div>

            {adding && (
              <form onSubmit={addInvoice} className="slide-in mb-4 grid gap-3 rounded-3xl border border-line bg-surface p-5 shadow-sm shadow-navy-900/5 sm:grid-cols-2">
                {([["customer_name", "Customer name", "Chinedu Okafor", "text"], ["customer_phone", "Customer phone", "0801 234 5678", "tel"], ["item_description", "What is the invoice for?", "Logo design + brand identity", "text"], ["amount_ngn", "Amount owed (₦)", "45000", "number"]] as const).map(([k, label, ph, type]) => (
                  <label key={k} className={k === "item_description" ? "sm:col-span-2" : ""}>
                    <span className="mb-1 block text-xs font-medium">{label}</span>
                    <input required type={type} min={type === "number" ? 1 : undefined} inputMode={type === "number" ? "numeric" : undefined} value={form[k]} onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))} placeholder={ph}
                      className="h-11 w-full rounded-xl border border-line bg-white px-3 text-sm focus:border-navy-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-900" />
                  </label>
                ))}
                <label>
                  <span className="mb-1 block text-xs font-medium">Days overdue</span>
                  <input type="number" min={0} inputMode="numeric" value={form.days_overdue} onChange={(e) => setForm((f) => ({ ...f, days_overdue: e.target.value }))}
                    className="h-11 w-full rounded-xl border border-line bg-white px-3 text-sm focus:border-navy-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-900" />
                </label>
                <div className="flex items-end justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setAdding(false)}>Cancel</Button><Button type="submit">Save invoice</Button></div>
              </form>
            )}

            {!invoices.length && !adding && (
              <div className="rounded-3xl border border-dashed border-navy-300 bg-white/60 p-8 text-center">
                <span className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-lime-100 text-lime-800"><ReceiptText className="h-6 w-6" /></span>
                <h3 className="font-display text-xl font-semibold">Add your first invoice</h3>
                <p className="mx-auto mt-1 max-w-sm text-sm text-slate-700">Enter a customer who owes you money and KoloCall will call them. Or load a few sample invoices to see how it works first.</p>
                <div className="mt-5 flex flex-wrap justify-center gap-2"><Button onClick={() => setAdding(true)}><Plus className="h-3.5 w-3.5" /> Add invoice</Button><Button variant="outline" onClick={loadSamples}>Load sample invoices</Button></div>
              </div>
            )}

            {/* cards: phones and small tablets */}
            <ul className="space-y-3 md:hidden">
              {invoices.map((inv) => (
                <li key={inv.id} className={`rounded-3xl border border-line bg-surface p-4 shadow-sm shadow-navy-900/5 ${flash === inv.id ? "row-flash" : ""}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0"><div className="truncate font-semibold">{inv.customer_name}</div><div className="truncate text-xs text-slate-600">{inv.item_description}</div></div>
                    <StatusBadge status={inv.status} />
                  </div>
                  <div className="mt-3 flex items-end justify-between">
                    <div><div className="num text-xl font-semibold">{inr(inv.amount_ngn)}</div><div className="num text-[11px] text-slate-600">{inv.days_overdue} days overdue</div></div>
                    {actions(inv)}
                  </div>
                  {inv.status === "PROMISED" && <div className="num mt-3 rounded-xl bg-lime-50 px-3 py-2 text-[11px] text-lime-800">{inr(inv.agreed_deposit_ngn)} deposit · balance by {inv.promised_balance_date}</div>}
                </li>
              ))}
            </ul>

            {/* table: md and up */}
            <div className="hidden overflow-hidden rounded-3xl border border-line bg-surface shadow-sm shadow-navy-900/5 md:block">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-line bg-navy-50/60 text-left text-[10px] uppercase tracking-widest text-slate-600">
                  <th className="px-5 py-3 font-semibold">Customer</th><th className="px-2 py-3 text-right font-semibold">Amount</th><th className="px-2 py-3 text-right font-semibold">Overdue</th><th className="px-3 py-3 font-semibold">Status</th><th className="px-5 py-3 text-right font-semibold">Action</th>
                </tr></thead>
                <tbody>
                  {invoices.map((inv) => (
                    <tr key={inv.id} className={`border-b border-line/70 last:border-0 hover:bg-navy-50/50 ${flash === inv.id ? "row-flash" : ""}`}>
                      <td className="px-5 py-3.5"><div className="font-medium">{inv.customer_name}</div><div className="max-w-[16rem] truncate text-[11px] text-slate-600">{inv.item_description}</div></td>
                      <td className="num px-2 py-3.5 text-right">{inr(inv.amount_ngn)}</td>
                      <td className="num px-2 py-3.5 text-right text-slate-600">{inv.days_overdue}d</td>
                      <td className="px-3 py-3.5"><StatusBadge status={inv.status} />
                        {inv.status === "PROMISED" && <div className="num mt-1 text-[10px] text-lime-800">{inr(inv.agreed_deposit_ngn)} · {inv.promised_balance_date}</div>}
                        {inv.sentiment && <div className="mt-0.5 text-[10px] text-slate-600">{inv.sentiment.toLowerCase()}</div>}</td>
                      <td className="px-5 py-3.5">{actions(inv)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </main>

        {/* ------------------------------------------------ live call inspector */}
        <aside className={`min-h-0 flex-col border-line bg-white/70 lg:flex lg:border-l ${tab === "call" ? "flex" : "hidden"}`} aria-label="Live call inspector">
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
            <h2 className="font-display flex items-center gap-2 text-xl font-semibold"><Mic className="h-4 w-4 text-navy-700" /> Live call</h2>
            {call && <span className="num rounded-full border border-line bg-white px-2.5 py-0.5 text-[10px] font-bold text-slate-700">{call.status}</span>}
          </div>

          {call ? (
            <div className="border-b border-line px-5 py-3">
              <div className="flex items-start justify-between gap-2">
                <div><div className="font-semibold">{call.customer_name}</div><div className="text-xs text-slate-600">{inr(call.amount_ngn)} · {call.item_description}</div></div>
                <div className="flex flex-wrap justify-end gap-1.5">
                  {lastTrace && <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${lastTrace.extracted_terms.sentiment === "COOPERATIVE" ? "border-lime-600/40 bg-lime-100 text-lime-800" : lastTrace.extracted_terms.sentiment === "DISPUTED" ? "border-navy-800 bg-navy-800 text-white" : "border-lime-300 bg-lime-100 text-navy-800"}`}>{lastTrace.extracted_terms.sentiment.toLowerCase()}</span>}
                  {lastTrace && <span className="rounded-full border border-line bg-white px-2 py-0.5 text-[10px] text-slate-600">{lastTrace.extracted_terms.language_register.replace(/_/g, " ").toLowerCase()}</span>}
                </div>
              </div>
              <div className="mt-3 flex h-14 items-center justify-center gap-[3px]" aria-hidden>
                {bars.map((h, i) => <span key={i} className={`eq-bar w-[5px] rounded-full ${call.status === "ESCALATED" ? "bg-navy-700" : call.status === "PROMISED" ? "bg-lime-600" : "bg-lime-400"}`} style={{ height: `${h * 100}%` }} />)}
              </div>
              <div className="mt-1 text-center text-[10px] uppercase tracking-widest text-slate-600">{call.status === "RINGING" ? "Ringing the customer's phone…" : agentState === "transcribing" ? "Transcribing…" : call.status === "ACTIVE" ? "Live audio" : call.status}</div>
            </div>
          ) : null}

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
            {!call && !settlement && <div className="grid h-full place-items-center text-center text-sm text-slate-600"><div><span className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-3xl bg-lime-100 text-navy-700"><PhoneCall className="h-7 w-7" /></span>No active call.<br />Press <b className="text-ink">Call now</b> on an invoice.<br /><span className="text-[11px]">Open <span className="num text-ink">/call</span> on your phone first.</span></div></div>}
            {call?.status === "RINGING" && <p className="text-center text-sm text-navy-700">Phone is ringing… waiting for the customer to accept.</p>}
            {feed.map((f) => f.kind === "trace" ? (
              <div key={f.id} className="slide-in rounded-2xl border border-line bg-white p-3">
                <div className="flex items-center justify-between">
                  <span className="num text-[10px] text-slate-600">{f.trace.turn_id}{f.trace.latency_ms ? ` · ${(f.trace.latency_ms / 1000).toFixed(2)}s` : ""}</span>
                  <VerdictPill verdict={f.trace.verdict} extra={f.trace.extracted_terms.offered_amount_ngn != null ? `${f.trace.deposit_ratio_pct.toFixed(1)}%` : undefined} />
                </div>
                <div className="num mt-2 grid grid-cols-3 gap-2 text-center text-[10px] text-slate-600">
                  <div className="rounded-xl bg-navy-50 py-1.5"><div>OFFER</div><div className="text-ink">{f.trace.extracted_terms.offered_amount_ngn != null ? inr(f.trace.extracted_terms.offered_amount_ngn) : "—"}</div></div>
                  <div className="rounded-xl bg-navy-50 py-1.5"><div>FLOOR</div><div className="text-ink">{f.trace.min_required_pct}%</div></div>
                  <div className="rounded-xl bg-navy-50 py-1.5"><div>BALANCE</div><div className={f.trace.within_extension_limit ? "text-ink" : "text-navy-800"}>{f.trace.extracted_terms.promised_days != null ? `${f.trace.extracted_terms.promised_days}d ${f.trace.within_extension_limit ? "✓" : "✗"}` : "—"}</div></div>
                </div>
                {f.trace.reasons.map((r, i) => <p key={i} className="mt-2 text-[11px] leading-snug text-slate-700">↳ {r}</p>)}
              </div>
            ) : (
              <div key={f.id} className={`slide-in flex ${f.kind === "customer" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[88%] rounded-2xl px-3.5 py-2 text-sm leading-snug ${f.kind === "customer" ? "rounded-br-sm bg-navy-100 text-navy-900" : "rounded-bl-sm bg-lime-100 text-navy-900"}`}>
                  <div className="mb-0.5 text-[9px] font-bold uppercase tracking-widest opacity-70">{f.kind === "customer" ? call?.customer_name : "KoloCall AI"}</div>{f.text}
                </div>
              </div>
            ))}
            {call?.status === "ESCALATED" && (
              <div className="slide-in flex items-start gap-3 rounded-2xl border border-navy-800 bg-navy-50 p-3 text-sm text-navy-900" role="alert">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><div><b>Escalated to you.</b><div className="text-xs text-navy-800">The agent declined to concede and promised that {policy.business_name} would follow up personally. Invoice flagged on the ledger.</div></div>
              </div>
            )}
            {settlement && <WhatsAppSettlementCard s={settlement} onClose={() => setSettlement(null)} />}
            <div ref={feedEnd} />
          </div>
        </aside>
      </div>

      {/* bottom navigation: phones and tablets only */}
      <nav className="grid shrink-0 grid-cols-3 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="Sections">
        {([["overview", "Overview", LayoutDashboard], ["ledger", "Invoices", ReceiptText], ["call", "Live call", Mic]] as const).map(([id, label, Icon]) => (
          <button key={id} onClick={() => setTab(id)} aria-current={tab === id ? "page" : undefined}
            className={`relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium ${tab === id ? "text-navy-700" : "text-slate-600"}`}>
            {tab === id && <span className="absolute top-0 h-0.5 w-10 rounded-full bg-lime-400" />}
            <Icon className="h-5 w-5" />{label}
            {id === "call" && kpi.live > 0 && <span className="absolute right-[30%] top-3 h-2 w-2 rounded-full bg-lime-400" />}
          </button>
        ))}
      </nav>

      {toast && <div className="slide-in fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-sm text-white shadow-xl lg:bottom-5" role="status">{toast}</div>}
    </div>
  );
}
