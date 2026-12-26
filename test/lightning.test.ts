/** Lightning (src/render/lightningPlan.ts, lightning.ts): safe for photosensitive players, far from the roads, its ends in cloud; and a lane's arc in its lane. */
import '../src/levelsPage'; // (hyperspace's levels, asked for)
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PALETTES } from '../src/render/palettes';
import { redness, type RGB } from '../src/render/offRed';
import { CLOUD_PRIMES, CLOUD_TONES, cloudColours } from '../src/render/cloudColours';
import { arcReach, LANE_ARC, Lightning } from '../src/render/lightning';
import { BOLTS, boltShape } from '../src/render/lightningShape';
import { AFTER, FLASH_GAP, LEADER, placeStroke, stormSeed, STRIKE_FAR, STRIKE_OFF_ROAD, strokeAfter, strokeLight, type Stroke } from '../src/render/lightningPlan';
import { primeHex } from '../src/render/palettes';
import { sky } from './cloudsKit';

describe('flashes', () => {
  // (as often as the page's slider allows, three times the usual)
  for (const often of [1, 3]) for (const seed of [1, 5, 9, 734003200.25]) it(`never more than two in any second (seed ${seed}, ${often} x as often)`, () => {
    const strokes: Pick<Stroke, 'at' | 'flashes' | 'seed'>[] = [];
    let last: Stroke | null = null;
    for (let n = 0; n < 200; n++) { const s = strokeAfter(seed, n, last, often); strokes.push(s); last = { ...s, kind: 'ground', a: [], m: [], b: [] }; }
    const starts = strokes.flatMap((s) => s.flashes.map(([t]) => s.at + t));
    for (let i = 1; i < starts.length; i++) expect(starts[i] - starts[i - 1]).toBeGreaterThanOrEqual(FLASH_GAP - 1e-9);
    // And as drawn: the light on the clouds of all of them together (the line itself is thin), a frame at a time. A flash is a rise of a tenth or more after a fall.
    const l = { line: 0, glow: 0, reach: 0 }, rises: number[] = [];
    let low = 0, up = false, high = 0;
    for (let t = 0; t < 240; t += 1 / 120) {
      let light = 0;
      for (const s of strokes) if (t > s.at - LEADER && t < s.at + AFTER) { strokeLight(s, t - s.at, l); light = Math.max(light, l.glow); }
      if (up) { high = Math.max(high, light); if (light < high - 0.1) { up = false; low = light; } } else { low = Math.min(low, light); if (light > low + 0.1) { up = true; high = light; rises.push(t); } }
    }
    expect(rises.length).toBeGreaterThan(40);
    for (let i = 2; i < rises.length; i++) expect(rises[i] - rises[i - 2]).toBeGreaterThan(1);
  });
  it('fade to nothing by the time a stroke is over', () => {
    const l = { line: 0, glow: 0, reach: 0 };
    strokeLight({ flashes: [[0, 1], [0.48, 0.62], [0.96, 0.42]] }, AFTER - 0.01, l);
    expect(l.glow).toBeLessThan(0.08);
    strokeLight({ flashes: [[0, 1]] }, AFTER + 0.01, l);
    expect(l.glow + l.line).toBe(0);
  });
});

describe('where it strikes', () => {
  for (const [kind, level] of [['towers', 2], ['ceiling', 2], ['decks', 2], ['sea', 1], ['towers', 1]] as const) it(`${kind}, from level ${level}: from cloud, and away from every road`, () => {
    const { solid, map } = sky('straight', kind, level);
    const kinds = new Set<string>();
    for (let n = 0; n < 25; n++) {
      const eye = [0, map.route[0].y[0] + 6, -200 - n * 90], got = placeStroke(solid, 4, n, eye, 0, -1, level);
      if (!got) continue;
      kinds.add(got.kind);
      expect(solid.solid(got.a[0], got.a[1], got.a[2]) || got.kind !== 'ground').toBe(true);
      if (got.kind === 'across') { expect(solid.value(...(got.a as [number, number, number]))).toBeGreaterThan(-12); expect(solid.value(...(got.b as [number, number, number]))).toBeGreaterThan(-12); }
      if (got.kind === 'ground') expect(got.b[1]).toBe(0);
      for (const p of [got.a, got.b]) {
        expect(Math.hypot(p[0] - eye[0], p[2] - eye[2])).toBeGreaterThan(STRIKE_FAR[0] * 0.85);
        for (const r of map.roads) for (let i = 0; i < r.x.length; i += 6) expect(Math.hypot(p[0] - r.x[i], p[2] - r.z[i])).toBeGreaterThan(STRIKE_OFF_ROAD - 13);
      }
    }
    expect(kinds.size).toBeGreaterThan(0);
  });
  it('no nearer than that as it strikes, however fast the riders come on while its leader feels its way', () => {
    for (const speed of [120, 270]) {
      const { solid, map } = sky('straight', 'decks'), up = map.route[0].y[0] + 6, L = new Lightning(4), struck = new Set<number>();
      L.often = 3;
      for (let t = 0; t < 14; t += 1 / 60) {
        const eye = [0, up, -200 - speed * t];
        L.update(1 / 60, 1, solid, eye, 0, -1, 2, 0.001, [], new THREE.Color(1, 0, 0), speed, -eye[2]);
        const { alight, time } = L as unknown as { alight: (Stroke | null)[]; time: number };
        for (const s of alight) if (s && time >= s.at && !struck.has(s.seed)) {
          struck.add(s.seed);
          for (const p of [s.a, s.m, s.b]) expect(Math.hypot(p[0] - eye[0], p[2] - eye[2]), `at ${speed} m/s`).toBeGreaterThan(STRIKE_FAR[0] * 0.84);
        }
      }
      expect(struck.size).toBeGreaterThan(4);
    }
  });
  it('has its place looked for a few tries a frame, before its leader comes, not all in one', () => {
    const { solid, map } = sky('straight', 'towers'), L = new Lightning(4), looked = L as unknown as { look: { next(): unknown } | null };
    let tries = 0, most = 0, all = 0, look: unknown = null;
    for (let t = 0; t < 40; t += 1 / 60) {
      tries = 0;
      L.update(1 / 60, 1, solid, [0, map.route[0].y[0] + 6, -200 - 60 * t], 0, -1, 2, 0.001, [], new THREE.Color(1, 0, 0), 60, 200 + 60 * t);
      const now = looked.look;
      // (counted from its second frame on: it is made and first asked in the same one)
      if (now && now !== look) { look = now; const next = now.next.bind(now); now.next = () => { tries++; return next(); }; }
      most = Math.max(most, tries);
      all += tries;
    }
    expect(all).toBeGreaterThan(50);
    expect(most).toBeLessThanOrEqual(3);
  });
  it('the same storm from the same seed', () => {
    const { solid } = sky('straight', 'towers');
    expect(placeStroke(solid, 4, 2, [0, 146, -500], 0, -1, 2)).toEqual(placeStroke(solid, 4, 2, [0, 146, -500], 0, -1, 2));
  });
  it('another storm for another run, and for another stretch of the same (REVIEW 3 of PR #633, 1.6: every storm was the same one)', () => {
    const when = (seed: number, strip: number) => { let last: Stroke | null = null; return Array.from({ length: 8 }, (_, n) => { const s = strokeAfter(stormSeed(seed, strip), n, last); last = { ...s, kind: 'ground', a: [], m: [], b: [] }; return s.at.toFixed(2); }).join(); };
    const all = [1, 2, 3, 4, 5].flatMap((seed) => [900, 12400].map((strip) => when(seed, strip)));
    expect(new Set(all).size).toBe(10);
    expect(when(3, 900)).toBe(when(3, 900));
  });
});

it('an arc in a lane cannot reach out of it, forks, kinks, glow and all', () => {
  expect(arcReach()).toBeLessThan(LANE_ARC.lane / 2);
});

describe('colours', () => {
  const lin = (hex: string) => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as RGB;
  const light = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const all = PALETTES.map((p) => CLOUD_PRIMES.map((q) => lin(primeHex(p, q))));
  it('are as dark in every palette and every blend of two, and none is near the hazard red', () => {
    for (const a of all) for (const b of all) for (const k of [0, 0.25, 0.5, 0.75]) {
      const { tones, aurora, auroraTop } = cloudColours(a.map((c, i) => c.map((v, j) => v + (b[i][j] - v) * k) as RGB));
      tones.forEach((t, i) => { expect(light(t)).toBeCloseTo(CLOUD_TONES[i], 5); expect(redness(t)).toBeLessThan(0.4); });
      for (const c of [aurora, auroraTop]) expect(redness(c)).toBeLessThan(0.4);
    }
  });
});

describe('a bolt is a crystal tree upside down', () => {
  for (const sort of ['far', 'lane'] as const) it(`${sort}: its trunk runs from end to end, every branch grows from one already there, and none goes out of its room or past its end`, () => {
    const s = boltShape(BOLTS[sort]), n = s.foot.length / 4, row = (BOLTS[sort].pieces + 1) * 2, branches: { a: number[]; b: number[]; t0: number; t1: number; main: boolean }[] = [];
    for (let i = 0; i < n; i += row) {
      const a = [0, 1, 2].map((k) => s.foot[i * 4 + k]);
      branches.push({ a, b: a.map((v, k) => v + s.way[i * 4 + k]), t0: s.when[i * 4], t1: s.when[i * 4 + 1], main: s.when[i * 4 + 3] === 1 });
    }
    expect(branches.length).toBeGreaterThan(20);
    const trunk = branches.filter((b) => b.main);
    trunk[0].a.forEach((v) => expect(v).toBeCloseTo(0, 5));
    [1, 0, 0].forEach((v, k) => expect(trunk[trunk.length - 1].b[k]).toBeCloseTo(v, 5));
    for (const b of branches) {
      for (const p of [b.a, b.b]) { expect(Math.hypot(p[1], p[2])).toBeLessThan(1.0001); expect(p[0]).toBeLessThan(1.0001); }
      if (b === branches[0]) continue;
      // on some branch that had grown that far when it started
      const from = branches.some((o) => {
        if (o === b) return false;
        const w = o.b.map((v, k) => v - o.a[k]), t = w.reduce((q, v, k) => q + v * (b.a[k] - o.a[k]), 0) / w.reduce((q, v) => q + v * v, 0);
        return t > 0 && t < 1.001 && Math.hypot(...w.map((v, k) => o.a[k] + v * t - b.a[k])) < 1e-3 && o.t0 + (o.t1 - o.t0) * t <= b.t0 + 1e-3;
      });
      expect(from).toBe(true);
    }
  });
});
