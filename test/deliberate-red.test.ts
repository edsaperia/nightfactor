// Deliberate failing test to prove the checks workflow goes red at Test. Do not merge.
import { expect, test } from 'vitest';
test('deliberately fails', () => {
  expect(2 + 2).toBe(5);
});
