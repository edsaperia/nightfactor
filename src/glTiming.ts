/**
 * With the perf overlay on (?perf): how long the frame spent inside WebGL calls, and in which (Ed, 2026-12-16, question
 * 691, after Firefox 162 on Intel UHD drew frames of 50 to 110 ms that were nearly all "js" while the game's own noted
 * work came to a few milliseconds). A WebGL call usually only writes down what to do and returns; but some have to
 * wait for the graphics process (anything asked of it: getParameter, getError, readPixels, a program's status), and a
 * browser may make others wait too (an upload, or any call once its queue is full). That wait is inside the frame's
 * JavaScript, and nothing said where. Every call on the game's context is timed while the overlay is on, summed by
 * name over the frame, and a hitch's line ends with the total and the slowest: "gl 96ms: bufferData 81ms ×4, …".
 *
 * Only with the overlay on and asked for (`?perf&gltime`): two clock reads a call, a few thousand calls a frame, which
 * here added a millisecond or two to a frame's JavaScript, too much to leave on for every perf report. Where the browser's clock is coarse
 * (Firefox: 1 ms) a quick call reads as nothing and a wait still shows.
 *
 * The line is pure, tested in test/glTiming.test.ts.
 */

export type GlSums = Map<string, [calls: number, ms: number]>;

/** "gl 96ms: bufferData 81ms ×4, getParameter 9ms ×3" for a frame's sums; '' where the calls took under 2 ms in all. */
export function glLine(sums: GlSums): string {
  let total = 0;
  for (const [, ms] of sums.values()) total += ms;
  if (total < 2) return '';
  const top = [...sums].filter(([, [, ms]]) => ms >= 1).sort((a, b) => b[1][1] - a[1][1]).slice(0, 3);
  return `gl ${total.toFixed(0)}ms${top.length ? `: ${top.map(([name, [n, ms]]) => `${name} ${ms.toFixed(0)}ms ×${n}`).join(', ')}` : ''}`;
}

export interface GlTiming {
  /** the frame's line so far (glLine) */
  line(): string;
  /** a new frame: the sums start again */
  reset(): void;
  /** stop timing: the calls as they were */
  stop(): void;
}

/** Time every function on `gl` from now until `stop`. */
export function timeGlCalls(gl: object, clock: () => number): GlTiming {
  const g = gl as Record<string, unknown>;
  const sums: GlSums = new Map();
  const saved: [string, unknown, unknown][] = [];
  const names: string[] = [];
  for (const k in g) names.push(k);
  for (const k of names) {
    let was: unknown;
    try {
      was = g[k];
    } catch {
      continue; // (a property that cannot be read on this context)
    }
    if (typeof was !== 'function') continue;
    const fn = was as (...a: unknown[]) => unknown;
    const own = Object.prototype.hasOwnProperty.call(g, k);
    const timed = function (this: unknown, ...a: unknown[]): unknown {
      const t = clock();
      try {
        return fn.apply(gl, a);
      } finally {
        const ms = clock() - t;
        const s = sums.get(k);
        if (s) {
          s[0]++;
          s[1] += ms;
        } else sums.set(k, [1, ms]);
      }
    };
    g[k] = timed;
    saved.push([k, own ? was : undefined, timed]);
  }
  return {
    line: () => glLine(sums),
    reset: () => sums.clear(),
    stop() {
      // (only where the call is still ours: another watch may have put its own back meanwhile)
      for (const [k, was, timed] of saved) {
        if (g[k] !== timed) continue;
        if (was === undefined) delete g[k];
        else g[k] = was;
      }
      sums.clear();
    },
  };
}
