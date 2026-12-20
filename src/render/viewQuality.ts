/**
 * The View's quality ladder: judging frames and stepping the level up or down (adaptQuality, applyLevel), the
 * start test that picks the first level (testStart), and the quality lines in the debug text. The View keeps the
 * state; these functions take it as `v`.
 */
import { type SimState } from '../sim/sim';
import { quietly } from './colors';
import { perfNote } from '../perf';
import { describeLevel, type Level } from './qualityLadder';
import { forgetFailedClimbs, remember, rememberFailedClimb } from './qualityMemory';
import { chooseStart, GpuTimer, medianMs, START_BUDGET, startTestWanted, type Timed } from './startProbe';
import { look } from './look';
import { START_TEST } from './viewParts';
import type { View } from './view';

/** Judge frames for the quality ladder from `at` (ms) on: main calls it once loading and the warm-up are over. */
export function startJudging(v: View, at: number): void {
  v.judgeFrom = at;
}

export function adaptQuality(v: View): void {
  const now = v.frameStamp ?? performance.now();
  v.frameStamp = null;
  const gap = v.lastFrameAt ? now - v.lastFrameAt : 0;
  v.lastFrameAt = now;
  // (a long gap only after a pause, a hidden tab or lost graphics is left out, and counts as LONG_COUNTS: qualityHold.ts)
  const real = v.frameJudge.judged(gap);
  if (real === null) return;
  if (v.timeNextFrame) {
    v.timeNextFrame = false;
    v.ladder.noteNextFrame(gap);
    if (gap > 50) perfNote(`after the quality change: a ${gap.toFixed(0)} ms frame`);
  }
  if (!look.autoQuality || now < v.judgeFrom || v.frameJudge.holding(v.qualityHold, v.warming, now)) return;
  // (the frame ending now was begun by the last callback: its JavaScript, a frame late for the CPU, is not the level's: question 705)
  const change = v.ladder.sample(now, real, v.lastFrameJs);
  // (a level held is remembered for the next visit on this device: qualityMemory.ts)
  if (v.ladder.heldNow && v.rememberedLevel !== v.ladder.level) {
    v.rememberedLevel = v.ladder.level;
    remember(v.qualityKey, v.ladder.levels[v.ladder.level]);
    forgetFailedClimbs(v.qualityKey, v.ladder.levels[v.ladder.level]);
  }
  if (!change) return;
  // (a failed climb, remembered for this device's later visits: question 682)
  if (change.failedClimb) rememberFailedClimb(v.qualityKey, v.ladder.levels[change.from]);
  const level = v.ladder.levels[change.to];
  perfNote(`quality ${change.to > change.from ? 'up' : 'down'} to ${describeLevel(level)} (${change.why}: mean ${change.meanMs.toFixed(1)} ms, p95 ${change.p95Ms.toFixed(1)} ms)`);
  v.applyLevel(level);
  v.timeNextFrame = true;
}

/** Draw at `level` from the next frame on. */
export function applyLevel(v: View, level: Level): void {
  look.quality = level.quality;
  const lite = !!level.liteBloom;
  if (level.ratio !== v.renderer.getPixelRatio() || lite !== look.bloomLite) {
    look.bloomLite = lite;
    v.renderer.setPixelRatio(level.ratio);
    v.resize();
  }
}

/**
 * The first visit's start level, from a quick test behind the loading screen (Ed, 2026-12-16, question 682: "Quick test
 * at load"; startProbe.ts). Only when nothing is remembered for this device and the ladder is on: a few frames of
 * `state` are drawn at the top level and at 1x, the last few of each timed on the graphics card (timer queries) or, where
 * there are none, as whole frames; the ladder then starts at the highest level whose estimated cost fits the budget.
 */
export async function testStart(v: View, state: SimState): Promise<void> {
  if (!look.autoQuality || v.startRemembered || look.renderScale > 0 || v.startTest) return;
  const levels = v.ladder.levels;
  const top = levels.length - 1;
  const oneX = levels.findIndex((l) => l.ratio === 1);
  const probe = oneX >= 0 && oneX < top ? [top, oneX] : [top];
  const gl = v.renderer.getContext() as WebGL2RenderingContext;
  const timer = new GpuTimer(gl);
  // (a phone with no timer on its graphics card, so Safari: whole frames, its JavaScript and a stall in them, chose 1x or
  // lower; it starts where phones always did, at 1.5x with everything, and the ladder judges play: question 686)
  if (!startTestWanted(v.touch, timer.available)) return;
  const from = v.ladder.level;
  const t0 = performance.now();
  const timed: Timed[] = [];
  const onEntry = v.onEntry;
  v.onEntry = null;
  const px = new Uint8Array(4);
  try {
    for (const i of probe) {
      v.applyLevel(levels[i]);
      const wall: number[] = [];
      for (let k = 0; k < START_TEST.settle + START_TEST.timed; k++) {
        const timedFrame = k >= START_TEST.settle;
        const a = performance.now();
        // (quietly: nothing it makes draws on the run's random numbers, as the rehearsal)
        const draw = () => quietly(() => v.render(state, 1, 0));
        if (timedFrame && timer.available) timer.time(draw);
        else draw();
        if (timedFrame && !timer.available) {
          // (no timer: the whole frame, waited for)
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          wall.push(performance.now() - a);
        }
        // (a frame of the loading screen after each: its curve keeps moving, question 681)
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      }
      const gpu = timer.available ? await timer.results() : null;
      const ms = gpu ?? wall;
      if (ms.length) timed.push({ level: i, ms: medianMs(ms) });
    }
  } catch (err) {
    console.warn('The start test failed:', err);
  } finally {
    v.onEntry = onEntry;
  }
  const gpu = timer.available && timed.length === probe.length;
  const chosen = chooseStart(levels, timed, window.innerWidth, window.innerHeight, gpu ? START_BUDGET.gpuMs : START_BUDGET.frameMs);
  // (never above where this device would start: a phone starts at most at 1.5x, as before the test; question 686)
  const to = Math.min(chosen ?? from, from);
  v.ladder.level = to;
  v.applyLevel(levels[to]);
  v.startTest = { timed, chosen: to, from, ms: performance.now() - t0, gpu };
  perfNote(`start test: ${timed.map((t) => `${describeLevel(levels[t.level])} ${t.ms.toFixed(1)} ms`).join(', ')} (${gpu ? 'GPU' : 'whole frames'}): start at ${describeLevel(levels[to])}`);
}

/** The ladder for the perf report: its levels, where it is, the best it has held, and the last changes. */
export function qualityReport(v: View): string[] {
  const l = v.ladder;
  const name = (i: number) => (i >= 0 ? describeLevel(l.levels[i]) : 'none yet');
  const t = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
  const lines = [
    `quality ladder: ${l.levels.map(describeLevel).join(' < ')}; now ${name(l.level)}${look.autoQuality ? '' : ' (pinned)'}${l.forced ? ' (forced: battlebike.setLevel(null) frees it)' : ''}; highest held ${name(l.highestHeld)}${l.level < l.levels.length - 1 && l.retryTime(l.level + 1) > performance.now() ? `; next level up backed off for ${t(l.retryTime(l.level + 1) - performance.now())}` : ''}`,
  ];
  if (l.log.length) lines.push('quality changes:');
  for (const c of l.log) {
    lines.push(`  ${t(c.at)} ${c.to > c.from ? 'up' : 'down'} ${name(c.from)} -> ${name(c.to)}: ${c.why} (mean ${c.meanMs.toFixed(1)} ms, p95 ${c.p95Ms.toFixed(1)} ms; next frame ${c.nextMs < 0 ? '?' : `${c.nextMs.toFixed(0)} ms`})`);
  }
  return lines;
}
