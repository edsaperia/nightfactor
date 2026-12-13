/**
 * A census of the mechs a player meets (Ed, 2026-12-13: "I don't see larger mechs", "I don't see mechs raise their feet
 * to open lanes"): the number held at each score, every piece counted once by how many lanes its mech spans (mechSpan),
 * the giants by shape, and every foot that moves (a `lift` or `stomp` event, as the rules fire it), with what carried it
 * (a walker, a giant, a standing mech). Run with `node scripts/mech-census.cjs [seconds] [seeds from-to] [scores]`.
 */
import { factorise } from '../src/sim/primes';
import { createState, step, STEP, type Obstacle } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';
import { mechSpan } from '../src/render/obstacleCatalogue';

export interface Census {
  seconds: number;
  pieces: number;
  /** mech pieces by span, 1 to 5 */
  span: number[];
  /** giants by shape, 3 to 5 */
  giants: number[];
  /** three-lane mech arches (rules 22) */
  arches: number;
  /** feet placed, by kind and carrier */
  placed: Record<string, number>;
  /** foot moves fired (the rules' lift and stomp events), by kind and carrier */
  fired: Record<string, number>;
}

const carrier = (o: Obstacle): string => (o.giant ? 'giant' : o.walk ? 'walker' : 'standing');

export function census(score: number, seed: number, seconds: number, over: Partial<typeof tuning> = {}): Census {
  const keep = { ...tuning };
  // (the drawing reads the live tuning, as a replay sets it)
  Object.assign(tuning, over);
  const t = { ...tuning, startScore: score };
  const s = createState(seed, t);
  const seen = new Set<number>();
  const feet = new Set<object>();
  const out: Census = { seconds, pieces: 0, span: [0, 0, 0, 0, 0, 0], giants: [0, 0, 0, 0, 0, 0], arches: 0, placed: {}, fired: {} };
  const add = (r: Record<string, number>, k: string) => (r[k] = (r[k] ?? 0) + 1);
  for (let i = 0; i < seconds / STEP; i++) {
    s.alive = true;
    if (s.score !== score) {
      s.score = score;
      s.factors = factorise(score);
    }
    const events = step(s, i % 97 === 0 ? [{ type: 'lane', dir: i % 2 ? 1 : -1 }] : [], t);
    for (const e of events) if ((e.type === 'lift' || e.type === 'stomp') && 'obstacle' in e) add(out.fired, `${e.type}:${carrier((e as { obstacle: Obstacle }).obstacle)}`);
    for (const o of s.obstacles) {
      if (o.foot && !feet.has(o.foot)) {
        feet.add(o.foot);
        add(out.placed, `${o.foot.kind}:${carrier(o)}`);
      }
      if (seen.has(o.id)) continue;
      seen.add(o.id);
      if (o.trio && o.id !== o.trio[0]) continue;
      if (o.pair !== undefined && o.pairLane !== undefined && o.pairLane < o.lane) continue;
      if (o.kind === 'rider' || o.kind === 'traffic' || o.wall !== undefined || o.cone) continue;
      out.pieces++;
      out.span[mechSpan(o)]++;
      if (o.giant) out.giants[o.giant]++;
      if (o.mech) out.arches++;
    }
  }
  Object.assign(tuning, keep);
  return out;
}

export function run(seconds: number, seeds: number[], scores: number[], over: Partial<typeof tuning> = {}): Record<number, Census> {
  const all: Record<number, Census> = {};
  for (const score of scores) {
    const sum: Census = { seconds: 0, pieces: 0, span: [0, 0, 0, 0, 0, 0], giants: [0, 0, 0, 0, 0, 0], arches: 0, placed: {}, fired: {} };
    for (const seed of seeds) {
      const c = census(score, seed, seconds, over);
      sum.seconds += c.seconds;
      sum.pieces += c.pieces;
      sum.arches += c.arches;
      c.span.forEach((v, i) => (sum.span[i] += v));
      c.giants.forEach((v, i) => (sum.giants[i] += v));
      for (const [k, v] of Object.entries(c.placed)) sum.placed[k] = (sum.placed[k] ?? 0) + v;
      for (const [k, v] of Object.entries(c.fired)) sum.fired[k] = (sum.fired[k] ?? 0) + v;
    }
    all[score] = sum;
  }
  return all;
}
