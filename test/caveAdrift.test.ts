/** No rock hangs in the air (src/render/caveAdrift.ts), nor any crystal from nothing: the levels' own roads, ridden by the rules. */
import { describe, expect, it } from 'vitest';
import { UNBALANCED } from '../src/replay';
import { LEVELS } from '../src/render/levelLook';
import { ADRIFT, bedrock, CELL, pieceAdrift } from '../src/render/caveAdrift';
import { buildCaveTile, TILE, type CaveTile } from '../src/render/caveMesh';
import { CAVE_CLEAR, CAVE_REACH, CaveRock, STATION } from '../src/render/caveRock';
import { CavePlan, GAME_CAVES, hangsAt } from '../src/render/levelCaves';
import { LevelRoads } from '../src/render/levelRoads';
import { ROOF_CRYSTAL, ROOF_FEET } from '../src/render/roofCrystals';
import { createState, step } from '../src/sim/sim';
import { tuning as base } from './onLevels';

const LANE = 3, W = 71, L = 91, H = 34, DOWN = 33;
/** the rock as it lies where a ride has got to at `to` metres */
function rideTo(seed: number, to: number): { rock: CaveRock; roads: LevelRoads; dist: number } {
  LEVELS.heights = false;
  const t = { ...structuredClone(base), startScore: 1000000000039, noHits: true, /* these seeds' ground, as it was before rules 33 */ hyperspaceClear: false, ...structuredClone(UNBALANCED) }, s = createState(seed, t), roads = new LevelRoads(), rock = new CaveRock(GAME_CAVES, seed);
  let plan: CavePlan | null = null;
  for (let i = 0; i < 60 * 90; i++) {
    step(s, i % 47 === 0 ? [{ type: 'lane', dir: (i * 7919 + seed) % 3 ? 1 : -1 }] : [], t);
    roads.update(s, s.dist, 1 / 60, true, LANE);
    if (!roads.way) continue;
    plan ??= new CavePlan(roads, LANE, seed, (r) => rock.lay(r), (id) => rock.forget(id));
    plan.update(s.dist);
    if (s.dist > to) break;
  }
  return { rock, roads, dist: s.dist };
}
/** every piece of rock joined to nothing in a stretch of it, by filling the whole of it: grid points, across, down and along z */
function floating(rock: CaveRock, i0: number, k0: number): [number, number, number][][] {
  const f = new Float64Array(W * L * H), seen = new Uint8Array(W * L * H), out: [number, number, number][][] = [];
  for (let k = 0; k < L; k++) for (let i = 0; i < W; i++) { const x = (i0 + i) * CELL, z = (k0 + k) * CELL; rock.fill(rock.column(x, z), x, -DOWN * CELL, CELL, z, H, f, (k * W + i) * H); }
  const flood = (from: number): number[] => {
    const all = [from], todo = [from];
    seen[from] = 1;
    while (todo.length) {
      const q = todo.pop()!, j = q % H, c = (q - j) / H, i = c % W;
      for (const [n, ok] of [[q - 1, j > 0], [q + 1, j < H - 1], [q - H, i > 0], [q + H, i < W - 1], [q - H * W, c >= W], [q + H * W, c < W * (L - 1)]] as const) if (ok && !seen[n] && f[n] > 0) { seen[n] = 1; all.push(n); todo.push(n); }
    }
    return all;
  };
  for (let c = 0; c < W * L; c++) if (!seen[c * H] && f[c * H] > 0) flood(c * H);
  for (let q = 0; q < f.length; q++) {
    if (seen[q] || !(f[q] > 0)) continue;
    const piece = flood(q).map((p): [number, number, number] => { const j = p % H, c = (p - j) / H; return [i0 + (c % W), DOWN - j, k0 + Math.floor(c / W)]; });
    if (piece.every(([a, , b]) => a > i0 && a < i0 + W - 1 && b > k0 && b < k0 + L - 1)) out.push(piece);
  }
  return out;
}
const key = (p: readonly number[]) => p.join();
/** a tile's points on one of its sides, in the world */
const side = (t: CaveTile, axis: 0 | 2, at: number) => { const got = new Set<string>(); for (let v = 0; v < t.position.length; v += 3) if (t.position[v + axis] === at) got.add(`${t.position[v]},${t.position[v + 1].toFixed(4)},${t.position[v + 2]}`); return [...got].sort(); };

describe('rock that would hang in the air', () => {
  it('is found whole from anywhere in it, and none of it is in the mesh, whose tiles still meet', { timeout: 60000 }, () => {
    let pieces = 0, points = 0;
    for (const [seed, to] of [[301, 2400], [301, 7100], [307, 2400], [313, 5150], [319, 2500], [325, 4600], [337, 2400]]) {
      const { rock, roads, dist } = rideTo(seed, to), d = dist + 250;
      for (const piece of floating(rock, Math.round(roads.way!.at(d + 200, 0) / CELL) - 35, Math.round(-d / CELL) - L)) {
        const xs = piece.map((p) => p[0]), zs = piece.map((p) => p[2]), [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
        if ((x1 - x0) * CELL > ADRIFT.across || (z1 - z0) * CELL > ADRIFT.along) continue;
        pieces++;
        points += piece.length;
        const all = new Set(piece.map(key)), floor = bedrock(rock, x0 * CELL, z0 * CELL, CAVE_REACH + TILE);
        for (const from of [piece[0], piece[piece.length >> 1], piece[piece.length - 1]]) expect(new Set(pieceAdrift(rock, from, floor)!.map(key))).toEqual(all);
        const tiles = new Map<string, CaveTile>(), n = TILE / CELL;
        for (let ix = Math.floor((x0 - 1) / n); ix <= Math.floor((x1 + 1) / n); ix++) for (let iz = Math.floor((z0 - 1) / n); iz <= Math.floor((z1 + 1) / n); iz++) tiles.set(`${ix},${iz}`, buildCaveTile(rock, ix, iz));
        for (const t of tiles.values()) {
          // (a point of the mesh lies between two of the grid's, one of them rock)
          for (let v = 0; v < t.position.length; v += 3) {
            const at = [t.position[v] / CELL, 0, t.position[v + 2] / CELL], y = t.position[v + 1];
            if (y > -55) continue; // (the land's rise moves those higher)
            at[1] = -y / CELL;
            const off = at.map((q) => Math.abs(q - Math.round(q)) > 1e-3);
            if (off.filter(Boolean).length !== 1) continue;
            for (const up of [Math.floor, Math.ceil]) expect(all.has(key(at.map((q, a) => (off[a] ? up(q) : Math.round(q)))))).toBe(false);
          }
          const right = tiles.get(`${t.ix + 1},${t.iz}`), next = tiles.get(`${t.ix},${t.iz + 1}`);
          if (right) expect(side(right, 0, right.ix * TILE)).toEqual(side(t, 0, right.ix * TILE));
          if (next) expect(side(next, 2, next.iz * TILE)).toEqual(side(t, 2, next.iz * TILE));
        }
      }
    }
    expect(pieces).toBeGreaterThan(5);
    expect(points).toBeGreaterThan(400);
  });

  it('nor does a crystal hang clear of its roof', { timeout: 60000 }, () => {
    let hung = 0;
    for (const seed of [301, 305, 310]) {
      const { rock } = rideTo(seed, 3000);
      for (const r of rock.roads) for (let i = 6; !r.bare && i < r.x.length; i += 5) {
        const from = r.y[i] + CAVE_CLEAR.up + 1, turn = i, size = 0.75 + (i % 4) / 4, x = r.x[i] + ((i * 37) % 120) - 60;
        if (r.y[i] > -45) continue;
        const y = hangsAt(rock, x, r.z[i], from, turn, size);
        if (Number.isNaN(y)) continue;
        hung++;
        expect(y - ROOF_CRYSTAL * size).toBeGreaterThan(from - 2.6);
        for (const k of [-1, 0, 1]) {
          const w = k * ROOF_FEET[0] * size, px = x + Math.cos(turn) * w, pz = r.z[i] - Math.sin(turn) * w;
          expect(rock.field(rock.column(px, pz), px, y + 0.3, pz), `seed ${seed}, ${Math.round(-pz)} m`).toBeGreaterThan(0);
        }
      }
    }
    expect(hung).toBeGreaterThan(30);
    expect(STATION).toBe(4);
  });
});
