/** The caves in the game (src/render/levelCaves.ts): the levels' own roads as the rules lay them, given to the rock. */
import { afterEach, describe, expect, it } from 'vitest';
import { LEVELS } from '../src/render/levelLook';
import { UNBALANCED } from '../src/replay';
import { CAVE_REACH, CaveRock, STATION, type CaveRoad } from '../src/render/caveRock';
import { buildCaveTile, TILE } from '../src/render/caveMesh';
import { CavePlan, GAME_CAVES, GROUND_UNDER } from '../src/render/levelCaves';
import { LevelRoads } from '../src/render/levelRoads';
import { createState, step, type SimState } from '../src/sim/sim';
import { tuning as base, type Tuning } from './onLevels';

const CAVE_BUILT = 1040; // caves.ts, which needs a browser
const LANE = 3;
interface Ridden { s: SimState; roads: LevelRoads; rock: CaveRock; laid: { r: CaveRoad; at: number }[] }
const ride = (seed: number, score: number, seconds: number, each: (q: Ridden, i: number) => void, over: Partial<Tuning> = {}) => {
  const t: Tuning = { ...structuredClone(base), startScore: score, noHits: true, ...over };
  LEVELS.heights = t.levelHeights;
  const s = createState(seed, t), roads = new LevelRoads(), laid: Ridden['laid'] = [];
  const rock = new CaveRock(GAME_CAVES, seed);
  let plan: CavePlan | null = null, strip = NaN;
  for (let i = 0; i < seconds * 60; i++) {
    step(s, i % 47 === 0 ? [{ type: 'lane', dir: (i * 7919 + seed) % 3 ? 1 : -1 }] : [], t);
    roads.update(s, s.dist, 1 / 60, true, LANE);
    if (!roads.way) continue;
    if (roads.strip !== strip) { strip = roads.strip; plan = new CavePlan(roads, LANE, seed, (r) => { rock.lay(r); laid.push({ r, at: s.dist }); }, (id) => rock.forget(id)); }
    plan!.update(s.dist);
    const x = s.hyperspace[0];
    if (x && !x.wipe && x.to === Infinity && s.dist > x.from && roads.on) each({ s, roads, rock, laid }, i);
  }
};

afterEach(() => { LEVELS.heights = true; });

describe('the caves in the game', () => {
  it('have every road and hollow laid before any rock near it is built', { timeout: 60000 }, () => {
    let n = 0, bare = 0, rifts = 0, long = 0;
    // (and with the longest roads there may be, question 750: 25 s to the next split at the top speed, given a piece at a time)
    for (const score of [1000000000039, 30000000000011, 8900000000000159]) for (let seed = 1; seed <= 6; seed++) {
      let from = 0;
      ride(seed, score, 45, ({ laid, s, roads }) => {
        long = Math.max(long, roads.on!.to === Infinity ? 0 : roads.on!.to - roads.on!.from);
        const start = s.hyperspace[0].from;
        for (; from < laid.length; from++) {
          const { r, at } = laid[from], first = Math.min(...Array.from(r.z, (z) => -z));
          if (at < start) continue;
          n++;
          if (r.bare) bare++;
          if (r.gap) rifts++;
          // (what it shapes: along its own cross-sections, and the land's flat round its ends or its rim)
          const reach = r.bare ? (r.bare.runs ? 0 : CAVE_REACH / 2) : 0;
          expect(first - reach, `${r.bare ? 'hollow' : 'road'} ${r.id} laid at ${at}`).toBeGreaterThan(at + CAVE_BUILT + TILE);
          expect(first + 2600).toBeGreaterThan(Math.max(...Array.from(r.z, (z) => -z)));
        }
      }, score > 1e15 ? { splitSeconds: [15, 25] } : {});
    }
    expect(n).toBeGreaterThan(200);
    expect(bare).toBeGreaterThan(80);
    expect(rifts).toBeGreaterThan(2);
    expect(long).toBeGreaterThan(6000);
  });

  it('leave every lane of every road clear, with ground under the ones on it, and the openings of a ravine just where its road stops', { timeout: 120000 }, () => {
    let below = 0, on = 0, gaps = 0;
    const bad: string[] = [];
    for (let seed = 1; seed <= 12; seed++) {
      let next = 0;
      ride(seed, seed % 2 ? 1000000000039 : 30000000000011, 40, ({ s, roads, rock }) => {
        if (s.dist < next) return;
        next = s.dist + 260;
        for (const r of roads.roads) {
          if (r.bare) continue;
          const rifts = r.part.flatMap((p) => p.rifts ?? []);
          for (let d = Math.max(r.from + 1, s.dist + 20); d < Math.min(r.to - 1, s.dist + 700); d += 33) {
            const e = r.lanes(d);
            for (let lane = e.left - 0.4; lane <= e.right + 0.41; lane += (e.right - e.left + 0.8) / 6) {
              const p = roads.place(r, lane, d), y = p.y - roads.ground + GROUND_UNDER;
              if (y > 60) continue;
              for (const up of [0, 2, 6]) if (rock.solid(p.x, y + up, -d)) bad.push(`seed ${seed}: rock ${up} m over ${r.key} at ${Math.round(d)}`);
              if (y < 0) { below++; continue; }
              if (y > 8) continue;
              const gap = rifts.some((q) => d > q.from && d < q.to);
              if (rifts.some((q) => Math.abs(d - q.from) < 8 || Math.abs(d - q.to) < 8)) continue;
              if (rock.solid(p.x, -4, -d) === gap) bad.push(`seed ${seed}: ${gap ? 'ground in the gap of' : 'no ground under'} ${r.key} at ${Math.round(d)}`);
              if (gap) gaps++; else on++;
            }
          }
        }
      });
    }
    expect(bad.slice(0, 8)).toEqual([]);
    expect(below).toBeGreaterThan(2000);
    expect(on).toBeGreaterThan(2000);
    expect(gaps).toBeGreaterThan(30);
  });

  it('hold the ground right up to a ravine\'s edges, whatever else is open there', { timeout: 60000 }, () => {
    const bad: string[] = [];
    let edges = 0, near = 0;
    // (each with another ravine or cave open at one of its edges: the road's end hung up to 4 m out over it)
    for (const [seed, score, at, beside] of [[1094, 30000000000011, 9954, true], [1161, 1000000000039, 6772, false], [1205, 8900000000000159, 8709, false], [1742, 30000000000011, 3928, false], [1812, 30000000000011, 6402, true]] as const) {
      const seen = new Set<number>();
      // (these seeds' ground, as it was before rules 33)
      const was: Partial<Tuning> = { hyperspaceClear: false, ...structuredClone(UNBALANCED) };
      ride(seed, score, 50, ({ s, roads, rock }, i) => {
        if (i % 20) return;
        for (const r of roads.roads) for (const q of r.part.flatMap((p) => p.rifts ?? [])) {
          if (r.left || seen.has(q.from) || q.from - s.dist > 600 || q.from - s.dist < 300) continue;
          seen.add(q.from);
          const e = r.lanes(q.from);
          for (const [edge, back] of [[q.from, -1], [q.to, 1]]) {
            edges++;
            if (Math.round(q.from) === at) near++;
            for (let lane = e.left - 0.5; lane <= e.right + 0.5; lane += 0.5) for (let off = 0.5; off < 9; off += 0.5) {
              const d = edge + back * off;
              if (!rock.solid(roads.place(r, lane, d).x, -0.3, -d)) bad.push(`seed ${seed}: no ground ${off} m short of the edge at ${Math.round(edge)}`);
            }
            // (nor does the road end on a block of ground standing in the ravine that the split's other half leaps)
            if (beside && !rock.solid(roads.place(r, (e.left + e.right) / 2, edge + back * 45).x, -40, -(edge + back * 45))) bad.push(`seed ${seed}: the edge at ${Math.round(edge)} stands in another ravine`);
          }
        }
      }, was);
    }
    expect(bad.slice(0, 6)).toEqual([]);
    expect(near).toBe(10);
    expect(edges).toBeGreaterThanOrEqual(10);
  });

  it('are the same rock whenever a tile is built', { timeout: 60000 }, () => {
    let seen = 0;
    const kept: { ix: number; iz: number; was: Float32Array }[] = [];
    for (const seed of [2, 5, 8]) {
      kept.length = 0;
      ride(seed, 1000000000039, 25, ({ s, roads, rock }, i) => {
        if (i % 30) return;
        const x = roads.on!.at(s.dist + 1000, 0), ix = Math.floor(x / TILE) + (i % 5) - 2, iz = Math.floor(-(s.dist + CAVE_BUILT) / TILE);
        kept.push({ ix, iz, was: buildCaveTile(rock, ix, iz).position });
        // (each again half way to it, and just before it is behind)
        for (const k of kept) for (const ahead of [500, 40]) if (Math.floor(-(s.dist + ahead) / TILE) === k.iz) { seen++; expect(buildCaveTile(rock, k.ix, k.iz).position).toEqual(k.was); }
      });
    }
    expect(seen).toBeGreaterThan(40);
    expect(STATION).toBe(4);
  });
});
