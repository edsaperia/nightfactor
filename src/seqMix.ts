/**
 * The sequencer mixer (Ed, 2026-12-07: "I want to mix the sequencer music; can you make a tool that gives
 * me just volumes and some other controls where I can copy out settings?"). The game's own engine plays
 * hyperspace's Sequencer non-stop at the number one billion (167.5 beats a minute); each control changes
 * the settings' `seq` and is heard from the next bar. Built on its own (`npm run build:mixer`) as one file,
 * not part of the site, like the music lab.
 */
import '@fontsource/zen-dots/400.css';
import { Music } from './audio/music';
import { defaultMusicSettings, defaultSeqMix, parseMusicSettings, SEQ_CONTROLS, SEQ_KEYS, type SeqKey, type SeqMix, speedOfNumber } from './audio/tempo';
import { speedFeel } from './sim/sim';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const STORE = 'nightfactor.seqmix';

// The game's own settings, with the Sequencer's mix as last left here.
const settings = defaultMusicSettings();
settings.hyperStyle = 'sequencer';
try {
  const saved = localStorage.getItem(STORE);
  if (saved) settings.seq = parseMusicSettings(JSON.stringify({ seq: JSON.parse(saved) })).seq;
} catch {
  /* no storage */
}
const save = () => {
  try {
    localStorage.setItem(STORE, JSON.stringify(settings.seq));
  } catch {
    /* fine */
  }
};

// --- The controls -------------------------------------------------------------------------------

/** How a control's value reads. */
function shown(k: SeqKey, v: number): string {
  const group = SEQ_CONTROLS[k][4];
  if (group === 'Levels') return v === 0 ? 'off' : `${Math.round(v * 100)}% (${v === 1 ? '0' : (20 * Math.log10(v)).toFixed(1)} dB)`;
  if (k === 'octave' || k === 'arpOctave') return v < 0 ? 'down one' : v > 0 ? 'up one' : 'as made';
  if (k === 'arpRate') return ({ 2: 'eighths', 3: 'dotted eighths', 4: 'quarters' } as Record<number, string>)[v] ?? String(v);
  if (k === 'arpAlways') return v >= 0.5 ? 'every bar' : 'half the time';
  if (k === 'resonance') return `Q ${v}`;
  if (k === 'choirSwell') return `${v.toFixed(1)} s`;
  if (k === 'decay') return `${Math.round(v * 100)}% of a step`;
  return `${Math.round(v * 100)}%`;
}

for (const k of SEQ_KEYS) {
  const [lo, hi, step, label, group] = SEQ_CONTROLS[k];
  const row = document.createElement('div');
  row.className = 'row';
  row.innerHTML = `<label for="c-${k}">${label}</label><input id="c-${k}" type="range" min="${lo}" max="${hi}" step="${step}" /><output id="o-${k}"></output>`;
  $(`g-${group}`).appendChild(row);
  const input = row.querySelector('input')!;
  input.addEventListener('input', () => {
    settings.seq[k] = Number(input.value);
    save();
    sync(k);
  });
  // A double-click (or double-tap) puts one control back as made.
  input.addEventListener('dblclick', () => {
    settings.seq[k] = SEQ_CONTROLS[k][5];
    save();
    sync();
  });
}

for (const b of document.querySelectorAll<HTMLButtonElement>('[data-reset]')) {
  b.addEventListener('click', () => {
    for (const k of SEQ_KEYS) if (SEQ_CONTROLS[k][4] === b.dataset.reset) settings.seq[k] = SEQ_CONTROLS[k][5];
    save();
    sync();
  });
}

function sync(except?: SeqKey): void {
  for (const k of SEQ_KEYS) {
    const v = settings.seq[k];
    if (k !== except) ($(`c-${k}`) as HTMLInputElement).value = String(v);
    const out = $(`o-${k}`);
    out.textContent = shown(k, v);
    out.className = v === SEQ_CONTROLS[k][5] ? 'made' : '';
  }
  ($('json') as HTMLTextAreaElement).value = exportJson();
}

/** Only what differs from the Sequencer as made is worth reading, but the whole set is copied so it pastes back exactly. */
function exportJson(): string {
  const made = defaultSeqMix();
  const changed = SEQ_KEYS.filter((k) => settings.seq[k] !== made[k]).map((k) => `${SEQ_CONTROLS[k][3]} ${shown(k, settings.seq[k])}`);
  return JSON.stringify({ seq: settings.seq, note: changed.length ? `Sequencer: ${changed.join('; ')}` : 'Sequencer as made' }, null, 1);
}

$('copy').addEventListener('click', () => {
  const text = exportJson();
  const box = $('json') as HTMLTextAreaElement;
  box.value = text;
  box.select();
  const done = () => ($('msg').textContent = 'Copied. Paste it to the coordinator (or here in the chat).');
  const fallback = () => ($('msg').textContent = 'Selected below: copy it from the box.');
  if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, fallback);
  else fallback();
});
$('apply').addEventListener('click', () => {
  try {
    const o = JSON.parse(($('json') as HTMLTextAreaElement).value);
    settings.seq = parseMusicSettings(JSON.stringify({ seq: o.seq ?? o })).seq;
    save();
    sync();
    $('msg').textContent = 'Applied.';
  } catch {
    $('msg').textContent = 'That is not settings JSON: nothing changed.';
  }
});
$('resetAll').addEventListener('click', () => {
  settings.seq = defaultSeqMix();
  save();
  sync();
  $('msg').textContent = 'Everything back as made.';
});

// --- Sound --------------------------------------------------------------------------------------

let ctx: AudioContext | null = null;
let music: Music | null = null;
let analyser: AnalyserNode | null = null;
let inHyper = true;
const SPEED = speedOfNumber(1e9);

function startSound(): void {
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new Ctor();
    music = new Music(ctx, ctx.destination);
    music.settings = settings;
    music.dnbEnabled = true;
    music.setSpeed(SPEED);
    music.setEnergy(Math.min(1, speedFeel(SPEED)));
    music.setHyperspace(inHyper);
    analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    music.out.connect(analyser);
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
$('hyper').addEventListener('click', () => {
  inHyper = !inHyper;
  music?.setHyperspace(inHyper);
  $('hyper').setAttribute('aria-pressed', String(inHyper));
  $('hyper').textContent = inHyper ? 'Back to Liquid' : 'Into hyperspace';
});

// --- The meter and readouts ---------------------------------------------------------------------

const buf = new Float32Array(2048);
let peak = 0;
let peakAt = 0;
let costAt = 0;
function frame(): void {
  const now = performance.now() / 1000;
  if (analyser && ctx && music) {
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    let p = 0;
    for (const x of buf) {
      sum += x * x;
      p = Math.max(p, Math.abs(x));
    }
    const rms = Math.sqrt(sum / buf.length);
    // Shown on a decibel scale: -48 dB at the left, 0 dB at the right.
    const pos = (v: number) => Math.max(0, Math.min(1, 1 + (20 * Math.log10(Math.max(1e-5, v))) / 48));
    if (p > peak || now - peakAt > 3) {
      peak = p;
      peakAt = now;
    }
    $('meter').style.width = `${pos(rms * 1.41) * 100}%`;
    $('peak').style.left = `calc(${pos(peak) * 100}% - 2px)`;
    const h = music.playingAt(ctx.currentTime).hyper;
    $('state').textContent = h === 'on' ? 'Sequencer' : h === 'entering' ? 'Sequencer ↗' : h === 'leaving' ? 'Liquid ↘' : 'Liquid';
    if (now - costAt > 2) {
      costAt = now;
      const c = music.readCost(now);
      $('cost').textContent = `main thread ${c.msPerSec.toFixed(1)} ms a second`;
    }
  }
  requestAnimationFrame(frame);
}
sync();
requestAnimationFrame(frame);

(window as unknown as { seqMix: unknown }).seqMix = { settings, defaultSeqMix: (): SeqMix => defaultSeqMix() };
