/**
 * Alternative sounds for riding into a pole in hyperspace (Ed, 2026-12-08: "Please make some alternative sound options
 * for crashing into a pole; I'm thinking something like electronic glass shattering but open to ideas"). All of them
 * synthesised, nothing sampled: oscillators, filtered noise, and (for the two digital ones) samples worked out here in
 * code. Option 0, the bloom, is the sound as it was (`Sfx.obliterate`'s own chord, rush and glitter) and is played by
 * Sfx itself; the rest are here.
 *
 * Each plays into `out` at `ctx.currentTime`, for a rider of light lost: `size` 1 a lost bike, 0.7 a rider of a pack,
 * 1.5 the wipeout (longer, louder, more pieces), as `obliterate` takes it. Each has a `level`, its loudness matched to
 * the bloom's (measured with ffmpeg's EBU R128 on renders of both at size 1).
 */

export interface PoleKit {
  ctx: BaseAudioContext;
  out: AudioNode;
  /** a second of white noise */
  noise: AudioBuffer;
  rand: () => number;
}

export interface PoleSound {
  id: string;
  name: string;
  /** one line for the lab and the debug panel */
  line: string;
  /** how long it rings at size 1 (s) */
  seconds: number;
  /** loudness trim, matched to the bloom's */
  level: number;
  play?: (k: PoleKit, size: number, out: AudioNode) => void;
}

const clampSize = (size: number) => Math.max(0.5, Math.min(1.6, size));

/** a gain stage into `dest`, optionally panned */
function stage(k: PoleKit, dest: AudioNode, pan = 0): GainNode {
  const g = k.ctx.createGain();
  if (pan !== 0 && typeof k.ctx.createStereoPanner === 'function') {
    const p = k.ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    g.connect(p);
    p.connect(dest);
  } else g.connect(dest);
  return g;
}

/** a pitched ping: a quick attack, an exponential fall, the pitch gliding from f0 to f1 */
function ping(k: PoleKit, dest: AudioNode, type: OscillatorType, f0: number, f1: number, len: number, level: number, delay = 0, pan = 0, attack = 0.002): void {
  const t = k.ctx.currentTime + delay;
  const osc = k.ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
  const g = stage(k, dest, pan);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(level, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0005, t + len);
  osc.connect(g);
  osc.start(t);
  osc.stop(t + len + 0.02);
}

/** a cut of filtered noise; the filter sweeps from f0 to f1 */
function hiss(k: PoleKit, dest: AudioNode, type: BiquadFilterType, f0: number, f1: number, q: number, len: number, level: number, delay = 0, pan = 0): void {
  const t = k.ctx.currentTime + delay;
  const src = k.ctx.createBufferSource();
  src.buffer = k.noise;
  const f = k.ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + len);
  const g = stage(k, dest, pan);
  g.gain.setValueAtTime(level, t);
  g.gain.exponentialRampToValueAtTime(0.0005, t + len);
  src.connect(f);
  f.connect(g);
  src.start(t, k.rand() * 0.5);
  src.stop(t + len + 0.02);
}

/** an FM strike: a carrier whose modulator's depth falls away, so it starts clangorous and settles to a ring */
function fmStrike(k: PoleKit, dest: AudioNode, fc: number, ratio: number, index: number, len: number, level: number, delay = 0, pan = 0): void {
  const t = k.ctx.currentTime + delay;
  const car = k.ctx.createOscillator();
  car.frequency.value = fc;
  const mod = k.ctx.createOscillator();
  mod.frequency.value = fc * ratio;
  const depth = k.ctx.createGain();
  depth.gain.setValueAtTime(fc * index, t);
  depth.gain.exponentialRampToValueAtTime(fc * 0.05, t + len * 0.5);
  mod.connect(depth);
  depth.connect(car.frequency);
  const g = stage(k, dest, pan);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(level, t + 0.001);
  g.gain.exponentialRampToValueAtTime(0.0005, t + len);
  car.connect(g);
  car.start(t);
  mod.start(t);
  car.stop(t + len + 0.02);
  mod.stop(t + len + 0.02);
}

/** play computed samples (one channel or two) */
function playSamples(k: PoleKit, dest: AudioNode, chans: Float32Array[], level: number, delay = 0, rate = 1, offset = 0, dur?: number, pan = 0): void {
  const rateHz = k.ctx.sampleRate;
  const buf = k.ctx.createBuffer(chans.length, chans[0].length, rateHz);
  chans.forEach((c, i) => buf.getChannelData(i).set(c));
  playBuffer(k, dest, buf, level, delay, rate, offset, dur, pan);
}

function playBuffer(k: PoleKit, dest: AudioNode, buf: AudioBuffer, level: number, delay = 0, rate = 1, offset = 0, dur?: number, pan = 0): void {
  const t = k.ctx.currentTime + delay;
  const src = k.ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  const g = stage(k, dest, pan);
  g.gain.value = level;
  src.connect(g);
  if (dur !== undefined) src.start(t, offset, dur);
  else src.start(t, offset);
}

/**
 * The first imaginary parts of the Riemann zeta function's nontrivial zeros (on the critical line, ½ + iγ): the zeta
 * shards are tuned to them, γ × 100 Hz.
 */
export const ZETA_ZEROS = [
  14.134725, 21.02204, 25.010858, 30.424876, 32.935062, 37.586178, 40.918719, 43.327073, 48.00515, 49.773832,
  52.970321, 56.446248, 59.347044, 60.831779, 65.112544, 67.079811, 69.546402, 72.067158, 75.704691, 77.14484,
  79.337375, 82.910381, 84.735493, 87.425275, 88.809111, 92.491899, 94.651344, 95.870634, 98.831194, 101.317851,
];

/**
 * 1. Glass strike: electronic glass shattering. A bright metallic FM strike (inharmonic, clangorous at the hit, settling
 * to a ring), a hiss of breaking, and a burst of many tiny decaying high partials scattered in pitch and time, the
 * shards spreading out across the stereo field as they fall, with crackling grains of grit among them.
 */
function glassStrike(k: PoleKit, size: number, out: AudioNode): void {
  const s = clampSize(size);
  const L = 0.85 + 0.25 * s;
  const fc = 1700 + k.rand() * 300;
  fmStrike(k, out, fc, 1.414, 4, 0.55, 0.32 * s);
  fmStrike(k, out, fc * 2.76, 1.73, 2, 0.32, 0.16 * s);
  hiss(k, out, 'highpass', 9000, 5000, 0.7, 0.03, 0.9 * s);
  hiss(k, out, 'highpass', 8000, 4200, 0.7, 0.45 * L, 0.22 * s, 0.01);
  const n = Math.round(40 + 30 * s);
  for (let i = 0; i < n; i++) {
    const f = 2400 * Math.pow(2, k.rand() * 2.3);
    const when = Math.pow(k.rand(), 1.8) * 0.85 * L;
    const pan = (k.rand() * 2 - 1) * Math.min(1, 0.25 + when * 2.2);
    const type: OscillatorType = k.rand() < 0.25 ? 'triangle' : 'sine';
    ping(k, out, type, f, f * (0.86 + k.rand() * 0.08), 0.02 + k.rand() * 0.11, (0.04 + k.rand() * 0.07) * s * (1 - 0.5 * when / L), when, pan, 0.001);
  }
  for (let i = 0; i < 16; i++) {
    const f = 3000 + k.rand() * 6000;
    hiss(k, out, 'bandpass', f, f * 0.8, 6, 0.004 + k.rand() * 0.008, 0.6 * s, Math.pow(k.rand(), 1.4) * 0.5 * L, k.rand() * 2 - 1);
  }
}

/**
 * 2. Crystal crack: a crystalline chord rings out clean for a moment, cracks with a sharp tick, and its notes break
 * into pitched grains of glassy noise (the chord's own pitches, high up), scattering and thinning out across the stereo
 * field; the chord's remains flutter as they die.
 */
function crystalCrack(k: PoleKit, size: number, out: AudioNode): void {
  const s = clampSize(size);
  const L = 0.95 + 0.3 * s;
  const ctx = k.ctx;
  const t = ctx.currentTime;
  const crack = 0.13;
  const root = 880 + k.rand() * 40;
  const chord = [1, 1.25, 1.5, 1.875, 2.25];
  // The chord, through one gain that is cut and set fluttering at the crack.
  const body = ctx.createGain();
  body.gain.setValueAtTime(1, t);
  body.gain.setValueAtTime(1, t + crack);
  body.gain.linearRampToValueAtTime(0.35, t + crack + 0.015);
  body.gain.exponentialRampToValueAtTime(0.001, t + crack + 0.5);
  const flutter = ctx.createGain();
  flutter.gain.value = 1;
  const lfo = ctx.createOscillator();
  lfo.type = 'square';
  lfo.frequency.setValueAtTime(30, t + crack);
  lfo.frequency.exponentialRampToValueAtTime(110, t + crack + 0.5);
  const lfoDepth = ctx.createGain();
  lfoDepth.gain.setValueAtTime(0, t);
  lfoDepth.gain.setValueAtTime(0.9, t + crack);
  lfo.connect(lfoDepth);
  lfoDepth.connect(flutter.gain);
  body.connect(flutter);
  flutter.connect(out);
  lfo.start(t);
  lfo.stop(t + crack + 0.55);
  chord.forEach((r, i) => {
    const pan = (i / (chord.length - 1)) * 1.2 - 0.6;
    ping(k, body, 'sine', root * r, root * r, crack + 0.5, 0.11 * s, 0, pan, 0.003);
    ping(k, body, 'sine', root * r * 2.76, root * r * 2.76, 0.25, 0.03 * s, 0, pan, 0.002);
  });
  // The crack itself.
  hiss(k, out, 'highpass', 10000, 3500, 0.8, 0.03, 0.5 * s, crack);
  ping(k, out, 'square', 4200, 700, 0.03, 0.12 * s, crack);
  // The grains: the chord's pitches, high, as glassy noise.
  const n = Math.round(45 + 30 * s);
  for (let i = 0; i < n; i++) {
    const r = chord[Math.floor(k.rand() * chord.length)] * [2, 3, 4, 6][Math.floor(k.rand() * 4)];
    const f = Math.min(14000, root * r);
    const when = crack + Math.pow(k.rand(), 1.5) * (L - crack) * 0.9;
    const fade = 1 - 0.7 * ((when - crack) / (L - crack));
    hiss(k, out, 'bandpass', f, f * 0.97, 30, 0.01 + k.rand() * 0.035, 1.6 * s * fade, when, k.rand() * 2 - 1);
  }
  ping(k, out, 'sine', 90, 45, 0.3, 0.22 * s, crack);
}

/**
 * 3. Bit collapse: a bright synthwave chord bursts and its sample rate and bit depth collapse under it, from clean to
 * a coarse 2-bit grind at a few hundred samples a second, left and right crumbling out of step; the samples are worked
 * out here in code.
 */
function bitCollapse(k: PoleKit, size: number, out: AudioNode): void {
  const s = clampSize(size);
  const rate = k.ctx.sampleRate;
  const L = 0.8 + 0.2 * s;
  const n = Math.floor(rate * L);
  const notes = [440, 554.37, 659.25, 880, 1108.73];
  const raw = new Float32Array(n);
  const ph = notes.map(() => k.rand());
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const env = Math.exp(-t * 2.8) * Math.min(1, t / 0.002);
    let x = 0;
    notes.forEach((f, j) => {
      ph[j] = (ph[j] + (f * (1 - 0.06 * t)) / rate) % 1;
      x += (2 * ph[j] - 1) * 0.16;
    });
    x += (k.rand() * 2 - 1) * 0.25 * Math.exp(-t * 18);
    raw[i] = x * env;
  }
  const chans = [0, 1].map((c) => {
    const y = new Float32Array(n);
    let held = 0;
    let next = 0;
    for (let i = 0; i < n; i++) {
      const u = i / n;
      if (i >= next) {
        const bits = 10 - 7 * Math.pow(u, 0.6);
        const q = Math.pow(2, bits - 1);
        held = Math.round(raw[i] * q) / q;
        const hold = Math.pow(2, Math.pow(u, 0.7) * 7.3) * (c ? 1.13 : 1);
        next = i + Math.max(1, Math.round(hold));
      }
      y[i] = held;
    }
    return y;
  });
  playSamples(k, out, chans, 1.0 * s);
  fmStrike(k, out, 2200, 1.5, 3, 0.08, 0.18 * s);
}

/**
 * 4. Zeta shards: glass shards tuned to the zeros of the zeta function (γ × 100 Hz, the first thirty, 1.4 to 10 kHz).
 * They are struck in a rising ripple, first zero to thirtieth, sweeping left to right across the stereo field, then
 * ring again scattered in time and place as the pieces fall, over a soft low tone that sinks away.
 */
function zetaShards(k: PoleKit, size: number, out: AudioNode): void {
  const s = clampSize(size);
  const L = 0.95 + 0.3 * s;
  hiss(k, out, 'highpass', 9000, 4000, 0.7, 0.05, 0.6 * s);
  ZETA_ZEROS.forEach((g, i) => {
    const f = g * 100;
    const pan = -0.85 + (1.7 * i) / (ZETA_ZEROS.length - 1);
    const len = 0.5 - 0.25 * (i / ZETA_ZEROS.length);
    ping(k, out, 'sine', f, f * 0.995, len, 0.07 * s, i * 0.011, pan, 0.001);
    ping(k, out, 'sine', f * 2.01, f * 2.0, len * 0.4, 0.015 * s, i * 0.011, pan, 0.001);
  });
  const n = Math.round(20 + 16 * s);
  for (let i = 0; i < n; i++) {
    const f = ZETA_ZEROS[Math.floor(k.rand() * ZETA_ZEROS.length)] * 100;
    const when = 0.34 + Math.pow(k.rand(), 1.3) * (L - 0.45);
    ping(k, out, 'sine', f, f * 0.98, 0.05 + k.rand() * 0.15, (0.03 + k.rand() * 0.04) * s * (1 - 0.5 * (when / L)), when, k.rand() * 2 - 1, 0.001);
  }
  ping(k, out, 'sine', 141.35, 70, 0.6, 0.2 * s, 0, 0, 0.01);
}

/**
 * 5. Data corruption: a bright digital grain of the rider stutters like a corrupted file, machine-gun repeats, jumps
 * of pitch, reversed slivers flung hard left and right, the stutter getting faster and finer into a buzz, then a
 * falling square-wave drop-out and a last click.
 */
function dataCorruption(k: PoleKit, size: number, out: AudioNode): void {
  const s = clampSize(size);
  const rate = k.ctx.sampleRate;
  const gl = 0.06;
  const n = Math.floor(rate * gl);
  const grain = new Float32Array(n);
  let p1 = 0;
  let p2 = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    p2 += 1730 / rate;
    p1 += (1240 + 2600 * Math.sin(2 * Math.PI * p2) * Math.exp(-t * 30)) / rate;
    const env = Math.min(1, t / 0.001) * Math.exp(-t * 20);
    grain[i] = (Math.sin(2 * Math.PI * p1) * 0.6 + (Math.sin(2 * Math.PI * p1 * 2.01) > 0 ? 0.2 : -0.2) + (k.rand() * 2 - 1) * 0.2) * env;
  }
  const rev = grain.slice().reverse();
  const buf = k.ctx.createBuffer(1, n, rate);
  buf.getChannelData(0).set(grain);
  const rbuf = k.ctx.createBuffer(1, n, rate);
  rbuf.getChannelData(0).set(rev);
  // the opening hit, then machine-gun repeats of its first 18 ms
  playBuffer(k, out, buf, 1.0 * s);
  let t = 0.06;
  for (let i = 0; i < 4; i++, t += 0.024) playBuffer(k, out, buf, 0.8 * s, t, 1, 0, 0.018);
  for (const r of [1.5, 2, 3]) {
    playBuffer(k, out, buf, 0.7 * s, t, r, 0, 0.03);
    t += 0.035;
  }
  t += 0.03;
  // reversed slivers and random cuts flung left and right, getting shorter and faster
  const cuts = Math.round(18 + 10 * s);
  for (let i = 0; i < cuts; i++) {
    const u = i / cuts;
    const len = 0.03 * (1 - u) + 0.004;
    const r = Math.pow(2, k.rand() * 4 - 2);
    const b = k.rand() < 0.4 ? rbuf : buf;
    playBuffer(k, out, b, (0.75 - 0.35 * u) * s, t, r, Math.max(0, k.rand() * (gl - len * r)), len * r, i % 2 ? 0.8 : -0.8);
    t += len * (0.7 + k.rand() * 0.6);
  }
  // the drop-out
  ping(k, out, 'square', 1200, 50, 0.16, 0.14 * s, t);
  hiss(k, out, 'highpass', 6000, 6000, 0.7, 0.008, 0.5 * s, t + 0.2);
}

/**
 * 6. Laser cut: a resonant laser cuts through, a sawtooth diving through a tight filter with a fizzing sizzle, then a
 * tail of crystal tinkles (bell-like pings on a high pentatonic scale) falling away across the stereo field.
 */
function laserCut(k: PoleKit, size: number, out: AudioNode): void {
  const s = clampSize(size);
  const ctx = k.ctx;
  const t = ctx.currentTime;
  const L = 1.0 + 0.3 * s;
  for (const det of [0, 9]) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.detune.value = det;
    osc.frequency.setValueAtTime(3600, t);
    osc.frequency.exponentialRampToValueAtTime(160, t + 0.24);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 9;
    f.frequency.setValueAtTime(7200, t);
    f.frequency.exponentialRampToValueAtTime(400, t + 0.24);
    const g = stage(k, out, det ? 0.3 : -0.3);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.5 * s, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.28);
    osc.connect(f);
    f.connect(g);
    osc.start(t);
    osc.stop(t + 0.3);
  }
  // the sizzle, chopped at 70 Hz
  const sz = ctx.createGain();
  sz.gain.value = 0.5;
  const chop = ctx.createOscillator();
  chop.type = 'square';
  chop.frequency.value = 70;
  const cd = ctx.createGain();
  cd.gain.value = 0.5;
  chop.connect(cd);
  cd.connect(sz.gain);
  sz.connect(out);
  hiss(k, sz, 'highpass', 6500, 3000, 0.7, 0.2, 0.5 * s);
  chop.start(t);
  chop.stop(t + 0.22);
  // the tinkles
  const scale = [1760, 1975.5, 2217.5, 2637, 2960, 3520, 3951, 4435, 5274, 5920, 7040];
  const n = Math.round(18 + 12 * s);
  for (let i = 0; i < n; i++) {
    const f = scale[Math.floor(k.rand() * scale.length)];
    const when = 0.08 + Math.pow(k.rand(), 1.4) * (L - 0.3);
    const lv = (0.05 + k.rand() * 0.05) * s * (1 - 0.6 * (when / L));
    const len = 0.15 + k.rand() * 0.25;
    const pan = k.rand() * 2 - 1;
    ping(k, out, 'sine', f, f, len, lv, when, pan, 0.001);
    ping(k, out, 'sine', f * 4.07, f * 4.07, len * 0.3, lv * 0.2, when, pan, 0.001);
  }
  ping(k, out, 'sine', 110, 55, 0.4, 0.25 * s);
}

/** The sounds, the bloom (as it was) first. */
export const POLE_SOUNDS: PoleSound[] = [
  { id: 'bloom', name: 'Bloom (current)', seconds: 1.0, level: 1, line: 'The sound as it is: a soft bright chord blooming and bending up, an airy rush rising, a shower of tiny glittering pings over a low swell.' },
  { id: 'glass', name: 'Glass strike', seconds: 1.1, level: 1.41, play: glassStrike, line: 'Electronic glass shattering: a bright metallic FM strike and a burst of seventy tiny high shards scattered in pitch and time, spreading across the stereo field, with crackling grit.' },
  { id: 'crystal', name: 'Crystal crack', seconds: 1.25, level: 1.66, play: crystalCrack, line: 'A crystalline chord rings clean for a moment, cracks with a sharp tick, and breaks into pitched grains of glassy noise on its own notes; its remains flutter as they die.' },
  { id: 'bits', name: 'Bit collapse', seconds: 1.0, level: 0.63, play: bitCollapse, line: 'A bright synthwave chord whose sample rate and bit depth collapse under it, clean to a coarse 2-bit grind, left and right crumbling out of step.' },
  { id: 'zeta', name: 'Zeta shards', seconds: 1.25, level: 1.26, play: zetaShards, line: 'Glass shards tuned to the first thirty zeros of the zeta function (γ × 100 Hz), struck in a rising ripple sweeping left to right, then falling scattered.' },
  { id: 'corrupt', name: 'Data corruption', seconds: 0.9, level: 0.4, play: dataCorruption, line: 'A bright digital grain stutters like a corrupted file: machine-gun repeats, pitch jumps, reversed slivers flung left and right, a buzz, then a drop-out and a click.' },
  { id: 'laser', name: 'Laser cut', seconds: 1.3, level: 1.66, play: laserCut, line: 'A resonant laser cut, a sawtooth diving through a tight filter with a fizzing sizzle, then a tail of crystal tinkles on a high pentatonic scale falling away.' },
];

/** Play pole sound `id` (not the bloom, which Sfx plays itself); false if there is no such sound. */
export function playPoleSound(k: PoleKit, id: string, size: number): boolean {
  const sound = POLE_SOUNDS.find((p) => p.id === id);
  if (!sound?.play) return false;
  const trim = k.ctx.createGain();
  trim.gain.value = sound.level;
  trim.connect(k.out);
  sound.play(k, size, trim);
  return true;
}
