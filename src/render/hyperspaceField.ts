/**
 * The critical strip's surface for Hyperspace (src/render/hyperspace.ts): the heat of ζ worked out a row at a time and
 * streamed into its texture (fillRows, writeRow, heatAt), the zeros marked on the line (markZeros), the palette's
 * colours nearest a hue (paletteNear), the gates over the zeros (placeGates, wipeLeft), and a ribbon's shape set along
 * the road (setRibbon). Hyperspace keeps the state; these functions take it as their first parameter.
 */
import * as THREE from 'three';
import type { Stretch } from '../sim/sim';
import { live, livePrime } from './colors';
import { gramBetween, zerosBetween } from './stripMath';
import { zetaRowComplex } from './zeta';
import { ribbonCool, RIBBON_FROM, T0, METRES_PER_T, WIPE_FADE, SIGMA_LO, SIGMA_HI, COLS, colAt, ROWS, DT, ROW_BUDGET, AHEAD_MIN, AHEAD_MAX, ALONG, GATE_OVER, MAX_GATES, GATE_BURST_TIME, GATE_BURST_GROW, GATE_SHOW, GATE_SHOW_FADE, gateFlash, voidAt } from './hyperspaceParts';
import { ZERO_SHIFT } from './hyperspaceShaders';
import { Ribbon, edgesAt } from './hyperspaceRibbon';
import type { Hyperspace, HyperspaceScene } from './hyperspace';

/**
 * The live palette's colour nearest a hue (0..1), as a blend of its colours (RIBBON_FROM's primes and its neons)
 * weighted by how near each is in hue and how saturated, brought to luminance `lum` (linear). Smooth as the palette
 * drifts: no colour is ever picked outright. (Ed, 2026-12-13, question 625: the ribbon "fully follow the palette".)
 */
export function paletteNear(v: Hyperspace, hue: number, lum: number, out: THREE.Color): THREE.Color {
  out.setRGB(0, 0, 0);
  let total = 0;
  const add = (c: THREE.Color) => {
    c.getHSL(v.nearHsl);
    let d = Math.abs(v.nearHsl.h - hue);
    d = Math.min(d, 1 - d);
    const w = Math.exp(-((d / ribbonCool.spread) ** 2)) * (0.05 + v.nearHsl.s) + 1e-4;
    const l = Math.max(1e-4, 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b);
    // each brought to one brightness first, so a bright colour does not outweigh a dark one of the same hue
    out.r += (c.r / l) * w;
    out.g += (c.g / l) * w;
    out.b += (c.b / l) * w;
    total += w;
  };
  for (const p of RIBBON_FROM) add(livePrime(p).color);
  for (const n of live.neon) add(n.color);
  out.multiplyScalar(lum / total);
  // no channel past what the cooled ribbon could reach (keeps a strong hue from blowing out)
  const peak = Math.max(out.r, out.g, out.b);
  if (peak > 0.9) out.multiplyScalar(0.9 / peak);
  return out;
}

/**
 * Set a side ribbon along its samples: `at(d)` its left and right edges, height, lanes, alpha and edge lane at d, or
 * null where it is not. A sample where it is not stands at the nearest one where it is, unlit, so the ribbon never
 * stretches from there to somewhere far off (it was parked under the road, and smeared a long slanted streak up to
 * where the branch began: Ed, 2026-12-11, "Diverging lanes have some graphical issue").
 */
export function setRibbon(view: Hyperspace, b: Ribbon, dist: number, edges: boolean, at: (d: number) => [number, number, number, number, number, number] | null, hide = false): void {
  const vals: ([number, number, number, number, number, number] | null)[] = [];
  for (let i = 0; i < ALONG; i++) vals.push(at(dist + view.aheads[i]));
  // (kept for the lane dots, rowLanes.ts addSides: where this ribbon is, sample by sample)
  view.sides.push({ dist, aheads: view.aheads, vals });
  // (on one floor its road is its lane dots only, and the ribbon is not drawn)
  if (hide) {
    b.done(false, edges);
    return;
  }
  // (a ribbon that is nowhere is only hidden: when it comes back every row is written again. And the nearest sample
  // where it is comes from one pass each way, not a search from every empty sample: with no side road in view, the
  // usual case, that search was ALONG squared for each ribbon each frame, and the strip took seven times as long)
  if (!vals.some((v) => v)) {
    b.done(false, edges);
    return;
  }
  const before: number[] = [], after: number[] = [];
  for (let i = 0, last = -1; i < ALONG; i++) before.push((last = vals[i] ? i : last));
  for (let i = ALONG - 1, next = -1; i >= 0; i--) after[i] = next = vals[i] ? i : next;
  let any = false;
  for (let i = 0; i < ALONG; i++) {
    let v = vals[i];
    const lit = !!v;
    if (!v) {
      const lo = before[i], hi = after[i];
      v = vals[lo < 0 ? hi : hi < 0 || i - lo <= hi - i ? lo : hi]!;
    }
    const alpha = lit ? v[4] : 0;
    any ||= alpha > 0;
    b.set(i, v[0], v[1], v[2], -view.aheads[i], v[3], alpha, v[5]);
  }
  b.done(any, edges);
}

/**
 * The zeros' gates of light (GATE_VERT): one round the strip at each zero ahead, and a burst round the bikes as they go
 * through one (each zero once).
 */
export function placeGates(v: Hyperspace, p: HyperspaceScene, only: Stretch[], wipe: number, tNow: number): void {
  const info = v.gateInfo.array as Float32Array;
  v.gatesNow = 0;
  let n = 0;
  // (the puzzle field: no gates at all, nor bursts through them: Ed, 2026-12-09, "Remove the zero arches entirely")
  if (p.flat) {
    v.gateBursts = [];
    v.gates.count = 0;
    return;
  }
  const radiusAt = (d: number) => {
    const e = edgesAt(p.road, d);
    const xl = p.laneToX(e.left - 0.5);
    const xr = p.laneToX(e.right + 0.5);
    // (the rails inside it however the strip is bowed there: they stand bow · half² above or below its middle)
    const half = (xr - xl) / 2;
    const bow = v.bowAt(d - p.dist);
    return { x: (xl + xr) / 2, r: Math.hypot(half, bow * half * half) + GATE_OVER, bow };
  };
  for (const z of v.zeros) {
    const ahead = (z - tNow) * METRES_PER_T;
    if (ahead <= 0 && !v.gatesPassed.has(z) && ahead > -40) {
      v.gatesPassed.add(z);
      v.gateBursts.push({ t: z, at: v.time, r: radiusAt(p.dist).r });
      v.gatesNow++;
    }
    if (n >= MAX_GATES || ahead > GATE_SHOW || ahead < -60) continue;
    const d = p.dist + ahead;
    const g = radiusAt(d);
    const far = Math.max(0, Math.min(1, (GATE_SHOW - ahead) / GATE_SHOW_FADE));
    const fade = far * far * (3 - 2 * far) * voidAt(only, d, wipe);
    if (fade <= 0) continue;
    v.m4.makeTranslation(g.x, p.lift(d), -ahead);
    v.gates.setMatrixAt(n, v.m4);
    info.set([g.r, gateFlash(ahead), fade, 0], n * 4);
    v.gateBow.setX(n, g.bow);
    n++;
  }
  // Through a gate: a ring of its light bursting outward round the bikes, carried with them as it grows and fades.
  v.gateBursts = v.gateBursts.filter((b) => v.time - b.at < GATE_BURST_TIME);
  for (const b of v.gateBursts) {
    const k = (v.time - b.at) / GATE_BURST_TIME;
    const g = radiusAt(p.dist);
    v.m4.makeTranslation(g.x, p.lift(p.dist), -2);
    v.gates.setMatrixAt(n, v.m4);
    const grow = 1 + (GATE_BURST_GROW - 1) * (1 - (1 - k) * (1 - k));
    info.set([b.r * grow, (1 - k) * (1 - k), wipe, 1], n * 4);
    v.gateBow.setX(n, g.bow);
    n++;
  }
  // (forget zeros long behind)
  if (v.gatesPassed.size > 64) for (const z of v.gatesPassed) if (z < tNow - 1) v.gatesPassed.delete(z);
  v.gates.count = n;
  v.gates.instanceMatrix.needsUpdate = n > 0;
  v.gateInfo.needsUpdate = n > 0;
  v.gateBow.needsUpdate = n > 0;
  const gu = v.gateMat.uniforms;
  gu.uColor.value.copy(v.mat.uniforms.uHot.value);
  gu.uTime.value = v.time;
  gu.uPixel.value = p.pixel;
}

export function wipeLeft(v: Hyperspace): number {
  return v.wipeAt < 0 ? 1 : Math.max(0, 1 - (v.time - v.wipeAt) / WIPE_FADE);
}

/** Stream rows of ζ into the ring: from the strip's start, ROWS of them ahead of the bikes, at most ROW_BUDGET a frame. */
export function fillRows(v: Hyperspace, cur: Stretch, dist: number): void {
  if (v.texStart !== cur.from) {
    v.texStart = cur.from;
    v.rowBase = 0;
    v.rowFrom = v.rowTo = 0;
  }
  const kNow = Math.floor((v.tAt(dist) - T0) / DT);
  const lo = Math.max(0, kNow - 64);
  if (lo > v.rowTo) v.rowFrom = v.rowTo = lo;
  v.rowFrom = Math.max(v.rowFrom, lo);
  const hi = lo + ROWS - 1;
  let budget = ROW_BUDGET;
  let changed = false;
  while (v.rowTo < hi && budget-- > 0) {
    v.writeRow(v.rowTo++);
    changed = true;
  }
  if (!changed) return;
  // Three accepts one RGBA row per range. While the strip is hidden the renderer
  // won't consume them, so prefer one full upload to hundreds of deferred calls.
  if (v.tex.updateRanges.length > ROW_BUDGET * 2) {
    v.tex.clearUpdateRanges();
    v.fullUploadPending = true;
  }
  v.tex.needsUpdate = true;
}

/**
 * The ribbon's heat colour at (x, d), as RIBBON_FRAG works it out from the ζ ring and the palette (without the poles'
 * own wind and lift, the lane lines or the distance dimming): the colour a pole's base takes there.
 */
export function heatAt(view: Hyperspace, p: HyperspaceScene, x: number, d: number, out: THREE.Color): THREE.Color {
  const u = view.mat.uniforms;
  // (across your road; or on one floor across the corridor's field, as the floor itself is coloured)
  const fl = p.floor && p.field && p.floorToX ? p.field : null;
  const e = edgesAt(p.road, d);
  const fb = fl ? p.floorBendAt?.(d) ?? 0 : 0;
  const l = fl ? p.floorToX!(fl[0]) + fb : p.laneToX(e.left - 0.5);
  const r = fl ? p.floorToX!(fl[1]) + fb : p.laneToX(e.right + 0.5);
  // (past the floor's field the colour turns back on itself, as the floor's does: uFieldMirror)
  const raw = (x - l) / Math.max(1e-3, r - l);
  const sigma = fl ? 1 - Math.abs(1 - (((raw % 2) + 2) % 2)) : Math.min(1, Math.max(0, raw));
  const k = Math.floor((view.tAt(d) - T0) / DT);
  const base = (((k - view.rowBase) % ROWS) + ROWS) % ROWS * COLS * 4 + Math.round(colAt(sigma)) * 4;
  const wr = view.texData[base] / 127.5 - 1, wi = view.texData[base + 1] / 127.5 - 1;
  const lw = Math.min(Math.hypot(wr, wi), 0.995);
  const logm = Math.log(Math.max(lw / (1 - lw), 1e-4));
  const h = Math.min(1, Math.max(0, (-logm + 2.2) / 5));
  const ss = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  out.copy(u.uNight.value).multiplyScalar(0.6);
  out.lerp(view.footMix.copy(u.uC0.value).multiplyScalar(0.7), ss(0, 0.35, h));
  out.lerp(view.footMix.copy(u.uC2.value).multiplyScalar(0.85), ss(0.35, 0.72, h));
  out.lerp(view.footMix.copy(u.uHot.value).multiplyScalar(0.9), ss(0.78, 1, h));
  return out;
}

export function writeRow(v: Hyperspace, k: number): void {
  zetaRowComplex(T0 + k * DT, SIGMA_LO, SIGMA_HI, v.reRow, v.imRow);
  const base = (((k - v.rowBase) % ROWS) + ROWS) % ROWS * COLS * 4;
  if (!v.fullUploadPending) v.tex.addUpdateRange(base, COLS * 4);
  for (let j = 0; j < COLS; j++) {
    const re = v.reRow[j], im = v.imRow[j];
    const s = 1 / (1 + Math.hypot(re, im));
    v.texData[base + j * 4] = Math.round((re * s * 0.5 + 0.5) * 255);
    v.texData[base + j * 4 + 1] = Math.round((im * s * 0.5 + 0.5) * 255);
    v.texData[base + j * 4 + 2] = 0;
    v.texData[base + j * 4 + 3] = 255;
  }
}

export function markZeros(v: Hyperspace, tNow: number): void {
  const tFar = tNow + (AHEAD_MAX + 50) / METRES_PER_T;
  const tMin = tNow + AHEAD_MIN / METRES_PER_T;
  if (tFar > v.markedTo) {
    const from = Math.max(v.markedTo, tMin, T0);
    if (tFar > from) {
      const shT = ZERO_SHIFT / METRES_PER_T;
      v.zeros.push(...zerosBetween(from + shT, tFar + shT, 0.04).map((z) => z - shT));
      v.grams.push(...gramBetween(from, tFar));
    }
    v.markedTo = tFar;
  }
  while (v.zeros.length && v.zeros[0] < tMin) v.zeros.shift();
  while (v.grams.length && v.grams[0] < tMin) v.grams.shift();
}
