#!/usr/bin/env node
/**
 * Frames of each tutorial card (Ed's script, 2026-12-08) and of the "High Score" label, on the fast scene
 * harness (scripts/scene.cjs): a pupil plays the tutorial undrawn, and only the frames saved are drawn.
 * Each card whose task is done (its > lit) is moved on the way a player would (Ed, questions 508 and 516: the
 * card waits; swipe left to move on): on the phone by a touch swipe on the card, on the desktop by a mouse drag,
 * a click on > or the full-stop key in turn. Each card is saved a second after it came up, mid-pulse as its task
 * is done, half a second later and three seconds later (still waiting), and mid-slide as it is moved on; at the smash card the pupil swipes back two cards and forward again. The phone is a touch
 * screen (the cards say "swipe"), the desktop a keyboard.
 *
 *   node scripts/tutorial-frames.cjs [--dist DIR] [--out DIR] [--size desktop|phone|both] [--final]
 *
 * Without --final the phone is drawn at scale 1 (quick); --final draws it at 2, as players see it.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { start } = require('./scene.cjs');

const STAGES = ['steer', 'goal', 'factors', 'thirty', 'smash', 'crash', 'score', 'proof', 'luck'];

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'tutorial-out', size: 'both' };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--dist') o.dist = a[++i];
    else if (a[i] === '--out') o.out = a[++i];
    else if (a[i] === '--size') o.size = a[++i];
    else if (a[i] === '--final') o.final = true;
    else throw new Error(`unknown option ${a[i]}`);
  }
  return o;
}

async function main() {
  const o = args();
  const t0 = Date.now();
  fs.mkdirSync(o.out, { recursive: true });
  const h = await start({ dist: o.dist });
  const sizes = o.size === 'both' ? ['desktop', 'phone'] : [o.size];
  for (const name of sizes) {
    const s = await h.open(name, { final: o.final });
    const { page } = s;
    const client = await page.context().newCDPSession(page);
    const touch = s.size.touch;
    let n = 0;
    const tag = (t) => path.join(o.out, `${name}-${String(++n).padStart(2, '0')}-${t}.jpg`);
    const shoot = async (file) => {
      await s.shoot(file);
      const info = await page.evaluate(() => {
        const r = (id) => { const b = document.getElementById(id).getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round); };
        const nav = [...document.querySelectorAll('#lesson .nav')].map((b) => (b.disabled ? 'off' : b.classList.contains('ready') ? 'ready' : 'on'));
        const i = window.nfScene.info();
        return { stage: i.tutorial, number: i.number, peak: i.peak, card: i.card.text, done: i.card.done, nav, box: r('lesson'), score: r('score') };
      });
      console.log(file, JSON.stringify(info));
    };
    /** A finger (touch) or the mouse drawn across the card, dir 1 to the left (on), -1 to the right (back) (Ed, 2026-12-08). */
    const swipeCard = async (dir) => {
      const { x, y } = await page.evaluate(() => {
        const b = document.querySelector('#lesson .row').getBoundingClientRect();
        return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
      });
      const steps = 8;
      if (touch) {
        const at = (i) => [{ x: x - (dir * 140 * i) / steps, y, id: 1 }];
        await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
        for (let i = 1; i <= steps; i++) await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i) });
        await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x - dir * 140, y, { steps });
        await page.mouse.up();
      }
    };
    /** Move the done card on: a swipe on the phone; on the desktop a drag, a click on > or the full-stop key, in turn. */
    let moves = 0;
    const moveOn = async () => {
      const k = moves++;
      if (touch || k % 3 === 0) return swipeCard(1);
      if (k % 3 === 1) {
        const b = await page.evaluate(() => { const r = document.querySelector('#lesson .next').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
        return page.mouse.click(b.x, b.y);
      }
      return page.keyboard.press('.');
    };
    const pupil = (until) => page.evaluate((u) => window.nfScene.pupil(u), until);

    // The tutorial, card by card.
    await s.load({ scene: 'tutorial' });
    for (const stage of STAGES) {
      await pupil(stage);
      await s.step(60);
      await shoot(tag(stage));
      if (stage === 'smash') {
        // At the smash, look back two cards, then forward again.
        await s.step(30, { draw: 'none' });
        for (let k = 0; k < 2; k++) {
          await swipeCard(-1);
          await s.step(10);
          await shoot(tag(`back-${k + 1}-sliding`));
          await s.step(24);
          await shoot(tag(`back-${k + 1}`));
        }
        for (let k = 0; k < 2; k++) {
          await swipeCard(1);
          await s.step(36, { draw: k === 1 ? 'last' : 'none' });
        }
        await shoot(tag('forward-again'));
      }
      if (stage === 'luck') {
        await pupil('end');
        await s.step(1);
        await shoot(tag('after'));
        break;
      }
      await pupil(`${stage}:done`);
      await s.step(11);
      await shoot(tag(`${stage}-done-pulse`));
      await s.step(19);
      await shoot(tag(`${stage}-done`));
      // A done card waits: three seconds on, it is still there.
      await s.step(180);
      await shoot(tag(`${stage}-still-waiting`));
      await moveOn();
      await s.step(11);
      await shoot(tag(`${stage}-moving-on`));
    }
    // The High Score label next to a long number, in play and on the pause screen.
    await s.load({ scene: 'custom', query: 'seed=3&quality=3&palette=ink&score=123456789012345' });
    await s.step(120);
    await shoot(path.join(o.out, `${name}-highscore-long.jpg`));
    await s.act('pause');
    await s.step(30);
    await shoot(path.join(o.out, `${name}-highscore-paused.jpg`));
    if (s.errors.length) console.error(`page errors:\n  ${s.errors.join('\n  ')}`);
  }
  await h.close();
  console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
