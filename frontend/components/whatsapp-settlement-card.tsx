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
    <section className="slide-in rounded-2xl border border-lime-600/40 bg-lime-50 p-4 shadow-[0_20px_40px_-24px_rgba(101,163,13,.6)]" aria-label="WhatsApp settlement">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-lime-800"><CheckCircle2 className="h-4 w-4" /> Settlement ready · {s.customer_name}</h3>
        {onClose && <button onClick={onClose} aria-label="Dismiss" className="text-slate-500 hover:text-ink"><X className="h-4 w-4" /></button>}
      </div>
      <div className="mb-3 grid grid-cols-3 gap-2 text-center">
        {[["Deposit now", inr(s.deposit_ngn)], ["Balance", inr(s.balance_ngn)], ["Due", s.due_date]].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-lime-600/20 bg-white px-2 py-2">
            <div className="text-[9px] uppercase tracking-widest text-slate-600">{k}</div>
            <div className="num mt-0.5 truncate text-sm font-bold text-ink" title={v}>{v}</div>
          </div>
        ))}
      </div>
      <div className="rounded-xl bg-[#dcf8c6] p-3 text-[12px] leading-relaxed text-ink">
        <pre className="whitespace-pre-wrap font-sans">{s.message}</pre>
      </div>
      <div className="mt-3 flex gap-2">
        <Button variant="outline" size="sm" onClick={copy} className="flex-1">{copied ? <CheckCircle2 className="h-4 w-4 text-lime-800" /> : <Copy className="h-4 w-4" />}{copied ? "Copied" : "Copy"}</Button>
        <Button size="sm" onClick={open} className="flex-1 bg-orange-500 text-ink hover:bg-orange-400"><MessageCircle className="h-4 w-4" /> Open WhatsApp</Button>
      </div>
    </section>
  );
}
