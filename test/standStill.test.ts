import { describe, expect, it } from 'vitest';
import { farMist } from '../src/render/bend';
import { FURNITURE_UNSEEN, newLampPlace, updateHeight, updateLamp, type HeightPlace } from '../src/render/standStill';
import { RECYCLED } from '../src/render/world';

/**
 * Street furniture stands still once placed (Ed, 2026-12-10, seed 94583: "I just saw some streetlights move between
 * lanes, from right fork to left fork"). A lamp past a fork is placed beside the branch the bikes are lined up for;
 * when they line up for the other one, the road as drawn there changes, and before this each lamp glided across to it.
 */
describe('street furniture once placed', () => {
  // Ed's replay, as the probe measured it: a lamp past the fork placed beside the right branch, up on level 1
  // (posts at -2.05 and 8.05, its foot 2.7 m up), then the bikes line up for the left branch on the ground
  // (lamp line -11.05 and -0.95, foot 0).
  const right: [number, number] = [-2.05, 8.05];
  const left: [number, number] = [-11.05, -0.95];

  it('keeps its place across the road and its height while the road it was placed for changes', () => {
    const lamp = newLampPlace([-12, 12]);
    let dist = 0;
    const D = 300;
    // Comes into being out in the mist, beside the right branch.
    expect(updateLamp(lamp, 7, D - dist, right, 2.7, 0, () => true)).toBe(true);
    const placed = { x: [...lamp.x], y: lamp.y };
    // Ridden towards; at 150 m ahead the bikes line up for the left branch. The right branch is still drawn beside,
    // so the post outside it still stands (it is beside that road); every frame, nothing moves.
    for (let frame = 0; frame < 300; frame++) {
      dist += 0.6;
      const lined = D - dist < 150 ? left : right;
      updateLamp(lamp, 7, D - dist, lined, lined === left ? 0 : 2.7, 0, (j) => j === 1);
      expect(lamp.x).toEqual(placed.x);
      expect(lamp.y).toBe(placed.y);
    }
    // The post that no longer stands beside any road is taken away, not moved; the other still stands.
    expect(lamp.shown).toEqual([false, true]);
  });

  it('keeps its height above the ground as the bikes climb', () => {
    const lamp = newLampPlace([-12, 12]);
    updateLamp(lamp, 3, 290, right, 2.7, 0, () => true);
    // The bikes 2 m up: the same lamp is 0.7 m above them, and at its place across.
    updateLamp(lamp, 3, 200, right, 0.7, 2, () => true);
    expect(lamp.y - 2).toBeCloseTo(0.7);
    expect(lamp.x).toEqual(right);
  });

  it('takes a new place only while still out in the mist, unseen', () => {
    const lamp = newLampPlace([-12, 12]);
    updateLamp(lamp, 9, 295, right, 2.7, 0, () => true);
    expect(updateLamp(lamp, 9, FURNITURE_UNSEEN + 5, left, 0, 0, () => false)).toBe(true);
    expect(lamp.x).toEqual(left);
    expect(lamp.y).toBe(0);
    expect(lamp.shown).toEqual([true, true]);
    // Nearer, the same change leaves it where it is.
    expect(updateLamp(lamp, 9, FURNITURE_UNSEEN - 5, right, 2.7, 0, () => false)).toBe(false);
    expect(lamp.x).toEqual(left);
    expect(lamp.shown).toEqual([false, false]);
  });

  it('is placed afresh as another lamp when brought forward to the far end', () => {
    const lamp = newLampPlace([-12, 12]);
    updateLamp(lamp, 4, 100, right, 2.7, 0, () => false);
    updateLamp(lamp, 4, 90, left, 0, 0, () => false);
    expect(lamp.shown).toEqual([false, false]);
    updateLamp(lamp, 14, 296, left, 0, 0, () => true);
    expect(lamp.x).toEqual(left);
    expect(lamp.shown).toEqual([true, true]);
  });

  it('comes into being only where it is not yet seen, so a fresh place is never seen being taken', () => {
    // Furniture dissolves in from the far mist's edge (from the camera, which is behind the bikes).
    expect(FURNITURE_UNSEEN).toBeGreaterThanOrEqual(farMist.value.y - 5);
    for (const [name, r] of Object.entries(RECYCLED)) {
      expect(r.spacing * r.count - r.behind - r.nearer * r.spacing, name).toBeGreaterThan(FURNITURE_UNSEEN);
    }
  });

  it('gantries and footbridges keep their height, and are taken away rather than moved to another level', () => {
    const g: HeightPlace = { item: NaN, y: 0, gone: false };
    expect(updateHeight(g, 2, 280, 2.7, 0)).toBeCloseTo(2.7);
    expect(updateHeight(g, 2, 200, 2.7, 0)).toBeCloseTo(2.7);
    expect(g.gone).toBe(false);
    // Lined up for the branch on the ground: it stays up where it was, and is taken away.
    expect(updateHeight(g, 2, 150, 0, 0)).toBeCloseTo(2.7);
    expect(g.gone).toBe(true);
    // The next gantry brought forward is placed on the road as drawn.
    expect(updateHeight(g, 4, 280, 0, 0)).toBe(0);
    expect(g.gone).toBe(false);
  });
});
