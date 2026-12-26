/**
 * What the player sees roll on hyperspace's levels: the camera (Ed, 2026-12-23: "The roll rate on the upper level should be slower
 * (it can roll as far but more smoothly (both first and second derivative actually))"), in time, over long rides at three speeds,
 * through every split, merge, climb and dive, and hyperspace's start, end and a crash (src/render/levelRoll.ts).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { followRoll } from '../src/render/hyperspaceRibbon';
import { LevelRoads } from '../src/render/levelRoads';
import { LEVELS } from '../src/render/levelLook';
import { moveSeconds, ROLL, rollBack, rollOver } from '../src/render/levelRoll';
import { hyperspaceSpeedAt } from '../src/sim/hyperspace';
import { createState, hyperspaceSoon, step, type SimState } from '../src/sim/sim';
import { tuning as base, type Tuning } from './onLevels';

const DEG = Math.PI / 180, DT = 1 / 60;
/** primes ridden at about 120, 195 and 270 m/s */
const SPEEDS: readonly [number, number][] = [[120, 10000000019], [195, 35000000000033], [270, 8900000000000159]];
interface Seen { angle: number; rate: number; change: number; leap: number; splits: number; climbs: number; dives: number; top: number; leans: number[] }

/** Ride from just before hyperspace on the top at one number, and measure the camera's roll, each frame's as the view works it out. */
function watch(score: number, seeds: number, seconds: number, over?: (s: SimState, t: Tuning) => void): Seen {
  const out: Seen = { angle: 0, rate: 0, change: 0, leap: 0, splits: 0, climbs: 0, dives: 0, top: 0, leans: [] };
  for (let seed = 1; seed <= seeds; seed++) {
    const t: Tuning = { ...structuredClone(base), noHits: true, startScore: score }, s = createState(seed, t), roads = new LevelRoads();
    hyperspaceSoon(s, t, 400, 3);
    for (const r of s.road) r.level = 2;
    let roll = 0, h = seed * 7919 + 13, key = '', level = 2, most = 0, side = 0;
    const last: number[] = [];
    const rnd = () => { h = (Math.imul(h ^ (h >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return h / 2 ** 32; };
    for (let i = 0; i < seconds * 60; i++) {
      step(s, rnd() < 0.02 ? [{ type: 'lane', dir: rnd() < 0.5 ? -1 : 1 }] : [], t);
      if (!over && s.score !== score) { s.score = score; s.factors = [{ p: score, e: 1 }]; }
      over?.(s, t);
      roads.update(s, s.dist, DT, true, 3);
      roll = roads.bent ? followRoll(roll, roads.lean(s.dist), DT) : 0;
      last.push(roll);
      if (last.length > 4) last.shift();
      const [a, b, c, d] = last;
      out.angle = Math.max(out.angle, Math.abs(roll));
      if (last.length > 3) {
        out.rate = Math.max(out.rate, Math.abs(d - c) / DT);
        out.change = Math.max(out.change, Math.abs(d - 2 * c + b) / DT ** 2);
        out.leap = Math.max(out.leap, Math.abs(d - 3 * c + 3 * b - a) / DT ** 2);
      }
      if (Math.sign(roll) !== side || Math.abs(roll) < 0.5 * DEG) { if (most > 1.5 * DEG) out.leans.push(most / DEG); most = 0; side = Math.sign(roll); }
      most = Math.max(most, Math.abs(roll));
      if (!roads.on) continue;
      if (roads.on.level(s.dist) > 1.99) out.top += DT;
      if (roads.on.key !== key) { key = roads.on.key; out.splits++; const l = roads.on.levels[1]; if (l > level) out.climbs++; if (l < level) out.dives++; level = l; }
    }
  }
  return out;
}
const env = (globalThis as unknown as { process: { env: Record<string, string | undefined>; stderr: { write(x: string): void } } }).process;
const say = (what: string, x: Seen) => { if (env.env.SAY) { const l = [...x.leans].sort((a, b) => a - b); env.stderr.write(`${what}: ${(x.angle / DEG).toFixed(1)} deg, ${(x.rate / DEG).toFixed(1)} deg/s, ${(x.change / DEG).toFixed(1)} deg/s2, step ${(x.leap / DEG).toFixed(2)}; ${x.splits} splits ${x.climbs} up ${x.dives} down, ${x.top.toFixed(0)} s on top; leans ${l.length}: ${[0.1, 0.5, 0.9].map((q) => l[Math.floor(q * l.length)]?.toFixed(1))}\n`); } };

afterEach(() => { LEVELS.roll = 0; });

describe('the camera\'s roll', () => {
  for (const [speed, score] of SPEEDS) it(`at ${speed} m/s goes over as far as there is time for, up to 22 degrees, never above 15 degrees a second, that never changing by above 10 a second, and with no step in either`, { timeout: 120000 }, () => {
    expect(hyperspaceSpeedAt(score, base)).toBeGreaterThan(speed - 8);
    expect(hyperspaceSpeedAt(score, base)).toBeLessThan(speed + 8);
    const x = watch(score, 30, 90);
    say(`${speed} m/s`, x);
    expect(x.climbs).toBeGreaterThan(5);
    expect(x.dives).toBeGreaterThan(5);
    expect(x.angle).toBeLessThan(22.2 * DEG);
    expect(x.angle).toBeGreaterThan(21.5 * DEG);
    expect(x.rate).toBeLessThan(15.2 * DEG);
    expect(x.change).toBeLessThan(10.5 * DEG);
    // (one frame to the next: a step in how it changes would be all of it at once)
    expect(x.leap).toBeLessThan(2 * DEG);
  });
  it('slower still (question 743, 1) at about two thirds of the rate', { timeout: 60000 }, () => {
    LEVELS.roll = 1;
    const x = watch(SPEEDS[2][1], 6, 60);
    say('slower', x);
    expect(x.rate).toBeLessThan(10.2 * DEG);
    expect(x.change).toBeLessThan(5 * DEG);
    expect(x.angle).toBeGreaterThan(5 * DEG);
  });
  it('comes back as gently where hyperspace ends, and after a crash', { timeout: 120000 }, () => {
    let crashes = 0;
    for (const [speed, score] of SPEEDS) for (const crash of [false, true]) for (const at of [9, 11, 12.5, 14, 16]) {
      const x = watch(score, 3, 30, (s, t) => {
        crashes += s.hyperspace.some((z) => z.wipe) ? 1 : 0;
        if (s.time < at || s.time > at + DT * 1.5) return;
        if (crash) { t.noHits = false; s.obstacles.push({ id: s.nextId++, kind: 'pole', lane: s.lead, d: s.dist + 3 } as (typeof s.obstacles)[0]); }
        else { s.score = 1009; s.factors = [{ p: 1009, e: 1 }]; }
      });
      say(`${speed} ${crash ? 'crash' : 'end'} ${at}`, x);
      expect(x.rate).toBeLessThan(15.6 * DEG);
      expect(x.change).toBeLessThan(10.5 * DEG);
      expect(x.leap).toBeLessThan(2 * DEG);
    }
    expect(crashes).toBeGreaterThan(100);
  });
});

describe('a roll laid out', () => {
  it('uses the time it has: all the way over and back where there is enough, less where there is not, and never quicker', () => {
    for (let seconds = 0.6; seconds < 30; seconds += 0.37) for (const slow of [0, 1] as const) {
      LEVELS.roll = slow;
      const { at } = rollOver(seconds, 1), h = 1e-3;
      let most = 0;
      for (let x = 0; x <= seconds; x += 0.02) {
        most = Math.max(most, Math.abs(at(x)));
        expect(Math.abs(at(x + h) - at(x - h)) / (2 * h)).toBeLessThan(ROLL.rate * (slow ? 0.67 : 1) + 1e-6);
        expect(Math.abs(at(x + h) - 2 * at(x) + at(x - h)) / h ** 2).toBeLessThan(ROLL.change * (slow ? 0.45 : 1) + 1e-4);
      }
      expect(most).toBeLessThanOrEqual(ROLL.most + 1e-9);
      if (seconds > 2 * moveSeconds(ROLL.most) * (slow ? 1.5 : 1)) expect(most).toBeGreaterThan(0.69 * ROLL.most);
      expect(at(0)).toBeCloseTo(0, 9);
      expect(at(seconds)).toBeCloseTo(0, 9);
    }
  });
  it('comes back without swinging right over, though the bikes ride it faster than it was laid for (the number having grown)', () => {
    // (as it is laid, a tenth faster and a quarter: until 2026-12-26 it swung out to 46 and 58 degrees)
    for (const [k, most] of [[1, 22.5], [1.1, 25.5], [1.25, 29]] as const) for (let S = 2; S < 26; S += 0.37) {
      const o = rollOver(S, 1), h = 0.05;
      for (let t = 0.1; t < S; t += 0.17) {
        const b = rollBack(o.at(t), ((o.at(t + h) - o.at(t - h)) / (2 * h)) * k, ((o.at(t + h) - 2 * o.at(t) + o.at(t - h)) / h ** 2) * k * k);
        for (let i = 0; i <= 40; i++) expect(Math.abs(b.at((b.seconds * i) / 40)), `${S.toFixed(1)} s, at ${t.toFixed(1)}, ${k} as fast`).toBeLessThan(most * DEG);
      }
    }
  });
  it('comes back to flat from wherever it was, going on as it was', () => {
    const { at, seconds } = rollBack(0.3, 0.2, -0.1), h = 1e-3;
    expect(at(0)).toBeCloseTo(0.3, 9);
    expect((at(h) - at(0)) / h).toBeCloseTo(0.2, 3);
    expect(at(seconds)).toBe(0);
  });
});
