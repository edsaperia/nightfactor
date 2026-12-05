/**
 * The soundtrack: a synthwave track played live by Web Audio oscillators.
 * Nothing is recorded; every note is scheduled a moment before it sounds.
 *
 * 118 beats a minute, in A minor. Two eight-bar sections (A and B) over
 * pulsing bass, four-on-the-floor drums, an arpeggio, a pad and a lead line.
 * The bass, pad and arpeggio duck on every kick drum, which gives the pump.
 *
 * It only needs a BaseAudioContext, so the same code can be rendered offline
 * to check it.
 */

const BPM = 118;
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
const C: Chord = { root: 36, tones: [0, 4, 7] };
const G: Chord = { root: 31, tones: [0, 4, 7] };
const Em: Chord = { root: 28, tones: [0, 3, 7] };

/** [step within the bar, MIDI note, length in steps] */
type Note = [number, number, number];

interface Section {
  chords: Chord[];
  lead: Note[][];
}

const A: Section = {
  chords: [Am, Am, F, F, C, C, G, G],
  lead: [
    [[0, 76, 4], [6, 74, 2], [8, 72, 4], [12, 69, 4]],
    [[2, 71, 2], [4, 72, 4], [8, 76, 8]],
    [[0, 77, 6], [6, 76, 2], [8, 72, 4], [12, 69, 4]],
    [[0, 72, 4], [4, 74, 4], [8, 76, 8]],
    [[0, 79, 6], [6, 76, 2], [8, 72, 4], [12, 76, 4]],
    [[0, 74, 4], [4, 76, 2], [6, 79, 10]],
    [[0, 71, 4], [4, 74, 4], [8, 79, 4], [12, 81, 4]],
    [[0, 79, 6], [6, 76, 2], [8, 74, 8]],
  ],
};

const B: Section = {
  chords: [F, F, G, G, Am, Am, Em, G],
  lead: [
    [[0, 81, 8], [8, 79, 4], [12, 77, 4]],
    [[0, 76, 4], [4, 77, 4], [8, 81, 8]],
    [[0, 83, 8], [8, 81, 4], [12, 79, 4]],
    [[0, 74, 4], [4, 79, 4], [8, 83, 8]],
    [[0, 84, 6], [6, 83, 2], [8, 81, 4], [12, 76, 4]],
    [[0, 81, 12], [12, 79, 4]],
    [[0, 79, 4], [4, 76, 4], [8, 71, 8]],
    [[0, 74, 4], [4, 79, 4], [8, 83, 4], [12, 86, 4]],
  ],
};

/** The song: a four-bar intro, then these sections round and round. */
const FORM: { section: Section; lead: boolean }[] = [
  { section: A, lead: false },
  { section: A, lead: true },
  { section: B, lead: true },
  { section: A, lead: true },
  { section: B, lead: true },
  { section: B, lead: false },
];
const INTRO_BARS = 4;

export class Music {
  readonly out: GainNode;
  private pumped: GainNode;
  private tone: BiquadFilterNode;
  private reverb: ConvolverNode;
  private delay: DelayNode;
  private noise: AudioBuffer;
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
    this.out.gain.value = 0.8;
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
    echoLevel.gain.value = 0.3;
    echoTone.connect(echoLevel);
    echoLevel.connect(this.pumped);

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

  /** 0..1: how hard you're riding. Brightens the arpeggio and hats. */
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
    const chord = intro ? Am : part.section.chords[inSection];
    const firstTime = songBar < 8;

    this.pad(chord, t, BAR, intro ? 1.6 : 1);
    this.arp(chord, t, intro ? 1.0 + bar * 0.25 : 1);

    if (intro) {
      // Hats creep in, and a tom fill leads into the first full bar.
      if (bar >= 2) for (let s = 0; s < 16; s += 2) this.hat(t + s * STEP, 0.25);
      if (bar === INTRO_BARS - 1) this.fill(t);
      return;
    }

    for (let beat = 0; beat < 4; beat++) {
      const bt = t + beat * 4 * STEP;
      this.kick(bt);
      if (beat === 1 || beat === 3) this.snare(bt);
    }
    for (let s = 0; s < 16; s++) {
      const offbeat = s % 4 === 2;
      if (firstTime && !offbeat) continue; // sparser hats first time round
      this.hat(t + s * STEP, offbeat ? 0.55 : 0.2 + 0.2 * this.energy, offbeat && s === 14 && inSection % 2 === 1);
    }
    this.bass(chord, t, inSection % 2 === 1);
    if (part.lead) for (const [step, midi, len] of part.section.lead[inSection]) this.lead(midi, t + step * STEP, len * STEP);
    if (inSection === 7) this.fill(t);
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

  /** Eighth-note bass pulse on the root, with an octave jump to turn the phrase round. */
  private bass(chord: Chord, t: number, turnaround: boolean): void {
    const ctx = this.ctx;
    for (let i = 0; i < 8; i++) {
      const nt = t + i * 2 * STEP;
      const up = (turnaround && i >= 6) || i === 3;
      const f = hz(chord.root + (up ? 12 : 0));
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 6;
      filter.frequency.setValueAtTime(900 + 500 * this.energy, nt);
      filter.frequency.exponentialRampToValueAtTime(140, nt + STEP * 1.7);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, nt);
      gain.gain.linearRampToValueAtTime(0.42, nt + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, nt + STEP * 1.9);
      for (const [type, detune, oct] of [['sawtooth', -6, 1], ['square', 5, 1], ['sine', 0, 0.5]] as const) {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = f * oct;
        osc.detune.value = detune;
        osc.connect(type === 'sine' ? gain : filter);
        osc.start(nt);
        osc.stop(nt + STEP * 2);
      }
      filter.connect(gain);
      gain.connect(this.pumped);
    }
  }

  /** Sixteenth-note arpeggio climbing and falling through the chord. */
  private arp(chord: Chord, t: number, level: number): void {
    const ctx = this.ctx;
    const [a, b, c] = chord.tones;
    const shape = [a, b, c, a + 12, c, b, a + 12, c, b + 12, c, a + 12, b, c, a + 12, b + 12, c];
    for (let s = 0; s < 16; s++) {
      const nt = t + s * STEP;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = hz(chord.root + 24 + shape[s]);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 3;
      filter.frequency.setValueAtTime(1500 + 2600 * this.energy, nt);
      filter.frequency.exponentialRampToValueAtTime(500, nt + STEP * 0.9);
      const gain = ctx.createGain();
      const accent = s % 4 === 0 ? 1 : 0.7;
      gain.gain.setValueAtTime(0.0001, nt);
      gain.gain.linearRampToValueAtTime(0.1 * level * accent, nt + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.001, nt + STEP * 0.95);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.pumped);
      gain.connect(this.delay);
      osc.start(nt);
      osc.stop(nt + STEP);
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

  /** The melody: two detuned saws with vibrato, echo and reverb. */
  private lead(midi: number, t: number, length: number): void {
    const ctx = this.ctx;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 2;
    filter.frequency.setValueAtTime(1200, t);
    filter.frequency.linearRampToValueAtTime(3800, t + 0.06);
    filter.frequency.setTargetAtTime(2200, t + 0.06, 0.2);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.13, t + 0.02);
    gain.gain.setTargetAtTime(0.09, t + 0.02, 0.15);
    gain.gain.setTargetAtTime(0.0001, t + length - 0.03, 0.05);
    const vibrato = ctx.createOscillator();
    vibrato.frequency.value = 5.6;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(length > STEP * 5 ? 9 : 0, t + Math.min(length, 0.45));
    vibrato.connect(depth);
    for (const detune of [-7, 7]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = hz(midi);
      osc.detune.value = detune;
      depth.connect(osc.detune);
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + length + 0.3);
    }
    vibrato.start(t);
    vibrato.stop(t + length + 0.3);
    filter.connect(gain);
    gain.connect(this.pumped);
    gain.connect(this.delay);
    gain.connect(this.reverb);
  }
}
