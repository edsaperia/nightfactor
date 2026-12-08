// Ported from Ed's game witch (trepkasound/witch, branch claude/synth-lab, src/platform/audio/), 2026-12-08 (Ed, questions 532/533).
// The synth's chorus (platform/audio/monosynth.ts; the composer, 2026-12-03: "a chorus effect with an on/off toggle and a mix
// knob ... after the distortion effect and before the volume slider ... a width slider so we can pan the effect fully wide, fully
// mono or anywhere between"; then "The chorus detune depth can be half as deep and the detuning of the two voices can be 180
// degrees out of phase with each other"). A modulated delay each side, their LFOs 180 degrees apart; the dry sound in the
// middle. Made only while on ("it should not use any CPU power in the background"): off, it's taken apart and its LFOs stopped.
import { clamp } from "./monosynthParts";

/** The chorus's own settings (no knobs for them yet): its rate (Hz), its middle delay and how far the delay swings (seconds). */
const RATE = 0.6, DELAY = 0.014, DEPTH = 0.00175;

export class Chorus {
  readonly input: GainNode;
  private dry: GainNode; private wet: GainNode;
  private lfos: OscillatorNode[] = [];
  /** the cross-feeds for the width: [left to left, right to left, left to right, right to right] */
  private cross: GainNode[];
  private nodes: AudioNode[] = [];

  constructor(ctx: BaseAudioContext, output: AudioNode) {
    this.input = ctx.createGain(); this.dry = ctx.createGain(); this.wet = ctx.createGain();
    this.input.connect(this.dry); this.dry.connect(output);
    const merge = ctx.createChannelMerger(2);
    this.cross = [0, 1, 2, 3].map(() => ctx.createGain());
    const t = ctx.currentTime;
    const sides = [0, 180].map((deg, side) => {
      const delay = ctx.createDelay(0.05); delay.delayTime.value = DELAY;
      const lfo = ctx.createOscillator(), depth = ctx.createGain(), phase = (deg * Math.PI) / 180;
      // (sin(wt + phase): a one-harmonic wave, cos part sin(phase), sin part cos(phase))
      lfo.setPeriodicWave(ctx.createPeriodicWave(new Float32Array([0, Math.sin(phase)]), new Float32Array([0, Math.cos(phase)]), { disableNormalization: true }));
      lfo.frequency.value = RATE; depth.gain.value = DEPTH;
      lfo.connect(depth); depth.connect(delay.delayTime);
      this.input.connect(delay);
      this.lfos.push(lfo); this.nodes.push(delay, depth);
      return { delay, side };
    });
    for (const l of this.lfos) l.start(t); // (together, so they stay 180 degrees apart)
    const [ll, rl, lr, rr] = this.cross;
    sides[0].delay.connect(ll); sides[1].delay.connect(rl); ll.connect(merge, 0, 0); rl.connect(merge, 0, 0);
    sides[0].delay.connect(lr); sides[1].delay.connect(rr); lr.connect(merge, 0, 1); rr.connect(merge, 0, 1);
    merge.connect(this.wet); this.wet.connect(output);
    this.nodes.push(merge, ...this.cross);
  }

  /** mix: 0 dry, 1 all chorus; width: 0 the chorus in mono, 1 fully wide. */
  set(mix: number, width: number, t: number): void {
    const m = clamp(mix, 0, 1), w = clamp(width, 0, 1), near = (1 + w) / 2, far = (1 - w) / 2;
    this.dry.gain.setTargetAtTime(1 - m, t, 0.01); this.wet.gain.setTargetAtTime(m, t, 0.01);
    const [ll, rl, lr, rr] = this.cross;
    ll.gain.setTargetAtTime(near, t, 0.01); rr.gain.setTargetAtTime(near, t, 0.01);
    rl.gain.setTargetAtTime(far, t, 0.01); lr.gain.setTargetAtTime(far, t, 0.01);
  }

  dispose(): void {
    for (const l of this.lfos) { l.stop(); l.disconnect(); }
    for (const n of [this.input, this.dry, this.wet, ...this.nodes]) n.disconnect();
  }
}
