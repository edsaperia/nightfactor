/**
 * Measures of the music for the music lab (music-lab.html; Ed, 2026-12-20, question 706): pure, arrays in and numbers
 * out, tested in test/musicMeasure.test.ts. Loudness itself is src/audio/loudness.ts.
 *
 * - bandBalance: how the music's energy splits between sub, bass, low mids, presence and air;
 * - barPrints and repetition: each bar as heard (its sixteenths' spectra and pitch classes), how often a bar is one heard
 *   before, how long the music goes without anything new, and the loop it falls into;
 * - clashes: melodic notes a semitone above a note of the chord under them, and two layers on unrelated chords at once;
 * - levelSteps: the largest jump in loudness from one second to the next.
 */
import type { MusicTraceLog, TracedBar } from './musicVar';

/** In-place radix-2 FFT of a power-of-two length (re, im). */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k + len / 2], ai = im[i + k + len / 2];
        const tr = ar * cr - ai * ci, ti = ar * ci + ai * cr;
        re[i + k + len / 2] = re[i + k] - tr;
        im[i + k + len / 2] = im[i + k] - ti;
        re[i + k] += tr;
        im[i + k] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

/** The power spectrum of `size` samples of `x` from `at` (Hann window), bins 0..size/2. */
export function powerSpectrum(x: Float32Array, at: number, size: number): Float64Array {
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let i = 0; i < size; i++) {
    const v = x[at + i] ?? 0;
    re[i] = v * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1)));
  }
  fft(re, im);
  const p = new Float64Array(size / 2 + 1);
  for (let i = 0; i <= size / 2; i++) p[i] = re[i] * re[i] + im[i] * im[i];
  return p;
}

/** The bands the balance is read in, Hz. */
export const BANDS: [string, number, number][] = [
  ['sub', 20, 60],
  ['bass', 60, 250],
  ['low mids', 250, 2000],
  ['presence', 2000, 6000],
  ['air', 6000, 20000],
];

/** Each band's share of the energy, dB below the whole (0 is all of it). */
export function bandBalance(x: Float32Array, rate: number, size = 4096): number[] {
  const sums = BANDS.map(() => 0);
  for (let at = 0; at + size <= x.length; at += size) {
    const p = powerSpectrum(x, at, size);
    for (let k = 1; k < p.length; k++) {
      const f = (k * rate) / size;
      const b = BANDS.findIndex(([, lo, hi]) => f >= lo && f < hi);
      if (b >= 0) sums[b] += p[k];
    }
  }
  const total = sums.reduce((a, b) => a + b, 0) || 1;
  return sums.map((s) => 10 * Math.log10(Math.max(1e-12, s / total)));
}

/**
 * Each bar as heard, a vector: for each of its sixteen sixteenths, the energy in eight octave bands (log) and the twelve
 * pitch classes' share. `bars`: [start, end] in seconds.
 */
export function barPrints(x: Float32Array, rate: number, bars: [number, number][], size = 2048): Float64Array[] {
  const edges = [40, 80, 160, 320, 640, 1280, 2560, 5120, 12000];
  return bars.map(([t0, t1]) => {
    const v = new Float64Array(16 * 20);
    for (let s = 0; s < 16; s++) {
      const at = Math.round((t0 + ((t1 - t0) * s) / 16) * rate);
      const p = powerSpectrum(x, at, size);
      const chroma = new Float64Array(12);
      for (let k = 1; k < p.length; k++) {
        const f = (k * rate) / size;
        for (let b = 0; b < 8; b++) if (f >= edges[b] && f < edges[b + 1]) v[s * 20 + b] += p[k];
        if (f >= 55 && f < 2000) chroma[((Math.round(12 * Math.log2(f / 440)) % 12) + 12 + 9) % 12] += p[k];
      }
      for (let b = 0; b < 8; b++) v[s * 20 + b] = Math.log10(1e-9 + v[s * 20 + b]);
      const c = chroma.reduce((a, b) => a + b, 0) || 1;
      for (let i = 0; i < 12; i++) v[s * 20 + 8 + i] = (4 * chroma[i]) / c;
    }
    return v;
  });
}

/** How far apart two bars sound: the mean absolute difference of their prints (0: the same). */
export function barDistance(a: Float64Array, b: Float64Array): number {
  let d = 0;
  for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]);
  return d / a.length;
}

export interface Repetition {
  /** bars measured */
  bars: number;
  /** share of bars heard before (as close as `same` to an earlier bar), 0 to 1 */
  repeated: number;
  /** the longest run of bars all heard before, seconds: the longest the music goes with nothing new */
  longestNothingNew: number;
  /** the lag (bars) at which bars most often come round again, and how often it does (share of bars) */
  loop: number;
  loopShare: number;
  /** each bar's distance to the nearest bar before it, sorted */
  nearest: number[];
  /** how new the bars are: each bar's distance to the nearest bar before it, on average, ×100 (more is more varied) */
  newness: number;
}

/** How much the music repeats (prints from barPrints; `same`: the distance under which two bars count as one). */
export function repetition(prints: Float64Array[], bars: [number, number][], same: number): Repetition {
  let repeated = 0;
  let run = 0;
  let runStart = 0;
  let longest = 0;
  const lags = new Map<number, number>();
  const nearest: number[] = [];
  for (let i = 0; i < prints.length; i++) {
    let hit = -1;
    let near = Infinity;
    for (let j = i - 1; j >= 0; j--) {
      const d = barDistance(prints[i], prints[j]);
      near = Math.min(near, d);
      if (d < same && hit < 0) hit = j;
    }
    if (i > 0) nearest.push(near);
    if (hit >= 0) {
      repeated++;
      lags.set(i - hit, (lags.get(i - hit) ?? 0) + 1);
      if (run === 0) runStart = bars[i][0];
      run++;
      longest = Math.max(longest, bars[i][1] - runStart);
    } else run = 0;
  }
  let loop = 0;
  let most = 0;
  for (const [lag, n] of lags) if (n > most || (n === most && lag < loop)) [loop, most] = [lag, n];
  return { bars: prints.length, repeated: prints.length ? repeated / prints.length : 0, longestNothingNew: longest, loop, loopShare: prints.length ? most / prints.length : 0, nearest: nearest.sort((a, b) => a - b), newness: nearest.length ? (100 * nearest.reduce((x, y) => x + y, 0)) / nearest.length : 0 };
}

export interface Clashes {
  /** melodic notes measured, and their seconds */
  notes: number;
  seconds: number;
  /** seconds of melody a semitone above a note of the chord under it (a minor ninth against it), per minute of music */
  harshPerMin: number;
  /** the same, as a share of the melody's seconds */
  harshShare: number;
  /** the worst offenders: "C over Em" → seconds */
  worst: [string, number][];
  /**
   * seconds a minute that two layers (the ground and hyperspace) play different chords at once, not relatives (sharing
   * fewer than two notes: Em under Am, not F under Am)
   */
  layerClashPerMin: number;
}

const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'];
const chordName = (pcs: number[]) => NAMES[pcs[0]] + ((pcs[1] - pcs[0] + 12) % 12 === 3 ? 'm' : '');

/** A note's clash with a chord: a semitone above one of its notes (pitch classes). */
export const harshOver = (pc: number, chord: number[]): boolean => chord.some((c) => (pc - c + 12) % 12 === 1);

/** Clashes in a trace (src/audio/musicVar.ts): `minutes` of music. Notes of the parts in `parts` only. */
export function clashes(log: MusicTraceLog, minutes: number, parts = ['hook', 'star', 'pluck']): Clashes {
  const bars = log.bars;
  const barAt = (t: number): TracedBar | undefined => {
    let lo = 0, hi = bars.length - 1, found: TracedBar | undefined;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (bars[mid].t <= t + 1e-6) {
        found = bars[mid];
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return found && t < found.end + 1e-6 ? found : undefined;
  };
  let notes = 0, seconds = 0, harsh = 0;
  const worst = new Map<string, number>();
  for (const n of log.notes) {
    if (!parts.includes(n.part)) continue;
    const bar = barAt(n.t);
    if (!bar) continue;
    notes++;
    seconds += n.dur;
    const pc = ((n.midi % 12) + 12) % 12;
    for (const chord of [bar.ground, bar.hyperChord]) {
      if (!chord || !harshOver(pc, chord)) continue;
      harsh += n.dur;
      const k = `${NAMES[pc]} over ${chordName(chord)}`;
      worst.set(k, (worst.get(k) ?? 0) + n.dur);
      break;
    }
  }
  let layer = 0;
  for (const b of bars) {
    if (!b.ground || !b.hyperChord) continue;
    if (b.ground.filter((pc) => b.hyperChord!.includes(pc)).length < 2) layer += b.end - b.t;
  }
  const m = Math.max(1e-6, minutes);
  return {
    notes, seconds, harshPerMin: harsh / m, harshShare: seconds ? harsh / seconds : 0,
    worst: [...worst].sort((a, b) => b[1] - a[1]).slice(0, 4),
    layerClashPerMin: layer / m,
  };
}

/** The largest change in loudness from one second to the next (LU), from the momentary loudness every 100 ms. */
export function levelSteps(momentary: number[]): number {
  const secs: number[] = [];
  for (let i = 0; i + 10 <= momentary.length; i += 10) {
    let p = 0;
    for (let j = i; j < i + 10; j++) p += Math.pow(10, momentary[j] / 10);
    secs.push(10 * Math.log10(p / 10));
  }
  let most = 0;
  for (let i = 1; i < secs.length; i++) if (secs[i] > -60 && secs[i - 1] > -60) most = Math.max(most, Math.abs(secs[i] - secs[i - 1]));
  return most;
}

/** The loudness range (EBU Tech 3342, near enough): the spread of the 3 s loudness, 10th to 95th percentile, LU. */
export function loudnessRange(momentary: number[]): number {
  const shorts: number[] = [];
  for (let i = 0; i + 30 <= momentary.length; i += 10) {
    let p = 0;
    for (let j = i; j < i + 30; j++) p += Math.pow(10, momentary[j] / 10);
    shorts.push(10 * Math.log10(p / 30));
  }
  const kept = shorts.filter((s) => s > -70);
  if (kept.length < 2) return 0;
  const mean = 10 * Math.log10(kept.reduce((a, s) => a + Math.pow(10, s / 10), 0) / kept.length);
  const gated = kept.filter((s) => s > mean - 20).sort((a, b) => a - b);
  const q = (f: number) => gated[Math.min(gated.length - 1, Math.floor(f * (gated.length - 1)))];
  return q(0.95) - q(0.1);
}

/** Melodic variety: distinct bars of melody (the notes' places and pitches within their bar) a minute of music. */
export function melodicVariety(log: MusicTraceLog, minutes: number, parts = ['hook', 'star']): { barsWithMelody: number; distinct: number; distinctPerMin: number } {
  const byBar = new Map<number, string[]>();
  let bi = 0;
  for (const n of log.notes) {
    if (!parts.includes(n.part)) continue;
    while (bi + 1 < log.bars.length && log.bars[bi + 1].t <= n.t + 1e-6) bi++;
    const b = log.bars[bi];
    if (!b) continue;
    const step = Math.round(((n.t - b.t) / (b.end - b.t)) * 32);
    (byBar.get(bi) ?? byBar.set(bi, []).get(bi)!).push(`${step}:${n.midi}`);
  }
  const distinct = new Set([...byBar.values()].map((v) => v.join(','))).size;
  return { barsWithMelody: byBar.size, distinct, distinctPerMin: distinct / Math.max(1e-6, minutes) };
}
