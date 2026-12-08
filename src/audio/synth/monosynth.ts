// Ported from Ed's game witch (trepkasound/witch, branch claude/synth-lab, src/platform/audio/), 2026-12-08 (Ed, questions 532/533).
// A simple "analog" synth (witch's synth lab; its composer, 2026-12-03): two oscillators (sine, saw, square, pulse or white
// noise; band-limited, on the audio thread) with their own levels, osc 2 tuned in semitones and a detune pulling them apart,
// drive, a resonant low-pass filter (12 or 24 dB an octave), distortion, ADSR envelopes for the volume and the cutoff, glide,
// two LFOs to the pitch, the detune, the cutoff and the pulse width, a chorus, and the volume. Mono (one voice, the last note
// held wins) or poly (five voices). No limiter or compressor: the volume's top is a gain of 0.3, for headroom.
//
// Night Factor's changes: `note()` lays a whole note (start and length) at a time on the audio clock, so the soundtrack can
// lay its bars ahead; the worklet is loaded once a context (`loadSynthWorklet`); noteOn/noteOff stay for playing live.
import { SYNTH_OSC_WORKLET } from './monosynthWorklet';
import { INIT_PATCH, type SynthPatch } from './monosynthPatch';
import { clamp, Lfo } from './monosynthParts';
import { Voice } from './monosynthVoice';
import { Chorus } from './monosynthChorus';

export { INIT_PATCH, WAVES, type LfoShape, type SynthPatch, type Wave } from './monosynthPatch';

/** The volume knob's top, as a gain. */
export const VOLUME_TOP = 0.3;
/** Voices when poly. */
export const POLY_VOICES = 5;

const loaded = new WeakMap<BaseAudioContext, Promise<void>>();
/** The oscillators' code loaded on a context's audio thread, once (a second registration would fail). */
export function loadSynthWorklet(ctx: BaseAudioContext): Promise<void> {
  let p = loaded.get(ctx);
  if (!p) {
    const url = URL.createObjectURL(new Blob([SYNTH_OSC_WORKLET], { type: 'application/javascript' }));
    p = ctx.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url));
    loaded.set(ctx, p);
  }
  return p;
}

/** How a laid-ahead note is played (see `Monosynth.note`). */
export interface NoteOptions {
  /** semitones to slide over the note's last `slideFor` seconds (default its whole length) */
  slide?: number;
  slideFor?: number;
  /** semitones away to start, bending to the note over `bendFor` seconds (default 0.08) */
  bendIn?: number;
  bendFor?: number;
  /** the cutoff times this */
  bright?: number;
  /** mono: glide from the note before, its envelopes kept running if the patch is legato */
  legato?: boolean;
}

export class Monosynth {
  patch: SynthPatch = { ...INIT_PATCH };
  private voices: Voice[] = [];
  private lfo1: Lfo;
  private lfo2: Lfo;
  /** the voices' sum, into the chorus (when on) or straight to the volume */
  private bus: GainNode;
  private chorus: Chorus | null = null;
  /** the volume; connect it on to wherever the synth should play */
  readonly out: GainNode;
  /** notes held (mono: the last the one sounding) */
  private held: number[] = [];
  private bend = 0;
  private modWheel = 0;
  private ready = false;
  private applied = false;

  constructor(readonly ctx: BaseAudioContext, destination?: AudioNode) {
    this.bus = ctx.createGain();
    this.out = ctx.createGain();
    this.lfo1 = new Lfo(ctx);
    this.lfo2 = new Lfo(ctx);
    this.bus.connect(this.out);
    if (destination) this.out.connect(destination);
  }

  /** The oscillators' code loaded on the audio thread; call (and await) once before playing. */
  async start(): Promise<void> {
    if (this.ready) return;
    await loadSynthWorklet(this.ctx);
    this.ready = true;
    this.setPatch(this.patch);
  }

  /** Started at once: only once `loadSynthWorklet` has resolved for this context. */
  startLoaded(): void {
    if (this.ready) return;
    this.ready = true;
    this.setPatch(this.patch);
  }

  /** LFO 1's rate changed at `t` (a wobble in time with the beat; Night Factor's addition). */
  lfoRateAt(hz: number, t: number): void {
    this.lfo1.osc.frequency.setValueAtTime(clamp(hz, 0.01, 40), t);
  }

  get voiceCount(): number {
    return this.voices.length;
  }

  /** A patch on (all of it, at once). */
  setPatch(p: SynthPatch): void {
    const wasPoly = this.patch.poly;
    this.patch = { ...p };
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const k = this.applied ? 0.01 : 0.0005;
    this.applied = true;
    if (wasPoly !== p.poly) this.allOff();
    const want = p.poly ? POLY_VOICES : 1;
    while (this.voices.length > want) this.voices.pop()!.dispose();
    while (this.voices.length < want) this.voices.push(new Voice(this.ctx, this.bus, [this.lfo1, this.lfo2]));
    for (const v of this.voices) v.setPatch(this.patch, this.bend, k);
    this.lfo1.set(p.lfoShape, p.lfoRate, p.lfoPitch + this.modWheel * 50, p.lfoCoarse, p.lfoDetune, p.lfoCutoff, p.lfoWidth, t, k);
    this.lfo2.set(p.lfo2Shape, p.lfo2Rate, p.lfo2Pitch, p.lfo2Coarse, p.lfo2Detune, p.lfo2Cutoff, p.lfo2Width, t, k);
    this.setChorus(p, t);
    this.out.gain.setTargetAtTime(clamp(p.volume, 0, 1) * VOLUME_TOP, t, k);
  }

  private setChorus(p: SynthPatch, t: number): void {
    if (p.chorus && !this.chorus) {
      this.bus.disconnect();
      this.chorus = new Chorus(this.ctx, this.out);
      this.bus.connect(this.chorus.input);
    } else if (!p.chorus && this.chorus) {
      this.bus.disconnect();
      this.chorus.dispose();
      this.chorus = null;
      this.bus.connect(this.out);
    }
    this.chorus?.set(p.chorusMix, p.chorusWidth, t);
  }

  /**
   * A whole note laid ahead: `midi` from `t` for `seconds`, at `velocity` (0-1). Options: `slide` semitones over the note's
   * last `slideFor` seconds (a bass's slide down), `bright` scaling the cutoff, `legato` keeping the envelopes running from
   * the note before (mono). Mono notes must be laid in time order; poly takes the voice free soonest.
   */
  note(midi: number, t: number, seconds: number, velocity = 1, o: NoteOptions = {}): void {
    if (!this.ready) return;
    const v = this.patch.poly ? this.freeVoice(t) : this.voices[0];
    const legato = !!o.legato && !this.patch.poly;
    v.play(midi, velocity, legato, legato && this.patch.legato, t, o.bright ?? 1);
    if (o.bendIn) v.bendIn(o.bendIn, t, o.bendFor ?? 0.08);
    if (o.slide) {
      const len = Math.min(seconds, o.slideFor ?? seconds);
      v.slide(o.slide, t + seconds - len, len);
    }
    v.release(t + seconds);
  }

  /** Poly, laid ahead: the voice quiet soonest by `t`, else the one that started first. */
  private freeVoice(t: number): Voice {
    const free = this.voices.filter((v) => v.freeAt <= t).sort((a, b) => a.freeAt - b.freeAt);
    if (free.length) return free[0];
    return [...this.voices].sort((a, b) => a.startedAt - b.startedAt)[0];
  }

  /** Live: a note on now. */
  noteOn(note: number, velocity = 1): void {
    if (!this.ready) return;
    const legato = this.held.length > 0;
    this.held = this.held.filter((n) => n !== note);
    this.held.push(note);
    if (!this.patch.poly) {
      this.voices[0].play(note, velocity, legato, legato && this.patch.legato);
      return;
    }
    const same = this.voices.find((v) => v.note === note);
    (same ?? this.freeVoice(this.ctx.currentTime)).play(note, velocity, legato, false);
  }

  /** Live: a note off now. */
  noteOff(note: number): void {
    if (!this.ready) return;
    const was = this.held[this.held.length - 1];
    this.held = this.held.filter((n) => n !== note);
    if (this.patch.poly) {
      this.voices.find((x) => x.note === note && x.releasedAt < 0)?.release();
      return;
    }
    if (note !== was) return;
    const back = this.held[this.held.length - 1];
    const v = this.voices[0];
    if (back !== undefined) {
      v.play(back, 1, true, this.patch.legato); // (an earlier note still held: back to it)
      return;
    }
    v.release();
  }

  /** Every note off at once (a panic). */
  allOff(): void {
    this.held = [];
    for (const v of this.voices) if (v.note !== null && v.releasedAt < 0) v.release();
  }

  /** Pitch bend (-1 to 1: two semitones each way) and the mod wheel (0-1: up to 50 cents' more vibrato from LFO 1). */
  setBend(x: number): void {
    this.bend = clamp(x, -1, 1);
    for (const v of this.voices) v.setBend(this.bend);
  }
  setModWheel(x: number): void {
    this.modWheel = clamp(x, 0, 1);
    this.lfo1.fine.gain.setTargetAtTime(this.patch.lfoPitch + this.modWheel * 50, this.ctx.currentTime, 0.02);
  }

  /** Taken apart: every voice stopped, so it costs nothing more. */
  dispose(): void {
    for (const v of this.voices) v.dispose();
    this.voices = [];
    this.chorus?.dispose();
    this.out.disconnect();
  }
}
