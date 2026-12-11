/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useEffect, useRef, useState } from "react";
import { backendUrl } from "./api";
import { getSupabase, KOLOCALL_CHANNEL } from "./supabase";

export type RealtimeHandler = (event: string, payload: any) => void;
export type LinkState = "connecting" | "live" | "offline";

const EVENTS = [
  "call_ringing", "call_active", "call_declined", "call_ended", "call_promised", "call_escalated",
  "transcript", "policy_trace", "policy_update", "invoice_update", "payment_received",
  "workspace_reset", "audio_level", "agent_state",
];

/**
 * Subscribes to KoloCall events. Uses Supabase Realtime Broadcast when
 * NEXT_PUBLIC_SUPABASE_* is configured (PRD §6), otherwise the backend's
 * /ws/events socket, which carries the identical event stream.
 */
export function useRealtime(handler: RealtimeHandler): LinkState {
  const [link, setLink] = useState<LinkState>("connecting");
  const ref = useRef(handler);
  useEffect(() => { ref.current = handler; });

  useEffect(() => {
    let stopped = false;
    const supabase = getSupabase();

    if (supabase) {
      const channel = supabase.channel(KOLOCALL_CHANNEL);
      for (const ev of EVENTS) {
        channel.on("broadcast", { event: ev }, (m: any) => ref.current(ev, m.payload));
      }
      // Level meters are high-frequency and not mirrored to Supabase; take them from the socket too.
      channel.subscribe((status: string) => setLink(status === "SUBSCRIBED" ? "live" : "connecting"));
      const sock = openSocket((ev, p) => { if (ev === "audio_level" || ev === "agent_state") ref.current(ev, p); }, () => {}, () => stopped);
      return () => { stopped = true; supabase.removeChannel(channel); sock.close(); };
    }

    const sock = openSocket((ev, p) => ref.current(ev, p), setLink, () => stopped);
    return () => { stopped = true; sock.close(); };
  }, []);

  return link;
}

function openSocket(onEvent: RealtimeHandler, onLink: (s: LinkState) => void, isStopped: () => boolean) {
  let ws: WebSocket | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const connect = () => {
    if (isStopped()) return;
    onLink("connecting");
    ws = new WebSocket(`${backendUrl().replace(/^http/, "ws")}/ws/events`);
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
