// Contact sheet for iterating on the drawing: node preview.mjs out.html A1 A2 ...
import { glyphContours, toD, WIDE } from './geom.mjs';
const WIDEON = process.env.WIDE === '1';
import * as A from './dir-a.mjs';
const sets = { ...A };
for (const f of ['./dir-e.mjs', './dir-b.mjs', './dir-c.mjs', './dir-d.mjs', './lig.mjs']) {
  try { Object.assign(sets, await import(f)); } catch (e) { if (!String(e).includes('Cannot find')) throw e; }
}
const [out, ...names] = process.argv.slice(2);
let html = '<body style="background:#0b0d14;margin:10px;font:14px sans-serif;color:#9ab">';
for (const n of names) {
  html += `<div>${n}</div><div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">`;
  let g = sets[n]; if (Array.isArray(g)) g = { "/": g };
  for (const k of Object.keys(g)) {
    const strokes = Array.isArray(g[k]) ? g[k] : g[k].strokes; 
    const advS = g[k].adv || 100; const adv = WIDEON ? advS * WIDE.sx + (WIDE.adv - 100 * WIDE.sx) : advS;
    html += `<svg width="${adv*0.9}" height="126" viewBox="0 0 ${adv} 140" style="background:#151a26"><line x1="0" x2="${adv}" y1="128" y2="128" stroke="#334" /><line x1="0" x2="${adv}" y1="12" y2="12" stroke="#334"/><path d="${toD(glyphContours(strokes, { ...((n === 'E3' || n === 'E_slash') ? sets.E_style : n.startsWith('E') ? {} : (sets[n.split('_')[0].replace(/[0-9]+$/, '') + '_style'] || {})), ...(WIDEON ? { frame: WIDE } : {}), layer: 'main' }))}" fill="#e8f4ff"/><path d="${toD(glyphContours(strokes, { ...(WIDEON ? { frame: WIDE } : {}), layer: 'hw' }))}" fill="#7a8496"/></svg>`;
  }
  html += '</div>';
}
(await import('fs')).writeFileSync(out, html);
