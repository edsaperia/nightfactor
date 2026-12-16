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
 * Only where the browser compiles in parallel (elsewhere compileAsync does not wait, and nor does this), and only
 * until `stop` (the end of the load's warm-up): in play nothing is held back.
 *
 * Tested without a browser in test/compileQueue.test.ts.
 */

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
  /** whether anything is held back at all (the browser compiles in parallel, and it has not been stopped) */
  readonly on: boolean;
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
}

/** Programs at work at once: enough to keep the browser's compile threads busy, few enough that one drawn early waits behind little. */
export const COMPILE_BATCH = 8;
/** Programs let through in one go (one task, then the calls are flushed and the next go waits for the timer). */
export const COMPILE_PER_TICK = 2;

const COMPLETION_STATUS_KHR = 0x91b1;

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
}

/**
 * Stand in front of `gl`'s compile and link calls. `max`: programs at work at once. `timer`: calls back soon, for the
 * next go (setTimeout in the page). `perTick`: programs let through in one go.
 */
export function throttleCompiles(
  gl: CompileGL,
  max = COMPILE_BATCH,
  timer: (fn: () => void) => void = (fn) => void setTimeout(fn, 4),
  perTick = COMPILE_PER_TICK,
): CompileQueue {
  const g = gl as unknown as Record<string, (...a: unknown[]) => unknown>;
  const orig = <T extends (...a: never[]) => unknown>(name: string): T => (g[name] as (...a: unknown[]) => unknown).bind(gl) as unknown as T;
  let on = !!gl.getExtension('KHR_parallel_shader_compile') && max > 0;
  const state = { peak: 0, early: 0 };
  /** shaders whose compile is held back, programs whose link is, in the order asked */
  const uncompiled = new Set<WebGLShader>();
  const attached = new Map<WebGLProgram, WebGLShader[]>();
  const queue: Held[] = [];
  const held = new Map<WebGLProgram, Held>();
  const shaderOf = new Map<WebGLShader, Held>();
  const flying = new Set<WebGLProgram>();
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
    }
  };
  let ticking = false;
  /** programs let through since the timer last came round */
  let spent = 0;
  /** One go: those waiting, while fewer than `max` are at work and this go has let through fewer than `perTick`. */
  const go = () => {
    if (!queue.length) return;
    for (const p of [...flying]) if (getProgramParameter(p, COMPLETION_STATUS_KHR)) flying.delete(p);
    let n = 0;
    while (queue.length && flying.size < max && spent < perTick) {
      release(queue[0], false);
      spent++;
      n++;
    }
    if (n) gl.flush?.();
    tick();
  };
  /** The timer comes round while any wait, or any were let through since it last did: then the next go. */
  const tick = () => {
    if (ticking || (!queue.length && !spent)) return;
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
    if (h) release(h, true);
    else flying.delete(p as WebGLProgram);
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
    const shaders = (attached.get(p as WebGLProgram) ?? []).filter((s) => uncompiled.has(s));
    attached.delete(p as WebGLProgram);
    if (!on) {
      for (const s of shaders) compileNow(s);
      return linkProgram(p as WebGLProgram);
    }
    need(p); // (linked a second time: the first goes through first)
    const h = { program: p as WebGLProgram, shaders };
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
    g[name] = (...a) => {
      if (a[0]) need(a[0]);
      return real.apply(gl, a);
    };
  }
  for (const name of SHADER_CALLS) {
    const real = g[name];
    if (typeof real !== 'function') continue;
    g[name] = (...a) => {
      if (a[0]) needShader(a[0]);
      return real.apply(gl, a);
    };
  }

  return {
    get on() {
      return on;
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
    stop() {
      on = false;
      while (queue.length) release(queue[0], false);
      for (const s of [...uncompiled]) compileNow(s);
      flying.clear();
      attached.clear();
    },
  };
}
