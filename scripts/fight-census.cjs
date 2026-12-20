#!/usr/bin/env node
/**
 * The fights' rules census (scripts/fightCensus.ts), as JSON: node scripts/fight-census.cjs [seconds=60] [seeds=1-50] [scores=...]
 * [rules, or tuning to change as JSON, e.g. '{"duelDown":0.65}']
 * Loaded through Vite so the rules' TypeScript runs as it is.
 */
'use strict';
const path = require('path');
(async () => {
  const { createServer } = await import('vite');
  const server = await createServer({ root: path.resolve(__dirname, '..'), server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const m = await server.ssrLoadModule('/scripts/fightCensus.ts');
    const seconds = Number(process.argv[2] ?? 60);
    const [a, b] = (process.argv[3] ?? '1-50').split('-').map(Number);
    const seeds = Array.from({ length: (b ?? a) - a + 1 }, (_, i) => a + i);
    const scores = (process.argv[4] ?? '13,37,71,113,163,400,900,5000,20000,300000,1000003,40000000,2000000011').split(',').map(Number);
    // (a fifth argument: the rules a code made on them plays, olderRules; or tuning to change, as JSON)
    const over = !process.argv[5] ? {} : process.argv[5].startsWith('{') ? JSON.parse(process.argv[5]) : (await server.ssrLoadModule('/src/replay.ts')).olderRules(Number(process.argv[5]));
    console.log(JSON.stringify(m.run(seconds, seeds, scores, over)));
  } finally {
    await server.close();
  }
})();
