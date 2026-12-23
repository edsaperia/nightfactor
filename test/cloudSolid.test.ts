/** The clouds as a solid (src/render/cloudSolid.ts): clear of every road, whole under the glass, one sky for all three levels, and nothing changed by a road out of reach. */
import '../src/levelsPage'; // (hyperspace's levels, asked for)
import { describe, expect, it } from 'vitest';
import { CLOUD_CLEAR, CLOUD_FLOOR, CLOUD_KINDS, CLOUD_REACH, CLOUDS, CloudSolid, newColumn, puff, PUFF_MOST, TOP_UP } from '../src/render/cloudSolid';
import { STATION } from '../src/render/caveRock';
import { on, SEED, sky } from './cloudsKit';

describe('clear of the roads', () => {
  for (const ride of ['split', 'climb', 'dive'] as const) it(`${ride}: every lane, arch and rider, and the camera, under every kind of cloud`, () => {
    for (const kind of CLOUD_KINDS) {
      const { map, solid } = sky(ride, kind);
      let n = 0;
      for (const r of map.roads) for (let s = 0; s < (r.x.length - 1) * STATION; s += 26) {
        const j = Math.round(s / STATION);
        // (the whole of the space it is promised: a half circle over it, less at its corners)
        for (const [side, up] of [[0, 0], [0, 6], [0, CLOUD_CLEAR.up - 1], [0, 1 - CLOUD_CLEAR.down], [CLOUD_CLEAR.side - 1, 0], [9, 15], [5, 21]]) for (const u of [r.left[j] - side, (r.left[j] + r.right[j]) / 2, r.right[j] + side]) {
          const [x, y, z] = on(r, s, u, up);
          if (solid.value(x, y, z) >= 0) throw new Error(`${kind}: cloud ${side} m beside and ${up} m over road ${r.id} at ${s} m`);
          n++;
        }
      }
      expect(n).toBeGreaterThan(1000);
    }
  });
  it('nothing is ever lower than the tallest tree', () => {
    for (const kind of CLOUD_KINDS) {
      const { solid } = sky('split', kind);
      for (let i = 0; i < 3000; i++) expect(solid.solid(((i * 37) % 900) - 450, (i % 27) * 4 - 0.1 * (i % 7), -((i * 91) % 3000))).toBe(false);
    }
    expect(CLOUD_FLOOR).toBeGreaterThan(105);
  });
  it('a sea of cloud is whole under the glass road: something is there under every lane', () => {
    for (const kind of ['sea', 'towers', 'decks', 'waves'] as const) {
      const { map, solid } = sky('straight', kind);
      const col = newColumn();
      for (const r of map.route) for (let s = 0; s < 4000 && s < (r.x.length - 1) * STATION; s += 10) for (const u of [-14, -8, 0, 8, 14]) {
        const [x, , z] = on(r, s, u, 0);
        solid.column(x, z, col);
        let most = -1e9;
        for (let y = CLOUD_FLOOR; y < TOP_UP - 5; y += 1.5) most = Math.max(most, solid.field(col, x, y, z));
        // (and thick enough that the mesh's grid, 8 m, cannot miss it)
        expect(most, `${kind} at ${s}, ${u}`).toBeGreaterThan(4);
      }
    }
  });
});

describe('the solid itself', () => {
  it('never steps: along any line, through a divide, a merge and an end of a road alike', () => {
    for (const [ride, kind] of [['split', 'through'], ['climb', 'sea'], ['split', 'towers'], ['all', 'sea']] as const) {
      const { map, solid } = sky(ride, kind);
      for (const r of map.roads) for (const u of [-30, -13, 0, 13, 34]) for (const up of [-14, 5, 30]) {
        let last = NaN;
        for (let s = -40; s < Math.min(500, r.x.length * STATION); s += 0.5) {
          const [x, y, z] = on(r, Math.max(0, s), u, up), h = r.heading[0], k = Math.min(0, s);
          // (under the clouds' floor there is only air, and nothing goes by how far into clear air a place is past 25 m)
          const v = y > CLOUD_FLOOR ? Math.max(-25, solid.value(x + Math.sin(h) * k, y, z - Math.cos(h) * k)) : NaN;
          if (Math.abs(v - last) > 4.5) throw new Error(`${ride} ${kind}: ${last} to ${v} at ${s}, ${u}, ${up} of road ${r.id}`);
          last = v;
        }
      }
    }
  });
  it('one sky: away from the roads it is the same whichever level the roads are on', () => {
    const [a, b, c] = ([0, 1, 2] as const).map((l) => sky('straight', 'decks', l).solid);
    let cloud = 0;
    for (let i = 0; i < 4000; i++) {
      const x = 160 + ((i * 53) % 700), y = 108 + ((i * 29) % 200), z = -((i * 97) % 4000), v = a.value(x, y, z);
      expect(b.value(x, y, z)).toBe(v);
      expect(c.value(x, y, z)).toBe(v);
      if (v > 0) cloud++;
    }
    expect(cloud).toBeGreaterThan(800);
  });
  it('a road shapes nothing past its reach', () => {
    const { map, solid } = sky('split', 'towers');
    const none = new CloudSolid({ ...CLOUDS, plan: map.plan }, SEED);
    for (let i = 0; i < 3000; i++) {
      const x = ((i * 53) % 1400) - 700, z = -((i * 97) % 3000), y = 110 + ((i * 31) % 180);
      let far = Infinity;
      for (const r of map.roads) for (let j = 0; j < r.x.length; j++) far = Math.min(far, Math.hypot(x - r.x[j], z - r.z[j]));
      if (far > CLOUD_REACH + 13) expect(solid.mass(x, y, z)).toBe(none.mass(x, y, z));
      // (a ready-made cloud is the finer sort, or not there, by the roads near its middle)
      if (far > 300) expect(solid.value(x, y, z)).toBe(none.value(x, y, z));
    }
  });
  it('puffs are never more than they are said to be (the clear way counts on it)', () => {
    let most = 0;
    for (let i = 0; i < 200_000; i++) most = Math.max(most, puff((i * 7.31) % 5000, (i * 3.17) % 330, (i * 11.9) % 5000));
    expect(most).toBeLessThanOrEqual(PUFF_MOST);
  });
});

describe('the weather, left to the seed', () => {
  const solid = new CloudSolid(CLOUDS, 11), w = new Float64Array(CLOUD_KINDS.length), v = new Float64Array(CLOUD_KINDS.length);
  it('has every kind, and is never clear of itself', () => {
    const seen = new Set<number>();
    for (let x = -60_000; x < 60_000; x += 900) for (let z = -60_000; z < 60_000; z += 900) {
      solid.weather(x, z, w);
      expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
      w.forEach((q, i) => { if (q > 0.9) seen.add(i); });
    }
    expect(seen.size).toBe(CLOUD_KINDS.length);
  });
  it('changes smoothly: never by more than a fiftieth in 5 m', () => {
    solid.weather(0, 0, w);
    for (let z = -5; z > -40_000; z -= 5) { solid.weather(z * 0.13, z, v); v.forEach((q, i) => expect(Math.abs(q - w[i])).toBeLessThan(0.02)); w.set(v); }
  });
});

describe('cloudy or clear is given, and lightning needs cloud', () => {
  it('beyond a front to clear sky there is no cloud, before it nothing is changed, and beyond the next it is cloudy again', () => {
    const all = new CloudSolid(CLOUDS, 11), told = new CloudSolid(CLOUDS, 11), C = CLOUDS.change;
    told.front({ x: 0, z: -2000, hx: 0, hz: -1, cloudy: false });
    told.front({ x: 0, z: -4000, hx: 0, hz: -1, cloudy: true });
    let cloud = 0;
    for (let i = 0; i < 6000; i++) {
      const x = ((i * 53) % 2400) - 1200, y = 108 + ((i * 29) % 180), z = -((i * 7) % 6000), v = told.value(x, y, z);
      // (a ready-made cloud goes by the weather at its middle, some way off, and how far into it a place is counts from afar)
      if (z > -1700 || z < -4300 - C) { expect(v).toBe(all.value(x, y, z)); if (v > 0) cloud++; } else if (z < -2300 - C && z > -3700) expect(v).toBeLessThan(-50);
    }
    expect(cloud).toBeGreaterThan(300);
    // (and a front passed and forgotten leaves what is beyond it as it was)
    const v = told.value(100, 230, -5200);
    told.passFront();
    expect(told.value(100, 230, -5200)).toBe(v);
  });
  it('under every kind of cloud, a bolt anywhere on the road has cloud to come from; under a clear sky it has none', () => {
    for (const kind of CLOUD_KINDS) {
      const { map, solid } = sky('split', kind);
      for (const r of map.route) for (let s = 20; s < (r.x.length - 1) * STATION; s += 170) {
        const [x, y, z] = on(r, s, 6, 0), from = solid.source(x, z);
        if (!from) throw new Error(`${kind}: nothing for a bolt at ${s} m of road ${r.id}`);
        expect(from[1]).toBeGreaterThan(y + 20);
        expect(solid.value(from[0], from[1] - 5, from[2])).toBeGreaterThan(0);
      }
    }
    const clear = sky('straight', 'clear');
    expect(clear.solid.source(0, -900)).toBeNull();
    expect(clear.map.stands.some((q) => q.what === 'arc')).toBe(false);
    const { map, solid } = sky('all', 'sea');
    const arcs = map.stands.filter((q) => q.what === 'arc');
    expect(arcs.length).toBeGreaterThan(10);
    for (const q of arcs) { const [x, , z] = on(q.road, q.s, q.u, 0); expect(solid.cover(x, z)).toBeGreaterThan(0.95); expect(solid.source(x, z)).not.toBeNull(); }
  });
});
