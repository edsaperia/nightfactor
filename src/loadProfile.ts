/**
 * The load profile (Ed, 2026-12-09: "On my laptop, the loading screen when I start the game is very long (30+
 * seconds); how can we profile this?"). Every phase of the load is timed on the real clock, from the page's
 * navigation start, and marked with performance.mark/measure so it also shows in DevTools' Performance panel:
 *
 * - script: the page's HTML until the game's script starts running (fetching and parsing it and its imports);
 * - build: the script's own setting up (the city, the road, the view) until the first frame;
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
 * After the load, while the title card is up: the title warm, the rest of the warm-up (its offscreen draw), timed the
 * same way and shown after the load's line as "title warm x s (…), done at y s" (Ed's laptop, 2026-12-10: the draw was
 * 5.4 s of the load's 22, and play needs it but the title card does not).
 *
 * The shader compiles are timed by wrapping the WebGL calls that block on them (compiling, linking, and asking
 * whether either has finished), each charged to its program, named as three.js names it. The one-line summary
 * goes in the pause screen's debug text (src/debugLine.ts) and the crash report's storage (the last load's, so it
 * survives a reload); `?loadprofile` logs the whole breakdown to the console as well.
 *
 * The loading screen's curve (index.html) keeps its own frame gaps, in its worker where there is one; once the load is
 * done they are set against the phases (curveGaps): the worst gap and the gaps over 100 and 33 ms in each, shown at the
 * end of the line as "curve worst 7.5 s in rehearsal (…)" (Ed, question 681, 2026-12-16: "Measure first (E), then fix").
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
  /** without parallel compile, how the compile queue paced its asks and how many it let out at once ("full, peak 8") */
  serial?: string;
  /** counts noted along the way (the warm-up draw's copies: `draws`) */
  counts?: Record<string, number>;
  /** the graphics chip and the warm-up mode, for reading the numbers */
  gpu?: string;
  warm?: string;
  /** the warm-up done after the load, while the title card was up (end Infinity while it still goes) */
  title?: TitleWarm;
  /** the loading screen's curve: its frame gaps, by phase */
  curve?: CurveGaps;
  /** what the page fetched until the hand-over (Resource Timing): downloads apart from the device's own work */
  net?: NetSummary;
  /**
   * programs compiled on a context since lost (in `compileMs`, not in `programs`): after a restore three.js makes every
   * program again, so counted together they read as twice as many (Ed's iPhone, 2026-12-21: 196, 118 of them real)
   */
  lostPrograms?: number;
  /** the graphics context lost or given back during the load: when, in which phase, and whether the page was hidden */
  graphics?: GraphicsEvent[];
  /** how long the page was hidden during the load (ms; another app, the screen locked), where it was */
  hiddenMs?: number;
}

/** The graphics context lost or given back, during the load. */
export interface GraphicsEvent {
  what: 'lost' | 'restored';
  /** ms since navigation start */
  at: number;
  /** the innermost phase under way then ('' if none) */
  phase: string;
  /** whether the page was hidden then */
  hidden: boolean;
}

/** "context lost at 3.2 s in first frame (page hidden), back at 18.0 s"; several losses, one after another. */
export function graphicsLine(events: readonly GraphicsEvent[]): string {
  return events
    .map((e) => (e.what === 'lost' ? `context lost at ${s1(e.at)} s${e.phase ? ` in ${e.phase}` : ''}${e.hidden ? ' (page hidden)' : ''}` : `back at ${s1(e.at)} s${e.hidden ? ' (page hidden)' : ''}`))
    .join(', ');
}

/**
 * The files the page fetched during the load, from Resource Timing (Ed's iPhone, question 703: a first visit's 25 s, how
 * much of it is the network). Times in ms since navigation start.
 */
export interface NetSummary {
  /** files fetched (the page itself included) */
  files: number;
  /** bytes over the wire (0 where the browser gives no sizes, or all came from the cache) */
  bytes: number;
  /** files that came from the browser's cache (no bytes over the wire, though the file has some) */
  cached: number;
  /** whether the browser gave sizes at all */
  sized: boolean;
  /** when the last file of the load arrived */
  last: number;
  /** when the fonts (.woff2) had arrived, if any was fetched */
  fonts?: number;
}

/** One Resource (or Navigation) Timing entry, as much of it as the summary reads. */
export interface NetEntry {
  name: string;
  startTime: number;
  responseEnd: number;
  transferSize?: number;
  encodedBodySize?: number;
  decodedBodySize?: number;
}

/** The files fetched before `until` (ms since navigation start), summed. Blobs and data: addresses are not fetches. */
export function netSummary(entries: readonly NetEntry[], until: number): NetSummary {
  let files = 0;
  let bytes = 0;
  let cached = 0;
  let sized = false;
  let last = 0;
  let fonts: number | undefined;
  for (const e of entries) {
    if (!(e.startTime <= until) || /^(blob|data):/.test(e.name)) continue;
    files++;
    const t = e.transferSize ?? 0;
    const body = e.decodedBodySize ?? e.encodedBodySize ?? 0;
    if (t > 0 || body > 0) sized = true;
    bytes += t;
    if (t === 0 && body > 0) cached++;
    last = Math.max(last, e.responseEnd);
    if (/\.woff2?(\?|$)/.test(e.name)) fonts = Math.max(fonts ?? 0, e.responseEnd);
  }
  return { files, bytes, cached, sized, last, ...(fonts !== undefined ? { fonts } : {}) };
}

/** "net 29 files, 785 kB, last in at 1.4 s, fonts at 1.6 s" (", 27 from the cache"; "no sizes given" where none are). */
export function netLine(n: NetSummary): string {
  const size = !n.sized ? 'no sizes given' : `${Math.round(n.bytes / 1024)} kB${n.cached ? `, ${n.cached} from the cache` : ''}`;
  return `net ${n.files} files, ${size}, last in at ${s1(n.last)} s${n.fonts !== undefined ? `, fonts at ${s1(n.fonts)} s` : ''}`;
}

export interface GapCount {
  /** the longest gap between two of the curve's frames, ms */
  worst: number;
  over100: number;
  over33: number;
}

export interface CurveGaps {
  /** drawn in a worker (true) or on the page itself */
  worker: boolean;
  /** frames the curve drew in all */
  frames: number;
  /** by phase (only phases with a gap over 33 ms) */
  phases: Record<string, GapCount>;
  /** the longest gaps over 100 ms (six at most), with what the game had last begun when each started */
  long?: { ms: number; phase: string; doing: string }[];
}

/** What the game began doing, and when (ms since navigation start): for naming the curve's long gaps. */
export type Doing = readonly [at: number, what: string];

export interface TitleWarm {
  start: number;
  end: number;
  phases: Phase[];
  programs: number;
  compileMs: number;
  draws?: number;
}

const s1 = (ms: number) => (ms / 1000).toFixed(1);

/** The phases' durations by name (a phase begun and not ended counts up to `now`). */
export function durations(phases: readonly Phase[], now: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of phases) out[p.name] = (out[p.name] ?? 0) + Math.max(0, (Number.isFinite(p.end) ? p.end : now) - p.start);
  return out;
}

/** The phases one after another on the way to the hand-over (they add up to the load, give or take the HTML). */
export const CRITICAL = ['script', 'build', 'first frame', 'shaders', 'pause screen', 'rehearsal', 'start test', 'sound', 'next frame', 'hold'] as const;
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
  const inLoad = d.draw !== undefined ? r.counts?.draws : undefined;
  const lost = r.lostPrograms ? ` (and ${r.lostPrograms} on the context lost)` : '';
  const programs = [...warmParts(d, inLoad), `${r.programs} programs${lost}, ${s1(r.compileMs)} s waiting on them${slow}`, r.parallel ? 'parallel' : `not parallel${r.serial ? ` (${r.serial})` : ''}`].join(', ');
  // (the programs go with the warm-up's shaders, or with the first frame where the warm-up waits for the title card)
  const on = d.shaders !== undefined ? 'shaders' : 'first frame';
  // (the first frame's compile aside, where it ran: "first frame 13.4 (ahead 10.0, gave up)")
  const ahead = d.ahead !== undefined ? `ahead ${s1(d.ahead)}${r.counts?.aheadGaveUp ? ', gave up' : ''}` : '';
  const inner = (n: string) => [n === 'first frame' ? ahead : '', n === on ? programs : ''].filter(Boolean).join('; ');
  const path = CRITICAL.filter((n) => d[n] !== undefined).map((n) => `${n} ${s1(d[n])}${inner(n) ? ` (${inner(n)})` : ''}`);
  const side = ALONGSIDE.flatMap((n) => {
    const p = r.phases.find((x) => x.name === n);
    if (!p) return [];
    return [Number.isFinite(p.end) ? `${n} in at ${s1(p.end)} s` : `${n} still going`];
  });
  // (what the device did to the load: the context lost and given back, the page hidden; Ed's iPhone, 2026-12-21)
  const upset = [r.graphics?.length ? graphicsLine(r.graphics) : '', r.hiddenMs ? `page hidden ${s1(r.hiddenMs)} s` : ''].filter(Boolean);
  return `load ${s1(r.total)} s = ${path.join(' + ')}${side.length ? `; alongside: ${side.join(', ')}` : ''}${upset.length ? `; ${upset.join(', ')}` : ''}${r.net ? `; ${netLine(r.net)}` : ''}${r.title ? `; ${titleLine(r.title)}` : ''}${r.curve ? `; ${curveLine(r.curve)}` : ''}`;
}

/**
 * The curve's gaps set against the load's phases. `list`: each gap over 33 ms as a pair (when it ended, how long), in
 * ms since navigation start. A gap belongs to the critical phase it overlaps most ('other' if none: before the script).
 */
export function curveGaps(list: readonly number[], phases: readonly Phase[], worker: boolean, frames: number, doings: readonly Doing[] = []): CurveGaps {
  const out: Record<string, GapCount> = {};
  const long: { ms: number; phase: string; doing: string }[] = [];
  for (let i = 0; i + 1 < list.length; i += 2) {
    const to = list[i];
    const ms = list[i + 1];
    if (!(ms > 33)) continue;
    let name = 'other';
    let best = 0;
    for (const p of phases) {
      if (!(CRITICAL as readonly string[]).includes(p.name)) continue;
      const share = Math.min(to, p.end) - Math.max(to - ms, p.start);
      if (share > best) [best, name] = [share, p.name];
    }
    const c = (out[name] ??= { worst: 0, over100: 0, over33: 0 });
    c.worst = Math.max(c.worst, ms);
    c.over33++;
    if (ms > 100) {
      c.over100++;
      // (what was last begun before the gap did: a little after its start counts too, the curve's last frame having
      // been drawn just before the work reached the graphics process)
      let doing = '';
      for (const [at, what] of doings) if (at <= to - ms + 20) doing = what;
      long.push({ ms, phase: name, doing });
    }
  }
  long.sort((a, b) => b.ms - a.ms);
  return { worker, frames, phases: out, ...(long.length ? { long: long.slice(0, 6) } : {}) };
}

const span1 = (ms: number) => (ms >= 1000 ? `${s1(ms)} s` : `${Math.round(ms)} ms`);

/**
 * "curve worst 7.5 s in rehearsal (worst by phase: shaders 5.6 s, rehearsal 7.5 s, hold 357 ms; over 100 ms: shaders 2,
 * rehearsal 7, hold 14; over 33 ms: 61; 1,204 frames, in a worker)", or "curve smooth (…)" with no gap over 33 ms.
 */
export function curveLine(c: CurveGaps): string {
  const where = `${c.frames} frames, ${c.worker ? 'in a worker' : 'on the page'}`;
  const names = [...CRITICAL, 'other'].filter((n) => c.phases[n]);
  if (!names.length) return `curve smooth (${where})`;
  const top = names.reduce((a, b) => (c.phases[b].worst > c.phases[a].worst ? b : a));
  const worst = names.map((n) => `${n} ${span1(c.phases[n].worst)}`).join(', ');
  const big = names.filter((n) => c.phases[n].over100).map((n) => `${n} ${c.phases[n].over100}`).join(', ');
  const all = names.reduce((n, x) => n + c.phases[x].over33, 0);
  const long = c.long?.length ? `; longest: ${c.long.map((g) => `${span1(g.ms)} ${g.doing || g.phase}`).join(', ')}` : '';
  return `curve worst ${span1(c.phases[top].worst)} in ${top} (worst by phase: ${worst}; over 100 ms: ${big || 'none'}; over 33 ms: ${all}${long}; ${where})`;
}

/** The warm-up's parts that ran: "samples 1.0, compile 2.8, draw 5.4 (124 copies)". */
function warmParts(d: Record<string, number>, draws: number | undefined): string[] {
  return ['samples', 'compile', 'draw'].filter((n) => d[n] !== undefined).map((n) => `${n} ${s1(d[n])}${n === 'draw' && draws !== undefined ? ` (${draws} copies)` : ''}`);
}

/** "title warm 9.2 s (samples 1.0, compile 2.8, draw 5.4 (124 copies), 39 programs, 2.1 s waiting on them), done at 18.3 s" */
function titleLine(t: TitleWarm): string {
  if (!Number.isFinite(t.end)) return 'title warm still going';
  const d = durations(t.phases, t.end);
  const parts = [...warmParts(d, t.draws), `${t.programs} programs, ${s1(t.compileMs)} s waiting on them`];
  return `title warm ${s1(t.end - t.start)} s (${parts.join(', ')}), done at ${s1(t.end)} s`;
}

/** The whole breakdown, a line a phase and a line for each of the slowest programs. */
export function fullText(r: LoadReport): string {
  const lines = [summaryLine(r), `gpu ${r.gpu ?? '?'} · warm-up ${r.warm ?? '?'} · parallel shader compile ${r.parallel ? 'yes' : 'no'}`];
  for (const p of r.phases) lines.push(`  ${p.name.padEnd(12)} ${s1(p.start)} s → ${Number.isFinite(p.end) ? `${s1(p.end)} s` : '…'}  (${Number.isFinite(p.end) ? s1(p.end - p.start) : '?'} s)`);
  lines.push(`  slowest programs (time waiting on the compile or link):`);
  for (const p of r.slowest) lines.push(`    ${(p.ms / 1000).toFixed(2)} s  ${p.name}`);
  if (r.title) {
    lines.push(`  after the load, while the title card is up:`);
    for (const p of r.title.phases) lines.push(`  ${p.name.padEnd(12)} ${s1(p.start)} s → ${Number.isFinite(p.end) ? `${s1(p.end)} s` : '…'}  (${Number.isFinite(p.end) ? s1(p.end - p.start) : '?'} s)`);
  }
  if (r.curve) {
    lines.push(`  the loading screen's curve: ${r.curve.frames} frames, ${r.curve.worker ? 'in a worker' : 'on the page'}; gaps between its frames:`);
    for (const n of [...CRITICAL, 'other']) {
      const c = r.curve.phases[n];
      if (c) lines.push(`  ${n.padEnd(12)} worst ${span1(c.worst)}, ${c.over100} over 100 ms, ${c.over33} over 33 ms`);
    }
  }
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
/** the title warm under way (after the load): its phases, and the programs and compile time counted before it */
let later: { warm: TitleWarm; programs0: number; ms0: number; lost0: number } | null = null;
let laterDone = false;
/** programs of contexts since lost (contextLost), and what happened to the context during the load */
const lostPrograms = new Set<WebGLProgram>();
const graphics: GraphicsEvent[] = [];
/** the page hidden during the load: ms in all, and since when (now) */
let hiddenMs = 0;
let hiddenSince: number | null = null;
const isHidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  if (isHidden()) hiddenSince = 0;
  document.addEventListener('visibilitychange', () => {
    if (finished) return;
    if (isHidden()) hiddenSince ??= now();
    else if (hiddenSince !== null) {
      hiddenMs += now() - hiddenSince;
      hiddenSince = null;
    }
  });
}
const hiddenSoFar = (t: number) => hiddenMs + (hiddenSince !== null ? t - hiddenSince : 0);

/** The innermost phase under way (the last begun of those open), or ''. */
function phaseNow(): string {
  let last = '';
  for (const name of open.keys()) last = name;
  return last;
}

/**
 * The graphics context was lost (`restored` false) or given back. During the load it is kept for the line, with the
 * phase and whether the page was hidden; at a loss, the programs counted so far are set apart as the lost context's.
 */
export function graphicsEvent(restored: boolean): void {
  if (finished && !later) return;
  if (!restored) for (const p of programMs.keys()) lostPrograms.add(p);
  if (graphics.length < 8) graphics.push({ what: restored ? 'restored' : 'lost', at: now(), phase: phaseNow(), hidden: isHidden() });
}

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
  if ((finished && !later) || laterDone || open.has(name)) return;
  const p = { name, start: at, end: Infinity };
  (later ? later.warm.phases : phases).push(p);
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

const doings: [number, string][] = [];
/** Note what the load has begun doing (a few words), so a long gap in the loading screen's curve can be named by it. */
export function doing(what: string): void {
  if (finished || doings.length >= 400) return;
  doings.push([now(), what]);
}

const counts: Record<string, number> = {};
/** Note a count for the report (the warm-up draw's copies). */
export function count(name: string, n: number): void {
  counts[name] = n;
}

let serialNote: (() => string) | undefined;
/** How the compile queue paces itself without parallel compile, read when the report is made. */
export function setSerialNote(note: () => string): void {
  serialNote = note;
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
    programs: programMs.size - lostPrograms.size,
    compileMs: times.reduce((n, x) => n + x.ms, 0),
    ...(lostPrograms.size ? { lostPrograms: lostPrograms.size } : {}),
    ...(graphics.length ? { graphics: graphics.map((g) => ({ ...g })) } : {}),
    ...(hiddenSoFar(t) > 0 ? { hiddenMs: hiddenSoFar(t) } : {}),
    slowest: times.slice(0, 5),
    parallel,
    serial: parallel ? undefined : serialNote?.(),
    counts: { ...counts },
    gpu: (() => {
      try {
        return gpuName?.();
      } catch {
        return undefined;
      }
    })(),
    warm: warmMode,
    net: readNet(t),
  };
}

/** The page's own fetch and its files' (Resource Timing) up to `until`; undefined where the browser keeps none. */
function readNet(until: number): NetSummary | undefined {
  try {
    if (typeof performance === 'undefined' || !performance.getEntriesByType) return undefined;
    const entries = [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')] as unknown as NetEntry[];
    return entries.length ? netSummary(entries, until) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The loading screen has handed over: the load is done. Returns the report (null if already finished). `more`: the
 * warm-up goes on behind the title card (titleWarmBegin), so the shader compiles are still timed.
 */
export function loadDone(more = false): LoadReport | null {
  if (finished) return null;
  for (const name of [...open.keys()]) end(name);
  const r = loadReport();
  r.total = now();
  finished = r;
  if (!more) {
    unwrap?.();
    unwrap = null;
  }
  mark('nf load done');
  try {
    performance.measure('nf load', { start: 0, end: r.total } as PerformanceMeasureOptions);
  } catch {
    /* old user timing */
  }
  return r;
}

/**
 * The curve's gaps as the loading screen kept them (wall-clock ms, `origin` the page's time origin on that clock),
 * set against the finished load's phases. Returns the report with them (null before the load is done).
 */
export function setCurve(g: { frames: number; list: readonly number[]; worker: boolean; origin: number }): LoadReport | null {
  if (!finished) return null;
  const list = g.list.map((v, i) => (i % 2 ? v : v - g.origin));
  finished.curve = curveGaps(list, finished.phases, g.worker, g.frames, doings);
  return finished;
}

const compiledMs = () => [...programMs.values()].reduce((n, ms) => n + ms, 0);

/** The rest of the warm-up begins, behind the title card, after the load (loadDone(true)). */
export function titleWarmBegin(): void {
  if (!finished || later || laterDone) return;
  const warm: TitleWarm = { start: now(), end: Infinity, phases: [], programs: 0, compileMs: 0 };
  later = { warm, programs0: programMs.size, ms0: compiledMs(), lost0: lostPrograms.size };
  finished.title = warm;
  mark('nf title warm start');
}

/** The title warm is done: returns the load's report with it (null if none was under way). */
export function titleWarmDone(): LoadReport | null {
  if (!later || !finished) return null;
  for (const name of [...open.keys()]) end(name);
  const w = later.warm;
  w.end = now();
  // (the programs on the context in use: none counted twice where it was lost and given back meanwhile)
  w.programs = Math.max(0, programMs.size - lostPrograms.size - (later.programs0 - later.lost0));
  w.compileMs = compiledMs() - later.ms0;
  if (counts.draws !== undefined && w.phases.some((p) => p.name === 'draw')) w.draws = counts.draws;
  later = null;
  laterDone = true;
  unwrap?.();
  unwrap = null;
  mark('nf title warm end');
  return finished;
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
