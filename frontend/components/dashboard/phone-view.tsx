"use client";

import { useState } from "react";
import { Check, Copy, Smartphone } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function PhoneView({ code, testOn, onTestPhone }: { code: string; testOn: boolean; onTestPhone: () => void }) {
  const [copied, setCopied] = useState(false);
  // this screen only renders in the browser, after sign-in
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const link = `${origin}/call?code=${code}`;
  const localOnly = /\/\/(localhost|127\.0\.0\.1)/.test(origin);
  const copy = async () => {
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
          <CardDescription>Point the other phone’s camera at this square. You can also send the link or type the code.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {code && (
            <div className="mx-auto w-fit rounded-2xl border bg-card p-2">
              {/* drawn in the browser: the pairing link is never sent to a QR service */}
              <QRCodeSVG value={link} size={192} marginSize={2} fgColor="#0b1f4b" bgColor="#ffffff" title="Scan to open the phone screen" />
            </div>
          )}
          {localOnly && <p className="text-xs text-muted-foreground">This dashboard is running on your own computer, so another phone cannot open this link. It works on your published website.</p>}
          <p className="num rounded-xl bg-muted py-4 text-center text-3xl font-semibold tracking-[.25em]" aria-label="Pairing code">{code || "······"}</p>
          <Button variant="outline" onClick={copy} disabled={!code} className="w-full">{copied ? <Check /> : <Copy />}{copied ? "Copied" : "Copy phone link"}</Button>
          {testOn && <p className="text-xs text-muted-foreground">Switch off the test phone first: only one phone can ring at a time.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
