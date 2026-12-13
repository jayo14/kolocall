import { cn } from "@/lib/utils";

const STYLE: Record<string, string> = {
  PASS: "border-lime-600/40 bg-lime-100 text-lime-800",
  BLOCKED: "border-orange-300 bg-orange-100 text-orange-800",
  ESCALATED: "border-rose-300 bg-rose-100 text-rose-800",
};
const LABEL: Record<string, string> = { PASS: "POLICY PASS", BLOCKED: "POLICY BLOCKED", ESCALATED: "ESCALATED" };

export function VerdictPill({ verdict, extra }: { verdict: string; extra?: string }) {
  return (
    <span className={cn("num inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold tracking-wider", STYLE[verdict] ?? STYLE.BLOCKED)}>
      {LABEL[verdict] ?? verdict}{extra ? ` (${extra})` : ""}
    </span>
  );
}
