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
 * The body is human, not a stick figure (Ed: "curved shoulders, thighs, etc - like humans rather than stick
 * men"; "make them filled and glowing, the number is dark"): filled with light in the prime's colour, shaded in
 * its vertices (brighter facing the camera, a rim of light at the edges) so its curves read without lights.
 *
 * The number, in dark digits, stays readable at every lean: it is on a glowing plate flush with the back while
 * the figure stands, and as the figure leans the plate is held upright facing back (turning against the lean),
 * so from the riding camera behind and above it always reads face-on, standing up off the back when flat.
 *
 * Cheap: the body is one mesh, the plate one, the digits one: three draw calls and a few thousand triangles a
 * figure (a light bike is about 12,000), in plain unlit materials (warmed at load with the bikes).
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
  // Figure space: y up, forward is -z, the feet at the origin (the lean pivots there). A human body, not a
  // stick figure (Ed, 2026-12-08: "curved shoulders, thighs, etc - like humans rather than stick men"):
  // a lofted torso, rounded shoulders and seat, tapered limbs with rounded joints, hands, feet, a head.
  const hip = 0.95;
  const shoulderY = 1.45;
  const headY = 1.7;
  const parts: THREE.BufferGeometry[] = [];
  const ball = (c: THREE.Vector3, rx: number, ry = rx, rz = rx) => {
    const g = new THREE.SphereGeometry(1, 10, 7);
    g.scale(rx, ry, rz);
    g.translate(c.x, c.y, c.z);
    parts.push(g);
  };
  /** a limb's segment: a tapered tube from a (radius ra) to b (radius rb); the joints are rounded by `ball` */
  const limb = (a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number) => {
    const len = a.distanceTo(b);
    const g = new THREE.CylinderGeometry(rb, ra, Math.max(1e-4, len), 12, 3, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    parts.push(g);
  };
  // The torso: rings from the hips to the base of the neck (x half width, z half depth, z offset), smoothed.
  const rings: [number, number, number, number][] = [
    [0.86, 0.15, 0.1, 0.01], [0.95, 0.165, 0.105, 0.0], [1.05, 0.15, 0.095, 0.0], [1.12, 0.14, 0.09, -0.005],
    [1.24, 0.165, 0.105, -0.01], [1.36, 0.185, 0.105, -0.005], [1.44, 0.17, 0.09, 0.0], [1.5, 0.09, 0.065, 0.005],
    [1.53, 0.055, 0.05, 0.005],
  ];
  {
    const SIDES = 18;
    const STEPS = 3;
    const smooth: [number, number, number, number][] = [];
    const at = (i: number) => rings[Math.max(0, Math.min(rings.length - 1, i))];
    for (let i = 0; i < rings.length - 1; i++) {
      for (let k = 0; k < STEPS; k++) {
        const t = k / STEPS;
        const cr = (j: number) => {
          const [p0, p1, p2, p3] = [at(i - 1)[j], at(i)[j], at(i + 1)[j], at(i + 2)[j]];
          return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
        };
        smooth.push([cr(0), cr(1), cr(2), cr(3)]);
      }
    }
    smooth.push(rings[rings.length - 1]);
    const pos: number[] = [];
    const idx: number[] = [];
    for (const [y, w, d, z] of smooth) {
      for (let j = 0; j < SIDES; j++) {
        const a = (j / SIDES) * Math.PI * 2;
        // A rounded-off box section: fuller across the back and chest than an ellipse.
        const c = Math.cos(a);
        const sn = Math.sin(a);
        pos.push(w * Math.sign(c) * Math.pow(Math.abs(c), 0.75), y, z + d * Math.sign(sn) * Math.pow(Math.abs(sn), 0.75));
      }
    }
    for (let i = 0; i < smooth.length - 1; i++) {
      for (let j = 0; j < SIDES; j++) {
        const a0 = i * SIDES + j;
        const b0 = i * SIDES + ((j + 1) % SIDES);
        idx.push(a0, a0 + SIDES, b0, b0, a0 + SIDES, b0 + SIDES);
      }
    }
    const torso = new THREE.BufferGeometry();
    torso.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    torso.setIndex(idx);
    torso.computeVertexNormals();
    parts.push(torso);
  }
  for (const side of [-1, 1]) {
    // Rounded shoulders, and the seat.
    ball(v(side * 0.19, 1.43, 0.0), 0.08, 0.075, 0.075);
    ball(v(side * 0.075, 0.9, 0.06), 0.095, 0.09, 0.08);
    // Legs a little apart, in a V: a full thigh, the knee, a calf with its swell, the ankle, the foot.
    const hp = v(side * 0.095, 0.9, 0.0);
    const knee = v(side * 0.15, 0.5, -0.01);
    const calf = v(side * 0.172, 0.33, 0.012);
    const ankle = v(side * 0.2, 0.08, 0.0);
    limb(hp, knee, 0.088, 0.054);
    limb(knee, calf, 0.054, 0.058);
    limb(calf, ankle, 0.058, 0.034);
    ball(knee, 0.056);
    ball(calf, 0.058);
    ball(ankle, 0.036);
    ball(v(side * 0.205, 0.045, -0.06), 0.045, 0.04, 0.12);
    // Arms held back along the sides and a little out, as a ski jumper flies; the hands flat, palms in.
    const sh = v(side * 0.205, 1.42, 0.01);
    const elbow = v(side * 0.265, 1.15, 0.08);
    const wrist = v(side * 0.31, 0.9, 0.14);
    limb(sh, elbow, 0.056, 0.042);
    limb(elbow, wrist, 0.042, 0.03);
    ball(elbow, 0.043);
    ball(wrist, 0.031);
    ball(v(side * 0.322, 0.83, 0.15), 0.025, 0.07, 0.045);
  }
  // Neck and head.
  limb(v(0, 1.5, 0.005), v(0, 1.6, -0.005), 0.055, 0.05);
  ball(v(0, headY, -0.01), 0.093, 0.118, 0.108);

  // One geometry, shaded in its vertices so its curves read without lights: brighter where it faces up and
  // back towards the riding camera, and brightest at its edges, a rim of light round the figure.
  const geos = parts.map((g) => {
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    return g.index ? g.toNonIndexed() : g;
  });
  for (const g of parts) g.dispose();
  const merged = mergeGeometries(geos)!;
  for (const g of geos) g.dispose();
  {
    const n = merged.getAttribute('normal');
    const shade = new Float32Array(n.count * 3);
    const key = new THREE.Vector3(0, 0.6, 0.8).normalize();
    for (let i = 0; i < n.count; i++) {
      const nx = n.getX(i);
      const ny = n.getY(i);
      const nz = n.getZ(i);
      const lit = Math.max(0, nx * key.x + ny * key.y + nz * key.z);
      const rim = Math.pow(Math.abs(nx), 2.5);
      const k = 0.42 + 0.4 * lit + 0.5 * rim;
      shade[i * 3] = shade[i * 3 + 1] = shade[i * 3 + 2] = k;
    }
    merged.setAttribute('color', new THREE.BufferAttribute(shade, 3));
  }

  // Filled with light in the prime's colour (through the live palette: recolour), lifted towards white so a
  // dark prime still glows against the strip.
  const prime = new THREE.Color(spec.neonColor);
  const glow = track(new THREE.MeshBasicMaterial({ color: prime.clone().lerp(new THREE.Color(1, 1, 1), 0.1).multiplyScalar(2.4), vertexColors: true }));
  const built = [glow.color.clone()];
  const figure = new THREE.Group();
  figure.add(new THREE.Mesh(track(merged), glow));

  // The number, in dark digits on the glowing back (Ed: "the number is dark"). It is on a glowing plate the
  // shape of the back, flush with it while the figure stands; as the figure leans the plate is held upright
  // facing back (see the top of the file), standing up off the back like a fin, so it reads at every lean.
  const jacketRemap = { value: IDENTITY };
  const backMat = track(new THREE.MeshBasicMaterial({
    transparent: true, side: THREE.DoubleSide, depthWrite: false, color: new THREE.Color(0.02, 0.02, 0.035),
  }));
  addRemap(backMat, jacketRemap);
  const plate = new THREE.Group();
  plate.position.set(0, 1.21, 0.112);
  const slab = new THREE.BoxGeometry(0.3, 0.4, 0.02);
  slab.deleteAttribute('uv');
  const slabColor = new Float32Array(slab.getAttribute('position').count * 3).fill(0.7);
  slab.setAttribute('color', new THREE.BufferAttribute(slabColor, 3));
  const panel = new THREE.Mesh(track(slab.toNonIndexed()), glow);
  slab.dispose();
  const back = new THREE.Mesh(track(new THREE.PlaneGeometry(0.28, 0.36)), backMat);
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
    plate.position.z = 0.112 + 0.13 * Math.sin(tilt);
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
    headLight: new THREE.Vector3(0, shoulderY * spec.scale, -0.12 * spec.scale),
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
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
