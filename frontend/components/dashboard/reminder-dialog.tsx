"use client";

import { useEffect, useState } from "react";
import { MessageCircle, MessageSquareText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MessageBubble, openSms, openWhatsApp } from "@/components/whatsapp-message";
import { api } from "@/lib/api";

interface Reminder { customer_name: string; customer_phone: string; message: string; sms?: string }

export function ReminderDialog({ invoiceId, onClose, onSent }: { invoiceId: string | null; onClose: () => void; onSent?: (channel: "whatsapp" | "sms") => void }) {
  const [data, setData] = useState<(Reminder & { id: string }) | null>(null);
  const [day, setDay] = useState("");
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });

  useEffect(() => {
    if (!invoiceId) return;
    api<Reminder>(`/invoices/${invoiceId}/reminder`)
      .then((r) => { setData({ ...r, id: invoiceId }); setDay(""); })
      .catch((e: Error) => { toast.error(e.message); onClose(); });
  }, [invoiceId, onClose]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api(`/invoices/${invoiceId}/promise-date`, { method: "POST", body: JSON.stringify({ date: day }) });
      toast.success("New date saved");
      onClose();
    } catch (err) { toast.error((err as Error).message); }
  };
  const ready = data && data.id === invoiceId;
  const sms = data?.sms ?? "";

  return (
    <Dialog open={!!invoiceId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] grid-cols-1 overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{ready ? `Remind ${data.customer_name}` : "Reminder"}</DialogTitle>
          <DialogDescription>Read it, then send it from your own WhatsApp.</DialogDescription>
        </DialogHeader>
        {!ready ? <p role="status">Writing the message…</p> : (
          <>
            <MessageBubble text={data.message} />
            <Button onClick={() => { openWhatsApp(data.customer_phone, data.message); onSent?.("whatsapp"); }}><MessageCircle /> Send on WhatsApp</Button>
            {data.sms && (
            <div className="space-y-2 rounded-xl border p-3">
              <p className="text-sm font-medium">No smartphone? Send as SMS</p>
              <p className="rounded-lg bg-muted p-2 text-sm break-words" data-testid="sms-preview">{sms}</p>
              <div className="flex items-center justify-between gap-2">
                <span className="num text-xs text-muted-foreground">{sms.length}/160 characters · plain text</span>
                <Button variant="outline" onClick={() => { openSms(data.customer_phone, sms); onSent?.("sms"); }}><MessageSquareText /> Send as SMS</Button>
              </div>
            </div>
            )}
            <form onSubmit={save} className="space-y-2 border-t pt-4">
              <Label htmlFor="new-date">Did they give you a new date?</Label>
              <div className="flex gap-2">
                <Input id="new-date" type="date" min={today} value={day} onChange={(e) => setDay(e.target.value)} required />
                <Button type="submit" variant="outline">Save</Button>
              </div>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
