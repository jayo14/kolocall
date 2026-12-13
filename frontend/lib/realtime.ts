/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useEffect, useRef, useState } from "react";
import { wsUrl } from "./api";

export type RealtimeHandler = (event: string, payload: any) => void;
export type LinkState = "connecting" | "live" | "offline";

/**
 * Subscribes to KoloCall events over the authenticated backend socket (/ws/events), with
 * automatic reconnect. Supabase Realtime is mirrored server-side with a PII-free projection
 * (see backend/app/redact.py); the UI deliberately does not depend on it, so a missing or
 * misconfigured Supabase project can never leave the screens silently dead.
 */
export function useRealtime(handler: RealtimeHandler, pair?: string): LinkState {
  const [link, setLink] = useState<LinkState>("connecting");
  const ref = useRef(handler);
  useEffect(() => { ref.current = handler; });

  useEffect(() => {
    if (pair === "") return; // not paired yet: nothing to subscribe to
    let stopped = false;
    const sock = openSocket((ev, p) => ref.current(ev, p), setLink, () => stopped, pair);
    return () => { stopped = true; sock.close(); };
  }, [pair]);

  return link;
}

function openSocket(onEvent: RealtimeHandler, onLink: (s: LinkState) => void, isStopped: () => boolean, pair?: string) {
  let ws: WebSocket | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const connect = () => {
    if (isStopped()) return;
    onLink("connecting");
    ws = new WebSocket(wsUrl("/ws/events", pair ? { pair } : {}));
    ws.onopen = () => onLink("live");
    ws.onmessage = (e) => {
      try { const m = JSON.parse(e.data); onEvent(m.event, m.payload); } catch {}
    };
    ws.onclose = () => { onLink("offline"); if (!isStopped()) timer = setTimeout(connect, 1500); };
    ws.onerror = () => ws?.close();
  };
  connect();
  return { close: () => { clearTimeout(timer); ws?.close(); } };
}
