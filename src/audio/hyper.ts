/**
 * Hyperspace music (Ed, 2026-12-07): the layer past the number ten billion (a billion until 2026-12-10, a trillion for a few hours that day), where the city sinks into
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
 * Ed found those four too close to Liquid, so four further away (2026-12-07):
 * - sequencer: Berlin school. A sequencer bass in sixteenths through a slowly opening filter, a high
 *   arpeggio answering it, choir swells, and only a soft kick on each beat: a pulse, not a groove.
 * - cinematic: a synth film score. Brassy analogue swells, a slow FM bell melody, a heartbeat, a drone; no kit.
 * - minimal: 70s minimalism. Mallet figures of twelve and sixteen sixteenths interlocking, one shifting a
 *   step every eight bars, over a sub pulse on the beats.
 * - spacedisco: space disco in half time. Four to the floor at half the tempo, the synthwave's bass
 *   jumping octaves, sparkling arpeggios, string-machine stabs.
 * Any of them can take the modal lift: A Dorian or A Lydian instead of A minor (src/audio/harmony.ts).
 *
 * Every note is laid on a bar plan (src/audio/tempo.ts), like the other gears.
 */
import type { Kit } from './dnb';
import { musicVar, traceNote } from './musicVar';
import { type Chord, hz, type Mode, MODE_SECTIONS, modeExtensions, modeScale, SCALE } from './harmony';
import { type BarPlan, type HyperStyle, type MusicMix, stepTime } from './tempo';

export interface HyperKit extends Omit<Kit, 'lead'> {
  /** a second, long echo with a filter in its loop, for the dub stabs */
  dubDelay: DelayNode;
  /** the bass tone's sub level (Ed's 125% carries over to the sub here) */
  subLevel: () => number;
  /** the bass tone's brightness (it scales the sequencer bass's filter) */
  bright: () => number;
  /** Liquid's drums (kit and pattern) for this bar, into hyperspace's bus at their city level */
  liquidDrums: (p: BarPlan, bar: number) => void;
}

export const HYPER_STYLE_NOTES: Record<HyperStyle, string> = {
  autonomic: 'Half-time drums with space, deep rolling sub, washed hanging chords, slowly evolving loops',
  intelligent: 'Rolling chopped break low in the mix, lush pads, long jazzy chords, the warm synthwave bass',
  dubtechno: 'Half-time, echoing chord stabs smeared through long delays, steady sub, dark and spacious',
  ambient: 'The kit thins to shaker and ride at full tempo, over the sub and big pads',
  sequencer: 'Berlin school: a sequencer bass in sixteenths, an answering arpeggio, choir swells, a soft kick on the beat',
  cinematic: 'A film score: brassy analogue swells, a slow bell melody, a heartbeat, a drone; no kit',
  minimal: 'Interlocking mallet figures that drift against each other over a sub pulse; no drum & bass at all',
  spacedisco: 'Half-time four to the floor, the bass jumping octaves, sparkling arpeggios, string stabs',
};

/** The synthwave's bassline figure, played in half time over two bars: [step, length, semitones]. */
const HALF_TIME_BASSLINE: [number, number, number][][] = [
  [[0, 12, 0], [12, 4, 0]],
  [[0, 10, 0], [12, 4, 0]],
];

/** Ninth chords in the mode (and an eleventh or sharp eleventh for the jazzier voicing), above the root, semitones. */
function voicing(c: Chord, jazzy: boolean, mode: Mode): number[] {
  const minor = c.tones[1] === 3;
  const { seventh, ninth } = modeExtensions(c, mode);
  const base = [c.tones[1], c.tones[2], seventh, ninth];
  return jazzy ? [...base, minor ? 17 : 18] : base;
}

export class HyperGear {
  /** the part levels for what is being laid now */
  private m: MusicMix = { drums: 1, bass: 1, chords: 1, lead: 1, fx: 1 };
  /** the mode for what is being laid now, and its notes for melodies */
  private mode: Mode = 'minor';
  private scale: number[] = SCALE;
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
  chordFor(bar: number, style: HyperStyle, mode: Mode = this.mode): Chord {
    const [A, B] = MODE_SECTIONS[mode];
    if (style === 'intelligent' || style === 'spacedisco') return [A, B][Math.floor(bar / 16) % 2].chords[Math.floor(bar / 2) % 8];
    return [A, B][Math.floor(bar / 32) % 2].chords[(Math.floor(bar / 4) * 2) % 8];
  }

  /** One bar of the style. `bar` counts bars since hyperspace began. */
  bar(p: BarPlan, bar: number, style: HyperStyle, mode: Mode = 'minor'): void {
    this.m = this.k.mix();
    this.mode = mode;
    this.scale = mode === 'minor' ? SCALE : modeScale(mode, 55, 79);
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
      case 'sequencer': {
        // Berlin school: the sequencer bass in sixteenths, a high arpeggio answering it, choir swells,
        // over Liquid's kit (Ed, 2026-12-08: "change to the liquid drums", then "a bigger kick and a bit
        // more IDM-y and funky, but maybe with a steady sub-kick"); it replaced the soft kick and open hat.
        this.k.liquidDrums(p, bar);
        this.seqBass(chord, p, bar);
        // (?musicvar=seqvary: every other 32 bars the arpeggio in eighths rather than dotted eighths)
        if (bar % 2 === 1 || bar % 16 >= 8) this.arp(chord, p, bar, musicVar('seqvary') && Math.floor(bar / 32) % 2 === 1 ? 2 : 3, 0.035);
        if (bar % 4 === 0) this.choir(chord, at(0), len * 4, 0.05);
        this.rollingSub(chord, p, [[0, 16, 0]], 0.16, false);
        break;
      }
      case 'cinematic': {
        // No kit: a slow heartbeat, brassy swells, a bell melody, a drone underneath.
        this.heartbeat(at(0), 1);
        this.heartbeat(at(3), 0.55);
        if (bar % 2 === 0) this.brass(chord, at(0), len * 2, 0.05);
        if (bar % 2 === 1) this.bellLine(chord, p, bar);
        this.rollingSub(chord, p, [[0, 16, 0]], 0.26, false);
        if (bar % 4 === 0) this.choir(chord, at(0), len * 4, 0.025);
        break;
      }
      case 'minimal': {
        // Interlocking mallet figures of different lengths, one shifting a step against the others every
        // eight bars, over a sub pulse on the beats.
        this.mallets(chord, p, bar);
        for (let s = 0; s < 16; s++) this.shaker(at(s), s % 4 === 2 ? 0.1 : 0.05);
        this.subPulse(chord, p, [0, 4, 8, 12], 0.32);
        if (bar % 4 === 0) this.pad(chord, at(0), len * 4, 0.02, 900, 1.5, false);
        break;
      }
      case 'spacedisco': {
        // Half time (four to the floor at half the tempo): kick on 0 and 8, clap on 8, open hats between,
        // the synthwave's bass jumping octaves, sparkling arpeggios and syncopated string stabs.
        this.kick(at(0), 0.9);
        this.kick(at(8), 0.9);
        this.clap(at(8));
        for (const s of [4, 12]) this.hat(at(s), 0.45, true, 8000);
        for (let s = 0; s < 16; s += 2) if (s % 4 !== 0) this.hat(at(s), 0.2, false);
        this.k.bass(chord, [[0, 2, 0], [4, 2, 12], [8, 2, 0], [12, 2, 12]], false);
        this.arp(chord, p, bar, 2, 0.03);
        for (const s of bar % 2 === 0 ? [6, 14] : [6, 10, 14]) this.strings(chord, at(s), at(s + 2) - at(s));
        if (bar % 2 === 0) this.pad(chord, at(0), len * 2, 0.022, 1400, 0.5, false);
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
    const notes = voicing(chord, jazzy, this.mode);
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
    const notes = voicing(chord, false, this.mode);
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
    const notes = [0, chord.tones[1], chord.tones[2], modeExtensions(chord, this.mode).seventh];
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
    const home = this.scale.findIndex((m) => m % 12 === chord.root % 12 && m >= 64);
    const start = home < 0 ? 4 : home;
    const shape = [[0, 2, 1, 3], [0, 1, 2, 4], [2, 1, 0, 1]][Math.floor(bar / 8) % 3];
    steps.forEach((s, i) => {
      const t = stepTime(p, s);
      const midi = this.scale[Math.min(this.scale.length - 1, start + shape[i % shape.length])];
      traceNote('pluck', midi, t, 0.6);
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

  // --- The new directions' instruments ------------------------------------------------------------

  /**
   * The sequencer bass: one saw and one square for the whole bar, a note every sixteenth on the chord's
   * root, octave, fifth, third and seventh, each struck and decaying, through a resonant low-pass whose
   * opening drifts slowly over sixteen bars (Ed's bass brightness scales it).
   */
  private seqBass(chord: Chord, p: BarPlan, bar: number): void {
    const l = 0.16 * this.m.bass;
    if (l <= 0) return;
    const ctx = this.k.ctx;
    const { seventh } = modeExtensions(chord, this.mode);
    const f = chord.tones[2];
    const t3 = chord.tones[1];
    let seq = bar % 4 === 3
      ? [0, 12, f, 12, 0, 12, seventh, 12, 0, 12, f, t3 + 12, f + 12, 12, seventh, f]
      : [0, 12, f, 12, 0, 12, seventh, 12, 0, 12, f, t3 + 12, 0, 12, f, 12];
    // (?musicvar=seqvary, question 706: every 16 bars the sequence takes another of three shapes on the same notes, the
    // third and the seventh changing places, then the octave jumping on the offbeats, so a long stay is not one loop)
    if (musicVar('seqvary')) {
      const shape = Math.floor(bar / 16) % 3;
      if (shape === 1) seq = seq.map((x) => (x === seventh ? t3 + 12 : x === t3 + 12 ? seventh : x));
      if (shape === 2) seq = seq.map((x, i) => (i % 4 === 2 ? x + 12 : i % 4 === 1 ? 0 : x));
    }
    const t0 = p.beats[0];
    const t1 = p.end;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 7;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    lp.connect(gain);
    gain.connect(this.k.pumped);
    const send = ctx.createGain();
    send.gain.value = 0.25;
    gain.connect(send);
    send.connect(this.k.delay);
    const oscs: [OscillatorType, number][] = [['sawtooth', 0], ['square', -7]];
    const nodes = oscs.map(([type, detune]) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.detune.value = detune;
      o.connect(lp);
      return o;
    });
    this.k.made(2);
    const base = (260 + 900 * (0.5 - 0.5 * Math.cos((bar / 16) * Math.PI * 2))) * this.k.bright();
    for (let s = 0; s < 16; s++) {
      const t = stepTime(p, s);
      const step = stepTime(p, s + 1) - t;
      const fr = hz(chord.root + 12 + seq[s]);
      for (const o of nodes) o.frequency.setValueAtTime(fr, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(l, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(l * 0.12, t + step * 0.92);
      lp.frequency.setValueAtTime(base * 3, t);
      lp.frequency.exponentialRampToValueAtTime(base, t + step * 0.8);
    }
    gain.gain.setValueAtTime(0.0001, t1);
    for (const o of nodes) {
      o.start(t0);
      o.stop(t1 + 0.02);
    }
  }

  /** A high arpeggio: one oscillator, a note every `every` sixteenths up and down the chord, into the echo. */
  private arp(chord: Chord, p: BarPlan, bar: number, every: number, level: number): void {
    const l = level * this.m.lead;
    if (l <= 0) return;
    const ctx = this.k.ctx;
    const v = voicing(chord, false, this.mode);
    const up = [0, ...v, 12 + v[0], 12 + v[1]];
    const order = bar % 2 === 0 ? up : [...up].reverse();
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    const sq = ctx.createOscillator();
    sq.type = 'square';
    const sqLevel = ctx.createGain();
    sqLevel.gain.value = 0.15;
    this.k.made(2);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, p.beats[0]);
    osc.connect(gain);
    sq.connect(sqLevel);
    sqLevel.connect(gain);
    gain.connect(this.k.pumped);
    gain.connect(this.k.delay);
    let i = 0;
    for (let s = 0; s < 16; s += every) {
      const t = stepTime(p, s);
      traceNote('arp', chord.root + 48 + order[i % order.length], t, stepTime(p, s + every) - t);
      const fr = hz(chord.root + 48 + order[i++ % order.length]);
      osc.frequency.setValueAtTime(fr, t);
      sq.frequency.setValueAtTime(fr, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(l, t + 0.003);
      gain.gain.exponentialRampToValueAtTime(l * 0.05, t + (stepTime(p, s + every) - t) * 0.9);
    }
    gain.gain.setValueAtTime(0.0001, p.end);
    for (const o of [osc, sq]) {
      o.start(p.beats[0]);
      o.stop(p.end + 0.02);
    }
  }

  /** A choir: saws through two vowel-like band-passes ("ah"), slow to swell, with a gentle vibrato. */
  private choir(chord: Chord, t: number, length: number, level: number): void {
    const l = level * this.m.chords;
    if (l <= 0) return;
    const ctx = this.k.ctx;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(l, t + 2);
    out.gain.setValueAtTime(l, t + length - 0.5);
    out.gain.linearRampToValueAtTime(0.0001, t + length + 1.5);
    out.connect(this.k.pumped);
    const send = ctx.createGain();
    send.gain.value = 1.6;
    out.connect(send);
    send.connect(this.k.reverb);
    const mix = ctx.createGain();
    for (const [f, q, g] of [[700, 3, 1], [1150, 4, 0.6], [2600, 5, 0.25]] as const) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f;
      bp.Q.value = q;
      const lv = ctx.createGain();
      lv.gain.value = g * 2.5;
      mix.connect(bp);
      bp.connect(lv);
      lv.connect(out);
    }
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 4.8;
    const depth = ctx.createGain();
    depth.gain.value = 7;
    lfo.connect(depth);
    this.k.made(1);
    const notes = [0, chord.tones[1], chord.tones[2], 12];
    for (const x of notes) {
      for (const d of [-9, 8]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = hz(chord.root + 24 + x);
        osc.detune.value = d;
        depth.connect(osc.detune);
        osc.connect(mix);
        osc.start(t);
        osc.stop(t + length + 1.6);
      }
    }
    lfo.start(t);
    lfo.stop(t + length + 1.6);
    this.k.made(notes.length * 2);
  }

  /** Brassy analogue swells: saws whose filter opens slowly and settles, with a vibrato that comes in late. */
  private brass(chord: Chord, t: number, length: number, level: number): void {
    const l = level * this.m.chords;
    if (l <= 0) return;
    const ctx = this.k.ctx;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 2;
    lp.frequency.setValueAtTime(250, t);
    lp.frequency.exponentialRampToValueAtTime(2400, t + 1.3);
    lp.frequency.exponentialRampToValueAtTime(1300, t + length);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(l, t + 0.9);
    gain.gain.setValueAtTime(l, t + length - 0.2);
    gain.gain.linearRampToValueAtTime(0.0001, t + length + 1.8);
    lp.connect(gain);
    gain.connect(this.k.pumped);
    const send = ctx.createGain();
    send.gain.value = 1.8;
    gain.connect(send);
    send.connect(this.k.reverb);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5.5;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(9, t + 1.5);
    lfo.connect(depth);
    this.k.made(1);
    const notes = [0, ...voicing(chord, false, this.mode).slice(0, 3)];
    for (const x of notes) {
      for (const d of [-6, 6]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = hz(chord.root + 24 + x);
        osc.detune.value = d;
        depth.connect(osc.detune);
        osc.connect(lp);
        osc.start(t);
        osc.stop(t + length + 1.9);
      }
    }
    lfo.start(t);
    lfo.stop(t + length + 1.9);
    this.k.made(notes.length * 2);
  }

  /** A slow bell melody: two long FM bell notes a bar, from the mode's notes near the chord. */
  private bellLine(chord: Chord, p: BarPlan, bar: number): void {
    const home = this.scale.findIndex((m) => m % 12 === chord.root % 12 && m >= 64);
    const start = home < 0 ? 4 : home;
    const shapes = [[2, 1], [4, 2], [1, 0], [3, 4]];
    const shape = shapes[Math.floor(bar / 4) % shapes.length];
    shape.forEach((d, i) => this.bell(this.scale[Math.min(this.scale.length - 1, start + d)] + 12, stepTime(p, i * 8)));
  }

  private bell(midi: number, t: number): void {
    const l = 0.06 * this.m.lead;
    if (l <= 0) return;
    const ctx = this.k.ctx;
    const f = hz(midi);
    const car = ctx.createOscillator();
    car.frequency.value = f;
    const mod = ctx.createOscillator();
    mod.frequency.value = f * 3.5;
    const idx = ctx.createGain();
    idx.gain.setValueAtTime(f * 2.2, t);
    idx.gain.exponentialRampToValueAtTime(f * 0.05, t + 1.6);
    mod.connect(idx);
    idx.connect(car.frequency);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(l, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0005, t + 3.2);
    car.connect(gain);
    gain.connect(this.k.pumped);
    gain.connect(this.k.delay);
    gain.connect(this.k.reverb);
    for (const o of [car, mod]) {
      o.start(t);
      o.stop(t + 3.3);
    }
    this.k.made(2);
  }

  /** A deep, soft thump: the heartbeat. */
  private heartbeat(t: number, level: number): void {
    const l = level * this.m.drums;
    if (l <= 0) return;
    const ctx = this.k.ctx;
    const osc = ctx.createOscillator();
    this.k.made(1);
    osc.frequency.setValueAtTime(75, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.18);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 300;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.85 * l, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this.k.drums);
    osc.start(t);
    osc.stop(t + 0.42);
  }

  /**
   * The minimalist mallets: a marimba figure twelve sixteenths long, a vibraphone figure sixteen long
   * that shifts one step against it every eight bars, and a glass note now and then; the figures run on
   * across bar lines, so their meeting points keep moving.
   */
  private mallets(chord: Chord, p: BarPlan, bar: number): void {
    const home = this.scale.findIndex((m) => m % 12 === chord.root % 12 && m >= 62);
    const start = home < 0 ? 4 : home;
    const deg = (d: number) => this.scale[Math.max(0, Math.min(this.scale.length - 1, start + d))];
    const marimba = [0, 2, 4, 2, 5, 4, 2, 4, 0, 2, 4, 5];
    const vibes = [0, -1, 2, -1, 4, -1, 2, -1, 5, -1, 4, -1, 7, -1, 4, -1];
    const shift = Math.floor(bar / 8) % 16;
    for (let s = 0; s < 16; s++) {
      const g = bar * 16 + s;
      const t = stepTime(p, s);
      const m = marimba[g % marimba.length];
      this.mallet(deg(m), t, 'marimba', s % 4 === 0 ? 1 : 0.7);
      const v = vibes[(g + shift) % vibes.length];
      if (v >= 0) this.mallet(deg(v) + 12, t, 'vibes', 0.6);
      if (g % 40 === 0 || g % 40 === 26) this.mallet(deg(4) + 24, t, 'glass', 0.5);
    }
  }

  private mallet(midi: number, t: number, kind: 'marimba' | 'vibes' | 'glass', level: number): void {
    const l = level * this.m.lead * (kind === 'marimba' ? 0.07 : kind === 'vibes' ? 0.035 : 0.03);
    if (l <= 0) return;
    const ctx = this.k.ctx;
    const f = hz(midi);
    const decay = kind === 'marimba' ? 0.32 : kind === 'vibes' ? 1.1 : 0.9;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(l, t + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0005, t + decay);
    gain.connect(this.k.pumped);
    if (kind !== 'marimba') gain.connect(this.k.reverb);
    // Two slightly apart sines beat against each other: the vibraphone's shimmer, a marimba's woody body.
    const parts: [number, OscillatorType][] =
      kind === 'marimba' ? [[1, 'sine'], [4, 'sine']] : kind === 'vibes' ? [[1, 'sine'], [1.006, 'sine']] : [[1, 'triangle'], [2.01, 'sine']];
    parts.forEach(([mult, type], i) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = f * mult;
      const v = ctx.createGain();
      v.gain.value = i === 0 ? 1 : kind === 'marimba' ? 0.15 : 0.6;
      if (kind === 'marimba' && i === 1) {
        v.gain.setValueAtTime(0.25, t);
        v.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
      }
      osc.connect(v);
      v.connect(gain);
      osc.start(t);
      osc.stop(t + decay + 0.02);
    });
    this.k.made(2);
  }

  /** A short sub note on each of these steps: a pulse rather than a line. */
  private subPulse(chord: Chord, p: BarPlan, steps: number[], level: number): void {
    const l = level * this.m.bass * this.k.subLevel();
    if (l <= 0) return;
    const ctx = this.k.ctx;
    const f = hz(chord.root);
    for (const s of steps) {
      const t = stepTime(p, s);
      const dur = (stepTime(p, s + 3) - t) * 0.9;
      const osc = ctx.createOscillator();
      osc.frequency.value = f;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(l, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(l * 0.3, t + dur);
      gain.gain.linearRampToValueAtTime(0.0001, t + dur + 0.03);
      osc.connect(gain);
      gain.connect(this.k.pumped);
      osc.start(t);
      osc.stop(t + dur + 0.05);
      this.k.made(1);
    }
  }

  /** A disco clap: three quick bursts of noise and a tail into the reverb. */
  private clap(t: number): void {
    const l = this.m.drums;
    if (l <= 0) return;
    for (const [dt, lv] of [[0, 0.3], [0.011, 0.25], [0.022, 0.4]] as const) {
      const g = this.noiseHit(t + dt, dt === 0.022 ? 0.18 : 0.012, 1250, 'bandpass', lv * l, this.k.drums, 0.9);
      if (dt === 0.022) g.connect(this.k.reverb);
    }
  }

  /** A short string-machine stab. */
  private strings(chord: Chord, t: number, len: number): void {
    const l = 0.05 * this.m.chords;
    if (l <= 0) return;
    const ctx = this.k.ctx;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2600;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(l, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(l * 0.4, t + len * 0.8);
    gain.gain.linearRampToValueAtTime(0.0001, t + len + 0.08);
    lp.connect(gain);
    gain.connect(this.k.pumped);
    gain.connect(this.k.reverb);
    const notes = [chord.tones[1], chord.tones[2], 12];
    for (const x of notes) {
      for (const d of [-10, 10]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = hz(chord.root + 36 + x);
        osc.detune.value = d;
        osc.connect(lp);
        osc.start(t);
        osc.stop(t + len + 0.1);
      }
    }
    this.k.made(notes.length * 2);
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
