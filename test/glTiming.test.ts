/** How long a frame spent inside WebGL calls, with the perf overlay on (src/glTiming.ts). */
import { describe, expect, it } from 'vitest';
import { glLine, timeGlCalls } from '../src/glTiming';

describe('the time a frame spends inside WebGL calls', () => {
  it('sums each call by name, and names the slowest in a line', () => {
    let now = 0;
    const proto = { bufferData: () => void (now += 40), getParameter: () => ((now += 4), 7), drawElements: () => void (now += 0.01) };
    const gl = Object.create(proto) as typeof proto;
    const t = timeGlCalls(gl, () => now);
    gl.bufferData();
    gl.bufferData();
    expect(gl.getParameter()).toBe(7);
    for (let i = 0; i < 300; i++) gl.drawElements();
    expect(t.line()).toBe('gl 87ms: bufferData 80ms ×2, getParameter 4ms ×1, drawElements 3ms ×300');
    t.reset();
    expect(t.line()).toBe('');
  });

  it('says nothing where the calls took under 2 ms in all, and gives the calls back as they were', () => {
    let now = 0;
    const proto = { draw: () => void (now += 0.5) };
    const gl = Object.create(proto) as typeof proto & { own?: () => number };
    const own = () => 1;
    gl.own = own;
    const t = timeGlCalls(gl, () => now);
    gl.draw();
    expect(t.line()).toBe('');
    t.stop();
    expect(Object.prototype.hasOwnProperty.call(gl, 'draw')).toBe(false);
    expect(gl.own).toBe(own);
  });

  it('a call that throws is still counted, and still throws', () => {
    let now = 0;
    const gl = { bad: () => { now += 5; throw new Error('lost'); } };
    const t = timeGlCalls(gl, () => now);
    expect(() => gl.bad()).toThrow('lost');
    expect(t.line()).toBe('gl 5ms: bad 5ms ×1');
  });

  it('the line: the total, then up to three calls of a millisecond or more', () => {
    expect(glLine(new Map([['a', [1, 0.4]], ['b', [2, 0.9]], ['c', [1, 0.9]]]))).toBe('gl 2ms');
    expect(glLine(new Map([['a', [1, 10]], ['b', [2, 20]], ['c', [1, 5]], ['d', [1, 4]]]))).toBe('gl 39ms: b 20ms ×2, a 10ms ×1, c 5ms ×1');
  });
});
