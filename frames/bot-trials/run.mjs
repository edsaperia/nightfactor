// Night Factor puzzle-field bot trials: runs every layout in layouts.txt with the bots, on all cores, into results.jsonl.
//   node run.mjs            (16 runs per bot per layout)
//   node run.mjs 30         (more runs, more certain)
import { spawn } from 'child_process';
import { cpus } from 'os';
import { readFileSync, writeFileSync, appendFileSync } from 'fs';
const runs = process.argv[2] || '16';
const layouts = readFileSync(new URL('./layouts.txt', import.meta.url), 'utf8').split('\n').filter((l) => l.trim());
const out = new URL('./results.jsonl', import.meta.url);
writeFileSync(out, '');
const cores = Math.max(1, cpus().length - 1);
let next = 0, done = 0;
const t0 = Date.now();
console.log(`${layouts.length} layouts, ${runs} runs per bot, ${cores} at a time`);
function start() {
  if (next >= layouts.length) return;
  const cfg = layouts[next++];
  const p = spawn(process.execPath, [new URL('./explore.cjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), cfg, runs, '600', 'Beginner,Casual,Static,Ed']);
  let buf = '';
  p.stdout.on('data', (d) => (buf += d));
  p.stderr.on('data', (d) => process.stderr.write(d));
  p.on('close', () => {
    appendFileSync(out, buf.trim() + '\n');
    done++;
    console.log(`${done}/${layouts.length} done (${Math.round((Date.now() - t0) / 1000)} s): ${cfg}`);
    if (done === layouts.length) console.log('All done. Send results.jsonl back.');
    start();
  });
}
for (let i = 0; i < cores; i++) start();
