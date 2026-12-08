/**
 * The riders in hyperspace (Ed, 2026-12-08, question 497): the bikes fade out entirely and each rider is a
 * figure traced in glowing light in its prime's colour. Drawing only.
 *
 * The pose (Ed: "they don't reach forward, they are arms by their side, headfirst when fastest, 'standing'
 * when slowest"; "not crouching, just standing with arms by their sides, arms and legs slightly apart, and
 * they tilt forward with speed"; "a pose a bit like when someone does ski jump"): a straight figure, arms
 * held back along the sides and a little out, legs a little apart in a V, the whole body leaning forward
 * from the feet. How far it leans follows the number (`figureTilt`): upright at 100 million, where the
 * bikes come back to the city, already leaning at a billion, where hyperspace begins, and flat, headfirst,
 * at the ceiling.
 *
 * The number on the back stays readable at every lean: it is printed on the back while the figure stands,
 * and as the figure leans it is held upright facing back (a plate turning against the lean), so from the
 * riding camera behind and above it always reads face-on, standing up off the back when the figure is flat.
 *
 * Cheap: every line of light is one mesh, the faint body of energy one mesh, the number and its dark panel one
 * each: four draw calls and about 1,100 triangles a figure, in materials the bikes already use (no new shaders).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { addRemap } from './remap';
import { jacketBackTexture } from './jacket';
import type { Bike, BikeSpec, RiderPose } from './bike';

/** the lean for a number (radians): 0 at 100 million and below, about 28° at a billion, 90° at the ceiling */
export function figureTilt(n: number): number {
  const lo = 8;
  const hi = Math.log10(9_007_199_254_740_991);
  const t = Math.max(0, Math.min(1, (Math.log10(Math.max(1, n)) - lo) / (hi - lo)));
  // Easing out: leaning from the start, about 28° at a billion, settling gently into flat at the top.
  return (Math.PI / 2) * (1 - Math.pow(1 - t, 2.8));
}

/** how big a figure is drawn, from its bike's size (bigger primes still read bigger, but less so than their bikes) */
export const figureScale = (bikeScale: number): number => 0.95 * Math.pow(bikeScale, 0.6);

const IDENTITY = new THREE.Matrix3();

/** A tube between two points (open, six sides), placed in figure space. */
function tube(a: THREE.Vector3, b: THREE.Vector3, r: number, sides = 6): THREE.BufferGeometry {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r, r, Math.max(1e-4, len), sides, 1, true);
  g.deleteAttribute('uv');
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}

/**
 * A figure of light, in the shape the drawing uses for a bike (`Bike`), so it rides in the formation's
 * slots, packs and pools like one. Its own extra: `setTilt`, the lean.
 */
export function buildLightFigure(spec: BikeSpec): Bike {
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(x: T): T => {
    disposables.push(x);
    return x;
  };
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // Figure space: y up, forward is -z, the feet at the origin (the lean pivots there).
  const hip = 0.95;
  const shoulderY = 1.45;
  const headY = 1.68;
  const S = 0.2; // shoulders, half width
  const H = 0.11; // hips, half width
  const lines: THREE.BufferGeometry[] = [];
  const body: THREE.BufferGeometry[] = [];
  const line = (a: THREE.Vector3, b: THREE.Vector3, r = 0.034) => lines.push(tube(a, b, r));
  for (const side of [-1, 1]) {
    // Legs a little apart, in a V; a short foot forward.
    const hp = v(side * H, hip, 0);
    const knee = v(side * 0.15, 0.5, -0.01);
    const ankle = v(side * 0.2, 0.06, 0);
    line(hp, knee);
    line(knee, ankle);
    line(ankle, v(side * 0.21, 0.03, -0.14), 0.028);
    body.push(tube(hp, knee, 0.07), tube(knee, ankle, 0.055));
    // Arms held back along the sides and a little out, as a ski jumper flies.
    const sh = v(side * S, shoulderY, 0.01);
    const elbow = v(side * 0.27, 1.16, 0.08);
    const hand = v(side * 0.32, 0.88, 0.14);
    line(sh, elbow, 0.03);
    line(elbow, hand, 0.03);
    body.push(tube(sh, elbow, 0.05), tube(elbow, hand, 0.042));
    // The torso's outline: shoulder to hip down each side.
    line(sh, v(side * 0.15, 1.18, 0.02));
    line(v(side * 0.15, 1.18, 0.02), hp);
  }
  line(v(-S, shoulderY, 0.01), v(S, shoulderY, 0.01));
  line(v(-H, hip, 0), v(H, hip, 0));
  line(v(0, shoulderY, 0.01), v(0, headY - 0.12, 0.0), 0.03);
  // The head: a ring of light round a faint glowing head.
  const ring = new THREE.TorusGeometry(0.115, 0.028, 4, 18);
  ring.deleteAttribute('uv');
  ring.translate(0, headY, 0);
  lines.push(ring);
  const head = new THREE.SphereGeometry(0.11, 10, 8);
  head.deleteAttribute('uv');
  head.scale(0.9, 1.08, 1);
  head.translate(0, headY, 0);
  body.push(head);
  // The body of energy: a soft tapered torso.
  const torso = new THREE.CylinderGeometry(0.17, 0.12, shoulderY - hip, 8, 1);
  torso.deleteAttribute('uv');
  torso.scale(1, 1, 0.55);
  torso.translate(0, (shoulderY + hip) / 2, 0.01);
  body.push(torso);

  // In the prime's colour, through the live palette (recolour); the energy faint and added.
  const prime = new THREE.Color(spec.neonColor);
  // Bright enough to read against the strip whatever the prime's colour (a dark blue too): lifted towards white.
  const glow = track(new THREE.MeshBasicMaterial({ color: prime.clone().lerp(new THREE.Color(1, 1, 1), 0.25).multiplyScalar(3) }));
  const energy = track(new THREE.MeshBasicMaterial({
    color: prime.clone().multiplyScalar(0.6), transparent: true, opacity: 0.45,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  }));
  const built = [glow.color.clone(), energy.color.clone()];
  const figure = new THREE.Group();
  const lineMesh = new THREE.Mesh(track(mergeGeometries(lines)!), glow);
  const bodyMesh = new THREE.Mesh(track(mergeGeometries(body)!), energy);
  bodyMesh.renderOrder = 1;
  for (const g of [...lines, ...body]) g.dispose();
  figure.add(lineMesh, bodyMesh);

  // The number: on the back, held upright facing back as the figure leans (see the top of the file).
  const jacketRemap = { value: IDENTITY };
  const backMat = track(new THREE.MeshBasicMaterial({
    transparent: true, side: THREE.DoubleSide, depthWrite: false, color: new THREE.Color(1, 1, 1),
  }));
  addRemap(backMat, jacketRemap);
  const plate = new THREE.Group();
  plate.position.set(0, 1.2, 0.12);
  // On a dark panel, as the bikes' numbers are on dark jackets, so the digits never wash out in the glow.
  const panelMat = track(new THREE.MeshBasicMaterial({ color: 0x040408, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide }));
  const panelGeo = track(new THREE.PlaneGeometry(0.62, 0.72));
  const panel = new THREE.Mesh(panelGeo, panelMat);
  panel.position.z = 0.005;
  panel.renderOrder = 1;
  const back = new THREE.Mesh(track(new THREE.PlaneGeometry(0.58, 0.72)), backMat);
  back.position.z = 0.012;
  back.visible = false;
  back.renderOrder = 2;
  back.userData.detail = 'number';
  plate.add(panel, back);
  figure.add(plate);

  const faceAnchor = new THREE.Object3D();
  faceAnchor.position.set(0, headY, 0);
  faceAnchor.rotation.y = Math.PI / 2;
  figure.add(faceAnchor);

  const group = new THREE.Group();
  group.add(figure);
  group.scale.setScalar(spec.scale);
  // (spun by the view like wheels; nothing turns)
  const wheels: [THREE.Object3D, THREE.Object3D] = [new THREE.Object3D(), new THREE.Object3D()];

  let tilt = 0;
  let assembled = 1;
  const place = () => {
    // Leaning forward from the feet, the feet lifting off the strip as it goes flat, gliding.
    figure.rotation.x = -tilt;
    figure.position.y = 0.45 * Math.sin(tilt);
    // The number stays upright, facing back, at every lean: it stands up off the back as the figure goes flat.
    plate.rotation.x = tilt;
    plate.position.z = 0.12 + 0.12 * Math.sin(tilt);
    const e = 1 - Math.pow(1 - assembled, 3);
    figure.visible = assembled > 0.01;
    // Gathering out of light from the feet up.
    figure.scale.set(0.4 + 0.6 * e, Math.max(0.001, e), 0.4 + 0.6 * e);
  };
  place();

  let remap: THREE.Matrix3 | null = null;
  const tmp = new THREE.Color();
  const apply = (target: THREE.Color, base: THREE.Color) => {
    if (!remap) return void target.copy(base);
    const m = remap.elements;
    tmp.copy(base);
    target.setRGB(
      Math.max(0, m[0] * tmp.r + m[3] * tmp.g + m[6] * tmp.b),
      Math.max(0, m[1] * tmp.r + m[4] * tmp.g + m[7] * tmp.b),
      Math.max(0, m[2] * tmp.r + m[5] * tmp.g + m[8] * tmp.b),
    );
  };

  const height = (headY + 0.14) * spec.scale;
  return {
    spec,
    group,
    wheels,
    wheelRadii: [1, 1],
    tailLight: new THREE.Vector3(0, hip * spec.scale, 0.1 * spec.scale),
    headLight: new THREE.Vector3(0, shoulderY * spec.scale, -0.1 * spec.scale),
    tailWidth: 0.3 * spec.scale,
    height,
    hasLegs: true,
    faceAnchor,
    pipeTip: new THREE.Vector3(0, 0, 0),
    setArmour() {},
    setHead() {},
    setPose(_pose: RiderPose) {},
    setTilt(radians: number) {
      if (radians === tilt) return;
      tilt = radians;
      place();
    },
    setAssembly(amount: number) {
      if (amount === assembled) return;
      assembled = amount;
      place();
    },
    setJacket(text: string, color: THREE.Color) {
      backMat.map = jacketBackTexture(text, color);
      backMat.needsUpdate = true;
      back.visible = true;
    },
    recolour(m: THREE.Matrix3 | null) {
      remap = m && !m.equals(IDENTITY) ? m : null;
      jacketRemap.value = remap ?? IDENTITY;
      apply(glow.color, built[0]);
      apply(energy.color, built[1]);
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
