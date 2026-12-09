"use strict";

import { useEffect, useState, useRef, useCallback } from "react";
import { Phone, X, Mic, MicOff } from "lucide-react";

type CallState = "INCOMING" | "ACTIVE" | "ENDED";

export default function CallPage() {
  const [callState, setCallState] = useState<CallState>("INCOMING");
  const [call, setCall] = useState<any>(null);
  const [callTimer, setCallTimer] = useState(0);
  const [transcript, setTranscript] = useState<string[]>([]);
  const [waveform, setWaveform] = useState<number[]>(Array(20).fill(0));
  const [isMuted, setIsMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const timerRef = useRef<number | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const callId = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("call_id") : null;

  useEffect(() => {
    const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new AudioContext();
    const playBeep = (freq: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + duration);
    };
    const ringInterval = setInterval(() => {
      if (callState === "INCOMING") {
        playBeep(440, 0.3);
        setTimeout(() => playBeep(554, 0.3), 400);
      }
    }, 1600);
    return () => clearInterval(ringInterval);
  }, [callState]);

  const connectWebSocket = useCallback(() => {
    if (!callId) return;
    const backendWs = (process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8000").replace("http", "ws");
    const ws = new WebSocket(`${backendWs}/ws/call/${callId}`);
    wsRef.current = ws;
    ws.onopen = () => { startAudioStream(); };
    ws.onmessage = (event) => {
      if (event.data instanceof Blob) {
        const url = URL.createObjectURL(event.data);
        if (ttsAudioRef.current) ttsAudioRef.current.src = url;
        ttsAudioRef.current?.play();
        return;
      }
      try {
        const msg = JSON.parse(event.data as string);
        if (msg.transcript_customer || msg.reply_text) {
          setTranscript((prev) => [...prev, msg.transcript_customer || msg.reply_text || ""]);
        }
      } catch {}
    };
    ws.onclose = () => { wsRef.current = null; };
  }, [callId]);

  const startAudioStream = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioContext();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analyserRef.current = analyser;
      const mediaRecorder = new MediaRecorder(stream, { mimeType: "audio/webm" });
      mediaRecorderRef.current = mediaRecorder;
      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0 && wsRef.current?.readyState === WebSocket.OPEN) {
          const reader = new FileReader();
          reader.onloadend = () => { wsRef.current?.send(new Uint8Array(reader.result as ArrayBuffer)); };
          reader.readAsArrayBuffer(e.data);
        }
      };
      mediaRecorder.start(200);
      animateWaveform();
    } catch (err) {
      setError("Microphone access denied. Enable mic.");
    }
  }, []);

  const animateWaveform = () => {
    if (!analyserRef.current) return;
    const dataArray = new Uint8Array(analyserRef.current.frequencyBinCount);
    const draw = () => {
      if (callState !== "ACTIVE" || !analyserRef.current) return;
      const bars = 20;
      const values: number[] = [];
      for (let i = 0; i < bars; i++) values.push(dataArray[i] / 255);
      setWaveform(values);
      requestAnimationFrame(draw);
    };
    draw();
  };

  const acceptCall = async () => {
    setCallState("ACTIVE");
    setCall({ customer_name: "Chinedu", amount_ngn: 45000, item_description: "Logo design" });
    await connectWebSocket();
    timerRef.current = window.setInterval(() => setCallTimer((t) => t + 1), 1000);
  };

  const declineCall = () => { setCallState("ENDED"); };

  const endCall = () => {
    setCallState("ENDED");
    mediaRecorderRef.current?.stop();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    wsRef.current?.close();
    timerRef.current && clearInterval(timerRef.current);
  };

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60).toString().padStart(2, "0");
    const sec = (s % 60).toString().padStart(2, "0");
    return `${m}:${sec}`;
  };

  if (callState === "ENDED") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <div className="w-16 h-16 rounded-full bg-crimson-500/20 flex items-center justify-center text-4xl mb-6">
            <X />
          </div>
          <h2 className="text-2xl font-bold text-foreground">Call Ended</h2>
          <p className="text-slate-400 mt-2">Thank you for using KoloCall.</p>
          <button
            onClick={() => window.location.replace("/dashboard")}
            className="mt-6 px-6 py-2 bg-emerald-500 text-black rounded-xl font-semibold hover:bg-emerald-600"
          >
            Back to Dashboard
          </button>
        </div>
      </div>
    );
  }
  // Incoming Call Screen
  if (callState === "INCOMING") {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6">
        <div className="w-24 h-24 rounded-full border-4 border-emerald-500/30 flex items-center justify-center mb-8 relative ring-pulse">
          <span className="text-6xl">📞</span>
        </div>
        <h1 className="text-3xl font-bold mb-2">KoloCall</h1>
        <p className="text-emerald-400 text-sm mb-1">Okapi Creative Studio</p>
        <p className="text-slate-400 text-sm mb-8">Incoming Call</p>
        <div className="bg-slate-800/50 px-6 py-3 rounded-2xl border border-white/10 inline-block mb-10">
          <span className="text-xs text-slate-400 mr-2">₦45,000 • Invoice</span>
          <span className="text-sm font-bold">Chinedu</span>
        </div>
        <div className="flex gap-4">
          <button
            onClick={declineCall}
            className="w-16 h-16 rounded-full bg-crimson-500 flex items-center justify-center text-white shadow-lg hover:bg-crimson-600 transition-colors"
          >
            <X className="w-8 h-8" />
          </button>
          <button
            onClick={acceptCall}
            className="w-16 h-16 rounded-full bg-emerald-500 flex items-center justify-center text-black shadow-lg hover:bg-emerald-400 transition-colors"
          >
            <Phone className="w-8 h-8" />
          </button>
        </div>
      </div>
    );
  }

  // Active Call Screen
  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col p-4">
      <div className="flex-1 flex items-center justify-center">
        <div className="w-full max-w-md">
          <div className="text-center mb-8">
            <div className="w-16 h-16 rounded-full bg-slate-700 flex items-center justify-center text-4xl mb-4">
              C
            </div>
            <h2 className="text-2xl font-bold">{call?.customer_name || "Customer"}</h2>
            <p className="text-slate-400 text-sm">{call?.item_description}</p>
            <p className="text-emerald-400 font-mono text-sm mt-1">₦{call?.amount_ngn?.toLocaleString()}</p>
          </div>

          <div className="text-center mb-6">
            <span className="text-3xl font-bold font-jetbrains-mono">{formatTime(callTimer)}</span>
          </div>

          <div className="flex items-end justify-center h-32 gap-1 mb-8">
            {waveform.map((h, i) => (
              <div
                key={i}
                className="w-2 bg-emerald-500 rounded-t-sm"
                style={{ height: `${Math.max(15, h * 100)}%` }}
              />
            ))}
          </div>

          <div className="bg-slate-800/40 rounded-2xl p-4 border border-white/10 mb-6 min-h-[120px]">
            {transcript.length > 0 ? (
              transcript.map((t, i) => (
                <div key={i} className="mb-2 text-sm">
                  <span className="text-emerald-400 text-[10px] font-bold uppercase">Customer</span>
                  <p className="text-slate-200 mt-1">{t}</p>
                </div>
              ))
            ) : (
              <p className="text-slate-500 text-sm italic">Waiting for customer to speak…</p>
            )}
          </div>

          <div className="flex items-center justify-center gap-4">
            <button
              onClick={() => setIsMuted(!isMuted)}
              className={`w-14 h-14 rounded-full flex items-center justify-center transition-all ${
                isMuted ? "bg-crimson-500 text-white" : "bg-slate-700 text-slate-300 hover:bg-slate-600"
              }`}
            >
              {isMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
            </button>
            <button
              onClick={endCall}
              className="w-14 h-14 rounded-full bg-crimson-500 flex items-center justify-center text-white shadow-lg hover:bg-crimson-600 transition-colors"
            >
              <Phone className="w-6 h-6" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}