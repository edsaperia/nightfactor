/**
 * Bright vehicles (Ed, 2026-12-12, question 605: "Vehicles (cars, buses, etc) seem to all come in a dark metal texture.
 * can we vary this to include bright colours and stripes like bikes have?", answer "1, they can be as glossy as the
 * bikes"): about half of all vehicles in bright gloss paint, a third of those with stripes, two-tone or a livery, from
 * their own dice; burnt ones dark; every paint and livery colour well away from every palette's hazard colour.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PALETTES } from '../src/render/palettes';
import { chroma, deltaEHex, hueGap } from '../src/render/colorMath';
import { BRIGHT_PAINTS, BRIGHT_SHARE, brightFinish, CAR_PAINTS, POLICE, POLICE_DARK, TAXI } from '../src/render/obstacleKit';
import { clearOfHazard, HAZARD_CLEAR, hazardDistance, LIVERY_COLOURS, LIVERY_STYLES, packCamo, packLivery, unpackCamo, unpackLivery } from '../src/render/camo';
import { CATALOGUE, RUNNING_CARS, variantModel } from '../src/render/obstacleCatalogue';
import type { SizeClass } from '../src/sim/sizeClasses';

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
/** At least this far from a palette's hazard colour (ΔE2000, as the hazard colour keeps from the primes and the city). */
const MIN_DELTA_E = 25;
/** And, where both are coloured, at least this far round the hue circle unless much further in lightness (ΔE 35). */
const MIN_HUE_GAP = 25;

/** The livery codes a model's paint carries (none for a faded or burnt vehicle). */
function liveries(v: (typeof CATALOGUE)[number], b: number, variation: number): { codes: Set<number>; uv: THREE.BufferAttribute; tint: THREE.BufferAttribute } {
  const m = variantModel(v, b, v.classes[0] as Exclude<SizeClass, 'huge'>, variation);
  const g = m.geos.paint!;
  const tint = g.attributes.aTint as THREE.BufferAttribute;
  const codes = new Set<number>();
  for (let i = 0; i < tint.count; i++) {
    const c = Math.floor(tint.getX(i));
    if (unpackLivery(c)) codes.add(c);
  }
  return { codes, uv: g.attributes.uv as THREE.BufferAttribute, tint };
}

describe('bright vehicles (question 605)', () => {
  /** Why a colour is near a hazard colour (ΔE2000 under 25, or under 35 and less than 25° round the hue circle), or null. */
  const near = (c: number, hazard: string): string | null => {
    const e = deltaEHex(hex(c), hazard);
    if (e < MIN_DELTA_E) return `ΔE ${e.toFixed(1)}`;
    if (chroma(hex(c)) >= 15 && chroma(hazard) >= 15 && e < 35 && hueGap(hex(c), hazard) < MIN_HUE_GAP) return `${hueGap(hex(c), hazard).toFixed(0)}°`;
    return null;
  };

  it('under each palette, every vehicle\'s paint as worn stands well clear of that palette\'s hazard colour (Ed: "only when that particular palette is active")', () => {
    const bad: string[] = [];
    for (const [name, p] of Object.entries(PALETTES)) {
      const hz = parseInt(p.hazard.slice(1), 16);
      BRIGHT_PAINTS.forEach((c, i) => {
        const worn = BRIGHT_PAINTS[clearOfHazard(i, hz)];
        const why = near(worn, p.hazard);
        if (why) bad.push(`${hex(c)} worn as ${hex(worn)} under ${name} (hazard ${p.hazard}): ${why}`);
        // (the shader measures the same way in single precision: no paint sits on the edge)
        expect(Math.abs(hazardDistance(c, hz) - HAZARD_CLEAR.t), `${hex(c)} under ${name}`).toBeGreaterThan(0.005);
      });
      for (const c of LIVERY_COLOURS) {
        const why = near(c, p.hazard);
        if (why) bad.push(`livery colour ${hex(c)} under ${name}: ${why}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('a palette changes only the paints near its own hazard colour: most keep theirs, and those near it wear another', () => {
    for (const [name, p] of Object.entries(PALETTES)) {
      const hz = parseInt(p.hazard.slice(1), 16);
      const kept = BRIGHT_PAINTS.filter((_, i) => clearOfHazard(i, hz) === i).length;
      expect(kept, name).toBeGreaterThanOrEqual(BRIGHT_PAINTS.length - 5);
      BRIGHT_PAINTS.forEach((c, i) => {
        if (near(c, p.hazard)) expect(clearOfHazard(i, hz), `${hex(c)} under ${name}`).not.toBe(i);
      });
    }
    // Red, pink, green and sky blue are among them, kept wherever no palette's hazard is near.
    expect(BRIGHT_PAINTS).toEqual(expect.arrayContaining([0xc8161c, 0xe0368a, 0x9ac81c, 0x3a9ad8]));
  });

  it('are bright: saturated or clean whites and blacks, unlike the faded paints', () => {
    for (const c of BRIGHT_PAINTS) expect(CAR_PAINTS).not.toContain(c);
    const vivid = BRIGHT_PAINTS.filter((c) => chroma(hex(c)) >= 45);
    // (all vivid but the white, the black, the deep red, the navy, the sky blue and the teal)
    expect(vivid.length).toBeGreaterThanOrEqual(BRIGHT_PAINTS.length - 6);
  });

  it('four in five are bright (Ed: "20% vehicles dark, the rest colourful"), a third of those in a livery, whose colours stand clear of the paint', () => {
    let bright = 0;
    let livery = 0;
    const N = 30;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (let k = 0; k < 8; k++) {
      const f = brightFinish([(i + 0.5) / N, (j + 0.5) / N, (k + 0.5) / 8]);
      if (!f) continue;
      bright++;
      expect(f.finish.style).not.toBe('own');
      if (f.finish.style !== 'gloss') {
        livery++;
        expect(f.finish.a).not.toBe(f.finish.b);
        expect(deltaEHex(hex(LIVERY_COLOURS[f.finish.a]), hex(f.paint))).toBeGreaterThanOrEqual(25);
        expect(BRIGHT_PAINTS[f.finish.paint]).toBe(f.paint);
      }
    }
    expect(BRIGHT_SHARE).toBe(0.8);
    expect(bright / (N * N * 8)).toBeCloseTo(0.8, 2);
    expect(livery / bright).toBeCloseTo(1 / 3, 1);
  });

  it('a livery code is not a camo code, and comes back as packed', () => {
    for (const style of LIVERY_STYLES) for (const a of [0, 3, 7]) for (const b of [1, 6]) for (const paint of [0, 9, BRIGHT_PAINTS.length - 1]) {
      const code = packLivery(style, a, b, paint);
      expect(unpackLivery(code)).toEqual({ style, a, b, paint });
      expect(Math.fround(code)).toBe(code);
    }
    expect(unpackLivery(packCamo('hazard', 3, 1, 2))).toBeNull();
    expect(unpackCamo(packCamo('hazard', 3, 1, 2)).pattern).toBe('hazard');
  });

  it('comes from the vehicle\'s own dice: most of the cars, vans and lorries, the same each time', () => {
    for (const id of ['car', 'van', 'running-car', 'box-truck', 'bus']) {
      const v = [...CATALOGUE, ...RUNNING_CARS].find((x) => x.id === id)!;
      let n = 0;
      const M = 40;
      for (let variation = 0; variation < M; variation++) if (liveries(v, 0, variation).codes.size) n++;
      expect(n / M, id).toBeGreaterThan(0.6);
      expect(n / M, id).toBeLessThan(0.95);
      expect([...liveries(v, 0, 5).codes]).toEqual([...liveries(v, 0, 5).codes]);
    }
  });

  it('never on a burnt-out car; a taxi in its own gloss yellow, a police cruiser in its own gloss white (Ed: "bright yellow and black", "white and blue")', () => {
    const burnt = CATALOGUE.find((x) => x.id === 'burnt-car')!;
    for (let b = 0; b < burnt.builds; b++) for (const variation of [0, 1, 2, 3, 77]) expect(liveries(burnt, b, variation).codes.size, `burnt ${b} ${variation}`).toBe(0);
    for (const [id, paint] of [['taxi', TAXI], ['police', POLICE]] as const) {
      const v = CATALOGUE.find((x) => x.id === id)!;
      for (const variation of [0, 1, 2, 3, 77]) {
        const codes = [...liveries(v, 0, variation).codes].map((c) => unpackLivery(c)!);
        expect(codes.length, `${id} ${variation}`).toBe(1);
        expect(codes[0].style).toBe('own');
        expect(BRIGHT_PAINTS[codes[0].paint]).toBe(paint);
      }
    }
    // The taxi's yellow, the police white and blue: clear of every palette's hazard colour, so never swapped.
    for (const [name, p] of Object.entries(PALETTES)) for (const c of [TAXI, POLICE, POLICE_DARK]) expect(near(c, p.hazard), `${hex(c)} under ${name}`).toBeNull();
  });

  it('lays its livery on the vehicle\'s own coordinates, across its width and up its height, however it is turned, with little tint', () => {
    const v = CATALOGUE.find((x) => x.id === 'car')!;
    let seen = 0;
    for (let b = 0; b < v.builds * (v.angles ?? 1); b += 3) for (let variation = 0; variation < 12; variation++) {
      const { codes, uv, tint } = liveries(v, b, variation);
      if (!codes.size) continue;
      seen++;
      for (let i = 0; i < tint.count; i++) {
        if (!unpackLivery(Math.floor(tint.getX(i)))) continue;
        expect(tint.getX(i) - Math.floor(tint.getX(i))).toBeLessThanOrEqual(0.15 + 1e-3);
        expect(Math.abs(uv.getX(i))).toBeLessThanOrEqual(1.25);
        expect(uv.getY(i)).toBeGreaterThanOrEqual(-0.05);
        expect(uv.getY(i)).toBeLessThanOrEqual(1.25);
      }
    }
    expect(seen).toBeGreaterThan(5);
  });
});
