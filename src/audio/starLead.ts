/**
 * The starfield lead (Ed, 2026-12-12: "I'd also like to make a change to the music to mark the transition. I'm thinking we
 * add a lead synth, something like the lead synth in Tiësto's 'Adagio for Strings'"): a big uplifting trance lead over
 * hyperspace's music from the moment the number passes `tuning.starfieldAt` (the mountains phase giving way to the
 * starfield phase), until it falls back below it or hyperspace ends.
 *
 * Ed, on the first three clips (2026-12-12): "The gate melody is closest, but it needs more space. None of the
 * instruments are lead-synth-y enough; they need to be much harsher." So: the gate only, a sparser melody, and a classic
 * hard trance lead. The style only, not that record: a stack of detuned saws spread across the stereo field (more of
 * them, wider, the harsher the take), a square layer and a sync-like buzz for bite, through a resonant low-pass that
 * snaps open on every gate pulse, then one drive, a presence boost and a mud cut shared by the bar's notes, with the
 * dotted-eighth echo and some reverb. The melody is our own, written here for the soundtrack's chords
 * (src/audio/hyper.ts chordFor): a few long notes to each chord, chord tones on the downbeats, rests between phrases.
 *
 * Its entry: the first downbeat after the number crosses, with a crash and a sub boom (the bar's riser before it was cut:
 * Ed, 2026-12-12, "cut the transition intro sound"). Its exit: one bar with the filter
 * closing and the level falling away.
 *
 * Three takes to choose from (MusicSettings.starLead, ?starlead=): 'bright', 'harsh' and 'raw', from least to most
 * aggressive. One stack of oscillators a melody note: the gate is an envelope on it, not new notes.
 */
import { musicVar, traceNote } from './musicVar';
import { type Chord, hz, MODE_PITCHES, MODE_SECTIONS, type Mode, modeScale } from './harmony';
import type { Hook } from './music';
import { type BarPlan, type MusicMix, type StarLeadSound, stepTime } from './tempo';

export { STAR_LEADS, type StarLeadSound } from './tempo';
export const STAR_LEAD_NOTES: Record<StarLeadSound, string> = {
  bright: 'Seven detuned saws, a resonant filter that snaps open, a little drive',
  harsh: "Ed's take from the lead lab: four saws ±40 cents, the filter almost always open, a hard drive, lots of echo, an octave down",
  raw: 'Thirteen saws, a loud square and sync buzz, a screaming resonance, a hard lopsided drive, notes scooped up',
  off: 'No lead at the starfield',
};


/** How each take is made (every number a slider in the lead lab, src/leadLab.ts). */
export interface StarTake {
  /** saws at the note, and how far the outermost are detuned, cents (spread evenly, left to right) */
  voices: number;
  spread: number;
  /** the pair of saws an octave up, the square layer and the sync-like buzz: their levels (0 for none) */
  octave: number;
  square: number;
  sync: number;
  /** the filter's ceiling once open (Hz), its resonance, and how far it closes between gate pulses (share of the ceiling) */
  ceiling: number;
  q: number;
  snap: number;
  /** the drive (tanh gain), and its lean (a bias inside the tanh: even harmonics, a growl) */
  drive: number;
  lean: number;
  /** the presence boost at 3 kHz (dB), the mud cut and the top's tame (Hz) */
  presence: number;
  cut: number;
  tame: number;
  /** cents each note starts flat, bending up over 40 ms (0 for none) */
  scoop: number;
  /** the level into the drive (before the mix's lead level), and after it (a hard drive's output is near full scale) */
  level: number;
  post: number;
  /** the sends to the dotted-eighth echo and the reverb */
  echo: number;
  verb: number;
  /** the lowest and highest notes the melody may use (MIDI): it moves by octaves to fit as much of itself between them as
   * it can, and a note still outside folds in by an octave (fitNotes; Ed, 2026-12-12: "Can I set max and min notes
   * instead of octaves?") */
  low: number;
  high: number;
  /** which melody (STAR_MELODY_NAMES; 0 the current one) */
  melody: number;
  /**
   * The reprise of the city's melody (the reprise lab, Ed, 2026-12-13: "I'd like to explore reprising the city melody in
   * starfield, but minor and sped up, and in the lead synth sound"; 0 in play until he picks): on (1) or off; which hook
   * (0 the latest the city played, 1 a fresh one from the same generator); its colour (REPRISE_COLOURS); how it fits the
   * lead's phrases, all repeat and climb, then resolve (how the hook repeats in a phrase, REPRISE_REPEATS; how it climbs
   * through the set, REPRISE_CLIMBS; how the set's fourth phrase resolves, REPRISE_RESOLVES); where it plays (REPRISE_PLACES).
   */
  reprise: number;
  repriseFrom: number;
  repriseColour: number;
  repriseRepeat: number;
  repriseClimb: number;
  repriseResolve: number;
  repriseShape: number;
  repriseSpace: number;
  reprisePlace: number;
}

/** Each slider's [least, most, step] and its name, for the lead lab. */
export const STAR_TAKE_RANGES: Record<keyof StarTake, [number, number, number, string]> = {
  voices: [1, 15, 1, 'Saws'],
  spread: [0, 80, 1, 'Detune spread (cents)'],
  octave: [0, 1, 0.01, 'Octave-up saws'],
  square: [0, 1, 0.01, 'Square layer'],
  sync: [0, 1, 0.01, 'Sync buzz'],
  ceiling: [1000, 18000, 100, 'Filter open (Hz)'],
  q: [0.5, 15, 0.1, 'Resonance'],
  snap: [0.05, 1, 0.01, 'Filter between pulses (share)'],
  drive: [1, 25, 0.1, 'Drive'],
  lean: [0, 1, 0.01, 'Drive lean (growl)'],
  presence: [-6, 14, 0.5, 'Presence 3 kHz (dB)'],
  cut: [40, 800, 10, 'Low cut (Hz)'],
  tame: [3000, 18000, 100, 'High tame (Hz)'],
  scoop: [0, 200, 1, 'Scoop into notes (cents)'],
  level: [0.005, 0.3, 0.005, 'Level into drive'],
  post: [0.05, 1.5, 0.01, 'Level after drive'],
  echo: [0, 1.2, 0.01, 'Echo send'],
  verb: [0, 1.5, 0.01, 'Reverb send'],
  low: [33, 84, 1, 'Lowest note'],
  high: [45, 96, 1, 'Highest note'],
  melody: [0, 5, 1, 'Melody'],
  reprise: [0, 1, 1, 'Reprise'],
  repriseFrom: [0, 1, 1, 'Which hook'],
  repriseColour: [0, 4, 1, 'Colour'],
  repriseRepeat: [0, 8, 1, 'How it repeats'],
  repriseClimb: [0, 2, 1, 'How it climbs'],
  repriseResolve: [0, 4, 1, 'How it resolves'],
  repriseShape: [0, 8, 1, 'Its shape'],
  repriseSpace: [0, 4, 1, 'How much space'],
  reprisePlace: [0, 3, 1, 'Where'],
};

/** The takes (the lead lab changes them in place, to hear a change from the next bar). */
export const STAR_TAKES: Record<Exclude<StarLeadSound, 'off'>, StarTake> = {
  bright: {
    voices: 7, spread: 22, octave: 0.35, square: 0, sync: 0, ceiling: 9000, q: 2.5, snap: 0.3, drive: 1.6, lean: 0, presence: 4,
    cut: 220, tame: 11000, scoop: 0, level: 0.095, post: 1, echo: 0.5, verb: 0.45, low: 69, high: 88, melody: 0,
    reprise: 0, repriseFrom: 0, repriseColour: 1, repriseRepeat: 0, repriseClimb: 0, repriseResolve: 0, repriseShape: 0, repriseSpace: 0, reprisePlace: 0,
  },
  // Ed's own, from the lead lab (2026-12-12), started from the first harsh take; then "The lead melody goes too high, and
  // the volume is a bit high": the melody an octave down and the level after the drive 0.4 → 0.32 (about 2 dB). Then "C:
  // rising" (melody 2), between A3 and E5; then generated (melody 5), sets of four rising phrases.
  harsh: {
    voices: 4, spread: 40, octave: 0.1, square: 0, sync: 0, ceiling: 16000, q: 1.5, snap: 0.84, drive: 13, lean: 0.1,
    presence: 6, cut: 400, tame: 13500, scoop: 0, level: 0.14, post: 0.32, echo: 1.2, verb: 0.2, low: 57, high: 76, melody: 5,
    reprise: 0, repriseFrom: 0, repriseColour: 1, repriseRepeat: 0, repriseClimb: 0, repriseResolve: 0, repriseShape: 0, repriseSpace: 0, reprisePlace: 0,
  },
  // (Ed, 2026-12-12: "Raw is not raw enough"; then, of this: "raw is bad in the wrong direction")
  raw: {
    voices: 13, spread: 55, octave: 0.35, square: 0.65, sync: 0.8, ceiling: 18000, q: 10, snap: 0.3, drive: 18, lean: 0.4,
    presence: 10, cut: 320, tame: 15000, scoop: 70, level: 0.05, post: 0.62, echo: 0.5, verb: 0.45, low: 69, high: 88, melody: 0,
    reprise: 0, repriseFrom: 0, repriseColour: 1, repriseRepeat: 0, repriseClimb: 0, repriseResolve: 0, repriseShape: 0, repriseSpace: 0, reprisePlace: 0,
  },
};
type Take = StarTake;
const TAKES = STAR_TAKES;

/** A take's saw detunes, cents, left to right: evenly spread, a little uneven so they never beat in step. */
export function sawDetunes(t: StarTake): number[] {
  const n = Math.max(1, Math.round(t.voices));
  if (n === 1) return [0];
  const wobble = [0, 0.09, -0.07, 0.05, -0.04, 0.08, -0.06, 0.03, -0.09, 0.06, -0.05, 0.07, -0.03, 0.04, -0.08];
  return Array.from({ length: n }, (_, i) => {
    const u = (2 * i) / (n - 1) - 1;
    return Math.round(t.spread * u * (1 + (Math.abs(u) < 1 ? wobble[i % wobble.length] : 0)));
  });
}

export interface StarKit {
  ctx: BaseAudioContext;
  /**
   * hyperspace's own bus, not the pumped one: the lead holds its level through the kicks (Ed, 2026-12-12: "It feels like
   * the lead changes in volume": on the pumped bus Liquid's broken kicks pulled it down by up to 8 dB at uneven moments)
   */
  out: AudioNode;
  /** the same bus, for the impact */
  fx: AudioNode;
  delay: AudioNode;
  reverb: AudioNode;
  noise: AudioBuffer;
  mix: () => MusicMix;
  made: (n: number) => void;
}

/** A note of the melody: [sixteenth in its four-bar phrase (0 to 63), length in sixteenths, step of the scale from A4]. */
type Note = [number, number, number];

/**
 * The melody, four bars to each chord of hyperspace's sections: [section][chord in the section, 0 to 3][first or second
 * time through]. Scale steps from A4: 0 A4, 2 C5, 4 E5, 7 A5, 9 C6. Room to breathe (Ed: "it needs more space"): no
 * more than four notes to a chord, held, the last bar of each chord a rest, and the last chord of each four a rest of two.
 */
const PHRASES: Note[][][][] = [
  // Section A: Am, F, Dm, Em
  [
    [[[0, 14, 4], [16, 6, 7], [24, 8, 6], [32, 16, 4]], [[0, 14, 7], [16, 6, 9], [24, 8, 8], [32, 16, 7]]],
    [[[0, 14, 5], [16, 16, 9], [40, 8, 7]], [[0, 14, 9], [16, 16, 7], [40, 8, 5]]],
    [[[0, 14, 3], [16, 6, 5], [24, 8, 7], [32, 16, 5]], [[0, 14, 10], [16, 6, 9], [24, 8, 7], [32, 16, 5]]],
    [[[0, 16, 4], [16, 8, 8], [24, 8, 6]], [[0, 16, 8], [16, 8, 6], [24, 8, 4]]],
  ],
  // Section B: F, G, Am, Em
  [
    [[[0, 14, 7], [16, 8, 5], [24, 8, 2], [32, 16, 5]], [[0, 14, 9], [16, 8, 7], [24, 8, 5], [32, 16, 7]]],
    [[[0, 14, 8], [16, 16, 6]], [[0, 14, 10], [16, 16, 8]]],
    [[[0, 16, 9], [16, 8, 7], [24, 8, 8], [32, 16, 4]], [[0, 16, 11], [16, 8, 9], [24, 8, 10], [32, 16, 7]]],
    [[[0, 16, 6], [16, 16, 8]], [[0, 16, 8], [16, 16, 4]]],
  ],
];

/**
 * Other melodies on the same rhythm (Ed, 2026-12-12: "can you come up with a few alternative melody patterns for me to try?
 * The current structure and rhythm and scales are good, just looking for different sequences of notes"): each phrase's
 * notes, as scale steps from A4, in PHRASES' order, its starts and lengths kept; long notes on a chord's downbeats on its
 * tones. [section][chord][pass] as PHRASES. Melody 0 is PHRASES itself.
 */
export const STAR_MELODY_NAMES = ['Current', 'Falling', 'Rising', 'Hover', 'Leaps', 'Generated'];
/** The generated melody's number (generatedPhrase). */
export const GENERATED = 5;
const MELODIES: number[][][][][] = [
  // 1 Falling: each phrase starts high and steps down.
  [
    [[[9, 7, 6, 4], [11, 9, 8, 7]], [[9, 7, 5], [7, 5, 2]], [[10, 9, 7, 5], [7, 6, 5, 3]], [[8, 6, 4], [11, 8, 6]]],
    [[[9, 7, 6, 5], [7, 5, 4, 2]], [[10, 8], [8, 6]], [[11, 9, 8, 7], [9, 7, 6, 4]], [[8, 6], [6, 4]]],
  ],
  // 2 Rising: each phrase climbs, an answer reaching up.
  [
    [[[0, 2, 3, 4], [4, 5, 6, 7]], [[5, 7, 9], [7, 9, 10]], [[3, 4, 5, 7], [5, 6, 7, 10]], [[4, 6, 8], [6, 8, 11]]],
    [[[5, 7, 8, 9], [7, 9, 10, 9]], [[6, 8], [8, 10]], [[4, 7, 8, 9], [7, 9, 10, 11]], [[4, 8], [8, 11]]],
  ],
  // 3 Hover: around one held note (mostly A5), small turns away and back.
  [
    [[[7, 7, 6, 7], [7, 9, 7, 4]], [[7, 7, 5], [9, 7, 5]], [[7, 7, 6, 5], [7, 5, 3, 5]], [[6, 6, 4], [8, 6, 4]]],
    [[[7, 7, 5, 7], [9, 7, 5, 7]], [[6, 6], [8, 6]], [[7, 7, 6, 4], [9, 7, 8, 7]], [[6, 4], [8, 4]]],
  ],
  // 4 Leaps: octaves and wide jumps, anthemic.
  [
    [[[0, 7, 4, 9], [4, 11, 9, 7]], [[0, 7, 2], [2, 9, 5]], [[3, 10, 7, 5], [0, 7, 10, 3]], [[1, 8, 6], [4, 11, 8]]],
    [[[2, 9, 7, 5], [0, 7, 9, 5]], [[1, 8], [3, 10]], [[0, 7, 9, 11], [4, 11, 9, 7]], [[1, 8], [4, 11]]],
  ],
];

/** A phrase of melody `m` (0 the current one): PHRASES' starts and lengths with that melody's notes. */
export function starPhrase(m: number, section: number, slot: number, pass: number): Note[] {
  const base = PHRASES[section][slot][pass];
  const alt = m > 0 ? MELODIES[m - 1]?.[section]?.[slot]?.[pass] : undefined;
  return alt ? base.map(([s, l], i) => [s, l, alt[i] ?? base[i][2]] as Note) : base;
}

/**
 * The generated melody (Ed, 2026-12-12: "same rhythm and gate, generated ... four phrases, each phrase rising, and the
 * starting note of each higher than the starting note of the previous one"), made afresh for every set of four phrases
 * (one pass of a section's four chords, 16 bars) from a seed and the set's number, so a bar drawn again gets the same
 * notes. Then (Ed: "All phrases should have four notes. Phrases are grouped in four, with their first notes rising
 * sequentially. The first three phrases are rising, and the last phrase hovers. Then the starting note drops down."):
 * every phrase four notes on GEN_RHYTHM; each phrase's first note higher than the last phrase's first; the first three
 * rising note by note, each ending higher than the last ended; the fourth hovering (its first note, a step away and back)
 * and resolving onto its chord's root; a long note on a chord's downbeat one of the chord's notes. Scale steps from A4, 0 to 11, as written.
 */
/** The generated melody's rhythm, every phrase: [sixteenth in the phrase, length]; the chord's last bar a rest. */
export const GEN_RHYTHM: [number, number][] = [[0, 14], [16, 6], [24, 8], [32, 16]];
export function generatedPhrase(seed: number, set: number, section: number, slot: number, pass: number, mode: Mode): Note[] {
  let x = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(set + 1, 0x85ebca77)) >>> 0;
  const rnd = () => {
    x = (x + 0x6d2b79f5) >>> 0;
    let t = Math.imul(x ^ (x >>> 15), x | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pcs = MODE_PITCHES[mode];
  const chords = [0, 1, 2, 3].map((k) => MODE_SECTIONS[mode][section].chords[k * 2]);
  const isTone = (k: number, deg: number) => chords[k].tones.some((t) => (chords[k].root + t) % 12 === pcs[((deg % 7) + 7) % 7]);
  const tonesIn = (k: number, lo: number, hi: number) => {
    const out: number[] = [];
    for (let d = lo; d <= hi; d++) if (isTone(k, d)) out.push(d);
    return out;
  };
  const pick = <T,>(list: T[]) => list[Math.floor(rnd() * list.length)];
  // The four starts, each higher than the last: low for the first, room left above the last to rise, and each chosen so
  // the next chord still has a note to start on within reach.
  const starts: number[] = [];
  const reach = (k: number, from: number) => Math.min(from + 3, k + 3);
  for (let k = 0; k < 4; k++) {
    const lo = k === 0 ? 0 : starts[k - 1] + 1;
    const all = tonesIn(k, lo, Math.max(lo, k === 0 ? 2 : reach(k, starts[k - 1])));
    const ok = all.filter((d) => k === 3 || tonesIn(k + 1, d + 1, reach(k + 1, d)).length > 0);
    starts.push(pick(ok.length ? ok : all) ?? tonesIn(k, lo, lo + 3)[0] ?? lo);
  }
  // Each phrase climbs in steps of one or two scale notes, never more (Ed, 2026-12-12: "the rising phrases have jumps that
  // are too large"). The first three: from its start to a last note on the chord, three to six steps up and higher than
  // the last one ended (Ed: "the last note of each rising phrase should be higher than the last note of the previous"),
  // the climb spread over the three steps. Made in turn, so each knows where the last ended.
  const rhythm = GEN_RHYTHM;
  void pass;
  // (?musicvar=starfit, question 706: a note a semitone over a note of its chord, a minor ninth, is the melody's only
  // clash: C over Em, F over Am. Of the ways to place the climb's 2s, the one holding such notes the shortest, the random
  // one on a tie: the same start, end, steps and rhythm, and the same random numbers drawn)
  const fit = musicVar('starfit');
  const harsh = (k: number, deg: number) => chords[k].tones.some((t) => ((pcs[((deg % 7) + 7) % 7] - (chords[k].root + t)) % 12 + 12) % 12 === 1);
  const clashLength = (k: number, degs: number[]) => degs.reduce((a, d, i) => a + (i > 0 && i < 3 && harsh(k, d) ? rhythm[i][1] : 0), 0);
  const place = (from: number, total: number, order: number[]) => {
    const twos = Math.max(0, Math.min(3, total - 3));
    const steps = [1, 1, 1];
    for (let i = 0; i < twos; i++) steps[order[i]] = 2;
    const out = [from];
    for (const st of steps) out.push(out[out.length - 1] + st);
    return out;
  };
  /** the climb's notes with its 2s placed to hold a clashing note shortest, from `first` on a tie */
  const fitted = (k: number, from: number, total: number, first: number[]) => {
    let best = place(from, total, first);
    for (const o of [[0, 1, 2], [1, 0, 2], [2, 0, 1], [0, 2, 1], [1, 2, 0], [2, 1, 0]]) {
      const c = place(from, total, o);
      if (clashLength(k, c) < clashLength(k, best)) best = c;
    }
    return best;
  };
  const climb = (from: number, total: number, k = 0): number[] => {
    // three steps of 1 or 2 adding up to total (3 to 6), the 2s placed at random
    const order = [0, 1, 2].sort(() => rnd() - 0.5);
    return fit ? fitted(k, from, total, order) : place(from, total, order);
  };
  const lastsFor = (k: number, ended: number) => tonesIn(k, Math.max(starts[k] + 3, ended + 1), Math.min(starts[k] + 6, 11));
  // (whether the phrases from k on can each still end higher, taking the lowest end each time)
  const room = (k: number, ended: number): boolean => {
    for (let j = k; j < 3; j++) {
      const c = lastsFor(j, ended)[0];
      if (c === undefined) return false;
      ended = c;
    }
    return true;
  };
  let ended = -Infinity;
  let made: Note[] = [];
  for (let k = 0; k < Math.min(3, slot + 1); k++) {
    const s0 = starts[k];
    const all = lastsFor(k, ended);
    const lasts = all.filter((c) => room(k + 1, c));
    // (the nearest first, mostly: small climbs; leaving room for the phrases after it to end higher still)
    const last = lasts.length ? (rnd() < 0.7 ? lasts[0] : pick(lasts)) : all[0] ?? tonesIn(k, Math.max(s0 + 3, ended + 1), 14)[0] ?? s0 + 3;
    let degs = climb(s0, Math.min(6, last - s0), k);
    degs[3] = last;
    // (?musicvar=starfit: when the climb still holds a clashing note, another of the phrase's allowed last notes, if one
    // climbs clean: a note of the chord, three to six steps up, higher than the last phrase ended, room left after it)
    if (fit && clashLength(k, degs) > 0) {
      for (const other of lasts) {
        const c = fitted(k, s0, Math.min(6, other - s0), [0, 1, 2]);
        c[3] = other;
        if (clashLength(k, c) < clashLength(k, degs)) degs = c;
      }
    }
    const end = degs[3];
    made = rhythm.map(([s, l], i) => [s, l, degs[i]] as Note);
    ended = end;
  }
  if (slot < 3) return made;
  // The fourth rises like the others for three notes, then its last note drops and resolves onto its chord's root,
  // the nearest below its third note (Ed: "the fourth of the four rising phrases should also rise until the last note,
  // which drops and resolves").
  const s3 = starts[3];
  const three = [s3, s3 + pick([1, 1, 2]), 0];
  three[2] = three[1] + pick([1, 1, 2]);
  // (?musicvar=starfit: the two steps the other way round, or both of one, when that holds a clashing note shorter; the
  // same climb of one or two scale notes a step)
  if (fit) {
    const total = three[2] - s3;
    for (const a of total === 2 ? [1] : total === 3 ? [1, 2] : [2]) {
      const c = [s3, s3 + a, s3 + total];
      if (clashLength(3, [...c, 0]) < clashLength(3, [...three, 0])) three.splice(0, 3, ...c);
    }
  }
  const rootPc = chords[3].root % 12;
  let root = three[2] - 1;
  while (root > 0 && pcs[((root % 7) + 7) % 7] !== rootPc) root--;
  if (pcs[((root % 7) + 7) % 7] !== rootPc) root = s3;
  return rhythm.map(([s, l], i) => [s, l, i < 3 ? three[i] : root] as Note);
}

/** The reprise's choices, by their numbers in StarTake (the reprise lab's names). */
export const REPRISE_COLOURS = ['Pentatonic, as in the city', 'Natural minor', 'Leaning on the minor third', 'Harmonic minor (G# over E)', 'Phrygian (B flat)'];
export const REPRISE_REPEATS = [
  'Straight eighths',
  'The hook\'s own rhythm, twice a bar',
  'Crotchet, rest, two quavers, rest, two (the melody\'s doubles)',
  'Three, three, two (dotted)',
  'Offbeats',
  'Gallop (an eighth and two sixteenths)',
  'Speeding up: crotchets, eighths, sixteenths',
  'Three, three, two, each group\'s last a step up',
  'Straight eighths, stepping up and back at the end of each bar',
];
/** The hook recast (StarTake.repriseShape; Ed, 2026-12-14: "Make variations more varied"): 0 the repeated note's patterns (How it repeats). */
export const REPRISE_SHAPES = [
  'A repeated note (the patterns above)',
  'The hook at half speed, a bar\'s rest between',
  'The hook an eighth late',
  'The hook on the offbeats (syncopated)',
  'The hook upside down',
  'Just its first two notes, over and over',
  'The hook leaping octaves',
  'Call and answer: long and low, then short and high',
  'Only a hint: two long notes of it',
];
/** How much space (StarTake.repriseSpace; Ed, 2026-12-14: "more rests and entirely quiet phrases"). */
export const REPRISE_SPACES = [
  'Full',
  'Rests inside each phrase',
  'Sparse: rests, and the second phrase silent',
  'Very sparse: rests, and only the first and last phrases',
  'Barest: only the last phrase, with rests, the resolve',
];
export const REPRISE_CLIMBS = ['A step each phrase', 'Two steps each phrase', 'A step each bar as well'];
export const REPRISE_RESOLVES = [
  'Down to the root',
  'Up to the root',
  'Stepping back down to the root',
  'A step higher still, then the root held',
  'The root in the melody\'s doubles',
];
export const REPRISE_PLACES = ['The first set after the crash', 'Every other set', 'Only at the crash (4 bars)', 'Every set'];

/** The reprise's scale (by its colour) and the hook's anchor in it, as the city anchors it: the chord's note nearest home. */
function repriseScale(hook: Hook, chord: Chord, colour: number, mode: Mode): { at: (deg: number) => number; anchor: number } {
  const pent: number[] = [];
  for (let m = 40; m <= 100; m++) if ([9, 0, 2, 4, 7].includes(m % 12)) pent.push(m);
  const scale = colour === 0 ? pent : modeScale(mode, 40, 100);
  const home = colour === 2 ? 72 : hook.home;
  const tones = chord.tones.map((t) => (chord.root + t) % 12);
  // (anchored as the city anchors it: the chord's note nearest its home)
  let anchor = 0;
  let best = Infinity;
  scale.forEach((m, i) => {
    const off = Math.abs(m - home) + (tones.includes(m % 12) ? 0 : 6);
    if (off < best) {
      best = off;
      anchor = i;
    }
  });
  const at = (deg: number) => scale[Math.max(0, Math.min(scale.length - 1, deg))];
  return { at, anchor };
}

/** The city hook's notes over a chord, in the reprise's colour (the reprise lab shows them). */
export function hookNotes(hook: Hook, chord: Chord, colour = 0, mode: Mode = 'minor'): number[] {
  const { at, anchor } = repriseScale(hook, chord, colour, mode);
  return hook.shape.map((d) => at(anchor + d));
}

/**
 * The city's hook (music.ts makeHook: two to four stabbed notes in a half bar, as steps of its scale from an anchor on the
 * chord near its home) as a phrase of the starfield lead, sped up by the tempo (the same sixteenths at 167.5 beats a
 * minute rather than 108): [sixteenth in the four-bar phrase, length in sixteenths, MIDI note, struck (true) or gated].
 * `slot` the phrase's place in its set of four (0 to 3), the chord its chord. Colour: the city's own pentatonic scale, or
 * the natural minor (its steps on all seven notes: darker, closer), or that leaning on the minor third (C as its home,
 * its last note on a C), harmonic minor (G sharp over the E chord) or Phrygian (B flat). Then repeated notes that
 * resolve (Ed, 2026-12-13: "I just want repeated notes that resolve, with different patterns of repeats"; one note,
 * climbing, a little movement allowed): the hook's first note repeated three bars in a pattern (REPRISE_REPEATS), a step
 * higher each phrase of the set (REPRISE_CLIMBS), the fourth resolving onto its chord's root (REPRISE_RESOLVES).
 * The last bar a rest.
 */
export function reprisePhrase(hook: Hook, chord: Chord, slot: number, colour: number, repeat = 0, climb = 0, resolve = 0, mode: Mode = 'minor', shape = 0, space = 0): [number, number, number, boolean][] {
  // (space: whole phrases left silent, the bed carrying on)
  if ((space === 2 && slot === 1) || (space === 3 && (slot === 1 || slot === 2)) || (space === 4 && slot < 3)) return [];
  const { at, anchor } = repriseScale(hook, chord, colour, mode);
  const colourOf = (midi: number, last: boolean): number => {
    if (colour === 3 && chord.root % 12 === 4 && midi % 12 === 7) return midi + 1;
    if (colour === 4 && midi % 12 === 11) return midi - 1;
    if (colour === 2 && last) {
      // (its last note onto the nearest C, the key's minor third)
      for (let d = 0; d <= 6; d++) {
        if ((midi - d) % 12 === 0) return midi - d;
        if ((midi + d) % 12 === 0) return midi + d;
      }
    }
    return midi;
  };
  const out: [number, number, number, boolean][] = [];
  const push = (step: number, len: number, midi: number, struck: boolean, last = false) => out.push([step, len, colourOf(midi, last), struck]);
  // (the chord's root just below or above a note)
  const rootFrom = (m: number, dir: -1 | 1): number => {
    let r = m + dir;
    while (r > 40 && r < 100 && r % 12 !== chord.root % 12) r += dir;
    return r;
  };
  // One note of the hook (its first) repeated in a pattern, a bar at a time: [sixteenth in the bar, steps up (0 the note,
  // 1 its upper neighbour)]. The phrase's last bar stops on its eighth sixteenth, its last note held or resolved.
  const PATTERNS: [number, number][][][] = [
    [[0, 2, 4, 6, 8, 10, 12, 14].map((t) => [t, 0])],
    [hook.rhythm.flatMap((r) => [[r, 0], [r + 8, 0]] as [number, number][]).sort((x, y) => x[0] - y[0])],
    [[[0, 0], [6, 0], [8, 0], [12, 0], [14, 0]]],
    [[[0, 0], [3, 0], [6, 0], [8, 0], [11, 0], [14, 0]]],
    [[[2, 0], [6, 0], [10, 0], [14, 0]]],
    [[0, 2, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15].map((t) => [t, 0])],
    [[0, 4, 8, 12].map((t) => [t, 0]), [0, 2, 4, 6, 8, 10, 12, 14].map((t) => [t, 0]), [0, 1, 2, 3, 4, 5, 6, 7, 8].map((t) => [t, 0])],
    [[[0, 0], [3, 0], [6, 1], [8, 0], [11, 0], [14, 1]]],
    [[[0, 0], [2, 0], [4, 0], [6, 0], [8, 0], [10, 0], [12, 1], [14, 0]]],
  ];
  const pattern = PATTERNS[Math.max(0, Math.min(PATTERNS.length - 1, repeat))];
  // one bar of the pattern, `shift` steps of the scale up; in the phrase's last bar its last note held, or turned to the
  // chord's root and held
  const hookBar = (b: number, shift: number, end: 'struck' | 'hold' | 'down' | 'up'): number => {
    const base = anchor + hook.shape[0] + shift;
    let ev = pattern[Math.min(b, pattern.length - 1)];
    if (end !== 'struck') ev = ev.filter(([t]) => t <= 8);
    ev.forEach(([st, up], k) => {
      const m = at(base + up);
      const atStep = b * 16 + st;
      const len = Math.max(1, Math.min(4, (k + 1 < ev.length ? ev[k + 1][0] : 16) - st));
      if (k < ev.length - 1 || end === 'struck') push(atStep, len, m, true);
      else if (end === 'hold') push(atStep, Math.max(4, 12 - st), m, false, true);
      else push(atStep, 16 - st, rootFrom(m, end === 'down' ? -1 : 1), false, true);
    });
    return at(base);
  };
  // The climb: a step higher each phrase of the set (two steps; or each bar a step as well)
  const s = Math.min(slot, 2);
  const step = climb === 1 ? 2 : 1;
  const shiftAt = (b: number) => (climb === 2 ? slot + b : s * step);
  if (shape > 0) {
    // The hook itself, recast (REPRISE_SHAPES): its notes as steps of the scale from the anchor, `shift` up the climb.
    const n = hook.rhythm.length;
    const deg = (i: number) => (shape === 4 ? -hook.shape[i % n] : hook.shape[i % n]);
    const pitch = (i: number, shift: number, oct = 0) => at(anchor + deg(i) + shift) + 12 * oct;
    // each bar's notes: [sixteenth in the bar, length, which note, octave up, struck]
    const bars: [number, number, number, number, boolean][][] = [];
    const plain = (f: (r: number, i: number) => [number, number, number, number, boolean]) => hook.rhythm.map((r, i) => f(r, i));
    const gap = (i: number) => (i + 1 < n ? hook.rhythm[i + 1] : hook.rhythm[i] + 4) - hook.rhythm[i];
    for (let b = 0; b < 3; b++) {
      if (shape === 1) bars.push(b === 1 ? [] : plain((r, i) => [r * 2, Math.min(8, gap(i) * 2), i, 0, false]));
      else if (shape === 2) bars.push(plain((r, i) => [r + 2, Math.max(1, Math.min(4, gap(i))), i, 0, true]));
      else if (shape === 3) bars.push(plain((r, i) => [r % 2 ? r : r + 1, Math.max(1, Math.min(3, gap(i) - 1)), i, 0, true]));
      else if (shape === 4) bars.push(plain((r, i) => [r, Math.max(1, Math.min(4, gap(i))), i, 0, true]));
      else if (shape === 5) bars.push([0, 8].flatMap((o) => [[o, 2, 0, 0, true], [o + Math.min(3, Math.max(2, gap(0))), 2, 1 % n, 0, true]] as [number, number, number, number, boolean][]));
      else if (shape === 6) bars.push(plain((r, i) => [r, Math.max(1, Math.min(4, gap(i))), i, (i + b) % 2, true]));
      else if (shape === 7) bars.push(b === 1 ? plain((r, i) => [8 + Math.floor(r / 2), 1, i, 1, true]) : plain((r, i) => [r * 2, Math.max(2, gap(i) * 2 - 1), i, 0, false]));
      else bars.push(b === 0 ? [[0, 12, 0, 0, false]] : b === 2 ? [[0, 8, n - 1, 0, false]] : []);
    }
    const lastBar = bars.reduce((k, bar, i) => (bar.length ? i : k), 0);
    bars.forEach((bar, b) => {
      bar.forEach(([st, len, i, oct, struck], k) => {
        const m = pitch(i, shiftAt(b), oct);
        const end = b === lastBar && k === bar.length - 1;
        if (!end) push(b * 16 + st, len, m, struck);
        else if (slot < 3) push(b * 16 + st, Math.max(len, Math.max(4, 12 - st)), m, false, true);
        else push(b * 16 + st, 16 - st, rootFrom(m, resolve === 1 ? 1 : -1), false, true);
      });
    });
  } else if (slot < 3) {
    for (let b = 0; b < 3; b++) hookBar(b, shiftAt(b), b < 2 ? 'struck' : 'hold');
  } else if (resolve <= 1) {
    // the fourth: as the third, its last note the chord's root below (or above), held
    for (let b = 0; b < 3; b++) hookBar(b, shiftAt(b), b < 2 ? 'struck' : resolve === 0 ? 'down' : 'up');
  } else if (resolve === 2) {
    // the fourth steps back down, bar by bar, onto the root
    for (let b = 0; b < 3; b++) hookBar(b, shiftAt(0) - b * step, b < 2 ? 'struck' : 'down');
  } else if (resolve === 3) {
    // the fourth: the hook once, a step higher still, then the root held two bars
    const top = hookBar(0, shiftAt(0) + step, 'struck');
    push(16, 30, rootFrom(top, -1), false, true);
  } else {
    // the fourth: the hook twice, then the root as the start of the melody's doubles (crotchet, rest, two quavers, rest, two)
    hookBar(0, shiftAt(0), 'struck');
    const top = hookBar(1, shiftAt(1), 'struck');
    const root = rootFrom(top, -1);
    push(32, 4, root, false);
    for (const q of [6, 8, 12, 14]) push(32 + q, 2, root, true, q === 14);
  }
  // (space: rests inside the phrase, every other note left out, its last note kept: it holds or resolves)
  if (space >= 1 && out.length > 2) return out.filter((_, i) => i % 2 === 0 || i === out.length - 1);
  return out;
}

/** Whether the reprise plays in this bar (StarTake.reprisePlace), from where the lead came in (`land`, hyperspace's bar). */
export function reprisePlays(place: number, hb: number, land: number): boolean {
  const set = Math.floor(hb / 16);
  const landSet = Math.floor(land / 16);
  const landBar = ((land % 16) + 16) % 16;
  if (place === 0) return set === landSet || (landBar > 0 && set === landSet + 1);
  if (place === 1) return (set - landSet) % 2 === 0;
  if (place === 2) return hb - land < 4;
  return true;
}

/** The trance gate, sixteenth by sixteenth: 1 open, 0 shut. */
const GATE = [1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 1];

/** Where a bar of hyperspace's music sits in the lead's phrases. */
export interface StarPlace {
  section: 0 | 1;
  /** which of the section's four chords */
  slot: number;
  /** first or second time through */
  pass: 0 | 1;
  /** which bar of the chord's four */
  barInChord: number;
}

/**
 * Where hyperspace's bar `bar` falls (its chords: src/audio/hyper.ts chordFor). Most styles hold each chord four bars
 * through a 32-bar section, each chord twice; the two jazzier ones run a 16-bar section with each chord once.
 */
export function starPlace(bar: number, sixteenBarSections: boolean): StarPlace {
  const b = Math.max(0, bar);
  if (sixteenBarSections) {
    const pos = b % 16;
    return { section: (Math.floor(b / 16) % 2) as 0 | 1, slot: Math.floor(pos / 4), pass: (Math.floor(b / 32) % 2) as 0 | 1, barInChord: pos % 4 };
  }
  const pos = b % 32;
  return { section: (Math.floor(b / 32) % 2) as 0 | 1, slot: Math.floor(pos / 4) % 4, pass: Math.floor(pos / 16) as 0 | 1, barInChord: pos % 4 };
}

/** The notes that start in one bar: [sixteenth in the bar, length in sixteenths, MIDI note]. */
export function starNotes(
  place: StarPlace, chord: Chord, mode: Mode, melody = 0, gen: { seed: number; set: number } = { seed: 0, set: 0 },
): [number, number, number][] {
  const scale = modeScale(mode, 45, 100);
  const a4 = scale.indexOf(69);
  const tones = chord.tones.map((s) => (chord.root + s) % 12);
  const out: [number, number, number][] = [];
  const phrase = melody === GENERATED
    ? generatedPhrase(gen.seed, gen.set, place.section, place.slot, place.pass, mode)
    : starPhrase(melody, place.section, place.slot, place.pass);
  for (const [step, len, deg] of phrase) {
    if (Math.floor(step / 16) !== place.barInChord) continue;
    let midi = scale[Math.max(0, Math.min(scale.length - 1, a4 + deg))];
    // A long note on a downbeat sits on the chord (it always does in minor; the brighter modes change some chords).
    if (step % 16 === 0 && len >= 8 && !tones.includes(midi % 12)) {
      for (let d = 1; d <= 2; d++) {
        if (tones.includes((midi - d + 12) % 12)) {
          midi -= d;
          break;
        }
        if (tones.includes((midi + d) % 12)) {
          midi += d;
          break;
        }
      }
    }
    out.push([step % 16, len, midi]);
  }
  return out;
}

/** A note's name, for the lab: A3, C#5. */
export function noteName(midi: number): string {
  const n = Math.round(midi);
  return `${['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}`;
}

/**
 * The melody between the take's lowest and highest allowed notes: where it sits by default (A3 to E5) if that fits,
 * otherwise moved by the fewest whole octaves that fit the most of its notes (the written range decides, the same for
 * every bar, so the tune keeps its shape), then any note still outside folded in by an octave. Kept at least an octave
 * apart, so every note has a place.
 */
export function fitNotes(notes: [number, number, number][], take: Pick<StarTake, 'low' | 'high'>, mode: Mode): [number, number, number][] {
  const low = Math.round(take.low);
  const high = Math.max(low + 11, Math.round(take.high));
  const written = modeScale(mode, 69, 88);
  let shift = 0;
  let best = -1;
  for (let k = -4; k <= 3; k++) {
    const inside = written.filter((n) => n + 12 * k >= low && n + 12 * k <= high).length;
    // (a tie goes to the shift nearest where the melody sits by default, an octave below where it is written, A3 to E5:
    // the limits only move it when notes fall outside them; Ed, 2026-12-12: "I thought I was changing the highest and
    // lowest allowed notes", after limits of E2 and E5 had moved it to the middle, A2 to E4)
    const near = -Math.abs(k + 1) / 100;
    if (inside + near > best) {
      best = inside + near;
      shift = 12 * k;
    }
  }
  return notes.map(([s, l, m]) => {
    let n = m + shift;
    while (n > high) n -= 12;
    while (n < low) n += 12;
    return [s, l, n];
  });
}

export class StarLead {
  constructor(private k: StarKit) {}

  /**
   * One bar of the lead. `sinceIn` counts bars since it came in (0 on the downbeat it lands on): the filter opens the
   * rest of the way over the first four. `leaving`: the last bar, the filter closing and the level falling away.
   */
  bar(
    p: BarPlan, place: StarPlace, chord: Chord, mode: Mode, sound: StarLeadSound, sinceIn: number, leaving: boolean,
    gen: { seed: number; set: number; hook?: Hook | null; land?: number; hb?: number } = { seed: 0, set: 0 },
  ): void {
    if (sound === 'off') return;
    const lead = this.k.mix().lead;
    if (lead <= 0) return;
    const take = TAKES[sound];
    const open = Math.min(1, Math.max(0, sinceIn) / 4);
    const ceiling = take.ceiling * (0.45 + 0.55 * open);
    // (the reprise of the city's hook, where it plays: the reprise lab only, StarTake.reprise)
    const hook = gen.hook && Math.round(take.reprise) >= 1 && reprisePlays(Math.round(take.reprisePlace), gen.hb ?? 0, gen.land ?? 0) ? gen.hook : null;
    let notes: [number, number, number, boolean][];
    if (hook) {
      const phrase = reprisePhrase(hook, chord, place.slot, Math.round(take.repriseColour), Math.round(take.repriseRepeat), Math.round(take.repriseClimb), Math.round(take.repriseResolve), mode, Math.round(take.repriseShape), Math.round(take.repriseSpace))
        .filter((n) => Math.floor(n[0] / 16) === place.barInChord);
      const fitted = fitNotes(phrase.map(([s, l, m]) => [s % 16, l, m] as [number, number, number]), take, mode);
      notes = fitted.map((n, i) => [n[0], n[1], n[2], phrase[i][3]]);
    } else notes = fitNotes(starNotes(place, chord, mode, Math.round(take.melody), gen), take, mode).map((n) => [n[0], n[1], n[2], false]);
    if (!notes.length) return;
    const out = this.shaped(take, p.beats[0], leaving ? p.end : null, p.beats[0]);
    for (const [s, len, midi, struck] of notes) {
      const t = stepTime(p, s);
      // (a note may ring past the bar, but not past what a bar drawn ahead keeps: about a bar and a half)
      const end = Math.min(stepTime(p, s + len), p.end + (p.end - p.beats[0]) * 0.6);
      this.note(p, take, midi, t, end, ceiling, lead, out, struck);
    }
  }

  /** The downbeat it lands on: a crash and a falling sub boom. */
  impact(t: number): void {
    const ctx = this.k.ctx;
    const fx = this.k.mix().fx;
    if (fx <= 0) return;
    const src = this.noiseSrc(t, 2.2);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 4800;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.18 * fx, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 2.1);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.k.fx);
    g.connect(this.k.reverb);
    const osc = ctx.createOscillator();
    this.k.made(1);
    const og = ctx.createGain();
    osc.frequency.setValueAtTime(65, t);
    osc.frequency.exponentialRampToValueAtTime(32, t + 1.4);
    og.gain.setValueAtTime(0.5 * fx, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 1.5);
    osc.connect(og);
    og.connect(this.k.fx);
    osc.start(t);
    osc.stop(t + 1.55);
  }

  /**
   * The bar's shared tone after the notes: a mud cut, the drive, a presence boost at 3 kHz and a top-end tame, then the
   * sends. `fadeBy`: the last bar, its level dying away from `from` to then. Returns its input.
   */
  private shaped(take: Take, t: number, fadeBy: number | null, from: number): AudioNode {
    const ctx = this.k.ctx;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = take.cut;
    const drive = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    // (leant: the curve's centre moved off zero, the DC that makes taken back out by the mud cut's twin after it)
    const shape = (x: number) => Math.tanh(x * take.drive + take.lean);
    const mid = shape(0);
    const norm = Math.max(Math.abs(shape(1) - mid), Math.abs(shape(-1) - mid));
    for (let i = 0; i < curve.length; i++) curve[i] = (shape((i / (curve.length - 1)) * 2 - 1) - mid) / norm;
    drive.curve = curve;
    drive.oversample = '2x';
    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = 3000;
    presence.Q.value = 0.9;
    presence.gain.value = take.presence;
    const tame = ctx.createBiquadFilter();
    tame.type = 'lowpass';
    tame.frequency.value = take.tame;
    // (the drive's lean leaves a little DC and rumble: cut again after it)
    const after = ctx.createBiquadFilter();
    after.type = 'highpass';
    after.frequency.value = take.cut * 0.6;
    const level = ctx.createGain();
    level.gain.setValueAtTime(take.post, t);
    if (fadeBy !== null) {
      level.gain.setValueAtTime(take.post, from);
      level.gain.exponentialRampToValueAtTime(0.0001, Math.max(from + 0.05, fadeBy));
    }
    hp.connect(drive);
    drive.connect(after);
    after.connect(presence);
    presence.connect(tame);
    tame.connect(level);
    level.connect(this.k.out);
    const delaySend = ctx.createGain();
    delaySend.gain.value = take.echo;
    level.connect(delaySend);
    delaySend.connect(this.k.delay);
    const verbSend = ctx.createGain();
    verbSend.gain.value = take.verb;
    level.connect(verbSend);
    verbSend.connect(this.k.reverb);
    return hp;
  }

  /**
   * One note: the stack through a resonant low-pass, gated in sixteenths (GATE), the filter snapping open on each pulse.
   */
  private note(
    p: BarPlan, take: Take, midi: number, t: number, end: number, ceiling: number, lead: number, out: AudioNode, struck = false,
  ): void {
    const ctx = this.k.ctx;
    const f = hz(midi);
    const dur = Math.max(0.08, end - t);
    traceNote('star', midi, t, dur);
    const level = take.level * lead;
    const release = 0.12;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = take.q;
    const amp = ctx.createGain();
    const fc = filter.frequency;
    const g = amp.gain;
    // The gate: on each open sixteenth the level jumps up and the filter snaps open from a third of its ceiling.
    fc.setValueAtTime(ceiling * take.snap, t);
    g.setValueAtTime(0.0001, t);
    // (struck, the reprise's stabs: one pulse the length of the note, not gated)
    for (let s = this.stepOf(p, t); ; s++) {
      const a = struck ? t : stepTime(p, s);
      if (a >= end - 0.01 || (struck && s > this.stepOf(p, t))) break;
      if (!struck && !GATE[((s % 16) + 16) % 16]) continue;
      const span = struck ? end - t : Math.min(end, stepTime(p, s + 1)) - a;
      g.setValueAtTime(0.0001, a);
      g.linearRampToValueAtTime(level, a + 0.004);
      g.setValueAtTime(level, a + span * 0.72);
      g.linearRampToValueAtTime(0.0001, a + span * 0.92);
      fc.setValueAtTime(ceiling, a);
      if (take.snap < 1) fc.exponentialRampToValueAtTime(Math.max(200, ceiling * take.snap), a + span * 0.9);
    }

    const left = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const right = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (left && right) {
      left.pan.value = -0.7;
      right.pan.value = 0.7;
      left.connect(filter);
      right.connect(filter);
    }
    // A slow vibrato a little way into a long note.
    const vib = ctx.createOscillator();
    vib.frequency.value = 5.5;
    const vibDepth = ctx.createGain();
    vibDepth.gain.setValueAtTime(0, t);
    if (dur > 0.5) {
      vibDepth.gain.setValueAtTime(0, t + 0.3);
      vibDepth.gain.linearRampToValueAtTime(8, t + Math.min(1, dur));
    }
    vib.connect(vibDepth);
    const stop = end + release + 0.05;
    let made = 1;
    const voice = (osc: OscillatorNode, gain: number, to: AudioNode) => {
      vibDepth.connect(osc.detune);
      if (take.scoop > 0) {
        // (the scoop: from flat up to the note, on top of the voice's own detune)
        const d = osc.detune.value;
        osc.detune.setValueAtTime(d - take.scoop, t);
        osc.detune.linearRampToValueAtTime(d, t + 0.04);
      }
      let node: AudioNode = osc;
      if (gain !== 1) {
        const og = ctx.createGain();
        og.gain.value = gain;
        osc.connect(og);
        node = og;
      }
      node.connect(to);
      osc.start(t);
      osc.stop(stop);
      made++;
    };
    const saws = sawDetunes(take);
    const n = saws.length;
    saws.forEach((detune, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = f;
      osc.detune.value = detune;
      const side = i < (n - 1) / 2 ? left : i > (n - 1) / 2 ? right : null;
      voice(osc, 0.8, side ?? filter);
    });
    // An octave up, a pair, for the top.
    if (take.octave > 0) {
      for (const [detune, side] of [[-9, left], [10, right]] as const) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = f * 2;
        osc.detune.value = detune;
        voice(osc, take.octave, side ?? filter);
      }
    }
    if (take.square > 0) {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.value = f;
      osc.detune.value = 4;
      voice(osc, take.square, filter);
    }
    if (take.sync > 0) {
      const osc = ctx.createOscillator();
      osc.setPeriodicWave(this.syncWave());
      osc.frequency.value = f;
      voice(osc, take.sync, filter);
    }
    vib.start(t);
    vib.stop(stop);
    this.k.made(made);
    filter.connect(amp);
    amp.connect(out);
  }

  private sync: PeriodicWave | null = null;
  /**
   * A buzz like a hard-synced oscillator's (Web Audio has no sync): a saw's harmonics with a resonant hump around the
   * seventh, where a synced slave tuned a little under three octaves up would sit. Made once a context.
   */
  private syncWave(): PeriodicWave {
    if (this.sync) return this.sync;
    const N = 40;
    const real = new Float32Array(N);
    const imag = new Float32Array(N);
    for (let h = 1; h < N; h++) imag[h] = (1 / h) * (1 + 3.5 * Math.exp(-((h - 7) ** 2) / 6));
    this.sync = this.k.ctx.createPeriodicWave(real, imag);
    return this.sync;
  }

  /** The sixteenth of the bar `t` falls on (a note starts on one). */
  private stepOf(p: BarPlan, t: number): number {
    for (let s = 0; s < 16; s++) if (stepTime(p, s) >= t - 1e-4) return s;
    return 16;
  }

  private noiseSrc(t: number, dur: number): AudioBufferSourceNode {
    const src = this.k.ctx.createBufferSource();
    src.buffer = this.k.noise;
    src.loop = true;
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur);
    this.k.made(1);
    return src;
  }
}
