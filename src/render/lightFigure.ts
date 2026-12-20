/**
 * The riders in hyperspace (Ed, 2026-12-08, question 497): the bikes fade out entirely and each rider is a
 * figure traced in glowing light in its prime's colour. Drawing only.
 *
 * The pose (Ed: "they don't reach forward, they are arms by their side, headfirst when fastest, 'standing'
 * when slowest"; "not crouching, just standing with arms by their sides, arms and legs slightly apart, and
 * they tilt forward with speed"; "a pose a bit like when someone does ski jump"): a straight figure, arms
 * held back along the sides and a little out, legs a little apart in a V, the whole body leaning forward
 * from the feet. How far it leans follows the number (`figureTilt`): upright at 5 billion, where the bikes come
 * back to the city (Ed, 2026-12-09, question 545: "Upright at 500 million", where hyperspace then ended; moved with
 * hyperspace, to 500 billion at a trillion and to 5 billion at ten billion, Ed, 2026-12-10, question 568; it was 100
 * million, question 497), already leaning a little at ten billion, where hyperspace begins (about 10°), 39° at a
 * hundred billion and flat, headfirst, at a hundred trillion: the curve it had at a billion, ten times higher. Faster
 * still it turns into a stream of glittering light (`figureGlitter`), all glitter from about three quadrillion to the
 * ceiling (ten times higher would be past the ceiling, so it is squeezed into what is left: it was a quadrillion).
 *
 * The body is human, not a stick figure (Ed: "curved shoulders, thighs, etc - like humans rather than stick
 * men"; "make them filled and glowing, the number is dark"): filled with light in the prime's colour, shaded in
 * its vertices (brighter where it faces up and back towards the camera; no rim, Ed) so its curves read without lights.
 *
 * The number is printed straight on the back in dark digits (Ed: "can we put the dark numbers straight on their
 * backs?"), following its curve and leaning with it.
 *
 * Cheap: the body is one mesh, the digits one, the glitter one: three draw calls and under 5,000 triangles a
 * figure (a light bike is about 12,000), in plain unlit materials (warmed at load with the bikes).
 */
import * as THREE from 'three';
/**
 * The riders' own layer (as well as the scene's): the figure's body, its back digits and its glitter, so the view can
 * draw them alone into a mask for their colour split (view.ts renderRiderMask; Ed, 2026-12-16, question 688).
 */
export const RIDER_LAYER = 2;
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { addRemap } from './remap';
import { JacketShow, jacketPlate } from './jacket';
import type { Bike, BikeSpec, RiderPose } from './bike';

/** the lean for a number (radians): 0 at 5 billion (UPRIGHT_AT) and below, about 10° at ten billion, 90° from a hundred trillion to the ceiling */
export function figureTilt(n: number): number {
  const t = Math.max(0, Math.min(1, (Math.log10(Math.max(1, n)) - UPRIGHT_AT) / (FLAT_AT - UPRIGHT_AT)));
  // Easing out: leaning from the start, about 10° at ten billion, 39° at a hundred billion, settling gently into flat at a hundred trillion.
  return (Math.PI / 2) * (1 - Math.pow(1 - t, 1.6));
}

/** the power of ten at which a figure is flat, headfirst (a hundred trillion), and where it is all glitter (about three quadrillion) */
const FLAT_AT = 14;
/** log10 of the number where a figure stands upright: 5 billion, where hyperspace ends (tuning.hyperspaceLeave; Ed, 2026-12-09, question 545, then 2026-12-10, question 568) */
const UPRIGHT_AT = Math.log10(5e9);
const GLITTER_AT = 15.5;

/**
 * How far a figure has turned into a stream of glittering light (Ed, 2026-12-08: "after the figure goes
 * entirely flat and we go even faster, to the top speeds in the game, they just become streams of
 * glittering light"): 0 up to a hundred trillion, where it is flat, rising smoothly to 1 at about three
 * quadrillion and on to the ceiling.
 */
export function figureGlitter(n: number): number {
  const t = Math.max(0, Math.min(1, (Math.log10(Math.max(1, n)) - FLAT_AT) / (GLITTER_AT - FLAT_AT)));
  return t * t * (3 - 2 * t);
}

/** how big a figure is drawn, from its bike's size (bigger primes still read bigger, but less so than their bikes) */
export const figureScale = (bikeScale: number): number => 0.95 * Math.pow(bikeScale, 0.6);

const IDENTITY = new THREE.Matrix3();
/** how bright every figure glows (its colour's luminance), and the most any one channel may reach */
const GLOW = 2.9;
const GLOW_MOST = 7;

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
  // back towards the riding camera (no rim of light at the edges: Ed, 2026-12-08).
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
      const k = 0.75 + 0.4 * lit;
      shade[i * 3] = shade[i * 3 + 1] = shade[i * 3 + 2] = k;
    }
    merged.setAttribute('color', new THREE.BufferAttribute(shade, 3));
  }

  // Filled with light in the prime's colour (through the live palette: recolour), lifted towards white so a
  // dark prime still glows against the strip.
  const prime = new THREE.Color(spec.neonColor);
  // Every figure glows as hard (Ed, 2026-12-08: "they should all glow that hard"): its colour brought to one
  // brightness, as bright as a pale prime's, whatever its own (a dark blue is lifted as far as a cream).
  const fill = prime.clone().lerp(new THREE.Color(1, 1, 1), 0.1);
  const lum = 0.2126 * fill.r + 0.7152 * fill.g + 0.0722 * fill.b;
  fill.multiplyScalar(GLOW / Math.max(0.05, lum));
  const peak = Math.max(fill.r, fill.g, fill.b);
  if (peak > GLOW_MOST) fill.multiplyScalar(GLOW_MOST / peak);
  const glow = track(new THREE.MeshBasicMaterial({ color: fill, vertexColors: true }));
  const built = [glow.color.clone()];
  const figure = new THREE.Group();
  figure.add(new THREE.Mesh(track(merged), glow));

  // The number, in dark digits straight on the back, curving round it (Ed: "the number is dark"; "put the
  // dark numbers straight on their backs").
  const jacketRemap = { value: IDENTITY };
  // (its back faces and its front faces two meshes: jacketPlate, below)
  const backMaterial = (side: THREE.Side) => {
    const m = track(new THREE.MeshBasicMaterial({
      transparent: true, side, depthWrite: false, color: new THREE.Color(0.02, 0.02, 0.035),
      // Colour blends as normal transparency; the frame's alpha is cut where the digits are, as the floating
      // numbers cut it (labels.ts), so the lens (lens.ts, uCut) can take the glow back off them: they cut through it.
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    }));
    addRemap(m, jacketRemap);
    return m;
  };
  const backGeo = new THREE.PlaneGeometry(0.3, 0.38, 8, 1);
  {
    // Bent round the back (its section is a rounded box: flat across the middle, curving away at the sides).
    const pos = backGeo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      pos.setZ(i, -0.9 * x * x - 2.2 * x * x * x * x);
    }
    backGeo.computeVertexNormals();
  }
  const { plate: back, materials: backMats } = jacketPlate(track(backGeo), backMaterial);
  back.position.set(0, 1.23, 0.113);
  back.visible = false;
  figure.add(back);
  // (plain digits, no edge: stroke 0)
  const jacketShow = new JacketShow(back, backMats, 0);

  // The glitter: sparks of light streaming back from where the figure was, in its colour, twinkling.
  const SPARKS = 100;
  const spark = new THREE.OctahedronGeometry(1, 0);
  const sparkVerts = spark.toNonIndexed();
  spark.dispose();
  const per = sparkVerts.getAttribute('position').count;
  const unit = sparkVerts.getAttribute('position').array as Float32Array;
  const gPos = new Float32Array(SPARKS * per * 3);
  const gCol = new Float32Array(SPARKS * per * 3).fill(2.2);
  const glitterGeo = new THREE.BufferGeometry();
  glitterGeo.setAttribute('position', new THREE.BufferAttribute(gPos, 3).setUsage(THREE.DynamicDrawUsage));
  glitterGeo.setAttribute('color', new THREE.BufferAttribute(gCol, 3));
  sparkVerts.dispose();
  const glitter = new THREE.Mesh(track(glitterGeo), glow);
  glitter.frustumCulled = false;
  glitter.visible = false;
  // each spark's own: across, up, where along the stream, how fast, how big, its twinkle
  const sp = Array.from({ length: SPARKS }, (_, i) => {
    const r = (k: number) => {
      const x = Math.sin((i + 1) * 12.9898 * k + spec.seed * 0.0001) * 43758.5453;
      return x - Math.floor(x);
    };
    const a = r(1) * Math.PI * 2;
    const rad = Math.sqrt(r(2));
    return { cx: Math.cos(a) * rad, cy: Math.sin(a) * rad, along: r(3), speed: 0.6 + 0.8 * r(4), size: 0.03 + 0.05 * r(5), ph: r(6) * 6.28 };
  });
  let glitterAmount = 0;
  let clock = 0;
  const stepGlitter = () => {
    // The stream runs back along the road from just ahead of where the head was, widest at the front,
    // longer as the glitter takes over.
    const L = 1.6 + 6 * glitterAmount;
    for (let i = 0; i < SPARKS; i++) {
      const q = sp[i];
      const u = (q.along + clock * q.speed * 0.9) % 1;
      const spread = 0.34 * (1 - 0.6 * u) * (0.6 + 0.4 * glitterAmount);
      const cx = q.cx * spread;
      const cy = 0.5 + q.cy * spread;
      const cz = -1.75 + u * L;
      // Twinkling: each spark swelling and dying away to its own rhythm, smaller towards the tail.
      const tw = Math.max(0, Math.sin(clock * 11 + q.ph));
      const k = q.size * (0.25 + 0.75 * tw * tw) * (1 - 0.6 * u) * Math.min(1, glitterAmount * 3);
      const o = i * per * 3;
      for (let j = 0; j < per; j++) {
        gPos[o + j * 3] = cx + unit[j * 3] * k;
        gPos[o + j * 3 + 1] = cy + unit[j * 3 + 1] * k;
        gPos[o + j * 3 + 2] = cz + unit[j * 3 + 2] * k * 2.5;
      }
    }
    glitterGeo.getAttribute('position').needsUpdate = true;
  };

  const faceAnchor = new THREE.Object3D();
  faceAnchor.position.set(0, headY, 0);
  faceAnchor.rotation.y = Math.PI / 2;
  figure.add(faceAnchor);

  // (on the riders' layer too: RIDER_LAYER)
  for (const m of [figure.children[0], back, glitter]) m.layers.enable(RIDER_LAYER);
  const group = new THREE.Group();
  group.add(figure, glitter);
  group.scale.setScalar(spec.scale);
  // (spun by the view like wheels; nothing turns)
  const wheels: [THREE.Object3D, THREE.Object3D] = [new THREE.Object3D(), new THREE.Object3D()];

  let tilt = 0;
  let assembled = 1;
  const place = () => {
    // Leaning forward from the feet, the feet lifting off the strip as it goes flat, gliding.
    figure.rotation.x = -tilt;
    figure.position.y = 0.45 * Math.sin(tilt);
    const e = 1 - Math.pow(1 - assembled, 3);
    // Past flat, the body thins away into the glitter streaming back from it.
    const body = 1 - glitterAmount;
    figure.visible = assembled > 0.01 && body > 0.02;
    // Gathering out of light from the feet up.
    figure.scale.set((0.4 + 0.6 * e) * body, Math.max(0.001, e) * (0.6 + 0.4 * body), (0.4 + 0.6 * e) * body);
    glitter.visible = assembled > 0.01 && glitterAmount > 0.01;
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
    setGlitter(amount: number) {
      if (amount === glitterAmount) return;
      glitterAmount = amount;
      place();
      if (glitter.visible) stepGlitter();
    },
    tick(dt: number) {
      jacketShow.tick(dt);
      if (!glitter.visible) return;
      clock += dt;
      stepGlitter();
    },
    setAssembly(amount: number) {
      if (amount === assembled) return;
      assembled = amount;
      place();
    },
    setJacket(text: string, color: THREE.Color) {
      // Plain dark digits, no edge (Ed: "don't give the digits an outline"); the bloom is kept off them in the
      // lens (Ed: "can you make it so the bloom doesn't bloom over them?").
      jacketShow.set(text, color);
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
