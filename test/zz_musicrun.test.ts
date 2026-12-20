import { it } from 'vitest';
import { CruiseBot, parseCruise } from '../src/cruise';
import { DEFAULT_SET, mixTuning } from '../src/obstacleMix';
import { createState, step, STEP } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';
// @ts-ignore
import { writeFileSync } from 'node:fs';
const game = { ...tuning, ...mixTuning(DEFAULT_SET.options), hyperspacePuzzle: true, hyperspaceArches: true, hyperspaceSpeed: true };
it('run', () => {
  for (const seed of [1, 2, 3]) {
    const t = { ...game, startScore: 2 };
    const bot = new CruiseBot(parseCruise('max')!, t);
    const s = createState(seed, t);
    const log: [number, number, number, number][] = [];
    let crashes = 0;
    for (let i = 0; i < 900 / STEP; i++) {
      for (const e of step(s, bot.step(s, t), t)) if (e.type === 'crash') crashes++;
      if (i % 30 === 29) log.push([+((i + 1) * STEP).toFixed(2), s.score, +s.speed.toFixed(2), crashes]);
    }
    writeFileSync(`/tmp/claude-0/s/526508139319/scratchpad/runs/run${seed}.json`, JSON.stringify(log));
  }
}, 600000);
