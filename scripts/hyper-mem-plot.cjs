#!/usr/bin/env node
/**
 * Charts for scripts/hyper-mem.cjs: one or more runs' mem.json drawn together, a line each, against seconds.
 *
 *   node scripts/hyper-mem-plot.cjs OUT.png "label=path/mem.json" ["label=path/mem.json" ...]
 *
 * Writes OUT.png (and OUT.html, the same charts as inline SVG).
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');

const SERIES = [
  ['JS heap after a forced GC, MB', (s) => s.heapMb],
  ['live geometries (three.js)', (s) => s.geometries],
  ['WebGL buffers, MB', (s) => s.gl?.bufferMb],
  ['textures, MB (estimate)', (s) => s.gl?.textureMb],
  ['live textures (three.js)', (s) => s.textures],
  ['shader programs', (s) => s.programs],
  ["music bars' AudioBuffers alive", (s) => s.live?.barBuffers],
  ['audio rendered since load, MB', (s) => (s.made ? (s.made.renderedBytes ?? 0) / 1048576 : undefined)],
];
const COLOURS = ['#2a7ab8', '#c4572a', '#3a8a4a', '#7a4ab0', '#a08020', '#555'];

function chart(runs) {
  // (scripts/replay-mem.cjs counts frames at 10 a second, not seconds)
  for (const r of runs) for (const s of r.samples) if (s.t === undefined) s.t = s.frame / 10;
  const shown = SERIES.filter(([, f]) => runs.some((r) => r.samples.some((s) => f(s) !== undefined)));
  const W = 520, H = 200, P = { l: 56, r: 12, t: 26, b: 28 };
  const tmax = Math.max(...runs.flatMap((r) => r.samples.map((s) => s.t)));
  const one = ([title, f]) => {
    const vals = runs.flatMap((r) => r.samples.map(f).filter((v) => v !== undefined && v !== null));
    if (!vals.length) return '';
    let lo = Math.min(0, ...vals), hi = Math.max(...vals);
    if (hi - lo < 1e-9) hi = lo + 1;
    const x = (t) => P.l + (t / tmax) * (W - P.l - P.r);
    const y = (v) => H - P.b - ((v - lo) / (hi - lo)) * (H - P.t - P.b);
    const lines = runs.map((r, i) => `<polyline points="${r.samples.map((s) => `${x(s.t).toFixed(1)},${y(f(s) ?? 0).toFixed(1)}`).join(' ')}" fill="none" stroke="${COLOURS[i % COLOURS.length]}" stroke-width="1.6"/>`).join('');
    const ticks = [lo, (lo + hi) / 2, hi].map((v) => `<text x="${P.l - 6}" y="${y(v) + 4}" text-anchor="end">${+v.toFixed(v >= 100 ? 0 : 1)}</text><line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" class="g"/>`).join('');
    const xt = [];
    for (let t = 0; t <= tmax; t += tmax > 200 ? 60 : 30) xt.push(`<text x="${x(t)}" y="${H - 8}" text-anchor="middle">${t}</text>`);
    return `<svg width="${W}" height="${H}"><text x="${P.l}" y="16" class="t">${title}</text>${ticks}${xt.join('')}${lines}</svg>`;
  };
  const legend = runs.map((r, i) => `<span style="color:${COLOURS[i % COLOURS.length]}">■</span> ${r.label} <small>(${r.code ? 'replay' : `?${r.query}`}, ${r.size}${r.dpr ? ` @${r.dpr}` : ''}${r.safe ? ', never hit' : ''})</small>`).join('<br>');
  return `<!doctype html><meta charset="utf-8"><title>Night Factor memory</title><style>body{font:13px system-ui,sans-serif;margin:16px;background:#fff;color:#222}svg text{font-size:11px;fill:#555}svg .t{font-size:12px;fill:#222;font-weight:600}.g{stroke:#e4e4e4}.grid{display:grid;grid-template-columns:repeat(2,520px);gap:8px 24px}</style>
<h3 style="margin:0 0 6px">Night Factor memory over a ride (Chromium, SwiftShader). x: seconds of play.</h3><p style="margin:0 0 10px">${legend}</p><div class="grid">${shown.map(one).join('')}</div>`;
}

async function main() {
  const [out, ...specs] = process.argv.slice(2);
  const runs = specs.map((s) => {
    const cut = s.lastIndexOf('='); const label = s.slice(0, cut), file = s.slice(cut + 1);
    return { label, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
  });
  const html = chart(runs);
  fs.writeFileSync(out.replace(/\.png$/, '.html'), html);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1110, height: 900 }, deviceScaleFactor: 1 });
  await page.setContent(html);
  await page.screenshot({ path: out, fullPage: true });
  await browser.close();
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
