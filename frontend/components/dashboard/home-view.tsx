"use client";

import { ResponsibleAIBanner } from "./responsible-ai-banner";
import { AlertCircle, ArrowRight, BellRing, Check, Handshake, PhoneCall, ShieldCheck, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { inr, received, type Invoice } from "@/lib/api";
import { recoveryFrom, type SafetyCounts } from "@/lib/recovery";
import { cn } from "@/lib/utils";
import type { View } from "./nav";

interface HomeProps {
  invoices: Invoice[];
  reminders: number;
  safety: SafetyCounts;
  busy: boolean;
  phoneOn: boolean;
  onCall: (id: string) => void;
  onView: (v: View) => void;
  onAdd: () => void;
  onSamples: () => void;
  onTestPhone: () => void;
  onRemind: (id: string) => void;
}

function Stat({ label, value, hint, icon: Icon, onClick }: { label: string; value: string; hint: string; icon: typeof Wallet; onClick: () => void }) {
  return (
    <Card className="@container/card gap-2 py-4 md:py-6">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="num text-2xl @[250px]/card:text-3xl">{value}</CardTitle>
        <CardAction><Icon className="size-5 text-muted-foreground" aria-hidden /></CardAction>
      </CardHeader>
      <CardFooter>
        <button type="button" onClick={onClick} className="flex min-h-8 items-center gap-1 rounded-md text-left text-sm text-muted-foreground hover:text-foreground">
          {hint} <ArrowRight className="size-4 shrink-0" aria-hidden />
        </button>
      </CardFooter>
    </Card>
  );
}

export function HomeView({ invoices, reminders, safety, busy, phoneOn, onCall, onView, onAdd, onSamples, onTestPhone, onRemind }: HomeProps) {
  const unpaid = invoices.filter((i) => i.status !== "PAID");
  const owed = unpaid.reduce((t, i) => t + i.amount_ngn - received(i), 0);
  const paid = invoices.reduce((t, i) => t + received(i), 0);
  const promises = invoices.filter((i) => i.status === "PROMISED").length;
  const needsYou = invoices.filter((i) => i.status === "ESCALATED").length;
  const billed = invoices.reduce((t, i) => t + i.amount_ngn, 0);
  const pct = billed ? Math.min(100, Math.round((paid / billed) * 100)) : 0;
  const queue = invoices.filter((i) => i.status === "OVERDUE");
  const late = invoices.filter((i) => i.follow_up_due);
  const called = invoices.some((i) => i.status !== "OVERDUE");

  const rec = recoveryFrom(invoices);

  const steps = [
    { title: "Add someone who owes you", help: "Their name, phone number and amount.", done: invoices.length > 0, action: "Add customer", run: onAdd },
    { title: "Switch on a phone", help: "Use the test phone here to practise.", done: phoneOn || called, action: "Open test phone", run: onTestPhone },
    { title: "Make your first call", help: "Press “Call” and KoloCall does the talking.", done: called, action: "See customers", run: () => onView("customers") },
  ];
  const next = steps.findIndex((s) => !s.done);

  return (
    <div className="@container space-y-4 md:space-y-6">
      {next !== -1 && (
        <Card>
          <CardHeader>
            <CardTitle className="font-display text-lg">Get started in 3 steps</CardTitle>
            <CardDescription>You only need to do this once.</CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="grid gap-3 @3xl:grid-cols-3">
              {steps.map((s, i) => (
                <li key={s.title} className={cn("flex flex-col gap-3 rounded-xl border p-4", i === next && "border-ring bg-muted")}>
                  <div className="flex items-start gap-3">
                    <span className={cn("grid size-8 shrink-0 place-items-center rounded-full text-sm font-semibold", s.done ? "bg-primary" : "bg-secondary")}>
                      {s.done ? <Check className="size-4" aria-label="Done" /> : i + 1}
                    </span>
                    <div><p className="font-medium">{s.title}</p><p className="text-sm text-muted-foreground">{s.help}</p></div>
                  </div>
                  {i === next && <Button className="mt-auto" onClick={s.run}>{s.action}</Button>}
                  {i === 0 && !invoices.length && <Button variant="outline" onClick={onSamples}>Try with sample customers</Button>}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}

      {late.length > 0 && (
        <Card className="border-ring">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base"><BellRing className="size-5" aria-hidden /> Follow up today ({late.length})</CardTitle>
            <CardDescription>The date they promised has passed.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {late.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="truncate font-medium">{i.customer_name}</p>
                    <p className="num text-sm text-muted-foreground">{i.promised_balance_date === "Paid in full" ? "Promised to pay it all" : `Promised ${i.promised_balance_date}`}</p>
                  </div>
                  <Button onClick={() => onRemind(i.id)}>Send reminder</Button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 @2xl:grid-cols-3">
        <Stat label="Money owed to you" value={inr(owed)} icon={Wallet} hint={`${unpaid.length} ${unpaid.length === 1 ? "customer" : "customers"} yet to pay`} onClick={() => onView("customers")} />
        <Stat label="Money received" value={inr(paid)} icon={Handshake} hint={promises ? `${promises} ${promises === 1 ? "promise" : "promises"} still open` : "See customers"} onClick={() => onView("customers")} />
        <Stat label="Waiting for you" value={String(needsYou)} icon={AlertCircle} hint={needsYou ? "Please follow up" : "Nothing to do"} onClick={() => onView("customers")} />
      </div>

      {invoices.length > 0 && (
        <Card aria-labelledby="recovery-title">
          <CardHeader>
            <CardTitle id="recovery-title" className="text-base">Recovery so far</CardTitle>
            <CardDescription>Worked out from the customers in this workspace right now.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-4 @2xl:grid-cols-4">
              <div><dt className="text-sm text-muted-foreground">Total overdue</dt><dd className="num text-xl font-semibold">{inr(rec.overdue)}</dd></div>
              <div><dt className="text-sm text-muted-foreground">Reminders sent</dt><dd className="num text-xl font-semibold">{reminders}</dd></div>
              <div><dt className="text-sm text-muted-foreground">Recovered</dt><dd className="num text-xl font-semibold">{inr(rec.recovered)}</dd></div>
              <div><dt className="text-sm text-muted-foreground">Promised</dt><dd className="num text-xl font-semibold">{inr(rec.promised)}</dd><p className="text-xs text-muted-foreground">{rec.openPromises} open {rec.openPromises === 1 ? "promise" : "promises"}</p></div>
            </dl>
            <p className="mt-3 flex items-center gap-2 border-t pt-3 text-sm" data-testid="safety-counter">
              <ShieldCheck className="size-4 shrink-0" aria-hidden />
              <span><strong className="num">{safety.passed}</strong> safety checks passed · <strong className="num">{safety.blocked}</strong> bad {safety.blocked === 1 ? "deal" : "deals"} blocked <span className="text-muted-foreground">(from calls on this device)</span></span>
            </p>
          </CardContent>
        </Card>
      )}

      {billed > 0 && (
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-base">How much has been paid</CardTitle>
            <CardDescription>{inr(paid)} received out of {inr(billed)} ({pct}%) · {inr(billed - paid)} still owed</CardDescription>
          </CardHeader>
          <CardContent><Progress value={pct} aria-label="Share of money received" className="h-3 bg-secondary" /></CardContent>
        </Card>
      )}

      {queue.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Who to call next</CardTitle>
            <CardDescription>Customers who have not promised anything yet.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {queue.slice(0, 3).map((i) => (
                <li key={i.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{i.customer_name}</p>
                    <p className="num text-sm text-muted-foreground">{inr(i.amount_ngn)} · {i.days_overdue} days late</p>
                  </div>
                  <Button onClick={() => onCall(i.id)} disabled={busy}><PhoneCall /> Call</Button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      <ResponsibleAIBanner />
    </div>
  );
}
