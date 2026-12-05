/**
 * One colour per prime, shared by bikes and barrels, so "is that barrel below
 * me?" can be read at a glance. The colours come from the current palette
 * (src/render/palettes.ts): an ordered scale, so a bigger prime is always
 * brighter or warmer. The palette changes only between runs.
 */
import * as THREE from 'three';
import { primeIndex } from '../sim/primes';
import { FIRST_PALETTE, paletteById, primeHex, type Palette } from './palettes';

let current: Palette = paletteById(FIRST_PALETTE)!;
let version = 0;
const cache = new Map<number, THREE.Color>();

/** The palette this run is drawn in. */
export function currentPalette(): Palette {
  return current;
}

/** Bumped by every palette change, so anything built in the old colours can tell. */
export function paletteVersion(): number {
  return version;
}

/** Switch palette (between runs). Unknown names are ignored. Returns whether it changed. */
export function setPalette(id: string): boolean {
  const next = paletteById(id);
  if (!next || next === current) return false;
  current = next;
  version++;
  cache.clear();
  return true;
}

/** A prime's colour in the current palette. A fresh copy: callers may change it. */
export function primeColor(p: number): THREE.Color {
  let c = cache.get(p);
  if (!c) {
    c = new THREE.Color(primeHex(current, p));
    cache.set(p, c);
  }
  return c.clone();
}

/** A colour from the palette, as a number for Three.js. */
export const hexNum = (hex: string): number => parseInt(hex.slice(1), 16);

/** 0 for the humblest prime, rising toward 1: how impressive a bike should be. */
export function primeTier(p: number): number {
  return Math.min(1, primeIndex(p) / 14);
}
