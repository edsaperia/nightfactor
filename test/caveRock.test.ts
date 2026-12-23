/** The caves' rock (src/render/caveRock.ts), tested against the model, not pictures. */
import '../src/levelsPage'; // (hyperspace's levels, asked for)
import { describe, expect, it } from 'vitest';
import { bowRise } from '../src/render/bend';
import { buildCaveTile, TILE } from '../src/render/caveMesh';
import { archFrom, pillarOf, CAVE_CLEAR, CAVE_KINDS, CAVE_REACH, caveBow, CaveRock, CAVES, FLOOR_UNDER, STATION, type CaveKind, type CaveRoad, type CaveSettings } from '../src/render/caveRock';
import { flightOver, RIFT_LEAP, riftLeap } from '../src/render/caveRoads';
import { LANE } from '../src/caves/maps';
import { get, IDS, on, same, SEED } from './cavesKit';

/** whether another road, on the ground, holds up the rock at a place */
const bridged = (roads: readonly CaveRoad[], own: CaveRoad, [x, y, z]: readonly [number, number, number]): boolean => y < 0 && y > -30 && roads.some((o) => {
  const p = o === own || o.bare ? null : CaveRock.place(o, x, z), i = p ? Math.round(p.s / STATION) : 0;
  return !!p && o.y[i] > 0.2 && o.y[i] < 12 && p.u > o.left[i] - 12 && p.u < o.right[i] + 12;
});

describe('the solid', () => {
  it('bows as bend.ts does', () => {
    for (const x of [-60, -13, 0, 4, 13, 40]) expect(caveBow(x)).toBeCloseTo(bowRise(x), 9);
  });

  it.each(IDS)('leaves every lane, crystal and scoring arch clear: %s', (id) => {
    const { map, rock } = get(id);
    let worst = '';
    for (const r of map.roads) if (!r.bare) for (let s = 4; s < (r.x.length - 1) * STATION; s += 12) {
      const i = Math.round(s / STATION);
      for (let u = r.left[i] - CAVE_CLEAR.side + 1; u <= r.right[i] + CAVE_CLEAR.side - 1; u += 2) for (const up of [3, 8, 17]) {
        // (beside its lanes a road on the ground next to it keeps the ground it stands on)
        if ((u < r.left[i] - 2 || u > r.right[i] + 2) && bridged(map.roads, r, on(r, s, u, up))) continue;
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
    for (const r of map.roads) if (!r.bare) for (let i = 3; i < r.x.length - 3; i += 5) {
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

  it.each(['sinkholes', 'ravines', 'canyon', 'below', 'land-top', 'land-climb'])('cuts hollows into the land well off every road on it: %s', (id) => {
    const { map, rock } = get(id);
    const hollows = map.roads.filter((r) => r.bare || (id === 'below' && r.y[0] < -100));
    expect(hollows.length).toBeGreaterThan(0);
    for (const h of hollows.filter((r) => r.bare)) {
      const k = Math.floor(h.x.length / 2);
      expect(rock.solid(h.x[k], -5, h.z[k])).toBe(false);
      // (up through the ground at both ends)
      expect(h.y[0]).toBeGreaterThan(0);
      expect(h.y[h.y.length - 1]).toBeGreaterThan(0);
    }
    for (const r of map.route) for (let s = 0; s < (r.x.length - 1) * STATION; s += 16) {
      const y = r.y[Math.round(s / STATION)];
      if (y < 0 || y > 20) continue;
      for (let u = -30; u <= 30; u += 5) { const p = on(r, s, u, 0); expect(rock.solid(p[0], -2, p[2])).toBe(true); }
    }
  });

  it('rolls gently, flat under every road and never as high as a rider’s eye', () => {
    for (const id of ['sinkholes', 'canyon', 'land-climb', 'leap-120', 'all']) {
      const { map, rock } = get(id);
      let most = 0;
      for (const r of map.route) for (let s = 0; s < (r.x.length - 1) * STATION; s += 40) {
        const y = r.y[Math.round(s / STATION)];
        for (let u = -300; u <= 300; u += 20) { const p = on(r, s, u, 0); const g = rock.land(p[0], p[2]); expect(g).toBeGreaterThanOrEqual(0); most = Math.max(most, g); }
        if (y > 0 && y < 20) for (const u of [-14, -6, 0, 6, 14]) { const p = on(r, s, u, 0); expect(rock.land(p[0], p[2])).toBeLessThan(y - 0.5); }
      }
      expect(most).toBeLessThan(5.5);
      if (id === 'sinkholes') expect(most).toBeGreaterThan(2);
    }
  });

  it.each([120, 195, 270])('is leapt at %i m/s: the road ends where the rock does, and nothing is in the way', (speed) => {
    const { map, rock } = get(`leap-${speed}`);
    const { road, from, to } = map.leaps[0];
    const { air, gap } = riftLeap(speed);
    expect(to - from).toBeGreaterThan(gap - 6);
    expect(to - from).toBeLessThan(gap + 6);
    const flight = flightOver(speed, to - from);
    // down on the far lip, as high as it left the near one, and about as long in the air as it was made for
    expect(flight.up(0)).toBeCloseTo(0, 6);
    expect(flight.up(to - from)).toBeCloseTo(0, 2);
    expect((to - from) / (speed * Math.cos(flight.angle))).toBeCloseTo(air, 1);
    for (let u = -12; u <= 12; u += 3) {
      // rock under the road right up to each lip
      for (const s of [from - 1.5, from - 20, to + 1.5, to + 20]) { const p = on(road, s, u, 0); expect(rock.solid(p[0], p[1] - 2, p[2])).toBe(true); }
      for (let s = from; s <= to; s += 6) expect(rock.solid(...on(road, s, u, flight.up(s - from) + 0.05))).toBe(false);
      // and open over most of it to the bottom
      for (let s = from + 30; s < to - 30; s += 10) expect(rock.solid(...on(road, s, u, -60))).toBe(false);
    }
    // the lips leave at the angle the bikes do
    const i = Math.floor(from / STATION) - 1;
    expect((road.y[i] - road.y[i - 1]) / STATION).toBeGreaterThan(0.6 * Math.tan(flight.angle));
    expect((road.y[i] - road.y[i - 1]) / STATION).toBeLessThan(1.05 * Math.tan(flight.angle));
    // clear before and after: no split, merge, climb, dive or arch
    expect(map.stands.filter((x) => x.road === road && x.s > from - RIFT_LEAP.clearBefore && x.s < to + RIFT_LEAP.clearAfter)).toEqual([]);
  });

  it('has a roof for crystals only where it is closed', () => {
    const { map, rock } = get('cavern');
    const r = map.route[0];
    let closed = 0, open = 0;
    for (let s = 300; s < 3300; s += 25) {
      const p = on(r, s, 0, 22), roof = rock.roofAt(...([p[0], p[2], p[1]] as [number, number, number]));
      if (Number.isNaN(roof)) open++;
      else { closed++; expect(rock.solid(p[0], roof + 3, p[2])).toBe(true); expect(rock.solid(p[0], roof - 2, p[2])).toBe(false); }
    }
    expect(closed).toBeGreaterThan(80);
    expect(open).toBeGreaterThan(5);
  });

  it('has as many pillars as it is told, a few together and then none', () => {
    const N = 120, all = Array.from({ length: N * N }, (_, i) => pillarOf(SEED, i % N, Math.floor(i / N)));
    for (const many of [0, 0.05, 0.18, 0.5, 0.8, 1]) expect(Math.abs(all.filter((p) => p.rank < many).length / all.length - many)).toBeLessThan(0.035);
    // seen from a road through a vast cavern (each side, as far as there is light), over many seeds: groups of one to
    // three or so, and a long way with none
    const many = CAVES.kinds.hall.pillars, gaps: number[] = [], crowds: number[] = [];
    expect(many).toBeGreaterThan(0.05);
    let now = 0, before = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const lit = Array.from({ length: 6 * 34 }, (_, i) => pillarOf(seed, (i % 6) - 3, Math.floor(i / 6))).filter((p) => Math.abs(p.x) > 37 && Math.abs(p.x) < 200);
      const at = lit.filter((p) => p.rank < many).map((p) => p.z).sort((a, b) => a - b);
      now += at.length;
      before += lit.length * 0.55;
      gaps.push(Math.max(...at.map((z, i) => z - (i ? at[i - 1] : 0)), 3570 - (at[at.length - 1] ?? 0)));
      crowds.push(Math.max(0, ...at.map((z) => at.filter((y) => y >= z && y < z + 300).length)));
    }
    const mid = (a: number[]) => a.sort((x, y) => x - y)[30];
    expect(now / before).toBeGreaterThan(0.2);
    expect(now / before).toBeLessThan(0.36);
    expect(mid(gaps)).toBeGreaterThan(550);
    expect(mid(crowds)).toBeLessThanOrEqual(4);
  });

  it('never leaves a pillar thin but where one kind gives way to another', () => {
    const c: CaveSettings = { ...CAVES, plan: [{ d: 0, kind: 'cavern' }, { d: 900, kind: 'hall' }], kinds: { ...CAVES.kinds, hall: { ...CAVES.kinds.hall, pillars: 0.5 } } };
    const map = get('hall').map, rock = new CaveRock(c, SEED, map.roads), r = map.route[0];
    let full = 0;
    for (let s = 40; s < 3000; s += 8) for (let u = -200; u <= 200; u += 12) {
      const [x, , z] = on(r, s, u, 0), q = rock.column(x, z)[0];
      if (!q?.pillarWide) continue;
      const whole = q.pillarWide >= 8;
      if (s < 900) expect(q.pillarWide).toBe(0);
      if (s > 900 + CAVES.change + 8) { expect(whole).toBe(true); full++; }
    }
    expect(full).toBeGreaterThan(50);
  });
});
