import { describe, expect, it, vi } from 'vitest';

// Count the zeta work each frame does: every row the range works out, at its cost (terms × columns).
const work = { now: 0 };
vi.mock('../src/render/zeta', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/render/zeta')>();
  return {
    ...real,
    zetaRow: (t: number, out: Float32Array | Float64Array) => {
      work.now += real.termsAt(t) * out.length;
      real.zetaRow(t, out);
    },
  };
});

const { ZetaRange } = await import('../src/render/zetaRange');
const { T_START } = await import('../src/render/zeta');

/** about 2 ns a term per column on a desktop (3 in a software-rendered browser): 700,000 is 1.5 to 2 ms */
const FRAME_CAP = 700_000;

/** Ride from t0 at `speed` m/s for `seconds`, 60 frames a second; the work of each frame. */
function ride(t0: number, seconds: number, speed = 65) {
  const range = new ZetaRange();
  range.startAt(t0);
  const frames: { work: number; visible: boolean }[] = [];
  for (let f = 0; f < seconds * 60; f++) {
    work.now = 0;
    range.update((f * speed) / 60, 1);
    frames.push({ work: work.now, visible: range.mesh.visible });
  }
  return frames;
}

describe('the zeta range spreads its work over frames, however far up the strip', () => {
  it('near the start, works out the whole window at once, as before (it is cheap there)', () => {
    const frames = ride(T_START, 2);
    expect(frames[0].visible).toBe(true);
    expect(frames.every((f) => f.visible)).toBe(true);
  });
  // A fresh range far up (only from ?zetat=, or the range switched on late in a long run) is made out of
  // sight over a few seconds: about 1 s at t = 1,000, 7 s at 5,000.
  for (const [t, within] of [[500, 3], [1000, 3], [5000, 8]]) {
    it(`at t = ${t}, no frame does more than about 1.5 ms of zeta, and the range shows within ${within} s`, () => {
      const frames = ride(t, within + 2);
      const worst = Math.max(...frames.map((f) => f.work));
      expect(worst).toBeLessThan(FRAME_CAP);
      const shown = frames.findIndex((f) => f.visible);
      expect(shown).toBeGreaterThanOrEqual(0);
      expect(shown / 60).toBeLessThan(within);
      // once shown it stays shown: riding on never outruns the rows worked out ahead
      expect(frames.slice(shown).every((f) => f.visible)).toBe(true);
    });
  }
  it('keeps up at 200 m/s at t = 5,000, three times top speed and more', () => {
    const frames = ride(5000, 20, 200);
    const shown = frames.findIndex((f) => f.visible);
    expect(frames.slice(shown).every((f) => f.visible)).toBe(true);
    expect(Math.max(...frames.slice(shown).map((f) => f.work))).toBeLessThan(FRAME_CAP);
  });
});
