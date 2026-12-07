/**
 * Jump ramps: a lit kicker standing in one lane, with chevrons up its face,
 * a light bar along its lip and a "+1" hologram above it, all in the
 * palette's accent, so it reads at once as "jump here, go up one".
 * Drawing only: where the ramps are, and what they do, is the rules' business
 * (src/sim/sim.ts, placeRamps and jumpRamps).
 */
import * as THREE from 'three';
import type { Ramp } from '../sim/sim';
import { live, liveColorVersion } from './colors';
import { addRemap } from './remap';
import { makeLabel, setHologram } from './labels';
import { makeGroundGlow } from './world';
import { fadeNearCamera } from './bend';
import { SURFACES } from './surfaces';

/**
 * Size of a ramp: across its lane (a share of the lane: 2.0 m on the old 2.4 m lanes, 2.5 m on 3.0 m,
 * so the run-up chevrons, 0.78 of a lane, still sit just inside it), metres along the road, and the
 * height of its lip.
 */
export const RAMP_WIDTH = 2.0 / 2.4;
/** Foot to lip: the rules' (src/sim/rampRunup.ts), since the run-up's clear stretch ends at the foot. */
import { RAMP_LENGTH } from '../sim/rampRunup';
export { RAMP_LENGTH };
export const RAMP_HEIGHT = 0.95;

/** The ramp's colour now: the palette's accent if it has one, otherwise its second neon. A fresh copy. */
export function rampColor(): THREE.Color {
  return live.ramp.color.clone();
}

/** The ramp's colour in the page's first palette, which the chevrons and the "+1" are drawn in. */
const baseRampColor = () => new THREE.Color(...live.ramp.base);

interface RampModel {
  group: THREE.Group;
  label: THREE.Sprite;
}

/** Chevrons pointing up the ramp's face, bright on dark, drawn once per colour. */
function chevronTexture(color: THREE.Color): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0b0b10';
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = `#${color.getHexString()}`;
  g.lineWidth = 16;
  g.lineJoin = 'miter';
  for (let i = 0; i < 3; i++) {
    const y = 60 + i * 72;
    g.beginPath();
    g.moveTo(18, y + 34);
    g.lineTo(64, y - 6);
    g.lineTo(110, y + 34);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export class Ramps {
  readonly group = new THREE.Group();
  private live = new Map<number, RampModel>();
  private spare: RampModel[] = [];
  private version = -1;
  private time = 0;
  // Shared by every ramp, recoloured when the palette changes.
  private body = new THREE.MeshStandardMaterial({ color: 0x15151c, roughness: 0.55, metalness: 0.4, side: THREE.DoubleSide });
  private face = new THREE.MeshBasicMaterial({ color: 0xffffff });
  private light = new THREE.MeshBasicMaterial({ color: 0xffffff });
  private glow: THREE.Mesh;
  private faceGeo: THREE.PlaneGeometry;
  private sideGeo: THREE.BufferGeometry;

  /** across, metres */
  private rampW: number;

  constructor(glowTex: THREE.Texture, laneWidth = 2.4) {
    this.rampW = RAMP_WIDTH * laneWidth;
    const RAMP_W = this.rampW;
    this.glow = makeGroundGlow(glowTex, 0xffffff, 3.2 * (laneWidth / 2.4), 7, 1);
    const slope = Math.hypot(RAMP_LENGTH, RAMP_HEIGHT);
    this.faceGeo = new THREE.PlaneGeometry(RAMP_W, slope);
    // A side of the ramp: a right triangle, lip at z = 0, foot at z = +RAMP_LENGTH.
    this.sideGeo = new THREE.BufferGeometry();
    this.sideGeo.setAttribute('position', new THREE.Float32BufferAttribute([
      0, 0, 0, 0, 0, RAMP_LENGTH, 0, RAMP_HEIGHT, 0,
      0, 0, 0, 0, RAMP_HEIGHT, 0, 0, 0, RAMP_LENGTH,
    ], 3));
    this.sideGeo.computeVertexNormals();
  }

  /** Follow the live palette. The chevrons are drawn once, in the first palette, and remapped. */
  private recolour(): void {
    if (!this.face.map) {
      this.face.map = chevronTexture(baseRampColor());
      addRemap(this.face, { value: live.ramp.remap });
      this.face.needsUpdate = true;
    }
    this.version = liveColorVersion();
    this.light.color.copy(live.ramp.color).multiplyScalar(2.4);
  }

  /** Its materials on a stand-in shape, handed back (not kept), for compiling their shaders early (View.warmUp). */
  warmUpSamples(stub: THREE.BufferGeometry, picture: THREE.Texture): THREE.Object3D[] {
    // Its "+1" (a number as obstacles carry, but not faded near the camera: another shader).
    const label = makeLabel(1.6);
    label.material.map = picture;
    // Also on its own shapes: the sides are positions alone, and a shape's attributes are part of which shader it needs.
    return [
      label, new THREE.Mesh(this.sideGeo, this.body), new THREE.Mesh(this.faceGeo, this.face),
      ...[this.body, this.face, this.light, this.glow.material as THREE.Material].map((m) => new THREE.Mesh(stub, m)),
    ];
  }

  private make(): RampModel {
    const group = new THREE.Group();
    const slope = Math.atan2(RAMP_HEIGHT, RAMP_LENGTH);
    // The face, tilted up toward the lip.
    const face = new THREE.Mesh(this.faceGeo, this.face);
    face.name = 'ramp face';
    face.rotation.x = -Math.PI / 2 + slope;
    face.position.set(0, RAMP_HEIGHT / 2, RAMP_LENGTH / 2);
    group.add(face);
    // The sides and the back, in dark steel.
    for (const side of [-1, 1]) {
      const s = new THREE.Mesh(this.sideGeo, this.body);
      s.position.x = (side * this.rampW) / 2;
      group.add(s);
    }
    const back = new THREE.Mesh(new THREE.PlaneGeometry(this.rampW, RAMP_HEIGHT), this.body);
    back.position.set(0, RAMP_HEIGHT / 2, -0.001);
    back.rotation.y = Math.PI;
    group.add(back);
    // Light rails up both edges of the face, and a light bar along the lip.
    const rail = new THREE.BoxGeometry(0.09, 0.09, Math.hypot(RAMP_LENGTH, RAMP_HEIGHT));
    for (const side of [-1, 1]) {
      const r = new THREE.Mesh(rail, this.light);
      r.rotation.x = slope;
      r.position.set((side * (this.rampW - 0.09)) / 2, RAMP_HEIGHT / 2 + 0.04, RAMP_LENGTH / 2);
      group.add(r);
    }
    const lip = new THREE.Mesh(new THREE.BoxGeometry(this.rampW, 0.12, 0.12), this.light);
    lip.position.set(0, RAMP_HEIGHT, 0);
    lip.name = 'ramp lip';
    group.add(lip);
    // A pool of the accent light on the road around it.
    const pool = this.glow.clone();
    pool.material = (this.glow.material as THREE.MeshBasicMaterial).clone();
    pool.position.set(0, SURFACES.glowPool.lift, RAMP_LENGTH / 2);
    pool.name = 'pool';
    group.add(pool);
    // "+1" above it, as every obstacle carries its number.
    const label = makeLabel(1.6);
    label.position.set(0, RAMP_HEIGHT + 2.2, RAMP_LENGTH / 2);
    setHologram(label, '+1', baseRampColor(), true, live.ramp.holoRemap);
    group.add(label);
    // The camera never passes through a ramp (at hyperspace speeds it can come over one, low): like the obstacles,
    // it dissolves in a fine stipple where it comes within the near fade of the camera.
    fadeNearCamera(group);
    this.group.add(group);
    return { group, label };
  }

  /**
   * Match the drawn ramps to the rules' ramps.
   * @param place where a ramp's lip sits: across the road (lane) and how high (the road's lift there)
   */
  update(ramps: readonly Ramp[], dist: number, place: (r: Ramp) => { x: number; y: number }, dt: number): void {
    this.time += dt;
    if (this.version !== liveColorVersion()) this.recolour();
    const c = live.ramp.color;
    const seen = new Set<number>();
    for (const r of ramps) {
      seen.add(r.id);
      let m = this.live.get(r.id);
      if (!m) {
        m = this.spare.pop() ?? this.make();
        m.group.visible = true;
        this.live.set(r.id, m);
      }
      const at = place(r);
      m.group.position.set(at.x, at.y, -(r.d - dist));
      // The pool of light breathes, and the hologram shimmers like the others.
      const pool = m.group.getObjectByName('pool') as THREE.Mesh;
      (pool.material as THREE.MeshBasicMaterial).color.copy(c).multiplyScalar(0.55 + 0.2 * Math.sin(this.time * 5 + r.id));
      m.label.material.opacity = 0.88 + 0.12 * Math.sin(this.time * 29 + r.id);
    }
    for (const [id, m] of this.live) {
      if (seen.has(id)) continue;
      m.group.visible = false;
      this.live.delete(id);
      this.spare.push(m);
    }
  }
}
