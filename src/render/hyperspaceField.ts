/**
 * The critical strip's surface for Hyperspace (src/render/hyperspace.ts): the heat of ζ worked out a row at a time and
 * streamed into its texture (fillRows, writeRow), the zeros ahead (markZeros), the palette's colours nearest a hue
 * (paletteNear), and a wipeout's fade back to the city (wipeLeft). Hyperspace keeps the state; these functions take it as
 * their first parameter.
 */
import * as THREE from 'three';
import type { Stretch } from '../sim/sim';
import { live, livePrime } from './colors';
import { zerosBetween } from './stripMath';
import { zetaRowComplex } from './zeta';
import { ribbonCool, RIBBON_FROM, T0, METRES_PER_T, WIPE_FADE, SIGMA_LO, SIGMA_HI, COLS, ROWS, DT, ROW_BUDGET, AHEAD_MIN, AHEAD_MAX } from './hyperspaceParts';
import type { Hyperspace } from './hyperspace';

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

/** The zeros along the strip ahead (the vortex brightens as each passes: placeVortex). */
export function markZeros(v: Hyperspace, tNow: number): void {
  const tFar = tNow + (AHEAD_MAX + 50) / METRES_PER_T;
  const tMin = tNow + AHEAD_MIN / METRES_PER_T;
  if (tFar > v.markedTo) {
    const from = Math.max(v.markedTo, tMin, T0);
    if (tFar > from) {
      v.zeros.push(...zerosBetween(from, tFar, 0.04));
    }
    v.markedTo = tFar;
  }
  while (v.zeros.length && v.zeros[0] < tMin) v.zeros.shift();
}
