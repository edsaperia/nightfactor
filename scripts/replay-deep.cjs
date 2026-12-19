#!/usr/bin/env node
/**
 * The replay guard's deep run (test/replayGuard.test.ts; Ed, question 703): many more random runs than `npm test` plays,
 * from a random first case unless one is given, spread over the computer's cores. Any failure names its case, seed and
 * code; `REPLAY_GUARD_SEED=<case> REPLAY_GUARD_RUNS=1 npx vitest run test/replayGuard.test.ts` repeats it.
 *
 *   npm run replay:deep -- [--runs 2000] [--from CASE] [--steps 3600] [--jobs 4]
 */
'use strict';
const { spawn } = require('child_process');
const os = require('os');
const path = require('path');

const a = process.argv.slice(2);
const arg = (k, d) => { const i = a.indexOf(`--${k}`); return i >= 0 ? Number(a[i + 1]) : d; };
const runs = arg('runs', 2000);
const from = arg('from', 1000 + Math.floor(Math.random() * 1e6));
const steps = arg('steps', 3600);
const jobs = Math.max(1, Math.min(arg('jobs', os.cpus().length), runs));
const each = Math.ceil(runs / jobs);
console.log(`replay guard, deep: ${runs} runs of ${steps} steps from case ${from}, in ${jobs} jobs`);
const t0 = Date.now();
let failed = 0;
let left = jobs;
for (let j = 0; j < jobs; j++) {
  const first = from + j * each;
  const n = Math.min(each, from + runs - first);
  const env = { ...process.env, REPLAY_GUARD_RUNS: String(n), REPLAY_GUARD_SEED: String(first), REPLAY_GUARD_STEPS: String(steps) };
  const child = spawn('npx', ['vitest', 'run', 'test/replayGuard.test.ts', '-t', 'random', '--reporter=verbose'], { cwd: path.join(__dirname, '..'), env, shell: process.platform === 'win32' });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  child.on('close', (code) => {
    const line = out.split('\n').find((l) => l.startsWith('replay guard:'));
    console.log(`cases ${first} to ${first + n - 1}: ${code === 0 ? 'ok' : 'FAILED'}${line ? `  (${line.replace(/^replay guard: /, '').replace(/; seen:.*/, '')})` : ''}`);
    if (code !== 0) {
      failed++;
      const bad = out.split('\n').filter((l) => /^\s*\+?\s*"?case \d+|code: |Error/.test(l));
      console.log(bad.slice(0, 40).join('\n') || out.slice(-3000));
    }
    if (--left === 0) {
      console.log(`${failed ? 'FAILED' : 'ok'}: ${runs} runs in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      process.exit(failed ? 1 : 0);
    }
  });
}
