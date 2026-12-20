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

import { DnbGear } from './dnb';
import { HyperGear } from './hyper';
import { STAR_TAKES, StarLead, starPlace, type StarTake } from './starLead';
import { MusicAhead } from './ahead';
import { MUSIC_TRACE, musicVar, traceNote } from './musicVar';
import { Lookahead } from './scheduler';
import { A, Am, B, type Chord, hz, type Section, SCALE } from './harmony';
import {
  BarClock,
  type BarPlan,
  defaultMusicSettings,
  type Gear,
  type MusicSettings,
  nextGear,
  stepTime,
  switchSpeedOf,
  targetBpm,
} from './tempo';

/** Liquid's level in the city, and the Sequencer's in hyperspace, each trimmed to the synthwave's loudness. */
const LIQUID_TRIM = 0.88;
const SEQUENCER_TRIM = 1.36;

/** Where hyperspace's music is: off, coming in (two bars), on, or going out (two bars). */
export type HyperState = 'off' | 'entering' | 'on' | 'leaving';

/** The synthwave gear's tempo when the tempo does not follow the speed. */
export const BASE_BPM = 108;

// --- The melody generator -----------------------------------------------------

/** Where a hook's notes fall in the bar, in sixteenths: syncopated, and over in half a bar or so. */
const RHYTHMS = [[0, 3, 6], [0, 3], [0, 2, 3], [0, 3, 6, 8], [0, 4, 6], [0, 6], [0, 2, 6], [0, 3, 4, 6], [2, 3, 6]];
/** Which bars of an eight-bar section the hook plays in ('v' = with its ending changed). The rest is space. */
const PLANS = ['m.m.m.v.', 'm.m.mm..', 'mm..mv..', 'm...m.v.', 'm.m.m.m.', '..m.m.v.'];

export interface Hook {
  rhythm: number[];
  /** each note as steps of the scale away from the bar's anchor note */
  shape: number[];
  /** the note the hook sits around */
  home: number;
  plan: string;
}

export function makeHook(rnd: () => number): Hook {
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

/** The synthwave's chord in its bar `bar` (counting the intro). */
export function synthChordAt(bar: number): Chord {
  if (bar < INTRO_BARS) return Am;
  const songBar = bar - INTRO_BARS;
  return FORM[Math.floor(songBar / 8) % FORM.length].chords[songBar % 8];
}

/**
 * ?musicvar=hookfit (question 706): a hook note a semitone above a note of the chord under it (in A minor's pentatonic,
 * only C over Em and over G, a minor ninth over their B) moved to the next note of the scale that does not clash, a note
 * of the chord first (C to D over G, its fifth; C to D over Em, its seventh).
 */
export function fitToChord(midi: number, chord: Chord): number {
  const pcs = chord.tones.map((x) => (chord.root + x) % 12);
  const clashes = (m: number) => pcs.some((c) => (((m % 12) - c + 12) % 12) === 1);
  if (!clashes(midi)) return midi;
  const i = SCALE.indexOf(midi);
  const near = [SCALE[i + 1], SCALE[i - 1]].filter((m): m is number => m !== undefined && !clashes(m));
  return near.find((m) => pcs.includes(m % 12)) ?? near[0] ?? midi;
}

/** Where the bass hits in a bar: [step, length in steps]. Long, then stabs. */
const BASS_RHYTHM: BassNote[] = [[0, 6, 0], [6, 2, 0], [8, 5, 0], [14, 2, 0]];

/** A bass note: [step, length in steps, semitones above the chord's root]. */
export type BassNote = [number, number, number];

/** Where a bar drawn ahead sends its sound (src/audio/ahead.ts): the dry mix, and the reverb's send. */
export interface Stems {
  dry: AudioNode;
  wet: AudioNode;
}

/** Where the song is (Music.snapshot), to lay a bar drawn ahead again. */
export interface MusicSnapshot {
  clock: { time: number; bpm: number; index: number };
  bar: number;
  gear: Gear;
  phase: Music['phase'];
  jumpNext: boolean;
  impactNext: boolean;
  synthBar: number;
  dnbBar: number;
  hyperPhase: Music['hyperPhase'];
  hyperBar: number;
  starPhase: Music['starPhase'];
  starBar: number;
  drumBar: number;
  hyperDrumsNow: boolean;
  dnbChordShift: number;
  hook: Hook | null;
  seed: number;
}

/** What the bars to come hang on from outside (Music.inputs). */
export interface MusicInputs {
  synthBpm: number;
  dnbBpm: number;
  fast: boolean;
  energy: number;
  hyper: boolean;
  /** past the starfield (tuning.starfieldAt): the lead wanted */
  star: boolean;
  settings: MusicSettings;
  flags: string;
}

/** The fields that make up a graph (Music.build), swapped out while a bar is laid into an offline one. */
const GRAPH_KEYS = [
  'ctx', 'pumped', 'tone', 'reverb', 'delay', 'drive', 'synthBus', 'dnbBus', 'dnbFilter', 'dnbPumped', 'dnbDelay', 'dnb',
  'hyperDrums', 'hyper', 'groundBus', 'groundFilter', 'hyperBus', 'hyperFilter', 'hyperPumped', 'hyperDelay', 'dnbDrive',
  'drives', 'driveMadeFor', 'bassLevels', 'dnbTrim', 'star',
] as const;

export class Music {
  /** the music's output, after its tone filter and limiter (always the live graph's) */
  out!: GainNode;
  private pumped!: GainNode;
  private tone!: BiquadFilterNode;
  /** the reverb's input: the convolver live, or the reverb stem when a bar is drawn ahead */
  private reverb!: AudioNode;
  private delay!: DelayNode;
  private noise!: AudioBuffer;
  /** overdrive for the bass: this is where the growl comes from */
  private drive!: WaveShaperNode;
  private timer: ReturnType<typeof setInterval> | null = null;
  private energy = 0.5;

  /** each gear's own bus, faded between them at a change */
  private synthBus!: GainNode;
  private dnbBus!: GainNode;
  /** closes on the way out of the drum & bass gear */
  private dnbFilter!: BiquadFilterNode;
  private dnbPumped!: GainNode;
  private dnbDelay!: DelayNode;
  private dnb!: DnbGear;
  /**
   * Hyperspace's kit: Liquid's drums, played bigger, broken and funkier over a steady sub-kick
   * (Ed, 2026-12-08), into hyperspace's bus
   */
  private hyperDrums!: DnbGear;
  /** whether hyperspace plays Liquid's drums this bar, and the bar of their pattern (carried on from the city's) */
  private hyperDrumsNow = true;
  private drumBar = 0;
  /**
   * Hyperspace (Ed, 2026-12-07): a layer over whichever gear is playing, switched from outside
   * (setHyperspace). The ground (the synthwave and drum & bass gears) and hyperspace each have a bus with
   * a low-pass that closes as it fades out; going in or out takes two bars, at the same tempo.
   */
  private hyper!: HyperGear;
  private groundBus!: GainNode;
  private groundFilter!: BiquadFilterNode;
  private hyperBus!: GainNode;
  private hyperFilter!: BiquadFilterNode;
  private hyperPumped!: GainNode;
  private hyperDelay!: DelayNode;
  private hyperWanted = false;
  /** off; in1 (the lift), in2 (arrived, the ground fading); on; out1 (the riser), out2 (back, hyperspace fading) */
  private hyperPhase: 'off' | 'in1' | 'in2' | 'on' | 'out1' | 'out2' = 'off';
  private hyperBar = 0;
  /**
   * The starfield lead (src/audio/starLead.ts; Ed, 2026-12-12): over hyperspace's music once the number passes
   * tuning.starfieldAt (setStarfield). off; on (from the downbeat after it is wanted); fall (its last bar, fading).
   */
  private star!: StarLead;
  private starWanted = false;
  private starPhase: 'off' | 'on' | 'fall' = 'off';
  /** bars since the lead landed (its filter opens over the first eight) */
  private starBar = 0;
  /** the starfield lead's generated melody's seed: one tune a run (the lead lab rolls a new one) */
  leadSeed = (Math.random() * 0xffffffff) >>> 0;
  private dnbDrive!: WaveShaperNode;
  /** the bass's overdrives, one for each gear, and the growl their curve was made for */
  private drives: WaveShaperNode[] = [];
  private driveMadeFor = 5;
  /** the overdriven bass's output level, one for each gear (the bass part's level) */
  private bassLevels: GainNode[] = [];
  /** each part's level for what is being laid now */
  private get mix() {
    return this.settings.mix;
  }
  /** each style's level, so every style sits at the synthwave's loudness */
  private dnbTrim!: GainNode;

  /** tempo, gear and switch settings (src/audio/tempo.ts) */
  settings: MusicSettings = defaultMusicSettings();
  /** false: the old fixed 108 beats a minute in the synthwave gear */
  tempoFollowsSpeed = true;
  /** false: the drum & bass gear never comes in (?music=synth, ?music=fixed) */
  dnbEnabled = false;
  private speed = 28;
  private clock: BarClock | null = null;
  private bar = 0;
  private plan!: BarPlan;
  /** the gear playing now */
  gear: Gear = 'synth';
  private phase: { kind: 'steady' } | { kind: 'riser'; to: Gear } | { kind: 'fade'; to: Gear; left: number; total: number } = { kind: 'steady' };
  /** the next bar lands straight on its tempo (the downbeat after a riser) */
  private jumpNext = false;
  private impactNext = false;
  private synthBar = 0;
  private dnbBar = 0;
  /** main-thread cost: milliseconds spent scheduling, and sources made, since the last reading */
  private cost = { ms: 0, sources: 0, since: 0 };

  constructor(
    private ctx: BaseAudioContext,
    destination: AudioNode,
  ) {
    this.build(ctx, destination, null);
  }

  /**
   * Make the graph the bars are laid into: live (the tone filter, limiter and output, to `destination`), or, with
   * `stems`, a bar's own on an OfflineAudioContext (src/audio/ahead.ts), the tone filter open into the dry stem and the
   * reverb's input the reverb stem, both played later through the live graph's tone filter, reverb and limiter.
   * Only the graph: the song, the gear, the bar counts and the tempo are the Music's and carry on across graphs.
   */
  private build(ctx: BaseAudioContext, destination: AudioNode, stems: Stems | null): void {
    this.drives = [];
    this.bassLevels = [];
    this.driveMadeFor = 5;
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    if (stems) {
      this.tone.frequency.value = ctx.sampleRate / 2;
      this.tone.connect(stems.dry);
    } else {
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
      this.tone.frequency.value = 18000;
      this.tone.Q.value = 0.4;
      this.tone.connect(limiter);
      limiter.connect(this.out);
      this.out.connect(destination);
    }

    // Each gear's bus. The synthwave's is full on and the drum & bass's silent until the gear changes.
    this.synthBus = ctx.createGain();
    this.groundBus = ctx.createGain();
    this.groundFilter = ctx.createBiquadFilter();
    this.groundFilter.type = 'lowpass';
    this.groundFilter.frequency.value = 20000;
    this.groundFilter.Q.value = 0.5;
    this.groundBus.connect(this.groundFilter);
    this.groundFilter.connect(this.tone);
    this.hyperBus = ctx.createGain();
    this.hyperBus.gain.value = 0;
    this.hyperFilter = ctx.createBiquadFilter();
    this.hyperFilter.type = 'lowpass';
    this.hyperFilter.frequency.value = 20000;
    this.hyperFilter.Q.value = 0.5;
    this.hyperBus.connect(this.hyperFilter);
    this.hyperFilter.connect(this.tone);
    this.hyperPumped = ctx.createGain();
    this.hyperPumped.connect(this.hyperBus);
    this.synthBus.connect(this.groundBus);
    this.dnbBus = ctx.createGain();
    this.dnbBus.gain.value = 0;
    this.dnbFilter = ctx.createBiquadFilter();
    this.dnbFilter.type = 'lowpass';
    this.dnbFilter.frequency.value = 20000;
    this.dnbFilter.Q.value = 0.5;
    this.dnbBus.connect(this.dnbFilter);
    this.dnbTrim = ctx.createGain();
    this.dnbFilter.connect(this.dnbTrim);
    this.dnbTrim.connect(this.groundBus);

    // The bus that ducks on each kick.
    this.pumped = ctx.createGain();
    this.pumped.connect(this.synthBus);
    this.dnbPumped = ctx.createGain();
    this.dnbPumped.connect(this.dnbBus);

    // Reverb from a burst of fading noise (live only: a bar drawn ahead sends to the live one through its stem).
    if (stems) this.reverb = stems.wet;
    else {
      const len = Math.floor(ctx.sampleRate * 2.4);
      const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
      // This runs synchronously on the first tap. Interpolate the shared decay every 32 samples
      // (peak error < 5e-8 at 44.1 kHz) instead of raising every sample in both channels to a power.
      const left = impulse.getChannelData(0);
      const right = impulse.getChannelData(1);
      let gain = 1;
      for (let i = 0; i < len;) {
        const end = Math.min(i + 32, len);
        const target = Math.pow(1 - end / len, 2.6);
        const step = (target - gain) / (end - i);
        for (; i < end; i++) {
          left[i] = (Math.random() * 2 - 1) * gain;
          right[i] = (Math.random() * 2 - 1) * gain;
          gain += step;
        }
        gain = target;
      }
      const reverb = ctx.createConvolver();
      reverb.buffer = impulse;
      const wet = ctx.createGain();
      wet.gain.value = 0.32;
      reverb.connect(wet);
      wet.connect(this.tone);
      this.reverb = reverb;
    }

    // Dotted-eighth echo for the arpeggio and lead, one for each gear.
    const echo = (to: AudioNode) => {
      const delay = ctx.createDelay(1.5);
      delay.delayTime.value = (60 / BASE_BPM / 4) * 3;
      const feedback = ctx.createGain();
      feedback.gain.value = 0.36;
      const echoTone = ctx.createBiquadFilter();
      echoTone.type = 'lowpass';
      echoTone.frequency.value = 2600;
      delay.connect(echoTone);
      echoTone.connect(feedback);
      feedback.connect(delay);
      const echoLevel = ctx.createGain();
      echoLevel.gain.value = 0.26;
      echoTone.connect(echoLevel);
      echoLevel.connect(to);
      return delay;
    };
    this.delay = echo(this.pumped);
    this.dnbDelay = echo(this.dnbPumped);
    this.hyperDelay = echo(this.hyperPumped);

    // Bass overdrive: squash the wave so it grows harmonics, then tame the fizz. One for each gear, so
    // the drum & bass gear can play the same bass (Ed, 2026-12-06: Liquid's bassline).
    const overdrive = (to: AudioNode) => {
      const drive = ctx.createWaveShaper();
      const curve = new Float32Array(1024);
      for (let i = 0; i < curve.length; i++) {
        const x = (i / (curve.length - 1)) * 2 - 1;
        curve[i] = Math.tanh(x * 5) * 0.8;
      }
      drive.curve = curve;
      drive.oversample = '2x';
      this.drives.push(drive);
      const driveTone = ctx.createBiquadFilter();
      driveTone.type = 'lowpass';
      driveTone.frequency.value = 2400;
      const driveLevel = ctx.createGain();
      driveLevel.gain.value = 0.3;
      drive.connect(driveTone);
      driveTone.connect(driveLevel);
      driveLevel.connect(to);
      this.bassLevels.push(driveLevel);
      return drive;
    };
    this.drive = overdrive(this.pumped);
    this.dnbDrive = overdrive(this.dnbPumped);
    const hyperDrive = overdrive(this.hyperPumped);

    // One second of white noise, reused for snares and hats (made once: a buffer plays on any context).
    if (!this.noise || this.noise.sampleRate !== ctx.sampleRate) {
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const n = this.noise.getChannelData(0);
      for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
    }

    this.dnb = new DnbGear({
      ctx,
      drums: this.dnbBus,
      pumped: this.dnbPumped,
      reverb: this.reverb,
      delay: this.dnbDelay,
      noise: this.noise,
      made: (k) => (this.cost.sources += k),
      lead: (bar, chord, out, level, half) => this.melody(bar, chord, out, level, half),
      mix: () => this.settings.mix,
      bass: (chord, notes, slide) => this.bass(chord, slide, notes, this.dnbDrive, this.dnbPumped),
    });
    // Hyperspace's bus is trimmed for the Sequencer (×1.36, below); Liquid's drums are trimmed ×0.88 in
    // the city. This gain undoes the one and applies the other, as the drums sit in the city.
    const hyperDrumLevel = ctx.createGain();
    // The kit itself is played bigger (Ed, 2026-12-08), so ×0.55 more brings it to about 2 dB over the city's
    // drums (measured offline, drums alone): the bigger kick heard, the Sequencer not swamped.
    hyperDrumLevel.gain.value = (LIQUID_TRIM / SEQUENCER_TRIM) * 0.55;
    hyperDrumLevel.connect(this.hyperBus);
    this.hyperDrums = new DnbGear({
      ctx,
      drums: hyperDrumLevel,
      pumped: this.hyperPumped,
      reverb: this.reverb,
      delay: this.hyperDelay,
      noise: this.noise,
      made: (k) => (this.cost.sources += k),
      lead: () => {},
      mix: () => this.settings.mix,
      bass: () => {},
    });
    const dubDelay = ctx.createDelay(2);
    dubDelay.delayTime.value = (60 / BASE_BPM / 4) * 3;
    this.hyper = new HyperGear({
      ctx,
      drums: this.hyperBus,
      pumped: this.hyperPumped,
      reverb: this.reverb,
      delay: this.hyperDelay,
      dubDelay,
      noise: this.noise,
      mix: () => this.settings.mix,
      subLevel: () => this.settings.bassTone.sub,
      bright: () => this.settings.bassTone.bright,
      liquidDrums: (p) => {
        if (this.hyperDrumsNow && this.starBreaks) this.hyperDrums.idmDrums(p, this.drumBar++, this.energy);
      },
      made: (k) => (this.cost.sources += k),
      bass: (chord, notes, slide) => this.bass(chord, slide, notes, hyperDrive, this.hyperPumped),
    });
    this.star = new StarLead({
      ctx,
      out: this.hyperBus,
      fx: this.hyperBus,
      delay: this.hyperDelay,
      reverb: this.reverb,
      noise: this.noise,
      mix: () => this.settings.mix,
      made: (k) => (this.cost.sources += k),
    });
  }

  /**
   * How far ahead it lays the music when playing live, and what it does after a stall (src/audio/scheduler.ts);
   * `lookahead.stats` counts bars held late, re-syncs and gaps.
   */
  readonly lookahead = new Lookahead();

  /**
   * The bars drawn ahead (src/audio/ahead.ts: rendered off the main thread and queued on the audio clock), or null
   * when the music is played live (the default everywhere but the game; ?ahead=0 in the game).
   */
  ahead: MusicAhead | null = null;

  /**
   * Begin playing, in real time. `drawAhead`: each bar rendered on an OfflineAudioContext and queued (src/audio/ahead.ts)
   * rather than played by oscillators on the audio thread; live where the browser has no OfflineAudioContext.
   */
  start(drawAhead = false): void {
    if (this.timer !== null) return;
    const live = this.ctx as AudioContext;
    if (drawAhead && typeof OfflineAudioContext !== 'undefined' && !this.ahead) this.ahead = new MusicAhead(this, live, this.tone, this.reverb);
    // (drawn ahead, the first bar needs a moment to render)
    this.begin(this.ctx.currentTime + (this.ahead ? 0.3 : 0.08));
    this.timer = setInterval(() => this.pump(), 60);
    this.pump();
  }

  /** One tick of the live scheduler: lay every bar due within the look-ahead, holding a late one rather than squashing it. */
  pump(): void {
    const ctx = this.ctx as BaseAudioContext & { state?: string };
    // (a suspended clock stands still: nothing is due, and the time paused is no stall)
    if (ctx.state !== undefined && ctx.state !== 'running') return this.lookahead.rest();
    const ahead = this.lookahead.tick(performance.now() / 1000);
    const now = ctx.currentTime;
    if (!this.clock) this.begin(now + 0.08);
    if (this.ahead) {
      const t0 = performance.now();
      this.ahead.pump(now, ahead);
      this.cost.ms += performance.now() - t0;
      return;
    }
    const { shift, resync } = this.lookahead.lateness(this.clock!.nextStart, now);
    if (shift > 0) {
      this.clock!.shift(shift);
      if (resync) this.jumpNext = true;
    }
    this.scheduleUntil(now + ahead);
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.ahead?.stopAll();
  }

  // --- Drawing bars ahead (src/audio/ahead.ts) ----------------------------------------------------

  /** Where a bar drawn ahead plays: the live graph's tone filter (dry) and reverb (wet). */
  get stemInputs(): Stems {
    return { dry: this.tone, wet: this.reverb };
  }

  /** When the next bar to be laid starts (s, the audio clock). */
  get nextStart(): number {
    return this.clock?.nextStart ?? 0;
  }

  /** Move the next bar on (a bar that could not be drawn in time, held: src/audio/scheduler.ts). */
  shiftNext(dt: number, resync: boolean): void {
    this.clock?.shift(dt);
    if (resync) this.jumpNext = true;
  }

  /** The longest the next bar can be (s): four beats at the slowest tempo it can glide from or to. */
  maxNextBar(): number {
    const slowest = Math.min(this.clock?.bpm ?? BASE_BPM, this.targetFor('synth'), this.targetFor('dnb'));
    return (4 * 60) / Math.max(20, slowest * 0.95);
  }

  /** The length of a bar at the tempo now (s). */
  barLength(): number {
    return (4 * 60) / (this.clock?.bpm ?? BASE_BPM);
  }

  /**
   * Lay the next bar into `oc`, an OfflineAudioContext whose time 0 is the bar's downbeat on the live clock, its sound
   * into `stems`. Everything about the song carries on as if it were laid live; the bar is remembered on the live clock.
   */
  layBarInto(oc: BaseAudioContext, stems: Stems): BarPlan {
    const self = this as unknown as Record<string, unknown>;
    const saved = GRAPH_KEYS.map((k) => self[k]);
    const at = this.clock!.nextStart;
    try {
      this.ctx = oc;
      this.build(oc, oc.destination, stems);
      this.clock!.shift(-at);
      this.scheduleBar();
    } finally {
      this.clock!.shift(at);
      GRAPH_KEYS.forEach((k, i) => (self[k] = saved[i]));
    }
    const plan = this.plan;
    for (let b = 0; b < 4; b++) plan.beats[b] += at;
    plan.end += at;
    return plan;
  }

  /** Where the song is, before a bar is laid (to lay it again if what it hangs on changes before it is heard). */
  snapshot(): MusicSnapshot {
    return {
      clock: this.clock!.save(),
      bar: this.bar,
      gear: this.gear,
      phase: { ...this.phase },
      jumpNext: this.jumpNext,
      impactNext: this.impactNext,
      synthBar: this.synthBar,
      dnbBar: this.dnbBar,
      hyperPhase: this.hyperPhase,
      hyperBar: this.hyperBar,
      starPhase: this.starPhase,
      starBar: this.starBar,
      drumBar: this.drumBar,
      hyperDrumsNow: this.hyperDrumsNow,
      dnbChordShift: this.dnbChordShift,
      hook: this.hook,
      seed: this.seed,
    };
  }

  /** Back to a snapshot: the bars laid from it forgotten. */
  restore(s: MusicSnapshot): void {
    this.clock!.restore(s.clock);
    this.bar = s.bar;
    this.gear = s.gear;
    this.phase = { ...s.phase };
    this.jumpNext = s.jumpNext;
    this.impactNext = s.impactNext;
    this.synthBar = s.synthBar;
    this.dnbBar = s.dnbBar;
    this.hyperPhase = s.hyperPhase;
    this.hyperBar = s.hyperBar;
    this.starPhase = s.starPhase;
    this.starBar = s.starBar;
    this.drumBar = s.drumBar;
    this.hyperDrumsNow = s.hyperDrumsNow;
    this.dnbChordShift = s.dnbChordShift;
    this.hook = s.hook;
    this.seed = s.seed;
    this.laid = this.laid.filter((l) => l.plan.beats[0] < s.clock.time - 1e-6);
  }

  /** What the bars to come hang on from outside: the speed's tempo in each gear and which side of the switch, the energy, hyperspace and the settings. */
  inputs(): MusicInputs {
    return {
      synthBpm: this.targetFor('synth'),
      dnbBpm: this.targetFor('dnb'),
      fast: this.speed >= switchSpeedOf(this.settings),
      energy: this.energy,
      hyper: this.hyperWanted,
      star: this.starWanted,
      settings: this.settings,
      flags: `${this.tempoFollowsSpeed}${this.dnbEnabled}`,
    };
  }

  /** Set the clock going from `time` (used directly when rendering offline). */
  begin(time: number): void {
    this.clock = new BarClock(time, this.targetFor(this.gear));
    this.bar = 0;
  }

  /** Queue up every bar that starts before `time` (seconds on the context's clock). */
  scheduleUntil(time: number): void {
    if (!this.clock) this.begin(0);
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    while (this.clock!.nextStart < time) this.scheduleBar();
    if (typeof performance !== 'undefined') this.cost.ms += performance.now() - t0;
  }

  /** The bikes' speed now, m/s: sets the tempo (and the gear) of the bars still to be laid. */
  setSpeed(speed: number): void {
    this.speed = speed;
  }

  /** The tempo now, beats a minute (of the last bar laid). */
  get bpm(): number {
    return this.clock?.bpm ?? BASE_BPM;
  }

  /** the last few bars laid, so a readout can show what is sounding rather than what is queued */
  private laid: { plan: BarPlan; gear: Gear; rising: boolean; hyper: HyperState }[] = [];

  /** The tempo and gear sounding at `time` on the context's clock (a riser bar counts as its old gear, rising). */
  playingAt(time: number): { bpm: number; gear: Gear; rising: boolean; hyper: HyperState } {
    for (let i = this.laid.length - 1; i >= 0; i--) {
      const { plan, gear, rising } = this.laid[i];
      if (plan.beats[0] <= time) {
        let beat = 0;
        while (beat < 3 && plan.beats[beat + 1] <= time) beat++;
        return { bpm: plan.bpms[beat], gear, rising, hyper: this.laid[i].hyper };
      }
    }
    return { bpm: this.bpm, gear: this.gear, rising: false, hyper: 'off' };
  }

  /**
   * Where in its beat the music is at `time` on the context's clock: 0 on the beat, rising to 1 just
   * before the next; -1 when no bar laid covers `time`. Read-only and allocation-free, for the HUD's
   * beat (the score's glow at your peak).
   */
  beatAt(time: number): number {
    for (let i = this.laid.length - 1; i >= 0; i--) {
      const plan = this.laid[i].plan;
      if (plan.beats[0] > time) continue;
      if (time >= plan.end) return -1;
      let beat = 0;
      while (beat < 3 && plan.beats[beat + 1] <= time) beat++;
      const next = beat < 3 ? plan.beats[beat + 1] : plan.end;
      return (time - plan.beats[beat]) / Math.max(1e-6, next - plan.beats[beat]);
    }
    return -1;
  }

  /** The beats laid in the last few bars, on the context's clock (for checks: ?peakfx=log). */
  recentBeats(): number[] {
    return this.laid.flatMap((b) => b.plan.beats);
  }

  /** The tempo a gear aims for at the speed now. */
  targetFor(gear: Gear): number {
    if (gear === 'synth' && !this.tempoFollowsSpeed) return BASE_BPM;
    return targetBpm(this.settings, this.speed, gear);
  }

  /**
   * Main-thread cost since the last reading: milliseconds of scheduling a second of real time, and
   * sound sources made a second. (The audio thread's own work is not visible from here.)
   */
  readCost(now: number): { msPerSec: number; sourcesPerSec: number } {
    const dt = Math.max(1e-3, now - this.cost.since);
    const r = { msPerSec: this.cost.ms / dt, sourcesPerSec: this.cost.sources / dt };
    this.cost = { ms: 0, sources: 0, since: now };
    return r;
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

  /** Lay the next bar: choose the gear (and any change), its tempo, and play it. */
  private scheduleBar(): void {
    const clock = this.clock!;
    const st = this.settings;
    const want: Gear = this.dnbEnabled && st.dnbOn ? nextGear(this.gear, this.speed, switchSpeedOf(st), st.hysteresis) : 'synth';
    if (this.bar === 0 && want !== this.gear) {
      // Starting fast: straight into the gear, no change to hear.
      this.gear = want;
      clock.bpm = this.targetFor(want);
      if (want === 'synth') this.synthBar = 0;
    }
    if (this.phase.kind === 'steady' && want !== this.gear) {
      this.phase = st.transition === 'drop' ? { kind: 'riser', to: want } : { kind: 'fade', to: want, left: st.crossfadeBars, total: st.crossfadeBars };
    }

    let synthFrom = this.gear === 'synth' ? 1 : 0;
    let synthTo = synthFrom;
    let target = this.targetFor(this.gear);
    let maxStep = st.bpmStep;
    const phase = this.phase;
    if (phase.kind === 'fade') {
      const done = phase.total - phase.left;
      const into = (k: number) => (phase.to === 'synth' ? k : 1 - k);
      synthFrom = into(done / phase.total);
      synthTo = into((done + 1) / phase.total);
      target = this.targetFor(phase.to);
      maxStep = Math.max(maxStep, Math.abs(target - clock.bpm) / (4 * phase.left));
    }
    const plan = clock.next(target, maxStep, this.jumpNext);
    this.plan = plan;
    this.jumpNext = false;
    const t = plan.beats[0];
    const end = plan.end;

    // Each gear's level through the bar, and the echoes in time with it.
    this.synthBus.gain.setValueAtTime(synthFrom, t);
    this.synthBus.gain.linearRampToValueAtTime(synthTo, end);
    this.dnbBus.gain.setValueAtTime(1 - synthFrom, t);
    this.dnbBus.gain.linearRampToValueAtTime(1 - synthTo, end);
    this.dnbFilter.frequency.setValueAtTime(20000, t);
    for (const g of this.bassLevels) g.gain.setValueAtTime(0.3 * this.mix.bass, t);
    // A new growl: a new overdrive curve (only when it changes).
    const growl = st.bassTone.drive;
    if (growl !== this.driveMadeFor) {
      this.driveMadeFor = growl;
      const curve = new Float32Array(1024);
      for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh(((i / (curve.length - 1)) * 2 - 1) * growl) * 0.8;
      for (const d of this.drives) d.curve = curve;
    }
    const echo = plan.stepLen[0] * 3;
    this.delay.delayTime.setTargetAtTime(echo, t, 0.03);
    this.dnbDelay.delayTime.setTargetAtTime(echo, t, 0.03);
    this.hyperDelay.delayTime.setTargetAtTime(echo, t, 0.03);
    this.hyper.setTempo(plan.stepLen[0], t);

    // Hyperspace: in or out over two bars, the tempo untouched.
    if (this.bar === 0 && this.hyperWanted) this.hyperPhase = 'on';
    if (this.hyperPhase === 'off' && this.hyperWanted) this.hyperPhase = 'in1';
    else if (this.hyperPhase === 'on' && !this.hyperWanted) this.hyperPhase = 'out1';
    const hp = this.hyperPhase;
    const levels: Record<typeof hp, [number, number, number, number]> = {
      // ground from, ground to, hyperspace from, hyperspace to
      off: [1, 1, 0, 0],
      in1: [1, 1, 0, 0.4],
      in2: [1, 0, 1, 1],
      on: [0, 0, 1, 1],
      out1: [0, 0.35, 1, 1],
      out2: [1, 1, 1, 0],
    };
    const [gFrom, gTo, hFrom, hTo] = levels[hp];
    this.groundBus.gain.setValueAtTime(gFrom, t);
    this.groundBus.gain.linearRampToValueAtTime(gTo, end);
    // Each direction trimmed to sit at Liquid's loudness (measured offline).
    const trim = { intelligent: 0.88, sequencer: SEQUENCER_TRIM, minimal: 1.7, spacedisco: 1.2 }[st.hyperStyle as string] ?? 1;
    this.hyperBus.gain.setValueAtTime(hFrom * trim, t);
    this.hyperBus.gain.linearRampToValueAtTime(hTo * trim, end);
    this.groundFilter.frequency.setValueAtTime(20000, t);
    if (hp === 'in2') this.groundFilter.frequency.exponentialRampToValueAtTime(350, end);
    this.hyperFilter.frequency.setValueAtTime(hp === 'out2' ? 3000 : 20000, t);
    if (hp === 'out1') this.hyperFilter.frequency.exponentialRampToValueAtTime(3000, end);
    if (hp === 'out2') this.hyperFilter.frequency.exponentialRampToValueAtTime(300, end);
    // Liquid's drums in hyperspace (Ed, 2026-12-08): when the city is playing Liquid too, the drums are
    // handed across on a downbeat rather than doubled. The city keeps them through the lift (in1) and
    // takes them back for its return (out2); hyperspace has them from its arrival (in2) to the riser
    // (out1), the pattern carrying straight on, so the fills stay where they were.
    const liquidBoth = this.gear === 'dnb' && st.style === 'liquid' && st.hyperStyle === 'sequencer';
    const handOver = liquidBoth && (hp === 'in2' || hp === 'out1');
    this.hyperDrumsNow = !liquidBoth || hp === 'in2' || hp === 'on' || hp === 'out1';
    if (liquidBoth && hp === 'in2') this.drumBar = this.dnbBar;
    if (liquidBoth && hp === 'out2') this.dnbBar += (((this.drumBar - this.dnbBar) % 8) + 8) % 8;
    if (hp !== 'off') {
      if (hp === 'in1') this.hyperBar = musicVar('crossfit') ? this.hyperStartOnGround(st) : 0;
      if (hp === 'out1' && musicVar('crossfit') && this.gear === 'dnb') this.groundOnHyper(st);
      if (hp === 'in2') this.hyper.arrive(t);
      if (hp === 'in1') this.hyper.lift(plan, this.tone);
      if (hp === 'out1') this.dnb.riser(plan, this.tone);
      this.starfieldBar(plan, hp, this.hyperBar, st);
      this.hyper.bar(plan, this.hyperBar++, st.hyperStyle, st.hyperMode);
    } else this.starPhase = 'off';
    const groundHeard = gFrom > 0 || gTo > 0;
    if (hp === 'out2' && this.gear === 'dnb') this.impactNext = true;

    const trace = MUSIC_TRACE.log;
    if (trace) {
      const pcs = (c: Chord) => c.tones.map((x) => (c.root + x) % 12);
      trace.bars.push({
        t, end, bpm: plan.bpms[0], gear: this.gear, hyper: hp,
        ground: !groundHeard ? null : pcs(synthFrom > 0 || synthTo > 0 ? synthChordAt(this.synthBar) : this.dnbChord(this.dnbBar)),
        hyperChord: hp === 'off' ? null : pcs(this.hyper.chordFor(this.hyperBar - 1, st.hyperStyle, st.hyperMode)),
      });
    }
    if (groundHeard && (synthFrom > 0 || synthTo > 0)) this.synthBarAt(this.synthBar++);
    if (groundHeard && (synthFrom < 1 || synthTo < 1)) {
      if (this.impactNext) this.dnb.impact(t);
      this.dnbTrim.gain.setValueAtTime(st.style === 'liquid' ? LIQUID_TRIM : 1, t);
      this.dnb.bar(plan, this.dnbBar, this.dnbChord(this.dnbBar), st.style, this.energy, !handOver);
      this.dnbBar++;
    }
    this.impactNext = false;
    this.laid.push({
      plan,
      gear: this.gear,
      rising: phase.kind !== 'steady',
      hyper: hp === 'off' ? 'off' : hp === 'on' ? 'on' : hp.startsWith('in') ? 'entering' : 'leaving',
    });
    const nextHyper: Record<typeof hp, typeof hp> = { off: 'off', in1: 'in2', in2: 'on', on: 'on', out1: 'out2', out2: 'off' };
    this.hyperPhase = nextHyper[hp];
    if (this.laid.length > 8) this.laid.shift();

    if (phase.kind === 'riser') {
      if (phase.to === 'dnb') this.dnb.riser(plan, this.synthBus);
      else {
        this.dnb.powerDown(plan);
        this.dnbFilter.frequency.setValueAtTime(20000, plan.beats[1]);
        this.dnbFilter.frequency.exponentialRampToValueAtTime(260, end);
      }
      this.changeGear(phase.to);
      // Lands straight on the new gear's tempo, unless both gears share one (then it keeps gliding).
      this.jumpNext = st.dnbTempo === 'own';
      this.impactNext = phase.to === 'dnb';
    } else if (phase.kind === 'fade') {
      phase.left--;
      if (phase.left <= 0) this.changeGear(phase.to);
    }
    this.bar++;
  }

  /**
   * The starfield lead's part of a bar of hyperspace (`hb`, its bar count): in on the first downbeat it is wanted, with a
   * crash (no riser: Ed, 2026-12-12, "cut the transition intro sound"); one fading bar when it is no longer wanted or
   * hyperspace is leaving.
   */
  private starfieldBar(plan: BarPlan, hp: Music['hyperPhase'], hb: number, st: MusicSettings): void {
    this.starBarsLaid.push([plan.beats[0], hb, plan.end]);
    if (this.starBarsLaid.length > 32) this.starBarsLaid.shift();
    const here = hp === 'on' || hp === 'in2';
    const want = this.starWanted && here && st.starLead !== 'off';
    const style = st.hyperStyle;
    const chord = this.hyper.chordFor(hb, style, st.hyperMode);
    const place = starPlace(hb, style === 'intelligent' || style === 'spacedisco');
    if (this.starPhase === 'fall') this.starPhase = 'off';
    if (this.starPhase === 'on' && !want) this.starPhase = 'fall';
    else if (this.starPhase === 'off' && want) {
      this.starPhase = 'on';
      this.starBar = 0;
      this.star.impact(plan.beats[0]);
    }
    if (this.starPhase === 'on' || this.starPhase === 'fall') {
      // (the generated melody: a new set of four phrases every 16 bars, from this run's seed; in the reprise lab, the city's
      // hook in its place where StarTake.reprisePlace has it)
      const land = hb - this.starBar;
      const hook = st.starLead === 'off' ? null : this.repriseHook(STAR_TAKES[st.starLead]);
      this.star.bar(plan, place, chord, st.hyperMode, st.starLead, this.starBar++, this.starPhase === 'fall', { seed: this.leadSeed, set: Math.floor(hb / 16), hook, land, hb });
    }
  }

  /**
   * Past the starfield or not (tuning.starfieldAt; main.ts): the lead comes in over hyperspace's music (on the next
   * downbeat) and leaves again over a bar. Heard only while hyperspace's music is playing.
   */
  setStarfield(on: boolean): void {
    this.starWanted = on;
  }

  /** Go into hyperspace or come out (heard from the next bar; a change already under way finishes first). */
  setHyperspace(on: boolean): void {
    this.hyperWanted = on;
  }

  private changeGear(to: Gear): void {
    this.gear = to;
    this.phase = { kind: 'steady' };
    if (to === 'dnb') this.dnbBar = 0;
    // Back in the synthwave: carry on with the song, past the intro.
    else this.synthBar = Math.max(this.synthBar, INTRO_BARS);
  }

  /** The drum & bass gear's chords: the song's two sections, two bars a chord (moved on by `dnbChordShift`: ?musicvar=crossfit). */
  private dnbChord(bar: number): Chord {
    const b = bar + this.dnbChordShift;
    const part = [A, B][Math.floor(b / 16) % 2];
    return part.chords[Math.floor(b / 2) % 8];
  }

  /** bars the drum & bass's chords are moved on by (0 but with ?musicvar=crossfit, after a way out of hyperspace) */
  private dnbChordShift = 0;

  /** The ground's chord in its bar `ahead` bars from the one about to be laid. */
  private groundChord(ahead: number): Chord {
    return this.gear === 'dnb' ? this.dnbChord(this.dnbBar + ahead) : synthChordAt(this.synthBar + ahead);
  }

  /**
   * ?musicvar=crossfit (question 706): where hyperspace's song starts, so that through its two bars in it plays the chord
   * the city is playing (it starts on Am, wherever the city is: a crossing on Em under Am, or Dm, clashed).
   */
  private hyperStartOnGround(st: MusicSettings): number {
    const same = (a: Chord, b: Chord) => a.root % 12 === b.root % 12 && a.tones[1] === b.tones[1];
    let fallback = -1;
    for (let h = 0; h < 64; h++) {
      if (!same(this.hyper.chordFor(h, st.hyperStyle, st.hyperMode), this.groundChord(0))) continue;
      if (same(this.hyper.chordFor(h + 1, st.hyperStyle, st.hyperMode), this.groundChord(1))) return h;
      if (fallback < 0) fallback = h;
    }
    return Math.max(0, fallback);
  }

  /** ?musicvar=crossfit: the drum & bass's chords moved on so that, coming back, it plays hyperspace's chord (out1, out2). */
  private groundOnHyper(st: MusicSettings): void {
    const same = (a: Chord, b: Chord) => a.root % 12 === b.root % 12 && a.tones[1] === b.tones[1];
    const h0 = this.hyper.chordFor(this.hyperBar, st.hyperStyle, st.hyperMode);
    const h1 = this.hyper.chordFor(this.hyperBar + 1, st.hyperStyle, st.hyperMode);
    const keep = this.dnbChordShift;
    let fallback = -1;
    for (let k = 0; k < 32; k++) {
      this.dnbChordShift = (keep + k) % 32;
      if (!same(this.dnbChord(this.dnbBar), h0)) continue;
      if (same(this.dnbChord(this.dnbBar + 1), h1)) return;
      if (fallback < 0) fallback = this.dnbChordShift;
    }
    this.dnbChordShift = fallback < 0 ? keep : fallback;
  }

  /** When a sixteenth of the bar being laid falls. */
  private at(step: number): number {
    return stepTime(this.plan, step);
  }

  /** One bar of the synthwave track. */
  private synthBarAt(bar: number): void {
    const at = (s: number) => this.at(s);
    const t = at(0);
    const intro = bar < INTRO_BARS;
    const songBar = Math.max(0, bar - INTRO_BARS);
    const inSection = songBar % 8;
    const chord = synthChordAt(bar);
    const firstTime = songBar < 8;

    this.pad(chord, t, this.plan.end - t, intro ? 1.6 : 1);
    this.pulse(chord, intro ? 0.8 : 1);

    if (intro) {
      // The bass growls in under the pad, and a tom fill leads into the first full bar.
      if (bar >= 2) this.bass(chord, false);
      if (bar === INTRO_BARS - 1) this.fill();
      return;
    }

    for (let beat = 0; beat < 4; beat++) {
      const bt = at(beat * 4);
      this.kick(bt);
      if (beat === 1 || beat === 3) this.snare(bt);
    }
    // Hats on the off-beats only: a steady tick, not a rattle.
    for (let s = 2; s < 16; s += 4) this.hat(at(s), 0.4 + 0.2 * this.energy, s === 14 && inSection % 4 === 3);
    if (!firstTime) for (let s = 0; s < 16; s += 4) this.hat(at(s), 0.12);
    this.bass(chord, inSection % 2 === 1);
    this.melody(songBar, chord, this.pumped);
    if (inSection === 7 && Math.floor(songBar / 8) % 2 === 1) this.fill();
  }

  // --- Instruments ------------------------------------------------------------

  private osc(): OscillatorNode {
    this.cost.sources++;
    return this.ctx.createOscillator();
  }

  private duck(t: number): void {
    const g = this.pumped.gain;
    g.setValueAtTime(0.28, t);
    g.linearRampToValueAtTime(1, t + this.plan.stepLen[0] * 3.2);
  }

  private kick(t: number): void {
    const ctx = this.ctx;
    const osc = this.osc();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(165, t);
    osc.frequency.exponentialRampToValueAtTime(46, t + 0.11);
    gain.gain.setValueAtTime(Math.max(0.002, this.mix.drums), t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    osc.connect(gain);
    gain.connect(this.synthBus);
    osc.start(t);
    osc.stop(t + 0.36);
    this.noiseHit(t, 0.012, 3000, 'highpass', 0.25 * this.mix.drums, this.synthBus);
    this.duck(t);
  }

  private snare(t: number): void {
    const ctx = this.ctx;
    // Body.
    const osc = this.osc();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(230, t);
    osc.frequency.exponentialRampToValueAtTime(150, t + 0.09);
    gain.gain.setValueAtTime(Math.max(0.002, 0.5 * this.mix.drums), t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(gain);
    gain.connect(this.synthBus);
    osc.start(t);
    osc.stop(t + 0.18);
    // Crack, with a big gated-style tail from the reverb.
    const crack = this.noiseHit(t, 0.2, 1900, 'bandpass', 0.6 * this.mix.drums, this.synthBus, 0.7);
    crack.connect(this.reverb);
  }

  private hat(t: number, level: number, open = false): void {
    this.noiseHit(t, open ? 0.22 : 0.035, 8200, 'highpass', level * 0.3 * this.mix.drums, this.synthBus);
  }

  private fill(): void {
    const toms = [196, 196, 165, 165, 131, 131, 110, 98];
    toms.forEach((f, i) => {
      const t = this.at(8 + i);
      const osc = this.osc();
      const gain = this.ctx.createGain();
      osc.frequency.setValueAtTime(f * 1.6, t);
      osc.frequency.exponentialRampToValueAtTime(f, t + 0.08);
      gain.gain.setValueAtTime(Math.max(0.002, 0.5 * this.mix.drums), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(this.synthBus);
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
    this.cost.sources++;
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
  private bass(chord: Chord, turnaround: boolean, notes = BASS_RHYTHM, drive: AudioNode = this.drive, subOut: AudioNode = this.pumped): void {
    const ctx = this.ctx;
    notes.forEach(([step, len, off], i) => {
      const nt = this.at(step);
      const dur = (this.at(step + len) - nt) * 0.94;
      const f = hz(chord.root + off);
      const long = len > 3;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      const tone = this.settings.bassTone;
      filter.Q.value = tone.resonance;
      const b = tone.bright;
      const open = (500 + 700 * this.energy) * b;
      if (long) {
        filter.frequency.setValueAtTime(140 * b, nt);
        filter.frequency.linearRampToValueAtTime(open, nt + dur * 0.7);
        filter.frequency.linearRampToValueAtTime(200 * b, nt + dur);
      } else {
        filter.frequency.setValueAtTime(open * 1.3, nt);
        filter.frequency.exponentialRampToValueAtTime(160 * b, nt + dur);
      }
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, nt);
      gain.gain.linearRampToValueAtTime(0.5, nt + 0.012);
      gain.gain.setValueAtTime(0.5, nt + dur - 0.03);
      gain.gain.linearRampToValueAtTime(0.0001, nt + dur);
      const slide = turnaround && i === notes.length - 1;
      const w = tone.width / 16;
      for (const [type, detune, oct] of [['sawtooth', -16 * w, 1], ['sawtooth', 15 * w, 1], ['sawtooth', 4 * w, 2], ['square', -3 * w, 1]] as const) {
        const osc = this.osc();
        osc.type = type;
        osc.detune.value = detune;
        osc.frequency.setValueAtTime(f * oct, nt);
        if (slide) osc.frequency.exponentialRampToValueAtTime(f * oct * 0.75, nt + dur);
        osc.connect(filter);
        osc.start(nt);
        osc.stop(nt + dur + 0.02);
      }
      filter.connect(gain);
      gain.connect(drive);
      // A clean sub underneath keeps the bottom solid.
      const sub = this.osc();
      const subGain = ctx.createGain();
      sub.frequency.value = f;
      subGain.gain.setValueAtTime(0.0001, nt);
      subGain.gain.linearRampToValueAtTime(0.24 * this.mix.bass * tone.sub, nt + 0.015);
      subGain.gain.setValueAtTime(0.24 * this.mix.bass * tone.sub, nt + dur - 0.03);
      subGain.gain.linearRampToValueAtTime(0.0001, nt + dur);
      sub.connect(subGain);
      subGain.connect(subOut);
      sub.start(nt);
      sub.stop(nt + dur + 0.02);
    });
  }

  /** A quiet, even pulse on the chord's root and fifth: movement without bounce. */
  private pulse(chord: Chord, level: number): void {
    const ctx = this.ctx;
    for (let s = 0; s < 16; s += 2) {
      const nt = this.at(s);
      const STEP = this.at(s + 1) - nt;
      const osc = this.osc();
      osc.type = 'sawtooth';
      osc.frequency.value = hz(chord.root + 24 + (s % 8 === 6 ? chord.tones[2] : 0));
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 2;
      filter.frequency.setValueAtTime(700 + 1500 * this.energy, nt);
      filter.frequency.exponentialRampToValueAtTime(300, nt + STEP * 1.8);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, nt);
      gain.gain.linearRampToValueAtTime(Math.max(0.002, 0.055 * level * this.mix.chords), nt + 0.006);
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
    gain.gain.linearRampToValueAtTime(0.05 * level * this.mix.chords, t + 0.35);
    gain.gain.setValueAtTime(0.05 * level * this.mix.chords, t + length - 0.1);
    gain.gain.linearRampToValueAtTime(0.0001, t + length + 0.25);
    filter.connect(gain);
    gain.connect(this.pumped);
    gain.connect(this.reverb);
    for (const tone of chord.tones) {
      for (const detune of [-9, 8]) {
        const osc = this.osc();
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
  /** hyperspace's bars as laid, [start on the context's clock, bar, end]: the reprise lab's place in the lead's set of four */
  starBarsLaid: [number, number, number][] = [];
  /** hyperspace's own breakbeat drums (true in play; the reprise lab turns them off under a house beat) */
  starBreaks = true;
  /** the city's hooks heard this run, the latest last (melody): the reprise lab's "the hook this run played" */
  hooksHeard: Hook[] = [];

  /** This run's melody from `seed` (the reprise lab's "same hook again"); the next hook made from it on. */
  reseed(seed: number): void {
    this.seed = seed >>> 0;
  }

  /** The synthwave's song from its second section on, past the intro and the hookless first section (the reprise lab). */
  skipIntro(): void {
    this.synthBar = Math.max(this.synthBar, INTRO_BARS + 8);
  }

  /**
   * The hook the starfield lead reprises (StarTake.reprise, the reprise lab; off in play): the latest the city played,
   * or a fresh one from the same generator, one a run (from leadSeed).
   */
  private repriseHook(take: StarTake): Hook | null {
    if (Math.round(take.reprise) < 1) return null;
    if (Math.round(take.repriseFrom) === 0 && this.hooksHeard.length) return this.hooksHeard[this.hooksHeard.length - 1];
    if (!this.freshHook || this.freshFor !== this.leadSeed) {
      let x = this.leadSeed ^ 0x5bd1e995;
      const rnd = () => {
        x = (x + 0x6d2b79f5) >>> 0;
        let t = Math.imul(x ^ (x >>> 15), x | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      this.freshHook = makeHook(rnd);
      this.freshFor = this.leadSeed;
    }
    return this.freshHook;
  }
  private freshHook: Hook | null = null;
  private freshFor = -1;

  /**
   * The melody for one bar. Each eight-bar section has one hook: it plays in
   * some bars and leaves the others empty, landing on a note of that bar's
   * chord. Each new section keeps the hook with a small change, or, less
   * often, starts a new one; the first section, and the odd one later, has none.
   */
  private melody(songBar: number, chord: Chord, out: AudioNode, level = 1, half: 0 | 1 | null = null): void {
    const inSection = songBar % 8;
    // In half time each bar of the hook spans two bars: the first half chooses the hook, the second only plays.
    if (inSection === 0 && half !== 1) {
      if (songBar < 8) this.hook = null;
      else if (!this.hook) this.hook = makeHook(this.rnd);
      else {
        const roll = this.rnd();
        this.hook = roll < 0.12 ? null : roll < 0.42 ? makeHook(this.rnd) : varyHook(this.hook, this.rnd);
      }
      // (remembered, for the starfield lead's reprise of it in the reprise lab: the last few, the latest last)
      if (this.hook && this.hook !== this.hooksHeard[this.hooksHeard.length - 1]) this.hooksHeard = [...this.hooksHeard.slice(-3), this.hook];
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
      let midi = SCALE[Math.max(0, Math.min(SCALE.length - 1, degree))];
      if (musicVar('hookfit')) midi = fitToChord(midi, chord);
      const next = last ? step + 4 : hook.rhythm[i + 1];
      const k = half === null ? 1 : 2;
      const s0 = step * k - (half === 1 ? 16 : 0);
      if (s0 < 0 || s0 >= 16) return;
      const steps = Math.min(last ? 4 : 2, next - step) * k;
      this.stab(midi, this.at(s0), this.at(s0 + steps) - this.at(s0), i === 0 || last, out, level);
    });
  }

  /** One note of the hook: struck hard, bright for an instant, then gone. The echo fills the gap after it. */
  private stab(midi: number, t: number, seconds: number, accent: boolean, out: AudioNode, loudness = 1): void {
    const ctx = this.ctx;
    const length = seconds;
    const level = Math.max(0.002, (accent ? 0.15 : 0.11) * loudness * this.mix.lead);
    traceNote('hook', midi, t, length);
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
      const osc = this.osc();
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
    gain.connect(out);
    gain.connect(out === this.dnbPumped ? this.dnbDelay : this.delay);
    gain.connect(this.reverb);
  }
}
