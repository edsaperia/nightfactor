/**
 * The music lab (Ed, 2026-12-06): the game's own soundtrack engine (src/audio/music.ts) with a fader for
 * the number, a tempo-curve editor, the gear switch, the drum & bass styles and a settings export. Built
 * on its own (`npm run build:lab`) as one file, to open in the coordinator's session, not on the site.
 *
 * `window.musicLab.render(...)` renders a clip offline, for the evidence script (scripts/music-clips.cjs).
 */
import { decodeMelody, toHook } from './audio/melodyGen';
import '@fontsource/zen-dots/400.css';
import { HYPER_STYLE_NOTES } from './audio/hyper';
import { masterLimiter } from './audio/masterLimiter';
import { Music } from './audio/music';
import { Sfx } from './audio/sfx';
import { STAR_TAKES } from './audio/starLead';
import { gapFor, lineIds, Whisper, type WhisperEntry } from './audio/whisper';
import {
  defaultMusicSettings,
  DNB_STYLE_NAMES,
  DNB_STYLES,
  type DnbStyle,
  type MusicSettings,
  numberOfSpeed,
  parseMusicSettings,
  speedOfNumber,
  switchSpeedOf,
  BASS_TONE_PARTS,
  BASS_TONE_RANGES,
  defaultBassTone,
  MIX_NAMES,
  MIX_PARTS,
  HYPER_STYLE_NAMES,
  HYPER_STYLES,
  type HyperStyle,
  STAR_LEADS,
  type StarLeadSound,
  targetBpm,
  type TempoPoint,
} from './audio/tempo';
import { speedFeel } from './sim/sim';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const GAME_URL = 'https://nightf.actor/';
const STORE = 'nightfactor.musiclab';

// --- State ------------------------------------------------------------------------------------

let settings: MusicSettings = defaultMusicSettings();
try {
  const saved = localStorage.getItem(STORE);
  if (saved) settings = parseMusicSettings(saved);
} catch {
  /* no storage */
}
/** the number the fader asks for, and the speed easing towards it like the bikes' throttle */
let wantN = 2;
let speed = 28;
let ctx: AudioContext | null = null;
let music: Music | null = null;
let sweepAt: number | null = null;

const LOG_MIN = Math.log10(2);
const LOG_MAX = 10;
const BPM_MIN = 80;
const BPM_MAX = 190;

const fmtN = (n: number) => (n < 1e9 ? Math.round(n).toLocaleString('en-GB') : n.toExponential(2));
const save = () => {
  try {
    localStorage.setItem(STORE, JSON.stringify(settings));
  } catch {
    /* fine */
  }
};

// --- Sound ------------------------------------------------------------------------------------

function startSound(): void {
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new Ctor();
    music = new Music(ctx, ctx.destination);
    music.settings = settings;
    music.dnbEnabled = true;
    music.setSpeed(speed);
    music.start();
    music.readCost(performance.now() / 1000);
  }
  void ctx.resume();
  $('start').setAttribute('aria-pressed', 'true');
  $('start').textContent = 'Sound on';
}

$('start').addEventListener('click', () => {
  if (ctx && ctx.state === 'running') {
    void ctx.suspend();
    $('start').setAttribute('aria-pressed', 'false');
    $('start').textContent = 'Tap to resume the sound';
  } else startSound();
});

// --- The fader --------------------------------------------------------------------------------

const fader = $<HTMLInputElement>('speed');
const setWant = (n: number) => {
  wantN = Math.max(2, Math.min(10 ** LOG_MAX, n));
  fader.value = String((Math.log10(wantN) - LOG_MIN) / (LOG_MAX - LOG_MIN));
};
fader.addEventListener('input', () => {
  sweepOff();
  wantN = 10 ** (LOG_MIN + Number(fader.value) * (LOG_MAX - LOG_MIN));
});
const nudge = (k: number) => {
  sweepOff();
  setWant(wantN * k);
};
$('d10').addEventListener('click', () => nudge(0.1));
$('d2').addEventListener('click', () => nudge(0.5));
$('u2').addEventListener('click', () => nudge(2));
$('u10').addEventListener('click', () => nudge(10));
const sweepOff = () => {
  sweepAt = null;
  $('sweep').setAttribute('aria-pressed', 'false');
};
const toggleSweep = () => {
  if (sweepAt === null) {
    sweepAt = performance.now() / 1000;
    $('sweep').setAttribute('aria-pressed', 'true');
    startSound();
  } else sweepOff();
};
$('sweep').addEventListener('click', toggleSweep);
window.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).closest('input[type=number], textarea, select')) return;
  const k = { ArrowUp: 2, ArrowDown: 0.5, PageUp: 10, PageDown: 0.1 }[e.key];
  if (k) {
    e.preventDefault();
    nudge(k);
  } else if (e.key === 's' || e.key === 'S') toggleSweep();
  else if (e.key === 'h' || e.key === 'H') toggleHyper();
});

/** The sweep: from 2 to well past the switch and back, on the number's log scale, over 48 s. */
function sweepNumber(t: number): number {
  const top = Math.log10(Math.max(1000, numberOfSpeed(switchSpeedOf(settings)) * 30));
  const k = (t % 48) / 48;
  const x = k < 0.5 ? k * 2 : 2 - k * 2;
  return 10 ** (LOG_MIN + (top - LOG_MIN) * (0.5 - 0.5 * Math.cos(Math.PI * x)));
}

// --- The tempo map ----------------------------------------------------------------------------

const canvas = $<HTMLCanvasElement>('curve');
const map = $('map');
const PAD = { l: 60, r: 22, t: 18, b: 42 };
let W = 0;
let H = 0;
const xOfN = (n: number) => PAD.l + ((Math.log10(Math.max(2, n)) - LOG_MIN) / (LOG_MAX - LOG_MIN)) * (W - PAD.l - PAD.r);
const nOfX = (x: number) => 10 ** (LOG_MIN + ((x - PAD.l) / (W - PAD.l - PAD.r)) * (LOG_MAX - LOG_MIN));
const yOfB = (b: number) => PAD.t + (1 - (b - BPM_MIN) / (BPM_MAX - BPM_MIN)) * (H - PAD.t - PAD.b);
const bOfY = (y: number) => BPM_MIN + (1 - (y - PAD.t) / (H - PAD.t - PAD.b)) * (BPM_MAX - BPM_MIN);
const xOfV = (v: number) => xOfN(numberOfSpeed(v));

function drawMap(): void {
  const dpr = window.devicePixelRatio || 1;
  W = map.clientWidth;
  H = map.clientHeight;
  if (canvas.width !== Math.round(W * dpr)) canvas.width = Math.round(W * dpr);
  if (canvas.height !== Math.round(H * dpr)) canvas.height = Math.round(H * dpr);
  const g = canvas.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  const narrow = W < 520;
  g.font = '12px system-ui, sans-serif';
  // Grid: beats a minute.
  g.strokeStyle = '#231b26';
  g.fillStyle = '#a3969e';
  g.lineWidth = 1;
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  for (let b = 80; b <= 180; b += 20) {
    g.beginPath();
    g.moveTo(PAD.l, yOfB(b));
    g.lineTo(W - PAD.r, yOfB(b));
    g.stroke();
    g.fillText(String(b), PAD.l - 8, yOfB(b));
  }
  // The number, each power of ten, with its speed under it.
  g.textAlign = 'center';
  g.textBaseline = 'top';
  const names = ['', '10', '100', '1k', '10k', '100k', '1M', '10M', '100M', '1B', '10B'];
  for (let p = 1; p <= LOG_MAX; p++) {
    const x = xOfN(10 ** p);
    g.beginPath();
    g.moveTo(x, PAD.t);
    g.lineTo(x, H - PAD.b);
    g.stroke();
    if (narrow && p % 2 === 0) continue;
    g.textAlign = p === LOG_MAX ? 'right' : 'center';
    const tx = p === LOG_MAX ? W - 4 : x;
    g.fillStyle = '#f1e9e4';
    g.fillText(names[p], tx, H - PAD.b + 6);
    g.fillStyle = '#a3969e';
    g.fillText(`${Math.round(speedOfNumber(10 ** p))} m/s`, tx, H - PAD.b + 21);
  }
  g.textAlign = 'center';
  if (!narrow) g.fillText('2', PAD.l, H - PAD.b + 6);
  g.save();
  g.translate(12, PAD.t + (H - PAD.t - PAD.b) / 2);
  g.rotate(-Math.PI / 2);
  g.textAlign = 'center';
  g.fillText('beats a minute', 0, 0);
  g.restore();

  // The switch, and the hysteresis band below it.
  const sw = switchSpeedOf(settings);
  const xs = xOfV(sw);
  if (settings.dnbOn) {
    const xd = xOfV(sw - settings.hysteresis);
    g.fillStyle = 'rgba(255, 75, 43, 0.08)';
    g.fillRect(xd, PAD.t, xs - xd, H - PAD.t - PAD.b);
    g.strokeStyle = '#ff4b2b';
    g.setLineDash([5, 5]);
    g.beginPath();
    g.moveTo(xs, PAD.t);
    g.lineTo(xs, H - PAD.b);
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = '#ff4b2b';
    g.beginPath();
    g.arc(xs, PAD.t + 2, 7, 0, Math.PI * 2);
    g.fill();
    g.textAlign = xs > W - 150 ? 'right' : 'left';
    g.fillText(`switch ${fmtN(numberOfSpeed(sw))}`, xs + (xs > W - 150 ? -12 : 12), PAD.t - 4);
  }

  const own = settings.dnbOn && settings.dnbTempo === 'own';
  // The curves: the part each gear plays bold, the rest faint.
  const curve = (pts: TempoPoint[], colour: string, from: number, to: number, dots = true) => {
    const sorted = [...pts].sort((a, b) => a.speed - b.speed);
    const path = () => {
      g.beginPath();
      g.moveTo(PAD.l, yOfB(sorted[0].bpm));
      for (const p of sorted) g.lineTo(xOfV(p.speed), yOfB(p.bpm));
      g.lineTo(W - PAD.r, yOfB(sorted[sorted.length - 1].bpm));
    };
    g.strokeStyle = colour;
    g.globalAlpha = 0.25;
    g.lineWidth = 2;
    path();
    g.stroke();
    g.globalAlpha = 1;
    g.lineWidth = 3.5;
    g.save();
    g.beginPath();
    g.rect(from, 0, to - from, H);
    g.clip();
    path();
    g.stroke();
    g.restore();
    if (!dots) return;
    for (const p of sorted) {
      // On the one shared curve, a dot takes the colour of the gear it is heard in.
      g.fillStyle = !own && settings.dnbOn && xOfV(p.speed) > xs + 0.5 ? '#ff4b2b' : colour;
      g.beginPath();
      g.arc(xOfV(p.speed), yOfB(p.bpm), 6.5, 0, Math.PI * 2);
      g.fill();
    }
  };
  // With the drum & bass at the synthwave's tempo there is one curve, ice blue up to the switch and
  // vermilion past it; with its own tempo, each gear has its own curve.
  if (own) {
    curve(settings.synth, '#8cc2ff', 0, xs);
    curve(settings.dnb, '#ff4b2b', xs, W);
  } else {
    if (settings.dnbOn) curve(settings.synth, '#ff4b2b', xs, W, false);
    curve(settings.synth, '#8cc2ff', 0, settings.dnbOn ? xs : W);
  }

  // Where you are: the number riding now and the tempo playing.
  const x = xOfV(speed);
  const b = music && ctx ? music.playingAt(ctx.currentTime).bpm : settings.synth[0]?.bpm ?? 108;
  g.strokeStyle = '#ffd166';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(x, PAD.t);
  g.lineTo(x, H - PAD.b);
  g.stroke();
  g.fillStyle = '#ffd166';
  g.beginPath();
  g.arc(x, yOfB(b), 8, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#0a070c';
  g.lineWidth = 3;
  g.stroke();
}

// Dragging the dots and the switch.
type Grab = { kind: 'point'; list: TempoPoint[]; i: number } | { kind: 'switch' } | null;
let grab: Grab = null;
function hit(px: number, py: number): Grab {
  let best: Grab = null;
  let bestD = 22;
  for (const list of settings.dnbOn && settings.dnbTempo === 'own' ? [settings.synth, settings.dnb] : [settings.synth]) {
    list.forEach((p, i) => {
      const d = Math.hypot(xOfV(p.speed) - px, yOfB(p.bpm) - py);
      if (d < bestD) {
        bestD = d;
        best = { kind: 'point', list, i };
      }
    });
  }
  if (!best && settings.dnbOn && Math.abs(xOfV(switchSpeedOf(settings)) - px) < 14) best = { kind: 'switch' };
  return best;
}
const local = (e: MouseEvent) => {
  const r = canvas.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top] as const;
};
canvas.addEventListener('pointerdown', (e) => {
  const [x, y] = local(e);
  grab = hit(x, y);
  if (grab) canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  const [x, y] = local(e);
  if (!grab) {
    canvas.style.cursor = hit(x, y) ? 'grab' : 'default';
    return;
  }
  const v = speedOfNumber(Math.max(2, Math.min(10 ** LOG_MAX, nOfX(x))));
  if (grab.kind === 'switch') {
    settings.switchAt = settings.switchUnit === 'number' ? Math.round(numberOfSpeed(v)) : Math.round(v * 10) / 10;
    syncControls();
  } else {
    const p = grab.list[grab.i];
    p.speed = Math.round(v * 100) / 100;
    p.bpm = Math.round(Math.max(40, Math.min(240, bOfY(y))) * 2) / 2;
  }
  save();
});
const release = () => (grab = null);
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);
canvas.addEventListener('dblclick', (e) => {
  const [x, y] = local(e);
  const h = hit(x, y);
  if (h?.kind === 'point') {
    if (h.list.length > 1) h.list.splice(h.i, 1);
  } else {
    const v = speedOfNumber(nOfX(x));
    const list = settings.dnbOn && settings.dnbTempo === 'own' && v >= switchSpeedOf(settings) ? settings.dnb : settings.synth;
    if (list.length < 12) list.push({ speed: Math.round(v * 100) / 100, bpm: Math.round(bOfY(y)) });
  }
  save();
});
// A double tap on a phone (no dblclick there).
let lastTap = 0;
canvas.addEventListener('pointerup', (e) => {
  if (e.pointerType !== 'touch') return;
  const now = performance.now();
  if (now - lastTap < 300) canvas.dispatchEvent(new MouseEvent('dblclick', { clientX: e.clientX, clientY: e.clientY }));
  lastTap = now;
});

// --- The panels -------------------------------------------------------------------------------

// Hyperspace: in and out at any moment, and its four directions.
let hyperOn = false;
function toggleHyper(): void {
  hyperOn = !hyperOn;
  startSound();
  music?.setHyperspace(hyperOn);
  $('hyperGo').setAttribute('aria-pressed', String(hyperOn));
  $('hyperGo').textContent = hyperOn ? 'Out of hyperspace' : 'Into hyperspace';
}
$('hyperGo').addEventListener('click', toggleHyper);
// The starfield lead (src/audio/starLead.ts; Ed, 2026-12-12): a riser bar, then the lead on the next downbeat; out over a
// bar. Heard only in hyperspace (going into the starfield takes hyperspace's music in too).
let starOn = false;
$('starGo').addEventListener('click', () => {
  starOn = !starOn;
  if (starOn && !hyperOn) toggleHyper();
  startSound();
  music?.setStarfield(starOn);
  $('starGo').setAttribute('aria-pressed', String(starOn));
  $('starGo').textContent = starOn ? 'Out of the starfield' : 'Into the starfield';
});
$('billion').addEventListener('click', () => {
  sweepOff();
  // where hyperspace begins (tuning.hyperspaceEnter: ten billion since 2026-12-10, question 568)
  setWant(1e10);
  startSound();
});
// The four further from Liquid first (Ed found the first four too close to it), then those first four.
const HYPER_ORDER: HyperStyle[] = ['sequencer', 'cinematic', 'minimal', 'spacedisco', ...HYPER_STYLES.filter((x) => !['sequencer', 'cinematic', 'minimal', 'spacedisco'].includes(x))];
$('hyperStyles').innerHTML = HYPER_ORDER.map(
  (s) => `<button data-hyper="${s}"><b>${HYPER_STYLE_NAMES[s]}</b><small>${HYPER_STYLE_NOTES[s]}</small></button>`,
).join('');
$('hyperStyles').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (!b) return;
  settings.hyperStyle = b.dataset.hyper as HyperStyle;
  save();
  syncControls();
});

const STYLE_NOTES: Record<DnbStyle, string> = {
  liquid: 'Rolling two-step, ghost snares, Rhodes chords; the synthwave\'s bassline, its hook in half time',
  neuro: 'Tight two-step, driven reese bass, dark stabs',
  jumpup: 'Bouncy two-step, wobble bass in time, hoover stabs',
  amen: 'Chopped jungle break, ride, deep sub, wide pad and bells',
};
$('styles').innerHTML = DNB_STYLES.map(
  (s) => `<button data-style="${s}"><b>${DNB_STYLE_NAMES[s]}</b><small>${STYLE_NOTES[s]}</small></button>`,
).join('');
$('styles').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (!b) return;
  settings.style = b.dataset.style as DnbStyle;
  save();
  syncControls();
});

// The mix: one fader for each part, 0 to 200%.
$('mix').innerHTML = MIX_PARTS.map(
  (k) => `<div class="row"><label for="mix-${k}">${MIX_NAMES[k]}</label><div><input id="mix-${k}" data-part="${k}" type="range" min="0" max="2" step="0.05" /><output id="mixOut-${k}"></output></div></div>`,
).join('');
$('mix').addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement;
  const k = el.dataset.part as (typeof MIX_PARTS)[number];
  if (!k) return;
  settings.mix[k] = Number(el.value);
  save();
  syncControls(el.id);
});
$('mixReset').addEventListener('click', () => {
  for (const k of MIX_PARTS) settings.mix[k] = 1;
  save();
  syncControls();
});

// The bass tone.
$('tone').innerHTML = BASS_TONE_PARTS.map((k) => {
  const [lo, hi, step, name] = BASS_TONE_RANGES[k];
  return `<div class="row"><label for="tone-${k}">${name}</label><div><input id="tone-${k}" data-tone="${k}" type="range" min="${lo}" max="${hi}" step="${step}" /><output id="toneOut-${k}"></output></div></div>`;
}).join('');
$('tone').addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement;
  const k = el.dataset.tone as (typeof BASS_TONE_PARTS)[number];
  if (!k) return;
  settings.bassTone[k] = Number(el.value);
  save();
  syncControls(el.id);
});
$('toneReset').addEventListener('click', () => {
  settings.bassTone = defaultBassTone();
  save();
  syncControls();
});

const bind = (id: string, apply: (el: HTMLInputElement & HTMLSelectElement) => void) =>
  $(id).addEventListener('input', (e) => {
    apply(e.target as HTMLInputElement & HTMLSelectElement);
    save();
    syncControls(id);
  });
bind('dnbOn', (el) => (settings.dnbOn = el.checked));
bind('dnbTempo', (el) => (settings.dnbTempo = el.value === 'own' ? 'own' : 'same'));
bind('hyperMode', (el) => (settings.hyperMode = el.value === 'dorian' || el.value === 'lydian' ? el.value : 'minor'));
bind('starLead', (el) => (settings.starLead = (STAR_LEADS as readonly string[]).includes(el.value) ? (el.value as StarLeadSound) : 'harsh'));
bind('switchAt', (el) => {
  const v = Number(el.value);
  if (Number.isFinite(v) && v >= (settings.switchUnit === 'number' ? 2 : 28)) settings.switchAt = v;
});
bind('switchUnit', (el) => {
  const sw = switchSpeedOf(settings);
  settings.switchUnit = el.value === 'speed' ? 'speed' : 'number';
  settings.switchAt = settings.switchUnit === 'number' ? Math.round(numberOfSpeed(sw)) : Math.round(sw * 10) / 10;
});
bind('hyst', (el) => (settings.hysteresis = Number(el.value)));
bind('transition', (el) => (settings.transition = el.value === 'crossfade' ? 'crossfade' : 'drop'));
bind('xfade', (el) => (settings.crossfadeBars = Number(el.value)));
bind('step', (el) => (settings.bpmStep = Number(el.value)));

function syncControls(except = ''): void {
  if (music) music.settings = settings;
  const set = (id: string, v: string) => {
    if (id !== except) ($(id) as HTMLInputElement).value = v;
  };
  ($('dnbOn') as HTMLInputElement).checked = settings.dnbOn;
  set('dnbTempo', settings.dnbTempo);
  set('hyperMode', settings.hyperMode);
  set('starLead', settings.starLead);
  const made = defaultBassTone();
  for (const k of BASS_TONE_PARTS) {
    const v = settings.bassTone[k];
    set(`tone-${k}`, String(v));
    const shown = k === 'bright' || k === 'sub' ? `${Math.round(v * 100)}%` : k === 'width' ? `${v} cents` : String(v);
    $(`toneOut-${k}`).textContent = ` ${shown}${v === made[k] ? ' (as made)' : ''}`;
  }
  for (const k of MIX_PARTS) {
    const v = settings.mix[k];
    set(`mix-${k}`, String(v));
    $(`mixOut-${k}`).textContent = v === 0 ? ' off' : ` ${Math.round(v * 100)}% (${v === 1 ? '0' : (20 * Math.log10(v)).toFixed(1)} dB)`;
  }
  set('switchAt', String(settings.switchAt));
  set('switchUnit', settings.switchUnit);
  set('hyst', String(settings.hysteresis));
  set('transition', settings.transition);
  set('xfade', String(settings.crossfadeBars));
  set('step', String(settings.bpmStep));
  const sw = switchSpeedOf(settings);
  $('hystOut').textContent = ` ${settings.hysteresis} m/s: below ${fmtN(numberOfSpeed(sw - settings.hysteresis))}`;
  $('xfadeOut').textContent = ` ${settings.crossfadeBars} bar${settings.crossfadeBars === 1 ? '' : 's'}`;
  // How quickly the tempo follows the speed, with an example: the synthwave from 2 to the switch.
  const from = settings.synth.length ? [...settings.synth].sort((x, y) => x.speed - y.speed)[0].bpm : 108;
  const to = targetBpm(settings, sw, 'synth');
  const beats = Math.abs(to - from) / settings.bpmStep;
  const secs = (beats * 60) / ((from + to) / 2);
  $('stepOut').textContent = ` ${settings.bpmStep} beats a minute each beat: ${Math.round(from)} → ${Math.round(to)} takes ${Math.round(beats)} beats, about ${Math.round(secs)} s. (A drop lands straight on its tempo.)`;
  for (const b of $('styles').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.style === settings.style));
  for (const b of $('hyperStyles').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.hyper === settings.hyperStyle));
  const json = exportJson();
  if (except !== 'json') ($('json') as HTMLTextAreaElement).value = json;
  ($('play') as HTMLAnchorElement).href = `${GAME_URL}?musicset=${encodeURIComponent(JSON.stringify(settings))}`;
}

/** The settings with the switch's number and speed both written out, for reading as well as pasting. */
function exportJson(): string {
  const sw = switchSpeedOf(settings);
  const note = `switch at the number ${fmtN(numberOfSpeed(sw))} (${sw.toFixed(1)} m/s); ${DNB_STYLE_NAMES[settings.style]}`;
  return JSON.stringify({ ...settings, note }, null, 1);
}

$('copy').addEventListener('click', () => {
  const text = exportJson();
  ($('json') as HTMLTextAreaElement).value = text;
  ($('json') as HTMLTextAreaElement).select();
  navigator.clipboard?.writeText(text).then(
    () => ($('copied').textContent = 'Copied. Paste it to the coordinator.'),
    () => ($('copied').textContent = 'Selected below: copy it from the box.'),
  ) ?? ($('copied').textContent = 'Selected below: copy it from the box.');
});
$('apply').addEventListener('click', () => {
  settings = parseMusicSettings(($('json') as HTMLTextAreaElement).value);
  save();
  syncControls();
  $('copied').textContent = 'Applied.';
});
$('reset').addEventListener('click', () => {
  settings = defaultMusicSettings();
  save();
  syncControls();
  $('copied').textContent = 'Back to the defaults.';
});

// --- The audio thread's cost, measured offline ------------------------------------------------

$('bench').addEventListener('click', async () => {
  $('benchOut').textContent = 'Rendering 10 s of each gear…';
  const out: string[] = [];
  for (const [label, n] of [['Synthwave at 360', 360], [`${DNB_STYLE_NAMES[settings.style]} at 1,000,000`, 1e6]] as const) {
    const t0 = performance.now();
    await render({ seconds: 10, speeds: [[0, speedOfNumber(n)]], settings: { ...settings, dnbOn: true, switchUnit: 'number', switchAt: 100 }, ease: false });
    const ms = performance.now() - t0;
    out.push(`${label}: ${(10000 / ms).toFixed(0)}× real time (about ${((ms / 10000) * 100).toFixed(1)}% of one core)`);
  }
  $('benchOut').innerHTML = out.map((s) => `<div>${s}</div>`).join('');
});

// --- Offline rendering, for the evidence clips ------------------------------------------------

export interface RenderOptions {
  seconds: number;
  /** [time, speed m/s] points, straight lines between */
  speeds: [number, number][];
  settings?: MusicSettings;
  /** [enter, leave] hyperspace at these times, seconds (leave may be past the end) */
  hyper?: [number, number];
  /** [in, out] of the starfield at these times, seconds (the lead: src/audio/starLead.ts) */
  star?: [number, number];
  /**
   * The whisper over it as in play (Ed, 2026-12-12: "when you're making samples, please put the voiceover over them"):
   * its lines from the `first` (0 the opening line), the first at `from` seconds, the run's gaps (`seed`) between them,
   * through the game's own voice chain at its level, the music and the voice summed into the game's master limiter.
   */
  voice?: { from: number; seed: number; first?: number };
  /**
   * Sound effects over it, through the game's own Sfx as in play: each at `at` seconds, a method of Sfx by name with its
   * arguments, at `level` (default 1; the light riders' cross-fade, src/audio/audio.ts, played by hand)
   */
  /** the starfield trance from this section (Music.tranceFrom) */
  tranceFrom?: number;
  /** a melody lab tune by its code, in the trance's hook's place (Music.tranceCustom), and the section it is held in (Music.tranceHold) */
  melody?: string;
  tranceHold?: number;
  sfx?: { at: number; call: string; args?: unknown[]; level?: number }[];
  /**
   * The city reprise lab's pairs: the run's melody from `seed` (the same city hook every clip), the synthwave's song past
   * its intro (`skipIntro`), the city on the synthwave gear alone (`synthOnly`), and the lead's take changed by `take`
   * (the reprise's settings) for this render only.
   */
  seed?: number;
  skipIntro?: boolean;
  synthOnly?: boolean;
  take?: Record<string, number>;
  /** ease the speed like the throttle (default true) */
  ease?: boolean;
  rate?: number;
}
export async function render(o: RenderOptions): Promise<{ rate: number; left: Float32Array; right: Float32Array; bpm: [number, number, string][] }> {
  const rate = o.rate ?? 44100;
  const off = new OfflineAudioContext(2, Math.floor(rate * o.seconds), rate);
  let dest: AudioNode = off.destination;
  if (o.voice) {
    const lim = masterLimiter(off);
    lim.output.connect(off.destination);
    dest = lim.input;
  }
  const m = new Music(off, dest);
  m.settings = o.settings ?? settings;
  // (the voice's lines and the effects start on the render's clock by suspending it there: one suspension a moment, as
  // the browser allows only one at a time, each running every cue due then)
  const cues = new Map<number, (() => void)[]>();
  const cue = (time: number, run: () => void) => {
    const frame = Math.round((time * off.sampleRate) / 128);
    cues.set(frame, [...(cues.get(frame) ?? []), run]);
    return (frame * 128) / off.sampleRate;
  };
  if (o.voice) await scheduleVoice(off, dest, o.voice, o.seconds, !!o.hyper, cue);
  if (o.sfx?.length) {
    const sfx = new Sfx(off, dest);
    for (const ev of o.sfx) {
      cue(ev.at, () => {
        const f = (sfx as unknown as Record<string, (...a: unknown[]) => void>)[ev.call];
        if (typeof f === 'function') sfx.quietly(ev.level ?? 1, () => f.apply(sfx, ev.args ?? []));
      });
    }
  }
  for (const [frame, runs] of cues) {
    void off.suspend((frame * 128) / off.sampleRate).then(() => {
      for (const run of runs) run();
      void off.resume();
    });
  }
  m.dnbEnabled = !o.synthOnly;
  if (o.seed !== undefined) {
    m.reseed(o.seed);
    m.leadSeed = (o.seed ^ 0x9e3779b9) >>> 0;
  }
  if (o.skipIntro) m.skipIntro();
  if (o.tranceFrom) m.tranceFrom = o.tranceFrom;
  const tune = o.melody ? decodeMelody(o.melody) : null;
  if (tune) m.tranceCustom = toHook(tune);
  if (o.tranceHold !== undefined) m.tranceHold = o.tranceHold;
  const lead = m.settings.starLead;
  const take = lead === 'off' ? null : STAR_TAKES[lead];
  const before = take ? { ...take } : null;
  if (take && o.take) Object.assign(take, o.take);
  const at = (t: number) => {
    const p = o.speeds;
    if (t <= p[0][0]) return p[0][1];
    for (let i = 1; i < p.length; i++) if (t <= p[i][0]) return p[i - 1][1] + ((t - p[i - 1][0]) / (p[i][0] - p[i - 1][0])) * (p[i][1] - p[i - 1][1]);
    return p[p.length - 1][1];
  };
  let v = at(0);
  m.setSpeed(v);
  m.setEnergy(Math.min(1, speedFeel(v)));
  m.begin(0.05);
  const bpm: [number, number, string][] = [];
  const dt = 0.05;
  for (let t = 0; t < o.seconds; t += dt) {
    const want = at(t);
    v = o.ease === false ? want : v + (want - v) * (1 - Math.exp(-dt / (want > v ? 0.5 : 0.3)));
    m.setSpeed(v);
    m.setEnergy(Math.min(1, speedFeel(v)));
    if (o.hyper) m.setHyperspace(t >= o.hyper[0] && t < o.hyper[1]);
    if (o.star) m.setStarfield(t >= o.star[0] && t < o.star[1]);
    m.scheduleUntil(t + 0.35);
    if (Math.abs(t * 2 - Math.round(t * 2)) < 1e-6) bpm.push([Math.round(t * 10) / 10, Math.round(m.bpm * 10) / 10, m.playingAt(t).hyper === 'off' ? m.gear : m.playingAt(t).hyper]);
  }
  const buf = await off.startRendering().finally(() => {
    if (take && before) Object.assign(take, before);
  });
  return { rate, left: buf.getChannelData(0), right: buf.getChannelData(1), bpm };
}

/** The whisper's lines on an offline render, each started on the render's clock by suspending it there. */
async function scheduleVoice(off: OfflineAudioContext, dest: AudioNode, v: { from: number; seed: number; first?: number }, seconds: number, hyper: boolean, cue: (time: number, run: () => void) => number): Promise<void> {
  const w = new Whisper(off, dest);
  w.setHyperspace(hyper);
  const doc = (await import('./audio/reading/lines.json')) as unknown as { entries: WhisperEntry[] };
  const ids = lineIds(doc.entries);
  let t = v.from;
  for (let i = v.first ?? 0; t < seconds - 1 && i < ids.length; i++) {
    const id = ids[i];
    const bytes = await (await fetch(`whisper/${id}.m4a`)).arrayBuffer();
    const buf = await off.decodeAudioData(bytes);
    const at = cue(t, () => w.playNow(id, buf));
    // (the line's lead-in, the line at its pitch, then the gap the game would leave)
    t = at + 0.6 + buf.duration / 2 ** (w.pitch / 1200) + gapFor(v.seed, i + 1);
  }
}

(window as unknown as { musicLab: unknown }).musicLab = { render, speedOfNumber, numberOfSpeed, defaultMusicSettings };

// --- The loop ---------------------------------------------------------------------------------

let last = performance.now() / 1000;
let costAt = 0;
function frame(): void {
  const now = performance.now() / 1000;
  const dt = Math.min(0.1, now - last);
  last = now;
  if (sweepAt !== null) setWant(sweepNumber(now - sweepAt));
  const want = speedOfNumber(wantN);
  speed += (want - speed) * (1 - Math.exp(-dt / (want > speed ? 0.5 : 0.3)));
  if (music) {
    music.setSpeed(speed);
    music.setEnergy(Math.min(1, speedFeel(speed)));
  }
  const playing = music && ctx ? music.playingAt(ctx.currentTime) : { bpm: 108, gear: 'synth' as const, rising: false, hyper: 'off' as const };
  $('bpm').textContent = String(Math.round(playing.bpm));
  const gear = playing.gear;
  const groundName = (gear === 'dnb' ? DNB_STYLE_NAMES[settings.style] : 'Synthwave') + (playing.rising ? ' ↗' : '');
  const hyperName = HYPER_STYLE_NAMES[settings.hyperStyle];
  $('gear').textContent =
    playing.hyper === 'on' ? hyperName : playing.hyper === 'entering' ? `${hyperName} ↗` : playing.hyper === 'leaving' ? `${groundName} ↘` : groundName;
  $('gear').className = `val ${playing.hyper === 'on' || playing.hyper === 'entering' ? 'hyper' : gear}`;
  $('num').textContent = fmtN(numberOfSpeed(speed));
  $('mps').textContent = `${speed.toFixed(1)} m/s`;
  if (music && now - costAt > 2) {
    costAt = now;
    const c = music.readCost(now);
    $('cost').innerHTML = `Main thread: <b>${c.msPerSec.toFixed(2)} ms</b> of scheduling a second (${((c.msPerSec / 1000) * 100).toFixed(2)}%), <b>${Math.round(c.sourcesPerSec)}</b> sound sources a second.`;
  }
  drawMap();
  requestAnimationFrame(frame);
}
setWant(2);
syncControls();
requestAnimationFrame(frame);
