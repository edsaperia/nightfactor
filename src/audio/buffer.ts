/**
 * The audio output's buffer (Ed, 2026-12-08: "the audio is crackling", on a Windows laptop drawing at about 29 fps;
 * his hint from Witch: "the crackle was usually because the browser's sound buffer was full"). Ported from
 * edsaperia/witch src/platform/audio/buffer.ts, Ed's own fix there: Chrome's default context ("interactive") asks the
 * device for 10 ms at a time, too thin for a laptop busy drawing, and every buffer the audio thread misses is a click.
 * So the context asks for a buffer in seconds (BUFFER, 60 ms as in Witch), and a browser that under-runs anyway
 * (Chrome counts them: AudioContext.playbackStats) remembers to ask for twice as much next load
 * (`battlebike.audioBuffer`, up to MAX_BUFFER). The pictures timed by the music already allow for the context's
 * latency (GameAudio.heardTime), so they stay on the beat; the sound effects come that much later.
 */
import { keptAs } from '../levelsOn';

/** The buffer the context asks for (s). */
export const BUFFER = 0.06;
/** The most it will ask for (s). */
export const MAX_BUFFER = 0.24;
/** Under-runs in one load that make the next ask for twice the buffer. */
export const BUMP_AT = 20;
const KEY = 'battlebike.audioBuffer';

/** The latencyHint to make the context with: `?latency=` (a category, or seconds) for one load; else the buffer this
 *  browser learnt it needs, if bigger than `buffer`; else `buffer`. */
export function bufferHint(buffer: number, query: string | null, learnt: number | null): AudioContextLatencyCategory | number {
  if (query === 'interactive' || query === 'balanced' || query === 'playback') return query;
  if (query !== null && query !== '' && Number.isFinite(+query) && +query > 0) return Math.min(MAX_BUFFER, +query);
  return Math.min(MAX_BUFFER, Math.max(buffer, learnt ?? 0));
}

/** After `underruns` in this load with the context's buffer `base` (s, its baseLatency): the buffer to ask for next
 *  load, or null (no change). Twice what it has, at least 60 ms, at most MAX_BUFFER. */
export function nextBuffer(underruns: number | null, base: number, learnt: number | null): number | null {
  if (underruns === null || underruns < BUMP_AT) return null;
  const next = Math.min(MAX_BUFFER, Math.max(0.06, base * 2));
  return next > (learnt ?? 0) + 0.005 ? next : null;
}

/** The buffer this browser learnt it needs (s), or null. */
export function learntBuffer(): number | null {
  try {
    const v = Number(localStorage.getItem(keptAs(KEY)));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

/** Remember it for the next load. */
export function learnBuffer(s: number): void {
  try {
    localStorage.setItem(keptAs(KEY), String(Math.round(s * 1000) / 1000));
  } catch {
    /* no storage */
  }
}
