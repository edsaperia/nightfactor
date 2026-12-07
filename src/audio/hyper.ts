/**
 * Hyperspace music (Ed, 2026-12-07): the layer past the number one billion, where the city sinks into
 * mist. "Continuous with the liquid music but take things to the next level ... smoother and more
 * hypnotic", at the same tempo, in genre terms. Four directions to choose from, all synthesised, in the
 * soundtrack's key (A minor) and on its chords, with the synthwave's bassline figure carried through:
 *
 * - autonomic: minimal deep drum & bass. Half-time drums with lots of space, a deep rolling sub (one
 *   oscillator gliding between the bassline's notes), washed hanging chords, loops that slowly evolve.
 * - intelligent: mid-90s atmospheric drum & bass. A rolling chopped break at full time, low in the mix,
 *   lush pads, long jazzy chords (ninths and elevenths), the synthwave's own warm bass.
 * - dubtechno: half-time drums under echoing chord stabs smeared through a long filtered delay, a steady
 *   sub, darker and more spacious.
 * - ambient: drumless drum & bass. The kit thins to shaker and ride at full tempo over the sub and big pads.
 *
 * Every note is laid on a bar plan (src/audio/tempo.ts), like the other gears.
 */
import type { Kit } from './dnb';
import { A, B, type Chord, hz, seventh, SCALE } from './harmony';
import { type BarPlan, type HyperStyle, type MusicMix, stepTime } from './tempo';

export interface HyperKit extends Omit<Kit, 'lead'> {
  /** a second, long echo with a filter in its loop, for the dub stabs */
  dubDelay: DelayNode;
  /** the bass tone's sub level (Ed's 125% carries over to the sub here) */
  subLevel: () => number;
}

export const HYPER_STYLE_NOTES: Record<HyperStyle, string> = {
  autonomic: 'Half-time drums with space, deep rolling sub, washed hanging chords, slowly evolving loops',
  intelligent: 'Rolling chopped break low in the mix, lush pads, long jazzy chords, the warm synthwave bass',
  dubtechno: 'Half-time, echoing chord stabs smeared through long delays, steady sub, dark and spacious',
  ambient: 'The kit thins to shaker and ride at full tempo, over the sub and big pads',
};

/** The synthwave's bassline figure, played in half time over two bars: [step, length, semitones]. */
const HALF_TIME_BASSLINE: [number, number, number][][] = [
  [[0, 12, 0], [12, 4, 0]],
  [[0, 10, 0], [12, 4, 0]],
];

/** Ninth chords (and an eleventh or sharp eleventh for the jazzier voicing), above the root, semitones. */
function voicing(c: Chord, jazzy: boolean): number[] {
  const minor = c.tones[1] === 3;
  const base = [c.tones[1], c.tones[2], seventh(c), 14];
  return jazzy ? [...base, minor ? 17 : 18] : base;
}

export class HyperGear {
  /** the part levels for what is being laid now */
  private m: MusicMix = { drums: 1, bass: 1, chords: 1, lead: 1, fx: 1 };
  /** the break's own low-pass, which keeps it low in the mix */
  private breakBus: BiquadFilterNode;
  private dubFilter: BiquadFilterNode;

  constructor(private k: HyperKit) {
    const ctx = k.ctx;
    this.breakBus = ctx.createBiquadFilter();
    this.breakBus.type = 'lowpass';
    this.breakBus.frequency.value = 4200;
    this.breakBus.Q.value = 0.5;
    this.breakBus.connect(k.drums);
    // The dub echo: long feedback through a band-pass, so each repeat is darker and thinner.
    const fb = ctx.createGain();
    fb.gain.value = 0.62;
    this.dubFilter = ctx.createBiquadFilter();
    this.dubFilter.type = 'bandpass';
    this.dubFilter.frequency.value = 900;
    this.dubFilter.Q.value = 0.7;
    k.dubDelay.connect(this.dubFilter);
    this.dubFilter.connect(fb);
    fb.connect(k.dubDelay);
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    this.dubFilter.connect(wet);
    wet.connect(k.pumped);
    wet.connect(k.reverb);
  }

  /** The chord for a bar: the song's sections, four bars a chord (two for the jazzier style). */
  chordFor(bar: number, style: HyperStyle): Chord {
    if (style === 'intelligent') return [A, B][Math.floor(bar / 16) % 2].chords[Math.floor(bar / 2) % 8];
    return [A, B][Math.floor(bar / 32) % 2].chords[(Math.floor(bar / 4) * 2) % 8];
  }

  /** One bar of the style. `bar` counts bars since hyperspace began. */
  bar(p: BarPlan, bar: number, style: HyperStyle): void {
    this.m = this.k.mix();
    const at = (s: number) => stepTime(p, s);
    const len = p.end - p.beats[0];
    const chord = this.chordFor(bar, style);
    const half = HALF_TIME_BASSLINE[bar % 2];
    switch (style) {
      case 'autonomic': {
        // Half time: the kick on the one, the snare on three, a second kick every other bar.
        this.kick(at(0), 1);
        if (bar % 2 === 1) this.kick(at(10), 0.7);
        this.snare(at(8), 0.75);
        if (bar % 4 === 3) this.rim(at(14));
        // Ghost hats whose pattern changes every eight bars, the filter breathing over sixteen.
        const masks = [[2, 6, 10, 14], [2, 5, 10, 13], [2, 6, 7, 10, 14, 15], [3, 6, 11, 14]];
        const hatFreq = 7000 + 2500 * Math.sin((bar / 16) * Math.PI * 2);
        for (const s of masks[Math.floor(bar / 8) % masks.length]) this.hat(at(s), 0.32, false, hatFreq);
        if (bar % 4 === 1) this.hat(at(12), 0.3, true, hatFreq);
        this.rollingSub(chord, p, half, 0.3, bar % 4 === 3);
        if (bar % 2 === 0) this.hanging(chord, at(0), len * 2, 0.055);
        this.pad(chord, at(0), len, 0.016, 700, 0.6, false);
        if (bar % 4 === 2) this.pluck(chord, p, [0, 3, 7], bar);
        break;
      }
      case 'intelligent': {
        this.rollingBreak(p, bar);
        for (const s of [0, 4, 8, 12]) this.ride(at(s), s === 0 ? 0.8 : 0.55);
        this.k.bass(chord, [[0, 6, 0], [6, 2, 0], [8, 5, 0], [14, 2, 0]], bar % 2 === 1);
        if (bar % 2 === 0) this.pad(chord, at(0), len * 2, 0.045, 1700, 0.9, true);
        if (bar % 8 === 4) this.pluck(chord, p, [0, 4, 8, 12], bar);
        break;
      }
      case 'dubtechno': {
        this.kick(at(0), 1);
        if (bar % 2 === 1) this.kick(at(11), 0.6);
        this.snare(at(8), 0.55);
        for (const s of [2, 6, 10, 14]) this.hat(at(s), 0.28, false, 8500);
        for (let s = 0; s < 16; s++) if (s % 2 === 1) this.shaker(at(s), 0.12);
        this.rollingSub(chord, p, bar % 4 === 3 ? [[0, 8, 0], [8, 8, 0]] : [[0, 16, 0]], 0.3, false);
        // The stabs on the off-beats; the echo's filter wanders slowly over sixteen bars.
        const cutoff = 1300 + 900 * Math.sin((bar / 16) * Math.PI * 2);
        this.dubFilter.frequency.setTargetAtTime(cutoff * 0.7, at(0), 1);
        for (const s of bar % 2 === 0 ? [3, 10] : [3, 7, 10]) this.dubStab(chord, at(s), cutoff);
        this.pad(chord, at(0), len, 0.014, 500, 0.8, false);
        break;
      }
      case 'ambient': {
        for (let s = 0; s < 16; s++) this.shaker(at(s), s % 2 === 0 ? 0.2 : 0.11);
        for (const s of [0, 4, 8, 12]) this.ride(at(s), s % 8 === 0 ? 0.75 : 0.5);
        this.rollingSub(chord, p, [[0, 16, 0]], 0.3, false);
        if (bar % 2 === 0) {
          this.pad(chord, at(0), len * 2, 0.06, 1200, 1.2, false);
          this.shimmer(chord, at(0), len * 2);
        }
        if (bar % 4 === 1) this.pluck(chord, p, [0, 6, 12], bar);
        break;
      }
    }
  }

  // --- Into and out of hyperspace -----------------------------------------------------------------

  /** A soft lift through one bar: a slow filtered swell, no snare roll; quieter than the drop's riser. */
  lift(p: BarPlan, to: AudioNode): void {
    const fx = this.k.mix().fx;
    if (fx <= 0) return;
    const ctx = this.k.ctx;
    const t0 = p.beats[0];
    const t1 = p.end;
    const src = this.noiseSrc(t0, t1 - t0 + 0.4);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2.5;
    bp.frequency.setValueAtTime(220, t0);
    bp.frequency.exponentialRampToValueAtTime(5200, t1);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.2 * fx, t1);
    gain.gain.exponentialRampToValueAtTime(0.0001, t1 + 0.35);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(to);
    gain.connect(this.k.reverb);
  }

  /** The first downbeat in hyperspace: a deep swell under a wash of reverb, no crash. */
  arrive(t: number): void {
    const fx = this.k.mix().fx;
    if (fx <= 0) return;
    const ctx = this.k.ctx;
    const osc = ctx.createOscillator();
    this.k.made(1);
    osc.frequency.setValueAtTime(55, t);
    osc.frequency.exponentialRampToValueAtTime(41, t + 2.4);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.4 * fx, t + 0.25);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 2.5);
    osc.connect(gain);
    gain.connect(this.k.drums);
    osc.start(t);
    osc.stop(t + 2.6);
    const wash = this.noiseHit(t, 2.2, 3000, 'lowpass', 0.05 * fx, this.k.reverb);
    wash.connect(this.k.drums);
  }

  /** The echoes in time with the tempo. */
  setTempo(step: number, t: number): void {
    this.k.dubDelay.delayTime.setTargetAtTime(step * 3, t, 0.05);
  }

  // --- Drums --------------------------------------------------------------------------------------

  private kick(t: number, level: number): void {
    const ctx = this.k.ctx;
    const l = level * this.m.drums;
    if (l <= 0) return;
    const osc = ctx.createOscillator();
    this.k.made(1);
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(130, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.1);
    gain.gain.setValueAtTime(0.95 * l, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    osc.connect(gain);
    gain.connect(this.k.drums);
    osc.start(t);
    osc.stop(t + 0.48);
    const g = this.k.pumped.gain;
    g.setValueAtTime(0.5, t);
    g.linearRampToValueAtTime(1, t + 0.35);
  }

  /** A soft snare with a long tail into the reverb. */
  private snare(t: number, level: number): void {
    const l = level * this.m.drums;
    if (l <= 0) return;
    const crack = this.noiseHit(t, 0.22, 1700, 'bandpass', 0.42 * l, this.k.drums, 0.7);
    crack.connect(this.k.reverb);
    const body = this.k.ctx.createOscillator();
    this.k.made(1);
    const gain = this.k.ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(190, t);
    body.frequency.exponentialRampToValueAtTime(150, t + 0.1);
    gain.gain.setValueAtTime(0.25 * l, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    body.connect(gain);
    gain.connect(this.k.drums);
    body.start(t);
    body.stop(t + 0.16);
  }

  private rim(t: number): void {
    const l = this.m.drums;
    if (l <= 0) return;
    const click = this.noiseHit(t, 0.03, 1900, 'bandpass', 0.22 * l, this.k.drums, 4);
    click.connect(this.k.delay);
  }

  private hat(t: number, level: number, open: boolean, freq = 9000): void {
    const l = level * this.m.drums;
    if (l > 0) this.noiseHit(t, open ? 0.16 : 0.03, freq, 'highpass', l * 0.12, this.k.drums);
  }

  private shaker(t: number, level: number): void {
    const l = level * this.m.drums;
    if (l > 0) this.noiseHit(t, 0.05, 7000, 'bandpass', l * 0.22, this.k.drums, 1.1);
  }

  private ride(t: number, level: number): void {
    const l = level * this.m.drums;
    if (l > 0) this.noiseHit(t, 0.45, 6200, 'bandpass', l * 0.06, this.k.drums, 2.5);
  }

  /** A rolling chopped break, full time, kept low by its own filter: kicks, snares and ghosts that move round over four bars. */
  private rollingBreak(p: BarPlan, bar: number): void {
    const l = this.m.drums * 0.55;
    if (l <= 0) return;
    const at = (s: number) => stepTime(p, s);
    const v = bar % 4;
    const kicks = v === 3 ? [0, 2, 11] : v === 1 ? [0, 10, 11] : [0, 2, 10];
    const snares = v === 3 ? [4, 7, 12, 14, 15] : [4, 12];
    const ghosts = v === 2 ? [6, 9, 13, 15] : [7, 9, 14];
    const ctx = this.k.ctx;
    for (const s of kicks) {
      const t = at(s);
      const osc = ctx.createOscillator();
      this.k.made(1);
      const gain = ctx.createGain();
      osc.frequency.setValueAtTime(170, t);
      osc.frequency.exponentialRampToValueAtTime(50, t + 0.07);
      gain.gain.setValueAtTime(0.9 * l, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(gain);
      gain.connect(this.breakBus);
      osc.start(t);
      osc.stop(t + 0.27);
    }
    for (const s of snares) this.noiseHit(at(s), 0.15, 1900, 'bandpass', 0.5 * l * (s === 4 || s === 12 ? 1 : 0.6), this.breakBus, 0.8);
    for (const s of ghosts) this.noiseHit(at(s), 0.05, 2300, 'bandpass', 0.14 * l, this.breakBus, 0.9);
    for (let s = 0; s < 16; s += 2) this.noiseHit(at(s), 0.025, 9000, 'highpass', (s % 4 === 2 ? 0.1 : 0.05) * l, this.breakBus);
  }

  // --- Bass ---------------------------------------------------------------------------------------

  /**
   * A deep sub that rolls: one sine for the whole bar gliding from note to note, with a soft dip at each
   * new note, and an octave above it so a phone hears it. `slide` drops the last note a fourth, as the
   * synthwave's bass does.
   */
  private rollingSub(chord: Chord, p: BarPlan, notes: [number, number, number][], level: number, slide: boolean): void {
    const l = level * this.m.bass * this.k.subLevel();
    if (l <= 0) return;
    const ctx = this.k.ctx;
    const t0 = p.beats[0];
    const t1 = p.end;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.connect(this.k.pumped);
    const oscs = [ctx.createOscillator(), ctx.createOscillator()];
    this.k.made(2);
    oscs[1].type = 'triangle';
    const octave = ctx.createGain();
    octave.gain.value = 0.12;
    oscs[0].connect(gain);
    oscs[1].connect(octave);
    octave.connect(gain);
    notes.forEach(([s, n, off], i) => {
      const t = stepTime(p, s);
      const end = stepTime(p, s + n);
      let f = hz(chord.root + off);
      if (slide && i === notes.length - 1) f *= 0.75;
      oscs[0].frequency.setTargetAtTime(f, t, 0.03);
      oscs[1].frequency.setTargetAtTime(f * 2, t, 0.03);
      if (i === 0) {
        oscs[0].frequency.setValueAtTime(f, t);
        oscs[1].frequency.setValueAtTime(f * 2, t);
      }
      gain.gain.setTargetAtTime(l * 0.7, t, 0.01);
      gain.gain.setTargetAtTime(l, t + 0.02, 0.06);
      gain.gain.setTargetAtTime(l * 0.85, Math.max(t + 0.05, end - 0.05), 0.05);
    });
    gain.gain.setTargetAtTime(0.0001, t1 - 0.02, 0.02);
    for (const o of oscs) {
      o.start(t0);
      o.stop(t1 + 0.12);
    }
  }

  // --- Chords and colour --------------------------------------------------------------------------

  /** A wide pad: two detuned saws a voice through a low-pass that drifts, slow to rise, slow to go. */
  private pad(chord: Chord, t: number, length: number, level: number, bright: number, attack: number, jazzy: boolean): void {
    const l = level * this.m.chords;
    if (l <= 0) return;
    const ctx = this.k.ctx;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.6;
    lp.frequency.setValueAtTime(bright * 0.5, t);
    lp.frequency.linearRampToValueAtTime(bright, t + length * 0.5);
    lp.frequency.linearRampToValueAtTime(bright * 0.6, t + length);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(l, t + attack);
    gain.gain.setValueAtTime(l, t + length - 0.1);
    gain.gain.linearRampToValueAtTime(0.0001, t + length + 1.2);
    lp.connect(gain);
    gain.connect(this.k.pumped);
    gain.connect(this.k.reverb);
    const notes = voicing(chord, jazzy);
    for (const x of notes) {
      for (const detune of [-8, 7]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = hz(chord.root + 24 + x);
        osc.detune.value = detune;
        const v = ctx.createGain();
        v.gain.value = 1 / Math.sqrt(notes.length);
        osc.connect(v);
        v.connect(lp);
        osc.start(t);
        osc.stop(t + length + 1.3);
      }
    }
    this.k.made(notes.length * 2);
  }

  /** A chord struck softly and left hanging in the reverb: sine and triangle, fading over two bars. */
  private hanging(chord: Chord, t: number, length: number, level: number): void {
    const l = level * this.m.chords;
    if (l <= 0) return;
    const ctx = this.k.ctx;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(l, t + 0.35);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, l * 0.15), t + length);
    gain.gain.linearRampToValueAtTime(0.0001, t + length + 0.4);
    const send = ctx.createGain();
    send.gain.value = 2.2;
    gain.connect(this.k.pumped);
    gain.connect(send);
    send.connect(this.k.reverb);
    const notes = voicing(chord, false);
    for (const x of notes) {
      for (const [type, mult, lv] of [['sine', 1, 1], ['triangle', 2, 0.12]] as const) {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = hz(chord.root + 36 + x) * mult;
        const v = ctx.createGain();
        v.gain.value = lv / notes.length;
        osc.connect(v);
        v.connect(gain);
        osc.start(t);
        osc.stop(t + length + 0.5);
      }
    }
    this.k.made(notes.length * 2);
  }

  /** A short minor-seventh stab through a band-pass, mostly heard as its echoes. */
  private dubStab(chord: Chord, t: number, cutoff: number): void {
    const l = this.m.chords;
    if (l <= 0) return;
    const ctx = this.k.ctx;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.4;
    bp.frequency.value = cutoff;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.09 * l, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    bp.connect(gain);
    const dry = ctx.createGain();
    dry.gain.value = 0.5;
    gain.connect(dry);
    dry.connect(this.k.pumped);
    gain.connect(this.k.dubDelay);
    const notes = [0, chord.tones[1], chord.tones[2], seventh(chord)];
    for (const x of notes) {
      for (const detune of [-6, 6]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = hz(chord.root + 36 + x);
        osc.detune.value = detune;
        osc.connect(bp);
        osc.start(t);
        osc.stop(t + 0.18);
      }
    }
    this.k.made(notes.length * 2);
  }

  /** A high, quiet sine shimmer an octave over the pad. */
  private shimmer(chord: Chord, t: number, length: number): void {
    const l = this.m.chords * 0.018;
    if (l <= 0) return;
    const ctx = this.k.ctx;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(l, t + 1.5);
    gain.gain.setValueAtTime(l, t + length - 0.2);
    gain.gain.linearRampToValueAtTime(0.0001, t + length + 1);
    gain.connect(this.k.reverb);
    gain.connect(this.k.pumped);
    for (const x of [chord.tones[2], 14]) {
      const osc = ctx.createOscillator();
      osc.frequency.value = hz(chord.root + 48 + x);
      osc.connect(gain);
      osc.start(t);
      osc.stop(t + length + 1.1);
    }
    this.k.made(2);
  }

  /** A few soft plucked notes up the pentatonic from the chord, into the echo. */
  private pluck(chord: Chord, p: BarPlan, steps: number[], bar: number): void {
    const l = this.m.lead * 0.05;
    if (l <= 0) return;
    const ctx = this.k.ctx;
    const home = SCALE.findIndex((m) => m % 12 === chord.root % 12 && m >= 64);
    const start = home < 0 ? 4 : home;
    const shape = [[0, 2, 1, 3], [0, 1, 2, 4], [2, 1, 0, 1]][Math.floor(bar / 8) % 3];
    steps.forEach((s, i) => {
      const t = stepTime(p, s);
      const midi = SCALE[Math.min(SCALE.length - 1, start + shape[i % shape.length])];
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = hz(midi);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(l, t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
      osc.connect(gain);
      gain.connect(this.k.pumped);
      gain.connect(this.k.delay);
      osc.start(t);
      osc.stop(t + 0.62);
      this.k.made(1);
    });
  }

  // --- Plumbing -----------------------------------------------------------------------------------

  private noiseSrc(t: number, dur: number): AudioBufferSourceNode {
    const src = this.k.ctx.createBufferSource();
    src.buffer = this.k.noise;
    src.loop = true;
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur);
    this.k.made(1);
    return src;
  }

  private noiseHit(t: number, decay: number, freq: number, type: BiquadFilterType, level: number, to: AudioNode, q = 0.7): AudioNode {
    const ctx = this.k.ctx;
    const src = this.noiseSrc(t, decay + 0.02);
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + decay);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(to);
    return gain;
  }
}
