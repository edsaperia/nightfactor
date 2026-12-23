#!/usr/bin/env node
/**
 * A sheet of the ready-made clouds (src/render/cloudForms.ts), each from the side, from an end, from below and from below at a slant: its outline in
 * black, and how it is shaped in flat tones. Drawn from the meshes the game draws, by this script alone: no browser.
 *
 *   node scripts/cloud-forms-sheet.cjs [--out frames/cloud-forms.png] [--set far|near] [--cell 220]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { createServer } = require('vite');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const out = path.resolve(arg('out', 'frames/cloud-forms.png')), set = arg('set', 'far'), C = Number(arg('cell', 220));
/** the ways it is looked at: right and up on the picture, each a unit in the cloud's own space */
const VIEWS = [
  { r: [1, 0, 0], u: [0, 1, 0] },
  { r: [0, 0, 1], u: [0, 1, 0] },
  { r: [1, 0, 0], u: [0, 0, 1] },
  { r: [0.6, 0, 0.8], u: [-0.8 * 0.5, 0.866, 0.6 * 0.5] },
];
function png(w, h, px) {
  const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; };
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(d.length); c.writeUInt32BE(crc(b)); return Buffer.concat([n, b, c]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8;
  const rows = Buffer.alloc((w + 1) * h); for (let y = 0; y < h; y++) Buffer.from(px.buffer, y * w, w).copy(rows, y * (w + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}
(async () => {
  const server = await createServer({ server: { middlewareMode: true }, logLevel: 'silent', appType: 'custom' });
  const { HEAPS } = await server.ssrLoadModule('/src/render/cloudForms.ts');
  const forms = HEAPS[set], W = forms.length * C, H = VIEWS.length * 2 * C, px = new Uint8Array(W * H).fill(255), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  forms.forEach((form, col) => VIEWS.forEach((v, n) => {
    const m = form.mesh, z = new Float32Array(C * C).fill(1e9), tone = new Uint8Array(C * C).fill(255);
    // (towards what is looked at)
    const f = [v.u[1] * v.r[2] - v.u[2] * v.r[1], v.u[2] * v.r[0] - v.u[0] * v.r[2], v.u[0] * v.r[1] - v.u[1] * v.r[0]], light = [0.35, 0.75, 0.55];
    if (n > 1 && f[1] < 0) for (let k = 0; k < 3; k++) f[k] = -f[k];
    const S = C / 2.9, P = (i) => { const p = [m.position[i * 3], m.position[i * 3 + 1] - form.top * 0.45, m.position[i * 3 + 2]]; return [C / 2 + dot(p, v.r) * S, C / 2 - dot(p, v.u) * S, dot(p, f)]; };
    for (let t = 0; t < m.index.length; t += 3) {
      const id = [0, 1, 2].map((k) => m.index[t + k]), [a, b, c] = id.map(P), area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (Math.abs(area) < 1e-9) continue;
      const lo = (k) => Math.max(0, Math.floor(Math.min(a[k], b[k], c[k]))), hi = (k) => Math.min(C - 1, Math.ceil(Math.max(a[k], b[k], c[k])));
      for (let y = lo(1); y <= hi(1); y++) for (let x = lo(0); x <= hi(0); x++) {
        const w1 = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / area, w2 = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area, w0 = 1 - w1 - w2;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const d = w0 * a[2] + w1 * b[2] + w2 * c[2], q = y * C + x;
        if (d >= z[q]) continue;
        z[q] = d;
        const N = [0, 1, 2].map((k) => w0 * m.normal[id[0] * 3 + k] + w1 * m.normal[id[1] * 3 + k] + w2 * m.normal[id[2] * 3 + k]);
        tone[q] = 40 + Math.floor(Math.max(0, Math.min(0.99, 0.5 + 0.5 * dot(N, light))) * 6) * 32;
      }
    }
    for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) { const q = y * C + x, at = (r) => ((n * 2 + r) * C + y) * W + col * C + x; px[at(0)] = tone[q] < 255 || z[q] < 1e9 ? 0 : 255; px[at(1)] = tone[q]; }
  }));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, png(W, H, px));
  console.log(out, forms.map((f) => f.mesh.index.length / 3).join(' '), 'triangles');
  await server.close();
})().catch((e) => { console.error(e); process.exit(1); });
