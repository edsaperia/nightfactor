/**
 * The strip's shape through rolls, dives and forks (Ed, 2026-12-07: "transitions into barrel rolls aren't smooth; I see
 * the ribbon up ahead curl and then the screen jumps and I'm on it"; "barrel rolls need to be drawn further away";
 * "the twisting or barrel rolling speed is too high"; "when the ribbon splits, the two sides sometimes collide").
 *
 * Driven frame by frame as the game draws it (60 frames a second, the bikes at a held speed), sampling every frame the
 * strip's angle under the bikes, the camera's roll (followRoll) and where the strip lies ahead relative to the bikes
 * (what the camera sees). A jump is a step much bigger than the motion itself; whole turns are the same picture.
 */
import { describe, expect, it } from 'vitest';
import { followRoll, FULL_SHAPE, Hyperspace, ROLL_MIN, type HyperspaceScene } from '../src/render/hyperspace';
import { look } from '../src/render/look';

const TAU = Math.PI * 2;

function scene(dist: number, speed: number, extra: Partial<HyperspaceScene> = {}): HyperspaceScene {
  return {
    dist, dt: 1 / 60, hyperspace: [{ from: 0, to: Infinity }], road: [{ d: -1e9, left: 0, right: 8, level: 0 }], aux: [],
    laneToX: (l: number) => (l - 4) * 3, lift: () => 0, auxAt: () => null, score: 1000000005, speed,
    field: [-0.5, 8.5], floorToX: (l: number) => (l - 4) * 3, vortexShare: 1, starStage: 0,
    fork: null, upright: false, twistRate: look.stripTwist, rollTime: look.stripRoll,
    // (each part of the shape at its full strength: the game's are a share of it, look.ribbonShape)
    shape: FULL_SHAPE, ...extra,
  };
}

interface Sample { strip: number; cam: number; ahead: [number, number][]; rolls: string; dives: string }

function drive(speed: number, seconds: number, extra: (dist: number) => Partial<HyperspaceScene> = () => ({})): Sample[] {
  const h = new Hyperspace();
  const out: Sample[] = [];
  let dist = 100;
  let cam = 0;
  let prevStrip = NaN;
  for (let f = 0; f < seconds * 60; f++) {
    dist += speed / 60;
    h.update(scene(dist, speed, extra(dist)));
    let strip = h.twistAt(0).x;
    if (!Number.isNaN(prevStrip)) strip -= TAU * Math.round((strip - prevStrip) / TAU);
    prevStrip = strip;
    cam = followRoll(cam, strip, 1 / 60);
    const b = h.twistAt(0).clone();
    const ahead = [50, 150, 300, 600].map((a) => { const v = h.twistAt(a); return [v.z - b.z, v.w - b.w] as [number, number]; });
    const inner = h as unknown as { rolls: { d: number }[]; dives: { d: number }[] };
    out.push({ strip, cam, ahead, rolls: inner.rolls.map((r) => r.d.toFixed(1)).join(), dives: inner.dives.map((v) => v.d.toFixed(1)).join() });
  }
  return out;
}

describe('rolls, seen far off and ridden gently, never jump', () => {
  for (const speed of [147, 200, 240]) {
    // (90 s of frames, each one updating the whole strip: a few seconds here, longer on a slow runner)
    it(`at ${speed} m/s: the strip's roll and the camera's are continuous in angle and in angular speed, and the strip ahead never jumps`, { timeout: 60000 }, () => {
      const s = drive(speed, 90);
      // several rolls and dives came and went
      const rolls = new Set(s.flatMap((x) => x.rolls.split(',').filter(Boolean))).size;
      const dives = new Set(s.flatMap((x) => x.dives.split(',').filter(Boolean))).size;
      expect(rolls).toBeGreaterThanOrEqual(3);
      expect(dives).toBeGreaterThanOrEqual(2);
      let worstRate = 0;
      let worstAcc = 0;
      let worstCamStep = 0;
      let worstAhead = 0;
      for (let i = 2; i < s.length; i++) {
        const rate = (s[i].strip - s[i - 1].strip) * 60;
        const before = (s[i - 1].strip - s[i - 2].strip) * 60;
        worstRate = Math.max(worstRate, Math.abs(rate));
        worstAcc = Math.max(worstAcc, Math.abs(rate - before) * 60);
        const camStep = Math.abs(s[i].cam - s[i - 1].cam - TAU * Math.round((s[i].cam - s[i - 1].cam) / TAU));
        worstCamStep = Math.max(worstCamStep, camStep);
        for (let k = 0; k < 4; k++) {
          const [x, y] = s[i].ahead[k];
          const [px, py] = s[i - 1].ahead[k];
          worstAhead = Math.max(worstAhead, Math.hypot(x - px, y - py));
        }
      }
      // gentle under the bikes: a full roll over look.stripRoll seconds peaks at 1.5 × 2π / 4.4 ≈ 2.1 rad/s, the twist on top
      expect(worstRate).toBeLessThan(3.2);
      // continuous angular speed: no kick bigger than easing into and out of a roll
      expect(worstAcc).toBeLessThan(6);
      // the camera never turns more than its share of a frame
      expect(worstCamStep).toBeLessThan(3.2 / 60 + 0.01);
      // where the strip lies ahead (up to 600 m) moves smoothly: no more than a few metres a frame, however it twists
      expect(worstAhead).toBeLessThan(speed / 60 + 3);
    });
  }

  it('a roll is gentle wherever it is seen: placed far ahead at its full length, never shorter than ROLL_MIN', () => {
    const h = new Hyperspace();
    let dist = 100;
    const seen: { ahead: number; length: number; full: number }[] = [];
    for (let f = 0; f < 60 * 40; f++) {
      dist += 147 / 60;
      h.update(scene(dist, 147));
      for (const r of (h as unknown as { rolls: { d: number; length: number; full: number }[] }).rolls) seen.push({ ahead: r.d - dist, length: r.length, full: r.full });
    }
    const first = seen.filter((x) => x.ahead > 650);
    expect(first.length).toBeGreaterThan(0);
    expect(Math.max(...first.map((x) => x.ahead))).toBeGreaterThan(600);
    for (const x of seen) expect(x.length).toBeCloseTo(x.full, 6);
    // 4.4 s of riding at 147 m/s would be 647 m: never under ROLL_MIN (942 m)
    expect(Math.min(...seen.map((x) => x.full))).toBeCloseTo(ROLL_MIN, 3);
  });

  // Ed, 2026-12-08, on his phone at 181 m/s: "hyperspace twists get too tight". Wherever on the drawn road (to 900 m
  // ahead), however the twist's wander, the rolls and the dives combine, the strip never turns faster than about 0.013 rad
  // a metre (it was 0.036 where a roll was first seen, as a tight corkscrew).
  for (const speed of [147, 181, 240]) {
    it(`at ${speed} m/s the strip never twists tighter than 0.0135 rad a metre anywhere ahead`, { timeout: 60000 }, () => {
      const h = new Hyperspace();
      let dist = 100;
      let worst = 0;
      for (let f = 0; f < 60 * 60; f++) {
        dist += speed / 60;
        h.update(scene(dist, speed));
        if (f % 15) continue;
        let prev = h.twistAt(0).x;
        for (let a = 10; a <= 900; a += 10) {
          const x = h.twistAt(a).x;
          worst = Math.max(worst, Math.abs(x - prev) / 10);
          prev = x;
        }
      }
      expect(worst).toBeGreaterThan(0.004);
      expect(worst).toBeLessThan(0.0135);
    });
  }
});

describe('a fork splits the strip cleanly', () => {
  it('holds the twist still round a fork and eases the bow away, and the twist goes on after it without a jump', () => {
    const fork = { d: 3000, joinD: 3900 };
    const h = new Hyperspace();
    let dist = 100;
    const at: { d: number; angle: number; bow: number }[] = [];
    let prev = NaN;
    let worst = 0;
    for (let f = 0; f < 60 * 40; f++) {
      dist += 147 / 60;
      h.update(scene(dist, 147, { fork: dist < fork.joinD ? fork : null }));
      let a = h.twistAt(0).x;
      if (!Number.isNaN(prev)) {
        a -= TAU * Math.round((a - prev) / TAU);
        worst = Math.max(worst, Math.abs(a - prev) * 60);
      }
      prev = a;
      at.push({ d: dist, angle: a, bow: h.bowAt(0) });
    }
    const held = at.filter((x) => x.d > fork.d - 240 && x.d < fork.d + 440);
    expect(held.length).toBeGreaterThan(100);
    const angles = held.map((x) => x.angle);
    expect(Math.max(...angles) - Math.min(...angles)).toBeLessThan(0.02);
    for (const x of held) expect(Math.abs(x.bow)).toBeLessThan(1e-6);
    expect(worst).toBeLessThan(3.2);
    // and it twists again beyond
    const after = at.filter((x) => x.d > fork.d + 700);
    expect(Math.max(...after.map((x) => x.angle)) - Math.min(...after.map((x) => x.angle))).toBeGreaterThan(0.1);
  });
});
