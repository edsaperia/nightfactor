#!/usr/bin/env node
/**
 * The page for riding hyperspace's three levels (rules 31): the single-file build, held back behind a choice of the level to
 * begin on, and starting just before hyperspace. One HTML file, for publishing apart from the site.
 *
 *   node scripts/levels-page.cjs [--out FILE]      (default dist-single/levels.html)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const HOLE = '@@NFQ@@';
const root = path.join(__dirname, '..');
const i = process.argv.indexOf('--out');
const out = path.resolve(i > 0 ? process.argv[i + 1] : path.join(root, 'dist-single', 'levels.html'));
execFileSync('npx', ['vite', 'build', '--mode', 'single'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, NF_QUERY: HOLE } });
let html = fs.readFileSync(path.join(root, 'dist-single', 'index.html'), 'utf8');
if (!html.includes(HOLE)) throw new Error('the query is not in the build');
// the game's module waits as text until a level is chosen
let held = 0;
html = html.replace(/<script type="module"[^>]*>([\s\S]*?)<\/script>/g, (all, code) => {
  if (!code.includes(HOLE)) return all;
  held++;
  return `<script type="text/plain" id="nf-game">${code}</script>`;
});
if (held !== 1) throw new Error(`${held} game scripts`);
// five riders wide (2, 3, 5, 7 and a big prime), and big enough that losing one does not end hyperspace
const NUMBER = 315000000210;
// the first prime past where hyperspace starts (tuning.hyperspaceEnter; Ed, 2026-12-23: "Make one that loads us at the first prime after hyperspace starts")
const FIRST = 10000000019;
const LEVELS = [
  ['Ground', 'crystals, a shallow half-pipe', '#19bfff'],
  ['Middle', 'crystal trees, curves left and right', '#d940ff'],
  ['Top', 'lightning, rolls left and right', '#ffd980'],
];
const chooser = `
<style>
#nf-levels{position:fixed;inset:0;z-index:99999;display:flex;flex-direction:column;justify-content:center;gap:14px;padding:24px;background:#05030d;color:#efe9ff;font:17px/1.45 system-ui,sans-serif;align-items:center}
#nf-levels h1{font-size:30px;line-height:1.1;margin:0}#nf-levels p{margin:0;max-width:34em;text-align:center;color:#b9aede;font-size:15px}
#nf-levels button{width:min(400px,100%);padding:15px 18px;border:0;border-left:5px solid var(--c);border-radius:4px;background:#17112e;color:inherit;font:inherit;text-align:left;cursor:pointer}
#nf-levels button:hover,#nf-levels button:focus-visible{background:#261c4b;outline:2px solid var(--c)}#nf-levels b{display:block;font-size:20px}#nf-levels small{font-size:14px;color:#b9aede}
</style>
<div id="nf-levels"><h1>Hyperspace on three levels</h1><p>With the caves, the clouds, the nights and the lightning. The ride starts in the city just before hyperspace; its first three seconds are calm.</p>
${LEVELS.map(([n, w, c], k) => `<button data-l="${k}" style="--c:${c}"><b>${n}</b><small>${w}</small></button>`).reverse().join('\n')}
<button data-l="first" style="--c:#efe9ff"><b>From the start of hyperspace</b><small>one bike, 10,000,000,019: the first prime past ten billion, and whichever level the road is on</small></button>
<p>Swipe or use the arrow keys, as in the game. If something jumps or looks wrong, pause and tap <b style="display:inline;font-size:inherit">debug</b>, then paste the text to the coordinator. <b style="display:inline;font-size:inherit">Choices</b>, top right, holds the ride still and switches between ways things could be. To begin again on another level, reload the page.</p></div>
<script>
document.getElementById('nf-levels').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const s = document.createElement('script');
  s.type = 'module';
  s.textContent = document.getElementById('nf-game').textContent.replaceAll('${HOLE.slice(0, 4)}' + '${HOLE.slice(4)}', b.dataset.l === 'first' ? 'score=${FIRST}&notitle&hyperspace=soon&jumps&choices' : 'score=${NUMBER}&notitle&hyperspace=soon&jumps&choices&level=' + b.dataset.l);
  document.getElementById('nf-levels').remove();
  document.body.append(s);
});
</script>`;
html = html.replace(/<title>[^<]*<\/title>/, '<title>Night Factor three levels</title>\n<meta name="claude:search" content="A playable rough version of Night Factor\'s hyperspace on three levels: an arcade lane-runner in 3D. Choose the ground, the middle or the top level, then steer glowing riders past crystals, crystal trees and lightning on neon roads that split, climb and dive.">');
const at = html.lastIndexOf('</body>');
html = html.slice(0, at) + chooser + html.slice(at);
fs.writeFileSync(out, html);
console.log(out, `${(html.length / 1e6).toFixed(1)} MB`);
