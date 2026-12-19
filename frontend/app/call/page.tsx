"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, Mic, MicOff, Phone, PhoneOff, Send, Wifi, WifiOff } from "lucide-react";
import { LogoMark } from "@/components/logo";
import { api, inr, wsUrl } from "@/lib/api";
import { useRealtime } from "@/lib/realtime";
import { createVad, speakWithBrowser } from "@/lib/voice";
import { ResponsibleAIBanner } from "@/components/dashboard/responsible-ai-banner";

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
  const [pair, setPair] = useState<string | null>(null); // "" = checked, none saved
  const [codeInput, setCodeInput] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [embedded, setEmbedded] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const [lang, setLang] = useState("en");
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const vadRef = useRef<ReturnType<typeof createVad> | null>(null);
  const audioEl = useRef<HTMLAudioElement | null>(null);
  const ringEl = useRef<HTMLAudioElement | null>(null);
  const stopSpeech = useRef<(() => void) | null>(null);
  const pendingFinal = useRef<{ final: boolean; outcome: string | null } | null>(null);
  const ringRef = useRef<Ring | null>(null);
  const stageRef = useRef<Stage>("STANDBY");
  const speakingRef = useRef(false);
  const thinkingRef = useRef(false);
  const mutedRef = useRef(false);
  const lastLevelSent = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const search = new URLSearchParams(window.location.search);
    const embedded = search.get("embedded") === "1";
    // When embedded in the dashboard, always prefer ?code= over localStorage.
    setEmbedded(embedded);
    const fromUrl = search.get("code") || (embedded ? "" : localStorage.getItem("kolocall.pair") || "");
    setPair((fromUrl || "").toUpperCase());
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */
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
  }, pair ?? "");

  // catch a ring that fired before this page connected
  useEffect(() => {
    if (stage !== "IDLE" || !pair) return;
    let alive = true;
    const poll = async () => {
      try { const r = await api<Ring | null>(`/calls/ringing?pair=${encodeURIComponent(pair!)}`); if (alive && r) onRing(r); } catch {}
    };
    poll();
    const t = setInterval(poll, 2500);
    return () => { alive = false; clearInterval(t); };
  }, [stage, onRing, pair]);

  // ringtone + vibration (the <audio> element is unlocked by the "Go online" tap)
  useEffect(() => {
    if (stage !== "INCOMING") return;
    const el = ringEl.current;
    if (el) {
      el.currentTime = 0;
      el.play().catch(() => setNotice("Your browser blocked the ringtone."));
    }
    const buzz = () => navigator.vibrate?.([300, 150, 300, 150, 300]);
    buzz();
    const t = setInterval(buzz, 3200);
    return () => { el?.pause(); clearInterval(t); navigator.vibrate?.(0); };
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

  const chooseLanguage = (code: string) => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    setLang(code);
    wsRef.current.send(JSON.stringify({ type: "language", lang: code }));
  };

  const sendText = useCallback((text: string) => {
    const t = text.trim();
    if (!t || wsRef.current?.readyState !== WebSocket.OPEN) return;
    thinkingRef.current = true; setAgentState("thinking");
    wsRef.current.send(JSON.stringify({ type: "text", text: t }));
  }, []);

  const accept = async () => {
    const r = ringRef.current; if (!r) return;
    navigator.vibrate?.(0);
    setStage("ACTIVE"); setSecs(0); setLang("en"); setBubbles([]); setOutcome(null); pendingFinal.current = null;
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
        if (m.lang) setLang(m.lang);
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
    if (r) api(`/calls/${r.call_id}/decline?jt=${r.join_token}`, { method: "POST" }).catch(() => {});
  };

  const connectCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = codeInput.trim().toUpperCase();
    setCodeError(null);
    try {
      await api(`/calls/ringing?pair=${encodeURIComponent(code)}`);
      localStorage.setItem("kolocall.pair", code);
      setPair(code);
    } catch {
      setCodeError("That code was not recognised. Check it on the dashboard and try again.");
    }
  };
  const unpair = () => { localStorage.removeItem("kolocall.pair"); setPair(""); setCodeInput(""); };

  const goOnline = async () => {
    const ctx = new AudioContext(); ctxRef.current = ctx; await ctx.resume();
    window.speechSynthesis?.getVoices();
    // Play once, muted, inside this tap so browsers let the ringtone start later.
    const el = ringEl.current;
    if (el) {
      el.muted = true;
      el.play().then(() => { el.pause(); el.muted = false; }).catch(() => { el.muted = false; });
    }
    setStage("IDLE");
  };

  const withAudio = (n: React.ReactNode) => (<>{n}<audio ref={audioEl} className="hidden" /><audio ref={ringEl} src="/ringtone.wav" loop preload="auto" className="hidden" /></>);
  const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  const firstName = ring?.customer_name ?? "Customer";

  // ================================================================ screens
  const shell = embedded
    ? "flex min-h-dvh w-full flex-col px-4 pb-6 pt-2"
    : "mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 pb-8 pt-10";
  const Link = (
    <div className="absolute right-4 top-4 flex items-center gap-1.5 text-[10px] uppercase tracking-widest text-slate-600">
      {link === "live" ? <Wifi className="h-3 w-3 text-navy-700" /> : <WifiOff className="h-3 w-3 text-navy-700" />}
      {link === "live" ? "Connected" : link === "connecting" ? "Connecting" : "Offline"}
    </div>
  );

  if (stage === "STANDBY") {
    if (pair === null) return null; // reading the saved code
    if (!pair) {
      return withAudio(
        <main className={`${shell} items-center justify-center text-center`}>
          <LogoMark className="mb-6 h-20 w-20" />
          <h1 className="text-2xl font-bold">Pair this phone</h1>
          <p className="mt-2 max-w-xs text-sm text-slate-600">
            This phone plays the customer. Enter the 6-character pairing code shown on your KoloCall dashboard, or open the link from the dashboard.
          </p>
          <form onSubmit={connectCode} className="mt-8 w-full space-y-3">
            <input value={codeInput} onChange={(e) => setCodeInput(e.target.value.toUpperCase().slice(0, 6))} placeholder="ABC234" autoCapitalize="characters" autoComplete="off" aria-label="Pairing code"
              className="num h-14 w-full rounded-2xl border border-line bg-white text-center text-2xl tracking-[.4em] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-900" />
            {codeError && <p className="text-sm text-navy-800" role="alert">{codeError}</p>}
            <button disabled={codeInput.length < 6} className="h-14 w-full rounded-2xl bg-lime-400 text-base font-semibold text-ink disabled:opacity-50">Pair phone</button>
          </form>
        </main>
      );
    }
    return withAudio(
      <main className={`${shell} relative items-center justify-center text-center`}>
        {Link}
        <LogoMark className="mb-6 h-20 w-20" />
        <h1 className="text-2xl font-bold">KoloCall Receiver</h1>
        <p className="mt-2 max-w-xs text-sm text-slate-600">
          Paired with code <b className="num text-ink">{pair}</b>. Go online, then press <b className="text-ink">Call</b> on the dashboard.
        </p>
        <button onClick={goOnline} className="mt-8 h-14 w-full rounded-2xl bg-lime-400 text-base font-semibold text-ink active:scale-[.98]">
          Go online &amp; enable ringtone
        </button>
        <button onClick={unpair} className="mt-4 text-xs text-slate-600 underline">Use a different code</button>
      </main>
    );
  }

  if (stage === "IDLE") {
    return withAudio(
      <main className={`${shell} relative items-center justify-center text-center`}>
        {Link}
        <div className="relative mb-8 flex h-28 w-28 items-center justify-center rounded-full border-2 border-lime-400 bg-lime-50">
          <Phone className="h-9 w-9 text-navy-700" />
        </div>
        <h1 className="text-xl font-semibold">Waiting for a call…</h1>
        <p className="mt-2 text-sm text-slate-600">{notice ?? "Press Call on the dashboard."}</p>
        <ResponsibleAIBanner compact />
      </main>
    );
  }

  if (stage === "INCOMING") {
    return withAudio(
      <main className={`${shell} relative items-center justify-between text-center`} style={{ background: "#eef2fa" }}>
        {Link}
        <div className="mt-10">
          <p className="text-xs uppercase tracking-[.25em] text-navy-700">Incoming call</p>
          <h1 className="mt-3 text-4xl font-bold tracking-tight">KoloCall</h1>
          <p className="mt-1 text-slate-700">• {ring?.business_name} •</p>
        </div>
        <div className="flex flex-col items-center">
          <div className="flex h-32 w-32 items-center justify-center rounded-full border-2 border-lime-400 bg-lime-100">
            <Phone className="phone-shake h-12 w-12 text-navy-700" />
          </div>
          <div className="glass-panel mt-8 rounded-2xl px-5 py-3 text-left">
            <div className="text-[10px] uppercase tracking-widest text-slate-600">Invoice · {firstName}</div>
            <div className="num text-xl font-bold text-navy-700">{inr(ring?.amount_ngn)}</div>
            <div className="text-xs text-slate-600">{ring?.item_description}</div>
          </div>
        </div>
        <div className="flex w-full justify-around">
          <button onClick={decline} aria-label="Decline" className="flex flex-col items-center gap-2 text-xs text-slate-600">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-navy-800 text-white active:scale-95"><PhoneOff className="h-7 w-7" /></span>Decline
          </button>
          <button onClick={accept} aria-label="Accept" className="flex flex-col items-center gap-2 text-xs text-slate-600">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-lime-400 text-ink active:scale-95"><Phone className="h-7 w-7" /></span>Accept
          </button>
        </div>
      </main>
    );
  }

  if (stage === "ENDED") {
    const good = outcome === "PROMISED", esc = outcome === "ESCALATED";
    return withAudio(
      <main className={`${shell} items-center justify-center text-center`}>
        <div className={`mb-6 flex h-20 w-20 items-center justify-center rounded-full ${good ? "bg-lime-100 text-lime-800" : esc ? "bg-navy-800 text-white" : "bg-slate-200 text-slate-700"}`}>
          {good ? <Phone className="h-9 w-9" /> : <PhoneOff className="h-9 w-9" />}
        </div>
        <h2 className="text-2xl font-bold">{good ? "Agreement confirmed" : esc ? "Passed to the merchant" : "Call ended"}</h2>
        <p className="mt-2 max-w-xs text-sm text-slate-600">
          {good ? "A WhatsApp payment link is on its way." : esc ? `${ring?.business_name} will review this and contact you directly.` : "Thank you for your time."}
        </p>
        <p className="num mt-6 text-sm text-slate-600">{fmt(secs)}</p>
        <button onClick={() => setStage("IDLE")} className="mt-6 h-12 w-full rounded-2xl border border-line text-sm">Done</button>
        <ResponsibleAIBanner compact />
      </main>
    );
  }

  // ACTIVE
  const label = agentState === "speaking" ? "KoloCall is speaking" : agentState === "thinking" ? "Thinking…" : holding ? "Recording…" : muted ? "Muted" : "Listening · speak naturally";
  return withAudio(
    <main className={`${shell} relative h-dvh`}>
      {Link}
      <header className="text-center [@media(max-height:700px)]:mb-2 [@media(max-height:700px)]:pt-4">
        <LogoMark className="mx-auto mb-3 h-16 w-16 [@media(max-height:700px)]:hidden" />
        <h2 className="text-lg font-semibold">KoloCall · {ring?.business_name}</h2>
        <div className="num mt-1 text-3xl font-semibold tracking-wider">{fmt(secs)}</div>
        <div className={`mt-1 text-xs ${agentState === "speaking" ? "text-navy-700" : agentState === "thinking" ? "text-navy-700" : "text-slate-600"}`}>{label}</div>
      </header>

      <div className="my-5 flex h-20 [@media(max-height:700px)]:hidden shrink-0 items-center justify-center gap-[3px]" aria-hidden>
        {bars.map((h, i) => (
          <span key={i} className={`eq-bar w-[5px] rounded-full ${agentState === "speaking" ? "bg-lime-400" : agentState === "thinking" ? "bg-lime-400" : "bg-navy-500"}`} style={{ height: `${h * 100}%` }} />
        ))}
      </div>

      <div className="mb-2 flex justify-center gap-1.5" role="group" aria-label="Language">
        {[["en", "English / Pidgin"], ["yo", "Yorùbá"], ["ha", "Hausa"], ["ig", "Igbo"]].map(([code, label]) => (
          <button key={code} type="button" onClick={() => chooseLanguage(code)} aria-pressed={lang === code}
            className={`min-h-9 rounded-full border px-3 text-xs font-medium ${lang === code ? "border-navy-900 bg-navy-900 text-white" : "border-line bg-white text-navy-900"}`}>
            {label}
          </button>
        ))}
      </div>

      <div ref={scrollRef} className="glass-panel min-h-0 flex-1 space-y-2 overflow-y-auto rounded-2xl p-3" aria-live="polite">
        {bubbles.map((b, i) => (
          <div key={i} className={`slide-in flex ${b.who === "customer" ? "justify-end" : "justify-start"}`}>
            <p className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm leading-snug ${b.who === "customer" ? "rounded-br-sm bg-navy-100 text-navy-900" : "rounded-bl-sm bg-lime-100 text-navy-900"}`}>{b.text}</p>
          </div>
        ))}
        {!bubbles.length && <p className="py-6 text-center text-sm text-slate-600">Connecting…</p>}
      </div>

      {notice && <p className="mt-2 text-center text-xs text-navy-700">{notice}</p>}

      {showType && (
        <div className="mt-3">
          <div className="mb-2 flex gap-2 overflow-x-auto pb-1">
            {QUICK.map((q) => (
              <button key={q} onClick={() => sendText(q)} className="shrink-0 rounded-full border border-line bg-white px-3 py-1.5 text-[11px] text-slate-700">{q.length > 34 ? q.slice(0, 34) + "…" : q}</button>
            ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); sendText(typed); setTyped(""); }} className="flex gap-2">
            <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Type what you'd say…" className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-white px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-900" />
            <button className="flex h-11 w-11 items-center justify-center rounded-xl bg-lime-400 text-ink" aria-label="Send"><Send className="h-4 w-4" /></button>
          </form>
        </div>
      )}

      <div className="mt-4 grid grid-cols-4 items-center gap-3">
        <button onClick={() => setMuted((m) => !m)} aria-pressed={muted} className={`flex h-14 flex-col items-center justify-center rounded-2xl border text-[10px] ${muted ? "border-navy-800/50 bg-navy-800 text-white" : "border-line bg-white text-slate-700"}`}>
          {muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}Mute
        </button>
        <button
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); if (!speakingRef.current) { setHolding(true); vadRef.current?.pressToTalk(); } }}
          onPointerUp={() => { setHolding(false); vadRef.current?.releaseToTalk(); }}
          onPointerCancel={() => { setHolding(false); vadRef.current?.releaseToTalk(); }}
          className={`col-span-2 flex h-14 select-none items-center justify-center gap-2 rounded-2xl text-sm font-semibold ${holding ? "bg-lime-400 text-ink" : "bg-lime-100 text-ink"}`}
          style={{ touchAction: "none" }}
        >
          <Mic className="h-5 w-5" />{holding ? "Release to send" : "Hold to speak"}
        </button>
        <button onClick={() => setShowType((s) => !s)} aria-pressed={showType} className={`flex h-14 flex-col items-center justify-center rounded-2xl border text-[10px] ${showType ? "border-lime-400/60 bg-lime-100 text-navy-800" : "border-line bg-white text-slate-700"}`}>
          <Keyboard className="h-5 w-5" />Type
        </button>
      </div>
      <button onClick={() => finish(null)} className="mx-auto mt-4 flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-navy-800 text-white active:scale-95" aria-label="End call"><PhoneOff className="h-6 w-6" /></button>
      <span className="mt-1 text-center text-xs text-slate-600" aria-hidden>End call</span>
    </main>
  );
}
