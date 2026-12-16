/**
 * The first visit's start level, from a quick test at load (Ed, 2026-12-16, question 682: "Quick test at load"). With no
 * level remembered for this device (qualityMemory.ts), the ladder started at the top, and on Ed's laptop's Intel chip the
 * top level ran at 5 frames a second for 3 s and about 28 for the first 15 s, taking about 19 s to come down (issue
 * #494, report 6). Now, behind the loading screen, a few real frames are drawn and timed at the top level and at 1x
 * (`View.probeStart`), and the ladder starts at the highest level whose cost, estimated from them, fits the budget with
 * room to spare. The ladder then judges play as ever, climbing if it can.
 *
 * The estimate: the GPU's time grows with the pixels drawn (the laptop's reports 1 and 6: about 9 ms a million pixels on
 * an external monitor, 4 to 6 on the built-in panel, plus a little that does not), and a little with what each pixel
 * costs: on the Intel chip at 1.5x, the reflection added about 4%, the lens with the light bloom 16%, the full bloom 29%
 * (report 1). So each level's load is its pixels times that weight, and its cost is read off a line through the levels
 * timed (in proportion to the load below the lightest of them). Only the decision is here, so it can be tested on its own.
 */
import type { Level } from './qualityLadder';

/** What a pixel costs at each kind of level, against no lens or reflection with the light bloom (report 1, Intel). */
export function pixelWeight(l: Level): number {
  if (l.quality >= 3) return l.liteBloom ? 1.16 : 1.29;
  if (l.quality === 2) return 1.04;
  return 1;
}

/** A level's load: millions of pixels drawn in a window of `width` x `height` CSS pixels, times their weight. */
export function levelLoad(l: Level, width: number, height: number): number {
  return ((width * l.ratio) * (height * l.ratio) / 1e6) * pixelWeight(l);
}

export interface Timed {
  /** the level timed (an index into the ladder) */
  level: number;
  /** its median frame time, ms: the GPU's (timer queries) or, without them, the whole frame's */
  ms: number;
}

export const START_BUDGET = {
  /** the GPU's time a level may take to start on: 60 frames a second with room for the JavaScript and the unexpected */
  gpuMs: 12,
  /** the same when only whole frames could be timed (the JavaScript and the waiting are in it) */
  frameMs: 15,
};

/**
 * The level to start on: the highest whose estimated cost is within `budgetMs`, from the levels `timed` (the top first,
 * then perhaps 1x). The top within budget starts there. None within budget: the bottom. Nothing timed: null (the ladder
 * starts as before).
 */
export function chooseStart(levels: readonly Level[], timed: readonly Timed[], width: number, height: number, budgetMs: number): number | null {
  const good = timed.filter((t) => t.ms > 0 && Number.isFinite(t.ms) && levels[t.level]);
  if (!good.length) return null;
  const top = levels.length - 1;
  const atTop = good.find((t) => t.level === top);
  if (atTop && atTop.ms <= budgetMs) return top;
  // The cost along the levels' loads: through the levels timed (a straight line between two), in proportion to the load
  // below the lightest timed, and on along the last line above the heaviest.
  const pts = good.map((t) => ({ x: levelLoad(levels[t.level], width, height), y: t.ms })).sort((p, q) => p.x - q.x);
  const estimate = (x: number): number => {
    const lo = pts[0];
    const hi = pts[pts.length - 1];
    if (x <= lo.x) return lo.y * (x / Math.max(1e-6, lo.x));
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1];
      const q = pts[i];
      if (x <= q.x) return q.x - p.x < 1e-6 ? q.y : p.y + ((q.y - p.y) * (x - p.x)) / (q.x - p.x);
    }
    const p = pts.length > 1 ? pts[pts.length - 2] : { x: 0, y: 0 };
    const slope = hi.x - p.x > 1e-6 ? Math.max(0, (hi.y - p.y) / (hi.x - p.x)) : 0;
    return hi.y + slope * (x - hi.x);
  };
  let best = 0;
  levels.forEach((l, i) => {
    if (estimate(levelLoad(l, width, height)) <= budgetMs) best = i;
  });
  // (never above a level timed over budget)
  for (const t of good) if (t.ms > budgetMs && best >= t.level) best = Math.max(0, t.level - 1);
  return best;
}

/**
 * Times draws on the graphics card with EXT_disjoint_timer_query_webgl2 where it is offered: `time(draw)` wraps one draw
 * in a query, `results()` waits (a frame at a time, at most `maxWaitFrames`) until every query has answered and gives
 * their times in ms, or null if the timer was disturbed (a disjoint) or never answered.
 */
export class GpuTimer {
  private ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private queries: WebGLQuery[] = [];

  constructor(private gl: WebGL2RenderingContext) {
    let ext = null;
    try {
      ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
    } catch {
      ext = null;
    }
    this.ext = ext;
  }

  get available(): boolean {
    return !!this.ext;
  }

  time(draw: () => void): void {
    const ext = this.ext;
    if (!ext) {
      draw();
      return;
    }
    const q = this.gl.createQuery();
    if (!q) {
      draw();
      return;
    }
    this.gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
    try {
      draw();
    } finally {
      this.gl.endQuery(ext.TIME_ELAPSED_EXT);
    }
    this.queries.push(q);
  }

  async results(maxWaitFrames = 30): Promise<number[] | null> {
    const ext = this.ext;
    const gl = this.gl;
    if (!ext) return null;
    const qs = this.queries;
    this.queries = [];
    let frames = 0;
    while (qs.some((q) => !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) && frames < maxWaitFrames) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      frames++;
    }
    const disjoint = !!gl.getParameter(ext.GPU_DISJOINT_EXT);
    const ready = qs.every((q) => gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE));
    const out = ready && !disjoint ? qs.map((q) => (gl.getQueryParameter(q, gl.QUERY_RESULT) as number) / 1e6) : null;
    for (const q of qs) gl.deleteQuery(q);
    return out;
  }
}

/** The middle value (ms). */
export function medianMs(xs: readonly number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/**
 * Whether the start test is worth running here: not on a touch device whose graphics card offers no timer (Safari: every
 * iPhone). There only whole frames can be timed, and with the frame's JavaScript and the wait for the card in them the
 * test chose 1x or lower on phones that hold 1.5x (Ed, 2026-12-16, question 686); such a device starts at its usual level.
 */
export function startTestWanted(touch: boolean, gpuTimer: boolean): boolean {
  return gpuTimer || !touch;
}
