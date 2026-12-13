import { cn } from "@/lib/utils";

/**
 * KoloCall mark. "Kolo" is the Yoruba word for a money box: a coin drops into a slot,
 * and the box is a speech bubble whose bars are a voice waveform. Money + conversation.
 */
export function LogoMark({ className, title = "KoloCall" }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={cn("h-9 w-9 shrink-0", className)} role="img" aria-label={title}>
      <defs>
        <linearGradient id="kc-tile" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fb923c" />
          <stop offset="1" stopColor="#ea580c" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="15" fill="url(#kc-tile)" />
      {/* coin dropping into the slot (drawn first so the box covers its lower half) */}
      <circle cx="24" cy="12.5" r="6.5" fill="#7c3aed" />
      <path d="M21 11h6M21 14h6" stroke="#ede9fe" strokeWidth="1.6" strokeLinecap="round" />
      {/* money box shaped as a speech bubble */}
      <path d="M12 19.5C12 17.6 13.6 16 15.5 16h17c1.9 0 3.5 1.6 3.5 3.5v11c0 1.9-1.6 3.5-3.5 3.5H22l-7.5 5.5V34.2C13 33.7 12 32.2 12 30.5z" fill="#fff8f0" />
      {/* voice waveform */}
      <path d="M18.5 26v3M22 23.5v8M25.5 21.5v12M29 24.5v6M32 26.5v2" stroke="#ea580c" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ className, markClassName, tone = "dark" }: { className?: string; markClassName?: string; tone?: "dark" | "light" }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark className={markClassName} />
      <span className={cn("font-display text-xl font-semibold leading-none", tone === "light" ? "text-white" : "text-ink")}>
        Kolo<span className={tone === "light" ? "text-orange-300" : "text-orange-600"}>Call</span>
      </span>
    </span>
  );
}
