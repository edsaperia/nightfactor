/**
 * The music's variations and its trace (Ed, 2026-12-20, question 706: the music improvement loop; docs/SOUND-REVIEW.md,
 * *Music*). Nothing here changes the music unless asked:
 *
 * - **Variations**: proposals to the music, each behind its own name, off unless `?musicvar=name` (or several,
 *   `?musicvar=a,b`) is in the address or the music lab (`/music-lab.html`) turns it on. With none on, every bar is laid
 *   exactly as before (the lab's renders are sample for sample the same: scripts/music-loop.cjs --hash).
 * - **The trace**: while the lab renders, each bar's chords and each melodic note are written down, to measure clashes
 *   and repetition. Null in play, so it costs one comparison a note.
 */

/** A proposal to the music, behind `?musicvar=` (the lab lists them, ranked by how much they matter). */
export interface MusicVariation {
  name: string;
  title: string;
  /** what it changes, in a line */
  what: string;
}

export const MUSIC_VARIATIONS: MusicVariation[] = [
  { name: 'hookall', title: 'Liquid’s hook in every bar block', what: 'the half-time hook in both halves of each 32 bars, not only the second, the second half carrying the first’s hook on, a little changed or new' },
  { name: 'hookfirst', title: 'Liquid’s hook straight after the drop', what: 'the half-time hook in the first 16 bars of each 32, not the second, so it comes in with the drop and after every climb back past 100' },
  { name: 'crossfit', title: 'Into hyperspace on the city’s chord', what: 'hyperspace’s song starts on the chord the city is playing (not always on Am), so its two bars in never play two unrelated chords at once' },
  { name: 'starfit', title: 'The starfield lead’s climbs off the minor ninths', what: 'of the ways the lead’s generated climb can place its steps of two, the one holding a note a semitone over its chord (C over Em, F over Am) shortest; same starts, ends, steps and rhythm' },
  { name: 'seqvary', title: 'Hyperspace’s sequence varied over long stays', what: 'the sequencer bass takes another of three shapes every 16 bars, and the arpeggio goes into eighths every other 32' },
  { name: 'liquidvary', title: 'Liquid varied over long runs', what: 'every other 32 bars the ride cymbal in place of the quiet sixteenth hats; the keys’ voicing changing every 32 bars, their stabs pushed every other 32; the pad breathing over 64' },
];

/** Which variations are on (empty in play unless `?musicvar=`). */
export const MUSIC_VAR = { on: new Set<string>() };

/** Whether a variation is on. */
export const musicVar = (name: string): boolean => MUSIC_VAR.on.size > 0 && MUSIC_VAR.on.has(name);

/** Turn on the variations named in `?musicvar=` (comma-separated, any case); unknown names are ignored. */
export function setMusicVars(value: string | null | undefined): string[] {
  const known = new Set(MUSIC_VARIATIONS.map((v) => v.name));
  const names = (value ?? '').split(',').map((s) => s.trim().toLowerCase()).filter((s) => known.has(s));
  MUSIC_VAR.on = new Set(names);
  return names;
}

// --- The trace ----------------------------------------------------------------------------------------------------------

/** A note of a melodic part, as laid: when, how long (s), which (MIDI) and whose. */
export interface TracedNote {
  t: number;
  dur: number;
  midi: number;
  part: 'hook' | 'star' | 'pluck' | 'arp';
}

/** A bar as laid: its start and end, what was heard, and the chord under each layer that played (pitch classes, root first). */
export interface TracedBar {
  t: number;
  end: number;
  bpm: number;
  gear: 'synth' | 'dnb';
  hyper: string;
  /** the ground's chord (synthwave or drum & bass), if the ground was heard */
  ground: number[] | null;
  /** hyperspace's chord, if hyperspace was heard */
  hyperChord: number[] | null;
}

export interface MusicTraceLog {
  notes: TracedNote[];
  bars: TracedBar[];
}

/** The trace being written (the lab's renders), or null (play). */
export const MUSIC_TRACE: { log: MusicTraceLog | null } = { log: null };

export function traceNote(part: TracedNote['part'], midi: number, t: number, dur: number): void {
  MUSIC_TRACE.log?.notes.push({ t, dur, midi, part });
}
