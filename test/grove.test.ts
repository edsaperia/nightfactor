import { expect, it, vi } from 'vitest';
import { Color } from 'three';
import { buildGroveShape, buildTree, pickTree } from '../src/render/crystalTree';
import { Grove, type GroveScene } from '../src/render/grove';
import { PALETTES } from '../src/render/palettes';
import type { RequestTree } from '../src/render/grove.worker';

const replies: (() => void)[] = [];
vi.mock('../src/render/grove.worker?worker&inline', () => ({
  default: class {
    onmessage!: (event: unknown) => void;
    terminate() {}
    postMessage({ ticket, options }: RequestTree) {
      replies.push(() => this.onmessage({ data: { ticket, shape: buildGroveShape(options), ms: 1 } }));
    }
  },
}));

it('keeps the film and all near facets in order and trims only unborn geometry', () => {
  for (const levels of [4, 5]) {
    const pick = pickTree(17, levels, 30, undefined, false);
    expect(pick.film).toBe(pickTree(17, levels, 30).film);
    const full = buildTree(pick.tree);
    const s = buildGroveShape(pick.tree);
    expect(s.farStart).toBe(full.vertices);
    expect(s.vertices - s.farStart).toBeLessThan(full.vertices);
    for (const key of ['position', 'base', 'dir', 'when', 'bary', 'facet'] as const) {
      expect(full[key].every((v, i) => v === s[key][i])).toBe(true);
    }
    expect(s.counts.at(-1)).toBe(full.vertices);
    s.counts.forEach((n, band) => {
      expect(n % 3).toBe(0);
      expect(full.when.subarray(n * 4).every((t, i) => i % 4 !== 0 || t >= (band + 1) / 10)).toBe(true);
    });
  }
});

it('rejects replies across resets and reuses one rootless mesh and its six buffers', () => {
  const gl = {
    createBuffer: vi.fn(() => ({})), bindBuffer: vi.fn(), bufferData: vi.fn(), bufferSubData: vi.fn(),
    isBuffer: () => true, deleteBuffer: vi.fn(),
  };
  const g = new Grove(PALETTES[0], gl as unknown as WebGLRenderingContext);
  const tree = { id: 1, p: 0, d: 620, x: 0 };
  const scene: GroveScene = { dist: 0, here: 1, plantings: [tree], toX: () => 0, lane: 4, hazard: new Color(), threats: new Set(), starfield: false };
  const step = () => g.update(scene, 1 / 60);
  step();
  g.clear();
  step();
  replies.shift()!();
  expect(g.planted).toBe(0);
  replies.shift()!();
  step();
  const mesh = g.group.children.find(m => m.visible)!;
  expect(mesh.children).toHaveLength(0);
  scene.plantings = [];
  step();
  scene.plantings = [{ ...tree, id: 2 }];
  step();
  replies.shift()!();
  step();
  expect(g.group.children.find(m => m.visible)).toBe(mesh);
  expect(gl.createBuffer).toHaveBeenCalledTimes(6);
  expect(gl.bufferSubData).toHaveBeenCalledTimes(12);
  g.clear();
  expect(gl.deleteBuffer).toHaveBeenCalledTimes(6);
});

it('turns to the starfield glass in a flash at the transition, and blooms a lit tree (Ed, 2026-12-13)', () => {
  const gl = {
    createBuffer: vi.fn(() => ({})), bindBuffer: vi.fn(), bufferData: vi.fn(), bufferSubData: vi.fn(),
    isBuffer: () => true, deleteBuffer: vi.fn(),
  };
  const g = new Grove(PALETTES[0], gl as unknown as WebGLRenderingContext);
  const tree = { id: 1, p: 0.9, d: 300, x: 0, poles: [1], lanes: 1 };
  const scene: GroveScene = { dist: 0, here: 1, plantings: [tree], toX: () => 0, lane: 4, hazard: new Color(1, 0, 0), threats: new Set([1]), starfield: false };
  const u = g.material.uniforms;
  const step = (n = 1) => { for (let i = 0; i < n; i++) g.update(scene, 1 / 60); };
  step();
  while (replies.length) replies.shift()!();
  step(30);
  // the mountains' glass, and a lit tree blooming
  expect(u.uThrough.value).toBeCloseTo(0.15);
  expect(u.uHazardBloom.value).toBeGreaterThan(1);
  const mesh = g.group.children.find((m) => m.visible)!;
  expect(mesh).toBeTruthy();
  // crossing: the flash, the glass turning in it, done well under a second
  scene.starfield = true;
  step(4);
  const tr = (g as unknown as { shown: Map<number, { flash: number }> }).shown.get(1)!;
  expect(tr.flash).toBeGreaterThan(1);
  step(10);
  expect(u.uThrough.value).toBeCloseTo(1.6);
  step(40);
  expect(tr.flash).toBe(0);
  expect(u.uThrough.value).toBeCloseTo(1.6);
  // entering hyperspace already past it: the starfield's glass, no flash
  const g2 = new Grove(PALETTES[0], gl as unknown as WebGLRenderingContext);
  g2.update({ ...scene, plantings: [] }, 1 / 60);
  expect(g2.material.uniforms.uThrough.value).toBeCloseTo(1.6);
  g.clear();
  g2.clear();
});

it('has every tree on buffers of the new graphics, once the old were lost and it was cleared (view.ts)', () => {
  // (as WebGL has it: a buffer made before the loss is no buffer after it, and what is sent to it goes nowhere)
  let context = 0;
  const bound: number[] = [];
  const gl = {
    ARRAY_BUFFER: 1, createBuffer: () => ({ context }), bindBuffer: (_: number, b: { context: number } | null) => { if (b) bound.push(b.context); }, bufferData: vi.fn(), bufferSubData: vi.fn(),
    isBuffer: (b: { context: number }) => b.context === context, deleteBuffer: vi.fn(),
  };
  const g = new Grove(PALETTES[0], gl as unknown as WebGLRenderingContext);
  const trees = [1, 2, 3].map((id) => ({ id, p: 0, d: 300 + id * 40, x: 0 }));
  const scene: GroveScene = { dist: 0, here: 1, plantings: trees, toX: () => 0, lane: 4, hazard: new Color(), threats: new Set(), starfield: false };
  const ride = () => { g.update(scene, 1 / 60); while (replies.length) replies.shift()!(); g.update(scene, 1 / 60); };
  ride();
  // (one gone by, kept to be used again)
  scene.plantings = trees.slice(1);
  ride();
  expect(g.planted).toBe(2);
  context++;
  g.clear();
  bound.length = 0;
  scene.plantings = [...trees.slice(1), { id: 4, p: 0, d: 500, x: 0 }];
  ride();
  expect(g.planted).toBe(3);
  expect(bound.length).toBeGreaterThan(0);
  expect(new Set(bound)).toEqual(new Set([1]));
});
