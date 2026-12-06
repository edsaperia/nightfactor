import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BODY_SHARE, EDGE_MARGIN, SIDE_MARGIN, frameFormation, type Band } from '../src/render/poseFrame';

/** A machine's box (riders included): `w` across, `h` tall, `l` long, at (x, z), turned by `turn`. */
function machine(x: number, z: number, w: number, h: number, l: number, turn = 0): THREE.Box3 {
  const box = new THREE.Box3(new THREE.Vector3(-w / 2, 0, -l / 2), new THREE.Vector3(w / 2, h, l / 2));
  return box.applyMatrix4(new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, -z));
}

const PHONE = { aspect: 390 / 844, fov: 74, band: { top: 0.16, bottom: 0.72 } };
const DESKTOP = { aspect: 1280 / 720, fov: 58, band: { top: 0.3, bottom: 0.78 } };

/** Every corner on screen: inside the sides, bodies in the band, heads below the top, wheels above the band's bottom. */
function check(boxes: THREE.Box3[], screen: { aspect: number; fov: number; band: Band }) {
  const cam = new THREE.PerspectiveCamera(screen.fov, screen.aspect, 0.05, 500);
  frameFormation(cam, boxes, screen.band);
  const p = new THREE.Vector3();
  const tol = 0.01;
  let side = 0;
  let lo = Infinity;
  let bodyHi = -Infinity;
  let hi = -Infinity;
  for (const b of boxes) {
    const bodyY = b.min.y + (b.max.y - b.min.y) * BODY_SHARE;
    for (const x of [b.min.x, b.max.x]) {
      for (const z of [b.min.z, b.max.z]) {
        for (const y of [b.min.y, bodyY, b.max.y]) {
          p.set(x, y, z).project(cam);
          expect(Math.abs(p.x)).toBeLessThanOrEqual(1 - SIDE_MARGIN + tol);
          expect(p.y).toBeLessThanOrEqual(1 - EDGE_MARGIN + tol);
          expect(p.y).toBeGreaterThanOrEqual(1 - 2 * screen.band.bottom + EDGE_MARGIN - tol);
          if (y === bodyY) expect(p.y).toBeLessThanOrEqual(1 - 2 * screen.band.top - EDGE_MARGIN + tol);
          // nothing behind the camera
          expect(p.z).toBeLessThan(1);
          side = Math.max(side, Math.abs(p.x));
          lo = Math.min(lo, p.y);
          hi = Math.max(hi, p.y);
          if (y === bodyY) bodyHi = Math.max(bodyHi, p.y);
        }
      }
    }
  }
  // And it fills the room: one of the limits is reached (the camera came as close as it may), so the
  // formation is never left small in the middle of the screen.
  const bandH = (screen.band.bottom - screen.band.top) * 2 - 2 * EDGE_MARGIN;
  const room = screen.band.bottom * 2 - 2 * EDGE_MARGIN;
  const fill = Math.max(side / (1 - SIDE_MARGIN), (bodyHi - lo) / bandH, (hi - lo) / room);
  expect(fill).toBeGreaterThan(0.97);
  return cam;
}

describe('framing the pause screen formation', () => {
  it("fits Ed's 253 = 11 × 23 on a phone: the big 23 in front, the 11 beside it", () => {
    check([machine(-0.6, 0.3, 1.0, 1.9, 2.6, 0.3), machine(1.0, 0.6, 0.7, 1.5, 1.9, 0.4)], PHONE);
    check([machine(-0.6, 0.3, 1.0, 1.9, 2.6, 0.3), machine(1.0, 0.6, 0.7, 1.5, 1.9, 0.4)], DESKTOP);
  });

  it('fits a lone big machine, a titan with a scooter, and a wide row', () => {
    for (const screen of [PHONE, DESKTOP]) {
      check([machine(0, 0, 1.0, 1.9, 2.6, 0.3)], screen);
      check([machine(-1.2, 0.4, 2.4, 3.2, 6.5, 0.3), machine(2.4, 1.2, 0.6, 1.4, 1.6, 0.5)], screen);
      const row = [0, -1, 1, -2, 2, -3, 3].map((k) => machine(k * 1.3, Math.abs(k) * 0.85, 0.6, 1.4, 1.6, Math.sign(k) * 0.4));
      check(row, screen);
    }
  });

  it('fills the screen at 360 on a desktop (the solver once swung and stopped far out)', () => {
    const at = (x: number, z: number, turn: number) => machine(x, z, 1.1, 1.9, 2.0, Math.PI + turn);
    check([at(0, 0, 0.3), at(-1.3, 0.85, -0.37), at(1.3, 0.85, 0.37), at(-2.6, 1.7, -0.44), at(2.6, 1.7, 0.44), at(-0.7, 2.42, -0.3)], DESKTOP);
  });

  it('keeps the camera out of the front machine', () => {
    const cam = check([machine(0, 0, 2.4, 3.2, 6.5, 0.3)], PHONE);
    expect(cam.position.z).toBeGreaterThan(3.25 + 0.5);
  });
});
