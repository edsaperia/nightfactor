/**
 * The organic peel (drawing only; Ed, 2026-12-06): the lane change runs through the formation as a
 * wave by each rider's place, each rider with its own steady reflexes, reacting to the rider ahead,
 * on its own line, spread over longer for a bigger formation, within a cap. The pure parts.
 */
import { describe, expect, it } from 'vitest';
import {
  ORGANIC, peelBias, peelEagerness, peelLatest, peelLeader, peelReflex, peelSpread, planPeel, riderHash,
} from '../src/render/peel';

const LW = 2.6;
const DT = 1 / 60;

/** A formation as the view lays it out: `packs[i]` riders in lane i, two abreast, rows 1.75 m apart. */
function formation(packs: number[]) {
  const x: number[] = [];
  const z: number[] = [];
  const id: number[] = [];
  packs.forEach((n, lane) => {
    for (let k = 0; k < n; k++) {
      const alone = k === n - 1 && n % 2 === 1;
      x.push(lane * LW + (alone ? 0 : k % 2 ? 0.44 : -0.44));
      z.push(Math.floor(k / 2) * 1.75 + (alone ? 0 : (k % 2) * 0.22));
      id.push(1000 + 7919 * x.length);
    }
  });
  return { x, z, id, n: x.length };
}

function plan(packs: number[], dir: number, o = ORGANIC) {
  const f = formation(packs);
  const start: number[] = new Array(f.n).fill(0);
  planPeel(f.x, f.z, f.id, f.n, dir, o, start);
  return { ...f, start };
}

const still = { ...ORGANIC, reflex: 0, follow: 0, react: 0 };

describe('the ripple: order follows position', () => {
  it('with no reflexes, a rider nearer the side of travel (or further forward) never sets off later', () => {
    for (const dir of [1, -1]) {
      const p = plan([4, 2, 8, 1, 3], dir, still);
      for (let i = 0; i < p.n; i++) {
        for (let j = 0; j < p.n; j++) {
          if (dir * p.x[i] >= dir * p.x[j] && p.z[i] <= p.z[j]) expect(p.start[i]).toBeLessThanOrEqual(p.start[j] + 1e-12);
        }
      }
    }
  });

  it('runs from the side of travel: the edge rider at the front goes first, the far back rider last', () => {
    const p = plan([2, 2, 2], 1, still);
    const first = p.start.indexOf(Math.min(...p.start));
    const last = p.start.indexOf(Math.max(...p.start));
    expect(p.x[first]).toBe(Math.max(...p.x));
    expect(p.x[last]).toBe(Math.min(...p.x));
  });

  it('a pack is not one block: riders of one column set off at different times, front first', () => {
    const p = plan([8], 1, still);
    // the near column (x = +0.44): four riders, each later than the one in front
    const col = p.start.filter((_, i) => p.x[i] > 0);
    expect(new Set(col).size).toBe(4);
    for (let k = 1; k < col.length; k++) expect(col[k]).toBeGreaterThan(col[k - 1]);
  });

  it('with reflexes, the start still follows position on the whole', () => {
    const p = plan([2, 2, 2, 2, 2, 2, 2, 2], 1);
    // rank correlation between distance from the side of travel and start time
    const n = p.n;
    const rank = (a: number[]) => { const o = a.map((v, i) => [v, i]).sort((u, v) => u[0] - v[0]); const r = new Array(n); o.forEach(([, i], k) => (r[i] = k)); return r; };
    const ra = rank(p.x.map((x) => -x));
    const rs = rank(p.start);
    let d2 = 0;
    for (let i = 0; i < n; i++) d2 += (ra[i] - rs[i]) ** 2;
    const rho = 1 - (6 * d2) / (n * (n * n - 1));
    expect(rho).toBeGreaterThan(0.85);
  });
});

describe('reflexes: stable per rider', () => {
  it('the same rider gets the same reflex, eagerness and line every time', () => {
    for (const id of [1, 42, 123456789, 999999999]) {
      expect(peelReflex(id, 0.05)).toBe(peelReflex(id, 0.05));
      expect(peelEagerness(id, 0.2)).toBe(peelEagerness(id, 0.2));
      expect(peelBias(id, 0.06, 1)).toBe(peelBias(id, 0.06, 1));
    }
  });

  it('differ between riders, within their ranges', () => {
    const reflexes = new Set<number>();
    for (let id = 0; id < 200; id++) {
      const r = peelReflex(id * 7 + 3, 0.05);
      const e = peelEagerness(id * 7 + 3, 0.2);
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThan(0.05);
      expect(e).toBeGreaterThanOrEqual(0.8);
      expect(e).toBeLessThanOrEqual(1.2);
      reflexes.add(r);
    }
    expect(reflexes.size).toBeGreaterThan(190);
    // spread out, not bunched: some quick, some slow
    const hs = Array.from({ length: 1000 }, (_, i) => riderHash(i, 1));
    expect(hs.filter((h) => h < 0.25).length).toBeGreaterThan(180);
    expect(hs.filter((h) => h > 0.75).length).toBeGreaterThan(180);
  });

  it('the same formation plans the same peel twice', () => {
    expect(plan([4, 3, 2], -1).start).toEqual(plan([4, 3, 2], -1).start);
  });
});

describe('following the rider ahead', () => {
  it('nobody sets off before the rider they react to', () => {
    const p = plan([4, 2, 8, 1, 3, 6], 1);
    let led = 0;
    for (let i = 0; i < p.n; i++) {
      const j = peelLeader(i);
      if (j < 0) continue;
      led++;
      expect(p.x[j]).toBeGreaterThan(p.x[i]);
      expect(p.start[i]).toBeGreaterThanOrEqual(p.start[j] - 1e-12);
    }
    expect(led).toBeGreaterThan(p.n / 2);
  });

  it('a slow rider holds up the ones behind it', () => {
    const base = plan([1, 1, 1, 1], -1, { ...ORGANIC, follow: 0 }).start;
    const chained = plan([1, 1, 1, 1], -1, { ...ORGANIC, follow: 0.8 }).start;
    // the leader is unchanged; everyone after carries on some of the lateness before them
    expect(chained[0]).toBeCloseTo(base[0], 12);
    for (let i = 1; i < 4; i++) expect(chained[i]).toBeGreaterThanOrEqual(base[i] - 1e-12);
    expect(chained[3]).toBeGreaterThan(base[3]);
  });
});

describe('spread by size', () => {
  it('grows with the number of riders', () => {
    let was = 0;
    for (const n of [2, 3, 4, 6, 8, 12, 16, 24, 32, 53]) {
      const s = peelSpread(n, ORGANIC.spreadMax, ORGANIC.grow);
      expect(s).toBeGreaterThan(was);
      was = s;
    }
    expect(peelSpread(1, ORGANIC.spreadMax, ORGANIC.grow)).toBe(0);
  });

  it('is capped, and the last rider never sets off later than the cap allows', () => {
    expect(peelSpread(1000, ORGANIC.spreadMax, ORGANIC.grow)).toBeLessThanOrEqual(ORGANIC.spreadMax);
    for (const packs of [[2], [1, 1, 1, 1, 1, 1], [2, 2, 2, 2, 2, 2, 2, 2], [32, 1, 1, 1, 9, 9], [53]]) {
      const p = plan(packs, 1);
      expect(Math.max(...p.start)).toBeLessThanOrEqual(peelLatest(p.n, ORGANIC) + 1e-12);
      expect(Math.max(...p.start)).toBeLessThanOrEqual(ORGANIC.spreadMax + ORGANIC.reflex / (1 - ORGANIC.follow) + 1e-12);
      expect(Math.min(...p.start)).toBeGreaterThanOrEqual(0);
    }
  });

  it('a big formation peels over clearly longer than a small one', () => {
    const span = (packs: number[]) => { const s = plan(packs, 1, still).start; return Math.max(...s) - Math.min(...s); };
    expect(span([1, 1])).toBeGreaterThan(0.06);
    expect(span([2, 2, 2, 2, 2, 2, 2, 2])).toBeGreaterThan(2 * span([1, 1]));
    expect(span([2, 2, 2, 2, 2, 2, 2, 2])).toBeGreaterThan(span([1, 1, 1]));
  });

  it('plans 53 riders without allocating beyond its scratch (a plain call works and is quick)', () => {
    const t = performance.now();
    for (let k = 0; k < 200; k++) plan([16, 16, 9, 9, 3], k % 2 ? 1 : -1);
    expect((performance.now() - t) / 200).toBeLessThan(2);
  });
});

describe('varied lines stay inside the limits', () => {
  it('never more than `lines` of a lane wide or tight, and nothing once the line has stopped', () => {
    for (let id = 0; id < 500; id++) {
      for (const m of [0, 0.3, 1, 2.5]) expect(Math.abs(peelBias(id, ORGANIC.lines, m))).toBeLessThanOrEqual(ORGANIC.lines + 1e-12);
      expect(Math.abs(peelBias(id, ORGANIC.lines, 0))).toBe(0);
    }
    expect(ORGANIC.lines).toBeLessThanOrEqual(0.25);
  });

  it('a rider on its own line and pull, followed as the view does, never runs past its new lane by more than a tenth of a lane', () => {
    // the view's trail: a critically damped spring after the line (carrying 0.8 of its speed), chasing the line plus the rider's bias
    const T = 0.18;
    for (let id = 0; id < 300; id++) {
      const pull = 24 * peelEagerness(id, ORGANIC.eager);
      for (const lanes of [1, 3]) {
        const goal = lanes * LW;
        let lag = 0;
        let v = 0;
        let worst = 0;
        let line = 0;
        for (let t = 0; t < 2; t += DT) {
          const move = Math.min(goal - line, (LW / T) * DT);
          line += move;
          const moving = move / DT * T / LW;
          const rest = -Math.sign(move) * peelBias(id, ORGANIC.lines, moving) * LW;
          const n = Math.ceil(DT / 0.004);
          const h = DT / n;
          for (let i = 0; i < n; i++) {
            v += (-pull * pull * (lag - rest) - 2 * pull * (v - (move / DT) * 0.8)) * h;
            lag += v * h - move / n;
          }
          worst = Math.max(worst, line + lag - goal);
        }
        expect(worst / LW).toBeLessThanOrEqual(0.1);
        expect(Math.abs(line + lag - goal)).toBeLessThan(0.01 * LW);
      }
    }
  });
});
