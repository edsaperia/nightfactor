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
