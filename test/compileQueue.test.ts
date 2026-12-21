/**
 * Shader programs compiled a few at a time behind the loading screen (src/render/compileQueue.ts), against a stand-in
 * for WebGL that records what really reaches it.
 */
import { describe, expect, it } from 'vitest';
import { shaderChecksWanted, throttleCompiles } from '../src/render/compileQueue';

const DONE = 0x91b1;
const LINK = 0x8b82;

function fakeGL(parallel = true) {
  const calls: string[] = [];
  const finished = new Set<object>();
  const gl = {
    calls,
    finished,
    getExtension: (n: string) => (parallel && n === 'KHR_parallel_shader_compile' ? {} : null),
    compileShader: (s: { id: string }) => void calls.push(`compile ${s.id}`),
    attachShader: (p: { id: string }, s: { id: string }) => void calls.push(`attach ${p.id} ${s.id}`),
    linkProgram: (p: { id: string }) => void calls.push(`link ${p.id}`),
    getProgramParameter: (p: { id: string }, n: number) => (n === DONE ? finished.has(p) : (calls.push(`ask ${p.id}`), true)),
    useProgram: (p: { id: string }) => void calls.push(`use ${p.id}`),
    getShaderParameter: (s: { id: string }) => (calls.push(`ask ${s.id}`), true),
    deleteShader: (s: { id: string }) => void calls.push(`delete ${s.id}`),
    flush: () => void calls.push('flush'),
  };
  return gl;
}

/** A program made as three.js makes one: two shaders compiled, attached, then the link. */
function make(gl: ReturnType<typeof fakeGL>, id: string) {
  const p = { id }, v = { id: `${id}v` }, f = { id: `${id}f` };
  gl.compileShader(v);
  gl.compileShader(f);
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.linkProgram(p);
  return { p, v, f };
}

const started = (gl: ReturnType<typeof fakeGL>) => gl.calls.filter((c) => c.startsWith('link')).map((c) => c.slice(5));

describe('programs compiled a few at a time', () => {
  it('lets through only so many at once, each with its shaders compiled just before its link, in the order asked', () => {
    const gl = fakeGL();
    const timers: (() => void)[] = [];
    const q = throttleCompiles(gl as never, 2, (fn) => void timers.push(fn));
    const made = ['a', 'b', 'c', 'd', 'e'].map((id) => make(gl, id));
    expect(gl.calls.filter((c) => !c.startsWith('attach') && c !== 'flush')).toEqual(['compile av', 'compile af', 'link a', 'compile bv', 'compile bf', 'link b']);
    expect([q.waiting, q.inFlight]).toEqual([3, 2]);
    // a waiting program says it is not finished, and nothing reaches WebGL for it
    expect(gl.getProgramParameter(made[4].p, DONE)).toBe(false);
    expect(started(gl)).toEqual(['a', 'b']);
    // the timer's go finds none finished: nothing more goes in
    expect(timers.length).toBe(1);
    timers.shift()!();
    expect(started(gl)).toEqual(['a', 'b']);
    // one finishes: the next go lets one in
    gl.finished.add(made[0].p);
    expect(gl.getProgramParameter(made[0].p, DONE)).toBe(true);
    timers.shift()!();
    expect(started(gl)).toEqual(['a', 'b', 'c']);
    // the rest as they finish, a go at a time
    gl.finished.add(made[1].p);
    gl.finished.add(made[2].p);
    timers.shift()!();
    expect(started(gl)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(q.waiting).toBe(0);
    expect(q.peak).toBe(2);
  });

  it('lets through no more than a few in one go, each go flushed, however many there is room for', () => {
    const gl = fakeGL();
    const timers: (() => void)[] = [];
    const q = throttleCompiles(gl as never, 8, (fn) => void timers.push(fn), 2);
    for (const id of ['a', 'b', 'c', 'd', 'e']) make(gl, id);
    expect(started(gl)).toEqual(['a', 'b']);
    timers.shift()!();
    expect(started(gl)).toEqual(['a', 'b', 'c', 'd']);
    timers.shift()!();
    expect(started(gl)).toEqual(['a', 'b', 'c', 'd', 'e']);
    // (each go flushed; the first two were let through as they were asked for, a flush each)
    expect(gl.calls.filter((c) => c === 'flush').length).toBe(4);
    expect(q.peak).toBe(5);
  });

  it('lets a waiting program through at once when it is used, or anything else is asked of it or its shaders', () => {
    for (const touch of ['use', 'ask', 'shader', 'delete'] as const) {
      const gl = fakeGL();
      const q = throttleCompiles(gl as never, 1, () => undefined);
      make(gl, 'a');
      const b = make(gl, 'b');
      const c = make(gl, 'c');
      expect(started(gl)).toEqual(['a']);
      if (touch === 'use') gl.useProgram(c.p);
      if (touch === 'ask') gl.getProgramParameter(c.p, LINK);
      if (touch === 'shader') gl.getShaderParameter(c.f);
      if (touch === 'delete') gl.deleteShader(c.v);
      // c's compiles and link come before the call that needed them; b still waits its turn
      const tail = gl.calls.filter((x) => !x.startsWith('attach') && x !== 'flush').slice(3);
      expect(tail.slice(0, 3)).toEqual(['compile cv', 'compile cf', 'link c']);
      expect(tail.length).toBe(4);
      expect(q.early).toBe(1);
      expect(q.waiting).toBe(1);
      expect(gl.getProgramParameter(b.p, DONE)).toBe(false);
    }
  });

  it('stop lets everything through, and nothing is held back after it', () => {
    const gl = fakeGL();
    const q = throttleCompiles(gl as never, 1, () => undefined);
    make(gl, 'a');
    make(gl, 'b');
    make(gl, 'c');
    q.stop();
    expect(started(gl)).toEqual(['a', 'b', 'c']);
    expect(q.on).toBe(false);
    gl.calls.length = 0;
    make(gl, 'd');
    expect(gl.calls).toEqual(['compile dv', 'compile df', 'attach d dv', 'attach d df', 'link d']);
  });

  it('forgets a lost context\'s programs, so those made after it comes back are let through as before', () => {
    const gl = fakeGL();
    const timers: (() => void)[] = [];
    const q = throttleCompiles(gl as never, 2, (fn) => void timers.push(fn));
    for (const id of ['a', 'b', 'c', 'd']) make(gl, id);
    expect([q.waiting, q.inFlight]).toEqual([2, 2]);
    // lost: a and b never answer "finished" again (null), c and d are never let through
    q.lost();
    expect([q.waiting, q.inFlight]).toEqual([0, 0]);
    // given back: three.js makes them again, and they go through two at a time as ever, not held until their first use
    const again = ['e', 'f', 'g'].map((id) => make(gl, id));
    for (let i = 0; i < 5 && timers.length; i++) timers.shift()!();
    expect(started(gl)).toEqual(['a', 'b', 'e', 'f']);
    gl.finished.add(again[0].p);
    for (let i = 0; i < 5 && timers.length; i++) timers.shift()!();
    expect(started(gl)).toEqual(['a', 'b', 'e', 'f', 'g']);
  });

  it('without being told of a loss, its programs at work fill every place for good (the wedge lost() undoes)', () => {
    const gl = fakeGL();
    const timers: (() => void)[] = [];
    throttleCompiles(gl as never, 2, (fn) => void timers.push(fn));
    for (const id of ['a', 'b']) make(gl, id);
    for (const id of ['e', 'f']) make(gl, id);
    // (the timer comes round while any wait: a few rounds of it)
    for (let i = 0; i < 5 && timers.length; i++) timers.shift()!();
    expect(started(gl)).toEqual(['a', 'b']);
  });

  it('settles at a loss, so nothing waits for the lost context\'s programs', async () => {
    const gl = fakeGL();
    const q = throttleCompiles(gl as never, 1, () => undefined);
    make(gl, 'a');
    make(gl, 'b');
    const settled = q.settled();
    q.lost();
    await settled;
    expect(q.waiting).toBe(0);
  });

  it('holds nothing back where the browser does not compile in parallel, or when told to hold none', () => {
    for (const gl of [fakeGL(false), fakeGL(true)]) {
      const q = throttleCompiles(gl as never, gl.getExtension('KHR_parallel_shader_compile') ? 0 : 4, () => undefined);
      expect(q.on).toBe(false);
      make(gl, 'a');
      make(gl, 'b');
      expect(gl.calls).toEqual(['compile av', 'compile af', 'attach a av', 'attach a af', 'link a', 'compile bv', 'compile bf', 'attach b bv', 'attach b bf', 'link b']);
    }
  });
});

describe('where the browser does not compile in parallel', () => {
  it('with serial, holds back the same, never asks right after a link, and asks each once it should have finished', async () => {
    const gl = fakeGL(false);
    const timers: (() => void)[] = [];
    let clock = 0;
    const q = throttleCompiles(gl as never, 3, (fn) => void timers.push(fn), 2, true, () => clock);
    expect([q.on, q.parallel]).toEqual([true, false]);
    for (const id of ['a', 'b', 'c', 'd', 'e']) make(gl, id);
    // the first go: two let through, and nothing asked (asking is where the page would wait for them)
    expect(gl.calls.filter((c) => !c.startsWith('attach'))).toEqual(['compile av', 'compile af', 'link a', 'flush', 'compile bv', 'compile bf', 'link b', 'flush']);
    let done = false;
    void q.settled().then(() => (done = true));
    // the next go, at once: one more (no more than three handed over and not yet asked), still nothing asked
    timers.shift()!();
    expect(started(gl)).toEqual(['a', 'b', 'c']);
    expect(gl.calls.filter((c) => c.startsWith('ask'))).toEqual([]);
    // a while later: the first is asked (it should be done), which makes room for the next
    clock = 100;
    timers.shift()!();
    expect(gl.calls.filter((c) => c.startsWith('ask'))).toEqual(['ask a']);
    expect(started(gl)).toEqual(['a', 'b', 'c', 'd']);
    // the rest in later goes, each asked in turn, the oldest first
    for (let k = 0; k < 40 && timers.length; k++) {
      clock += 100;
      timers.shift()!();
    }
    expect(started(gl)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(gl.calls.filter((c) => c.startsWith('ask'))).toEqual(['ask a', 'ask b', 'ask c', 'ask d', 'ask e']);
    await Promise.resolve();
    expect(done).toBe(true);
    expect(timers.length).toBe(0);
    // and at once when nothing waits
    await q.settled();
  });

  it('with serial, an ask that waits teaches it how long a link takes, so later asks come later', () => {
    const gl = fakeGL(false);
    const timers: (() => void)[] = [];
    let clock = 0;
    // each link takes 300 ms on the graphics side: an ask waits until then
    const linked = new Map<object, number>();
    const link = gl.linkProgram;
    gl.linkProgram = (p) => {
      linked.set(p, Math.max(clock, ...linked.values()) + 300);
      link(p);
    };
    const ask = gl.getProgramParameter;
    const waits: number[] = [];
    gl.getProgramParameter = (p, n) => {
      if (n !== DONE) {
        const w = Math.max(0, (linked.get(p) ?? 0) - clock);
        waits.push(w);
        clock += w;
      }
      return ask(p, n);
    };
    const q = throttleCompiles(gl as never, 2, (fn) => void timers.push(fn), 1, true, () => clock);
    for (const id of 'abcdefgh') make(gl, id);
    for (let k = 0; k < 400 && timers.length; k++) {
      clock += 16;
      timers.shift()!();
    }
    expect(q.waiting).toBe(0);
    expect(waits.length).toBe(8);
    // the first asks wait (the guess was short); once learnt, the asks wait far less
    expect(waits[0]).toBeGreaterThan(100);
    expect(Math.max(...waits.slice(-3))).toBeLessThan(waits[0] / 2);
  });

  /**
   * A model of Firefox's load without parallel compile (the laptop's REPORT 11, issue #494): the graphics side links each
   * program in turn, in the order handed over; an ask waits until that one is linked; the page comes back every 20 ms.
   * 125 programs of 20 to 100 ms, four of 1 to 2 s and one of 4 s, all asked for at once as the warm-up does.
   */
  async function modelLoad(pace: 'full' | 'learnt' | 'now', max = 8) {
    let clock = 0;
    let lastDone = 0;
    let work = 0;
    let blocked = 0;
    const doneAt = new Map<object, number>();
    const gl = {
      getExtension: () => null,
      compileShader: () => {},
      attachShader: () => {},
      linkProgram: (p: { ms: number }) => {
        lastDone = Math.max(clock, lastDone) + p.ms;
        doneAt.set(p, lastDone);
        work += p.ms;
      },
      getProgramParameter: (p: object) => {
        const t = Math.max(clock, doneAt.get(p)!) + 1;
        blocked += t - clock;
        clock = t;
        return true;
      },
    };
    const timers: (() => void)[] = [];
    const q = throttleCompiles(gl as never, max, (fn) => void timers.push(fn), 2, true, () => clock, pace);
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const ms = Array.from({ length: 125 }, () => 20 + 80 * rnd());
    for (const i of [5, 30, 60, 90]) ms[i] = 1000 + 1000 * rnd();
    ms[45] = 4000;
    for (const m of ms) gl.linkProgram({ ms: m } as never);
    let done = false;
    void q.settled().then(() => (done = true));
    for (let k = 0; k < 100000 && !done && timers.length; k++) {
      clock += 20;
      timers.shift()!();
      await Promise.resolve();
    }
    expect(done).toBe(true);
    return { total: clock, work, blocked };
  }

  it('with serial, one slow link does not leave the graphics side idle while the asks wait for a guess (REPORT 11)', async () => {
    const full = await modelLoad('full');
    const learnt = await modelLoad('learnt');
    const now = await modelLoad('now');
    // `full` takes about as long as the linking itself; `learnt` (#527) left it idle for seconds after each slow one
    expect(full.total).toBeLessThan(full.work * 1.1);
    expect(learnt.total).toBeGreaterThan(learnt.work * 1.4);
    // and the page waits less than when each go was asked straight after its link (before #527)
    expect(now.total).toBeLessThan(now.work * 1.2);
    expect(full.blocked).toBeLessThan(now.blocked * 0.8);
  });

  it('with serial and pace now, each go is asked straight after its link; serialMax sets how many are out', () => {
    const gl = fakeGL(false);
    const timers: (() => void)[] = [];
    const q = throttleCompiles(gl as never, 8, (fn) => void timers.push(fn), 2, true, () => 0, 'now');
    for (const id of 'abc') make(gl, id);
    expect(gl.calls.filter((c) => c.startsWith('link') || c.startsWith('ask'))).toEqual(['link a', 'ask a', 'link b', 'ask b']);
    timers.shift()!();
    expect(gl.calls.filter((c) => c.startsWith('link') || c.startsWith('ask')).slice(4)).toEqual(['link c', 'ask c']);
    expect(q.pace).toBe('now');
    const one = throttleCompiles(fakeGL(false) as never, 8, () => undefined, 2, true, () => 0, 'full', 1);
    expect(one.max).toBe(1);
    // (where the browser compiles in parallel serialMax changes nothing)
    expect(throttleCompiles(fakeGL(true) as never, 8, () => undefined, 2, false, () => 0, 'full', 1).max).toBe(8);
  });

  it('with pace now, a heavy program (long source) goes alone in its go, never with another (REPORT 15)', () => {
    const gl = { ...fakeGL(false), shaderSource: (_s: unknown, _source: unknown) => undefined };
    const timers: (() => void)[] = [];
    throttleCompiles(gl as never, 8, (fn) => void timers.push(fn), 2, true, () => 0, 'now');
    const prog = (id: string, chars: number) => {
      const p = { id }, v = { id: `${id}v` }, f = { id: `${id}f` };
      gl.shaderSource(v, 'x'.repeat(chars / 2));
      gl.shaderSource(f, 'x'.repeat(chars / 2));
      gl.compileShader(v);
      gl.compileShader(f);
      gl.attachShader(p, v);
      gl.attachShader(p, f);
      gl.linkProgram(p);
    };
    for (const [id, chars] of [['a', 30000], ['b', 120000], ['c', 30000], ['d', 30000], ['e', 120000], ['f', 110000], ['g', 30000]] as const) prog(id, chars);
    while (timers.length) timers.shift()!();
    // each go between flushes: the light ones two at a time, a heavy one alone
    const goes = gl.calls.filter((c) => c.startsWith('link') || c === 'flush').join(' ').split('flush').map((x) => x.trim()).filter(Boolean);
    expect(goes).toEqual(['link a', 'link b', 'link c link d', 'link e', 'link f', 'link g']);
  });

  it('settled also comes when the last ones waiting are let through early and used, or at stop', async () => {
    const gl = fakeGL(false);
    const q = throttleCompiles(gl as never, 8, () => undefined, 1, true);
    const a = make(gl, 'a');
    const b = make(gl, 'b');
    let done = 0;
    void q.settled().then(() => done++);
    gl.useProgram(b.p);
    await Promise.resolve();
    // (a, let through in its turn, is not yet asked: settled waits for it too)
    expect(done).toBe(0);
    gl.useProgram(a.p);
    await Promise.resolve();
    expect(done).toBe(1);
    make(gl, 'c');
    void q.settled().then(() => done++);
    q.stop();
    await Promise.resolve();
    expect(done).toBe(2);
  });
});

describe('three.js shader checks', () => {
  it('are on only with ?perf or ?shadercheck, or in development, and ?noshadercheck turns them off', () => {
    expect(shaderChecksWanted('', false)).toBe(false);
    expect(shaderChecksWanted('?seed=3&perfx=1', false)).toBe(false);
    expect(shaderChecksWanted('?perf', false)).toBe(true);
    expect(shaderChecksWanted('?seed=3&shadercheck', false)).toBe(true);
    expect(shaderChecksWanted('', true)).toBe(true);
    expect(shaderChecksWanted('?perf&noshadercheck', true)).toBe(false);
  });
});
