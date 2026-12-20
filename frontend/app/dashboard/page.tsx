"use client";

import { PaymentDialog } from "@/components/dashboard/payment-dialog";
import { ReminderDialog } from "@/components/dashboard/reminder-dialog";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { EmbeddedPhone } from "@/components/call/embedded-phone";
import { AddCustomerDialog } from "@/components/dashboard/add-customer-dialog";
import { CallView, type CallInfo, type FeedItem, type PastCall } from "@/components/dashboard/call-view";
import { CustomersView } from "@/components/dashboard/customers-view";
import { HomeView } from "@/components/dashboard/home-view";
import { JudgeGuideBar } from "@/components/dashboard/judge-guide-bar";
import { AccountMenu, AppSidebar, BottomNav, VIEWS, type View } from "@/components/dashboard/nav";
import { PhoneView } from "@/components/dashboard/phone-view";
import { RulesView } from "@/components/dashboard/rules-view";
import { LogoMark } from "@/components/logo";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { api, inr, session, wsUrl, type Invoice, type Policy, type PolicyTrace, type Settlement } from "@/lib/api";
import { safetyFrom } from "@/lib/recovery";
import { useRealtime } from "@/lib/realtime";
import { speakWithBrowser } from "@/lib/voice";
import { cn } from "@/lib/utils";

type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;
interface Confirm { title: string; body: string; action: string; run: () => void }

const BARS = 36;
const IDLE_BARS = Array(BARS).fill(0.05);

/** Shift+D fail-safe: the dashboard plays the customer through the REAL backend pipeline. */
function weekdayIn(days: number) {
  return new Date(Date.now() + days * 864e5).toLocaleDateString("en-US", { weekday: "long" });
}
const scripts = () => ({
  A: { label: "A fair offer", lines: ["Good afternoon, who is this?", `Omo, money never complete o, I fit drop 25,000 today then balance on ${weekdayIn(4)}.`] },
  B: { label: "A low offer and a complaint", lines: ["I go only pay 10k total, or I no pay at all, delivery delayed."] },
});

export default function Dashboard() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const router = useRouter();
  const [authed, setAuthed] = useState(false);
  const [pairCode, setPairCode] = useState("");
  const [policy, setPolicy] = useState<Policy>({ business_name: "", min_deposit_pct: 50, max_extension_days: 5 });
  const [adding, setAdding] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [call, setCall] = useState<CallInfo | null>(null);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [bars, setBars] = useState<number[]>(IDLE_BARS);
  // recent calls stay in this browser only; the server never stores transcripts
  const [history, setHistory] = useState<PastCall[]>([]);
  const historyKey = useRef("");
  const [remindId, setRemindId] = useState<string | null>(null);
  const closeReminder = useCallback(() => setRemindId(null), []);
  // reminders the merchant opened in WhatsApp or SMS from this browser (counted, never invented)
  const [reminders, setReminders] = useState(0);
  const remindersKey = useRef("");
  const [settlement, setSettlement] = useState<Settlement | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [failSafe, setFailSafe] = useState(false);
  const [script, setScript] = useState<"A" | "B">("A");
  const [step, setStep] = useState(0);
  const [view, setView] = useState<View>("home");
  const [phoneOn, setPhoneOn] = useState(false);
  const [phoneHidden, setPhoneHidden] = useState(false);
  const [judgeGuide, setJudgeGuide] = useState(false);

  // the section lives in the URL, so the phone's Back button works
  const go = useCallback((v: View) => { window.location.hash = v; window.scrollTo(0, 0); }, []);

  const idRef = useRef(0);
  const callRef = useRef<CallInfo | null>(null);
  const botWs = useRef<WebSocket | null>(null);
  const lastLevel = useRef(0);
  useEffect(() => { callRef.current = call; }, [call]);

  const push = useCallback((item: DistributiveOmit<FeedItem, "id">) => setFeed((f) => [...f, { ...item, id: ++idRef.current } as FeedItem]), []);

  const loadState = useCallback(async () => {
    const s = await api<{ invoices: Invoice[]; policy: Policy; pair_code: string }>("/state");
    setInvoices(s.invoices); setPolicy(s.policy); setPairCode(s.pair_code);
  }, []);

  const loadSettlement = useCallback(async (invoice_id: string) => {
    try { setSettlement(await api<Settlement>("/settlement/whatsapp", { method: "POST", body: JSON.stringify({ invoice_id }) })); } catch (e) { toast.error((e as Error).message); }
  }, []);

  const link = useRealtime((event, p) => {
    switch (event) {
      case "call_ringing": setCall({ ...p }); setFeed([]); setSettlement(null); setPhoneHidden(false); go("calls"); break;
      case "call_active": setCall((c) => (c ? { ...c, status: "ACTIVE" } : c)); break;
      case "transcript": if (p.speaker === "customer" || p.speaker === "agent") push({ kind: p.speaker, text: p.text, turn: p.turn }); break;
      case "policy_trace": push({ kind: "trace", trace: p }); break;
      case "call_promised": setCall((c) => (c ? { ...c, status: "PROMISED" } : c)); loadSettlement(p.invoice_id); break;
      case "call_escalated": setCall((c) => (c ? { ...c, status: "ESCALATED" } : c)); toast.warning("KoloCall passed a customer to you."); break;
      case "call_declined": case "call_ended": setCall((c) => (c && c.call_id === p.call_id && c.status !== "PROMISED" && c.status !== "ESCALATED" ? { ...c, status: p.status } : c)); break;
      case "invoice_update":
        setInvoices((list) => (list.some((i) => i.id === p.invoice.id) ? list.map((i) => (i.id === p.invoice.id ? p.invoice : i)) : [...list, p.invoice]));
        setFlash(p.invoice.id); setTimeout(() => setFlash(null), 1400); break;
      case "policy_update": setPolicy((x) => ({ ...x, ...p })); break;
      case "invoice_removed": setInvoices((list) => list.filter((i) => i.id !== p.invoice_id)); break;
      case "payment_received": toast.success(`Payment received · ${inr(p.amount_ngn)}`); break;
      case "workspace_reset": setInvoices(p.invoices); setCall(null); setFeed([]); setHistory([]); setSettlement(null); break;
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
    setPhoneOn(params.get("demo") === "1"); // judges start with the test phone ready
    setJudgeGuide(params.get("demo") === "1");
    setPhoneHidden(window.innerWidth < 768); // on small screens it would cover the whole dashboard
    const fromHash = () => setView(VIEWS.find((v) => `#${v.id}` === window.location.hash)?.id ?? "home");
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);
  useEffect(() => { if (!authed) return; loadState().catch(() => toast.error("Can’t reach KoloCall. Check your internet and try again.")); }, [authed, loadState]);
  useEffect(() => { if (authed && link === "live") loadState().catch(() => {}); }, [authed, link, loadState]);
  /* eslint-enable react-hooks/set-state-in-effect */
  // equalizer settles back to idle
  useEffect(() => { const t = setInterval(() => setBars((b) => b.map((v) => Math.max(0.05, v * 0.82))), 120); return () => clearInterval(t); }, []);

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!pairCode) return;
    historyKey.current = `kolocall.calls.${pairCode}`;
    remindersKey.current = `kolocall.reminders.${pairCode}`;
    setReminders(Number(localStorage.getItem(remindersKey.current)) || 0);
    try {
      const saved = JSON.parse(localStorage.getItem(historyKey.current) || "[]") as PastCall[];
      setHistory((h) => [...h, ...saved.filter((s) => !h.some((x) => x.call.call_id === s.call.call_id))]);
    } catch {}
  }, [pairCode]);
  useEffect(() => {
    if (!call) return;
    setHistory((h) => {
      const old = h.find((x) => x.call.call_id === call.call_id);
      return [{ call, feed, at: old?.at ?? new Date().toISOString() }, ...h.filter((x) => x !== old)].slice(0, 30);
    });
  }, [call, feed]);
  useEffect(() => { if (historyKey.current) localStorage.setItem(historyKey.current, JSON.stringify(history)); }, [history]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const countReminder = useCallback(() => setReminders((n) => {
    if (remindersKey.current) localStorage.setItem(remindersKey.current, String(n + 1));
    return n + 1;
  }), []);
  const safety = safetyFrom(history.flatMap((h) => h.feed.flatMap((f) => (f.kind === "trace" ? [f.trace as PolicyTrace] : []))));

  // ------------------------------------------------------------ actions
  const startCall = (id: string) => api("/calls/start", { method: "POST", body: JSON.stringify({ invoice_id: id }) }).catch((e) => toast.error(e.message));
  const commitPolicy = (patch: Partial<Policy>) => api("/policy", { method: "POST", body: JSON.stringify(patch) }).catch((e) => toast.error(e.message));
  const endCall = (id: string) => api(`/calls/${id}/end`, { method: "POST" }).catch((e) => toast.error(e.message));
  const [payingId, setPayingId] = useState<string | null>(null);
  const closePayment = useCallback(() => setPayingId(null), []);
  const resetInvoice = (id: string) => api(`/invoices/${id}/reset`, { method: "POST" }).catch((e) => toast.error(e.message));
  const resetAll = () => api("/demo/reset", { method: "POST" }).then(() => toast.success("All customers set back to not paid")).catch((e) => toast.error(e.message));
  const removeInvoice = (inv: Invoice) => api(`/invoices/${inv.id}`, { method: "DELETE" }).catch((e) => toast.error(e.message));
  const loadSamples = () => api<Invoice[]>("/invoices/sample", { method: "POST" }).then(() => toast.success("Sample customers added")).catch((e) => toast.error(e.message));
  const logout = () => { session.clear(); router.replace("/login"); };
  // ------------------------------------------------------------ fail-safe (Shift+D)
  const stepFailSafe = useCallback(async () => {
    const lines = scripts()[script].lines;
    if (step >= lines.length) { toast.info("The demo is finished. Close it and start again to replay."); return; }
    let ws = botWs.current;
    if (!ws || ws.readyState > 1) {
      const target = invoices.find((i) => i.status === "OVERDUE") ?? invoices.find((i) => i.status !== "RINGING" && i.status !== "NEGOTIATING");
      if (!target) { toast.warning("Add a customer first."); return; }
      if (target.status !== "OVERDUE") await api(`/invoices/${target.id}/reset`, { method: "POST" }).catch(() => {});
      const c = await api<{ call_id: string; join_token: string }>("/calls/start", { method: "POST", body: JSON.stringify({ invoice_id: target.id }) }).catch((e) => { toast.error(e.message); return null; });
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
  const busy = !!call && (call.status === "RINGING" || call.status === "ACTIVE");
  const needsYou = invoices.filter((i) => i.status === "ESCALATED").length;
  const openPhone = () => { setPhoneOn(true); setPhoneHidden(false); };
  const callCustomer = (id: string) => {
    if (!phoneOn) toast.info("Make sure a phone is switched on to answer.", { action: { label: "Test phone", onClick: openPhone } });
    startCall(id);
  };
  const showMessage = (id: string) => { loadSettlement(id); go("calls"); };
  const nav = { view, onView: go, needsYou, live: busy };
  const lines = scripts()[script].lines;
  const restartDemo = (next: "A" | "B") => { setScript(next); setStep(0); botWs.current?.close(); botWs.current = null; };

  if (!authed) return null;

  return (
    <SidebarProvider>
      <AppSidebar {...nav} business={policy.business_name} />
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b bg-background px-4 md:px-6">
          <SidebarTrigger className="hidden size-10 md:inline-flex" />
          <Link href="/" aria-label="KoloCall home" className="rounded-lg md:hidden"><LogoMark /></Link>
          <h1 className="font-display min-w-0 flex-1 truncate text-lg font-semibold md:text-xl">{VIEWS.find((v) => v.id === view)?.title}</h1>
          {link !== "live" && <span role="status" className="flex items-center gap-1.5 text-xs text-muted-foreground"><WifiOff className="size-4" aria-hidden /> Reconnecting…</span>}
          <PaymentDialog invoice={invoices.find((i) => i.id === payingId) ?? null} onClose={closePayment} />
          <ReminderDialog invoiceId={remindId} onClose={closeReminder} onSent={countReminder} />
          {view === "home" && <Button onClick={() => setAdding(true)} className="max-sm:hidden"><Plus /> Add customer</Button>}
          <AccountMenu
            onDemo={() => { setFailSafe(true); go("calls"); }}
            onLogout={logout}
            onResetAll={() => setConfirm({ title: "Start all customers again?", body: "Every customer goes back to “Not paid”. Promises and notes from calls are cleared.", action: "Start again", run: resetAll })}
          />
        </header>

        <div className={cn("flex-1 space-y-4 p-4 pb-40 md:p-6 md:pb-6", phoneOn && !phoneHidden && "lg:pr-100")}>
          {judgeGuide && <JudgeGuideBar onDismiss={() => setJudgeGuide(false)} />}
          {failSafe && (
            <div role="status" className="flex flex-wrap items-center gap-2 rounded-2xl border bg-success p-3 text-sm text-success-foreground">
              <p className="min-w-0 flex-1 basis-48"><strong>Demo call:</strong> {scripts()[script].label}, line {Math.min(step, lines.length)} of {lines.length}</p>
              <Button size="sm" onClick={stepFailSafe}>Play next line</Button>
              <Button size="sm" variant="outline" onClick={() => restartDemo(script === "A" ? "B" : "A")}>Other story</Button>
              <Button size="sm" variant="ghost" onClick={closeFailSafe}>Stop</Button>
            </div>
          )}

          {view === "home" && <HomeView invoices={invoices} reminders={reminders} safety={safety} busy={busy} phoneOn={phoneOn} onCall={callCustomer} onView={go} onAdd={() => setAdding(true)} onSamples={loadSamples} onTestPhone={openPhone} onRemind={setRemindId} />}
          {view === "customers" && (
            <CustomersView
              invoices={invoices} busy={busy} flash={flash} onAdd={() => setAdding(true)} onSamples={loadSamples}
              onCall={callCustomer} onMessage={showMessage} onRemind={setRemindId} onPaid={setPayingId} onReset={resetInvoice}
              onRemove={(inv) => setConfirm({ title: `Delete ${inv.customer_name}?`, body: `Their ${inr(inv.amount_ngn)} record will be removed for good.`, action: "Delete", run: () => removeInvoice(inv) })}
            />
          )}
          {view === "calls" && <CallView call={call} feed={feed} history={history} bars={bars} settlement={settlement} onCloseSettlement={() => setSettlement(null)} onChooseCustomer={() => go("customers")} onEnd={endCall} />}
          {view === "rules" && <RulesView policy={policy} example={invoices[0]?.amount_ngn ?? 10000} onChange={(patch) => setPolicy((p) => ({ ...p, ...patch }))} onCommit={commitPolicy} />}
          {view === "phone" && <PhoneView code={pairCode} testOn={phoneOn} onTestPhone={openPhone} />}
        </div>
      </SidebarInset>

      <BottomNav {...nav} />
      {phoneOn && pairCode && <EmbeddedPhone code={pairCode} hidden={phoneHidden} onHide={() => setPhoneHidden(true)} onShow={() => setPhoneHidden(false)} onClose={() => setPhoneOn(false)} />}
      <AddCustomerDialog open={adding} onOpenChange={setAdding} onAdded={() => go("customers")} />
      <AlertDialog open={!!confirm} onOpenChange={(o) => { if (!o) setConfirm(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm?.title}</AlertDialogTitle>
            <AlertDialogDescription>{confirm?.body}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => confirm?.run()}>{confirm?.action}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SidebarProvider>
  );
}
