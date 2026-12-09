/**
 * Clearly individual riders (drawing only; Ed, 2026-12-08, question 534): each rider's own swing size and
 * timing, reaction delay, lean and drop back, a pack's riders a bike's gap apart, all from its identity,
 * shrinking back to the shared tight line near danger, and exactly today's with the knob at 0. The pure parts.
 */
import { describe, expect, it } from 'vitest';
import { LaneBody, LEAN_CAP, MASS, springTo, sweepStep } from '../src/render/laneMass';
import { ORGANIC, planPeel } from '../src/render/peel';
import {
  riderLean, riderSwingLanes, type RiderTraits, riderTraits, spreadPacks, VARIETY, varietyAmount, varietyReflex,
} from '../src/render/riderVariety';

const DT = 1 / 60;
const LANE = 3;
const ids = Array.from({ length: 400 }, (_, i) => Math.floor(1e9 * ((i * 0.6180339887) % 1)) + i);
const fresh = (): RiderTraits => ({ swing: 0, omega: 0, lean: 0, drop: 0 });

describe('the knob at 0 is exactly today', () => {
  it('every trait is exactly 1, the reflex the organic peel\'s, the packs where they are', () => {
    for (const id of ids) {
      const t = riderTraits(id, 0, fresh());
      expect(t).toEqual({ swing: 1, omega: 1, lean: 1, drop: 1 });
    }
    expect(varietyAmount(0, 0)).toBe(0);
    expect(varietyReflex(ORGANIC.reflex, 0)).toBe(ORGANIC.reflex);
    const x = [0, 0.44, -0.44, 3, 3.44];
    const out: number[] = [];
    spreadPacks(x, [0, 0, 1.75, 0, 0], [0, 0, 0, 1, 1], x.length, 1, LANE, 0, out);
    expect(out).toEqual(x);
  });

  it('the swing at trait 1 is the shared swing exactly, and the lean untouched', () => {
    for (const calm of [1, 0.7, 0.4]) {
      for (const swing of [0, 0.3, 0.7, 1.2]) {
        const shared = swing > 0 ? MASS.swing.line * Math.min(0.25, swing / LANE) * calm : 0;
        expect(riderSwingLanes(swing, 1, LANE, MASS.swing.line, calm)).toBe(shared);
      }
    }
    for (const lean of [-0.5, -0.2, 0, 0.1, 0.36, 0.5]) expect(riderLean(lean, 1, LEAN_CAP)).toBe(lean);
  });

  it('the sweep with its own timing at the shared stiffness is the sweep as before', () => {
    const a = { x: 0, v: 0 };
    const b = { x: 0, v: 0 };
    for (let f = 0; f < 120; f++) {
      sweepStep(a, 1, 1 / 0.18, 75, 29, DT, MASS.glide.tail, 58, 0.2);
      sweepStep(b, 1, 1 / 0.18, 75, 29, DT, MASS.glide.tail, 58, 0.2, MASS.swing.omega);
      expect(b.x).toBe(a.x);
    }
  });
});

describe('each rider its own, in range, the same every time', () => {
  it('stays within its ranges at the knob at 1, and uses them', () => {
    const t = fresh();
    for (const [k, r] of [['swing', VARIETY.swing], ['omega', VARIETY.omega], ['lean', VARIETY.lean], ['drop', VARIETY.drop]] as const) {
      const vals = ids.map((id) => riderTraits(id, 1, t)[k]);
      expect(Math.min(...vals)).toBeGreaterThanOrEqual(1 - r);
      expect(Math.max(...vals)).toBeLessThanOrEqual(1 + r);
      // clearly individual: the riders fill most of the range, not a sliver of it
      expect(Math.max(...vals) - Math.min(...vals)).toBeGreaterThan(1.6 * r);
    }
    expect(VARIETY.swing).toBeCloseTo(0.35);
    expect(VARIETY.omega).toBeCloseTo(0.25);
    expect(VARIETY.lean).toBeCloseTo(0.2);
    expect(varietyReflex(ORGANIC.reflex, 1)).toBeCloseTo(0.15);
  });

  it('is the same for the same rider every frame, and differs between the traits of one rider', () => {
    for (const id of ids.slice(0, 50)) {
      const a = riderTraits(id, 1, fresh());
      const b = riderTraits(id, 1, fresh());
      expect(b).toEqual(a);
    }
    // the swing size and the timing are not the same draw: a big swing is not always a slow one
    const t = fresh();
    const pairs = ids.map((id) => { riderTraits(id, 1, t); return [t.swing - 1, t.omega - 1]; });
    const corr = pairs.reduce((s, [a, b]) => s + a * b, 0) / Math.sqrt(pairs.reduce((s, [a]) => s + a * a, 0) * pairs.reduce((s, [, b]) => s + b * b, 0));
    expect(Math.abs(corr)).toBeLessThan(0.2);
  });

  it('a stronger lean never passes the lean cap', () => {
    for (const lean of [-LEAN_CAP, -0.3, 0.3, LEAN_CAP]) {
      expect(Math.abs(riderLean(lean, 1 + VARIETY.lean, LEAN_CAP))).toBeLessThanOrEqual(LEAN_CAP);
    }
  });
});

describe('danger shrinks it back to the gang\'s tight line', () => {
  it('the amount falls as danger rises, to nothing in full danger', () => {
    let was = Infinity;
    for (let tight = 0; tight <= 1.0001; tight += 0.1) {
      const a = varietyAmount(1, tight);
      expect(a).toBeLessThanOrEqual(was);
      was = a;
    }
    expect(varietyAmount(1, 1)).toBe(0);
    expect(varietyAmount(1, 0)).toBe(1);
  });

  it('half the danger, every trait half as far from 1; full danger, exactly 1', () => {
    for (const id of ids.slice(0, 50)) {
      const full = riderTraits(id, varietyAmount(1, 0), fresh());
      const half = riderTraits(id, varietyAmount(1, 0.5), fresh());
      const none = riderTraits(id, varietyAmount(1, 1), fresh());
      for (const k of ['swing', 'omega', 'lean', 'drop'] as const) {
        expect(half[k] - 1).toBeCloseTo((full[k] - 1) / 2, 12);
        expect(none[k]).toBe(1);
      }
    }
  });
});

describe('each rider\'s own swing (as the View runs it, on 3 m lanes)', () => {
  const vmax = 1 / 0.18;
  const accel = MASS.sweep.accel / 2.4;
  const brake = MASS.sweep.brake / 2.4;
  const firm = MASS.glide.brake / 2.4;

  function run(trait: { swing: number; omega: number }, presses = [0], seconds = 2.5) {
    const s = { x: 0, v: 0 };
    let line = 0;
    let goal = 0;
    let next = 0;
    const swing = riderSwingLanes(0.7, trait.swing, LANE, MASS.swing.line, 1, trait.omega);
    const out: { t: number; line: number; goal: number; x: number }[] = [];
    for (let f = 0; f * DT <= seconds; f++) {
      const t = f * DT;
      while (next < presses.length && presses[next] <= t + 1e-9) {
        goal += 1;
        next++;
      }
      line = Math.min(goal, line + vmax * DT);
      sweepStep(s, goal, vmax, accel, brake, DT, MASS.glide.tail, firm, swing, MASS.swing.omega * trait.omega);
      out.push({ t, line, goal, x: s.x });
    }
    return out;
  }
  /** The bike as drawn: the peel's spring chasing the line (stiffer or softer for an eager rider), and the bike's own mass. */
  function drawn(line: number[], pull: number): number[] {
    const s = { x: 0, v: 0 };
    const body = new LaneBody();
    let was = 0;
    return line.map((x, i) => {
      const v = i ? (x - line[i - 1]) / DT : 0;
      springTo(s, x, v * 0.8, pull, 1, DT);
      const p = s.x;
      const out = p + body.step(DT, i ? p - was : 0, MASS.glide.overshoot, MASS.overshoot.limit * LANE, LANE, MASS.glide.zeta);
      was = p;
      return out;
    });
  }
  const extremes = [
    { swing: 1, omega: 1 + VARIETY.omega },
    { swing: 1 - VARIETY.swing, omega: 1 - VARIETY.omega },
    { swing: 1 - VARIETY.swing, omega: 1 + VARIETY.omega },
    { swing: 1 + VARIETY.swing, omega: 1 - VARIETY.omega },
    { swing: 1 + VARIETY.swing, omega: 1 + VARIETY.omega },
  ];

  it('the riders swing clearly different amounts, at clearly different times', () => {
    const peaks = extremes.map((tr) => {
      const rows = run(tr);
      const peak = Math.max(...rows.map((r) => r.x));
      return { size: (peak - 1) * LANE, t: rows.find((r) => r.x === peak)!.t };
    });
    const sizes = peaks.map((p) => p.size);
    const times = peaks.map((p) => p.t);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeGreaterThan(0.2);
    expect(Math.max(...times) - Math.min(...times)).toBeGreaterThan(0.06);
    // about 45 to 95 cm about the gang's 70 (question 535): past the quarter lane for the biggest
    expect(Math.min(...sizes)).toBeGreaterThan(0.35);
    expect(Math.min(...sizes)).toBeLessThan(0.55);
    expect(Math.max(...sizes)).toBeGreaterThan(0.75); // the line the rider chases: as drawn it carries about 15% further
    expect(Math.max(...sizes)).toBeLessThan(VARIETY.third * LANE);
  });

  it('no rider, drawn, swings more than a third of a lane past the centre (question 535), nor crosses back past it', () => {
    let most = 0;
    for (const tr of extremes) {
      for (const pull of [24 * (1 - ORGANIC.eager), 24, 24 * (1 + ORGANIC.eager)]) {
        for (const presses of [[0], [0, 0.2, 0.4]]) {
          const rows = run(tr, presses);
          const d = drawn(rows.map((r) => r.x * LANE), pull);
          // (On the way across a bike may trail the line, as the peel lets it; past it, only the swing.)
          const end = presses.length * LANE;
          expect(Math.max(...d) - end).toBeLessThanOrEqual(VARIETY.third * LANE);
          if (tr.swing > 1 && presses.length === 1) most = Math.max(most, Math.max(...d) - end);
          expect(Math.max(...rows.map((r) => Math.abs(r.x - r.line)))).toBeLessThan(VARIETY.third);
          const peakAt = d.indexOf(Math.max(...d));
          expect(Math.min(...d.slice(peakAt))).toBeGreaterThan(end - 0.03);
        }
      }
    }
    // the biggest swinger, as drawn, goes well past the quarter lane (75 cm): about 95 cm
    expect(most).toBeGreaterThan(0.88);
  });

  it('a run of presses is still one sweep for every rider: it never stops between lanes', () => {
    for (const tr of extremes) {
      const rows = run(tr, [0, 0.2, 0.4]);
      const end = rows.findIndex((r) => r.x >= 3);
      for (let i = 1; i <= end; i++) expect(rows[i].x).toBeGreaterThan(rows[i - 1].x);
      // no swing past lane 1 or 2 while the run goes on (under 8 cm, the biggest swinger, the frame the next press lands)
      expect(Math.max(...rows.filter((r) => r.t < 0.4).map((r) => (r.x - r.goal) * LANE))).toBeLessThan(0.08);
      expect(rows[rows.length - 1].x).toBeCloseTo(3, 2);
    }
  });
});

describe('a pack\'s riders set off a full bike\'s gap apart', () => {
  /** packs[i] riders in lane i, two abreast, rows 1.75 m apart (as test/peelOrganic.test.ts lays them out). */
  function formation(packs: number[]) {
    const x: number[] = [];
    const z: number[] = [];
    const id: number[] = [];
    const lane: number[] = [];
    packs.forEach((n, l) => {
      for (let k = 0; k < n; k++) {
        const alone = k === n - 1 && n % 2 === 1;
        x.push(l * LANE + (alone ? 0 : k % 2 ? 0.44 : -0.44));
        z.push(Math.floor(k / 2) * 1.75 + (alone ? 0 : (k % 2) * 0.22));
        id.push(1000 + 7919 * x.length);
        lane.push(l);
      }
    });
    return { x, z, id, lane, n: x.length };
  }
  const still = { ...ORGANIC, reflex: 0, follow: 0, react: 0 };
  function plan(packs: number[], amount: number) {
    const f = formation(packs);
    const at: number[] = [];
    spreadPacks(f.x, f.z, f.lane, f.n, -1, LANE, amount, at);
    const start: number[] = new Array(f.n).fill(0);
    planPeel(at, f.z, f.id, f.n, -1, still, start);
    return { ...f, start };
  }

  it('in a mixed formation, the riders of a pack are as far apart as the bikes in the lanes beside it', () => {
    // 12 = 2² × 3, laid out as a bike, a pack of three, a bike; heading left (towards lane 0).
    const before = plan([1, 3, 1], 0);
    const after = plan([1, 3, 1], 1);
    const pack = (p: typeof after) => p.start.filter((_, i) => p.lane[i] === 1).sort((a, b) => a - b);
    const gaps = (s: number[]) => s.slice(1).map((v, i) => v - s[i]);
    // before: the pack's riders set off almost together, well inside one bike's gap
    const b = pack(before);
    expect(before.start[0]).toBe(0);
    // after: one after another, each a bike's gap on, and the bike beyond after the whole pack
    const a = pack(after);
    const g = gaps([after.start[0], ...a, after.start[after.n - 1]]);
    const mean = g.reduce((s, v) => s + v, 0) / g.length;
    for (const v of g) {
      expect(v).toBeGreaterThan(0.6 * mean);
      expect(v).toBeLessThan(1.5 * mean);
    }
    // before, by contrast, the pack's riders went well inside the gap from the bike beside them to the pack
    expect(Math.max(...gaps(b))).toBeLessThan(0.5 * (b[0] - before.start[0]));
  });

  it('keeps the ripple\'s order: the side of travel first, and nothing later than the cap', () => {
    const p = plan([2, 3, 1, 2], 1);
    expect(Math.max(...p.start)).toBeLessThanOrEqual(ORGANIC.spreadMax + 1e-9);
    const firstOf = (l: number) => Math.min(...p.start.filter((_, i) => p.lane[i] === l));
    for (let l = 1; l < 4; l++) expect(firstOf(l)).toBeGreaterThan(firstOf(l - 1));
  });
});
