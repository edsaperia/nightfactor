/**
 * The models' census (question 706, 2026-12-20): every catalogue model built in Node, with what it costs (triangles,
 * vertices, draw calls, vertex data, build time) and a digest of every byte it hands the GPU, so a change to the
 * builders that should change nothing on the screen can be shown to change nothing at all (the same digest, model for
 * model). Run with `node scripts/model-census.cjs [--json] [--digest] [--only id,id] [--limit N]`.
 */
import * as THREE from 'three';
import { barricadeModel, catalogueModel, catalogueStats, dressFor, CATALOGUE, MACHINES, TANKS, variantModel, type Variant } from '../src/render/obstacleCatalogue';
import { BARRICADES } from '../src/render/obstacleKit';
import { BUILDERS, modelFor } from '../src/render/obstacleModels';
import { createState, step, STEP, type LadderKind } from '../src/sim/sim';
import { factorise } from '../src/sim/primes';
import { tuning } from '../src/sim/tuning';
import type { SizeClass } from '../src/sim/sizeClasses';
import type { Model } from '../src/render/obstacleModels';

export interface Row {
  id: string;
  name: string;
  cls: SizeClass;
  builds: number;
  /** per build, averaged over the builds measured */
  tris: number;
  verts: number;
  draws: number;
  kb: number;
  ms: number;
}

/** FNV-1a over bytes, folded into a running hash. */
function fnv(h: number, bytes: Uint8Array): number {
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/**
 * (A flame's `aSeed`, its flicker's phase, is left out: the ladder's flames take it from Math.random, and three.js draws
 * Math.random for every geometry's uuid, so it follows how many geometries were made before it, not what was built.)
 */
function geoDigest(h: number, g: THREE.BufferGeometry, flames = false): number {
  for (const name of Object.keys(g.attributes).sort()) {
    if (flames && name === 'aSeed') continue;
    const a = g.attributes[name] as THREE.BufferAttribute;
    h = fnv(h, new TextEncoder().encode(`${name}:${a.itemSize}:${a.count}`));
    const arr = a.array as Float32Array;
    h = fnv(h, new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength));
  }
  if (g.index) {
    const arr = g.index.array as Uint16Array;
    h = fnv(h, new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength));
  }
  return h;
}

export function modelDigest(m: Model): number {
  let h = 2166136261;
  for (const slot of Object.keys(m.geos).sort()) h = geoDigest(fnv(h, new TextEncoder().encode(slot)), m.geos[slot as keyof Model['geos']]!);
  if (m.flames) h = geoDigest(fnv(h, new TextEncoder().encode('flames')), m.flames, true);
  h = fnv(h, new TextEncoder().encode(JSON.stringify({ top: m.top, light: m.light, lp: m.lightPower, f: m.fight, b: m.beacons, g: m.gait, fall: m.fall, name: m.name, moves: m.moves })));
  return h;
}

function cost(m: Model): { tris: number; verts: number; draws: number; bytes: number } {
  let tris = 0, verts = 0, draws = 0, bytes = 0;
  for (const g of [...Object.values(m.geos), m.flames]) {
    if (!g) continue;
    draws++;
    const n = g.attributes.position.count;
    verts += n;
    tris += (g.index ? g.index.count : n) / 3;
    for (const a of Object.values(g.attributes)) bytes += (a as THREE.BufferAttribute).array.byteLength;
    if (g.index) bytes += g.index.array.byteLength;
  }
  return { tris, verts, draws, bytes };
}

const ALL: Variant[] = [...new Set([...CATALOGUE, ...MACHINES, ...TANKS])];

export function run(opts: { only?: string[]; limit?: number; variation?: number } = {}): { rows: Row[]; digest: string; digests: Record<string, number>; totalMs: number } {
  const rows: Row[] = [];
  const digests: Record<string, number> = {};
  let all = 2166136261;
  let totalMs = 0;
  // (a first build warms the shared shapes and the JIT, so the first variant's time is not the warm-up's)
  for (const v of ALL) {
    if (opts.only && !opts.only.includes(v.id)) continue;
    for (const cls of v.classes) {
      if (cls === 'huge') continue;
      const n = Math.min(v.builds * (v.angles ?? 1), opts.limit ?? 6);
      const sum = { tris: 0, verts: 0, draws: 0, bytes: 0, ms: 0 };
      for (let b = 0; b < n; b++) {
        // (flames of the ladder's kind flicker from Math.random: seeded per model, so the digests are the same every run)
        let r = (b * 7919 + 13) >>> 0;
        Math.random = () => ((r = Math.imul(r ^ (r >>> 15), 2246822519) + 0x6d2b79f5 >>> 0) / 4294967296);
        const t0 = performance.now();
        const m = variantModel(v, b, cls, opts.variation ?? 0, cls === 'colossus' ? 1 : 0);
        const ms = performance.now() - t0;
        const c = cost(m);
        sum.tris += c.tris; sum.verts += c.verts; sum.draws += c.draws; sum.bytes += c.bytes; sum.ms += ms;
        const d = modelDigest(m);
        digests[`${v.id}:${cls}:${b}`] = d;
        all = Math.imul(all ^ d, 16777619) >>> 0;
        for (const g of [...Object.values(m.geos), m.flames]) g?.dispose();
      }
      totalMs += sum.ms;
      rows.push({ id: v.id, name: v.name, cls, builds: v.builds * (v.angles ?? 1), tris: sum.tris / n, verts: sum.verts / n, draws: sum.draws / n, kb: sum.bytes / n / 1024, ms: sum.ms / n });
    }
  }
  // The rest built from the kit: the ladder's models, the huge ladder (from 67), the barricades' segments.
  const extra: [string, () => Model][] = [
    ...(Object.keys(BUILDERS) as LadderKind[]).map((kind): [string, () => Model] => [`ladder-${kind}`, () => modelFor(kind, 2)]),
    ...[67, 71, 211, 997, 10007, 1000003, 999999937].map((level): [string, () => Model] => [`huge-${level}`, () => catalogueModel(level, 5, 1, 'huge' as never)]),
    ...BARRICADES.flatMap((d) => (['one', 'left', 'right', 'block'] as const).map((part): [string, () => Model] => [`barricade-${d}-${part}`, () => barricadeModel(d, 1, part)])),
  ];
  for (const [id, make] of extra) {
    if (opts.only && !opts.only.includes(id)) continue;
    let r = 99991;
    Math.random = () => ((r = Math.imul(r ^ (r >>> 15), 2246822519) + 0x6d2b79f5 >>> 0) / 4294967296);
    const t0 = performance.now();
    let m: Model;
    try {
      m = make();
    } catch (err) {
      console.error(id, String(err));
      continue;
    }
    const ms = performance.now() - t0;
    const c = cost(m);
    const d = modelDigest(m);
    digests[id] = d;
    all = Math.imul(all ^ d, 16777619) >>> 0;
    totalMs += ms;
    rows.push({ id, name: m.name ?? id, cls: 'huge', builds: 1, tris: c.tris, verts: c.verts, draws: c.draws, kb: c.bytes / 1024, ms });
  }
  return { rows, digest: all.toString(16).padStart(8, '0'), digests, totalMs };
}

/**
 * How often each model is met: a ride of `seconds` at each held number (the rules as played, a lane change now and
 * then), every obstacle dressed as the game dresses it (`dressFor`), counted once by its model's name (the variant, its
 * build and turn left out) and by the number of new models it took (each a build in play). Per minute ridden.
 */
export function met(scores: number[], seeds: number[], seconds: number): { score: number; perMinute: Record<string, { pieces: number; tris: number; draws: number }>; builds: number }[] {
  const out = [];
  for (const score of scores) {
    const per: Record<string, { pieces: number; tris: number; draws: number }> = {};
    const before = catalogueStats().built;
    for (const seed of seeds) {
      const s = createState(seed, { ...tuning, startScore: score, hyperspace: false });
      const seen = new Set<number>();
      for (let i = 0; i < seconds / STEP; i++) {
        s.alive = true;
        if (s.score !== score) {
          s.score = score;
          s.factors = factorise(score);
        }
        step(s, i % 97 === 0 ? [{ type: 'lane', dir: i % 2 ? 1 : -1 }] : [], tuning);
        for (const o of s.obstacles) {
          if (seen.has(o.id)) continue;
          seen.add(o.id);
          const partner = (id: number) => s.obstacles.find((x) => x.id === id);
          const here = o.pair !== undefined ? !!partner(o.pair) : o.trio ? o.trio.every((id) => !!partner(id)) : true;
          const wall = o.wall !== undefined ? s.walls.find((w) => w.id === o.wall) : undefined;
          let d;
          try {
            d = dressFor(o, here, wall, partner);
          } catch {
            continue;
          }
          if (d.bare) continue;
          const name = (d.model.name ?? 'ladder').split(',')[0];
          const c = cost(d.model);
          const row = (per[name] ??= { pieces: 0, tris: 0, draws: 0 });
          row.pieces++;
          row.tris = c.tris;
          row.draws = c.draws;
        }
      }
    }
    const minutes = (seconds * seeds.length) / 60;
    for (const r of Object.values(per)) r.pieces /= minutes;
    out.push({ score, perMinute: per, builds: (catalogueStats().built - before) / minutes });
  }
  return out;
}

/**
 * The showroom's models (src/render/showroomModels.ts; question 706, 2026-12-20) beside their families' models in the
 * game: each built as `run` builds the catalogue's (every build, every class but huge, up to `limit` a class), with its
 * cost and digest; and each smash wall as the showroom lays one (six lanes, a gate of two lanes then of one), its cost
 * the sum of its distinct lane models. `fresh` marks the showroom's own.
 */
export async function showroom(opts: { limit?: number; variation?: number } = {}): Promise<{ rows: (Row & { fam: string; fresh: boolean })[]; digest: string; digests: Record<string, number> }> {
  const sr = await import('../src/render/showroomModels');
  const rows: (Row & { fam: string; fresh: boolean })[] = [];
  const digests: Record<string, number> = {};
  let all = 2166136261;
  const find = (id: string): Variant => ALL.find((v) => v.id === id)!;
  const fams = Object.keys(sr.FAMILY_NOW) as (keyof typeof sr.FAMILY_NOW)[];
  const list: { fam: string; fresh: boolean; v: Variant }[] = [];
  for (const fam of fams) {
    for (const id of sr.FAMILY_NOW[fam]) list.push({ fam, fresh: false, v: find(id) });
    for (const v of sr.SHOWROOM.filter((s) => s.fam === fam)) list.push({ fam, fresh: true, v });
  }
  for (const { fam, fresh, v } of list) {
    for (const cls of v.classes) {
      if (cls === 'huge') continue;
      const n = Math.min(v.builds * (v.angles ?? 1), opts.limit ?? 6);
      const sum = { tris: 0, verts: 0, draws: 0, bytes: 0, ms: 0 };
      for (let b = 0; b < n; b++) {
        let r = (b * 7919 + 13) >>> 0;
        Math.random = () => ((r = Math.imul(r ^ (r >>> 15), 2246822519) + 0x6d2b79f5 >>> 0) / 4294967296);
        const t0 = performance.now();
        const m = variantModel(v, b, cls, opts.variation ?? 0, cls === 'colossus' ? 1 : 0);
        const ms = performance.now() - t0;
        const c = cost(m);
        sum.tris += c.tris; sum.verts += c.verts; sum.draws += c.draws; sum.bytes += c.bytes; sum.ms += ms;
        const d = modelDigest(m);
        digests[`${v.id}:${cls}:${b}`] = d;
        all = Math.imul(all ^ d, 16777619) >>> 0;
      }
      rows.push({ fam, fresh, id: v.id, name: v.name, cls, builds: v.builds * (v.angles ?? 1), tris: sum.tris / n, verts: sum.verts / n, draws: sum.draws / n, kb: sum.bytes / n / 1024, ms: sum.ms / n });
    }
  }
  // The smash walls: as the showroom's wallCell lays them, both builds.
  const walls: [string, boolean, (lane: number, part: 'one' | 'left' | 'right' | 'block') => Model][] = [
    ...BARRICADES.map((d): [string, boolean, (lane: number, part: 'one' | 'left' | 'right' | 'block') => Model] => [d, false, (lane, part) => barricadeModel(d, lane, part)]),
    ...sr.NEW_BARRICADES.map((d): [string, boolean, (lane: number, part: 'one' | 'left' | 'right' | 'block') => Model] => [d, true, (lane, part) => sr.newBarricadeModel(d, lane, part)]),
  ];
  for (const [design, fresh, make] of walls) {
    for (const two of [true, false]) {
      const part = (lane: number) => (two ? (lane === 2 ? 'left' : lane === 3 ? 'right' : 'block') : lane === 4 ? 'one' : 'block') as 'one' | 'left' | 'right' | 'block';
      let r = 99991;
      Math.random = () => ((r = Math.imul(r ^ (r >>> 15), 2246822519) + 0x6d2b79f5 >>> 0) / 4294967296);
      const seen = new Set<Model>();
      const sum = { tris: 0, verts: 0, draws: 0, bytes: 0, ms: 0 };
      for (let lane = 0; lane < 6; lane++) {
        const t0 = performance.now();
        const m = make(lane, part(lane));
        sum.ms += performance.now() - t0;
        if (seen.has(m)) continue;
        seen.add(m);
        const c = cost(m);
        sum.tris += c.tris; sum.verts += c.verts; sum.draws += c.draws; sum.bytes += c.bytes;
        const d = modelDigest(m);
        digests[`wall-${design}:${lane}:${part(lane)}`] = d;
        all = Math.imul(all ^ d, 16777619) >>> 0;
      }
      rows.push({ fam: 'walls', fresh, id: `wall-${design}`, name: `${design}, gate of ${two ? 2 : 1}`, cls: 'cone', builds: 6, ...sum, kb: sum.bytes / 1024 });
    }
  }
  return { rows, digest: all.toString(16).padStart(8, '0'), digests };
}
