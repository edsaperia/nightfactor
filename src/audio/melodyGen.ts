/**
 * The melody lab's generator (Ed, 2026-12-18, after the written hooks and the classical pieces: "No good I'm afraid. Maybe
 * this isn't a good approach ... We need a great, simple lead melody. Maybe you can make a generator for them that I can
 * keep re-rolling until I can pick a good one?"). What the simple trance leads share, and so what it makes: one short
 * rhythm, a bar or two, said again over each chord of the trance's progression (trance.ts: A minor, F, D minor, E minor,
 * two bars each) with only its notes moved to follow the harmony, and a twist the fourth time.
 *
 * A melody is a small genome (Melody), so its halves can be kept apart: re-roll the notes and keep the rhythm, or the
 * other way; breed close variations from one half-liked (vary); nudge one note (setNote). Pure: no audio here. The lab
 * (src/melodyLab.ts) plays it through the trance (TranceGear, Music.tranceCustom) as a TranceHook (toHook).
 */
import { TRANCE_HIGH, TRANCE_LOW, TRANCE_PROGRESSION, type TranceHook } from './trance';

/** A natural minor from A3: degree 0 is A3, 7 is A4; the lead's range (A3 to E5) is degrees 0 to 11. */
const SCALE = [0, 2, 3, 5, 7, 8, 10];
export const DEGREE_TOP = 11;
export const midiOfDegree = (d: number) => TRANCE_LOW + 12 * Math.floor(d / 7) + SCALE[((d % 7) + 7) % 7];

/** Each chord's notes as degrees of the scale, mod 7 (A minor: A C E; F: F A C; D minor: D F A; E minor: E G B). */
const CHORD_DEGREES: readonly (readonly number[])[] = [[0, 2, 4], [5, 0, 2], [3, 5, 0], [4, 6, 1]];

export interface Melody {
  /** the cell's length: one bar (said twice to a chord, the second time answered) or two */
  bars: 1 | 2;
  /** the rhythm: each note's [sixteenth in the cell, length in sixteenths], in order */
  rhythm: [number, number][];
  /** each note's height in scale steps from the chord's anchor */
  shape: number[];
  /** which notes are pulled onto the nearest note of the chord (the first and last, as made) */
  pin: boolean[];
  /** a one-bar cell's second saying: its last note's height (the answer), pulled onto the chord */
  answer: number;
  /** the anchor over each chord: a degree of the scale (0 is A3) */
  anchors: number[];
  /** the fourth chord's shape, in place of `shape` (the twist; in a one-bar cell, in its second bar) */
  twist: number[];
}

/** A small seeded generator (mulberry32), so a roll can be made again from its seed. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = <T>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];

/** One-bar rhythms, sparse to busy: the kinds a trance lead is built on (threes against the four, offbeats, pushes). */
export const RHYTHMS: readonly string[] = [
  'x.....x.........',
  'x.....x...x.....',
  'x..x..x.........',
  '..x...x...x.....',
  'x...x...x.x.....',
  'x..x..x...x.....',
  '..x...x...x...x.',
  'x.....x..x..x...',
  'x.x...x...x.x...',
  'x..x..x..x..x...',
  'x..x....x..x..x.',
  'x..x..x.x..x..x.',
  'x.x.x...x.x.x...',
  'x..x.x..x..x.x..',
  'x..x..x..x..x.x.',
  'x.xx..x.xx..x...',
  'x.x.x.x.x.x.x.x.',
];
/** What a two-bar cell's second bar may be: a long note, two, a short echo, or nothing. */
const TAILS: readonly string[] = ['x...............', 'x.......x.......', 'x..x..x.........', '................', 'x.....x.........'];

const onsets = (pattern: string) => [...pattern].flatMap((c, i) => (c === 'x' ? [i] : []));
/** Onsets into [step, length]: each note to the next (or the cell's end), no longer than a dotted quarter. */
function rhythmOf(steps: number[], cell: number): [number, number][] {
  const s = [...new Set(steps)].filter((x) => x >= 0 && x < cell).sort((a, b) => a - b);
  return s.map((at, i) => [at, Math.max(1, Math.min(6, (i + 1 < s.length ? s[i + 1] : cell) - at))]);
}

/** `density` 0 (barest) to 1 (busiest): a rhythm from the library near it. */
function rollRhythm(r: () => number, bars: 1 | 2, density: number): [number, number][] {
  const at = Math.max(0, Math.min(1, density)) * (RHYTHMS.length - 1);
  const k = Math.max(0, Math.min(RHYTHMS.length - 1, Math.round(at + (r() - 0.5) * 5)));
  const first = onsets(RHYTHMS[k]);
  if (bars === 1) return rhythmOf(first, 16);
  return rhythmOf([...first, ...onsets(pick(r, TAILS)).map((x) => x + 16)], 32);
}

/** A shape of `n` notes: small steps and repeats from the anchor, with at most one leap (the tune's one bold move). */
function rollShape(r: () => number, n: number): number[] {
  const out = [0];
  const leapAt = n > 2 && r() < 0.75 ? 1 + Math.floor(r() * (n - 1)) : -1;
  const lean = r() < 0.5 ? -1 : 1;
  for (let i = 1; i < n; i++) {
    let step: number;
    if (i === leapAt) step = pick(r, [3, 4, 4, 5, -3, -4]);
    else step = pick(r, [0, 0, 1, -1, lean, lean, 2 * lean, -lean]);
    out.push(Math.max(-4, Math.min(6, out[i - 1] + step)));
  }
  return out;
}

/** The twist: the shape with its end changed (climbing on, or falling home). */
function rollTwist(r: () => number, shape: number[]): number[] {
  const t = [...shape];
  const n = t.length;
  if (n === 0) return t;
  const up = r() < 0.6;
  t[n - 1] = Math.max(-4, Math.min(7, t[n - 1] + (up ? pick(r, [1, 2, 2, 3]) : pick(r, [-1, -2, -3]))));
  if (n > 2 && r() < 0.5) t[n - 2] = Math.max(-4, Math.min(7, t[n - 2] + (up ? 1 : -1)));
  return t;
}

/** The anchors: a note of each chord near a centre, the line across the four chords level, falling, rising or arched. */
function rollAnchors(r: () => number): number[] {
  // (the centre low in the range: Ed, 2026-12-16, "bias towards going lower than higher, the synth gets a bit shrill")
  const centre = 2 + Math.floor(r() * 4);
  const line = pick(r, [[0, 0, 0, 0], [0, -1, -2, -1], [0, 1, 2, 1], [0, 1, 0, -1], [0, -1, 0, 1], [1, 0, -1, 0]]);
  return CHORD_DEGREES.map((tones, c) => nearestIn(tones, centre + line[c]));
}

/** The degree nearest `d` whose note is one of `tones` (degrees mod 7), within the range; ties go down. */
function nearestIn(tones: readonly number[], d: number): number {
  let best = d;
  let far = Infinity;
  for (let x = 0; x <= DEGREE_TOP; x++) {
    if (!tones.includes(x % 7)) continue;
    const gap = Math.abs(x - d);
    if (gap < far) {
      far = gap;
      best = x;
    }
  }
  return best;
}

const pinsOf = (n: number): boolean[] => Array.from({ length: n }, (_, i) => i === 0 || i === n - 1);

/** A new melody. `density` 0 to 1 how busy its rhythm; `bars` its cell's length (left out: either). */
export function rollMelody(r: () => number, density = 0.35, bars?: 1 | 2): Melody {
  const b = bars ?? (r() < 0.5 ? 1 : 2);
  const rhythm = rollRhythm(r, b, density);
  const shape = rollShape(r, rhythm.length);
  return { bars: b, rhythm, shape, pin: pinsOf(shape.length), answer: pick(r, [0, 0, -1, -2, 2]), anchors: rollAnchors(r), twist: rollTwist(r, shape) };
}

/** The same rhythm, new notes. */
export function rerollNotes(r: () => number, m: Melody): Melody {
  const shape = rollShape(r, m.rhythm.length);
  return { ...m, shape, pin: pinsOf(shape.length), answer: pick(r, [0, 0, -1, -2, 2]), anchors: rollAnchors(r), twist: rollTwist(r, shape) };
}

/** The same notes (as far as they go round), a new rhythm. */
export function rerollRhythm(r: () => number, m: Melody, density = 0.35): Melody {
  return fit({ ...m, rhythm: rollRhythm(r, m.bars, density) }, r);
}

/** The same tune, a new ending: the twist and the answer. */
export function rerollEnding(r: () => number, m: Melody): Melody {
  return { ...m, answer: pick(r, [0, -1, -2, 2, 1]), twist: rollTwist(r, m.shape) };
}

/** The shape, pins and twist made as long as the rhythm: cut, or carried on by steps. */
function fit(m: Melody, r: () => number): Melody {
  const n = m.rhythm.length;
  const shape = m.shape.slice(0, n);
  const twist = m.twist.slice(0, n);
  while (shape.length < n) {
    const next = Math.max(-4, Math.min(6, (shape[shape.length - 1] ?? 0) + pick(r, [0, 1, -1])));
    shape.push(next);
    twist.push(next);
  }
  const pin = m.pin.slice(0, n);
  while (pin.length < n) pin.push(false);
  return { ...m, shape, twist, pin };
}

/** One small change: a note a step up or down, an onset moved, a note added or dropped, an anchor, or the ending. */
export function mutate(r: () => number, m: Melody): Melody {
  const cell = m.bars * 16;
  const n = m.rhythm.length;
  const kind = r();
  if (kind < 0.4 && n > 0) {
    const i = Math.floor(r() * n);
    const d = pick(r, [-2, -1, -1, 1, 1, 2]);
    const shape = [...m.shape];
    const twist = [...m.twist];
    shape[i] = Math.max(-4, Math.min(6, shape[i] + d));
    twist[i] = Math.max(-4, Math.min(7, twist[i] + d));
    return { ...m, shape, twist };
  }
  if (kind < 0.6 && n > 1) {
    // (an onset moved a sixteenth or two, not onto another)
    const i = 1 + Math.floor(r() * (n - 1));
    const steps = m.rhythm.map((x) => x[0]);
    const to = steps[i] + pick(r, [-2, -1, 1, 2]);
    if (to > 0 && to < cell && !steps.includes(to)) {
      const moved = steps.map((s, k) => (k === i ? to : s));
      // (the notes keep their order in time: the shape follows the sort)
      const order = moved.map((s, k) => [s, k] as const).sort((a, b) => a[0] - b[0]);
      return { ...m, rhythm: rhythmOf(moved, cell), shape: order.map(([, k]) => m.shape[k]), twist: order.map(([, k]) => m.twist[k]), pin: pinsOf(n) };
    }
  }
  if (kind < 0.72 && n > 2) {
    // (a note dropped: not the first)
    const i = 1 + Math.floor(r() * (n - 1));
    const keep = (_: unknown, k: number) => k !== i;
    return { ...m, rhythm: rhythmOf(m.rhythm.map((x) => x[0]).filter(keep), cell), shape: m.shape.filter(keep), twist: m.twist.filter(keep), pin: pinsOf(n - 1) };
  }
  if (kind < 0.82 && n < 8 * m.bars) {
    // (a note added on a free even sixteenth, a step from the note before it)
    const steps = m.rhythm.map((x) => x[0]);
    const free = Array.from({ length: cell / 2 }, (_, k) => k * 2).filter((s) => !steps.includes(s));
    if (free.length) {
      const at = pick(r, free);
      const before = steps.filter((s) => s < at).length;
      const h = Math.max(-4, Math.min(6, (m.shape[before - 1] ?? 0) + pick(r, [0, 1, -1])));
      const ins = <T>(xs: T[], v: T) => [...xs.slice(0, before), v, ...xs.slice(before)];
      return { ...m, rhythm: rhythmOf([...steps, at], cell), shape: ins(m.shape, h), twist: ins(m.twist, h), pin: pinsOf(n + 1) };
    }
  }
  if (kind < 0.92) {
    const c = Math.floor(r() * 4);
    const anchors = [...m.anchors];
    anchors[c] = nearestIn(CHORD_DEGREES[c], anchors[c] + pick(r, [-2, 2]));
    return { ...m, anchors };
  }
  return rerollEnding(r, m);
}

/** `count` close variations of a melody, each one or two small changes away, no two alike and none the melody itself. */
export function vary(r: () => number, m: Melody, count = 6): Melody[] {
  const seen = new Set([encodeMelody(m)]);
  const out: Melody[] = [];
  for (let tries = 0; out.length < count && tries < count * 40; tries++) {
    let v = mutate(r, m);
    if (r() < 0.35) v = mutate(r, v);
    const code = encodeMelody(v);
    if (seen.has(code)) continue;
    seen.add(code);
    out.push(v);
  }
  return out;
}

/** A note's degree over chord `c` (0 to 3): the anchor and its height, onto the chord if pinned, folded into the range. */
function degreeAt(m: Melody, c: number, height: number, pinned: boolean): number {
  let d = m.anchors[c] + height;
  while (d > DEGREE_TOP) d -= 7;
  while (d < 0) d += 7;
  return pinned ? nearestIn(CHORD_DEGREES[c], d) : d;
}

/**
 * The melody as it sounds: over each chord, its two bars' notes, [sixteenth in the two bars, length, MIDI]. A one-bar
 * cell is said twice, the second time ending on its answer; over the fourth chord the twist takes the shape's place (a
 * one-bar cell's in its second bar).
 */
export function notesOf(m: Melody): [number, number, number][][] {
  return TRANCE_PROGRESSION.map((_, c) => {
    const out: [number, number, number][] = [];
    const last = m.rhythm.length - 1;
    const say = (from: number, shape: number[], answered: boolean) => {
      m.rhythm.forEach(([s, l], i) => {
        const height = answered && i === last ? m.answer : shape[i];
        out.push([from + s, l, midiOfDegree(degreeAt(m, c, height, m.pin[i] || (answered && i === last)))]);
      });
    };
    if (m.bars === 2) say(0, c === 3 ? m.twist : m.shape, false);
    else {
      say(0, m.shape, false);
      if (c === 3) say(16, m.twist, false);
      else say(16, m.shape, true);
    }
    return out;
  });
}

/** The melody as a hook the trance can play (trance.ts TranceHook). */
export function toHook(m: Melody, name = 'Lab'): TranceHook {
  return { name, about: 'from the melody lab', motifs: notesOf(m) };
}

/**
 * The lab's grid, over the first chord: the note at sixteenth `step` of the cell set to degree `d` (0 is A3), added if
 * there is none there, or taken away if it is already at that degree (never the last one left).
 */
export function setNote(m: Melody, step: number, d: number): Melody {
  const cell = m.bars * 16;
  if (step < 0 || step >= cell || d < 0 || d > DEGREE_TOP) return m;
  const steps = m.rhythm.map((x) => x[0]);
  const i = steps.indexOf(step);
  const height = d - m.anchors[0];
  const onChord = CHORD_DEGREES[0].includes(d % 7);
  if (i >= 0) {
    const now = degreeAt(m, 0, m.shape[i], m.pin[i]);
    if (now === d) {
      if (m.rhythm.length <= 1) return m;
      const keep = (_: unknown, k: number) => k !== i;
      return { ...m, rhythm: rhythmOf(steps.filter(keep), cell), shape: m.shape.filter(keep), twist: m.twist.filter(keep), pin: m.pin.filter(keep) };
    }
    const shape = [...m.shape];
    const twist = [...m.twist];
    const pin = [...m.pin];
    twist[i] += height - shape[i];
    shape[i] = height;
    pin[i] = onChord && pin[i];
    return { ...m, shape, twist, pin };
  }
  const before = steps.filter((s) => s < step).length;
  const ins = <T>(xs: T[], v: T) => [...xs.slice(0, before), v, ...xs.slice(before)];
  return { ...m, rhythm: rhythmOf([...steps, step], cell), shape: ins(m.shape, height), twist: ins(m.twist, height), pin: ins(m.pin, false) };
}

/** The degree the grid shows at each of the cell's notes, over the first chord. */
export function gridOf(m: Melody): [number, number, number][] {
  return m.rhythm.map(([s, l], i) => [s, l, degreeAt(m, 0, m.shape[i], m.pin[i])]);
}

const CODE = 'nf1';
/** A melody as a short code to keep or send: its parts, dot-separated. */
export function encodeMelody(m: Melody): string {
  return [
    CODE,
    m.bars,
    m.rhythm.map((x) => x[0].toString(36)).join(''),
    m.shape.join('_'),
    m.pin.map((p) => (p ? 1 : 0)).join(''),
    m.answer,
    m.anchors.join('_'),
    m.twist.join('_'),
  ].join('.');
}

/** The melody a code holds, or null if it is not one. */
export function decodeMelody(code: string): Melody | null {
  const p = code.trim().split('.');
  if (p.length !== 8 || p[0] !== CODE) return null;
  const bars = p[1] === '1' ? 1 : p[1] === '2' ? 2 : null;
  if (!bars) return null;
  const cell = bars * 16;
  const steps = [...p[2]].map((c) => parseInt(c, 36));
  const nums = (s: string) => (s === '' ? [] : s.split('_').map(Number));
  const shape = nums(p[3]);
  const pin = [...p[4]].map((c) => c === '1');
  const anchors = nums(p[6]);
  const twist = nums(p[7]);
  const answer = Number(p[5]);
  const n = steps.length;
  const whole = (xs: number[]) => xs.every((x) => Number.isInteger(x) && Math.abs(x) <= 24);
  if (n < 1 || n > 32 || steps.some((s) => !(s >= 0 && s < cell)) || steps.some((s, i) => i > 0 && s <= steps[i - 1])) return null;
  if (shape.length !== n || twist.length !== n || pin.length !== n || anchors.length !== 4) return null;
  if (!whole(shape) || !whole(twist) || !whole(anchors) || !Number.isInteger(answer) || anchors.some((a) => a < 0 || a > DEGREE_TOP)) return null;
  return { bars, rhythm: rhythmOf(steps, cell), shape, pin, answer, anchors, twist };
}

/** Every note the melody sounds, for a picture of it: [sixteenth in its eight bars, length, MIDI]. */
export function rollOf(m: Melody): [number, number, number][] {
  return notesOf(m).flatMap((notes, c) => notes.map(([s, l, n]) => [c * 32 + s, l, n] as [number, number, number]));
}

export const MELODY_LOW = TRANCE_LOW;
export const MELODY_HIGH = TRANCE_HIGH;
