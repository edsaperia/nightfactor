/**
 * One colour per prime, shared by bikes and barrels, so "is that barrel below
 * me?" can be read at a glance: red, orange, yellow, green, cyan, blue,
 * violet, magenta for 2..19, then the same order again, a little paler each time round.
 */
import * as THREE from 'three';
import { primeIndex } from '../sim/primes';

const HUES = [0.0, 0.055, 0.15, 0.33, 0.5, 0.6, 0.75, 0.88];

export function primeColor(p: number): THREE.Color {
  const idx = primeIndex(p);
  const cycle = Math.floor(idx / HUES.length);
  const sat = Math.max(0.3, 1 - cycle * 0.18);
  const light = Math.min(0.8, 0.5 + cycle * 0.07);
  return new THREE.Color().setHSL(HUES[idx % HUES.length], sat, light);
}

/** 0 for the humblest prime, rising toward 1: how impressive a bike should be. */
export function primeTier(p: number): number {
  return Math.min(1, primeIndex(p) / 14);
}
