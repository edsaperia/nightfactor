/**
 * The music's tempo and gear (Ed, 2026-12-06): pure helpers, no Web Audio, so they can be tested.
 *
 * - Speed and number: the game's law, speed = 28 + k ln(n / 2), and its inverse, so the lab can show
 *   the number for a speed.
 * - The tempo curve: beats a minute against speed, one curve for each gear (the synthwave track and
 *   the drum & bass), straight lines between points, flat beyond the ends.
 * - The gear switch, with hysteresis: up at the switch speed, back down only below it by a margin.
 * - The bar clock: hands out bars one at a time, laid end to end. Each beat has one tempo, which moves
 *   towards the target by at most a set step per beat, so tempo changes land on beat boundaries and no
 *   bar is ever laid twice or overlapping.
 */
import { tuning } from '../sim/tuning';

export interface SpeedLaw {
  startSpeed: number;
  fullSpeed: number;
  fullSpeedAt: number;
}
/** The game's own values (src/sim/tuning.ts). */
export const GAME_SPEED_LAW: SpeedLaw = {
  startSpeed: tuning.startSpeed,
  fullSpeed: tuning.fullSpeed,
  fullSpeedAt: tuning.fullSpeedAt,
};

const slope = (law: SpeedLaw) => (law.fullSpeed - law.startSpeed) / Math.log(Math.max(2.0001, law.fullSpeedAt) / 2);

/** The speed (m/s) the bikes ride at on the number n. */
export function speedOfNumber(n: number, law: SpeedLaw = GAME_SPEED_LAW): number {
  return law.startSpeed + slope(law) * Math.log(Math.max(2, n) / 2);
}

/** The number that rides at a speed (never below 2). */
export function numberOfSpeed(v: number, law: SpeedLaw = GAME_SPEED_LAW): number {
  return Math.max(2, 2 * Math.exp((v - law.startSpeed) / slope(law)));
}

export interface TempoPoint {
  speed: number;
  bpm: number;
}

/** Beats a minute on a curve at a speed: straight lines between points, flat beyond the ends. */
export function bpmOnCurve(points: readonly TempoPoint[], speed: number): number {
  if (points.length === 0) return 108;
  const p = [...points].sort((a, b) => a.speed - b.speed);
  if (speed <= p[0].speed) return p[0].bpm;
  for (let i = 1; i < p.length; i++) {
    if (speed <= p[i].speed) {
      const a = p[i - 1];
      const b = p[i];
      const f = b.speed === a.speed ? 1 : (speed - a.speed) / (b.speed - a.speed);
      return a.bpm + f * (b.bpm - a.bpm);
    }
  }
  return p[p.length - 1].bpm;
}

export type Gear = 'synth' | 'dnb';
export const DNB_STYLES = ['liquid', 'neuro', 'jumpup', 'amen'] as const;
export type DnbStyle = (typeof DNB_STYLES)[number];

/** Hyperspace's four directions (Ed, 2026-12-07), all at the clock's tempo; see src/audio/hyper.ts. */
export const HYPER_STYLES = ['autonomic', 'intelligent', 'dubtechno', 'ambient', 'sequencer', 'cinematic', 'minimal', 'spacedisco'] as const;
export type HyperStyle = (typeof HYPER_STYLES)[number];
export const HYPER_STYLE_NAMES: Record<HyperStyle, string> = {
  autonomic: 'Autonomic',
  intelligent: 'Atmospheric',
  dubtechno: 'Dub techno',
  ambient: 'Drumless',
  sequencer: 'Sequencer',
  cinematic: 'Cinematic',
  minimal: 'Minimalist',
  spacedisco: 'Space disco',
};
export const DNB_STYLE_NAMES: Record<DnbStyle, string> = {
  liquid: 'Liquid',
  neuro: 'Neurofunk',
  jumpup: 'Jump-up',
  amen: 'Breakbeat',
};

/** The relative level of each part of the music, 0 (silent) to 2 (twice as loud); 1 is as made. */
export interface MusicMix {
  drums: number;
  bass: number;
  /** pads, the pulse, the Rhodes-like keys, stabs */
  chords: number;
  /** the hook, the hoover and the bells */
  lead: number;
  /** the riser, the crash and boom on the drop, the power-down */
  fx: number;
}
export const MIX_PARTS = ['drums', 'bass', 'chords', 'lead', 'fx'] as const;
export const MIX_NAMES: Record<keyof MusicMix, string> = {
  drums: 'Drums',
  bass: 'Bass',
  chords: 'Chords and pads',
  lead: 'Lead',
  fx: 'Riser and hits',
};

/**
 * The tone of the synthwave's growling bass, which Liquid plays too (Ed, 2026-12-06). The defaults are
 * the instrument as it was made.
 */
export interface BassTone {
  /** how far the filter opens, times as made (0.25 to 4) */
  bright: number;
  /** the filter's resonance, Q (0.5 to 25; 9 as made) */
  resonance: number;
  /** how hard the overdrive is pushed (1 to 15; 5 as made) */
  drive: number;
  /** the clean sub underneath, times as made (0 to 2) */
  sub: number;
  /** the saws' detune, cents either way (0 to 50; 16 as made) */
  width: number;
}
export const BASS_TONE_PARTS = ['bright', 'resonance', 'drive', 'sub', 'width'] as const;
export const BASS_TONE_RANGES: Record<keyof BassTone, [number, number, number, string]> = {
  bright: [0.25, 4, 0.05, 'Brightness'],
  resonance: [0.5, 25, 0.5, 'Resonance'],
  drive: [1, 15, 0.5, 'Growl'],
  sub: [0, 2, 0.05, 'Sub'],
  width: [0, 50, 1, 'Width'],
};
export const defaultBassTone = (): BassTone => ({ bright: 1, resonance: 9, drive: 5, sub: 1, width: 16 });

/**
 * The Sequencer's own mix and controls (Ed, 2026-12-07: "I want to mix the sequencer music"), for the
 * sequencer mixer page. Each entry: [min, max, step, label, group, as made].
 */
export const SEQ_CONTROLS = {
  kick: [0, 2, 0.05, 'Kick', 'Levels', 1],
  hat: [0, 2, 0.05, 'Open hat', 'Levels', 1],
  bass: [0, 2, 0.05, 'Sequencer bass', 'Levels', 1],
  arp: [0, 2, 0.05, 'Arpeggio', 'Levels', 1],
  choir: [0, 2, 0.05, 'Choir', 'Levels', 1],
  sub: [0, 2, 0.05, 'Sub', 'Levels', 1],
  echo: [0, 2, 0.05, 'Echo', 'Levels', 1],
  cutoff: [0.25, 4, 0.05, 'Filter', 'Sequencer bass', 1],
  resonance: [1, 20, 0.5, 'Resonance', 'Sequencer bass', 7],
  sweep: [0, 2, 0.05, 'Filter sweep', 'Sequencer bass', 1],
  envelope: [0, 2, 0.05, 'Filter snap', 'Sequencer bass', 1],
  decay: [0.15, 1, 0.05, 'Note length', 'Sequencer bass', 0.92],
  octave: [-1, 1, 1, 'Octave', 'Sequencer bass', 0],
  arpRate: [2, 4, 1, 'Rate', 'Arpeggio', 3],
  arpOctave: [-1, 1, 1, 'Octave', 'Arpeggio', 0],
  arpAlways: [0, 1, 1, 'Every bar', 'Arpeggio', 0],
  choirSwell: [0.3, 4, 0.1, 'Swell (seconds)', 'Choir', 2],
  choirSpace: [0, 2, 0.05, 'Reverb', 'Choir', 1],
} as const;
export type SeqKey = keyof typeof SEQ_CONTROLS;
export type SeqMix = Record<SeqKey, number>;
export const SEQ_KEYS = Object.keys(SEQ_CONTROLS) as SeqKey[];
export const defaultSeqMix = (): SeqMix => Object.fromEntries(SEQ_KEYS.map((k) => [k, SEQ_CONTROLS[k][5]])) as SeqMix;

export interface MusicSettings {
  /** the synthwave gear's tempo curve */
  synth: TempoPoint[];
  /** the drum & bass gear's tempo curve */
  dnb: TempoPoint[];
  /** whether the drum & bass gear is in use at all */
  dnbOn: boolean;
  /**
   * 'same': the drum & bass keeps the synthwave's tempo, carrying on up the same curve, so nothing jumps
   * at the switch (Ed, 2026-12-06: "can we just have slow drum and bass?"); 'own': its own curve (dnb).
   */
  dnbTempo: 'same' | 'own';
  /** where the gear changes up, in m/s or as a number (switchUnit) */
  switchAt: number;
  switchUnit: 'speed' | 'number';
  /** m/s below the switch speed before it changes back down */
  hysteresis: number;
  /** 'drop': a one-bar riser, then the drum & bass on the downbeat; 'crossfade': both together for a few bars */
  transition: 'drop' | 'crossfade';
  crossfadeBars: number;
  style: DnbStyle;
  /** hyperspace's direction: Ed chose the sequencer (Berlin school), 2026-12-07 */
  hyperStyle: HyperStyle;
  /** hyperspace's mode: the soundtrack's minor, or a modal lift to A Dorian or A Lydian (Ed, 2026-12-07) */
  hyperMode: 'minor' | 'dorian' | 'lydian';
  /** each part's level (Ed, 2026-12-06) */
  mix: MusicMix;
  bassTone: BassTone;
  /** the Sequencer's own mix and controls; the defaults are the Sequencer as made */
  seq: SeqMix;
  /** the tempo glide: most the tempo moves in one beat, beats a minute (not at a drop, which lands on the new tempo) */
  bpmStep: number;
}

export function defaultMusicSettings(): MusicSettings {
  return {
    // Speeds are the game's own for the numbers 2, 100, 1,000, 10,000 and a million.
    // Ed's curve from the lab (2026-12-06, second paste): 108 on 2, 141 just past the switch (about the
    // number 120), 167.5 at about 1.2 million. The drum & bass carries on up the same curve.
    synth: [
      { speed: 28, bpm: 108 },
      { speed: 53.4, bpm: 141 },
      { speed: 107.19, bpm: 167.5 },
    ],
    dnb: [
      { speed: 51.29, bpm: 170 },
      { speed: 65, bpm: 172 },
      { speed: 106.25, bpm: 175 },
    ],
    dnbOn: true,
    dnbTempo: 'same',
    // Ed, 2026-12-06: "around 100" means the number on the bikes, not the speed.
    switchAt: 100,
    switchUnit: 'number',
    // Ed's settings from the lab (2026-12-06): no margin, and a quick catch-up (4.5 a beat).
    hysteresis: 0,
    transition: 'drop',
    crossfadeBars: 1,
    style: 'liquid',
    hyperStyle: 'sequencer',
    hyperMode: 'minor',
    bpmStep: 4.5,
    // Ed's mix and bass tone from the lab (2026-12-06, third paste); "Bass as made" in the lab is defaultBassTone().
    mix: { drums: 1, bass: 0.7, chords: 1, lead: 0.8, fx: 1 },
    bassTone: { bright: 0.8, resonance: 6, drive: 4, sub: 1.25, width: 20 },
    seq: defaultSeqMix(),
  };
}

/** The switch point in m/s. */
export function switchSpeedOf(s: MusicSettings, law: SpeedLaw = GAME_SPEED_LAW): number {
  return s.switchUnit === 'number' ? speedOfNumber(s.switchAt, law) : s.switchAt;
}

/** The tempo a gear aims for at a speed. */
export function targetBpm(s: MusicSettings, speed: number, gear: Gear): number {
  return bpmOnCurve(gear === 'dnb' && s.dnbTempo === 'own' ? s.dnb : s.synth, speed);
}

/** The gear after this moment: up at the switch, down only below it by the hysteresis. */
export function nextGear(gear: Gear, speed: number, switchSpeed: number, hysteresis: number): Gear {
  if (gear === 'synth') return speed >= switchSpeed ? 'dnb' : 'synth';
  return speed < switchSpeed - Math.max(0, hysteresis) ? 'synth' : 'dnb';
}

/** Read settings (pasted or stored), keeping only what makes sense and the defaults for the rest. */
export function parseMusicSettings(text: string | null | undefined): MusicSettings {
  const d = defaultMusicSettings();
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(text ?? '');
    if (!o || typeof o !== 'object') return d;
  } catch {
    return d;
  }
  const num = (v: unknown, lo: number, hi: number, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : fallback;
  const curve = (v: unknown, fallback: TempoPoint[]) => {
    if (!Array.isArray(v) || v.length < 1 || v.length > 12) return fallback;
    const pts = v.map((p) => ({ speed: num(p?.speed, 0, 1000, NaN), bpm: num(p?.bpm, 40, 240, NaN) }));
    return pts.every((p) => Number.isFinite(p.speed) && Number.isFinite(p.bpm)) ? pts : fallback;
  };
  const unit = o.switchUnit === 'number' ? 'number' : 'speed';
  return {
    synth: curve(o.synth, d.synth),
    dnb: curve(o.dnb, d.dnb),
    dnbOn: typeof o.dnbOn === 'boolean' ? o.dnbOn : d.dnbOn,
    dnbTempo: o.dnbTempo === 'own' ? 'own' : o.dnbTempo === 'same' ? 'same' : d.dnbTempo,
    switchAt: unit === 'number' ? num(o.switchAt, 2, 9e15, numberOfSpeed(d.switchAt)) : num(o.switchAt, 28, 1000, d.switchAt),
    switchUnit: unit,
    hysteresis: num(o.hysteresis, 0, 50, d.hysteresis),
    transition: o.transition === 'crossfade' ? 'crossfade' : 'drop',
    crossfadeBars: Math.round(num(o.crossfadeBars, 1, 8, d.crossfadeBars)),
    style: (DNB_STYLES as readonly string[]).includes(o.style as string) ? (o.style as DnbStyle) : d.style,
    hyperStyle: (HYPER_STYLES as readonly string[]).includes(o.hyperStyle as string) ? (o.hyperStyle as HyperStyle) : d.hyperStyle,
    hyperMode: o.hyperMode === 'dorian' || o.hyperMode === 'lydian' ? o.hyperMode : 'minor',
    bpmStep: num(o.bpmStep, 0.25, 40, d.bpmStep),
    mix: Object.fromEntries(
      MIX_PARTS.map((k) => [k, num((o.mix as Record<string, unknown> | undefined)?.[k], 0, 2, d.mix[k])]),
    ) as unknown as MusicMix,
    bassTone: Object.fromEntries(
      BASS_TONE_PARTS.map((k) => {
        const [lo, hi] = BASS_TONE_RANGES[k];
        return [k, num((o.bassTone as Record<string, unknown> | undefined)?.[k], lo, hi, d.bassTone[k])];
      }),
    ) as unknown as BassTone,
    seq: Object.fromEntries(
      SEQ_KEYS.map((k) => {
        const [lo, hi] = SEQ_CONTROLS[k];
        return [k, num((o.seq as Record<string, unknown> | undefined)?.[k], lo, hi, d.seq[k])];
      }),
    ) as unknown as SeqMix,
  };
}

// --- Beat-aligned tempo ---------------------------------------------------------

/** The slowest and fastest the clock will go. */
export const MIN_BPM = 40;
export const MAX_BPM = 240;

export interface BarPlan {
  /** when each of the four beats starts, seconds */
  beats: [number, number, number, number];
  /** each beat's tempo */
  bpms: [number, number, number, number];
  /** each beat's sixteenth note, seconds */
  stepLen: [number, number, number, number];
  /** when the bar ends (the next one starts) */
  end: number;
}

const clampBpm = (b: number) => Math.max(MIN_BPM, Math.min(MAX_BPM, b));

/**
 * Lay one bar from `start`: each beat's tempo moves from the last towards `toBpm` by at most `maxStep`
 * (or straight to it on the downbeat when `jump`), and holds for the whole beat.
 */
export function planBar(start: number, fromBpm: number, toBpm: number, maxStep: number, jump = false): BarPlan {
  const target = clampBpm(toBpm);
  let bpm = clampBpm(fromBpm);
  const beats = [0, 0, 0, 0] as BarPlan['beats'];
  const bpms = [0, 0, 0, 0] as BarPlan['bpms'];
  const stepLen = [0, 0, 0, 0] as BarPlan['stepLen'];
  let t = start;
  for (let b = 0; b < 4; b++) {
    if (jump) bpm = target;
    else {
      const d = target - bpm;
      bpm = Math.abs(d) <= maxStep ? target : bpm + Math.sign(d) * maxStep;
    }
    beats[b] = t;
    bpms[b] = bpm;
    stepLen[b] = 60 / bpm / 4;
    t += 4 * stepLen[b];
  }
  return { beats, bpms, stepLen, end: t };
}

/** When a (possibly fractional) sixteenth of a bar falls, 0 to 16. */
export function stepTime(p: BarPlan, step: number): number {
  if (step >= 16) return p.end + (step - 16) * p.stepLen[3];
  const beat = Math.max(0, Math.min(3, Math.floor(step / 4)));
  return p.beats[beat] + (step - beat * 4) * p.stepLen[beat];
}

/** Hands out bars one at a time, each starting where the last ended. */
export class BarClock {
  private index = 0;
  constructor(
    private time: number,
    public bpm: number,
  ) {}

  /** when the next bar will start */
  get nextStart(): number {
    return this.time;
  }

  next(targetBpm: number, maxStep: number, jump = false): BarPlan & { index: number } {
    const plan = planBar(this.time, this.bpm, targetBpm, maxStep, jump);
    this.time = plan.end;
    this.bpm = plan.bpms[3];
    return { ...plan, index: this.index++ };
  }
}
