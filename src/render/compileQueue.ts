/**
 * Shader programs compiled a few at a time (Ed, 2026-12-16, question 683: "Fix first-visit jerks").
 *
 * Behind the loading screen the game asks for a hundred programs in one go (three.js's compileAsync: compile, link,
 * then ask now and then whether each has finished, which the browser answers without waiting where it has
 * KHR_parallel_shader_compile). The graphics process then holds the whole queue, and the first thing drawn with a
 * program not yet finished waits behind all of it: with a cold shader cache that was one stall of 1.1 s on Intel UHD
 * and 0.7 s on an RTX 4060, and nothing on the page can be shown meanwhile, the loading screen's curve included (the
 * laptop's REPORT 6, issue #494).
 *
 * So the three calls that start a program's work (compileShader for each of its shaders, linkProgram) are held back
 * here and let through `max` programs at a time: the next goes in as one before it finishes, and no more than
 * `perTick` in one go, each go a task of its own with the calls flushed, so the graphics process is never handed a long
 * run of compiles at once (eight in one go held it for 0.24 s on a cold Intel UHD: the laptop's REPORT 7). Until its turn a program
 * answers "not finished" to the question, which is all compileAsync asks. Anything else asked of a waiting program, or
 * of one of its shaders (using it, its uniforms, its log, deleting it), lets it through at once, so a program that is
 * drawn with before its turn waits for itself alone, as it always did. Which programs are made, and what each is, does
 * not change: only when their work starts.
 *
 * Where the browser does not compile in parallel (Firefox: no KHR_parallel_shader_compile) there is no asking whether
 * a program has finished: the first thing asked of any program waits for every one handed over before it. There the
 * load handed over a hundred and then drew one, and the page stood still for ten seconds in one piece (Firefox 162 on
 * Intel UHD, 2026-12-16: "slowest ShaderMaterial 10.4 s"). With `serial`, the same holding back: `max` handed over at
 * a time, never more, so a program drawn early waits behind no more than those. Each is asked its link status only
 * once it should have finished (`lag` after the one before it was found finished: the graphics side links them one at a
 * time, in order), so the asking rarely waits; `lag` is learnt from the asks that did wait. Until 2026-12-17 each go's
 * programs were asked straight after their link, and the page waited for each there and then: in Firefox 162 on Intel
 * UHD, 67 such waits, 13.2 s of a 14.4 s stage (the laptop's REPORT 10, issue #494; Firefox links in its parent process
 * there, and asks wait for it). Then the page was free while they linked, but the load in Firefox nearly doubled (28 to
 * 54-62 s, the laptop's REPORT 11): one slow link (1.5 to 4.3 s) taught a `lag` of up to 1.5 s, which shrank by only 15%
 * an ask, and while all `max` sat out waiting for their guess to come due the graphics side, long done with them, had
 * nothing to link (modelled in test/compileQueue.test.ts: 17 s of linking took 27 s). So now (`full`, SerialPace) `lag`
 * is capped at 250 ms, and when all `max` are out and more wait, the oldest is asked anyway once it has been out as long
 * as all `max` should take. `?serialpace=learnt|now` and `?serialpeak=N` bring back the others, to time them. `settled`
 * says when none is left waiting or unasked, for what must not be drawn until then.
 *
 * Only until `stop` (the end of the load's warm-up): in play nothing is held back.
 *
 * Tested without a browser in test/compileQueue.test.ts.
 */
import { switches } from '../urlParams';

/** The WebGL calls this stands in front of. */
export interface CompileGL {
  getExtension(name: string): unknown;
  compileShader(shader: WebGLShader): void;
  attachShader(program: WebGLProgram, shader: WebGLShader): void;
  linkProgram(program: WebGLProgram): void;
  getProgramParameter(program: WebGLProgram, pname: number): unknown;
  flush?(): void;
}

export interface CompileQueue {
  /** whether anything is held back at all (the browser compiles in parallel, or `serial` was asked; and not stopped) */
  readonly on: boolean;
  /** whether the browser compiles in parallel (KHR_parallel_shader_compile) */
  readonly parallel: boolean;
  /** without it, when each is asked (SerialPace) and the most out at once */
  readonly pace: SerialPace;
  readonly max: number;
  /** Resolves once nothing waits its turn (at once if nothing does). */
  settled(): Promise<void>;
  /** programs waiting for their turn, and programs let through and not yet finished */
  readonly waiting: number;
  readonly inFlight: number;
  /** the most let through and unfinished at once, and how many were let through early (used before their turn) */
  readonly peak: number;
  readonly early: number;
  /** Let the next few through if there is room (done by the timer while any wait). */
  pump(): void;
  /** Everything through at once, and nothing held back from now on. */
  stop(): void;
  /**
   * The context was lost: every program held or at work belongs to it and is forgotten. Without this, those at work
   * never answered "finished" again (WebGL answers null for a lost context's programs), stayed at work for good, filled
   * every place, and each program made after the context came back was held until its first draw, then compiled there
   * and then, never aside (Ed's iPhone, 2026-12-21: 196 programs, a 25.8 s first frame and 18.7 s of shaders).
   */
  lost(): void;
}

/** Programs at work at once: enough to keep the browser's compile threads busy, few enough that one drawn early waits behind little. */
export const COMPILE_BATCH = 8;
/** Programs let through in one go (one task, then the calls are flushed and the next go waits for the timer). */
export const COMPILE_PER_TICK = 2;
/** With `serial`: the first guess at a program's link (ms), the bounds on what is learnt, and an ask's own round trip (ms). */
export const SERIAL_LAG = { startMs: 60, minMs: 2, maxMs: 1500, askMs: 3 };
/**
 * With `serial`, when each program let through is asked its link status:
 * - `full` (the game's default until 2026-12-20, `?serialpace=full`; this function's default still): the oldest is asked once it is due (`lag`, learnt as in `learnt` but capped at `fullMaxMs`), or
 *   at once when `max` are out and more wait their turn, so the graphics side always has the next ones to link and never
 *   runs dry while the page waits for a guess to come due;
 * - `learnt` (2026-12-17, #527, `?serialpace=learnt`): only once due, `lag` up to 1.5 s;
 * - `now` (before #527, and the game's default again since 2026-12-20: Ed, question 713, the laptop's REPORT 16, 0.9 s
 *   shorter loads in Firefox): each go's programs straight after their link, so the page waits for them there; a heavy
 *   program goes alone (HEAVY_SOURCE).
 */
export type SerialPace = 'full' | 'learnt' | 'now';
/** with `full`: the most `lag` may grow to (ms) */
export const FULL_MAX_LAG_MS = 250;

const COMPLETION_STATUS_KHR = 0x91b1;
const LINK_STATUS = 0x8b82;

/** Calls taking a program first that need it linked (or at least its work started): they let it through. */
const PROGRAM_CALLS = [
  'useProgram', 'getProgramInfoLog', 'getUniformLocation', 'getActiveUniform', 'getActiveAttrib', 'getAttribLocation', 'getUniformBlockIndex',
  'getActiveUniformBlockParameter', 'getActiveUniformBlockName', 'getActiveUniforms', 'getUniformIndices', 'uniformBlockBinding', 'validateProgram',
  'deleteProgram', 'getFragDataLocation', 'getTransformFeedbackVarying', 'getUniform', 'detachShader',
] as const;
/** Calls taking a shader first that need it compiled, or that would spoil a compile still held back. */
const SHADER_CALLS = ['getShaderParameter', 'getShaderInfoLog', 'deleteShader', 'shaderSource'] as const;

interface Held {
  program: WebGLProgram;
  shaders: WebGLShader[];
  /** its shaders' source is long (HEAVY_SOURCE): a lit program, whose link alone holds Firefox's graphics process 1 s and more */
  heavy: boolean;
}

/**
 * Characters of source (vertex and fragment together) from which a program is heavy. The game's programs fall in two
 * groups: the lit ones (MeshStandard with the city's point lights) of 100,000 to 142,000 characters, and the rest under
 * 56,000 (measured 2026-12-20). On the laptop's Firefox the slowest link was 1.2 to 1.5 s, always a MeshStandard.
 */
export const HEAVY_SOURCE = 80000;

/**
 * Stand in front of `gl`'s compile and link calls. `max`: programs at work at once. `timer`: calls back soon, for the
 * next go (setTimeout in the page). `perTick`: programs let through in one go. `serial`: hold back and wait a go at a
 * time where the browser does not compile in parallel (see above).
 */
export function throttleCompiles(
  gl: CompileGL,
  max = COMPILE_BATCH,
  timerOrNone?: (fn: () => void) => void,
  perTick = COMPILE_PER_TICK,
  serial = false,
  now: () => number = () => performance.now(),
  pace: SerialPace = 'full',
  serialMax?: number,
): CompileQueue {
  const g = gl as unknown as Record<string, (...a: unknown[]) => unknown>;
  const orig = <T extends (...a: never[]) => unknown>(name: string): T => (g[name] as (...a: unknown[]) => unknown).bind(gl) as unknown as T;
  const parallel = !!gl.getExtension('KHR_parallel_shader_compile');
  if (!parallel && serialMax !== undefined) max = serialMax;
  // (a go every 4 ms where the work is done aside; where each go is waited for, a frame's length between them)
  const timer = timerOrNone ?? ((fn: () => void) => void setTimeout(fn, parallel ? 4 : 16));
  let on = (parallel || serial) && max > 0;
  const waiters: (() => void)[] = [];
  const settle = () => {
    if (!queue.length && !unasked.length) for (const w of waiters.splice(0)) w();
  };
  /** with `serial`: programs let through and not yet asked, oldest first, with when each went */
  const unasked: { program: WebGLProgram; at: number }[] = [];
  /** with `serial`: when the last one asked was found finished, and how long a link is taking (ms, learnt) */
  let doneAt = -Infinity;
  let lag = SERIAL_LAG.startMs;
  const state = { peak: 0, early: 0 };
  /** shaders whose compile is held back, programs whose link is, in the order asked */
  const uncompiled = new Set<WebGLShader>();
  const attached = new Map<WebGLProgram, WebGLShader[]>();
  const queue: Held[] = [];
  const held = new Map<WebGLProgram, Held>();
  const shaderOf = new Map<WebGLShader, Held>();
  const flying = new Set<WebGLProgram>();
  const sourceLength = new WeakMap<WebGLShader, number>();
  const compileShader = orig<(s: WebGLShader) => void>('compileShader');
  const attachShader = orig<(p: WebGLProgram, s: WebGLShader) => void>('attachShader');
  const linkProgram = orig<(p: WebGLProgram) => void>('linkProgram');
  const getProgramParameter = orig<(p: WebGLProgram, n: number) => unknown>('getProgramParameter');

  const compileNow = (s: WebGLShader) => {
    if (uncompiled.delete(s)) compileShader(s);
  };
  /** A held program's work starts: its shaders compiled, then the link. */
  const release = (h: Held, early: boolean) => {
    held.delete(h.program);
    const i = queue.indexOf(h);
    if (i >= 0) queue.splice(i, 1);
    for (const s of h.shaders) {
      compileNow(s);
      shaderOf.delete(s);
    }
    linkProgram(h.program);
    if (early) state.early++;
    else {
      flying.add(h.program);
      state.peak = Math.max(state.peak, flying.size);
      if (!parallel) unasked.push({ program: h.program, at: now() });
    }
  };
  /**
   * With `serial`: ask those that should have finished by now, oldest first. An ask that waits says the link took longer
   * than guessed (`lag` grows towards it); one that does not, that it may be shorter (`lag` shrinks a little).
   */
  const maxLag = pace === 'full' ? FULL_MAX_LAG_MS : SERIAL_LAG.maxMs;
  const askDue = () => {
    while (unasked.length) {
      const u = unasked[0];
      const from = Math.max(u.at, doneAt);
      const t0 = now();
      // (`full`, when all `max` are out and more wait: also once it has been out as long as all `max` should take, timed
      // from its own hand-over, so a slow one does not hold back asking those linked behind it, long done, while the
      // graphics side runs dry)
      const starved = pace === 'full' && unasked.length >= max && queue.length > 0 && t0 - u.at >= max * lag;
      if (pace !== 'now' && !starved && t0 - from < lag) break;
      unasked.shift();
      getProgramParameter(u.program, LINK_STATUS);
      const t1 = now();
      flying.delete(u.program);
      // (a round trip of a few ms is the asking itself, not the link)
      const waited = t1 - t0 > SERIAL_LAG.askMs;
      if (waited) lag = Math.min(maxLag, 0.6 * lag + 0.4 * (t1 - from));
      else lag = Math.max(SERIAL_LAG.minMs, lag * 0.85);
      // (finished when it answered, if it waited; if not, by when it was expected: the next is timed from there)
      doneAt = waited ? t1 : Math.min(t0, from + lag);
    }
  };
  let ticking = false;
  /** programs let through since the timer last came round */
  let spent = 0;
  /** One go: those waiting, while fewer than `max` are at work and this go has let through fewer than `perTick`. */
  /** whether the last program let through was heavy (with `now`: none goes with it in its go) */
  let lastHeavy = false;
  const go = () => {
    if (!parallel) askDue();
    if (!queue.length) {
      settle();
      if (unasked.length) tick();
      return;
    }
    if (parallel) for (const p of [...flying]) if (getProgramParameter(p, COMPLETION_STATUS_KHR)) flying.delete(p);
    let n = 0;
    // (where there is no asking whether one has finished, `flying` is those let through and not yet asked: askDue)
    while (queue.length && (flying.size < max || pace === 'now') && spent < perTick) {
      // (`now`, where each go is waited for as one: a heavy program goes alone, never two links of a second or more
      // handed to the graphics process together. With it, the laptop's Firefox curve stalled 1.9 to 2.4 s in the
      // ahead-compile against 1.4 to 1.5 s with `full`, its slowest link 1.2 to 1.5 s: REPORT 15, issue #494)
      if (!parallel && pace === 'now' && n > 0 && (lastHeavy || queue[0].heavy)) break;
      lastHeavy = queue[0].heavy;
      release(queue[0], false);
      spent++;
      n++;
    }
    if (n) gl.flush?.();
    // (`now`: those just let through waited for there and then, as before #527)
    if (!parallel && pace === 'now') askDue();
    settle();
    tick();
  };
  /** The timer comes round while any wait, or any were let through since it last did: then the next go. */
  const tick = () => {
    if (ticking || (!queue.length && !spent && !unasked.length)) return;
    ticking = true;
    timer(() => {
      ticking = false;
      spent = 0;
      go();
    });
  };
  const pump = go;
  /** A program is needed now, whatever its turn. */
  const need = (p: unknown) => {
    const h = held.get(p as WebGLProgram);
    if (h) {
      release(h, true);
      settle();
    } else {
      flying.delete(p as WebGLProgram);
      // (asked of now by its user, who waits for it: no need to ask again; the next is timed from now)
      // (a loop, not findIndex: no function made at every program switch in play)
      let i = -1;
      for (let k = 0; k < unasked.length; k++) {
        if (unasked[k].program === p) {
          i = k;
          break;
        }
      }
      if (i >= 0) {
        unasked.splice(i, 1);
        if (i === 0) doneAt = now();
        settle();
      }
    }
  };
  const needShader = (s: unknown) => {
    const h = shaderOf.get(s as WebGLShader);
    if (h) release(h, true);
    else compileNow(s as WebGLShader);
  };

  g.compileShader = (s) => {
    if (!on) return compileShader(s as WebGLShader);
    uncompiled.add(s as WebGLShader);
  };
  g.attachShader = (p, s) => {
    if (on) {
      const list = attached.get(p as WebGLProgram) ?? [];
      list.push(s as WebGLShader);
      attached.set(p as WebGLProgram, list);
    }
    return attachShader(p as WebGLProgram, s as WebGLShader);
  };
  g.linkProgram = (p) => {
    const all = attached.get(p as WebGLProgram) ?? [];
    const heavy = all.reduce<number>((n, s) => n + (sourceLength.get(s) ?? 0), 0) >= HEAVY_SOURCE;
    const shaders = all.filter((s) => uncompiled.has(s));
    attached.delete(p as WebGLProgram);
    if (!on) {
      for (const s of shaders) compileNow(s);
      return linkProgram(p as WebGLProgram);
    }
    need(p); // (linked a second time: the first goes through first)
    const h = { program: p as WebGLProgram, shaders, heavy };
    held.set(h.program, h);
    for (const s of shaders) shaderOf.set(s, h);
    queue.push(h);
    pump();
  };
  g.getProgramParameter = (p, pname) => {
    if (pname === COMPLETION_STATUS_KHR) {
      if (held.has(p as WebGLProgram)) return false;
      const done = getProgramParameter(p as WebGLProgram, pname);
      if (done) flying.delete(p as WebGLProgram);
      return done;
    }
    need(p);
    return getProgramParameter(p as WebGLProgram, pname as number);
  };
  for (const name of PROGRAM_CALLS) {
    const real = g[name];
    if (typeof real !== 'function') continue;
    // (useProgram, hundreds of times a frame, with no array of its arguments made each time: question 706)
    if (name === 'useProgram') {
      const use = real as (p: WebGLProgram | null) => void;
      g.useProgram = (p: unknown) => {
        if (p) need(p);
        return use.call(gl, p as WebGLProgram | null);
      };
      continue;
    }
    g[name] = (...a) => {
      if (a[0]) need(a[0]);
      return real.apply(gl, a);
    };
  }
  for (const name of SHADER_CALLS) {
    const real = g[name];
    if (typeof real !== 'function') continue;
    // (each shader's length of source, for telling a heavy program: HEAVY_SOURCE)
    if (name === 'shaderSource') {
      g.shaderSource = (sh, source) => {
        if (sh) {
          needShader(sh);
          if (typeof source === 'string') sourceLength.set(sh as WebGLShader, source.length);
        }
        return real.call(gl, sh, source);
      };
      continue;
    }
    g[name] = (...a) => {
      if (a[0]) needShader(a[0]);
      return real.apply(gl, a);
    };
  }

  return {
    get on() {
      return on;
    },
    parallel,
    pace,
    max,
    settled() {
      return queue.length || unasked.length ? new Promise<void>((resolve) => waiters.push(resolve)) : Promise.resolve();
    },
    get waiting() {
      return queue.length;
    },
    get inFlight() {
      return flying.size;
    },
    get peak() {
      return state.peak;
    },
    get early() {
      return state.early;
    },
    pump,
    lost() {
      queue.length = 0;
      held.clear();
      shaderOf.clear();
      uncompiled.clear();
      attached.clear();
      flying.clear();
      unasked.length = 0;
      settle();
    },
    stop() {
      on = false;
      while (queue.length) release(queue[0], false);
      for (const s of [...uncompiled]) compileNow(s);
      flying.clear();
      unasked.length = 0;
      attached.clear();
      settle();
    },
  };
}

/**
 * Whether three.js checks each shader program at its first use (View's constructor): with ?perf or ?shadercheck, or in
 * development; ?noshadercheck leaves it off even then (to time a load with ?perf as players have it).
 */
export function shaderChecksWanted(search: string, dev: boolean): boolean {
  // (names in any case: ruling 694; `?PERF` turned the overlay on but not these checks, issue #538, finding 9)
  const p = switches(search);
  if (p.has('noshadercheck')) return false;
  return dev || p.has('perf') || p.has('shadercheck');
}
