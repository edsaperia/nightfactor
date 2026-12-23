/** The mesh of the caves' rock (src/render/caveMesh.ts): closed, tile to tile, the same whenever it is built. */
import '../src/levelsPage'; // (hyperspace's levels, asked for)
import { describe, expect, it } from 'vitest';
import { buildCaveTile, CELL, TILE } from '../src/render/caveMesh';
import { CAVE_CLEAR, CaveRock, STATION } from '../src/render/caveRock';
import { CAVE_BUILT } from '../src/render/caves';
import { Room } from '../src/render/tileStore';
import { CAVE_REACH, CAVES, type CaveRoad } from '../src/render/caveRock';
import { get, on, SEED, same, tilesAlong } from './cavesKit';

describe('the mesh', () => {
  it.each(['split-arches', 'split-cavern', 'split-slot', 'split-hall', 'hall', 'hallLeft', 'climb-ravine', 'climb-tunnel', 'dive-tunnel', 'dive-ravine', 'sinkholes', 'canyon', 'leap-195'])('is closed, tile to tile, facing out, and all one piece: %s', (id) => {
    const { map, rock } = get(id);
    // (a straight: where its first hole is, pillars standing in it)
    const mark = map.marks[0].leg.leg === 'straight' ? 1000 : map.marks[0].leg.leg === 'land' ? 300 : map.marks[0].leg.leg === 'leap' ? 600 : map.marks[0].d;
    const tiles = tilesAlong(map, mark - 100, mark + 700, /hall|sink|canyon|leap/.test(id) ? 5 : 2);
    const built = tiles.map(([a, b]) => buildCaveTile(rock, a, b));
    // points told apart by place alone, to the last bit
    const keys = new Map<string, number>();
    const where: number[][] = [];
    const edges = new Map<string, number>();
    const parent: number[] = [];
    const find = (a: number): number => { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a; };
    let wrong = 0, faces = 0;
    for (const t of built) {
      const v = (i: number) => {
        const p = [t.position[i * 3], t.position[i * 3 + 1], t.position[i * 3 + 2]];
        const k = p.join();
        let n = keys.get(k);
        if (n === undefined) { n = where.length; keys.set(k, n); where.push(p); parent.push(n); }
        return n;
      };
      for (let i = 0; i < t.index.length; i += 3) {
        const [a, b, c] = [v(t.index[i]), v(t.index[i + 1]), v(t.index[i + 2])];
        if (a === b || b === c || a === c) continue;
        parent[find(a)] = find(b);
        parent[find(b)] = find(c);
        for (const [p, q] of [[a, b], [b, c], [c, a]]) edges.set(`${p},${q}`, (edges.get(`${p},${q}`) ?? 0) + 1);
        const [P, Q, R] = [where[a], where[b], where[c]];
        const n = [(Q[1] - P[1]) * (R[2] - P[2]) - (Q[2] - P[2]) * (R[1] - P[1]), (Q[2] - P[2]) * (R[0] - P[0]) - (Q[0] - P[0]) * (R[2] - P[2]), (Q[0] - P[0]) * (R[1] - P[1]) - (Q[1] - P[1]) * (R[0] - P[0])];
        const l = Math.hypot(...n);
        if (l > 1) { faces++; const o = t.index[i] * 4; if ((n[0] * t.normal[o] + n[1] * t.normal[o + 1] + n[2] * t.normal[o + 2]) / l < 0) wrong++; }
      }
    }
    expect(wrong / faces).toBeLessThan(0.004);
    // every edge is another triangle's, the other way round, but on the outside of the tiles built
    const have = new Set(tiles.map((t) => t.join()));
    const outside = (p: number[]) => {
      const [x, z] = [p[0] / TILE, p[2] / TILE];
      for (const a of [Math.ceil(x) - 1, Math.floor(x)]) for (const b of [Math.ceil(z) - 1, Math.floor(z)]) if (!have.has([a, b].join())) return true;
      return false;
    };
    let holes = 0;
    for (const [k, n] of edges) {
      const [p, q] = k.split(',').map(Number);
      if ((edges.get(`${q},${p}`) ?? 0) !== n && !(outside(where[p]) && outside(where[q]))) holes++;
    }
    expect(holes).toBe(0);
    // no rock floating: every sheet of the surface reaches the outside
    const reaches = new Set<number>();
    where.forEach((p, i) => { if (outside(p)) reaches.add(find(i)); });
    const loose = new Set(where.map((_, i) => find(i)).filter((r) => !reaches.has(r)));
    expect(loose.size).toBe(0);
  });

  it('keeps off the road as drawn, and is close under its edges', () => {
    let worst = '';
    for (const id of ['split-arches', 'climb-ravine', 'dive-tunnel', 'sinkholes', 'leap-120']) {
      const { map, rock } = get(id);
      for (const [a, b] of tilesAlong(map, map.marks[0].d - 200, map.marks[0].d + 600)) {
        const t = buildCaveTile(rock, a, b);
        for (let i = 0; i < t.position.length; i += 3) {
          const [x, y, z] = [t.position[i], t.position[i + 1], t.position[i + 2]];
          for (const r of map.roads) {
            if (r.bare) continue;
            const p = CaveRock.place(r, x, z);
            if (!p) continue;
            const j = Math.min(r.x.length - 1, Math.round(p.s / STATION));
            if (p.u < r.left[j] || p.u > r.right[j]) continue;
            // (where a road coming in begins, far off its merge, there is a wall)
            if (r.into && !r.from && p.s < CELL) continue;
            const up = y - on(r, p.s, p.u, 0)[1];
            // (a flat facet between grid points on the bowl of the road: a tenth of a metre)
            if (!(up < 0.15 || up > CAVE_CLEAR.up - CELL)) worst ||= `${id}: road ${r.id} at ${p.s.toFixed(0)}, ${p.u.toFixed(1)} across: ${up.toFixed(2)} up`;
          }
        }
      }
    }
    expect(worst).toBe('');
  });

  it('is the same built in any order', () => {
    const { map, rock } = get('split-arches');
    const tiles = tilesAlong(map, 400, 700).slice(0, 12);
    const once = tiles.map(([a, b]) => buildCaveTile(rock, a, b));
    const again = [...tiles].reverse().map(([a, b]) => buildCaveTile(rock, a, b)).reverse();
    once.forEach((t, i) => same(t, again[i]));
  });

  it('is the whole map’s, though roads are laid only as they come near and forgotten once behind', () => {
    const { map, rock } = get('all');
    // (as the page lays them: src/caves/main.ts)
    const LAY = CAVE_BUILT + CAVE_REACH + 2 * TILE;
    const part = new CaveRock({ ...CAVES, plan: map.plan }, SEED);
    let ahead: CaveRoad[] = [...map.roads], laid: CaveRoad[] = [], compared = 0, most = 0;
    const done = new Set<string>();
    for (const r of map.route) for (let i = 0; i < r.x.length; i += 20) {
      const d = r.d + i * STATION;
      ahead = ahead.filter((o) => { if (o.d > d + LAY) return true; laid.push(o); part.lay(o); return false; });
      laid = laid.filter((o) => { if (o.d + (o.x.length - 1) * STATION > d - LAY / 2) return true; part.forget(o.id); return false; });
      most = Math.max(most, laid.length);
      // the tiles just come within what is built, by the road that will be ridden
      const f = map.route.find((o) => d + CAVE_BUILT < o.d + (o.x.length - 1) * STATION);
      if (!f || i % 40) continue;
      const k = Math.max(0, Math.round((d + CAVE_BUILT - f.d) / STATION));
      const ix = Math.floor(f.x[k] / TILE) + (i % 80 ? 1 : 0), iz = Math.floor(f.z[k] / TILE);
      if (done.has(`${ix},${iz}`)) continue;
      done.add(`${ix},${iz}`);
      same(buildCaveTile(part, ix, iz), buildCaveTile(rock, ix, iz));
      compared++;
    }
    expect(compared).toBeGreaterThan(60);
    expect(most).toBeLessThan(map.roads.length / 2);
  });
});

describe('room in the one mesh', () => {
  it('is given out once, taken back whole, and joined up again', () => {
    const room = new Room(1000);
    const a = room.take(300), b = room.take(300), c = room.take(300);
    expect([a, b, c]).toEqual([0, 300, 600]);
    expect(room.take(200)).toBe(-1);
    expect(room.used).toBe(900);
    room.give(b, 300);
    room.give(a, 300);
    expect(room.take(600)).toBe(0);
    room.give(c, 300);
    expect(room.used).toBe(600);
  });

  it('has a rim where the rock truly ends, in curves, not corners', () => {
    let points = 0, off = 0, turns = 0, sharp = 0;
    for (const id of ['split-ravine', 'climb-ravine', 'dive-tunnel', 'sinkholes']) {
      const { map, rock } = get(id);
      for (const [ix, iz] of tilesAlong(map, 300, 1500)) {
        const t = buildCaveTile(rock, ix, iz), next = new Map<string, [number, number][]>(), p = t.position;
        // the ground's edges that are the rim: both ends of one are 0 metres from it
        for (let k = 0; k < t.index.length; k += 3) for (let e = 0; e < 3; e++) {
          const a = t.index[k + e], b = t.index[k + ((e + 1) % 3)];
          if (t.line[a * 4] > -0.5 || t.line[b * 4] > -0.5 || t.line[a * 4 + 1] !== 0 || t.line[b * 4 + 1] !== 0) continue;
          for (const [q, r] of [[a, b], [b, a]]) { const key = `${p[q * 3]},${p[q * 3 + 2]}`; next.set(key, [...(next.get(key) ?? []), [p[r * 3], p[r * 3 + 2]]]); }
        }
        for (const [key, to] of next) {
          const [x, z] = key.split(',').map(Number);
          points++;
          if (Math.abs(rock.field(rock.column(x, z), x, 0, z)) > 0.12) off++;
          if (to.length !== 2) continue;
          const [u, v] = to.map(([a, b]) => [a - x, b - z]), lu = Math.hypot(u[0], u[1]), lv = Math.hypot(v[0], v[1]);
          if (Math.min(lu, lv) < 0.3) continue;
          turns++;
          if (-(u[0] * v[0] + u[1] * v[1]) / (lu * lv) < Math.cos(0.45)) sharp++;
        }
      }
    }
    expect(points).toBeGreaterThan(1500);
    expect(off / points).toBeLessThan(0.02);
    expect(sharp / turns).toBeLessThan(0.02);
  }, 60000);
});
