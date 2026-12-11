"use client";

import { useState } from "react";
import { CheckCircle2, Copy, MessageCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { inr, type Settlement } from "@/lib/api";

/** FR-5: auto-generated WhatsApp follow-up with Copy / Open WhatsApp. */
export function WhatsAppSettlementCard({ s, onClose }: { s: Settlement; onClose?: () => void }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try { await navigator.clipboard.writeText(s.message); } catch {
      const ta = document.createElement("textarea"); ta.value = s.message; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
    }
    setCopied(true); setTimeout(() => setCopied(false), 1800);
  };
  const open = () => {
    const phone = s.customer_phone.replace(/\D/g, "");
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(s.message)}`, "_blank", "noopener");
  };

  return (
    <section className="slide-in rounded-2xl border border-emerald-500/40 bg-emerald-500/[.06] p-4 shadow-[0_0_40px_-12px_rgba(16,185,129,.5)]" aria-label="WhatsApp settlement">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-emerald-400"><CheckCircle2 className="h-4 w-4" /> Settlement ready · {s.customer_name}</h3>
        {onClose && <button onClick={onClose} aria-label="Dismiss" className="text-slate-500 hover:text-slate-200"><X className="h-4 w-4" /></button>}
      </div>
      <div className="mb-3 grid grid-cols-3 gap-2 text-center">
        {[["Deposit now", inr(s.deposit_ngn)], ["Balance", inr(s.balance_ngn)], ["Due", s.due_date]].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-white/10 bg-black/20 px-2 py-2">
            <div className="text-[9px] uppercase tracking-widest text-slate-500">{k}</div>
            <div className="num mt-0.5 truncate text-sm font-bold text-slate-100" title={v}>{v}</div>
          </div>
        ))}
      </div>
      <div className="rounded-xl bg-[#0b3d2e]/60 p-3 text-[12px] leading-relaxed text-emerald-50">
        <pre className="whitespace-pre-wrap font-sans">{s.message}</pre>
      </div>
      <div className="mt-3 flex gap-2">
        <Button variant="outline" size="sm" onClick={copy} className="flex-1">{copied ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}{copied ? "Copied" : "Copy"}</Button>
        <Button size="sm" onClick={open} className="flex-1 bg-emerald-500 text-black hover:bg-emerald-400"><MessageCircle className="h-4 w-4" /> Open WhatsApp</Button>
      </div>
    </section>
  );
}
