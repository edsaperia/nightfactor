/**
 * The nights of hyperspace (Ed, 2026-12-23, question 736): each night has one thing in the sky, and that thing is the light. This
 * is the dealing alone: which night it is, how far it is in or out, and where and in what phase. Plain numbers, from the run's
 * seed, the drift's clock and when the number first got far enough, so a replay has the nights it was ridden in
 * (test/nights.test.ts). cloudLight.ts says how each lights the clouds, nightBodies.ts and cloudSky.ts draw them.
 *
 * They come as the palettes do (drift.ts): a shuffled pack, each once before any repeats. A night lasts NIGHT_PALETTES of the
 * drift's steps, and changes in the last one's fade: out in its first half, the next in over its second, so there are never two.
 *
 * But for the Spiral, the prime spiral that was all the starfield had ("The spiral is another sky", Ed, 2026-12-23): it is the
 * starfield's first night and comes at the transition itself, its stars winking in while what was up goes in a second. The nights
 * are counted afresh from there, so it too lasts to the end of its third palette.
 */
import { DRIFT_HOLD_SHARE } from './drift';
import { chance, makeRng, pick, rand } from '../sim/rng';

export type NightId = 'layers' | 'crescent' | 'rising' | 'aurora' | 'sunset' | 'storm' | 'twins' | 'nebula' | 'primes' | 'broken' | 'hole' | 'spiral';
export interface NightRow {
  id: NightId;
  name: string;
  /** from when it is in the pack: 0 hyperspace's start, 1 a trillion, 2 the starfield */
  from: 0 | 1 | 2;
  /** a body, which rises and sets behind the mountains; or else it fills the sky, and fades */
  body: boolean;
  /** it shows another phase each time */
  phased?: boolean;
}
export const NIGHTS: readonly NightRow[] = [
  { id: 'layers', name: 'Layers', from: 0, body: true, phased: true },
  { id: 'crescent', name: 'Crescent', from: 0, body: true },
  { id: 'rising', name: 'Rising', from: 0, body: true },
  { id: 'aurora', name: 'Aurora', from: 0, body: false },
  { id: 'sunset', name: 'Sunset', from: 0, body: false },
  { id: 'storm', name: 'Storm', from: 0, body: false },
  { id: 'twins', name: 'Twins', from: 1, body: true, phased: true },
  { id: 'nebula', name: 'Nebula', from: 1, body: false },
  { id: 'primes', name: 'Primes', from: 1, body: true },
  { id: 'broken', name: 'Broken', from: 2, body: true },
  { id: 'hole', name: 'Black hole', from: 2, body: true },
  { id: 'spiral', name: 'Spiral', from: 2, body: false },
];
export const nightRow = (id: NightId): NightRow => NIGHTS.find((n) => n.id === id)!;
/** the number at which the pack's second part joins (its third at tuning.starfieldAt) */
export const SECOND_FROM = 1e12;
/** palettes a night lasts */
export const NIGHT_PALETTES = 3;
/** the phases in the order they are shown, each from full (0) towards new (1); which comes first is the run's */
export const PHASES = [0.32, 0.12, 0, 0.62, 0.8] as const;
/** seconds of play the first night takes to come, as hyperspace opens */
const FIRST_IN = 8;
/** seconds of play what is up takes to go when the starfield opens under it: as long as the stars take to wink in (STARS.wink) */
export const MAKE_WAY = 1;

/**
 * When each part of the pack joined, seconds on the drift's clock: hyperspace's start, the first time the number reached
 * SECOND_FROM, and the starfield; Infinity for one not reached. Never undone when the number falls.
 */
export type Joined = readonly [number, number, number];
/** `joined` brought up to date: the highest number so far, at t. The same array while nothing has changed. */
export function joining(joined: Joined, highest: number, starfieldAt: number, t: number): Joined {
  const now = [SECOND_FROM, starfieldAt].map((at, i) => (joined[i + 1] === Infinity && highest >= at ? t : joined[i + 1]));
  return now[0] === joined[1] && now[1] === joined[2] ? joined : [joined[0], now[0], now[1]];
}

export interface Dealt { id: NightId; phase: number; /** how far to a side of straight ahead it comes up, radians */ aside: number }
export interface NightAt extends Dealt {
  /** its place in the run, from 0 */
  n: number;
  /** how much of it there is: 0 gone (set, or faded), 1 all there */
  up: number;
  /** 1 but in the second in which it makes way for the starfield, where it stands: 0 gone */
  fade: number;
  /** how much of the Spiral there is; the mountains are gone while there is any */
  stars: number;
}
const smooth = (x: number) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };

export class Nights {
  private dealt: Dealt[] = [];
  private key = '';
  constructor(readonly seed: number) {}

  /** The first `many` nights, where the n-th is dealt at `when(n)`: what has joined by then is in the pack, the newest first. */
  deal(many: number, joined: Joined, when: (n: number) => number): readonly Dealt[] {
    const key = joined.join();
    if (key !== this.key) { this.key = key; this.dealt = []; }
    if (this.dealt.length >= many) return this.dealt;
    // (dealt again from the first, by numbers of its own: the same however it is asked)
    const rng = makeRng(this.seed ^ 0x5eed0736), out: Dealt[] = [], fresh = new Set<NightRow>(), shown = new Map<NightId, number>(), first = Math.floor(rand(rng) * PHASES.length);
    let pack: NightRow[] = [], parts = 0;
    for (let n = 0; n < many; n++) {
      let now = 1;
      while (now < 3 && joined[now] <= when(n)) now++;
      const opens = now === 3 && parts < 3;
      if (now > parts) { const came = NIGHTS.filter((r) => r.from >= parts && r.from < now); pack.push(...came); if (parts) came.forEach((r) => fresh.add(r)); parts = now; }
      const last = out[n - 1]?.id;
      if (!pack.length) pack = NIGHTS.filter((r) => r.from < parts);
      // newcomers first; then, of those, not the kind the last was, if there is one; and never the same again
      const of = (fresh.size ? [...fresh] : pack).filter((r) => r.id !== last);
      const turn = last ? of.filter((r) => r.body !== nightRow(last).body) : of;
      const r = opens ? nightRow('spiral') : pick(rng, turn.length ? turn : of);
      pack.splice(pack.indexOf(r), 1);
      fresh.delete(r);
      const times = shown.get(r.id) ?? 0;
      shown.set(r.id, times + 1);
      out.push({ id: r.id, phase: r.phased ? PHASES[(first + (r.id === 'twins' ? 2 : 0) + times) % PHASES.length] : 0, aside: (chance(rng, 0.5) ? 1 : -1) * (0.10 + 0.16 * rand(rng)) });
    }
    this.dealt = out;
    return out;
  }

  /**
   * The night at t, on the drift's clock whose steps are `step` seconds. Written into `out` if given (the game asks every frame).
   * `begun` and `open`: seconds of play since hyperspace first began and since the starfield first opened. What happens at those two
   * moments takes its time by these, for the drift's clock runs faster in hyperspace (three times), and not at all with a palette pinned.
   */
  at(t: number, step: number, joined: Joined, out: NightAt = { id: 'layers', phase: 0, aside: 0, n: 0, up: 0, fade: 1, stars: 0 }, begun = t - joined[0], open = t - joined[2]): NightAt {
    const len = Math.max(1, step), long = NIGHT_PALETTES * len, opened = joined[2];
    // a night's change: over its last palette's fade, half of it for the going and half for the coming
    const hold = long - len * (1 - DRIFT_HOLD_SHARE), half = (long - hold) / 2;
    // counted from the palette hyperspace began in, and afresh from the one the starfield opened in, `before` nights on
    const from = (s: number) => Math.floor(s / len) * len, start = from(joined[0]), again = from(opened);
    const before = opened === Infinity ? Infinity : opened <= joined[0] ? 0 : Math.max(1, Math.ceil((opened - start + half) / long));
    const when = (n: number) => (n > before ? again + (n - before) * long - half : n === before ? opened : n ? start + n * long - half : joined[0]);
    // (by the seconds of play, for a clock that stands never passes the moment)
    const inStars = open >= 0 && opened < Infinity, way = inStars && before > 0 && open < MAKE_WAY;
    // (while it makes way it stays as it was when the starfield opened)
    const now = way ? opened : t, late = inStars && !way, into = Math.max(0, now - (late ? again : start));
    const n0 = Math.floor(into / long), local = into - n0 * long, coming = local >= hold + half;
    const n = way ? before - 1 : (late ? before : 0) + n0 + (coming ? 1 : 0);
    const d = this.deal(n + 1, joined, when)[n];
    out.id = d.id;
    out.phase = d.phase;
    out.aside = d.aside;
    out.n = n;
    out.up = coming ? smooth((local - hold - half) / half) : local > hold ? smooth(1 - (local - hold) / half) : 1;
    out.fade = way ? 1 - smooth(open / MAKE_WAY) : 1;
    // the Spiral's stars come at once as the starfield opens, and what they give the clouds once the last light has gone
    out.stars = way ? 1 : d.id === 'spiral' ? out.up : 0;
    if (n === before) out.up = Math.min(out.up, smooth((open - (before ? MAKE_WAY : 0)) / 2));
    else if (!n) out.up = Math.min(out.up, smooth((begun - Math.max(0, way ? open : 0)) / FIRST_IN));
    return out;
  }
}

/**
 * The Spiral opening again when the number crosses into the starfield again (Ed's choice 747; off, the stars open once a run and after
 * that come as any night does). Only after REOPEN_AFTER seconds of play below it, for a number may go up and down past the line many times
 * a minute. What was up goes in a second as the stars come, just as at the first; the nights are then dealt afresh from there.
 */
export const REOPEN = { on: false };
export const REOPEN_AFTER = 60;
export class Reopening {
  /** seconds of play below the starfield, since the number was last in it */
  below = 0;
  private times = 0;
  private open = 0;
  private from = 0;
  private nights: Nights | null = null;
  private was: NightAt | null = null;
  private readonly next: NightAt = { id: 'spiral', phase: 0, aside: 0, n: 0, up: 0, fade: 1, stars: 0 };

  reset(): void { this.below = this.times = 0; this.nights = this.was = null; }

  /** Each frame, once `out` is the run's own night: made the night dealt since the stars last opened again, if they have. `opened`: they have opened before. */
  at(dt: number, inStars: boolean, t: number, step: number, seed: number, opened: boolean, out: NightAt): void {
    if (this.nights) this.write(dt, t, step, out);
    const long = opened && this.below >= REOPEN_AFTER;
    if (!inStars) { if (opened) this.below += dt; return; }
    this.below = 0;
    // (with the Spiral up already there is nothing to open)
    if (!long || !REOPEN.on || out.id === 'spiral' || out.stars > 0) return;
    this.was = { ...out };
    this.nights = new Nights((seed ^ Math.imul(++this.times, 0x9e3779b9)) >>> 0);
    this.open = 0;
    this.from = t;
    this.write(0, t, step, out);
  }

  /** For the choices panel alone: the starfield long open and some other night than the Spiral up, at once, and the number long below. */
  pretend(t: number, step: number, seed: number): void {
    const long = NIGHT_PALETTES * Math.max(1, step);
    this.was = null;
    this.nights = new Nights((seed ^ Math.imul(++this.times, 0x9e3779b9)) >>> 0);
    this.from = t - long;
    this.open = long;
    this.below = REOPEN_AFTER;
  }

  private write(dt: number, t: number, step: number, out: NightAt): void {
    this.open += dt;
    const way = this.was && this.open < MAKE_WAY;
    if (way) { Object.assign(out, this.was, { fade: this.was!.fade * (1 - smooth(this.open / MAKE_WAY)), stars: 1 }); return; }
    // (all of the pack from its first night, the Spiral: `joined` the same for all three)
    this.nights!.at(t, step, [this.from, this.from, this.from], this.next, this.open, this.open - MAKE_WAY);
    // (numbered apart from the run's own nights, for what stands in the sky is watched by its night's number)
    Object.assign(out, this.next, { n: this.times * 1000 + this.next.n });
  }
}
