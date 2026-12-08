import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  JUMP, carryOldMachine, TRICKS, TRICK_END, chooseTrick, isLoneJump, jumpArc, landingBounce, packDelay, packJump, packJumpDone, trickFrame, trickFromParam,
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

describe('a pack over a jump ramp: one rider after another (drawing only)', () => {
  const FACE = 4.2;
  const AIR15 = 1.5;
  const SPEED = 30;

  it('the front takes off at once; a rider further back takes off later, by its distance over the speed', () => {
    expect(packDelay(0, SPEED)).toBe(0);
    expect(packDelay(1.75, SPEED)).toBeCloseTo(1.75 / SPEED, 9);
    expect(packDelay(5.25, SPEED)).toBeGreaterThan(packDelay(1.75, SPEED));
    // Riding a little ahead of the front's line never puts a rider in the air early.
    expect(packDelay(-0.5, SPEED)).toBe(0);
    expect(packJump(0, 0, SPEED, AIR15, 1, LIP, FACE).phase).toBe('air');
  });

  it('a rider back in the pack climbs the face, then flies, then lands, in that order', () => {
    const behind = 3.5;
    const delay = behind / SPEED;
    const order: string[] = [];
    for (let t = 0; t <= delay + AIR15 + JUMP.landTime + 0.1; t += 1 / 240) {
      const ph = packJump(t, behind, SPEED, AIR15, 1, LIP, FACE).phase;
      if (order[order.length - 1] !== ph) order.push(ph);
    }
    expect(order).toEqual(['face', 'air', 'land', 'ground']);
  });

  it('every rider flies the same arc through space as the front, so the pack ripples rather than lifting as a block', () => {
    // Just after the front leaves the lip, a rider further back is still on the face, lower and not yet flying: not a rigid block.
    const front = packJump(0.1, 0, SPEED, AIR15, 1, LIP, FACE);
    const back = packJump(0.1, 5.25, SPEED, AIR15, 1, LIP, FACE);
    expect(back.phase).toBe('face');
    expect(back.y).toBeLessThan(front.y);
    // Over the same spot on the road, every rider is at the same height.
    for (const behind of [0.22, 1.75, 3.5, 5.47]) {
      for (const u of [0.1, 0.3, 0.5, 0.8]) {
        const tFront = u * AIR15;
        const p = packJump(tFront + behind / SPEED, behind, SPEED, AIR15, 1, LIP, FACE);
        expect(p.y).toBeCloseTo(jumpArc(u, 1, LIP).y, 6);
      }
    }
  });

  it('the face runs from the road at its foot to the lip, continuous with the flight', () => {
    const behind = 4;
    // Just reaching the foot: on the road.
    const foot = packJump(behind / SPEED - FACE / SPEED + 1e-6, behind, SPEED, AIR15, 1, LIP, FACE);
    expect(foot.y).toBeCloseTo(0, 3);
    // Just before and just after the lip: the same height.
    const before = packJump(behind / SPEED - 1e-6, behind, SPEED, AIR15, 1, LIP, FACE);
    const after = packJump(behind / SPEED + 1e-6, behind, SPEED, AIR15, 1, LIP, FACE);
    expect(before.y).toBeCloseTo(LIP, 3);
    expect(after.y).toBeCloseTo(LIP, 3);
  });

  it('each rider lands after exactly the rules\' air time of its own, and the whole pack has settled by packJumpDone', () => {
    const behind = 5.25;
    const delay = behind / SPEED;
    expect(packJump(delay + AIR15 - 1e-3, behind, SPEED, AIR15, 1, LIP, FACE).phase).toBe('air');
    expect(packJump(delay + AIR15 + 1e-3, behind, SPEED, AIR15, 1, LIP, FACE).phase).toBe('land');
    const done = packJumpDone(behind, SPEED, AIR15);
    const p = packJump(done + 1e-6, behind, SPEED, AIR15, 1, LIP, FACE);
    expect(p).toMatchObject({ y: 0, pitch: 0, squash: 1, phase: 'ground' });
  });

  it('a rider lands later than the rules by less than the lane is kept clear past the landing (half a second of riding)', () => {
    // A pack of e riders (rows 1.75 m apart, plus up to about 1 m of jostling) rides a number of at least 2^e,
    // so at least 28 + 5.95 ln(2^e / 2) m/s (the glossary's speed): the last rider is never 0.5 s behind.
    for (let e = 2; e <= 53; e++) {
      const deepest = Math.floor((e - 1) / 2) * 1.75 + 0.22 + 1;
      const speed = 28 + (37 / Math.log(500)) * Math.log(2 ** e / 2);
      expect(packDelay(deepest, speed)).toBeLessThan(0.5);
    }
  });
});

describe('a machine changing in the air (drawing only)', () => {
  it('the old machine rides its rider\'s hop: same place, height and turn as the new one, at its own size', () => {
    const bike = new THREE.Group();
    const old = new THREE.Group();
    old.position.set(5, 0, 9);
    // Over a ramp, a rider 5.25 m back in its own flight; the old machine was left on the road before.
    const hop = packJump(0.6, 5.25, 30, 1.5, 1, LIP, 4.2);
    expect(hop.phase).toBe('air');
    bike.position.set(0.4, hop.y, 5.25);
    bike.rotation.set(hop.pitch, 0.1, -0.05);
    carryOldMachine(old, bike, 1.2, 0.9);
    expect(old.position.toArray()).toEqual(bike.position.toArray());
    expect(old.position.y).toBeGreaterThan(2);
    expect([old.rotation.x, old.rotation.y, old.rotation.z]).toEqual([bike.rotation.x, bike.rotation.y, bike.rotation.z]);
    expect(old.scale.toArray()).toEqual([1.2, 1.2 * 0.9, 1.2]);
  });
});
