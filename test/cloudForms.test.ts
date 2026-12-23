/** The ready-made clouds (src/render/cloudForms.ts): shaped as clouds are, drawn from their own solid, no hole to be seen into, and never in a road's way. */
import '../src/levelsPage'; // (hyperspace's levels, asked for)
import { describe, expect, it } from 'vitest';
import { DISCS, Heap, HEAPS, type CloudForm } from '../src/render/cloudForms';
import { buildCloudTile, CLOUD_TILE } from '../src/render/cloudMesh';
import { CLOUD_CLEAR, CLOUD_FLOOR } from '../src/render/cloudSolid';
import { sky } from './cloudsKit';

const all: [string, CloudForm][] = [...(['near', 'far'] as const).flatMap((k) => [...HEAPS[k].map((h, i): [string, CloudForm] => [`${k} heap ${i}`, h]), [`${k} disc`, DISCS[k]] as [string, CloudForm]])];
const V = (a: Float32Array, v: number): [number, number, number] => [a[v * 3], a[v * 3 + 1], a[v * 3 + 2]];

describe('the mesh of each', () => {
  for (const [name, form] of all) it(`${name}: on its solid's face or inside it, facing out, and open only where another lobe covers it`, () => {
    const m = form.mesh, edges = new Map<string, number>(), key = (v: number) => V(m.position, v).map((q) => q.toFixed(5)).join();
    for (let v = 0; v < m.position.length / 3; v++) expect(form.field(...V(m.position, v))).toBeGreaterThan(-0.03);
    let out = 0;
    for (let i = 0; i < m.index.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => V(m.position, m.index[i + k])), u = b.map((q, k) => q - a[k]), w = c.map((q, k) => q - a[k]);
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n), to = V(m.normal, m.index[i]);
      if (l > 1e-7 && n[0] * to[0] + n[1] * to[1] + n[2] * to[2] > 0) out++;
      for (let k = 0; k < 3; k++) { const p = key(m.index[i + k]), q = key(m.index[i + ((k + 1) % 3)]); if (p === q) continue; const e = p < q ? `${p}|${q}` : `${q}|${p}`; edges.set(e, (edges.get(e) ?? 0) + (p < q ? 1 : -1)); }
    }
    expect(out / (m.index.length / 3)).toBeGreaterThan(0.98);
    for (const [e, left] of edges) if (left) for (const p of e.split('|')) {
      const [x, y, z] = p.split(',').map(Number);
      // (each end of a loose edge is in some lobe it is not on the face of, or down at the flat base among them)
      const deep = form instanceof Heap ? Math.max(...form.lobes.map((o) => o.r - Math.hypot(x - o.x, y - o.y, z - o.z))) : -1;
      if (deep < -1e-4) throw new Error(`${name}: a loose edge in plain sight at ${p}`);
    }
  });
  it('from any side, below too, no hole shows its inside', () => {
    for (const [name, form] of all) {
      const m = form.mesh, h = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
      let looked = 0;
      for (let i = 0; looked < 700 && i < 9000; i++) {
        // from well outside, at a place well inside
        const to = [h(i) * 1.8 - 0.9, form.low + h(i + 0.3) * (form.top - form.low), h(i + 0.6) * 1.4 - 0.7];
        // (its mesh is flat-sided, and so a little within its solid: a disc's the more, of few rows)
        if (form.field(to[0], to[1], to[2]) < (form instanceof Heap ? 0.06 : 0.25)) continue;
        looked++;
        const a = h(i + 0.1) * Math.PI * 2, y = h(i + 0.8) * 2 - 1, c = Math.sqrt(1 - y * y), d = [-Math.cos(a) * c, -y, -Math.sin(a) * c], from = to.map((q, k) => q - d[k] * 4);
        let near = Infinity, facing = 0;
        for (let t = 0; t < m.index.length; t += 3) {
          const [p, q, r] = [0, 1, 2].map((k) => V(m.position, m.index[t + k])), u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], w = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
          const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], e = n[0] * d[0] + n[1] * d[1] + n[2] * d[2];
          if (Math.abs(e) < 1e-12) continue;
          const g = [from[0] - p[0], from[1] - p[1], from[2] - p[2]], x = [d[1] * g[2] - d[2] * g[1], d[2] * g[0] - d[0] * g[2], d[0] * g[1] - d[1] * g[0]];
          const v1 = (w[0] * x[0] + w[1] * x[1] + w[2] * x[2]) / e, v2 = -(u[0] * x[0] + u[1] * x[1] + u[2] * x[2]) / e, at = -(n[0] * g[0] + n[1] * g[1] + n[2] * g[2]) / e;
          if (v1 < 0 || v2 < 0 || v1 + v2 > 1 || at < 0 || at > near) continue;
          near = at;
          facing = -Math.sign(e);
        }
        if (facing !== 1 || near > 4) throw new Error(`${name}: seen into, looking along ${d.map((q) => q.toFixed(2))} at ${to.map((q) => q.toFixed(2))}`);
      }
      expect(looked).toBeGreaterThan(300);
    }
  });
  it('heaps are wider than tall, flat below, highest near the middle, and their small ends low', () => {
    for (const h of [...HEAPS.near, ...HEAPS.far]) {
      const l = (h as Heap).lobes, high = (x: number) => Math.max(0, ...l.map((o) => (Math.abs(x - o.x) < o.r ? o.y + Math.sqrt(o.r ** 2 - (x - o.x) ** 2) : 0)));
      expect(h.top).toBeLessThan(1.15);
      for (const x of [-0.93, 0.93]) expect(high(x)).toBeLessThan(h.top * 0.55);
      const peak = Array.from({ length: 81 }, (_, i) => i / 40 - 1).reduce((a, x) => (high(x) > high(a) ? x : a), 0);
      expect(Math.abs(peak)).toBeLessThan(0.55);
      // (no gap along its base)
      for (let x = -0.9; x < 0.9; x += 0.05) { let most = -1; for (let z = -0.6; z < 0.6; z += 0.05) most = Math.max(most, h.field(x, 0.03, z)); expect(most).toBeGreaterThan(0); }
      expect(h.field(0, -0.01, 0)).toBeLessThan(0);
    }
  });
});

describe('where they stand', () => {
  for (const [ride, kind] of [['split', 'scattered'], ['climb', 'discs'], ['dive', 'scattered'], ['split', 'sea']] as const) it(`${ride}, ${kind}: whole, and none of any one in a road's clear way`, () => {
    const { map, solid } = sky(ride, kind);
    let n = 0, near = 0;
    for (let ix = -6; ix < 6; ix++) for (let iz = -26; iz < 2; iz++) for (const s of solid.standingIn(ix * CLOUD_TILE, iz * CLOUD_TILE, CLOUD_TILE)) {
      n++;
      expect(s.y + s.form.low * s.sy).toBeGreaterThan(CLOUD_FLOOR);
      const wide = s.form.across * Math.max(s.sx, s.sz);
      for (const r of map.roads) for (let i = 0; i < r.x.length; i++) {
        const far = Math.hypot(r.x[i] - s.x, r.z[i] - s.z);
        if (far < 190) near++;
        if (far < wide + CLOUD_CLEAR.side + 12) expect(s.y + s.form.low * s.sy > r.y[i] + CLOUD_CLEAR.up || s.y + s.form.top * s.sy < r.y[i] - CLOUD_CLEAR.down).toBe(true);
      }
    }
    expect(n).toBeGreaterThan(40);
    expect(near).toBeGreaterThan(40);
  });
  it('each is in the solid where its mesh is, and in one tile only', () => {
    const { solid } = sky('split', 'scattered');
    const s = solid.standingIn(-CLOUD_TILE * 4, -CLOUD_TILE * 12, CLOUD_TILE * 6);
    expect(s.length).toBeGreaterThan(8);
    for (const q of s) expect(solid.solid(q.x, q.y + 0.25 * q.sy, q.z)).toBe(true);
    let each = 0, corners = 0;
    for (let i = 0; i < 6; i++) for (let k = 0; k < 6; k++) { each += solid.standingIn((i - 4) * CLOUD_TILE, (k - 12) * CLOUD_TILE, CLOUD_TILE).length; corners += buildCloudTile(solid, i - 4, k - 12).index.length; }
    expect(each).toBe(s.length);
    expect(corners).toBe(s.reduce((n, q) => n + q.form.mesh.index.length, 0));
  });
});

/** How much of its hull a form's outline fills, seen along an axis (0 from the end, 1 from below, 2 from the side), and how deep it is for its width. */
function outline(form: CloudForm, axis: 0 | 1 | 2) {
  const m = form.mesh, [i, j] = [[2, 1], [0, 2], [0, 1]][axis], N = 160, on = new Uint8Array(N * N), P = (v: number) => [m.position[v * 3 + i], m.position[v * 3 + j]];
  const pts = Array.from({ length: m.position.length / 3 }, (_, v) => P(v)), cell = 2.6 / N, g = (q: number) => (q + 1.3) / cell;
  for (let t = 0; t < m.index.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => pts[m.index[t + k]].map(g)), e = (p: number[], q: number[], x: number, y: number) => (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]);
    for (let y = Math.floor(Math.min(a[1], b[1], c[1])); y <= Math.max(a[1], b[1], c[1]); y++) for (let x = Math.floor(Math.min(a[0], b[0], c[0])); x <= Math.max(a[0], b[0], c[0]); x++) {
      const s = [e(a, b, x + 0.5, y + 0.5), e(b, c, x + 0.5, y + 0.5), e(c, a, x + 0.5, y + 0.5)];
      if (s.every((q) => q >= 0) || s.every((q) => q <= 0)) on[y * N + x] = 1;
    }
  }
  const area = on.reduce((n, q) => n + q, 0) * cell * cell, sorted = [...pts].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const half = (l: number[][]) => { const h: number[][] = []; for (const p of l) { while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (p[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (p[0] - h[h.length - 2][0]) <= 0) h.pop(); h.push(p); } return h.slice(0, -1); };
  const hull = [...half(sorted), ...half(sorted.reverse())];
  let twice = 0;
  hull.forEach((p, k) => { const q = hull[(k + 1) % hull.length]; twice += p[0] * q[1] - q[0] * p[1]; });
  const wide = (k: number) => Math.max(...pts.map((p) => p[k])) - Math.min(...pts.map((p) => p[k]));
  return { fills: area / (Math.abs(twice) / 2), deep: wide(1) / wide(0) };
}

// (REVIEW 2 of PR #633, bug 2: a small cloud with little behind it, seen from its end or from below, was a row of balls)
it('a heap is one cloud from its end and from below as from the side: no outline of it is deeply notched, and it is as deep as a cloud', () => {
  for (const h of [...HEAPS.near, ...HEAPS.far]) {
    for (const axis of [0, 1, 2] as const) expect(outline(h, axis).fills, `from ${['the end', 'below', 'the side'][axis]}`).toBeGreaterThan(0.8);
    expect(outline(h, 1).deep).toBeGreaterThan(0.45);
  }
});
