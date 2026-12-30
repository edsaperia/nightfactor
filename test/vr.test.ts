/** The game in a headset (src/vr/, docs/VR.md; Ed, 2026-12-30). */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { applyGlitch, glitch } from '../src/render/glitch';
import { meaning, Presses, type Pad } from '../src/vr/input';
import { phone } from '../src/vr/there';
import { Pace, swungBehind } from '../src/vr/vr';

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
  const WANT = 1000 / 72;
  /** a ride of `n` frames, each taking `ms` of the scale it is drawn at */
  const run = (ms: (scale: number, i: number) => number, work = 0) => { const p = new Pace(1, 0.5); for (let i = 0; i < 3000; i++) p.step(ms(p.scale, i), WANT, work); return p; };
  it('for frames that keep coming late because of it, and no smaller than it need be', () => {
    expect(run(() => 13.9).scale).toBe(1);
    const p = run((s) => (24 * s * s < WANT ? WANT : 24 * s * s));
    expect(p.scale).toBeLessThan(0.95);
    expect(p.scale).toBeGreaterThan(0.6);
    expect(run((s) => 90 * s * s).scale).toBe(0.5);
    // (a headset shows a frame or waits a whole one: a step that gains nothing to be seen is not the last)
    expect(run((s) => Math.ceil((26 * s * s) / WANT) * WANT).scale).toBeCloseTo(0.67, 2);
  });
  it('not for a hitch or a pause', () => {
    expect(run((_, i) => (i % 50 ? 13.9 : 60)).scale).toBe(1);
    expect(run((_, i) => (i % 100 ? 13.9 : 900)).scale).toBe(1);
  });
  it('goes back to the sharp one, and stays, where a smaller one is no quicker', () => {
    const p = run(() => 27.8);
    expect([p.scale, p.settled]).toEqual([1, true]);
    expect(run(() => 27.8, 20).scale).toBe(1);
  });
});

it('the view swings round behind the riders to look along their road: they and it are straight ahead', () => {
  for (const turn of [0, 0.3, -0.25]) {
    const riders = { x: 2, z: 0.5 }, eye = { x: 2, z: 9 };
    swungBehind(eye, riders.z, turn);
    expect(Math.hypot(eye.x - riders.x, eye.z - riders.z)).toBeCloseTo(8.5, 6);
    for (const on of [0, 60]) expect(Math.atan2(riders.x + Math.sin(turn) * on - eye.x, eye.z - (riders.z - Math.cos(turn) * on))).toBeCloseTo(turn, 6);
  }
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
