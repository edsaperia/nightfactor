/**
 * How many of the pieces on the road are mechs (Ed, 2026-12-12, questions 607 and 608: every mech spans two to five
 * lanes): the number held at each score for `seconds`, every piece placed counted once (a pair, a three-lane piece or a
 * giant as one), and how many lanes the mechs among them take. Run with `node scripts/mech-share.cjs [seconds] [seeds]`.
 */
import { factorise } from '../src/sim/primes';
import { createState, step, STEP, type Obstacle } from '../src/sim/sim';
import { tuning, type Tuning } from '../src/sim/tuning';
import { mechSpan } from '../src/render/obstacleCatalogue';

export interface Share {
  pieces: number;
  mechs: number;
  /** mech pieces by how many lanes they take (1 to 5) */
  byLanes: number[];
}

export function share(score: number, t: Tuning, seconds: number, seed: number): Share {
  const s = createState(seed, { ...t, startScore: score });
  const seen = new Set<number>();
  const out: Share = { pieces: 0, mechs: 0, byLanes: [0, 0, 0, 0, 0, 0] };
  const count = (o: Obstacle) => {
    // one count a piece: a pair by its lower lane, a three-lane piece or a giant by its first id
    if (o.trio && o.id !== o.trio[0]) return;
    if (o.pair !== undefined && o.pairLane !== undefined && o.pairLane < o.lane) return;
    if (o.kind === 'rider' || o.kind === 'traffic' || o.wall !== undefined || o.cone) return;
    out.pieces++;
    const n = mechSpan(o);
    if (n) {
      out.mechs++;
      out.byLanes[n]++;
    }
  };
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
      count(o);
    }
  }
  return out;
}

export function report(seconds: number, seeds: number[], sets: [string, Partial<Tuning>][], scores: number[]): string {
  const lines = ['| score | ' + sets.map(([n]) => `${n}: mechs / pieces (lanes 1·2·3·4·5)`).join(' | ') + ' |', '| --- |' + sets.map(() => ' --- |').join('')];
  const totals = sets.map(() => ({ pieces: 0, mechs: 0, byLanes: [0, 0, 0, 0, 0, 0] }));
  for (const score of scores) {
    const cells = sets.map(([, over], k) => {
      const sum: Share = { pieces: 0, mechs: 0, byLanes: [0, 0, 0, 0, 0, 0] };
      for (const seed of seeds) {
        const keep = { ...tuning };
        // (the drawing reads the live tuning, as a replay sets it)
        Object.assign(tuning, over);
        const r = share(score, { ...tuning }, seconds, seed);
        Object.assign(tuning, keep);
        sum.pieces += r.pieces;
        sum.mechs += r.mechs;
        r.byLanes.forEach((v, i) => (sum.byLanes[i] += v));
      }
      totals[k].pieces += sum.pieces;
      totals[k].mechs += sum.mechs;
      sum.byLanes.forEach((v, i) => (totals[k].byLanes[i] += v));
      return `${sum.mechs} / ${sum.pieces} = ${((100 * sum.mechs) / Math.max(1, sum.pieces)).toFixed(1)}% (${sum.byLanes.slice(1).join('·')})`;
    });
    lines.push(`| ${score} | ${cells.join(' | ')} |`);
  }
  lines.push(`| all | ${totals.map((s) => `${s.mechs} / ${s.pieces} = ${((100 * s.mechs) / Math.max(1, s.pieces)).toFixed(1)}% (${s.byLanes.slice(1).join('·')})`).join(' | ')} |`);
  return lines.join('\n');
}
