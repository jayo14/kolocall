import { cn } from "@/lib/utils";
import type { InvoiceStatus } from "@/lib/api";

const STYLE: Record<InvoiceStatus, string> = {
  OVERDUE: "border-slate-300 bg-slate-100 text-slate-700",
  RINGING: "border-violet-300 bg-violet-100 text-violet-800 animate-pulse",
  NEGOTIATING: "border-orange-300 bg-orange-100 text-orange-800",
  PROMISED: "border-lime-600/40 bg-lime-100 text-lime-800",
  ESCALATED: "border-rose-300 bg-rose-100 text-rose-800",
  PAID: "border-lime-700/50 bg-lime-200 text-lime-900",
};

export function StatusBadge({ status }: { status: InvoiceStatus }) {
  return <span className={cn("num inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-bold tracking-wider", STYLE[status])}>{status}</span>;
}
