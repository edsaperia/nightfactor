#!/usr/bin/env python3
"""
Render the ending's voice (Ed, 2026-12-09) to public/ending/voice.m4a, offline.

Ed: "During the end, Over the looping curve, after a few seconds, a male voice (with the same filters) should say
'It is natural to feel that this is an end, in my case a loss of a principal guiding light, but what I saw during the
course of progress so amazed me that I believe it is one dawn across science of something far greater.' Spoken slowly
and with gravitas."

The voice: Kokoro-82M (hexgrad, Apache-2.0) through kokoro-onnx, as the whisper's test voice (scripts/whisper-render.py),
but spoken, not whispered, and male: "bm_george" by default, a measured British voice, Ed's pick (2026-12-09) of four
(am_onyx, the deepest, about 88 Hz on this line; bm_lewis 98; am_michael 115; bm_george 144). Slow and grave: speed 0.78, the line
rendered a phrase at a time, split at its commas (each phrase keeps its comma, so it is intoned as going on), with a
pause between phrases; Ed's text is kept exactly as written. The phone line is not baked in: the game applies the
whisper's filters live (src/audio/whisper.ts), so a real recording can replace this file one for one.

De-essed (Ed, 2026-12-09, of George: "The "s" sounds in the sample get very sharp, can you soften them a bit?"): the
phone line's +9 dB presence shelf and its saturation sharpen every "s", so before it the highs (above about 4.5 kHz)
are turned down only in the moments they outweigh the voice's own band, by up to DEESS_MAX_DB, eased in and out
(deess()); the rest of the voice is untouched.

Then levelled to the whisper's loudness (-20 dBFS RMS over the voiced parts) and AAC (.m4a), mono 24 kHz at 48 kb/s.

Usage:
  python3 scripts/ending-voice-render.py --model kokoro-v1.0.onnx --voices voices-v1.0.bin
         [--voice bm_george] [--speed 0.78] [--pause 0.55] [--out public/ending/voice.m4a] [--keep-wav FILE]
Requirements as scripts/whisper-render.py: pip install kokoro-onnx soundfile numpy; ffmpeg.
"""
import argparse
import importlib.util
import os
import sys
import tempfile

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

# The whisper's render script, for its levelling, WAV and AAC helpers (its file name has a hyphen).
_spec = importlib.util.spec_from_file_location('whisper_render', os.path.join(HERE, 'whisper-render.py'))
wr = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(wr)

# Ed's words, exactly (2026-12-09).
TEXT = ('It is natural to feel that this is an end, in my case a loss of a principal guiding light, but what I saw '
        'during the course of progress so amazed me that I believe it is one dawn across science of something far greater.')


# the de-esser: highs (from DEESS_FROM Hz, eased in from DEESS_EASE) allowed up to DEESS_MARGIN_DB below the voice's band
# (300 Hz to DEESS_FROM) in each moment, turned down by at most DEESS_MAX_DB, with attack and release (seconds)
DEESS_FROM = 4500
DEESS_EASE = 3500
DEESS_MARGIN_DB = 6.0
DEESS_MAX_DB = 14.0
DEESS_ATTACK = 0.004
DEESS_RELEASE = 0.05


def deess(x: np.ndarray, sr: int = wr.SR) -> np.ndarray:
    """Turn the highs down only where they outweigh the voice band (the s's, sh's, t's), short-time spectrum."""
    n, hop = 1024, 256
    win = np.hanning(n)
    f = np.fft.rfftfreq(n, 1 / sr)
    band = (f >= 300) & (f < DEESS_FROM)
    # how much of each bin the cut applies to: none below DEESS_EASE, all from DEESS_FROM
    share = np.clip((f - DEESS_EASE) / (DEESS_FROM - DEESS_EASE), 0, 1)
    pad = np.concatenate([np.zeros(n), x, np.zeros(n)])
    frames = 1 + (len(pad) - n) // hop
    specs, cut = [], []
    for i in range(frames):
        s = np.fft.rfft(pad[i * hop: i * hop + n] * win)
        p = np.abs(s) ** 2
        hi, mid = np.sum(p[share > 0] * share[share > 0]), np.sum(p[band]) + 1e-12
        over = 10 * np.log10(hi / mid + 1e-12) + DEESS_MARGIN_DB
        specs.append(s)
        cut.append(min(DEESS_MAX_DB, max(0.0, over)))
    # attack and release on the cut (dB), frame by frame
    dt = hop / sr
    a, r = np.exp(-dt / DEESS_ATTACK), np.exp(-dt / DEESS_RELEASE)
    g, smooth = 0.0, []
    for c in cut:
        g = a * g + (1 - a) * c if c > g else r * g + (1 - r) * c
        smooth.append(g)
    out = np.zeros(len(pad))
    norm = np.zeros(len(pad))
    for i, (s, c) in enumerate(zip(specs, smooth)):
        gain = 10 ** (-c * share / 20)
        out[i * hop: i * hop + n] += np.fft.irfft(s * gain, n) * win
        norm[i * hop: i * hop + n] += win ** 2
    out /= np.maximum(norm, 1e-3)
    return out[n: n + len(x)]


def phrases(text: str) -> list[str]:
    """The line split after each comma, each phrase keeping its comma."""
    out, cur = [], ''
    for part in text.split(','):
        cur = part.strip()
        if cur:
            out.append(cur)
    return [p + ',' for p in out[:-1]] + out[-1:]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--model', required=True)
    ap.add_argument('--voices', required=True)
    ap.add_argument('--voice', default='bm_george')
    ap.add_argument('--speed', type=float, default=0.78)
    ap.add_argument('--pause', type=float, default=0.55, help='seconds of silence after each comma')
    ap.add_argument('--out', default=os.path.join(ROOT, 'public/ending/voice.m4a'))
    ap.add_argument('--keep-wav', default='')
    a = ap.parse_args()

    from kokoro_onnx import Kokoro  # noqa: E402
    tts = Kokoro(a.model, a.voices)
    lang = 'en-gb' if a.voice.startswith('b') else 'en-us'
    gap = np.zeros(int(a.pause * wr.SR))
    parts = []
    for i, p in enumerate(phrases(TEXT)):
        samples, sr = tts.create(p, voice=a.voice, speed=a.speed, lang=lang)
        x = wr.resample(np.asarray(samples, dtype=np.float64), sr)
        # trim the TTS's own leading and trailing silence so the pauses are ours
        loud = np.flatnonzero(np.abs(x) > 0.01)
        if loud.size:
            x = x[max(0, loud[0] - int(0.03 * wr.SR)): loud[-1] + int(0.08 * wr.SR)]
        if i:
            parts.append(gap)
        parts.append(x)
    y = wr.level(deess(np.concatenate(parts)))
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        w = a.keep_wav or os.path.join(tmp, 'voice.wav')
        wr.write_wav(w, y)
        wr.to_m4a(w, a.out, '48k')
    print(f'{a.out}  {len(y) / wr.SR:.2f} s  {os.path.getsize(a.out) / 1024:.1f} KB  ({a.voice}, speed {a.speed})')


if __name__ == '__main__':
    sys.exit(main())
