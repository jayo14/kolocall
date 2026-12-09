"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Copy, Send, Phone, CheckCircle2, X } from "lucide-react";

interface WhatsAppSettlementCardProps {
  customerName: string;
  amountNgN: number;
  depositNgN: number;
  dueDate: string;
  paymentLink: string;
  onClose: () => void;
}

export function WhatsAppSettlementCard({ customerName, amountNgN, depositNgN, dueDate, paymentLink, onClose }: WhatsAppSettlementCardProps) {
  const [copied, setCopied] = useState(false);

  const message = `Hello ${customerName}, thank you for speaking with KoloCall. 

Payment commitment confirmed:
• Invoice amount: ₦${amountNgN.toLocaleString()}
• Deposit to pay now: ₦${depositNgN.toLocaleString()}
• Balance due by: ${dueDate}

Pay here: ${paymentLink}

Once paid, reply with your teller number or transfer reference. Thank you!`;

  const handleCopy = () => {
    navigator.clipboard.writeText(message);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleOpenWhatsApp = () => {
    const encoded = encodeURIComponent(message);
    const phone = "234"; // placeholder - merchant's WhatsApp number
    window.open(`https://wa.me/${phone}?text=${encoded}`, "_blank");
  };

  return (
    <Card className="border-emerald-500/30 bg-emerald-500/5 shadow-[0_0_30px_rgba(16,185,129,0.15)]">
      <CardHeader className="flex flex-row items-center justify-between pb-3">
        <CardTitle className="text-sm font-bold text-emerald-400 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> Settlement Ready
        </CardTitle>
        <Button variant="ghost" size="sm" onClick={onClose}>
          <X className="w-4 h-4" />
        </Button>
      </CardHeader>
      <CardContent className="p-4 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs text-emerald-400 uppercase tracking-wider mb-1">Customer</div>
            <div className="font-semibold text-slate-100">{customerName}</div>
          </div>
          <BadgeVariant className="bg-emerald-500/20 text-emerald-400 border-emerald-500/30">PROMISED</BadgeVariant>
        </div>
        <div className="grid grid-cols-2 gap-4 text-xs">
          <div className="p-3 rounded-lg border border-white/10 bg-slate-800/50">
            <div className="text-slate-400 text-[10px] uppercase mb-1">Invoice Amount</div>
            <div className="font-mono font-bold text-emerald-400">₦{amountNgN.toLocaleString()}</div>
          </div>
          <div className="p-3 rounded-lg border border-white/10 bg-slate-800/50">
            <div className="text-slate-400 text-[10px] uppercase mb-1">Deposit Now</div>
            <div className="font-mono font-bold text-emerald-400">₦{depositNgN.toLocaleString()}</div>
          </div>
        </div>
        <div className="p-3 rounded-lg border border-white/10 bg-slate-800/50">
          <div className="text-slate-400 text-[10px] uppercase mb-1">Balance Due By</div>
          <div className="font-mono font-bold text-slate-100">{dueDate}</div>
        </div>
        <div className="bg-slate-900/50 rounded-lg p-3 border border-white/10">
          <div className="text-slate-400 text-[10px] uppercase mb-2">WhatsApp Message</div>
          <div className="relative">
            <textarea
              readOnly
              value={message}
              className="w-full h-24 text-xs text-slate-300 bg-transparent font-mono leading-relaxed resize-none pb-8"
            />
            <div className="absolute bottom-1.5 right-2 text-[10px] text-slate-500">
              Tap to copy message
            </div>
          </div>
        </div>
        <div className="flex gap-3">
          <Button variant="outline" size="sm" onClick={handleCopy} className="flex-1">
            {copied ? <CheckCircle2 className="w-4 h-4 mr-2" /> : <Copy className="w-4 h-4 mr-2" />} {copied ? "Copied!" : "Copy Message"}
          </Button>
          <Button size="sm" onClick={handleOpenWhatsApp} className="flex-1 bg-emerald-500 text-black hover:bg-emerald-400">
            <Send className="w-4 h-4 mr-2" /> Open WhatsApp
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function BadgeVariant({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${className}`}>
      {children}
    </span>
  );
}