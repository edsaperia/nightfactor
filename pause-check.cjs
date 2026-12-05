const { chromium, devices } = require('playwright');
const BASE = 'http://localhost:4173/';
const out = '/home/user/nightfactor/.pause-shots';
const results = [];
const ok = (name, pass, detail) => { results.push({ name, pass, detail }); console.log(pass ? 'PASS' : 'FAIL', name, JSON.stringify(detail)); };
const S = (p) => p.evaluate(() => { const s = battlebike.state; return { dist: s.dist, time: s.time, score: s.score, lead: s.lead, speed: s.speed, alive: s.alive, cooldown: s.cooldown }; });
const paused = (p) => p.evaluate(() => document.getElementById('hud').classList.contains('paused'));
const ctxStates = (p) => p.evaluate(() => (window.__ctxs || []).map((c) => c.state));
const wait = (p, ms) => p.waitForTimeout(ms);
const initAudioSpy = () => { const C = window.AudioContext; window.__ctxs = []; window.AudioContext = class extends C { constructor(...a) { super(...a); window.__ctxs.push(this); } }; };

(async () => {
  require('fs').mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });

  // ---- desktop ----
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.addInitScript(initAudioSpy);
  await p.goto(BASE + '?seed=3');
  await p.waitForFunction(() => window.battlebike && battlebike.state.dist > 15, null, { timeout: 60000 });
  await p.keyboard.press('m'); // any key: unlocks sound
  await wait(p, 300);
  const audioBefore = await ctxStates(p);

  await p.keyboard.press('Escape');
  await wait(p, 100);
  const a = await S(p);
  ok('Esc shows the PAUSED card', await paused(p), {});
  ok('sound suspended while paused', (await ctxStates(p)).every((s) => s === 'suspended') && audioBefore.length > 0, { before: audioBefore, now: await ctxStates(p) });
  await wait(p, 3000);
  const b = await S(p);
  ok('dist and time frozen across 3 s of pause', a.dist === b.dist && a.time === b.time && a.cooldown === b.cooldown, { a, b });
  await p.screenshot({ path: out + '/paused-desktop.png' });

  // keys while paused
  await p.keyboard.press('ArrowUp');
  await p.keyboard.press('ArrowLeft');
  await p.keyboard.press('q');
  const queued = await p.evaluate(() => battlebike.input.drain === undefined ? -1 : 0);
  const preResume = await S(p);
  const tReal0 = Date.now();
  await p.keyboard.press('Escape');
  ok('Esc resumes', !(await paused(p)), {});
  // Wait until the game has really stepped again (the software renderer is slow), then compare.
  await p.waitForFunction((t) => battlebike.state.time > t + 0.5, preResume.time, { timeout: 60000 });
  const post = await S(p);
  const realS = (Date.now() - tReal0) / 1000;
  ok('keys pressed while paused have no effect after resume', post.score === preResume.score && post.lead === preResume.lead, { preResume, post });
  // Game time after resume can be no more than the wall-clock time since resume: none of the 3 s pause is caught up.
  ok('resume does not jump: game time gained <= wall time since resume', post.time - preResume.time <= realS + 0.02 && post.dist - preResume.dist <= post.speed * realS + 0.5, { gainedTime: post.time - preResume.time, gainedDist: post.dist - preResume.dist, realS });
  ok('sound running again after resume', (await ctxStates(p)).every((s) => s === 'running'), await ctxStates(p));
  await wait(p, 500);
  const moving = await S(p);
  ok('game runs again after resume', moving.dist > post.dist && moving.time > post.time, { post, moving });

  // a key after resume does work (sanity: the drain is not swallowing live input)
  const sc0 = (await S(p)).score;
  await p.keyboard.press('ArrowUp');
  await wait(p, 600);
  ok('live keys work after resume (score +1)', (await S(p)).score !== sc0, { before: sc0, after: (await S(p)).score });

  // Enter / Space resume
  await p.keyboard.press('Escape'); await wait(p, 50);
  await p.keyboard.press('Enter'); await wait(p, 50);
  ok('Enter resumes', !(await paused(p)), {});
  await p.keyboard.press('Escape'); await wait(p, 50);
  await p.keyboard.press(' '); await wait(p, 50);
  ok('Space resumes', !(await paused(p)), {});

  // hidden tab
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  await wait(p, 50);
  ok('hiding the page pauses', await paused(p), {});
  const h1 = await S(p);
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
  await wait(p, 1000);
  const h2 = await S(p);
  ok('coming back to the page stays paused', (await paused(p)) && h1.dist === h2.dist, { h1, h2 });
  await p.keyboard.press('Escape'); await wait(p, 50);

  // window blur
  await p.evaluate(() => window.dispatchEvent(new Event('blur')));
  await wait(p, 50);
  ok('window losing focus pauses', await paused(p), {});
  await p.click('#paused'); await wait(p, 50);
  ok('click on the card resumes', !(await paused(p)), {});
  await p.click('#pause'); await wait(p, 50);
  ok('mouse click on the pause button pauses', await paused(p), {});
  await p.click('#pause'); await wait(p, 50);
  ok('pause button again resumes', !(await paused(p)), {});

  // wipeout: Esc ignored
  await p.evaluate(() => { battlebike.state.alive = false; });
  await wait(p, 100);
  await p.keyboard.press('Escape'); await wait(p, 50);
  ok('Esc ignored after a wipeout', !(await paused(p)), {});
  ok('pause button hidden after a wipeout', await p.evaluate(() => getComputedStyle(document.getElementById('pause')).opacity === '0'), {});

  // title: Esc ignored
  await p.close();
  const t = await ctx.newPage();
  await t.goto(BASE);
  await t.waitForFunction(() => window.battlebike && battlebike.state.time > 0.3, null, { timeout: 60000 });
  await t.keyboard.press('Escape'); await wait(t, 100);
  ok('Esc ignored on the title screen', !(await paused(t)), {});
  ok('pause button hidden on the title screen', await t.evaluate(() => getComputedStyle(document.getElementById('pause')).opacity === '0'), {});
  await t.evaluate(() => window.dispatchEvent(new Event('blur'))); await wait(t, 50);
  ok('blur on the title screen does not pause', !(await paused(t)), {});
  await ctx.close();

  // ---- phone (touch) ----
  const phone = await browser.newContext({ ...devices['iPhone 13'] });
  const q = await phone.newPage();
  q.on('pageerror', (e) => console.log('pageerror', e.message));
  await q.goto(BASE + '?seed=3');
  await q.waitForFunction(() => window.battlebike && battlebike.state.dist > 15, null, { timeout: 60000 });
  await wait(q, 3500); // let the start banner fade
  await q.tap('#pause'); await wait(q, 100);
  const p1 = await S(q);
  ok('tap on the pause button pauses (touch)', await paused(q), {});
  ok('hint says Tap to resume on touch', (await q.textContent('#paused p')) === 'Tap to resume', await q.textContent('#paused p'));
  await q.screenshot({ path: out + '/paused-phone.png' });
  // a swipe while paused (on the card) does nothing to the ride
  await wait(q, 1500);
  const p2 = await S(q);
  ok('frozen while paused (touch)', p1.dist === p2.dist && p1.time === p2.time, { p1, p2 });
  await q.tap('#paused .card h1'); await wait(q, 300);
  ok('tap on the card resumes (touch)', !(await paused(q)) && (await S(q)).dist > p2.dist, {});
  await q.tap('#pause'); await wait(q, 50);
  await q.tap('#pause'); await wait(q, 50);
  ok('tap on the button again resumes (touch)', !(await paused(q)), {});
  await phone.close();

  await browser.close();
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})();
