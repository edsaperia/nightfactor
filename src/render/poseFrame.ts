/**
 * Framing the pause screen's formation (Ed's bug, 2026-12-06: at peak 253 = 11 × 23 on a phone the 23 filled
 * the screen). The camera stands almost on the ground and looks up a touch; this finds how far back it must
 * stand, and how far the picture must slide up or down, so that every machine's whole box fits:
 *
 * - across the screen, with a margin on both sides;
 * - the bikes and the riders' chests (the lower 72% of each box) inside the band between the logo and the
 *   score; the riders' heads may rise above the band, into the logo (Ed: in front of it), but never off screen;
 * - nothing below the band (the score).
 *
 * Pure apart from three.js's maths, so the tests can check it without a browser.
 */
import * as THREE from 'three';

export interface Band {
  /** where the band starts and ends, 0 at the top of the screen to 1 at the bottom */
  top: number;
  bottom: number;
}

/** the share of each machine's height (wheels to helmet) that must stay inside the band */
export const BODY_SHARE = 0.72;
/** the margin kept at the screen's sides, in clip space (2 is the whole width) */
export const SIDE_MARGIN = 0.08;
/** the margin kept inside the band and below the screen's top, in clip space */
export const EDGE_MARGIN = 0.04;
/** how high the camera stands (metres): almost on the ground */
export const CAMERA_HEIGHT = 0.07;

export interface Framing {
  /** the camera's distance from the formation's front (metres along +z) */
  dist: number;
  /** the vertical slide of the picture, in clip space (the projection's y offset) */
  shift: number;
}

const corner = new THREE.Vector3();

/** Where the boxes fall on the screen from a camera at `dist` (clip space, before any slide). */
function measure(cam: THREE.PerspectiveCamera, boxes: readonly THREE.Box3[], dist: number, lookY: number, lookZ: number) {
  cam.position.set(0, CAMERA_HEIGHT, dist);
  cam.lookAt(0, lookY, lookZ);
  cam.updateMatrixWorld();
  let side = 0;
  let bottom = Infinity;
  let body = -Infinity;
  let top = -Infinity;
  for (const b of boxes) {
    const bodyY = b.min.y + (b.max.y - b.min.y) * BODY_SHARE;
    for (const x of [b.min.x, b.max.x]) {
      for (const z of [b.min.z, b.max.z]) {
        for (const y of [b.min.y, bodyY, b.max.y]) {
          corner.set(x, y, z).project(cam);
          side = Math.max(side, Math.abs(corner.x));
          if (y === b.min.y) bottom = Math.min(bottom, corner.y);
          else if (y === bodyY) body = Math.max(body, corner.y);
          else top = Math.max(top, corner.y);
        }
      }
    }
  }
  return { side, bottom, body, top };
}

/**
 * Stand the camera for these boxes (the posed machines, riders included, in world space) and set its
 * slide. `cam` must have its fov and aspect set; its projection matrix is updated and slid.
 */
export function frameFormation(cam: THREE.PerspectiveCamera, boxes: readonly THREE.Box3[], band: Band): Framing {
  cam.updateProjectionMatrix();
  const all = new THREE.Box3();
  for (const b of boxes) all.union(b);
  const tallest = Math.max(...boxes.map((b) => b.max.y - b.min.y));
  const lookY = tallest * 0.45;
  const lookZ = (all.min.z + all.max.z) / 2 - 1;
  // in clip space: the band's height, and the room from the band's bottom up to the screen's top
  const bandH = Math.max(0.1, (band.bottom - band.top) * 2) - 2 * EDGE_MARGIN;
  const room = band.bottom * 2 - 2 * EDGE_MARGIN;
  // Never inside or against the front machine.
  const nearest = all.max.z + 0.6;
  // How much too big the formation is from `d` (1 is a perfect fit): it only shrinks as the camera
  // moves back, so the fit is found by halving the interval (a fixed-point step overshoots and swings).
  const over = (d: number) => {
    const m = measure(cam, boxes, d, lookY, lookZ);
    return Math.max(m.side / (1 - SIDE_MARGIN), (m.body - m.bottom) / bandH, (m.top - m.bottom) / room);
  };
  let near = nearest;
  let far = nearest + 10;
  while (over(far) > 1 && far < 1000) far *= 2;
  let dist = far;
  if (over(near) <= 1) dist = near;
  else {
    for (let i = 0; i < 40; i++) {
      const mid = (near + far) / 2;
      if (over(mid) > 1) near = mid;
      else far = mid;
    }
    dist = far;
  }
  const m = measure(cam, boxes, dist, lookY, lookZ);
  // Slide: the bodies centred in the band; then the heads kept on screen and the wheels above the band's bottom.
  const centre = 1 - (band.top + band.bottom);
  let shift = centre - (m.body + m.bottom) / 2;
  if (m.top + shift > 1 - EDGE_MARGIN) shift = 1 - EDGE_MARGIN - m.top;
  const floor = 1 - 2 * band.bottom + EDGE_MARGIN;
  if (m.bottom + shift < floor) shift = floor - m.bottom;
  cam.projectionMatrix.elements[9] = -shift;
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  return { dist, shift };
}
