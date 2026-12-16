/**
 * The estimate of graphics memory (src/render/gpuMemory.ts) knows which buffer, texture or renderbuffer a call is about
 * from the bindings it has seen, and does not ask the context (getParameter can make the page wait for the graphics process).
 */
import { describe, expect, it } from 'vitest';
import { watchGpuMemory } from '../src/render/gpuMemory';

type Call = (...a: unknown[]) => unknown;

function fakeGL() {
  const asked: number[] = [];
  const names = [
    'bindBuffer', 'bufferData', 'deleteBuffer', 'bindVertexArray', 'deleteVertexArray', 'activeTexture', 'bindTexture', 'texImage2D',
    'compressedTexImage2D', 'generateMipmap', 'deleteTexture', 'texStorage2D', 'texStorage3D', 'texImage3D', 'bindRenderbuffer',
    'renderbufferStorage', 'renderbufferStorageMultisample', 'deleteRenderbuffer',
  ];
  const gl: Record<string, Call> & { asked: number[] } = Object.assign(Object.fromEntries(names.map((n) => [n, (() => undefined) as Call])), { asked }) as never;
  gl.getParameter = (p) => (asked.push(p as number), null);
  return gl;
}

const ARRAY = 0x8892, ELEMENT = 0x8893, TEX = 0x0de1, RGBA8 = 0x8058, RB = 0x8d41;

describe('the graphics memory estimate', () => {
  it('counts buffers by what was bound, the index buffer by the vertex array bound, and asks nothing', () => {
    const gl = fakeGL();
    const m = watchGpuMemory(gl as never);
    const a = {}, b = {}, i1 = {}, i2 = {}, v1 = {}, v2 = {};
    gl.bindBuffer(ARRAY, a);
    gl.bufferData(ARRAY, new Float32Array(100), 0);
    gl.bindBuffer(ARRAY, b);
    gl.bufferData(ARRAY, 1000, 0);
    expect(m.buffers).toBe(1400);
    // each vertex array object has its own index buffer bound
    gl.bindVertexArray(v1);
    gl.bindBuffer(ELEMENT, i1);
    gl.bindVertexArray(v2);
    gl.bindBuffer(ELEMENT, i2);
    gl.bufferData(ELEMENT, 30, 0);
    gl.bindVertexArray(v1);
    gl.bufferData(ELEMENT, 50, 0);
    expect(m.buffers).toBe(1480);
    // filled again: the new size in place of the old; deleted: taken off
    gl.bufferData(ELEMENT, 20, 0);
    expect(m.buffers).toBe(1450);
    gl.deleteBuffer(i1);
    gl.deleteBuffer(b);
    expect(m.buffers).toBe(430);
    expect(gl.asked).toEqual([]);
  });

  it('counts textures by the unit and kind bound, and render targets by the renderbuffer bound', () => {
    const gl = fakeGL();
    const m = watchGpuMemory(gl as never);
    const t1 = {}, t2 = {}, rb = {};
    gl.activeTexture(0x84c0);
    gl.bindTexture(TEX, t1);
    gl.activeTexture(0x84c1);
    gl.bindTexture(TEX, t2);
    gl.texStorage2D(TEX, 1, RGBA8, 10, 10);
    gl.activeTexture(0x84c0);
    gl.texStorage2D(TEX, 1, RGBA8, 20, 10);
    expect(m.textures).toBe(400 + 800);
    gl.deleteTexture(t2);
    expect(m.textures).toBe(800);
    gl.bindRenderbuffer(RB, rb);
    gl.renderbufferStorageMultisample(RB, 4, RGBA8, 10, 10);
    expect(m.targets).toBe(1600);
    gl.deleteRenderbuffer(rb);
    expect(m.targets).toBe(0);
    expect(gl.asked).toEqual([]);
  });

  it('asks once for a binding made before it began to watch', () => {
    const gl = fakeGL();
    const before = {};
    gl.getParameter = (p) => (gl.asked.push(p as number), p === 0x8894 ? before : null);
    const m = watchGpuMemory(gl as never);
    gl.bufferData(ARRAY, 64, 0);
    gl.bufferData(ARRAY, 32, 0);
    expect(m.buffers).toBe(32);
    expect(gl.asked).toEqual([0x8894]);
  });
});
