import { cn } from "@/lib/utils";
import type { InvoiceStatus } from "@/lib/api";

const STYLE: Record<InvoiceStatus, string> = {
  OVERDUE: "border-slate-500/40 bg-slate-500/10 text-slate-300",
  RINGING: "border-sky-500/40 bg-sky-500/10 text-sky-300 animate-pulse",
  NEGOTIATING: "border-amber-500/40 bg-amber-500/15 text-amber-400",
  PROMISED: "border-emerald-500/40 bg-emerald-500/15 text-emerald-400",
  ESCALATED: "border-crimson-500/40 bg-crimson-500/15 text-crimson-400",
  PAID: "border-emerald-400/60 bg-emerald-400/20 text-emerald-300",
};

export function StatusBadge({ status }: { status: InvoiceStatus }) {
  return <span className={cn("num inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-bold tracking-wider", STYLE[status])}>{status}</span>;
}
