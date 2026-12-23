/**
 * The quality level a device last settled on, remembered between visits (Ed, 2026-12-15, through the coordinator, after
 * the laptop's report 4 in issue #494: on Intel graphics every visit started at the top of the ladder, 1.5x with
 * everything, 90 to 100 ms of the GPU a frame, and took about 27 s and 7 steps to reach 0.6x, so the first half minute
 * of every visit ran at 5 to 30 frames a second). The ladder (qualityLadder.ts) starts at the level this device last held,
 * if that is below where it would start, then climbs or steps down as ever. Kept in localStorage under a key of the
 * graphics renderer's name and the screen's size and sharpness, so another GPU or another monitor starts afresh.
 * Storage that is missing, full or refused is no matter: the ladder starts as before.
 */
import { keptAs } from '../levelsOn';
import type { Level } from './qualityLadder';

/** The key for this renderer on this screen. */
export function qualityKey(renderer: string, screenWidth: number, screenHeight: number, dpr: number): string {
  // (".quality2": what was learnt before question 686 was judged by the ends of the frames' work, which put phones at
  // 0.6x at a steady 60; it is not read, so every device learns its level again)
  return keptAs(`nightfactor.quality2|${renderer}|${Math.round(screenWidth)}x${Math.round(screenHeight)}@${Math.round(dpr * 100) / 100}`);
}

const sameLevel = (a: Level, b: Level): boolean => a.ratio === b.ratio && a.quality === b.quality && !!a.liteBloom === !!b.liteBloom;

/** The level to start on: the remembered one when it is on this ladder and below the usual start, else the usual start. */
export function rememberedStart(levels: readonly Level[], remembered: Level | null, usual: number): number {
  if (!remembered) return usual;
  let i = levels.findIndex((l) => sameLevel(l, remembered));
  // A light-bloom level remembered where the ladder has none now (iPhones, iPads and Safari since question 710): the same
  // sharpness and quality with the full bloom (1.5x everything, light bloom: 1.5x everything). Quality 0 and 1 are one
  // level at a ratio (ladderFor), so either matches.
  if (i < 0 && remembered.liteBloom) {
    const q = (n: number) => Math.max(1, n);
    i = levels.findIndex((l) => !l.liteBloom && l.ratio === remembered.ratio && q(l.quality) === q(remembered.quality));
  }
  return i >= 0 ? Math.min(usual, i) : usual;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const store = (): Store | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

/** The level last held under `key`, or null (none, unreadable, or not a level). */
export function readRemembered(key: string, s: Store | null = store()): Level | null {
  try {
    const raw = s?.getItem(key);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<Level>;
    if (typeof v.ratio !== 'number' || !(v.ratio > 0) || typeof v.quality !== 'number') return null;
    return v.liteBloom ? { ratio: v.ratio, quality: v.quality, liteBloom: true } : { ratio: v.ratio, quality: v.quality };
  } catch {
    return null;
  }
}

/** Remember `level` under `key` (quietly nothing if storage is refused). */
export function remember(key: string, level: Level, s: Store | null = store()): void {
  try {
    s?.setItem(key, JSON.stringify(level.liteBloom ? { ratio: level.ratio, quality: level.quality, liteBloom: true } : { ratio: level.ratio, quality: level.quality }));
  } catch {
    // (private browsing, a full store: the next visit starts as before)
  }
}

/**
 * Failed climbs, remembered too (Ed, 2026-12-16, question 682; the laptop's report 6 in issue #494: on its built-in panel
 * the Intel chip held 1x but tried 1.5x every 25 to 45 s, and every try failed within 2 to 4.5 s, its worst seconds).
 * Each level this device climbed to and had to leave before it held, counted, under the same key: the ladder then waits
 * the back-off they earned before trying that level in a later visit (QualityLadder's `pastFails`). A level held clears
 * its count.
 */
const climbsKey = (key: string): string => `${key}|climbs`;
const levelName = (l: Level): string => `${l.ratio}/${l.quality}${l.liteBloom ? '/lite' : ''}`;

function readClimbs(key: string, s: Store | null): Record<string, number> {
  try {
    const raw = s?.getItem(climbsKey(key));
    if (!raw) return {};
    const v = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, number> = {};
    for (const [k, n] of Object.entries(v)) if (typeof n === 'number' && n > 0) out[k] = Math.min(20, Math.floor(n));
    return out;
  } catch {
    return {};
  }
}

function writeClimbs(key: string, climbs: Record<string, number>, s: Store | null): void {
  try {
    s?.setItem(climbsKey(key), JSON.stringify(climbs));
  } catch {
    // (refused or full: the next visit tries as before)
  }
}

/** Each level's failed climbs on earlier visits under `key`, in the order of `levels`. */
export function readFailedClimbs(key: string, levels: readonly Level[], s: Store | null = store()): number[] {
  const climbs = readClimbs(key, s);
  return levels.map((l) => climbs[levelName(l)] ?? 0);
}

/** One more failed climb to `level` under `key`. */
export function rememberFailedClimb(key: string, level: Level, s: Store | null = store()): void {
  const climbs = readClimbs(key, s);
  const k = levelName(level);
  climbs[k] = (climbs[k] ?? 0) + 1;
  writeClimbs(key, climbs, s);
}

/** `level` held under `key`: its failed climbs forgotten. */
export function forgetFailedClimbs(key: string, level: Level, s: Store | null = store()): void {
  const climbs = readClimbs(key, s);
  const k = levelName(level);
  if (!(k in climbs)) return;
  delete climbs[k];
  writeClimbs(key, climbs, s);
}
