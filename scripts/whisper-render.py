#!/usr/bin/env python3
"""
Render the whisper's lines (src/audio/reading/lines.json) to public/whisper/<id>.m4a, offline.

The test voice (Ed, question 510: an open-source voice for testing, a real recording later):
  Kokoro-82M (hexgrad), Apache-2.0, model and voices both, run through kokoro-onnx (MIT),
  British female voice "bf_emma" by default. Kokoro's own text front end (misaki/espeak-ng) only turns
  the words into phonemes; the voice is Kokoro's neural voice, not espeak's.

Then each line is made a whisper:
  1. spoken slowly, measured and low (Ed, 2026-12-08: "slow and measured, sultry"): Kokoro's speed 0.78, slowed
     10% more by the whisper itself (no pitch, so no chipmunk), its formants lowered 6% for a deeper, closer voice;
     "..." in a line is a pause; a line marked "slow" (Ed, 2026-12-09: "The Riemann. Hypothesis. Holds.") is said word by
     word: each sentence rendered on its own, SLOW_PAUSE seconds of silence at each full stop (Kokoro alone runs them
     together); words the TTS gets wrong said as SAY gives them (Riemann is already "REE-mun"), then
  2. whispered by resynthesis: a short-time spectrum every 5 ms; its smooth envelope (cepstrally liftered, so the
     harmonics of the voiced pitch are gone, only the formants are left) shapes fresh white noise; overlap-add.
     A whisper has no voiced pitch at all, only breath through the shapes of the mouth, and so has this.
  3. soft and close: the lows below about 250 Hz rolled away (no chest), a little breath lift around 3 to 6 kHz,
     dry (no room), levelled to one loudness, with a short fade at each end.
  4. AAC (.m4a), mono 24 kHz at 40 kb/s: Safari on iPhone and Chrome both decode it with decodeAudioData.

Usage:
  python3 scripts/whisper-render.py --model kokoro-v1.0.onnx --voices voices-v1.0.bin [--voice bf_emma]
         [--only l001,l002] [--out public/whisper] [--keep-wav DIR]
  python3 scripts/whisper-render.py --whisper-only in.wav out.m4a   (whisper an existing recording, e.g. to try one)

Model files: https://github.com/thewh1teagle/kokoro-onnx/releases (model-files-v1.0), mirrors of
https://huggingface.co/hexgrad/Kokoro-82M. Requirements: pip install kokoro-onnx soundfile numpy; ffmpeg.

A real recording needs none of this: put its file at public/whisper/<id>.m4a (docs/DEVELOPING.md).
"""
import argparse
import re
import json
import os
import subprocess
import sys
import tempfile
import wave

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SR = 24000


# How the TTS should say words its front end gets wrong (checked word by word with the tokenizer's phonemes,
# Kokoro's en-gb). Riemann needs nothing: it already says "REE-mun", /ɹˈiːmən/, stressed on the first syllable,
# as Ed asked (2026-12-08); a respelling such as "Reemun" moved the stress to the end.
SAY = [
    (re.compile(r"\bxi\b"), 'zai'),          # otherwise read as the Roman numeral eleven
    (re.compile(r"\bn-th\b"), 'enth'),       # otherwise "en tee aitch"
    (re.compile(r"Alpöge"), 'Alpurgay'),      # AL-puh-gay, not "alperj"
    # the variable a ("ay"), not the article ("uh"): before punctuation or maths words, or after "phi"
    (re.compile(r"\ba\b(?=\s*(?:[,.;]|up to|minus|equal|over|to the|B\b|n of|h\b|k\b|onto|for the fibre|which|and h|times))|(?<=phi )a\b"), 'eh'),
]


# the silence at each full stop in a line marked "slow", seconds (before the whisper's own 10% stretch)
SLOW_PAUSE = 0.6


def say(text: str) -> str:
    for pattern, sound in SAY:
        text = pattern.sub(sound, text)
    return text


def stft_whisper(x: np.ndarray, sr: int = SR, stretch: float = 1.10, lifter_ms: float = 1.6, seed: int = 0, formant: float = 0.94) -> np.ndarray:
    """Whisper `x`: noise shaped by the voice's spectral envelope (no pitch), `stretch` times as long, its formants
    moved by `formant` (below 1: lower, a deeper and more intimate voice)."""
    n = 1024
    hop_a = n // 8
    hop_s = int(round(hop_a * stretch))
    win = np.hanning(n).astype(np.float64)
    pad = np.concatenate([np.zeros(n), x.astype(np.float64), np.zeros(n)])
    frames = 1 + (len(pad) - n) // hop_a
    out = np.zeros(frames * hop_s + n)
    norm = np.zeros_like(out)
    rng = np.random.default_rng(seed)
    keep = max(8, int(sr * lifter_ms / 1000))
    freqs = np.fft.rfftfreq(n, 1 / sr)
    # soft and close: no chest below ~250 Hz, a little breath lift around 3 to 6 kHz
    hp = 1 / np.sqrt(1 + (250 / np.maximum(freqs, 1)) ** 4)
    lift = 1 + 0.35 * np.exp(-0.5 * ((freqs - 4500) / 1500) ** 2)
    shape = hp * lift
    for i in range(frames):
        seg = pad[i * hop_a: i * hop_a + n] * win
        spec = np.fft.rfft(seg)
        mag = np.abs(spec)
        energy = np.sqrt(np.mean(seg ** 2))
        if energy < 1e-6:
            continue
        cep = np.fft.irfft(np.log(mag + 1e-9))
        cep[keep:-keep] = 0
        env = np.exp(np.fft.rfft(cep).real)
        if formant != 1:
            bins = np.arange(len(env))
            env = np.interp(bins / formant, bins, env, right=env[-1] * 0.1)
        noise = rng.standard_normal(n) * win
        nspec = np.fft.rfft(noise)
        nspec /= np.sqrt(np.mean(np.abs(nspec) ** 2)) + 1e-12
        # match the frame's power, then shape
        y = env * nspec * shape
        y *= np.sqrt(np.sum(mag ** 2) / (np.sum(np.abs(env * nspec) ** 2) + 1e-12))
        frame = np.fft.irfft(y, n) * win
        out[i * hop_s: i * hop_s + n] += frame
        norm[i * hop_s: i * hop_s + n] += win ** 2
    out /= np.maximum(norm, 1e-3)
    start = int(n * stretch)
    return out[start: start + int(len(x) * stretch)]


def level(x: np.ndarray, sr: int = SR, target_db: float = -20.0, peak: float = 0.7) -> np.ndarray:
    """One loudness for every line (RMS over the voiced parts), a gentle peak limit, short fades, 0.15 s pads."""
    block = int(0.05 * sr)
    blocks = [x[i: i + block] for i in range(0, len(x) - block, block)]
    rms = np.array([np.sqrt(np.mean(b ** 2)) for b in blocks]) if blocks else np.array([1e-9])
    active = rms[rms > np.max(rms) * 0.1] if rms.size else rms
    now = np.sqrt(np.mean(active ** 2)) if active.size else 1e-9
    x = x * (10 ** (target_db / 20) / max(now, 1e-9))
    x = np.tanh(x / peak) * peak
    fade = int(0.03 * sr)
    if len(x) > 2 * fade:
        ramp = np.linspace(0, 1, fade)
        x[:fade] *= ramp
        x[-fade:] *= ramp[::-1]
    pad = np.zeros(int(0.15 * sr))
    return np.concatenate([pad, x, pad])


def write_wav(path: str, x: np.ndarray, sr: int = SR) -> None:
    pcm = (np.clip(x, -1, 1) * 32767).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())


def read_wav(path: str) -> tuple[np.ndarray, int]:
    with wave.open(path, 'rb') as w:
        sr = w.getframerate()
        ch = w.getnchannels()
        data = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').astype(np.float64) / 32768
    if ch > 1:
        data = data.reshape(-1, ch).mean(axis=1)
    return data, sr


def to_m4a(wav: str, out: str, bitrate: str = '40k') -> None:
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-ac', '1', '-ar', str(SR),
                    '-c:a', 'aac', '-b:a', bitrate, '-movflags', '+faststart', out], check=True)


def resample(x: np.ndarray, sr: int) -> np.ndarray:
    if sr == SR:
        return x
    t = np.arange(int(len(x) * SR / sr)) * sr / SR
    return np.interp(t, np.arange(len(x)), x)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--model')
    ap.add_argument('--voices')
    ap.add_argument('--voice', default='bf_emma')
    ap.add_argument('--speed', type=float, default=0.78)
    ap.add_argument('--only', default='')
    ap.add_argument('--lines', default=os.path.join(ROOT, 'src/audio/reading/lines.json'))
    ap.add_argument('--out', default=os.path.join(ROOT, 'public/whisper'))
    ap.add_argument('--keep-wav', default='')
    ap.add_argument('--whisper-only', nargs=2, metavar=('IN_WAV', 'OUT_M4A'))
    a = ap.parse_args()

    if a.whisper_only:
        x, sr = read_wav(a.whisper_only[0])
        y = level(stft_whisper(resample(x, sr)))
        with tempfile.TemporaryDirectory() as tmp:
            w = os.path.join(tmp, 'w.wav')
            write_wav(w, y)
            to_m4a(w, a.whisper_only[1])
        return

    from kokoro_onnx import Kokoro  # noqa: E402 (only needed for rendering lines)
    tts = Kokoro(a.model, a.voices)
    doc = json.load(open(a.lines, encoding='utf-8'))
    lines = [e for e in doc['entries'] if e.get('id') and e.get('text')]
    only = set(filter(None, a.only.split(',')))
    os.makedirs(a.out, exist_ok=True)
    total = 0
    for k, e in enumerate(lines):
        if only and e['id'] not in only:
            continue
        lang = 'en-gb' if a.voice.startswith('b') else 'en-us'
        if e.get('slow'):
            # word by word: each sentence alone (its own silence trimmed), a pause at each full stop
            parts = []
            for i, sentence in enumerate(s for s in re.split(r'(?<=\.)\s+', e['text']) if s.strip()):
                samples, sr = tts.create(say(sentence), voice=a.voice, speed=a.speed, lang=lang)
                x = resample(np.asarray(samples, dtype=np.float64), sr)
                loud = np.flatnonzero(np.abs(x) > 0.01)
                if loud.size:
                    x = x[max(0, loud[0] - int(0.03 * SR)): loud[-1] + int(0.08 * SR)]
                if i:
                    parts.append(np.zeros(int(SLOW_PAUSE * SR)))
                parts.append(x)
            voice = np.concatenate(parts)
        else:
            samples, sr = tts.create(say(e['text']), voice=a.voice, speed=a.speed, lang=lang)
            voice = resample(np.asarray(samples, dtype=np.float64), sr)
        y = level(stft_whisper(voice, seed=k))
        with tempfile.TemporaryDirectory() as tmp:
            w = os.path.join(a.keep_wav or tmp, f"{e['id']}.wav")
            if a.keep_wav:
                os.makedirs(a.keep_wav, exist_ok=True)
            write_wav(w, y)
            dest = os.path.join(a.out, f"{e['id']}.m4a")
            to_m4a(w, dest)
        size = os.path.getsize(dest)
        total += size
        print(f"{e['id']}  {len(y) / SR:5.1f} s  {size / 1024:5.1f} KB  {e['text'][:60]}")
    print(f'total {total / 1024 / 1024:.2f} MB')


if __name__ == '__main__':
    sys.exit(main())
