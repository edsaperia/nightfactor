#!/usr/bin/env node
/**
 * The repeat census (scripts/repeatCensus.ts): which obstacle models a ride meets most, per minute at each score.
 *   node scripts/repeat-census.cjs [seconds=120] [seeds=1-10] [scores=13,30,53,113,400,5000,1000000] [--json]
 * Loaded through Vite so the rules' TypeScript runs as it is.
 */
'use strict';
const path = require('path');
(async () => {
  const { createServer } = await import('vite');
  const server = await createServer({ root: path.resolve(__dirname, '..'), server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const m = await server.ssrLoadModule('/scripts/repeatCensus.ts');
    const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
    const seconds = Number(args[0] ?? 120);
    const [a, b] = (args[1] ?? '1-10').split('-').map(Number);
    const seeds = Array.from({ length: (b ?? a) - a + 1 }, (_, i) => a + i);
    const scores = (args[2] ?? '13,30,53,113,400,5000,1000000').split(',').map(Number);
    const all = m.run(seconds, seeds, scores);
    if (process.argv.includes('--json')) return console.log(JSON.stringify(all));
    for (const [score, c] of Object.entries(all)) {
      const min = c.seconds / 60;
      console.log(`\n== ${score}: ${c.pieces} pieces in ${min.toFixed(0)} min (${(c.pieces / min).toFixed(1)} a minute)`);
      const top = Object.entries(c.family).sort((x, y) => y[1] - x[1]).slice(0, 10);
      for (const [k, v] of top) console.log(`  ${k.padEnd(22)} ${(v / min).toFixed(2).padStart(6)}/min  ${((100 * v) / c.pieces).toFixed(1).padStart(5)}%  every ${(60 / (v / min)).toFixed(0)} s`);
      const builds = Object.entries(c.build).sort((x, y) => y[1] - x[1]).slice(0, 5);
      console.log('  top builds: ' + builds.map(([k, v]) => `${k} every ${(60 / (v / min)).toFixed(0)} s`).join(', '));
    }
  } finally {
    await server.close();
  }
})();
