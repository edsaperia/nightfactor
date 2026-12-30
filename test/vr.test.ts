/** The game in a headset (src/vr/, docs/VR.md; Ed, 2026-12-30). */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { applyGlitch, glitch } from '../src/render/glitch';
import { meaning, Presses, type Pad } from '../src/vr/input';
import { phone } from '../src/vr/there';
import { Pace } from '../src/vr/vr';

const pad = (n: number, down: number[] = [], axes = [0, 0, 0, 0], mapping = 'xr-standard'): Pad => ({ mapping, axes, buttons: Array.from({ length: n }, (_, i) => ({ pressed: down.includes(i) })) });

describe('the four ways', () => {
  it('come from either stick, once a flick, whichever hand', () => {
    const p = new Presses(), look = (axes: number[], hand = 'right') => p.step([{ hand, pad: pad(6, [], [0, 0, ...axes]) }]).ways;
    expect(look([0, 0])).toEqual([]);
    expect(look([0.9, 0.2])).toEqual(['right']);
    expect(look([1, 0])).toEqual([]);
    expect(look([0.5, 0])).toEqual([]);
    expect(look([0.1, 0])).toEqual([]);
    expect(look([0.1, -0.9])).toEqual(['up']);
    expect(look([0, 0])).toEqual([]);
    expect(look([-0.2, 0.8])).toEqual(['down']);
    look([0, 0], 'left');
    expect(look([-0.9, 0], 'left')).toEqual(['left']);
  });
  it('come from the buttons as they are laid out, each once a press, and the last is named', () => {
    const p = new Presses(), press = (hand: string, n: number, i: number) => { p.step([{ hand, pad: pad(n) }]); const got = p.step([{ hand, pad: pad(n, [i]) }]); expect(p.step([{ hand, pad: pad(n, [i]) }]).ways).toEqual([]); return got; };
    // (two buttons a hand, as a Quest's; four, as A, B, X, Y and a D-pad)
    expect([4, 5].map((i) => press('right', 6, i).ways[0])).toEqual(['down', 'up']);
    expect([4, 5, 6, 7].map((i) => press('right', 8, i).ways[0])).toEqual(['down', 'right', 'left', 'up']);
    expect([4, 5, 6, 7].map((i) => press('left', 8, i).ways[0])).toEqual(['up', 'down', 'left', 'right']);
    expect(p.last).toBe('left 7');
    expect(press('left', 8, 0)).toEqual({ ways: [], pause: true });
    const std = pad(17, [], [0, 0, 0, 0], 'standard');
    expect([0, 1, 2, 3, 12, 13, 14, 15].map((i) => meaning('', std, i))).toEqual(['down', 'right', 'left', 'up', 'up', 'down', 'left', 'right']);
  });
  it('does nothing for what is held already as it is first seen', () => {
    expect(new Presses().step([{ hand: 'right', pad: pad(8, [4], [0, 0, 1, 0]) }])).toEqual({ ways: [], pause: false });
  });
});

describe('a smaller picture', () => {
  it('for frames that keep coming late, not for a hitch or a pause', () => {
    const run = (ms: (i: number) => number) => { const p = new Pace(); let n = 0; for (let i = 0; i < 600; i++) if (p.step(ms(i), 1000 / 72)) n++; return n; };
    expect(run(() => 13.9)).toBe(0);
    expect(run((i) => (i % 50 ? 13.9 : 60))).toBe(0);
    expect(run((i) => (i % 100 ? 13.9 : 900))).toBe(0);
    expect(run(() => 27.8)).toBeGreaterThan(2);
    expect(run((i) => (i % 2 ? 13.9 : 27.8))).toBeGreaterThan(2);
  });
});

it('a phone with a cardboard box is no headset; a headset is', () => {
  expect(phone('Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/157.0 Mobile Safari/537.36')).toBe(true);
  expect(phone('Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/537.36 Chrome/157.0 Safari/537.36')).toBe(false);
  expect(phone('Mozilla/5.0 (Linux; Android 14; Quest 3) AppleWebKit/537.36 OculusBrowser/40.0 Chrome/140.0 Mobile VR Safari/537.36')).toBe(false);
});

describe('the glitch behind', () => {
  const made = () => ({ vertexShader: 'void main() {\n vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);\n gl_Position = projectionMatrix * mvPosition;\n}', fragmentShader: 'void main() {\n gl_FragColor = vec4(1.0);\n#include <colorspace_fragment>\n}', uniforms: {} as Record<string, unknown> });
  it('is in no shader where there is no headset', () => {
    const s = made(), was = JSON.stringify(s);
    applyGlitch(s, { value: new THREE.Matrix4() });
    expect(JSON.stringify(s)).toBe(was);
  });
  it('is in each once where there is', () => {
    glitch.on = true;
    try {
      const s = made(), cam = { value: new THREE.Matrix4() };
      applyGlitch(s, cam); applyGlitch(s, cam);
      expect(s.vertexShader.match(/varying vec4 vGl/g)).toHaveLength(1);
      expect(s.fragmentShader.match(/discard/g)).toHaveLength(1);
      expect(Object.keys(s.uniforms).sort()).toEqual(['uGlAt', 'uGlCam', 'uGlMuch']);
    } finally { glitch.on = false; }
  });
});
