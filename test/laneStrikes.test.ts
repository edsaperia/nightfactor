/** The lightning in the lanes (src/render/laneStrikes.ts; Ed, 2026-12-23): each spot struck again and again, the last time as you ride through it, on the beat; and safe for photosensitive players. */
import { describe, expect, it } from 'vitest';
import { BIG_GAP, LaneStrikes, STRIKE, STRIKE_EARLY, STRIKE_EVERY, strikeGhost, strikeLine, type Struck } from '../src/render/laneStrikes';
import { tuning } from './onLevels';

const BEAT = 60 / tuning.archTreeBpm, DT = 1 / 120;
const out: Struck = { line: 0, ghost: 0, reach: 0, mark: 0, glow: 0, n: 0 };
/** a road ridden with a spot on every `each`-th beat, planted 650 m ahead: when each was struck and passed, and when the larger lights rose */
function ride(speedAt: (t: number) => number, seconds: number, each = 1, far: (t: number) => number[] = () => []) {
  const s = new LaneStrikes(), every = speedAt(0) * BEAT * each, hits = new Map<number, number[]>(), passed = new Map<number, number>(), planted = new Map<number, number>(), lights: number[] = [], n = new Map<number, number>();
  let d = 0, before = 0;
  for (let t = DT; t < seconds; t += DT) {
    const v = speedAt(t);
    d += v * DT;
    const spots = [];
    for (let id = Math.max(1, Math.ceil((d - 12) / every)); id * every < d + 650; id++) { spots.push({ id, ahead: id * every - d }); if (!planted.has(id)) planted.set(id, t); if (d >= id * every && !passed.has(id)) passed.set(id, t); }
    s.step(DT, v, BEAT, spots, far(t));
    let light = 0;
    for (const { id } of spots) {
      s.read(id, out);
      light = Math.max(light, out.glow);
      expect(out.mark).toBeGreaterThanOrEqual(0.5);
      // (struck as the stroke itself lights)
      if (out.line > 0.5 && out.n > (n.get(id) ?? 0)) { n.set(id, out.n); hits.set(id, [...(hits.get(id) ?? []), t]); }
    }
    if (light > 0.6 && before <= 0.6) lights.push(t);
    before = light;
  }
  return { hits, passed, planted, lights };
}

describe('a spot in a lane', () => {
  for (const [speed, least] of [[270, 3], [195, 3], [120, 4]] as const) it(`is struck at least ${least} times on the way to you at ${speed} m/s, the last as you go through it, every one on the beat`, () => {
    const { hits, passed, planted } = ride(() => speed, 25);
    let seen = 0;
    for (const [id, at] of passed) {
      if (planted.get(id)! < 0.02) continue;
      const h = hits.get(id)!;
      expect(h.length).toBeGreaterThanOrEqual(least);
      // (alight as they go through it)
      expect(Math.abs(h[h.length - 1] - (at - STRIKE_EARLY))).toBeLessThan(0.03);
      expect(strikeLine(at - h[h.length - 1])).toBeGreaterThan(0.6);
      for (let i = 1; i < h.length; i++) expect(h[i] - h[i - 1]).toBeCloseTo(STRIKE_EVERY * BEAT, 1);
      seen++;
    }
    expect(seen).toBeGreaterThan(15);
  });
  it('and the next one on another beat: no two neighbours together, never three in a row', () => {
    const { hits } = ride(() => 195, 20);
    for (const [id, h] of hits) for (const other of [id + 1, id + 2]) for (const a of h) for (const b of hits.get(other) ?? []) expect(Math.abs(a - b)).toBeGreaterThan(BEAT * 0.8);
  });
  it('goes on being struck if the riders come to a stand or their speed changes, and is still struck as they go through', () => {
    const { hits, passed, planted } = ride((t) => (t < 6 ? 200 : t < 9 ? 20 : t < 14 ? 140 : 260), 24);
    for (const [id, at] of passed) if (planted.get(id)! > 0.02) { const h = hits.get(id)!; expect(Math.min(...h.map((x) => Math.abs(x - at)))).toBeLessThan(0.1); }
    for (const h of hits.values()) for (let i = 1; i < h.length; i++) expect(h[i] - h[i - 1]).toBeLessThan(2.2 * STRIKE_EVERY * BEAT);
    const s = new LaneStrikes();
    for (let t = 0; t < 1; t += DT) s.step(DT, 200, BEAT, [{ id: 1, ahead: 400 - t * 200 }]);
    const n = s.read(1, out).n;
    for (let t = 0; t < 10; t += DT) s.step(DT, 0, BEAT, [{ id: 1, ahead: 200 }]);
    expect(s.read(1, out).n).toBeGreaterThan(n + 3);
  });
  it('is struck for a moment, its leader first, and leaves an after-image that fades out (Ed, 2026-12-29)', () => {
    expect(STRIKE.gone).toBeLessThanOrEqual(0.12);
    expect(strikeLine(-STRIKE.lead / 2)).toBeLessThan(0.3);
    expect(strikeLine(STRIKE.rise)).toBeGreaterThan(1);
    let last = strikeGhost(0.08);
    expect(last).toBeGreaterThan(0.3);
    for (let u = 0.1; u <= STRIKE.ghost; u += 0.02) { expect(strikeGhost(u)).toBeLessThan(last); last = strikeGhost(u); }
    for (const u of [-0.01, STRIKE.ghost + 0.001, Infinity]) expect(strikeGhost(u)).toBe(0);
    for (const u of [-STRIKE.lead - 0.01, STRIKE.gone + 0.001, 0.5, Infinity]) expect(strikeLine(u)).toBe(0);
  });
});

describe('for photosensitive players', () => {
  const inAnySecond = (at: number[]) => Math.max(0, ...at.map((a) => at.filter((b) => b >= a && b < a + 1).length));
  it('what a strike lights around it rises at most twice in any second, however many spots there are, at any speed and as it changes', () => {
    expect(BIG_GAP).toBeGreaterThan(0.5);
    for (const speed of [60, 120, 195, 270]) for (const each of [0.4, 1, 2]) {
      const { lights } = ride(() => speed, 20, each);
      expect(lights.length).toBeGreaterThan(10);
      expect(inAnySecond(lights)).toBeLessThanOrEqual(2);
    }
    expect(inAnySecond(ride((t) => 160 + 90 * Math.sin(t * 1.3), 40).lights)).toBeLessThanOrEqual(2);
  });
  it('and never near a distant stroke\'s flash, unless with it', () => {
    const far = Array.from({ length: 40 }, (_, i) => 0.5 + i * 1.27), { lights } = ride(() => 230, 20, 1, () => far);
    expect(lights.length).toBeGreaterThan(5);
    for (const l of lights) for (const f of far) { const gap = Math.abs(l - f); expect(gap > BIG_GAP - 0.06 || gap < 0.07).toBe(true); }
  });
});
