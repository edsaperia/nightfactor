/**
 * The repeat census (question 706, the showroom): over a ride held at each score, which obstacle models a player meets
 * and how often the same one comes back. Every piece is counted once (a two- or three-lane piece by its lead lane), by
 * the variant the catalogue dresses it in (`pickVariant`, as `dressFor` asks) and by that variant's build; riders,
 * running cars, smash walls and columns by their kind. Run with `node scripts/repeat-census.cjs [seconds] [seeds] [scores]`.
 */
import { factorise } from '../src/sim/primes';
import { createState, step, STEP, type Obstacle } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';
import { pickVariant } from '../src/render/obstacleCatalogue';

export interface Repeats {
  seconds: number;
  pieces: number;
  /** pieces by what wears them: a variant's id, or rider, traffic, wall, column:<of> */
  family: Record<string, number>;
  /** pieces by variant and build */
  build: Record<string, number>;
}

function wearer(o: Obstacle): { family: string; build: string } {
  if (o.kind === 'rider') return { family: 'rider', build: 'rider' };
  if (o.wall !== undefined) return { family: 'wall', build: 'wall' };
  if (o.cone) return { family: `column:${o.cone.of}`, build: `column:${o.cone.of}:${o.cls}` };
  if (o.giant) return { family: 'giant-mech', build: `giant:${o.giant}` };
  if (o.trio && o.mech) return { family: 'mech-arch', build: 'mech-arch' };
  const lanes = o.trio ? (o.trio.length as 3 | 4) : o.pair !== undefined ? 2 : 1;
  const lead = o.trio ? o.trio[0] : o.pair !== undefined && o.pairLane !== undefined ? (o.pairLane > o.lane ? o.id : o.pair) : o.id;
  const p = pickVariant(o.level, lead, lanes, o.kind, !!o.arch, o.slant, o.cls, o.stage, !!o.stands);
  if (!p) return { family: `huge-ladder`, build: `huge:${o.level}` };
  return { family: p.variant.id, build: `${p.variant.id}:${p.build}` };
}

export function census(score: number, seed: number, seconds: number): Repeats {
  const t = { ...tuning, startScore: score };
  const s = createState(seed, t);
  const seen = new Set<number>();
  const out: Repeats = { seconds, pieces: 0, family: {}, build: {} };
  const add = (r: Record<string, number>, k: string) => (r[k] = (r[k] ?? 0) + 1);
  for (let i = 0; i < seconds / STEP; i++) {
    s.alive = true;
    if (s.score !== score) {
      s.score = score;
      s.factors = factorise(score);
    }
    step(s, i % 97 === 0 ? [{ type: 'lane', dir: i % 2 ? 1 : -1 }] : [], t);
    for (const o of s.obstacles) {
      if (seen.has(o.id)) continue;
      seen.add(o.id);
      if (o.trio && o.id !== o.trio[0]) continue;
      if (o.pair !== undefined && o.pairLane !== undefined && o.pairLane < o.lane) continue;
      const w = wearer(o);
      out.pieces++;
      add(out.family, w.family);
      add(out.build, w.build);
    }
  }
  return out;
}

export function run(seconds: number, seeds: number[], scores: number[]): Record<number, Repeats> {
  const all: Record<number, Repeats> = {};
  for (const score of scores) {
    const sum: Repeats = { seconds: 0, pieces: 0, family: {}, build: {} };
    for (const seed of seeds) {
      const c = census(score, seed, seconds);
      sum.seconds += c.seconds;
      sum.pieces += c.pieces;
      for (const [k, v] of Object.entries(c.family)) sum.family[k] = (sum.family[k] ?? 0) + v;
      for (const [k, v] of Object.entries(c.build)) sum.build[k] = (sum.build[k] ?? 0) + v;
    }
    all[score] = sum;
  }
  return all;
}
