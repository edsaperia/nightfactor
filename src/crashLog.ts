/**
 * The crash report (Ed, 2026-12-08: "I was in hyperspace and I got kicked back to loading"). When iOS runs short of
 * memory it kills the page's process and Safari loads the page again, and the debug report copied after that says
 * nothing of what came before. So every few seconds of play a short **breadcrumb** is saved in localStorage (the
 * debug text's first lines, the replay code so far, the heap where the browser tells it, the renderer's live
 * geometries, textures and shader programs, the graphics memory estimated, the music drawn ahead's queue and contexts made), and the page marks a
 * **clean exit** when it is hidden or closed (pagehide, or visibilitychange to hidden). On the next load, a session
 * that did not exit cleanly and was alive within the last day is kept as "ended unexpectedly" (the last 3), and the
 * pause screen's debug text and the perf report carry them, to paste into a message. Players see nothing else.
 *
 * Everything here but `startCrashLog` is pure (storage and clock passed in), for the tests.
 */

/** One breadcrumb: what the game was doing at `at`. */
import { keptAs } from './levelsOn';
export interface Crumb {
  /** wall clock, ms since 1970 */
  at: number;
  /** seconds since the page opened */
  up: number;
  /** the debug text's first lines */
  lines: string;
  /** the replay code so far (cut to REPLAY_KEPT characters), or why there is none */
  replay: string;
  /** the JavaScript heap in use, MB (only where the browser tells it: Chromium) */
  heapMb?: number;
  geometries: number;
  textures: number;
  programs: number;
  /** the graphics memory held, estimated from what was uploaded (src/render/gpuMemory.ts) */
  gpu?: string;
  /** the music drawn ahead: bars queued or rendering, and OfflineAudioContexts made since the page opened */
  audio?: string;
  /** the number caches' textures and their memory (src/render/textureCache.ts) */
  caches?: string;
  /** what went wrong without stopping the game: a view's event handler that threw, a sound given a NaN (#598, finding 5) */
  faults?: string;
}

/** The session now being played, as stored. */
export interface LiveSession {
  /** wall clock when the page opened, ms */
  started: number;
  /** marked when the page was hidden or closed; cleared when it is shown again */
  clean: boolean;
  crumb: Crumb | null;
}

/** A past session that ended without a clean exit. */
export interface Ended {
  started: number;
  crumb: Crumb;
}

export type Store = Pick<Storage, 'getItem' | 'setItem'>;

export const LIVE_KEY = 'nightfactor.session';
export const ENDED_KEY = 'nightfactor.ended';
/** past unexpected endings kept */
export const KEEP = 3;
/** an unclean session older than this (ms) is not reported: it is not the crash being asked about */
export const RECENT_MS = 24 * 3600 * 1000;
/** the replay code kept in a breadcrumb, characters at most */
export const REPLAY_KEPT = 6000;
/** how often a breadcrumb is saved while playing (ms) */
export const EVERY_MS = 4000;

function read<T>(store: Store, key: string): T | null {
  try {
    const s = store.getItem(keptAs(key));
    return s ? (JSON.parse(s) as T) : null;
  } catch {
    return null;
  }
}

function write(store: Store, key: string, v: unknown): void {
  try {
    store.setItem(keptAs(key), JSON.stringify(v));
  } catch {
    /* storage full or refused: the crash report is a nicety */
  }
}

/**
 * At load: a stored session that never exited cleanly, with a breadcrumb from within `RECENT_MS`, joins the ended
 * list (newest first, `KEEP` at most); then a fresh session is stored. Returns the ended list.
 */
export function openSession(store: Store, now: number): Ended[] {
  let ended = read<Ended[]>(store, ENDED_KEY) ?? [];
  if (!Array.isArray(ended)) ended = [];
  const live = read<LiveSession>(store, LIVE_KEY);
  if (live && !live.clean && live.crumb && now - live.crumb.at < RECENT_MS) {
    ended = [{ started: live.started, crumb: live.crumb }, ...ended].slice(0, KEEP);
    write(store, ENDED_KEY, ended);
  }
  write(store, LIVE_KEY, { started: now, clean: false, crumb: null } satisfies LiveSession);
  return ended;
}

/** Save a breadcrumb for the live session (and mark it not cleanly exited: it is running). */
export function saveCrumb(store: Store, started: number, crumb: Crumb): void {
  const c = { ...crumb, replay: crumb.replay.length > REPLAY_KEPT ? `${crumb.replay.slice(0, REPLAY_KEPT)}…` : crumb.replay };
  write(store, LIVE_KEY, { started, clean: false, crumb: c } satisfies LiveSession);
}

/** Mark the live session cleanly exited (hidden or closed), or running again (`clean` false, shown again). */
export function markClean(store: Store, started: number, clean: boolean): void {
  const live = read<LiveSession>(store, LIVE_KEY);
  write(store, LIVE_KEY, { started, clean, crumb: live && live.started === started ? live.crumb : null } satisfies LiveSession);
}

const two = (n: number) => String(n).padStart(2, '0');
/** A wall-clock time as the player's local date and time, to the second. */
export function clockTime(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
}

/** One breadcrumb as text (several lines). */
export function crumbText(c: Crumb): string {
  const counts = [
    `up ${c.up.toFixed(0)} s`,
    c.heapMb !== undefined ? `heap ${c.heapMb.toFixed(0)} MB` : 'heap ?',
    `geometries ${c.geometries}`,
    `textures ${c.textures}`,
    `programs ${c.programs}`,
    ...(c.gpu ? [`graphics ${c.gpu}`] : []),
    ...(c.caches ? [`caches ${c.caches}`] : []),
    ...(c.faults ? [`faults ${c.faults}`] : []),
    ...(c.audio ? [`audio ${c.audio}`] : []),
  ].join(' · ');
  return [counts, c.lines, `replay ${c.replay}`].join('\n');
}

/** The report's lines for the past unexpected endings (none: nothing). */
export function endedText(ended: readonly Ended[]): string[] {
  return ended.map((e, i) => `${i === 0 ? 'Last session' : `Session before (${i + 1})`} ended unexpectedly at ${clockTime(e.crumb.at)} (started ${clockTime(e.started)}): ${crumbText(e.crumb)}`);
}

/**
 * Start the crash log in the page: reads the last session, then every `EVERY_MS` while `playing()` saves `crumb()`,
 * and marks a clean exit on pagehide or when hidden. Returns the past unexpected endings.
 */
export function startCrashLog(playing: () => boolean, crumb: () => Omit<Crumb, 'at' | 'up'>): Ended[] {
  let store: Store;
  try {
    store = window.localStorage;
    if (!store) return [];
  } catch {
    return [];
  }
  const started = Date.now();
  const ended = openSession(store, started);
  const save = () => {
    if (document.hidden || !playing()) return;
    try {
      saveCrumb(store, started, { ...crumb(), at: Date.now(), up: performance.now() / 1000 });
    } catch (e) {
      console.warn('crash log:', e);
    }
  };
  setInterval(save, EVERY_MS);
  window.addEventListener('pagehide', () => markClean(store, started, true));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) markClean(store, started, true);
    else {
      markClean(store, started, false);
      save();
    }
  });
  if (ended.length) console.warn(endedText(ended).join('\n\n'));
  return ended;
}
