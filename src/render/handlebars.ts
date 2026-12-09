/**
 * Handlebars in keeping with each machine (Ed, 2026-12-09: "Improve the models for handlebars (this is mostly
 * for the pause screen where they're seen up close, but it can be everywhere if it's cheap.) Have them in
 * keeping with the bike's tier (futuristic for futuristic bikes etc."). Drawing only.
 *
 * One design per kind of machine: today's scooter (an upright bar under a body-coloured cover, mirrors on
 * stalks), street bike (a tube bar on risers, levers, bar-end weights), cruiser (wide and swept back on tall
 * risers), superbike (clip-ons under a top clamp), titan (a heavy machined bar on blocks), the cowl bikes
 * (short stubs out of the fairing); then the exo-bike (an angular plated yoke, lit rings on the grips), the
 * hover bike (a U-yoke on a column, glowing rings), the phase bike (solid in the middle, traced in light out to
 * the grips), the light bike (bars traced in light, glowing grips) and the starship (a flight yoke with horns).
 *
 * The grips are exactly where the riders' hands are put (armIK.ts): centred on `hand` either side, on the line
 * through `grip`. Everything is made of the bike's own materials, so it merges into the frame's meshes (no new
 * draw calls) and stays a few hundred triangles; the pause screen's close-up pass refines it like any other
 * part (closeDetail.ts: rounder rods, and ribbed rubber on the grips marked `detail: 'grip'`).
 */
import * as THREE from 'three';

export type BarKind = 'scooter' | 'street' | 'cruiser' | 'super' | 'titan' | 'cowl' | 'exo' | 'hover' | 'phase' | 'light' | 'star';

export interface BarTools {
  rod: (a: THREE.Vector3, b: THREE.Vector3, radius: number, mat: THREE.Material, sides?: number) => THREE.Mesh;
  box: (mat: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number) => THREE.Mesh;
  track: <T extends THREE.BufferGeometry>(g: T) => T;
  add: <T extends THREE.Object3D>(o: T) => T;
}

export interface BarMats {
  metal: THREE.Material;
  trim: THREE.Material;
  body: THREE.Material;
  neon: THREE.Material;
  plate: THREE.Material;
}

export interface BarPlace {
  kind: BarKind;
  /** where the bars are mounted on the machine (the top of the forks or the column), profile space */
  mount: THREE.Vector3;
  /** the middle of the line the grips are on, profile space */
  grip: THREE.Vector3;
  /** how far out either side each hand's centre is */
  hand: number;
  /** the rider's scale against the machine's: grips are sized for the hands */
  rs: number;
  /** how far out the fork tubes are */
  forkZ: number;
}

export function buildHandlebars(t: BarTools, m: BarMats, p: BarPlace): void {
  const { mount: M, grip: G, hand, rs: s } = p;
  const v = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
  // each grip, as long as a gloved hand and a little more
  const inner = hand - 0.075 * s;
  const outer = hand + 0.07 * s;
  const gripR = 0.022 * s;
  const ring = (x: number, y: number, z: number, r: number, tube: number, mat: THREE.Material) => {
    const ringMesh = new THREE.Mesh(t.track(new THREE.TorusGeometry(r, tube, 5, 14)), mat);
    ringMesh.position.set(x, y, z);
    return t.add(ringMesh);
  };
  const grips = (mat: THREE.Material, r = gripR, sides = 10) => {
    for (const side of [-1, 1]) {
      const g = t.rod(v(G.x, G.y, side * inner), v(G.x, G.y, side * outer), r, mat, sides);
      g.userData.detail = 'grip';
    }
  };
  const barEnds = (mat: THREE.Material, r = 0.026 * s, len = 0.025 * s, sides = 10) => {
    for (const side of [-1, 1]) t.rod(v(G.x, G.y, side * outer), v(G.x, G.y, side * (outer + len)), r, mat, sides);
  };
  const levers = (r = 0.0065 * s) => {
    for (const side of [-1, 1]) {
      // a perch clamped on the bar inboard of the grip, and the lever reaching forward of the fingers
      t.rod(v(G.x, G.y, side * (inner - 0.012 * s)), v(G.x, G.y, side * (inner - 0.035 * s)), gripR * 1.25, m.metal, 8);
      t.rod(v(G.x + 0.03 * s, G.y + 0.004, side * (inner - 0.02 * s)), v(G.x + 0.075 * s, G.y - 0.02 * s, side * (outer - 0.015 * s)), r, m.metal, 5);
    }
  };
  /** a straight bar between the grips' inner ends (or a narrower span) */
  const bar = (mat: THREE.Material, r: number, half = inner, x = G.x, y = G.y, sides = 8) => t.rod(v(x, y, -half), v(x, y, half), r, mat, sides);
  /** risers from the mount up to the bar */
  const risers = (mat: THREE.Material, r: number, z: number, top: THREE.Vector3) => {
    for (const side of [-1, 1]) t.rod(v(M.x, M.y - 0.03, side * z), v(top.x, top.y, side * z), r, mat, 8);
  };

  switch (p.kind) {
    case 'scooter': {
      // An upright bar under a cover in the body's paint, round grips, and a mirror either side on a stalk.
      bar(m.metal, 0.017 * s);
      t.box(m.body, G.x + 0.015 * s, G.y - 0.01 * s, 0, 0.13 * s, 0.075 * s, inner * 1.1);
      t.box(m.trim, G.x + 0.06 * s, G.y + 0.01 * s, 0, 0.03 * s, 0.05 * s, inner * 0.6);
      if (G.distanceTo(M) > 0.03) t.rod(M, v(G.x + 0.01, G.y - 0.03 * s), 0.024, m.metal, 8);
      grips(m.trim, gripR * 1.1, 12);
      barEnds(m.metal, 0.02 * s, 0.012 * s);
      levers();
      for (const side of [-1, 1]) {
        const foot = v(G.x + 0.01 * s, G.y + 0.02 * s, side * inner * 0.72);
        const top = v(G.x - 0.03 * s, G.y + 0.24 * s, side * (inner * 0.72 + 0.09 * s));
        t.rod(foot, top, 0.007 * s, m.metal, 5);
        // the mirror: a round head facing back
        t.rod(v(top.x - 0.012 * s, top.y, top.z), v(top.x + 0.012 * s, top.y, top.z), 0.055 * s, m.body, 12);
        t.rod(v(top.x - 0.016 * s, top.y, top.z), v(top.x - 0.011 * s, top.y, top.z), 0.046 * s, m.metal, 12);
      }
      break;
    }
    case 'street': {
      // A tube bar on short risers from the top clamp, bent up and back to the grips; levers, bar-end weights.
      t.box(m.trim, M.x, M.y - 0.05, 0, 0.12, 0.035, p.forkZ * 2 + 0.06);
      const mid = v(G.x + 0.035 * s, G.y - 0.03 * s);
      risers(m.metal, 0.02 * s, 0.05 * s, mid);
      bar(m.metal, 0.016 * s, inner * 0.45, mid.x, mid.y);
      for (const side of [-1, 1]) t.rod(v(mid.x, mid.y, side * inner * 0.45), v(G.x, G.y, side * inner), 0.016 * s, m.metal, 8);
      grips(m.trim);
      barEnds(m.metal);
      levers();
      break;
    }
    case 'cruiser': {
      // Wide and swept back, chromed, on tall risers: out and forward from the risers, then back to the grips.
      const top = v(G.x + 0.13 * s, G.y - 0.06 * s);
      risers(m.metal, 0.022 * s, 0.06 * s, top);
      bar(m.metal, 0.018 * s, 0.06 * s, top.x, top.y);
      for (const side of [-1, 1]) {
        const elbow = v(top.x + 0.03 * s, top.y + 0.02 * s, side * inner * 0.55);
        t.rod(v(top.x, top.y, side * 0.06 * s), elbow, 0.018 * s, m.metal, 8);
        t.rod(elbow, v(G.x, G.y, side * inner), 0.018 * s, m.metal, 8);
      }
      grips(m.trim, gripR * 1.15, 12);
      barEnds(m.metal, 0.024 * s, 0.03 * s);
      levers();
      break;
    }
    case 'super': {
      // Clip-ons: a top clamp across the fork tops, and a short tube from each down and out to its grip.
      const clampY = M.y - 0.04;
      t.box(m.trim, M.x, clampY, 0, 0.13, 0.03, p.forkZ * 2 + 0.07);
      for (const side of [-1, 1]) {
        const collar = v(M.x + 0.01, clampY - 0.04, side * p.forkZ);
        t.rod(v(collar.x, collar.y - 0.03, collar.z), v(collar.x, collar.y + 0.03, collar.z), 0.032 * s, m.metal, 10);
        t.rod(collar, v(G.x, G.y, side * inner), 0.017 * s, m.metal, 8);
      }
      grips(m.trim);
      barEnds(m.metal, 0.024 * s, 0.02 * s);
      levers();
      break;
    }
    case 'titan': {
      // A heavy machined bar, square in section, on two blocks, with bosses either side and chunky levers.
      const mid = v(G.x + 0.02 * s, G.y - 0.02 * s);
      for (const side of [-1, 1]) {
        t.box(m.metal, M.x, (M.y + mid.y) / 2, side * 0.08 * s, 0.07 * s, Math.max(0.04, Math.abs(M.y - mid.y) + 0.04), 0.05 * s);
      }
      t.box(m.metal, mid.x, mid.y, 0, 0.05 * s, 0.042 * s, inner * 2);
      for (const side of [-1, 1]) {
        t.box(m.trim, mid.x, mid.y + 0.004, side * inner * 0.55, 0.062 * s, 0.05 * s, 0.05 * s);
        t.rod(v(mid.x, mid.y, side * inner), v(G.x, G.y, side * inner), 0.02 * s, m.metal, 6);
      }
      grips(m.trim, gripR * 1.2, 12);
      barEnds(m.metal, 0.034 * s, 0.03 * s, 6);
      levers(0.01 * s);
      break;
    }
    case 'cowl': {
      // Short stubs straight out of the fairing's sides, each ending in its grip: nothing across.
      for (const side of [-1, 1]) {
        t.rod(v(G.x + 0.02 * s, G.y - 0.01 * s, side * (inner - 0.07 * s)), v(G.x, G.y, side * inner), 0.02 * s, m.trim, 8);
        t.rod(v(G.x + 0.02 * s, G.y - 0.01 * s, side * (inner - 0.09 * s)), v(G.x + 0.02 * s, G.y - 0.01 * s, side * (inner - 0.06 * s)), 0.03 * s, m.metal, 10);
      }
      grips(m.trim, gripR * 1.05, 12);
      barEnds(m.neon, 0.022 * s, 0.012 * s);
      levers();
      break;
    }
    case 'exo': {
      // An angular yoke in plate: a block on the column, square arms out to the grips, lit rings on each grip.
      const mid = v(G.x + 0.06 * s, G.y - 0.035 * s);
      t.box(m.plate, (M.x + mid.x) / 2, (M.y + mid.y) / 2, 0, 0.1 * s, Math.max(0.06, Math.abs(M.y - mid.y) + 0.05), 0.16 * s);
      t.box(m.plate, mid.x, mid.y, 0, 0.09 * s, 0.05 * s, 0.22 * s);
      for (const side of [-1, 1]) {
        t.rod(v(mid.x, mid.y, side * 0.1 * s), v(G.x, G.y, side * inner), 0.028 * s, m.plate, 4);
        t.box(m.trim, G.x + 0.02 * s, G.y + 0.02 * s, side * (inner - 0.02 * s), 0.07 * s, 0.03 * s, 0.03 * s);
        ring(G.x, G.y, side * (inner + 0.006 * s), gripR * 1.35, 0.006 * s, m.neon);
        ring(G.x, G.y, side * (outer - 0.004 * s), gripR * 1.35, 0.006 * s, m.neon);
      }
      grips(m.trim, gripR * 1.15, 8);
      barEnds(m.plate, 0.03 * s, 0.02 * s, 6);
      break;
    }
    case 'hover': {
      // A U-yoke on a column out of the console, glowing rings round the grips.
      const cross = v(G.x + 0.05 * s, G.y - 0.07 * s);
      t.rod(v(M.x + 0.02, M.y - 0.12), cross, 0.026 * s, m.metal, 10);
      bar(m.metal, 0.018 * s, inner * 0.7, cross.x, cross.y, 10);
      for (const side of [-1, 1]) {
        t.rod(v(cross.x, cross.y, side * inner * 0.7), v(G.x, G.y, side * inner), 0.018 * s, m.metal, 10);
        ring(G.x, G.y, side * (inner + 0.004 * s), gripR * 1.45, 0.007 * s, m.neon);
        ring(G.x, G.y, side * outer, gripR * 1.3, 0.006 * s, m.neon);
      }
      t.box(m.trim, cross.x + 0.02 * s, cross.y + 0.01 * s, 0, 0.06 * s, 0.03 * s, 0.1 * s);
      grips(m.trim, gripR, 12);
      break;
    }
    case 'phase': {
      // Solid in the middle, and traced in light from there out to the grips.
      const mid = v(G.x + 0.03 * s, G.y - 0.03 * s);
      t.rod(v(M.x + 0.02, M.y - 0.1), mid, 0.024 * s, m.trim, 8);
      bar(m.trim, 0.02 * s, inner * 0.45, mid.x, mid.y);
      for (const side of [-1, 1]) {
        const a = v(mid.x, mid.y, side * inner * 0.45);
        const b = v(G.x, G.y, side * inner);
        for (const dy of [-0.014, 0.014]) t.rod(v(a.x, a.y + dy * s, a.z), v(b.x, b.y + dy * s, b.z), 0.006 * s, m.neon, 4);
        ring(G.x, G.y, side * (inner + 0.004 * s), gripR * 1.3, 0.006 * s, m.neon);
      }
      grips(m.trim, gripR, 10);
      barEnds(m.neon, 0.016 * s, 0.01 * s, 8);
      break;
    }
    case 'light': {
      // Bars traced in light, as the frame's struts are: two lines from the column out to each grip, and
      // the grips themselves glowing.
      const mid = v(G.x + 0.03 * s, G.y - 0.03 * s);
      for (const dz of [-0.02, 0.02]) t.rod(v(M.x + 0.02, M.y - 0.1, dz * s), v(mid.x, mid.y, dz * s), 0.007 * s, m.neon, 4);
      for (const side of [-1, 1]) {
        for (const dy of [-0.016, 0.016]) t.rod(v(mid.x, mid.y + dy * s, side * 0.02 * s), v(G.x, G.y + dy * s, side * inner), 0.007 * s, m.neon, 4);
        ring(G.x, G.y, side * outer, gripR * 1.25, 0.006 * s, m.neon);
      }
      grips(m.neon, gripR * 0.75, 8);
      break;
    }
    case 'star': {
      // A flight yoke: a column of light out of the hull, a crossbar, and the grips with a horn rising from
      // each outer end, rings of light round them.
      const cross = v(G.x + 0.04 * s, G.y - 0.07 * s);
      for (const dz of [-0.022, 0.022]) t.rod(v(M.x + 0.02, M.y - 0.12, dz * s), v(cross.x, cross.y, dz * s), 0.008 * s, m.neon, 4);
      bar(m.neon, 0.008 * s, inner * 0.75, cross.x, cross.y, 4);
      for (const side of [-1, 1]) {
        t.rod(v(cross.x, cross.y, side * inner * 0.75), v(G.x, G.y, side * inner), 0.008 * s, m.neon, 4);
        t.rod(v(G.x, G.y, side * (outer + 0.005 * s)), v(G.x + 0.03 * s, G.y + 0.11 * s, side * (outer + 0.01 * s)), 0.008 * s, m.neon, 4);
        ring(G.x, G.y, side * (inner + 0.004 * s), gripR * 1.4, 0.006 * s, m.neon);
      }
      grips(m.neon, gripR * 0.75, 8);
      break;
    }
  }
}
