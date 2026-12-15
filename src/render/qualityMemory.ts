/**
 * The quality level a device last settled on, remembered between visits (Ed, 2026-12-15, through the coordinator, after
 * the laptop's report 4 in issue #494: on Intel graphics every visit started at the top of the ladder, 1.5x with
 * everything, 90 to 100 ms of the GPU a frame, and took about 27 s and 7 steps to reach 0.6x, so the first half minute
 * of every visit ran at 5 to 30 frames a second). The ladder (qualityLadder.ts) starts at the level this device last held,
 * if that is below where it would start, then climbs or steps down as ever. Kept in localStorage under a key of the
 * graphics renderer's name and the screen's size and sharpness, so another GPU or another monitor starts afresh.
 * Storage that is missing, full or refused is no matter: the ladder starts as before.
 */
import type { Level } from './qualityLadder';

/** The key for this renderer on this screen. */
export function qualityKey(renderer: string, screenWidth: number, screenHeight: number, dpr: number): string {
  return `nightfactor.quality|${renderer}|${Math.round(screenWidth)}x${Math.round(screenHeight)}@${Math.round(dpr * 100) / 100}`;
}

const sameLevel = (a: Level, b: Level): boolean => a.ratio === b.ratio && a.quality === b.quality && !!a.liteBloom === !!b.liteBloom;

/** The level to start on: the remembered one when it is on this ladder and below the usual start, else the usual start. */
export function rememberedStart(levels: readonly Level[], remembered: Level | null, usual: number): number {
  if (!remembered) return usual;
  const i = levels.findIndex((l) => sameLevel(l, remembered));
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
