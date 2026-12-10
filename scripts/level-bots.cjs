#!/usr/bin/env node
/**
 * Obstacle primes on a log scale: the bots' report (scripts/levelBots.ts), loaded through Vite so the rules'
 * TypeScript runs as it is.
 *
 *   node scripts/level-bots.cjs [minutes=10] [seeds=1,2,3,4,5] [rows|fairness|cases|variety|mix|stages]
 *
 * With `rows`, the mixed smash rows report (before and after them) instead; with `fairness`, the wall fairness rule
 * removed (before and after); with `cases`, each wipeout from a wall that rule would have held back; with `variety`,
 * the extra big obstacles below 200 (before and after); with `mix`, the obstacle mix's named sets, Classic against Spread.
 */
'use strict';
const path = require('path');

(async () => {
  const { createServer } = await import('vite');
  const server = await createServer({ root: path.resolve(__dirname, '..'), server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const m = await server.ssrLoadModule('/scripts/levelBots.ts');
    const minutes = Number(process.argv[2] ?? 10);
    const seeds = (process.argv[3] ?? '1,2,3,4,5').split(',').map(Number);
    if (process.argv[4] === 'mix') {
      // Classic against Spread (src/obstacleMix.ts), each as the game sets it.
      const mix = await server.ssrLoadModule('/src/obstacleMix.ts');
      const sets = mix.NAMED_SETS.slice().reverse().map((s) => [s.name, mix.mixTuning(s.options)]);
      console.log(m.mixReport(minutes, seeds, sets));
      return;
    }
    if (process.argv[4] === 'stages') {
      // What is drawn at each power of ten, each named set (question 578).
      const mix = await server.ssrLoadModule('/src/obstacleMix.ts');
      const sets = mix.NAMED_SETS.slice().reverse().map((s) => [s.name, mix.mixTuning(s.options)]);
      console.log(m.stageReport(minutes, seeds, sets));
      return;
    }
    console.log(process.argv[4] === 'variety' ? m.varietyReport(minutes, seeds) : process.argv[4] === 'rows' ? m.rowsReport(minutes, seeds) : process.argv[4] === 'fairness' ? m.fairnessReport(minutes, seeds) : process.argv[4] === 'cases' ? m.unfairCases(minutes, seeds) : m.report(minutes, seeds));
  } finally {
    await server.close();
  }
})();
