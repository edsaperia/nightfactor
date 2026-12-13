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
  const scene: GroveScene = { dist: 0, here: 1, plantings: [tree], toX: () => 0, lane: 4, hazard: new Color(), threats: new Set() };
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
