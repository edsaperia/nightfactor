/** The caves' rock (src/render/caveRock.ts), tested against the model, not pictures. */
import { describe, expect, it } from 'vitest';
import { bowRise } from '../src/render/bend';
import { buildCaveTile, TILE } from '../src/render/caveMesh';
import { archFrom, CAVE_CLEAR, CAVE_KINDS, CAVE_REACH, caveBow, CaveRock, CAVES, FLOOR_UNDER, STATION, type CaveKind, type CaveRoad, type CaveSettings } from '../src/render/caveRock';
import { LANE } from '../src/caves/maps';
import { get, IDS, on, same, SEED } from './cavesKit';

describe('the solid', () => {
  it('bows as bend.ts does', () => {
    for (const x of [-60, -13, 0, 4, 13, 40]) expect(caveBow(x)).toBeCloseTo(bowRise(x), 9);
  });

  it.each(IDS)('leaves every lane, crystal and scoring arch clear: %s', (id) => {
    const { map, rock } = get(id);
    let worst = '';
    for (const r of map.roads) for (let s = 4; s < (r.x.length - 1) * STATION; s += 12) {
      const i = Math.round(s / STATION);
      for (let u = r.left[i] - CAVE_CLEAR.side + 1; u <= r.right[i] + CAVE_CLEAR.side - 1; u += 2) for (const up of [3, 8, 17]) {
        if (rock.solid(...on(r, s, u, up))) worst ||= `road ${r.id} at ${s}, ${u} across, ${up} up`;
      }
      for (let u = r.left[i]; u <= r.right[i]; u += 1) if (rock.solid(...on(r, s, u, 0.05))) worst ||= `road ${r.id} at ${s}, ${u}: on the road`;
    }
    expect(worst).toBe('');
    for (const st of map.stands) {
      const half = (st.lanes * LANE) / 2;
      // (an arch raised two thirds: rings.ts)
      const top = st.what === 'arch' ? (4 / 3) * 1.0607 * half : 7.5;
      for (const u of [-half, 0, half]) for (const k of [0.3, 0.7, 1]) expect(rock.solid(...on(st.road, st.s, st.u + u * (st.what === 'arch' && k > 0.7 ? 0.4 : 1), top * k))).toBe(false);
    }
  });

  it.each(IDS)('runs on from the road’s edge with no step: %s', (id) => {
    const { map, rock } = get(id);
    for (const r of map.roads) for (let i = 3; i < r.x.length - 3; i += 5) {
      if (r.y[i] > -3) continue;
      for (const u of [r.left[i], r.right[i]]) {
        const [x, y, z] = on(r, i * STATION, u, 0);
        const floor = rock.floorAt(x, z, y + 4);
        // (never over the road, and only where another road's floor lies beside it any lower than its own)
        expect(floor).toBeLessThan(y + 0.02);
        const alone = map.roads.every((o) => { const p = o === r ? null : CaveRock.place(o, x, z); return !p || p.u < o.left[Math.round(p.s / STATION)] - 30 || p.u > o.right[Math.round(p.s / STATION)] + 30; });
        if (alone) expect(y - floor).toBeLessThan(FLOOR_UNDER + 0.03);
      }
    }
  });

  it.each(CAVE_KINDS)('has no jump where one road becomes two or two one: %s', (kind) => {
    const { map, rock } = get(`split-${kind}`);
    const ends = map.roads.flatMap((r) => [...(r.from ? [[r, 0]] : []), ...(r.into ? [[r, r.x.length - 1]] : [])] as [CaveRoad, number][]);
    expect(ends.length).toBeGreaterThan(5);
    for (const [r, i] of ends) for (let u = -100; u <= 100; u += 7) for (let up = -2; up < 150; up += 8) {
      const at = (e: number) => [r.x[i] + u * Math.cos(r.heading[i]) + e * Math.sin(r.heading[i]), r.y[i] + up, r.z[i] + u * Math.sin(r.heading[i]) - e * Math.cos(r.heading[i])] as const;
      const f = (p: readonly [number, number, number]) => rock.field(rock.column(p[0], p[2]), ...p);
      const a = f(at(-0.02)), b = f(at(0.02));
      if (Math.min(Math.abs(a), Math.abs(b)) < 6) expect(Math.abs(a - b)).toBeLessThan(0.6);
    }
  });

  it.each(CAVE_KINDS)('stands between two branches once they have parted, floor to ground: %s', (kind) => {
    const { map, rock } = get(`split-${kind}`);
    const halves = map.roads.filter((r) => r.from).slice(0, 2);
    const [l, r] = halves[0].right[0] <= 0 ? halves : [halves[1], halves[0]];
    // (in a vast cavern the two are one space again before the merge, their roads far apart)
    for (let s = 240; s < (kind.startsWith('hall') ? 440 : 520); s += 20) {
      const a = on(l, s, l.right[0], 0), b = on(r, s, r.left[0], 0);
      let whole = false;
      for (let k = 0.2; k <= 0.8 && !whole; k += 0.05) {
        whole = true;
        for (let y = a[1] + 3; y < -1 && whole; y += 4) whole = rock.solid(a[0] + (b[0] - a[0]) * k, y, a[2] + (b[2] - a[2]) * k);
      }
      // (among arches the ground is open over both, and among them all rock stands to the floor)
      expect(`${s} ${whole}`).toBe(`${s} true`);
    }
  });

  it('opens to the sky as each kind should', () => {
    const open = (id: string) => {
      const { map, rock } = get(id);
      const r = map.route[0];
      let n = 0, all = 0;
      for (let s = 400; s < 3400; s += 10) {
        all++;
        // (anywhere across: a slot winds)
        for (let u = -40; u <= 40; u += 4) { const p = on(r, s, u, 0); if (!rock.solid(p[0], -0.5, p[2])) { n++; break; } }
      }
      return n / all;
    };
    // mostly open with the odd arch; mostly closed with the odd hole; and arches with holes between
    for (const id of ['ravine', 'slot']) { expect(open(id)).toBeGreaterThan(0.85); expect(open(id)).toBeLessThan(1); }
    for (const id of ['cavern', 'hall', 'hallLeft', 'hallRight']) { expect(open(id)).toBeGreaterThan(0); expect(open(id)).toBeLessThan(0.3); }
    expect(open('arches')).toBeGreaterThan(0.4);
    expect(open('arches')).toBeLessThan(0.95);
  });

  it('spaces its arches and holes unevenly, the odd one alone and runs close together', () => {
    const gaps = (kind: CaveKind) => {
      const at = new Set<number>();
      for (let d = 0; d < 60000; d += 20) { const a = archFrom(CAVES.kinds[kind], SEED, d); if (Number.isFinite(a)) at.add(Math.round(d + a)); }
      const all = [...at].sort((a, b) => a - b);
      return all.slice(1).map((v, i) => v - all[i]);
    };
    for (const kind of ['ravine', 'slot', 'cavern', 'hall'] as const) expect(Math.min(...gaps(kind))).toBeGreaterThan(400);
    const g = gaps('arches');
    expect(Math.min(...g)).toBeLessThan(230);
    expect(Math.max(...g)).toBeGreaterThan(600);
  });

  it('is shaped by a road only within reach of it: laying one beyond, or forgetting one behind, changes nothing between', () => {
    const { map } = get('all');
    const settings: CaveSettings = { ...CAVES, plan: map.plan };
    const whole = new CaveRock(settings, SEED, map.roads);
    const mid = map.route[5];
    const x = mid.x[20], z = mid.z[20];
    const ix = Math.floor(x / TILE), iz = Math.floor(z / TILE);
    const near = map.roads.filter((r) => r.x.some((_, i) => Math.hypot(r.x[i] - x, r.z[i] - z) < 1.5 * (CAVE_REACH + 2 * TILE)));
    expect(near.length).toBeLessThan(map.roads.length);
    // (laid the other way about, too)
    const part = new CaveRock(settings, SEED, [...near].reverse());
    for (const [a, b] of [[0, 0], [1, 0], [0, -1], [-1, 1]]) same(buildCaveTile(whole, ix + a, iz + b), buildCaveTile(part, ix + a, iz + b));
    const before = buildCaveTile(whole, ix, iz);
    for (const r of map.roads) if (!near.includes(r)) whole.forget(r.id);
    same(before, buildCaveTile(whole, ix, iz));
  });
});
