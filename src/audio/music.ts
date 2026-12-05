/**
 * The soundtrack: a dark synthwave track played live by Web Audio oscillators.
 * Nothing is recorded; every note is scheduled a moment before it sounds.
 *
 * 108 beats a minute, in A minor. Two eight-bar sections (A and B) over a
 * growling bass, four-on-the-floor drums, a quiet pulse and a pad. The bass,
 * pad and pulse duck on every kick drum, which gives the pump.
 *
 * The melody is made up as it goes: a short hook of two to four stabbed
 * notes, repeated with bars of silence between, bent a little each time
 * round and now and then swapped for a new one. No two runs hear the same.
 *
 * It only needs a BaseAudioContext, so the same code can be rendered offline
 * to check it.
 */

const BPM = 108;
const STEP = 60 / BPM / 4; // one sixteenth note, seconds
const BAR = STEP * 16;

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

interface Chord {
  /** bass root, MIDI */
  root: number;
  /** chord tones above the root, semitones */
  tones: [number, number, number];
}
const Am: Chord = { root: 33, tones: [0, 3, 7] };
const F: Chord = { root: 29, tones: [0, 4, 7] };
const Dm: Chord = { root: 26, tones: [0, 3, 7] };
const G: Chord = { root: 31, tones: [0, 4, 7] };
const Em: Chord = { root: 28, tones: [0, 3, 7] };

interface Section {
  chords: Chord[];
}

const A: Section = { chords: [Am, Am, F, F, Dm, Dm, Em, Em] };
const B: Section = { chords: [F, F, G, G, Am, Am, Em, Em] };

// --- The melody generator -----------------------------------------------------

/** A minor pentatonic across the lead's range, low to high (MIDI). */
const SCALE: number[] = [];
for (let m = 55; m <= 79; m++) if ([9, 0, 2, 4, 7].includes(m % 12)) SCALE.push(m);

/** Where a hook's notes fall in the bar, in sixteenths: syncopated, and over in half a bar or so. */
const RHYTHMS = [[0, 3, 6], [0, 3], [0, 2, 3], [0, 3, 6, 8], [0, 4, 6], [0, 6], [0, 2, 6], [0, 3, 4, 6], [2, 3, 6]];
/** Which bars of an eight-bar section the hook plays in ('v' = with its ending changed). The rest is space. */
const PLANS = ['m.m.m.v.', 'm.m.mm..', 'mm..mv..', 'm...m.v.', 'm.m.m.m.', '..m.m.v.'];

interface Hook {
  rhythm: number[];
  /** each note as steps of the scale away from the bar's anchor note */
  shape: number[];
  /** the note the hook sits around */
  home: number;
  plan: string;
}

function makeHook(rnd: () => number): Hook {
  const pick = <T>(list: T[]) => list[Math.floor(rnd() * list.length)];
  const rhythm = pick(RHYTHMS);
  // Small moves, with plenty of repeated notes: a hook, not a tune.
  const shape = [0];
  for (let i = 1; i < rhythm.length; i++) shape.push(shape[i - 1] + pick([0, 0, 0, 1, -1, 1, -1, 2, -2]));
  return { rhythm, shape, home: pick([60, 62, 64, 67, 69]), plan: pick(PLANS) };
}

/** The same hook, slightly changed: a new ending, a new register, or a new place in the section. */
function varyHook(h: Hook, rnd: () => number): Hook {
  const pick = <T>(list: T[]) => list[Math.floor(rnd() * list.length)];
  const next: Hook = { ...h, shape: [...h.shape] };
  const what = rnd();
  if (what < 0.4) next.shape[next.shape.length - 1] += pick([-2, -1, 1, 2]);
  else if (what < 0.65) next.home = Math.max(57, Math.min(72, h.home + pick([-5, -3, 3, 5])));
  else if (what < 0.85) next.plan = pick(PLANS);
  else next.rhythm = pick(RHYTHMS.filter((r) => r.length === h.rhythm.length));
  return next;
}

/** The song: a four-bar intro, then these sections round and round. */
const FORM: Section[] = [A, A, B, A, B, B];
const INTRO_BARS = 4;

/** Where the bass hits in a bar: [step, length in steps]. Long, then stabs. */
const BASS_RHYTHM: [number, number][] = [[0, 6], [6, 2], [8, 5], [14, 2]];

export class Music {
  readonly out: GainNode;
  private pumped: GainNode;
  private tone: BiquadFilterNode;
  private reverb: ConvolverNode;
  private delay: DelayNode;
  private noise: AudioBuffer;
  /** overdrive for the bass: this is where the growl comes from */
  private drive: WaveShaperNode;
  private startTime = 0;
  private nextBar = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private energy = 0.5;

  constructor(private ctx: BaseAudioContext, destination: AudioNode) {
    // Everything goes through one low-pass "tone" filter (closed down after a
    // wipeout, so the music sounds as if heard through a wall), then a limiter.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 6;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.2;
    this.out = ctx.createGain();
    this.out.gain.value = 0.62;
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 18000;
    this.tone.Q.value = 0.4;
    this.tone.connect(limiter);
    limiter.connect(this.out);
    this.out.connect(destination);

    // The bus that ducks on each kick.
    this.pumped = ctx.createGain();
    this.pumped.connect(this.tone);

    // Reverb from a burst of fading noise.
    const len = Math.floor(ctx.sampleRate * 2.4);
    const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = impulse;
    const wet = ctx.createGain();
    wet.gain.value = 0.32;
    this.reverb.connect(wet);
    wet.connect(this.tone);

    // Dotted-eighth echo for the arpeggio and lead.
    this.delay = ctx.createDelay(1);
    this.delay.delayTime.value = STEP * 3;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.36;
    const echoTone = ctx.createBiquadFilter();
    echoTone.type = 'lowpass';
    echoTone.frequency.value = 2600;
    this.delay.connect(echoTone);
    echoTone.connect(feedback);
    feedback.connect(this.delay);
    const echoLevel = ctx.createGain();
    echoLevel.gain.value = 0.26;
    echoTone.connect(echoLevel);
    echoLevel.connect(this.pumped);

    // Bass overdrive: squash the wave so it grows harmonics, then tame the fizz.
    this.drive = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * 5) * 0.8;
    }
    this.drive.curve = curve;
    this.drive.oversample = '2x';
    const driveTone = ctx.createBiquadFilter();
    driveTone.type = 'lowpass';
    driveTone.frequency.value = 2400;
    const driveLevel = ctx.createGain();
    driveLevel.gain.value = 0.3;
    this.drive.connect(driveTone);
    driveTone.connect(driveLevel);
    driveLevel.connect(this.pumped);

    // One second of white noise, reused for snares and hats.
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const n = this.noise.getChannelData(0);
    for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
  }

  /** Begin playing, in real time. */
  start(): void {
    if (this.timer !== null) return;
    this.startTime = this.ctx.currentTime + 0.08;
    this.nextBar = 0;
    this.timer = setInterval(() => this.scheduleUntil(this.ctx.currentTime + 0.35), 60);
    this.scheduleUntil(this.ctx.currentTime + 0.35);
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  /** Queue up every bar that starts before `time` (seconds on the context's clock). */
  scheduleUntil(time: number): void {
    while (this.startTime + this.nextBar * BAR < time) {
      this.scheduleBar(this.nextBar, this.startTime + this.nextBar * BAR);
      this.nextBar++;
    }
  }

  /** 0..1: how hard you're riding. Opens up the bass and the pulse. */
  setEnergy(k: number): void {
    this.energy = Math.max(0, Math.min(1, k));
  }

  /** Muffle the whole track (after a wipeout) or open it back up. */
  setMuffled(muffled: boolean): void {
    const now = this.ctx.currentTime;
    this.tone.frequency.cancelScheduledValues(now);
    this.tone.frequency.setTargetAtTime(muffled ? 420 : 18000, now, muffled ? 0.25 : 0.12);
  }

  // --- Arrangement ------------------------------------------------------------

  private scheduleBar(bar: number, t: number): void {
    const intro = bar < INTRO_BARS;
    const songBar = Math.max(0, bar - INTRO_BARS);
    const part = FORM[Math.floor(songBar / 8) % FORM.length];
    const inSection = songBar % 8;
    const chord = intro ? Am : part.chords[inSection];
    const firstTime = songBar < 8;

    this.pad(chord, t, BAR, intro ? 1.6 : 1);
    this.pulse(chord, t, intro ? 0.8 : 1);

    if (intro) {
      // The bass growls in under the pad, and a tom fill leads into the first full bar.
      if (bar >= 2) this.bass(chord, t, false);
      if (bar === INTRO_BARS - 1) this.fill(t);
      return;
    }

    for (let beat = 0; beat < 4; beat++) {
      const bt = t + beat * 4 * STEP;
      this.kick(bt);
      if (beat === 1 || beat === 3) this.snare(bt);
    }
    // Hats on the off-beats only: a steady tick, not a rattle.
    for (let s = 2; s < 16; s += 4) this.hat(t + s * STEP, 0.4 + 0.2 * this.energy, s === 14 && inSection % 4 === 3);
    if (!firstTime) for (let s = 0; s < 16; s += 4) this.hat(t + s * STEP, 0.12);
    this.bass(chord, t, inSection % 2 === 1);
    this.melody(songBar, chord, t);
    if (inSection === 7 && Math.floor(songBar / 8) % 2 === 1) this.fill(t);
  }

  // --- Instruments ------------------------------------------------------------

  private duck(t: number): void {
    const g = this.pumped.gain;
    g.setValueAtTime(0.28, t);
    g.linearRampToValueAtTime(1, t + STEP * 3.2);
  }

  private kick(t: number): void {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(165, t);
    osc.frequency.exponentialRampToValueAtTime(46, t + 0.11);
    gain.gain.setValueAtTime(1.0, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    osc.connect(gain);
    gain.connect(this.tone);
    osc.start(t);
    osc.stop(t + 0.36);
    this.noiseHit(t, 0.012, 3000, 'highpass', 0.25, this.tone);
    this.duck(t);
  }

  private snare(t: number): void {
    const ctx = this.ctx;
    // Body.
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(230, t);
    osc.frequency.exponentialRampToValueAtTime(150, t + 0.09);
    gain.gain.setValueAtTime(0.5, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(gain);
    gain.connect(this.tone);
    osc.start(t);
    osc.stop(t + 0.18);
    // Crack, with a big gated-style tail from the reverb.
    const crack = this.noiseHit(t, 0.2, 1900, 'bandpass', 0.6, this.tone, 0.7);
    crack.connect(this.reverb);
  }

  private hat(t: number, level: number, open = false): void {
    this.noiseHit(t, open ? 0.22 : 0.035, 8200, 'highpass', level * 0.3, this.tone);
  }

  private fill(barStart: number): void {
    const toms = [196, 196, 165, 165, 131, 131, 110, 98];
    toms.forEach((f, i) => {
      const t = barStart + (8 + i) * STEP;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.frequency.setValueAtTime(f * 1.6, t);
      osc.frequency.exponentialRampToValueAtTime(f, t + 0.08);
      gain.gain.setValueAtTime(0.5, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(this.tone);
      gain.connect(this.reverb);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  /** A burst of filtered noise. Returns its output so it can be sent elsewhere too. */
  private noiseHit(
    t: number, decay: number, freq: number, type: BiquadFilterType, level: number, to: AudioNode, q = 0.7,
  ): AudioNode {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + decay);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(to);
    src.start(t, Math.random() * 0.5);
    src.stop(t + decay + 0.02);
    return gain;
  }

  /**
   * The growl: detuned saws an octave apart, pushed through the overdrive,
   * with a resonant filter that opens slowly on the long notes and snaps on
   * the stabs. The last stab of every other bar slides down.
   */
  private bass(chord: Chord, t: number, turnaround: boolean): void {
    const ctx = this.ctx;
    BASS_RHYTHM.forEach(([step, len], i) => {
      const nt = t + step * STEP;
      const dur = len * STEP * 0.94;
      const f = hz(chord.root);
      const long = len > 3;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 9;
      const open = 500 + 700 * this.energy;
      if (long) {
        filter.frequency.setValueAtTime(140, nt);
        filter.frequency.linearRampToValueAtTime(open, nt + dur * 0.7);
        filter.frequency.linearRampToValueAtTime(200, nt + dur);
      } else {
        filter.frequency.setValueAtTime(open * 1.3, nt);
        filter.frequency.exponentialRampToValueAtTime(160, nt + dur);
      }
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, nt);
      gain.gain.linearRampToValueAtTime(0.5, nt + 0.012);
      gain.gain.setValueAtTime(0.5, nt + dur - 0.03);
      gain.gain.linearRampToValueAtTime(0.0001, nt + dur);
      const slide = turnaround && i === BASS_RHYTHM.length - 1;
      for (const [type, detune, oct] of [['sawtooth', -16, 1], ['sawtooth', 15, 1], ['sawtooth', 4, 2], ['square', -3, 1]] as const) {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.detune.value = detune;
        osc.frequency.setValueAtTime(f * oct, nt);
        if (slide) osc.frequency.exponentialRampToValueAtTime(f * oct * 0.75, nt + dur);
        osc.connect(filter);
        osc.start(nt);
        osc.stop(nt + dur + 0.02);
      }
      filter.connect(gain);
      gain.connect(this.drive);
      // A clean sub underneath keeps the bottom solid.
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.frequency.value = f;
      subGain.gain.setValueAtTime(0.0001, nt);
      subGain.gain.linearRampToValueAtTime(0.24, nt + 0.015);
      subGain.gain.setValueAtTime(0.24, nt + dur - 0.03);
      subGain.gain.linearRampToValueAtTime(0.0001, nt + dur);
      sub.connect(subGain);
      subGain.connect(this.pumped);
      sub.start(nt);
      sub.stop(nt + dur + 0.02);
    });
  }

  /** A quiet, even pulse on the chord's root and fifth: movement without bounce. */
  private pulse(chord: Chord, t: number, level: number): void {
    const ctx = this.ctx;
    for (let s = 0; s < 16; s += 2) {
      const nt = t + s * STEP;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = hz(chord.root + 24 + (s % 8 === 6 ? chord.tones[2] : 0));
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 2;
      filter.frequency.setValueAtTime(700 + 1500 * this.energy, nt);
      filter.frequency.exponentialRampToValueAtTime(300, nt + STEP * 1.8);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, nt);
      gain.gain.linearRampToValueAtTime(0.055 * level, nt + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, nt + STEP * 1.9);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.pumped);
      gain.connect(this.delay);
      osc.start(nt);
      osc.stop(nt + STEP * 2);
    }
  }

  /** A slow, wide chord under everything. */
  private pad(chord: Chord, t: number, length: number, level: number): void {
    const ctx = this.ctx;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(500, t);
    filter.frequency.linearRampToValueAtTime(1300, t + length * 0.6);
    filter.frequency.linearRampToValueAtTime(700, t + length);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.05 * level, t + 0.35);
    gain.gain.setValueAtTime(0.05 * level, t + length - 0.1);
    gain.gain.linearRampToValueAtTime(0.0001, t + length + 0.25);
    filter.connect(gain);
    gain.connect(this.pumped);
    gain.connect(this.reverb);
    for (const tone of chord.tones) {
      for (const detune of [-9, 8]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = hz(chord.root + 24 + tone);
        osc.detune.value = detune;
        osc.connect(filter);
        osc.start(t);
        osc.stop(t + length + 0.3);
      }
    }
  }

  private seed = (Math.random() * 0xffffffff) >>> 0;
  private rnd = (): number => {
    this.seed = (this.seed + 0x6d2b79f5) >>> 0;
    let x = this.seed;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  private hook: Hook | null = null;

  /**
   * The melody for one bar. Each eight-bar section has one hook: it plays in
   * some bars and leaves the others empty, landing on a note of that bar's
   * chord. Each new section keeps the hook with a small change, or, less
   * often, starts a new one; the first section, and the odd one later, has none.
   */
  private melody(songBar: number, chord: Chord, t: number): void {
    const inSection = songBar % 8;
    if (inSection === 0) {
      if (songBar < 8) this.hook = null;
      else if (!this.hook) this.hook = makeHook(this.rnd);
      else {
        const roll = this.rnd();
        this.hook = roll < 0.12 ? null : roll < 0.42 ? makeHook(this.rnd) : varyHook(this.hook, this.rnd);
      }
    }
    const hook = this.hook;
    if (!hook) return;
    const mode = hook.plan[inSection];
    if (mode === '.') return;
    // Anchor on the chord note nearest the hook's home.
    const chordNotes = chord.tones.map((s) => (chord.root + s) % 12);
    let anchor = 0;
    let best = Infinity;
    SCALE.forEach((m, i) => {
      const off = Math.abs(m - hook.home) + (chordNotes.includes(m % 12) ? 0 : 6);
      if (off < best) {
        best = off;
        anchor = i;
      }
    });
    hook.rhythm.forEach((step, i) => {
      const last = i === hook.rhythm.length - 1;
      let degree = anchor + hook.shape[i];
      // The answering bar ends by coming home.
      if (mode === 'v' && last) degree = anchor;
      const midi = SCALE[Math.max(0, Math.min(SCALE.length - 1, degree))];
      const next = last ? step + 4 : hook.rhythm[i + 1];
      this.stab(midi, t + step * STEP, Math.min(last ? 4 : 2, next - step), i === 0 || last);
    });
  }

  /** One note of the hook: struck hard, bright for an instant, then gone. The echo fills the gap after it. */
  private stab(midi: number, t: number, steps: number, accent: boolean): void {
    const ctx = this.ctx;
    const length = steps * STEP;
    const level = accent ? 0.15 : 0.11;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 5;
    filter.frequency.setValueAtTime(4200, t);
    filter.frequency.exponentialRampToValueAtTime(700, t + Math.max(0.12, length * 0.9));
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(level, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(level * 0.45, t + length * 0.8);
    gain.gain.linearRampToValueAtTime(0.0001, t + length + 0.05);
    for (const [type, detune, mixLevel] of [['sawtooth', -9, 1], ['sawtooth', 9, 1], ['square', -1200, 0.4]] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.detune.value = detune;
      osc.frequency.value = hz(midi);
      const mix = ctx.createGain();
      mix.gain.value = mixLevel;
      osc.connect(mix);
      mix.connect(filter);
      osc.start(t);
      osc.stop(t + length + 0.1);
    }
    filter.connect(gain);
    gain.connect(this.pumped);
    gain.connect(this.delay);
    gain.connect(this.reverb);
  }
}
