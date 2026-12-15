/**
 * The time on the wall, for time-boxing work that is never drawn in play (the pause screen's riders built in the
 * background: src/render/pauseScene.ts).
 *
 * The bench (scripts/bench.cjs) holds `performance.now()` still within a frame, so that every run draws the same
 * frames. A time-box that reads that clock never sees its time run out there: the background building did 47 steps
 * in one frame, 80 to 250 ms on a real graphics chip (Ed's laptop report, 2026-12-15, question 657), where in play,
 * on a clock that moves, the same code stopped at its few milliseconds. The bench keeps the real clock as
 * `window.__bench.realNow`; this reads it when it is there, and `performance.now()` everywhere else.
 *
 * Not for anything whose result is drawn in play: on the bench that must follow the bench's clock, or its frames
 * would differ from run to run.
 */
export function wallNow(): number {
  const bench = (globalThis as { __bench?: { realNow?: () => number } }).__bench;
  return bench && typeof bench.realNow === 'function' ? bench.realNow() : performance.now();
}
