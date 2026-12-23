/** The clouds in the game (src/render/levelSky.ts CloudPlan): the levels' own roads and the rules' own skies, given to the solid. */
import { describe, expect, it } from 'vitest';
import type { CaveRoad } from '../src/render/caveRock';
import { CLOUD_LID, CloudSolid, type Front } from '../src/render/cloudSolid';
import { CLOUD_BUILT, CLOUD_FAR, CLOUD_LAY } from '../src/render/cloudView';
import { GROUND_UNDER } from '../src/render/levelCaves';
import { LAID, LevelRoads, type Road } from '../src/render/levelRoads';
import { CloudPlan, GAME_CLOUDS } from '../src/render/levelSky';
import { CREST_SIGHT, skyAt, stormy } from '../src/sim/hyperspaceLevels';
import { createState, step, type SimState } from '../src/sim/sim';
import { tuning as base } from '../src/sim/tuning';

const LANE = 3;
interface Ridden { s: SimState; roads: LevelRoads; solid: CloudSolid; laid: { r: CaveRoad; at: number }[]; fronts: { f: Front; at: number }[] }
const ride = (seed: number, score: number, seconds: number, each: (q: Ridden) => void) => {
  const t = { ...structuredClone(base), startScore: score, laneCount: 7, noHits: true }, s = createState(seed, t), first = structuredClone(s.factors), roads = new LevelRoads(), laid: Ridden['laid'] = [], fronts: Ridden['fronts'] = [];
  const solid = new CloudSolid(structuredClone(GAME_CLOUDS), seed);
  let plan: CloudPlan | null = null, strip = NaN;
  for (let i = 0; i < seconds * 60; i++) {
    step(s, i % 47 === 0 ? [{ type: 'lane', dir: (i * 7919 + seed) % 3 ? 1 : -1 }] : [], t);
    // (the number held, or splits and arches carry it off)
    if (s.alive && s.score !== score) { s.score = score; s.factors = structuredClone(first); }
    roads.update(s, s.dist, 1 / 60, true, LANE);
    if (!roads.way) continue;
    if (roads.strip !== strip) {
      strip = roads.strip;
      plan = new CloudPlan(roads, LANE, { lay: (r) => { solid.lay(r); laid.push({ r, at: s.dist }); }, forget: (id) => solid.forget(id), front: (f) => { solid.front(f); fronts.push({ f, at: s.dist }); }, passFront: () => solid.passFront() });
    }
    plan!.update(s.dist, s.skies);
    const x = s.hyperspace[0];
    if (x && !x.wipe && x.to === Infinity && s.dist > x.from && roads.on) each({ s, roads, solid, laid, fronts });
  }
};
const EARLY = 210 * 10000000019, LATE = 210 * 10000000030001;

describe('the clouds in the game', () => {
  it('have every road and every change of sky laid before any cloud it shapes is built', { timeout: 60000 }, () => {
    expect(CLOUD_LAY).toBeLessThan(LAID - 30);
    expect(CLOUD_FAR).toBeLessThan(CLOUD_BUILT);
    let roads = 0, skies = 0;
    for (const score of [EARLY, LATE]) for (let seed = 1; seed <= 10; seed++) {
      let i = 0, k = 0;
      ride(seed, score, 75, ({ s, laid, fronts }) => {
        const start = s.hyperspace[0].from;
        for (; i < laid.length; i++) { const { r, at } = laid[i]; if (at < start) continue; roads++; expect(Math.min(...Array.from(r.z, (z) => -z)), `road ${r.id}`).toBeGreaterThan(at + CLOUD_LAY); }
        for (; k < fronts.length; k++) { const { f, at } = fronts[k]; if (at < start) continue; skies++; expect(-f.z).toBeGreaterThan(at + CLOUD_LAY); }
      });
    }
    expect(roads).toBeGreaterThan(40);
    expect(skies).toBeGreaterThan(10);
  });

  it('are where the rules say it is cloudy: over every bolt there may be, and none in the middle of a clear stretch', { timeout: 60000 }, () => {
    let bolts = 0, clear = 0;
    for (let seed = 1; seed <= 14; seed++) {
      let next = 0;
      const seen = new Set<number>();
      ride(seed, LATE, 240, ({ s, roads, solid }) => {
        if (s.dist < next) return;
        next = s.dist + 150;
        for (const p of s.plantings ?? []) {
          if (p.form !== 'bolt' || !p.poles?.length || seen.has(p.id) || p.d > s.dist + 1000 || p.d < s.dist) continue;
          const on = roads.standsOn(p.id, p.d, p.half, p.away, p.x, false);
          if (!on) continue;
          seen.add(p.id);
          bolts++;
          expect(stormy(s, p.d)).toBe(true);
          expect(solid.source(roads.place(on.road, p.x, p.d).x, -p.d), `bolt at ${p.d}`).not.toBeNull();
        }
        const d = s.dist + 700, k = skyAt(s, d);
        if (k?.clear && d > k.from + GAME_CLOUDS.change && d < k.to) { clear++; expect(solid.cover(0, -d)).toBeLessThan(1e-6); }
      });
    }
    expect(bolts).toBeGreaterThan(40);
    expect(clear).toBeGreaterThan(5);
  });

  it('never stand between the riders and what is on their road or either half of the next split, for as long as the rules give', { timeout: 240000 }, () => {
    const bad: string[] = [];
    let lines = 0, inside = 0;
    for (const score of [EARLY, LATE]) for (let seed = 1; seed <= 8; seed++) {
      let next = 0;
      ride(seed, score, 90, ({ s, roads, solid }) => {
        if (s.dist < next) return;
        next = s.dist + 90;
        const own = roads.on!, up = (r: Road, lane: number, d: number, h: number): [number, number, number] => { const p = roads.place(r, lane, d); return [p.x, p.y - roads.ground + GROUND_UNDER + h, -d]; };
        const e0 = own.lanes(s.dist), eye = up(own, (e0.left + e0.right) / 2, s.dist - 13, 5.6), far = CREST_SIGHT * s.speed;
        const ways = own.to < s.dist + far && own.halves ? [own, own.halves.left, own.halves.right] : [own];
        for (const r of ways) for (let d = Math.max(r.from + 1, s.dist + 30); d < Math.min(r.to - 1, s.dist + far); d += 47) {
          const e = r.lanes(d);
          for (const lane of [e.left, e.right]) for (const h of [1, 6]) {
            const at = up(r, lane, d, h);
            if (at[1] < 60 && eye[1] < 60) continue;
            lines++;
            const along = (q: Road, x: number) => roads.place(q, lane, Math.max(q.from, Math.min(q.to - 1, x))).y - roads.ground;
            for (let k = 0.02; k < 1; k += 0.02) {
              const p = at.map((q, i) => eye[i] + (q - eye[i]) * k);
              // (past a crest the road itself hides it, not a cloud)
              const x = s.dist + (d - s.dist) * k;
              if (p[1] < along(x < own.to ? own : r, x) + 0.5) break;
              if (p[1] < CLOUD_LID && solid.solid(p[0], p[1], p[2])) { inside++; bad.push(`seed ${seed} at ${Math.round(s.dist)}: ${r.key} ${Math.round(d - s.dist)} m on, ${h} m up, cloud ${Math.round((d - s.dist) * k)} m on at ${Math.round(p[1])} m (road there ${Math.round(roads.place(own, lane, Math.min(own.to - 1, s.dist + (d - s.dist) * k)).y - roads.ground)})`); break; }
            }
          }
        }
      });
    }
    expect(bad.slice(0, 12), `${inside} of ${lines}`).toEqual([]);
    expect(lines).toBeGreaterThan(5000);
  });
});
