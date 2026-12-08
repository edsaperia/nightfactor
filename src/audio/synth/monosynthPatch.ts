// Ported from Ed's game witch (trepkasound/witch, branch claude/synth-lab, src/platform/audio/), 2026-12-08 (Ed, questions 532/533).
// The synth's patch: every setting of the synth lab's synth (platform/audio/monosynth.ts; docs/notes/synth-lab.md), and the
// starting one.
export type Wave = "sine" | "saw" | "square" | "pulse" | "noise";
export const WAVES: Wave[] = ["sine", "saw", "square", "pulse", "noise"];
export type LfoShape = "sine" | "triangle" | "square" | "sawtooth";

export interface SynthPatch {
  name: string;
  /** osc 1: its wave, pulse width (0.05-0.95, pulse only) and level (0-1) */
  wave: Wave; width: number; level1: number;
  /** osc 2: its wave, pulse width, tuning (semitones from osc 1, -24 to 24) and level */
  wave2: Wave; width2: number; semi2: number; level2: number;
  /** both: octave (-3 to 3), tune (cents), detune (cents, -100 to 100: osc 1 up by it and osc 2 down; negative the other way),
   *  drift (cents a note, random), drive (0-1: saturation before the filter) */
  octave: number; tune: number; detune: number; drift: number; drive: number;
  /** the filter: cutoff (Hz), resonance (0-1), slope (12 or 24 dB an octave), key tracking (0-1: 1 follows the note), and its
   *  envelope's reach (octaves, negative closes) */
  cutoff: number; resonance: number; slope: 12 | 24; keyTrack: number; filterEnv: number;
  /** the envelopes (seconds; sustain 0-1) */
  ampA: number; ampD: number; ampS: number; ampR: number;
  fltA: number; fltD: number; fltS: number; fltR: number;
  /** how much velocity changes the volume (0-1) */
  velocity: number;
  /** voices: poly (up to five notes at once; off, one, the last held winning); glide (seconds) always, or only between
   *  overlapping notes; legato (one voice): overlapping notes don't restart the envelopes */
  poly: boolean; glide: number; glideMode: "always" | "legato"; legato: boolean;
  /** LFO 1: shape, rate (Hz), and its depth to the pitch (fine, cents 0-100 either way, and coarse, semitones -24 to 24, one way only: +5 swings 0 to +5, added), the detune
   *  (cents, on top of the detune knob: the two oscillators swing opposite ways), the cutoff (octaves) and the pulse widths (0-0.45) */
  lfoShape: LfoShape; lfoRate: number; lfoPitch: number; lfoCoarse: number; lfoDetune: number; lfoCutoff: number; lfoWidth: number;
  /** LFO 2: the same, independent of LFO 1 */
  lfo2Shape: LfoShape; lfo2Rate: number; lfo2Pitch: number; lfo2Coarse: number; lfo2Detune: number; lfo2Cutoff: number; lfo2Width: number;
  /** distortion after the filter (0-1) */
  distortion: number;
  /** the chorus (after the distortion, before the volume): on, its mix (0 dry, 1 all chorus) and width (0 mono, 1 fully wide) */
  chorus: boolean; chorusMix: number; chorusWidth: number;
  /** output level (0-1; 1 is a gain of 0.3, for headroom: the composer, 2026-12-03) */
  volume: number;
}

export const INIT_PATCH: SynthPatch = {
  name: "Init", wave: "saw", width: 0.5, level1: 1, wave2: "saw", width2: 0.5, semi2: 0, level2: 0,
  octave: 0, tune: 0, detune: 0, drift: 3, drive: 0,
  cutoff: 2400, resonance: 0.2, slope: 24, keyTrack: 0.5, filterEnv: 2,
  ampA: 0.005, ampD: 0.3, ampS: 0.7, ampR: 0.25, fltA: 0.005, fltD: 0.4, fltS: 0.3, fltR: 0.3,
  velocity: 0.3, poly: false, glide: 0, glideMode: "legato", legato: false,
  lfoShape: "sine", lfoRate: 5, lfoPitch: 0, lfoCoarse: 0, lfoDetune: 0, lfoCutoff: 0, lfoWidth: 0,
  lfo2Shape: "triangle", lfo2Rate: 0.3, lfo2Pitch: 0, lfo2Coarse: 0, lfo2Detune: 0, lfo2Cutoff: 0, lfo2Width: 0,
  distortion: 0, chorus: false, chorusMix: 0.5, chorusWidth: 1, volume: 0.8,
};
