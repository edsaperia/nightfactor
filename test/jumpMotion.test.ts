import { describe, expect, it } from 'vitest';
import {
  JUMP, TRICKS, TRICK_END, chooseTrick, isLoneJump, jumpArc, landingBounce, trickFrame, trickFromParam,
  type TrickKind,
} from '../src/render/jumpMotion';

const LIP = 0.95;
const AIR = 0.8;
const TAU = Math.PI * 2;

/** distance of an angle from the nearest whole turn */
const offTurn = (a: number) => Math.abs(a - Math.round(a / TAU) * TAU);

describe('the jump arc (drawing only)', () => {
  it('leaves from the lip and lands on the road exactly at the end of the rules\' air time', () => {
    for (const h of [0, 0.5, 1]) {
      expect(jumpArc(0, h, LIP).y).toBeCloseTo(LIP, 9);
      expect(jumpArc(1, h, LIP).y).toBeCloseTo(0, 9);
      expect(jumpArc(1, h, LIP).pitch).toBeCloseTo(0, 9);
    }
  });

  it('at jumpHeight 0 is exactly the old arc', () => {
    for (let u = 0; u <= 1; u += 0.05) {
      const old = LIP * (1 - u) + 1.3 * 4 * u * (1 - u);
      const oldPitch = 0.32 * (1 - 2 * u) * Math.sin(Math.PI * Math.min(1, u * 1.4));
      expect(jumpArc(u, 0, LIP).y).toBeCloseTo(old, 9);
      expect(jumpArc(u, 0, LIP).pitch).toBeCloseTo(oldPitch, 9);
    }
  });

  it('at jumpHeight 1 is much higher, and hangs longer near the top', () => {
    const peak = (h: number) => Math.max(...Array.from({ length: 101 }, (_, i) => jumpArc(i / 100, h, LIP).y));
    expect(peak(1)).toBeGreaterThan(peak(0) * 1.8);
    // Share of the flight spent in the top fifth of the peak height (above the lip's line).
    const hang = (h: number) => {
      const p = peak(h);
      let n = 0;
      for (let i = 0; i <= 1000; i++) if (jumpArc(i / 1000, h, LIP).y >= p * 0.8) n++;
      return n / 1001;
    };
    expect(hang(1)).toBeGreaterThan(hang(0) * 1.1);
  });

  it('comes down harder (steeper at touchdown) when bigger', () => {
    const fall = (h: number) => (jumpArc(0.98, h, LIP).y - jumpArc(1, h, LIP).y) / 0.02;
    expect(fall(1)).toBeGreaterThan(fall(0) * 1.5);
  });

  it('never dips below the road in the air', () => {
    for (const h of [0, 0.5, 1, 1.5]) for (let u = 0; u <= 1; u += 0.01) expect(jumpArc(u, h, LIP).y).toBeGreaterThanOrEqual(-1e-9);
  });
});

describe('the landing (drawing only)', () => {
  it('squashes and then settles back to rest', () => {
    const at = (t: number) => landingBounce(t, 1);
    expect(Math.min(...Array.from({ length: 30 }, (_, i) => at(i / 100).squash))).toBeLessThan(0.93);
    const end = at(JUMP.landTime);
    expect(end.squash).toBe(1);
    expect(end.dy).toBe(0);
    expect(end.pitch).toBe(0);
    expect(at(0).dy).toBeCloseTo(0, 9);
  });

  it('is harder for a bigger jump', () => {
    const deepest = (h: number) => Math.min(...Array.from({ length: 60 }, (_, i) => landingBounce(i / 100, h).dy));
    expect(deepest(1)).toBeLessThan(deepest(0) * 1.5);
  });
});

describe('who does a trick', () => {
  it('only a lone rider: one bike, one rider', () => {
    expect(isLoneJump([{ riders: 1 }])).toBe(true);
    expect(isLoneJump([{ riders: 2 }])).toBe(false);
    expect(isLoneJump([{ riders: 1 }, { riders: 1 }])).toBe(false);
    expect(isLoneJump([])).toBe(false);
  });
});

describe('choosing a trick', () => {
  it('comes from the ramp id, and every trick comes up', () => {
    const seen = new Set<TrickKind>();
    for (let id = 0; id < 200; id++) {
      const a = chooseTrick(id, AIR, true);
      expect(a).toEqual(chooseTrick(id, AIR, true));
      if (a) seen.add(a.kind);
    }
    expect([...seen].sort()).toEqual([...TRICKS].sort());
  });

  it('never a trick that needs legs on a machine whose legs are inside the shell', () => {
    for (let id = 0; id < 200; id++) {
      const a = chooseTrick(id, AIR, false);
      expect(a && ['superman', 'heelclick'].includes(a.kind)).toBe(false);
    }
  });

  it('a smaller trick when there is too little air for a full turn, and none with almost no air', () => {
    for (let id = 0; id < 100; id++) {
      const a = chooseTrick(id, 0.4, true, 'backflip');
      expect(a && ['backflip', 'barrel', 'spin'].includes(a.kind)).toBe(false);
    }
    expect(chooseTrick(3, 0.15, true)).toBeNull();
  });

  it('more turns with more air', () => {
    expect(chooseTrick(1, AIR, true, 'backflip')!.turns).toBe(1);
    expect(chooseTrick(1, 1.5, true, 'backflip')!.turns).toBe(2);
  });

  it('can be forced for review (?trick=)', () => {
    for (const k of TRICKS) expect(chooseTrick(7, AIR, true, k)!.kind).toBe(k);
    expect(trickFromParam('backflip')).toBe('backflip');
    expect(trickFromParam('nope')).toBeUndefined();
  });
});

describe('a trick in the air', () => {
  it('turns a whole number of times and is wheels-down well before the rules\' landing', () => {
    for (const k of TRICKS) {
      const t = chooseTrick(0, AIR, true, k)!;
      // Finished by TRICK_END and exactly at rest after it, so the landing is clean and on time.
      for (let u = TRICK_END; u <= 1; u += 0.01) {
        const f = trickFrame(t, u);
        expect([f.flip, f.roll, f.spin, f.fly, f.hands, f.heels].every((x) => x === 0)).toBe(true);
      }
      // Just before the end it is within a hair of a whole turn (continuous into the rest).
      const near = trickFrame(t, TRICK_END - 1e-4);
      for (const a of [near.flip, near.roll, near.spin]) expect(offTurn(a)).toBeLessThan(1e-3);
      expect(near.fly + near.hands + near.heels).toBeLessThan(1e-3);
      // At the start it is at rest too, so the jacket reads as the bike leaves the lip.
      const start = trickFrame(t, 0);
      expect([start.flip, start.roll, start.spin, start.fly, start.hands, start.heels].every((x) => x === 0)).toBe(true);
    }
  });

  it('a backflip goes once over backwards, nose up first', () => {
    const t = chooseTrick(0, AIR, true, 'backflip')!;
    expect(trickFrame(t, 0.3).flip).toBeGreaterThan(0);
    const mid = trickFrame(t, 0.46).flip;
    expect(mid).toBeGreaterThan(Math.PI * 0.6);
    expect(mid).toBeLessThan(Math.PI * 1.4);
  });

  it('the pose tricks hold their pose through the middle of the flight', () => {
    for (const [k, key] of [['superman', 'fly'], ['nohander', 'hands'], ['heelclick', 'heels']] as const) {
      const t = chooseTrick(0, AIR, true, k)!;
      expect(trickFrame(t, 0.46)[key]).toBeCloseTo(1, 6);
    }
  });

  it('a pose trick lays the bike over on its side at the hold, so the rider shows from behind and below', () => {
    for (const k of ['superman', 'nohander', 'heelclick'] as const) {
      const f = trickFrame(chooseTrick(0, AIR, true, k)!, 0.46);
      expect(Math.abs(f.roll)).toBeGreaterThan(0.7);
      expect(Math.abs(f.roll)).toBeLessThan(Math.PI / 2);
    }
  });

  it('moves smoothly: no jump from one frame to the next', () => {
    for (const k of TRICKS) {
      const t = chooseTrick(0, AIR, true, k)!;
      let prev = trickFrame(t, 0);
      for (let u = 0.001; u < TRICK_END; u += 0.001) {
        const f = trickFrame(t, u);
        for (const key of ['flip', 'roll', 'spin', 'fly', 'hands', 'heels'] as const) expect(Math.abs(f[key] - prev[key])).toBeLessThan(0.05);
        prev = f;
      }
    }
  });
});
