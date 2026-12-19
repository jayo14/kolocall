"use client";

import { useState } from "react";
import { CheckCircle2, Copy, MessageCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
    <Card className="slide-in gap-4 border-success-foreground/30" aria-label="WhatsApp payment message">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <CheckCircle2 className="size-5 text-success-foreground" aria-hidden /> Send {s.customer_name} the payment message
        </CardTitle>
        {onClose && (
          <CardAction>
            <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close"><X /></Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid grid-cols-3 gap-2 text-center">
          {[["Pays today", inr(s.deposit_ngn)], ["Still owes", inr(s.balance_ngn)], ["By", s.due_date]].map(([k, v]) => (
            <div key={k} className="rounded-xl bg-muted px-2 py-2">
              <dt className="text-xs text-muted-foreground">{k}</dt>
              <dd className="num mt-0.5 text-sm font-semibold break-words">{v}</dd>
            </div>
          ))}
        </dl>
        <pre className="rounded-xl bg-success p-3 font-sans text-sm leading-relaxed break-words whitespace-pre-wrap">{s.message}</pre>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button onClick={open} className="sm:flex-1"><MessageCircle /> Send on WhatsApp</Button>
          <Button variant="outline" onClick={copy} className="sm:flex-1">
            {copied ? <CheckCircle2 /> : <Copy />}{copied ? "Copied" : "Copy message"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
