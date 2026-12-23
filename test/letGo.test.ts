import { expect, it } from 'vitest';
import { letGo } from '../src/letGo';

it('empties an array at once, whatever is passed beside it', () => {
  const a = new Float32Array(1000), part = new Int32Array(100).subarray(10, 20), kept = new Uint8Array(8);
  letGo(a, undefined, part, new Uint8Array(0));
  expect(a.length).toBe(0);
  expect(part.length).toBe(0);
  expect(kept.length).toBe(8);
  // (twice is nothing more)
  letGo(a, part);
});
