#!/usr/bin/env node
/**
 * The showroom (/showroom.html, src/showroom.ts; question 706) shot family by family: every family's sheet on a desktop
 * and a phone, and each new variation alone (`&focus=`), held still (`&still`). Page errors are printed, and each
 * sheet's cells with their costs (`window.showroom`) are written to costs.json.
 *
 *   node scripts/showroom-frames.cjs [--dist DIR] [--out DIR] [--only walls,mechs] [--query "palette=jade"] [--no-focus]
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve } = require('./bench.cjs');

const FAMILIES = ['walls', 'riders-today', 'riders-exo', 'riders-hover', 'riders-phase', 'riders-light', 'riders-star', 'mechs', 'tanks', 'crawlers', 'tiny', 'small', 'cars', 'large'];

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'frames/showroom', only: FAMILIES, query: '', focus: true, sizes: ['desktop', 'phone'] };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--dist') o.dist = a[++i];
    else if (a[i] === '--out') o.out = a[++i];
    else if (a[i] === '--only') o.only = a[++i].split(',');
    else if (a[i] === '--query') o.query = a[++i];
    else if (a[i] === '--no-focus') o.focus = false;
    else if (a[i] === '--size') o.sizes = a[++i].split(',');
    else throw new Error(`unknown option ${a[i]}`);
  }
  return o;
}

const SIZES = { desktop: { viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 }, phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } };

(async () => {
  const o = args();
  const dist = path.resolve(o.dist || build());
  fs.mkdirSync(o.out, { recursive: true });
  const server = await serve(dist);
  const B = `http://127.0.0.1:${server.address().port}/showroom.html`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = [];
  const costs = {};
  for (const size of o.sizes) {
    const ctx = await browser.newContext(SIZES[size]);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errs.push(`${size}: ${e}`));
    for (const fam of o.only) {
      const q = `family=${fam}&still${o.query ? `&${o.query}` : ''}`;
      await page.goto(`${B}?${q}`);
      await page.waitForFunction(() => window.showroom && window.showroom.cells.length, null, { timeout: 120000 });
      await page.waitForTimeout(2500);
      const file = path.join(o.out, `${fam}-${size}.png`);
      await page.screenshot({ path: file });
      const cells = await page.evaluate(() => window.showroom.cells);
      costs[fam] = cells;
      console.log(file, cells.length, 'cells');
      if (o.focus && size === 'desktop') {
        for (let i = 0; i < cells.length; i++) {
          if (!cells[i].fresh) continue;
          await page.goto(`${B}?${q}&focus=${i}`);
          await page.waitForFunction(() => window.showroom && window.showroom.cells.length, null, { timeout: 120000 });
          await page.waitForTimeout(1500);
          const f = path.join(o.out, `${fam}-${String(i).padStart(2, '0')}.png`);
          await page.screenshot({ path: f });
          console.log(f, cells[i].name);
        }
      }
    }
    await ctx.close();
  }
  fs.writeFileSync(path.join(o.out, 'costs.json'), JSON.stringify(costs, null, 1));
  if (errs.length) console.log('PAGE ERRORS:\n' + errs.join('\n'));
  await browser.close();
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });
