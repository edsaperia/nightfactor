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
/** takes of a market stall smashed, and how long the market's air is (one take, played in a loop) */
export const MARKET_TAKES = 3;
export const MARKET_AIR_SECONDS = 8;
/** The mechs' footfalls rendered (Sfx.footfallNow), by size, and how many takes of each; each played up to FOOTFALL_PITCH cents higher or lower. */
export const FOOTFALL_SIZES: readonly number[] = [0.25, 0.45, 0.75, 1];
export const FOOTFALL_TAKES = 3;
export const FOOTFALL_PITCH = 80;
/** The footfall size rendered nearest `size`. */
export function footSizeIndex(size: number): number {
  let best = 0;
  FOOTFALL_SIZES.forEach((f, i) => {
    if (Math.abs(f - size) < Math.abs(FOOTFALL_SIZES[best] - size)) best = i;
  });
  return best;
}
/**
 * The fights' sounds (Ed, 2026-12-13: "This will all needs sounds"; Duels.onEvent): the heavy ones rendered ahead, at two
 * sizes (a tank's or small mech's, a giant's), FIGHT_TAKES of each, played up to FIGHT_PITCH cents higher or lower.
 */
export const FIGHT_HEAVY: readonly FightSound[] = ['shell', 'shellHit', 'rocket', 'rocketHit', 'jolt', 'laser', 'blow'];
export const FIGHT_SIZES: readonly number[] = [0.25, 0.85];
export const FIGHT_TAKES = 2;
export const FIGHT_PITCH = 120;
/** at most this many fight sounds at once (the quietest dropped for a louder one), so a busy fight never piles up */
export const FIGHT_VOICES = 6;
/** every step of a fight a sound follows (render/duels.ts FightEvent) */
export type FightSound = 'aim' | 'shell' | 'shellHit' | 'laser' | 'laserHit' | 'burst' | 'bolt' | 'boltHit' | 'rocket' | 'rocketHit' | 'jolt' | 'blow' | 'block';
/** each fight sound's level close by, and how long it rings (s, at the biggest size), for the voicing */
const FIGHT_LEVEL: Record<FightSound, [number, number]> = {
  // (the light ones' oscillators are quiet against the heavy ones' booms: set here so a near laser peaks about half as
  // high as a near tank's shell, measured with the music muted)
  aim: [0.5, 0.6], shell: [1, 3.8], shellHit: [0.75, 3.8], laser: [1.5, 0.25], laserHit: [1.2, 0.45], burst: [0.6, 0.15],
  bolt: [1.4, 0.12], boltHit: [1, 0.25], rocket: [0.5, 0.6], rocketHit: [0.9, 3.8], jolt: [0.45, 0.8], blow: [0.75, 0.6], block: [0.5, 0.45],
};
/**
 * The fights' weight (Ed, 2026-12-14: "Fights need to be much more pronounced; brighter flash and recoil, heavier impact,
 * deeper and more intense sound"; question 644, the full plan): three styles to hear side by side in the fight lab
 * (fights.html); FIGHT_STYLE the one the game plays (a pick is this one line). ?fights=0 plays the style before.
 */
export const FIGHT_STYLES = ['As before (#447)', 'Heavy', 'Heaviest', 'Very big', 'Weapons of war'] as const;
/** Ed, 2026-12-15: "they still feel weedy"; question 658: "lets make them very big and dial it back if necessary" */
/**
 * then (2026-12-15, after listening): "they were not very big! I want to hear cannons go "boom" and lasers go "bvvvvvvt"
 * instead of "pew pew""; question 660, a full redesign: *Weapons of war* (warNow), the game's
 */
export const FIGHT_STYLE = 4;
/** each style's loudness against the one before, its weight layer's strength, and how late a far fight may be heard (s) */
export const FIGHT_STYLE_LOUD = [1, 1.5, 1.9, 2, 1];
/** (very big at ?fights=0.5 comes to about heavy's loudness and weight: Ed's way to dial it back) */
const FIGHT_STYLE_WEIGHT = [0, 1, 1.6, 2, 1];
/** Ed: "the sound can't delay that much" (they are on screen briefly): the speed of sound's delay capped here, not 0.8 s */
export const FIGHT_LAG_CAP = [0.8, 0.15, 0.15, 0.15, 0.15];
/** the fights' sounds all a little under the rest (they are the background: never over the music or the whisper) */
const FIGHT_BUS = 0.8;
/** the most the music dips under a fight (dB), whatever the style and strength */
export const FIGHT_DUCK_MAX = 8;

/**
 * Everything else going quiet under a big near hit (weapons of war; Ed, question 660: the contrast is what makes it huge):
 * how far the world (the music, the engines, the wind; not the fights, not the voice) drops (dB) and how dull it goes
 * (its low-pass, Hz), recovering over about 1.5 s; and a faint ear-ring on a very near one (its level, 0 for none). A
 * shell, its hit or a rocket's blast within 120 m; a laser's beam or a blow within 50 m, less.
 */
export function fightShock(kind: FightSound, distance: number, style: number = FIGHT_STYLE, strength = 1): { db: number; cutoff: number; ring: number } {
  const none = { db: 0, cutoff: 20000, ring: 0 };
  if (style !== 4 || strength <= 0) return none;
  const big = kind === 'shell' || kind === 'shellHit' || kind === 'rocketHit';
  const mid = kind === 'laser' || kind === 'blow';
  const reach = big ? 120 : mid ? 50 : 0;
  const d = Math.max(0, distance);
  if (!reach || d >= reach) return none;
  const near = (1 - d / reach) * Math.min(1.5, strength);
  return {
    db: Math.min(FIGHT_SHOCK_MAX, (big ? 14 : 6) * near),
    cutoff: Math.max(300, 20000 * Math.pow(0.02, near * (big ? 1 : 0.5))),
    ring: big && d < 40 ? 0.02 * (1 - d / 40) * Math.min(1.5, strength) : 0,
  };
}
/** the most the world drops under a fight (dB), whatever the strength */
export const FIGHT_SHOCK_MAX = 16;

/**
 * Drop and dull the world for a shock (fightShock) at `t`, recovering over about 1.5 s: `gain` and `filter` the world's
 * own (in the game GameAudio's, in the fight lab its own).
 */
export function applyFightShock(gain: GainNode, filter: BiquadFilterNode, shock: { db: number; cutoff: number }, t: number): void {
  if (shock.db <= 0.1) return;
  const low = Math.pow(10, -shock.db / 20);
  for (const [param, to, rest] of [[gain.gain, low, 1], [filter.frequency, shock.cutoff, 20000]] as [AudioParam, number, number][]) {
    param.cancelScheduledValues(t);
    param.setValueAtTime(param.value, t);
    param.linearRampToValueAtTime(Math.min(param.value, to), t + 0.01);
    param.setTargetAtTime(rest, t + 0.12, 0.45);
  }
}

/** How late a fight's sound is heard (s): the speed of sound, capped by the style (Ed: "the sound can't delay that much"). */
export function fightLag(distance: number, style: number = FIGHT_STYLE): number {
  return Math.min(FIGHT_LAG_CAP[Math.max(0, Math.min(FIGHT_LAG_CAP.length - 1, style))], Math.max(0, distance) / 343);
}

/**
 * How far the music dips under a big near hit (dB, 0 for none): a shell, its hit or a rocket's blast within 90 m, in a
 * heavier style; up to 4 dB (5 in the heaviest), less the further off, for a quarter of a second.
 */
export function fightDuck(kind: FightSound, distance: number, style: number = FIGHT_STYLE, strength = 1): number {
  // (very big: up to 7 dB within 150 m, never over FIGHT_DUCK_MAX, so the soundtrack is dipped, not swamped)
  const [most, reach] = [[0, 0], [4, 90], [5, 90], [7, 150], [0, 0]][Math.max(0, Math.min(4, style))];
  // (weapons of war dip the whole world instead: fightShock)
  if (style === 4) return 0;
  if (!style || !(kind === 'shell' || kind === 'shellHit' || kind === 'rocketHit') || distance >= reach) return 0;
  return Math.min(FIGHT_DUCK_MAX, most * (1 - Math.max(0, distance) / reach) * Math.min(1.5, Math.max(0, strength)));
}

/** The fight sound size rendered nearest `size`. */
export function fightSizeIndex(size: number): number {
  return size < 0.55 ? 0 : 1;
}
/**
 * The bikes lost at a split (hyperspace) or a fork (the city) (Ed, 2026-12-14, question 639: "Both, each its own"):
 * three takes of each to pick from in the loss lab (losses.html); the one played in the game. Ed's picks, 2026-12-14:
 * "Split: low shimmer. Fork: distant". The other takes stay in the lab.
 */
export const SPLIT_TAKES = ['Glass tear', 'Prism', 'Low shimmer'] as const;
export const FORK_TAKES = ['Doppler fade', 'Rev and away', 'Distant'] as const;
export const SPLIT_TAKE = 2;
export const FORK_TAKE = 2;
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

/** The rendered takes: `smash:<size index>`, `wall:<parts>`, `pole:<crash>`, `foot:<size index>` and `fight:<sound>:<size index>`. */
const takes = new Map<string, AudioBuffer[]>();
let preparing: Promise<void> | null = null;
/** the takes played at least once (for the hitch log's note of a take's first play) */
const played = new WeakSet<AudioBuffer>();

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

/** One take to render ahead: its key, its length (s), what it plays, and its channels (2 for the pole crashes). */
type TakeJob = { key: string; seconds: number; play: (s: Sfx) => void; channels?: number };

/** Every take rendered ahead, in the order their dice are drawn (each job's seed is its place here) and kept. */
function takeJobs(): TakeJob[] {
  const jobs: TakeJob[] = [];
  // Every size once before any second take (so in the chain, ?soundchain, all of them were covered soonest).
  for (let i = 0; i < SMASH_SIZES; i++) {
    const size = 0.6 + 0.17 * i;
    jobs.push({ key: `smash:${i}`, seconds: 1 + 0.2 * size, play: (s) => s.smashNow(size) });
  }
  // The mechs' footfalls (Ed, 2026-12-13), every size once, before the second takes.
  const foot = (i: number) => ({ key: `foot:${i}`, seconds: 1.2 + 1.4 * FOOTFALL_SIZES[i], play: (s: Sfx) => s.footfallNow(FOOTFALL_SIZES[i]) });
  FOOTFALL_SIZES.forEach((_, i) => jobs.push(foot(i)));
  // A market's stalls going over, and its air (Ed, 2026-12-10, question 597), each once, before the second takes.
  jobs.push({ key: 'market', seconds: 1, play: (s) => s.marketSmashNow() });
  jobs.push({ key: 'market-air', seconds: MARKET_AIR_SECONDS, play: (s) => s.marketAirNow(MARKET_AIR_SECONDS) });
  for (let i = 0; i < SMASH_SIZES; i++) {
    const size = 0.6 + 0.17 * i;
    jobs.push({ key: `smash:${i}`, seconds: 1 + 0.2 * size, play: (s) => s.smashNow(size) });
  }
  for (let take = 1; take < MARKET_TAKES; take++) jobs.push({ key: 'market', seconds: 1, play: (s) => s.marketSmashNow() });
  for (let take = 1; take < FOOTFALL_TAKES; take++) FOOTFALL_SIZES.forEach((_, i) => jobs.push(foot(i)));
  // The fights' heavy sounds (Ed, 2026-12-13), every one once before the second takes.
  for (let take = 0; take < FIGHT_TAKES; take++) {
    for (const kind of FIGHT_HEAVY) FIGHT_SIZES.forEach((size, i) => jobs.push({ key: `fight:${kind}:${i}`, seconds: Math.max(1, 0.4 + FIGHT_LEVEL[kind][1] * (0.6 + 0.5 * size)), play: (s) => s.fightNow(kind, size, 'tank') }));
  }
  for (let parts = 1; parts <= WALL_PARTS; parts++) jobs.push({ key: `wall:${parts}`, seconds: 1.6, play: (s) => s.wallDownNow(parts) });
  // The pole crashes, in stereo (their shards are spread left and right).
  for (let take = 0; take < POLE_TAKES; take++) {
    for (const crash of POLE_CRASHES) jobs.push({ key: `pole:${crash}`, seconds: POLE_CRASH_SECONDS[crash], play: (s) => s.poleCrashNow(crash), channels: 2 });
  }
  return jobs;
}

/** A take's dice: the job's place in takeJobs, as the chain always drew them. */
const takeDice = (index: number) => dice((index + 1) * 7919);

/**
 * The takes rendered in batches (the laptop's REPORT 13, issue #494; question 697): at most this many channels in one
 * OfflineAudioContext, each take on channels of its own (the Web Audio floor for an OfflineAudioContext's channels and
 * a ChannelMergerNode's inputs is 32).
 */
export const BATCH_CHANNELS = 32;
/** a batch's takes are of like length: a take more than this many times the batch's shortest starts another */
const BATCH_STRETCH = 1.6;
/** at most this many batches rendering at once (each holds its whole render beside the takes cut from it) */
export const BATCH_RENDERS = 2;
/** the graph building handed back to the page after this long (ms), so no frame carries much more of it */
const BUILD_SLICE_MS = 8;

/**
 * Which jobs go in which batch: shortest first, a batch closed at BATCH_CHANNELS channels or at a take more than
 * BATCH_STRETCH times its shortest (so a batch's longest take sets its length without much silence rendered after the
 * others; the market's 8 s air goes alone). Each batch lists its jobs and the channel each starts on.
 */
export function takeBatches(jobs: readonly { seconds: number; channels?: number }[]): { job: number; channel: number }[][] {
  const order = jobs.map((_, i) => i).sort((a, b) => jobs[a].seconds - jobs[b].seconds || a - b);
  const batches: { job: number; channel: number }[][] = [];
  let batch: { job: number; channel: number }[] = [];
  let used = 0;
  let shortest = 0;
  for (const i of order) {
    const ch = jobs[i].channels ?? 1;
    if (batch.length && (used + ch > BATCH_CHANNELS || jobs[i].seconds > shortest * BATCH_STRETCH)) {
      batches.push(batch);
      batch = [];
      used = 0;
    }
    if (!batch.length) shortest = jobs[i].seconds;
    batch.push({ job: i, channel: used });
    used += ch;
  }
  if (batch.length) batches.push(batch);
  return batches;
}

/**
 * How the takes are rendered (prepareSfxTakes):
 * - `batches`: a handful of OfflineAudioContexts, a channel (two for a pole crash) for each take (renderBatches);
 * - `parallel`: an OfflineAudioContext for each take as before, but up to PARALLEL_RENDERS rendering at once, not one at a
 *   time: what Firefox gets (renderParallel says why);
 * - `chain`: the way before (`?soundchain`), one take at a time, each on its own context, a pause between.
 * `auto` is `parallel` in Firefox and in WebKit (Safari, and every browser on an iPhone), `batches` elsewhere.
 */
export type TakeWay = 'auto' | 'batches' | 'parallel' | 'chain';

/** Firefox's engine (Gecko), by its user agent: "Gecko/2010..." (Chrome and Safari say "like Gecko") */
export function geckoAudio(userAgent: string): boolean {
  return /\bGecko\/\d/.test(userAgent) && !/like Gecko/.test(userAgent);
}

/**
 * WebKit's engine (Safari, and every browser on an iPhone or iPad, whatever it calls itself), by its user agent:
 * "AppleWebKit/" without Chrome's "Chrome/" (Android's Chrome and desktop Chrome and Edge say both).
 * Since #534 the batches froze Ed's iPhone for 640 to 806 ms in play and at the pause, after the takes were all in; with
 * the takes on contexts of their own (`?soundchain`) it did not (Ed, 2026-12-19, question 700; docs/PERFORMANCE.md).
 */
export function appleAudio(userAgent: string): boolean {
  return /AppleWebKit\//.test(userAgent) && !/(Chrome|Chromium)\//.test(userAgent);
}

/** The way `auto` means in this browser: parallel in Firefox and WebKit, batches elsewhere (Chrome). */
export function autoWay(userAgent: string): Exclude<TakeWay, 'auto'> {
  return geckoAudio(userAgent) || appleAudio(userAgent) ? 'parallel' : 'batches';
}

/**
 * Render the effects' takes into buffers. Safe to call more than once.
 *
 * Before (`chain`, `?soundchain`) the 87 takes were rendered one at a time, each on its own OfflineAudioContext, 30 ms
 * apart: every take needed the main thread twice (its render's promise, then the pause), so a main thread held for
 * seconds by the shader links held the whole chain (the laptop's REPORT 13, issue #494: 20 s in Firefox and 12 s in
 * Chrome during the load, against 5.5 and 4.5 s alone; question 697). Now a handful of renders in batches, or in Firefox
 * every take's render at once; either way the graphs are built in slices of about BUILD_SLICE_MS, handing back to the page
 * between, and a stalled main thread costs a hop or two, not 174. The samples are the same as the chain's
 * (scripts/sound-batches.cjs compares them).
 * @param pause the chain's wait between takes (ms)
 */
export function prepareSfxTakes(way: TakeWay = 'auto', pause = 30): Promise<void> {
  if (preparing) return preparing;
  const Offline = (globalThis as { OfflineAudioContext?: typeof OfflineAudioContext }).OfflineAudioContext;
  if (!Offline) return Promise.resolve();
  const jobs = takeJobs();
  if (way === 'auto') way = autoWay(typeof navigator !== 'undefined' ? (navigator.userAgent ?? '') : '');
  lastWay = way;
  const run = async (): Promise<void> => {
    const rendered = way === 'chain' ? await renderChain(Offline, jobs, pause) : way === 'parallel' ? await renderParallel(Offline, jobs) : await renderBatches(Offline, jobs);
    rendered.forEach((buffer, i) => {
      if (!buffer) return;
      const list = takes.get(jobs[i].key) ?? [];
      list.push(buffer);
      takes.set(jobs[i].key, list);
    });
    for (const crash of POLE_CRASHES) levelTakes(takes.get(`pole:${crash}`));
    FOOTFALL_SIZES.forEach((_, i) => levelTakes(takes.get(`foot:${i}`)));
    for (const kind of FIGHT_HEAVY) FIGHT_SIZES.forEach((_, i) => levelTakes(takes.get(`fight:${kind}:${i}`)));
  };
  preparing = run().then(() => perfNote(`sound takes in (${way})`));
  return preparing;
}

/** the way the takes were last rendered (for the debug report and the sound comparison) */
let lastWay: TakeWay | '' = '';
export function takeWay(): TakeWay | '' {
  return lastWay;
}

/** in Firefox, at most this many takes' OfflineAudioContexts rendering at once (each has a thread of its own there) */
export const PARALLEL_RENDERS = 8;

/**
 * Each take on an OfflineAudioContext of its own, as in the chain, but up to PARALLEL_RENDERS rendering at once and no
 * pause: a stalled main thread holds one round of renders, not every take. For Firefox: there a take's samples depend on
 * the other takes on its context (batched, up to 28 dB under a laser's peak apart from the chain's; Chrome's batches match:
 * scripts/sound-batches.cjs). Only takes with triangle oscillators changed a smash sharing its context, which fits
 * Gecko's band-limited tables, one per oscillator shape per context, rebuilt when a lower note is asked of them.
 */
async function renderParallel(Offline: typeof OfflineAudioContext, jobs: TakeJob[]): Promise<(AudioBuffer | null)[]> {
  const out: (AudioBuffer | null)[] = jobs.map(() => null);
  const going = new Set<Promise<void>>();
  let slice = now();
  let noise: AudioBuffer | undefined;
  for (let i = 0; i < jobs.length; i++) {
    if (going.size >= PARALLEL_RENDERS) await Promise.race(going);
    if (now() - slice > BUILD_SLICE_MS) {
      await yieldNow();
      slice = now();
    }
    const job = jobs[i];
    try {
      const off = new Offline(job.channels ?? 1, Math.ceil(TAKE_RATE * job.seconds), TAKE_RATE);
      const s = takeSfx(off, off.destination, noise, i);
      noise ??= s.noiseBuffer;
      job.play(s);
      const p: Promise<void> = off.startRendering().then(
        (buffer) => {
          out[i] = buffer;
        },
        () => {
          // Rendering refused: that sound stays synthesised on the spot.
        },
      ).finally(() => going.delete(p));
      going.add(p);
    } catch {
      // as above
    }
  }
  await Promise.all(going);
  return out;
}

const now = () => (globalThis.performance ? performance.now() : Date.now());
const yieldNow = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** an Sfx for a take: unity gain (a take is played through the live Sfx's own output, which has the 0.7) */
function takeSfx(ctx: BaseAudioContext, into: AudioNode, noise: AudioBuffer | undefined, index: number): Sfx {
  const s = new Sfx(ctx, into, noise, takeDice(index));
  s.out.gain.value = 1;
  return s;
}

/** The way before (`?soundchain`): each take on its own OfflineAudioContext, one at a time, `pause` ms between. */
async function renderChain(Offline: typeof OfflineAudioContext, jobs: TakeJob[], pause: number): Promise<(AudioBuffer | null)[]> {
  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  const out: (AudioBuffer | null)[] = jobs.map(() => null);
  let noise: AudioBuffer | undefined;
  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    try {
      const off = new Offline(job.channels ?? 1, Math.ceil(TAKE_RATE * job.seconds), TAKE_RATE);
      const s = takeSfx(off, off.destination, noise, i);
      noise ??= s.noiseBuffer;
      job.play(s);
      out[i] = await off.startRendering();
    } catch {
      // Rendering refused: that sound stays synthesised on the spot.
    }
    await wait(pause);
  }
  return out;
}

/** The takes in batches (prepareSfxTakes); a batch the browser refuses is rendered take by take instead. */
async function renderBatches(Offline: typeof OfflineAudioContext, jobs: TakeJob[]): Promise<(AudioBuffer | null)[]> {
  const out: (AudioBuffer | null)[] = jobs.map(() => null);
  const batches = takeBatches(jobs);
  const where = new Map<number, number>();
  batches.forEach((b, n) => b.forEach(({ job }) => where.set(job, n)));
  const frames = (i: number) => Math.ceil(TAKE_RATE * jobs[i].seconds);
  type Batch = { off: OfflineAudioContext; merger: ChannelMergerNode; left: number } | null;
  const made: Batch[] = batches.map(() => null);
  const failed: number[] = [];
  let slice = now();
  let noise: AudioBuffer | undefined;
  // (at most BATCH_RENDERS at once, each batch's context let go once it is cut up, so no more than that many whole
  // batches are held beside the takes: all six at once put about 40 MB more on the heap's peak in the load)
  const queued: number[] = [];
  let scratch: Float32Array<ArrayBuffer> | null = null;
  let rendering = 0;
  let allQueued: () => void = () => {};
  const allDone = new Promise<void>((resolve) => (allQueued = resolve));
  let toRender = batches.length;
  const settle = () => {
    rendering--;
    if (--toRender === 0) allQueued();
    pump();
  };
  const pump = (): void => {
    while (rendering < BATCH_RENDERS && queued.length) {
      const n = queued.shift()!;
      const b = made[n]!;
      made[n] = null;
      rendering++;
      b.off.startRendering().then(
        (all) => {
          try {
            // (through one scratch array, not getChannelData: Chrome counts a buffer's samples on the JavaScript heap
            // once a script has asked for its channel data, so the takes would count twice what the chain's do)
            const longest = Math.max(...batches[n].map(({ job }) => frames(job)));
            if (!scratch || scratch.length < longest) scratch = new Float32Array(longest);
            for (const { job, channel } of batches[n]) {
              const ch = jobs[job].channels ?? 1;
              const len = frames(job);
              const take = b.off.createBuffer(ch, len, TAKE_RATE);
              const part = scratch.subarray(0, len);
              for (let c = 0; c < ch; c++) {
                if (take.copyToChannel && all.copyFromChannel) {
                  all.copyFromChannel(part, channel + c);
                  take.copyToChannel(part, c);
                } else take.getChannelData(c).set(all.getChannelData(channel + c).subarray(0, len));
              }
              out[job] = take;
            }
          } catch {
            failed.push(n);
          }
          settle();
        },
        () => {
          failed.push(n);
          settle();
        },
      );
    }
  };
  // (built in the jobs' own order, so the first take makes the noise from its own dice, as in the chain)
  for (let i = 0; i < jobs.length; i++) {
    if (now() - slice > BUILD_SLICE_MS) {
      await yieldNow();
      slice = now();
    }
    const n = where.get(i)!;
    if (failed.includes(n)) continue;
    try {
      let b = made[n];
      if (!b) {
        const batch = batches[n];
        const channels = batch.reduce((c, { job }) => c + (jobs[job].channels ?? 1), 0);
        const length = Math.max(...batch.map(({ job }) => frames(job)));
        const off = new Offline(channels, length, TAKE_RATE);
        const merger = off.createChannelMerger(channels);
        merger.connect(off.destination);
        b = made[n] = { off, merger, left: batch.length };
      }
      const job = jobs[i];
      const ch = job.channels ?? 1;
      const channel = batches[n].find((e) => e.job === i)!.channel;
      // (the take's own destination, as its own context's would be: `ch` channels, mixed as speakers)
      const tap = b.off.createGain();
      tap.channelCount = ch;
      tap.channelCountMode = 'explicit';
      tap.channelInterpretation = 'speakers';
      if (ch === 1) tap.connect(b.merger, 0, channel);
      else {
        const split = b.off.createChannelSplitter(ch);
        tap.connect(split);
        for (let c = 0; c < ch; c++) split.connect(b.merger, c, channel + c);
      }
      const s = takeSfx(b.off, tap, noise, i);
      noise ??= s.noiseBuffer;
      job.play(s);
      if (--b.left === 0) {
        queued.push(n);
        pump();
      }
    } catch {
      if (!failed.includes(n)) {
        failed.push(n);
        made[n] = null;
        if (--toRender === 0) allQueued();
      }
    }
  }
  if (toRender > 0) await allDone;
  // A batch refused (an older browser's limit on channels, say): its takes one at a time, as before.
  for (const n of failed) {
    for (const { job } of batches[n]) {
      if (out[job]) continue;
      try {
        const off = new Offline(jobs[job].channels ?? 1, frames(job), TAKE_RATE);
        const s = takeSfx(off, off.destination, noise, job);
        noise ??= s.noiseBuffer;
        jobs[job].play(s);
        out[job] = await off.startRendering();
      } catch {
        // Rendering refused: that sound stays synthesised on the spot.
      }
    }
  }
  return out;
}

/** The rendered takes of `key` (for the sound comparison, scripts/sound-batches.cjs). */
export function takesOf(key: string): readonly AudioBuffer[] {
  return takes.get(key) ?? [];
}

/** Every key rendered ahead, each once, in the order they are rendered (for the sound comparison). */
export function takeKeys(): string[] {
  return [...new Set(takeJobs().map((j) => j.key))];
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

/**
 * How far each smash's take is pitched at random, cents either way (the sound lab's proposal E, 2026-12-19: two takes a
 * size played in turn come round as ABAB; the poles have 200, the footfalls 80). 0, the game as Ed chose it, until he picks.
 */
export const SFX_VARIATION = { smashCents: 0 };

/** the lane change's throttle blip and the blocked steer's touch of brake: how long (s) and how loud, against the full speed-up and speed-down sounds (Ed, 2026-12-09) */
export const LANE_SOUND_LENGTH = 0.13;
export const LANE_SOUND_LEVEL = 0.3;

/** At most this many mech footfalls sound at once (the quietest dropped for a louder one). */
export const FOOTFALL_VOICES = 4;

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
    this.home = this.out;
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

  /** seconds every tone and burst is put off by (a far-off fight heard late: the speed of sound) */
  private lag = 0;

  /** which take of each key was played last, so the next is another */
  private lastTake = new Map<string, number>();

  /**
   * Play a rendered take of `key`, if there is one, never the one played last time; false if not (then synthesise it).
   * `cents` pitches it up or down (and so a little shorter or longer); `gain`, below 1, plays it softer.
   */
  private playTake(key: string, cents = 0, gain = 1, to: AudioNode = this.out, delay = 0): boolean {
    const list = takes.get(key);
    if (!list || !list.length) return false;
    const last = this.lastTake.get(key) ?? -1;
    let i = Math.floor(this.rand() * list.length);
    if (i === last && list.length > 1) i = (i + 1 + Math.floor(this.rand() * (list.length - 1))) % list.length;
    this.lastTake.set(key, i);
    const src = this.ctx.createBufferSource();
    // (a take's first play noted in the hitch log, ?perf: whether a long frame on an iPhone came with one, question 700)
    if (!played.has(list[i])) {
      played.add(list[i]);
      perfNote('a take played for the first time');
    }
    src.buffer = list[i];
    if (cents) src.playbackRate.value = Math.pow(2, cents / 1200);
    if (gain !== 1) {
      // (only the pack's softer crash pays for a second node)
      const g = this.ctx.createGain();
      g.gain.value = gain;
      src.connect(g);
      g.connect(to);
    } else src.connect(to);
    src.start(this.ctx.currentTime + delay);
    return true;
  }

  private tone(type: OscillatorType, from: number, to: number, length: number, level: number, delay = 0): void {
    const t = this.ctx.currentTime + this.lag + delay;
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
    const t = this.ctx.currentTime + this.lag + delay;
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

  /**
   * Sounds that start a little later (for the tail of a crash), laid now on the audio clock `delay` s on. (Until
   * 2026-12-19 a setTimeout, which a busy frame or a hidden tab pushed late, and which offline, in a take or a lab, put
   * the tail on top of the crash.)
   */
  private later(delay: number, fn: () => void): void {
    const was = this.lag;
    this.lag = was + Math.max(0, delay);
    try {
      fn();
    } finally {
      this.lag = was;
    }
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
   * A market stall ploughed through (Ed, 2026-12-10, question 597: "appropriate sound"): a soft wooden crunch and rattle.
   * Crate slats splintering (short bands of noise in the wood's middling register), two or three hollow knocks of crates
   * tumbling, a dull thump of the counter going, the awning's cloth flapping, and fruit and splinters pattering down.
   * Nothing of the metal and glass of a smash.
   */
  marketSmash(): void {
    if (this.playTake('market')) return;
    this.marketSmashNow();
  }

  marketSmashNow(): void {
    for (let i = 0; i < 4; i++) {
      const centre = 500 + this.rand() * 1300;
      this.burst(0.03 + this.rand() * 0.05, centre * 1.5, centre * 0.6, 'bandpass', 0.55 - i * 0.08, 3, i * (0.018 + this.rand() * 0.02));
    }
    for (let i = 0; i < 3; i++) {
      const f = 170 + this.rand() * 110;
      this.tone('triangle', f, f * 0.6, 0.09, 0.32, 0.02 + i * (0.05 + this.rand() * 0.05));
    }
    this.tone('sine', 95, 50, 0.22, 0.45);
    this.burst(0.16, 900, 300, 'lowpass', 0.3, 0.7, 0.04);
    for (let i = 0; i < 7; i++) {
      const f = 500 + this.rand() * 900;
      this.tone('triangle', f, f * 0.75, 0.035, 0.08 + this.rand() * 0.08, 0.12 + this.rand() * 0.4);
    }
  }

  /**
   * A market's air, `seconds` long, to loop (question 597; no people, so no voices): the buzz of its strings of lights,
   * the sizzle and crackle of a hotplate, wind chimes in a five-note scale, crates knocked now and then, and a tinny little
   * tune from a radio on a stall. Everything that rings has died away before the end, so the loop has no seam to hear.
   */
  marketAirNow(seconds: number): void {
    // The lights' buzz: a mains hum and its harmonics, steady (whole cycles in the loop).
    this.tone('sine', 100, 100, seconds, 0.035);
    this.tone('sine', 200, 200, seconds, 0.02);
    this.tone('sawtooth', 300, 300, seconds, 0.006);
    // The hotplate: a soft hiss under it all, and crackles.
    for (let t = 0; t < seconds; t += 0.9) this.burst(1.2, 5200, 4800, 'highpass', 0.05, 0.7, t);
    for (let i = 0; i < 60; i++) this.burst(0.012, 6000, 3000, 'highpass', 0.12 + this.rand() * 0.15, 1, 0.1 + this.rand() * (seconds - 0.4));
    // Wind chimes.
    const scale = [1046.5, 1174.7, 1396.9, 1568, 1760, 2093];
    for (let i = 0; i < 14; i++) {
      const f = scale[Math.floor(this.rand() * scale.length)];
      this.tone('sine', f, f * 0.998, 1.1, 0.05 + this.rand() * 0.04, 0.2 + this.rand() * (seconds - 1.6));
    }
    // Crates knocked.
    for (let i = 0; i < 4; i++) {
      const f = 200 + this.rand() * 120;
      this.tone('triangle', f, f * 0.7, 0.08, 0.12, 0.3 + this.rand() * (seconds - 0.8));
    }
    // A tinny tune from a radio: a little pentatonic phrase on a thin square, high up, twice.
    const tune = [784, 880, 1046.5, 880, 784, 659.3, 784, 587.3];
    for (const start of [0.6, 4.6]) {
      tune.forEach((f, i) => this.tone('square', f, f, 0.16, 0.012, start + i * 0.24));
    }
  }

  /** the market's air playing in a loop, and how loud it is asked to be */
  private air: { src: AudioBufferSourceNode; gain: GainNode } | null = null;

  /** The machine's rattle near the end, how hard it shakes now, 0 to about 1 (render/strain.ts; Ed, question 763): stops at once at 0. */
  strainAir(level: number): void {
    const now = this.ctx.currentTime;
    if (!this.straining) {
      if (level <= 0.01) return;
      const rate = this.ctx.sampleRate, n = Math.round(rate * 2), buffer = this.ctx.createBuffer(1, n, rate), out = buffer.getChannelData(0);
      let low = 0, ring = 0;
      for (let i = 0; i < n; i++) {
        const t = i / rate, white = this.rand() * 2 - 1;
        // (a groan under it, and loose panels knocking 14 and 19 times a second: whole numbers in the two seconds, so the loop has no seam)
        low += (white - low) * 0.02;
        const knock = Math.max(Math.exp(-((t * 14) % 1) * 9), 0.7 * Math.exp(-((t * 19) % 1) * 12));
        ring += (white * knock - ring) * 0.16;
        out[i] = 2.2 * low * (0.7 + 0.3 * Math.sin(2 * Math.PI * 3 * t)) + 1.1 * ring + 0.16 * Math.sin(2 * Math.PI * 46 * t) + 0.07 * knock * Math.sin(2 * Math.PI * 310 * t);
      }
      const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
      src.buffer = buffer;
      src.loop = true;
      gain.gain.value = 0;
      src.connect(gain);
      gain.connect(this.out);
      src.start(now);
      this.straining = { src, gain };
    }
    this.straining.gain.gain.setTargetAtTime(0.5 * level, now, level > 0 ? 0.08 : 0.02);
    this.straining.src.playbackRate.setTargetAtTime(0.9 + 0.25 * level, now, 0.2);
  }
  private straining: { src: AudioBufferSourceNode; gain: GainNode } | null = null;

  /**
   * How loud the market's air is now (0 to 1): it swells as you ride in and fades behind (src/audio/audio.ts sets it from
   * how far the market is). One looping node and its gain while it plays; nothing otherwise, nor until its take is ready.
   */
  marketAir(level: number): void {
    const now = this.ctx.currentTime;
    if (!this.air) {
      if (level <= 0.001) return;
      const take = takes.get('market-air')?.[0];
      if (!take) return;
      const src = this.ctx.createBufferSource();
      src.buffer = take;
      src.loop = true;
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain);
      gain.connect(this.out);
      src.start(now);
      this.air = { src, gain };
    }
    this.air.gain.gain.setTargetAtTime(level, now, 0.25);
    if (level <= 0.001 && this.air.gain.gain.value < 0.002) {
      this.air.src.stop();
      this.air.src.disconnect();
      this.air.gain.disconnect();
      this.air = null;
    }
  }

  /**
   * Burning straight through something (Ed, 2026-12-12, question 612: "a glowing hole, with no motion stop"; burnHoles.ts):
   * a zap as the beam goes in, falling, a hiss of metal flashing to vapour, and the sizzle and crackle of the molten rim.
   * No crack, crunch, ringing panels or glass: nothing comes apart. Bigger things hiss longer. About 20 nodes.
   */
  burnThrough(size: number): void {
    this.tone('sawtooth', 2600, 420, 0.08, 0.22);
    this.tone('sine', 1400, 260, 0.14, 0.4);
    this.burst(0.42 + 0.12 * size, 7200, 3600, 'highpass', 0.6, 0.7, 0.01);
    this.burst(0.25, 2600, 1200, 'bandpass', 0.25, 1.5, 0.03);
    for (let i = 0; i < 7; i++) this.burst(0.012, 6500, 3000, 'highpass', 0.18 + this.rand() * 0.2, 1, 0.06 + this.rand() * (0.35 + 0.1 * size));
    this.tone('sine', 120, 70, 0.2, 0.35);
  }

  /**
   * Ploughing through something smaller than you. A hard crack, then the thing
   * coming apart: metal crunching in several quick stages, panels ringing,
   * glass going everywhere, and a boom underneath. Bigger things are lower and longer.
   */
  smash(size: number): void {
    if (this.playTake(`smash:${smashSizeIndex(size)}`, (this.rand() * 2 - 1) * SFX_VARIATION.smashCents)) return;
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
   * A fight beside the road (src/render/duels.ts; Ed, 2026-12-10), quiet and a way off: a shot is a dull crack and a
   * low boom, a blow on armour a deep thud, a blow blocked a short clang of struck metal. A handful of nodes each.
   * @param level 0 to about 0.3: louder the nearer the fight
   */
  duel(kind: 'shot' | 'thud' | 'clang', level: number): void {
    const l = Math.max(0, Math.min(0.4, level));
    if (l <= 0.005) return;
    if (kind === 'shot') {
      this.burst(0.18, 1800, 300, 'lowpass', 0.9 * l, 0.7);
      this.tone('sine', 90, 38, 0.35, 0.8 * l);
    } else if (kind === 'thud') {
      this.tone('sine', 70 + this.rand() * 15, 32, 0.3, 1.0 * l);
      this.burst(0.12, 900, 200, 'lowpass', 0.5 * l, 0.8);
    } else {
      this.clang(320 + this.rand() * 80, 0.35, 0.35 * l);
      this.burst(0.08, 3000, 1200, 'bandpass', 0.4 * l, 1.2);
    }
  }

  /**
   * Score change. Up a number: a deep engine winds up and holds, lumpy with its
   * firing pulses, the filter opening as the revs rise (Ed, 2026-12-06: "deeper, like an engine").
   * Down a number: the brakes. A tyre-and-pad squeal over a scrub of rubber, with the
   * engine dropping away underneath ("more like brakes screeching").
   * Bigger numbers growl a little lower.
   */
  transform(up: boolean, score: number, hyper = false): void {
    if (hyper) this.warpData(up, score);
    else if (up) this.revUp(score);
    else this.brakes(score);
  }

  /** a note `semis` semitones above `base` */
  private static semi(base: number, semis: number): number {
    return base * Math.pow(2, semis / 12);
  }

  /**
   * Score change in hyperspace, a data burst (Ed, 2026-12-09: "make the accelerate and decelerate sounds more
   * hyperspace-y, at the moment they sound like tires", then "more 'digital' sounding? Give some alternatives", and of
   * five, "databurst, but shorter (2-3 notes) and higher pitched"): no engine and no tyres, but two or three short, high
   * square blips at scattered pitches, climbing on a swipe up and falling on a swipe down, over a short high hiss.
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
  quietly(level: number, make: () => void): void {
    if (level <= 0.001) return;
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

  /** footfalls still sounding: when each ends and how loud it is (the voicing: at most FOOTFALL_VOICES at once) */
  private footfalls: { start: number; end: number; level: number }[] = [];
  /** the output itself, while `out` is a quieter path (quietly) */
  private home: GainNode;
  /** where the fights go, past the world's dip (GameAudio: the master; null: with everything else) */
  front: AudioNode | null = null;
  private spaces = new Map<AudioNode, AudioNode>();
  /** the shared far-off space the footfalls send to: a soft dark reverb and a slapback off the buildings */
  private footSpace: AudioNode | null = null;

  private space(dest: AudioNode = this.home): AudioNode {
    if (dest === this.home && this.footSpace) return this.footSpace;
    const had = this.spaces.get(dest);
    if (had) return had;
    const ctx = this.ctx;
    const input = ctx.createGain();
    // (two feedback delays, cheap enough to leave running, rather than a convolver: a dark smear of a street's walls,
    // and a slapback off the buildings a quarter second on, darker each time round)
    for (const [time, feedback, cutoff, level] of [[0.067, 0.5, 900, 0.5], [0.23, 0.32, 1200, 0.8]]) {
      const delay = ctx.createDelay(1);
      delay.delayTime.value = time;
      const fb = ctx.createGain();
      fb.gain.value = feedback;
      const dark = ctx.createBiquadFilter();
      dark.type = 'lowpass';
      dark.frequency.value = cutoff;
      const out = ctx.createGain();
      out.gain.value = level;
      input.connect(delay);
      delay.connect(dark);
      dark.connect(fb);
      fb.connect(delay);
      dark.connect(out);
      out.connect(dest);
    }
    if (dest === this.home) this.footSpace = input;
    this.spaces.set(dest, input);
    return input;
  }

  /**
   * A mech's foot coming down on the road (Ed, 2026-12-13: "A stomp sound, like metal crushing asphalt"; "at usual speeds
   * we'll only see a few steps at most", so each one is whole on its own): a deep sub thud as the weight lands, a crunch
   * of metal grinding into tarmac, then grit and small debris scattering. `size` 0 to 1 (a two-lane walker about 0.25, a
   * titan 0.45, a giant of three to five lanes 0.75 to 1): heavier, lower and longer the bigger. `distance` in metres from
   * the camera: quieter, duller (low-passed) and wetter (a dark room and a slapback) the further, so a giant is heard
   * stepping before it is seen. Each one a little different; at most FOOTFALL_VOICES at once, the quietest dropped.
   */
  footfall(size = 0.25, distance = 60): void {
    const ctx = this.ctx;
    const s = Math.max(0, Math.min(1, size));
    const d = Math.max(5, distance);
    const t = ctx.currentTime;
    // How loud here: the bigger the louder, falling off with distance (never quite to nothing: a giant far off is heard)
    const level = (0.55 + 0.6 * s) * Math.max(0.08 + 0.1 * s, Math.min(1, Math.pow(40 / d, 0.85)));
    const length = 0.9 + 1.4 * s;
    this.footfalls = this.footfalls.filter((f) => f.end > t);
    if (this.footfalls.length >= FOOTFALL_VOICES) {
      const quietest = this.footfalls.reduce((a, b) => (b.level < a.level ? b : a));
      if (quietest.level >= level) return;
      this.footfalls.splice(this.footfalls.indexOf(quietest), 1);
    }
    // (two landing within a few hundredths: the second softer, so they do not stack into one huge blow)
    const crowd = this.footfalls.filter((f) => f.start > t - 0.08).length;
    this.footfalls.push({ start: t, end: t + length, level });
    const g = level / (1 + crowd * 0.6);

    // The footfall's own path: through a low-pass that closes with distance, then dry and to the far-off space.
    const dull = ctx.createBiquadFilter();
    dull.type = 'lowpass';
    dull.frequency.value = 500 + 15000 * Math.exp(-d / 110);
    dull.Q.value = 0.5;
    const dry = ctx.createGain();
    const far = Math.min(1, Math.max(0, (d - 40) / 260));
    dry.gain.value = g * (1 - 0.45 * far);
    const wet = ctx.createGain();
    // (the space is shared, on the output itself: the send as quiet as the path this footfall is played through)
    const fade = this.out === this.home ? 1 : (this.out as GainNode).gain.value;
    wet.gain.value = g * fade * (0.08 + 0.55 * far);
    dull.connect(dry);
    dry.connect(this.out);
    dull.connect(wet);
    wet.connect(this.space());
    const take = `foot:${footSizeIndex(s)}`;
    // (each a little higher or lower, up to FOOTFALL_PITCH cents)
    if (this.playTake(take, (this.rand() * 2 - 1) * FOOTFALL_PITCH, 1, dull)) return;
    perfNote('footfall synthesised (takes not ready)');
    const real = this.out;
    (this as unknown as { out: AudioNode }).out = dull;
    try {
      this.footfallNow(s);
    } finally {
      (this as unknown as { out: AudioNode }).out = real;
    }
  }

  /** A footfall's body synthesised on the spot (about 180 nodes), as heard close by: for the takes, and until they are ready. */
  footfallNow(size: number): void {
    const s = Math.max(0, Math.min(1, size));
    const length = 0.9 + 1.4 * s;
    const r = () => this.rand();
    const pitch = 0.92 + r() * 0.16;
    // 1. The weight landing: a sub thud dropping in pitch, its body an octave up, a low thump of air and earth.
    const sub = (58 - 22 * s) * pitch;
    this.tone('sine', sub * 1.6, sub * 0.55, 0.45 + 0.7 * s, 1.0);
    this.tone('sine', sub * 3.1, sub * 1.2, 0.18 + 0.2 * s, 0.45, 0.004);
    this.burst(0.25 + 0.35 * s, 700 - 250 * s, 70, 'lowpass', 0.9, 0.9);
    // 2. Metal crushing asphalt: a grinding crackle (many short, rough bursts) and the foot's own steel groaning.
    const grind = 0.12 + 0.25 * s + r() * 0.05;
    const grains = 14 + Math.round(16 * s + r() * 6);
    for (let i = 0; i < grains; i++) {
      const when = 0.006 + Math.pow(r(), 1.4) * grind;
      const f = 700 + r() * (3200 - 1400 * s);
      this.burst(0.012 + r() * 0.035, f, f * (0.6 + r() * 0.3), 'bandpass', (0.3 + r() * 0.35) * (1 - (when / grind) * 0.6), 2.2, when);
    }
    this.burst(grind + 0.08, 2400 - 900 * s, 500, 'bandpass', 0.32, 1.1, 0.01);
    this.tone('sawtooth', (120 - 40 * s) * pitch, (70 - 25 * s) * pitch, grind + 0.1, 0.07, 0.012);
    this.clang((150 - 60 * s) * pitch, 0.22 + 0.2 * s, 0.05, 0.01);
    // 3. Grit and small debris: a spray of tiny ticks, most early, a few stragglers, over a short hiss.
    const bits = 10 + Math.round(18 * s + r() * 8);
    const spread = 0.35 + 0.45 * s;
    this.burst(spread * 0.6, 6500, 3000, 'highpass', 0.08, 0.7, 0.04);
    for (let i = 0; i < bits; i++) {
      const f = 1800 + r() * 5200;
      this.tone(r() < 0.5 ? 'triangle' : 'sine', f, f * (0.75 + r() * 0.2), 0.01 + r() * 0.025, 0.04 + r() * 0.08, 0.05 + Math.pow(r(), 1.8) * spread);
    }
    // 4. The bigger ones: the ground rumbling on after.
    if (s > 0.3) this.burst(length * 0.8, 220, 45, 'lowpass', 0.35 * s, 0.7, 0.05);
  }

  /** the fights' style played (FIGHT_STYLE; ?fights=0 the one before) */
  fightStyle: number = FIGHT_STYLE;
  /** fight sounds still sounding (the voicing: at most FIGHT_VOICES at once) */
  private fights: { end: number; level: number }[] = [];

  /**
   * A step of a fight between machines (Ed, 2026-12-13, the crossfire: "This will all needs sounds"; render/duels.ts
   * FightEvent): `size` 0 to 1 (a tank or small mech about 0.25, a giant 1): heavier and lower the bigger; `distance` in
   * metres from the camera: quieter, duller (low-passed), wetter (the footfalls' street) and later (the speed of sound,
   * up to 0.8 s) the further, so a fight down the road is heard before it is seen. At most FIGHT_VOICES at once, the
   * quietest dropped; the heavy ones (FIGHT_HEAVY) played from takes rendered ahead, the light ones synthesised (a few
   * nodes each).
   */
  fight(kind: FightSound, size = 0.25, distance = 60, machine: 'tank' | 'mech' = 'mech', style: number = this.fightStyle, strength = 1, impact = 1): void {
    const ctx = this.ctx;
    const st = Math.max(0, Math.min(FIGHT_STYLES.length - 1, Math.round(style)));
    const s = Math.max(0, Math.min(1, size));
    const d = Math.max(5, distance);
    const t = ctx.currentTime;
    const [base, ring] = FIGHT_LEVEL[kind];
    // (heavier: louder, and the weight layer `strength` times as strong; ?fights=)
    // (the light shots, a laser's or a bolt's, half as much louder: their own bright voices, never over a cannon)
    const louder = (FIGHT_STYLE_LOUD[st] - 1) * Math.min(1.5, strength) * (kind === 'laser' || kind === 'laserHit' || kind === 'bolt' || kind === 'boltHit' || kind === 'aim' || kind === 'burst' ? 0.5 : 1);
    const level = FIGHT_BUS * base * (0.6 + 0.5 * s) * Math.max(0.05, Math.min(1, Math.pow(40 / d, 0.9))) * (st ? 1 + louder : 1);
    const lag = fightLag(d, st);
    this.fights = this.fights.filter((f) => f.end > t);
    if (this.fights.length >= FIGHT_VOICES) {
      const quietest = this.fights.reduce((a, b) => (b.level < a.level ? b : a));
      if (quietest.level >= level) return;
      this.fights.splice(this.fights.indexOf(quietest), 1);
    }
    this.fights.push({ end: t + lag + ring * (0.6 + 0.5 * s), level });
    const dull = ctx.createBiquadFilter();
    dull.type = 'lowpass';
    // (weapons of war: far off a dull thud, its highs gone sooner)
    dull.frequency.value = st === 4 ? 300 + 15000 * Math.exp(-d / 70) : 500 + 15000 * Math.exp(-d / 100);
    dull.Q.value = 0.5;
    const far = Math.min(1, Math.max(0, (d - 30) / 250));
    const fade = this.out === this.home ? 1 : (this.out as GainNode).gain.value;
    // (the fights go out in front of the world's dip, at the level the crossing's fade gives them)
    const front = this.front;
    const dry = ctx.createGain();
    dry.gain.value = level * (1 - 0.45 * far) * (front ? fade : 1);
    const wet = ctx.createGain();
    // (heavier: a longer roll off the street, near ones too)
    wet.gain.value = level * fade * (st ? 0.22 + 0.6 * far : 0.08 + 0.55 * far);
    dull.connect(dry);
    dry.connect(front ?? this.out);
    dull.connect(wet);
    wet.connect(this.space(front ?? this.home));
    // (the takes are rendered in the game's style at full strength: another style or strength is synthesised)
    const asTaken = st === FIGHT_STYLE && strength === 1 && (st === 4 || impact >= 0.75);
    if (asTaken && FIGHT_HEAVY.includes(kind) && this.playTake(`fight:${kind}:${fightSizeIndex(s)}`, (this.rand() * 2 - 1) * FIGHT_PITCH, 1, dull, lag)) return;
    if (FIGHT_HEAVY.includes(kind)) perfNote('fight sound synthesised (takes not ready)');
    const real = this.out;
    (this as unknown as { out: AudioNode }).out = dull;
    this.lag = lag;
    try {
      this.fightNow(kind, s, machine, st, strength, impact);
    } finally {
      (this as unknown as { out: AudioNode }).out = real;
      this.lag = 0;
    }
  }

  /**
   * The weight under a fight sound (Ed, 2026-12-14: "heavier impact, deeper and more intense sound"): a sub layer at 40 to
   * 60 Hz for the speakers that can play it, mid-bass harmonics at 100 to 200 Hz so it still sounds deep on a phone, a
   * sharper crack on the front, and a long low roll after. Each weapon its own: a tank's cannon and its hits the
   * deepest, a rocket's blast close behind, a laser a short electric thump, a bolt a small one. `k` how strong.
   */
  private fightWeight(kind: FightSound, s: number, k: number): void {
    const r = () => this.rand();
    const p = 0.95 + r() * 0.1;
    const sub = (58 - 16 * s) * p;
    switch (kind) {
      case 'shell':
        this.burst(0.012, 12000, 5000, 'highpass', 0.9 * k, 0.7);
        this.tone('sine', sub * 1.4, sub * 0.7, 0.9 + 0.6 * s, 0.95 * k);
        this.tone('sine', sub * 2.7, sub * 1.6, 0.4 + 0.2 * s, 0.55 * k, 0.003);
        this.tone('triangle', sub * 2, sub * 1.2, 0.5, 0.35 * k, 0.003);
        this.burst(1.8 + s, 380, 55, 'lowpass', 0.32 * k, 0.7, 0.1);
        break;
      case 'shellHit':
      case 'rocketHit':
        this.burst(0.012, 12000, 5000, 'highpass', 0.8 * k, 0.7);
        this.tone('sine', sub * 1.3, sub * 0.65, 0.7 + 0.4 * s, 0.9 * k);
        this.tone('sine', sub * 3.1, sub * 1.7, 0.28, 0.5 * k, 0.002);
        this.burst(1.4 + 0.8 * s, 420, 60, 'lowpass', 0.28 * k, 0.7, 0.08);
        break;
      case 'rocket':
        this.burst(0.45, 260, 110, 'bandpass', 0.35 * k, 1.1);
        this.tone('sine', sub * 2.2, sub * 1.4, 0.25, 0.3 * k);
        break;
      case 'jolt':
        this.tone('sine', sub * 2.2, sub * 1.3, 0.3, 0.35 * k);
        break;
      case 'laser':
        // (a short electric body under the zap, not a boom: the zap stays the laser)
        this.tone('sawtooth', 170 * p, 85, 0.12, 0.12 * k);
        this.tone('sine', sub * 1.1, sub * 0.9, 0.12, 0.14 * k);
        break;
      case 'laserHit':
        this.tone('sine', 200 * p, 90, 0.1, 0.24 * k);
        break;
      case 'bolt':
        this.tone('sine', 150 * p, 90, 0.06, 0.22 * k);
        break;
      case 'boltHit':
        this.tone('sine', 180 * p, 100, 0.07, 0.28 * k);
        break;
      case 'blow':
        this.tone('sine', sub, sub * 0.65, 0.45, 0.8 * k);
        this.tone('sine', sub * 2.6, sub * 1.6, 0.2, 0.4 * k);
        break;
      default:
        break;
    }
  }

  /**
   * What an explosion leaves (very big; Ed, 2026-12-15, question 658: "lets make them very big"; the look lingers too): a
   * long rolling boom and its echo down the street, debris coming down (metal pinging, chunks thudding), and a burning
   * crackle as the wreck burns. About 60 nodes, synthesised only for the takes and until they are ready.
   */
  private fightAftermath(s: number, k: number): void {
    const r = () => this.rand();
    this.burst(2.6 + 0.8 * s, 260, 40, 'lowpass', 0.5 * k, 0.7, 0.12);
    this.burst(1.8, 200, 50, 'lowpass', 0.28 * k, 0.7, 0.6);
    this.clatter(8, 1.0, 0.07 * k);
    for (let i = 0; i < 4; i++) this.tone('sine', 110 + r() * 50, 50, 0.12, 0.3 * k, 0.25 + r() * 1.0);
    for (let i = 0; i < 10; i++) {
      const f = 1500 + r() * 3000;
      this.burst(0.01 + r() * 0.025, f, f * 0.8, 'bandpass', 0.16 * k * (1 - i / 12), 3, 0.5 + Math.pow(r(), 0.8) * 2.6);
    }
  }

  /** the drive's curve: a soft clip (tanh), so a body is loud on a phone's speaker too */
  private static driveCurve: Float32Array<ArrayBuffer> | null = null;

  /** Sounds made inside `make` through a soft clip driven `amount` times, at `level` after it. */
  private driven(amount: number, level: number, make: () => void): void {
    const ctx = this.ctx;
    if (!Sfx.driveCurve) {
      const c = new Float32Array(1024);
      for (let i = 0; i < c.length; i++) c[i] = Math.tanh(((i / (c.length - 1)) * 2 - 1) * 3) / Math.tanh(3);
      Sfx.driveCurve = c;
    }
    const pre = ctx.createGain();
    pre.gain.value = amount;
    const shaper = ctx.createWaveShaper();
    shaper.curve = Sfx.driveCurve;
    const post = ctx.createGain();
    post.gain.value = level;
    pre.connect(shaper);
    shaper.connect(post);
    post.connect(this.out);
    const real = this.out;
    (this as unknown as { out: AudioNode }).out = pre;
    try {
      make();
    } finally {
      (this as unknown as { out: AudioNode }).out = real;
    }
  }

  /** One blast's layers: the crack, the driven body, the tail off the buildings (slapback), debris and rumble. */
  private blast(s: number, k: number, body: number, len: number, crack = 1): void {
    const r = () => this.rand();
    const p = 0.95 + r() * 0.1;
    // the instant crack
    this.burst(0.012, 12000, 4000, 'highpass', 1 * crack * k, 0.7);
    this.tone('square', 2200 * p, 300, 0.012, 0.35 * crack * k);
    // the body: pitched-down sine and noise, driven hard
    this.driven(4, 1.25 * k, () => {
      this.tone('sine', body * 2.2 * p, body * 0.5, len, 1);
      this.tone('sine', body * 4.4 * p, body, len * 0.45, 0.5, 0.004);
      this.burst(len * 0.7, 1100, 60, 'lowpass', 1, 0.8, 0.002);
    });
    this.warTail(s, k);
  }

  /** The tail rolling off the buildings: the body again, darker, at a street's slapbacks, and a long low roll. */
  private warTail(s: number, k: number): void {
    for (const [at, lvl] of [[0.17, 0.6], [0.36, 0.38], [0.62, 0.22]]) this.burst(0.7 + 0.4 * s, 600, 70, 'lowpass', lvl * k, 0.8, at);
    this.burst(2.6 + 0.8 * s, 240, 35, 'lowpass', 0.55 * k, 0.7, 0.1);
  }

  /**
   * A shell striking its target (Ed, 2026-12-15: "something that sounds more like the obstacle smash sound but deeper"):
   * the bikes' smash (smashNow) built again an octave and more lower, the crack, the crunch in quick tearing stages, the
   * body breaking up, panels and frame ringing, glass and bits; under it a driven low body, then the war tail off the
   * buildings and debris coming down. Our own, as the smash is.
   */
  private deepSmash(s: number, k: number): void {
    const r = () => this.rand();
    const p = 0.95 + r() * 0.1;
    const size = 1.6 + 0.8 * s;
    this.burst(0.035, 9000, 2400, 'highpass', 0.9 * k);
    this.tone('square', 900 * p, 90, 0.06, 0.28 * k);
    // the crunch, lower: tearing stages one after another
    for (let i = 0; i < 6; i++) {
      const centre = (330 + r() * 1300) * p;
      this.burst(0.06 + r() * 0.09, centre * 1.6, centre * 0.45, 'bandpass', (1.5 - i * 0.12) * k, 2.5, i * (0.03 + r() * 0.025));
    }
    this.burst(0.45 + 0.2 * size, 2800, 110, 'lowpass', 1.1 * k, 0.8, 0.01);
    // panels and frame ringing, deep
    this.clang((170 / size) * p * 1.6, 0.55 + 0.1 * size, 0.24 * k);
    this.clang((290 / size) * p * 1.6, 0.35, 0.15 * k, 0.05);
    this.shatter(10, 0.4, 0.06 * k, 0.03);
    // the low body under it, driven, and the boom
    // (under the crunch, not over it: measured, a body at 1.1 left the smash's crunch unheard)
    this.driven(4, 0.6 * k, () => {
      this.tone('sine', 90 * p, 24, 0.9 + 0.3 * s, 1);
      this.burst(0.5, 900, 50, 'lowpass', 0.9, 0.8, 0.005);
    });
    this.warTail(s, 0.5 * k);
    this.clatter(6, 0.9, 0.08 * k);
  }

  /**
   * Weapons of war (Ed, 2026-12-15: "I want to hear cannons go "boom" and lasers go "bvvvvvvt" instead of "pew pew"";
   * earlier, "Can you rethink how you're designing these so they feel like big weapons of war going off nearby?";
   * question 660, a full redesign). Each blast in layers: an instant crack, a heavy driven body (pitched-down sine and noise
   * through a soft clip, so it is loud on a phone too), a tail rolling off the buildings (the street's slapbacks), then
   * debris and rumble. The characters, as Ed asked: a cannon a deep, long BOOM; a laser a sustained buzzing beam,
   * bvvvvvvt (a low saw and square drone growling at about 30 Hz, a crackle on top, a bass drop and zap at its end); a bolt
   * a sharp electric snap with a thump; a blow a car-wreck crash of metal on metal. `k` how strong (?fights=).
   */
  private warNow(kind: FightSound, s: number, machine: 'tank' | 'mech', k: number): void {
    const ctx = this.ctx;
    const r = () => this.rand();
    const p = 0.95 + r() * 0.1;
    switch (kind) {
      case 'shell':
        // BOOM, the cannon firing (Ed, 2026-12-15: "the current firing sound should be replaced by the current impact
        // sound"): what was the shell's hit, the blast with its crunch of steel and its aftermath
        this.blast(s, k, 38 - 6 * s, 1.2 + 0.4 * s, 1);
        this.driven(3, 0.3 * k, () => this.clang((150 - 40 * s) * p, 0.6, 0.6, 0.01));
        this.fightAftermath(s, 0.8 * k);
        break;
      case 'shellHit':
        // the shell striking (Ed: "something that sounds more like the obstacle smash sound but deeper")
        // (3 dB over a bike's smash: a shell striking is the bigger)
        this.deepSmash(s, 1.4 * k);
        break;
      case 'rocketHit':
        // the blast on the target, its armour crunching, debris and the wreck burning after
        this.blast(s, k, 42 - 6 * s, 1.2 + 0.4 * s, 1);
        this.driven(3, 0.3 * k, () => this.clang((150 - 40 * s) * p, 0.6, 0.6, 0.01));
        this.fightAftermath(s, 0.8 * k);
        break;
      case 'rocket':
        // the motor lighting: a crack and a driven roar tearing away
        this.burst(0.01, 10000, 4000, 'highpass', 0.7 * k, 0.7);
        this.driven(3, 0.4 * k, () => {
          this.burst(0.5, 1800, 300, 'bandpass', 1, 0.9);
          this.tone('sawtooth', 90 * p, 55, 0.45, 0.5);
        });
        this.burst(0.6, 900, 3200, 'bandpass', 0.3 * k, 1.4, 0.1);
        break;
      case 'laser': {
        // bvvvvvvt: a low drone growling, buzzing the whole beam, a crackle on top, then a bass drop and a zap
        const L = 0.55;
        const t = ctx.currentTime + this.lag;
        const f = (48 + 18 * s) * p;
        const vca = ctx.createGain();
        vca.gain.setValueAtTime(0.0001, t);
        // (under a cannon: measured, the drone at 0.9 was the loudest thing in a fight)
        vca.gain.linearRampToValueAtTime(0.9 * k, t + 0.01);
        vca.gain.setValueAtTime(0.9 * k, t + L - 0.08);
        vca.gain.exponentialRampToValueAtTime(0.001, t + L);
        // (the growl: its level swung at about 30 Hz, deep)
        const growl = ctx.createOscillator();
        growl.frequency.value = 33 + r() * 5;
        const depth = ctx.createGain();
        depth.gain.value = 0.55 * k;
        growl.connect(depth);
        depth.connect(vca.gain);
        // (the drone through the drive, then the growl after it: before the clip, the clip flattens it)
        vca.connect(this.out);
        const real = this.out;
        (this as unknown as { out: AudioNode }).out = vca;
        try {
          this.driven(3.5, 0.32, () => {
            for (const [type, mult, lvl] of [['sawtooth', 1, 0.8], ['square', 2.01, 0.45], ['sawtooth', 3.02, 0.3]] as [OscillatorType, number, number][]) {
              const o = ctx.createOscillator();
              o.type = type;
              o.frequency.setValueAtTime(f * mult, t);
              o.frequency.linearRampToValueAtTime(f * mult * 0.94, t + L);
              const g = ctx.createGain();
              g.gain.value = lvl;
              o.connect(g);
              g.connect(this.out);
              o.start(t);
              o.stop(t + L + 0.02);
            }
          });
        } finally {
          (this as unknown as { out: AudioNode }).out = real;
        }
        growl.start(t);
        growl.stop(t + L + 0.02);
        // the crackle riding the beam
        for (let i = 0; i < 6; i++) {
          const cf = 2500 + r() * 4000;
          this.burst(0.01 + r() * 0.02, cf, cf * 0.7, 'bandpass', 0.25 * k, 3, 0.03 + r() * (L - 0.1));
        }
        // its end: a bass drop and a zap
        this.driven(3, 0.4 * k, () => this.tone('sine', 140 * p, 32, 0.3, 1, L - 0.04));
        this.tone('square', 1600 * p, 180, 0.07, 0.18 * k, L - 0.05);
        break;
      }
      case 'laserHit':
        // where the beam burns: a sizzle and a driven thump
        this.burst(0.35, 7000, 2500, 'highpass', 0.35 * k, 0.7);
        this.driven(3, 0.45 * k, () => this.tone('sine', 120 * p, 40, 0.3, 1));
        break;
      case 'bolt':
        // a sharp electric snap with a thump
        this.burst(0.008, 12000, 5000, 'highpass', 0.9 * k, 0.7);
        this.tone('square', 3200 * p, 700, 0.025, 0.3 * k);
        this.driven(3, 0.4 * k, () => this.tone('sine', 130 * p, 45, 0.16, 1, 0.004));
        break;
      case 'boltHit':
        this.burst(0.01, 9000, 3000, 'highpass', 0.5 * k, 0.7);
        this.driven(3, 0.35 * k, () => this.tone('sine', 110 * p, 40, 0.18, 1));
        break;
      case 'blow':
        // metal on metal like a car wreck: a crash, a crunch of tearing panels, steel ringing, glass and bits falling
        this.burst(0.015, 10000, 3000, 'highpass', 0.9 * k, 0.7);
        this.driven(4, 1.05 * k, () => {
          this.tone('sine', 90 * p, 32, 0.5, 1);
          this.burst(0.3, 2500, 150, 'lowpass', 1, 0.8);
        });
        for (let i = 0; i < 6; i++) {
          const cf = 700 + r() * 2600;
          this.burst(0.03 + r() * 0.06, cf * 1.5, cf * 0.5, 'bandpass', (0.6 - i * 0.07) * k, 2.4, i * (0.02 + r() * 0.03));
        }
        this.clang((210 - 50 * s) * p, 0.7, 0.3 * k, 0.01);
        this.clatter(6, 0.9, 0.06 * k);
        this.burst(0.6, 6000, 3000, 'highpass', 0.08 * k, 0.7, 0.08);
        break;
      case 'block':
        this.burst(0.012, 10000, 3000, 'highpass', 0.6 * k, 0.7);
        this.clang((330 - 60 * s) * p, 0.6, 0.45 * k);
        this.driven(3, 0.3 * k, () => this.tone('sine', 120 * p, 50, 0.2, 1));
        break;
      case 'jolt':
        this.driven(3, 0.35 * k, () => this.tone('sawtooth', (60 - 15 * s) * p, 40, 0.5, 0.6));
        this.clang((machine === 'tank' ? 140 : 180) * p, 0.5, 0.2 * k, 0.02);
        break;
      default:
        // aim and burst as before (small)
        this.fightNow(kind, s, machine, 1, 1, 1);
    }
  }

  /** A faint high whine in the ears after a blast very near, fading over 2.5 s (fightShock's ring), in front of the world's dip. */
  earRing(level: number): void {
    if (level <= 0.001) return;
    const real = this.out;
    if (this.front) (this as unknown as { out: AudioNode }).out = this.front;
    try {
      const f = 3600 + this.rand() * 900;
      this.swell('sine', f, f * 0.98, 2.5, level, 0.2, 0.05);
    } finally {
      (this as unknown as { out: AudioNode }).out = real;
    }
  }

  /** A fight sound synthesised on the spot, as heard close by (the heavy ones for the takes, and until they are ready). */
  fightNow(kind: FightSound, size: number, machine: 'tank' | 'mech', style: number = FIGHT_STYLE, strength = 1, impact = 1): void {
    const s = Math.max(0, Math.min(1, size));
    // (FightEvent.impact, the look builder's: a tank's shell 1, a rocket 0.8, a laser 0.5, a bolt 0.35)
    if (style === 4) {
      this.warNow(kind, s, machine, Math.min(1.5, strength));
      return;
    }
    const k = FIGHT_STYLE_WEIGHT[style] * Math.min(1.5, strength) * (0.6 + 0.4 * Math.max(0, Math.min(1, impact)));
    if (style > 0) this.fightWeight(kind, s, k);
    if (style >= 3 && (kind === 'shellHit' || kind === 'rocketHit')) this.fightAftermath(s, k / 2);
    const r = () => this.rand();
    const p = 0.94 + r() * 0.12;
    switch (kind) {
      case 'aim':
        // a turret's servo whine (a tank), or a mech's hydraulic turn: quiet
        if (machine === 'tank') {
          this.tone('triangle', 520 * p, 760 * p, 0.45, 0.3);
          this.tone('sine', 1040 * p, 1500 * p, 0.4, 0.08, 0.02);
        } else {
          this.tone('sawtooth', (95 - 25 * s) * p, (125 - 30 * s) * p, 0.5, 0.18);
          this.burst(0.45, 5200, 2600, 'highpass', 0.25, 0.7);
        }
        break;
      case 'shell':
        // the crack of the muzzle, a deep boom under it, and the rumble rolling on (bigger: lower, longer)
        this.burst(0.03, 9000, 3000, 'highpass', 1, 0.7);
        this.tone('square', 1300 * p, 160, 0.04, 0.35);
        this.tone('sine', (95 - 30 * s) * p, 28, 0.6 + 0.6 * s, 1);
        this.burst(0.45 + 0.4 * s, 2600, 110, 'lowpass', 1, 0.8, 0.005);
        this.burst(0.15, 700, 300, 'bandpass', 0.5, 1.2, 0.01);
        this.burst(1.1 + 0.9 * s, 320, 45, 'lowpass', 0.4, 0.7, 0.06);
        break;
      case 'shellHit':
        // a heavy metallic impact: a crack, steel ringing, a crunch, a low blow, bits falling
        this.burst(0.02, 10000, 4000, 'highpass', 0.9, 0.7);
        this.clang((230 - 90 * s) * p, 0.45 + 0.3 * s, 0.28);
        for (let i = 0; i < 6; i++) {
          const f = 900 + r() * 2600;
          this.burst(0.03 + r() * 0.05, f * 1.4, f * 0.6, 'bandpass', 0.6 - i * 0.07, 2.2, i * (0.015 + r() * 0.015));
        }
        this.tone('sine', (120 - 40 * s) * p, 38, 0.3 + 0.2 * s, 0.8);
        this.burst(0.3 + 0.2 * s, 3000, 200, 'lowpass', 0.5, 0.8, 0.01);
        this.clatter(4 + Math.round(3 * s), 0.45, 0.08);
        break;
      case 'laser':
        // a bright electric zap, falling fast, with a buzz under it
        this.tone('square', 2600 * p, 520, 0.09, 0.22);
        this.tone('sawtooth', 1300 * p, 260, 0.11, 0.16);
        this.burst(0.05, 9000, 5000, 'highpass', 0.18, 0.7);
        break;
      case 'laserHit':
        // a sizzling hiss and a pop
        this.burst(0.3, 7000, 3000, 'highpass', 0.3, 0.7);
        for (let i = 0; i < 6; i++) {
          const f = 1800 + r() * 3500;
          this.burst(0.008 + r() * 0.015, f, f * 0.8, 'bandpass', 0.35, 3, 0.01 + r() * 0.25);
        }
        this.tone('sine', 900 * p, 180, 0.06, 0.3);
        break;
      case 'burst':
        // the start of a rattle: a charge clicking in, a short rising whine
        this.burst(0.03, 2400, 1800, 'bandpass', 0.5, 2);
        this.tone('sine', 380 * p, 1400 * p, 0.09, 0.12, 0.01);
        break;
      case 'bolt':
        // a short zap, one of a row
        this.tone('square', 1900 * p, 640, 0.05, 0.22);
        this.burst(0.025, 8000, 5000, 'highpass', 0.12, 0.7);
        break;
      case 'boltHit':
        // a small sizzle
        this.burst(0.14, 7000, 3500, 'highpass', 0.22, 0.7);
        this.tone('sine', 700 * p, 200, 0.04, 0.2);
        break;
      case 'rocket':
        // a puff from the pod, then a whoosh rising past and away
        this.burst(0.12, 1400, 200, 'lowpass', 0.7, 0.8);
        this.burst(0.35, 900, 3200, 'bandpass', 0.45, 1.4, 0.02);
        this.burst(0.5, 3200, 700, 'bandpass', 0.3, 1.1, 0.25);
        this.burst(0.4, 6500, 3000, 'highpass', 0.12, 0.7, 0.03);
        break;
      case 'rocketHit':
        // a sharp explosion: a crack, a boom, a roar breaking up into crackle, the ground rumbling after
        this.burst(0.03, 11000, 3000, 'highpass', 1, 0.7);
        this.tone('sine', (150 - 45 * s) * p, 32, 0.6 + 0.4 * s, 1);
        this.burst(0.7 + 0.4 * s, 4500, 140, 'lowpass', 1, 0.8, 0.005);
        for (let i = 0; i < 10; i++) {
          const f = 600 + r() * 3000;
          this.burst(0.02 + r() * 0.04, f, f * 0.7, 'bandpass', 0.35 * (1 - i / 12), 2, 0.03 + Math.pow(r(), 1.5) * 0.35);
        }
        this.burst(1 + 0.6 * s, 260, 45, 'lowpass', 0.35, 0.7, 0.08);
        break;
      case 'jolt':
        // armour groaning and a clank (a tank's deeper)
        this.clang((machine === 'tank' ? 150 : 190) * (1 - 0.3 * s) * p, 0.4, 0.18, 0.01);
        this.tone('sawtooth', (64 - 18 * s) * p, (46 - 12 * s) * p, 0.5 + 0.3 * s, 0.07);
        this.burst(0.35, 900, 500, 'bandpass', 0.18, 3, 0.04);
        break;
      case 'blow':
        // a deep thud of metal on metal, the armour ringing a little after
        this.tone('sine', (80 - 20 * s) * p, 30, 0.35 + 0.2 * s, 1);
        this.burst(0.15, 900, 150, 'lowpass', 0.7, 0.8);
        this.clang((170 - 50 * s) * p, 0.3, 0.08, 0.01);
        break;
      case 'block':
        // a short clang, steel on steel
        this.clang((380 - 80 * s) * p, 0.32, 0.3);
        this.burst(0.06, 3200, 1400, 'bandpass', 0.4, 1.2);
        break;
    }
  }

  /** A sound panned (`pan` -1 left to 1 right, moving to `panTo` over `glide` s if given), built inside `make`. */
  private panned(pan: number, make: () => void, panTo?: number, glide = 0): void {
    const ctx = this.ctx;
    if (!('createStereoPanner' in ctx)) {
      make();
      return;
    }
    const p = ctx.createStereoPanner();
    const t = ctx.currentTime;
    p.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), t);
    if (panTo !== undefined) p.pan.linearRampToValueAtTime(Math.max(-1, Math.min(1, panTo)), t + glide);
    p.connect(this.out);
    const real = this.out;
    (this as unknown as { out: AudioNode }).out = p;
    try {
      make();
    } finally {
      (this as unknown as { out: AudioNode }).out = real;
    }
  }

  /** A tone that swells in (over `attack` s) and dies, gliding from `from` to `to` Hz. */
  private swell(type: OscillatorType, from: number, to: number, length: number, level: number, attack: number, delay = 0): void {
    const t = this.ctx.currentTime + this.lag + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(level, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    osc.connect(gain);
    gain.connect(this.out);
    osc.start(t);
    osc.stop(t + length + 0.02);
  }

  /**
   * Riders lost at a split in hyperspace (Ed, 2026-12-14, question 639; the picture: #453, they break apart in colour over
   * about half a second): a soft glassy tear, three slightly detuned glassy tones sliding apart in pitch over the half
   * second as the colours come apart, panned to the lost side, dying into a crackle of tiny sparkles as the motes fade.
   * Softer than a pole's explosive glass. `side` -1 left, 1 right; `count` riders lost at once (a little fuller). The game
   * plays Ed's pick, *Low shimmer* (SPLIT_TAKE: lower, near 660 Hz, the tones sliding two semitones apart, fewer
   * sparkles); the lab has the others.
   */
  splitLoss(side: -1 | 1 = 1, count = 1, take: number = SPLIT_TAKE): void {
    const n = Math.max(1, Math.min(3, count));
    const full = 1 + 0.15 * (n - 1);
    const r = () => this.rand();
    // [base Hz, how far apart they slide (semitones), the tones' spacing (cents), wave, level, sparkles, their pitch]
    const looks: [number, number, number, OscillatorType, number, number, number][] = [
      // (levels: a split peaks about a third of a pole crash's, measured with the music muted)
      [1760, 3, 9, 'triangle', 0.16, 16, 4200],
      [1320, 5, 14, 'sine', 0.17, 22, 5200],
      [660, 2, 7, 'triangle', 0.19, 10, 3000],
    ];
    const [base, apart, cents, wave, level, sparkles, high] = looks[Math.max(0, Math.min(looks.length - 1, take))];
    this.panned(0.55 * side, () => {
      const L = 0.5;
      [-1, 0, 1].forEach((k) => {
        const f = base * Math.pow(2, (k * cents) / 1200) * (take === 1 ? [1, 1.5, 2][k + 1] : 1);
        const to = f * Math.pow(2, (k * apart) / 12);
        this.swell(wave, f, to, L + 0.12, level * full, 0.04 + 0.03 * (k + 1));
        // (a glassy partial over each, fainter)
        this.swell('sine', f * 2.76, to * 2.76, L * 0.8, level * 0.25 * full, 0.03);
      });
      // a soft shimmer of air as the colours part
      this.burst(L, 9000, 5000, 'bandpass', 0.05 * full, 1.5, 0.02);
      // the motes: tiny sparkles, thinning out as they fade
      // (a few more for more riders, not n times as many: under 80 nodes in all, the iPhone smash lesson, question 479)
      const motes = sparkles + 4 * (n - 1);
      for (let i = 0; i < motes; i++) {
        const f = high * (0.8 + r() * 1.2);
        this.tone('sine', f, f * (0.92 + r() * 0.06), 0.015 + r() * 0.03, (0.025 + r() * 0.04) * (1 - i / (motes + 4)), 0.3 + Math.pow(r(), 1.3) * 0.55);
      }
    }, 0.85 * side, 0.6);
  }

  /**
   * Bikes lost at a fork in the city (Ed, 2026-12-14, question 639): they ride off up the other branch, out of sight
   * behind the towers; their engine note peeling away, panned to the lost side, dropping in pitch and level like a
   * Doppler fade. Several lost at once share one sound, a little fuller. `side` -1 left, 1 right. The game plays Ed's
   * pick, *Distant* (FORK_TAKE: lower, duller, a second long, with the street's echo after it); the lab has the others.
   */
  forkLoss(side: -1 | 1 = 1, count = 1, take: number = FORK_TAKE): void {
    const n = Math.max(1, Math.min(4, count));
    const ctx = this.ctx;
    const L = take === 2 ? 1.0 : 0.8;
    this.panned(0.3 * side, () => {
      const t = ctx.currentTime;
      // the engine: a buzzing saw through a low-pass that closes as it goes, its level pulsing with the firing
      const tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';
      tone.frequency.setValueAtTime(take === 2 ? 1100 : 2200, t);
      tone.frequency.exponentialRampToValueAtTime(take === 2 ? 260 : 380, t + L);
      tone.Q.value = 1.2;
      const amp = ctx.createGain();
      // (a little fuller for more bikes, not n times as loud: the saws share one level; a fork peaks about a third of a
      // pole crash's, measured with the music muted)
      const level = ((take === 2 ? 0.3 : 0.38) * (1 + 0.25 * (n - 1))) / n;
      amp.gain.setValueAtTime(0.0001, t);
      if (take === 1) {
        // a blip of throttle first, then away
        amp.gain.linearRampToValueAtTime(level * 1.15, t + 0.06);
        amp.gain.setValueAtTime(level * 1.15, t + 0.14);
      } else amp.gain.linearRampToValueAtTime(level, t + 0.03);
      // (fading through the whole of it, not gone in the first half)
      amp.gain.linearRampToValueAtTime(level * 0.45, t + L * 0.6);
      amp.gain.exponentialRampToValueAtTime(0.001, t + L);
      const firing = ctx.createGain();
      firing.gain.value = 0.7;
      const lfo = ctx.createOscillator();
      lfo.frequency.setValueAtTime(34, t);
      lfo.frequency.exponentialRampToValueAtTime(24, t + L);
      const depth = ctx.createGain();
      depth.gain.value = 0.3;
      lfo.connect(depth);
      depth.connect(firing.gain);
      tone.connect(firing);
      firing.connect(amp);
      amp.connect(this.out);
      for (let i = 0; i < n; i++) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        const f = (take === 2 ? 92 : 118) * (1 + (i - (n - 1) / 2) * 0.018);
        const peak = take === 1 ? f * 1.12 : f;
        osc.frequency.setValueAtTime(f, t);
        if (take === 1) osc.frequency.linearRampToValueAtTime(peak, t + 0.12);
        // the Doppler drop: about a fifth of its pitch, most of it early as it turns away
        osc.frequency.setTargetAtTime(f * 0.78, t + (take === 1 ? 0.14 : 0.02), L * 0.35);
        osc.connect(tone);
        osc.start(t);
        osc.stop(t + L + 0.05);
      }
      lfo.start(t);
      lfo.stop(t + L + 0.05);
      // tyres and air going with it
      this.burst(L * 0.7, 1500, 500, 'bandpass', 0.09 * (1 + 0.2 * (n - 1)), 0.9);
      // the far one: the street's echo after it (the footfalls' space)
      if (take === 2) {
        const send = ctx.createGain();
        send.gain.value = 0.6;
        amp.connect(send);
        send.connect(this.space());
      }
    }, 0.95 * side, L);
  }

  /** Today's stomp, as a footfall: `near` 0 to 1 over the 250 m ahead (the old call; GameAudio uses footfall). */
  stomp(near = 1): void {
    this.footfall(0.25, 20 + (1 - Math.max(0, Math.min(1, near))) * 230);
  }

  /** A mech's foot lifting off the road ahead: a hiss of hydraulics and a low groan of the joint. */
  footLift(near = 1): void {
    const g = 0.3 + 0.5 * Math.max(0, Math.min(1, near));
    this.burst(0.6, 5200, 2400, 'highpass', 0.18 * g, 0.8);
    this.tone('sawtooth', 70, 95, 0.5, 0.06 * g, 0.05);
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

  // --- The light riders' own sounds (Ed, 2026-12-13: "light riders sounds need to all be hyperspace sounds instead of
  // city sounds"): while the riders are figures of light every sound they make is of energy, light and glass, never of
  // engines, tyres or metal, in the voice of the hyperspace sounds before them (the data burst of a swipe, warpData; the
  // glittering obliteration on a pole; the ring row's chime). src/audio/audio.ts plays these in place of the city's,
  // cross-fading over half a second at the crossings.

  /**
   * A lane change as light (the city's: a blip of throttle): one short high square blip sliding a few semitones the way
   * the riders go, over a flick of high hiss. `dir` -1 left (down), 1 right (up).
   */
  laneLight(dir: -1 | 1 = 1): void {
    this.quietly(LANE_SOUND_LEVEL, () => {
      const f = 1900 + this.rand() * 300;
      this.tone('square', f, Sfx.semi(f, 3 * dir), 0.045, 0.32);
      this.burst(0.05, 6000, 10000, 'highpass', 0.05, 0.7);
    });
  }

  /**
   * Steering where the riders can't go, as light (the city's: a touch of the brakes): two quick low square blips, the
   * second a step lower, like a refusal in data; no friction.
   */
  blockedLight(): void {
    this.quietly(LANE_SOUND_LEVEL, () => {
      const f = 520 + this.rand() * 40;
      this.tone('square', f, f, 0.035, 0.34);
      this.tone('square', Sfx.semi(f, -2), Sfx.semi(f, -2), 0.05, 0.3, 0.05);
    });
  }

  /**
   * A +1 as light (the city's jump: a rush of air and two notes): two short bright blips a fifth apart, climbing, and a
   * thin shimmer above; no air. Through an arch (a ring row) the ring's chime plays with it.
   */
  jumpLight(): void {
    const f = 1320 + this.rand() * 80;
    this.tone('square', f, f, 0.04, 0.22);
    this.tone('square', f * 1.5, f * 1.5, 0.06, 0.2, 0.06);
    this.burst(0.25, 7000, 12000, 'bandpass', 0.07, 2);
  }

  /** A touchdown as light (the city's: a thump): a soft low swell of a sine, and a few glittering pings settling; no mass. */
  landLight(weight = 0): void {
    const w = Math.max(0, Math.min(1.5, weight));
    this.tone('sine', 440, 330, 0.25 + 0.1 * w, 0.14 + 0.06 * w);
    for (let i = 0; i < 4 + Math.round(3 * w); i++) {
      const f = 3500 + this.rand() * 5000;
      this.tone('sine', f, f * 0.95, 0.05 + this.rand() * 0.06, 0.05 + 0.03 * w, this.rand() * 0.15);
    }
  }

  /** A trick in the air as light (the city's: a rush of air): a high glassy sweep rising and falling, and a sine sighing up. */
  whooshLight(length = 0.5): void {
    const L = Math.max(0.3, length);
    this.burst(L, 3000, 9000, 'bandpass', 0.16, 3);
    this.tone('sine', 900, 1800, L * 0.8, 0.08);
  }

  /** A near miss as light (the city's: a rush of air past): a quick glassy zing upward, and a flick of high hiss. */
  nearMissLight(): void {
    this.tone('sine', 2200, 3400, 0.12, 0.05);
    this.tone('triangle', 3300, 5100, 0.09, 0.02, 0.01);
    this.burst(0.1, 7000, 11000, 'highpass', 0.03, 0.7);
  }
}
