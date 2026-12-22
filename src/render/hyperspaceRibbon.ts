/**
 * Hyperspace's floor (src/render/hyperspace.ts draws one): its mesh, its shape (RibbonShape), and its geometry along the
 * road: the bow across it, a road's edges where lanes come and go, and the camera's roll following it. hyperspace.ts re-exports what others import from here.
 */
import * as THREE from 'three';
import type { AuxRoad, RoadSegment } from '../sim/sim';
import { TWIST_FROM, TWIST_SAMPLES, TWIST_STEP } from './bend';
import { MARGIN } from './hyperspaceParts';

/** The floor: one flat strip across the corridor and well past it either side, along the road (HyperspaceScene.field). */
export class Ribbon {
  readonly mesh: THREE.Mesh;
  /** the surface beyond the strip, on the same geometry (RIBBON_OUTER_FRAG) */
  readonly outer: THREE.Mesh;
  private readonly pos: THREE.BufferAttribute;
  private readonly alpha: THREE.BufferAttribute;
  /** σ as ζ's heat is read: a lane's place in the corridor's field */
  private readonly field: THREE.BufferAttribute;
  /** σ across the floor, moving as its points are gathered over the road; on an even number of lanes slid half a lane */
  private readonly sigma: THREE.BufferAttribute;
  private sigmaDirty = true;
  private fieldDirty = true;
  /**
   * The corridor's lane edges (lo, hi): one field of the strip lies across it all (Ed, 2026-12-11, forks and arches:
   * "Switch to 1"), so every lane always has the same σ wherever it is.
   */
  field_: readonly [number, number] = [0, 1];
  /** vertices across each row (so the strip can bow into a U or a ^, not only twist as a flat sheet) */
  private static readonly ACROSS = 73;

  constructor(mat: THREE.ShaderMaterial, aheads: Float32Array, outerMat: THREE.ShaderMaterial) {
    const n = aheads.length;
    const k = Ribbon.ACROSS;
    const geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * k * 3), 3);
    this.sigma = new THREE.BufferAttribute(new Float32Array(n * k), 1);
    this.alpha = new THREE.BufferAttribute(new Float32Array(n * k), 1);
    this.field = new THREE.BufferAttribute(new Float32Array(n * k), 1);
    const ah = new Float32Array(n * k);
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < k; j++) ah[i * k + j] = aheads[i];
      if (i > 0) {
        for (let j = 0; j < k - 1; j++) {
          const a = (i - 1) * k + j;
          const b = i * k + j;
          idx.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
    }
    for (const a of [this.pos, this.sigma, this.alpha, this.field]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.pos);
    geo.setAttribute('aAhead', new THREE.BufferAttribute(ah, 1));
    geo.setAttribute('aSigma', this.sigma);
    geo.setAttribute('aAlpha', this.alpha);
    geo.setAttribute('aField', this.field);
    geo.setIndex(idx);
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.name = 'critical strip';
    this.outer = new THREE.Mesh(geo, outerMat);
    this.outer.frustumCulled = false;
    // after the vortex (0.5) and the strip (1), before the rings and the lane dots (3)
    this.outer.renderOrder = 2.5;
    this.outer.name = 'critical strip, beyond the rails';
  }

  /**
   * Row i: from xL to xR (metres) at height y, `lanes` lanes from `edge`, seen `alpha` (0 for none).
   * `dense`: metres across (from, to) where most of the row's points are gathered (three quarters of them), the rest
   * spread over what is left either side: the floor is very wide, and spread evenly its points are 2.6 m and more apart.
   */
  set(i: number, xL: number, xR: number, y: number, z: number, lanes: number, alpha: number, edge: number, dense: readonly [number, number]): void {
    const k = Ribbon.ACROSS;
    const w = Math.max(0.5, xR - xL);
    // MARGIN road widths beyond each rail, where the surface carries on and fades out (it was a road's width, and 3 m first)
    const margin = w * MARGIN;
    // on an even number of lanes σ slides half a lane
    const slide = Math.fround((0.25 * (1 + Math.cos(Math.PI * lanes))) / Math.max(1, lanes));
    const x0 = xL - margin, x1 = xL + w + margin;
    const dLo = Math.max(x0 + 0.01, Math.min(dense[0], x1 - 0.02));
    const dHi = Math.max(dLo + 0.01, Math.min(dense[1], x1 - 0.01));
    const nMid = Math.floor(k * 0.75), nSide = (k - nMid) >> 1;
    const sg = this.sigma.array as Float32Array, fl = this.field.array as Float32Array;
    for (let j = 0; j < k; j++) {
      const x = j < nSide ? x0 + ((dLo - x0) * j) / nSide
        : j < nSide + nMid ? dLo + ((dHi - dLo) * (j - nSide)) / (nMid - 1)
        : dHi + ((x1 - dHi) * (j - nSide - nMid + 1)) / (k - nSide - nMid);
      const f = (x - x0) / (x1 - x0);
      const v = i * k + j;
      this.pos.setXYZ(v, xL - margin + (w + 2 * margin) * f, y, z);
      // (σ and the field are uploaded only when they change: Ribbon.done)
      const fr = Math.fround(-MARGIN + (1 + 2 * MARGIN) * f);
      const sl = Math.fround(fr - slide);
      const fd = Math.fround((edge + fr * lanes - this.field_[0]) / (this.field_[1] - this.field_[0]));
      if (sg[v] !== sl) {
        sg[v] = sl;
        this.sigmaDirty = true;
      }
      if (fl[v] !== fd) {
        fl[v] = fd;
        this.fieldDirty = true;
      }
      this.alpha.setX(v, alpha);
    }
  }

  done(any: boolean): void {
    this.mesh.visible = any;
    this.outer.visible = any;
    if (!any) return;
    if (this.sigmaDirty) this.sigma.needsUpdate = true;
    if (this.fieldDirty) this.field.needsUpdate = true;
    this.sigmaDirty = this.fieldDirty = false;
    this.pos.needsUpdate = this.alpha.needsUpdate = true;
  }
}

/** How much of each of the strip's shapes there is, as a share of the full (1): look.ribbonShape. */
export interface RibbonShape {
  sweep: number; bow: number; twist: number; roll: number; dive: number;
  /** bowed up only, a half-pipe (`bow` wanders between that and a ridge); banked over to the left and the right by turns (levelLook.ts) */
  cup?: number; bank?: number;
}
export const FULL_SHAPE: RibbonShape = { sweep: 1, bow: 1, twist: 1, roll: 1, dive: 1 };
/** A table's value at a distance ahead, between its entries (every TWIST_STEP metres from TWIST_FROM). */
/**
 * How much the strip bows across at a distance into hyperspace (Ed, 2026-12-07: "the ribbon should always be bowing
 * positively or negatively, and it changes smoothly"; "maybe twice as much ... it can vary, and also change along the
 * length"): above 0 a U (a half-pipe), below 0 a ^ (a ridge), the edges rising or falling bow × x² metres x metres from
 * the middle. It wanders smoothly between the two, never resting flat for long, its strength itself wandering, up to
 * 0.048 (twice the earlier bows' most: the edges of a nine-lane road about 18 m above or below its middle).
 */
/**
 * The camera's roll, following the strip's angle under the bikes a touch late (0.07 s), never more than 0.12 rad behind,
 * and the shortest way round (a finished roll, forgotten, leaves the strip's angle a whole turn less).
 */
export function followRoll(camRoll: number, atBikes: number, dt: number): number {
  const TAU = Math.PI * 2;
  let r = camRoll + TAU * Math.round((atBikes - camRoll) / TAU);
  r += (atBikes - r) * (1 - Math.exp(-dt / 0.07));
  return atBikes + Math.max(-0.12, Math.min(0.12, r - atBikes));
}

/** the ^ bow's most, as a share of the U's (Ed, 2026-12-09) */
export const BOW_CAP_RATIO = 0.2; // 60%, then 40% (2026-12-09), then halved (Ed, 2026-12-09: "Halve the max ^ bow")
/** How much a strip bowed only upwards is bowed at a distance into hyperspace (RibbonShape.cup): the U's most, a little deeper and shallower by turns. */
export function cupAlong(s0: number): number {
  return 0.0384 * (0.75 + 0.25 * Math.sin(s0 / 410 + 0.9));
}
/** The furthest a banked strip leans over, radians, and how far it is over at a distance into hyperspace (RibbonShape.bank), never turning faster than ROLL_RATE. */
export const BANK_MOST = 0.4;
export function bankAlong(s0: number): number {
  return BANK_MOST * (0.8 * Math.sin(s0 / 105) + 0.2 * Math.sin(s0 / 61 + 1.1));
}

export function bowAlong(s0: number): number {
  const side = 0.7 * Math.sin(s0 / 610 + 0.4) + 0.3 * Math.sin(s0 / 233 + 1.7);
  // pushed away from 0, so the strip spends its time curved, crossing flat only on its way from one to the other
  const curved = Math.tanh(2.2 * side) / Math.tanh(2.2);
  const strength = 0.65 + 0.35 * Math.sin(s0 / 1370 + 2.2);
  // 20% shallower than the 0.048 it had (Ed, 2026-12-08: "Hyperspace ribbon bow is too large, reduce by about 20%")
  // The ^ shallower than the U (Ed, 2026-12-09: "reduce the max ribbon bow for ^ shape"): bowed down it reaches at most
  // BOW_CAP_RATIO of the U's most, the scale easing from one side to the other through zero (tanh), never a kink.
  const c = 0.0384 * strength * curved;
  return c * (1 - (1 - BOW_CAP_RATIO) * 0.5 * (1 - Math.tanh(curved / 0.25)));
}

export function lerpTable(table: readonly number[], ahead: number): number {
  const f = Math.max(0, Math.min(TWIST_SAMPLES - 1.001, (ahead - TWIST_FROM) / TWIST_STEP));
  const i = Math.floor(f);
  return table[i] + (table[i + 1] - table[i]) * (f - i);
}

/** The stretch of road at d (as roadAt in the rules, over a road view's stretches). */
/** metres over which the ribbon's edge tapers where a lane grows or leaves at the edge (Ed, 2026-12-08: "the edge of the
 * ribbon stays smooth") */
export const EDGE_TAPER = 180;

/**
 * The ribbon's edges at d, in lanes (the left lane's and the right lane's centres, fractional): where the road gains or
 * loses an edge lane the edge moves out or in smoothly over EDGE_TAPER metres after the change (a new lane grows in from
 * nothing; a leaving one, past its pole, narrows away), never a step.
 */
/**
 * Whether a joining road merges into your road: its lanes lie right against your road's as it is just before the merge.
 * (The branch not taken has a joining road of its own, which may lie anywhere now a split's merges are free of the corridor.)
 */
export function besideRoad(road: readonly RoadSegment[], a: AuxRoad): boolean {
  let before: RoadSegment | undefined;
  for (const r of road) if (r.d < a.d) before = r;
  return !!before && (a.left === before.right + 1 || a.right === before.left - 1);
}

export function edgesAt(road: readonly RoadSegment[], d: number): { left: number; right: number } {
  let i = 0;
  for (let k = 0; k < road.length; k++) if (road[k].d <= d) i = k;
  const cur = road[i];
  if (i === 0 || d >= cur.d + EDGE_TAPER) return { left: cur.left, right: cur.right };
  const prev = road[i - 1];
  const u = Math.max(0, Math.min(1, (d - cur.d) / EDGE_TAPER));
  const f = u * u * (3 - 2 * u);
  return { left: prev.left + (cur.left - prev.left) * f, right: prev.right + (cur.right - prev.right) * f };
}
