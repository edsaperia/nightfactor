// Ported from Ed's game witch (trepkasound/witch, branch claude/synth-lab, src/platform/audio/), 2026-12-08 (Ed, questions 532/533).
// The synth's small parts (platform/audio/monosynth.ts): envelope helpers, an LFO with its depths, a saturation stage.
import type { LfoShape } from "./monosynthPatch";

export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** The filter's resonance (0-1) as a low-pass Q in dB (Web Audio's low-pass Q is a peak in dB). */
export const resonanceDb = (r: number) => -3 + clamp(r, 0, 1) * 27;

/** An AudioParam held where it is now, its later automation dropped. */
export function hold(p: AudioParam, t: number): void {
  if (typeof p.cancelAndHoldAtTime === "function") p.cancelAndHoldAtTime(t);
  else { const v = p.value; p.cancelScheduledValues(t); p.setValueAtTime(v, t); }
}

/** ADSR on a param from its value now: to `peak` over a, to `sustain` with a decay of d (seconds to about 95%). */
export function attack(p: AudioParam, t: number, from: number, peak: number, sustain: number, a: number, d: number): void {
  hold(p, t);
  p.setValueAtTime(from, t);
  p.linearRampToValueAtTime(peak, t + Math.max(0.001, a));
  p.setTargetAtTime(sustain, t + Math.max(0.001, a), Math.max(0.001, d) / 3);
}
export function release(p: AudioParam, t: number, to: number, r: number): void { hold(p, t); p.setTargetAtTime(to, t, Math.max(0.001, r) / 3); }

/** An LFO and its depths (gains: to the pitch, the detune spread, the cutoff and the pulse widths), shared by the voices. Its
 *  pitch is the sum of a fine depth, either way, and a coarse one, one way only (the composer, 2026-12-03: "when it is set at
 *  +5st, its range will be 0st to +5st instead of -5st to +5st"): the LFO at half the coarse depth plus a constant half. */
export class Lfo {
  readonly osc: OscillatorNode; readonly pitch: GainNode; readonly fine: GainNode; readonly spread: GainNode; readonly cut: GainNode; readonly width: GainNode;
  private coarse: GainNode; private lift: ConstantSourceNode;
  constructor(ctx: BaseAudioContext) {
    this.osc = ctx.createOscillator(); this.fine = ctx.createGain(); this.coarse = ctx.createGain(); this.spread = ctx.createGain(); this.cut = ctx.createGain(); this.width = ctx.createGain();
    for (const g of [this.fine, this.coarse, this.spread, this.cut, this.width]) { g.gain.value = 0; this.osc.connect(g); }
    this.pitch = ctx.createGain(); this.fine.connect(this.pitch); this.coarse.connect(this.pitch);
    this.lift = ctx.createConstantSource(); this.lift.offset.value = 0; this.lift.connect(this.pitch);
    this.osc.start(); this.lift.start();
  }
  /** fine and spread in cents, coarse in semitones (its sign the way it goes), the cutoff in octaves */
  set(shape: LfoShape, rate: number, fine: number, coarse: number, spread: number, cutOct: number, width: number, t: number, k: number): void {
    // (Web Audio's own square and saw are scaled down to fit their ringing, reaching only about 85% of the depth: full ones here)
    if (shape === "square" || shape === "sawtooth") this.osc.setPeriodicWave(fullWave(this.osc.context, shape)); else this.osc.type = shape;
    this.osc.frequency.setTargetAtTime(clamp(rate, 0.01, 40), t, k);
    this.fine.gain.setTargetAtTime(fine, t, k); this.spread.gain.setTargetAtTime(spread, t, k);
    this.coarse.gain.setTargetAtTime(coarse * 50, t, k); this.lift.offset.setTargetAtTime(coarse * 50, t, k);
    this.cut.gain.setTargetAtTime(cutOct * 1200, t, k); this.width.gain.setTargetAtTime(clamp(width, 0, 0.45), t, k);
  }
}

/** A square or rising saw reaching -1 to 1, its ringing smoothed (sigma factors), one per audio context. */
const fullWaves = new WeakMap<BaseAudioContext, Map<string, PeriodicWave>>();
function fullWave(ctx: BaseAudioContext, shape: "square" | "sawtooth"): PeriodicWave {
  let byShape = fullWaves.get(ctx);
  if (!byShape) fullWaves.set(ctx, byShape = new Map());
  let w = byShape.get(shape);
  if (!w) {
    const n = 256, re = new Float32Array(n), im = new Float32Array(n);
    for (let k = 1; k < n; k++) {
      const sigma = Math.sin((Math.PI * k) / n) / ((Math.PI * k) / n);
      im[k] = sigma * (shape === "square" ? (k % 2 ? 4 / (Math.PI * k) : 0) : ((k % 2 ? 2 : -2) / (Math.PI * k)));
    }
    w = ctx.createPeriodicWave(re, im, { disableNormalization: true });
    byShape.set(shape, w);
  }
  return w;
}

/** A saturation stage: a curve and gains either side; amount 0 passes straight through. */
export class Shaper {
  readonly input: GainNode; readonly output: GainNode; private shaper: WaveShaperNode;
  constructor(ctx: BaseAudioContext) {
    this.input = ctx.createGain(); this.shaper = ctx.createWaveShaper(); this.shaper.oversample = "2x"; this.output = ctx.createGain();
    this.input.connect(this.shaper); this.shaper.connect(this.output);
  }
  /** k: the curve's steepness (1 or less: none); bias: an asymmetry (even harmonics, a rougher sound). */
  set(k: number, bias: number, t: number): void {
    this.shaper.curve = k > 1 ? satCurve(k, bias) as Float32Array<ArrayBuffer> : null;
    const top = k > 1 ? Math.max(Math.abs(satAt(k, bias, 1)), Math.abs(satAt(k, bias, -1))) : 1;
    this.output.gain.setTargetAtTime(k > 1 ? 0.8 / top : 1, t, 0.01);
  }
  dispose(): void { this.input.disconnect(); this.shaper.disconnect(); this.output.disconnect(); }
}

const satAt = (k: number, bias: number, x: number) => Math.tanh(k * (x + bias)) - Math.tanh(k * bias);
function satCurve(k: number, bias: number): Float32Array {
  const n = 2048, c = new Float32Array(n);
  for (let i = 0; i < n; i++) c[i] = satAt(k, bias, (i / (n - 1)) * 2 - 1);
  return c;
}
