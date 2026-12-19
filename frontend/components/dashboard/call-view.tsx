"use client";

import { useEffect, useRef } from "react";
import { AlertTriangle, PhoneCall, PhoneOff } from "lucide-react";
import { VerdictPill } from "@/components/verdict-pill";
import { WhatsAppSettlementCard } from "@/components/whatsapp-settlement-card";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { inr, type PolicyTrace, type Settlement } from "@/lib/api";
import { cn } from "@/lib/utils";

export type FeedItem =
  | { kind: "agent" | "customer"; text: string; turn: number; id: number }
  | { kind: "trace"; trace: PolicyTrace; id: number };
export interface CallInfo { call_id: string; invoice_id: string; customer_name: string; amount_ngn: number; item_description: string; status: string }

const STATE: Record<string, string> = {
  RINGING: "Ringing…", ACTIVE: "Talking now", PROMISED: "Deal agreed", ESCALATED: "Needs you",
  COMPLETED: "Call ended", DECLINED: "They declined", MISSED: "No answer",
};
const MOOD: Record<string, string> = { COOPERATIVE: "friendly", HESITANT: "unsure", DISPUTED: "upset" };

interface CallProps {
  call: CallInfo | null;
  feed: FeedItem[];
  bars: number[];
  settlement: Settlement | null;
  onCloseSettlement: () => void;
  onChooseCustomer: () => void;
  onEnd: (callId: string) => void;
}

export function CallView({ call, feed, bars, settlement, onCloseSettlement, onChooseCustomer, onEnd }: CallProps) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { if (feed.length) end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [feed]);
  const mood = [...feed].reverse().find((f) => f.kind === "trace");

  if (!call) {
    return (
      <div className="mx-auto w-full max-w-2xl space-y-4">
        {settlement && <WhatsAppSettlementCard s={settlement} onClose={onCloseSettlement} />}
        <Card className="items-center border-dashed text-center">
          <PhoneCall className="size-10 text-muted-foreground" aria-hidden />
          <CardHeader className="w-full justify-items-center">
            <CardTitle className="font-display text-lg">No call right now</CardTitle>
            <CardDescription className="max-w-sm">When you call a customer, you can read the whole conversation here as it happens.</CardDescription>
          </CardHeader>
          <CardContent><Button onClick={onChooseCustomer}>Choose who to call</Button></CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      <Card className="gap-4">
        <CardHeader>
          <CardTitle className="truncate text-lg">{call.customer_name}</CardTitle>
          <CardDescription><span className="num">{inr(call.amount_ngn)}</span> · {call.item_description}</CardDescription>
          <CardAction className="text-right">
            <p className="text-sm font-semibold" role="status">{STATE[call.status] ?? call.status}</p>
            {mood?.kind === "trace" && <p className="text-xs text-muted-foreground">Sounds {MOOD[mood.trace.extracted_terms.sentiment] ?? "calm"}</p>}
          </CardAction>
        </CardHeader>
        {(call.status === "RINGING" || call.status === "ACTIVE") && (
          <CardContent>
            <div className="flex h-12 items-center justify-center gap-0.5 overflow-hidden" aria-hidden>
              {bars.map((h, i) => <span key={i} className="eq-bar w-1 rounded-full bg-primary" style={{ height: `${h * 100}%` }} />)}
            </div>
            {call.status === "RINGING" && <p className="mt-2 text-center text-sm text-muted-foreground">Waiting for them to answer.</p>}
          </CardContent>
        )}
      </Card>

      <div className="space-y-3" aria-live="polite">
        {feed.map((f) =>
          f.kind === "trace" ? (
            <div key={f.id} className="slide-in flex flex-col items-center gap-1 text-center">
              <VerdictPill verdict={f.trace.verdict} agreed={f.trace.is_commitment} />
              <details className="w-full text-xs text-muted-foreground">
                <summary className="mx-auto w-fit cursor-pointer rounded px-2 py-1">Why?</summary>
                {f.trace.reasons.map((r, i) => <p key={i} className="py-0.5">{r}</p>)}
              </details>
            </div>
          ) : (
            <div key={f.id} className={cn("slide-in flex", f.kind === "customer" ? "justify-end" : "justify-start")}>
              <div className={cn("max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed break-words", f.kind === "customer" ? "rounded-br-sm bg-secondary" : "rounded-bl-sm border bg-card")}>
                <p className="mb-0.5 text-xs font-semibold text-muted-foreground">{f.kind === "customer" ? call.customer_name : "KoloCall"}</p>
                {f.text}
              </div>
            </div>
          ),
        )}
      </div>

      {/* stays on screen however long the conversation gets */}
      {(call.status === "RINGING" || call.status === "ACTIVE") && (
        <Button variant="destructive" size="lg" className="sticky bottom-20 z-10 w-full shadow-lg md:bottom-4" onClick={() => onEnd(call.call_id)}><PhoneOff /> End call</Button>
      )}

      {call.status === "ESCALATED" && (
        <Card className="slide-in gap-2 border-destructive bg-secondary" role="alert">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base"><AlertTriangle className="size-5" aria-hidden /> Please call {call.customer_name} yourself</CardTitle>
            <CardDescription className="text-foreground">KoloCall did not agree to anything. It told them you will follow up.</CardDescription>
          </CardHeader>
        </Card>
      )}
      {settlement && <WhatsAppSettlementCard s={settlement} onClose={onCloseSettlement} />}
      <div ref={end} />
    </div>
  );
}
