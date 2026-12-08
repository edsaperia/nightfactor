/**
 * The whisper (Ed, 2026-12-08, questions 510 and 511): a whispered voice reading Olga Holtz's
 * "The Riemann Hypothesis for humans" (arXiv:2612.03144, CC BY 4.0) aloud during play, a line at a time,
 * slowly, with a gap of 20 to 60 seconds between lines, from the end of the tutorial on, for the whole run.
 *
 * The script is data (src/audio/reading/lines.json, loaded as its own chunk at the first line, never on the
 * loading path); each line's sound is one file, public/whisper/<id>.m4a (AAC, which iPhone Safari and Chrome
 * both decode), fetched a few lines ahead. A real recording replaces those files one for one, with no code change.
 *
 * It plays on the game's own AudioContext, so the game's sound button mutes it (the master gain), and pausing
 * (which suspends the context) stops both the line and the clock of the gap. It sits low in the mix, under the
 * music, with no ducking (Ed, 2026-12-08); in hyperspace the voice is a little louder and closer.
 *
 * When: mostly just after something dramatic (Ed, 2026-12-08): a wipeout, a ramp jump, a drawbridge leap, a wall
 * cleared, riding into hyperspace, a smash after a quiet spell. A line may start 20 s after the last one ended;
 * the first such moment after that cues it, a beat later; with no such moment it comes anyway, 44 to 60 s on.
 */

/**
 * The phone line (Ed, 2026-12-08: "It has a filter on it that makes it sound like a lofi phonecall"): applied live,
 * so a real recording gets it too. Band-limited to about 300 to 3,400 Hz (two high-passes, two low-passes), a little
 * nasal bump, a waveshaper for saturation and a coarse bit-crush staircase, a faint line hiss while a line plays and
 * the odd tiny dropout or crackle. Biquads, one waveshaper and two small noise buffers: light on phones.
 * `strength` 0 is the clean whisper, 1 the full phone line (default 1); the debug panel's Look folder has the slider.
 */
function phoneCurve(bits: number, drive: number): Float32Array<ArrayBuffer> {
  const n = 2048;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const steps = 2 ** bits;
  const norm = Math.tanh(drive);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const sat = Math.tanh(x * drive) / norm;
    curve[i] = Math.round(sat * steps) / steps;
  }
  return curve;
}

function noiseBuffer(ctx: BaseAudioContext, seconds: number, crackle: boolean): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    // a crackle: sparse sharp ticks, fading; hiss: plain white noise
    d[i] = crackle ? (Math.random() < 0.04 ? w : w * 0.15) * (1 - i / len) : w;
  }
  return buf;
}

/** One line of the script (an entry with an `id`); entries with `skip` note what was left out. */
export interface WhisperEntry {
  id?: string;
  text?: string;
  section?: string;
  skip?: string;
  adapted?: boolean;
  /** a critical phrase said twice */
  repeat?: boolean;
  /** not in the paper (the opening line, the closing credit) */
  added?: boolean;
  /** moved from earlier in the paper (the acknowledgements, to the end) */
  moved?: boolean;
  /** the first or last line of a section: the cassette and answering-machine sounds play before or after it */
  sectionStart?: boolean;
  sectionEnd?: boolean;
}

/**
 * Every knob on the voice's sound, in one place (Ed, 2026-12-08: "make a lab where I can adjust the filters on the voice
 * then copy the settings to you"; the lab is whisper.html, src/whisperLab.ts). The game plays DEFAULT_VOICE.
 */
export interface VoiceSettings {
  /** the voice's level in the mix (and in hyperspace, × hyperBoost) */
  level: number;
  hyperBoost: number;
  /** cents up (100 a semitone): detuned, so it also plays faster */
  pitch: number;
  /** the phone line, 0 the clean whisper to 1 the full line */
  phone: number;
  /** the line's band, Hz */
  lowCut: number;
  highCut: number;
  /** the nasal bump: its centre (Hz) and gain (dB) */
  nasalFreq: number;
  nasalGain: number;
  /** saturation: the level into the shaper, its drive, and the bit depth of its staircase */
  shaperIn: number;
  drive: number;
  bits: number;
  /** the line's hiss level during a line */
  hiss: number;
  /** the chance of a crackle in a line, and its level */
  crackleChance: number;
  crackleLevel: number;
  /** the chance of a dropout in a line, and how far the line dips (1: not at all, 0: gone) */
  dropoutChance: number;
  dropoutDepth: number;
  /** the high shelf above 3.5 kHz, dB (in the city; hyperspace adds 4) */
  presence: number;
  /** how far away it sounds, 0 to 1: the highs rolled off, the direct voice lower, more room */
  distance: number;
  /** the room: its size (× the delay lengths), its decay (feedback) and its tone (the low-pass in its loop, Hz) */
  roomSize: number;
  roomDecay: number;
  roomTone: number;
}

/** Ed's settings from the whisper lab (2026-12-08). */
export const DEFAULT_VOICE: VoiceSettings = {
  level: 0.06,
  hyperBoost: 1,
  pitch: 70,
  phone: 1,
  lowCut: 1200,
  highCut: 8500,
  nasalFreq: 2670,
  nasalGain: -6,
  shaperIn: 0.71,
  drive: 5.4,
  bits: 5,
  hiss: 0.031,
  crackleChance: 0.4,
  crackleLevel: 0.02,
  dropoutChance: 0.6,
  dropoutDepth: 0.4,
  presence: 9,
  distance: 0,
  roomSize: 1.2,
  roomDecay: 0.58,
  roomTone: 6450,
};

/** Each knob's range and step, for the lab's sliders. */
export const VOICE_RANGES: Record<keyof VoiceSettings, [number, number, number]> = {
  level: [0, 1.5, 0.01],
  hyperBoost: [1, 2.5, 0.01],
  pitch: [-600, 1200, 10],
  phone: [0, 1, 0.01],
  lowCut: [50, 1200, 10],
  highCut: [1500, 12000, 50],
  nasalFreq: [500, 4000, 10],
  nasalGain: [-6, 12, 0.5],
  shaperIn: [0.05, 2, 0.01],
  drive: [0.5, 8, 0.1],
  bits: [3, 16, 1],
  hiss: [0, 0.05, 0.001],
  crackleChance: [0, 1, 0.05],
  crackleLevel: [0, 0.2, 0.005],
  dropoutChance: [0, 1, 0.05],
  dropoutDepth: [0, 1, 0.05],
  presence: [-12, 12, 0.5],
  distance: [0, 1, 0.01],
  roomSize: [0.3, 3, 0.05],
  roomDecay: [0, 0.85, 0.01],
  roomTone: [500, 8000, 50],
};

/** Settings from pasted JSON (unknown keys dropped, missing ones the defaults, each held to its range). */
export function parseVoiceSettings(text: string): VoiceSettings {
  const out = { ...DEFAULT_VOICE };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return out;
  }
  if (!raw || typeof raw !== 'object') return out;
  for (const k of Object.keys(DEFAULT_VOICE) as (keyof VoiceSettings)[]) {
    const v = (raw as Record<string, unknown>)[k];
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.max(VOICE_RANGES[k][0], Math.min(VOICE_RANGES[k][1], v));
  }
  return out;
}

const ROOM_DELAYS = [0.037, 0.053, 0.071];

/** the gap between lines, seconds (Ed, question 511) */
export const GAP_MIN = 20;
export const GAP_MAX = 60;
/** lines come in runs (Ed, 2026-12-08: "it should say two lines at once, not just one ... with a gap of 3-5 seconds
 *  between"; then "when she is triggered, give us four lines, with 3-5 seconds pause between"): each follows the last
 *  after this gap, seconds; after the run, the long gap */
export const RUN_LINES = 4;
export const PAIR_GAP_MIN = 3;
export const PAIR_GAP_MAX = 5;
/** after the last line the reading starts again from the title, after a longer rest */
const REST_AFTER_END = 120;
/** lines fetched and decoded ahead of the one playing */
const AHEAD = 3;

const STORE_ON = 'battlebike.whisper';
const STORE_AT = 'battlebike.whisperAt';

/** The gap before line `index` (seconds), the same for the same run seed: GAP_MIN to GAP_MAX. */
export function gapFor(seed: number, index: number, min = GAP_MIN, max = GAP_MAX): number {
  // A small integer hash (mulberry32's mixer) of the seed and the line's place.
  let t = (Math.imul(seed | 0, 0x9e3779b1) + Math.imul(index + 1, 0x85ebca77)) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const u = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return min + u * (max - min);
}

/** When the next line starts: at the cue a dramatic moment set, or at the latest time if none came first. */
export function nextStart(latest: number, cueAt: number | null): number {
  return cueAt === null ? latest : Math.min(latest, cueAt);
}

/** The ids of the script's spoken lines, in order. */
export function lineIds(entries: readonly WhisperEntry[]): string[] {
  return entries.filter((e) => typeof e.id === 'string' && e.text).map((e) => e.id!);
}

/** Whether the whisper is switched on (the pause screen's switch; on unless switched off). */
export function whisperSaved(): boolean {
  try {
    return localStorage.getItem(STORE_ON) !== '0';
  } catch {
    return true;
  }
}

function loadAt(): number {
  try {
    return Math.max(0, Math.floor(Number(localStorage.getItem(STORE_AT)) || 0));
  } catch {
    return 0;
  }
}

function saveAt(i: number): void {
  try {
    localStorage.setItem(STORE_AT, String(i));
  } catch {
    /* no storage: the next visit starts from the title */
  }
}

/** What the whisper is doing, for the debug readout and automated checks. */
export interface WhisperStatus {
  on: boolean;
  active: boolean;
  /** the next line to play (its place in the script) */
  at: number;
  lines: number;
  /** the line playing now, or null */
  playing: string | null;
  /** seconds (on the audio clock) until the next line may start, or null while a line plays or nothing is due */
  nextIn: number | null;
  /** ids played this visit, in order */
  played: string[];
  /** lines fetched and decoded, ready */
  ready: string[];
  hyperspace: boolean;
  /** the last dramatic moment that cued a line, or null */
  cue: string | null;
}

export class Whisper {
  /** where the line files are, relative to the page */
  base = 'whisper/';
  /** the voice's sound (VoiceSettings; the lab's knobs; Ed's from the lab, 2026-12-08). */
  private v: VoiceSettings = { ...DEFAULT_VOICE };
  /** gap range, seconds (?whisper=now shortens it to hear the reading quickly) */
  gapMin = GAP_MIN;
  gapMax = GAP_MAX;
  /** seconds before the first line once play begins (null: a normal gap) */
  firstGap: number | null = null;

  private on = whisperSaved();
  private active = false;
  private muted = false;
  private hyper = false;
  private seed = 1;
  private ids: string[] | null = null;
  /** which lines open or close a section */
  private marks = new Map<string, { start: boolean; end: boolean }>();
  private loading: Promise<void> | null = null;
  private at = loadAt();
  /** audio-clock time the next line may start, or null until play first begins */
  private dueAt: number | null = null;
  /** audio-clock time before which no line starts, and the time a dramatic moment has cued the next line for */
  private earliestAt = 0;
  private cueAt: number | null = null;
  private lastCue: string | null = null;
  private source: AudioBufferSourceNode | null = null;
  private playingId: string | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private fetching = new Set<string>();
  private played: string[] = [];
  /** files that failed in a row: after a few the whisper gives up for this visit (no files deployed, offline) */
  private failures = 0;
  /** lines heard so far in this run (RUN_LINES): while short of it, the next follows after PAIR_GAP */
  private inRun = 0;

  private readonly voice: GainNode;
  /** distance (Ed, 2026-12-08: "is there a way to make the voice sound further away?"): the highs rolled off, the
   *  direct voice lower, a small room of three short feedback delays (cheap on the audio thread, unlike a convolver) */
  private readonly far: BiquadFilterNode;
  private readonly direct: GainNode;
  private readonly roomSend: GainNode;
  private readonly out: GainNode;
  private readonly band: { hp: BiquadFilterNode[]; nasal: BiquadFilterNode; shaperIn: GainNode; shaper: WaveShaperNode; lp: BiquadFilterNode[] };
  private readonly room: { delay: DelayNode; damp: BiquadFilterNode; fb: GainNode }[] = [];
  private curveKey = '';
  private readonly presence: BiquadFilterNode;
  /** each line goes in here, then clean (dry) and through the phone line (wet), mixed by `phoneStrength` */
  private readonly input: GainNode;
  private readonly dry: GainNode;
  private readonly wet: GainNode;
  /** the phone line's own level, dipped for a dropout */
  private readonly line: GainNode;
  /** where the hiss and crackles go in: after the bit-crush (crushed, a faint hiss became a train of clicks), through the top of the band-limit */
  private readonly lineIn: AudioNode;
  private readonly hissBuf: AudioBuffer;
  private readonly crackleBuf: AudioBuffer;
  private hiss: AudioBufferSourceNode | null = null;

  constructor(
    private ctx: BaseAudioContext,
    destination: AudioNode,
  ) {
    this.presence = ctx.createBiquadFilter();
    this.presence.type = 'highshelf';
    this.presence.frequency.value = 3500;
    this.voice = ctx.createGain();
    this.presence.connect(this.voice);
    this.far = ctx.createBiquadFilter();
    this.far.type = 'lowpass';
    this.far.Q.value = 0.5;
    this.direct = ctx.createGain();
    this.roomSend = ctx.createGain();
    this.out = ctx.createGain();
    this.voice.connect(this.far);
    this.far.connect(this.direct);
    this.direct.connect(this.out);
    this.far.connect(this.roomSend);
    // The room: three delays of different lengths, each feeding itself back through a dull low-pass.
    for (let i = 0; i < ROOM_DELAYS.length; i++) {
      const d = ctx.createDelay(0.3);
      const damp = ctx.createBiquadFilter();
      damp.type = 'lowpass';
      const g = ctx.createGain();
      this.room.push({ delay: d, damp, fb: g });
      this.roomSend.connect(d);
      d.connect(damp);
      damp.connect(g);
      g.connect(d);
      damp.connect(this.out);
    }
    this.out.connect(destination);

    // The phone line.
    this.input = ctx.createGain();
    this.dry = ctx.createGain();
    this.wet = ctx.createGain();
    this.line = ctx.createGain();
    const filter = (type: BiquadFilterType, f: number, q = 0.707, gain = 0) => {
      const b = ctx.createBiquadFilter();
      b.type = type;
      b.frequency.value = f;
      b.Q.value = q;
      b.gain.value = gain;
      return b;
    };
    this.band = {
      hp: [filter('highpass', 300), filter('highpass', 300)],
      nasal: filter('peaking', 1600, 1.2, 4),
      shaperIn: ctx.createGain(),
      shaper: ctx.createWaveShaper(),
      lp: [filter('lowpass', 3400), filter('lowpass', 3400)],
    };
    const b = this.band;
    const chain: AudioNode[] = [b.hp[0], b.hp[1], b.nasal, b.shaperIn, b.shaper, b.lp[0], b.lp[1]];
    // The shaper's input at half level (its curve is steep, 2.3x for small signals); 8 bits, oversampled (Ed,
    // 2026-12-08, "the audio is crackling": at 6 bits the quiet ends of words and the hiss fell into a coarse staircase
    // that clicked).
    b.shaper.oversample = '2x';
    this.input.connect(this.dry);
    this.input.connect(chain[0]);
    for (let i = 0; i < chain.length - 1; i++) chain[i].connect(chain[i + 1]);
    chain[chain.length - 1].connect(this.line);
    this.line.connect(this.wet);
    this.dry.connect(this.presence);
    this.wet.connect(this.presence);
    this.lineIn = chain[5];
    this.hissBuf = noiseBuffer(ctx, 2, false);
    this.crackleBuf = noiseBuffer(ctx, 0.05, true);
    this.setVoice(this.v);
  }

  /** The voice's sound, all at once (the lab's Copy gives these; the game plays DEFAULT_VOICE). */
  setVoice(v: VoiceSettings): void {
    this.v = { ...v };
    const now = this.ctx.currentTime, T = 0.05;
    const set = (p: AudioParam, x: number) => p.setTargetAtTime(x, now, T);
    // the phone line, dry against wet (the band-limit takes away loudness: a little make-up on the wet side)
    set(this.dry.gain, 1 - v.phone);
    set(this.wet.gain, v.phone * 1.1);
    for (const f of this.band.hp) set(f.frequency, v.lowCut);
    for (const f of this.band.lp) set(f.frequency, v.highCut);
    set(this.band.nasal.frequency, v.nasalFreq);
    set(this.band.nasal.gain, v.nasalGain);
    set(this.band.shaperIn.gain, v.shaperIn);
    const key = `${v.bits}/${v.drive}`;
    if (key !== this.curveKey) {
      this.curveKey = key;
      this.band.shaper.curve = phoneCurve(Math.round(v.bits), v.drive);
    }
    set(this.voice.gain, this.hyper ? v.level * v.hyperBoost : v.level);
    set(this.presence.gain, v.presence + (this.hyper ? 4 : 0));
    // distance
    const d = v.distance;
    set(this.far.frequency, 20000 * Math.pow(1800 / 20000, d));
    set(this.direct.gain, 1 - 0.6 * d);
    set(this.roomSend.gain, 0.5 * d);
    this.room.forEach((r, i) => {
      set(r.delay.delayTime, Math.min(0.29, ROOM_DELAYS[i] * v.roomSize));
      set(r.damp.frequency, v.roomTone);
      set(r.fb.gain, v.roomDecay * (1.05 - 0.05 * i));
    });
  }

  /** The voice's sound now. */
  get voiceSettings(): VoiceSettings {
    return { ...this.v };
  }

  /** How much higher the voice plays, cents. */
  get pitch(): number {
    return this.v.pitch;
  }

  set pitch(cents: number) {
    this.v.pitch = cents;
  }

  /** The voice's output (after its level), for the audio check's meter. */
  get voiceOut(): AudioNode {
    return this.out;
  }

  /** How far away the voice sounds, 0 (close) to 1 (across a room), for the debug panel. */
  setDistance(k: number): void {
    this.setVoice({ ...this.v, distance: Math.max(0, Math.min(1, k)) });
  }

  get distance(): number {
    return this.v.distance;
  }

  /** The phone line's strength, 0 (clean) to 1 (full), for the debug panel. */
  setPhoneStrength(s: number): void {
    this.setVoice({ ...this.v, phone: Math.max(0, Math.min(1, s)) });
  }

  get phoneStrength(): number {
    return this.v.phone;
  }

  /** The line's hiss, the odd dropout and crackle, for one line of `seconds` starting at `at`. */
  private lineNoise(at: number, seconds: number): void {
    const ctx = this.ctx;
    const v = this.v;
    if (v.phone <= 0) return;
    // The hiss: faint, under the whole line.
    const hiss = ctx.createBufferSource();
    hiss.buffer = this.hissBuf;
    hiss.loop = true;
    const hissLevel = ctx.createGain();
    hissLevel.gain.value = v.hiss;
    hiss.connect(hissLevel);
    hissLevel.connect(this.lineIn);
    hiss.start(at - 0.2);
    hiss.stop(at + seconds + 0.25);
    this.hiss = hiss;
    // Now and then a dropout (40 to 90 ms, the line nearly gone) and a crackle or two.
    const g = this.line.gain;
    g.cancelScheduledValues(at);
    g.setValueAtTime(1, at);
    // (subtle: the line dips, it never quite goes; Ed heard the old ones as the game crackling)
    if (Math.random() < v.dropoutChance && seconds > 1.5) {
      const t = at + 0.4 + Math.random() * (seconds - 0.9);
      const len = 0.04 + Math.random() * 0.05;
      g.setValueAtTime(1, t);
      g.linearRampToValueAtTime(v.dropoutDepth, t + 0.015);
      g.setValueAtTime(v.dropoutDepth, t + len);
      g.linearRampToValueAtTime(1, t + len + 0.02);
    }
    const crackles = Math.random() < v.crackleChance ? 1 : 0;
    for (let k = 0; k < crackles; k++) {
      const c = ctx.createBufferSource();
      c.buffer = this.crackleBuf;
      const level = ctx.createGain();
      level.gain.value = v.crackleLevel * (0.75 + Math.random() * 0.5);
      c.connect(level);
      level.connect(this.lineIn);
      c.start(at + Math.random() * seconds);
    }
  }

  /** The pause screen's switch (saved). Switching off stops a line at once. */
  setOn(on: boolean): void {
    this.on = on;
    try {
      localStorage.setItem(STORE_ON, on ? '1' : '0');
    } catch {
      /* not saved: holds for this visit */
    }
    if (!on) this.stopLine();
  }

  get isOn(): boolean {
    return this.on;
  }

  /** The run's seed, for the gaps. */
  setSeed(seed: number): void {
    this.seed = seed;
  }

  /** In play (not the title card, not the tutorial). The first line comes a gap after play begins. */
  setActive(active: boolean): void {
    this.active = active;
  }

  /** The game's sound button: muted, no line plays (one playing stops, to be heard again later). */
  setMuted(muted: boolean): void {
    if (muted) this.stopLine();
    // Sound back on: a fresh wait (a dramatic moment from 10 s on cues the next line), not a line at once.
    else if (this.muted) {
      this.dueAt = null;
      this.cueAt = null;
    }
    this.muted = muted;
  }

  /** In hyperspace the voice is a little louder and closer. */
  setHyperspace(on: boolean): void {
    if (on === this.hyper) return;
    this.hyper = on;
    const now = this.ctx.currentTime;
    this.voice.gain.setTargetAtTime(on ? this.v.level * this.v.hyperBoost : this.v.level, now, 0.8);
    this.presence.gain.setTargetAtTime(this.v.presence + (on ? 4 : 0), now, 0.8);
  }

  /** Called every frame. Cheap: it only looks at the clock, and starts a fetch or a line when one is due. */
  update(): void {
    if (!this.on || !this.active || this.muted) return;
    if (this.ctx.state !== 'running') return;
    if (!this.ids) {
      this.loadScript();
      return;
    }
    if (this.ids.length === 0) return;
    const now = this.ctx.currentTime;
    if (this.dueAt === null) {
      // The first line of a ride (or after the whisper comes back on): a dramatic moment from 10 s in cues it.
      this.dueAt = now + (this.firstGap ?? gapFor(this.seed, this.at, this.gapMin, this.gapMax));
      this.earliestAt = now + (this.firstGap ?? this.gapMin / 2);
      this.cueAt = null;
    }
    this.prefetch();
    if (this.source || now < nextStart(this.dueAt, this.cueAt)) return;
    const id = this.ids[this.at % this.ids.length];
    const buffer = this.buffers.get(id);
    if (!buffer) return; // still on its way: it plays when it arrives
    this.play(id, buffer);
  }

  private loadScript(): void {
    if (this.loading) return;
    this.loading = import('./reading/lines.json')
      .then((m) => {
        const doc = (m as unknown as { default: { entries: WhisperEntry[] } }).default;
        this.ids = lineIds(doc.entries);
        for (const e of doc.entries) if (e.id && (e.sectionStart || e.sectionEnd)) this.marks.set(e.id, { start: !!e.sectionStart, end: !!e.sectionEnd });
        if (this.at >= this.ids.length) this.at = 0;
      })
      .catch(() => {
        this.ids = [];
      });
  }

  private prefetch(): void {
    const ids = this.ids!;
    for (let k = 0; k < AHEAD; k++) {
      const id = ids[(this.at + k) % ids.length];
      if (this.buffers.has(id) || this.fetching.has(id)) continue;
      this.fetching.add(id);
      fetch(`${this.base}${id}.m4a`)
        .then((r) => {
          if (!r.ok) throw new Error(`${r.status}`);
          return r.arrayBuffer();
        })
        .then((bytes) => this.ctx.decodeAudioData(bytes))
        .then((buffer) => {
          this.failures = 0;
          this.buffers.set(id, buffer);
        })
        .catch(() => {
          // A missing or broken file: skip that line rather than wait on it for ever, and after a few
          // failures in a row stop asking (the files are not there, or the network is gone).
          if (++this.failures >= 3) this.ids = [];
          else if (this.ids && this.ids[this.at % this.ids.length] === id) this.advance(false);
        })
        .finally(() => this.fetching.delete(id));
    }
  }

  private play(id: string, buffer: AudioBuffer): void {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    // Higher (Ed, 2026-12-08: "can we make it higher pitched somehow?"): detuned up, which lifts the whisper's
    // formants (it has no voiced pitch) and plays it a little faster with them.
    src.detune.value = this.pitch;
    src.connect(this.input);
    const now = ctx.currentTime;
    const mark = this.marks.get(id);
    const finish = () => {
      if (this.source !== src) return;
      this.source = null;
      this.playingId = null;
      this.advance(true);
    };
    src.onended = () => {
      if (this.source !== src) return;
      if (!mark?.end) return finish();
      // The end of a section: the answering machine's beeps, the stop key, a rewind. Timed on the audio clock
      // (a silent buffer as long as the sounds), so pausing holds it too.
      const tail = this.tapeOut(ctx.currentTime);
      const wait = ctx.createBufferSource();
      wait.buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * tail), ctx.sampleRate);
      wait.connect(this.voice);
      wait.onended = finish;
      wait.start();
    };
    this.source = src;
    this.playingId = id;
    this.played.push(id);
    // A little lead-in; at the start of a section, the cassette's
    // play key and the answering machine's beep first.
    const lead = mark?.start ? 0.25 + this.tapeIn(now + 0.25) : 0.35;
    src.start(now + lead);
    this.lineNoise(now + lead, buffer.duration / 2 ** (this.pitch / 1200));
  }

  /**
   * The cassette and answering machine (Ed, 2026-12-08: "answering machine and cassette sounds at the start and end
   * of each section"), synthesised here: no files. The keys' clunks and the tape's motor go in clean; the beeps go
   * through the phone line. Each returns how long it lasts.
   */
  private noise(at: number, dur: number, type: BiquadFilterType, f: number, q: number, level: number, to = this.presence as AudioNode, fTo?: number): void {
    const ctx = this.ctx;
    const n = ctx.createBufferSource();
    n.buffer = this.hissBuf;
    n.loop = true;
    const bq = ctx.createBiquadFilter();
    bq.type = type;
    bq.frequency.setValueAtTime(f, at);
    if (fTo) bq.frequency.exponentialRampToValueAtTime(fTo, at + dur);
    bq.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(level, at + Math.min(0.01, dur / 4));
    g.gain.setValueAtTime(level, at + dur * 0.6);
    g.gain.linearRampToValueAtTime(0, at + dur);
    n.connect(bq);
    bq.connect(g);
    g.connect(to);
    n.start(at, Math.random() * 1.5);
    n.stop(at + dur + 0.05);
  }

  private tone(at: number, dur: number, freq: number, level: number, to: AudioNode, slide?: number): void {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(freq, at);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, at + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(level, at + 0.006);
    g.gain.setValueAtTime(level, at + dur - 0.012);
    g.gain.linearRampToValueAtTime(0, at + dur);
    o.connect(g);
    g.connect(to);
    o.start(at);
    o.stop(at + dur + 0.02);
  }

  /** a cassette key going down: a plastic click and a small thump */
  private clunk(at: number, level = 1): void {
    this.noise(at, 0.03, 'bandpass', 2400, 1.5, 0.25 * level);
    this.tone(at + 0.005, 0.07, 110, 0.18 * level, this.presence, 60);
  }

  /** play: the key, the motor and tape coming up to speed, then the answering machine's long beep */
  private tapeIn(at: number): number {
    this.clunk(at);
    this.noise(at + 0.04, 1.3, 'bandpass', 180, 3, 0.03);
    this.noise(at + 0.04, 1.3, 'highpass', 5000, 0.7, 0.012);
    this.tone(at + 0.6, 0.5, 1000, 0.1, this.input);
    return 1.35;
  }

  /** the end of a section: three short beeps, the stop key, a short rewind whirr, the key springing back */
  private tapeOut(at: number): number {
    for (let k = 0; k < 3; k++) this.tone(at + 0.25 + k * 0.2, 0.11, 1400, 0.08, this.input);
    this.clunk(at + 1.0);
    this.noise(at + 1.05, 0.8, 'bandpass', 500, 4, 0.05, this.presence, 2600);
    this.clunk(at + 1.9, 0.6);
    return 2.1;
  }

  /** The voice's level in the city (the debug panel's slider); hyperspace keeps the same ratio louder. */
  setLevel(level: number): void {
    this.setVoice({ ...this.v, level: Math.max(0, level) });
  }

  /** For the lab: play line `id` now, from its decoded sound. */
  playNow(id: string, buffer: AudioBuffer): void {
    this.stopLine();
    this.play(id, buffer);
  }

  /**
   * Something dramatic has just happened (`kind` names it, for checks): the next line starts `delay` seconds from
   * now, once the 20 s since the last line are up. A moment a few seconds early still counts, held to the 20 s.
   */
  cue(kind: string, delay = 1.5): void {
    if (!this.on || !this.active || this.muted || this.source || this.cueAt !== null || this.dueAt === null) return;
    const now = this.ctx.currentTime;
    if (this.earliestAt - now > 4) return;
    this.cueAt = Math.max(this.earliestAt, now + delay);
    this.lastCue = kind;
  }

  /** On to the next line, after a gap; saved, so the next visit carries on from there. */
  private advance(heard: boolean): void {
    const ids = this.ids;
    if (!ids || !ids.length) return; // (the lab plays lines without the script)
    const id = ids[this.at % ids.length];
    this.buffers.delete(id);
    this.at++;
    // With no dramatic moment, the line comes anyway late in the window (44 to 60 s).
    let gap = gapFor(this.seed, this.at, this.gapMin + (this.gapMax - this.gapMin) * 0.6, this.gapMax);
    let earliest = this.gapMin;
    // A run of RUN_LINES lines, 3 to 5 s apart. A section's end breaks the run (the tape stops).
    this.inRun = heard ? this.inRun + 1 : 0;
    const runNext = heard && this.inRun < RUN_LINES && !this.marks.get(id)?.end && this.at < ids.length;
    if (runNext) gap = earliest = gapFor(this.seed + 7919, this.at, PAIR_GAP_MIN, PAIR_GAP_MAX);
    else this.inRun = 0;
    if (this.at >= ids.length) {
      this.at = 0;
      gap = Math.max(gap, REST_AFTER_END * (this.gapMax / GAP_MAX));
      earliest = gap;
    }
    saveAt(this.at);
    const now = this.ctx.currentTime;
    this.dueAt = now + (heard ? gap : 5);
    this.earliestAt = now + (heard ? earliest : 5);
    this.cueAt = null;
  }

  private stopLine(): void {
    const src = this.source;
    if (!src) return;
    this.source = null;
    this.playingId = null;
    try {
      src.stop();
      this.hiss?.stop();
    } catch {
      /* already stopped */
    }
    this.hiss = null;
    this.inRun = 0;
    // The interrupted line is heard again, a gap after the whisper comes back on.
    this.dueAt = null;
    this.cueAt = null;
  }

  status(): WhisperStatus {
    const now = this.ctx.currentTime;
    return {
      on: this.on,
      active: this.active,
      at: this.at,
      lines: this.ids?.length ?? 0,
      playing: this.playingId,
      nextIn: this.source || this.dueAt === null ? null : Math.max(0, nextStart(this.dueAt, this.cueAt) - now),
      cue: this.lastCue,
      played: [...this.played],
      ready: [...this.buffers.keys()],
      hyperspace: this.hyper,
    };
  }

  /** For checks and ?whisper=now: bring the next line forward to now. */
  hurry(): void {
    if (!this.source) this.dueAt = this.earliestAt = this.ctx.currentTime;
  }

  /** For checks: start the reading from line `i`. */
  jumpTo(i: number): void {
    this.stopLine();
    this.at = Math.max(0, Math.floor(i));
    saveAt(this.at);
    this.dueAt = null;
  }
}
