"use client";

import { ShieldCheck } from "lucide-react";

/**
 * Responsible Collections ("Anti-Loan-Shark") promise card.
 * Renders on Dashboard Overview and as a compact pill on /call.
 */
export function ResponsibleAIBanner({ compact = false }: { compact?: boolean }) {
  return (
    <section
      className={`rounded-[2rem] border border-lime-600/40 bg-lime-50 p-6 sm:p-8 shadow-[0_20px_40px_-24px_rgba(101,163,13,.6)]`}
    >
      <div className="flex items-center gap-2 mb-3">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-lime-100 text-lime-800">
          <ShieldCheck className="h-4 w-4" />
        </span>
        <h3 className={`font-display ${compact ? "text-base" : "text-xl"} font-semibold text-lime-800`}>
          Responsible Collections Promise (Anti-Loan-Shark)
        </h3>
      </div>
      {compact ? (
        <p className="text-xs text-lime-900/80 leading-snug">
          No threats or shaming • AI disclosed upfront • say “stop” or “human” anytime • max 30 turns • auto-escalate on disputes • no hallucinated discounts
        </p>
      ) : (
        <ul className="space-y-3 text-sm text-lime-900/90 leading-relaxed">
          <li className="flex items-start gap-2">
            <span className="mt-0.5 shrink-0 text-lime-600">✓</span>
            No threats, shaming, or contact scraping — enforced by an outbound safety filter before anything is spoken.
          </li>
          <li className="flex items-start gap-2">
            <span className="mt-0.5 shrink-0 text-lime-600">✓</span>
            AI disclosed upfront — say “stop” or “human” anytime to end the call and speak with the business directly.
          </li>
          <li className="flex items-start gap-2">
            <span className="mt-0.5 shrink-0 text-lime-600">✓</span>
            Hard limits: max 30 turns • auto-escalate after 3 blocked offers or 8 stalled turns.
          </li>
          <li className="flex items-start gap-2">
            <span className="mt-0.5 shrink-0 text-lime-600">✓</span>
            Zero hallucinated discounts — deterministic code validates every amount and date before the agent speaks.
          </li>
        </ul>
      )}
    </section>
  );
}