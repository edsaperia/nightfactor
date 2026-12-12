/**
 * The starfield lead (Ed, 2026-12-12: "I'd also like to make a change to the music to mark the transition. I'm thinking we
 * add a lead synth, something like the lead synth in Tiësto's 'Adagio for Strings'"): a big uplifting trance lead over
 * hyperspace's music from the moment the number passes `tuning.starfieldAt` (the mountains phase giving way to the
 * starfield phase), until it falls back below it or hyperspace ends.
 *
 * The style only, not that record: a detuned supersaw stack (five saws spread in pitch and across the stereo field, two
 * more an octave up), a low-pass that opens over the first eight bars, a slow vibrato that comes in on the long notes,
 * and a lot of the dotted-eighth echo and the reverb. The melody is our own, written here for the soundtrack's chords
 * (src/audio/hyper.ts chordFor): long notes, mostly chord tones on the downbeats, in A minor.
 *
 * Its entry: a bar's riser (a noise sweep, a growing snare roll and the lead's first note swelling up through a closed
 * filter), then a crash and a sub boom on the next downbeat, where the melody starts. Its exit: one bar with the filter
 * closing and the level falling away.
 *
 * Three sounds to choose from (MusicSettings.starLead): 'anthem' (long legato notes), 'gate' (the same notes chopped in a
 * trance gate) and 'pluck' (each note struck again on every eighth). One stack of oscillators a melody note in each:
 * the gate and the pluck are envelopes on that one stack, not new notes.
 */
import { type Chord, hz, type Mode, modeScale } from './harmony';
import { type BarPlan, type MusicMix, type StarLeadSound, stepTime } from './tempo';

export { STAR_LEADS, type StarLeadSound } from './tempo';
export const STAR_LEAD_NOTES: Record<StarLeadSound, string> = {
  anthem: 'Long legato supersaw notes, the filter opening over eight bars, slow vibrato, big echo and reverb',
  gate: 'The same notes chopped in a sixteenth-note trance gate',
  pluck: 'The same notes struck again on every eighth: a plucked supersaw',
  off: 'No lead at the starfield',
};

export interface StarKit {
  ctx: BaseAudioContext;
  /** hyperspace's pumped bus (it ducks on hyperspace's kicks) */
  out: AudioNode;
  /** hyperspace's own bus, for the riser and the impact (not ducked) */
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
 * time through]. Scale steps from A4: 0 A4, 2 C5, 4 E5, 7 A5, 9 C6.
 */
const PHRASES: Note[][][][] = [
  // Section A: Am, F, Dm, Em
  [
    [
      [[0, 12, 4], [12, 4, 7], [16, 8, 6], [24, 8, 4], [32, 12, 2], [44, 4, 3], [48, 16, 4]],
      [[0, 12, 7], [12, 4, 9], [16, 8, 8], [24, 8, 6], [32, 12, 4], [44, 4, 6], [48, 16, 7]],
    ],
    [
      [[0, 12, 5], [12, 4, 7], [16, 16, 9], [32, 8, 7], [40, 8, 6], [48, 12, 5], [60, 4, 4]],
      [[0, 12, 5], [12, 4, 7], [16, 16, 9], [32, 8, 7], [40, 8, 6], [48, 12, 5], [60, 4, 4]],
    ],
    [
      [[0, 12, 3], [12, 4, 5], [16, 8, 7], [24, 4, 6], [28, 4, 5], [32, 8, 4], [40, 8, 3], [48, 16, 5]],
      [[0, 12, 10], [12, 4, 9], [16, 8, 7], [24, 8, 5], [32, 8, 4], [40, 8, 5], [48, 16, 7]],
    ],
    [
      [[0, 8, 4], [8, 4, 6], [12, 4, 8], [16, 16, 8], [32, 8, 7], [40, 8, 6], [48, 16, 4]],
      [[0, 12, 8], [12, 4, 9], [16, 8, 8], [24, 4, 7], [28, 4, 6], [32, 16, 4], [56, 8, 1]],
    ],
  ],
  // Section B: F, G, Am, Em
  [
    [
      [[0, 12, 7], [12, 4, 6], [16, 8, 5], [24, 8, 2], [32, 8, 5], [40, 8, 6], [48, 16, 7]],
      [[0, 12, 9], [12, 4, 7], [16, 8, 5], [24, 8, 7], [32, 8, 9], [40, 8, 10], [48, 16, 9]],
    ],
    [
      [[0, 12, 8], [12, 4, 7], [16, 8, 6], [24, 8, 3], [32, 8, 6], [40, 8, 7], [48, 16, 8]],
      [[0, 12, 10], [12, 4, 8], [16, 8, 6], [24, 8, 8], [32, 8, 10], [40, 8, 11], [48, 16, 10]],
    ],
    [
      [[0, 16, 9], [16, 8, 8], [24, 8, 7], [32, 12, 4], [44, 4, 9], [48, 16, 7]],
      [[0, 16, 11], [16, 8, 10], [24, 8, 9], [32, 12, 7], [44, 4, 11], [48, 16, 9]],
    ],
    [
      [[0, 12, 6], [12, 4, 7], [16, 16, 8], [32, 8, 6], [40, 8, 1], [48, 16, 4]],
      [[0, 12, 8], [12, 4, 9], [16, 16, 11], [32, 8, 10], [40, 8, 8], [48, 16, 7]],
    ],
  ],
];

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
export function starNotes(place: StarPlace, chord: Chord, mode: Mode): [number, number, number][] {
  const scale = modeScale(mode, 45, 100);
  const a4 = scale.indexOf(69);
  const tones = chord.tones.map((s) => (chord.root + s) % 12);
  const out: [number, number, number][] = [];
  for (const [step, len, deg] of PHRASES[place.section][place.slot][place.pass]) {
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

export class StarLead {
  constructor(private k: StarKit) {}

  /**
   * One bar of the lead. `sinceIn` counts bars since it came in (0 on the downbeat it lands on): the filter opens over
   * the first eight. `leaving`: the last bar, the filter closing and the level falling away.
   */
  bar(p: BarPlan, place: StarPlace, chord: Chord, mode: Mode, sound: StarLeadSound, sinceIn: number, leaving: boolean): void {
    if (sound === 'off') return;
    const lead = this.k.mix().lead;
    if (lead <= 0) return;
    const open = Math.min(1, Math.max(0, sinceIn) / 8);
    // (the filter's ceiling: 1.8 kHz on the landing, 7.2 kHz eight bars on)
    const ceiling = 1800 * Math.pow(4, open);
    const octave = place.pass === 1 || place.section === 1;
    for (const [s, len, midi] of starNotes(place, chord, mode)) {
      const t = stepTime(p, s);
      // (a note may ring past the bar, but not past what a bar drawn ahead keeps: about a bar and a half)
      const end = Math.min(stepTime(p, s + len), p.end + (p.end - p.beats[0]) * 0.6);
      this.note(p, midi, t, end, ceiling, sound, lead, octave, leaving ? p.end : null);
    }
  }

  /** The bar before it comes in: a noise sweep, a growing snare roll, and its first note swelling up out of nothing. */
  riser(p: BarPlan, chord: Chord, mode: Mode): void {
    const ctx = this.k.ctx;
    const m = this.k.mix();
    const t0 = p.beats[0];
    const t1 = p.end;
    if (m.fx > 0) {
      const src = this.noiseSrc(t0, t1 - t0 + 0.05);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.4;
      bp.frequency.setValueAtTime(250, t0);
      bp.frequency.exponentialRampToValueAtTime(9500, t1);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.3 * m.fx, t1 - 0.02);
      g.gain.linearRampToValueAtTime(0.0001, t1);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.k.fx);
      g.connect(this.k.reverb);
      const steps = [0, 4, 8, 10, 12, 13, 14, 14.5, 15, 15.5];
      steps.forEach((s, i) => this.snare(stepTime(p, s), (0.06 + 0.22 * (i / steps.length)) * m.fx));
    }
    if (m.lead <= 0) return;
    // The swell: a note of the coming chord from D5 up, the filter rising from closed.
    const tones = chord.tones.map((s) => chord.root + s);
    const first = modeScale(mode, 69, 81).find((n) => tones.some((c) => (c - n) % 12 === 0) && n >= 74) ?? 76;
    this.note(p, first, t0, t1, 1800, 'anthem', m.lead, false, null, true);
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
   * One note: the supersaw stack through a low-pass, shaped by the sound's envelope. `fadeBy`: the level falls to
   * nothing by then (the last bar). `swell`: rises from nothing over the whole note (the riser's).
   */
  private note(
    p: BarPlan, midi: number, t: number, end: number, ceiling: number, sound: StarLeadSound, lead: number, octave: boolean,
    fadeBy: number | null, swell = false,
  ): void {
    const ctx = this.k.ctx;
    const f = hz(midi);
    const dur = Math.max(0.08, end - t);
    const level = 0.11 * lead;
    const release = sound === 'pluck' ? 0.25 : 0.45;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 1.2;
    const amp = ctx.createGain();
    const fc = filter.frequency;
    const g = amp.gain;
    if (swell) {
      fc.setValueAtTime(250, t);
      fc.exponentialRampToValueAtTime(ceiling, end);
      // (heard from the start of the bar, growing to full by its end, then cut for the downbeat)
      g.setValueAtTime(0.0001, t);
      g.linearRampToValueAtTime(level * 0.25, t + (end - t) * 0.4);
      g.linearRampToValueAtTime(level, end - 0.02);
      g.linearRampToValueAtTime(0.0001, end + 0.03);
    } else if (sound === 'anthem') {
      fc.setValueAtTime(ceiling * 0.45, t);
      fc.exponentialRampToValueAtTime(ceiling, t + Math.min(0.4, dur * 0.5));
      g.setValueAtTime(0.0001, t);
      g.linearRampToValueAtTime(level, t + 0.035);
      g.setValueAtTime(level, end);
      g.exponentialRampToValueAtTime(0.0001, end + release);
    } else {
      // The gate and the pluck: the envelope again on every sixteenth that is open, or on every eighth.
      fc.setValueAtTime(ceiling, t);
      g.setValueAtTime(0.0001, t);
      const s0 = this.stepOf(p, t);
      const pulses = sound === 'gate' ? 1 : 2;
      for (let s = s0; ; s += pulses) {
        const a = stepTime(p, s);
        if (a >= end - 0.01) break;
        const b = Math.min(end, stepTime(p, s + pulses));
        if (sound === 'gate' && !GATE[((s % 16) + 16) % 16]) continue;
        const span = b - a;
        g.setValueAtTime(0.0001, a);
        g.linearRampToValueAtTime(level, a + 0.006);
        if (sound === 'gate') {
          g.setValueAtTime(level, a + span * 0.7);
          g.linearRampToValueAtTime(0.0001, a + span * 0.95);
        } else {
          fc.setValueAtTime(ceiling * 1.4, a);
          fc.exponentialRampToValueAtTime(Math.max(300, ceiling * 0.25), a + span * 0.9);
          g.exponentialRampToValueAtTime(level * 0.12, a + span * 0.95);
          g.linearRampToValueAtTime(0.0001, b);
        }
      }
    }
    if (fadeBy !== null) {
      // (the last bar: the filter shuts and the level dies away, whatever the envelope was doing)
      fc.cancelScheduledValues(t + 0.001);
      fc.setValueAtTime(ceiling, t + 0.001);
      fc.exponentialRampToValueAtTime(220, Math.max(t + 0.05, fadeBy));
    }
    const fadeGain = ctx.createGain();
    if (fadeBy !== null) {
      // (one curve through the bar, from full on its downbeat to nothing at its end: a later note starts lower)
      const from = p.beats[0];
      const by = Math.max(t + 0.05, fadeBy);
      const u = Math.max(0, Math.min(1, (t - from) / Math.max(0.05, by - from)));
      fadeGain.gain.setValueAtTime(Math.max(0.0001, Math.pow(0.0001, u)), t);
      fadeGain.gain.exponentialRampToValueAtTime(0.0001, by);
    }

    // The stack: five saws at the note (spread in pitch and from left to right), two an octave up; a third octave
    // up, quieter, from the second time through.
    const left = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const right = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (left && right) {
      left.pan.value = -0.6;
      right.pan.value = 0.6;
      left.connect(filter);
      right.connect(filter);
    }
    // A slow vibrato that comes in a little way into a long note.
    const vib = ctx.createOscillator();
    vib.frequency.value = 5.2;
    const vibDepth = ctx.createGain();
    vibDepth.gain.setValueAtTime(0, t);
    if (dur > 0.5 && !swell) {
      vibDepth.gain.setValueAtTime(0, t + 0.35);
      vibDepth.gain.linearRampToValueAtTime(9, t + Math.min(1.2, dur));
    }
    vib.connect(vibDepth);
    const stack: [number, number, number, AudioNode | null][] = [
      [1, -24, 0.8, left],
      [1, -10, 1, left],
      [1, 0, 1, null],
      [1, 11, 1, right],
      [1, 23, 0.8, right],
      [2, -8, 0.4, left],
      [2, 9, 0.4, right],
    ];
    if (octave) stack.push([4, 0, 0.18, null]);
    const stop = end + release + 0.1;
    for (const [mul, detune, gain, pan] of stack) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = f * mul;
      osc.detune.value = detune;
      vibDepth.connect(osc.detune);
      let node: AudioNode = osc;
      if (gain !== 1) {
        const og = ctx.createGain();
        og.gain.value = gain;
        osc.connect(og);
        node = og;
      }
      node.connect(pan ?? filter);
      osc.start(t);
      osc.stop(stop);
    }
    vib.start(t);
    vib.stop(stop);
    this.k.made(stack.length + 1);
    filter.connect(amp);
    amp.connect(fadeGain);
    fadeGain.connect(this.k.out);
    // Lots of echo and reverb: the trance lead's space.
    const delaySend = ctx.createGain();
    delaySend.gain.value = 0.7;
    fadeGain.connect(delaySend);
    delaySend.connect(this.k.delay);
    const verbSend = ctx.createGain();
    verbSend.gain.value = 0.9;
    fadeGain.connect(verbSend);
    verbSend.connect(this.k.reverb);
  }

  /** The sixteenth of the bar `t` falls on (a note starts on one). */
  private stepOf(p: BarPlan, t: number): number {
    for (let s = 0; s < 16; s++) if (stepTime(p, s) >= t - 1e-4) return s;
    return 16;
  }

  private snare(t: number, level: number): void {
    const ctx = this.k.ctx;
    const src = this.noiseSrc(t, 0.14);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1900;
    bp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.k.fx);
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
