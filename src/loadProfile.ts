/**
 * The load profile (Ed, 2026-12-09: "On my laptop, the loading screen when I start the game is very long (30+
 * seconds); how can we profile this?"). Every phase of the load is timed on the real clock, from the page's
 * navigation start, and marked with performance.mark/measure so it also shows in DevTools' Performance panel:
 *
 * - script: the page's HTML until the game's script starts running (fetching and parsing it and its imports);
 * - build: the script's own setting up (the city, the road, the view) until the first frame;
 * - precompile: compiling the first frame's shaders in parallel before it is drawn (where the browser can);
 * - first frame: drawing it, which compiles the shaders of everything it draws;
 * - shaders: the warm-up (View.warmUp): compiling every other shader, then (where it is on) the offscreen draw;
 * - sounds: the smash, wall and pole takes rendered offline (src/audio/sfx.ts), shown if they run during the load (they
 *   now start once it is done);
 * - fonts: the number and title faces;
 * - next frame: from everything ready until the frame that tells the loading screen (long when the graphics card is
 *   still busy with work already sent);
 * - hold: from the game saying it is ready until the loading screen hands over (smooth frames, the curve's least
 *   time on screen, its fade).
 *
 * The shader compiles are timed by wrapping the WebGL calls that block on them (compiling, linking, and asking
 * whether either has finished), each charged to its program, named as three.js names it. The one-line summary
 * goes in the pause screen's debug text (src/debugLine.ts) and the crash report's storage (the last load's, so it
 * survives a reload); `?loadprofile` logs the whole breakdown to the console as well.
 *
 * The pure parts (the summary line) are tested in test/loadProfile.test.ts.
 */

export interface Phase {
  name: string;
  /** ms since navigation start */
  start: number;
  end: number;
}

export interface ProgramTime {
  name: string;
  ms: number;
}

export interface LoadReport {
  /** ms from navigation start until the loading screen handed over (the title card, or play) */
  total: number;
  phases: Phase[];
  /** programs compiled during the load, and the time spent waiting on them in all */
  programs: number;
  compileMs: number;
  slowest: ProgramTime[];
  /** whether the browser compiles shaders in parallel (KHR_parallel_shader_compile) */
  parallel: boolean;
  /** counts noted along the way (the warm-up draw's copies: `draws`) */
  counts?: Record<string, number>;
  /** the graphics chip and the warm-up mode, for reading the numbers */
  gpu?: string;
  warm?: string;
}

const s1 = (ms: number) => (ms / 1000).toFixed(1);

/** The phases' durations by name (a phase begun and not ended counts up to `now`). */
export function durations(phases: readonly Phase[], now: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of phases) out[p.name] = (out[p.name] ?? 0) + Math.max(0, (Number.isFinite(p.end) ? p.end : now) - p.start);
  return out;
}

/** The phases one after another on the way to the hand-over (they add up to the load, give or take the HTML). */
export const CRITICAL = ['script', 'build', 'precompile', 'first frame', 'shaders', 'next frame', 'hold'] as const;
/** The phases that run alongside them (not waited for, or waited for only after the shaders), shown by when they ended. */
export const ALONGSIDE = ['fonts', 'sounds'] as const;

/**
 * The one-line summary for the debug text: the phases on the critical path, which add up to the load, then what ran
 * alongside by when it ended: "load 19.9 s = script 0.3 + build 1.9 + first frame 5.6 + shaders 9.3 (…) + next frame
 * 0.1 + hold 2.9; alongside: fonts in at 7.8 s".
 */
export function summaryLine(r: LoadReport): string {
  const d = durations(r.phases, r.total);
  const slow = r.slowest[0] ? `, slowest ${r.slowest[0].name} ${s1(r.slowest[0].ms)} s` : '';
  const inner = ['samples', 'compile', 'draw'].filter((n) => d[n] !== undefined).map((n) => `${n} ${s1(d[n])}${n === 'draw' && r.counts?.draws !== undefined ? ` (${r.counts.draws} copies)` : ''}`);
  const shaders = `shaders ${s1(d.shaders ?? 0)} (${[...inner, `${r.programs} programs, ${s1(r.compileMs)} s waiting on them${slow}`, r.parallel ? 'parallel' : 'not parallel'].join(', ')})`;
  const path = CRITICAL.filter((n) => d[n] !== undefined).map((n) => (n === 'shaders' ? shaders : `${n} ${s1(d[n])}`));
  const side = ALONGSIDE.flatMap((n) => {
    const p = r.phases.find((x) => x.name === n);
    if (!p) return [];
    return [Number.isFinite(p.end) ? `${n} in at ${s1(p.end)} s` : `${n} still going`];
  });
  return `load ${s1(r.total)} s = ${path.join(' + ')}${side.length ? `; alongside: ${side.join(', ')}` : ''}`;
}

/** The whole breakdown, a line a phase and a line for each of the slowest programs. */
export function fullText(r: LoadReport): string {
  const lines = [summaryLine(r), `gpu ${r.gpu ?? '?'} · warm-up ${r.warm ?? '?'} · parallel shader compile ${r.parallel ? 'yes' : 'no'}`];
  for (const p of r.phases) lines.push(`  ${p.name.padEnd(12)} ${s1(p.start)} s → ${Number.isFinite(p.end) ? `${s1(p.end)} s` : '…'}  (${Number.isFinite(p.end) ? s1(p.end - p.start) : '?'} s)`);
  lines.push(`  slowest programs (time waiting on the compile or link):`);
  for (const p of r.slowest) lines.push(`    ${(p.ms / 1000).toFixed(2)} s  ${p.name}`);
  return lines.join('\n');
}

// --- In the page ---------------------------------------------------------------------------------------------

const phases: Phase[] = [];
const open = new Map<string, Phase>();
const programMs = new Map<WebGLProgram, number>();
const shaderOf = new Map<WebGLShader, WebGLProgram>();
let parallel = false;
let finished: LoadReport | null = null;
let unwrap: (() => void) | null = null;
let gpuName: (() => string) | undefined;
let warmMode: string | undefined;
let namesOf: (() => Map<WebGLProgram, string>) | null = null;

const now = () => (typeof performance !== 'undefined' ? performance.now() : 0);
const mark = (n: string) => {
  try {
    performance.mark(n);
  } catch {
    /* no user timing */
  }
};

/** A phase begins (at `at`, ms since navigation start, or now). */
export function begin(name: string, at = now()): void {
  if (finished || open.has(name)) return;
  const p = { name, start: at, end: Infinity };
  phases.push(p);
  open.set(name, p);
  mark(`nf ${name} start`);
}

/** A phase ends. */
export function end(name: string): void {
  const p = open.get(name);
  if (!p) return;
  p.end = now();
  open.delete(name);
  mark(`nf ${name} end`);
  try {
    performance.measure(`nf ${name}`, `nf ${name} start`, `nf ${name} end`);
  } catch {
    /* marks missing */
  }
}

/** A whole phase that already happened (from navigation timing). */
export function span(name: string, start: number, endAt: number): void {
  if (finished) return;
  phases.push({ name, start, end: endAt });
}

/**
 * Time the shader compiles on this WebGL context until the load ends: each blocking call charged to its program.
 * `names` gives three.js's names for the programs it has made (renderer.info.programs).
 */
export function watchCompiles(gl: WebGLRenderingContext | WebGL2RenderingContext, names: () => Map<WebGLProgram, string>, gpu: () => string): void {
  namesOf = names;
  gpuName = gpu;
  parallel = !!gl.getExtension('KHR_parallel_shader_compile');
  const g = gl as unknown as Record<string, (...a: unknown[]) => unknown>;
  const saved: [string, (...a: unknown[]) => unknown][] = [];
  const charge = (program: WebGLProgram | undefined, ms: number) => {
    if (program) programMs.set(program, (programMs.get(program) ?? 0) + ms);
  };
  const wrap = (fn: string, programOf: (args: unknown[]) => WebGLProgram | undefined) => {
    const orig = g[fn];
    if (typeof orig !== 'function') return;
    saved.push([fn, orig]);
    g[fn] = function (this: unknown, ...args: unknown[]) {
      const t = now();
      const out = orig.apply(gl, args);
      charge(programOf(args), now() - t);
      return out;
    };
  };
  const attach = g.attachShader;
  saved.push(['attachShader', attach]);
  g.attachShader = function (this: unknown, ...args: unknown[]) {
    shaderOf.set(args[1] as WebGLShader, args[0] as WebGLProgram);
    return attach.apply(gl, args);
  };
  // (a shader is compiled before it is attached: its time waits until attachShader says whose it is)
  const pending = new Map<WebGLShader, number>();
  const compile = g.compileShader;
  saved.push(['compileShader', compile]);
  g.compileShader = function (this: unknown, ...args: unknown[]) {
    const t = now();
    const out = compile.apply(gl, args);
    pending.set(args[0] as WebGLShader, now() - t);
    return out;
  };
  const getShader = g.getShaderParameter;
  saved.push(['getShaderParameter', getShader]);
  g.getShaderParameter = function (this: unknown, ...args: unknown[]) {
    const t = now();
    const out = getShader.apply(gl, args);
    const sh = args[0] as WebGLShader;
    charge(shaderOf.get(sh), now() - t + (pending.get(sh) ?? 0));
    pending.delete(sh);
    return out;
  };
  wrap('linkProgram', (a) => a[0] as WebGLProgram);
  wrap('getProgramParameter', (a) => a[0] as WebGLProgram);
  wrap('getProgramInfoLog', (a) => a[0] as WebGLProgram);
  wrap('useProgram', (a) => a[0] as WebGLProgram);
  unwrap = () => {
    for (const [fn, orig] of saved) g[fn] = orig;
    // (shaders compiled but never asked about: charged once attached)
    for (const [sh, ms] of pending) charge(shaderOf.get(sh), ms);
  };
}

const counts: Record<string, number> = {};
/** Note a count for the report (the warm-up draw's copies). */
export function count(name: string, n: number): void {
  counts[name] = n;
}

/** The warm-up mode, for reading the numbers. */
export function setWarmMode(mode: string): void {
  warmMode = mode;
}

/** The report so far (or the finished one). */
export function loadReport(): LoadReport {
  if (finished) return finished;
  const t = now();
  const names = namesOf?.() ?? new Map<WebGLProgram, string>();
  const times = [...programMs].map(([p, ms]) => ({ name: names.get(p) ?? 'unnamed', ms }));
  times.sort((a, b) => b.ms - a.ms);
  return {
    total: t,
    phases: phases.map((p) => ({ ...p })),
    programs: programMs.size,
    compileMs: times.reduce((n, x) => n + x.ms, 0),
    slowest: times.slice(0, 5),
    parallel,
    counts: { ...counts },
    gpu: (() => {
      try {
        return gpuName?.();
      } catch {
        return undefined;
      }
    })(),
    warm: warmMode,
  };
}

/** The loading screen has handed over: the load is done. Returns the report (null if already finished). */
export function loadDone(): LoadReport | null {
  if (finished) return null;
  for (const name of [...open.keys()]) end(name);
  const r = loadReport();
  r.total = now();
  finished = r;
  unwrap?.();
  unwrap = null;
  mark('nf load done');
  try {
    performance.measure('nf load', { start: 0, end: r.total } as PerformanceMeasureOptions);
  } catch {
    /* old user timing */
  }
  return r;
}

/** The load's phases from navigation timing: the HTML until the game's script began (call first thing in main). */
export function scriptStarted(): void {
  const t = now();
  let htmlEnd = 0;
  try {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (nav) htmlEnd = nav.responseEnd;
  } catch {
    /* no navigation timing */
  }
  span('html', 0, htmlEnd);
  span('script', htmlEnd, t);
  begin('build', t);
}
