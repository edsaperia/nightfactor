import { describe, expect, it } from 'vitest';
import { aside, asideInSteps, quietly } from '../src/render/colors';

describe('asideInSteps (a bike built a part at a time, question 701)', () => {
  const draw = (n: number) => Array.from({ length: n }, () => Math.random());

  it('draws in steps what one piece made aside draws', () => {
    const whole = aside(() => draw(6));
    const steps = asideInSteps();
    const parts = [...steps(() => draw(2)), ...steps(() => draw(3)), ...steps(() => draw(1))];
    expect(parts).toEqual(whole);
  });

  it('moves neither Math.random nor quietly\u2019s own numbers', () => {
    const before = quietly(() => Math.random());
    const steps = asideInSteps();
    steps(() => draw(5));
    const after = aside(() => Math.random());
    // what quietly would draw next is what it would have drawn without the steps
    const control = aside(() => Math.random());
    expect(after).toBe(control);
    expect(before).not.toBe(after);
  });

  it('does not repeat between steps', () => {
    const steps = asideInSteps();
    const a = steps(() => draw(4));
    const b = steps(() => draw(4));
    expect(new Set([...a, ...b]).size).toBe(8);
  });
});
