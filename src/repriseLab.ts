/**
 * The city reprise lab (reprise.html; Ed, 2026-12-13: "I'd like to explore reprising the city melody in starfield, but
 * minor and sped up, and in the lead synth sound. Do you think that might work?", then "Make a few variations of all these
 * ideas in a new music lab"): each variation played as a pair, a few bars of the city's synthwave with the hook it makes
 * (music.ts makeHook), then hyperspace and the starfield lead reprising that hook (starLead.ts reprisePhrase), with the
 * whisper over it as in play. Choices for which hook, its colour, how it repeats, climbs and resolves in the lead's phrases, its shape (the hook recast) and how much space, where it plays and the
 * sound; "Copy settings" gives them as one line. Lab only: the game plays no reprise until Ed picks.
 *
 * Built two ways: on the site (reprise.html, the whisper's lines fetched from whisper/), and as one self-contained file
 * (`vite build --mode repriselab`, dist-repriselab/reprise.html, the first twenty lines built in) to open anywhere.
 */
import { Am } from './audio/harmony';
import { masterLimiter } from './audio/masterLimiter';
import { Music } from './audio/music';
import { noteName, REPRISE_COLOURS, REPRISE_REPEATS, REPRISE_CLIMBS, REPRISE_RESOLVES, REPRISE_SHAPES, REPRISE_SPACES, REPRISE_PLACES, hookNotes, STAR_TAKES } from './audio/starLead';
import { HOUSE_BEATS, HouseKit, houseCost } from './audio/houseBeat';
import { defaultMusicSettings, type StarLeadSound } from './audio/tempo';
import { gapFor, Whisper } from './audio/whisper';

const $ = (id: string) => document.getElementById(id)!;
const STORE = 'nightfactor.reprise.v6';

/** The choices (each a row of buttons). */
interface Choices {
  reprise: number;
  from: number;
  colour: number;
  repeat: number;
  shape: number;
  space: number;
  climb: number;
  resolve: number;
  place: number;
  house: number;
  sound: number;
  cityBars: number;
}
const SOUNDS: [StarLeadSound, string][] = [['harsh', "Ed's lead (harsh)"], ['bright', 'Bright'], ['raw', 'Raw']];
const CITY_BARS = [4, 8, 16];
const ROWS: [keyof Choices, string, string[]][] = [
  ['reprise', 'Starfield plays', ['The generated melody (as now)', 'The reprise']],
  ['from', 'Which hook', ['The one the city just played', 'A fresh one from the same generator']],
  ['colour', 'Colour', REPRISE_COLOURS],
  ['repeat', 'How it repeats', REPRISE_REPEATS],
  ['climb', 'How it climbs', REPRISE_CLIMBS],
  ['resolve', 'How it resolves', REPRISE_RESOLVES],
  ['shape', 'Its shape', REPRISE_SHAPES],
  ['space', 'How much space', REPRISE_SPACES],
  ['place', 'Where', REPRISE_PLACES],
  ['house', 'House beat', HOUSE_BEATS.map((b) => b.name)],
  ['sound', 'Sound', SOUNDS.map((s) => s[1])],
  ['cityBars', 'City bars first', CITY_BARS.map(String)],
];
/** A variation the lab auditions: its shape (or how the note repeats), how much space, how it climbs and resolves. */
interface Variation {
  /** the house beat under it (0 the starfield's own drums) */
  house?: number;
  repeat: number;
  shape: number;
  space: number;
  climb: number;
  resolve: number;
}
const kept: Variation[] = [];
const choices: Choices = { reprise: 1, from: 0, colour: 1, repeat: 0, shape: 0, space: 0, climb: 0, resolve: 0, place: 3, house: 0, sound: 0, cityBars: 0 };
try {
  const saved = JSON.parse(localStorage.getItem(STORE) || '{}');
  if (Array.isArray(saved.kept)) kept.push(...saved.kept);
  delete saved.kept;
  Object.assign(choices, saved);
} catch {
  /* private window: the defaults */
}

$('choices').innerHTML = ROWS.map(
  ([k, label, names]) =>
    `<div class="choice"><span>${label}</span><div class="opts">${names.map((n, i) => `<button data-k="${k}" data-v="${i}">${n}</button>`).join('')}</div></div>`,
).join('');
$('choices').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-k]');
  if (!b) return;
  choices[b.dataset.k as keyof Choices] = Number(b.dataset.v);
  sync();
  // (the beat chosen here as in the main card: kept with the variation playing)
  if (b.dataset.k === 'house') {
    const v = queue[at];
    if (v) v.house = choices.house;
    showVariation();
  }
});

/** The choices into the takes (in place: the music lays each bar 0.35 s ahead, so a change is heard from the next bar). */
function sync(): void {
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-k]')) b.setAttribute('aria-pressed', String(choices[b.dataset.k as keyof Choices] === Number(b.dataset.v)));
  for (const [sound] of SOUNDS) {
    Object.assign(STAR_TAKES[sound as Exclude<StarLeadSound, 'off'>], {
      reprise: choices.reprise,
      repriseFrom: choices.from,
      repriseColour: choices.colour,
      repriseRepeat: choices.repeat,
      repriseShape: choices.shape,
      repriseSpace: choices.space,
      repriseClimb: choices.climb,
      repriseResolve: choices.resolve,
      reprisePlace: choices.place,
    });
  }
  if (music) music.settings = { ...music.settings, starLead: SOUNDS[choices.sound][0] };
  ($('json') as HTMLTextAreaElement).value = JSON.stringify({
    kept: kept.map((v) => ({ ...v, name: nameOf(v) })),
    reprise: {
      on: !!choices.reprise,
      hook: ROWS[1][2][choices.from],
      colour: REPRISE_COLOURS[choices.colour],
      repeat: REPRISE_REPEATS[choices.repeat],
      shape: REPRISE_SHAPES[choices.shape],
      space: REPRISE_SPACES[choices.space],
      climb: REPRISE_CLIMBS[choices.climb],
      resolve: REPRISE_RESOLVES[choices.resolve],
      where: REPRISE_PLACES[choices.place],
      house: HOUSE_BEATS[choices.house].name,
      sound: SOUNDS[choices.sound][0],
      settings: { reprise: choices.reprise, repriseFrom: choices.from, repriseColour: choices.colour, repriseRepeat: choices.repeat, repriseShape: choices.shape, repriseSpace: choices.space, repriseClimb: choices.climb, repriseResolve: choices.resolve, reprisePlace: choices.place },
    },
  });
  try {
    localStorage.setItem(STORE, JSON.stringify({ ...choices, kept }));
  } catch {
    /* fine */
  }
}
$('copyBtn').addEventListener('click', async () => {
  const text = ($('json') as HTMLTextAreaElement).value;
  try {
    await navigator.clipboard.writeText(text);
    $('copied').textContent = 'Copied. Paste it into the chat.';
  } catch {
    ($('json') as HTMLTextAreaElement).select();
    $('copied').textContent = 'Selected: copy it with your device, then paste it into the chat.';
  }
});

// --- The pair: the city, then the starfield ------------------------------------------------------

let ctx: AudioContext | null = null;
/** the house beat's kit, and the hyperspace bars it has been laid under this run */
let kit: HouseKit | null = null;
const housed = new Set<number>();
let master: GainNode | null = null;
let music: Music | null = null;
let whisper: Whisper | null = null;
let analyser: AnalyserNode | null = null;
let voiceOn = true;
let seed = (Math.random() * 0xffffffff) >>> 0;
let crossAt = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

function sound(): void {
  if (ctx) return;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  ctx = new Ctor({ latencyHint: 'playback' });
  master = ctx.createGain();
  const lim = masterLimiter(ctx);
  master.connect(lim.input);
  lim.output.connect(ctx.destination);
  analyser = ctx.createAnalyser();
  analyser.fftSize = 4096;
  analyser.smoothingTimeConstant = 0.7;
  lim.output.connect(analyser);
  whisper = new Whisper(ctx, master);
  kit = new HouseKit(ctx, master);
  whisper.setHyperspace(true);
  whisper.setMuted(!voiceOn);
  void readAloud();
  requestAnimationFrame(draw);
}

/** A fresh run from `seed`: the city's synthwave past its intro, then, after the city bars, hyperspace and the starfield. */
function playPair(): void {
  sound();
  if (!ctx || !master) return;
  void ctx.resume();
  if (timer) clearTimeout(timer);
  if (music) {
    music.stop();
    try {
      music.out.disconnect();
    } catch {
      /* already */
    }
  }
  const m = new Music(ctx, master);
  m.settings = { ...defaultMusicSettings(), starLead: SOUNDS[choices.sound][0] };
  // (the synthwave gear alone in the city, as the game plays it below the number 100)
  m.dnbEnabled = false;
  m.reseed(seed);
  m.leadSeed = seed ^ 0x9e3779b9;
  m.skipIntro();
  m.setSpeed(28);
  m.setEnergy(0.8);
  m.start();
  music = m;
  housed.clear();
  $('hint').hidden = true;
  $('where').textContent = 'City · 108 beats a minute';
  $('where').classList.remove('star');
  $('hook').textContent = "The city's hook appears here once it plays.";
  const bars = CITY_BARS[choices.cityBars] ?? 8;
  crossAt = ctx.currentTime + (bars * 4 * 60) / 108;
  timer = setTimeout(() => {
    m.setSpeed(161);
    m.setEnergy(1);
    m.setHyperspace(true);
    m.setStarfield(true);
    $('where').textContent = 'Into hyperspace · the starfield lead in two bars';
    $('where').classList.add('star');
  }, ((bars * 4 * 60) / 108) * 1000);
}
$('play').addEventListener('click', playPair);
$('same').addEventListener('click', playPair);
$('fresh').addEventListener('click', () => {
  seed = (Math.random() * 0xffffffff) >>> 0;
  playPair();
});
$('voice').addEventListener('click', () => {
  voiceOn = !voiceOn;
  whisper?.setMuted(!voiceOn);
  $('voice').setAttribute('aria-pressed', String(voiceOn));
  $('voice').textContent = voiceOn ? 'Whisper on' : 'Whisper off';
});

/** The hook the city played, as it played it over A minor: its notes by name and its rhythm in sixteenths. */
function showHook(): void {
  const hook = music?.hooksHeard[music.hooksHeard.length - 1];
  if (!hook) return;
  const notes = hookNotes(hook, Am).map(noteName);
  $('hook').innerHTML = `The city's hook: <b>${notes.join(' · ')}</b> on sixteenths ${hook.rhythm.join(', ')} of the bar${choices.from === 1 ? ' (the reprise plays a fresh one instead)' : ''}.`;
}

/** The whisper's lines, one after another with the game's gaps: built in (the single file) or fetched from the site. */
async function readAloud(): Promise<void> {
  let lines: Map<string, ArrayBuffer> | null = null;
  if (import.meta.env.MODE === 'repriselab') lines = (await import('./whisperLabLines')).embedded;
  const ids = lines ? [...lines.keys()].sort() : Array.from({ length: 20 }, (_, i) => `l${String(i + 1).padStart(3, '0')}`);
  for (let i = 0; ; i = (i + 1) % ids.length) {
    if (!ctx || !whisper) return;
    try {
      const bytes = lines ? lines.get(ids[i])!.slice(0) : await (await fetch(`whisper/${ids[i]}.m4a`)).arrayBuffer();
      const buf = await ctx.decodeAudioData(bytes);
      await waitAudio(i === 0 ? 3 : gapFor(20261213, i));
      whisper.playNow(ids[i], buf);
      await waitAudio(0.4 + buf.duration / 2 ** (whisper.pitch / 1200));
    } catch {
      await waitAudio(5);
    }
  }
}
function waitAudio(seconds: number): Promise<void> {
  const until = (ctx?.currentTime ?? 0) + seconds;
  return new Promise((done) => {
    const tick = () => (!ctx || ctx.currentTime >= until ? done() : setTimeout(tick, 100));
    tick();
  });
}

// --- The screen ---------------------------------------------------------------------------------

const canvas = $('scope') as HTMLCanvasElement;
const g = canvas.getContext('2d')!;
let bins: Float32Array<ArrayBuffer> | null = null;
function draw(): void {
  requestAnimationFrame(draw);
  if (!analyser || !ctx) return;
  showHook();
  tickVariations();
  if (music && ctx.currentTime > crossAt + 4 && music.playingAt(ctx.currentTime).hyper === 'on') $('where').textContent = 'Starfield · 167.5 beats a minute';
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = canvas.clientWidth;
  const H = canvas.clientHeight;
  if (canvas.width !== Math.round(W * dpr)) canvas.width = Math.round(W * dpr);
  if (canvas.height !== Math.round(H * dpr)) canvas.height = Math.round(H * dpr);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  if (!bins) bins = new Float32Array(analyser.frequencyBinCount);
  analyser.getFloatFrequencyData(bins);
  const lo = Math.log(60);
  const hi = Math.log(16000);
  const x = (f: number) => ((Math.log(f) - lo) / (hi - lo)) * W;
  const y = (db: number) => H - 14 - Math.max(0, Math.min(1, (db + 100) / 80)) * (H - 44);
  g.fillStyle = '#9aa6c8';
  g.font = '500 13px "Red Hat Text", sans-serif';
  for (const f of [100, 300, 1000, 3000, 10000]) g.fillText(f >= 1000 ? `${f / 1000}k` : String(f), x(f) + 3, H - 4);
  const nyq = ctx.sampleRate / 2;
  g.beginPath();
  g.moveTo(0, H);
  let sum = 0;
  for (let px = 0; px <= W; px += 2) {
    const f = Math.exp(lo + (px / W) * (hi - lo));
    const i = Math.min(bins.length - 1, Math.round((f / nyq) * bins.length));
    g.lineTo(px, y(bins[i]));
  }
  for (let i = 0; i < bins.length; i++) sum += 10 ** (bins[i] / 10);
  g.lineTo(W, H);
  g.closePath();
  const star = $('where').classList.contains('star');
  g.fillStyle = star ? 'rgba(79,224,208,0.22)' : 'rgba(242,177,60,0.2)';
  g.fill();
  g.strokeStyle = star ? '#4fe0d0' : '#f2b13c';
  g.lineWidth = 1.5;
  g.stroke();
  $('db').textContent = `${(10 * Math.log10(sum + 1e-12)).toFixed(0)} dB`;
}

sync();

// --- Variations: one a set, Keep or Drop, more like the keeps --------------------------------------

function keyOf(v: Variation): string {
  return `${v.repeat}.${v.climb}.${v.resolve}.${v.shape ?? 0}.${v.space ?? 0}.${v.house ?? 0}`;
}
function nameOf(v: Variation): string {
  const shape = v.shape ?? 0;
  const space = v.space ?? 0;
  const beat = v.house ? `Beat: ${HOUSE_BEATS[v.house].name}` : '';
  return [shape ? REPRISE_SHAPES[shape] : REPRISE_REPEATS[v.repeat], space ? REPRISE_SPACES[space] : '', REPRISE_CLIMBS[v.climb], REPRISE_RESOLVES[v.resolve], beat].filter(Boolean).join(' · ');
}
const heard = new Set<string>();
const dropped = new Set<string>();
let queue: Variation[] = [];
let at = 0;
let hold = false;
let setSwitched = -1;
const rand = (n: number) => Math.floor(Math.random() * n);

/**
 * A mix (Ed, 2026-12-14: "introduce variations with more rests and entirely quiet phrases. Make variations more
 * varied"): every shape once (the hook recast eight ways, and the repeated note), in a random order, each with a random
 * amount of space (full to barest), climb and resolve, and for the repeated note a random pattern, not heard yet.
 */
function mix(): Variation[] {
  const order = REPRISE_SHAPES.map((_, i) => i).sort(() => Math.random() - 0.5);
  const spaces = REPRISE_SPACES.map((_, i) => i).sort(() => Math.random() - 0.5);
  return order.map((shape, k) => {
    for (let tries = 0; ; tries++) {
      const v = {
        shape,
        space: tries < 10 ? spaces[k % spaces.length] : rand(REPRISE_SPACES.length),
        repeat: shape ? 0 : rand(REPRISE_REPEATS.length),
        climb: tries < 20 ? rand(REPRISE_CLIMBS.length) : 0,
        resolve: rand(REPRISE_RESOLVES.length),
        // (Ed, 2026-12-14: "I don't see any beat options": half the mix over a house beat, the rest over the starfield's own drums)
        house: k % 2 === 0 ? 1 + ((k / 2 + rand(HOUSE_BEATS.length - 1)) % (HOUSE_BEATS.length - 1)) : 0,
      };
      if (tries > 40 || (!heard.has(keyOf(v)) && !queue.some((q) => keyOf(q) === keyOf(v)))) return v;
    }
  });
}

/** Like the keeps: each a kept one with one of its parts changed (shape, space, climb, resolve), not heard yet. */
function moreLike(): Variation[] {
  const out: Variation[] = [];
  for (let tries = 0; out.length < 6 && tries < 300; tries++) {
    const base = kept[rand(kept.length)];
    const v = { ...base };
    const part = rand(6);
    if (part === 0) {
      if (v.shape) v.shape = 1 + rand(REPRISE_SHAPES.length - 1);
      else v.repeat = rand(REPRISE_REPEATS.length);
    } else if (part === 1) v.climb = rand(REPRISE_CLIMBS.length);
    else if (part === 2) v.resolve = rand(REPRISE_RESOLVES.length);
    else if (part === 3) v.space = rand(REPRISE_SPACES.length);
    else if (part === 4) v.house = rand(HOUSE_BEATS.length);
    else v.shape = rand(REPRISE_SHAPES.length);
    const k = keyOf(v);
    if (!heard.has(k) && !dropped.has(k) && !out.some((o) => keyOf(o) === k) && !queue.slice(at + 1).some((q) => keyOf(q) === k)) out.push(v);
  }
  return out;
}

function current(): Variation {
  return queue[at];
}

/** Play `v` from the next bar: into the choices and the takes. */
function apply(v: Variation): void {
  choices.repeat = v.repeat;
  choices.shape = v.shape ?? 0;
  choices.space = v.space ?? 0;
  choices.house = v.house ?? 0;
  choices.climb = v.climb;
  choices.resolve = v.resolve;
  choices.reprise = 1;
  choices.place = 3;
  heard.add(keyOf(v));
  sync();
  showVariation();
}

function advance(): void {
  if (hold) {
    hold = false;
    $('again').setAttribute('aria-pressed', 'false');
    return;
  }
  at++;
  if (at >= queue.length) queue.push(...(kept.length ? moreLike() : []), ...mix());
  apply(current());
}

function showVariation(): void {
  $('beatRow').innerHTML = HOUSE_BEATS.map((b, i) => `<button data-beat="${i}" aria-pressed="${choices.house === i}">${i ? b.name : 'Off'}</button>`).join('');
  const v = current();
  $('vnum').textContent = `Variation ${at + 1}${kept.some((k) => keyOf(k) === keyOf(v)) ? ' · kept' : dropped.has(keyOf(v)) ? ' · dropped' : ''}`;
  $('vname').textContent = nameOf(v);
  const left = queue.length - at - 1;
  $('left').textContent = left ? `${left} more queued` : 'The next is made when this one ends';
  $('keptN').textContent = kept.length ? `(${kept.length})` : '';
  $('kept').innerHTML = kept.length
    ? kept.map((k, i) => `<li>${nameOf(k)}<button data-play="${i}">Play next</button><button data-unkeep="${i}">Remove</button></li>`).join('')
    : '<li class="dim">Nothing yet: press Keep while one you like is playing.</li>';
}

$('setbar').innerHTML = Array.from({ length: 16 }, (_, i) => `<i class="${i % 4 === 3 ? 'rest' : i === 14 ? 'res' : ''}"></i>`).join('');
const cells = [...$('setbar').children] as HTMLElement[];

/** Where the lead is in its set (each frame): the bar now; a new variation as the set's last bar sounds. */
/**
 * The house beat (Ed, 2026-12-14: "try some 4 on the floor house beats during starfield"): laid under each of hyperspace's
 * bars as the music lays it, at its own tempo; the starfield's own breakbeat left out while one plays.
 */
function tickHouse(): void {
  if (!music || !ctx || !kit) return;
  music.starBreaks = choices.house === 0;
  if (!choices.house) return;
  const now = ctx.currentTime;
  for (const [start, hb, end] of music.starBarsLaid) {
    if (housed.has(hb) || end < now) continue;
    if (music.playingAt(start + 0.01).hyper !== 'on') continue;
    housed.add(hb);
    kit.bar(choices.house, hb, Math.max(start, now + 0.01), end);
  }
}

function tickVariations(): void {
  tickHouse();
  if (!music || !ctx) return;
  const t = ctx.currentTime;
  let hb = -1;
  let next = 0;
  for (const [start, bar] of music.starBarsLaid) {
    if (start <= t) hb = bar;
    else if (!next) next = start;
  }
  const inStar = hb >= 0 && music.playingAt(t).hyper === 'on';
  const pos = inStar ? hb % 16 : -1;
  cells.forEach((c, i) => {
    c.classList.toggle('now', i === pos);
    c.classList.toggle('past', pos >= 0 && i < pos);
  });
  if (!inStar) {
    $('vnext').textContent = 'Starts in the starfield';
    return;
  }
  const barLen = (4 * 60) / 167.5;
  const toEnd = (15 - pos) * barLen + Math.max(0, (next || t + barLen) - t);
  $('vnext').textContent = hold ? `Again from the next set, in ${Math.round(toEnd)} s` : `Next variation in ${Math.round(toEnd)} s`;
  const set = Math.floor(hb / 16);
  if (pos === 15 && setSwitched !== set) {
    setSwitched = set;
    advance();
  }
}

$('keep').addEventListener('click', () => {
  const v = current();
  if (!kept.some((k) => keyOf(k) === keyOf(v))) kept.push({ ...v });
  dropped.delete(keyOf(v));
  sync();
  showVariation();
});
$('drop').addEventListener('click', () => {
  const v = current();
  dropped.add(keyOf(v));
  const i = kept.findIndex((k) => keyOf(k) === keyOf(v));
  if (i >= 0) kept.splice(i, 1);
  sync();
  advance();
});
$('again').addEventListener('click', () => {
  hold = !hold;
  $('again').setAttribute('aria-pressed', String(hold));
});
$('skip').addEventListener('click', () => {
  hold = false;
  $('again').setAttribute('aria-pressed', 'false');
  advance();
});
$('more').addEventListener('click', () => {
  const more = kept.length ? moreLike() : mix();
  queue.splice(at + 1, 0, ...more);
  showVariation();
  $('left').textContent = kept.length ? `${more.length} like your keeps next` : 'Keep one first: a new mix queued meanwhile';
});
$('mix').addEventListener('click', () => {
  queue.splice(at + 1, queue.length, ...mix());
  showVariation();
});
// The beat, chosen in the main card (Ed, 2026-12-14: "I don't see any beat options in the reprise lab"): from the next bar,
// and kept with the variation playing (its label and Keep carry it).
$('beatRow').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-beat]');
  if (!b) return;
  const house = Number(b.dataset.beat);
  choices.house = house;
  const v = queue[at];
  if (v) v.house = house;
  sync();
  showVariation();
});
$('kept').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!b) return;
  if (b.dataset.play) {
    queue.splice(at + 1, 0, { ...kept[Number(b.dataset.play)] });
    showVariation();
    $('left').textContent = 'That one next';
  } else if (b.dataset.unkeep) {
    kept.splice(Number(b.dataset.unkeep), 1);
    sync();
    showVariation();
  }
});

queue = mix();
apply(current());

// (for checks: a house beat's cost, rendered offline one bar at a time, as the lab lays it live (a bar's nodes made only
// as its bar is laid): 32 bars at the starfield's tempo, its nodes a bar and the ms it took in all)
(window as unknown as Record<string, unknown>).__houseCost = async (index: number) => {
  const bar = (4 * 60) / 167.5;
  let ms = 0;
  for (let b = 0; b < 32; b++) {
    const off = new OfflineAudioContext(1, Math.ceil(44100 * bar), 44100);
    const k = new HouseKit(off, off.destination);
    k.bar(index, b, 0, bar);
    const t0 = performance.now();
    await off.startRendering();
    ms += performance.now() - t0;
  }
  return { nodesPerBar: houseCost(index), ms: Math.round(ms), seconds: Math.round(bar * 32) };
};
