#!/usr/bin/env node
/**
 * The models' census (scripts/modelCensus.ts): node scripts/model-census.cjs [--json] [--digests FILE] [--only id,id] [--limit N] [--repeat N]
 *        node scripts/model-census.cjs --showroom [--digests FILE] [--compare FILE]: the showroom's new models beside their families'
 * Prints a table of every catalogue model's cost and one digest of all their bytes; `--digests FILE` writes every
 * model's own digest, to compare two builds (`--compare FILE`: lists the models whose bytes differ).
 * Loaded through Vite so the TypeScript runs as it is.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const arg = (name, def) => {
  const i = process.argv.indexOf(name);
  return i < 0 ? def : process.argv[i + 1];
};
(async () => {
  const { createServer } = await import('vite');
  const server = await createServer({ root: path.resolve(__dirname, '..'), server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const m = await server.ssrLoadModule('/scripts/modelCensus.ts');
    if (process.argv.includes('--met')) {
      // how often each model is met per minute ridden (modelCensus.ts met): --met [--scores 30,163] [--seeds 1-3] [--seconds 120]
      const [a, b] = arg('--seeds', '1-3').split('-').map(Number);
      const seeds = Array.from({ length: (b ?? a) - a + 1 }, (_, i) => a + i);
      const out = m.met(arg('--scores', '13,30,89,163,997,1000003,999999937').split(',').map(Number), seeds, Number(arg('--seconds', 120)));
      if (process.argv.includes('--json')) console.log(JSON.stringify(out));
      else for (const r of out) {
        console.log(`== ${r.score}: ${r.builds.toFixed(1)} models built a minute`);
        for (const [k, v] of Object.entries(r.perMinute).sort((x, y) => y[1].pieces * y[1].tris - x[1].pieces * x[1].tris).slice(0, 12)) console.log(`${v.pieces.toFixed(1).padStart(7)}/min ${String(v.tris).padStart(7)} tris ${String(v.draws).padStart(2)} draws  ${k}`);
      }
      return;
    }
    if (process.argv.includes('--showroom')) {
      // the showroom's new models beside their families' (modelCensus.ts showroom): --showroom [--digests FILE] [--compare FILE]
      const out = await m.showroom({ limit: Number(arg('--limit', 6)) });
      if (process.argv.includes('--json')) console.log(JSON.stringify(out));
      else {
        console.log('family'.padEnd(9), 'id'.padEnd(26), 'class'.padEnd(9), 'builds'.padStart(6), 'tris'.padStart(8), 'draws'.padStart(5), 'KB'.padStart(7), 'ms'.padStart(7));
        for (const r of out.rows) console.log(r.fam.padEnd(9), ((r.fresh ? '* ' : '  ') + r.id).padEnd(26), r.cls.padEnd(9), String(r.builds).padStart(6), r.tris.toFixed(0).padStart(8), r.draws.toFixed(1).padStart(5), r.kb.toFixed(0).padStart(7), r.ms.toFixed(1).padStart(7));
        console.log(`showroom models ${Object.keys(out.digests).length}, digest ${out.digest} (* new)`);
      }
      if (arg('--digests')) fs.writeFileSync(arg('--digests'), JSON.stringify(out.digests));
      if (arg('--compare')) {
        const before = JSON.parse(fs.readFileSync(arg('--compare'), 'utf8'));
        const diff = Object.keys(before).filter((k) => k in out.digests && before[k] !== out.digests[k]);
        console.log(diff.length ? `DIFFER ${diff.length}: ${diff.slice(0, 20).join(' ')}` : `same: all ${Object.keys(before).length} models byte-identical`);
        if (diff.length) process.exitCode = 1;
      }
      return;
    }
    const only = arg('--only') ? arg('--only').split(',') : undefined;
    const limit = Number(arg('--limit', 6));
    const repeat = Number(arg('--repeat', 1));
    let out;
    for (let r = 0; r < repeat; r++) out = m.run({ only, limit, variation: r === 0 ? 0 : 1000 + r });
    // (repeats build other variations, so the cache is not hit; the last run is reported, warm)
    if (repeat > 1) out = m.run({ only, limit, variation: 0 + 7 });
    if (process.argv.includes('--json')) {
      console.log(JSON.stringify(out));
    } else {
      const rows = out.rows.slice().sort((a, b) => b.ms - a.ms);
      console.log('id'.padEnd(26), 'class'.padEnd(9), 'builds'.padStart(6), 'tris'.padStart(8), 'verts'.padStart(8), 'draws'.padStart(5), 'KB'.padStart(7), 'ms'.padStart(7));
      for (const r of rows) console.log(r.id.padEnd(26), r.cls.padEnd(9), String(r.builds).padStart(6), r.tris.toFixed(0).padStart(8), r.verts.toFixed(0).padStart(8), r.draws.toFixed(1).padStart(5), r.kb.toFixed(0).padStart(7), r.ms.toFixed(1).padStart(7));
      console.log(`models ${Object.keys(out.digests).length}, build ${out.totalMs.toFixed(0)} ms in all, digest ${out.digest}`);
    }
    if (arg('--digests')) fs.writeFileSync(arg('--digests'), JSON.stringify(out.digests));
    if (arg('--compare')) {
      const before = JSON.parse(fs.readFileSync(arg('--compare'), 'utf8'));
      const diff = Object.keys(before).filter((k) => k in out.digests && before[k] !== out.digests[k]);
      console.log(diff.length ? `DIFFER ${diff.length}: ${diff.slice(0, 20).join(' ')}` : `same: all ${Object.keys(before).length} models byte-identical`);
      if (diff.length) process.exitCode = 1;
    }
  } finally {
    await server.close();
  }
})();
