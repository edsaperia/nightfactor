/**
 * At a fork, the branch not taken's joining road on the side of yours is your branch coming back, with your branch's
 * lanes (Ed, 2026-12-15, question 648; rules 30, tuning.joinsFromBranch). Before rules 30 its width was the fork's own
 * draw for that branch, and could be wider than your branch. Only that side road changes: the road you ride, and all
 * that is placed on it, is as before.
 */
import { describe, expect, it } from 'vitest';
import { joinsRoad } from '../src/render/curveAway';
import { createState, forkBranches, headingFor, roadView, step, type AuxRoad, type SimState } from '../src/sim/sim';
import { tuning, type Tuning } from '../src/sim/tuning';

const T29: Tuning = { ...tuning, joinsFromBranch: false };

/** Every city fork met in a run, with the side roads as the rules give them (roadView) just before it is taken. */
function forks(seed: number, t: Tuning, flatten: boolean): { heading: 'left' | 'right'; aux: AuxRoad[]; road: ReturnType<typeof roadView>['road']; mine: { left: number; right: number; level: number } }[] {
  const s: SimState = createState(seed, { ...t, startScore: 30 });
  const out: ReturnType<typeof forks> = [];
  for (let i = 0; i < 60 * 150; i++) {
    s.alive = true;
    // (flat forks too, as the rules plan one near hyperspace: both branches on your level)
    if (s.fork && flatten && s.fork.d > s.dist + 50) s.fork.rampTo = s.fork.level;
    if (s.fork && s.fork.d - s.dist < 3) {
      const heading = headingFor(s);
      const view = roadView(s);
      out.push({ heading, aux: view.aux, road: view.road, mine: forkBranches(s.fork)[heading].road });
    }
    step(s, i % 211 === 0 ? [{ type: 'lane', dir: i % 422 === 0 ? 1 : -1 }] : [], t);
  }
  return out;
}

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 18711];

describe('the branch not taken\'s joining road on the side of yours (question 648, rules 30)', () => {
  it('has your branch\'s lanes, never wider, and is taken as merging into your road, at every city fork', () => {
    let inner = 0;
    let wider29 = 0;
    for (const flatten of [true, false]) for (const seed of SEEDS) {
      for (const f of forks(seed, tuning, flatten)) {
        const theirs = f.aux[f.aux.length - 1];
        expect(theirs.kind).toBe('join');
        // (on your level: at a fork that changes level it is a road of its own on the other level, and stays as drawn)
        if (theirs.side !== (f.heading === 'left' ? -1 : 1) || theirs.level !== f.mine.level) continue;
        inner++;
        expect([theirs.left, theirs.right]).toEqual([f.mine.left, f.mine.right]);
        expect(joinsRoad(theirs, f.road)).toBe(true);
      }
      // (before rules 30 some were wider than your branch: so the test can fail)
      for (const f of forks(seed, T29, flatten)) {
        const theirs = f.aux[f.aux.length - 1];
        if (theirs.side === (f.heading === 'left' ? -1 : 1) && theirs.level === f.mine.level && theirs.right - theirs.left > f.mine.right - f.mine.left) wider29++;
      }
    }
    expect(inner).toBeGreaterThan(10);
    expect(wider29).toBeGreaterThan(0);
  });

  it('no joining road on your level at a city fork is wider than the branch it stands for', () => {
    for (const seed of SEEDS) for (const f of forks(seed, tuning, true)) {
      const theirs = f.aux[f.aux.length - 1];
      if (theirs.side === (f.heading === 'left' ? -1 : 1) && theirs.level === f.mine.level) expect(theirs.right - theirs.left).toBeLessThanOrEqual(f.mine.right - f.mine.left);
    }
  });

  it('changes nothing else: the road you ride and everything on it are as on rules 29', () => {
    const fingerprint = (t: Tuning, seed: number) => {
      const s = createState(seed, { ...t, startScore: 30 });
      const seen = new Map<number, string>();
      for (let i = 0; i < 60 * 120; i++) {
        s.alive = true;
        step(s, i % 97 === 0 ? [{ type: 'lane', dir: i % 194 === 0 ? 1 : -1 }] : [], t);
        for (const o of s.obstacles) if (!seen.has(o.id)) seen.set(o.id, `${o.id},${o.kind},${o.lane},${o.d.toFixed(3)},${o.level}`);
      }
      return `${[...seen.values()].join(';')}|${s.road.map((r) => `${r.d.toFixed(3)}:${r.left}..${r.right}@${r.level}`).join(',')}|${s.dist.toFixed(3)}|${s.score}`;
    };
    for (const seed of [1, 2, 3, 4, 5]) expect(fingerprint(tuning, seed)).toBe(fingerprint(T29, seed));
  });
});
