import { afterEach, describe, expect, it, vi } from 'vitest';
import { wallNow } from '../src/wallClock';
import { Clock } from '../src/render/sdfBody';
import { SLICE } from '../src/render/pauseScene';

const g = globalThis as { __bench?: { realNow?: () => number } };

describe('the wall clock, for time-boxing the pause riders in play', () => {
  afterEach(() => {
    delete g.__bench;
    vi.restoreAllMocks();
  });

  it('is performance.now() in the game', () => {
    vi.spyOn(performance, 'now').mockReturnValue(1234);
    expect(wallNow()).toBe(1234);
  });

  it('is the bench\'s real clock where the bench holds performance.now() still', () => {
    vi.spyOn(performance, 'now').mockReturnValue(1000);
    let real = 50;
    g.__bench = { realNow: () => real };
    expect(wallNow()).toBe(50);
    real = 57;
    expect(wallNow()).toBe(57);
  });

  it('a step\'s clock given the wall clock comes due though performance.now() never moves (the bench: 47 steps in a frame)', () => {
    vi.spyOn(performance, 'now').mockReturnValue(1000);
    let real = 0;
    g.__bench = { realNow: () => real };
    const frozen = new Clock(2);
    const wall = new Clock(2, wallNow);
    real = 2.5;
    expect(frozen.due()).toBe(false);
    expect(wall.due()).toBe(true);
    wall.reset();
    expect(wall.due()).toBe(false);
  });

  it('a frame of play builds for 4 ms at most', () => {
    expect(SLICE).toBeLessThanOrEqual(4);
  });
});
