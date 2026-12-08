#!/usr/bin/env node
/**
 * Jump ramps measured with the level bots (scripts/levelBots.ts): ramps placed, jumps and time to 10⁴, 10⁶, 10⁹
 * per bot, for the tuning as it is (and, where a tuning key is named, with it switched off for comparison).
 *
 *   node scripts/ramp-bots.cjs [minutes=10] [seeds=1,2,3,4,5] [key-to-switch-off]
 */
'use strict';
const path = require('path');

(async () => {
  const { createServer } = await import('vite');
  const server = await createServer({ root: path.resolve(__dirname, '..'), server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const m = await server.ssrLoadModule('/scripts/levelBots.ts');
    const { tuning } = await server.ssrLoadModule('/src/sim/tuning.ts');
    const minutes = Number(process.argv[2] ?? 10);
    const seeds = (process.argv[3] ?? '1,2,3,4,5').split(',').map(Number);
    const off = process.argv[4];
    const variants = [['as is', tuning]];
    if (off) variants.push([`${off} off`, { ...tuning, [off]: false }]);
    const med = (xs) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)];
    const fmt = (x) => (x < 1 ? `${Math.round(x * 60)} s` : `${x.toFixed(1)} min`);
    console.log(`Bots: ${minutes} min each, seeds ${seeds.join(', ')}; per minute means over the seeds; time to reach: median of the seeds that did (how many did)\n`);
    console.log('| bot | tuning | ramps/min | jumps/min | wipeouts/min | to 10⁴ | to 10⁶ | to 10⁹ |');
    console.log('|---|---|---|---|---|---|---|---|');
    for (const bot of ['beginner', 'prime-seeker', 'jumper']) {
      for (const [name, t] of variants) {
        const rs = seeds.map((sd) => m.runBot(bot, sd, minutes, t));
        const per = (f) => (rs.reduce((a, r) => a + f(r), 0) / rs.length / minutes).toFixed(2);
        const reach = [1, 2, 3].map((k) => {
          const ts = rs.map((r) => r.reached[k]).filter((x) => x !== null);
          return ts.length ? `${fmt(med(ts))} (${ts.length}/${rs.length})` : `– (0/${rs.length})`;
        });
        console.log(`| ${bot} | ${name} | ${per((r) => r.ramps)} | ${per((r) => r.jumps)} | ${per((r) => r.wipeouts)} | ${reach.join(' | ')} |`);
      }
    }
  } finally {
    await server.close();
  }
})();
