/**
 * The rhythm mock-up of hyperspace (Ed, 2026-12-07: "Rhythm game! Every beat you ought to swipe up, down, left, or
 * right, and the game arranges poles etc accordingly"). A test page only (rhythm.html): nothing here is used by the
 * game, whose rules and hyperspace are unchanged.
 *
 * Plain numbers, no Three.js and no audio, so it can be tested on its own (test/rhythm.test.ts). The page gives it the
 * beat grid (the music's clock) and the swipes; it says what is on the road and what happened on each beat.
 *
 * - Survival: left and right. A row of poles on a beat leaves a gap as wide as the formation; it may be a lane over.
 *   Riding into a pole is a smash.
 * - Mastery: up and down. On a choice beat the gap is straight ahead and wide enough for n + 1 and n − 1 but, where
 *   that can be, not for n (Ed, 2026-12-07: "shouldn't fit n, only n+1 and n-1"), so staying put is a smash; a band
 *   of light in the gap is shaped for one of the two (its lanes, in its primes' colours). Swiping that way on the beat
 *   earns the reward; the other way earns nothing and costs nothing.
 * - Timing: a swipe belongs to the next row not yet played (or one whose beat is less than `window` gone). Within
 *   `window` of its beat it counts, perfect or good; up to `early` before it, it counts as good if it is the move the
 *   row wants. Any other swipe still moves you at once, but earns nothing. A lane change moves the bikes at once; an
 *   up or down for a choice is held to its beat.
 * - Reward: each beat played right banks a step; the bank is paid when the formation rides over a jump ramp placed on
 *   the strip (Ed, 2026-12-07: "the reward should come from ramps placed on the strip, not arbitrary"), on a
 *   downbeat every `rampEvery` bars, in the gap; it multiplies the number (or adds to it); after `streakAt` in a row
 *   each step counts `streakBonus` times. A multiplying payout lands on the nearest whole number with more primes
 *   than both its neighbours, so the next choice can be closed to n.
 * - After a smash: a breather of open strip, then a count-in of four strong pulses, and the gauntlet starts again on
 *   the downbeat.
 */
import { factorise, MAX_SCORE, type Factor } from '../sim/primes';
import { makeRng, rand, type Rng } from '../sim/rng';

/** The game's speed law (README): 28 + k ln(n ÷ 2) m/s, k = 37 ÷ ln 500. */
export const speedOf = (n: number): number => 28 + (37 / Math.log(500)) * Math.log(Math.max(2, n) / 2);

/** The reward presets: '+1' adds, '×r' multiplies, per step. */
export const REWARDS = ['+1', '+1000', '×1.01', '×1.02', '×1.05', '×1.1', '×1.25', '×2', '×10'] as const;
export type Reward = (typeof REWARDS)[number];

export type Density = 'sparse' | 'phrased' | 'dense';

export interface Knobs {
  /** what a step of reward does to the number */
  reward: Reward;
  /** rewarded beats in a row before the streak bonus */
  streakAt: number;
  /** how many steps each rewarded beat counts once on a streak */
  streakBonus: number;
  /** seconds of open strip after a smash, before the count-in */
  breather: number;
  /** how far off a beat (ms) a swipe is still snapped onto it */
  window: number;
  /** how far off (ms) still counts as perfect */
  perfect: number;
  /**
   * how early (ms) a swipe still counts for the next row when it is the move that row wants (Ed, 2026-12-07: "I moved
   * left just before I got to the ramp"): judged good, the bikes moving at once; at most 70% of a beat
   */
  early: number;
  /** how often notes come: every two beats, the phrases (sparse, building to every beat, breakdowns), or every beat */
  density: Density;
  /** the starting number */
  start: number;
  /** a jump ramp (which pays the bank) on the downbeat every this many bars */
  rampEvery: number;
  /** a smash divides the number by this (1: costs nothing but the streak) */
  smashCost: number;
  /** lanes across the strip */
  lanes: number;
}

export const defaultKnobs = (): Knobs => ({
  reward: '×1.05',
  streakAt: 16,
  streakBonus: 2,
  breather: 3,
  window: 110,
  perfect: 45,
  early: 220,
  density: 'phrased',
  start: 1_000_000_000,
  rampEvery: 1,
  smashCost: 2,
  lanes: 11,
});

/** n after `steps` steps of reward, never past the ceiling. */
export function applyReward(n: number, reward: Reward, steps: number): number {
  if (steps <= 0) return n;
  const v = reward.startsWith('+') ? n + Number(reward.slice(1)) * steps : Math.round(n * Math.pow(Number(reward.slice(1)), steps));
  return Math.max(2, Math.min(MAX_SCORE, v));
}

/** A formation: its primes, largest first (the lead on the left), one lane each; `e` bikes in a lane (remembered: the page asks for the same few numbers every frame). */
const formations = new Map<number, Factor[]>();
export function formationOf(n: number): Factor[] {
  let f = formations.get(n);
  if (!f) {
    if (formations.size > 256) formations.clear();
    f = factorise(n);
    formations.set(n, f);
  }
  return f;
}
/** How many lanes n's formation takes. */
export const widthOf = (n: number): number => Math.max(1, formationOf(n).length);

/** Whether n's formation is wider than both n + 1's and n − 1's (so a gap can fit both of those and not n). */
export const closable = (n: number): boolean => widthOf(n) > Math.max(widthOf(n + 1), widthOf(Math.max(2, n - 1)));

/**
 * Where a multiplying payout lands: the nearest whole number to `v` (within 40) that is closable, or `v` itself. At these
 * sizes the step is far below the reward's own rounding (a few parts in ten million at a billion).
 */
export function landing(v: number): number {
  for (let d = 0; d <= 40; d++) {
    for (const c of d === 0 ? [v] : [v - d, v + d]) if (c > 3 && c < MAX_SCORE && closable(c)) return c;
  }
  return v;
}

export type Swipe = 'left' | 'right' | 'up' | 'down';
export type Judge = 'perfect' | 'good' | 'miss';

/**
 * A row of poles on a beat, its gap fixed on the strip when it is placed (`target`, the gap's left lane): it never moves
 * when the formation does (Ed, 2026-12-07: a swipe a little early must not push the gap ahead along with you). A
 * shift's gap is one lane over (`dir`) from the row before; a choice's is where the last one was, wide enough for
 * n + 1 and n − 1 (`base`: n as it was on the beat, before the swipe), and so for n only when n is no wider. Only the
 * road's edge moves a gap (clamped so it fits), and then the formation is clamped the same way.
 */
export type Row =
  | { kind: 'shift'; beat: number; dir: -1 | 1; target: number; /** a jump ramp in the gap: riding over it pays the bank */ ramp?: boolean }
  | { kind: 'choice'; beat: number; answer: -1 | 1; target: number; base?: number };

export type Phase = 'countin' | 'play' | 'breather';

export type BeatEvent =
  | { type: 'beat'; beat: number; downbeat: boolean; strong: boolean }
  | { type: 'judged'; beat: number; row: Row['kind']; judge: Judge; rewarded: boolean; streak: boolean }
  | { type: 'smash'; beat: number; lanes: number[] }
  | { type: 'paid'; beat: number; from: number; to: number; steps: number }
  | { type: 'ramp'; beat: number; paid: boolean }
  | { type: 'restart'; beat: number }
  | { type: 'move'; swipe: Swipe; snapped: boolean };

interface Action {
  swipe: Swipe;
  /** swipe time minus the beat's time, seconds */
  off: number;
  applied: boolean;
}

/** Where a chart position falls in the phrases: whether a beat has a note, and whether it may be a choice. */
export function noteAt(density: Density, pos: number): { note: boolean; choice: boolean } {
  const bar = Math.floor(pos / 4);
  const b = pos % 4;
  if (density === 'sparse') return { note: b % 2 === 0, choice: b === 2 && bar % 2 === 1 };
  if (density === 'dense') return { note: true, choice: b === 2 || (b === 3 && bar % 2 === 1) };
  // Phrased: a 32-bar song, its first eight bars only the first time round.
  const c = bar < 32 ? bar : 8 + ((bar - 8) % 24);
  if (c < 8) return { note: b % 2 === 0, choice: c >= 4 && b === 2 && c % 2 === 1 }; // the intro: every two beats
  if (c < 16) return { note: true, choice: b === 3 && c % 2 === 1 }; // the build: every beat
  if (c < 24) return { note: true, choice: b === 2 || (b === 3 && c % 4 === 3) }; // the drive
  if (c < 28) return { note: b === 0 || (b === 2 && c % 2 === 1), choice: b === 2 }; // the breakdown
  return { note: true, choice: b === 2 }; // the climax
}

export class Gauntlet {
  n: number;
  /** the formation's left lane */
  L: number;
  combo = 0;
  bestCombo = 0;
  /** banked steps, paid at the next jump ramp */
  pending = 0;
  phase: Phase = 'countin';
  /** the downbeat the gauntlet (re)starts on */
  restartAt: number;
  /** where in the phrases the restart beat is */
  private posBase = 0;
  readonly rows = new Map<number, Row>();
  private actions = new Map<number, Action>();
  /** the last beat whose on-beat work is done, and the last one judged */
  private ticked: number;
  private judged: number;
  /** the lane the chart expects the formation in after the last row placed */
  private pathL: number;
  private placedTo: number;
  private rng: Rng;
  smashes = 0;
  peak: number;

  constructor(
    public knobs: Knobs,
    /** the beat grid: beat k at t0 + k × period (beat 0 a downbeat) */
    public t0: number,
    public period: number,
    seed = 1,
    /** the first beat that may have started */
    firstBeat = 0,
  ) {
    this.n = Math.max(2, Math.min(MAX_SCORE, Math.round(knobs.start)));
    this.peak = this.n;
    this.rng = makeRng(seed);
    this.L = Math.max(0, Math.floor((knobs.lanes - widthOf(this.n)) / 2));
    this.ticked = firstBeat - 1;
    this.judged = firstBeat - 1;
    // The first count-in: four beats, the gauntlet from the downbeat after them.
    this.restartAt = Math.ceil((firstBeat + 4) / 4) * 4;
    this.pathL = this.L;
    this.placedTo = this.restartAt - 1;
  }

  get width(): number {
    return widthOf(this.n);
  }

  beatTime(k: number): number {
    return this.t0 + k * this.period;
  }

  beatAt(t: number): number {
    return Math.round((t - this.t0) / this.period);
  }

  /** the window in seconds, never more than 45% of a beat (so a swipe belongs to one beat) */
  get windowS(): number {
    return Math.min(this.knobs.window / 1000, this.period * 0.45);
  }

  /** A lane clamped so that a run `w` lanes wide from it stays on the road. */
  clampLane(x: number, w: number): number {
    return Math.max(0, Math.min(this.knobs.lanes - w, x));
  }

  /** How wide a row's gap is now: the formation, or (on a choice) the wider of n + 1 and n − 1 (n fits only if no wider). */
  gapWidth(row: Row): number {
    if (row.kind === 'shift') return this.width;
    const n = row.base ?? this.n;
    return Math.max(widthOf(n + 1), widthOf(Math.max(2, n - 1)));
  }

  /** Where a row's gap starts: where it was placed, moved only by the road's edge. `w`: the formation's width to fit. */
  gapLeft(row: Row, w = this.width): number {
    if (row.kind === 'shift') return this.clampLane(row.target, w);
    // A choice's gap starts where the formation, pushed by the edge as the gap would be, starts (so n ± 1 sit in it).
    return Math.min(this.clampLane(row.target, this.gapWidth(row)), this.clampLane(row.target, w));
  }

  /** The lanes of a row's poles now (everything outside its gap). */
  poleLanes(row: Row): number[] {
    const w = this.gapWidth(row);
    const g = this.gapLeft(row);
    const out: number[] = [];
    for (let i = 0; i < this.knobs.lanes; i++) if (i < g || i >= g + w) out.push(i);
    return out;
  }

  /** The formation a choice row's band is shaped for, and where it sits (as the formation would, inside the gap). */
  bandOf(row: Row): { n: number; left: number } | null {
    if (row.kind !== 'choice') return null;
    const n = Math.max(2, (row.base ?? this.n) + row.answer);
    const g = this.gapLeft(row);
    const w = this.gapWidth(row);
    return { n, left: Math.max(g, Math.min(g + w - widthOf(n), this.clampLane(this.L, widthOf(n)))) };
  }

  /** Place rows up to beat `k` (the page calls this with the farthest beat it can show). */
  placeUpTo(k: number): void {
    while (this.placedTo < k) {
      const beat = ++this.placedTo;
      if (beat < this.restartAt) continue;
      const pos = this.posBase + beat - this.restartAt;
      const { note, choice } = noteAt(this.knobs.density, pos);
      if (!note) continue;
      const lanes = this.knobs.lanes;
      // Room for the widest the formation is likely to be, so the gap is never pinned to an edge for long.
      const w = this.width;
      if (choice && rand(this.rng) < 0.85) {
        this.rows.set(beat, { kind: 'choice', beat, answer: rand(this.rng) < 0.5 ? -1 : 1, target: this.pathL });
        continue;
      }
      let dir: -1 | 1 = rand(this.rng) < 0.5 ? -1 : 1;
      // Room for a formation up to seven wide (the widest one in twenty-odd at these numbers), so the gaps are seldom
      // pressed against the right-hand edge as the number changes.
      const hi = Math.max(0, lanes - Math.max(w, Math.min(7, lanes - 3)));
      // one lane at a time, always: back towards the room there is when outside it
      if (this.pathL + dir < 0 || this.pathL + dir > hi) dir = this.pathL + dir < 0 ? 1 : -1;
      // drift back towards the middle when far out, so it does not hug one side
      const mid = hi / 2;
      if (Math.abs(this.pathL - mid) > lanes / 3 && rand(this.rng) < 0.6) dir = this.pathL > mid ? -1 : 1;
      this.pathL = Math.max(0, this.pathL + dir);
      const every = Math.max(1, Math.round(this.knobs.rampEvery)) * 4;
      this.rows.set(beat, { kind: 'shift', beat, dir, target: this.pathL, ramp: pos % every === 0 });
    }
  }

  /** the early allowance in seconds, never more than 70% of a beat */
  get earlyS(): number {
    return Math.min(this.knobs.early / 1000, this.period * 0.7);
  }

  /**
   * A swipe at time t (the music's clock, as heard). It belongs to the next row not yet played (or one whose beat is
   * less than the window gone): within the window of that row's beat it counts, perfect or good; earlier, up to the
   * early allowance, it counts (good) if it is the move the row wants. Otherwise it moves you at once and earns nothing.
   */
  swipe(s: Swipe, t: number): BeatEvent[] {
    const win = this.windowS;
    let row: Row | undefined;
    for (const r of this.rows.values())
      if (r.beat > this.judged && this.beatTime(r.beat) >= t - win) {
        row = r;
        break;
      }
    if (row && !this.actions.has(row.beat)) {
      const off = t - this.beatTime(row.beat);
      const wants = row.kind === 'choice' ? s === 'up' || s === 'down' : s === (row.dir < 0 ? 'left' : 'right');
      if (Math.abs(off) <= win || (wants && off < 0 && off >= -this.earlyS)) {
        const a: Action = { swipe: s, off, applied: false };
        this.actions.set(row.beat, a);
        // A lane change moves the bikes at once (the gaps are fixed, so nothing ahead moves); up or down on a choice
        // is held until its beat has ticked, so the gap is shaped for n as it was.
        if (row.kind === 'shift' || this.ticked >= row.beat) {
          a.applied = true;
          return [this.apply(s, true)];
        }
        return [];
      }
    }
    return [this.apply(s, false)];
  }

  private apply(s: Swipe, snapped: boolean): BeatEvent {
    const lanes = this.knobs.lanes;
    const before = this.L;
    if (s === 'left' || s === 'right') this.L = Math.max(0, Math.min(lanes - this.width, this.L + (s === 'left' ? -1 : 1)));
    else this.setN(this.n + (s === 'up' ? 1 : -1));
    // In the breather and the count-in the gauntlet ahead follows you, so it starts from wherever you are.
    // (Not on the last beat before the restart: a swipe early for the first row must not move it.)
    if (this.phase !== 'play' && this.ticked < this.restartAt - 1 && this.L !== before) this.follow(this.L - before);
    return { type: 'move', swipe: s, snapped };
  }

  /** Move every row not yet played, and the chart's path, by `d` lanes (only outside play). */
  private follow(d: number): void {
    for (const r of this.rows.values()) if (r.beat > this.judged) r.target += d;
    this.pathL += d;
  }

  private setN(v: number): void {
    const w0 = this.width;
    this.n = Math.max(2, Math.min(MAX_SCORE, v));
    this.peak = Math.max(this.peak, this.n);
    this.L = this.clampLane(this.L, this.width);
    if (this.width !== w0) {
      this.prevWidth = w0;
      this.widthChangedAt = this.ticked;
    }
  }
  /** the width before the last change, and the beat it changed on (a gap shown for the old width is still honoured) */
  private prevWidth = 1;
  private widthChangedAt = -10;

  /** Run the clock to `now`: early swipes land on their beats, the bank is paid, rows are judged. */
  update(now: number): BeatEvent[] {
    const ev: BeatEvent[] = [];
    const win = this.windowS;
    // Each beat's on-beat work at its time, then its judgement once its window has passed (before the next beat).
    for (;;) {
      if (this.ticked === this.judged) {
        if (this.beatTime(this.ticked + 1) > now) break;
        const k = ++this.ticked;
        const downbeat = k % 4 === 0;
        if (this.phase === 'breather' && k >= this.restartAt - 4) this.phase = 'countin';
        if (k === this.restartAt) {
          this.phase = 'play';
          this.lastRestart = k;
          ev.push({ type: 'restart', beat: k });
        }
        const strong = this.phase === 'countin' && k >= this.restartAt - 4;
        ev.push({ type: 'beat', beat: k, downbeat, strong });
        const row = this.rows.get(k);
        if (row?.kind === 'choice') row.base = this.n;
        const a = this.actions.get(k);
        if (a && !a.applied) {
          a.applied = true;
          ev.push(this.apply(a.swipe, true));
        }
      } else {
        if (this.beatTime(this.judged + 1) + win > now) break;
        const k = this.judged + 1;
        this.judge(k, ev);
        this.rows.delete(k);
        this.judged = k;
        this.actions.delete(k);
      }
    }
    return ev;
  }

  private pay(k: number): BeatEvent {
    const from = this.n;
    const steps = this.pending;
    this.pending = 0;
    const v = applyReward(from, this.knobs.reward, steps);
    this.setN(this.knobs.reward.startsWith('×') ? landing(v) : v);
    return { type: 'paid', beat: k, from, to: this.n, steps };
  }

  private judge(k: number, ev: BeatEvent[]): void {
    const row = this.rows.get(k);
    if (!row || this.phase !== 'play') return;
    const a = this.actions.get(k);
    const timing: Judge = !a ? 'miss' : Math.abs(a.off) <= this.knobs.perfect / 1000 ? 'perfect' : 'good';
    // What is in the way now, after the swipe. If the formation's width changed on this beat or the one before, the
    // gap as it was shown for the old width counts too (at the road's edge the two can differ by a lane).
    const gw = this.gapWidth(row);
    const lefts = [this.gapLeft(row)];
    if (this.widthChangedAt >= k - 1) lefts.push(this.gapLeft(row, this.prevWidth));
    let hit: number[] = [];
    for (const g of lefts) {
      const h: number[] = [];
      for (let i = this.L; i < this.L + this.width; i++) if (i < g || i >= g + gw) h.push(i);
      if (h.length === 0 || hit.length === 0 || h.length < hit.length) hit = h;
      if (h.length === 0) break;
    }
    if (hit.length > 0) {
      ev.push({ type: 'judged', beat: k, row: row.kind, judge: 'miss', rewarded: false, streak: false });
      this.smash(k, hit, ev);
      return;
    }
    // A shift the edge of the road has taken away (the formation grew against it): nothing to play.
    if (row.kind === 'shift' && !a && this.gapLeft(row) === this.clampLane(this.gapLeft(row) - row.dir, this.width)) {
      this.rideRamp(row, k, ev);
      return;
    }
    const right = row.kind === 'shift' ? a?.swipe === (row.dir < 0 ? 'left' : 'right') : a?.swipe === (row.answer > 0 ? 'up' : 'down');
    const rewarded = right && timing !== 'miss';
    let streak = false;
    if (rewarded) {
      this.combo++;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      streak = this.combo > this.knobs.streakAt;
      this.pending += streak ? this.knobs.streakBonus : 1;
    } else if (row.kind === 'shift') this.combo = 0; // the wrong way on a choice costs nothing, not even the streak
    ev.push({ type: 'judged', beat: k, row: row.kind, judge: rewarded ? timing : 'miss', rewarded, streak });
    this.rideRamp(row, k, ev);
  }

  /** Over a jump ramp (the bikes made the gap it stands in): the bank is paid. */
  private rideRamp(row: Row, k: number, ev: BeatEvent[]): void {
    if (row.kind !== 'shift' || !row.ramp) return;
    const paid = this.pending > 0;
    ev.push({ type: 'ramp', beat: k, paid });
    if (paid) ev.push(this.pay(k));
  }

  private smash(k: number, lanes: number[], ev: BeatEvent[]): void {
    this.smashes++;
    this.combo = 0;
    this.pending = 0;
    if (this.knobs.smashCost > 1) this.setN(Math.round(this.n / this.knobs.smashCost));
    ev.push({ type: 'smash', beat: k, lanes });
    this.phase = 'breather';
    // The breather, then four beats of count-in ending just before a downbeat.
    const after = this.beatAt(this.beatTime(k) + this.knobs.breather) + 4;
    this.restartAt = Math.ceil(after / 4) * 4;
    // Back to the start of the eight-bar section the smash came in.
    this.posBase = Math.floor(Math.max(0, this.posBase + k - this.lastRestart) / 32) * 32;
    for (const b of [...this.rows.keys()]) if (b > k) this.rows.delete(b);
    this.pathL = this.L;
    this.placedTo = this.restartAt - 1;
  }

  private lastRestart = 0;

  /** where the chart is now in its phrases (for the readout) */
  section(k: number): string {
    if (this.phase !== 'play') return this.phase;
    const pos = this.posBase + k - this.restartAt;
    if (this.knobs.density !== 'phrased') return this.knobs.density;
    const bar = Math.floor(pos / 4);
    const c = bar < 32 ? bar : 8 + ((bar - 8) % 24);
    return c < 8 ? 'intro' : c < 16 ? 'build' : c < 24 ? 'drive' : c < 28 ? 'breakdown' : 'climax';
  }
}
