/**
 * The walkers drawn (walkers.ts; Ed, 2026-12-12, questions 607 and 608: every mech spans two to five lanes, giant
 * walkers on legs or giant tracks, the three- and five-lane ones arches over their middle). For every lane count, build
 * and a few variations (so each design): below 2.5 m drawn (2.0 model units) nothing of it outside its feet's lanes;
 * every lane a foot fills reads as blocked from the rider's seat (`laneReads`), with no filler; over a passage nothing
 * from the road to well over a bike; while a moving foot is up nothing of it in that foot's lanes below 2.5 m; nothing
 * above its top; a live one carries its fight marks.
 */
import { describe, expect, it } from 'vitest';
import { CATALOGUE, GIANTS, WALKER_VARIANTS, variantModel, boxOf } from '../src/render/obstacleCatalogue';
import { COLUMN } from '../src/render/obstacleKit';
import { MECH_CLEAR, MECH_LANE } from '../src/render/mechs';
import { WALKER_FEET, type WalkerLanes } from '../src/render/walkers';
import { laneReads, readsBlocked } from '../src/render/laneReads';
import { ARCH_CLEAR } from '../src/render/bigMachines';
import { mechMove, type MechScene } from '../src/render/motion';
import { footDistance } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';
import type { Model } from '../src/render/obstacleModels';

const scene: MechScene = { speed: 55, track: 1 };

function* vertices(m: Model, cam?: number[]): Generator<number[]> {
  for (const g of Object.values(m.geos)) {
    if (!g) continue;
    const p = g.attributes.position;
    const A = g.attributes.aMoveA;
    const B = g.attributes.aMoveB;
    for (let i = 0; i < p.count; i++) {
      const q0 = [p.getX(i), p.getY(i), p.getZ(i)];
      yield cam && A && A.getW(i) >= 1 ? mechMove([A.getX(i), A.getY(i), A.getZ(i), A.getW(i)], [B.getX(i), B.getY(i), B.getZ(i), B.getW(i)], q0, 7.3, 1, cam, scene) : q0;
    }
  }
}

/** Which foot (0 left, 1 right) an x is under, or -1: within the foot's lanes. */
function footAt(n: WalkerLanes, x: number): number {
  return WALKER_FEET[n].findIndex((f) => x >= f[0] * COLUMN - MECH_LANE - 1e-3 && x <= f[f.length - 1] * COLUMN + MECH_LANE + 1e-3);
}

const VARIATIONS = [0, 1, 2, 3, 5, 8];

describe('walkers drawn', () => {
  for (const v of WALKER_VARIANTS) {
    const n = v.lanes as WalkerLanes;
    const cls = v.classes[0] as 'titan' | 'colossus';
    const feetLanes = WALKER_FEET[n].flat();
    const open = Array.from({ length: n }, (_, l) => l).filter((l) => !feetLanes.includes(l));

    it(`${v.name}: below ${MECH_CLEAR} units only in its feet's lanes, nothing above its top, fight marks`, () => {
      let fights = 0;
      let live = 0;
      for (let b = 0; b < v.builds; b++) for (const variation of VARIATIONS) {
        const m = variantModel(v, b, cls, variation);
        let span = 0;
        for (const [x, y] of vertices(m)) {
          expect(y, `${v.id} build ${b}`).toBeLessThanOrEqual(m.top + 1e-3);
          span = Math.max(span, x);
          if (y < MECH_CLEAR) expect(footAt(n, x), `${v.id} build ${b} variation ${variation}: (${x.toFixed(2)}, ${y.toFixed(2)})`).toBeGreaterThanOrEqual(0);
        }
        expect(span).toBeGreaterThan((n - 1) * COLUMN);
        if (b !== 2) {
          live++;
          if (m.fight) fights++;
        }
      }
      expect(fights).toBe(live);
    });

    it(`${v.name}: every lane a foot fills reads as blocked; ${open.length ? 'the passage is clear to well over a bike' : 'no passage'}`, () => {
      const bad: string[] = [];
      for (let b = 0; b < v.builds; b++) for (const variation of VARIATIONS) {
        const m = variantModel(v, b, cls, variation);
        laneReads(m, n, boxOf(cls).L, COLUMN).forEach((r, lane) => {
          const why = readsBlocked(r);
          if (why && feetLanes.includes(lane)) bad.push(`${v.id} build ${b} variation ${variation}: lane ${lane} shows ${why}`);
        });
        for (const lane of open) for (const [x, y] of vertices(m)) {
          if (Math.abs(x - lane * COLUMN) < 0.8 && y < ARCH_CLEAR - 0.3) bad.push(`${v.id} build ${b} variation ${variation}: (${x.toFixed(2)}, ${y.toFixed(2)}) in the passage`);
        }
      }
      expect(bad.slice(0, 10)).toEqual([]);
    });

    it(`${v.name}: a moving foot's lanes are open below 2.5 m while it is up`, () => {
      for (let b = 3; b < 7; b++) for (const variation of [0, 1, 2]) {
        const m = variantModel(v, b, cls, variation);
        const foot = b === 3 || b === 5 ? 0 : 1;
        const stomp = b < 5;
        const cam = stomp ? [0, 3, footDistance(55, tuning) + 5] : [0, 3, 20];
        let up = 0;
        let at = '';
        for (const q of vertices(m, cam)) {
          if (q[1] < MECH_CLEAR && q[1] > 0.03 && footAt(n, q[0]) === foot) {
            up++;
            at = q.map((c) => c.toFixed(2)).join(', ');
          }
        }
        // (whichever way it faces: its left foot is the one on your left)
        expect(up, `${v.id} build ${b} variation ${variation}: (${at})`).toBe(0);
      }
    });
  }
});

describe('the walkers are the mechs of rules 22; a replay of an older run keeps the old models', () => {
  const count = (m: Model): number => Object.values(m.geos).reduce((n, g) => n + (g ? g.attributes.position.count : 0), 0);
  it('the giants, the two-lane mechs and the felled mechs differ with tuning.mechLanes off', () => {
    const was = tuning.mechLanes;
    try {
      for (const [v, cls] of [[GIANTS[1], 'colossus'], [CATALOGUE.find((x) => x.id === 'war-mech-striding')!, 'titan'], [CATALOGUE.find((x) => x.id === 'felled-titan-2')!, 'titan']] as const) {
        tuning.mechLanes = true;
        const now = count(variantModel(v, 0, cls, 3));
        tuning.mechLanes = false;
        const old = count(variantModel(v, 0, cls, 3));
        expect(old, v.id).not.toBe(now);
      }
    } finally {
      tuning.mechLanes = was;
    }
  });
});
