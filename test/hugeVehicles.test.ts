/**
 * Vehicles and machines share the huge band (Ed, 2026-12-08, question 491): above 211 everything used to be drawn as
 * a decaying mega-spire, 55 to 68% of the road at high numbers. Then two in three huge things were colossi: heavy
 * vehicles and machines on the titans' box (trucks, tanks on transporters, war machines, titans, and the band's own
 * tall machines), the rest spires. Now (Ed, 2026-12-08: "ditch the spires ... it just doesn't make sense for
 * permanent structures to be on roads") every huge thing is a colossus.
 *
 * - At 10^4, 10^6 and just under a billion: every huge thing a colossus, no spires.
 * - A colossus has the titans' box and counts its whole length like every machine (ramps' stretches, the clear road).
 * - Military hardware stays two-lane only; every colossus is taller the bigger its number.
 * - Off, no colossus ever (and the old recordings hold: test/bigMachines.test.ts, test/hyperspace.test.ts).
 */
import { describe, expect, it } from 'vitest';
import { factorise } from '../src/sim/primes';
import { createState, isMachine, OBSTACLE_SHAPE, reachOf, rampClearAfter, step, STEP, type Obstacle } from '../src/sim/sim';
import { classForLevel, colossusTier } from '../src/sim/sizeClasses';
import { tuning } from '../src/sim/tuning';
import { CATALOGUE, colossusBox, variantModel, variantsFor } from '../src/render/obstacleCatalogue';

/** The game's tuning, held out of hyperspace so a run just under a billion stays in the city. */
const T = { ...tuning, hyperspace: false };

function ride(seed: number, score: number, seconds: number, t = T) {
  const s = createState(seed, { ...t, startScore: score });
  const seen = new Map<number, { o: Obstacle; ramps: { lane: number; d: number }[]; clearAfter: number; clearRoadTo: number }>();
  for (let i = 0; i < seconds / STEP; i++) {
    s.alive = true;
    if (s.score !== score) {
      s.score = score;
      s.factors = factorise(score);
    }
    step(s, i % 97 === 0 ? [{ type: 'lane', dir: i % 2 ? 1 : -1 }] : [], t);
    for (const o of s.obstacles) if (!seen.has(o.id)) seen.set(o.id, { o: { ...o }, ramps: s.ramps.map((r) => ({ lane: r.lane, d: r.d })), clearAfter: rampClearAfter(s, t), clearRoadTo: s.clearRoadTo });
  }
  return { s, seen: [...seen.values()] };
}

const AT: [string, number][] = [['10^4', 10007], ['10^6', 1000003], ['just under a billion', 999999937]];
const runs = AT.map(([name, score]) => {
  const bySeed = [1, 2, 3].map((seed) => ride(seed, score, 300).seen);
  return { name, score, bySeed, seen: bySeed.flat() };
});

describe('the huge band: vehicles and machines, no spires', () => {
  for (const r of runs) {
    it(`at ${r.name}: every huge thing a colossus, no spires`, () => {
      const things = r.seen.map((x) => x.o).filter((o) => o.kind !== 'rider' && o.wall === undefined);
      const huge = things.filter((o) => classForLevel(o.level, true) === 'huge');
      const colossi = huge.filter((o) => o.kind === 'colossus');
      const spires = huge.filter((o) => o.kind === 'spire');
      expect(colossi.length + spires.length).toBe(huge.length);
      expect(huge.length).toBeGreaterThan(150);
      expect(spires.length).toBe(0);
      expect(colossi.length).toBe(huge.length);
      // Nor anywhere else on the road.
      expect(things.some((o) => o.kind === 'spire')).toBe(false);
    });
  }

  it('gives a colossus the titans\' box, and counts it as a machine', () => {
    expect(OBSTACLE_SHAPE.colossus).toEqual(OBSTACLE_SHAPE.titan);
    expect(reachOf('colossus')).toBe(reachOf('titan'));
    expect(isMachine('colossus')).toBe(true);
  });

  it('keeps every colossus\'s whole length out of a jump ramp\'s clear stretch and the clear road after a respawn', () => {
    let checked = 0;
    for (const r of runs) for (const x of r.seen) {
      if (x.o.kind !== 'colossus') continue;
      checked++;
      const reach = reachOf('colossus');
      for (const ramp of x.ramps) {
        if (Math.abs(ramp.lane - x.o.lane) >= 0.6) continue;
        // Nothing of it between the ramp's run-up and where its jumpers land (the rules' own margins, generously).
        expect(x.o.d + reach < ramp.d - 20 || x.o.d - reach > ramp.d + x.clearAfter).toBe(true);
      }
      expect(x.o.d - reach).toBeGreaterThan(x.clearRoadTo);
    }
    expect(checked).toBeGreaterThan(300);
  });

  it('pairs a colossus with its huge neighbour as one colossus across both lanes', () => {
    let pairs = 0;
    // (each seeded run on its own: ids start afresh in each)
    for (const seen of runs.flatMap((r) => r.bySeed)) {
      const byId = new Map(seen.map((x) => [x.o.id, x.o]));
      for (const { o } of seen) {
        if (o.pair === undefined || classForLevel(o.level, true) !== 'huge') continue;
        const p = byId.get(o.pair);
        if (!p) continue;
        expect(o.kind === 'colossus').toBe(p.kind === 'colossus');
        if (o.kind === 'colossus') pairs++;
      }
    }
    expect(pairs).toBeGreaterThan(20);
  });

  it('switched off (hugeVehicles 0), the huge band is spires as before', () => {
    const off = { ...T, hugeVehicles: 0 };
    const { seen } = ride(1, 1000003, 120, off);
    expect(seen.some((x) => x.o.kind === 'colossus')).toBe(false);
    expect(seen.some((x) => x.o.kind === 'spire')).toBe(true);
  });
});

describe('the colossi as drawn', () => {
  it('has no military hardware among the colossi (the transporter that carried it went: Ed, 2026-12-12, "remove")', () => {
    const military = ['tank', 'apc', 'armoured-car', 'launcher', 'military-transporter'];
    for (const lanes of [1, 2] as const) for (const v of variantsFor('colossus', lanes)) expect(military).not.toContain(v.id);
    for (const id of ['military-transporter', 'siege-tower']) expect(CATALOGUE.map((v) => v.id)).not.toContain(id);
  });

  it('mixes mechs, tanks, war machines and titans with the band\'s own machines, one lane and two, and no industrial machinery', () => {
    const one = variantsFor('colossus', 1).map((v) => v.id);
    for (const id of ['heavy-tank', 'land-fortress', 'hover-tank', 'launch-crawler', 'radar-crawler']) expect(one).toContain(id);
    // (no mech in one lane since rules 22, tuning.mechLanes: Ed, 2026-12-12, question 607; before it, the light, line and heavy mechs)
    for (const id of ['light-mech', 'line-mech', 'war-mech']) expect(one).not.toContain(id);
    tuning.mechLanes = false;
    try {
      const before = variantsFor('colossus', 1).map((v) => v.id);
      for (const id of ['light-mech', 'line-mech', 'war-mech']) expect(before).toContain(id);
    } finally {
      tuning.mechLanes = true;
    }
    const two = variantsFor('colossus', 2).map((v) => v.id);
    for (const id of ['light-mech-striding', 'fortress-two', 'super-tank', 'war-mech-striding']) expect(two).toContain(id);
    // Ed, 2026-12-09: "remove the industrial machinery, replace with smaller mechs / bigger tanks".
    const gone = ['spider-tank', 'haul-truck', 'road-train', 'harvester', 'bucket-wheel', 'tunnel-borer', 'drill-rig'];
    for (const id of gone) expect(CATALOGUE.map((v) => v.id)).not.toContain(id);
    // The crawler crane came back (Ed, 2026-12-09, question 557), at 67 to 97 only.
    const crane = CATALOGUE.find((v) => v.id === 'crawler-crane');
    expect(crane?.classes).toEqual(['industry']);
  });

  it('draws every colossus taller the bigger its number, decade by decade, as long as its box', () => {
    const colossi = CATALOGUE.filter((v) => v.classes.includes('colossus'));
    expect(colossi.length).toBeGreaterThanOrEqual(14);
    for (const v of colossi) {
      let last = 0;
      for (const level of [211, 10007, 1000003, 999999937, 9007199254740881]) {
        const box = colossusBox(v, colossusTier(level));
        expect(box.L).toBe(OBSTACLE_SHAPE.colossus.halfLength);
        expect(box.H, `${v.id} at ${level}`).toBeGreaterThan(last);
        last = box.H;
      }
      // And the models' tops follow (built at the bottom and near the top of the band).
      const low = variantModel(v, 0, 'colossus', 0, colossusTier(211)).top;
      const high = variantModel(v, 0, 'colossus', 0, colossusTier(999999937)).top;
      expect(high, v.id).toBeGreaterThan(low);
    }
  });

  it('keeps the colossi below the spires they stand among, and above the titans of 149 to 199', () => {
    for (const v of variantsFor('colossus', 1)) {
      const top = variantModel(v, 0, 'colossus', 0, colossusTier(999999937)).top;
      expect(top, v.id).toBeLessThan(46);
    }
    const own = variantsFor('colossus', 1).filter((v) => v.classes[0] === 'colossus');
    for (const v of own) expect(variantModel(v, 0, 'colossus', 0, 0).top, v.id).toBeGreaterThan(7);
  });
});

