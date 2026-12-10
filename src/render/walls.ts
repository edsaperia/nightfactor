/**
 * Smash walls: a row of one small prime filling every lane, drawn as one
 * continuous barricade across the road. Each lane's part (the obstacle model
 * for that prime, drawn by obstacles.ts) stands in front of a battered panel
 * striped in the palette's hazard colour, topped by a light strip, with a line
 * of hazard light across the road at its foot and a lamp post at each end.
 * Panel, strip and lamps burn bright and the lamps flash while the wall would
 * hurt the formation, and go dim and steady once the formation would smash it,
 * like the hologram numbers. On a mixed row (each lane its own small prime) each lane's part burns or
 * dims by its own prime, so the lanes your number breaks stand out from the ones that would hurt it.
 * Drawing only: where walls stand and what they do is the rules' business
 * (src/sim/sim.ts, placeWall and collide).
 */
import * as THREE from 'three';
import type { Obstacle, Wall } from '../sim/sim';
import { layOnRoad, markNearFade } from './bend';
import { live } from './colors';
import { calmFade, calmShare, HAZARD_CALM } from './hazardCalm';
import { makeGroundGlow } from './world';

/** The panel: from this high off the road to this high, metres, and this far behind the parts. */
const PANEL_FOOT = 0.12;
const PANEL_TOP = 0.78;
const PANEL_BACK = 0.55;
/** the light strip along the top */
const STRIP_Y = 1.02;
const POST_HEIGHT = 3.0;

/** Hazard chevrons, worn: white stripes on near-black (tinted by the material), scuffed and tagged. */
function stripeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0c0c10';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#ffffff';
  for (let x = -64; x < c.width + 64; x += 48) {
    g.beginPath();
    g.moveTo(x, 64);
    g.lineTo(x + 22, 64);
    g.lineTo(x + 22 + 32, 0);
    g.lineTo(x + 32, 0);
    g.closePath();
    g.fill();
  }
  // Wear: scrapes and grime knocked out of the paint, darker toward the road.
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.globalCompositeOperation = 'multiply';
  for (let i = 0; i < 70; i++) {
    const v = Math.floor(40 + rnd() * 120);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(rnd() * c.width, rnd() * c.height, 4 + rnd() * 30, 1 + rnd() * 3);
  }
  const grime = g.createLinearGradient(0, 0, 0, c.height);
  grime.addColorStop(0, '#ffffff');
  grime.addColorStop(1, '#6a6a6a');
  g.fillStyle = grime;
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'source-over';
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

interface Segment {
  group: THREE.Group;
  panel: THREE.Mesh;
  strip: THREE.Mesh;
  pool: THREE.Mesh;
  /** a lamp post at the road's edge, on the outer segments only */
  post: THREE.Group;
  lamp: THREE.Mesh;
}

/** One look for a threatening wall and one for a harmless one, shared by every segment. */
interface Look {
  panel: THREE.MeshBasicMaterial;
  strip: THREE.MeshBasicMaterial;
  lamp: THREE.MeshBasicMaterial;
  pool: THREE.MeshBasicMaterial;
}

export class Walls {
  readonly group = new THREE.Group();
  private live = new Map<string, Segment>();
  private spare: Segment[] = [];
  private time = 0;
  private stripes = stripeTexture();
  private steel = new THREE.MeshStandardMaterial({ color: 0x1a1a20, roughness: 0.6, metalness: 0.5 });
  private hot: Look;
  private calm: Look;
  private panelGeo: THREE.BoxGeometry;
  private stripGeo: THREE.BoxGeometry;
  private poolTemplate: THREE.Mesh;

  constructor(glowTex: THREE.Texture, private laneWidth: number) {
    const look = (): Look => ({
      panel: new THREE.MeshBasicMaterial({ map: this.stripes, color: 0xffffff }),
      strip: new THREE.MeshBasicMaterial({ color: 0xffffff }),
      lamp: new THREE.MeshBasicMaterial({ color: 0xffffff }),
      pool: new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    });
    this.hot = look();
    this.calm = look();
    // Dissolve where they come close to the camera (see bend.ts).
    for (const l of [this.hot, this.calm]) Object.values(l).forEach(markNearFade);
    markNearFade(this.steel);
    // The pools lie on the road as it slopes (bend.ts).
    layOnRoad(this.hot.pool);
    layOnRoad(this.calm.pool);
    // A hair wider than the lane, so neighbouring panels meet without a seam.
    this.panelGeo = new THREE.BoxGeometry(laneWidth + 0.02, PANEL_TOP - PANEL_FOOT, 0.16);
    this.stripGeo = new THREE.BoxGeometry(laneWidth + 0.02, 0.1, 0.08);
    this.poolTemplate = makeGroundGlow(glowTex, 0xffffff, laneWidth * 1.15, 4.5, 1);
  }

  /** Its materials on a stand-in shape, handed back (not kept), for compiling their shaders early (View.warmUp). */
  warmUpSamples(stub: THREE.BufferGeometry): THREE.Object3D[] {
    return [...Object.values(this.hot), ...Object.values(this.calm), this.steel].map((m) => new THREE.Mesh(stub, m));
  }

  private make(): Segment {
    const group = new THREE.Group();
    const panel = new THREE.Mesh(this.panelGeo, this.hot.panel);
    panel.name = 'wall panel';
    panel.position.set(0, (PANEL_FOOT + PANEL_TOP) / 2, -PANEL_BACK);
    const strip = new THREE.Mesh(this.stripGeo, this.hot.strip);
    strip.name = 'wall strip';
    strip.position.set(0, STRIP_Y, -PANEL_BACK);
    // Struts holding the strip up off the panel, at the lane's edges.
    const strutGeo = new THREE.BoxGeometry(0.06, STRIP_Y - PANEL_TOP, 0.06);
    for (const side of [-1, 1]) {
      const strut = new THREE.Mesh(strutGeo, this.steel);
      strut.position.set((side * this.laneWidth) / 2 - side * 0.12, (STRIP_Y + PANEL_TOP) / 2, -PANEL_BACK);
      group.add(strut);
    }
    const pool = this.poolTemplate.clone();
    pool.material = this.hot.pool;
    pool.position.z = -PANEL_BACK + 0.6;
    const post = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, POST_HEIGHT, 6), this.steel);
    pole.position.y = POST_HEIGHT / 2;
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), this.hot.lamp);
    lamp.position.y = POST_HEIGHT + 0.1;
    post.add(pole, lamp);
    post.position.z = -PANEL_BACK;
    group.add(panel, strip, pool, post);
    this.group.add(group);
    return { group, panel, strip, pool, post, lamp };
  }

  /** How calm the hazard look is (look.hazardCalm, HAZARD_CALM in obstacles.ts): 0 the look before 2026-12-09. */
  calmK = 0;
  private worn = new THREE.Color();

  /**
   * Match the drawn walls to the rules' walls: a lane's segment stands while that lane's part of the
   * wall is still on the road, and goes with it when it is smashed, hit or brought down.
   * @param place where a lane sits across the road, and the road's lift at a distance
   * @param threat whether a wall of this prime would hurt the formation as it is now
   */
  update(
    walls: readonly Wall[],
    obstacles: readonly Obstacle[],
    dist: number,
    place: (lane: number, d: number) => { x: number; y: number },
    threat: (prime: number) => boolean,
    dt: number,
  ): void {
    this.time += dt;
    const h = live.hazard.color;
    // Hazard lamps flash in turn on a threatening wall; a harmless one glows low and steady.
    const flash = Math.sin(this.time * 9) > 0;
    const pulse = 0.85 + 0.15 * Math.sin(this.time * 4.3);
    // The calm look: the striped panel and the glow at its foot wear the hazard colour at half far off and fade to
    // the panel's own worn paint close up (by the nearest wall ahead). The strip and lamps, which say whether the
    // wall would hurt you, are left as they were.
    let near = Infinity;
    for (const w of walls) if (w.d >= dist - 30) near = Math.min(near, Math.max(0, w.d - dist));
    const tone = calmShare(HAZARD_CALM.wall, this.calmK) * calmFade(near, this.calmK);
    const worn = this.worn.setScalar(0.32 * (1 - tone));
    this.hot.panel.color.copy(h).multiplyScalar(1.15 * pulse * tone).add(worn);
    this.hot.strip.color.copy(h).multiplyScalar(flash ? 3.2 : 1.6);
    this.hot.lamp.color.copy(h).multiplyScalar(flash ? 4 : 0.5);
    this.hot.pool.color.copy(h).multiplyScalar(0.5 * pulse * tone);
    this.calm.panel.color.copy(h).multiplyScalar(0.45 * tone).add(worn);
    this.calm.strip.color.copy(h).multiplyScalar(0.9);
    this.calm.lamp.color.copy(h).multiplyScalar(0.9);
    this.calm.pool.color.copy(h).multiplyScalar(0.15 * tone);

    const seen = new Set<string>();
    for (const w of walls) {
      if (w.d < dist - 30) continue;
      for (const o of obstacles) {
        if (o.wall !== w.id) continue;
        // A mixed row: each lane's part says for itself whether its own prime would hurt the formation.
        const look = threat(w.primes ? o.level : w.prime) ? this.hot : this.calm;
        const key = `${w.id}:${o.lane}`;
        seen.add(key);
        let m = this.live.get(key);
        if (!m) {
          m = this.spare.pop() ?? this.make();
          m.group.visible = true;
          this.live.set(key, m);
        }
        const at = place(o.lane, w.d);
        m.group.position.set(at.x, at.y, -(w.d - dist));
        m.panel.material = look.panel;
        m.strip.material = look.strip;
        m.lamp.material = look.lamp;
        m.pool.material = look.pool;
        // A lamp post stands at each end of the wall.
        const end = o.lane === w.left ? -1 : o.lane === w.right ? 1 : 0;
        m.post.visible = end !== 0;
        m.post.position.x = (end * this.laneWidth) / 2 + end * 0.25;
        // Panels are knocked about: no two hang quite level.
        m.panel.rotation.z = Math.sin(o.lane * 12.9898 + w.id * 78.233) * 0.025;
      }
    }
    for (const [key, m] of this.live) {
      if (seen.has(key)) continue;
      m.group.visible = false;
      this.live.delete(key);
      this.spare.push(m);
    }
  }
}
