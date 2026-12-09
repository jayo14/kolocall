"use strict";

import { useEffect, useState, useCallback } from "react";
import {
  Plus,
  Phone,
  Clock,
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Mic,
  Volume2,
  Send,
  Copy,
  ExternalLink,
} from "lucide-react";
import { supabase, KOLOCALL_CHANNEL } from "@/lib/supabase";

type Invoice = {
  id: string;
  customer_name: string;
  customer_phone: string;
  item_description: string;
  amount_ngn: number;
  days_overdue: number;
  status: string;
  agreed_deposit_ngn?: number;
  promised_balance_date?: string;
  sentiment?: string;
};

type PolicyTrace = {
  turn_id: string;
  transcript_customer: string;
  extracted_terms: {
    offered_amount_ngn?: number;
    promised_days?: number;
    dispute_detected: boolean;
    sentiment: string;
    language_register: string;
  };
  policy_audit: {
    deposit_ratio_pct: number;
    min_required_pct: number;
    within_extension_limit: boolean;
    verdict: string;
  };
  agent_reply_text: string;
};

export default function Dashboard() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [policy, setPolicy] = useState<{ min_deposit_pct: number; max_extension_days: number }>({
    min_deposit_pct: 50,
    max_extension_days: 5,
  });
  const [activeCall, setActiveCall] = useState<any>(null);
  const [transcript, setTranscript] = useState<any[]>([]);
  const [policyTraces, setPolicyTraces] = useState<PolicyTrace[]>([]);
  const [waveform, setWaveform] = useState<number[]>(Array(20).fill(0));

  const totalOverdue = invoices.reduce((sum, inv) => sum + inv.amount_ngn, 0);
  const promisedToday = invoices
    .filter((inv) => inv.status === "PROMISED")
    .reduce((sum, inv) => sum + (inv.agreed_deposit_ngn || 0), 0);
  const escalations = invoices.filter((inv) => inv.status === "ESCALATED").length;

  useEffect(() => {
    let mounted = true;
    const backend = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8000";
    fetch(`${backend}/invoices`)
      .then((r) => r.json())
      .then((data: any[]) => { if (mounted) setInvoices(data); });
    fetch(`${backend}/policy`)
      .then((r) => r.json())
      .then((data: any) => { if (mounted) setPolicy(data); });

    const channel = supabase.channel(KOLOCALL_CHANNEL);
    channel
      .on("broadcast", { event: "call_ringing" }, (payload: any) => {
        setActiveCall(payload.payload);
        setTranscript([]);
        setPolicyTraces([]);
      })
      .on("broadcast", { event: "call_active" }, (payload: any) => {
        setActiveCall({ ...payload.payload, status: "ACTIVE" });
      })
      .on("broadcast", { event: "transcript" }, (payload: any) => {
        setTranscript((prev) => [...prev, payload.payload]);
        setWaveform(Array(20).fill(0).map(() => Math.random()));
      })
      .on("broadcast", { event: "policy_trace" }, (payload: any) => {
        setPolicyTraces((prev) => [payload.payload, ...prev].slice(0, 10));
      })
      .on("broadcast", { event: "call_promised" }, (payload: any) => {
        setActiveCall((prev: any) => (prev ? { ...prev, status: "PROMISED" } : null));
      })
      .on("broadcast", { event: "call_escalated" }, (payload: any) => {
        setActiveCall((prev: any) => (prev ? { ...prev, status: "ESCALATED" } : null));
      })
      .subscribe();

    return () => { mounted = false; supabase.removeChannel(channel); };
  }, []);

  const startCall = useCallback((invoiceId: string) => {
    const backend = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8000";
    fetch(`${backend}/calls/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invoice_id: invoiceId }),
    }).catch(console.error);
  }, []);

  const updatePolicy = useCallback(
    (key: "min_deposit_pct" | "max_extension_days", value: number) => {
      const backend = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8000";
      fetch(`${backend}/policy`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [key]: value }),
      }).catch(console.error);
    },
    []
  );

  const statusColor = (status: string) => {
    switch (status) {
      case "OVERDUE": return "bg-amber-500/20 text-amber-400 border-amber-500/30";
      case "RINGING": return "bg-blue-500/20 text-blue-400 border-blue-500/30";
      case "NEGOTIATING": return "bg-amber-500/20 text-amber-400 border-amber-500/30";
      case "PROMISED": return "bg-emerald-500/20 text-emerald-400 border-emerald-500/30";
      case "ESCALATED": return "bg-crimson-500/20 text-crimson-400 border-crimson-500/30";
      case "PAID": return "bg-emerald-500/20 text-emerald-400 border-emerald-500/30";
      default: return "bg-slate-700/30 text-slate-400 border-slate-700/50";
    }
  };
  return (
    <div className="flex flex-col h-screen overflow-hidden">
      {/* Header */}
      <header className="h-16 border-b border-white/10 bg-background/80 backdrop-blur flex items-center justify-between px-6 z-10">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded bg-emerald-500 flex items-center justify-center text-black font-bold text-sm">
            K
          </div>
          <h1 className="font-bold text-lg tracking-tight">KoloCall</h1>
        </div>
        <div className="flex items-center gap-4">
          <div className="hidden md:flex items-center gap-2 text-xs text-slate-400">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            Okapi Creative Studio • Live
          </div>
          <button className="text-xs font-medium text-emerald-400 hover:text-emerald-300 transition-colors">
            Shift+D: Demo Fail-Safe
          </button>
        </div>
      </header>

      <div className="flex-1 flex overflow-hidden">
        {/* Left: Invoices Ledger + Policy Controls (65%) */}
        <div className="w-5/12 border-r border-white/10 flex flex-col h-full overflow-y-auto p-6">
          {/* KPI Strip */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
            <div className="glass-panel p-4 rounded-xl border border-white/10">
              <div className="text-xs text-slate-400 uppercase tracking-wider mb-1">Total Overdue</div>
              <div className="text-2xl font-bold font-jetbrains-mono">₦{totalOverdue.toLocaleString()}</div>
            </div>
            <div className="glass-panel p-4 rounded-xl border border-white/10">
              <div className="text-xs text-slate-400 uppercase tracking-wider mb-1">Recovered / Promised Today</div>
              <div className="text-2xl font-bold font-jetbrains-mono text-emerald-400">₦{promisedToday.toLocaleString()}</div>
            </div>
            <div className="glass-panel p-4 rounded-xl border border-white/10">
              <div className="text-xs text-slate-400 uppercase tracking-wider mb-1">Active Calls</div>
              <div className="text-2xl font-bold font-jetbrains-mono">{activeCall ? 1 : 0}</div>
            </div>
            <div className="glass-panel p-4 rounded-xl border border-white/10">
              <div className="text-xs text-slate-400 uppercase tracking-wider mb-1">Escalations</div>
              <div className="text-2xl font-bold font-jetbrains-mono text-crimson-400">{escalations}</div>
            </div>
          </div>
          {/* Guardrail Policy Controls */}
          <div className="glass-panel p-5 rounded-xl border border-white/10 mb-6">
            <h2 className="text-sm font-bold mb-4 flex items-center gap-2">
              <Clock className="w-4 h-4" /> Guardrail Policy Controls
            </h2>
            <div className="space-y-4">
              <div>
                <div className="flex justify-between text-sm mb-2">
                  <span>Minimum Deposit Floor</span>
                  <span className="font-jetbrains-mono text-emerald-400">{policy.min_deposit_pct}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  value={policy.min_deposit_pct}
                  onChange={(e) => updatePolicy("min_deposit_pct", parseFloat(e.target.value))}
                  className="w-full accent-emerald-500 h-1 bg-slate-700 rounded-lg appearance-none cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between text-sm mb-2">
                  <span>Max Extension Days</span>
                  <span className="font-jetbrains-mono text-amber-400">{policy.max_extension_days} days</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="30"
                  step="1"
                  value={policy.max_extension_days}
                  onChange={(e) => updatePolicy("max_extension_days", parseInt(e.target.value))}
                  className="w-full accent-amber-500 h-1 bg-slate-700 rounded-lg appearance-none cursor-pointer"
                />
              </div>
              <p className="text-xs text-slate-500 mt-2">
                Changes apply to the very next call. Deterministic validator enforces these live.
              </p>
            </div>
          </div>

          {/* Overdue Invoices Ledger */}
          <div className="flex-1">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-bold">Overdue Invoices Ledger</h2>
              <span className="text-xs text-slate-400">{invoices.length} invoices</span>
            </div>
            <div className="overflow-x-auto border border-white/10 rounded-lg">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-left text-xs text-slate-400 uppercase">
                    <th className="pb-3 font-medium">Invoice</th>
                    <th className="pb-3 font-medium">Customer</th>
                    <th className="pb-3 font-medium text-right">Amount</th>
                    <th className="pb-3 font-medium text-right">Days Overdue</th>
                    <th className="pb-3 font-medium text-right">Status</th>
                    <th className="pb-3 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((inv) => (
                    <tr key={inv.id} className="border-b border-white/5 hover:bg-white/5 transition-colors">
                      <td className="py-3 font-mono text-xs">{inv.id}</td>
                      <td className="py-3">{inv.customer_name}</td>
                      <td className="py-3 text-right font-mono text-xs">₦{inv.amount_ngn.toLocaleString()}</td>
                      <td className="py-3 text-right">{inv.days_overdue}</td>
                      <td className="py-3 text-right">
                        <span className={`px-2 py-1 rounded text-xs font-medium border ${statusColor(inv.status)}`}>
                          {inv.status}
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        {inv.status === "OVERDUE" ? (
                          <button
                            onClick={() => startCall(inv.id)}
                            className="flex items-center gap-1.5 text-xs text-emerald-400 hover:text-emerald-300"
                          >
                            <Phone className="w-3 h-3" /> Call Now
                          </button>
                        ) : (
                          <span className="text-xs text-slate-500">{inv.status}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        {/* Right: Live Call Inspector (35%) */}
        <div className="w-7/12 flex flex-col h-full border-l border-white/10 bg-slate-900/30">
          <div className="p-5 border-b border-white/10">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Mic className="w-4 h-4" /> Live Call Inspector
            </h2>
          </div>

          {/* Call Status Bar */}
          {activeCall && (
            <div className="p-4 border-b border-white/10 bg-black/20">
              <div className="flex items-center justify-between mb-2">
                <div>
                  <div className="text-xs font-bold text-slate-300">{activeCall.customer_name}</div>
                  <div className="text-xs text-slate-500">
                    ₦{activeCall.amount_ngn?.toLocaleString() || 0} • {activeCall.item_description}
                  </div>
                </div>
                <span className={`px-2 py-1 rounded text-xs font-bold border ${statusColor(activeCall.status)}`}>
                  {activeCall.status}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-1 h-1 rounded-full bg-emerald-500 animate-pulse"></div>
                <span className="text-xs text-emerald-400">Live audio stream</span>
              </div>
            </div>
          )}

          {/* Waveform Visualizer */}
          <div className="p-4 border-b border-white/10">
            <div className="flex items-end justify-between h-24 gap-1">
              {waveform.map((h, i) => (
                <div
                  key={i}
                  className="w-full bg-emerald-500/40 rounded-t-sm"
                  style={{ height: `${Math.max(20, h * 100)}%` }}
                />
              ))}
            </div>
          </div>

          {/* Transcript */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            <div className="text-xs font-bold text-slate-400 uppercase mb-2">Transcript</div>
            {transcript.length > 0 ? (
              transcript.map((t, i) => (
                <div key={i} className="flex gap-3">
                  <div className="w-8 h-8 rounded bg-slate-700 flex items-center justify-center text-xs font-bold">
                    C{t.turn}
                  </div>
                  <div className="flex-1 glass-panel p-3 rounded-lg text-sm border border-white/10">
                    <p className="text-slate-200">{t.transcript_customer}</p>
                    <span className="text-[10px] text-slate-500 mt-1 block">
                      Turn {t.turn} • Customer
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-8 text-slate-500 text-sm">
                No active call. Click "Call Now" on an invoice to begin.
              </div>
            )}
          </div>

          {/* Policy Traces */}
          <div className="p-4 border-t border-white/10 bg-black/40">
            <div className="text-xs font-bold text-slate-400 uppercase mb-3">
              Policy Check Traces
            </div>
            {policyTraces.length > 0 ? (
              policyTraces.map((trace, i) => (
                <div key={i} className="mb-3 p-3 rounded-lg border border-white/10 bg-black/20">
                  <div className="flex justify-between mb-1">
                    <span className="text-xs font-mono">{trace.turn_id}</span>
                    <span
                      className={`text-xs font-bold px-2 py-0.5 rounded ${
                        trace.policy_audit.verdict === "PASS"
                          ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/30"
                          : trace.policy_audit.verdict === "ESCALATED"
                          ? "bg-crimson-500/20 text-crimson-400 border-crimson-500/30"
                          : "bg-amber-500/20 text-amber-400 border-amber-500/30"
                      }`}
                    >
                      {trace.policy_audit.verdict}
                    </span>
                  </div>
                  <div className="flex gap-2 mb-1">
                    <span className="text-[10px] text-slate-500">
                      Deposit: {trace.policy_audit.deposit_ratio_pct.toFixed(1)}%
                    </span>
                    <span className="text-[10px] text-slate-500">
                      Min: {trace.policy_audit.min_required_pct.toFixed(1)}%
                    </span>
                    <span className="text-[10px] text-slate-500">
                      {trace.policy_audit.within_extension_limit ? "✓" : "✗"} Ext
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 italic">{trace.transcript_customer}</p>
                  <p className="text-[11px] text-emerald-400 mt-1">{trace.agent_reply_text}</p>
                </div>
              ))
            ) : (
              <div className="text-center py-4 text-slate-500 text-sm">No policy traces yet</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}