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

  private burst(length: number, from: number, to: number, type: BiquadFilterType, level: number, q = 0.8, delay = 0): void {
    const t = this.ctx.currentTime + delay;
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

  /** Struck metal: a handful of out-of-tune partials that ring and die. */
  private clang(base: number, length: number, level: number, delay = 0): void {
    for (const [ratio, gain, decay] of [[1, 1, 1], [2.32, 0.7, 0.8], [3.86, 0.55, 0.6], [5.19, 0.4, 0.45], [7.4, 0.3, 0.3]]) {
      const f = base * ratio * (0.97 + Math.random() * 0.06);
      this.tone('sine', f, f * 0.985, length * decay, level * gain, delay);
    }
  }

  /** Breaking glass and scattering fragments: a spray of tiny bright pings over a hiss. */
  private shatter(count: number, spread: number, level: number, delay = 0): void {
    this.burst(spread * 0.9, 7000, 4200, 'highpass', level * 1.6, 0.7, delay);
    for (let i = 0; i < count; i++) {
      const f = 3200 + Math.random() * 6200;
      // Most of them early, a few stragglers.
      const when = delay + Math.pow(Math.random(), 2.2) * spread;
      this.tone('sine', f, f * 0.96, 0.03 + Math.random() * 0.07, level * (0.4 + Math.random() * 0.6), when);
    }
  }

  /**
   * Ploughing through something smaller than you. A hard crack, then the thing
   * coming apart: metal crunching in several quick stages, panels ringing,
   * glass going everywhere, and a boom underneath. Bigger things are lower and longer.
   */
  smash(size: number): void {
    // The crack of first contact.
    this.burst(0.035, 11000, 3000, 'highpass', 1.0);
    this.tone('square', 1500, 140, 0.05, 0.3);
    // The crunch: several short, gritty tears one after another, not one smooth whoosh.
    const stages = Math.round(4 + 2 * size);
    for (let i = 0; i < stages; i++) {
      const centre = 600 + Math.random() * 2600;
      this.burst(0.04 + Math.random() * 0.07, centre * 1.6, centre * 0.5, 'bandpass', 0.95 - i * 0.08, 2.5, i * (0.022 + Math.random() * 0.02));
    }
    // The body of it breaking up.
    this.burst(0.3 + 0.16 * size, 5200, 240, 'lowpass', 0.8, 0.8, 0.01);
    // Panels and frame ringing.
    this.clang(310 / size, 0.4 + 0.1 * size, 0.2);
    this.clang(520 / size, 0.28, 0.13, 0.05);
    // Glass and fragments.
    this.shatter(Math.round(12 + 8 * size), 0.34 + 0.12 * size, 0.1, 0.02);
    // The boom underneath.
    this.tone('sine', 165 / size, 30, 0.42 + 0.15 * size, 1.0);
    this.clatter(Math.round(3 + 3 * size), 0.5, 0.1);
  }

  /**
   * A whole smash wall coming down: its panels tearing one after another along the road, steel
   * ringing, and a long low boom rolling under it all. `parts` is how many parts were left standing.
   */
  wallDown(parts: number): void {
    const n = Math.min(9, Math.max(1, parts));
    for (let i = 0; i < n; i++) {
      const at = 0.04 + i * 0.045;
      const centre = 500 + Math.random() * 1800;
      this.burst(0.12, centre * 1.8, centre * 0.4, 'bandpass', 0.8, 2.2, at);
      this.clang(240 + Math.random() * 120, 0.35, 0.08, at);
    }
    this.shatter(24, 0.6, 0.09, 0.05);
    this.burst(1.1, 2400, 90, 'lowpass', 0.9, 0.7, 0.02);
    this.tone('sine', 90, 24, 1.3, 1.0, 0.03);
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

  /**
   * Score change: the engine revs. Up a number, it winds up hard and holds;
   * down a number, a quick blip of throttle and it drops down through the gears.
   * Bigger numbers rev from a deeper note.
   */
  transform(up: boolean, score: number): void {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const base = 62 + 26 / (1 + Math.log2(Math.max(2, score)) * 0.35) + (score % 5) * 3;
    const length = up ? 0.42 : 0.38;
    // Two slightly detuned saws and a square an octave down make the engine note.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 2.5;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) curve[i] = Math.tanh(((i / 255) * 2 - 1) * 3.2);
    shaper.curve = curve;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.34, t + 0.02);
    gain.gain.setValueAtTime(0.34, t + length * 0.6);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    const sweep = (p: AudioParam, mult: number) => {
      if (up) {
        p.setValueAtTime(base * mult, t);
        p.exponentialRampToValueAtTime(base * mult * 2.6, t + length * 0.55);
        p.exponentialRampToValueAtTime(base * mult * 2.1, t + length);
      } else {
        p.setValueAtTime(base * mult * 2.0, t);
        p.exponentialRampToValueAtTime(base * mult * 2.7, t + 0.07);
        p.exponentialRampToValueAtTime(base * mult * 1.05, t + length);
      }
    };
    for (const [type, mult, detune, level] of [['sawtooth', 1, -7, 0.6], ['sawtooth', 1, 9, 0.6], ['square', 0.5, 0, 0.5]] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.detune.value = detune;
      sweep(osc.frequency, mult);
      const mix = ctx.createGain();
      mix.gain.value = level;
      osc.connect(mix);
      mix.connect(shaper);
      osc.start(t);
      osc.stop(t + length + 0.03);
    }
    // The filter opens with the revs, so it snarls at the top.
    filter.frequency.setValueAtTime(up ? 500 : 1900, t);
    filter.frequency.exponentialRampToValueAtTime(up ? 2600 : 450, t + length * (up ? 0.55 : 1));
    shaper.connect(filter);
    filter.connect(gain);
    gain.connect(this.out);
    // Exhaust rasp over the top.
    this.burst(length * 0.8, up ? 900 : 2200, up ? 2800 : 600, 'bandpass', 0.1, 1.5);
  }

  blocked(): void {
    this.tone('square', 110, 80, 0.14, 0.25);
  }

  lane(): void {
    this.burst(0.09, 1800, 5200, 'bandpass', 0.12, 2);
  }

  /** Off a jump ramp: a rush of air rising, and two bright notes climbing a step, for "+1". */
  jump(): void {
    this.burst(0.5, 500, 3200, 'bandpass', 0.3, 1.2);
    this.tone('sine', 880, 880, 0.14, 0.16, 0.04);
    this.tone('sine', 1318, 1318, 0.22, 0.16, 0.16);
  }

  /** Touching down again: a short, soft thump. */
  land(): void {
    this.tone('sine', 110, 42, 0.18, 0.4);
    this.burst(0.12, 1400, 200, 'lowpass', 0.3);
  }

  nearMiss(): void {
    this.burst(0.3, 600, 3200, 'bandpass', 0.22, 3);
  }
}
