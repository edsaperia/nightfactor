/**
 * Fair warning on hyperspace's levels (Ed, 2026-12-22, on the horizon and the floor; the coordinator's brief: "Where a crest or a
 * bend now really hides the road ahead, no obstacle, split or arch may first show nearer than the fairness distances already
 * set"): the roads and the ground are solid, so what stands past a crest is hidden until the line from the camera clears it.
 */
import { describe, expect, it } from 'vitest';
import { clusterHeights } from '../src/render/crystalTree';
import { groveKnobs } from '../src/render/grove';
import { LevelRoads, type Road } from '../src/render/levelRoads';
import { CLIMB_SIGHT } from '../src/sim/hyperspaceLevels';
import { createState, step, type SimState } from '../src/sim/sim';
import { tuning as base } from '../src/sim/tuning';

/** the camera: behind the lead bike and over the road, metres (view.ts, a tall phone; a wide screen's is a little lower) */
const BACK = 13.4, OVER = 5.6;
/** how high the road `r` (and the one it comes from) is at d */
const high = (r: Road, d: number) => r.at(d, 1) + r.at(d, 2);
/** whether a point `up` metres over the road `r` at d is seen from the camera at `dist`, the road and the ground between them solid */
function seen(roads: LevelRoads, r: Road, dist: number, d: number, up: number): boolean {
  const cam = high(r, dist) + OVER - roads.steep(dist) * BACK, at = high(r, d) + up, from = dist - BACK;
  for (let x = dist + 2; x < d - 4; x += 6) {
    const line = cam + ((at - cam) * (x - from)) / (d - from), road = high(r, x);
    if (line < road) return false;
    // (the ground, but where the road itself is cut through it)
    if ((line - roads.ground) * (cam - roads.ground) < 0 && Math.abs(road - roads.ground) > 32) return false;
  }
  return true;
}

export function warnings(seeds: number[], score: number): { least: Map<string, { s: number; m: number; at: string }>; n: number } {
  const least = new Map<string, { s: number; m: number; at: string }>();
  let n = 0;
  for (const seed of seeds) {
    const t = { ...base, startScore: score, noHits: true };
    const s: SimState = createState(seed, t), roads = new LevelRoads();
    // (each thing ahead on a road the bikes may ride, and since when it has been in sight without a break)
    const since = new Map<string, { dist: number; time: number; road: string; what: string; d: number }>();
    const past = new Set<string>();
    for (let i = 0; i < 60 * 70; i++) {
      step(s, i % 47 === 0 ? [{ type: 'lane', dir: (i * 7919 + seed) % 3 ? 1 : -1 }] : [], t);
      roads.update(s, s.dist, 1 / 60, true, 3);
      const x = s.hyperspace[0];
      if (!s.alive || !roads.on || !x || x.wipe || x.to !== Infinity || s.dist < x.from) { since.clear(); continue; }
      if (i % 3) continue;
      const things: { key: string; what: string; d: number; up: number; road: Road }[] = [];
      for (const pl of s.plantings ?? []) {
        if (!pl.poles || pl.away !== undefined || pl.d < s.dist) continue;
        const g = Math.max(0, Math.min(1, (groveKnobs.plantAt - (pl.d - s.dist)) / (groveKnobs.plantAt - groveKnobs.grownAt)));
        // (seen once two fifths of what there is of it by now is)
        const up = 0.6 * (pl.form === 'bolt' ? 150 : pl.form === 'crystals' ? clusterHeights(g)[0] : Math.max(3, 60 * g));
        const road = roads.roadOf(pl.d, pl.half, undefined);
        if (road) things.push({ key: `p${pl.id}`, what: pl.form!, d: pl.d, up, road });
      }
      if (s.fork?.free) things.push({ key: `f${s.fork.d}`, what: 'split', d: s.fork.d, up: 0.3, road: roads.on });
      for (const r of s.ramps) if (r.arch && !r.passed && r.away === undefined && r.d > s.dist && r.d < s.dist + 640) {
        const half = s.fork && r.d > s.fork.d ? (r.lane > s.fork.boundary ? 'right' as const : 'left' as const) : undefined;
        things.push({ key: `a${r.id}`, what: 'arch', d: r.d, up: (r.span ?? 4) * 1.5, road: roads.roadOf(r.d, half, undefined)! });
      }
      for (const q of things) {
        if (past.has(q.key)) continue;
        if (seen(roads, q.road, s.dist, q.d, q.up)) { if (!since.has(q.key)) since.set(q.key, { dist: s.dist, time: s.time, road: q.road.key, what: q.what, d: q.d }); }
        else since.delete(q.key);
      }
      for (const [k, w] of since) if (w.d <= s.dist + s.speed * 0.06) {
        since.delete(k);
        past.add(k);
        const gone = roads.on.level(w.d), name = `${w.what} on level ${Number.isInteger(gone) ? gone : `${Math.floor(gone)}-${Math.ceil(gone)}`}`;
        n++;
        // (by the speed it is reached at)
        const m = w.d - w.dist, sec = m / s.speed, was = least.get(name);
        if (!was || sec < was.s) least.set(name, { s: sec, m, at: `seed ${seed}, ${Math.round(w.d)} m, ${Math.round(s.speed)} m/s` });
      }
    }
  }
  return { least, n };
}

describe('fair warning on the levels', () => {
  it('gives every obstacle, split and arch at least the least already set for what comes into view on a climb, crests and all', { timeout: 60000 }, () => {
    for (const score of [1000000000039, 30000000000011, 4000000000000037]) {
      const { least, n } = warnings([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], score);
      expect(n).toBeGreaterThan(100);
      const node = (globalThis as unknown as { process: { env: Record<string, string | undefined>; stderr: { write(x: string): void } } }).process;
      // (WARN=1 npx vitest run test/levelsWarning.test.ts lists the least of each)
      if (node.env.WARN) node.stderr.write(`${score}\n${[...least].sort().map(([k, v]) => `  ${k}: ${v.s.toFixed(2)} s, ${v.m.toFixed(0)} m (${v.at})`).join('\n')}\n`);
      for (const [k, v] of least) expect(v.s, `${k}: ${v.at}`).toBeGreaterThan(CLIMB_SIGHT);
    }
  });
});
