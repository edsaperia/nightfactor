import { describe, expect, it } from 'vitest';
import { changedSettings, replayBlockers, snapshotSettings } from '../src/debugLine';
import { tuning } from '../src/sim/tuning';
import { look } from '../src/render/look';

describe('a run on the build\'s own settings has its replay (#287)', () => {
  const defaults = { tuning: snapshotSettings(tuning), look: snapshotSettings(look) };

  it('a default run has nothing stopping its replay, and nothing listed as changed', () => {
    // (today's hyperspace is the build's own default: main.ts switches nothing on)
    expect(replayBlockers(defaults.tuning, snapshotSettings(tuning))).toEqual([]);
    expect(changedSettings('tuning', defaults.tuning, tuning)).toEqual([]);
    expect(changedSettings('look', defaults.look, look, ['quality', 'palette'])).toEqual([]);
  });

  it('any rule changed stops the replay', () => {
    expect(replayBlockers(defaults.tuning, { ...tuning, fullSpeed: 999 })).toEqual(['.fullSpeed 999']);
    expect(replayBlockers(defaults.tuning, { ...tuning, archMaxLanes: 11 })).toEqual(['.archMaxLanes 11']);
  });
});
