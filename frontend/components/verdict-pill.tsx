import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { PolicyTrace } from "@/lib/api";

/** What the rules decided about one thing the customer said, in everyday words. */
export function VerdictPill({ verdict, agreed }: { verdict: PolicyTrace["verdict"]; agreed: boolean }) {
  const [label, className] =
    verdict === "ESCALATED" ? ["Passed to you", "bg-destructive text-destructive-foreground"]
    : verdict === "BLOCKED" ? ["Not accepted: breaks your rules", "bg-secondary text-secondary-foreground"]
    : agreed ? ["Deal agreed", "bg-primary text-primary-foreground"]
    : ["Still talking", "bg-muted text-foreground"];
  return <Badge className={cn("border-transparent py-1", className)}>{label}</Badge>;
}
