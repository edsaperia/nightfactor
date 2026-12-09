/**
 * The sound of riding into a pole in hyperspace, and the takes it was chosen from.
 *
 * Ed, 2026-12-08: "Please make some alternative sound options for crashing into a pole; I'm thinking something like
 * electronic glass shattering but open to ideas". Of the first round (glass and glitches): "Don't love these sounds, can
 * you try something more explosive?"; of the second (explosions): "Try something like explosive glass smashing, with
 * electronics being powered down"; of the third, "Lights out with the glass from bit fade and without the fizz?"; of
 * that, "make a few shorter versions for me to pick from"; and his pick, 2026-12-09: "Wipeout 7b for lost bike; wipeout
 * 7 for wipeout" (`playPoleCrash`). Rounds 1 and 2 are in the git history of PR's branch claude/pole-crash-sounds.
 *
 * The chosen sound: a heavy, low, saturated punch and a big sheet of glass blowing apart (a bright roar, a dense burst
 * of large ringing shards and small high ones, spread across the stereo field), then the synthwave chord (A minor add 9)
 * coming in under the glass and losing power, sagging like a tape stopping as its filter closes, flickering like failing
 * lights, and ending cleanly when it has died.
 *
 * All synthesised, nothing sampled: oscillators, filtered noise, saturation, and samples worked out in code. Each take
 * plays into `out` at `ctx.currentTime`, `size` 1 a lost bike, 0.7 a rider of a pack, 1.5 a wipeout (longer, louder,
 * more pieces). Each has a `level`, its loudness matched to the bloom's, the sound before (`Sfx.obliterate`, kept as a
 * choice in the debug panel), with ffmpeg's EBU R128 on renders of both. The glass is about 300 nodes, so the game plays
 * the chosen takes from buffers rendered ahead of time (`prepareSfxTakes`), as the smash does.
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
  play?: (k: PoleKit, size: number, out: AudioNode, v: PoleVariant) => void;
}

const clampSize = (size: number) => Math.max(0.5, Math.min(1.6, size));

/**
 * How one pole crash differs from the next (Ed, 2026-12-09: "make several parameters a bit random, so it's not identical
 * every time"), within ranges that keep it recognisably the same sound and as loud.
 */
export interface PoleVariant {
  /** which voicing of the chord (POLE_VOICINGS), all in the music's A minor */
  voicing: number;
  /** the sag's depth and length, × (0.75 to 1.25) */
  sag: number;
  /** the flicker's rate, × (0.75 to 1.33) */
  flicker: number;
  /** the punch's and the glass's brightness, × (0.8 to 1.2) */
  bright: number;
  /** how many shards, × (0.8 to 1.2) */
  density: number;
  /** how wide the shards are spread, × (0.65 to 1) */
  spread: number;
  /** where the shards sit, -0.25 (left) to 0.25 (right) */
  pan: number;
  /** when the chord comes in, -0.02 to +0.02 s */
  entry: number;
}

/** The ranges each part of a variant is drawn from. */
export const POLE_VARIANT_RANGES: Record<Exclude<keyof PoleVariant, 'voicing'>, [number, number]> = {
  sag: [0.75, 1.25], flicker: [0.75, 1.33], bright: [0.8, 1.2], density: [0.8, 1.2], spread: [0.65, 1], pan: [-0.25, 0.25], entry: [-0.02, 0.02],
};

/** The chord's voicings, all of the key (A minor): A minor add 9 as Ed heard it, A minor open, F major 7, G 6/9. */
export const POLE_VOICINGS: readonly (readonly number[])[] = [
  [220, 261.63, 329.63, 493.88, 440],
  [220, 329.63, 440, 523.25, 659.25],
  [174.61, 220, 261.63, 329.63, 392],
  [196, 246.94, 293.66, 392, 440],
];

/** The take as Ed heard it: no variation. */
export const POLE_PLAIN: PoleVariant = { voicing: 0, sag: 1, flicker: 1, bright: 1, density: 1, spread: 1, pan: 0, entry: 0 };

/** A variant drawn with the dice. */
export function randomVariant(rand: () => number): PoleVariant {
  const r = (key: keyof typeof POLE_VARIANT_RANGES) => {
    const [a, b] = POLE_VARIANT_RANGES[key];
    return a + rand() * (b - a);
  };
  return {
    voicing: Math.floor(rand() * POLE_VOICINGS.length) % POLE_VOICINGS.length,
    sag: r('sag'), flicker: r('flicker'), bright: r('bright'), density: r('density'), spread: r('spread'), pan: r('pan'), entry: r('entry'),
  };
}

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

/** a soft saturator into `dest`: thickens a low thump with harmonics a phone's small speaker can play */
function drive(k: PoleKit, dest: AudioNode, amount = 2.5): WaveShaperNode {
  const sh = k.ctx.createWaveShaper();
  const curve = new Float32Array(1024);
  const norm = Math.tanh(amount);
  for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh(((i / (curve.length - 1)) * 2 - 1) * amount) / norm;
  sh.curve = curve;
  sh.connect(dest);
  return sh;
}

/** a low thump: a sine whose pitch drops fast from f0 to f1 (a kick drum's body, big) */
function thump(k: PoleKit, dest: AudioNode, f0: number, f1: number, len: number, level: number, delay = 0, drop = 0.12): void {
  const t = k.ctx.currentTime + delay;
  const osc = k.ctx.createOscillator();
  osc.frequency.setValueAtTime(f0, t);
  osc.frequency.exponentialRampToValueAtTime(f1, t + drop);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1 * 0.8), t + len);
  const g = k.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(level, t + 0.004);
  g.gain.setValueAtTime(level, t + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0005, t + len);
  osc.connect(g);
  g.connect(dest);
  osc.start(t);
  osc.stop(t + len + 0.02);
}

/** a swell of noise that rises to `delay + len` and stops dead there (the suck-in before a blast) */
function swell(k: PoleKit, dest: AudioNode, type: BiquadFilterType, f0: number, f1: number, q: number, len: number, level: number, delay = 0): void {
  const t = k.ctx.currentTime + delay;
  const src = k.ctx.createBufferSource();
  src.buffer = k.noise;
  const f = k.ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(f1, t + len);
  const g = k.ctx.createGain();
  g.gain.setValueAtTime(0.0005, t);
  g.gain.exponentialRampToValueAtTime(level, t + len);
  g.gain.linearRampToValueAtTime(0, t + len + 0.004);
  src.connect(f);
  f.connect(g);
  g.connect(dest);
  src.start(t, k.rand() * 0.5);
  src.stop(t + len + 0.01);
}

/** a long rumble: low noise that wobbles as it rolls away */
function rumble(k: PoleKit, dest: AudioNode, len: number, level: number, delay = 0, top = 420): void {
  const t = k.ctx.currentTime + delay;
  const src = k.ctx.createBufferSource();
  src.buffer = k.noise;
  src.loop = true;
  const f = k.ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.Q.value = 1.5;
  f.frequency.setValueAtTime(top, t);
  f.frequency.exponentialRampToValueAtTime(70, t + len);
  const wob = k.ctx.createGain();
  wob.gain.value = 0.7;
  const lfo = k.ctx.createOscillator();
  lfo.frequency.setValueAtTime(9, t);
  lfo.frequency.exponentialRampToValueAtTime(3, t + len);
  const depth = k.ctx.createGain();
  depth.gain.value = 0.3;
  lfo.connect(depth);
  depth.connect(wob.gain);
  const g = k.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(level, t + 0.05);
  g.gain.exponentialRampToValueAtTime(0.0005, t + len);
  src.connect(f);
  f.connect(wob);
  wob.connect(g);
  g.connect(dest);
  src.start(t, k.rand() * 0.5);
  lfo.start(t);
  src.stop(t + len + 0.02);
  lfo.stop(t + len + 0.02);
}

/**
 * A big sheet of glass blowing apart: the crack of the hit, a bright roar of breaking glass, and a dense burst of shards,
 * big ones lower and ringing longer with an out-of-tune partial, small ones high and short, most at once and the rest
 * landing after, scattered across the stereo field. `n` shards over `span` seconds from `at`.
 */
function bigShatter(k: PoleKit, dest: AudioNode, s: number, at: number, n: number, span: number, level = 1, ring = 1, v: PoleVariant = POLE_PLAIN): void {
  const b = v.bright;
  hiss(k, dest, 'highpass', 9000 * b, 3000 * b, 0.7, 0.025, 1.0 * s * level, at);
  // the roar of the sheet going: bright noise, two bands, quickly dying
  hiss(k, dest, 'bandpass', 4500 * b, 2500 * b, 0.9, 0.35 * ring, 0.9 * s * level, at + 0.002, v.pan - 0.3 * v.spread);
  hiss(k, dest, 'bandpass', 7500 * b, 4000 * b, 1.1, 0.28 * ring, 0.7 * s * level, at + 0.006, v.pan + 0.3 * v.spread);
  n = Math.round(n * v.density);
  hiss(k, dest, 'highpass', 6000, 3500, 0.7, span * 0.8, 0.25 * s * level, at + 0.02);
  for (let i = 0; i < n; i++) {
    const big = k.rand() < 0.3;
    const f = (big ? 900 + k.rand() * 2200 : 3500 * Math.pow(2, k.rand() * 1.6)) * Math.sqrt(b);
    const when = at + Math.pow(k.rand(), 2) * span;
    const fade = 1 - 0.6 * ((when - at) / span);
    const len = (big ? 0.12 + k.rand() * 0.25 : 0.02 + k.rand() * 0.07) * ring;
    // (fewer shards a little louder each, more a little softer, so the glass is as loud whatever its density)
    const lv = ((big ? 0.09 : 0.06) * (0.5 + k.rand() * 0.5) * s * level * fade) / Math.sqrt(v.density);
    const pan = v.pan + (k.rand() * 2 - 1) * Math.min(1, 0.3 + 3 * (when - at)) * v.spread;
    ping(k, dest, 'sine', f, f * 0.97, len, lv, when, pan, 0.001);
    if (big) ping(k, dest, 'sine', f * 2.71, f * 2.65, len * 0.5, lv * 0.45, when, pan, 0.001);
  }
}

/** the low punch under the smash: a saturated falling thump and a short blast of low noise */
function punch(k: PoleKit, dest: AudioNode, s: number, at: number, f0 = 180, ring = 1, bright = 1): void {
  const body = drive(k, dest, 2.3);
  thump(k, body, f0 * bright, 40, (0.5 + 0.15 * s) * ring, 0.9 * s, at);
  hiss(k, body, 'lowpass', 5000 * bright, 150, 0.8, 0.4 * ring, 0.55 * s, at + 0.002);
}

/** a falling whine (a CRT's or a capacitor's): a sine and a quiet triangle an octave down, wobbling a little */
function whine(k: PoleKit, dest: AudioNode, f0: number, f1: number, at: number, len: number, level: number): void {
  const ctx = k.ctx;
  const t = ctx.currentTime + at;
  const wob = ctx.createOscillator();
  wob.frequency.value = 7;
  const wd = ctx.createGain();
  wd.gain.value = f0 * 0.004;
  wob.connect(wd);
  for (const [type, mult, lv] of [['sine', 1, 1], ['triangle', 0.5, 0.5]] as const) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0 * mult, t);
    o.frequency.exponentialRampToValueAtTime(f1 * mult, t + len);
    wd.connect(o.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(level * lv, t + 0.03);
    g.gain.setValueAtTime(level * lv, t + len * 0.5);
    g.gain.exponentialRampToValueAtTime(0.0005, t + len);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + len + 0.02);
  }
  wob.start(t);
  wob.stop(t + len + 0.02);
}

/**
 * A hum (a transformer's, a mains buzz) that sags in pitch from f0 to f1 and dies: a buzzy saw and a square an octave
 * down, through a lowpass that closes as it goes and a little saturation. `cut`: it holds, then collapses in the last
 * fifth instead of sagging all the way.
 */
function hum(k: PoleKit, dest: AudioNode, f0: number, f1: number, at: number, len: number, level: number, cut = false): void {
  const ctx = k.ctx;
  const t = ctx.currentTime + at;
  const sat = drive(k, dest, 2);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 2;
  lp.frequency.setValueAtTime(2400, t);
  lp.frequency.exponentialRampToValueAtTime(260, t + len);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(level, t + 0.02);
  if (cut) {
    g.gain.setValueAtTime(level, t + len * 0.8);
    g.gain.exponentialRampToValueAtTime(0.0005, t + len);
  } else g.gain.exponentialRampToValueAtTime(0.0005, t + len);
  lp.connect(g);
  g.connect(sat);
  for (const [type, mult, lv] of [['sawtooth', 1, 0.6], ['square', 0.5, 0.4], ['sawtooth', 1.5, 0.15]] as const) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0 * mult, t);
    if (cut) {
      o.frequency.setValueAtTime(f0 * mult * 0.97, t + len * 0.8);
      o.frequency.exponentialRampToValueAtTime(f1 * mult, t + len);
    } else o.frequency.exponentialRampToValueAtTime(f1 * mult, t + len);
    const m = ctx.createGain();
    m.gain.value = lv;
    o.connect(m);
    m.connect(lp);
    o.start(t);
    o.stop(t + len + 0.02);
  }
}

/** a relay's click: a tick of noise and a tiny knock */
function click(k: PoleKit, dest: AudioNode, at: number, level: number, pan = 0): void {
  hiss(k, dest, 'bandpass', 3200, 2400, 2, 0.006, level, at, pan);
  ping(k, dest, 'square', 900, 400, 0.012, level * 0.25, at, pan, 0.0005);
}

/** sparks of a short circuit: bright cracks at random, thinning out */
function sparks(k: PoleKit, dest: AudioNode, at: number, len: number, level: number): void {
  let t = 0;
  while (t < len) {
    const f = 2000 + k.rand() * 6500;
    hiss(k, dest, 'bandpass', f, f * 0.7, 3, 0.003 + k.rand() * 0.01, (0.5 + k.rand() * 0.6) * level * (1 - t / len), at + t, k.rand() * 2 - 1);
    t += 0.004 + k.rand() * 0.035 * (1 + 3 * (t / len));
  }
}

/** the last fizz of electricity: a short crackling hiss */
function fizz(k: PoleKit, dest: AudioNode, at: number, len: number, level: number): void {
  hiss(k, dest, 'highpass', 5000, 7000, 0.7, len, level, at);
  sparks(k, dest, at, len, level * 0.8);
}

/**
 * 1. Shatter and CRT: a heavy shatter on a low punch, then a long CRT whine dropping out from high to a growl, a brief
 * buzz, and the click of the set going off.
 */
function shatterCrt(k: PoleKit, size: number, out: AudioNode): void {
  const s = clampSize(size);
  const L = 1.1 + 0.4 * s;
  punch(k, out, s, 0);
  bigShatter(k, out, s, 0, Math.round(45 + 25 * s), 0.45);
  whine(k, out, 3200, 70, 0.08, L - 0.2, 0.08 * s);
  hum(k, out, 60, 40, L - 0.22, 0.12, 0.12 * s, true);
  click(k, out, L - 0.1, 0.6 * s);
}

/**
 * 2. Turbine: a sub thump with a glass blast, then a turbine spinning down, its blades' harmonics falling and pulsing
 * slower as it slows, and relays clicking off one after another.
 */
function turbine(k: PoleKit, size: number, out: AudioNode): void {
  const s = clampSize(size);
  const ctx = k.ctx;
  const t = ctx.currentTime;
  const L = 1.15 + 0.45 * s;
  punch(k, out, s, 0, 150);
  bigShatter(k, out, s, 0.005, Math.round(35 + 20 * s), 0.4, 0.85);
  // the spin-down: harmonics of a falling rotor, through a lowpass, pulsing at the blade rate
  const spin = ctx.createGain();
  spin.gain.value = 0.6;
  const blade = ctx.createOscillator();
  blade.frequency.setValueAtTime(38, t + 0.05);
  blade.frequency.exponentialRampToValueAtTime(4, t + L);
  const bd = ctx.createGain();
  bd.gain.value = 0.4;
  blade.connect(bd);
  bd.connect(spin.gain);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t + 0.05);
  env.gain.linearRampToValueAtTime(0.16 * s, t + 0.12);
  env.gain.setValueAtTime(0.16 * s, t + L * 0.4);
  env.gain.exponentialRampToValueAtTime(0.0005, t + L);
  spin.connect(env);
  env.connect(out);
  for (const [mult, lv] of [[1, 0.5], [2, 0.35], [3.01, 0.25], [5.02, 0.15]]) {
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(620 * mult, t + 0.05);
    o.frequency.exponentialRampToValueAtTime(28 * mult, t + L);
    const m = ctx.createGain();
    m.gain.value = lv;
    o.connect(m);
    m.connect(spin);
    o.start(t + 0.05);
    o.stop(t + L + 0.02);
  }
  blade.start(t + 0.05);
  blade.stop(t + L + 0.02);
  hiss(k, out, 'bandpass', 3000, 300, 1.5, L * 0.7, 0.12 * s, 0.05);
  for (const [at, pan] of [[0.32, -0.4], [0.55, 0.4], [0.8 * L, 0]]) click(k, out, at, 0.55 * s, pan);
}

/**
 * 3. Short circuit: a shatter with sparking shorts crackling through it, a mains hum sagging to silence, and a final
 * pop as the last of it blows.
 */
function shortCircuit(k: PoleKit, size: number, out: AudioNode): void {
  const s = clampSize(size);
  const L = 1.1 + 0.4 * s;
  punch(k, out, s, 0);
  bigShatter(k, out, s, 0, Math.round(40 + 20 * s), 0.4, 0.9);
  sparks(k, out, 0.02, L * 0.55, 0.5 * s);
  hum(k, out, 110, 30, 0.04, L - 0.15, 0.2 * s);
  const pop = drive(k, out, 2);
  thump(k, pop, 260, 70, 0.1, 0.5 * s, L - 0.12, 0.03);
  hiss(k, out, 'highpass', 7000, 3000, 0.7, 0.02, 0.6 * s, L - 0.12);
}

/**
 * 4. Implode and cut: a suck inward, a glass burst blowing out wide, then the power holds for a beat as a hum, and is
 * cut: the hum collapses, a heavy contactor clunks, and a last fizz.
 */
function implodeCut(k: PoleKit, size: number, out: AudioNode): void {
  const s = clampSize(size);
  const pre = 0.12;
  const L = 1.1 + 0.4 * s;
  swell(k, out, 'bandpass', 6000, 400, 1.2, pre, 0.5 * s);
  swell(k, out, 'highpass', 500, 4000, 0.8, pre, 0.3 * s);
  punch(k, out, s, pre, 200);
  rumble(k, out, 0.6 + 0.2 * s, 0.3 * s, pre + 0.04);
  bigShatter(k, out, s, pre, Math.round(45 + 25 * s), 0.4);
  const holdEnd = pre + 0.25 + 0.15 * s;
  hum(k, out, 90, 22, pre + 0.03, holdEnd - pre + 0.25, 0.22 * s, true);
  const clunk = drive(k, out, 2);
  thump(k, clunk, 140, 60, 0.12, 0.45 * s, holdEnd + 0.2, 0.03);
  click(k, out, holdEnd + 0.2, 0.7 * s);
  fizz(k, out, holdEnd + 0.24, Math.max(0.15, L - holdEnd - 0.3), 0.2 * s);
}

/**
 * 5. Bit fade: a shatter on a punch, then the power-down whine and hum crumble digitally as they fall, the sample
 * rate and bit depth collapsing to a coarse grind before the cut. (The tail's samples are worked out here in code.)
 */
function bitFade(k: PoleKit, size: number, out: AudioNode): void {
  const s = clampSize(size);
  const rate = k.ctx.sampleRate;
  const L = 1.1 + 0.4 * s;
  punch(k, out, s, 0);
  bigShatter(k, out, s, 0, Math.round(40 + 20 * s), 0.4, 0.9);
  const start = 0.06;
  const n = Math.floor(rate * (L - start));
  const raw = new Float32Array(n);
  let p1 = 0;
  let p2 = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n;
    const fw = 2600 * Math.pow(70 / 2600, u);
    const fh = 100 * Math.pow(0.35, u);
    p1 = (p1 + fw / rate) % 1;
    p2 = (p2 + fh / rate) % 1;
    const env = Math.min(1, i / (rate * 0.03)) * (u < 0.85 ? 1 - 0.4 * u : (1 - u) / 0.15 * 0.66);
    raw[i] = (Math.sin(2 * Math.PI * p1) * 0.45 + (2 * p2 - 1) * 0.35) * env;
  }
  const chans = [0, 1].map((c) => {
    const y = new Float32Array(n);
    let held = 0;
    let next = 0;
    for (let i = 0; i < n; i++) {
      const u = i / n;
      if (i >= next) {
        const q = Math.pow(2, 9 - 7 * Math.pow(u, 0.7));
        held = Math.round(raw[i] * q) / q;
        next = i + Math.max(1, Math.round(Math.pow(2, u * 6.5) * (c ? 1.13 : 1)));
      }
      y[i] = held;
    }
    return y;
  });
  const buf = k.ctx.createBuffer(2, n, rate);
  chans.forEach((c, i) => buf.getChannelData(i).set(c));
  const src = k.ctx.createBufferSource();
  src.buffer = buf;
  const g = k.ctx.createGain();
  g.gain.value = 0.22 * s;
  src.connect(g);
  g.connect(out);
  src.start(k.ctx.currentTime + start);
  click(k, out, L, 0.5 * s);
}

/**
 * The synthwave chord losing power, from `at` for `len` seconds: it fades in to `peak` over `fadeIn`, sags like a tape
 * stopping (an octave and a half down, slow at first, then dropping away) as its filter closes, and flickers like
 * failing lights, harder as the power fails; it ends when it has died.
 */
function powerDown(k: PoleKit, out: AudioNode, at: number, len: number, peak: number, fadeIn: number, v: PoleVariant): void {
  const ctx = k.ctx;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 3;
  lp.frequency.setValueAtTime(5000, at);
  lp.frequency.exponentialRampToValueAtTime(200, at + len);
  const flick = ctx.createGain();
  flick.gain.setValueAtTime(1, at);
  // (spaced to the length, so a short cut flickers as a long one does, only quicker)
  const pace = Math.min(1, len / 1.2 + 0.3) / v.flicker;
  let ft = len * 0.2;
  while (ft < len) {
    const off = (0.015 + k.rand() * 0.04 * (ft / len)) * pace;
    flick.gain.setValueAtTime(0.1, at + ft);
    flick.gain.setValueAtTime(1, at + ft + off);
    ft += off + (0.03 + k.rand() * 0.12 * (1 - ft / len)) * pace;
  }
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(peak, at + fadeIn);
  g.gain.setValueAtTime(peak, at + len * 0.6);
  g.gain.exponentialRampToValueAtTime(0.0005, at + len);
  lp.connect(flick);
  flick.connect(g);
  g.connect(out);
  const voicing = POLE_VOICINGS[v.voicing] ?? POLE_VOICINGS[0];
  const detunes = [0, 6, -6, 4, -9];
  // the sag: down to 0.3 of the pitch as Ed heard it, deeper or shallower with the variant
  const floor = Math.pow(0.3, v.sag);
  voicing.forEach((f, i) => {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.detune.value = detunes[i % detunes.length];
    o.frequency.setValueAtTime(f, at);
    o.frequency.setTargetAtTime(f * floor, at + Math.min(0.05, len * 0.1), len * 0.45 * v.sag);
    const m = ctx.createGain();
    m.gain.value = 0.22;
    o.connect(m);
    m.connect(lp);
    o.start(at);
    o.stop(at + len + 0.02);
  });
}

/**
 * 6. Lights out (the builder's own): the smash, then the hyperspace synth itself losing power, a bright synthwave
 * chord sagging in pitch like a tape stopping, its filter closing, flickering on and off like failing lights, and a
 * last fizz as it dies. `clear` (7): the chord comes in later and softer, under the glass rather than over it, as bit
 * fade's thin whine was, and no fizz.
 */
function lightsOut(k: PoleKit, size: number, out: AudioNode, clear = false, v: PoleVariant = POLE_PLAIN): void {
  const s = clampSize(size);
  const t = k.ctx.currentTime;
  const L = 1.2 + 0.45 * s;
  punch(k, out, s, 0, 180, 1, v.bright);
  bigShatter(k, out, s, 0, Math.round(40 + 20 * s), 0.4, 0.9, 1, v);
  const at = t + (clear ? 0.12 + v.entry : 0.05);
  powerDown(k, out, at, L - 0.25, (clear ? 0.09 : 0.14) * s, clear ? 0.1 : 0.04, v);
  if (!clear) fizz(k, out, L - 0.22, 0.2, 0.2 * s);
}

/**
 * 7. Lights out with bit fade's glass (Ed, 2026-12-09: "Lights out with the glass from bit fade and without the fizz?"):
 * the glass smash as bit fade has it, ringing clear (the chord comes in later and softer, under it), then the synthwave
 * chord losing power as lights out's does, and no fizz: it ends when the chord has died.
 */
function lightsGlass(k: PoleKit, size: number, out: AudioNode, v: PoleVariant = POLE_PLAIN): void {
  // a little louder for the wipeout (its saturated punch and longer tail would otherwise leave it no louder than a lost bike)
  const big = k.ctx.createGain();
  big.gain.value = 1 + 0.6 * Math.max(0, clampSize(size) - 1);
  big.connect(out);
  lightsOut(k, size, big, true, v);
}

/**
 * 7 cut short (Ed, 2026-12-09: "make a few shorter versions for me to pick from"): the same smash, glass ringing clear,
 * and the chord losing power, all fitted into about `dur` seconds for a lost bike (a fifth longer for a wipeout). The
 * shorter it is, the more of it is the glass: at 1 s the power loss is compressed; at 0.75 s it is a quick sag; at
 * 0.5 s a brief drop-out; at 0.35 s only a hint. No fizz.
 */
function lightsGlassShort(k: PoleKit, size: number, out: AudioNode, dur: number, v: PoleVariant = POLE_PLAIN): void {
  const s = clampSize(size);
  const t = k.ctx.currentTime;
  const D = dur * (1 + 0.4 * Math.max(0, s - 1));
  // the smash, its ringing cut to fit
  const ring = Math.min(1, D / 1.2);
  const big = k.ctx.createGain();
  big.gain.value = 1 + 0.6 * Math.max(0, s - 1);
  big.connect(out);
  punch(k, big, s, 0, 180, Math.max(0.45, ring), v.bright);
  bigShatter(k, big, s, 0, Math.round((40 + 20 * s) * Math.max(0.7, ring)), Math.min(0.4, D * 0.5), 0.9, Math.max(0.35, ring), v);
  // the chord: in under the glass, then losing power over what is left
  const at = t + Math.max(0.03, Math.min(0.12, D * 0.22) + v.entry);
  const len = Math.max(0.12, t + D - at);
  powerDown(k, big, at, len, 0.09 * s, Math.min(0.1, len * 0.25), v);
}

/** The takes, for the debug panel's choice: the bloom (the sound before) first. */
export const POLE_SOUNDS: PoleSound[] = [
  { id: 'bloom', name: 'Bloom (before)', seconds: 1.0, level: 1, line: 'The sound before: a soft bright chord blooming and bending up, an airy rush rising, a shower of tiny glittering pings over a low swell.' },
  { id: 'crt', name: 'Shatter and CRT', seconds: 1.5, level: 0.61, play: shatterCrt, line: 'A heavy shatter on a low punch, then a long CRT whine dropping out from high to a growl, a brief buzz and the click of the set going off.' },
  { id: 'turbine', name: 'Turbine', seconds: 1.6, level: 0.59, play: turbine, line: 'A sub thump with a glass blast, then a turbine spinning down, pulsing slower as it slows, and relays clicking off one after another.' },
  { id: 'short', name: 'Short circuit', seconds: 1.5, level: 0.46, play: shortCircuit, line: 'A shatter with sparking shorts crackling through it, a mains hum sagging to silence, and a final pop.' },
  { id: 'cut', name: 'Implode and cut', seconds: 1.5, level: 0.28, play: implodeCut, line: 'A suck inward, a glass burst blowing out wide, the power holding a beat as a hum, then cut: the hum collapses, a contactor clunks, a last fizz.' },
  { id: 'bitfade', name: 'Bit fade', seconds: 1.5, level: 0.65, play: bitFade, line: 'A shatter on a punch, then the power-down whine and hum crumble digitally as they fall, to a coarse grind and a click.' },
  { id: 'lightsglass', name: 'Lights out + bit-fade glass', seconds: 1.6, level: 0.47, play: (k, z, o, v) => lightsGlass(k, z, o, v), line: 'The glass smash as bit fade has it, ringing clear, then the synthwave chord losing power as lights out does (sagging, filter closing, flickering), ending cleanly with no fizz.' },
  { id: 'lg100', name: '7a, about 1 s', seconds: 1.0, level: 0.47, play: (k, z, o, v) => lightsGlassShort(k, z, o, 1.0, v), line: '7 with the power loss compressed.' },
  { id: 'lg075', name: '7b, about 0.75 s', seconds: 0.75, level: 0.47, play: (k, z, o, v) => lightsGlassShort(k, z, o, 0.75, v), line: 'The glass with a quick sag of the chord.' },
  { id: 'lg050', name: '7c, about 0.5 s', seconds: 0.5, level: 0.59, play: (k, z, o, v) => lightsGlassShort(k, z, o, 0.5, v), line: 'Mostly the glass, with a brief drop-out of the chord.' },
  { id: 'lg035', name: '7d, about 0.35 s', seconds: 0.35, level: 0.55, play: (k, z, o, v) => lightsGlassShort(k, z, o, 0.35, v), line: 'A hit with only a hint of the power-down.' },
  { id: 'lights', name: 'Lights out', seconds: 1.65, level: 0.79, play: (k, z, o) => lightsOut(k, z, o), line: 'The smash, then the hyperspace synth itself losing power: a synthwave chord sagging like a tape stopping, its filter closing, flickering like failing lights, and a last fizz.' },
];

/** Play pole sound `id` (not the bloom, which Sfx plays itself); false if there is no such sound. */
export function playPoleSound(k: PoleKit, id: string, size: number, v: PoleVariant = POLE_PLAIN): boolean {
  const sound = POLE_SOUNDS.find((p) => p.id === id);
  if (!sound?.play) return false;
  const trim = k.ctx.createGain();
  trim.gain.value = sound.level;
  trim.connect(k.out);
  sound.play(k, size, trim, v);
  return true;
}

/** The three ways to lose to a pole: a lost bike, a rider of a pack, the wipeout. */
export type PoleCrash = 'bike' | 'pack' | 'wipeout';

/** How long each of the game's pole crashes rings (s), for its rendered take. */
export const POLE_CRASH_SECONDS: Record<PoleCrash, number> = { bike: 1.15, pack: 1, wipeout: 2.05 };

/**
 * The game's pole crash (Ed, 2026-12-09: "Wipeout 7b for lost bike; wipeout 7 for wipeout"): a lost bike plays the
 * 0.75 s cut of the glass and power-down (7b) as big as a wipeout's, about 0.9 s; the wipeout plays the whole of it
 * (7), about 1.7 s; a rider of a pack, which Ed did not hear, the 0.75 s cut at a lost bike's size, a little smaller.
 */
export function playPoleCrash(k: PoleKit, crash: PoleCrash, v: PoleVariant = POLE_PLAIN): void {
  if (crash === 'wipeout') playPoleSound(k, 'lightsglass', 1.5, v);
  else playPoleSound(k, 'lg075', crash === 'bike' ? 1.5 : 1, v);
}
