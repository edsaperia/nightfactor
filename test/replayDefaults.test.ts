import { describe, expect, it } from 'vitest';
import { buildDefaults, changedSettings, replayBlockers, snapshotSettings } from '../src/debugLine';
import { tuning } from '../src/sim/tuning';
import { look } from '../src/render/look';

/** As the page sets things up: the defaults taken first, then the puzzle field on and its lane width. */
function page(puzzle: boolean) {
  const defaults = { tuning: snapshotSettings(tuning), look: snapshotSettings(look) };
  buildDefaults(defaults);
  const t = { ...snapshotSettings(tuning), hyperspacePuzzle: puzzle, hyperspaceArches: puzzle };
  const l = { ...snapshotSettings(look), ribbonWidth: puzzle ? 1 : look.ribbonWidth };
  return { defaults, t, l };
}

describe('replays with the puzzle field on for everyone (#287)', () => {
  it('a default run has nothing stopping its replay, and nothing listed as changed', () => {
    const { defaults, t, l } = page(true);
    expect(replayBlockers(defaults.tuning, t)).toEqual([]);
    expect(changedSettings('tuning', defaults.tuning, t)).toEqual([]);
    expect(changedSettings('look', defaults.look, l, ['quality', 'palette'])).toEqual([]);
  });

  it('a run with ?puzzle=0 still has its replay (the switch is in the code) and shows the switch as changed', () => {
    const { defaults, t } = page(false);
    expect(replayBlockers(defaults.tuning, t)).toEqual([]);
    expect(changedSettings('tuning', defaults.tuning, t)).toEqual(['tuning.hyperspaceArches false', 'tuning.hyperspacePuzzle false']);
  });

  it('any other rule changed still stops the replay', () => {
    const { defaults, t } = page(true);
    expect(replayBlockers(defaults.tuning, { ...t, fullSpeed: 999 })).toEqual(['.fullSpeed 999']);
  });
});
