/**
 * The starfield lead lab (lead.html; Ed, 2026-12-12: "Harsh is close, raw is bad in the wrong direction. Maybe you can give
 * me a tool with a few sliders?"): the game's own hyperspace music (src/audio/music.ts) played live with the starfield
 * lead over it (src/audio/starLead.ts), every number of the lead's take on a slider, heard from the next bar, and the
 * whisper reading over it as in play. "Copy settings" gives the take as one line of JSON to paste back.
 *
 * Built two ways: on the site (lead.html, the whisper's lines fetched from whisper/), and as one self-contained file
 * (`vite build --mode leadlab`, dist-leadlab/lead.html, the first twenty lines built in) to open anywhere.
 */
import { masterLimiter } from './audio/masterLimiter';
import { Music } from './audio/music';
import { GENERATED, noteName, STAR_MELODY_NAMES, STAR_TAKE_RANGES, STAR_TAKES, type StarTake } from './audio/starLead';
import { defaultMusicSettings } from './audio/tempo';
import { gapFor, Whisper } from './audio/whisper';

const $ = (id: string) => document.getElementById(id)!;
type Preset = 'bright' | 'harsh' | 'raw';
const PRESETS: Record<Preset, StarTake> = {
  bright: { ...STAR_TAKES.bright },
  harsh: { ...STAR_TAKES.harsh },
  raw: { ...STAR_TAKES.raw },
};
// (v8: the harsh take is Ed's own, generated, with breakdowns, so it starts there rather than from what was saved)
const STORE = 'nightfactor.leadlab.v8';

/** The take being tuned: written into the harsh take in place, which the music plays (it lays each bar 0.35 s ahead). */
const take = STAR_TAKES.harsh;
let preset: Preset = 'harsh';
try {
  const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
  if (saved && typeof saved === 'object') {
    if (saved.preset in PRESETS) preset = saved.preset;
    Object.assign(take, PRESETS[preset], pick(saved.take));
  }
} catch {
  /* private window: the harsh take */
}

/** Only known keys, as numbers in range. */
function pick(o: unknown): Partial<StarTake> {
  const out: Partial<StarTake> = {};
  if (!o || typeof o !== 'object') return out;
  for (const k of Object.keys(STAR_TAKE_RANGES) as (keyof StarTake)[]) {
    const v = (o as Record<string, unknown>)[k];
    const [lo, hi] = STAR_TAKE_RANGES[k];
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.max(lo, Math.min(hi, v));
  }
  return out;
}

// --- The controls -------------------------------------------------------------------------------

const GROUPS: [string, (keyof StarTake)[]][] = [
  ['Oscillators', ['voices', 'spread', 'octave', 'square', 'sync', 'scoop']],
  ['Notes and filter', ['low', 'high', 'ceiling', 'q', 'snap']],
  ['Drive and tone', ['drive', 'lean', 'presence', 'cut', 'tame']],
  ['Level and space', ['level', 'post', 'echo', 'verb']],
  ['Breakdowns', ['breakdowns', 'rollWet']],
];
const fmt = (k: keyof StarTake, v: number) => {
  if (k === 'low' || k === 'high') return noteName(v);
  if (k === 'breakdowns') return `${Math.round(v * 100)}%`;
  const step = STAR_TAKE_RANGES[k][2];
  return step >= 1 ? String(Math.round(v)) : v.toFixed(step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3);
};
$('groups').innerHTML = GROUPS.map(
  ([name, keys]) =>
    `<fieldset><legend>${name}</legend>${keys
      .map((k) => {
        const [lo, hi, step, label] = STAR_TAKE_RANGES[k];
        return `<div class="row"><label for="k-${k}">${label}</label><output id="o-${k}"></output><input type="range" id="k-${k}" data-k="${k}" min="${lo}" max="${hi}" step="${step}"></div>`;
      })
      .join('')}</fieldset>`,
).join('');

// The melodies: buttons, not a slider (the sound's presets leave the melody as chosen).
$('melodies').innerHTML = STAR_MELODY_NAMES.map((name, i) => `<button data-melody="${i}">${String.fromCharCode(65 + i)}: ${name}</button>`).join('');
// A new seed for the generated melody (and it chosen): heard from the next bar, a new set of four phrases from the next set.
$('newTune').addEventListener('click', () => {
  if (music) music.leadSeed = (Math.random() * 0xffffffff) >>> 0;
  take.melody = GENERATED;
  sync();
});
$('melodies').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-melody]');
  if (!b) return;
  take.melody = Number(b.dataset.melody);
  sync();
});

function sync(): void {
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-melody]')) b.setAttribute('aria-pressed', String(Number(b.dataset.melody) === take.melody));
  for (const k of Object.keys(STAR_TAKE_RANGES) as (keyof StarTake)[]) {
    if (k === 'melody') continue;
    ($(`k-${k}`) as HTMLInputElement).value = String(take[k]);
    const o = $(`o-${k}`);
    o.textContent = fmt(k, take[k]);
    o.classList.toggle('changed', Math.abs(take[k] - PRESETS[preset][k]) > 1e-9);
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-preset]')) b.setAttribute('aria-pressed', String(b.dataset.preset === preset));
  ($('json') as HTMLTextAreaElement).value = JSON.stringify({ starLeadTake: { from: preset, ...take } });
  try {
    localStorage.setItem(STORE, JSON.stringify({ preset, take }));
  } catch {
    /* fine */
  }
}
$('groups').addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement;
  const k = el.dataset.k as keyof StarTake | undefined;
  if (!k) return;
  take[k] = Number(el.value);
  // (the lowest and highest notes kept at least an octave apart)
  if (k === 'low' && take.high < take.low + 11) take.high = Math.min(STAR_TAKE_RANGES.high[1], take.low + 11);
  if (k === 'high' && take.low > take.high - 11) take.low = Math.max(STAR_TAKE_RANGES.low[0], take.high - 11);
  sync();
});
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-preset]')) {
  b.addEventListener('click', () => {
    preset = b.dataset.preset as Preset;
    Object.assign(take, PRESETS[preset], { melody: take.melody });
    sync();
  });
}
$('reset').addEventListener('click', () => {
  Object.assign(take, PRESETS[preset], { melody: take.melody });
  sync();
});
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
sync();

// --- The sound ----------------------------------------------------------------------------------

let ctx: AudioContext | null = null;
let music: Music | null = null;
let whisper: Whisper | null = null;
let analyser: AnalyserNode | null = null;
let starOn = true;
let voiceOn = true;

function start(): void {
  if (ctx) {
    if (ctx.state === 'running') void ctx.suspend();
    else void ctx.resume();
    return;
  }
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  ctx = new Ctor({ latencyHint: 'playback' });
  const master = ctx.createGain();
  const lim = masterLimiter(ctx);
  master.connect(lim.input);
  lim.output.connect(ctx.destination);
  analyser = ctx.createAnalyser();
  analyser.fftSize = 4096;
  analyser.smoothingTimeConstant = 0.7;
  lim.output.connect(analyser);
  music = new Music(ctx, master);
  music.settings = { ...defaultMusicSettings(), starLead: 'harsh' };
  music.dnbEnabled = true;
  // Hyperspace from the first bar at its tempo (the speed of ten billion and up: 167.5 beats a minute).
  music.setSpeed(161);
  music.setEnergy(1);
  music.setHyperspace(true);
  music.setStarfield(starOn);
  music.start();
  whisper = new Whisper(ctx, master);
  whisper.setHyperspace(true);
  void readAloud();
  $('hint').hidden = true;
  void ctx.resume();
  requestAnimationFrame(draw);
}

$('play').addEventListener('click', () => {
  start();
  const running = ctx?.state !== 'suspended';
  $('play').setAttribute('aria-pressed', String(running));
  $('play').textContent = running ? 'Pause' : 'Play';
  // (the state changes a moment after resume or suspend)
  setTimeout(() => {
    const on = ctx?.state === 'running';
    $('play').setAttribute('aria-pressed', String(on));
    $('play').textContent = on ? 'Pause' : 'Play';
  }, 150);
});
$('star').addEventListener('click', () => {
  starOn = !starOn;
  music?.setStarfield(starOn);
  $('star').setAttribute('aria-pressed', String(starOn));
  $('star').textContent = starOn ? 'Lead on' : 'Lead off';
});
// A breakdown from the next set (16 bars) on, whatever the chance: its fourteen bars' rest, then the roll back in.
$('breakdown').addEventListener('click', () => {
  if (!music) start();
  music?.breakdownSoon();
  $('breakdown').textContent = 'Breakdown coming';
  setTimeout(() => ($('breakdown').textContent = 'Hear a breakdown'), 4000);
});
$('again').addEventListener('click', () => {
  // Out for two bars, then in again: its exit, then its landing.
  if (!music) return start();
  music.setStarfield(false);
  setTimeout(() => {
    starOn = true;
    music?.setStarfield(true);
    $('star').setAttribute('aria-pressed', 'true');
    $('star').textContent = 'Lead on';
  }, 3000);
});
$('voice').addEventListener('click', () => {
  voiceOn = !voiceOn;
  whisper?.setMuted(!voiceOn);
  $('voice').setAttribute('aria-pressed', String(voiceOn));
  $('voice').textContent = voiceOn ? 'Whisper on' : 'Whisper off';
});

/** The whisper's lines, one after another with the game's gaps: built in (the single file) or fetched from the site. */
async function readAloud(): Promise<void> {
  let lines: Map<string, ArrayBuffer> | null = null;
  if (import.meta.env.MODE === 'leadlab') lines = (await import('./whisperLabLines')).embedded;
  const ids = lines ? [...lines.keys()].sort() : Array.from({ length: 20 }, (_, i) => `l${String(i + 1).padStart(3, '0')}`);
  const seed = 20261212;
  for (let i = 0; ; i = (i + 1) % ids.length) {
    if (!ctx || !whisper) return;
    try {
      const bytes = lines ? lines.get(ids[i])!.slice(0) : await (await fetch(`whisper/${ids[i]}.m4a`)).arrayBuffer();
      const buf = await ctx.decodeAudioData(bytes);
      await waitAudio(i === 0 ? 3 : gapFor(seed, i));
      whisper.playNow(ids[i], buf);
      await waitAudio(0.4 + buf.duration / 2 ** (whisper.pitch / 1200));
    } catch {
      await waitAudio(5);
    }
  }
}
/** Wait this long on the audio clock (so a pause holds the reading too). */
function waitAudio(seconds: number): Promise<void> {
  const until = (ctx?.currentTime ?? 0) + seconds;
  return new Promise((done) => {
    const tick = () => (!ctx || ctx.currentTime >= until ? done() : setTimeout(tick, 100));
    tick();
  });
}

// --- The screen: the output's spectrum, the whisper's band shaded --------------------------------

const canvas = $('scope') as HTMLCanvasElement;
const g = canvas.getContext('2d')!;
let bins: Float32Array<ArrayBuffer> | null = null;
function draw(): void {
  requestAnimationFrame(draw);
  if (!analyser || !ctx) return;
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
  // the whisper's band, 1.2 to 4 kHz
  g.fillStyle = 'rgba(242,177,60,0.13)';
  g.fillRect(x(1200), 0, x(4000) - x(1200), H);
  g.fillStyle = '#f2b13c';
  g.font = '500 13px "Red Hat Text", sans-serif';
  g.fillText('whisper', x(1200) + 6, H - 20);
  // frequency marks
  g.fillStyle = '#9aa6c8';
  for (const f of [100, 300, 1000, 3000, 10000]) g.fillText(f >= 1000 ? `${f / 1000}k` : String(f), x(f) + 3, H - 4);
  // the spectrum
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
  g.fillStyle = 'rgba(79,224,208,0.22)';
  g.fill();
  g.strokeStyle = '#4fe0d0';
  g.lineWidth = 1.5;
  g.stroke();
  $('db').textContent = `${(10 * Math.log10(sum + 1e-12)).toFixed(0)} dB`;
}
