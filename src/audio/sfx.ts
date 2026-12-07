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
   * A traffic cone knocked flying (Ed): a soft, hollow, rubbery bonk. A low sine that drops in pitch, a
   * hollow overtone a fifth and a bit above it dying faster, a dull thump of noise under them, and a
   * little rattle as the cone skids off. Nothing of the crack and crunch of a smash.
   */
  bomp(): void {
    const f = 190 + Math.random() * 30;
    this.tone('sine', f, f * 0.55, 0.22, 0.9);
    this.tone('sine', f * 1.62, f * 0.95, 0.09, 0.35, 0.004);
    this.tone('triangle', f * 0.5, f * 0.4, 0.14, 0.4);
    this.burst(0.06, 900, 180, 'lowpass', 0.5);
    this.clatter(2, 0.18, 0.12);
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
   * Thunder after a lightning flash, far off behind the range: a soft crack (only when it is near
   * enough to be loud), then a low roll that swells and rumbles away over a few seconds.
   * @param level 0 to 1: louder and sharper the nearer the strike
   */
  thunder(level: number): void {
    const l = Math.max(0, Math.min(1, level));
    if (l <= 0) return;
    if (l > 0.55) this.burst(0.35, 2400, 500, 'bandpass', 0.18 * l, 0.7);
    // The roll: overlapping swells of low noise, each a little later, lower and softer.
    const swells = [0, 0.22, 0.6, 1.1, 1.8];
    swells.forEach((at, i) => {
      const length = 1.4 + i * 0.5;
      this.burst(length, 260 - i * 30, 45, 'lowpass', (0.55 - i * 0.08) * l, 0.9, at);
    });
    this.tone('sine', 58, 30, 2.6, 0.35 * l, 0.05);
  }

  /**
   * Score change. Up a number: a deep engine winds up and holds, lumpy with its
   * firing pulses, the filter opening as the revs rise (Ed, 2026-12-06: "deeper, like an engine").
   * Down a number: the brakes. A tyre-and-pad squeal over a scrub of rubber, with the
   * engine dropping away underneath ("more like brakes screeching").
   * Bigger numbers growl a little lower.
   */
  transform(up: boolean, score: number): void {
    if (up) this.revUp(score);
    else this.brakes(score);
  }

  private revUp(score: number): void {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const length = 0.45;
    // A deep fundamental, 34 to 46 Hz, a little lower for bigger numbers.
    const base = 34 + 12 / (1 + Math.log2(Math.max(2, score)) * 0.3);
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) curve[i] = Math.tanh(((i / 255) * 2 - 1) * 2.6);
    shaper.curve = curve;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 3.5;
    filter.frequency.setValueAtTime(220, t);
    filter.frequency.exponentialRampToValueAtTime(1300, t + length * 0.6);
    filter.frequency.exponentialRampToValueAtTime(950, t + length);
    // The firing pulses: the level throbs at the engine's own rate, which climbs with the revs.
    const pulse = ctx.createGain();
    pulse.gain.value = 0.62;
    const lfo = ctx.createOscillator();
    lfo.type = 'triangle';
    const depth = ctx.createGain();
    depth.gain.value = 0.38;
    lfo.connect(depth);
    depth.connect(pulse.gain);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.42, t + 0.03);
    gain.gain.setValueAtTime(0.42, t + length * 0.65);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    const rev = (p: AudioParam, mult: number) => {
      p.setValueAtTime(base * mult, t);
      p.exponentialRampToValueAtTime(base * mult * 2.3, t + length * 0.6);
      p.exponentialRampToValueAtTime(base * mult * 2.0, t + length);
    };
    rev(lfo.frequency, 0.5);
    // A saw on the fundamental, a square an octave below for weight, a quiet detuned saw an octave up for grit.
    for (const [type, mult, detune, level] of [['sawtooth', 1, 0, 0.6], ['square', 0.5, 0, 0.55], ['sawtooth', 2, 11, 0.1]] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.detune.value = detune;
      rev(osc.frequency, mult);
      const mix = ctx.createGain();
      mix.gain.value = level;
      osc.connect(mix);
      mix.connect(shaper);
      osc.start(t);
      osc.stop(t + length + 0.03);
    }
    lfo.start(t);
    lfo.stop(t + length + 0.03);
    shaper.connect(filter);
    filter.connect(pulse);
    pulse.connect(gain);
    gain.connect(this.out);
    // A low intake roar under it.
    this.burst(length * 0.85, 180, 700, 'bandpass', 0.12, 1.2);
  }

  /**
   * The new 2 riding in after a wipeout (Ed, 2026-12-06): the score-up rev's engine (the same deep
   * fundamental, the square an octave down, the firing-pulse throb and the lowpass opening with the
   * revs), but long. It comes up from a distance and winds up through the approach, with one gear
   * change half way, peaks as the bike takes off over the wreck, revs freely in the air, and bogs
   * down and settles as it lands. @param approach seconds until take-off @param air seconds in the air
   */
  respawnRev(approach: number, air: number): void {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const a = Math.max(0.3, approach);
    const off = t + a;
    const down = off + Math.max(0.2, air);
    const end = down + 0.5;
    // The score-up rev's fundamental for a 2.
    const base = 34 + 12 / (1 + Math.log2(2) * 0.3);
    /** Exponential ramps through [seconds from now, value] points. */
    const curve = (p: AudioParam, points: [number, number][]) => {
      p.setValueAtTime(points[0][1], t + points[0][0]);
      for (const [at, v] of points.slice(1)) p.exponentialRampToValueAtTime(Math.max(1e-4, v), t + at);
    };
    // How far up the revs are, as a multiple of the fundamental: first gear, a shift, winding up to take-off,
    // easing a little in the air, a bog on landing.
    const revs: [number, number][] = [
      [0, 1.0], [a * 0.45, 1.9], [a * 0.53, 1.4], [a, 2.5], [a + air * 0.5, 2.3], [down - t, 2.2],
      [down - t + 0.12, 1.5], [end - t, 1.35],
    ];
    const shaper = ctx.createWaveShaper();
    const shape = new Float32Array(256);
    for (let i = 0; i < 256; i++) shape[i] = Math.tanh(((i / 255) * 2 - 1) * 2.6);
    shaper.curve = shape;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 3.5;
    curve(filter.frequency, [[0, 180], [a * 0.45, 1100], [a * 0.53, 650], [a, 1600], [down - t, 1200], [end - t, 420]]);
    const pulse = ctx.createGain();
    pulse.gain.value = 0.62;
    const lfo = ctx.createOscillator();
    lfo.type = 'triangle';
    const depth = ctx.createGain();
    depth.gain.value = 0.38;
    lfo.connect(depth);
    depth.connect(pulse.gain);
    curve(lfo.frequency, revs.map(([at, m]) => [at, base * m * 0.5]));
    // Coming closer: from far off to loudest at take-off, a little under the score-up rev's level, then fading after the landing.
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.08, t + a * 0.35);
    gain.gain.linearRampToValueAtTime(0.34, off);
    gain.gain.linearRampToValueAtTime(0.27, down);
    gain.gain.exponentialRampToValueAtTime(0.001, end);
    for (const [type, mult, detune, level] of [['sawtooth', 1, 0, 0.6], ['square', 0.5, 0, 0.55], ['sawtooth', 2, 11, 0.1]] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.detune.value = detune;
      curve(osc.frequency, revs.map(([at, m]) => [at, base * m * mult]));
      const mix = ctx.createGain();
      mix.gain.value = level;
      osc.connect(mix);
      mix.connect(shaper);
      osc.start(t);
      osc.stop(end + 0.03);
    }
    lfo.start(t);
    lfo.stop(end + 0.03);
    shaper.connect(filter);
    filter.connect(pulse);
    pulse.connect(gain);
    gain.connect(this.out);
    // The intake roar, opening up with the throttle on the approach and cut as it lands.
    const roar = ctx.createBufferSource();
    roar.buffer = this.noise;
    roar.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 1.2;
    curve(band.frequency, [[0, 160], [a, 900], [down - t, 700]]);
    const hiss = ctx.createGain();
    hiss.gain.setValueAtTime(0.0001, t);
    hiss.gain.exponentialRampToValueAtTime(0.07, off);
    hiss.gain.exponentialRampToValueAtTime(0.03, down);
    hiss.gain.exponentialRampToValueAtTime(0.001, down + 0.25);
    roar.connect(band);
    band.connect(hiss);
    hiss.connect(this.out);
    roar.start(t);
    roar.stop(down + 0.3);
  }

  private brakes(score: number): void {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const length = 0.26;
    // The squeal: two close high tones beating against each other, wobbling fast and unevenly,
    // and rising in pitch as the pads bite (Ed: lower, shorter, going up).
    const squeal = ctx.createGain();
    squeal.gain.setValueAtTime(0.0001, t);
    squeal.gain.linearRampToValueAtTime(0.26, t + 0.03);
    squeal.gain.setValueAtTime(0.26, t + length * 0.6);
    squeal.gain.exponentialRampToValueAtTime(0.001, t + length);
    const pitch = 1250 + (score % 7) * 30;
    const wobble = ctx.createOscillator();
    wobble.frequency.value = 23;
    const wobble2 = ctx.createOscillator();
    wobble2.frequency.value = 37;
    for (const [mult, level] of [[1, 0.7], [1.083, 0.5], [2.01, 0.12]] as const) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(pitch * mult, t);
      osc.frequency.exponentialRampToValueAtTime(pitch * mult * 1.3, t + length);
      for (const [w, d] of [[wobble, 55], [wobble2, 30]] as const) {
        const amt = ctx.createGain();
        amt.gain.value = d * mult;
        w.connect(amt);
        amt.connect(osc.frequency);
      }
      const mix = ctx.createGain();
      mix.gain.value = level;
      osc.connect(mix);
      mix.connect(squeal);
      osc.start(t);
      osc.stop(t + length + 0.03);
    }
    wobble.start(t);
    wobble2.start(t);
    wobble.stop(t + length + 0.03);
    wobble2.stop(t + length + 0.03);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 700;
    squeal.connect(hp);
    hp.connect(this.out);
    // Rubber scrubbing on the road.
    this.burst(length, 800, 1400, 'bandpass', 0.35, 2.2);
    // The engine dropping away underneath, low and quiet.
    const base = 34 + 12 / (1 + Math.log2(Math.max(2, score)) * 0.3);
    this.tone('sawtooth', base * 2.2, base * 1.1, length, 0.12);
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

  /**
   * Touching down again: a thump, heavier for a bigger jump (`weight`, look.jumpHeight: 0 the old soft
   * thump, 1 the bigger jump's, with a low body blow and the suspension's knock).
   */
  land(weight = 0): void {
    const w = Math.max(0, Math.min(1.5, weight));
    this.tone('sine', 110, 42, 0.18 + 0.1 * w, 0.4 + 0.2 * w);
    this.burst(0.12 + 0.06 * w, 1400, 200, 'lowpass', 0.3 + 0.15 * w);
    if (w > 0) {
      this.tone('sine', 62, 30, 0.3, 0.35 * w);
      this.tone('triangle', 240, 120, 0.06, 0.08 * w, 0.03);
    }
  }

  /** A lone rider's trick in the air: a rush of air past them, rising and falling over `length` seconds (no cheer). */
  whoosh(length = 0.5): void {
    const L = Math.max(0.3, length);
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(400, t);
    filter.frequency.exponentialRampToValueAtTime(2600, t + L * 0.44);
    filter.frequency.exponentialRampToValueAtTime(500, t + L);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.32, t + L * 0.4);
    gain.gain.exponentialRampToValueAtTime(0.001, t + L * 1.04);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.out);
    src.start(t, Math.random() * 0.4);
    src.stop(t + L * 1.1);
  }

  nearMiss(): void {
    this.burst(0.3, 600, 3200, 'bandpass', 0.22, 3);
  }
}
