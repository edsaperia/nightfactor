/**
 * The melody lab (melody.html; Ed, 2026-12-18: "We need a great, simple lead melody. Maybe you can make a generator for
 * them that I can keep re-rolling until I can pick a good one?"): rolls short leads for the starfield trance
 * (src/audio/melodyGen.ts) and plays each straight away over the trance's own loop (Music.tranceCustom, held in one
 * section by Music.tranceHold), with his lead sound. Re-roll the notes or the rhythm and keep the other; breed six close
 * variations and take the best ("more like this"); nudge single notes on a grid; keep favourites as codes (on this
 * device) to send back. Built as one file with `vite build --mode melodylab`.
 */
import { masterLimiter } from './audio/masterLimiter';
import {
  DEGREE_TOP, decodeMelody, encodeMelody, gridOf, type Melody, MELODY_HIGH, MELODY_LOW, midiOfDegree, rerollEnding, rerollNotes, rerollRhythm, rng,
  rollMelody, rollOf, setNote, toHook, vary,
} from './audio/melodyGen';
import { Music } from './audio/music';
import { defaultMusicSettings, speedOfNumber } from './audio/tempo';
import { speedFeel } from './sim/sim';
import { tuning } from './sim/tuning';

const $ = (id: string) => document.getElementById(id)!;
const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'];
const STORE = 'nightfactor.melodies';

let ctx: AudioContext | null = null;
let music: Music | null = null;
let playing = false;
/** each roll's own seed, from the clock: a different one every press */
let seed = (Date.now() ^ 0x9e3779b9) >>> 0;
const next = () => rng((seed = (seed + 0x6d2b79f5) >>> 0));

let density = 0.35;
/** the idea's length for a new roll: 0 either */
let bars: 0 | 1 | 2 = 0;
/** the section the trance is held in: 1 the main part (the full beat), 2 the breakdown (pads only) */
let back = 1;
let current: Melody = rollMelody(next(), density);
const history: Melody[] = [];
let variations: Melody[] = vary(next(), current);
/** the variation being tried, or -1 for the melody itself */
let trying = -1;
let kept: string[] = load();

function load(): string[] {
  try {
    const got = JSON.parse(localStorage.getItem(STORE) ?? '[]');
    return Array.isArray(got) ? got.filter((c) => typeof c === 'string' && decodeMelody(c)) : [];
  } catch {
    return [];
  }
}
function save(): void {
  try {
    localStorage.setItem(STORE, JSON.stringify(kept));
  } catch {
    // (no storage here: the kept list lasts as long as the page)
  }
}

const sounding = () => (trying >= 0 ? variations[trying] : current);

function start(): void {
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new Ctor({ latencyHint: 'playback' });
    const master = ctx.createGain();
    const lim = masterLimiter(ctx);
    master.connect(lim.input);
    lim.output.connect(ctx.destination);
    const m = new Music(ctx, master);
    m.settings = { ...defaultMusicSettings(), starTrance: 1 };
    // (straight into the starfield, at its speed: hyperspace from the first bar, the trance's loop held)
    const v = speedOfNumber(Math.round(tuning.starfieldAt * 1.2));
    m.setSpeed(v);
    m.setEnergy(Math.min(1, speedFeel(v)));
    m.setHyperspace(true);
    m.setStarfield(true);
    m.tranceHold = back;
    m.tranceFrom = back;
    m.tranceCustom = toHook(sounding());
    music = m;
    m.start();
  }
  void ctx.resume();
  playing = true;
  $('start').setAttribute('aria-pressed', 'true');
  $('start').textContent = 'Pause';
}

function pause(): void {
  void ctx?.suspend();
  playing = false;
  $('start').setAttribute('aria-pressed', 'false');
  $('start').textContent = 'Play';
}

/** The melody now sounding into the music, from the top of its eight bars (the next bar laid). */
function sound(): void {
  if (!music) return;
  music.tranceCustom = toHook(sounding());
  music.tranceHold = back;
  music.tranceJump(back);
}

function say(text: string): void {
  $('note').textContent = text;
}

/** A melody as a picture: its notes over the eight bars, low to high. */
function rollSvg(m: Melody): string {
  const span = MELODY_HIGH - MELODY_LOW + 1;
  let out = '';
  for (let b = 1; b < 8; b++) out += `<line${b % 2 === 0 ? ' class="chord"' : ''} x1="${b * 16}" y1="0" x2="${b * 16}" y2="20"/>`;
  for (const [s, l, n] of rollOf(m)) out += `<rect class="n" x="${s + 0.1}" y="${((MELODY_HIGH - n) / span) * 20}" width="${Math.max(0.7, l - 0.3)}" height="${20 / span}" rx="0.3"/>`;
  return out;
}

function describe(m: Melody): string {
  const n = m.rhythm.length;
  return `${n} note${n === 1 ? '' : 's'} in a ${m.bars === 1 ? 'one-bar' : 'two-bar'} idea`;
}

function draw(): void {
  const m = sounding();
  const roll = $('roll');
  roll.innerHTML = rollSvg(m);
  roll.classList.toggle('try', trying >= 0);
  const what = $('what');
  what.classList.toggle('try', trying >= 0);
  what.textContent = trying >= 0 ? `Trying variation ${trying + 1}: ${describe(m)}` : `Your melody: ${describe(m)}`;
  ($('undo') as HTMLButtonElement).disabled = history.length === 0;
  ($('mine') as HTMLButtonElement).disabled = trying < 0;
  ($('keep') as HTMLButtonElement).textContent = kept.includes(encodeMelody(m)) ? 'Kept ★' : 'Keep ★';
  $('vars').innerHTML = variations
    .map((v, i) => `<div class="var" aria-current="${trying === i}"><svg class="roll small${trying === i ? ' try' : ''}" viewBox="0 0 128 20" preserveAspectRatio="none" role="img" aria-label="Variation ${i + 1}">${rollSvg(v)}</svg><div class="row"><button data-try="${i}" aria-pressed="${trying === i}">Hear ${i + 1}</button><button data-take="${i}">Take it</button></div></div>`)
    .join('');
  grid();
  $('keptNone').hidden = kept.length > 0;
  $('kept').innerHTML = kept
    .map((code, i) => {
      const k = decodeMelody(code)!;
      return `<div class="var"><svg class="roll small" viewBox="0 0 128 20" preserveAspectRatio="none" role="img" aria-label="Kept melody ${i + 1}">${rollSvg(k)}</svg><code>${code}</code><div class="row"><button data-open="${i}">Open</button><button data-copy="${i}">Copy code</button><button data-drop="${i}">Remove</button></div></div>`;
    })
    .join('');
}

/** The grid: the idea over A minor, a row to each note of the scale (high at the top), a column to each sixteenth. */
function grid(): void {
  const el = $('grid');
  const cols = current.bars * 16;
  el.style.setProperty('--cols', String(cols));
  const notes = gridOf(current);
  const at = new Map(notes.map(([s, , d]) => [s, d]));
  const tails = new Set(notes.flatMap(([s, l, d]) => Array.from({ length: l - 1 }, (_, k) => `${s + 1 + k}:${d}`)));
  let out = '';
  for (let d = DEGREE_TOP; d >= 0; d--) {
    const midi = midiOfDegree(d);
    const name = `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
    const tone = d % 7 === 0 || d % 7 === 2 || d % 7 === 4;
    out += `<div class="lab${tone ? ' tone' : ''}">${name}</div>`;
    for (let s = 0; s < cols; s++) {
      const on = at.get(s) === d;
      const cls = [s % 4 === 0 ? 'beat' : '', tone ? 'tone' : '', on ? 'on' : tails.has(`${s}:${d}`) ? 'tail' : ''].filter(Boolean).join(' ');
      out += `<button data-step="${s}" data-deg="${d}" class="${cls}" aria-label="${name}, sixteenth ${s + 1}${on ? ', a note' : ''}" aria-pressed="${on}"></button>`;
    }
  }
  el.innerHTML = out;
}

/** A new melody of the user's: the old one to the undo list, six variations bred from the new. */
function become(m: Melody, note = ''): void {
  history.push(current);
  if (history.length > 60) history.shift();
  current = m;
  trying = -1;
  variations = vary(next(), current);
  say(note);
  draw();
  sound();
}

$('start').addEventListener('click', () => (playing ? pause() : start()));
$('new').addEventListener('click', () => {
  become(rollMelody(next(), density, bars || undefined));
  if (!playing) start();
});
$('notes').addEventListener('click', () => become(rerollNotes(next(), current)));
$('rhythm').addEventListener('click', () => become(rerollRhythm(next(), current, density)));
$('ending').addEventListener('click', () => become(rerollEnding(next(), current)));
$('undo').addEventListener('click', () => {
  const back = history.pop();
  if (!back) return;
  current = back;
  trying = -1;
  variations = vary(next(), current);
  say('');
  draw();
  sound();
});
$('keep').addEventListener('click', () => {
  const code = encodeMelody(sounding());
  if (!kept.includes(code)) kept = [code, ...kept];
  save();
  say('Kept. Its code is in the list below.');
  draw();
});
$('more').addEventListener('click', () => {
  trying = -1;
  variations = vary(next(), current);
  draw();
  sound();
});
$('mine').addEventListener('click', () => {
  trying = -1;
  draw();
  sound();
});
$('density').addEventListener('input', (e) => {
  density = Number((e.target as HTMLInputElement).value);
});
$('load').addEventListener('click', () => {
  const m = decodeMelody(($('code') as HTMLInputElement).value);
  if (!m) return say('That is not a melody code (they start nf1.).');
  ($('code') as HTMLInputElement).value = '';
  become(m, 'Loaded.');
});

document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!b) return;
  const d = b.dataset;
  if (d.try) {
    trying = Number(d.try);
    draw();
    sound();
    if (!playing) start();
  } else if (d.take) {
    become(variations[Number(d.take)], 'Taken. Six more are bred from it.');
  } else if (d.step) {
    const m = setNote(current, Number(d.step), Number(d.deg));
    if (m !== current) become(m);
  } else if (d.back) {
    back = Number(d.back);
    for (const x of document.querySelectorAll<HTMLButtonElement>('[data-back]')) x.setAttribute('aria-pressed', String(x === b));
    sound();
  } else if (d.bars) {
    bars = Number(d.bars) as 0 | 1 | 2;
    for (const x of document.querySelectorAll<HTMLButtonElement>('[data-bars]')) x.setAttribute('aria-pressed', String(x === b));
  } else if (d.open) {
    const m = decodeMelody(kept[Number(d.open)]);
    if (m) become(m, 'Opened from the kept list.');
    if (!playing) start();
  } else if (d.copy) {
    const code = kept[Number(d.copy)];
    void navigator.clipboard?.writeText(code).then(() => say('Code copied.'), () => say('Could not copy: select the code and copy it by hand.'));
  } else if (d.drop) {
    kept = kept.filter((_, i) => i !== Number(d.drop));
    save();
    draw();
  }
});

draw();
