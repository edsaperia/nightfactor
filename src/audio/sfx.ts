/**
 * Sound effects, synthesised on the spot, except the smash and the smash wall coming down, which are
 * synthesised once, ahead of time, into buffers (`prepareSfxTakes`, behind the loading screen) and then
 * played back.
 *
 * Why (Ed, 2026-12-07, question 479: a friend's iPhone froze before every smash): a smash's sound was
 * about 150 Web Audio nodes (oscillators, filters, gains, each with its envelope scheduled) built and
 * wired into the live audio graph in the frame of the smash, a wall coming down several of those at once,
 * every time. It was the costliest thing a smash did on the main thread (about 12 ms of a frame in
 * Chromium slowed 4x). Played from a buffer it is one node. Each size of smash has two takes, rendered
 * with different dice, so smashes still differ from one another; until they are ready a smash is
 * synthesised on the spot as before. The takes are rendered on OfflineAudioContexts, which need no tap
 * to start and render off the main thread, and whose graphs are built before their rendering starts.
 */

import { perfNote } from '../perf';
import { playPoleCrash, playPoleSound, POLE_CRASH_SECONDS, randomVariant, type PoleCrash, type PoleKit } from './poleSounds';

/** The smash sound's sizes: an obstacle's `size` is 0.6 + 0.17 × (its prime's place, at most 12). */
export const SMASH_SIZES = 13;
/** takes of each smash size */
export const SMASH_TAKES = 2;
/** walls are heard by how many parts were left standing, 1 to this */
export const WALL_PARTS = 9;
/**
 * The pole crashes rendered (poleSounds.ts), and how many takes of each, each a different variant (Ed, 2026-12-09: "make
 * several parameters a bit random, so it's not identical every time"). A rider of a pack plays a lost bike's take,
 * softer. Each is played a little higher or lower (up to POLE_PITCH cents), never the same take twice running.
 */
export const POLE_CRASHES: readonly PoleCrash[] = ['bike', 'wipeout'];
export const POLE_TAKES = 4;
/** how far a pole crash's take is pitched up or down at random, in cents (± two semitones) */
export const POLE_PITCH = 200;
/** a rider of a pack: a lost bike's take this much softer (about 4 dB, as the pack's own take measured) */
const PACK_GAIN = 0.63;
/** the takes' sample rate (an iPhone's own; played at another rate, a buffer is resampled) */
const TAKE_RATE = 48000;

/** The smash size step for an obstacle's size (0 for a 2, 12 from the 13th prime on). */
export function smashSizeIndex(size: number): number {
  return Math.min(SMASH_SIZES - 1, Math.max(0, Math.round((size - 0.6) / 0.17)));
}

/** A small seeded generator, so the takes rendered ahead of time draw nothing from Math.random. */
function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The rendered takes: `smash:<size index>`, `wall:<parts>` and `pole:<crash>`. */
const takes = new Map<string, AudioBuffer[]>();
let preparing: Promise<void> | null = null;

/** How many takes are ready (for tests and the debug report). */
export function preparedTakes(): number {
  let n = 0;
  for (const list of takes.values()) n += list.length;
  return n;
}

/** Forget the takes (for tests). */
export function clearSfxTakes(): void {
  takes.clear();
  preparing = null;
}

/**
 * Render the smash and wall sounds into buffers, one at a time, each on its own OfflineAudioContext, with
 * a pause between them so no frame carries more than one take's building. Safe to call more than once.
 * @param pause the wait between takes (ms)
 */
export function prepareSfxTakes(pause = 30): Promise<void> {
  if (preparing) return preparing;
  const Offline = (globalThis as { OfflineAudioContext?: typeof OfflineAudioContext }).OfflineAudioContext;
  if (!Offline) return Promise.resolve();
  const jobs: { key: string; seconds: number; play: (s: Sfx) => void; channels?: number }[] = [];
  // Every size once before any second take, so all of them are covered soonest.
  for (let take = 0; take < SMASH_TAKES; take++) {
    for (let i = 0; i < SMASH_SIZES; i++) {
      const size = 0.6 + 0.17 * i;
      jobs.push({ key: `smash:${i}`, seconds: 1 + 0.2 * size, play: (s) => s.smashNow(size) });
    }
  }
  for (let parts = 1; parts <= WALL_PARTS; parts++) jobs.push({ key: `wall:${parts}`, seconds: 1.6, play: (s) => s.wallDownNow(parts) });
  // The pole crashes, in stereo (their shards are spread left and right).
  for (let take = 0; take < POLE_TAKES; take++) {
    for (const crash of POLE_CRASHES) jobs.push({ key: `pole:${crash}`, seconds: POLE_CRASH_SECONDS[crash], play: (s) => s.poleCrashNow(crash), channels: 2 });
  }
  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  const run = async (): Promise<void> => {
    let noise: AudioBuffer | undefined;
    let seed = 1;
    for (const job of jobs) {
      try {
        const off = new Offline(job.channels ?? 1, Math.ceil(TAKE_RATE * job.seconds), TAKE_RATE);
        const s = new Sfx(off, off.destination, noise, dice(seed++ * 7919));
        noise ??= s.noiseBuffer;
        // Unity gain here: a take is played through the live Sfx's own output, which has the 0.7.
        s.out.gain.value = 1;
        job.play(s);
        const buffer = await off.startRendering();
        const list = takes.get(job.key) ?? [];
        list.push(buffer);
        takes.set(job.key, list);
      } catch {
        // Rendering refused: that sound stays synthesised on the spot.
      }
      await wait(pause);
    }
    for (const crash of POLE_CRASHES) levelTakes(takes.get(`pole:${crash}`));
  };
  preparing = run();
  return preparing;
}

/**
 * How loud a take is, roughly as an ear (or EBU R128) hears it: the mean power of its loudest 400 ms blocks (those within
 * 10 dB of the loudest), after a gentle high-pass so the low thump does not outweigh the glass.
 */
export function takeLoudness(buffer: AudioBuffer): number {
  const rate = buffer.sampleRate;
  const block = Math.max(1, Math.floor(rate * 0.4));
  const a = Math.exp((-2 * Math.PI * 120) / rate);
  const powers: number[] = [];
  const sums: number[] = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    let prevX = 0;
    let prevY = 0;
    for (let i = 0; i < d.length; i++) {
      const y = a * (prevY + d[i] - prevX);
      prevX = d[i];
      prevY = y;
      const b = Math.floor(i / block);
      sums[b] = (sums[b] ?? 0) + y * y;
    }
  }
  for (const sum of sums) powers.push(sum / block);
  const top = Math.max(0, ...powers);
  const loud = powers.filter((p) => p >= top / 10);
  return loud.length ? loud.reduce((x, y) => x + y, 0) / loud.length : 0;
}

/**
 * Bring a key's takes to the same loudness, their mean (Ed, 2026-12-09: each pole crash a little different, but as
 * loud): the random shards alone make takes of one sound differ by 2 dB or so.
 */
function levelTakes(list: AudioBuffer[] | undefined): void {
  if (!list || list.length < 2) return;
  const loud = list.map(takeLoudness);
  const mean = loud.reduce((x, y) => x + y, 0) / loud.length;
  list.forEach((buffer, i) => {
    if (!(loud[i] > 0) || !(mean > 0)) return;
    const gain = Math.sqrt(mean / loud[i]);
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const d = buffer.getChannelData(c);
      for (let j = 0; j < d.length; j++) d[j] *= gain;
    }
  });
}

/** the lane change's throttle blip and the blocked steer's touch of brake: how long (s) and how loud, against the full speed-up and speed-down sounds (Ed, 2026-12-09) */
export const LANE_SOUND_LENGTH = 0.13;
export const LANE_SOUND_LEVEL = 0.3;

/**
 * The swipe sound in hyperspace (Ed, 2026-12-09: "make them more 'digital' sounding? Give some alternatives"): which
 * one plays, chosen on the puzzle field's panel (puzzleSliders.ts) while they are tried.
 */
export const WARP_STYLES = [
  { key: 'charge', label: 'charge' },
  { key: 'chip', label: 'chiptune' },
  { key: 'crush', label: 'bitcrushed' },
  { key: 'data', label: 'data burst' },
  { key: 'fm', label: 'FM zap' },
] as const;
// (the data burst unless another is chosen: Ed, 2026-12-09, "databurst, but shorter (2-3 notes) and higher pitched")
export const warpStyle = { index: 3 };

export class Sfx {
  readonly out: GainNode;
  private noise: AudioBuffer;
  /** the dice: Math.random in play, a seeded generator for the takes rendered ahead of time */
  private rand: () => number = Math.random;

  constructor(private ctx: BaseAudioContext, destination: AudioNode, noise?: AudioBuffer, rand?: () => number) {
    if (rand) this.rand = rand;
    this.out = ctx.createGain();
    this.out.gain.value = 0.7;
    this.out.connect(destination);
    if (noise) this.noise = noise;
    else {
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const n = this.noise.getChannelData(0);
      for (let i = 0; i < n.length; i++) n[i] = this.rand() * 2 - 1;
    }
  }

  /** the second of white noise the bursts are cut from */
  get noiseBuffer(): AudioBuffer {
    return this.noise;
  }

  /** which take of each key was played last, so the next is another */
  private lastTake = new Map<string, number>();

  /**
   * Play a rendered take of `key`, if there is one, never the one played last time; false if not (then synthesise it).
   * `cents` pitches it up or down (and so a little shorter or longer); `gain`, below 1, plays it softer.
   */
  private playTake(key: string, cents = 0, gain = 1): boolean {
    const list = takes.get(key);
    if (!list || !list.length) return false;
    const last = this.lastTake.get(key) ?? -1;
    let i = Math.floor(this.rand() * list.length);
    if (i === last && list.length > 1) i = (i + 1 + Math.floor(this.rand() * (list.length - 1))) % list.length;
    this.lastTake.set(key, i);
    const src = this.ctx.createBufferSource();
    src.buffer = list[i];
    if (cents) src.playbackRate.value = Math.pow(2, cents / 1200);
    if (gain !== 1) {
      // (only the pack's softer crash pays for a second node)
      const g = this.ctx.createGain();
      g.gain.value = gain;
      src.connect(g);
      g.connect(this.out);
    } else src.connect(this.out);
    src.start(this.ctx.currentTime);
    return true;
  }

  private tone(type: OscillatorType, from: number, to: number, length: number, level: number, delay = 0): void {
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(level, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    osc.connect(gain);
    gain.connect(this.out);
    osc.start(t);
    osc.stop(t + length + 0.02);
  }

  private burst(length: number, from: number, to: number, type: BiquadFilterType, level: number, q = 0.8, delay = 0): void {
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + length);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(level, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.out);
    src.start(t, this.rand() * 0.4);
    src.stop(t + length + 0.02);
  }

  /** A burst of noise that starts a little later (for the tail of a crash). */
  private later(delay: number, fn: () => void): void {
    const ctx = this.ctx;
    if (delay <= 0 || !('setTimeout' in globalThis) || ctx instanceof OfflineAudioContext) fn();
    else setTimeout(fn, delay * 1000);
  }

  /** Bits of metal ringing as they land: a few short, high, resonant pings. */
  private clatter(count: number, spread: number, level: number): void {
    for (let i = 0; i < count; i++) {
      const f = 1400 + this.rand() * 3800;
      this.tone('triangle', f, f * 0.82, 0.05 + this.rand() * 0.09, level * (0.5 + this.rand() * 0.5), 0.05 + this.rand() * spread);
    }
  }

  /** Struck metal: a handful of out-of-tune partials that ring and die. */
  private clang(base: number, length: number, level: number, delay = 0): void {
    for (const [ratio, gain, decay] of [[1, 1, 1], [2.32, 0.7, 0.8], [3.86, 0.55, 0.6], [5.19, 0.4, 0.45], [7.4, 0.3, 0.3]]) {
      const f = base * ratio * (0.97 + this.rand() * 0.06);
      this.tone('sine', f, f * 0.985, length * decay, level * gain, delay);
    }
  }

  /** Breaking glass and scattering fragments: a spray of tiny bright pings over a hiss. */
  private shatter(count: number, spread: number, level: number, delay = 0): void {
    this.burst(spread * 0.9, 7000, 4200, 'highpass', level * 1.6, 0.7, delay);
    for (let i = 0; i < count; i++) {
      const f = 3200 + this.rand() * 6200;
      // Most of them early, a few stragglers.
      const when = delay + Math.pow(this.rand(), 2.2) * spread;
      this.tone('sine', f, f * 0.96, 0.03 + this.rand() * 0.07, level * (0.4 + this.rand() * 0.6), when);
    }
  }

  /**
   * A traffic cone knocked flying (Ed): a soft, hollow, rubbery bonk. A low sine that drops in pitch, a
   * hollow overtone a fifth and a bit above it dying faster, a dull thump of noise under them, and a
   * little rattle as the cone skids off. Nothing of the crack and crunch of a smash.
   */
  bomp(): void {
    const f = 190 + this.rand() * 30;
    this.tone('sine', f, f * 0.55, 0.22, 0.9);
    this.tone('sine', f * 1.62, f * 0.95, 0.09, 0.35, 0.004);
    this.tone('triangle', f * 0.5, f * 0.4, 0.14, 0.4);
    this.burst(0.06, 900, 180, 'lowpass', 0.5);
    this.clatter(2, 0.18, 0.12);
  }

  /**
   * Ploughing through something smaller than you. A hard crack, then the thing
   * coming apart: metal crunching in several quick stages, panels ringing,
   * glass going everywhere, and a boom underneath. Bigger things are lower and longer.
   */
  smash(size: number): void {
    if (this.playTake(`smash:${smashSizeIndex(size)}`)) return;
    perfNote('smash sound synthesised (takes not ready)');
    this.smashNow(size);
  }

  /** The smash synthesised on the spot (about 150 nodes): for the takes, and until they are ready. */
  smashNow(size: number): void {
    // The crack of first contact.
    this.burst(0.035, 11000, 3000, 'highpass', 1.0);
    this.tone('square', 1500, 140, 0.05, 0.3);
    // The crunch: several short, gritty tears one after another, not one smooth whoosh.
    const stages = Math.round(4 + 2 * size);
    for (let i = 0; i < stages; i++) {
      const centre = 600 + this.rand() * 2600;
      this.burst(0.04 + this.rand() * 0.07, centre * 1.6, centre * 0.5, 'bandpass', 0.95 - i * 0.08, 2.5, i * (0.022 + this.rand() * 0.02));
    }
    // The body of it breaking up.
    this.burst(0.3 + 0.16 * size, 5200, 240, 'lowpass', 0.8, 0.8, 0.01);
    // Panels and frame ringing.
    this.clang(310 / size, 0.4 + 0.1 * size, 0.2);
    this.clang(520 / size, 0.28, 0.13, 0.05);
    // Glass and fragments.
    this.shatter(Math.round(12 + 8 * size), 0.34 + 0.12 * size, 0.1, 0.02);
    // The boom underneath.
    this.tone('sine', 165 / size, 30, 0.42 + 0.15 * size, 1.0);
    this.clatter(Math.round(3 + 3 * size), 0.5, 0.1);
  }

  /**
   * A whole smash wall coming down: its panels tearing one after another along the road, steel
   * ringing, and a long low boom rolling under it all. `parts` is how many parts were left standing.
   */
  wallDown(parts: number): void {
    const n = Math.min(WALL_PARTS, Math.max(1, parts));
    if (this.playTake(`wall:${n}`)) return;
    perfNote('wall sound synthesised (takes not ready)');
    this.wallDownNow(n);
  }

  /** The wall coming down, synthesised on the spot (for the takes, and until they are ready). */
  wallDownNow(parts: number): void {
    const n = Math.min(WALL_PARTS, Math.max(1, parts));
    for (let i = 0; i < n; i++) {
      const at = 0.04 + i * 0.045;
      const centre = 500 + this.rand() * 1800;
      this.burst(0.12, centre * 1.8, centre * 0.4, 'bandpass', 0.8, 2.2, at);
      this.clang(240 + this.rand() * 120, 0.35, 0.08, at);
    }
    this.shatter(24, 0.6, 0.09, 0.05);
    this.burst(1.1, 2400, 90, 'lowpass', 0.9, 0.7, 0.02);
    this.tone('sine', 90, 24, 1.3, 1.0, 0.03);
  }

  /** Losing a bike: a hard metal crunch, a falling scream, and the pieces scattering. */
  hit(lostBike: boolean): void {
    this.burst(0.06, 8000, 2000, 'highpass', 1.0);
    this.burst(lostBike ? 0.7 : 0.45, 3600, 140, 'lowpass', 1.0);
    this.burst(0.3, 1800, 500, 'bandpass', 0.7, 8);
    this.tone('sawtooth', lostBike ? 620 : 420, 45, lostBike ? 0.6 : 0.35, 0.55);
    this.tone('sine', 110, 28, 0.5, 0.9);
    this.clatter(lostBike ? 9 : 5, 0.6, 0.14);
  }

  /**
   * Riding into a pole in hyperspace (Ed, 2026-12-09: "Wipeout 7b for lost bike; wipeout 7 for wipeout"): explosive
   * glass, then the synthwave chord losing power (poleSounds.ts), a different variant and pitch each time. It replaces the obliterate bloom on a pole: the two
   * are both chords and clashed when layered. About 300 nodes, so played from a rendered take, or synthesised on the spot
   * until the takes are ready.
   */
  poleCrash(crash: PoleCrash): void {
    const cents = (this.rand() * 2 - 1) * POLE_PITCH;
    if (crash === 'pack' ? this.playTake('pole:bike', cents, PACK_GAIN) : this.playTake(`pole:${crash}`, cents)) return;
    perfNote('pole crash sound synthesised (takes not ready)');
    this.poleCrashNow(crash);
  }

  /** The pole crash synthesised on the spot, a variant of its own: for the takes, and until they are ready. */
  poleCrashNow(crash: PoleCrash): void {
    playPoleCrash(this.kit(), crash, randomVariant(this.rand));
  }

  /** One of the pole-crash takes by id (the debug panel's choice), synthesised on the spot; 'bloom' is `obliterate`. */
  poleTake(id: string, size: number): void {
    if (id === 'bloom' || !playPoleSound(this.kit(), id, size)) this.obliterate(size);
  }

  private kit(): PoleKit {
    return { ctx: this.ctx, out: this.out, noise: this.noise, rand: this.rand };
  }

  /**
   * The sound before (now a choice in the debug panel, as 'bloom'): a rider of light obliterated on a pole in hyperspace (Ed, 2026-12-08: "light riders hitting poles should be obliterated
   * in a 'pure energy' kind of way instead of a physical collision; a glittering flash and a new sound"; it was a laser's
   * zap, and before that the city's crunch): nothing of metal or impact. A soft bright bloom of a chord (root, fifth,
   * octave, tenth) bending up as it dies away, as though the figure turns to light; an airy rush of noise rising through
   * the bands; and a shower of tiny high glittering pings, most at once and a few drifting after, falling a little in
   * pitch as they fade; a soft low swell under it. `size` 1 a lost bike, less for a rider of a pack, 1.5 the wipeout
   * (more glitter, longer). About thirty nodes, made on the spot as a hit's are.
   */
  obliterate(size = 1): void {
    const k = Math.max(0.5, Math.min(1.6, size));
    const len = 0.45 + 0.35 * k;
    const root = 440 + this.rand() * 60;
    for (const [ratio, level] of [[1, 0.22], [1.5, 0.16], [2, 0.14], [2.52, 0.1]]) {
      this.tone('sine', root * ratio, root * ratio * 1.5, len, level * k);
    }
    // the rush of air: noise rising through a band
    this.burst(len * 0.7, 700, 9000, 'bandpass', 0.35 * k, 1.4);
    // the glitter
    const n = Math.round(14 + 10 * k);
    for (let i = 0; i < n; i++) {
      const f = 3000 + this.rand() * 7000;
      const when = Math.pow(this.rand(), 2.4) * len * 1.2;
      this.tone('sine', f, f * 0.93, 0.04 + this.rand() * 0.12, (0.05 + this.rand() * 0.08) * k, when);
    }
    this.tone('sine', 110, 55, 0.35 + 0.2 * k, 0.3 * k);
  }

  /**
   * Through a ring row's last ring in hyperspace (the +1; Ed, 2026-12-08: "some kind of effect when you go through the
   * last one"): a bright rising chime, two notes a fifth apart sweeping up an octave, a bell on top and a shimmer of air.
   */
  ringGate(): void {
    this.tone('sine', 660, 1320, 0.3, 0.3);
    this.tone('triangle', 990, 1980, 0.28, 0.18, 0.03);
    this.tone('sine', 2640, 2640, 0.7, 0.12, 0.09);
    this.tone('sine', 3960, 3960, 0.45, 0.06, 0.11);
    this.burst(0.5, 3000, 11000, 'bandpass', 0.18, 1.5);
  }

  /** The end of the run: an explosion, then tyres and wreckage sliding to a stop. */
  wipeout(): void {
    this.burst(0.08, 9000, 1500, 'highpass', 1.0);
    this.burst(1.8, 5000, 60, 'lowpass', 1.0);
    this.tone('sine', 120, 22, 1.4, 1.0);
    this.tone('sawtooth', 340, 26, 1.3, 0.55);
    this.clatter(14, 1.2, 0.14);
    // A second, duller thump as the wreck comes down, and a long scrape.
    this.later(0.35, () => {
      this.burst(0.5, 1800, 90, 'lowpass', 0.8);
      this.tone('sine', 80, 26, 0.6, 0.8);
    });
    this.later(0.5, () => this.burst(1.4, 2600, 900, 'bandpass', 0.35, 4));
  }

  /**
   * Thunder after a lightning flash, far off behind the range: a soft crack (only when it is near
   * enough to be loud), then a low roll that swells and rumbles away over a few seconds.
   * @param level 0 to 1: louder and sharper the nearer the strike
   */
  thunder(level: number): void {
    const l = Math.max(0, Math.min(1, level));
    if (l <= 0) return;
    if (l > 0.55) this.burst(0.35, 2400, 500, 'bandpass', 0.18 * l, 0.7);
    // The roll: overlapping swells of low noise, each a little later, lower and softer.
    const swells = [0, 0.22, 0.6, 1.1, 1.8];
    swells.forEach((at, i) => {
      const length = 1.4 + i * 0.5;
      this.burst(length, 260 - i * 30, 45, 'lowpass', (0.55 - i * 0.08) * l, 0.9, at);
    });
    this.tone('sine', 58, 30, 2.6, 0.35 * l, 0.05);
  }

  /**
   * Score change. Up a number: a deep engine winds up and holds, lumpy with its
   * firing pulses, the filter opening as the revs rise (Ed, 2026-12-06: "deeper, like an engine").
   * Down a number: the brakes. A tyre-and-pad squeal over a scrub of rubber, with the
   * engine dropping away underneath ("more like brakes screeching").
   * Bigger numbers growl a little lower.
   */
  transform(up: boolean, score: number, hyper = false): void {
    if (hyper) {
      const style = WARP_STYLES[warpStyle.index]?.key ?? 'charge';
      if (style === 'chip') this.warpChip(up, score);
      else if (style === 'crush') this.warpCrush(up, score);
      else if (style === 'data') this.warpData(up, score);
      else if (style === 'fm') this.warpFm(up, score);
      else this.warp(up, score);
    }
    else if (up) this.revUp(score);
    else this.brakes(score);
  }

  /**
   * Score change in hyperspace (Ed, 2026-12-09: "make the accelerate and decelerate sounds more hyperspace-y, at the
   * moment they sound like tires"): no engine and no tyres. Up a number, a charge: two detuned voices gliding up an
   * octave and a fifth with a fast shimmer on them, through a resonant filter opening, over a rush of air rising, ending
   * on a soft high glint. Down a number, a power-down: the same voices gliding down, the filter closing and the rush
   * falling. Bigger numbers sit a little lower.
   */
  private warp(up: boolean, score: number, length = 0.42): void {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const base = 150 + 90 / (1 + Math.log2(Math.max(2, score)) * 0.06);
    const lo = base, hi = base * 3;
    const [f0, f1] = up ? [lo, hi] : [hi, lo * 0.8];
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 9;
    filter.frequency.setValueAtTime(up ? 500 : 5200, t);
    filter.frequency.exponentialRampToValueAtTime(up ? 5200 : 380, t + length);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.3, t + 0.04);
    gain.gain.setValueAtTime(0.3, t + length * 0.7);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length + 0.12);
    // the shimmer: a fast vibrato, quickening as it goes
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(up ? 9 : 22, t);
    lfo.frequency.exponentialRampToValueAtTime(up ? 22 : 7, t + length);
    const depth = ctx.createGain();
    depth.gain.value = 14;
    lfo.connect(depth);
    for (const [type, detune, level] of [['sawtooth', -9, 0.45], ['triangle', 9, 0.7], ['sine', 1200, 0.25]] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.detune.value = detune;
      depth.connect(osc.detune);
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f1, t + length);
      const mix = ctx.createGain();
      mix.gain.value = level;
      osc.connect(mix);
      mix.connect(filter);
      osc.start(t);
      osc.stop(t + length + 0.15);
    }
    lfo.start(t);
    lfo.stop(t + length + 0.15);
    filter.connect(gain);
    gain.connect(this.out);
    // the rush of air, rising or falling with it
    this.burst(length, up ? 900 : 6000, up ? 6000 : 700, 'bandpass', 0.14, 1.6);
    // and at the top of a charge, a soft high glint
    if (up) this.tone('sine', hi * 4, hi * 4, 0.25, 0.05, length * 0.85);
  }

  /** a note `semis` semitones above `base` */
  private static semi(base: number, semis: number): number {
    return base * Math.pow(2, semis / 12);
  }

  /** a voice whose pitch steps through `freqs`, one every `step` seconds, through `node` (or straight out) */
  private steps(type: OscillatorType, freqs: number[], step: number, level: number, node?: AudioNode, delay = 0): void {
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    freqs.forEach((f, i) => osc.frequency.setValueAtTime(f, t + i * step));
    const gain = ctx.createGain();
    const end = t + freqs.length * step;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(level, t + 0.008);
    gain.gain.setValueAtTime(level, end - 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, end + 0.06);
    osc.connect(gain);
    gain.connect(node ?? this.out);
    osc.start(t);
    osc.stop(end + 0.08);
  }

  /** Alternative 1, chiptune: a square-wave arpeggio running up (or down) two octaves, eight-bit style. */
  private warpChip(up: boolean, score: number): void {
    const base = 220 + 60 / (1 + Math.log2(Math.max(2, score)) * 0.06);
    const scale = [0, 4, 7, 12, 16, 19, 24, 28];
    const notes = (up ? scale : [...scale].reverse()).map((n) => Sfx.semi(base, n));
    this.steps('square', notes, 0.045, 0.16);
    // an octave below, quieter, for body
    this.steps('triangle', notes.map((f) => f / 2), 0.045, 0.2);
  }

  /** Alternative 2, bitcrushed: the charge's glide, crushed to a few levels of loudness, gritty and digital. */
  private warpCrush(up: boolean, score: number, length = 0.4): void {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const base = 120 + 60 / (1 + Math.log2(Math.max(2, score)) * 0.06);
    const crush = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    const levels = 6;
    for (let i = 0; i < 1024; i++) curve[i] = Math.round(((i / 1023) * 2 - 1) * levels) / levels;
    crush.curve = curve;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.22, t + 0.02);
    gain.gain.setValueAtTime(0.22, t + length * 0.7);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length + 0.08);
    const [f0, f1] = up ? [base, base * 4] : [base * 4, base * 0.8];
    for (const [type, detune] of [['square', 0], ['sawtooth', 15]] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.detune.value = detune;
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f1, t + length);
      osc.connect(crush);
      osc.start(t);
      osc.stop(t + length + 0.1);
    }
    crush.connect(gain);
    gain.connect(this.out);
  }

  /**
   * Alternative 3, data burst: two or three short, high square blips at scattered pitches, climbing (or falling), like a
   * computer answering (Ed, 2026-12-09: "databurst, but shorter (2-3 notes) and higher pitched"; it was fourteen blips
   * over two octaves from about 360 Hz).
   */
  private warpData(up: boolean, score: number): void {
    const base = 1100 + 300 / (1 + Math.log2(Math.max(2, score)) * 0.06);
    const n = this.rand() < 0.5 ? 2 : 3;
    const freqs: number[] = [];
    for (let i = 0; i < n; i++) {
      const u = up ? i / (n - 1) : 1 - i / (n - 1);
      // an octave of climb, each blip a step or two off the line
      freqs.push(Sfx.semi(base, Math.round(u * 12 + (this.rand() * 4 - 2))));
    }
    freqs.forEach((f, i) => this.tone('square', f, f, 0.03, 0.4, i * 0.045));
    this.burst(0.06 + n * 0.045, up ? 4000 : 9000, up ? 9000 : 4000, 'highpass', 0.04, 0.7);
  }

  /** Alternative 4, FM zap: a frequency-modulated sweep, the modulation growing (or dying) with it, a laser-like digital zap. */
  private warpFm(up: boolean, score: number, length = 0.38): void {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const base = 180 + 60 / (1 + Math.log2(Math.max(2, score)) * 0.06);
    const [f0, f1] = up ? [base, base * 4] : [base * 4, base * 0.7];
    const car = ctx.createOscillator();
    car.type = 'sine';
    car.frequency.setValueAtTime(f0, t);
    car.frequency.exponentialRampToValueAtTime(f1, t + length);
    const mod = ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.setValueAtTime(f0 * 1.5, t);
    mod.frequency.exponentialRampToValueAtTime(f1 * 1.5, t + length);
    const index = ctx.createGain();
    index.gain.setValueAtTime(up ? f0 * 0.5 : f0 * 6, t);
    index.gain.exponentialRampToValueAtTime(up ? f1 * 3 : f1 * 0.3, t + length);
    mod.connect(index);
    index.connect(car.frequency);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.22, t + 0.015);
    gain.gain.setValueAtTime(0.22, t + length * 0.7);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length + 0.08);
    car.connect(gain);
    gain.connect(this.out);
    for (const o of [car, mod]) { o.start(t); o.stop(t + length + 0.1); }
  }

  private revUp(score: number, length = 0.45): void {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    // A deep fundamental, 34 to 46 Hz, a little lower for bigger numbers.
    const base = 34 + 12 / (1 + Math.log2(Math.max(2, score)) * 0.3);
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) curve[i] = Math.tanh(((i / 255) * 2 - 1) * 2.6);
    shaper.curve = curve;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 3.5;
    filter.frequency.setValueAtTime(220, t);
    filter.frequency.exponentialRampToValueAtTime(1300, t + length * 0.6);
    filter.frequency.exponentialRampToValueAtTime(950, t + length);
    // The firing pulses: the level throbs at the engine's own rate, which climbs with the revs.
    const pulse = ctx.createGain();
    pulse.gain.value = 0.62;
    const lfo = ctx.createOscillator();
    lfo.type = 'triangle';
    const depth = ctx.createGain();
    depth.gain.value = 0.38;
    lfo.connect(depth);
    depth.connect(pulse.gain);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.42, t + 0.03);
    gain.gain.setValueAtTime(0.42, t + length * 0.65);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    const rev = (p: AudioParam, mult: number) => {
      p.setValueAtTime(base * mult, t);
      p.exponentialRampToValueAtTime(base * mult * 2.3, t + length * 0.6);
      p.exponentialRampToValueAtTime(base * mult * 2.0, t + length);
    };
    rev(lfo.frequency, 0.5);
    // A saw on the fundamental, a square an octave below for weight, a quiet detuned saw an octave up for grit.
    for (const [type, mult, detune, level] of [['sawtooth', 1, 0, 0.6], ['square', 0.5, 0, 0.55], ['sawtooth', 2, 11, 0.1]] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.detune.value = detune;
      rev(osc.frequency, mult);
      const mix = ctx.createGain();
      mix.gain.value = level;
      osc.connect(mix);
      mix.connect(shaper);
      osc.start(t);
      osc.stop(t + length + 0.03);
    }
    lfo.start(t);
    lfo.stop(t + length + 0.03);
    shaper.connect(filter);
    filter.connect(pulse);
    pulse.connect(gain);
    gain.connect(this.out);
    // A low intake roar under it.
    this.burst(length * 0.85, 180, 700, 'bandpass', 0.12, 1.2);
  }

  /**
   * The new 2 riding in after a wipeout (Ed, 2026-12-06): the score-up rev's engine (the same deep
   * fundamental, the square an octave down, the firing-pulse throb and the lowpass opening with the
   * revs), but long. It comes up from a distance and winds up through the approach, with one gear
   * change half way, peaks as the bike takes off over the wreck, revs freely in the air, and bogs
   * down and settles as it lands. @param approach seconds until take-off @param air seconds in the air
   */
  respawnRev(approach: number, air: number): void {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const a = Math.max(0.3, approach);
    const off = t + a;
    const down = off + Math.max(0.2, air);
    const end = down + 0.5;
    // The score-up rev's fundamental for a 2.
    const base = 34 + 12 / (1 + Math.log2(2) * 0.3);
    /** Exponential ramps through [seconds from now, value] points. */
    const curve = (p: AudioParam, points: [number, number][]) => {
      p.setValueAtTime(points[0][1], t + points[0][0]);
      for (const [at, v] of points.slice(1)) p.exponentialRampToValueAtTime(Math.max(1e-4, v), t + at);
    };
    // How far up the revs are, as a multiple of the fundamental: first gear, a shift, winding up to take-off,
    // easing a little in the air, a bog on landing.
    const revs: [number, number][] = [
      [0, 1.0], [a * 0.45, 1.9], [a * 0.53, 1.4], [a, 2.5], [a + air * 0.5, 2.3], [down - t, 2.2],
      [down - t + 0.12, 1.5], [end - t, 1.35],
    ];
    const shaper = ctx.createWaveShaper();
    const shape = new Float32Array(256);
    for (let i = 0; i < 256; i++) shape[i] = Math.tanh(((i / 255) * 2 - 1) * 2.6);
    shaper.curve = shape;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 3.5;
    curve(filter.frequency, [[0, 180], [a * 0.45, 1100], [a * 0.53, 650], [a, 1600], [down - t, 1200], [end - t, 420]]);
    const pulse = ctx.createGain();
    pulse.gain.value = 0.62;
    const lfo = ctx.createOscillator();
    lfo.type = 'triangle';
    const depth = ctx.createGain();
    depth.gain.value = 0.38;
    lfo.connect(depth);
    depth.connect(pulse.gain);
    curve(lfo.frequency, revs.map(([at, m]) => [at, base * m * 0.5]));
    // Coming closer: from far off to loudest at take-off, a little under the score-up rev's level, then fading after the landing.
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.08, t + a * 0.35);
    gain.gain.linearRampToValueAtTime(0.34, off);
    gain.gain.linearRampToValueAtTime(0.27, down);
    gain.gain.exponentialRampToValueAtTime(0.001, end);
    for (const [type, mult, detune, level] of [['sawtooth', 1, 0, 0.6], ['square', 0.5, 0, 0.55], ['sawtooth', 2, 11, 0.1]] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.detune.value = detune;
      curve(osc.frequency, revs.map(([at, m]) => [at, base * m * mult]));
      const mix = ctx.createGain();
      mix.gain.value = level;
      osc.connect(mix);
      mix.connect(shaper);
      osc.start(t);
      osc.stop(end + 0.03);
    }
    lfo.start(t);
    lfo.stop(end + 0.03);
    shaper.connect(filter);
    filter.connect(pulse);
    pulse.connect(gain);
    gain.connect(this.out);
    // The intake roar, opening up with the throttle on the approach and cut as it lands.
    const roar = ctx.createBufferSource();
    roar.buffer = this.noise;
    roar.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 1.2;
    curve(band.frequency, [[0, 160], [a, 900], [down - t, 700]]);
    const hiss = ctx.createGain();
    hiss.gain.setValueAtTime(0.0001, t);
    hiss.gain.exponentialRampToValueAtTime(0.07, off);
    hiss.gain.exponentialRampToValueAtTime(0.03, down);
    hiss.gain.exponentialRampToValueAtTime(0.001, down + 0.25);
    roar.connect(band);
    band.connect(hiss);
    hiss.connect(this.out);
    roar.start(t);
    roar.stop(down + 0.3);
  }

  private brakes(score: number, length = 0.26): void {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    // The squeal: two close high tones beating against each other, wobbling fast and unevenly,
    // and rising in pitch as the pads bite (Ed: lower, shorter, going up).
    const squeal = ctx.createGain();
    squeal.gain.setValueAtTime(0.0001, t);
    squeal.gain.linearRampToValueAtTime(0.26, t + 0.03);
    squeal.gain.setValueAtTime(0.26, t + length * 0.6);
    squeal.gain.exponentialRampToValueAtTime(0.001, t + length);
    const pitch = 1250 + (score % 7) * 30;
    const wobble = ctx.createOscillator();
    wobble.frequency.value = 23;
    const wobble2 = ctx.createOscillator();
    wobble2.frequency.value = 37;
    for (const [mult, level] of [[1, 0.7], [1.083, 0.5], [2.01, 0.12]] as const) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(pitch * mult, t);
      osc.frequency.exponentialRampToValueAtTime(pitch * mult * 1.3, t + length);
      for (const [w, d] of [[wobble, 55], [wobble2, 30]] as const) {
        const amt = ctx.createGain();
        amt.gain.value = d * mult;
        w.connect(amt);
        amt.connect(osc.frequency);
      }
      const mix = ctx.createGain();
      mix.gain.value = level;
      osc.connect(mix);
      mix.connect(squeal);
      osc.start(t);
      osc.stop(t + length + 0.03);
    }
    wobble.start(t);
    wobble2.start(t);
    wobble.stop(t + length + 0.03);
    wobble2.stop(t + length + 0.03);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 700;
    squeal.connect(hp);
    hp.connect(this.out);
    // Rubber scrubbing on the road.
    this.burst(length, 800, 1400, 'bandpass', 0.35, 2.2);
    // The engine dropping away underneath, low and quiet.
    const base = 34 + 12 / (1 + Math.log2(Math.max(2, score)) * 0.3);
    this.tone('sawtooth', base * 2.2, base * 1.1, length, 0.12);
  }

  /**
   * Steering where the bikes can't go (off the edge, into a blocked lane): a very small, short touch of the brakes, the
   * speed-down sound in miniature (Ed, 2026-12-09: "a very small and short break sound, like the speed down sound"; it
   * was a low square-wave buzz).
   */
  blocked(score = 2): void {
    this.quietly(LANE_SOUND_LEVEL, () => this.brakes(score, LANE_SOUND_LENGTH));
  }

  /**
   * A lane change: a very small, short blip of throttle, the speed-up sound in miniature (Ed, 2026-12-09: "Instead it
   * should be a very small and short throttle sound, like the speed up sound"; it was a click of filtered noise).
   */
  lane(score = 2): void {
    this.quietly(LANE_SOUND_LEVEL, () => this.revUp(score, LANE_SOUND_LENGTH));
  }

  /** Run a sound through a gain of `level` on its way out (the sound's own nodes are built inside `make`). */
  private quietly(level: number, make: () => void): void {
    const real = this.out;
    const g = this.ctx.createGain();
    g.gain.value = level;
    g.connect(real);
    (this as unknown as { out: GainNode }).out = g;
    try {
      make();
    } finally {
      (this as unknown as { out: GainNode }).out = real;
    }
  }

  /** Off a jump ramp: a rush of air rising, and two bright notes climbing a step, for "+1". */
  jump(): void {
    this.burst(0.5, 500, 3200, 'bandpass', 0.3, 1.2);
    this.tone('sine', 880, 880, 0.14, 0.16, 0.04);
    this.tone('sine', 1318, 1318, 0.22, 0.16, 0.16);
  }

  /**
   * Touching down again: a thump, heavier for a bigger jump (`weight`, look.jumpHeight: 0 the old soft
   * thump, 1 the bigger jump's, with a low body blow and the suspension's knock).
   */
  land(weight = 0): void {
    const w = Math.max(0, Math.min(1.5, weight));
    this.tone('sine', 110, 42, 0.18 + 0.1 * w, 0.4 + 0.2 * w);
    this.burst(0.12 + 0.06 * w, 1400, 200, 'lowpass', 0.3 + 0.15 * w);
    if (w > 0) {
      this.tone('sine', 62, 30, 0.3, 0.35 * w);
      this.tone('triangle', 240, 120, 0.06, 0.08 * w, 0.03);
    }
  }

  /** A lone rider's trick in the air: a rush of air past them, rising and falling over `length` seconds (no cheer). */
  whoosh(length = 0.5): void {
    const L = Math.max(0.3, length);
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(400, t);
    filter.frequency.exponentialRampToValueAtTime(2600, t + L * 0.44);
    filter.frequency.exponentialRampToValueAtTime(500, t + L);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.32, t + L * 0.4);
    gain.gain.exponentialRampToValueAtTime(0.001, t + L * 1.04);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.out);
    src.start(t, this.rand() * 0.4);
    src.stop(t + L * 1.1);
  }

  nearMiss(): void {
    this.burst(0.3, 600, 3200, 'bandpass', 0.22, 3);
  }
}
