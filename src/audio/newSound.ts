/**
 * The new sound (Ed, 2026-12-08, questions 532/533: "I'd like to hear what our music sounds like with the new synths and the
 * drum kit"): the soundtrack's parts played on witch's monosynth (src/audio/synth/) and its drum kit A (src/audio/drumkits/),
 * behind a switch. `?synth=new` puts the basses and leads on the monosynth, each with a patch chosen for its part; `?kit=A`
 * puts the drums on kit A's samples. Without either, nothing here is made and the music is today's.
 *
 * The gears ask `newSoundOf(ctx)` as they lay each note: null (or a part switched off) and they play their own synthesis.
 * The new sound is made once a context, asynchronously (the synth's worklet loaded, the samples decoded), so the bars laid
 * before it is ready play today's sound.
 */
import { DrumKitSamples } from './drumKit';
import { INIT_PATCH, loadSynthWorklet, Monosynth, type NoteOptions, type SynthPatch } from './synth/monosynth';

export interface SoundSwitches {
  /** basses and leads on the monosynth */
  synth: boolean;
  /** the drums on kit A */
  kit: boolean;
}

/** The switches in a page's query string: `?synth=new`, `?kit=A`. */
export function soundSwitches(search: string): SoundSwitches {
  const q = new URLSearchParams(search);
  return { synth: q.get('synth') === 'new', kit: (q.get('kit') ?? '').toUpperCase() === 'A' };
}

/** Kit A's slots (General MIDI order from note 36; drumKitNames.ts), by what the soundtrack calls them. */
export const SLOT = {
  kick: 0, // AA house kick 1
  kick2: 1, // AB house kick 2
  snare: 2, // AC house snare 1
  clap: 3, // AD house clap
  snare2: 4, // AE house snare 2
  tom1: 5, // AF house tom 1
  hat: 6, // AG house hat closed
  tom2: 7, // AH house tom 2
  hatMid: 8, // AI house hat mid
  tom3: 9, // AJ house tom 3
  hatOpen: 10, // AK house hat open
  rim: 11, // AL rimshot
  tambo: 12, // AM house tambo
  crash: 13, // AN house crash
  bongo: 14, // AO house bongo
  ride: 15, // AP house ride
} as const;

/**
 * Each slot's gain, so a level of 1 sits where the soundtrack's own synthesised hit did (matched by ear and by loudness,
 * drums alone, today's against kit A's).
 */
const SLOT_GAIN: number[] = [0.9, 0.9, 0.55, 0.5, 0.55, 0.6, 0.45, 0.6, 0.4, 0.6, 0.35, 0.5, 0.4, 0.3, 0.5, 0.3];

const P = (o: Partial<SynthPatch> & { name: string }): SynthPatch => ({ ...INIT_PATCH, ...o });

/**
 * The monosynth's patches for the soundtrack's parts, chosen by ear to suit each (Ed, 2026-12-08). `gain` sets each part's
 * loudness against today's version of it.
 */
export const PATCHES = {
  /** The synthwave's growl (and Liquid's, the same bassline): two saws an octave apart, driven, a filter that snaps. */
  growl: {
    gain: 1.5,
    patch: P({
      name: 'Growl', wave: 'saw', wave2: 'saw', semi2: 12, level2: 0.55, detune: 10, drift: 4, drive: 0.45,
      cutoff: 260, resonance: 0.35, slope: 24, keyTrack: 0.4, filterEnv: 2.6, fltA: 0.004, fltD: 0.32, fltS: 0.35, fltR: 0.08,
      ampA: 0.004, ampD: 0.3, ampS: 0.92, ampR: 0.05, velocity: 0.4, distortion: 0.08, volume: 1,
    }),
  },
  /** Neuro's reese: two saws pulled apart, the detune breathing on a slow LFO, driven and gritty. */
  reese: {
    gain: 1.6,
    patch: P({
      name: 'Reese', wave: 'saw', wave2: 'saw', level2: 1, detune: 22, drift: 2, drive: 0.75, octave: 1,
      cutoff: 380, resonance: 0.45, slope: 24, keyTrack: 0.2, filterEnv: 1.9, fltA: 0.12, fltD: 0.45, fltS: 0.35, fltR: 0.1,
      ampA: 0.006, ampD: 0.2, ampS: 1, ampR: 0.04, velocity: 0.2, lfo2Shape: 'triangle', lfo2Rate: 0.35, lfo2Detune: 14,
      distortion: 0.3, volume: 1,
    }),
  },
  /** Jump-up's wobble: square and saw through a resonant filter swept by LFO 1 (its rate set in time with the beat). */
  wobble: {
    gain: 1.5,
    patch: P({
      name: 'Wobble', wave: 'square', wave2: 'saw', level2: 0.8, detune: 4, octave: 1, drive: 0.5,
      cutoff: 420, resonance: 0.65, slope: 24, keyTrack: 0.2, filterEnv: 0.4, fltD: 0.2, fltS: 0.5,
      ampA: 0.004, ampD: 0.2, ampS: 1, ampR: 0.04, velocity: 0.2, lfoShape: 'sine', lfoRate: 4, lfoCutoff: 2.2,
      distortion: 0.2, volume: 1,
    }),
  },
  /** The hoover: detuned saws through the chorus, swooping down into each note. */
  hoover: {
    gain: 0.55,
    patch: P({
      name: 'Hoover', wave: 'saw', wave2: 'pulse', width2: 0.3, level2: 0.8, detune: 30, octave: 0,
      cutoff: 2400, resonance: 0.2, slope: 12, keyTrack: 0.3, filterEnv: 0.8, fltD: 0.3, fltS: 0.3,
      ampA: 0.005, ampD: 0.25, ampS: 0.5, ampR: 0.1, velocity: 0.3, lfoWidth: 0.2, lfoRate: 0.7,
      chorus: true, chorusMix: 0.6, chorusWidth: 1, volume: 1,
    }),
  },
  /** The hook: two saws and a square an octave down, struck bright and closing, with a touch of glide and the chorus. */
  lead: {
    gain: 1.3,
    patch: P({
      name: 'Lead', wave: 'saw', wave2: 'square', semi2: -12, level2: 0.45, detune: 9, drift: 3,
      cutoff: 900, resonance: 0.3, slope: 24, keyTrack: 0.6, filterEnv: 2.2, fltA: 0.003, fltD: 0.28, fltS: 0.25, fltR: 0.1,
      ampA: 0.003, ampD: 0.45, ampS: 0.5, ampR: 0.09, velocity: 0.5, glide: 0.035, glideMode: 'legato',
      lfoShape: 'sine', lfoRate: 5.2, lfoPitch: 6, chorus: true, chorusMix: 0.35, chorusWidth: 0.8, volume: 1,
    }),
  },
  /** Hyperspace's Berlin-school sequencer bass: saw and pulse, a resonant filter plucked open each sixteenth. */
  seqBass: {
    gain: 1.6,
    patch: P({
      name: 'Sequencer', wave: 'saw', wave2: 'pulse', width2: 0.35, level2: 0.7, detune: 5, drift: 2,
      cutoff: 300, resonance: 0.55, slope: 24, keyTrack: 0.5, filterEnv: 2.4, fltA: 0.002, fltD: 0.13, fltS: 0.05, fltR: 0.05,
      ampA: 0.002, ampD: 0.16, ampS: 0.15, ampR: 0.04, velocity: 0.5, lfo2Shape: 'triangle', lfo2Rate: 0.11, lfo2Width: 0.25,
      volume: 1,
    }),
  },
  /** Hyperspace's high arpeggio: a pulse with its width swaying, plucked, through the chorus. */
  arp: {
    gain: 0.3,
    patch: P({
      name: 'Glass arp', wave: 'pulse', width: 0.3, wave2: 'sine', semi2: 12, level2: 0.35, detune: 3,
      cutoff: 1500, resonance: 0.15, slope: 12, keyTrack: 0.5, filterEnv: 1.6, fltA: 0.002, fltD: 0.18, fltS: 0.1,
      ampA: 0.002, ampD: 0.22, ampS: 0.04, ampR: 0.12, velocity: 0.4, lfoShape: 'triangle', lfoRate: 0.4, lfoWidth: 0.18,
      chorus: true, chorusMix: 0.5, chorusWidth: 1, volume: 1,
    }),
  },
} satisfies Record<string, { gain: number; patch: SynthPatch }>;
export type Part = keyof typeof PATCHES;

/** One part's synth: a monosynth and a trim for the part's level, playing into the part's buses. */
export class Instrument {
  readonly synth: Monosynth;
  private trim: GainNode;
  constructor(ctx: BaseAudioContext, private gain: number, patch: SynthPatch, outs: AudioNode[]) {
    this.trim = ctx.createGain();
    for (const o of outs) this.trim.connect(o);
    this.synth = new Monosynth(ctx, this.trim);
    this.synth.patch = { ...patch };
    this.synth.startLoaded();
  }
  /** A note at `t` for `seconds`, at `level` (the part's mix and accent: 1 is the part's usual loudness). */
  note(midi: number, t: number, seconds: number, level = 1, o: NoteOptions = {}): void {
    this.trim.gain.setValueAtTime(this.gain * Math.max(0, level), t);
    this.synth.note(midi, t, seconds, 1, o);
  }
}

export class NewSound {
  private kitSamples: DrumKitSamples | null = null;
  private kitReady = false;
  private instruments = new Map<string, Instrument>();
  private outIds = new WeakMap<AudioNode, number>();
  private nextOut = 1;

  private constructor(readonly ctx: BaseAudioContext, readonly switches: SoundSwitches) {}

  /** The new sound for a context, its worklet loaded and its samples decoded. */
  static async create(ctx: BaseAudioContext, s: SoundSwitches): Promise<NewSound> {
    const n = new NewSound(ctx, s);
    if (s.synth) await loadSynthWorklet(ctx);
    if (s.kit) {
      n.kitSamples = new DrumKitSamples(ctx);
      await n.kitSamples.ready;
      n.kitReady = true;
    }
    return n;
  }

  /** Whether the drums play kit A, and the basses and leads the monosynth. */
  get kit(): boolean {
    return this.kitReady;
  }
  get synth(): boolean {
    return this.switches.synth;
  }

  /**
   * One hit of kit A's `slot` at `t`, at `level` (1 the soundtrack's usual loudness for it), into `out`; `rate` pitches it
   * (1 as recorded). Returns its gain, to send on (a reverb) as well.
   */
  drum(slot: number, t: number, level: number, out: AudioNode, rate = 1): GainNode | null {
    const buf = this.kitSamples?.sample(0, slot);
    if (!buf || level <= 0) return null;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = level * (SLOT_GAIN[slot] ?? 0.5);
    src.connect(g);
    g.connect(out);
    src.start(t);
    return g;
  }

  /** The part's instrument playing into these buses (one each part and first bus, made on first use). */
  inst(part: Part, outs: AudioNode[]): Instrument {
    let id = this.outIds.get(outs[0]);
    if (id === undefined) this.outIds.set(outs[0], (id = this.nextOut++));
    const key = `${part}:${id}`;
    let i = this.instruments.get(key);
    if (!i) {
      i = new Instrument(this.ctx, PATCHES[part].gain, PATCHES[part].patch, outs);
      this.instruments.set(key, i);
    }
    return i;
  }
}

const made = new WeakMap<BaseAudioContext, NewSound>();

/** Switch the new sound on for a context (a no-op with both switches off). Resolves once it plays. */
export async function enableNewSound(ctx: BaseAudioContext, s: SoundSwitches): Promise<NewSound | null> {
  if (!s.synth && !s.kit) return null;
  const n = await NewSound.create(ctx, s);
  made.set(ctx, n);
  return n;
}

/** The context's new sound, or null (switched off, or not ready yet). */
export function newSoundOf(ctx: BaseAudioContext): NewSound | null {
  return made.get(ctx) ?? null;
}
