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
 * (which suspends the context) stops both the line and the clock of the gap. The music ducks a little under
 * each line; in hyperspace the voice is a little louder and closer.
 */

/** One line of the script (an entry with an `id`); entries with `skip` note what was left out. */
export interface WhisperEntry {
  id?: string;
  text?: string;
  section?: string;
  skip?: string;
  adapted?: boolean;
}

/** the gap between lines, seconds (Ed, question 511) */
export const GAP_MIN = 20;
export const GAP_MAX = 60;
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
}

export class Whisper {
  /** where the line files are, relative to the page */
  base = 'whisper/';
  /** the voice's level in the city, and in hyperspace (louder and closer) */
  level = 1.0;
  hyperLevel = 1.4;
  /** the music's level under a line (1 = no duck) */
  duck = 0.72;
  hyperDuck = 0.6;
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
  private loading: Promise<void> | null = null;
  private at = loadAt();
  /** audio-clock time the next line may start, or null until play first begins */
  private dueAt: number | null = null;
  private source: AudioBufferSourceNode | null = null;
  private playingId: string | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private fetching = new Set<string>();
  private played: string[] = [];
  /** files that failed in a row: after a few the whisper gives up for this visit (no files deployed, offline) */
  private failures = 0;

  private readonly voice: GainNode;
  private readonly presence: BiquadFilterNode;

  constructor(
    private ctx: BaseAudioContext,
    destination: AudioNode,
    /** the music's own gain, ducked under each line */
    private musicBus: GainNode | null,
  ) {
    this.presence = ctx.createBiquadFilter();
    this.presence.type = 'highshelf';
    this.presence.frequency.value = 3500;
    this.presence.gain.value = -1.5;
    this.voice = ctx.createGain();
    this.voice.gain.value = this.level;
    this.presence.connect(this.voice);
    this.voice.connect(destination);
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
    this.muted = muted;
    if (muted) this.stopLine();
  }

  /** In hyperspace the voice is a little louder and closer, and the music ducks a little further. */
  setHyperspace(on: boolean): void {
    if (on === this.hyper) return;
    this.hyper = on;
    const now = this.ctx.currentTime;
    this.voice.gain.setTargetAtTime(on ? this.hyperLevel : this.level, now, 0.8);
    this.presence.gain.setTargetAtTime(on ? 2.5 : -1.5, now, 0.8);
    if (this.source && this.musicBus) this.musicBus.gain.setTargetAtTime(on ? this.hyperDuck : this.duck, now, 0.5);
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
    if (this.dueAt === null) this.dueAt = now + (this.firstGap ?? gapFor(this.seed, this.at, this.gapMin, this.gapMax));
    this.prefetch();
    if (this.source || now < this.dueAt) return;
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
    src.connect(this.presence);
    const now = ctx.currentTime;
    if (this.musicBus) {
      this.musicBus.gain.cancelScheduledValues(now);
      this.musicBus.gain.setTargetAtTime(this.hyper ? this.hyperDuck : this.duck, now, 0.4);
    }
    src.onended = () => {
      if (this.source !== src) return;
      this.source = null;
      this.playingId = null;
      this.unduck();
      this.advance(true);
    };
    this.source = src;
    this.playingId = id;
    this.played.push(id);
    // A little lead-in so the duck has begun before the first word.
    src.start(now + 0.35);
  }

  private unduck(): void {
    if (this.musicBus) this.musicBus.gain.setTargetAtTime(1, this.ctx.currentTime, 1.2);
  }

  /** On to the next line, after a gap; saved, so the next visit carries on from there. */
  private advance(heard: boolean): void {
    const ids = this.ids!;
    const id = ids[this.at % ids.length];
    this.buffers.delete(id);
    this.at++;
    let gap = gapFor(this.seed, this.at, this.gapMin, this.gapMax);
    if (this.at >= ids.length) {
      this.at = 0;
      gap = Math.max(gap, REST_AFTER_END * (this.gapMax / GAP_MAX));
    }
    saveAt(this.at);
    this.dueAt = this.ctx.currentTime + (heard ? gap : 5);
  }

  private stopLine(): void {
    const src = this.source;
    if (!src) return;
    this.source = null;
    this.playingId = null;
    try {
      src.stop();
    } catch {
      /* already stopped */
    }
    this.unduck();
    // The interrupted line is heard again, a gap after the whisper comes back on.
    this.dueAt = null;
  }

  status(): WhisperStatus {
    const now = this.ctx.currentTime;
    return {
      on: this.on,
      active: this.active,
      at: this.at,
      lines: this.ids?.length ?? 0,
      playing: this.playingId,
      nextIn: this.source || this.dueAt === null ? null : Math.max(0, this.dueAt - now),
      played: [...this.played],
      ready: [...this.buffers.keys()],
      hyperspace: this.hyper,
    };
  }

  /** For checks and ?whisper=now: bring the next line forward to now. */
  hurry(): void {
    if (!this.source) this.dueAt = this.ctx.currentTime;
  }

  /** For checks: start the reading from line `i`. */
  jumpTo(i: number): void {
    this.stopLine();
    this.at = Math.max(0, Math.floor(i));
    saveAt(this.at);
    this.dueAt = null;
  }
}
