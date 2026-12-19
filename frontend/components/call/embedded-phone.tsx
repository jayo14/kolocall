"use client";

import { ChevronDown, Smartphone, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface EmbeddedPhoneProps {
  code: string;
  hidden: boolean;
  onHide: () => void;
  onShow: () => void;
  onClose: () => void;
}

/**
 * Practice phone floating over the dashboard. It renders /call in an iframe and
 * stays mounted while the merchant moves between sections, or is hidden, so the
 * phone never disconnects mid-call. Closing it frees the line for a real phone.
 */
export function EmbeddedPhone({ code, hidden, onHide, onShow, onClose }: EmbeddedPhoneProps) {
  return (
    <>
      {hidden && (
        <Button onClick={onShow} className="fixed right-4 bottom-24 z-40 rounded-full shadow-lg md:bottom-4">
          <Smartphone /> Show test phone
        </Button>
      )}
      <section
        aria-label="Test phone"
        className={cn(
          "fixed inset-x-2 top-2 bottom-20 z-40 flex flex-col overflow-hidden rounded-3xl border-4 border-sidebar bg-background shadow-2xl",
          "md:inset-x-auto md:top-auto md:right-4 md:bottom-4 md:h-[min(40rem,calc(100dvh-6rem))] md:w-90",
          hidden && "pointer-events-none invisible",
        )}
      >
        <header className="flex items-center gap-2 bg-sidebar py-1 pr-1 pl-4 text-sidebar-foreground">
          <Smartphone className="size-4" aria-hidden />
          <h2 className="flex-1 text-sm font-medium">Test phone</h2>
          <Button variant="ghost" size="icon-sm" onClick={onHide} aria-label="Hide test phone" className="hover:bg-sidebar-accent hover:text-white"><ChevronDown /></Button>
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Switch off test phone" className="hover:bg-sidebar-accent hover:text-white"><X /></Button>
        </header>
        <iframe src={`/call?code=${encodeURIComponent(code)}&embedded=1`} allow="microphone; autoplay" className="min-h-0 w-full flex-1" title="Test phone" />
      </section>
    </>
  );
}
