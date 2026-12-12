#!/usr/bin/env node
/**
 * How many of the pieces on the road are mechs, and over how many lanes (scripts/mechShare.ts), before rules 22 (one-lane
 * mechs, three-lane mechs with a blocked middle) and after (every mech two to five lanes; Ed, 2026-12-12, questions 607
 * and 608). Loaded through Vite so the rules' TypeScript runs as it is.
 *
 *   node scripts/mech-share.cjs [seconds=300] [seeds=1,2,3] [scores=41,53,71,89,113,131,167,193,5000,50000,3000000]
 */
'use strict';
const path = require('path');

(async () => {
  const { createServer } = await import('vite');
  const server = await createServer({ root: path.resolve(__dirname, '..'), server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const m = await server.ssrLoadModule('/scripts/mechShare.ts');
    const { olderRules } = await server.ssrLoadModule('/src/replay.ts');
    const seconds = Number(process.argv[2] ?? 300);
    const seeds = (process.argv[3] ?? '1,2,3').split(',').map(Number);
    const scores = (process.argv[4] ?? '41,53,71,89,113,131,167,193,5000,50000,3000000').split(',').map(Number);
    console.log(m.report(seconds, seeds, [['rules 21', olderRules(21)], ['rules 22', {}]], scores));
  } finally {
    await server.close();
  }
})();
