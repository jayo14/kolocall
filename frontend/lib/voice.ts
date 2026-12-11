"use client";

/** Speak text with the browser's speechSynthesis (fallback when ElevenLabs is unavailable). */
export function speakWithBrowser(text: string, onEnd: () => void): () => void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    const t = setTimeout(onEnd, Math.min(6000, 600 + text.length * 55));
    return () => clearTimeout(t);
  }
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/₦(\d[\d,]*)/g, "$1 naira"));
  const voices = synth.getVoices();
  u.voice =
    voices.find((v) => v.lang === "en-NG") ||
    voices.find((v) => v.lang.startsWith("en-GB") && /female|google|samantha/i.test(v.name)) ||
    voices.find((v) => v.lang.startsWith("en")) ||
    null;
  u.lang = u.voice?.lang || "en-NG";
  u.rate = 1.03;
  let done = false;
  const finish = () => { if (!done) { done = true; onEnd(); } };
  u.onend = finish;
  u.onerror = finish;
  // some browsers never fire onend for long utterances
  const guard = setTimeout(finish, 3000 + text.length * 80);
  synth.speak(u);
  return () => { clearTimeout(guard); synth.cancel(); finish(); };
}

export interface VadOptions {
  stream: MediaStream;
  analyser: AnalyserNode;
  /** return true to ignore the mic (agent talking, muted, push-to-talk mode) */
  paused: () => boolean;
  onUtterance: (blob: Blob) => void;
  onLevel: (v: number) => void;
}

const SPEECH_START_FRAMES = 3;
const SILENCE_MS = 1100;
const MIN_UTTERANCE_MS = 450;
const MAX_UTTERANCE_MS = 20000;

function pickMime(): string | undefined {
  for (const m of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"]) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) return m;
  }
  return undefined;
}

/**
 * Silence-detecting recorder: each utterance becomes ONE complete, decodable
 * audio blob (a fresh MediaRecorder per utterance, so Whisper gets a valid header).
 */
export function createVad(opts: VadOptions) {
  const { stream, analyser, paused, onUtterance, onLevel } = opts;
  const buf = new Float32Array(analyser.fftSize);
  const mime = pickMime();
  let noise = 0.012; // adaptive noise floor
  let loud = 0;
  let rec: MediaRecorder | null = null;
  let chunks: Blob[] = [];
  let startedAt = 0;
  let lastVoice = 0;
  let manual = false;
  let raf = 0;
  let stopped = false;

  const begin = () => {
    chunks = [];
    rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const r = rec;
    r.onstop = () => {
      const dur = performance.now() - startedAt;
      if (dur >= MIN_UTTERANCE_MS && chunks.length) onUtterance(new Blob(chunks, { type: r.mimeType || "audio/webm" }));
    };
    startedAt = performance.now();
    lastVoice = startedAt;
    r.start();
  };
  const end = () => { if (rec && rec.state !== "inactive") rec.stop(); rec = null; };

  const tick = () => {
    if (stopped) return;
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    const rms = Math.sqrt(sum / buf.length);
    const level = Math.min(1, rms * 9);
    onLevel(level);

    const now = performance.now();
    if (manual) {
      // push-to-talk owns the recorder
    } else if (paused()) {
      if (rec) end();
      loud = 0;
    } else {
      const gate = Math.max(0.035, noise * 3);
      if (rms > gate) {
        loud++;
        lastVoice = now;
        if (!rec && loud >= SPEECH_START_FRAMES) begin();
      } else {
        loud = 0;
        if (!rec) noise = noise * 0.98 + rms * 0.02;
      }
      if (rec && (now - lastVoice > SILENCE_MS || now - startedAt > MAX_UTTERANCE_MS)) end();
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  return {
    pressToTalk() { if (!rec) { manual = true; begin(); } },
    releaseToTalk() { if (manual) { manual = false; end(); } },
    stop() { stopped = true; cancelAnimationFrame(raf); manual = false; end(); },
  };
}
