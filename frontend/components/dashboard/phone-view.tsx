"use client";

import { useState } from "react";
import { Check, Copy, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function PhoneView({ code, testOn, onTestPhone }: { code: string; testOn: boolean; onTestPhone: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const link = `${window.location.origin}/call?code=${code}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      toast.success("Link copied. Open it on the other phone.");
      setTimeout(() => setCopied(false), 1800);
    } catch { toast.info(link); }
  };

  return (
    <div className="mx-auto grid w-full max-w-3xl items-start gap-4 md:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Practise on this screen</CardTitle>
          <CardDescription>Pretend to be the customer. Nothing else to set up.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>Open the test phone.</li>
            <li>Tap <strong>Go online</strong> inside it.</li>
            <li>Call a customer, then tap <strong>Accept</strong>.</li>
          </ol>
          <Button onClick={onTestPhone} disabled={!code} className="w-full"><Smartphone /> {testOn ? "Show test phone" : "Open test phone"}</Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Use a real phone</CardTitle>
          <CardDescription>Open the link on the phone that will answer, or type this code there.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="num rounded-xl bg-muted py-4 text-center text-3xl font-semibold tracking-[.25em]" aria-label="Pairing code">{code || "······"}</p>
          <Button variant="outline" onClick={copy} disabled={!code} className="w-full">{copied ? <Check /> : <Copy />}{copied ? "Copied" : "Copy phone link"}</Button>
          {testOn && <p className="text-xs text-muted-foreground">Switch off the test phone first: only one phone can ring at a time.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
