"""Writes public/ringtone.wav, an original tune synthesised here, so no third-party licence applies.

Run from frontend/:  python3 scripts/make_ringtone.py
"""

import math
import struct
import wave

RATE = 22050
# (note frequency in Hz, start in seconds): a marimba-like phrase, played twice
PHRASE = [(659.25, 0.00), (783.99, 0.14), (987.77, 0.28), (783.99, 0.42), (880.00, 0.56), (1174.66, 0.70)]
NOTES = [(f, t + offset) for offset in (0.0, 1.1) for f, t in PHRASE]
LENGTH = 3.2  # includes the pause before the loop restarts

samples = [0.0] * int(RATE * LENGTH)
for freq, start in NOTES:
    for i in range(int(RATE * 0.5)):
        t = i / RATE
        env = min(1.0, t / 0.005) * math.exp(-t * 9)
        tone = math.sin(2 * math.pi * freq * t) + 0.3 * math.sin(2 * math.pi * freq * 4 * t) * math.exp(-t * 20)
        samples[int(start * RATE) + i] += env * tone

peak = max(abs(s) for s in samples)
with wave.open("public/ringtone.wav", "wb") as out:
    out.setnchannels(1)
    out.setsampwidth(2)
    out.setframerate(RATE)
    out.writeframes(b"".join(struct.pack("<h", int(s / peak * 0.85 * 32767)) for s in samples))
