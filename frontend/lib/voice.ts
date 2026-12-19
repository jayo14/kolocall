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

const SPEECH_START_FRAMES = 2;
const SILENCE_MS = 1100;
const MIN_UTTERANCE_MS = 350;
const PRE_ROLL_MS = 500;
const WAV_RATE = 16000; // what the transcriber works at
const MAX_UTTERANCE_MS = 20000;

/** 16-bit mono WAV, downsampled to keep uploads small. */
function toWav(chunks: Float32Array[], rate: number): Blob {
  const all = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.length; }
  const step = rate / WAV_RATE;
  const n = Math.floor(all.length / step);
  const view = new DataView(new ArrayBuffer(44 + n * 2));
  const tag = (o: number, s: string) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
  tag(0, "RIFF"); view.setUint32(4, 36 + n * 2, true); tag(8, "WAVE"); tag(12, "fmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, WAV_RATE, true); view.setUint32(28, WAV_RATE * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); tag(36, "data"); view.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const from = Math.floor(i * step), to = Math.max(from + 1, Math.floor((i + 1) * step));
    let sum = 0;
    for (let j = from; j < to; j++) sum += all[j];
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sum / (to - from))) * 0x7fff, true);
  }
  return new Blob([view], { type: "audio/wav" });
}

/**
 * Silence-detecting recorder: each utterance becomes one WAV blob. It keeps the last half
 * second of sound, so the first word is not cut off while speech is still being detected.
 */
export function createVad(opts: VadOptions) {
  const { analyser, paused, onUtterance, onLevel } = opts;
  const ctx = analyser.context as AudioContext;
  const buf = new Float32Array(analyser.fftSize);
  let noise = 0.008; // adaptive noise floor
  let loud = 0;
  let ring: Float32Array[] = [];
  let take: Float32Array[] | null = null;
  let startedAt = 0;
  let lastVoice = 0;
  let manual = false;
  let raf = 0;
  let stopped = false;

  const tap = ctx.createScriptProcessor(2048, 1, 1);
  const keep = Math.ceil((PRE_ROLL_MS / 1000) * ctx.sampleRate / 2048);
  tap.onaudioprocess = (e) => {
    const chunk = new Float32Array(e.inputBuffer.getChannelData(0));
    if (take) take.push(chunk);
    else if (manual || !paused()) ring = [...ring, chunk].slice(-keep);
    else ring = []; // never carry the agent's own voice into the next utterance
  };
  analyser.connect(tap);
  tap.connect(ctx.destination); // it only runs when connected; its output stays silent

  const begin = () => {
    take = ring;
    ring = [];
    startedAt = performance.now();
    lastVoice = startedAt;
  };
  const end = () => {
    const chunks = take;
    take = null;
    if (chunks?.length && performance.now() - startedAt >= MIN_UTTERANCE_MS) onUtterance(toWav(chunks, ctx.sampleRate));
  };

  const tick = () => {
    if (stopped) return;
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    const rms = Math.sqrt(sum / buf.length);
    onLevel(Math.min(1, rms * 9));

    const now = performance.now();
    if (manual) {
      // push-to-talk owns the recorder
    } else if (paused()) {
      if (take) end();
      loud = 0;
    } else {
      const gate = Math.max(0.02, noise * 2.5);
      if (rms > gate) {
        loud++;
        lastVoice = now;
        if (!take && loud >= SPEECH_START_FRAMES) begin();
      } else {
        loud = 0;
        if (!take) noise = noise * 0.98 + rms * 0.02;
      }
      if (take && (now - lastVoice > SILENCE_MS || now - startedAt > MAX_UTTERANCE_MS)) end();
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  return {
    pressToTalk() { if (!take) { manual = true; begin(); } },
    releaseToTalk() { if (manual) { manual = false; end(); } },
    stop() { stopped = true; cancelAnimationFrame(raf); manual = false; take = null; tap.disconnect(); },
  };
}
