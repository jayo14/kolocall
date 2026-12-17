"use client";

import { useEffect, useRef, useState } from "react";
import { MicOff, Mic, PhoneOff, Phone, Wifi, WifiOff } from "lucide-react";

interface EmbeddedPhoneProps {
  code: string;
}

/**
 * Embedded phone receiver inside /dashboard (desktop).
 * Renders /call in an iframe only when active; unmounts cleanly so a real
 * phone and the simulator never collide on the single-socket 4009 guard.
 */
export function EmbeddedPhone({ code }: EmbeddedPhoneProps) {
  const [active, setActive] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    return () => {
      // Cleanly tear down the iframe when unmounting or switching modes
      if (iframeRef.current) {
        iframeRef.current.src = "about:blank";
        iframeRef.current.remove();
      }
    };
  }, []);

  const toggle = () => setActive((a) => !a);

  if (!active) {
    return (
      <button
        onClick={toggle}
        className="flex items-center gap-2 rounded-xl border border-line bg-white px-4 py-3 text-sm font-medium transition hover:bg-navy-50"
      >
        <Mic className="h-4 w-4 text-navy-700" /> Embedded Phone (Try here)
      </button>
    );
  }

  return (
    <section className="rounded-[2rem] border border-line bg-white p-5 shadow-lg shadow-navy-900/10">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-display text-xl font-semibold">Embedded Phone Simulator</h3>
        <button
          onClick={toggle}
          className="text-[11px] uppercase tracking-widest text-slate-600 hover:text-ink"
        >
          <PhoneOff className="h-3 w-3 shrink-0 mr-1" /> Close simulator
        </button>
      </div>
      <p className="mb-4 text-xs text-slate-600">
        Paired with code{" "}
        <span className="font-mono text-navy-700">{code}</span>. Tap Go online, then click Call now on an invoice.
      </p>
      <div className="relative aspect-video w-full rounded-xl bg-[#0b1f4b] overflow-hidden border border-navy-200">
        <iframe
          ref={iframeRef}
          src={`/call?code=${encodeURIComponent(code)}&embedded=1`}
          allow="microphone; autoplay"
          className="w-full h-full"
          title="KoloCall phone receiver"
        />
      </div>
      <p className="mt-3 text-[11px] text-slate-600">
        Only one receiver listens at a time — unmount this simulator to ring a physical phone.
      </p>
    </section>
  );
}