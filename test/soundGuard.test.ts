/**
 * A sound the view asks for with a number that is not a number is left unplayed, and a view handler that throws no
 * longer ends the frame (#598, finding 5): src/audio/audio.ts `finite`, src/faults.ts `guarded`. For finite values the
 * calls through to the effects are exactly as before: the whole trace of `normalPlay` was compared with the code
 * before this change and is identical (#598's fix PR).
 */
import { describe, expect, it, vi } from 'vitest';
import { GameAudio as Audio, fightDistance } from '../src/audio/audio';
import { guarded, type Faults } from '../src/faults';
import type { FightEvent } from '../src/render/duels';

type Call = [string, ...unknown[]];

/** An Audio whose effects are a recorder: every call into them, with its arguments. */
function recorded() {
  const calls: Call[] = [];
  const sfx = new Proxy({} as Record<string, unknown>, {
    get: (_t, name: string) =>
      name === 'quietly'
        ? (level: number, make: () => void) => {
            calls.push(['quietly', level]);
            make();
          }
        : (...a: unknown[]) => calls.push([name, ...a]),
  });
  const audio = new Audio();
  (audio as unknown as { sfx: unknown; muted: boolean }).sfx = sfx;
  (audio as unknown as { muted: boolean }).muted = false;
  return { audio, calls };
}

const fight = (o: Partial<FightEvent>): FightEvent =>
  ({ type: 'hit', machine: 'mech', size: 0.5, x: 4, y: 1, d: 100, ahead: 40, ...o }) as unknown as FightEvent;

/** Calls as normal play makes them: footfalls near and far, thunder, fights of each machine at several distances. */
export function normalPlay(audio: Audio): void {
  for (const [size, distance] of [[0.25, 60], [0.6, 12.5], [1, 240], [0, 0.5]]) audio.footfall(size, distance);
  for (const level of [0, 0.3, 1]) audio.thunder(level);
  for (const machine of ['mech', 'tank'] as const) {
    for (const [ahead, x, impact] of [[40, 4, 1], [5, -9, 0.5], [180, 30, 1.4]]) audio.fight(fight({ machine, ahead, x, impact }));
  }
}

describe('sounds given NaN (#598, finding 5)', () => {
  it('finite values pass through to the effects exactly as given', () => {
    const { audio, calls } = recorded();
    normalPlay(audio);
    const named = calls.filter((c) => c[0] !== 'quietly');
    expect(named.filter((c) => c[0] === 'footfall')).toEqual([['footfall', 0.25, 60], ['footfall', 0.6, 12.5], ['footfall', 1, 240], ['footfall', 0, 0.5]]);
    expect(named.filter((c) => c[0] === 'thunder')).toEqual([['thunder', 0], ['thunder', 0.3], ['thunder', 1]]);
    const fights = named.filter((c) => c[0] === 'fight');
    expect(fights).toHaveLength(6);
    expect(fights[0][3]).toBe(fightDistance({ ahead: 40, x: 4 }));
    expect(audio.unplayable.count).toBe(0);
  });

  it('NaN or Infinity anywhere is left unplayed, counted, and throws nothing', () => {
    const { audio, calls } = recorded();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    audio.footfall(NaN, 60);
    audio.footfall(0.5, Infinity);
    audio.thunder(NaN);
    audio.fight(fight({ ahead: NaN }));
    audio.fight(fight({ size: NaN }));
    audio.fight(fight({ impact: -Infinity }));
    expect(calls).toEqual([]);
    expect(audio.unplayable.count).toBe(6);
    expect(audio.unplayable.last).toMatch(/^fight\(/);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

describe('a view handler that throws (#598, finding 5)', () => {
  it('is counted and kept for the breadcrumb, and the caller goes on', () => {
    const faults: Faults = { count: 0, last: '' };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const h = guarded(faults, 'onFootfall', (x: number) => {
      if (Number.isNaN(x)) throw new TypeError("Failed to set the 'value' property on 'AudioParam': The provided float value is non-finite.");
    });
    expect(() => h(NaN)).not.toThrow();
    h(1);
    h(NaN);
    expect(faults.count).toBe(2);
    expect(faults.last).toMatch(/^onFootfall: Failed to set/);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('a handler that does not throw runs exactly as before, with its arguments', () => {
    const faults: Faults = { count: 0, last: '' };
    const seen: unknown[][] = [];
    guarded(faults, 'h', (...a: unknown[]) => seen.push(a))(1, 'off', { d: 3 });
    expect(seen).toEqual([[1, 'off', { d: 3 }]]);
    expect(faults.count).toBe(0);
  });
});
