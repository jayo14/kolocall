import { AlertCircle, CheckCircle2, Clock, Handshake, PhoneCall, PhoneOutgoing } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { InvoiceStatus } from "@/lib/api";

/** Plain-language status. An icon and words, so colour is never the only clue. */
export const STATUS: Record<InvoiceStatus, { label: string; icon: typeof Clock; className: string }> = {
  OVERDUE: { label: "Not paid", icon: Clock, className: "border-border bg-muted text-foreground" },
  RINGING: { label: "Calling…", icon: PhoneOutgoing, className: "border-ring/30 bg-secondary text-foreground" },
  NEGOTIATING: { label: "Talking now", icon: PhoneCall, className: "border-ring/30 bg-secondary text-foreground" },
  PROMISED: { label: "Promised", icon: Handshake, className: "border-success-foreground/30 bg-success text-success-foreground" },
  ESCALATED: { label: "Needs you", icon: AlertCircle, className: "border-transparent bg-destructive text-destructive-foreground" },
  PAID: { label: "Paid", icon: CheckCircle2, className: "border-transparent bg-primary text-primary-foreground" },
};

export function StatusBadge({ status }: { status: InvoiceStatus }) {
  const { label, icon: Icon, className } = STATUS[status];
  return (
    <Badge variant="outline" className={cn("gap-1 py-1", className)}>
      <Icon aria-hidden />
      {label}
    </Badge>
  );
}
