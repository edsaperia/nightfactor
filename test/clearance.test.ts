/**
 * Footbridges and sign gantries stand aside (Ed, 2026-12-08, question 525): none is drawn over a stretch of road where
 * something taller than it passes. The world asks clearance.ts, which knows how tall each thing is drawn from its kind
 * (never building its model); these check that it never guesses low, and that the stretches it gives are right.
 */
import { describe, expect, it } from 'vitest';
import { tuning } from '../src/sim/tuning';
import { classTop, clearOver, modelTop, tallSpans } from '../src/render/clearance';
import { drawnTop, numberReach } from '../src/render/numberPlace';
import { CATALOGUE, catalogueModel, pickVariant, variantModel } from '../src/render/obstacleCatalogue';
import { colossusTier } from '../src/sim/sizeClasses';
import { OBSTACLE_SCALE, type Obstacle, type ObstacleKind } from '../src/sim/sim';

const thing = (kind: ObstacleKind, level: number, d = 100): Obstacle =>
  ({ id: 1, kind, row: 0, lane: 0, d, level, size: 1, passed: false, v: 0, targetV: 0, targetLane: 0, signal: 0, think: 0 }) as Obstacle;

describe('gantries and footbridges stand aside for tall things', () => {
  it('never guesses a colossus lower than it is drawn, at any number', () => {
    for (const level of [211, 10007, 1000003, 999999937, 9007199254740881]) {
      const guess = modelTop(thing('colossus', level));
      for (const v of CATALOGUE.filter((x) => x.classes.includes('colossus'))) for (let b = 0; b < v.builds; b++) {
        expect(drawnTop(variantModel(v, b, 'colossus', 1, colossusTier(level))), `${v.id} build ${b} at ${level}`).toBeLessThanOrEqual(guess);
      }
    }
  });

  it('never guesses a titan, war machine or industrial machine lower than it is drawn', () => {
    for (const [kind, level] of [['titan', 151], ['war', 103], ['industry', 71]] as const) {
      const guess = modelTop(thing(kind, level));
      for (const v of CATALOGUE.filter((x) => x.classes.includes(kind))) for (let b = 0; b < v.builds * (v.angles ?? 1); b++) {
        expect(drawnTop(variantModel(v, b, kind, 1)), `${v.id} build ${b}`).toBeLessThanOrEqual(guess);
      }
    }
  });

  it('never guesses any class lower than its kinds are really drawn (the scout mechs among the trucks and heavies)', () => {
    for (const cls of ['cone', 'tyres', 'barrel', 'wreck', 'skip', 'car', 'van', 'truck', 'heavy'] as const) {
      const guess = classTop(cls);
      for (const v of CATALOGUE.filter((x) => x.classes.includes(cls))) for (let b = 0; b < v.builds * (v.angles ?? 1); b++) {
        // (a kind standing far over its class, the old ladder's billboard among the tiny things, carries its own top)
        expect(drawnTop(variantModel(v, b, cls, 1)), `${cls} ${v.id} build ${b}`).toBeLessThanOrEqual((v.ownTop ?? guess) + 1e-3);
      }
    }
  });

  it('counts the tall billboard among the tiny things where one is worn, and not for every cone (Ed, 2026-12-12, question 609)', () => {
    for (const [kind, level] of [['cone', 2], ['tyres', 3], ['barrel', 5]] as const) {
      const worn = (id: number) => pickVariant(level, id, 1, kind)?.variant.id;
      const tall = [...Array(400).keys()].find((id) => worn(id) === 'billboard')!;
      const low = [...Array(400).keys()].find((id) => worn(id) !== 'billboard')!;
      expect(tall, kind).toBeDefined();
      const at = (id: number) => ({ ...thing(kind, level), id });
      expect(drawnTop(catalogueModel(level, tall, 1, kind))).toBeLessThanOrEqual(modelTop(at(tall)) + 1e-3);
      expect(modelTop(at(tall))).toBeGreaterThan(11);
      expect(modelTop(at(low))).toBeLessThan(3);
      // And the square one across two lanes, worn by the lower lane's pick (question 610).
      const wide = (id: number) => pickVariant(level, id, 2, kind)?.variant.id;
      const lead = [...Array(400).keys()].find((id) => wide(id) === 'billboard-wide')!;
      expect(lead, `${kind} two lanes`).toBeDefined();
      const pair = { ...thing(kind, level), id: lead, lane: 0, pair: lead + 1, pairLane: 1 } as Obstacle;
      const wideV = CATALOGUE.find((v) => v.id === 'billboard-wide')!;
      for (let b = 0; b < wideV.builds; b++) expect(drawnTop(variantModel(wideV, b, kind, 1))).toBeLessThanOrEqual(modelTop(pair) + 1e-3);
    }
  });

  it('never guesses the huge ladder lower than it is drawn (the pillar, the pods, the crane, the billboard, the rocket)', () => {
    for (const [kind, level] of [['pillar', 67], ['stack', 71], ['stack', 89], ['crane', 79], ['billboard', 83], ['rocket', 97]] as const) {
      expect(drawnTop(catalogueModel(level, 3)), `${kind} ${level}`).toBeLessThanOrEqual(modelTop(thing(kind, level)) + 1e-3); // (the shapes' bounds are float32)
    }
  });

  it('keeps a footbridge (about 21 to 24 m up) off a colossus at a million, and a gantry (9.5 m) off a titan, but not off a car', () => {
    const scale = OBSTACLE_SCALE * 1.3;
    // (a one-lane titan as drawn before rules 22, a mech: since then a tank, tuning.mechLanes)
    tuning.mechLanes = false;
    let spans: ReturnType<typeof tallSpans>;
    try {
      spans = tallSpans([thing('colossus', 1000003, 300), thing('titan', 151, 600), thing('car', 17, 900)], scale, 8);
    } finally {
      tuning.mechLanes = true;
    }
    // (the car counts, with its number, but stands under a gantry)
    expect(clearOver(spans, 300, 3, 21)).toBe(false);
    expect(clearOver(spans, 300 + 30, 3, 21)).toBe(true);
    expect(clearOver(spans, 600, 2, 9)).toBe(false);
    // (above the tallest titan look: since rules 22 the mech over three lanes, 15 m, MECH_HEIGHT)
    expect(clearOver(spans, 600, 2, 35)).toBe(true);
    expect(clearOver(spans, 900, 2, 9)).toBe(true);
  });

  it('counts the number floating over a tall thing (question 583), so it never pokes through a gantry', () => {
    // A thing whose own top passes under a gantry (9.5 m), but whose number, over its top, would not.
    const o = thing('war', 103, 400);
    const spans = tallSpans([o], OBSTACLE_SCALE, 0);
    expect(spans[0].top).toBeCloseTo((modelTop(o) + numberReach(modelTop(o), false)) * OBSTACLE_SCALE);
    // Every second lane's number over a piece of two or three lanes is lifted: reckoned in too.
    const [lifted] = tallSpans([{ ...o, pair: 2 }], OBSTACLE_SCALE, 0);
    expect(lifted.top).toBeGreaterThan(spans[0].top + 2);
    // A tall thing's number (drawn larger) reaches higher above its top than a small thing's.
    expect(numberReach(10, false)).toBeGreaterThan(numberReach(2, false));
  });

  it('reaches as far along the road as the hit-box and a little more', () => {
    const [s] = tallSpans([thing('colossus', 1009, 500)], OBSTACLE_SCALE, 0);
    expect(s.to - s.from).toBeGreaterThan(2 * 8 * OBSTACLE_SCALE);
    expect(s.from).toBeLessThan(500 - 10);
  });
});
