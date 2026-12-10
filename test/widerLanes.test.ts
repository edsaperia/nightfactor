/**
 * Wider lanes, play unchanged (Ed, 2026-12-06): the lanes widen from 2.4 m to 3.0 m to give the
 * drawing room, and the rules must not notice. Every hit-test across the road is in lanes, so with
 * every width the rules compare against the lane scaled with it, a seeded run is the same at either
 * lane width, step for step: every event, the score, every hit and smash, every bike's and
 * obstacle's position in lanes, and the whole of the state besides.
 *
 * The runs are long and played by a seeded, restless bot (it swipes up a lot, changes lane often,
 * sometimes swipes down), so they take in forks, merges, smash walls, mixed walls, two-lane pieces,
 * jump ramps, hits, wipeouts and respawns; the test checks that they did.
 */
import { describe, expect, it } from 'vitest';
import { createState, step, STEP, type Intent, type SimEvent, type SimState } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';

/** The lane width before (2.4 m) and after (3.0 m). */
const OLD = { ...tuning, laneWidth: 2.4 };
const NEW = { ...tuning, laneWidth: 3.0 };

/** A small seeded generator for the bot, apart from the rules' own. */
function lcg(seed: number): () => number {
  let x = (seed * 2654435761) >>> 0 || 1;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

/** What the bot does this step: a function of its own generator and of what it sees. */
function botIntents(rand: () => number, s: SimState): Intent[] {
  const out: Intent[] = [];
  const r = rand();
  if (r < 0.025) out.push({ type: 'lane', dir: -1 });
  else if (r < 0.05) out.push({ type: 'lane', dir: 1 });
  const q = rand();
  // Up much more than down, so the number climbs (and the formation widens) despite the hits.
  if (q < (s.score < 400 ? 0.03 : 0.012)) out.push({ type: 'shift', delta: 1, side: rand() < 0.5 ? -1 : 1 } as Intent);
  else if (q < 0.04) out.push({ type: 'shift', delta: -1, side: 0 } as Intent);
  return out;
}

interface Tally {
  steps: number;
  fork: number;
  merges: number;
  wallCleared: number;
  walls: number;
  mixedWalls: number;
  twoLane: number;
  jump: number;
  smash: number;
  hit: number;
  crash: number;
  respawn: number;
  nearMiss: number;
  squeeze: number;
  forcedOff: number;
  peak: number;
}

/** Runs one seeded game at both lane widths side by side; returns the first difference, if any. */
function compare(seed: number, startScore: number, seconds: number, a = OLD, b = NEW, tally?: Tally, calm = false): string | null {
  const ta = { ...a, startScore };
  const tb = { ...b, startScore };
  const sa = createState(seed, ta);
  const sb = createState(seed, tb);
  const ra = lcg(seed * 31 + startScore);
  const rb = lcg(seed * 31 + startScore);
  const walls = new Set<number>();
  const pieces = new Set<number>();
  let roadLanes = `${sa.roadLeft}:${sa.roadRight}`;
  const first = JSON.stringify(sa);
  if (first !== JSON.stringify(sb)) return `seed ${seed}, start ${startScore}: the states differ before the first step`;
  for (let i = 0; i < seconds / STEP; i++) {
    // Calm runs: no swipes and no wipeouts (as test/variety.test.ts rides), the way mixed walls come.
    if (calm) sa.alive = sb.alive = true;
    const ia = calm ? [] : botIntents(ra, sa);
    const ib = calm ? [] : botIntents(rb, sb);
    const ea: SimEvent[] = step(sa, ia, ta);
    const eb: SimEvent[] = step(sb, ib, tb);
    const ja = JSON.stringify(ea);
    const jb = JSON.stringify(eb);
    if (ja !== jb) return `seed ${seed}, start ${startScore}, step ${i} (t ${sa.time.toFixed(2)} s, score ${sa.score} / ${sb.score}): events differ\n  2.4 m: ${ja.slice(0, 300)}\n  3.0 m: ${jb.slice(0, 300)}`;
    const xa = JSON.stringify(sa);
    const xb = JSON.stringify(sb);
    if (xa !== xb) return `seed ${seed}, start ${startScore}, step ${i}: states differ (score ${sa.score} / ${sb.score}, lane ${sa.leadX} / ${sb.leadX})`;
    if (tally) {
      tally.steps++;
      tally.peak = Math.max(tally.peak, sa.score);
      for (const e of ea) {
        if (e.type in tally) (tally as unknown as Record<string, number>)[e.type]++;
      }
      for (const w of sa.walls) {
        if (!walls.has(w.id)) {
          walls.add(w.id);
          tally.walls++;
          if (w.gate) tally.mixedWalls++;
        }
      }
      for (const o of sa.obstacles) {
        if (o.pair !== undefined && !pieces.has(Math.min(o.id, o.pair))) {
          pieces.add(Math.min(o.id, o.pair));
          tally.twoLane++;
        }
      }
      const lanes = `${sa.roadLeft}:${sa.roadRight}`;
      if (lanes !== roadLanes && sa.fork === null) tally.merges++;
      roadLanes = lanes;
    }
  }
  return null;
}

/** Calm runs crowd the walls in (as test/variety.test.ts does), for the mixed walls. */
const CROWDED = { wallGapMin: 6, wallGapMax: 8, wallFirstRow: 4, wallFirstSpread: 2 };
const SEEDS = [1, 3, 7, 42, 77, 1234, 5, 9]; // (5 added 2026-12-10: with the obstacle ladders stretched to a trillion these runs met fewer jumps; 9 the same day, with moving traffic)
const STARTS = [2, 7, 13, 30, 360, 30030];
/** Seconds per run: long enough for several forks, walls and ramps at every pace. */
const SECONDS = 150;

describe('wider lanes: play is exactly unchanged (Ed, 2026-12-06)', () => {
  it('the game rides on 3.0 m lanes', () => {
    expect(tuning.laneWidth).toBe(3.0);
  });

  it('every seeded run is the same at 2.4 m and 3.0 m, step for step', () => {
    const tally: Tally = {
      steps: 0, fork: 0, merges: 0, wallCleared: 0, walls: 0, mixedWalls: 0, twoLane: 0, jump: 0, smash: 0, hit: 0,
      crash: 0, respawn: 0, nearMiss: 0, squeeze: 0, forcedOff: 0, peak: 0,
    };
    const diffs: string[] = [];
    for (const seed of SEEDS) {
      for (const start of STARTS) {
        const d = compare(seed, start, SECONDS, OLD, NEW, tally);
        if (d) diffs.push(d);
      }
      const d = compare(seed, 2, 240, { ...OLD, ...CROWDED }, { ...NEW, ...CROWDED }, tally, true);
      if (d) diffs.push(d);
    }
    expect(diffs.slice(0, 3).join('\n')).toBe('');
    // The runs went everywhere the rules can go.
    console.log(`wider lanes proof: ${SEEDS.length * (STARTS.length + 1)} runs, ${tally.steps} steps each way`, JSON.stringify(tally));
    expect(tally.steps).toBe(SEEDS.length * (STARTS.length * Math.ceil(SECONDS / STEP) + Math.ceil(240 / STEP)));
    expect(tally.fork).toBeGreaterThan(20);
    expect(tally.merges).toBeGreaterThan(20);
    expect(tally.walls).toBeGreaterThan(20);
    expect(tally.mixedWalls).toBeGreaterThan(2);
    expect(tally.wallCleared).toBeGreaterThan(2);
    expect(tally.twoLane).toBeGreaterThan(20);
    // (11 before long vehicles on a diagonal, 2026-12-10: their lanes' rows shift a jump or two)
    expect(tally.jump).toBeGreaterThan(8);
    expect(tally.smash).toBeGreaterThan(100);
    expect(tally.hit).toBeGreaterThan(50);
    expect(tally.crash).toBeGreaterThan(5);
    expect(tally.respawn).toBeGreaterThan(5);
    expect(tally.nearMiss).toBeGreaterThan(100);
  }, 120_000);

  it('the comparison does see a change to a hit-box across the road', () => {
    // A guard on the guard: make the bikes' own hit-box narrower, about as much as a naive widening (the
    // lane alone) made a car's hit-box in lanes, and the same comparison must find a difference.
    const narrower = { ...NEW, bikeHalfWidth: 0.1 };
    let found = 0;
    for (const seed of SEEDS) if (compare(seed, 30, 150, OLD, narrower)) found++;
    expect(found).toBeGreaterThan(0);
  }, 60_000);
});
