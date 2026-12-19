"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, type InvoiceInput } from "@/lib/api";

const EMPTY = { customer_name: "", customer_phone: "", item_description: "", amount_ngn: "", days_overdue: "0" };
const FIELDS = [
  { key: "customer_name", label: "Customer’s name", placeholder: "Chinedu Okafor", type: "text" },
  { key: "customer_phone", label: "Their phone number", placeholder: "0801 234 5678", type: "tel" },
  { key: "item_description", label: "What did they buy?", placeholder: "Logo design", type: "text" },
  { key: "amount_ngn", label: "How much do they owe? (₦)", placeholder: "45000", type: "number" },
  { key: "days_overdue", label: "How many days late?", placeholder: "0", type: "number" },
] as const;

export function AddCustomerDialog({ open, onOpenChange, onAdded }: { open: boolean; onOpenChange: (o: boolean) => void; onAdded: () => void }) {
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const body: InvoiceInput = { ...form, amount_ngn: Number(form.amount_ngn), days_overdue: Number(form.days_overdue) || 0 };
    setSaving(true);
    try {
      await api("/invoices", { method: "POST", body: JSON.stringify(body) });
      setForm(EMPTY);
      onOpenChange(false);
      toast.success("Customer added");
      onAdded();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display">Add a customer</DialogTitle>
          <DialogDescription>Someone who owes you money.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          {FIELDS.map(({ key, label, placeholder, type }) => (
            <div key={key} className="space-y-2">
              <Label htmlFor={key}>{label}</Label>
              <Input id={key} type={type} required={key !== "days_overdue"} placeholder={placeholder}
                min={type === "number" ? (key === "amount_ngn" ? 1 : 0) : undefined} inputMode={type === "number" ? "numeric" : undefined}
                value={form[key]} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} />
            </div>
          ))}
          <Button type="submit" size="lg" className="w-full" disabled={saving}>{saving ? "Saving…" : "Save customer"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
