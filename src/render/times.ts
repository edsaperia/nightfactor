/**
 * The times signs: a small glowing "×" floating between neighbouring riders, so the row of bikes
 * reads as the right side of the equation the dial starts (360 = 5 × 3 × 3 × 2 × 2 × 2).
 *
 * One instanced draw for all of them. Each sign faces the camera, glows additively, and cuts the
 * frame's alpha as the floating numbers do (src/render/labels.ts), so the lens keeps its depth blur
 * and flares off it. It is left out of the wet-road reflection, like the numbers.
 *
 * Where the signs go is worked out by `timesPlaces` (pure, tested): between each pair of riders
 * next to each other across the road, or, with `perRider` off, only between lanes.
 */
import * as THREE from 'three';
import { NO_REFLECT } from './world';

/** At most this many signs (a formation of six lanes with packs of four is 23). */
export const MAX_TIMES = 32;

/** One rider (or one lane, lanes only) as `timesPlaces` reads it: across, height above the road, back, presence 0..1, lane. */
export interface TimesRider {
  x: number;
  y: number;
  z: number;
  w: number;
  lane: number;
}

/** One sign: where it floats, and how strongly it shows (0..1). */
export interface TimesPlace {
  x: number;
  y: number;
  z: number;
  w: number;
}

/** how high the sign floats above the road between two lanes, and between two riders of a pack (metres) */
export const TIMES_HEIGHT = 0.72;
export const TIMES_HEIGHT_PACK = 0.62;

/**
 * Where the signs float, written into `out` (reused; its length is the count). `riders` is sorted
 * across the road in place (left to right, then front to back), without allocating.
 * Between two lanes the sign sits half way across, at the front rider's depth; within a pack it
 * sits half way between the two riders, a little lower, at the nearer one's depth less a little so
 * it stays clear of the jacket behind it. Two riders one behind the other (a pack of four or more)
 * get theirs just outside the pair, beside the rear one, never over the back of the front one.
 */
export function timesPlaces(riders: TimesRider[], count: number, out: TimesPlace[]): number {
  // Insertion sort: a handful of riders, already nearly in order frame to frame.
  for (let i = 1; i < count; i++) {
    const r = riders[i];
    let j = i - 1;
    while (j >= 0 && (riders[j].x > r.x + 0.05 || (Math.abs(riders[j].x - r.x) <= 0.05 && riders[j].z > r.z))) {
      riders[j + 1] = riders[j];
      j--;
    }
    riders[j + 1] = r;
  }
  let n = 0;
  for (let i = 0; i + 1 < count && n < out.length; i++) {
    const a = riders[i];
    const b = riders[i + 1];
    const p = out[n++];
    p.w = Math.min(a.w, b.w);
    if (a.lane !== b.lane) {
      p.x = (a.x + b.x) / 2;
      p.y = (a.y + b.y) / 2 + TIMES_HEIGHT;
      p.z = Math.min(a.z, b.z);
    } else if (Math.abs(a.x - b.x) > 0.3) {
      p.x = (a.x + b.x) / 2;
      p.y = (a.y + b.y) / 2 + TIMES_HEIGHT_PACK;
      p.z = (a.z + b.z) / 2;
    } else {
      // One behind the other: beside the rear rider, on the outside of the pack.
      const rear = a.z > b.z ? a : b;
      const side = rear.x >= 0 ? 1 : -1;
      p.x = rear.x + side * 0.42;
      p.y = rear.y + TIMES_HEIGHT_PACK;
      p.z = (a.z + b.z) / 2;
    }
  }
  return n;
}

/**
 * The "×" drawn once: two crossed bars with a soft halo, white (the colour comes from the material). The
 * "=" (the tutorial's equation, Ed 2026-12-08) is drawn the same way: two level bars, the same strokes and halo.
 */
function timesTexture(kind: 'times' | 'equals' = 'times'): THREE.Texture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const c = size / 2;
  const arm = size * 0.27;
  // Halo, then the bars, then a hot core.
  const halo = g.createRadialGradient(c, c, 0, c, c, size * 0.5);
  halo.addColorStop(0, 'rgba(255,255,255,0.32)');
  halo.addColorStop(0.45, 'rgba(255,255,255,0.1)');
  halo.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = halo;
  g.fillRect(0, 0, size, size);
  g.lineCap = 'round';
  g.strokeStyle = '#fff';
  g.shadowColor = '#fff';
  for (const [width, blur, alpha] of [[size * 0.15, size * 0.12, 0.45], [size * 0.085, size * 0.03, 1]] as const) {
    g.globalAlpha = alpha;
    g.lineWidth = width;
    g.shadowBlur = blur;
    g.beginPath();
    if (kind === 'equals') {
      const gap = arm * 0.5;
      g.moveTo(c - arm, c - gap);
      g.lineTo(c + arm, c - gap);
      g.moveTo(c - arm, c + gap);
      g.lineTo(c + arm, c + gap);
    } else {
      g.moveTo(c - arm, c - arm);
      g.lineTo(c + arm, c + arm);
      g.moveTo(c + arm, c - arm);
      g.lineTo(c - arm, c + arm);
    }
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export class TimesSigns {
  readonly mesh: THREE.InstancedMesh;
  private material: THREE.MeshBasicMaterial;
  private m = new THREE.Matrix4();
  private pos = new THREE.Vector3();
  private scl = new THREE.Vector3();
  private tint = new THREE.Color();

  constructor(kind: 'times' | 'equals' = 'times') {
    this.material = new THREE.MeshBasicMaterial({
      map: timesTexture(kind),
      transparent: true,
      depthWrite: false,
      fog: false,
      // Light added to the frame; the frame's alpha cut where the sign is, as for the floating numbers.
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), this.material, MAX_TIMES);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Per-sign strength rides in the instance colour (fading in with a bike that rides up).
    this.mesh.setColorAt(0, this.tint.setRGB(1, 1, 1));
    this.mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.layers.set(NO_REFLECT);
  }

  /**
   * Show `count` signs from `places`, facing `camera`, in `color` (scaled by `level`), `size` metres across.
   */
  update(places: readonly TimesPlace[], count: number, camera: THREE.Camera, color: THREE.Color, level: number, size: number): void {
    this.material.color.copy(color).multiplyScalar(level);
    let n = 0;
    for (let i = 0; i < count; i++) {
      const p = places[i];
      if (p.w <= 0.01) continue;
      // A sign grows in as it fades in, so it never pops.
      const s = size * (0.6 + 0.4 * p.w);
      this.m.compose(this.pos.set(p.x, p.y, p.z), camera.quaternion, this.scl.set(s, s, 1));
      this.mesh.setMatrixAt(n, this.m);
      this.mesh.setColorAt(n, this.tint.setScalar(p.w));
      n++;
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }

  hide(): void {
    this.mesh.count = 0;
    this.mesh.visible = false;
  }
}
