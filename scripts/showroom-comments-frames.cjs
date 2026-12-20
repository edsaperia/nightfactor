#!/usr/bin/env node
/**
 * The showroom's comments (/showroom.html, src/showroomComments.ts) checked at phone size (390 x 844, touch) and on a
 * desktop: the header's *Comments* and *Copy comments*, a comment on the smash walls as a family and on two of its
 * models, one on a riders tab, the copied text (written to copied.txt, and read back from the clipboard), the comments
 * kept over a reload, the panel opened at a tapped model on a desktop, the hand-copy sheet where the clipboard is
 * refused, and *Clear all*. Page errors are printed; it exits 1 when a check fails.
 *
 *   node scripts/showroom-comments-frames.cjs [--dist DIR] [--out DIR]
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve } = require('./bench.cjs');

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'frames/showroom-comments' };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--dist') o.dist = a[++i];
    else if (a[i] === '--out') o.out = a[++i];
    else throw new Error(`unknown option ${a[i]}`);
  }
  return o;
}

(async () => {
  const o = args();
  const dist = path.resolve(o.dist || build());
  fs.mkdirSync(o.out, { recursive: true });
  const server = await serve(dist);
  const B = `http://127.0.0.1:${server.address().port}/showroom.html`;
  const out = o.out;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = [];
  const fails = [];
  const check = (ok, what) => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
    if (!ok) fails.push(what);
  };
  const ready = (page) => page.waitForFunction(() => window.showroom && window.showroom.cells.length, null, { timeout: 120000 });

  // --- The phone ---
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ['clipboard-read', 'clipboard-write'] });
  let page = await phone.newPage();
  page.on('pageerror', (e) => errs.push(`phone: ${e}`));
  page.on('dialog', (d) => d.accept());
  await page.goto(`${B}?family=walls`);
  await ready(page);
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `${out}/01-phone-walls.png` });
  await page.tap('#notesBtn');
  await page.waitForTimeout(300);
  const items = await page.$$eval('#notesList .item', (els) => els.map((e) => e.querySelector('label').textContent));
  check(items.length === (await page.evaluate(() => window.showroom.cells.length)) + 1, `phone: a box for the family and each model (${items.length})`);
  const box = await page.$eval('#notesList textarea', (t) => t.getBoundingClientRect().height);
  check(box >= 44, `phone: the box is big enough to tap (${Math.round(box)} px high)`);
  await page.tap('#note0');
  await page.keyboard.type('Walls are good; the new ones should be louder.');
  await page.tap('#note2');
  await page.keyboard.type('Keep this one.');
  await page.fill('#note4', 'Too busy.\nFewer signs.');
  await page.dispatchEvent('#note4', 'input');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/02-phone-comments.png` });
  await page.tap('#notesClose');
  await page.tap('#tabs button[data-family="riders-today"]');
  await ready(page);
  await page.tap('#notesBtn');
  await page.tap('#note3');
  await page.keyboard.type('This hood reads well.');
  await page.screenshot({ path: `${out}/03-phone-riders-comment.png` });
  await page.tap('#notesCopy');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/04-phone-copied.png` });
  const copied = await page.evaluate(() => window.__showroomCopied);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  fs.writeFileSync(`${out}/copied.txt`, copied);
  console.log(copied);
  check(clip === copied, 'phone: the clipboard holds the copied text');
  check(/== Smash walls \(family=walls\) ==\nThe family as a whole:\n {3}Walls are good/.test(copied), 'copied: the walls family comment first under its name');
  check(copied.includes('   Too busy.\n   Fewer signs.'), 'copied: a comment of two lines');
  check(copied.indexOf('Smash walls') < copied.indexOf('Riders: today'), 'copied: the families in the tabs order');
  check((copied.match(/^- /gm) || []).length === 3, 'copied: three models, the empty ones left out');
  await page.reload();
  await ready(page);
  check((await page.textContent('#notesCount')) === '4', 'phone: four comments kept over a reload');
  await page.screenshot({ path: `${out}/05-phone-after-reload.png` });
  await phone.close();

  // --- The desktop ---
  const desk = await browser.newContext({ viewport: { width: 1600, height: 1000 }, permissions: ['clipboard-read', 'clipboard-write'] });
  page = await desk.newPage();
  page.on('pageerror', (e) => errs.push(`desktop: ${e}`));
  page.on('dialog', (d) => d.accept());
  await page.goto(`${B}?family=mechs&comments`);
  await ready(page);
  await page.waitForTimeout(1500);
  // a tap on the second model: it alone, the panel at its box
  const cell = await page.evaluate(() => { const c = document.querySelectorAll('#labels .frame')[1].getBoundingClientRect(); return { x: c.x + c.width / 2, y: c.y + c.height / 2 }; });
  await page.mouse.click(cell.x, cell.y);
  await page.waitForTimeout(500);
  const flashed = await page.$$eval('#notesList .item', (els) => els.findIndex((e) => e.classList.contains('flash')));
  check(flashed === 2, `desktop: a tapped model's box is marked (${flashed})`);
  await page.focus('#note2');
  await page.keyboard.type('The legs look too thin from behind.');
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${out}/06-desktop-mechs-panel.png` });
  await page.click('#copyBtn');
  await page.waitForTimeout(300);
  check((await page.evaluate(() => navigator.clipboard.readText())).includes('The legs look too thin'), 'desktop: the header Copy comments copies');
  await page.click('#notesClose');
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${out}/07-desktop-mechs-marked.png` });
  await desk.close();

  // --- The clipboard refused (as on iOS, sometimes) ---
  const ref = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page = await ref.newPage();
  page.on('pageerror', (e) => errs.push(`refused: ${e}`));
  page.on('dialog', (d) => d.accept());
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('NotAllowedError')) } });
    document.execCommand = () => false;
  });
  await page.goto(`${B}?family=tanks`);
  await ready(page);
  await page.tap('#notesBtn');
  await page.tap('#note1');
  await page.keyboard.type('Bigger guns.');
  await page.tap('#notesCopy');
  await page.waitForTimeout(300);
  check(await page.isVisible('#sheet.open'), 'refused: the text shown to copy by hand');
  check((await page.inputValue('#sheetText')).includes('Bigger guns.'), 'refused: the sheet holds the comments');
  await page.screenshot({ path: `${out}/08-phone-copy-refused.png` });
  await page.tap('#sheetClose');
  await page.tap('#notesClear');
  await page.waitForTimeout(300);
  check((await page.textContent('#notesCount')) === '0' && (await page.inputValue('#note1')) === '', 'clear all: none left');
  await page.goto(`${B}?family=tanks&still`);
  await ready(page);
  check(!(await page.isVisible('#notesBtn')) && !(await page.isVisible('#copyBtn')), '&still: the comment buttons hidden (the frames as they were)');
  await ref.close();

  if (errs.length) console.log('PAGE ERRORS:\n' + errs.join('\n'));
  await browser.close();
  server.close();
  if (fails.length || errs.length) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
