"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, inr, received, type Invoice } from "@/lib/api";

export function PaymentDialog({ invoice, onClose }: { invoice: Invoice | null; onClose: () => void }) {
  return (
    <Dialog open={!!invoice} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="grid-cols-1">
        {invoice && <Form key={invoice.id} invoice={invoice} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function Form({ invoice, onClose }: { invoice: Invoice; onClose: () => void }) {
  const left = invoice.amount_ngn - received(invoice);
  // first payment: suggest what they agreed to pay today
  const [amount, setAmount] = useState(String(!invoice.paid_ngn && invoice.agreed_deposit_ngn ? invoice.agreed_deposit_ngn : left));
  const rest = left - Number(amount);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api(`/invoices/${invoice.id}/mark-paid`, { method: "POST", body: JSON.stringify({ amount_ngn: Number(amount) }) });
      toast.success("Payment saved");
      onClose();
    } catch (err) { toast.error((err as Error).message); }
  };

  return (
    <form onSubmit={save} className="space-y-4">
      <DialogHeader>
        <DialogTitle>How much did {invoice.customer_name} pay?</DialogTitle>
        <DialogDescription>{inr(left)} is still owed out of {inr(invoice.amount_ngn)}.</DialogDescription>
      </DialogHeader>
      <div className="space-y-2">
        <Label htmlFor="paid-amount">Amount received (₦)</Label>
        <Input id="paid-amount" type="number" inputMode="decimal" min={1} max={left} step="any" required value={amount} onChange={(e) => setAmount(e.target.value)} />
        <p className="text-sm text-muted-foreground" aria-live="polite">{rest > 0 ? `${inr(rest)} will still be owed.` : "This clears the debt."}</p>
      </div>
      <Button type="submit" className="w-full">Save payment</Button>
    </form>
  );
}
