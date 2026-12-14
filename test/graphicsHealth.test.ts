import { beforeEach, describe, expect, it } from 'vitest';
import { clearGraphicsNotes, graphicsNotes, guardedEnvironment, looksSoftware, noteGraphics, rendererLabel, type ShaderErrorHost } from '../src/render/graphicsHealth';

/** A renderer whose programs fail to link when told to: it calls `debug.onShaderError` as three.js does, or logs as three does without one. */
function stubRenderer() {
  const logged: string[] = [];
  const renderer: ShaderErrorHost & { link(ok: boolean): void } = {
    debug: { onShaderError: null },
    link(ok) {
      if (ok) return;
      const report = this.debug.onShaderError as (() => void) | null;
      if (typeof report === 'function') report();
      else logged.push('THREE.WebGLProgram: Shader Error 0 - VALIDATE_STATUS false');
    },
  };
  return { renderer, logged };
}

describe('the environment map built under guard', () => {
  beforeEach(() => clearGraphicsNotes());

  it('is given back when every program linked, with no note', () => {
    const { renderer, logged } = stubRenderer();
    const env = guardedEnvironment(renderer, 'env map failed: fallback', () => (renderer.link(true), 'map'), () => expect.unreachable());
    expect(env).toBe('map');
    expect(graphicsNotes()).toEqual([]);
    expect(logged).toEqual([]);
  });

  it('is thrown away when one of its programs fails to link: no reflections, one note, nothing logged', () => {
    const { renderer, logged } = stubRenderer();
    const discarded: string[] = [];
    const make = () => (renderer.link(true), renderer.link(false), renderer.link(false), 'broken map');
    expect(guardedEnvironment(renderer, 'env map failed: fallback', make, (m) => discarded.push(m))).toBeNull();
    expect(guardedEnvironment(renderer, 'env map failed: fallback', make, (m) => discarded.push(m))).toBeNull();
    expect(discarded).toEqual(['broken map', 'broken map']);
    expect(graphicsNotes()).toEqual(['env map failed: fallback']);
    expect(logged).toEqual([]);
  });

  it('leaves any other failing program to be reported as before', () => {
    const { renderer, logged } = stubRenderer();
    guardedEnvironment(renderer, 'env map failed: fallback', () => (renderer.link(false), 'map'), () => {});
    expect(renderer.debug.onShaderError).toBeNull();
    renderer.link(false);
    expect(logged).toHaveLength(1);
  });

  it('puts the renderer\'s own handler back, even when the build throws', () => {
    const { renderer } = stubRenderer();
    const own = () => {};
    renderer.debug.onShaderError = own;
    expect(() => guardedEnvironment(renderer, 'n', () => { throw new Error('no float targets'); }, () => {})).toThrow('no float targets');
    expect(renderer.debug.onShaderError).toBe(own);
    expect(graphicsNotes()).toEqual([]);
  });

  it('keeps each note once', () => {
    noteGraphics('context lost');
    noteGraphics('context lost');
    expect(graphicsNotes()).toEqual(['context lost']);
  });
});

describe('the renderer named', () => {
  it('tells software from hardware', () => {
    for (const name of [
      'Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver',
      'Mesa, llvmpipe (LLVM 15.0.7, 256 bits), OpenGL 4.5',
      'Microsoft, Microsoft Basic Render Driver ',
      'Google SwiftShader',
    ]) expect(looksSoftware(name), name).toBe(true);
    for (const name of ['Intel, Intel(R) UHD Graphics 620 ', 'NVIDIA, NVIDIA GeForce RTX 3070 ', 'Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version', 'Apple GPU', 'AMD, AMD Radeon RX 6800 XT '])
      expect(looksSoftware(name), name).toBe(false);
  });

  it('labels it for the debug text', () => {
    expect(rendererLabel('NVIDIA, NVIDIA GeForce RTX 3070')).toBe('NVIDIA, NVIDIA GeForce RTX 3070 (hardware)');
    expect(rendererLabel('Google SwiftShader')).toBe('Google SwiftShader (software)');
    expect(rendererLabel('?')).toBe('renderer ?');
  });
});
