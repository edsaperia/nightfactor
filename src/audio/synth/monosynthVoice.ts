// Ported from Ed's game witch (trepkasound/witch, branch claude/synth-lab, src/platform/audio/), 2026-12-08 (Ed, questions 532/533).
// One voice of the synth (monosynth.ts): the two oscillators (the worklet), drive, the filter, distortion and the amp, with
// their envelopes; the LFOs are the synth's, shared. One voice plays mono; poly plays five.
// Night Factor's change: every note and release takes a time (`t`, on the audio clock), so the music can lay a bar ahead; in
// witch they were always "now". Notes on one voice must be laid in time order.
import { WAVES, type SynthPatch } from './monosynthPatch';
import { clamp, hold, release, resonanceDb, Shaper, type Lfo } from './monosynthParts';

export class Voice {
  /** the note sounding or releasing (null: never played), when it started, when it was let go, and when it is quiet again */
  note: number | null = null;
  startedAt = 0;
  releasedAt = -1;
  freeAt = 0;
  private osc: AudioWorkletNode;
  private drive: Shaper;
  private dist: Shaper;
  private f1: BiquadFilterNode;
  private f2: BiquadFilterNode;
  private dc: BiquadFilterNode;
  private amp: GainNode;
  private patch!: SynthPatch;
  private playedYet = false;

  constructor(private ctx: BaseAudioContext, out: AudioNode, private lfos: Lfo[]) {
    this.osc = new AudioWorkletNode(ctx, 'nf-monosynth-osc', { numberOfInputs: 0, outputChannelCount: [1] });
    this.drive = new Shaper(ctx);
    this.dist = new Shaper(ctx);
    this.f1 = ctx.createBiquadFilter();
    this.f2 = ctx.createBiquadFilter();
    for (const f of [this.f1, this.f2]) f.type = 'lowpass';
    this.dc = ctx.createBiquadFilter();
    this.dc.type = 'highpass';
    this.dc.frequency.value = 12;
    this.dc.Q.value = -3; // (the distortion's lopsided curve leaves an offset: taken out)
    this.amp = ctx.createGain();
    this.amp.gain.value = 0;
    this.osc.connect(this.drive.input);
    this.dist.output.connect(this.dc);
    this.dc.connect(this.amp);
    this.amp.connect(out);
    for (const l of lfos) {
      l.pitch.connect(this.param('detune'));
      l.spread.connect(this.param('spread'));
      l.width.connect(this.param('width1'));
      l.width.connect(this.param('width2'));
      l.cut.connect(this.f1.detune);
      l.cut.connect(this.f2.detune);
    }
  }

  private param(name: string): AudioParam {
    return this.osc.parameters.get(name)!;
  }

  /** k: how quickly the knobs move there (seconds; a new voice is set at once) */
  setPatch(p: SynthPatch, bend: number, k: number): void {
    const fresh = !this.patch;
    this.patch = p;
    const t = this.ctx.currentTime;
    if (fresh) k = 0.0005;
    this.param('wave1').setValueAtTime(WAVES.indexOf(p.wave), t);
    this.param('wave2').setValueAtTime(WAVES.indexOf(p.wave2), t);
    this.param('width1').setTargetAtTime(clamp(p.width, 0.05, 0.95), t, k);
    this.param('width2').setTargetAtTime(clamp(p.width2, 0.05, 0.95), t, k);
    this.param('level1').setTargetAtTime(clamp(p.level1, 0, 1), t, k);
    this.param('level2').setTargetAtTime(clamp(p.level2, 0, 1), t, k);
    this.param('semi2').setValueAtTime(clamp(Math.round(p.semi2), -24, 24), t);
    this.param('spread').setTargetAtTime(clamp(p.detune, -100, 100), t, k);
    this.setBend(bend);
    this.drive.set(p.drive > 0 ? 1 + clamp(p.drive, 0, 1) * 9 : 0, 0, t);
    // distortion: steeper than the drive, and lopsided (even harmonics: grit rather than warmth)
    const d = clamp(p.distortion, 0, 1);
    this.dist.set(d > 0 ? 1 + d * 39 : 0, d * 0.25, t);
    // the filter: 24 dB two in a row, the resonance on the second; 12 dB the first passing straight through
    this.f1.Q.setTargetAtTime(p.slope === 24 ? -3 : resonanceDb(p.resonance), t, k);
    this.f2.Q.setTargetAtTime(resonanceDb(p.resonance), t, k);
    this.drive.output.disconnect();
    this.f1.disconnect();
    this.f2.disconnect();
    this.drive.output.connect(this.f1);
    if (p.slope === 24) {
      this.f1.connect(this.f2);
      this.f2.connect(this.dist.input);
    } else this.f1.connect(this.dist.input);
    this.setCutoff(t);
  }

  setBend(bend: number): void {
    this.param('detune').setTargetAtTime(this.patch.tune + bend * 200, this.ctx.currentTime, 0.005);
  }

  /** The cutoff for this voice's note (its key tracking from middle C), `bright` times it. */
  private setCutoff(t: number, bright = 1): void {
    const note = (this.note ?? 60 - this.patch.octave * 12) + this.patch.octave * 12;
    const hz = clamp(this.patch.cutoff * bright * Math.pow(2, (this.patch.keyTrack * (note - 60)) / 12), 20, this.ctx.sampleRate * 0.45);
    for (const f of [this.f1, this.f2]) f.frequency.setTargetAtTime(hz, t, 0.005);
  }

  /**
   * A note at `t`: the pitch there (glided if the patch glides here), and the envelopes started unless `keepEnvelopes`
   * (legato). `bright` scales the cutoff for this note (the game's energy and bass brightness).
   */
  play(note: number, velocity: number, legato: boolean, keepEnvelopes: boolean, t = this.ctx.currentTime, bright = 1): void {
    const p = this.patch;
    // (quiet by then: the envelopes start from 0 at t; otherwise from wherever they are, held there. Without a value set at t,
    // a ramp laid ahead would start from the param's last event, long before)
    const quiet = this.freeAt <= t;
    this.note = note;
    this.startedAt = t;
    this.releasedAt = -1;
    this.freeAt = Infinity;
    const pitch = this.param('pitch');
    const target = note + p.octave * 12 + ((Math.random() * 2 - 1) * p.drift) / 100;
    const glide = p.glide > 0 && this.playedYet && (p.glideMode === 'always' || legato);
    hold(pitch, t);
    if (glide) pitch.setTargetAtTime(target, t, p.glide / 3);
    else pitch.setValueAtTime(target, t);
    this.playedYet = true;
    this.setCutoff(t, bright);
    if (keepEnvelopes) return;
    const peak = 1 - p.velocity * (1 - clamp(velocity, 0, 1));
    attackHeld(this.amp.gain, t, quiet, peak, peak * p.ampS, p.ampA, p.ampD);
    const reach = p.filterEnv * 1200;
    for (const f of [this.f1, this.f2]) attackHeld(f.detune, t, quiet, reach, reach * p.fltS, p.fltA, p.fltD);
  }

  /** The pitch sliding by `semitones` from `t` over `seconds` (a bass's slide down; Night Factor's addition). */
  slide(semitones: number, t: number, seconds: number): void {
    const pitch = this.param('pitch');
    const from = (this.note ?? 60) + this.patch.octave * 12;
    pitch.setValueAtTime(from, t);
    pitch.linearRampToValueAtTime(from + semitones, t + Math.max(0.01, seconds));
  }

  /** The pitch starting `semitones` away at `t` and bending to the note over `seconds` (a hoover's swoop in; Night Factor's). */
  bendIn(semitones: number, t: number, seconds: number): void {
    const pitch = this.param('pitch');
    const to = (this.note ?? 60) + this.patch.octave * 12;
    pitch.setValueAtTime(to + semitones, t);
    pitch.linearRampToValueAtTime(to, t + Math.max(0.005, seconds));
  }

  /** Let go at `t`: the envelopes' release. */
  release(t = this.ctx.currentTime): void {
    this.releasedAt = t;
    this.freeAt = t + this.patch.ampR * 1.5;
    release(this.amp.gain, t, 0, this.patch.ampR);
    for (const f of [this.f1, this.f2]) release(f.detune, t, 0, this.patch.fltR);
  }

  /** Taken away: unhooked from the LFOs and the output, its worklet told to stop. */
  dispose(): void {
    for (const l of this.lfos) {
      l.pitch.disconnect(this.param('detune'));
      l.spread.disconnect(this.param('spread'));
      l.width.disconnect(this.param('width1'));
      l.width.disconnect(this.param('width2'));
      l.cut.disconnect(this.f1.detune);
      l.cut.disconnect(this.f2.detune);
    }
    this.osc.port.postMessage('end');
    this.osc.disconnect();
    this.drive.dispose();
    this.dist.dispose();
    for (const n of [this.f1, this.f2, this.dc, this.amp]) n.disconnect();
  }
}

/** ADSR from wherever the param is at `t` (laid ahead, its value then isn't known now: held there instead of set). */
function attackHeld(p: AudioParam, t: number, quiet: boolean, peak: number, sustain: number, a: number, d: number): void {
  hold(p, t);
  if (quiet) p.setValueAtTime(0, t);
  p.linearRampToValueAtTime(peak, t + Math.max(0.001, a));
  p.setTargetAtTime(sustain, t + Math.max(0.001, a), Math.max(0.001, d) / 3);
}
