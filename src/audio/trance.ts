/**
 * The starfield trance (Ed, 2026-12-15: "I want this to be an uplifting trance track influenced by Tiesto's Adagio for
 * Strings and Darude's Sandstorm. I'm happy with the lead synth sound, and the sound palette in general ... explore a 4 on
 * the floor beat ... Can you rethink from scratch how we can approach this task?"). Not a generator: a written
 * arrangement, as data, so it can be refined bar by bar. Influences only: the hooks, riff and progression are our own,
 * nothing of either track copied.
 *
 * - **The hook**, one strong idea used hard: three written candidates (TRANCE_HOOKS) for Ed to pick from, each a two-bar
 *   motif over each chord of the progression, played two ways: slow and held in a breakdown (as strings over pads), fast
 *   and gated in a drop (the lead synth's own gate).
 * - **The progression**: A minor, F, D minor, E minor (two bars each, an eight-bar loop): minor, in hyperspace's key.
 * - **The groove**: four on the floor (Ed's kick, rest, hat, hat), a rolling bass in the gaps between the kicks, a
 *   driving sixteenth riff on the chord's notes, supersaw pads, all pumping to the kick.
 * - **The arrangement** (TRANCE_SECTIONS), a loop of sections at the music's own tempo (Ed: about 167): a drop where the
 *   starfield begins (the crash), the main part, a breakdown (no kick, the slow hook over pads opening), a build (a snare
 *   roll speeding up, a riser, the riff's filter opening, a beat of silence), the drop again, and a bigger main part, then
 *   back to the breakdown.
 *
 * Or, in place of a hook, a slow classical piece from its public-domain score (TRANCE_PIECES, Ed, 2026-12-16).
 *
 * Played by Music in place of hyperspace's own bars past the starfield when MusicSettings.starTrance is on (the player
 * page only, until Ed picks); the lead by the StarLead (its sound unchanged).
 */
import type { StarLead } from './starLead';
import { type BarPlan, type MusicMix, type StarLeadSound, stepTime } from './tempo';

/** A chord of the progression: its name, its root (MIDI, the pads' octave) and the semitones of its notes from the root. */
export interface TranceChord {
  name: string;
  root: number;
  tones: readonly number[];
  /** the bass's root, an octave or two down */
  bass: number;
}

/**
 * A minor, F, D minor, E minor: two bars each (Ed, 2026-12-15: "more sparse, more minor"; it was A minor, F, C, G, two of
 * them bright major chords). Three minor chords of four, darker; F the one lift.
 */
export const TRANCE_PROGRESSION: readonly TranceChord[] = [
  { name: 'Am', root: 57, tones: [0, 3, 7], bass: 33 },
  { name: 'F', root: 53, tones: [0, 4, 7], bass: 29 },
  { name: 'Dm', root: 50, tones: [0, 3, 7], bass: 38 },
  { name: 'Em', root: 52, tones: [0, 3, 7], bass: 28 },
];

/** A note of a motif: [sixteenth in its two bars (0 to 31), length in sixteenths, MIDI]. */
type MotifNote = readonly [number, number, number];

/** A written hook: its name and a two-bar motif over each chord (in the progression's order). */
export interface TranceHook {
  name: string;
  about: string;
  motifs: readonly (readonly MotifNote[])[];
}

// (MIDI as written, an octave above where it sounds: A4 69, C5 72, D5 74, E5 76, F5 77, G5 79, A5 81; B4 71, G4 67)
// Restraint (Ed, 2026-12-15: "these melodies are too busy; start again with more restraint"; then "more sparse, more
// minor"): one or two notes to each two-bar chord, held, leaning on the minor (C over A minor, F over D minor, G over E
// minor), with room after them. In a drop the lead's own gate makes the long notes drive.
const R1 = [0, 16];
const L1 = [12, 12];
const R2 = [0, 4];
const L2 = [4, 22];
const R3 = [0];
const L3 = [28];
/**
 * The lead's range (Ed, 2026-12-12: "The lead melody goes too high"; his take's lowest and highest allowed notes, A3 to E5):
 * the hooks are written an octave up for reading and sound an octave down (Ed, 2026-12-15: "please move it down an
 * octave"); a note that would fall under A3 stays up (only the G4s).
 */
export const TRANCE_LOW = 57;
export const TRANCE_HIGH = 76;
const sounding = (m: number) => (m - 12 < TRANCE_LOW ? m : m - 12);
const motif = (rhythm: number[], lengths: number[], notes: number[]): MotifNote[] => notes.map((m, i) => [rhythm[i], lengths[i], sounding(m)] as const);

/**
 * The three candidates (Ed, 2026-12-15: "I compose 3, you pick"; "start again with more restraint"; "more sparse, more
 * minor"), written an octave above where they sound.
 */
export const TRANCE_HOOKS: readonly TranceHook[] = [
  {
    name: 'Lament',
    about: 'two long notes to a chord, falling onto its minor third',
    motifs: [
      motif(R1, L1, [76, 72]),
      motif(R1, L1, [77, 72]),
      motif(R1, L1, [77, 74]),
      motif(R1, L1, [76, 71]),
    ],
  },
  {
    name: 'Sigh',
    about: 'a short note falling onto a long one, once a chord',
    motifs: [
      motif(R2, L2, [72, 69]),
      motif(R2, L2, [72, 69]),
      motif(R2, L2, [77, 74]),
      motif(R2, L2, [79, 76]),
    ],
  },
  {
    name: 'Drone',
    about: 'one note held across each chord: the barest',
    motifs: [
      motif(R3, L3, [76]),
      motif(R3, L3, [76]),
      motif(R3, L3, [77]),
      motif(R3, L3, [76]),
    ],
  },
];

/**
 * Slow classical pieces, reinterpreted (Ed, 2026-12-16: "Can we find a slow, moving piece of classical music that's in the
 * public domain and reinterpret that?"; then "Make all of them"). Each a theme taken from the score (the Mutopia
 * Project's public-domain engravings; Dido, the Sarabande and Nimrod from the IMSLP files Ed fetched), its melody for the
 * lead and the chords under it, moved to A minor (Nimrod to C major) and into the lead's range (A3 to E5), at half time
 * against the music's pulse (a beat of the piece to two of ours). Our own arrangement around them: the beat, bass, riff and
 * pads as the hooks have them, each section the theme's length. Notes and chords are written as they sound.
 */
export interface TrancePiece {
  name: string;
  about: string;
  /** the theme's length in our bars (a section plays it once; the build its first eight) */
  bars: number;
  /** a chord to each half bar of the theme (two to a bar) */
  chords: readonly TranceChord[];
  /** the melody: [sixteenth from the theme's start, length in sixteenths, MIDI] */
  melody: readonly MotifNote[];
}

/** Each chord for a whole bar (two half bars). */
const perBar = (names: string[]): TranceChord[] => names.flatMap((n) => [chordOf(n), chordOf(n)]);

const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** 'C#4' to MIDI (C4 60). */
export function midiOf(name: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`not a note: ${name}`);
  return 12 * (Number(m[3]) + 1) + PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
/** A chord from its notes ('A3 C4 E4'): the lowest its root (the pads), the bass the root's pitch an octave or two down. */
function chordOf(notes: string): TranceChord {
  const ms = notes.split(' ').map(midiOf).sort((a, b) => a - b);
  const root = ms[0];
  let bass = root;
  while (bass > 40) bass -= 12;
  return { name: notes, root, tones: ms.map((m) => m - root), bass };
}
/** A melody from 'E4:8 A4:8 r:16 …' (note or rest, a length in sixteenths). */
function line(text: string): MotifNote[] {
  const out: MotifNote[] = [];
  let at = 0;
  for (const tok of text.trim().split(/\s+/)) {
    const [n, l] = tok.split(':');
    const len = Number(l);
    if (n !== 'r') out.push([at, len, midiOf(n)]);
    at += len;
  }
  return out;
}

export const TRANCE_PIECES: readonly TrancePiece[] = [
  {
    // Symphony No. 7 in A major, Op. 92, second movement (1812): the violas' and cellos' singing counter-melody (bars
    // 27 to 42) over the theme's harmony; in A minor already, at its own pitch. One bar of the 2/4 to one of ours.
    name: 'Beethoven: Symphony No. 7, Allegretto',
    about: 'the counter-melody that sings over the famous march, at its own pitch',
    bars: 16,
    chords: perBar(['A3 C4 E4', 'G#3 B3 E4', 'G#3 B3 E4', 'A3 C4 E4', 'A3 C4 E4', 'A3 C4 E4 G4', 'G3 B3 D4', 'G3 C4 E4', 'G3 C4 E4', 'F#3 B3 D#4', 'F#3 B3 D4', 'E3 A3 C#4', 'A3 C4 E4', 'G#3 B3 E4', 'G#3 B3 E4', 'A3 C4 E4']),
    melody: line(`C4:16 B3:16 D4:12 C4:2 B3:2 B3:4 C4:4 C4:8 C4:12 C4:2 D4:2 D#4:4 E4:4 E4:4 E4:4 F4:12 E4:2 D4:2
      D4:4 E4:4 E4:8 E4:16 D#4:16 D4:4 B3:2 C#4:2 D4:4 E4:2 D4:2 D4:4 C#4:4 C4:8 C4:16 B3:8 C4:8 D4:12 C4:2 B3:2
      A3:4 A3:2 B3:2 C4:4 C4:2 D4:2`),
  },
  {
    // Dido and Aeneas, Z. 626 (1689), "When I am laid in earth": the voice over two turns of the ground (bars 6 to 15),
    // G minor up a minor third to B flat minor, the voice an octave under the file's pitch, so it fits the lead's range
    // exactly, A3 to F#4 (Ed, 2026-12-16: "feel free to push the range if you need to; probably bias towards going lower
    // than higher, the synth gets a bit shrill at higher registers"; "and feel free to transpose things so they fit"; in A
    // minor its leading note fell a semitone under A3). A crotchet to two of our beats, so each bar of its 3/2 three of
    // ours. Its upbeat ("When I am") closes the loop.
    name: "Purcell: Dido's Lament",
    about: 'the voice over the falling chromatic ground, in B flat minor to fit the lead',
    bars: 30,
    chords: [
      'Bb3 Db4 F4', 'Bb3 Db4 F4', 'A3 Db4 Eb4 F4', 'A3 C4 Eb4 F4', 'A3 C4 Eb4 F4', 'A3 C4 Eb4 F4', 'Ab3 C4 D4 F4',
      'Ab3 C4 D4 F4', 'G3 Bb3 Eb4 F4', 'G3 Bb3 Db4 F4', 'G3 Bb3 C4 Eb4', 'G3 Bb3 C4 Eb4', 'Gb3 A3 Bb3 Eb4',
      'Gb3 A3 Bb3 Eb4', 'F3 A3 C4 Eb4', 'F3 A3 C4 Eb4', 'F3 A3 C4 Eb4', 'F3 A3 C4 Eb4', 'Db4 F4 Bb4',
      'Db4 F4 Gb4 Bb4', 'Eb4 F4 Gb4 C5', 'Eb4 Gb4 Bb4 C5', 'F3 Bb3 C4 Db4', 'F3 Bb3 C4 Db4', 'F3 A3 C4 Db4',
      'F3 A3 C4', 'Bb3 Db4 F4', 'Bb3 Db4 F4', 'Bb3 Db4 F4', 'Bb3 Db4 F4', 'Bb3 Db4 Gb4', 'Bb3 Db4 Gb4',
      'A3 C4 Eb4 Gb4', 'A3 C4 Eb4', 'A3 C4 F4', 'A3 C4 F4', 'Ab3 C4 Db4 F4', 'Ab3 C4 F4', 'G3 Bb3 Db4 F4',
      'G3 Bb3 Db4 F4', 'G3 A3 C4 Eb4', 'G3 A3 C4 Eb4', 'Gb3 Bb3 Eb4', 'Gb3 A3 Bb3 Eb4', 'F3 A3 C4 Eb4',
      'F3 A3 C4 Eb4', 'F3 A3 C4 Eb4', 'F3 A3 C4 Eb4', 'Db4 F4 Bb4', 'Db4 F4 Bb4', 'Eb4 Gb4 Bb4 C5',
      'Eb4 Gb4 Bb4 C5', 'F3 A3 C4', 'F3 A3 C4', 'F3 A3 C4', 'F3 A3 C4', 'Bb3 Db4 F4', 'Bb3 Db4 F4', 'Bb3 C4 Eb4 F4',
      'Bb3 C4 Eb4 F4',
    ].map(chordOf),
    melody: line(`Db4:16 Db4:16 C4:16 D4:16 Eb4:12 Db4:4 C4:12 Bb3:4 A3:12 Bb3:4 A3:32 F4:12 Gb4:4 F4:12 Eb4:4 Db4:28 C4:4 Db4:32
      Gb4:16 Gb4:8 C4:8 C4:16 F4:16 F4:4 Bb3:4 Bb3:8 C4:16 Bb3:12 A3:4 C4:30 r:66 Bb3:16 C4:16`),
  },
  {
    // Keyboard Suite in D minor, HWV 437, Sarabande (1733), its sixteen bars (the theme and its repeat): D minor down a
    // fourth; a minim (its beat) to two of our beats, so each bar of its 3/2 a bar and a half of ours. The chords from the
    // score, those under the bass's walking crotchets taken from the bar's harmony.
    name: 'Handel: Sarabande in D minor',
    about: 'the stately two-chords-and-a-step of the sarabande, from D minor',
    bars: 24,
    chords: [
      'A3 C4 E4', 'A3 C4 E4', 'A3 C4 E4', 'E3 G#3 B3', 'E3 G#3 B3', 'E3 G#3 B3', 'C4 E4 G4', 'C4 E4 G4', 'C4 E4 G4',
      'G3 B3 D4', 'G3 B3 D4', 'A3 C#4 E4 G4', 'D4 F4 A4', 'D4 F4 A4', 'D4 F4 A4', 'A3 C4 E4', 'A3 C4 E4',
      'G3 B3 E4', 'F3 A3 E4', 'F3 A3 D4', 'F3 B3 D4', 'E3 G#3 B3', 'E3 G#3 B3 D4', 'E3 G#3 B3', 'A3 C4 E4',
      'A3 C4 E4', 'A3 C4 E4', 'E3 G#3 B3', 'E3 G#3 B3', 'E3 G#3 B3', 'C4 E4 G4', 'C4 E4 G4', 'C4 E4 G4', 'G3 B3 D4',
      'G3 B3 D4', 'A3 C#4 E4 G4', 'D4 F4 A4', 'B3 D4 F4 G4', 'G3 B3 D4', 'C4 E4 G4', 'A3 C4 E4 G4', 'F3 G#3 A3 C4',
      'D4 F4 A4 B4', 'D4 E4 A4 C5', 'E3 G#3 B3 D4', 'A3 C4 E4', 'A3 C4 E4', 'A3 C4 E4',
    ].map(chordOf),
    melody: line(`C4:8 C4:12 D4:4 B3:8 B3:16 E4:8 E4:12 F4:4 D4:8 D4:12 E4:4 F4:8 F4:12 G4:4 E4:8 E4:12 E4:4 A4:8 A4:12 B4:4 G#4:8
      G#4:16 C4:8 C4:12 D4:4 B3:8 B3:16 E4:8 E4:12 F4:4 D4:8 D4:12 E4:4 F4:8 F4:12 G4:4 E4:12 E4:4 A4:4 G#4:4
      A4:4 B4:4 C5:8 C5:2 C5:2 C5:2 C5:2 A4:8 A4:16`),
  },
  {
    // Peer Gynt, Op. 46, "Åse's Death" (1875), its first eight bars: B minor down a tone to A minor; a crotchet of the
    // piece to two of our beats, so each of its bars two of ours.
    name: "Grieg: Åse's Death",
    about: 'the rising three-note lament, from B minor down a tone',
    bars: 16,
    chords: perBar(['A3 C4 E4', 'G#3 B3 E4', 'A3 C4 E4', 'G#3 B3 E4', 'A3 C4 E4', 'A3 D4 F4', 'B3 D4 F4', 'G#3 B3 E4', 'A3 C4 E4', 'A3 C4 F4', 'A3 C4 E4', 'A3 C4 F4', 'B3 D4 F4', 'G#3 B3 E4', 'A3 C4 E4', 'A3 C4 E4']),
    melody: line(`E4:8 A4:8 B4:16 E4:8 A4:8 B4:16 C5:8 B4:8 A4:8 B4:4 C5:4 D5:8 C5:8 B4:12 r:4
      E4:8 A4:8 B4:16 E4:8 A4:8 B4:16 D5:8 C5:8 B4:8 C5:4 D5:4 G#4:8 A4:16 r:8`),
  },
  {
    // Prelude in E minor, Op. 28 No. 4 (1839), its first eight bars: the melody down a fifth, the left hand's chords up a
    // fourth (the falling chords under one held note); a crotchet to two of our beats. Its upbeat closes the loop.
    name: 'Chopin: Prelude in E minor',
    about: 'one note held, a half step above and back, over slowly sinking chords',
    bars: 16,
    chords: perBar(['C4 E4 A4', 'C4 E4 A4', 'B3 D4 A4', 'B3 D4 G#4', 'Bb3 D4 G#4', 'Bb3 D4 G4', 'A3 C#4 G4', 'A3 C4 G4', 'A3 C4 F4', 'A3 B3 F4', 'A3 B3 F4', 'G#3 B3 F4', 'G3 B3 F4', 'G3 B3 F4', 'G3 Bb3 F4', 'G3 Bb3 E4']),
    melody: line(`E4:24 F4:8 E4:24 F4:8 E4:24 F4:8 E4:24 Eb4:8 D4:24 E4:8 D4:24 E4:8 D4:24 E4:6 D4:2 D4:24 E4:6 E4:2`),
  },
  {
    // Enigma Variations, Op. 36, Variation IX "Nimrod" (1899), its first eight bars: E flat major down a minor third to C
    // major (A minor's relative major: it is not a minor piece); a crotchet to two of our beats, so each bar of its 3/4 a
    // bar and a half of ours. Its eight bars fit the lead's range exactly, C4 to E5.
    name: 'Elgar: Nimrod',
    about: 'the hymn-like rising theme, in C major, A minor\'s relative',
    bars: 12,
    chords: [
      'C4 E4 G4', 'A3 C4 F4', 'A3 C4 F4', 'E3 G3 C4', 'G3 C4 D4', 'G3 B3 D4 F4', 'C4 E4 G4', 'A3 C4 E4',
      'A3 C4 D4 F#4', 'G3 B3 D4', 'G3 B3 C4 E4', 'G3 B3 D4 F4', 'C4 E4 G4', 'C4 E4 G4', 'C4 E4 F#4 A4', 'B3 D4 F#4',
      'B3 D4 E4 G#4', 'A3 C4 G4', 'A3 C4 E4 F#4', 'A3 C4 D4', 'A3 C4 D4 E4', 'D4 E4 A4 C5', 'D4 F#4 A4 C5',
      'G3 B3 D4 F4',
    ].map(chordOf),
    melody: line(`E4:4 C4:4 F4:8 D4:8 G4:8 D4:8 D4:4 F4:4 E4:4 G4:4 C5:8 D4:8 B4:8 C4:8 D4:4 F4:4 E4:4 G4:4 E5:8 F#4:8 D5:8 E4:8
      F#4:4 A4:4 C5:4 A4:4 F#4:12 G4:4 G4:4 E4:4 D4:12 F4:4`),
  },
  {
    // King Arthur, Z. 628, "What power art thou" (the Cold Song, 1691), the voice's first eight bars: C minor to A minor;
    // a crotchet to two of our beats. Its shivering repeated quavers are already the repeated notes Ed asked for. (First
    // made in place of Dido, before its score was to hand.)
    name: 'Purcell: the Cold Song',
    about: 'repeated notes climbing a half step at a time, shivering',
    bars: 16,
    chords: perBar(['A3 C4 E4', 'A3 C4 F4', 'A3 B3 D4 F4', 'G#3 B3 D4 E4', 'A3 C4 E4', 'G3 A3 C#4 E4', 'F3 A3 D4', 'F#3 A3 B3 D#4', 'E3 G#3 B3', 'E3 A3 C4 D#4', 'E3 G3 B3', 'E3 G#3 B3 D4', 'C#4 E4 A4', 'B3 D4 F#4 A4', 'A3 C4 E4', 'D4 F4 B4']),
    melody: line(`r:8 A3:4 A3:4 A3:4 A3:4 A3:4 A3:4 B3:4 B3:4 B3:4 B3:4 B3:4 B3:4 B3:4 B3:4
      C4:4 C4:4 C4:4 C4:4 C#4:4 C#4:4 C#4:4 C#4:4 D4:4 D4:4 D4:4 D4:4 D#4:4 D#4:4 D#4:4 D#4:4
      E4:4 E4:4 E4:8 r:8 F#4:4 F#4:4 G4:4 G4:4 G4:4 G4:4 G#4:4 G#4:4 G#4:4 G#4:4
      A4:4 A4:4 A4:4 A4:4 A4:4 A4:4 A4:4 G#4:4 A4:4 A4:4 A4:8 r:16`),
  },
  {
    // Piano Sonata in C sharp minor, Op. 27 No. 2 ("Moonlight", 1801), first movement, bars 5 to 12: down a major third
    // to A minor; a crotchet to two of our beats. (First made in place of Nimrod, before its score was to hand.)
    name: 'Beethoven: Moonlight Sonata',
    about: 'the dotted repeated note over the slow arpeggios, from C sharp minor',
    bars: 16,
    chords: perBar(['A3 C4 E4', 'A3 C4 E4', 'G#3 B3 D4 E4', 'G#3 B3 D4 E4', 'A3 C4 E4', 'A3 D4 F4', 'G3 C4 E4', 'G3 B3 D4 F4', 'G3 C4 E4', 'G3 C4 E4', 'G3 C4 Eb4', 'G3 C4 Eb4', 'G3 Bb3 Db4 Eb4', 'G3 Bb3 Db4 Eb4', 'Ab3 C4 Eb4', 'F#3 A3 C4 D4']),
    melody: line(`r:24 E4:6 E4:2 E4:24 E4:6 E4:2 E4:16 F4:16 E4:16 D4:8 G4:8 C4:8 r:24 r:24 Eb4:6 Eb4:2 Eb4:24 Eb4:6 Eb4:2 Eb4:24 D4:8`),
  },
  {
    // Pavane, Op. 50 (1887), the melody's first eight bars (the flute in the edition for flute and guitar, Paris 1901),
    // its first phrase and the answer an octave up: F sharp minor down a major third to D minor, so it fits the lead (A3
    // to D5); the chords from the guitar's arpeggios, a pair to each of its bars. A crotchet to two of our beats.
    name: 'Fauré: Pavane',
    about: 'the gently swaying lament, down to D minor',
    bars: 16,
    chords: [
      'D4 F4 A4', 'D4 F4 A4', 'Bb3 D4 A4', 'Bb3 D4 A4', 'C4 G4', 'C4 G4', 'A3 C4 G4', 'A3 C4 G4', 'Bb3 F4',
      'Bb3 F4', 'G3 Bb3 F4', 'G3 Bb3 F4', 'A3 C#4 E4', 'A3 C#4 E4', 'G3 C#4 E4', 'G3 C#4 E4', 'F3 A3 D4',
      'F3 A3 D4', 'D4 F4 A4', 'D4 F4 A4', 'G3 D4 F4', 'G3 D4 F4', 'C4 Eb4 G4', 'C4 Eb4 G4', 'F3 C4 Eb4',
      'F3 C4 Eb4', 'Bb3 D4 E4', 'Bb3 D4 E4', 'A3 Bb3 E4', 'A3 Bb3 E4', 'E3 F3 G3 A3', 'E3 F3 G3 A3',
    ].map(chordOf),
    melody: line(`D4:14 E4:2 F4:14 G4:2 F4:4 E4:4 F4:4 D4:4 E4:14 F4:2 E4:4 D4:4 E4:4 C4:4 D4:12 C#4:4 A3:32 A4:14 Bb4:2 C5:14
      D5:2 C5:4 Bb4:4 C5:4 A4:4 Bb4:14 C5:2 Bb4:4 A4:4 Bb4:4 G4:4 A4:12 G#4:4 A4:32`),
  },
  {
    // Gymnopédie No. 1 (1888), bars 5 to 20: the melody over the swaying major sevenths, down a fifth so it fits the
    // lead (A3 to D5). A crotchet to two of our beats, so each bar of its 3/4 a bar and a half of ours.
    name: 'Satie: Gymnopédie No. 1',
    about: 'the slow, floating melody over two swaying chords, down a fifth',
    bars: 24,
    chords: [
      'C4 E4 G4 B4', 'C4 E4 G4 B4', 'C4 E4 G4 B4', 'G3 B3 D4 F#4', 'G3 B3 D4 F#4', 'G3 B3 D4 F#4', 'C4 E4 G4 B4',
      'C4 E4 G4 B4', 'C4 E4 G4 B4', 'G3 B3 D4 F#4', 'G3 B3 D4 F#4', 'G3 B3 D4 F#4', 'C4 E4 G4 B4', 'C4 E4 G4 B4',
      'C4 E4 G4 B4', 'G3 B3 D4 F#4', 'G3 B3 D4 F#4', 'G3 B3 D4 F#4', 'C4 E4 G4 B4', 'C4 E4 G4 B4', 'C4 E4 G4 B4',
      'G3 B3 D4 F#4', 'G3 B3 D4 F#4', 'G3 B3 D4 F#4', 'C4 E4 G4 B4', 'C4 E4 G4 B4', 'C4 E4 G4 B4', 'G3 B3 D4 F#4',
      'G3 B3 D4 F#4', 'G3 B3 D4 F#4', 'C4 E4 G4 B4', 'C4 E4 G4 B4', 'C4 E4 G4 B4', 'G3 B3 D4 F#4', 'G3 B3 D4 F#4',
      'G3 B3 D4 F#4', 'B3 D4 F#4', 'B3 D4 F#4', 'B3 D4 F#4', 'E3 G3 B3', 'E3 G3 B3', 'E3 G3 B3', 'A3 C4 E4',
      'A3 C4 E4', 'A3 C4 E4', 'A3 C4 E4', 'A3 C4 E4', 'A3 C4 E4',
    ].map(chordOf),
    melody: line(`r:8 B4:8 D5:8 C5:8 B4:8 F#4:8 E4:8 F#4:8 G4:8 D4:24 B3:104 B4:8 D5:8 C5:8 B4:8 F#4:8 E4:8 F#4:8 G4:8 D4:24
      F#4:24 B4:24 A3:48`),
  },
  {
    // Cello Suite No. 2 in D minor, BWV 1008, Sarabande (c. 1720), its first twelve bars: D minor up a tone to E minor,
    // so its range fits the lead exactly (A3 to E5); the upper line as the melody (its bass notes left to the bass), the
    // chords those each bar implies. A crotchet to two of our beats.
    name: 'Bach: Cello Suite No. 2, Sarabande',
    about: "the solo cello's grave, singing line, up a tone to E minor",
    bars: 18,
    chords: [
      'E3 G3 B3', 'E3 G3 B3', 'E3 G3 B3', 'E3 G3 B3', 'E3 G3 B3', 'E3 G3 B3', 'A3 C4 E4', 'A3 C4 E4', 'A3 C4 E4',
      'B3 D#4 F#4 A4', 'B3 D#4 F#4 A4', 'B3 D#4 F#4 A4', 'E3 G3 B3', 'E3 G3 B3', 'E3 G3 B3', 'E3 G3 B3', 'E3 G3 B3',
      'E3 G3 B3', 'A3 C4 E4', 'A3 C4 E4', 'A3 C4 E4', 'D4 F#4 A4', 'D4 F#4 A4', 'D4 F#4 A4', 'G3 B3 D4', 'G3 B3 D4',
      'G3 B3 D4', 'A3 C4 E4', 'A3 C4 E4', 'A3 C4 E4', 'D4 F#4 A4', 'D4 F#4 A4', 'D4 F#4 A4', 'G3 B3 D4', 'G3 B3 D4',
      'G3 B3 D4',
    ].map(chordOf),
    melody: line(`E4:6 F#4:2 F#4:12 E4:2 F#4:2 G4:12 F#4:4 E4:4 D4:4 C4:4 A4:4 G4:4 F#4:2 G4:2 A4:2 B4:2 C5:2 E4:2 Eb4:12 C#4:4
      B3:4 A3:4 B3:6 F#4:2 F#4:12 E4:2 F#4:2 G4:12 E4:4 F#4:4 G4:4 A4:4 C5:2 B4:2 D5:2 C5:2 B4:2 A4:2 E5:4 G4:4
      F#4:12 E4:4 D4:4 C4:4 G4:4 A4:2 B4:2 B4:12 A4:2 G4:2 A4:4 B4:2 C5:2 C5:12 D5:2 E5:2 F#4:4 G4:8 A3:4 G4:4
      F#4:4 G4:8 r:16`),
  },
  {
    // Nocturne in E minor, Op. 72 No. 1 (1827), bars 2 to 9: the melody down a fifth to A minor over the left hand's
    // rolling arpeggios, a chord to each half bar of its. A crotchet to two of our beats.
    name: 'Chopin: Nocturne in E minor',
    about: 'the long-breathed opening of the nocturne, over its rolling left hand',
    bars: 16,
    chords: [
      'A3 C4 E4 F4', 'A3 C4 E4 F4', 'A3 C4 E4 F4', 'A3 C4 E4 F4', 'B3 D4 E4 F4', 'B3 D4 E4 F4', 'C4 E4 F4 A4',
      'C4 E4 F4 A4', 'G#3 B3 D4 E4', 'G#3 B3 D4 E4', 'A3 C4 E4 F4', 'A3 C4 E4 F4', 'E3 C4 Eb4', 'E3 C4 Eb4',
      'E3 G#3 B3', 'E3 G#3 B3', 'C4 E4 G4 A4', 'C4 E4 G4 A4', 'B3 F#4 A4', 'B3 F#4 A4', 'E3 G3 B3 C4',
      'E3 G3 B3 C4', 'Bb3 C#4 E4 G4', 'Bb3 C#4 E4 G4', 'B3 C4 F#4 A4', 'B3 C4 F#4 A4', 'B3 Eb4 F#4 A4',
      'B3 Eb4 F#4 A4', 'E3 F3 B3 D4', 'E3 F3 B3 D4', 'B3 C4 E4 F4', 'B3 C4 E4 F4',
    ].map(chordOf),
    melody: line(`C5:24 B4:4 A4:4 G#4:24 A4:6 F4:2 E4:12 B3:4 F4:4 E4:4 D4:4 C4:4 B3:8 C4:8 B3:4 r:12 E4:8 E4:8 B3:8 F#4:8 G4:16
      G4:8 G4:8 F#4:16 Eb4:16 E4:8 G#3:8 C5:16`),
  },
];

/**
 * The lead's articulation of a long note (Ed, 2026-12-16: "our lead synth doesn't do so well on long held notes, so you
 * might have to break them up into repeated notes (or e.g. qq......qq......)"): a sixteenth at a time, `q` sounding and
 * `.` silent, from the note's start and repeating.
 */
export const REPEAT_PATTERN = 'qq......';

/**
 * The piece's notes in bar `i`: [sixteenth in the bar, length, MIDI, how it is played]. A note of up to a crotchet
 * plays once, struck; a longer one is repeated in REPEAT_PATTERN, from its start, as far as the bar.
 */
export function pieceNotes(piece: TrancePiece, i: number): [number, number, number, boolean | string][] {
  const { bar } = tranceSection(i, piece.bars);
  const at = (bar % piece.bars) * 16;
  const out: [number, number, number, boolean | string][] = [];
  for (const [s, len, m] of piece.melody) {
    if (s + len <= at || s >= at + 16) continue;
    if (len <= 4) {
      out.push([s - at, len, m, true]);
      continue;
    }
    // (a long note crossing a bar line: its part in this bar, the pattern kept in step with the note's start)
    const from = Math.max(s, at);
    const to = Math.min(s + len, at + 16);
    const phase = (from - s) % REPEAT_PATTERN.length;
    out.push([from - at, to - from, m, REPEAT_PATTERN.slice(phase) + REPEAT_PATTERN.slice(0, phase)]);
  }
  return out;
}

/** The sections: their names, how many bars, and what plays. */
export type TranceSectionKind = 'drop' | 'main' | 'breakdown' | 'build' | 'drop2' | 'peak';
export const TRANCE_SECTIONS: readonly { kind: TranceSectionKind; name: string; bars: number }[] = [
  { kind: 'drop', name: 'Drop (the starfield begins)', bars: 16 },
  { kind: 'main', name: 'Main', bars: 16 },
  { kind: 'breakdown', name: 'Breakdown', bars: 16 },
  { kind: 'build', name: 'Build', bars: 8 },
  { kind: 'drop2', name: 'Drop again', bars: 16 },
  { kind: 'peak', name: 'Peak (the hook doubled an octave down)', bars: 16 },
];
/** after the last section, back to this one (the breakdown) */
export const TRANCE_LOOP_FROM = 2;

/**
 * A section's length in bars when the theme is `len` bars long: the hooks' sixteen as written; a piece's sections its
 * theme's length, the build eight whatever the theme.
 */
function sectionBars(k: number, len: number): number {
  return len === 16 || TRANCE_SECTIONS[k].kind === 'build' ? TRANCE_SECTIONS[k].bars : len;
}

/** Where bar `i` of the trance falls (a theme of `len` bars): its section's index, and the bar within it. */
export function tranceSection(i: number, len = 16): { index: number; bar: number } {
  let n = Math.max(0, Math.floor(i));
  for (let k = 0; k < TRANCE_SECTIONS.length; k++) {
    if (n < sectionBars(k, len)) return { index: k, bar: n };
    n -= sectionBars(k, len);
  }
  let loop = 0;
  for (let k = TRANCE_LOOP_FROM; k < TRANCE_SECTIONS.length; k++) loop += sectionBars(k, len);
  return tranceSection(tranceSectionStart(TRANCE_LOOP_FROM, len) + (n % loop), len);
}

/** The first bar of section `index` (for the player's jumps), a theme of `len` bars. */
export function tranceSectionStart(index: number, len = 16): number {
  let at = 0;
  for (let k = 0; k < Math.max(0, index) && k < TRANCE_SECTIONS.length; k++) at += sectionBars(k, len);
  return at;
}

/**
 * How slowly a piece plays: 1, a crotchet of it to two of our beats, as the pieces are written above; 2, to four, a bar
 * of ours (Ed, 2026-12-16: "I think in general these should be in half-time when at starfield speed"; he chose slower
 * melodies with a switch to compare), the default. MusicSettings.pieceSlow.
 */
export const PIECE_SLOW_DEFAULT = 2;
const slowed = new Map<TrancePiece, Map<number, TrancePiece>>();
/** The piece `k` times as slow: its theme `k` times as long, each chord and note `k` times as long. */
export function pieceAt(piece: TrancePiece, k: number): TrancePiece {
  if (k <= 1) return piece;
  let byK = slowed.get(piece);
  if (!byK) slowed.set(piece, (byK = new Map()));
  let out = byK.get(k);
  if (!out) {
    out = {
      ...piece,
      bars: piece.bars * k,
      chords: piece.chords.flatMap((c) => Array.from({ length: k }, () => c)),
      melody: piece.melody.map(([s, l, m]) => [s * k, l * k, m] as const),
    };
    byK.set(k, out);
  }
  return out;
}

/** The theme's length for tune `tune` (0 to 2 the hooks, sixteen bars; past them the pieces, their own), `slow` as above. */
export function tranceTuneBars(tune: number, slow = PIECE_SLOW_DEFAULT): number {
  const piece = tranceTunePiece(tune, slow);
  return piece ? piece.bars : 16;
}

/** The piece tune `tune` plays (`slow` times as slow as written), or null for a hook. */
export function tranceTunePiece(tune: number, slow = PIECE_SLOW_DEFAULT): TrancePiece | null {
  if (tune < TRANCE_HOOKS.length) return null;
  return pieceAt(TRANCE_PIECES[Math.min(TRANCE_PIECES.length - 1, tune - TRANCE_HOOKS.length)], slow);
}

/** The chord under bar `i`: two bars each, from the start of each section. */
export function tranceChord(i: number): TranceChord {
  const { bar } = tranceSection(i);
  return TRANCE_PROGRESSION[Math.floor(bar / 2) % TRANCE_PROGRESSION.length];
}

/**
 * The hook's notes in bar `i`: [sixteenth in the bar, length, MIDI, held]. Fast (`slow` false): the motif as written, the
 * lead's gate making it drive. Slow: the motif's notes spread across its two bars, held (a breakdown's strings).
 */
export function hookNotes(hook: TranceHook, i: number, slow: boolean): [number, number, number, boolean][] {
  const { bar } = tranceSection(i);
  const chordIndex = Math.floor(bar / 2) % TRANCE_PROGRESSION.length;
  const half = bar % 2;
  const m = hook.motifs[chordIndex];
  if (slow) {
    // (each of the motif's notes held across its share of the two bars, a little gap before the next)
    const share = 32 / m.length;
    return m
      .map((n, k) => [Math.round(k * share), Math.max(4, Math.round(share) - 2), n[2], true] as [number, number, number, boolean])
      .filter(([st]) => Math.floor(st / 16) === half)
      .map(([st, l, n, h]) => [st % 16, l, n, h]);
  }
  return m.filter((n) => Math.floor(n[0] / 16) === half).map((n) => [n[0] % 16, n[1], n[2], false]);
}

/** The riff: the chord's notes in sixteenths, rolling (root, fifth, third, octave), its last beat turning back. */
const RIFF = [0, 2, 1, 3, 0, 2, 1, 3, 0, 2, 1, 3, 1, 3, 2, 0];
/** The bass: the root in the gaps between the kicks (a rolling trance bass), an octave jump on the last. */
const BASS = [0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 2];

export interface TranceKit {
  ctx: BaseAudioContext;
  out: AudioNode;
  reverb: AudioNode;
  delay: AudioNode;
  noise: AudioBuffer;
  mix: () => MusicMix;
  made: (n: number) => void;
}

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export class TranceGear {
  /** the bed the pads, bass and riff go through, pumped by the kick */
  private pump: GainNode;
  private drums: GainNode;

  constructor(private k: TranceKit, private lead: StarLead) {
    this.pump = k.ctx.createGain();
    this.pump.connect(k.out);
    this.drums = k.ctx.createGain();
    this.drums.gain.value = 0.9;
    this.drums.connect(k.out);
  }

  /**
   * Bar `i` of the trance (0 the drop where the starfield begins). `hook` which candidate (TRANCE_HOOKS); `sound` the
   * lead's take. Returns the section it played, for the player.
   */
  bar(p: BarPlan, i: number, hook: number, sound: StarLeadSound, slow = PIECE_SLOW_DEFAULT, custom: TranceHook | null = null): TranceSectionKind {
    // (past the hooks, the pieces: TRANCE_HOOKS.length on, each with its theme's length and a chord each half bar)
    // (`custom`, the melody lab's tune, in the hook's place: its notes as they are in every section, each struck once)
    const piece = custom ? null : tranceTunePiece(hook, slow);
    const len = piece ? piece.bars : 16;
    const { index, bar } = tranceSection(i, len);
    const kind = TRANCE_SECTIONS[index].kind;
    const at = bar % len;
    const chord = piece ? piece.chords[at * 2] : tranceChord(i);
    const second = piece ? piece.chords[at * 2 + 1] : chord;
    /** how far through its section this bar is, 0 to 1 */
    const through = bar / len;
    const m = this.k.mix();
    const full = kind === 'drop' || kind === 'main' || kind === 'drop2' || kind === 'peak';
    const t0 = p.beats[0];
    const h = custom ?? TRANCE_HOOKS[Math.max(0, Math.min(TRANCE_HOOKS.length - 1, hook))];

    // the pump: the bed ducks on every kick (none in a breakdown)
    const kicks = full || (kind === 'build' && bar < 7);
    for (let b = 0; b < 4; b++) {
      const t = p.beats[b];
      this.pump.gain.setValueAtTime(kicks ? 0.35 : 1, t);
      this.pump.gain.setTargetAtTime(1, t + 0.02, kicks ? 0.07 : 0.01);
    }

    if (full || kind === 'build') this.beat(p, kind, bar, m);
    if (full) this.bass(p, chord, second, m);
    // the riff: driving in the drops and main parts; in the build its filter opening; creeping in late in a breakdown
    if (full || kind === 'build' || (kind === 'breakdown' && through >= 0.5)) {
      const open = kind === 'build' ? 0.25 + 0.75 * ((bar + 1) / 8) : kind === 'breakdown' ? 0.12 + 0.2 * (through - 0.5) : 1;
      this.riff(p, chord, second, m, open);
    }
    // the pads: every chord, their filter opening through a breakdown (a piece's each bar, or each half bar where its
    // chord changes there)
    const padOpen = kind === 'breakdown' ? 0.15 + 0.85 * through : kind === 'build' ? 1 : 0.7;
    // (a breakdown quieter going in: the music's compressor, at -10 dB, would press it up to the drop's level)
    const swell = kind === 'breakdown' ? 0.55 : 1;
    if (!piece) {
      if (bar % 2 === 0) this.pads(p, chord, m, padOpen, swell, 0, 2);
    } else if (second.name === chord.name) this.pads(p, chord, m, padOpen, swell, 0, 1);
    else {
      this.pads(p, chord, m, padOpen, swell, 0, 0.5);
      this.pads(p, second, m, padOpen, swell, 8, 0.5);
    }
    // the lead: a piece's melody the same in every section, its filter and level following the section's
    if (piece) {
      const notes = pieceNotes(piece, i);
      if (kind === 'breakdown') this.lead.play(p, notes, sound, 0.35 + 0.65 * through, 0.35 + 0.2 * through);
      else if (kind === 'build') this.lead.play(p, notes, sound, 0.2 + 0.8 * ((bar + 1) / 8), 0.35 + 0.55 * (bar / 8));
      else {
        this.lead.play(p, notes, sound, 1, 1);
        if (kind === 'peak') this.lead.play(p, notes.map(([s, l, n, how]) => [s, l, n - 12, how]), sound, 1, 0.45);
      }
    } else if (custom) {
      const notes = hookNotes(h, i, false).map(([s, l, n]) => [s, l, n, true] as [number, number, number, boolean]);
      if (kind === 'breakdown') this.lead.play(p, notes, sound, 0.7, 0.6);
      else if (kind === 'build') this.lead.play(p, notes, sound, 0.2 + 0.8 * ((bar + 1) / 8), 0.35 + 0.55 * (bar / 8));
      else this.lead.play(p, notes, sound, 1, 1);
    } else if (kind === 'breakdown') this.lead.play(p, hookNotes(h, i, true), sound, 0.35 + 0.65 * (bar / 16), 0.35 + 0.2 * (bar / 16));
    else if (kind === 'build') this.lead.play(p, hookNotes(h, i, false), sound, 0.2 + 0.8 * ((bar + 1) / 8), 0.35 + 0.55 * (bar / 8));
    else {
      this.lead.play(p, hookNotes(h, i, false), sound, 1, 1);
      // the peak: the hook doubled an octave down as well, softer, under it (not up: Ed's range tops out at E5)
      if (kind === 'peak' || (kind === 'main' && bar >= 8)) {
        this.lead.play(p, hookNotes(h, i, false).map(([s, l, n, held]) => [s, l, n - 12, held]), sound, 1, 0.45);
      }
    }
    // the drops: a crash and a boom on their first downbeat
    if ((kind === 'drop' || kind === 'drop2') && bar === 0) this.lead.impact(t0);
    // the build: a riser over its eight bars, laid a bar at a time (a bar drawn ahead keeps only a little past its end)
    if (kind === 'build') this.riser(p, bar, 8);
    return kind;
  }

  /** Four on the floor: Ed's kick, rest, hat, hat; an open hat on the offbeat and a clap on 2 and 4 from the main part on; a snare roll speeding up through a build, its last bar silent after the downbeat. */
  private beat(p: BarPlan, kind: TranceSectionKind, bar: number, m: MusicMix): void {
    const d = m.drums;
    if (d <= 0) return;
    if (kind === 'build') {
      if (bar < 7) for (let b = 0; b < 4; b++) this.kick(p.beats[b], 0.9 * d);
      // the roll: quarters, eighths, sixteenths, then thirty-seconds, rising
      const per = bar < 2 ? 4 : bar < 4 ? 2 : bar < 6 ? 1 : 0.5;
      if (bar < 7) {
        for (let s = 0; s < 16; s += per) this.snare(stepTime(p, s), (0.25 + 0.5 * (bar / 7)) * d, 1 + bar * 0.06);
      } else this.snare(p.beats[0], 0.8 * d, 1.5);
      return;
    }
    for (let b = 0; b < 4; b++) {
      const t = p.beats[b];
      this.kick(t, d);
      this.hat(stepTime(p, b * 4 + 2), 0.5 * d, kind !== 'drop');
      this.hat(stepTime(p, b * 4 + 3), 0.35 * d, false);
      if (kind !== 'drop' && b % 2 === 1) this.snare(t, 0.55 * d, 1);
    }
  }

  private kick(t: number, level: number): void {
    const ctx = this.k.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.08);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.9 * level, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    osc.connect(g);
    g.connect(this.drums);
    osc.start(t);
    osc.stop(t + 0.32);
    this.k.made(1);
  }

  private hat(t: number, level: number, open: boolean): void {
    const ctx = this.k.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.k.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = open ? 6500 : 8500;
    const g = ctx.createGain();
    const len = open ? 0.16 : 0.03;
    g.gain.setValueAtTime(0.22 * level, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    src.connect(f);
    f.connect(g);
    g.connect(this.drums);
    src.start(t, (t * 7.3) % 0.8);
    src.stop(t + len + 0.01);
    this.k.made(1);
  }

  /** A snare or clap: band-passed noise and a short tone; `pitch` lifts it (a roll rises). */
  private snare(t: number, level: number, pitch: number): void {
    const ctx = this.k.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.k.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1800 * pitch;
    f.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.4 * level, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    src.connect(f);
    f.connect(g);
    g.connect(this.drums);
    g.connect(this.k.reverb);
    src.start(t, (t * 3.1) % 0.7);
    src.stop(t + 0.16);
    this.k.made(1);
  }

  /** The rolling bass: one voice through the bar, its level and note set on every sixteenth between the kicks. */
  private bass(p: BarPlan, chord: TranceChord, second: TranceChord, m: MusicMix): void {
    if (m.bass <= 0) return;
    const ctx = this.k.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 420;
    f.Q.value = 3;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, p.beats[0]);
    BASS.forEach((on, s) => {
      const t = stepTime(p, s);
      const span = stepTime(p, s + 1) - t;
      if (!on) {
        g.gain.setValueAtTime(0, t);
        return;
      }
      osc.frequency.setValueAtTime(hz((s < 8 ? chord : second).bass + (on === 2 ? 12 : 0)), t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.45 * m.bass, t + 0.004);
      g.gain.linearRampToValueAtTime(0.0001, t + span * 0.85);
    });
    osc.connect(f);
    f.connect(g);
    g.connect(this.pump);
    osc.start(p.beats[0]);
    osc.stop(p.end + 0.02);
    this.k.made(1);
  }

  /** The riff: the chord's notes in sixteenths, a plucky saw, `open` how far its filter is open. */
  private riff(p: BarPlan, chord: TranceChord, second: TranceChord, m: MusicMix, open: number): void {
    if (m.chords <= 0) return;
    const ctx = this.k.ctx;
    // (a chord's root, two more of its notes and the octave; a chord of two notes uses its fifth twice)
    const notesOf = (c: TranceChord) => [c.root + 12, c.root + 12 + c.tones[1], c.root + 12 + (c.tones[2] ?? c.tones[1]), c.root + 24];
    const halves = [notesOf(chord), notesOf(second)];
    const oscs = [-6, 6].map((detune) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.detune.value = detune;
      return o;
    });
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 4;
    const g = ctx.createGain();
    const top = 500 + 5500 * Math.max(0, Math.min(1, open));
    RIFF.forEach((k, s) => {
      const t = stepTime(p, s);
      const span = stepTime(p, s + 1) - t;
      for (const o of oscs) o.frequency.setValueAtTime(hz(halves[s < 8 ? 0 : 1][k]), t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.11 * m.chords, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.002, t + span * 0.9);
      f.frequency.setValueAtTime(top, t);
      f.frequency.exponentialRampToValueAtTime(Math.max(200, top * 0.25), t + span * 0.8);
    });
    for (const o of oscs) {
      o.connect(f);
      o.start(p.beats[0]);
      o.stop(p.end + 0.02);
    }
    f.connect(g);
    g.connect(this.pump);
    const send = ctx.createGain();
    send.gain.value = 0.25;
    g.connect(send);
    send.connect(this.k.delay);
    this.k.made(2);
  }

  /** The pads: the chord as a supersaw (two saws a note, spread), from sixteenth `from`, for `bars` bars (a hook's two, a piece's one or a half), `open` its filter, `swell` a breakdown's. */
  private pads(p: BarPlan, chord: TranceChord, m: MusicMix, open: number, swell: number, from: number, bars: number): void {
    if (m.chords <= 0) return;
    const ctx = this.k.ctx;
    const t = stepTime(p, from);
    const len = (p.end - p.beats[0]) * bars;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(400 + 5000 * open, t);
    f.frequency.linearRampToValueAtTime(400 + 5000 * Math.min(1, open + 0.06), t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.05 * swell * m.chords, t + 0.08);
    g.gain.setValueAtTime(0.05 * swell * m.chords, t + len - 0.15);
    g.gain.linearRampToValueAtTime(0.0001, t + len + 0.1);
    for (const tone of chord.tones) {
      for (const detune of [-12, 12]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = hz(chord.root + tone);
        o.detune.value = detune;
        o.connect(f);
        o.start(t);
        o.stop(t + len + 0.15);
      }
    }
    f.connect(g);
    g.connect(this.pump);
    const send = ctx.createGain();
    send.gain.value = 0.35;
    g.connect(send);
    send.connect(this.k.reverb);
    this.k.made(chord.tones.length * 2);
  }

  /** A riser: noise sweeping up through a band-pass over `bars` bars, louder as it goes; this bar's slice of it (`bar`). */
  private riser(p: BarPlan, bar: number, bars: number): void {
    const ctx = this.k.ctx;
    const fx = this.k.mix().fx;
    if (fx <= 0) return;
    const t = p.beats[0];
    const len = p.end - t;
    const at = (k: number) => Math.min(1, k / bars);
    const freq = (k: number) => 300 * Math.pow(30, at(k));
    const level = (k: number) => 0.003 + 0.22 * fx * Math.pow(at(k), 2);
    const src = ctx.createBufferSource();
    src.buffer = this.k.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(freq(bar), t);
    f.frequency.exponentialRampToValueAtTime(freq(bar + 1), t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(level(bar), t);
    g.gain.linearRampToValueAtTime(level(bar + 1), t + len);
    // (its last bar cut a beat before the drop: a moment of silence)
    if (bar === bars - 1) g.gain.linearRampToValueAtTime(0.0001, t + len * 0.8);
    src.connect(f);
    f.connect(g);
    g.connect(this.k.out);
    src.start(t, (bar * 0.13) % 0.8);
    src.stop(t + len + 0.01);
    this.k.made(1);
  }
}
