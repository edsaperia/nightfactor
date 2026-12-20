/**
 * The music lab for the improvement loop (music-lab.html; Ed, 2026-12-20, question 706): every state of the music
 * rendered offline, deterministically (one seed for the song and for every random choice), through the music's own graph
 * and the master limiter, and measured: loudness and its range, the largest step in level, the balance of the bands,
 * repetition (how often a bar is one heard before, the longest stretch with nothing new, the loop it falls into), the
 * melody (how much of the time there is one, how many different bars of it), clashes (melody a semitone over the chord
 * under it, two layers on clashing chords at once) and the cost (render time, sources a second). Each state can be heard
 * as it is now and with each variation (src/audio/musicVar.ts, `?musicvar=` in the game) that touches it.
 * `window.musicLab` is for scripts/music-loop.cjs.
 */
import { APPROACH_TIME } from './approach';
import { endingAt, WHITE_AT } from './ending';
import { BANDS, bandBalance, barPrints, clashes, levelSteps, loudnessRange, melodicVariety, repetition, type Clashes, type Repetition } from './audio/musicMeasure';
import { loudness } from './audio/loudness';
import { masterLimiter } from './audio/masterLimiter';
import { Music } from './audio/music';
import { MUSIC_TRACE, MUSIC_VAR, MUSIC_VARIATIONS, type MusicTraceLog } from './audio/musicVar';
import { prepareSfxTakes, Sfx } from './audio/sfx';
import { defaultMusicSettings, speedOfNumber } from './audio/tempo';
import { BOT_RUN } from './musicLabRun';
import RESULTS from './musicLabResults.json';
import { speedFeel } from './sim/sim';

const RATE = 48000;
const n = speedOfNumber;

interface Plan {
  /** [time, speed m/s], straight lines between */
  speeds: [number, number][];
  hyper?: [number, number][];
  star?: [number, number][];
  muffle?: [number, number][];
  level?: (t: number) => number;
}

export interface State {
  id: string;
  label: string;
  /** where in the game */
  when: string;
  seconds: number;
  plan: () => Plan;
}

/** A wipeout's speeds: down to the new 2 as it rides in, then the climb back as the cruise bot rode it from 2. */
function wipeCycle(): Plan {
  const climb = BOT_RUN.numbers.filter(([t]) => t <= 90);
  const speeds: [number, number][] = [];
  const muffle: [number, number][] = [];
  let t = 0;
  for (let k = 0; k < 3; k++) {
    speeds.push([t, n(1e6)], [t + 30, n(1e6)]);
    const wipe = t + 30;
    muffle.push([wipe, wipe + APPROACH_TIME + 1.4]);
    const back = wipe + APPROACH_TIME + 1.4;
    for (const [ct, num] of climb) speeds.push([back + ct, n(num)]);
    t = back + 90;
  }
  return { speeds, muffle };
}

/** The bot's run (src/musicLabRun.ts). */
function botRun(): Plan {
  return { speeds: BOT_RUN.numbers.map(([t, num]) => [t, n(num)]), hyper: BOT_RUN.hyper, star: BOT_RUN.star };
}

const FOREVER: [number, number] = [0, 1e9];
export const STATES: State[] = [
  { id: 'title', label: 'The title card and the first ride (the city at 2, synthwave at 108)', when: 'title card; after every wipeout', seconds: 240, plan: () => ({ speeds: [[0, n(2)]] }) },
  { id: 'city50', label: 'The city at 50 (synthwave, faster)', when: 'up to 100', seconds: 180, plan: () => ({ speeds: [[0, n(50)]] }) },
  { id: 'gear', label: 'The switch to drum & bass (climbing past 100)', when: 'past 100', seconds: 60, plan: () => ({ speeds: [[0, n(60)], [20, n(60)], [30, n(200)]] }) },
  { id: 'liquid', label: 'Liquid drum & bass, held at a million', when: '100 to a trillion: most of a run', seconds: 300, plan: () => ({ speeds: [[0, n(1e6)]] }) },
  { id: 'wipes', label: 'Liquid, three wipeouts and climbs back (as the bot climbed)', when: 'a run with wipeouts', seconds: 3 * (30 + APPROACH_TIME + 1.4 + 90), plan: wipeCycle },
  { id: 'hyperIn', label: 'Into hyperspace (Liquid, then two bars in)', when: 'riding into the strip', seconds: 60, plan: () => ({ speeds: [[0, 161]], hyper: [[20, 1e9]] }) },
  { id: 'hyper', label: 'Hyperspace (the Sequencer), held', when: 'the mountains, a trillion up', seconds: 300, plan: () => ({ speeds: [[0, 161]], hyper: [FOREVER] }) },
  { id: 'star', label: 'The starfield (the lead), held', when: 'past 10¹³ with arches', seconds: 300, plan: () => ({ speeds: [[0, 161]], hyper: [FOREVER], star: [FOREVER] }) },
  { id: 'hyperOut', label: 'Out of hyperspace, back to Liquid', when: 'falling out of the strip', seconds: 60, plan: () => ({ speeds: [[0, 161]], hyper: [[0, 30]] }) },
  { id: 'ending', label: 'The ending: the music fading as the riser climbs', when: 'reaching 2^53 − 1', seconds: WHITE_AT + 4, plan: () => ({ speeds: [[0, 161]], hyper: [FOREVER], star: [FOREVER], level: (t) => endingAt(Math.max(0, t - 1)).music }) },
  { id: 'run', label: 'A whole run, 15 minutes, as the cruise bot rode it', when: 'everything, in order', seconds: 900, plan: botRun },
];

/** A seeded stand-in for Math.random while the music is laid, so every render of a state is the same. */
function seeded(seed: number): () => number {
  let x = seed >>> 0;
  return () => {
    x = (x + 0x6d2b79f5) >>> 0;
    let t = Math.imul(x ^ (x >>> 15), x | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const SEED = 20261220;

/**
 * Every call the music makes to lay its sound (each node made, each start and stop, each automation and value set, with
 * its numbers), hashed: two renders with the same hash laid exactly the same notes. The proof that the default is
 * unchanged, since the samples themselves differ by a hair from render to render (the browser's reverb runs on threads
 * of its own: about −125 dB).
 */
const calls = { hash: 2166136261, n: 0 };
function note(name: string, args: ArrayLike<unknown>): void {
  let h = calls.hash;
  const text = name + ':' + Array.from(args).map((a) => (typeof a === 'number' ? a.toPrecision(9) : typeof a === 'string' ? a : '')).join(',');
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  calls.hash = h;
  calls.n++;
}
function watchCalls(): () => void {
  calls.hash = 2166136261;
  calls.n = 0;
  const undo: (() => void)[] = [];
  const wrap = (proto: object, name: string) => {
    const was = (proto as Record<string, unknown>)[name] as (...a: unknown[]) => unknown;
    (proto as Record<string, unknown>)[name] = function (this: unknown, ...a: unknown[]) {
      note(name, a);
      return was.apply(this, a);
    };
    undo.push(() => ((proto as Record<string, unknown>)[name] = was));
  };
  for (const m of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'cancelScheduledValues', 'setValueCurveAtTime']) wrap(AudioParam.prototype, m);
  for (const m of ['start', 'stop']) wrap(AudioScheduledSourceNode.prototype, m);
  for (const m of ['createOscillator', 'createGain', 'createBiquadFilter', 'createBufferSource', 'createDelay', 'createWaveShaper', 'createConvolver', 'createStereoPanner', 'createDynamicsCompressor', 'createPeriodicWave']) wrap(BaseAudioContext.prototype, m);
  const setter = (proto: object, prop: string) => {
    const d = Object.getOwnPropertyDescriptor(proto, prop)!;
    Object.defineProperty(proto, prop, { ...d, set(this: unknown, v: unknown) {
      note(prop, [v]);
      d.set!.call(this, v);
    } });
    undo.push(() => Object.defineProperty(proto, prop, d));
  };
  setter(AudioParam.prototype, 'value');
  setter(OscillatorNode.prototype, 'type');
  setter(BiquadFilterNode.prototype, 'type');
  return () => undo.reverse().forEach((u) => u());
}

/**
 * Lay a state's music into an offline context (the game's music graph, the master limiter), with `vars` on, and render
 * it. The music is told the speed every 50 ms and laid 0.35 s ahead, a second at a time as the render reaches it (as the
 * game lays it: laying minutes of notes at once makes the browser's offline graph carry every one of them, many times
 * slower). Math.random is seeded for the whole render, so every render of a state is the same.
 */
async function lay(ctx: OfflineAudioContext, state: State, vars: string[]): Promise<{ music: Music; trace: MusicTraceLog; buffer: AudioBuffer; calls: string }> {
  const plan = state.plan();
  const master = ctx.createGain();
  const lim = masterLimiter(ctx);
  master.connect(lim.input);
  lim.output.connect(ctx.destination);
  const musicBus = ctx.createGain();
  musicBus.connect(master);
  const random = Math.random;
  const trace: MusicTraceLog = { notes: [], bars: [] };
  const unwatch = watchCalls();
  Math.random = seeded(SEED);
  MUSIC_VAR.on = new Set(vars);
  MUSIC_TRACE.log = trace;
  try {
    const m = new Music(ctx, musicBus);
    m.settings = defaultMusicSettings();
    m.dnbEnabled = true;
    m.reseed(SEED);
    m.leadSeed = SEED;
    const speedAt = (t: number) => {
      const p = plan.speeds;
      if (t <= p[0][0]) return p[0][1];
      for (let i = 1; i < p.length; i++) if (t <= p[i][0]) return p[i - 1][1] + ((t - p[i - 1][0]) / (p[i][0] - p[i - 1][0] || 1)) * (p[i][1] - p[i - 1][1]);
      return p[p.length - 1][1];
    };
    const inside = (spans: [number, number][] | undefined, t: number) => !!spans?.some(([a, b]) => t >= a && t < b);
    // (one suspension a render quantum, running every cue due then)
    const cues = new Map<number, (() => void)[]>();
    const at = (t: number, fn: () => void) => {
      const frame = Math.max(0, Math.round((t * RATE) / 128));
      if (frame === 0) return fn();
      if (!cues.has(frame)) {
        cues.set(frame, []);
        void ctx.suspend((frame * 128) / RATE).then(() => {
          for (const run of cues.get(frame) ?? []) run();
          void ctx.resume();
        });
      }
      cues.get(frame)!.push(fn);
    };
    const dt = 0.05;
    const steps = Math.ceil(state.seconds / dt);
    // the muffle after a wipeout, on the frame it changes
    let muffled = false;
    for (let i = 0; i < steps; i++) {
      const t = i * dt;
      if (inside(plan.muffle, t) !== muffled) {
        muffled = !muffled;
        const on = muffled;
        at(Math.max(128 / RATE, t), () => m.setMuffled(on));
      }
    }
    let v = speedAt(0);
    m.setSpeed(v);
    m.setEnergy(Math.min(1, speedFeel(v)));
    m.begin(0.05);
    let i = 0;
    const chunk = (until: number) => {
      for (; i < steps && i * dt < until - 1e-9; i++) {
        const t = i * dt;
        const want = speedAt(t);
        v += (want - v) * (1 - Math.exp(-dt / (want > v ? 0.5 : 0.3)));
        m.setSpeed(v);
        m.setEnergy(Math.min(1, speedFeel(v)));
        m.setHyperspace(inside(plan.hyper, t));
        m.setStarfield(inside(plan.star, t));
        m.scheduleUntil(t + 0.35);
      }
    };
    for (let k = 0; k < state.seconds; k++) at(k, () => chunk(k + 1));
    if (plan.level) for (let t = 0; t < state.seconds; t += 0.05) musicBus.gain.setValueAtTime(plan.level(t), t);
    const buffer = await ctx.startRendering();
    return { music: m, trace, buffer, calls: calls.hash.toString(16).padStart(8, '0') + '/' + calls.n };
  } finally {
    unwatch();
    Math.random = random;
    MUSIC_VAR.on = new Set();
    MUSIC_TRACE.log = null;
  }
}

export interface Measures {
  state: string;
  vars: string[];
  seconds: number;
  integrated: number;
  momentaryMax: number;
  /** the loudness range, LU */
  range: number;
  /** the largest step in loudness from one second to the next, LU */
  step: number;
  peak: number;
  bands: number[];
  rep: Repetition;
  /** share of bars with a melody (the hook or the starfield lead) */
  melody: number;
  /** distinct bars of melody a minute */
  melodyVariety: number;
  clash: Clashes;
  /** render time for a second of music, ms (Chromium, this machine), and sound sources made a second */
  msPerSec: number;
  sourcesPerSec: number;
  /** a hash of every call the music made to lay it, and how many (the same hash: exactly the same notes laid) */
  hash: string;
  /** the level of each 50 ms, dB (to compare two renders: the samples differ by about −125 dB from render to render) */
  blocks: number[];
}

/** How close two bars' prints must be to count as one bar heard again (calibrated on the drum & bass's exact 32-bar loop). */
export const SAME_BAR = 0.06;

const renders = new Map<string, { buffer: AudioBuffer; m: Measures }>();

function blockLevels(L: Float32Array, R: Float32Array): number[] {
  const w = Math.round(RATE * 0.05);
  const out: number[] = [];
  for (let a = 0; a + w <= L.length; a += w) {
    let p = 0;
    for (let i = a; i < a + w; i++) p += L[i] * L[i] + R[i] * R[i];
    out.push(Math.round(10 * Math.log10(1e-12 + p / (2 * w)) * 1e4) / 1e4);
  }
  return out;
}

export async function render(stateId: string, vars: string[] = []): Promise<{ buffer: AudioBuffer; m: Measures }> {
  const key = `${stateId}|${[...vars].sort().join(',')}`;
  const had = renders.get(key);
  if (had) return had;
  const state = STATES.find((s) => s.id === stateId)!;
  const ctx = new OfflineAudioContext({ numberOfChannels: 2, length: Math.ceil(state.seconds * RATE), sampleRate: RATE });
  const t0 = performance.now();
  const { music, trace, buffer, calls: callHash } = await lay(ctx, state, vars);
  const ms = performance.now() - t0;
  const cost = music.readCost(1e9);
  const L = buffer.getChannelData(0);
  const R = buffer.getChannelData(1);
  const mono = new Float32Array(L.length);
  for (let i = 0; i < L.length; i++) mono[i] = 0.5 * (L[i] + R[i]);
  const loud = loudness([L, R], RATE);
  const bars = trace.bars.filter((b) => b.end <= state.seconds).map((b): [number, number] => [b.t, b.end]);
  const minutes = state.seconds / 60;
  const mv = melodicVariety(trace, minutes);
  const m: Measures = {
    state: stateId, vars, seconds: state.seconds,
    integrated: loud.integrated, momentaryMax: loud.momentaryMax, range: loudnessRange(loud.momentary), step: levelSteps(loud.momentary), peak: loud.peak,
    bands: bandBalance(mono, RATE),
    rep: repetition(barPrints(mono, RATE, bars), bars, SAME_BAR),
    melody: bars.length ? mv.barsWithMelody / bars.length : 0,
    melodyVariety: mv.distinctPerMin,
    clash: clashes(trace, minutes),
    // (readCost divides the sources made by the time since it began counting, 0: read at 1e9 s, times 1e9 is the count)
    msPerSec: ms / state.seconds, sourcesPerSec: (cost.sourcesPerSec * 1e9) / state.seconds,
    hash: callHash,
    blocks: blockLevels(L, R),
  };
  const result = { buffer, m };
  renders.set(key, result);
  return result;
}

// --- The effects the music is set against (their bands) ------------------------------------------------------------------

const EFFECTS: [string, (s: Sfx) => void][] = [
  ['Lane change', (s) => s.lane(50)],
  ['A near miss', (s) => s.nearMiss()],
  ['A smash', (s) => s.smash(1.45)],
  ['A lane change, as light', (s) => s.laneLight(1)],
  ['Obliterating a block', (s) => s.obliterate(0.6)],
];
let takes: Promise<void> | null = null;
export async function effectBands(): Promise<{ label: string; bands: number[]; loudest: number }[]> {
  await (takes ??= prepareSfxTakes('batches'));
  const out = [];
  for (const [label, play] of EFFECTS) {
    const ctx = new OfflineAudioContext({ numberOfChannels: 2, length: RATE * 1.5, sampleRate: RATE });
    const g = ctx.createGain();
    g.connect(ctx.destination);
    const sfx = new Sfx(ctx, g);
    sfx.front = g;
    play(sfx);
    const b = await ctx.startRendering();
    const mono = new Float32Array(b.length);
    for (let i = 0; i < b.length; i++) mono[i] = 0.5 * (b.getChannelData(0)[i] + b.getChannelData(1)[i]);
    out.push({ label, bands: bandBalance(mono, RATE, 2048), loudest: loudness([b.getChannelData(0), b.getChannelData(1)], RATE).momentaryMax });
  }
  return out;
}

// --- The page -----------------------------------------------------------------------------------------------------------

let live: AudioContext | null = null;
let playing: AudioBufferSourceNode | null = null;
function hear(buffer: AudioBuffer, from = 0): void {
  live ??= new AudioContext();
  void live.resume();
  playing?.stop();
  const src = live.createBufferSource();
  src.buffer = buffer;
  src.connect(live.destination);
  src.start(0, from);
  playing = src;
}
function stop(): void {
  playing?.stop();
  playing = null;
}

const fmt = (x: number, d = 1) => (isFinite(x) ? x.toFixed(d) : '–');
const pct = (x: number) => `${Math.round(x * 100)}%`;

/** The measures as a short line of cells. */
function cellsOf(m: Measures): string {
  return [
    `${fmt(m.integrated)} LUFS`,
    `${fmt(m.range)} LU`,
    `${fmt(m.step)} LU`,
    `${pct(m.rep.repeated)}`,
    `${fmt(m.rep.longestNothingNew, 0)} s`,
    fmt(m.rep.newness, 2),
    `${pct(m.melody)}`,
    `${fmt(m.melodyVariety)}`,
    `${fmt(m.clash.harshPerMin)} s`,
    `${fmt(m.clash.layerClashPerMin)} s`,
    `${fmt(m.msPerSec, 0)} ms`,
  ].map((c) => `<td>${c}</td>`).join('');
}
const HEAD = ['Loudness', 'Range', 'Largest step', 'Bars heard before', 'Longest with nothing new', 'How new each bar is', 'With a melody', 'Melody bars a minute', 'Melody clashing, a minute', 'Layers clashing, a minute', 'Render a second'];
const TIPS = [
  'integrated, LUFS (the sound review: about −15 in every state)',
  'loudness range (EBU), LU: how much the level moves',
  'the largest change in loudness from one second to the next, LU',
  'share of bars as close to a bar heard earlier as the drum & bass’s exact repeats are',
  'the longest stretch of bars all heard before, seconds',
  'each bar’s distance from the nearest bar heard before it, on average (more is more varied; the melody, chords and drums all count)',
  'share of bars with the hook or the starfield lead in them',
  'different bars of melody (notes and places) a minute',
  'seconds a minute of melody a semitone above a note of the chord under it',
  'seconds a minute the city’s chord and hyperspace’s are unrelated chords heard at once, at a crossing',
  'Chromium’s offline render time for a second of music on this machine (a phone is several times slower)',
];

declare global {
  interface Window {
    musicLab: unknown;
  }
}

/**
 * The variations ranked by how much they matter (docs/SOUND-REVIEW.md, *Music*): where to hear each against now, from
 * where in the render, and what the loop measured.
 */
export const RANKED: { name: string; state: string; from: number; finding: string; measured: string }[] = [
  { name: 'hookall', state: 'liquid', from: 0, finding: 'Liquid, most of a run, has a melody in a tenth of its bars', measured: 'a melody in 10% → 19% of bars; how new each bar is +12%; longest with nothing new 10 → 6 s' },
  { name: 'hookfirst', state: 'gear', from: 18, finding: 'the smaller step: the hook with the drop, not 16 bars after it', measured: 'a melody in 12% → 18% of bars after the switch; 10% → 12% held' },
  { name: 'starfit', state: 'star', from: 0, finding: 'the starfield lead holds a minor ninth over its chord (C over Em, F over Am)', measured: 'the lead’s clashes 1.4 → 0 s a minute; a little less varied (how new each bar is −2.5%)' },
  { name: 'crossfit', state: 'hyperIn', from: 15, finding: 'into hyperspace, two unrelated chords at once for two bars', measured: 'two chords at once 1.4 → 0 s a minute' },
  { name: 'seqvary', state: 'star', from: 0, finding: 'hyperspace and the starfield go round a short loop', measured: 'how new each bar is +9%; the starfield’s longest with nothing new 26 → 20 s' },
  { name: 'liquidvary', state: 'liquid', from: 40, finding: 'Liquid over long runs (weakest)', measured: 'how new each bar is +4%; the rest unchanged' },
];

function buildRanked(): void {
  const root = document.getElementById('ranked');
  if (!root) return;
  const sec = document.createElement('section');
  sec.className = 'card';
  sec.innerHTML = '<h2>The proposals, ranked</h2><p class=when>Each against the music now, on the state it matters most in. In the game: <code>?musicvar=name</code>.</p><div class=scroll><table><tbody></tbody></table></div>';
  const body = sec.querySelector('tbody')!;
  RANKED.forEach((r, i) => {
    const v = MUSIC_VARIATIONS.find((x) => x.name === r.name);
    const state = STATES.find((x) => x.id === r.state);
    if (!v || !state) return;
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${i + 1}</td><td><b></b><small></small></td><td><button data-v="">Now</button> <button data-v="1">Proposed</button></td>`;
    tr.querySelector('b')!.textContent = `${v.title} (?musicvar=${v.name})`;
    tr.querySelector('small')!.textContent = `${r.finding}. Measured: ${r.measured}. Heard on: ${state.label}, from ${r.from} s.`;
    tr.querySelectorAll('button').forEach((b) => {
      b.onclick = async () => {
        const was = b.textContent;
        b.textContent = '…';
        const { buffer } = await render(state.id, b.dataset.v ? [v.name] : []);
        hear(buffer, r.from);
        b.textContent = was;
      };
    });
    body.append(tr);
  });
  root.append(sec);
}

function build(): void {
  buildRanked();
  const root = document.getElementById('states');
  if (!root) return;
  for (const state of STATES) {
    const sec = document.createElement('section');
    sec.className = 'card';
    const vars = MUSIC_VARIATIONS.filter((v) => VAR_STATES[v.name]?.includes(state.id));
    sec.innerHTML = `<h2></h2><p class=when></p><div class=scroll><table><thead><tr><th></th><th>Version</th>${HEAD.map((h, i) => `<th title="${TIPS[i]}">${h}</th>`).join('')}</tr></thead><tbody></tbody></table></div>`;
    sec.querySelector('h2')!.textContent = state.label;
    sec.querySelector('.when')!.textContent = `${state.when} · ${Math.round(state.seconds)} s rendered`;
    const body = sec.querySelector('tbody')!;
    for (const v of [null, ...vars]) {
      const tr = document.createElement('tr');
      tr.className = v ? 'var' : 'now';
      // (the loop's own measures, scripts/music-loop.cjs --write, until this page renders it again)
      const kept = (RESULTS as unknown as Record<string, Measures>)[`${state.id}|${v ? v.name : ''}`];
      tr.innerHTML = `<td><button class=play aria-label="Play">▶</button></td><td><b></b><small></small></td>${kept ? cellsOf(kept) : HEAD.map(() => '<td></td>').join('')}`;
      tr.querySelector('b')!.textContent = v ? v.title : 'Now';
      tr.querySelector('small')!.textContent = v ? `?musicvar=${v.name} · ${v.what}` : 'as the game plays it';
      const button = tr.querySelector('button')!;
      button.onclick = async () => {
        if (button.textContent === '■') {
          stop();
          button.textContent = '▶';
          return;
        }
        document.querySelectorAll<HTMLButtonElement>('button.play').forEach((b) => (b.textContent = '▶'));
        button.textContent = '…';
        const { buffer, m } = await render(state.id, v ? [v.name] : []);
        const cells = tr.querySelectorAll('td');
        cells.forEach((c, i) => i >= 2 && c.remove());
        tr.insertAdjacentHTML('beforeend', cellsOf(m));
        hear(buffer, Number((document.getElementById('from') as HTMLInputElement | null)?.value || 0) % state.seconds);
        button.textContent = '■';
      };
      body.append(tr);
    }
    root.append(sec);
  }
}

/**
 * Which states each variation changes (the lab offers it there). Filled in by the variations as they are written
 * (src/audio/musicVar.ts).
 */
export const VAR_STATES: Record<string, string[]> = {
  hookall: ['gear', 'liquid', 'wipes', 'run'],
  hookfirst: ['gear', 'liquid', 'wipes', 'run'],
  crossfit: ['hyperIn', 'run'],
  starfit: ['star', 'run'],
  seqvary: ['hyper', 'star', 'run'],
  liquidvary: ['liquid', 'wipes', 'run'],
};

window.musicLab = {
  states: () => STATES.map(({ id, label, seconds }) => ({ id, label, seconds })),
  variations: () => MUSIC_VARIATIONS.map((v) => ({ ...v, states: VAR_STATES[v.name] ?? [] })),
  measure: async (state: string, vars: string[] = []) => (await render(state, vars)).m,
  /** render a state twice afresh: how far apart the two are (the browser's reverb runs on its own threads) */
  twice: async (state: string, vars: string[] = []) => {
    const a = (await render(state, vars)).buffer;
    renders.clear();
    const b = (await render(state, vars)).buffer;
    let most = 0, diff = 0, sig = 0;
    for (let c = 0; c < 2; c++) {
      const x = a.getChannelData(c), y = b.getChannelData(c);
      for (let i = 0; i < x.length; i++) {
        const d = x[i] - y[i];
        most = Math.max(most, Math.abs(d));
        diff += d * d;
        sig += x[i] * x[i];
      }
    }
    return { most, belowDb: 10 * Math.log10(diff / sig) };
  },
  effectBands,
  bands: BANDS.map((b) => b[0]),
  /** a stretch of a render as 16-bit PCM WAV bytes (base64), for listening outside the page */
  wav: async (state: string, vars: string[] = [], from = 0, seconds = 30) => {
    const { buffer } = await render(state, vars);
    const a = Math.floor(from * RATE), b = Math.min(buffer.length, a + Math.floor(seconds * RATE));
    const len = b - a;
    const bytes = new DataView(new ArrayBuffer(44 + len * 4));
    const s = (o: number, t: string) => [...t].forEach((c, i) => bytes.setUint8(o + i, c.charCodeAt(0)));
    s(0, 'RIFF'); bytes.setUint32(4, 36 + len * 4, true); s(8, 'WAVEfmt '); bytes.setUint32(16, 16, true); bytes.setUint16(20, 1, true);
    bytes.setUint16(22, 2, true); bytes.setUint32(24, RATE, true); bytes.setUint32(28, RATE * 4, true); bytes.setUint16(32, 4, true); bytes.setUint16(34, 16, true);
    s(36, 'data'); bytes.setUint32(40, len * 4, true);
    const L = buffer.getChannelData(0), R = buffer.getChannelData(1);
    for (let i = 0; i < len; i++) {
      bytes.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[a + i])) * 32767, true);
      bytes.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[a + i])) * 32767, true);
    }
    let bin = '';
    const u = new Uint8Array(bytes.buffer);
    for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode(...u.subarray(i, i + 0x8000));
    return btoa(bin);
  },
};
build();
