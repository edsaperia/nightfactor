#!/usr/bin/env node
/**
 * Frames of the rhythm test page (rhythm.html, src/rhythm/) in play, with its bot playing:
 * a left/right gap, a jump ramp and the jump off it, an up/down choice beat with its band, the same with the ghosts on, the breather after a smash
 * and the count-in, on a desktop and a phone held upright.
 *
 *   npm run build && npx vite preview --port 4173 &  node scripts/rhythm-frames.cjs [--url http://localhost:4173] [--out frames/rhythm]
 */
'use strict';
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const arg = (k, d) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? process.argv[i + 1] : d;
};
const URL = arg('--url', 'http://localhost:4173');
const OUT = arg('--out', 'frames/rhythm');
const SIZES = { desktop: { width: 1280, height: 720, scale: 1 }, phone: { width: 390, height: 844, scale: 2 } };

/** what the page is doing now, for the shots' conditions */
const probe = () => {
  const r = window.rhythm;
  const g = r.g;
  if (!g) return null;
  const now = r.heardNow();
  const next = [...g.rows.values()].find((row) => g.beatTime(row.beat) > now);
  const ahead = next ? r.speed * (g.beatTime(next.beat) - now) : null;
  return {
    phase: g.phase, n: g.n, L: g.L, ahead, kind: next ? next.kind : null, ramp: !!(next && next.ramp), air: r.sinceRamp,
    shiftBy: next && next.kind === 'shift' ? g.gapLeft(next) - g.L : 0,
    beat: Math.floor((now - g.t0) / g.period), restartAt: g.restartAt, smashes: g.smashes, stats: r.stats,
  };
};

const SHOTS = [
  ['gap', 'a gap a lane over: the poles ask for a move', '', (i) => i.phase === 'play' && i.kind === 'shift' && i.shiftBy !== 0 && i.ahead > 45 && i.ahead < 95],
  ['ramp', 'a jump ramp in the gap: riding over it pays the bank', '', (i) => i.phase === 'play' && i.ramp && i.ahead > 35 && i.ahead < 60],
  ['jump', 'off the ramp: the bank paid, the bikes in the air', '', (i) => i.phase === 'play' && i.air > 0.15 && i.air < 0.35],
  ['choice', 'a choice beat: the gap fits n + 1 and n − 1, not n; the band is shaped for one', '', (i) => i.phase === 'play' && i.kind === 'choice' && i.ahead > 40 && i.ahead < 110],
  ['ghosts', 'the same with the ghosts on (n + 1 above the bikes, n − 1 on the road behind them)', 'ghosts', (i) => i.phase === 'play' && i.kind === 'choice' && i.ahead > 40 && i.ahead < 110],
  ['breather', 'the breather after a smash: open strip, the pulse going on', 'miss', (i) => i.phase === 'breather' && i.smashes > 0 && i.beat >= i.restartAt - 9],
  ['countin', 'the count-in: four strong pulses, the gauntlet ahead', 'miss', (i) => i.phase === 'countin' && i.smashes > 0 && i.beat >= i.restartAt - 2],
];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  for (const [size, vp] of Object.entries(SIZES)) {
    for (const [name, label, mode, test] of SHOTS) {
      const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.scale });
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
      await page.addInitScript((ghosts) => {
        try {
          localStorage.setItem('nightfactor.rhythm.v1', JSON.stringify({ ghosts }));
        } catch {}
      }, mode === 'ghosts');
      await page.goto(`${URL}/rhythm.html?bot=1&seed=11${mode === 'miss' ? '&botmiss=6' : ''}`);
      let ok = false;
      for (let t = 0; t < 900 && !ok; t++) {
        const i = await page.evaluate(probe);
        if (i && test(i)) {
          await page.screenshot({ path: path.join(OUT, `${size}-${name}.png`) });
          console.log(`${size} ${name}: ${label}`, JSON.stringify({ ...i, stats: undefined }));
          ok = true;
        } else await page.waitForTimeout(30);
      }
      if (!ok) console.log(`${size} ${name}: NOT SEEN`);
      if (errors.length) console.log('  errors:', errors.slice(0, 3).join(' | '));
      await page.close();
    }
  }
  await browser.close();
})();
