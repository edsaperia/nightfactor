/**
 * The wider ribbon (Ed, 2026-12-09; src/render/ribbonWidth.ts): in hyperspace the drawn lane eases wider, drawing only.
 * - The scale is 1 in the city and with the knob at 1, the knob's width in the void, and it eases in and out with the
 *   void smoothly along the road (no step from one metre to the next), in through the city's sinking and out after.
 * - Every lanes-to-metres conversion in the drawing (view.ts) goes through the one drawn width, never the tuning's
 *   lane width directly, so the ribbon, the poles, the rings and the riders' peel and packs all widen together.
 * - The rules never see it: a seeded run into hyperspace is the same, step for step, with the lane 3.0 m or 4.5 m.
 */
import { describe, expect, it } from 'vitest';
import { ribbonLaneScale } from '../src/render/ribbonWidth';
import { THIN_IN, THIN_OUT, voidAt } from '../src/render/hyperspace';
import { createState, step, type Intent } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';
import viewSrc from '../src/render/view.ts?raw';

/** the View's source: view.ts and the modules its methods live in (src/render/view*.ts), whose `v` is the View */
const src = Object.values(import.meta.glob<string>('../src/render/view*.ts', { query: '?raw', import: 'default', eager: true })).join('\n');

describe('the wider ribbon: drawn lane width', () => {
  it('is the city width in the city and with the knob off, the knob in the void', () => {
    expect(ribbonLaneScale(0, 1.4)).toBe(1);
    expect(ribbonLaneScale(1, 1)).toBe(1);
    expect(ribbonLaneScale(0.5, 1)).toBe(1);
    expect(ribbonLaneScale(1, 1.4)).toBeCloseTo(1.4, 12);
    expect(ribbonLaneScale(2, 1.4)).toBeCloseTo(1.4, 12);
    expect(ribbonLaneScale(-1, 1.4)).toBe(1);
  });

  it('eases in as the city sinks and out after the strip, smoothly, metre by metre', () => {
    const strip = [{ from: 10_000, to: 14_000 }];
    let last = ribbonLaneScale(voidAt(strip, 0), 1.4);
    let biggest = 0;
    for (let d = 0; d <= 16_000; d += 1) {
      const k = ribbonLaneScale(voidAt(strip, d), 1.4);
      biggest = Math.max(biggest, Math.abs(k - last));
      last = k;
    }
    // A smoothstep over THIN_IN metres rises at most 1.5/THIN_IN a metre: 0.4 × 1.5 / 320 ≈ 0.0019.
    expect(biggest).toBeLessThan((0.4 * 1.5) / Math.min(THIN_IN, THIN_OUT) + 1e-6);
    expect(ribbonLaneScale(voidAt(strip, 10_000 - THIN_IN - 1), 1.4)).toBe(1);
    expect(ribbonLaneScale(voidAt(strip, 10_000), 1.4)).toBeCloseTo(1.4, 9);
    expect(ribbonLaneScale(voidAt(strip, 14_000 + THIN_OUT + 1), 1.4)).toBe(1);
  });

  it('is the one width the drawing converts lanes to metres with (view.ts)', () => {
    // Only the things built once at the start (sized for the city's lane), and comparisons of the drawn width with the
    // city's (how far it has widened), read the tuning's width directly.
    const direct = src.split('\n').filter((l: string) => /\b(this|v|view)\.t\.laneWidth/.test(l));
    for (const l of direct) expect(l).toMatch(/setModelLane|new (Ramps|Walls|RunUps|RingRows|BrokenDecks)|this\.lane = this\.t\.laneWidth|(this|v|view)\.lane \/ (this|v|view)\.t\.laneWidth/);
    expect(viewSrc).toMatch(/laneToX = \(lane: number\): number => \(lane - this\.roadCentre \+ this\.laneShift\) \* this\.lane;/);
    expect(viewSrc).toMatch(/this\.rings\.laneWidth = this\.lane;/);
  });
});

describe('the wider ribbon: the rules never see it', () => {
  it('a seeded run into hyperspace is the same with the lane 3.0 m or 4.5 m', () => {
    const run = (laneWidth: number) => {
      const t = { ...tuning, laneWidth, startScore: 360 };
      const s = createState(7, t);
      s.hyperspace = [{ from: s.dist + 450, to: Infinity }];
      const log: string[] = [];
      for (let i = 0; i < 2400; i++) {
        const intents: Intent[] = i % 97 === 40 ? [{ type: 'lane', dir: i % 194 < 97 ? -1 : 1 }] : [];
        const ev = step(s, intents, t);
        if (i % 60 === 0 || ev.length) log.push(JSON.stringify([i, s.score, s.dist.toFixed(6), s.leadX, s.lead, ev.map((e) => e.type)]));
      }
      return { log, final: JSON.stringify(s) };
    };
    const a = run(3.0);
    const b = run(4.5);
    expect(b.log).toEqual(a.log);
    expect(b.final).toBe(a.final);
  });
});
