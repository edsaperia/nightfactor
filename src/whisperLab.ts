/**
 * The whisper lab (whisper.html; Ed, 2026-12-08: "Can you make a lab where I can adjust the filters on the voice then
 * copy the settings to you?"): the game's own whisper (src/audio/whisper.ts) with a slider for every knob in
 * VoiceSettings, the game's music under it if wanted, and the settings as JSON to copy. Not linked from the game.
 */
import { masterLimiter } from './audio/audio';
import { Music } from './audio/music';
import { DEFAULT_VOICE, lineIds, PAIR_GAP_MAX, PAIR_GAP_MIN, parseVoiceSettings, RUN_LINES, VOICE_RANGES, Whisper, type VoiceSettings, type WhisperEntry } from './audio/whisper';

const STORE = 'battlebike.whisperLab';
/** where the line files are: next to the page, or the live site's (a copy of the page opened elsewhere) */
const BASES = ['whisper/', 'https://nightf.actor/whisper/', 'https://edsaperia.github.io/nightfactor/whisper/'];

const GROUPS: [string, (keyof VoiceSettings)[]][] = [
  ['Level and pitch', ['level', 'hyperBoost', 'pitch', 'presence']],
  ['Phone line', ['phone', 'lowCut', 'highCut', 'nasalFreq', 'nasalGain']],
  ['Saturation', ['shaperIn', 'drive', 'bits']],
  ['Line noise', ['hiss', 'crackleChance', 'crackleLevel', 'dropoutChance', 'dropoutDepth']],
  ['Distance and room', ['distance', 'roomSize', 'roomDecay', 'roomTone']],
];
const NAMES: Record<keyof VoiceSettings, string> = {
  level: 'level',
  hyperBoost: 'hyperspace boost (×)',
  pitch: 'pitch (cents)',
  presence: 'presence above 3.5 kHz (dB)',
  phone: 'phone line (0 clean, 1 full)',
  lowCut: 'low cut (Hz)',
  highCut: 'high cut (Hz)',
  nasalFreq: 'nasal bump (Hz)',
  nasalGain: 'nasal bump (dB)',
  shaperIn: 'into the saturation',
  drive: 'drive',
  bits: 'bits (lower: crunchier)',
  hiss: 'hiss',
  crackleChance: 'crackle chance per line',
  crackleLevel: 'crackle level',
  dropoutChance: 'dropout chance per line',
  dropoutDepth: 'dropout depth (1 none, 0 gone)',
  distance: 'distance (0 close, 1 far)',
  roomSize: 'room size',
  roomDecay: 'room decay',
  roomTone: 'room tone (Hz)',
};

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

let settings: VoiceSettings = { ...DEFAULT_VOICE };
try {
  const saved = localStorage.getItem(STORE);
  if (saved) settings = parseVoiceSettings(saved);
} catch {
  /* fresh */
}

let ctx: AudioContext | null = null;
let whisper: Whisper | null = null;
let music: Music | null = null;
let musicGain: GainNode | null = null;
let entries: WhisperEntry[] = [];
let ids: string[] = [];
const buffers = new Map<string, AudioBuffer>();
let pairTimer: number | null = null;

function status(s: string): void {
  $('status').textContent = s;
}

function sliders(): void {
  const groups = $('groups');
  groups.innerHTML = '';
  for (const [title, keys] of GROUPS) {
    const fs = document.createElement('fieldset');
    const lg = document.createElement('legend');
    lg.textContent = title;
    fs.appendChild(lg);
    for (const k of keys) {
      const [min, max, step] = VOICE_RANGES[k];
      const row = document.createElement('div');
      row.className = 'knob';
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = NAMES[k];
      const val = document.createElement('span');
      val.className = 'val';
      const input = document.createElement('input');
      input.type = 'range';
      input.min = String(min);
      input.max = String(max);
      input.step = String(step);
      input.value = String(settings[k]);
      input.dataset.key = k;
      const show = () => {
        val.textContent = String(settings[k]);
        row.classList.toggle('changed', settings[k] !== DEFAULT_VOICE[k]);
      };
      input.addEventListener('input', () => {
        settings[k] = Number(input.value);
        show();
        changed();
      });
      // a double-click puts one knob back to the game's
      row.addEventListener('dblclick', () => {
        settings[k] = DEFAULT_VOICE[k];
        input.value = String(settings[k]);
        show();
        changed();
      });
      show();
      row.append(name, val, input);
      fs.appendChild(row);
    }
    groups.appendChild(fs);
  }
}

/** Only the knobs moved from the game's, then the whole set: short to paste, and complete. */
function json(): string {
  const diff: Partial<VoiceSettings> = {};
  for (const k of Object.keys(DEFAULT_VOICE) as (keyof VoiceSettings)[]) if (settings[k] !== DEFAULT_VOICE[k]) diff[k] = settings[k];
  return JSON.stringify({ whisperLab: 1, changed: diff, ...settings }, null, 1);
}

function changed(): void {
  whisper?.setVoice(settings);
  $<HTMLTextAreaElement>('json').value = json();
  try {
    localStorage.setItem(STORE, JSON.stringify(settings));
  } catch {
    /* not saved */
  }
}

/** the lines built into the single-file build (whisperLabLines.ts), or none on the site */
let embedded: Map<string, ArrayBuffer> | null = null;
const embedding = import.meta.env.MODE === 'whisperlab' ? import('./whisperLabLines').then((m) => (embedded = m.embedded)) : Promise.resolve(null);

async function load(id: string): Promise<AudioBuffer> {
  const got = buffers.get(id);
  if (got) return got;
  await embedding;
  const bytes = embedded?.get(id);
  if (bytes) {
    const b = await ctx!.decodeAudioData(bytes.slice(0));
    buffers.set(id, b);
    return b;
  }
  if (embedded) throw new Error(`only lines 1 to ${embedded.size} are in this file`);
  let err: unknown = null;
  for (const base of BASES) {
    try {
      const r = await fetch(`${base}${id}.m4a`);
      if (!r.ok) throw new Error(`${r.status}`);
      const b = await ctx!.decodeAudioData(await r.arrayBuffer());
      buffers.set(id, b);
      return b;
    } catch (e) {
      err = e;
    }
  }
  throw err;
}

function lineIndex(): number {
  const n = Math.round(Number($<HTMLInputElement>('line').value) || 1);
  return Math.max(1, Math.min(ids.length || 1, n)) - 1;
}

function showText(): void {
  const id = ids[lineIndex()];
  const e = entries.find((x) => x.id === id);
  $('text').textContent = e?.text ? `${id}: ${e.text}` : id ?? '';
}

async function playLine(i: number, then?: () => void): Promise<void> {
  if (!ctx || !whisper || !ids.length) return;
  const id = ids[i];
  $<HTMLInputElement>('line').value = String(i + 1);
  showText();
  status(`loading ${id}…`);
  try {
    const b = await load(id);
    whisper.playNow(id, b);
    status(`playing ${id} (${(b.duration / 2 ** (settings.pitch / 1200)).toFixed(1)} s)`);
    const ms = (b.duration / 2 ** (settings.pitch / 1200) + 0.5) * 1000;
    if (pairTimer !== null) clearTimeout(pairTimer);
    pairTimer = window.setTimeout(() => {
      status('');
      pairTimer = null;
      then?.();
    }, ms);
    void load(ids[(i + 1) % ids.length]).catch(() => {});
  } catch (e) {
    status(`couldn't load ${id}${e instanceof Error && e.message.startsWith('only') ? `: ${e.message}` : ''}`);
  }
}

/** A run as the game plays it: RUN_LINES lines from this one, 3 to 5 s apart. */
function playRun(): void {
  const first = lineIndex();
  const next = (k: number): void => {
    void playLine((first + k) % ids.length, () => {
      if (k + 1 < RUN_LINES) pairTimer = window.setTimeout(() => next(k + 1), (PAIR_GAP_MIN + Math.random() * (PAIR_GAP_MAX - PAIR_GAP_MIN)) * 1000);
      else afterPlay();
    });
  };
  next(0);
}

function afterPlay(): void {
  if ($<HTMLInputElement>('loop').checked) pairTimer = window.setTimeout(() => void playLine(lineIndex(), afterPlay), 1500);
}

async function start(): Promise<void> {
  if (ctx) {
    void ctx.resume();
    return;
  }
  ctx = new AudioContext({ latencyHint: 0.06 });
  const master = ctx.createGain();
  const lim = masterLimiter(ctx);
  master.connect(lim.input);
  lim.output.connect(ctx.destination);
  musicGain = ctx.createGain();
  musicGain.connect(master);
  music = new Music(ctx, musicGain);
  music.dnbEnabled = true;
  music.setEnergy(0.6);
  music.setSpeed(Number($<HTMLInputElement>('speed').value));
  music.start();
  whisper = new Whisper(ctx, master);
  whisper.setVoice(settings);
  applyMusic();
  $<HTMLButtonElement>('start').textContent = 'Sound on';
  $<HTMLButtonElement>('start').disabled = true;
  try {
    const m = await import('./audio/reading/lines.json');
    entries = (m as unknown as { default: { entries: WhisperEntry[] } }).default.entries;
    ids = lineIds(entries);
    $<HTMLInputElement>('line').max = String(ids.length);
    showText();
  } catch {
    status('no script');
  }
}

function applyMusic(): void {
  if (!ctx || !musicGain || !music) return;
  const on = $<HTMLInputElement>('music').checked;
  musicGain.gain.setTargetAtTime(on ? Number($<HTMLInputElement>('musicLevel').value) : 0, ctx.currentTime, 0.1);
  const speed = Number($<HTMLInputElement>('speed').value);
  $('speedVal').textContent = String(speed);
  music.setSpeed(speed);
  music.setEnergy(Math.min(1, (speed - 28) / 37));
  const hyper = $<HTMLInputElement>('hyper').checked;
  music.setHyperspace(hyper);
  whisper?.setHyperspace(hyper);
}

sliders();
changed();
$('start').addEventListener('click', () => void start());
$('play').addEventListener('click', () => void playLine(lineIndex(), afterPlay));
$('pair').addEventListener('click', playRun);
$('prev').addEventListener('click', () => {
  $<HTMLInputElement>('line').value = String(Math.max(1, lineIndex()));
  showText();
});
$('next').addEventListener('click', () => {
  $<HTMLInputElement>('line').value = String(Math.min(ids.length || 1, lineIndex() + 2));
  showText();
});
$('line').addEventListener('change', showText);
for (const id of ['music', 'musicLevel', 'speed', 'hyper']) $(id).addEventListener('input', applyMusic);
$('copy').addEventListener('click', () => {
  const t = json();
  const done = () => {
    $('copy').textContent = 'Copied';
    setTimeout(() => ($('copy').textContent = 'Copy settings'), 1500);
  };
  navigator.clipboard?.writeText(t).then(done, () => {
    $<HTMLTextAreaElement>('json').select();
    document.execCommand('copy');
    done();
  });
});
$('apply').addEventListener('click', () => {
  settings = parseVoiceSettings($<HTMLTextAreaElement>('json').value);
  sliders();
  changed();
});
$('reset').addEventListener('click', () => {
  settings = { ...DEFAULT_VOICE };
  sliders();
  changed();
});
