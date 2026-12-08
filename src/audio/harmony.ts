/** The soundtrack's key and chords (A minor), shared by both gears so the switch is the same piece. */

export const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

export interface Chord {
  /** bass root, MIDI */
  root: number;
  /** chord tones above the root, semitones */
  tones: [number, number, number];
}
export const Am: Chord = { root: 33, tones: [0, 3, 7] };
export const F: Chord = { root: 29, tones: [0, 4, 7] };
export const Dm: Chord = { root: 26, tones: [0, 3, 7] };
export const G: Chord = { root: 31, tones: [0, 4, 7] };
export const Em: Chord = { root: 28, tones: [0, 3, 7] };

export interface Section {
  chords: Chord[];
}

export const A: Section = { chords: [Am, Am, F, F, Dm, Dm, Em, Em] };
export const B: Section = { chords: [F, F, G, G, Am, Am, Em, Em] };

/** A minor pentatonic across the lead's range, low to high (MIDI). */
export const SCALE: number[] = [];
for (let m = 55; m <= 79; m++) if ([9, 0, 2, 4, 7].includes(m % 12)) SCALE.push(m);

/** The seventh above a chord's root: minor seventh on minor chords, major seventh on major ones. */
export const seventh = (c: Chord) => (c.tones[1] === 3 ? 10 : 11);

// --- Modes, for hyperspace's modal lift (Ed, 2026-12-07) ----------------------------------------------

/** The key's mode: natural minor as everywhere else, or a brighter mode on the same root, A. */
export type Mode = 'minor' | 'dorian' | 'lydian';

/** Each mode's pitch classes (0 = C), all on A. */
export const MODE_PITCHES: Record<Mode, number[]> = {
  minor: [9, 11, 0, 2, 4, 5, 7], // A B C D E F G
  dorian: [9, 11, 0, 2, 4, 6, 7], // A B C D E F# G: the raised sixth
  lydian: [9, 11, 1, 3, 4, 6, 8], // A B C# D# E F# G#: the raised fourth, bright and floating
};

const D: Chord = { root: 26, tones: [0, 4, 7] };
const Gmaj: Chord = { root: 31, tones: [0, 4, 7] };
const C: Chord = { root: 36, tones: [0, 4, 7] };
const Amaj: Chord = { root: 33, tones: [0, 4, 7] };
const Bmaj: Chord = { root: 35, tones: [0, 4, 7] };
const CsMinor: Chord = { root: 37, tones: [0, 3, 7] };
const FsMinor: Chord = { root: 30, tones: [0, 3, 7] };
const Emaj: Chord = { root: 28, tones: [0, 4, 7] };

/**
 * The song's two eight-bar sections in each mode. In minor they are the soundtrack's own; Dorian swaps in
 * its bright major IV (D) and VII (G); Lydian turns the tonic major with the II chord's raised fourth.
 */
export const MODE_SECTIONS: Record<Mode, [Section, Section]> = {
  minor: [A, B],
  dorian: [{ chords: [Am, Am, D, D, Gmaj, Gmaj, Em, Em] }, { chords: [C, C, D, D, Am, Am, Gmaj, Gmaj] }],
  lydian: [{ chords: [Amaj, Amaj, Bmaj, Bmaj, FsMinor, FsMinor, Emaj, Emaj] }, { chords: [Amaj, Amaj, Bmaj, Bmaj, CsMinor, CsMinor, Bmaj, Bmaj] }],
};

/** A mode's notes between two MIDI notes, low to high. */
export function modeScale(mode: Mode, lo = 52, hi = 84): number[] {
  const pcs = MODE_PITCHES[mode];
  const out: number[] = [];
  for (let m = lo; m <= hi; m++) if (pcs.includes(m % 12)) out.push(m);
  return out;
}

/** The seventh and ninth above a chord's root that belong to the mode, semitones. */
export function modeExtensions(c: Chord, mode: Mode): { seventh: number; ninth: number } {
  const pcs = MODE_PITCHES[mode];
  const inMode = (s: number) => pcs.includes((c.root + s) % 12);
  // No flat ninth: where the ninth is not in the mode, the octave instead.
  return { seventh: inMode(11) ? 11 : 10, ninth: inMode(14) ? 14 : 12 };
}
