import { describe, expect, it } from 'vitest';
import {
  AWAY_CLEAR, AWAY_END, AWAY_START, awayBranch, awayDistance, awayGone, awayShare, GATE_BACK, GATE_LEN, GATE_WIDE, IN_FROM, inShare, JOIN_IN_LINE, JOIN_LEAD,
  joinDebug, joinKind, MOUTH_FROM, MOUTH_TO, planJoin, SLOT_REACH, type JoinPlan,
} from '../src/render/curveAway';
import { createState, roadView, step, type AuxRoad, type Intent } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';

describe('the branch you did not take curves away', () => {
  it('runs straight on beside you, then bends away along a widening arc, all of it by its end', () => {
    expect(AWAY_START).toBe(170);
    expect(AWAY_END).toBe(420);
    expect(awayShare(0)).toBe(0);
    expect(awayShare(170)).toBe(0);
    expect(awayShare(295)).toBeCloseTo(0.25, 9); // halfway along the bend, a quarter of the way out
    expect(awayShare(420)).toBe(1);
    expect(awayShare(600)).toBe(1);
  });

  it('leaves your road without a kink: no sideways step, and its slope grows steadily from nothing', () => {
    const reach = 70; // about the most any branch has to go
    const at = (x: number) => reach * awayShare(x);
    let prev = at(0);
    let prevSlope = 0;
    for (let x = 0.5; x <= AWAY_END; x += 0.5) {
      const slope = (at(x) - prev) / 0.5;
      expect(slope).toBeGreaterThanOrEqual(0);
      // At most 0.6 m sideways per metre along (about 31 degrees), reached only at the end, out of sight.
      expect(slope).toBeLessThanOrEqual(0.6);
      // No sudden turn: the slope changes by little from one half metre to the next.
      expect(Math.abs(slope - prevSlope)).toBeLessThan(0.002);
      prev = at(x);
      prevSlope = slope;
    }
  });

  it('goes far enough sideways that its nearest edge ends behind the near row of towers', () => {
    // A corridor 10 m either side of its centre; the near row of towers starts 10 to 17 m beyond its edge.
    expect(AWAY_CLEAR).toBe(36);
    // A branch on the right, its nearest (left) edge 2 m right of centre: it goes 10 - 2 + 36 = 44 m right.
    expect(awayDistance(2, 9, 1, 10)).toBe(44);
    // A branch on the left, its nearest (right) edge 1 m left of centre: 10 - 1 + 36 = 45 m left.
    expect(awayDistance(-9, -1, -1, 10)).toBe(45);
    // One whose joining road reaches across the middle, at another level: it has further to go.
    expect(awayDistance(-4, 9, 1, 10)).toBe(50);
  });

  it('has curved out of sight before the rules forget it, at every fork of a long run', () => {
    // The drawing keeps the road from 40 m behind the bikes (world.ts), and the camera rides within
    // 20 m of them: the branch must have ended at least 60 m behind the bikes when it is dropped.
    const t = { ...tuning, startScore: 2 };
    const s = createState(7, t);
    s.nextRowD = Infinity;
    let dropped = 0;
    let wobble = 0;
    while (s.dist < 15000) {
      const before = s.aux.filter((a) => a.kind === 'split');
      // Wander across the lanes, so both branches get taken.
      const intents: Intent[] = [];
      if (++wobble % 200 === 0) intents.push({ type: 'lane', dir: wobble % 400 ? 1 : -1 });
      step(s, intents, t);
      for (const a of before) {
        if (s.aux.includes(a)) continue;
        dropped++;
        const branchEnd = a.d + AWAY_END;
        expect(awayGone(AWAY_END)).toBe(true);
        expect(s.dist - 60, `branch of the fork at ${a.d.toFixed(0)} m dropped at ${s.dist.toFixed(0)} m`).toBeGreaterThan(branchEnd);
      }
    }
    expect(s.alive).toBe(true);
    expect(dropped).toBeGreaterThanOrEqual(6);
  });

  it('keeps drawing the road merging into yours to its merge, after the rules forget its fork\'s other branch (Ed, 2026-12-10, seed 94112)', () => {
    // A joining road merges 360 to 540 m past its fork (connectorMin, connectorMax), and the rules drop the branch
    // not taken 500 m past it: World.awayShift used to judge the joining road against that branch's record, gone
    // with it, so for its last metres before the merge the road coming in vanished, then reappeared as your road.
    const t = { ...tuning, startScore: 2 };
    expect(t.connectorMax).toBeGreaterThan(500);
    let late = 0;
    for (const seed of [94112, 5258]) {
      const s = createState(seed, t);
      s.nextRowD = Infinity;
      let wobble = 0;
      while (s.dist < 15000) {
        const intents: Intent[] = [];
        if (++wobble % 200 === 0) intents.push({ type: 'lane', dir: wobble % 400 ? 1 : -1 });
        step(s, intents, t);
        const view = roadView(s);
        // The fork whose branch not taken is still in the side roads, as World.planAway finds it.
        let split: AuxRoad | undefined;
        for (const a of view.aux) if (a.kind === 'split' && (!split || a.d > split.d)) split = a;
        const leaving = split ? { d: split.d, mine: (split.side > 0 ? 'left' : 'right') as 'left' | 'right' } : null;
        for (const a of view.aux) {
          if (a.kind !== 'join' || a.d <= s.dist) continue;
          const wide = view.road.find((r) => r.d === a.d);
          if (!wide || wide.level !== a.level || a.left < wide.left || a.right > wide.right) continue;
          if (!view.aux.some((b) => b.kind === 'split' && b.d === a.fork?.d)) late++;
          for (let D = s.dist; D <= a.d; D += 5) {
            expect(awayBranch(a, D, view.road, leaving), `seed ${seed}: the road merging at ${a.d.toFixed(0)} m, ${D.toFixed(0)} m along`).not.toBe('gone');
          }
        }
      }
    }
    // The case Ed met came up: a road still coming in after its fork's other branch was forgotten.
    expect(late).toBeGreaterThan(0);
  }, 120_000); // (two long seeded rides: about 50 s on the checks machine)
});

describe('every joining road starts out of sight (Ed, 2026-12-07: "mostly seen ones that just start from the air")', () => {
  // A corridor 10 m either side of its centre, the near row of towers from 20 m out.
  const base = { merge: 2000, earliest: 2000 - JOIN_LEAD, begin: -Infinity, near: 6, far: 13, halfWidth: 10, towers: 20 };
  const noFoot = () => null;
  /** how far outward its edges are D metres along */
  const edges = (p: JoinPlan, D: number) => {
    const s = inShare(D - p.start, p.length) * p.reach;
    return { near: base.near + s, far: base.far + s };
  };

  it('picks what each road comes out of from its identity, never at random: the ground a gap, raised roads mostly a gate, about one in five crumbled', () => {
    expect(joinKind(1234.5, 1, 0)).toBe('gap');
    expect(joinKind(1234.5, 1, 1)).toBe(joinKind(1234.5, 1, 1));
    let crumbled = 0;
    const n = 4000;
    for (let i = 0; i < n; i++) if (joinKind(700 + i * 37.3, i % 2 ? 1 : -1, 1 + (i % 2)) === 'crumbled') crumbled++;
    expect(crumbled / n).toBeGreaterThan(0.15);
    expect(crumbled / n).toBeLessThan(0.25);
    joinDebug.kind = 'crumbled';
    expect(joinKind(1234.5, 1, 2)).toBe('crumbled');
    expect(joinKind(1234.5, 1, 0)).toBe('gap');
    joinDebug.kind = 'gap';
    expect(joinKind(1234.5, 1, 2)).toBe('portal');
    joinDebug.kind = '';
  });

  it('on the ground, starts inside a podium and comes out round its far corner, the towers after it making way', () => {
    const foot = { slot: 1580, d0: 1570, d1: 1590, x0: 22, x1: 44 };
    const p = planJoin({ ...base, kind: 'gap', foot: (from, to, wide) => (foot.d1 >= from && foot.d1 <= to && foot.x1 - foot.x0 >= wide ? foot : null) });
    expect(p.kind).toBe('gap');
    expect(p.start).toBe(foot.d1 - 3);
    const at = edges(p, p.start);
    // Wholly inside the podium where it starts.
    expect(at.near).toBeGreaterThan(foot.x0);
    expect(at.far).toBeLessThan(foot.x1);
    // The podium's own tower stays; every tower after it makes way until the road is back inside the row's inner edge.
    expect(p.clear[0]).toBeGreaterThan(foot.slot);
    expect(p.clear[0]).toBeLessThan(foot.slot + 30);
    for (let D = foot.d1; D < p.clear[1] - SLOT_REACH; D += 1) expect(edges(p, D).far < base.towers || D >= p.clear[0]).toBe(true);
    expect(edges(p, p.clear[1] - SLOT_REACH).far).toBeLessThan(base.towers);
  });

  it('with no podium to hide behind, comes out of a gate instead', () => {
    expect(planJoin({ ...base, kind: 'gap', foot: noFoot }).kind).toBe('portal');
  });

  it('raised, starts inside a gate and has wholly come out of the tunnel mouth in its wall by the mouth\'s far end', () => {
    for (const [near, far] of [[6, 13], [1, 14], [-3, 9], [8, 11]]) {
      const p = planJoin({ ...base, near, far, kind: 'portal', foot: noFoot });
      const at = (D: number) => ({ near: near + inShare(D - p.start, p.length) * p.reach, far: far + inShare(D - p.start, p.length) * p.reach });
      expect(p.gate).not.toBeNull();
      const g = p.gate!;
      expect(g.wall).toBeGreaterThanOrEqual(base.towers);
      // Starts behind the wall, inside the gate, its near face before the start.
      expect(at(p.start).near).toBeGreaterThan(g.wall);
      expect(at(p.start).far).toBeLessThan(g.wall + GATE_WIDE - 2);
      expect(g.from).toBeLessThan(p.start);
      // Comes through the wall only within the mouth, and has wholly come out by its far end.
      expect(at(g.from + MOUTH_FROM).near).toBeGreaterThan(g.wall);
      expect(at(g.from + MOUTH_TO).far).toBeLessThan(g.wall);
      expect(g.from + GATE_LEN).toBeGreaterThan(g.from + MOUTH_TO);
      // The near row makes way for the gate and the curve.
      expect(p.clear[0]).toBeLessThanOrEqual(g.from - SLOT_REACH);
      expect(p.clear[1]).toBeGreaterThanOrEqual(g.from + GATE_LEN + SLOT_REACH);
    }
  });

  it('crumbled, starts in the open among the towers, which make way round it', () => {
    const p = planJoin({ ...base, kind: 'crumbled', foot: noFoot });
    expect(edges(p, p.start).near).toBeGreaterThan(base.towers);
    expect(p.clear[0]).toBeLessThan(p.start - SLOT_REACH / 2);
    expect(p.gate).toBeNull();
  });

  it('starts no nearer than it may, is in its line well before its merge, and swings in without a kink', () => {
    for (const kind of ['gap', 'portal', 'crumbled'] as const) {
      const foot = { slot: 1600, d0: 1590, d1: 1610, x0: 22, x1: 44 };
      const p = planJoin({ ...base, earliest: 1580, kind, foot: () => foot });
      expect(p.start).toBeGreaterThanOrEqual(1580);
      expect(p.start + p.length).toBeLessThanOrEqual(base.merge - JOIN_IN_LINE);
      let prev = edges(p, p.start).near;
      let prevSlope = NaN;
      for (let D = p.start + 0.5; D <= p.start + p.length; D += 0.5) {
        const slope = (edges(p, D).near - prev) / 0.5;
        expect(slope).toBeLessThanOrEqual(0);
        expect(slope).toBeGreaterThan(-0.7);
        if (!Number.isNaN(prevSlope)) expect(Math.abs(slope - prevSlope)).toBeLessThan(0.006);
        prev = edges(p, D).near;
        prevSlope = slope;
      }
    }
  });

  it('on the level its fork\'s road arrived on, is still swung clear of the corridor where it may first be in it', () => {
    const begin = 1700;
    for (const kind of ['portal', 'crumbled'] as const) {
      const p = planJoin({ ...base, begin, kind, foot: noFoot });
      expect(edges(p, begin).near).toBeGreaterThanOrEqual(base.halfWidth + 1 - 1e-6);
    }
  });

  it('comes into reach while riding beyond the near row\'s mist, so nothing of it, and no tower making way, is seen to change', () => {
    // The near row of towers is wholly in the mist from 520 m ahead (city.ts); the road from 260 m (bend.ts).
    expect(IN_FROM - GATE_BACK - SLOT_REACH).toBeGreaterThanOrEqual(520);
    expect(IN_FROM - 18).toBeGreaterThan(520);
  });
});
