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

  /** Ploughing through something smaller than you. Bigger things thump lower. */
  smash(size: number): void {
    this.burst(0.28, 5200, 300, 'lowpass', 0.8);
    this.tone('sine', 150 / size, 38, 0.3, 0.9);
    this.tone('square', 900, 120, 0.09, 0.15);
  }

  /** Losing armour or a bike. */
  hit(lostBike: boolean): void {
    this.burst(lostBike ? 0.5 : 0.3, 3000, 180, 'lowpass', 0.8);
    this.tone('sawtooth', lostBike ? 520 : 380, 55, lostBike ? 0.5 : 0.28, 0.5);
  }

  wipeout(): void {
    this.burst(1.3, 4000, 80, 'lowpass', 0.9);
    this.tone('sawtooth', 300, 28, 1.2, 0.6);
    this.tone('sine', 90, 30, 0.9, 0.9);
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
