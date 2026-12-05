/** Sound effects, synthesised on the spot. */

export class Sfx {
  readonly out: GainNode;
  private noise: AudioBuffer;

  constructor(private ctx: BaseAudioContext, destination: AudioNode) {
    this.out = ctx.createGain();
    this.out.gain.value = 0.7;
    this.out.connect(destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const n = this.noise.getChannelData(0);
    for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
  }

  private tone(type: OscillatorType, from: number, to: number, length: number, level: number, delay = 0): void {
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(level, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    osc.connect(gain);
    gain.connect(this.out);
    osc.start(t);
    osc.stop(t + length + 0.02);
  }

  private burst(length: number, from: number, to: number, type: BiquadFilterType, level: number, q = 0.8): void {
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + length);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(level, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.out);
    src.start(t, Math.random() * 0.4);
    src.stop(t + length + 0.02);
  }

  /** A burst of noise that starts a little later (for the tail of a crash). */
  private later(delay: number, fn: () => void): void {
    const ctx = this.ctx;
    if (delay <= 0 || !('setTimeout' in globalThis) || ctx instanceof OfflineAudioContext) fn();
    else setTimeout(fn, delay * 1000);
  }

  /** Bits of metal ringing as they land: a few short, high, resonant pings. */
  private clatter(count: number, spread: number, level: number): void {
    for (let i = 0; i < count; i++) {
      const f = 1400 + Math.random() * 3800;
      this.tone('triangle', f, f * 0.82, 0.05 + Math.random() * 0.09, level * (0.5 + Math.random() * 0.5), 0.05 + Math.random() * spread);
    }
  }

  /** Ploughing through something smaller than you. Bigger things boom lower and longer. */
  smash(size: number): void {
    // The crack of impact, the body of the thing breaking, and a boom underneath.
    this.burst(0.05, 9000, 2500, 'highpass', 0.9);
    this.burst(0.35 + 0.15 * size, 6500, 220, 'lowpass', 1.0);
    this.burst(0.22, 2400, 700, 'bandpass', 0.6, 6);
    this.tone('sine', 170 / size, 30, 0.45 + 0.15 * size, 1.0);
    this.tone('square', 1100, 90, 0.1, 0.2);
    this.clatter(Math.round(3 + 3 * size), 0.35, 0.12);
  }

  /** Losing a bike: a hard metal crunch, a falling scream, and the pieces scattering. */
  hit(lostBike: boolean): void {
    this.burst(0.06, 8000, 2000, 'highpass', 1.0);
    this.burst(lostBike ? 0.7 : 0.45, 3600, 140, 'lowpass', 1.0);
    this.burst(0.3, 1800, 500, 'bandpass', 0.7, 8);
    this.tone('sawtooth', lostBike ? 620 : 420, 45, lostBike ? 0.6 : 0.35, 0.55);
    this.tone('sine', 110, 28, 0.5, 0.9);
    this.clatter(lostBike ? 9 : 5, 0.6, 0.14);
  }

  /** The end of the run: an explosion, then tyres and wreckage sliding to a stop. */
  wipeout(): void {
    this.burst(0.08, 9000, 1500, 'highpass', 1.0);
    this.burst(1.8, 5000, 60, 'lowpass', 1.0);
    this.tone('sine', 120, 22, 1.4, 1.0);
    this.tone('sawtooth', 340, 26, 1.3, 0.55);
    this.clatter(14, 1.2, 0.14);
    // A second, duller thump as the wreck comes down, and a long scrape.
    this.later(0.35, () => {
      this.burst(0.5, 1800, 90, 'lowpass', 0.8);
      this.tone('sine', 80, 26, 0.6, 0.8);
    });
    this.later(0.5, () => this.burst(1.4, 2600, 900, 'bandpass', 0.35, 4));
  }

  /** Score change: a two-note blip, rising for +1 and falling for -1. */
  transform(up: boolean, score: number): void {
    // Walk a pentatonic scale as the number climbs, so runs of +1 sound like a riff.
    const scale = [0, 3, 5, 7, 10];
    const note = scale[score % 5] + 12 * (Math.floor(score / 5) % 2);
    const f = 440 * Math.pow(2, note / 12);
    this.tone('square', up ? f : f * 1.5, up ? f : f * 1.5, 0.07, 0.16);
    this.tone('square', up ? f * 1.5 : f, up ? f * 1.5 : f, 0.12, 0.16, 0.07);
  }

  blocked(): void {
    this.tone('square', 110, 80, 0.14, 0.25);
  }

  lane(): void {
    this.burst(0.09, 1800, 5200, 'bandpass', 0.12, 2);
  }

  nearMiss(): void {
    this.burst(0.3, 600, 3200, 'bandpass', 0.22, 3);
  }
}
