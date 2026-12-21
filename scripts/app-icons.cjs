#!/usr/bin/env node
/**
 * The app's icons (Ed, question 716, 2026-12-21: the game installable, Add to Home Screen on his iPhone): the title
 * card's logo, the striped sun behind NIGHT FACTOR and Riemann's Revenge under it, drawn by index.html's own styles
 * (no game, no city: on the page's night background with a faint glow), into public/icons/:
 *
 *   apple-touch-icon.png  180x180  (iOS rounds the corners itself; no transparency)
 *   icon-192.png, icon-512.png     (the manifest's, for Chrome and Android)
 *   maskable-512.png               (the logo inside the middle 80%, for launchers that crop to a circle or squircle)
 *
 *   node scripts/app-icons.cjs [outdir]
 *
 * The lettering is whichever face index.html's stack finds on this machine (here, the same as public/og.jpg's).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const out = path.resolve(process.argv[2] || path.join(root, 'public/icons'));
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const styles = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
const dafoe = fs.readFileSync(path.join(root, 'node_modules/@fontsource/mr-dafoe/files/mr-dafoe-latin-400-normal.woff2')).toString('base64');

const page = (size) => `<!doctype html><html><head><meta charset="utf-8"><style>${styles}
@font-face { font-family: 'Mr Dafoe'; src: url(data:font/woff2;base64,${dafoe}) format('woff2'); }
html, body { width: ${size}px; height: ${size}px; overflow: hidden; background: #07040d; }
#icon { position: fixed; inset: 0; display: grid; place-items: center;
  background: radial-gradient(circle at 50% 46%, rgba(255, 47, 184, 0.22), rgba(154, 44, 255, 0.08) 45%, transparent 70%), #07040d; }
#hud { position: static; }
#title { position: static !important; opacity: 1 !important; visibility: visible !important; transform: none !important; }
#title::before { display: none !important; }
#title .card { width: 560px; padding: 0; transform-origin: center; }
#title .kana, #title .rule, #title .buttons, #title #update { display: none !important; }
#title .mark { font-size: 92px; }
#title h2 { font-size: 66px; }
</style></head><body><div id="icon"><div id="hud" class="titled"><div id="title"><div class="card">
<div class="mark"><div class="sun"></div><h1><span>Night</span><span>Factor</span></h1></div>
<h2>Riemann&rsquo;s Revenge</h2></div></div></div></div></body></html>`;

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  // [file, size, share of the side the logo's measured box may fill (the box runs a little wider than the drawn letters)]
  const icons = [
    ['apple-touch-icon.png', 180, 1.08],
    ['icon-192.png', 192, 1.08],
    ['icon-512.png', 512, 1.08],
    ['maskable-512.png', 512, 0.8],
  ];
  for (const [file, size, fill] of icons) {
    const p = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await p.setContent(page(size));
    await p.evaluate(() => document.fonts.ready);
    // the logo's drawn box (the sun reaches above the card), scaled to fit `fill` of the side and centred
    await p.evaluate((fill) => {
      const card = document.querySelector('#title .card');
      // (the lettering's own extent, by a range over its text: the h1 and h2 are blocks the card's width)
      const text = (sel) => {
        const r = document.createRange();
        r.selectNodeContents(document.querySelector(sel));
        return r.getBoundingClientRect();
      };
      const boxes = [document.querySelector('#title .sun').getBoundingClientRect(), text('#title h1'), text('#title h2')];
      const left = Math.min(...boxes.map((b) => b.left)), right = Math.max(...boxes.map((b) => b.right));
      const top = Math.min(...boxes.map((b) => b.top)), bottom = Math.max(...boxes.map((b) => b.bottom));
      const side = window.innerWidth;
      const k = (fill * side) / Math.max(right - left, bottom - top);
      const cx = (left + right) / 2, cy = (top + bottom) / 2;
      const at = card.getBoundingClientRect();
      card.style.transformOrigin = `${cx - at.left}px ${cy - at.top}px`;
      card.style.transform = `translate(${side / 2 - cx}px, ${side / 2 - cy}px) scale(${k})`;
    }, fill);
    await p.screenshot({ path: path.join(out, file), omitBackground: false });
    await p.close();
    console.log(`${file} ${size}x${size}`);
  }
  await browser.close();
})();
