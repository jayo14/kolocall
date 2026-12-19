import { Check, ShieldCheck } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const PROMISES = [
  "No threats, no shaming, no contacting family or friends.",
  "The customer is told it is an automated call.",
  "They can say “stop” or “human” at any time.",
  "It never accepts less than your rules allow.",
];

/** The respectful-collection promise, shown on the dashboard and on the /call receiver. */
export function ResponsibleAIBanner({ compact = false }: { compact?: boolean }) {
  return (
    <Card className={cn("border-success-foreground/20 bg-success text-success-foreground", compact ? "mt-6 gap-2 py-4" : "gap-4")}>
      <CardHeader className={cn(compact && "px-4")}>
        <CardTitle className="flex items-center gap-2 text-sm">
          <ShieldCheck className="size-4" aria-hidden /> Our promise: polite calls only
        </CardTitle>
      </CardHeader>
      <CardContent className={cn(compact && "px-4")}>
        <ul className={cn("space-y-2 text-left", compact ? "text-xs" : "text-sm")}>
          {PROMISES.map((p) => (
            <li key={p} className="flex items-start gap-2">
              <Check className="mt-0.5 size-4 shrink-0" aria-hidden />
              {p}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
