/**
 * The city reprise lab (reprise.html; Ed, 2026-12-13: "I'd like to explore reprising the city melody in starfield, but
 * minor and sped up, and in the lead synth sound. Do you think that might work?", then "Make a few variations of all these
 * ideas in a new music lab"): each variation played as a pair, a few bars of the city's synthwave with the hook it makes
 * (music.ts makeHook), then hyperspace and the starfield lead reprising that hook (starLead.ts reprisePhrase), with the
 * whisper over it as in play. Choices for which hook, its colour, how it repeats, climbs and resolves in the lead's phrases, where it plays and the
 * sound; "Copy settings" gives them as one line. Lab only: the game plays no reprise until Ed picks.
 *
 * Built two ways: on the site (reprise.html, the whisper's lines fetched from whisper/), and as one self-contained file
 * (`vite build --mode repriselab`, dist-repriselab/reprise.html, the first twenty lines built in) to open anywhere.
 */
import { Am } from './audio/harmony';
import { masterLimiter } from './audio/masterLimiter';
import { Music } from './audio/music';
import { noteName, REPRISE_COLOURS, REPRISE_REPEATS, REPRISE_CLIMBS, REPRISE_RESOLVES, REPRISE_PLACES, reprisePhrase, STAR_TAKES } from './audio/starLead';
import { defaultMusicSettings, type StarLeadSound } from './audio/tempo';
import { gapFor, Whisper } from './audio/whisper';

const $ = (id: string) => document.getElementById(id)!;
const STORE = 'nightfactor.reprise.v3';

/** The choices (each a row of buttons). */
interface Choices {
  reprise: number;
  from: number;
  colour: number;
  repeat: number;
  climb: number;
  resolve: number;
  place: number;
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
  ['place', 'Where', REPRISE_PLACES],
  ['sound', 'Sound', SOUNDS.map((s) => s[1])],
  ['cityBars', 'City bars first', CITY_BARS.map(String)],
];
const choices: Choices = { reprise: 1, from: 0, colour: 1, repeat: 0, climb: 0, resolve: 0, place: 3, sound: 0, cityBars: 1 };
try {
  Object.assign(choices, JSON.parse(localStorage.getItem(STORE) || '{}'));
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
      repriseClimb: choices.climb,
      repriseResolve: choices.resolve,
      reprisePlace: choices.place,
    });
  }
  if (music) music.settings = { ...music.settings, starLead: SOUNDS[choices.sound][0] };
  ($('json') as HTMLTextAreaElement).value = JSON.stringify({
    reprise: {
      on: !!choices.reprise,
      hook: ROWS[1][2][choices.from],
      colour: REPRISE_COLOURS[choices.colour],
      repeat: REPRISE_REPEATS[choices.repeat],
      climb: REPRISE_CLIMBS[choices.climb],
      resolve: REPRISE_RESOLVES[choices.resolve],
      where: REPRISE_PLACES[choices.place],
      sound: SOUNDS[choices.sound][0],
      settings: { reprise: choices.reprise, repriseFrom: choices.from, repriseColour: choices.colour, repriseRepeat: choices.repeat, repriseClimb: choices.climb, repriseResolve: choices.resolve, reprisePlace: choices.place },
    },
  });
  try {
    localStorage.setItem(STORE, JSON.stringify(choices));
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
  const notes = reprisePhrase(hook, Am, 0, 0).slice(0, hook.rhythm.length).map((n) => noteName(n[2]));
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
