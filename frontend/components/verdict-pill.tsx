import { cn } from "@/lib/utils";

const STYLE: Record<string, string> = {
  PASS: "border-lime-600/40 bg-lime-100 text-lime-800",
  BLOCKED: "border-lime-300 bg-lime-100 text-navy-800",
  ESCALATED: "border-navy-800 bg-navy-800 text-white",
};
const LABEL: Record<string, string> = { PASS: "POLICY PASS", BLOCKED: "POLICY BLOCKED", ESCALATED: "ESCALATED" };

export function VerdictPill({ verdict, extra }: { verdict: string; extra?: string }) {
  return (
    <span className={cn("num inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold tracking-wider", STYLE[verdict] ?? STYLE.BLOCKED)}>
      {LABEL[verdict] ?? verdict}{extra ? ` (${extra})` : ""}
    </span>
  );
}
