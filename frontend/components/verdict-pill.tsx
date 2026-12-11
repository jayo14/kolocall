import { cn } from "@/lib/utils";

const STYLE: Record<string, string> = {
  PASS: "border-emerald-500/40 bg-emerald-500/15 text-emerald-400",
  BLOCKED: "border-amber-500/40 bg-amber-500/15 text-amber-400",
  ESCALATED: "border-crimson-500/40 bg-crimson-500/15 text-crimson-400",
};
const LABEL: Record<string, string> = { PASS: "POLICY PASS", BLOCKED: "POLICY BLOCKED", ESCALATED: "ESCALATED" };

export function VerdictPill({ verdict, extra }: { verdict: string; extra?: string }) {
  return (
    <span className={cn("num inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold tracking-wider", STYLE[verdict] ?? STYLE.BLOCKED)}>
      {LABEL[verdict] ?? verdict}{extra ? ` (${extra})` : ""}
    </span>
  );
}
