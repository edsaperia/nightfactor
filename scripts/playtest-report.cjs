#!/usr/bin/env node
/**
 * The playtest bot's report (scripts/playtest.cjs; docs/DEVELOPING.md, "The playtest bot"): reads a night's sessions and
 * writes a ranked markdown report of what went wrong, grouped (the same kind of finding with the same cause counted
 * once, with how often, in how many sessions, and the first few times it happened: seed, time, number, replay code,
 * frame), and what was played.
 *
 *   node scripts/playtest-report.cjs frames/playtest [--frames-url https://raw.githubusercontent.com/…/frames/<name>]
 *       [--out report.md]
 *
 * `--frames-url` is where the frames folder went (scripts/push-frames.sh prints it): with it each frame is linked.
 */
'use strict';
const fs = require('fs');
const path = require('path');

function args() {
  const a = process.argv.slice(2);
  const o = { dir: null, framesUrl: null, out: null };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--frames-url') o.framesUrl = a[++i].replace(/\/$/, '');
    else if (a[i] === '--out') o.out = a[++i];
    else o.dir = a[i];
  }
  if (!o.dir) throw new Error('usage: playtest-report.cjs DIR [--frames-url URL] [--out FILE]');
  return o;
}

/** What makes two findings the same: the kind, and the detail with its numbers taken out. */
function signature(f) {
  let d = String(f.detail || '');
  if (f.kind === 'long frame') {
    // (grouped by what cost most in it: the hitch log's item with the most milliseconds, else its first)
    const items = String(f.cause || d).replace(/^\d+ms \(js \d+\) /, '').replace(/^last frame: js \d+ /, '').split('|')[0].split(', ');
    let best = items[0] || '';
    let most = -1;
    for (const it of items) {
      const m = /(\d+)ms\b/.exec(it);
      if (m && +m[1] > most) { most = +m[1]; best = it; }
    }
    d = best.replace(/^\d+× /, '').replace(/[-−]?\d+(\.\d+)?\s*(ms|MB)?/g, '').replace(/\(\s*\)/g, '').trim() || 'nothing noted';
    return `${f.kind} | ${d}`;
  }
  if (f.kind === 'memory grows') d = f.count || d.split(' grew')[0];
  if (f.kind === 'NaN in state' || f.kind === 'blank frame' || f.kind === 'negative frame time') d = '';
  if (f.kind === 'replay mismatch') d = d.replace(/^replayed with replaylead=\d+: /, '').replace(/ [-\d.e+]+ → [-\d.e+]+/g, '').replace(/"[^"]*"/g, '…');
  d = d.replace(/https?:\/\/[^\s)]+/g, 'URL').replace(/\b\d+(\.\d+)?(e[+-]?\d+)?\b/g, '#').replace(/\s+/g, ' ').slice(0, 160);
  return `${f.kind} | ${d}`;
}

const fmt = (n) => (n === null || n === undefined ? '-' : n >= 1e7 ? n.toExponential(2) : String(n));

function main() {
  const o = args();
  const dir = path.join(o.dir, 'sessions');
  const runs = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  const groups = new Map();
  for (const r of runs) {
    for (const f of r.findings || []) {
      const k = signature(f);
      if (!groups.has(k)) groups.set(k, { key: k, kind: f.kind, severity: f.severity ?? 3, all: [], sessions: new Set() });
      const g = groups.get(k);
      g.all.push({ ...f, seed: f.seed ?? r.S.seed, session: r.S.id, query: r.S.query, device: r.S.device });
      g.sessions.add(r.S.id);
      g.severity = Math.min(g.severity, f.severity ?? 3);
    }
  }
  // Ranked: severity first, then how many sessions, then how often.
  const ranked = [...groups.values()].sort((a, b) => a.severity - b.severity || b.sessions.size - a.sessions.size || b.all.length - a.all.length);
  const minutes = runs.reduce((s, r) => s + (r.samples && r.samples.length ? r.samples[r.samples.length - 1].t / 60 : 0), 0);
  const pauses = runs.reduce((s, r) => s + (r.pauses || []).length, 0);
  const reps = runs.flatMap((r) => r.replays || []);
  const peaks = runs.map((r) => Math.max(0, ...((r.samples || []).map((s) => s.score || 0))));
  const byKind = {};
  for (const r of runs) byKind[r.S.kind] = (byKind[r.S.kind] || 0) + 1;
  const byDevice = {};
  for (const r of runs) byDevice[r.S.device] = (byDevice[r.S.device] || 0) + 1;
  const endings = runs.reduce((s, r) => s + ((r.shots || []).length >= 0 ? 0 : 0), 0);
  void endings;
  const link = (name) => (name ? (o.framesUrl ? `[frame](${o.framesUrl}/${name})` : `\`${name}\``) : '');
  const L = [];
  L.push(`**${runs.length} sessions**, ${minutes.toFixed(0)} minutes of play in headless Chromium (SwiftShader: the timings are a software renderer's, not a phone's): ${Object.entries(byKind).map(([k, n]) => `${n} ${k}`).join(', ')}; ${Object.entries(byDevice).map(([k, n]) => `${n} on ${k}`).join(', ')}. ${pauses} pauses, ${reps.length} replays checked (${reps.filter((x) => x.same && !x.diff.length).length} arrived at the same state). Highest numbers reached: ${[...peaks].sort((a, b) => b - a).slice(0, 5).map(fmt).join(', ')}.`);
  L.push('');
  L.push('Severity: 1 a crash, an exception, a hang, a replay mismatch, a blank or frozen picture; 2 memory that keeps growing, console errors, frames over a second; 3 long frames, programs linked in play, oddities.');
  L.push('');
  if (!ranked.length) L.push('Nothing found.');
  ranked.forEach((g, i) => {
    const first = g.all[0];
    const what = g.kind === 'long frame' || g.kind === 'memory grows' ? `: ${g.key.split(' | ')[1]}` : '';
    L.push(`### ${i + 1}. ${g.kind}${what} (severity ${g.severity}): ${g.all.length} time${g.all.length > 1 ? 's' : ''} in ${g.sessions.size} session${g.sessions.size > 1 ? 's' : ''}`);
    L.push('');
    L.push(`${String(first.detail || '').slice(0, 600)}`);
    L.push('');
    for (const f of g.all.slice(0, 4)) {
      const code = f.code ? (f.code.length <= 400 ? `[replay](https://nightf.actor/?replay=${f.code})` : `replay code ${f.code.length} characters (in \`sessions/${f.session}.json\`)`) : f.codeOff ? `no code: ${f.codeOff}` : '';
      L.push(`- \`${f.session}\` (${f.query || 'no switches'}, ${f.device}): seed ${f.seed ?? '-'}, at ${f.t} s, on ${fmt(f.score)}${f.mode ? ` in ${f.mode}` : ''}${f.hyper ? `, hyperspace ${f.hyper}` : ''} ${link(f.frame)} ${code}`);
    }
    if (g.all.length > 4) L.push(`- … and ${g.all.length - 4} more`);
    L.push('');
  });
  const text = L.join('\n');
  if (o.out) fs.writeFileSync(o.out, text);
  else console.log(text);
}

module.exports = { signature };
if (require.main === module) main();
