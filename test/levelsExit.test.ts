/**
 * Leaving hyperspace on the levels, and coming back to it (rules 31): nothing of the city stands where it is still coming back
 * (Ed's coordinator, 2026-12-23, from the review of everything joined: a lorry five metres past the end, seen too late), and the
 * bikes always have a road under and before them.
 */
import { describe, expect, it } from 'vitest';
import { THIN_OUT, voidAt } from '../src/render/hyperspaceParts';
import { FULL_SHAPE, Hyperspace } from '../src/render/hyperspace';
import { LevelRoads } from '../src/render/levelRoads';
import { factorise } from '../src/sim/primes';
import { CITY_BACK, CREST_SIGHT, createState, roadAt, step, type SimState } from '../src/sim/sim';
import { tuning as base, type Tuning } from './onLevels';

const HIGH = 1000000000039;
const set = (s: SimState, n: number) => { s.score = n; s.factors = factorise(n); s.lead = Math.max(s.roadLeft, Math.min(s.roadRight - s.factors.length + 1, s.lead)); s.facing = 1; };
/** a ride from hyperspace whose number falls to `n` after `at` steps, looked at every step from then on */
function fall(seed: number, n: number, at: number, steps: number, each: (s: SimState, i: number) => void): void {
  const t: Tuning = { ...base, startScore: HIGH, noHits: true };
  const s = createState(seed, t);
  let h = seed * 7919 + 13;
  const rnd = () => { h = (Math.imul(h ^ (h >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return h / 2 ** 32; };
  for (let i = 0; i < at + steps; i++) {
    if (i === at) set(s, n);
    // (hyperspace's own obstacles are none of it)
    if (i < at) s.obstacles = s.obstacles.filter((o) => o.kind !== 'pole' || o.d > s.dist + 60);
    step(s, rnd() < 0.02 ? [{ type: 'lane', dir: rnd() < 0.5 ? -1 : 1 }] : [], t);
    if (!s.alive) return;
    each(s, i);
  }
}

describe('the city past hyperspace\'s end', () => {
  it('is as far off as the drawing brings it back', () => { expect(CITY_BACK).toBe(THIN_OUT); });

  it.each([1009, 7 * 11 * 13, 30011, 1000003])('stands nothing until it is back, nor anything seen for less than the promised warning, falling to %s', { timeout: 60000 }, (n) => {
    let exits = 0, things = 0;
    for (let seed = 1; seed <= 120; seed++) {
      const since = new Map<number, number>();
      let end = NaN, out = false;
      fall(seed, n, 500 + (seed % 7) * 60, 60 * 16, (s) => {
        const x = s.hyperspace[0];
        if (!x || x.to === Infinity) return;
        end = x.to;
        if (!out && s.dist > end) { out = true; exits++; }
        for (const o of s.obstacles) {
          if (o.kind === 'pole' || o.ghost || o.d < end) continue;
          if (!since.has(o.id)) { since.set(o.id, s.time); expect(o.d, `seed ${seed}: a ${o.kind} ${(o.d - end).toFixed(0)} m past the end`).toBeGreaterThanOrEqual(end + CITY_BACK); }
          if (s.dist < o.d - s.speed / 50 || s.dist > o.d || o.d > end + 900) continue;
          things++;
          expect(s.time - since.get(o.id)!, `seed ${seed}: a ${o.kind} ${(o.d - end).toFixed(0)} m past the end`).toBeGreaterThan(CREST_SIGHT);
        }
      });
    }
    expect(exits).toBeGreaterThan(100);
    expect(things).toBeGreaterThan(100);
  });
});

describe('the road out of hyperspace and back into it', () => {
  it('is always there: under the bikes and as far on as the void is, past an end, before a start and between the two', { timeout: 60000 }, () => {
    let past = 0, before = 0;
    for (let seed = 380; seed < 410; seed++) {
      const roads = new LevelRoads();
      const back = 560 + (seed % 5) * 90;
      fall(seed, seed % 3 ? 1009 : 6, 500, 60 * 22, (s, i) => {
        if (i === 500 + back - 490) set(s, HIGH);
        roads.update(s, s.dist, 1 / 60, true, 3);
        if (!roads.way || s.hyperspace.some((x) => x.wipe)) return;
        for (let d = s.dist - 10; d < s.dist + 600; d += 30) {
          // (as far as the void has come, and what is on the way ahead: not past a split not yet taken, nor over a ravine to leap)
          if (s.fork && d > s.fork.d) break;
          const rift = roadAt(s, d).rifts?.find((q) => d < q.to);
          if (voidAt(s.hyperspace, d) < 0.05 || (rift && d > rift.from && d < rift.to)) continue;
          // (all that lies where the way does there: one road going as another comes)
          const at = roads.wayAt(d)!, p = roads.place(at, 3, d);
          let there = 0;
          for (const k of roads.strands) if (!k.own && d >= k.from && d <= k.to) { const q = roads.place(k.road, 3, d); if (Math.hypot(q.x - p.x, q.y - p.y) < 60) there += k.alpha(d); }
          const x = s.hyperspace.filter((z) => d >= z.to).pop(), next = s.hyperspace.find((z) => d < z.from);
          if (x) past++;
          if (next) before++;
          expect(there, `seed ${seed}: at ${d.toFixed(0)}, the bikes at ${s.dist.toFixed(0)}, hyperspace ${s.hyperspace.map((z) => `${z.from.toFixed(0)} to ${z.to.toFixed(0)}`).join(', ')}`).toBeGreaterThan(0.98);
        }
      });
    }
    expect(past).toBeGreaterThan(2000);
    expect(before).toBeGreaterThan(2000);
  });
});

describe('the way out of hyperspace, once the last of the void has gone', () => {
  it('goes on being drawn as it was laid until it is straight and upright: the city on it never comes upright all at once', () => {
    const h = new Hyperspace(), from = 0, to = 600;
    const at = (dist: number, bent: boolean) => h.update({
      dist, dt: 1 / 60, hyperspace: [{ from, to }], road: [{ d: -1e9, left: 0, right: 8, level: 2 }], aux: [], laneToX: (l: number) => (l - 4) * 3,
      lift: () => 0, auxAt: () => null, score: 1009, speed: 45, field: [-0.5, 8.5], floorToX: (l: number) => (l - 4) * 3, vortexShare: 1, starStage: 0,
      fork: null, upright: true, twistRate: 0, rollTime: 1, shape: FULL_SHAPE, levels: { bent } as unknown as LevelRoads,
    });
    // (the void's last goes 260 m past the end, and the stretch is forgotten a little after; a roll of 20 degrees at 94 m/s takes 500 m or so to come back)
    for (const past of [THIN_OUT + 61, THIN_OUT + 200]) {
      at(to + past, true);
      expect(h.group.visible).toBe(false);
      expect(h.twisting, `${past} m past the end`).toBe(true);
    }
    at(to + 700, false);
    expect(h.twisting).toBe(false);
  });
});
