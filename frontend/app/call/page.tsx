"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, Mic, MicOff, Phone, PhoneOff, Send, Wifi, WifiOff } from "lucide-react";
import { api, inr, wsUrl } from "@/lib/api";
import { useRealtime } from "@/lib/realtime";
import { createVad, speakWithBrowser } from "@/lib/voice";

type Stage = "STANDBY" | "IDLE" | "INCOMING" | "ACTIVE" | "ENDED";
interface Ring { join_token: string; call_id: string; customer_name: string; amount_ngn: number; item_description: string; business_name: string }
interface Bubble { who: "agent" | "customer"; text: string; tag?: string }

const QUICK = [
  "Omo, money never complete o, I fit drop 25,000 today then balance in 4 days",
  "I go only pay 10k total, or I no pay at all, delivery delayed",
];
const BARS = 28;

export default function CallPage() {
  const [stage, setStage] = useState<Stage>("STANDBY");
  const [ring, setRing] = useState<Ring | null>(null);
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [bars, setBars] = useState<number[]>(Array(BARS).fill(0.06));
  const [secs, setSecs] = useState(0);
  const [muted, setMuted] = useState(false);
  const [holding, setHolding] = useState(false);
  const [agentState, setAgentState] = useState<"listening" | "thinking" | "speaking">("listening");
  const [outcome, setOutcome] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [showType, setShowType] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const vadRef = useRef<ReturnType<typeof createVad> | null>(null);
  const audioEl = useRef<HTMLAudioElement | null>(null);
  const stopSpeech = useRef<(() => void) | null>(null);
  const pendingFinal = useRef<{ final: boolean; outcome: string | null } | null>(null);
  const ringRef = useRef<Ring | null>(null);
  const stageRef = useRef<Stage>("STANDBY");
  const speakingRef = useRef(false);
  const thinkingRef = useRef(false);
  const mutedRef = useRef(false);
  const lastLevelSent = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => { stageRef.current = stage; }, [stage]);
  useEffect(() => { mutedRef.current = muted; streamRef.current?.getAudioTracks().forEach((t) => (t.enabled = !muted)); }, [muted]);
  useEffect(() => { scrollRef.current?.scrollTo({ top: 1e6, behavior: "smooth" }); }, [bubbles]);

  // ---------------------------------------------------------------- ringing
  const onRing = useCallback((r: Ring) => {
    if (stageRef.current === "ACTIVE" || stageRef.current === "INCOMING") return;
    ringRef.current = r;
    setRing(r);
    setBubbles([]); setSecs(0); setOutcome(null); setNotice(null);
    setStage("INCOMING");
  }, []);

  const link = useRealtime((event, p) => {
    if (event === "call_ringing") onRing(p);
    if ((event === "call_declined" || event === "call_ended") && p.call_id === ringRef.current?.call_id && stageRef.current === "INCOMING") {
      setStage("IDLE"); setNotice("Missed call");
    }
    if (event === "workspace_reset" && stageRef.current === "INCOMING") setStage("IDLE");
  });

  // catch a ring that fired before this page connected
  useEffect(() => {
    if (stage !== "IDLE") return;
    let alive = true;
    const poll = async () => {
      try { const r = await api<Ring | null>("/calls/ringing"); if (alive && r) onRing(r); } catch {}
    };
    poll();
    const t = setInterval(poll, 2500);
    return () => { alive = false; clearInterval(t); };
  }, [stage, onRing]);

  // ringtone + vibration (audio context is unlocked by the "Go online" tap)
  useEffect(() => {
    if (stage !== "INCOMING") return;
    const ctx = ctxRef.current;
    const beep = (f: number, at: number, d: number) => {
      if (!ctx) return;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + at);
      g.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + at + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + d);
      o.connect(g); g.connect(ctx.destination); o.start(ctx.currentTime + at); o.stop(ctx.currentTime + at + d + 0.05);
    };
    const pattern = () => {
      [0, 0.22, 0.44].forEach((t) => { beep(880, t, 0.16); beep(660, t + 0.08, 0.14); });
      navigator.vibrate?.([300, 150, 300, 150, 300]);
    };
    pattern();
    const t = setInterval(pattern, 2200);
    return () => { clearInterval(t); navigator.vibrate?.(0); };
  }, [stage]);

  // ---------------------------------------------------------------- call timer
  useEffect(() => {
    if (stage !== "ACTIVE") return;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [stage]);

  // ---------------------------------------------------------------- equalizer
  const pushLevel = useCallback((v: number, who: "customer" | "agent") => {
    setBars((prev) => [...prev.slice(1), Math.max(0.06, Math.min(1, v * (0.6 + Math.random() * 0.8)))]);
    const now = performance.now();
    if (now - lastLevelSent.current > 110 && wsRef.current?.readyState === WebSocket.OPEN) {
      lastLevelSent.current = now;
      wsRef.current.send(JSON.stringify({ type: "level", v: Number(v.toFixed(2)), who }));
    }
  }, []);

  useEffect(() => {
    if (stage !== "ACTIVE" || agentState !== "speaking") return;
    const t = setInterval(() => pushLevel(0.35 + Math.random() * 0.55, "agent"), 90);
    return () => clearInterval(t);
  }, [stage, agentState, pushLevel]);

  // ---------------------------------------------------------------- teardown
  const teardown = useCallback(() => {
    vadRef.current?.stop(); vadRef.current = null;
    stopSpeech.current?.(); stopSpeech.current = null;
    if (audioEl.current) { audioEl.current.pause(); audioEl.current.src = ""; }
    streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null;
    const ws = wsRef.current; wsRef.current = null;
    if (ws && ws.readyState === WebSocket.OPEN) { try { ws.send(JSON.stringify({ type: "end" })); } catch {} }
    ws?.close();
    speakingRef.current = false; thinkingRef.current = false;
    setHolding(false); setAgentState("listening");
  }, []);

  const finish = useCallback((result: string | null) => {
    teardown();
    setOutcome(result);
    setStage("ENDED");
  }, [teardown]);

  useEffect(() => {
    if (stage !== "ENDED") return;
    const t = setTimeout(() => setStage("IDLE"), 6000);
    return () => clearTimeout(t);
  }, [stage]);

  useEffect(() => () => teardown(), [teardown]);

  // ---------------------------------------------------------------- agent speech
  const agentDone = useCallback(() => {
    speakingRef.current = false;
    setAgentState("listening");
    const p = pendingFinal.current;
    if (p?.final) { pendingFinal.current = null; setTimeout(() => finish(p.outcome), 900); }
  }, [finish]);

  const playAudio = useCallback((blob: Blob) => {
    const el = audioEl.current; if (!el) return agentDone();
    el.src = URL.createObjectURL(blob);
    el.onended = agentDone;
    el.onerror = agentDone;
    el.play().catch(agentDone);
  }, [agentDone]);

  const waitingAudioFor = useRef<string | null>(null);

  // ---------------------------------------------------------------- websocket
  const sendBlob = useCallback((b: Blob) => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    thinkingRef.current = true; setAgentState("thinking");
    wsRef.current.send(b);
  }, []);

  const sendText = useCallback((text: string) => {
    const t = text.trim();
    if (!t || wsRef.current?.readyState !== WebSocket.OPEN) return;
    thinkingRef.current = true; setAgentState("thinking");
    wsRef.current.send(JSON.stringify({ type: "text", text: t }));
  }, []);

  const accept = async () => {
    const r = ringRef.current; if (!r) return;
    navigator.vibrate?.(0);
    setStage("ACTIVE"); setSecs(0); setBubbles([]); setOutcome(null); pendingFinal.current = null;
    audioEl.current?.play().catch(() => {}); // unlock <audio> inside the tap gesture

    // microphone (optional: typed replies still work if denied)
    let analyser: AnalyserNode | null = null;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      streamRef.current = stream;
      const ctx = ctxRef.current ?? new AudioContext();
      ctxRef.current = ctx; await ctx.resume();
      const src = ctx.createMediaStreamSource(stream);
      analyser = ctx.createAnalyser(); analyser.fftSize = 1024; src.connect(analyser);
    } catch {
      setNotice("Microphone unavailable. Use “Type instead” below.");
      setShowType(true);
    }

    const ws = new WebSocket(wsUrl(`/ws/call/${r.call_id}`, { jt: r.join_token }));
    wsRef.current = ws;
    ws.onclose = () => { if (wsRef.current === ws && stageRef.current === "ACTIVE") finish(null); };
    ws.onmessage = (ev) => {
      if (typeof ev.data !== "string") { if (waitingAudioFor.current) { playAudio(ev.data as Blob); waitingAudioFor.current = null; } return; }
      const m = JSON.parse(ev.data);
      if (m.type === "customer") setBubbles((b) => [...b, { who: "customer", text: m.text }]);
      else if (m.type === "thinking") { thinkingRef.current = true; setAgentState("thinking"); }
      else if (m.type === "ignored") { thinkingRef.current = false; setAgentState("listening"); }
      else if (m.type === "stt_unavailable") {
        thinkingRef.current = false; setAgentState("listening"); setShowType(true);
        setNotice("Speech-to-text is offline. Type your reply instead.");
      } else if (m.type === "agent") {
        thinkingRef.current = false; speakingRef.current = true; setAgentState("speaking");
        setBubbles((b) => [...b, { who: "agent", text: m.text, tag: m.verdict }]);
        pendingFinal.current = { final: !!m.final, outcome: m.outcome ?? null };
        if (m.speak === "audio") waitingAudioFor.current = m.text;
        else stopSpeech.current = speakWithBrowser(m.text, agentDone);
      }
    };

    if (analyser) {
      vadRef.current = createVad({
        stream: streamRef.current!, analyser,
        paused: () => mutedRef.current || speakingRef.current || thinkingRef.current,
        onUtterance: sendBlob,
        onLevel: (v) => { if (!speakingRef.current && !mutedRef.current) pushLevel(v, "customer"); },
      });
    }
  };

  const decline = async () => {
    const r = ringRef.current;
    setStage("IDLE");
    if (r) api(`/calls/${r.call_id}/decline`, { method: "POST" }).catch(() => {});
  };

  const goOnline = async () => {
    const ctx = new AudioContext(); ctxRef.current = ctx; await ctx.resume();
    window.speechSynthesis?.getVoices();
    setStage("IDLE");
  };

  const withAudio = (n: React.ReactNode) => (<>{n}<audio ref={audioEl} className="hidden" /></>);
  const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  const firstName = ring?.customer_name ?? "Customer";

  // ================================================================ screens
  const shell = "mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 pb-8 pt-10";
  const Link = (
    <div className="absolute right-4 top-4 flex items-center gap-1.5 text-[10px] uppercase tracking-widest text-slate-500">
      {link === "live" ? <Wifi className="h-3 w-3 text-emerald-400" /> : <WifiOff className="h-3 w-3 text-amber-400" />}
      {link === "live" ? "Connected" : link === "connecting" ? "Connecting" : "Offline"}
    </div>
  );

  if (stage === "STANDBY") {
    return withAudio(
      <main className={`${shell} relative items-center justify-center text-center`}>
        {Link}
        <div className="mb-6 flex h-20 w-20 items-center justify-center rounded-3xl bg-emerald-500 text-3xl font-black text-black">K</div>
        <h1 className="text-2xl font-bold">KoloCall Receiver</h1>
        <p className="mt-2 max-w-xs text-sm text-slate-400">
          This phone plays the customer. Go online, then press <b className="text-slate-200">Call Now</b> on the dashboard.
        </p>
        <button onClick={goOnline} className="mt-8 h-14 w-full rounded-2xl bg-emerald-500 text-base font-semibold text-black active:scale-[.98]">
          Go online &amp; enable ringtone
        </button>
      </main>
    );
  }

  if (stage === "IDLE") {
    return withAudio(
      <main className={`${shell} relative items-center justify-center text-center`}>
        {Link}
        <div className="relative mb-8 flex h-28 w-28 items-center justify-center">
          <span className="absolute inset-0 animate-ping rounded-full bg-emerald-500/10" />
          <span className="absolute inset-3 rounded-full border border-emerald-500/30" />
          <Phone className="h-9 w-9 text-emerald-400" />
        </div>
        <h1 className="text-xl font-semibold">Waiting for a call…</h1>
        <p className="mt-2 text-sm text-slate-400">{notice ?? "Press Call Now on the dashboard."}</p>
      </main>
    );
  }

  if (stage === "INCOMING") {
    return withAudio(
      <main className={`${shell} relative items-center justify-between text-center`} style={{ background: "radial-gradient(circle at 50% 30%, #0f2a22, #090d16 65%)" }}>
        {Link}
        <div className="mt-10">
          <p className="text-xs uppercase tracking-[.25em] text-emerald-400">Incoming call</p>
          <h1 className="mt-3 text-4xl font-bold tracking-tight">KoloCall</h1>
          <p className="mt-1 text-slate-300">• {ring?.business_name} •</p>
        </div>
        <div className="flex flex-col items-center">
          <div className="ring-pulse flex h-32 w-32 items-center justify-center rounded-full border-2 border-emerald-500/50 bg-emerald-500/10">
            <Phone className="phone-shake h-12 w-12 text-emerald-400" />
          </div>
          <div className="glass-panel mt-8 rounded-2xl px-5 py-3 text-left">
            <div className="text-[10px] uppercase tracking-widest text-slate-400">Invoice · {firstName}</div>
            <div className="num text-xl font-bold text-emerald-400">{inr(ring?.amount_ngn)}</div>
            <div className="text-xs text-slate-400">{ring?.item_description}</div>
          </div>
        </div>
        <div className="flex w-full justify-around">
          <button onClick={decline} aria-label="Decline" className="flex flex-col items-center gap-2 text-xs text-slate-400">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-crimson-500 text-white active:scale-95"><PhoneOff className="h-7 w-7" /></span>Decline
          </button>
          <button onClick={accept} aria-label="Accept" className="flex flex-col items-center gap-2 text-xs text-slate-400">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500 text-black active:scale-95"><Phone className="h-7 w-7" /></span>Accept
          </button>
        </div>
      </main>
    );
  }

  if (stage === "ENDED") {
    const good = outcome === "PROMISED", esc = outcome === "ESCALATED";
    return withAudio(
      <main className={`${shell} items-center justify-center text-center`}>
        <div className={`mb-6 flex h-20 w-20 items-center justify-center rounded-full ${good ? "bg-emerald-500/15 text-emerald-400" : esc ? "bg-crimson-500/15 text-crimson-400" : "bg-slate-700/40 text-slate-300"}`}>
          {good ? <Phone className="h-9 w-9" /> : <PhoneOff className="h-9 w-9" />}
        </div>
        <h2 className="text-2xl font-bold">{good ? "Agreement confirmed" : esc ? "Passed to the merchant" : "Call ended"}</h2>
        <p className="mt-2 max-w-xs text-sm text-slate-400">
          {good ? "A WhatsApp payment link is on its way." : esc ? `${ring?.business_name} will review this and contact you directly.` : "Thank you for your time."}
        </p>
        <p className="num mt-6 text-sm text-slate-500">{fmt(secs)}</p>
        <button onClick={() => setStage("IDLE")} className="mt-6 h-12 w-full rounded-2xl border border-white/10 text-sm">Done</button>
      </main>
    );
  }

  // ACTIVE
  const label = agentState === "speaking" ? "KoloCall is speaking" : agentState === "thinking" ? "Thinking…" : holding ? "Recording…" : muted ? "Muted" : "Listening · speak naturally";
  return withAudio(
    <main className={`${shell} relative`}>
      {Link}
      <header className="text-center">
        <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500 text-xl font-black text-black ring-4 ring-emerald-500/20">K</div>
        <h2 className="text-lg font-semibold">KoloCall · {ring?.business_name}</h2>
        <div className="num mt-1 text-3xl font-semibold tracking-wider">{fmt(secs)}</div>
        <div className={`mt-1 text-xs ${agentState === "speaking" ? "text-emerald-400" : agentState === "thinking" ? "text-amber-400" : "text-slate-400"}`}>{label}</div>
      </header>

      <div className="my-5 flex h-20 items-center justify-center gap-[3px]" aria-hidden>
        {bars.map((h, i) => (
          <span key={i} className={`eq-bar w-[5px] rounded-full ${agentState === "speaking" ? "bg-emerald-400" : agentState === "thinking" ? "bg-amber-400" : "bg-sky-400"}`} style={{ height: `${h * 100}%` }} />
        ))}
      </div>

      <div ref={scrollRef} className="glass-panel min-h-0 flex-1 space-y-2 overflow-y-auto rounded-2xl p-3" aria-live="polite">
        {bubbles.map((b, i) => (
          <div key={i} className={`slide-in flex ${b.who === "customer" ? "justify-end" : "justify-start"}`}>
            <p className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm leading-snug ${b.who === "customer" ? "rounded-br-sm bg-sky-500/20 text-sky-50" : "rounded-bl-sm bg-emerald-500/15 text-emerald-50"}`}>{b.text}</p>
          </div>
        ))}
        {!bubbles.length && <p className="py-6 text-center text-sm text-slate-500">Connecting…</p>}
      </div>

      {notice && <p className="mt-2 text-center text-xs text-amber-400">{notice}</p>}

      {showType && (
        <div className="mt-3">
          <div className="mb-2 flex gap-2 overflow-x-auto pb-1">
            {QUICK.map((q) => (
              <button key={q} onClick={() => sendText(q)} className="shrink-0 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] text-slate-300">{q.length > 34 ? q.slice(0, 34) + "…" : q}</button>
            ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); sendText(typed); setTyped(""); }} className="flex gap-2">
            <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Type what you'd say…" className="h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-800/60 px-3 text-sm outline-none focus:ring-2 focus:ring-emerald-500" />
            <button className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500 text-black" aria-label="Send"><Send className="h-4 w-4" /></button>
          </form>
        </div>
      )}

      <div className="mt-4 grid grid-cols-4 items-center gap-3">
        <button onClick={() => setMuted((m) => !m)} aria-pressed={muted} className={`flex h-14 flex-col items-center justify-center rounded-2xl border text-[10px] ${muted ? "border-crimson-500/50 bg-crimson-500/15 text-crimson-400" : "border-white/10 bg-white/5 text-slate-300"}`}>
          {muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}Mute
        </button>
        <button
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); if (!speakingRef.current) { setHolding(true); vadRef.current?.pressToTalk(); } }}
          onPointerUp={() => { setHolding(false); vadRef.current?.releaseToTalk(); }}
          onPointerCancel={() => { setHolding(false); vadRef.current?.releaseToTalk(); }}
          className={`col-span-2 flex h-14 select-none items-center justify-center gap-2 rounded-2xl text-sm font-semibold ${holding ? "bg-amber-500 text-black" : "bg-white/10 text-slate-100"}`}
          style={{ touchAction: "none" }}
        >
          <Mic className="h-5 w-5" />{holding ? "Release to send" : "Hold to speak"}
        </button>
        <button onClick={() => setShowType((s) => !s)} aria-pressed={showType} className={`flex h-14 flex-col items-center justify-center rounded-2xl border text-[10px] ${showType ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-400" : "border-white/10 bg-white/5 text-slate-300"}`}>
          <Keyboard className="h-5 w-5" />Type
        </button>
      </div>
      <button onClick={() => finish(null)} className="mx-auto mt-4 flex h-14 w-14 items-center justify-center rounded-full bg-crimson-500 text-white active:scale-95" aria-label="End call"><PhoneOff className="h-6 w-6" /></button>
    </main>
  );
}
