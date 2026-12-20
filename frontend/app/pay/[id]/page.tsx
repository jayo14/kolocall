"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { DemoStubBadge } from "@/components/demo-stub-badge";
import { Logo } from "@/components/logo";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api, inr } from "@/lib/api";

interface Summary {
  business_name: string;
  item_description: string;
  amount_ngn: number;
  deposit_ngn: number;
  balance_ngn: number;
  due_date: string;
  paid: boolean;
  received_ngn?: number;
}

/** Where the link in the WhatsApp message lands. It shows the deal and collects nothing. */
export default function PayPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Summary>(`/pay/${encodeURIComponent(id)}`)
      .then(setData)
      .catch((e: Error) => setError(e.message));
  }, [id]);

  const rows = data
    ? [
        ["Total", inr(data.amount_ngn)],
        ...(data.received_ngn
          ? [["Received", inr(data.received_ngn)], ["Still owed", inr(data.amount_ngn - data.received_ngn)]]
          : [["Pay today", inr(data.deposit_ngn)], ...(data.balance_ngn > 0 ? [["Balance", `${inr(data.balance_ngn)} by ${data.due_date}`]] : [])]),
      ]
    : [];

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-5 py-8">
      <Logo />
      {error && <p role="alert" className="rounded-xl bg-muted p-4">{error}. Ask the business to send you a new message.</p>}
      {!data && !error && <p role="status">Loading your payment details… this can take up to a minute.</p>}
      {data && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">{data.paid ? "Marked as paid" : `Your agreement with ${data.business_name}`}</CardTitle>
            <p className="text-sm text-muted-foreground">{data.item_description}</p>
          </CardHeader>
          <CardContent className="space-y-5">
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <DemoStubBadge /> Demo payment link (simulated — no real charge)
            </p>
            <dl className="divide-y divide-line">
              {rows.map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 py-3">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="num text-right font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="rounded-xl bg-success p-4 text-sm text-success-foreground">
              {data.paid
                ? `${data.business_name} has marked this as paid. Thank you.`
                : `No money is collected on this page. Pay ${data.business_name} the way you normally do, then send them your payment receipt.`}
            </p>
          </CardContent>
        </Card>
      )}
    </main>
  );
}
