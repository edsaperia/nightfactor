/**
 * Alternative sounds for riding into a pole in hyperspace (Ed, 2026-12-08: "Please make some alternative sound options
 * for crashing into a pole; I'm thinking something like electronic glass shattering but open to ideas"; and of the first
 * round, glass and glitches: "Don't love these sounds, can you try something more explosive?"). All of them synthesised,
 * nothing sampled: oscillators, filtered noise, saturation, and a reverb worked out as noise. Option 0, the bloom, is the sound as it was (`Sfx.obliterate`'s own chord, rush and glitter) and is played by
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

/** a little glittering debris: a few quiet high pings, scattered */
function debris(k: PoleKit, dest: AudioNode, n: number, from: number, span: number, level: number): void {
  for (let i = 0; i < n; i++) {
    const f = 2600 * Math.pow(2, k.rand() * 2);
    const when = from + Math.pow(k.rand(), 1.5) * span;
    ping(k, dest, 'sine', f, f * 0.9, 0.04 + k.rand() * 0.1, level * (0.5 + k.rand() * 0.5) * (1 - 0.6 * ((when - from) / span)), when, k.rand() * 2 - 1, 0.001);
  }
}

/**
 * 1. Detonation: a sub-heavy energy detonation. A hard crack, a huge saturated sine thump dropping from 190 to 40 Hz,
 * a wide blast of noise closing down, and a long low rumble rolling away.
 */
function detonation(k: PoleKit, size: number, out: AudioNode): void {
  const s = clampSize(size);
  const L = 1.0 + 0.4 * s;
  const body = drive(k, out, 2.2);
  hiss(k, out, 'highpass', 7000, 2500, 0.7, 0.025, 0.9 * s);
  thump(k, body, 190, 42, 0.55 + 0.2 * s, 0.9 * s);
  thump(k, body, 95, 30, L * 0.8, 0.45 * s, 0.01, 0.3);
  hiss(k, body, 'lowpass', 7000, 160, 0.8, 0.5 + 0.2 * s, 0.75 * s, 0.003);
  rumble(k, out, L, 0.5 * s, 0.08);
}

/**
 * 2. Plasma blast: a filtered noise burst that tears wide open and slowly closes, a distorted growling body under it,
 * and a shockwave of air that whooshes past from left to right.
 */
function plasma(k: PoleKit, size: number, out: AudioNode): void {
  const s = clampSize(size);
  const ctx = k.ctx;
  const t = ctx.currentTime;
  const L = 1.0 + 0.35 * s;
  const body = drive(k, out, 3.2);
  // the burst: the filter flies open in 25 ms and closes over the rest
  const src = ctx.createBufferSource();
  src.buffer = k.noise;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.Q.value = 4;
  f.frequency.setValueAtTime(250, t);
  f.frequency.exponentialRampToValueAtTime(9000, t + 0.025);
  f.frequency.exponentialRampToValueAtTime(180, t + L * 0.8);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.6 * s, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0005, t + L * 0.85);
  src.connect(f);
  f.connect(g);
  g.connect(body);
  src.start(t, k.rand() * 0.5);
  src.stop(t + L);
  // the growl: two saws a little apart, dropping
  for (const det of [0, 14]) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.detune.value = det;
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.5);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.linearRampToValueAtTime(0.28 * s, t + 0.006);
    og.gain.exponentialRampToValueAtTime(0.0005, t + 0.6);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    o.connect(lp);
    lp.connect(og);
    og.connect(body);
    o.start(t);
    o.stop(t + 0.62);
  }
  thump(k, body, 150, 36, 0.6, 0.6 * s);
  // the shockwave, panning past
  const w = ctx.createBufferSource();
  w.buffer = k.noise;
  w.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 1.6;
  bp.frequency.setValueAtTime(3500, t + 0.04);
  bp.frequency.exponentialRampToValueAtTime(350, t + 0.04 + L * 0.6);
  const wg = ctx.createGain();
  wg.gain.setValueAtTime(0.0001, t + 0.04);
  wg.gain.linearRampToValueAtTime(0.35 * s, t + 0.04 + L * 0.15);
  wg.gain.exponentialRampToValueAtTime(0.0005, t + 0.04 + L * 0.6);
  w.connect(bp);
  bp.connect(wg);
  if (typeof ctx.createStereoPanner === 'function') {
    const p = ctx.createStereoPanner();
    p.pan.setValueAtTime(-0.9, t + 0.04);
    p.pan.linearRampToValueAtTime(0.9, t + 0.04 + L * 0.5);
    wg.connect(p);
    p.connect(out);
  } else wg.connect(out);
  w.start(t + 0.04, k.rand() * 0.5);
  w.stop(t + 0.05 + L * 0.6);
}

/** a reverb tail worked out as noise: flat (gated) or dying away */
function impulse(k: PoleKit, len: number, gated: boolean): AudioBuffer {
  const rate = k.ctx.sampleRate;
  const n = Math.floor(rate * len);
  const b = k.ctx.createBuffer(2, n, rate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) {
      const u = i / n;
      // gated: it holds nearly full, then is cut in the last few ms, the 80s way
      const env = gated ? (1 - 0.35 * u) * Math.min(1, (n - i) / (rate * 0.006)) : Math.pow(1 - u, 3);
      d[i] = (k.rand() * 2 - 1) * env;
    }
  }
  return b;
}

/**
 * 3. Gated boom: a huge synthwave drum hit, a deep tom and a snare's crack together, through a gated reverb that
 * blooms full and is cut dead, very 1980s, with a sub thump under it.
 */
function gatedBoom(k: PoleKit, size: number, out: AudioNode): void {
  const s = clampSize(size);
  const ctx = k.ctx;
  const gate = 0.26 + 0.12 * s;
  // (louder only a little for the wipeout: its second hit makes it bigger)
  const v = Math.min(s, 1.1);
  const verb = ctx.createConvolver();
  verb.normalize = true;
  verb.buffer = impulse(k, gate, true);
  const wet = ctx.createGain();
  wet.gain.value = 0.55;
  verb.connect(wet);
  wet.connect(out);
  const hit = ctx.createGain();
  hit.connect(out);
  hit.connect(verb);
  const body = drive(k, hit, 1.8);
  thump(k, body, 220, 78, 0.4, 0.75 * s, 0, 0.08);
  thump(k, body, 110, 45, 0.55, 0.55 * s, 0, 0.1);
  hiss(k, hit, 'bandpass', 1900, 1300, 0.7, 0.18, 0.9 * v);
  hiss(k, hit, 'highpass', 6000, 4000, 0.7, 0.03, 0.6 * v);
  if (s > 1.2) {
    // the wipeout: a second hit a beat behind, lower
    thump(k, body, 170, 60, 0.4, 0.4 * v, 0.17, 0.08);
    hiss(k, hit, 'bandpass', 1500, 1000, 0.7, 0.16, 0.45 * v, 0.17);
  }
}

/**
 * 4. Electric blast: an arc's crack, a crackling discharge of sparks flung about the stereo field over a buzzing
 * arc, then a sub boom as it blows.
 */
function electricBlast(k: PoleKit, size: number, out: AudioNode): void {
  const s = clampSize(size);
  const ctx = k.ctx;
  const t = ctx.currentTime;
  const L = 0.9 + 0.35 * s;
  hiss(k, out, 'highpass', 9000, 5000, 0.7, 0.012, 1.0 * s);
  ping(k, out, 'square', 3000, 300, 0.025, 0.25 * s);
  // the arc's buzz
  const buzz = drive(k, out, 4);
  for (const [f, det] of [[100, 0], [150, 8]]) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * 0.6, t + 0.35);
    o.detune.value = det;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.12 * s, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.38);
    o.connect(g);
    g.connect(buzz);
    o.start(t);
    o.stop(t + 0.4);
  }
  // the sparks: short bright cracks at random intervals, thinning out
  let at = 0.01;
  const end = L * 0.7;
  while (at < end) {
    const f = 1800 + k.rand() * 7000;
    const fade = 1 - at / end;
    hiss(k, out, 'bandpass', f, f * 0.7, 3, 0.004 + k.rand() * 0.012, (0.5 + k.rand() * 0.6) * s * fade, at, k.rand() * 2 - 1);
    at += 0.004 + k.rand() * 0.03 * (1 + 3 * (at / end));
  }
  // the boom
  const body = drive(k, out, 2.2);
  thump(k, body, 170, 36, 0.6 + 0.2 * s, 0.85 * s, 0.035);
  hiss(k, body, 'lowpass', 4000, 140, 0.8, 0.5, 0.55 * s, 0.035);
  rumble(k, out, L, 0.35 * s, 0.1);
}

/**
 * 5. Supernova: a reverse swell sucks in for a tenth of a second, then a massive boom, a wide noise blast, a long low
 * rumble, and a glittering tail of debris falling away.
 */
function supernova(k: PoleKit, size: number, out: AudioNode): void {
  const s = clampSize(size);
  const L = 1.2 + 0.4 * s;
  const pre = 0.11;
  swell(k, out, 'highpass', 600, 5000, 0.8, pre, 0.5 * s);
  swell(k, out, 'bandpass', 150, 900, 1.5, pre, 0.4 * s);
  const body = drive(k, out, 2.4);
  hiss(k, out, 'highpass', 8000, 3000, 0.7, 0.03, 0.8 * s, pre);
  thump(k, body, 170, 32, 0.7 + 0.25 * s, 0.95 * s, pre, 0.15);
  hiss(k, body, 'lowpass', 9000, 150, 0.7, 0.7 + 0.2 * s, 0.7 * s, pre);
  rumble(k, out, L - pre, 0.45 * s, pre + 0.06);
  debris(k, out, Math.round(14 + 10 * s), pre + 0.12, L - pre - 0.25, 0.05 * s);
}

/**
 * 6. Implosion: everything sucked inward (a falling tone and a closing rush rising in level), a split second of
 * vacuum, then it bursts back out: a crack, a boom, and the blast spread wide in stereo.
 */
function implosion(k: PoleKit, size: number, out: AudioNode): void {
  const s = clampSize(size);
  const ctx = k.ctx;
  const t = ctx.currentTime;
  const L = 1.0 + 0.35 * s;
  const inT = 0.18;
  const gap = 0.035;
  const at = inT + gap;
  // the suck: a tone falling inward, rising in level, and a closing rush
  const o = ctx.createOscillator();
  o.type = 'triangle';
  o.frequency.setValueAtTime(1400, t);
  o.frequency.exponentialRampToValueAtTime(90, t + inT);
  const og = ctx.createGain();
  og.gain.setValueAtTime(0.01, t);
  og.gain.exponentialRampToValueAtTime(0.3 * s, t + inT);
  og.gain.linearRampToValueAtTime(0, t + inT + 0.005);
  o.connect(og);
  og.connect(out);
  o.start(t);
  o.stop(t + inT + 0.01);
  swell(k, out, 'bandpass', 6000, 300, 1.2, inT, 0.55 * s);
  // the burst
  const body = drive(k, out, 2.4);
  hiss(k, out, 'highpass', 9000, 3000, 0.7, 0.03, 1.0 * s, at);
  thump(k, body, 210, 38, 0.6 + 0.2 * s, 0.9 * s, at);
  // the blast, spread wide: one in the middle, two late and to the sides
  for (const [pan, late, lv] of [[0, 0, 0.6], [-0.9, 0.011, 0.4], [0.9, 0.019, 0.4]]) {
    hiss(k, out, 'bandpass', 5000, 250, 0.6, 0.55 + 0.15 * s, lv * s, at + late, pan);
  }
  rumble(k, out, L - at, 0.4 * s, at + 0.05);
}

/** The sounds, the bloom (as it was) first. */
export const POLE_SOUNDS: PoleSound[] = [
  { id: 'bloom', name: 'Bloom (current)', seconds: 1.0, level: 1, line: 'The sound as it is: a soft bright chord blooming and bending up, an airy rush rising, a shower of tiny glittering pings over a low swell.' },
  { id: 'detonation', name: 'Detonation', seconds: 1.4, level: 0.335, play: detonation, line: 'A sub-heavy energy detonation: a hard crack, a huge saturated thump dropping from 190 to 40 Hz, a wide blast closing down and a long low rumble.' },
  { id: 'plasma', name: 'Plasma blast', seconds: 1.35, level: 0.27, play: plasma, line: 'A noise burst that tears wide open and slowly closes over a distorted growling body, and a shockwave of air whooshing past left to right.' },
  { id: 'gated', name: 'Gated boom', seconds: 0.8, level: 0.51, play: gatedBoom, line: 'A huge 80s drum hit, deep tom and snare crack together, through a gated reverb that blooms full and is cut dead, with a sub thump under it.' },
  { id: 'electric', name: 'Electric blast', seconds: 1.25, level: 0.32, play: electricBlast, line: 'An arc crack, a crackling discharge of sparks flung across the stereo field over a buzzing arc, then a sub boom as it blows.' },
  { id: 'supernova', name: 'Supernova', seconds: 1.6, level: 0.224, play: supernova, line: 'A reverse swell sucks in for a tenth of a second, then a massive boom, a wide blast, a long rumble and a glittering tail of debris.' },
  { id: 'implosion', name: 'Implosion', seconds: 1.35, level: 0.21, play: implosion, line: 'Everything sucked inward, a falling tone and a closing rush, a split second of vacuum, then it bursts out: a crack, a boom and a blast spread wide.' },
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
