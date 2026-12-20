"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Shown on /dashboard?demo=1 so a first-time judge knows the three clicks that matter. */
export function JudgeGuideBar({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div role="note" className="flex items-start gap-2 rounded-2xl border bg-primary p-3 text-sm">
      <p className="min-w-0 flex-1">
        <strong>Try it in 3 steps:</strong> 1. Tap Go online in the test phone → 2. Click Call now on Chinedu (₦45,000) → 3. Say or tap a Pidgin reply (or press Shift+D for the fail-safe).
      </p>
      <Button size="icon-sm" variant="ghost" onClick={onDismiss} aria-label="Dismiss the guide"><X /></Button>
    </div>
  );
}
