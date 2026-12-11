import { describe, expect, it } from 'vitest';
import { CATALOGUE, GIANTS, RUNNING_CARS } from '../src/render/obstacleCatalogue';
import { tuning } from '../src/sim/tuning';
import { BIKE_PRIMES, workshopEntries } from '../src/workshopEntries';

// The workshop (nightf.actor/workshop): its list comes from the game's own catalogue, and what it says about each model
// is derived from the tuning, so these hold it to the game.
describe('the workshop', () => {
  const entries = workshopEntries();

  it('lists every catalogue variant in every class it stands for, and every running car, once each', () => {
    const keys = new Set(entries.map((e) => e.key));
    expect(keys.size).toBe(entries.length);
    for (const v of CATALOGUE) for (const cls of v.classes) expect(keys.has(`obstacle:${v.id}@${cls}`), `${v.id}@${cls}`).toBe(true);
    for (const v of RUNNING_CARS) expect(keys.has(`running:${v.id}@car`)).toBe(true);
  });

  it('reaches every build, turned ones included, and says something about each', () => {
    for (const e of entries) {
      if (e.subject.type === 'variant') expect(e.builds).toBe(e.subject.variant.builds * (e.subject.variant.angles ?? 1));
      if (e.subject.type === 'bike') expect(e.builds).toBe(BIKE_PRIMES.length);
      for (let b = 0; b < Math.min(e.builds, 14); b++) {
        expect(e.buildName(b).length, e.key).toBeGreaterThan(0);
        expect(e.facts(b).rows.length, e.key).toBeGreaterThan(0);
      }
    }
  });

  it('marks the standing mechs with a moving foot as gone while mechStandFoot is 0, and the walkers as in play', () => {
    const foot = entries.find((e) => e.key === 'obstacle:war-mech-foot@titan')!;
    for (let b = 0; b < 4; b++) expect(!!foot.facts(b).gone).toBe(tuning.mechStandFoot === 0);
    for (let b = 4; b < 14; b++) expect(foot.facts(b).gone).toBeUndefined();
    expect(foot.status).toBe('play');
  });

  it('names the stages a stage-only variant is worn in', () => {
    const hog = entries.find((e) => e.key === 'obstacle:hedgehogs@wreck')!;
    const row = hog.facts(0).rows.find(([k]) => k === 'Stage only');
    expect(row?.[1]).toMatch(/military/);
  });

  it('gives each giant mech its review switch, its width and gait', () => {
    for (const g of GIANTS) {
      const e = entries.find((x) => x.key === `obstacle:${g.id}@colossus`)!;
      expect(e.facts(4).switches[0][0]).toBe(`?giant=near&giantlanes=${g.lanes}&gait=4`);
    }
  });

  it('marks the spires as gone, and the heavy mech designs as garage views', () => {
    expect(entries.find((e) => e.key === 'huge:211')!.status).toBe('gone');
    expect(entries.filter((e) => e.key.startsWith('obstacle:mech-')).every((e) => e.status === 'view')).toBe(true);
  });
});
