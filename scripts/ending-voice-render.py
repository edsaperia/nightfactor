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
    y = wr.level(np.concatenate(parts))
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        w = a.keep_wav or os.path.join(tmp, 'voice.wav')
        wr.write_wav(w, y)
        wr.to_m4a(w, a.out, '48k')
    print(f'{a.out}  {len(y) / wr.SR:.2f} s  {os.path.getsize(a.out) / 1024:.1f} KB  ({a.voice}, speed {a.speed})')


if __name__ == '__main__':
    sys.exit(main())
