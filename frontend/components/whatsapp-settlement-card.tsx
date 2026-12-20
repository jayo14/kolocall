"use client";

import { useState } from "react";
import { BellRing, CheckCircle2, Copy, MessageCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MessageBubble, openWhatsApp, reminderDay } from "@/components/whatsapp-message";
import { DemoStubBadge } from "@/components/demo-stub-badge";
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
        <dl className="grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-primary p-3">
            <dt className="text-xs font-medium">Pays today</dt>
            <dd className="num mt-1 text-xl font-semibold">{inr(s.deposit_ngn)}</dd>
          </div>
          <div className="rounded-xl bg-muted p-3">
            <dt className="text-xs text-muted-foreground">{s.balance_ngn > 0 ? "Still owes" : "Left to pay"}</dt>
            <dd className="num mt-1 text-xl font-semibold">{inr(s.balance_ngn)}</dd>
            {s.balance_ngn > 0 && <dd className="text-xs break-words text-muted-foreground">by {s.due_date}</dd>}
          </div>
        </dl>
        <MessageBubble text={s.message} />
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <DemoStubBadge /> Demo payment link (simulated — no real charge)
        </p>
        {s.due_iso && s.status === "PROMISED" && (
          <p className="flex items-start gap-2 text-sm text-muted-foreground">
            <BellRing className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>If they have not paid, a reminder will be ready here on {reminderDay(s.due_iso)}.</span>
          </p>
        )}
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button onClick={() => openWhatsApp(s.customer_phone, s.message)} className="sm:flex-1"><MessageCircle /> Send on WhatsApp</Button>
          <Button variant="outline" onClick={copy} className="sm:flex-1">
            {copied ? <CheckCircle2 /> : <Copy />}{copied ? "Copied" : "Copy message"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
