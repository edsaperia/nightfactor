/**
 * Lane changes with mass (drawing only): the pure parts. The rules move the formation a lane in
 * `laneChangeTime` at a steady rate; these decide how the bikes are drawn on top of that: the sweep
 * (a line that carries its speed through a run of lane changes), the overshoot and settle, the
 * springier lean with its counter-steer flick, and the rider's body lagging the bike.
 */
import { describe, expect, it } from 'vitest';
import { LaneBody, MASS, RiderBody, softLimit, springTo, sweepStep } from '../src/render/laneMass';

const LW = 2.4;
const CHANGE = 0.18;
const V = LW / CHANGE;
const DT = 1 / 60;

/** The rules' line, as the sim moves it: a steady rate towards the lane asked for. */
function rulesLine(presses: number[], dir: number, seconds: number): { t: number; line: number; goal: number }[] {
  const out: { t: number; line: number; goal: number }[] = [];
  let line = 0;
  let goal = 0;
  let next = 0;
  for (let f = 0; f * DT <= seconds; f++) {
    const t = f * DT;
    while (next < presses.length && presses[next] <= t + 1e-9) {
      goal += dir * LW;
      next++;
    }
    const step = V * DT;
    line += Math.max(-step, Math.min(step, goal - line));
    out.push({ t, line, goal });
  }
  return out;
}

describe('springTo', () => {
  it('settles on its target', () => {
    const s = { x: 0, v: 0 };
    for (let i = 0; i < 120; i++) springTo(s, 1, 0, 20, 1, DT);
    expect(s.x).toBeCloseTo(1, 4);
    expect(Math.abs(s.v)).toBeLessThan(1e-3);
  });

  it('never passes the target when critically damped', () => {
    const s = { x: 0, v: 0 };
    let most = 0;
    for (let i = 0; i < 120; i++) {
      springTo(s, 1, 0, 20, 1, DT);
      most = Math.max(most, s.x);
    }
    expect(most).toBeLessThanOrEqual(1 + 1e-6);
  });

  it('runs past and springs back when underdamped, by about the textbook amount', () => {
    const zeta = 0.5;
    const s = { x: 0, v: 0 };
    let most = 0;
    for (let i = 0; i < 120; i++) {
      springTo(s, 1, 0, 20, zeta, DT);
      most = Math.max(most, s.x);
    }
    const textbook = Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta * zeta));
    expect(most - 1).toBeGreaterThan(textbook * 0.85);
    expect(most - 1).toBeLessThan(textbook * 1.15);
  });

  it('is steady whatever the frame length', () => {
    const a = { x: 0, v: 0 };
    const b = { x: 0, v: 0 };
    for (let i = 0; i < 60; i++) springTo(a, 1, 0, 30, 0.6, DT);
    for (let i = 0; i < 6; i++) springTo(b, 1, 0, 30, 0.6, 10 * DT);
    expect(b.x).toBeCloseTo(a.x, 2);
  });
});

describe('softLimit', () => {
  it('leaves small values alone and never passes the limit', () => {
    expect(softLimit(0.01, 0.24)).toBeCloseTo(0.01, 3);
    expect(Math.abs(softLimit(5, 0.24))).toBeLessThanOrEqual(0.24);
    expect(softLimit(-5, 0.24)).toBeLessThan(0);
    expect(softLimit(1, 0)).toBe(0);
  });
});

describe('sweepStep (the drawn line through a run of lane changes)', () => {
  const vmax = V;
  const accel = MASS.sweep.accel;
  const brake = MASS.sweep.brake;

  function sweep(presses: number[], seconds = 1.6) {
    const s = { x: 0, v: 0 };
    return rulesLine(presses, -1, seconds).map((r) => {
      sweepStep(s, r.goal, vmax, accel, brake, DT);
      return { ...r, x: s.x, v: s.v };
    });
  }

  it('reaches the lane asked for exactly, without running past it', () => {
    const rows = sweep([0]);
    const last = rows[rows.length - 1];
    expect(last.x).toBeCloseTo(-LW, 6);
    expect(last.v).toBe(0);
    expect(Math.min(...rows.map((r) => r.x))).toBeGreaterThanOrEqual(-LW - 1e-9);
  });

  it('never goes faster than the rules do, nor changes speed harder than its limit', () => {
    const rows = sweep([0, 0.25, 0.5]);
    let prev = 0;
    for (const r of rows) {
      expect(Math.abs(r.v)).toBeLessThanOrEqual(vmax + 1e-9);
      expect(Math.abs(r.v - prev)).toBeLessThanOrEqual(Math.max(accel, brake) * DT + 1e-6);
      prev = r.v;
    }
  });

  it('carries its speed through presses up to a quarter second apart: one sweep, no stop between lanes', () => {
    for (const gap of [0.07, 0.15, 0.2, 0.25]) {
      const rows = sweep([0, gap, 2 * gap]);
      // (not counting the first few hundredths of a second and the last few centimetres, where any start and stop is slow)
      const moving = rows.filter((r) => r.t > 0.05 && r.x > -3 * LW + 0.15);
      // The rules' line stops between presses this far apart (it crosses a lane in 0.18 s)...
      if (gap > CHANGE + DT) expect(rulesLine([0, gap, 2 * gap], -1, 1).some((r, i, a) => i > 0 && r.t > 0.02 && r.t < 2 * gap && r.line === a[i - 1].line)).toBe(true);
      // ...the sweep never does.
      const slowest = Math.min(...moving.map((r) => Math.abs(r.v)));
      expect(slowest, `presses ${gap} s apart`).toBeGreaterThan(0.25 * vmax);
    }
  });

  it('stays close to the rules line: within 0.3 of a lane in any run of presses', () => {
    for (const presses of [[0], [0, 0.07], [0, 0.07, 0.14], [0, 0.15, 0.3], [0, 0.25, 0.5], [0, 0.3, 0.6], [0, 0.1, 0.4, 0.45]]) {
      const worst = Math.max(...sweep(presses).map((r) => Math.abs(r.x - r.line)));
      expect(worst / LW, `presses ${presses}`).toBeLessThan(0.3);
    }
  });

  it('turns back when the player does', () => {
    const s = { x: 0, v: 0 };
    for (let i = 0; i < 6; i++) sweepStep(s, -LW, vmax, accel, brake, DT);
    for (let i = 0; i < 90; i++) sweepStep(s, 0, vmax, accel, brake, DT);
    expect(s.x).toBeCloseTo(0, 6);
  });
});

/** A bike's place in a lane change as the peel draws it: the line, followed on a stiff critically damped spring. */
function peelPath(line: number[], omega = 24): number[] {
  const s = { x: 0, v: 0 };
  return line.map((x, i) => {
    const v = i ? (x - line[i - 1]) / DT : 0;
    springTo(s, x, v * 0.8, omega, 1, DT);
    return s.x;
  });
}

describe('sweepStep with the glide into the lane (Ed: "the bikes can take longer to centre in the lane")', () => {
  // In lanes, as the View runs it: a lane in 0.18 s, the sweep's accel and brake, the glide's firmer brake.
  const vmax = 1 / CHANGE;
  const accel = MASS.sweep.accel / LW;
  const brake = MASS.sweep.brake / LW;
  const firm = MASS.glide.brake / LW;

  function run(tail: number, presses = [0], seconds = 1.5) {
    const s = { x: 0, v: 0 };
    let line = 0;
    let goal = 0;
    let next = 0;
    const out: { t: number; line: number; x: number }[] = [];
    for (let f = 0; f * DT <= seconds; f++) {
      const t = f * DT;
      while (next < presses.length && presses[next] <= t + 1e-9) {
        goal += 1;
        next++;
      }
      line = Math.min(goal, line + vmax * DT);
      sweepStep(s, goal, vmax, accel, brake, DT, tail, firm);
      out.push({ t, line, x: s.x });
    }
    return out;
  }
  const at = (rows: { t: number; x: number }[], t: number) => rows[Math.round(t / DT)].x;

  it('gets most of the way across as fast as the rules, then glides the last part into the centre', () => {
    const rows = run(MASS.glide.tail);
    // within a quarter of a lane of the rules' line all the way
    expect(Math.max(...rows.map((r) => r.line - r.x))).toBeLessThan(0.25);
    // most of the way across by the time the rules have finished (0.18 s) and just after
    expect(at(rows, 0.25)).toBeGreaterThan(0.75);
    // but not yet centred at 0.4 s: it takes its time over the last part...
    expect(1 - at(rows, 0.4)).toBeGreaterThan(0.03);
    // ...settled within about 0.8 s, never past the centre, stopped on it at the end
    expect(1 - at(rows, 0.8)).toBeLessThan(0.02);
    expect(Math.max(...rows.map((r) => r.x))).toBeLessThanOrEqual(1);
    expect(rows[rows.length - 1].x).toBe(1);
  });

  it('without the glide it snaps into the centre much sooner', () => {
    const snap = run(0);
    const glide = run(MASS.glide.tail);
    expect(1 - at(snap, 0.4)).toBeLessThan(0.005);
    expect(1 - at(glide, 0.4)).toBeGreaterThan(5 * (1 - at(snap, 0.4)));
  });

  it('a run of presses 0.2 s apart is still one sweep: it never stops between lanes', () => {
    const rows = run(MASS.glide.tail, [0, 0.2, 0.4], 0.6);
    for (let i = 1; i < rows.length; i++) expect(rows[i].x).toBeGreaterThan(rows[i - 1].x);
    expect(Math.max(...rows.map((r) => r.line - r.x))).toBeLessThan(0.3);
  });
});

describe('sweepStep with the swing past the centre (Ed, 2026-12-08, question 531: about 70 cm)', () => {
  // In lanes, as the View runs it on 3 m lanes: a lane in 0.18 s, the sweep's accel and brake, the glide's firmer brake.
  const vmax = 1 / CHANGE;
  const accel = MASS.sweep.accel / LW;
  const brake = MASS.sweep.brake / LW;
  const firm = MASS.glide.brake / LW;
  const LANE = 3;
  const SWING = 0.7 / LANE;

  function run(swing: number, presses = [0], seconds = 2) {
    const s = { x: 0, v: 0 };
    let line = 0;
    let goal = 0;
    let next = 0;
    const out: { t: number; line: number; goal: number; x: number }[] = [];
    for (let f = 0; f * DT <= seconds; f++) {
      const t = f * DT;
      while (next < presses.length && presses[next] <= t + 1e-9) {
        goal += 1;
        next++;
      }
      line = Math.min(goal, line + vmax * DT);
      sweepStep(s, goal, vmax, accel, brake, DT, MASS.glide.tail, firm, swing);
      out.push({ t, line, goal, x: s.x });
    }
    return out;
  }
  const at = (rows: { t: number; x: number }[], t: number) => rows[Math.round(t / DT)].x;

  it('carries on about 70 cm past the new centre, then curves back once, settled by about 1.2 s', () => {
    const rows = run(SWING);
    const peak = Math.max(...rows.map((r) => r.x));
    expect((peak - 1) * LANE).toBeGreaterThan(0.6);
    expect((peak - 1) * LANE).toBeLessThan(0.75);
    // the peak soon after the rules' line has stopped (0.18 s): one swing out, not a long drift
    const tPeak = rows.find((r) => r.x === peak)!.t;
    expect(tPeak).toBeGreaterThan(0.25);
    expect(tPeak).toBeLessThan(0.45);
    // a single arc back: after the peak it only comes back, and never crosses the centre again
    const after = rows.filter((r) => r.t >= tPeak);
    for (let i = 1; i < after.length; i++) expect(after[i].x).toBeLessThanOrEqual(after[i - 1].x + 1e-12);
    expect(Math.min(...after.map((r) => r.x))).toBeGreaterThanOrEqual(1 - 0.02 / LANE);
    // slow, not a snap: still well out at 0.6 s; back to within a few centimetres by 1.2 s
    expect((at(rows, 0.6) - 1) * LANE).toBeGreaterThan(0.25);
    expect(Math.abs(at(rows, 1.2) - 1) * LANE).toBeLessThan(0.03);
    expect(rows[rows.length - 1].x).toBeCloseTo(1, 3);
  });

  it('keeps within a quarter of a lane of the rules\' line all the way', () => {
    for (const presses of [[0], [0, 0.2, 0.4]]) {
      const rows = run(SWING, presses);
      expect(Math.max(...rows.map((r) => Math.abs(r.x - r.line)))).toBeLessThan(0.25);
    }
  });

  it('a run of presses 0.2 s apart is one sweep: it never stops between lanes, and swings only at the end', () => {
    const rows = run(SWING, [0, 0.2, 0.4]);
    const end = rows.findIndex((r) => r.x >= 3);
    for (let i = 1; i <= end; i++) expect(rows[i].x).toBeGreaterThan(rows[i - 1].x);
    // no swing past lane 1 or 2 while the run goes on (at most a centimetre or so, the frame the next press lands)
    expect(Math.max(...rows.filter((r) => r.t < 0.4).map((r) => (r.x - r.goal) * LANE))).toBeLessThan(0.02);
    expect((Math.max(...rows.map((r) => r.x)) - 3) * LANE).toBeGreaterThan(0.6);
  });

  it('as drawn (the line the View swings, the peel chasing it, the bike\'s own mass) about 70 cm past, once', () => {
    const line = run(MASS.swing.line * SWING).map((r) => r.x * LANE);
    const peel = peelPath(line);
    const body = new LaneBody();
    const drawn = peel.map((p, i) => p + body.step(DT, i ? p - peel[i - 1] : 0, MASS.glide.overshoot, MASS.overshoot.limit * LANE, LANE, MASS.glide.zeta));
    const peak = Math.max(...drawn);
    expect(peak - LANE).toBeGreaterThan(0.6);
    expect(peak - LANE).toBeLessThan(0.75);
    const after = drawn.slice(drawn.indexOf(peak));
    expect(Math.min(...after)).toBeGreaterThan(LANE - 0.02);
  });

  it('with the swing at 0 it is the glide exactly', () => {
    const a = run(0);
    const s = { x: 0, v: 0 };
    let goal = 0;
    a.forEach((r, f) => {
      if (f === 0) goal = 1;
      sweepStep(s, goal, vmax, accel, brake, DT, MASS.glide.tail, firm);
      expect(r.x).toBe(s.x);
    });
  });
});

describe('LaneBody: the overshoot and settle', () => {
  const limit = MASS.overshoot.limit * LW;

  function run(path: number[], gain = 1) {
    const b = new LaneBody();
    return path.map((p, i) => b.step(DT, i ? p - path[i - 1] : 0, gain, limit));
  }

  it('runs a few centimetres past the new lane and springs back, settled in about a third of a second', () => {
    const rows = rulesLine([0], -1, 1.5);
    const path = peelPath(rows.map((r) => r.line));
    const off = run(path);
    // Moving left (x falling): past the lane is further left, a negative offset.
    const past = Math.min(...off);
    expect(-past).toBeGreaterThan(0.05);
    expect(-past).toBeLessThanOrEqual(limit);
    // the line has stopped by 0.2 s; within about 0.3 s more the bike is back to within a centimetre
    const at = Math.round(0.6 / DT);
    expect(Math.max(...off.slice(at).map(Math.abs))).toBeLessThan(0.01);
  });

  it('holds back a little as it sets off: it has mass', () => {
    const path = peelPath(rulesLine([0], -1, 1).map((r) => r.line));
    const off = run(path);
    expect(Math.max(...off.slice(0, 8))).toBeGreaterThan(0.02);
  });

  it('never goes further from where the peel has it than its limit, however hard the move', () => {
    const jerky = Array.from({ length: 120 }, (_, i) => (i > 10 ? -3 * LW : 0));
    const off = run(jerky);
    expect(Math.max(...off.map(Math.abs))).toBeLessThanOrEqual(limit + 1e-12);
  });

  it('is nothing with the slider at 0', () => {
    const path = peelPath(rulesLine([0], -1, 1).map((r) => r.line));
    expect(run(path, 0).every((x) => x === 0)).toBe(true);
  });

  it('in a fast run across three lanes it moves one way all the way and runs past only once, at the end', () => {
    for (const gap of [0.07, 0.15, 0.2, 0.25]) {
      const rows = rulesLine([0, gap, 2 * gap], -1, 1.8);
      const s = { x: 0, v: 0 };
      const swept = rows.map((r) => (sweepStep(s, r.goal, V, MASS.sweep.accel, MASS.sweep.brake, DT), s.x));
      const path = peelPath(swept);
      const off = run(path);
      const drawn = path.map((p, i) => p + off[i]);
      const end = -3 * LW;
      const past = drawn.findIndex((x) => x < end);
      expect(past, `presses ${gap} s apart`).toBeGreaterThan(0);
      // never turning back (by more than a millimetre) on the way across...
      for (let i = 1; i < past; i++) expect(drawn[i] - drawn[i - 1], `presses ${gap} s apart, frame ${i}`).toBeLessThan(0.001);
      // ...then a few centimetres past the last lane, and back
      const most = end - Math.min(...drawn);
      expect(most).toBeGreaterThan(0.03);
      expect(Math.abs(drawn[drawn.length - 1] - end)).toBeLessThan(0.005);
    }
  });

  it('ignores the line jumping when the formation closes ranks (it is told how far the bike moved, not where it is)', () => {
    const b = new LaneBody();
    for (let i = 0; i < 30; i++) b.step(DT, 0, 1, limit);
    expect(b.offset).toBe(0);
  });
});

describe('LaneBody: the springier lean with a counter-steer flick', () => {
  /** lean through a single lane change to the left (velocity negative: lean into it is positive) */
  function leanThrough(amount: number) {
    const rows = rulesLine([0], -1, 1.5);
    const path = peelPath(rows.map((r) => r.line));
    const b = new LaneBody();
    const leans: number[] = [];
    path.forEach((p, i) => {
      const v = i ? (p - path[i - 1]) / DT : 0;
      leans.push(b.leanStep(DT, v, amount));
    });
    return leans;
  }

  it('flicks a touch away first, then leans deeper into the move', () => {
    const leans = leanThrough(1);
    const into = Math.max(...leans);
    const firstBig = leans.findIndex((l) => Math.abs(l) > 0.005);
    expect(leans[firstBig]).toBeLessThan(0);
    const away = -Math.min(...leans.slice(0, leans.indexOf(into)));
    expect(away).toBeGreaterThan(0.01);
    expect(away).toBeLessThan(0.3 * into);
    expect(into).toBeGreaterThan(0.15);
  });

  it('leans back past upright as it brakes into the lane, then settles with a small wobble', () => {
    const leans = leanThrough(1);
    const peak = leans.indexOf(Math.max(...leans));
    const back = -Math.min(...leans.slice(peak));
    expect(back).toBeGreaterThan(0.02);
    expect(back).toBeLessThan(0.5 * Math.max(...leans));
    expect(Math.abs(leans[leans.length - 1])).toBeLessThan(0.002);
  });

  it('with the slider at 0 is exactly the lean as it was: easing towards the speed, nothing more', () => {
    const rows = rulesLine([0], -1, 1);
    const path = peelPath(rows.map((r) => r.line));
    const b = new LaneBody();
    let old = 0;
    path.forEach((p, i) => {
      const v = i ? (p - path[i - 1]) / DT : 0;
      const target = Math.min(MASS.lean.max, Math.max(-MASS.lean.max, -v * 0.022));
      old += (target - old) * Math.min(1, DT * 14);
      expect(b.leanStep(DT, v, 0)).toBeCloseTo(old, 12);
    });
  });
});

describe('LaneBody: the real shape (question 529: lean from the acceleration, nose along the path)', () => {
  /** A smooth lane change of `T` seconds, moving right (+x): a cosine ease, sampled every frame. */
  function change(T: number, seconds: number): number[] {
    const out: number[] = [];
    for (let f = 0; f * DT <= seconds; f++) {
      const u = Math.min(1, (f * DT) / T);
      out.push((LW * (1 - Math.cos(Math.PI * u))) / 2);
    }
    return out;
  }
  function leans(path: number[], model = 1, calm = 0) {
    const b = new LaneBody();
    return path.map((x, i) => b.leanStep(DT, i ? (x - path[i - 1]) / DT : 0, 1, calm ? 0.1 : 1, calm ? 6 : 15, calm ? 1 : 0.4, model, calm));
  }

  for (const [name, T, calm] of [['quick', 0.3, 0], ['calm', 1.0, 1]] as const) {
    it(`${name}: leans into the move as it sets off, through upright mid-change, out the other way as it brakes`, () => {
      const path = change(T, T + 1);
      const lean = leans(path, 1, calm);
      const n = Math.round(T / DT);
      // Moving right, leaning in is a negative roll (rotation.z): the first part of the move leans in...
      const first = lean.slice(0, Math.round(n / 2));
      const second = lean.slice(Math.round(n / 2), n + Math.round(0.15 / DT));
      const peakIn = Math.min(...first);
      const peakOut = Math.max(...second);
      expect(peakIn).toBeLessThan(-0.15);
      // ...and the second leans out: the sign flips across the change (an S, not a lean held through it).
      expect(peakOut).toBeGreaterThan(0.15);
      // the deepest lean in comes in the first half, the deepest lean out in the second
      expect(lean.indexOf(peakIn)).toBeLessThan(lean.indexOf(peakOut));
      // near the middle (its fastest) it is far from either peak: close to upright
      const mid = Math.round(n / 2 + 0.06 / DT);
      expect(Math.abs(lean[mid])).toBeLessThan(0.5 * Math.max(-peakIn, peakOut));
      // within the cap, and upright again once in the new lane
      expect(Math.max(...lean.map(Math.abs))).toBeLessThanOrEqual(MASS.real.max + 1e-9);
      expect(Math.abs(lean[lean.length - 1])).toBeLessThan(0.02);
    });
  }

  it('the speed lean, by contrast, leans one way all through the move (model 0 is exactly as before)', () => {
    const path = change(0.3, 1.3);
    const before = leans(path, 0);
    const n = Math.round(0.3 / DT);
    expect(Math.max(...before.slice(0, n))).toBeLessThan(0.05);
    // and model 0 is the same number for number as calling it without a model at all
    const b = new LaneBody();
    const plain = path.map((x, i) => b.leanStep(DT, i ? (x - path[i - 1]) / DT : 0, 1));
    expect(before).toEqual(plain);
  });

  it('turns its nose along its path: into the move, within its cap, smaller at speed, straight again once there', () => {
    const run = (forward: number, v: number) => {
      const b = new LaneBody();
      const out: number[] = [];
      for (let i = 0; i < 30; i++) out.push(b.yawStep(DT, v, forward, 1));
      for (let i = 0; i < 60; i++) out.push(b.yawStep(DT, 0, forward, 1));
      return out;
    };
    // Moving right (+x): the nose turns right, a negative rotation.y.
    const slow = run(28, 3);
    expect(Math.min(...slow)).toBeLessThan(-0.08);
    expect(Math.min(...slow)).toBeGreaterThan(-Math.atan2(3, 28) - 1e-6);
    // a quick change's speed at 28 m/s would be 30 degrees: capped
    const quick = run(28, 16.7);
    expect(Math.min(...quick)).toBeGreaterThanOrEqual(-MASS.real.yawMax - 1e-9);
    expect(Math.min(...quick)).toBeLessThan(-0.6 * MASS.real.yawMax);
    // at 200 m/s the same move is a shallow line
    expect(Math.abs(Math.min(...run(200, 16.7)))).toBeLessThan(0.1);
    // straight again in the new lane, and nothing at all with the knob at 0
    expect(Math.abs(quick[quick.length - 1])).toBeLessThan(0.01);
    const off = new LaneBody();
    expect(off.yawStep(DT, 16.7, 28, 0)).toBe(0);
  });
});

describe('LaneBody: the drop back in a fast change, and the catch-up', () => {
  const run = (v: number, forward: number, amount = 1) => {
    const b = new LaneBody();
    const out: number[] = [];
    for (let i = 0; i < 12; i++) out.push(b.dropStep(DT, v, forward, amount));
    for (let i = 0; i < 90; i++) out.push(b.dropStep(DT, 0, forward, amount));
    return out;
  };

  it('falls behind its place in a fast change, then catches up', () => {
    const d = run(16.7, 28);
    const most = Math.max(...d);
    expect(most).toBeGreaterThan(0.5);
    expect(most).toBeLessThanOrEqual(MASS.drop.max);
    // deepest as the move ends, not after it: it is catching up from then on
    expect(d.indexOf(most)).toBeLessThanOrEqual(12);
    expect(d[d.length - 1]).toBeLessThan(0.02);
  });

  it('is a fraction of that in a slow drift, small at speed, and nothing with the knob at 0', () => {
    const fast = Math.max(...run(16.7, 28));
    expect(Math.max(...run(6, 28))).toBeLessThan(fast / 3);
    expect(Math.max(...run(16.7, 200))).toBeLessThan(fast / 5);
    expect(run(16.7, 28, 0).every((x) => x === 0)).toBe(true);
  });
});

describe('RiderBody: the rider lags the bike', () => {
  function follow(rolls: number[], amount = 1) {
    const r = new RiderBody();
    return rolls.map((roll) => (r.step(DT, roll, amount), { torso: r.torso, head: r.head }));
  }
  // the bike tips into a 0.3 rad lean and back up
  const rolls = Array.from({ length: 90 }, (_, i) => (i < 6 ? 0 : i < 30 ? 0.3 : 0));

  it('the shoulders follow a beat behind the bike, and the head a beat behind them', () => {
    const rows = follow(rolls);
    // just after the bike tips, the body is still more upright than the bike: relative roll against it
    expect(rows[8].torso).toBeLessThan(-0.02);
    const torsoPeak = rows.slice(6, 30).reduce((m, r, i) => (Math.abs(r.torso) > Math.abs(rows[6 + m].torso) ? i : m), 0);
    const headPeak = rows.slice(6, 30).reduce((m, r, i) => (Math.abs(r.head) > Math.abs(rows[6 + m].head) ? i : m), 0);
    expect(headPeak).toBeGreaterThan(torsoPeak);
  });

  it('catches up and runs slightly past, then settles', () => {
    const rows = follow(rolls);
    // while the bike holds its lean the body catches up and overshoots a little: relative roll with it
    expect(Math.max(...rows.slice(10, 30).map((r) => r.torso))).toBeGreaterThan(0.005);
    expect(Math.max(...rows.slice(10, 30).map((r) => r.torso))).toBeLessThan(0.1);
    expect(Math.abs(rows[89].torso)).toBeLessThan(0.002);
    expect(Math.abs(rows[89].head)).toBeLessThan(0.002);
  });

  it('is nothing with the slider at 0', () => {
    expect(follow(rolls, 0).every((r) => r.torso === 0 && r.head === 0)).toBe(true);
  });
});
