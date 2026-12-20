/**
 * The compare page's check (compare.html, src/compare.ts, src/lockstep.ts): open it in headless Chromium at 1600x900,
 * play it with scripted keys and mouse swipes for a few minutes (with a pause and, if the play has not brought one about,
 * a wipeout forced by riding at a wall of numbers), and check that the two copies stay the same run: every state check
 * the page compared agreed, and at the end, with A held and B caught up to the same step, the two states are the same.
 *
 *   npx vite --port 5199 &     (or npm run build && npx vite preview --port 5199)
 *   node scripts/compare-check.cjs [--base http://localhost:5199] [--minutes 3] [--candidate lightskip] [--shots frames/compare]
 *
 * Exits 1 if they diverged. Screenshots (with --shots) go to frames/ (git-ignored; scripts/push-frames.sh for a PR).
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const base = arg('base', 'http://localhost:5199');
const minutes = Number(arg('minutes', '3'));
const candidate = arg('candidate', 'lightskip');
const shots = arg('shots', '');
const extra = arg('query', '');

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.error(`page error: ${e}`));
  page.on('console', (m) => m.type() === 'error' && console.error(`console: ${m.text()}`));
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const shot = async (name) => shots && page.screenshot({ path: path.join(shots, `${name}.png`) });
  await page.goto(`${base}/compare.html?candidate=${candidate}${extra ? `&${extra}` : ''}`);
  await page.waitForFunction(() => !document.querySelector('#play').disabled, null, { timeout: 180000 });
  await shot('0-ready');
  await page.click('#play');
  const st = () => page.evaluate(() => {
    const c = window.compare;
    const s = (k) => c.copy(k).state;
    return { ...c.status, respawns: { A: s('A').respawns, B: s('B').respawns }, alive: { A: s('A').alive, B: s('B').alive } };
  });
  const keys = ['ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'ArrowUp', 'q', 'e', 'z', 'c'];
  const box = await page.locator('#stage').boundingBox();
  const t0 = Date.now();
  const end = t0 + minutes * 60000;
  let presses = 0;
  let swipes = 0;
  let paused = false;
  let flipped = false;
  let shotN = 1;
  let rng = 12345;
  const rand = () => ((rng = (Math.imul(rng, 1103515245) + 12345) >>> 0) / 2 ** 32);
  while (Date.now() < end) {
    const el = Date.now() - t0;
    if (!paused && el > 60000) {
      // A pause of both, from the page (Space), and back.
      paused = true;
      await page.keyboard.press(' ');
      await page.waitForTimeout(1500);
      const p = await page.evaluate(() => [window.compare.copy('A').paused, window.compare.copy('B').paused]);
      console.log(`paused: A ${p[0]}, B ${p[1]}`);
      if (!p[0] || !p[1]) console.error('FAIL: the pause did not pause both');
      await shot('1-paused');
      await page.keyboard.press(' ');
    }
    if (!flipped && el > 90000) {
      // Flip the sides (F), and blink (B) for a few seconds: the same run carries on.
      flipped = true;
      await page.keyboard.press('f');
      await page.waitForTimeout(800);
      await shot('2-flipped');
      await page.keyboard.press('b');
      await page.waitForTimeout(1300);
      await shot('3-blink');
      await page.waitForTimeout(1000);
      await shot('4-blink-other');
      await page.keyboard.press('b');
      await page.keyboard.press('f');
    }
    if (rand() < 0.15) {
      // A swipe with the mouse over either copy.
      const x = box.x + box.width * (rand() < 0.5 ? 0.25 : 0.75);
      const y = box.y + box.height * 0.6;
      const dir = [[1, 0], [-1, 0], [0, -1], [0, 1], [0.7, -0.7]][Math.floor(rand() * 5)];
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let i = 1; i <= 5; i++) await page.mouse.move(x + dir[0] * 12 * i, y + dir[1] * 12 * i);
      await page.mouse.up();
      swipes++;
    } else {
      await page.keyboard.press(keys[Math.floor(rand() * keys.length)]);
      presses++;
    }
    await page.waitForTimeout(250 + rand() * 900);
    if (presses % 40 === 0) {
      const s = await st();
      console.log(`${Math.round(el / 1000)} s: steps A ${s.steps.A} B ${s.steps.B}, number A ${s.scores.A} B ${s.scores.B}, respawns ${s.respawns.A}/${s.respawns.B}, ${s.compared} checks, fps ${s.fps.A}/${s.fps.B}${s.diverged ? `, ${s.diverged}` : ''}`);
      if (shotN < 4) await shot(`5-play-${shotN++}`);
    }
    // A wipeout, if the play has not brought one about by two thirds of the way: the number down to 2 and kept riding.
    if (el > minutes * 40000) {
      const s = await st();
      if (s.respawns.A === 0) for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowDown');
    }
  }
  // Hold A, let B catch up to the same step, and compare the two states in full.
  const final = await page.evaluate(async () => {
    const c = window.compare;
    const a = c.copy('A');
    const b = c.copy('B');
    a.lockstep.go = false;
    for (let i = 0; i < 200 && b.lockstep.steps < a.lockstep.steps; i++) await new Promise((r) => setTimeout(r, 50));
    const pick = (s) => ({ score: s.score, peak: s.peak, dist: s.dist, lead: s.lead, alive: s.alive, respawns: s.respawns, nextId: s.nextId, rng: s.rng.s, obstacles: s.obstacles.length, bikes: s.factors.length, leadX: s.leadX, roadLeft: s.roadLeft, roadRight: s.roadRight });
    return { steps: [a.lockstep.steps, b.lockstep.steps], A: pick(a.state), B: pick(b.state), status: c.status };
  });
  await shot('9-end');
  const same = JSON.stringify(final.A) === JSON.stringify(final.B) && final.steps[0] === final.steps[1];
  console.log(JSON.stringify(final, null, 1));
  console.log(`${presses} key presses, ${swipes} swipes, ${final.status.inputs} inputs handed to B, ${final.status.compared} checks compared over ${minutes} min`);
  const ok = same && !final.status.diverged && final.status.compared > 0;
  console.log(ok ? 'SAME RUN: every check agreed, and the final states match' : 'FAIL: the two copies diverged');
  await browser.close();
  process.exit(ok ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
