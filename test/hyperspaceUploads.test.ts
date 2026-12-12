import { expect, it } from 'vitest';
import type { DataTexture } from 'three';
import { Hyperspace } from '../src/render/hyperspace';

it('uploads complete zeta rows after initialization and bounds the backlog while hidden', () => {
  // Exercise the streaming buffer without a WebGL context. Three clears ranges and
  // calls onUpdate when it actually uploads a visible material's texture.
  const strip = new Hyperspace() as unknown as {
    tex: DataTexture;
    fillRows(stretch: { from: number }, distance: number): void;
  };
  const { tex } = strip;
  const fill = () => strip.fillRows({ from: 0 }, 0);
  const upload = () => {
    tex.clearUpdateRanges();
    tex.onUpdate!(tex);
  };
  fill();
  expect(tex.version).toBeGreaterThan(0);
  expect(tex.updateRanges).toEqual([]);
  upload();
  fill();
  const stride = tex.image.width * 4;
  const rows = tex.updateRanges.length;
  expect(rows).toBeGreaterThan(0);
  expect(tex.updateRanges).toEqual(Array.from({ length: rows }, (_, i) => ({
    start: (rows + i) * stride, count: stride,
  })));
  fill();
  fill();
  expect(tex.updateRanges).toEqual([]);
  fill();
  expect(tex.updateRanges).toEqual([]);
  upload();
  fill();
  expect(tex.updateRanges).toHaveLength(rows);
});
