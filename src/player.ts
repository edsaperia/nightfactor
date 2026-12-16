/**
 * The music player (player.html; Ed, 2026-12-15: "I'd also like a music player ... where I can pick and adjust a speed and
 * hear the relevant music play"; he chose a private page first, the game later): the game's own soundtrack engine
 * (src/audio/music.ts) driven by one number slider, as a run drives it: the speed and tempo of that number, drum & bass
 * where it changes up, hyperspace past ten billion (tuning.hyperspaceEnter), the starfield past tuning.starfieldAt. In
 * the starfield, the trance (src/audio/trance.ts) with one of its three hooks, or today's music, and its sections to jump
 * to. Built as one file with `vite build --mode playerlab`.
 */
import { masterLimiter } from './audio/masterLimiter';
import { Music } from './audio/music';
import { defaultMusicSettings, numberOfSpeed, speedOfNumber, switchSpeedOf, targetBpm } from './audio/tempo';
import { TRANCE_HOOKS, TRANCE_PIECES, TRANCE_SECTIONS } from './audio/trance';
import { speedFeel } from './sim/sim';
import { tuning } from './sim/tuning';

const $ = (id: string) => document.getElementById(id)!;
const LOW = Math.log(2);
const HIGH = Math.log(Number.MAX_SAFE_INTEGER);
const numberAt = (k: number) => Math.round(Math.exp(LOW + (HIGH - LOW) * k));
const sliderOf = (n: number) => (Math.log(n) - LOW) / (HIGH - LOW);
const HYPER = tuning.hyperspaceEnter;
const STAR = tuning.starfieldAt;

let ctx: AudioContext | null = null;
let music: Music | null = null;
let playing = false;
let n = 2;
/** 0 today's starfield; 1 to 3 the trance with that hook; 4 on with that classical piece (TRANCE_PIECES) */
let trance = 1;
/** how slowly the pieces play: 2 a crotchet to a bar (the default), 1 to two beats (MusicSettings.pieceSlow) */
let slow = defaultMusicSettings().pieceSlow;

function start(): void {
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new Ctor({ latencyHint: 'playback' });
    const master = ctx.createGain();
    const lim = masterLimiter(ctx);
    master.connect(lim.input);
    lim.output.connect(ctx.destination);
    const m = new Music(ctx, master);
    m.settings = { ...defaultMusicSettings(), starTrance: trance, pieceSlow: slow };
    // (as the game sets it, audio.ts: the drum & bass gear, Liquid, where it changes up; Ed: "the music player doesn't have
    // the liquid phase")
    m.dnbEnabled = true;
    m.tempoFollowsSpeed = true;
    music = m;
    apply();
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

/** The number into the music, as a run would: speed, energy, hyperspace, the starfield. */
function apply(): void {
  const v = speedOfNumber(n);
  if (music) {
    music.setSpeed(v);
    music.setEnergy(Math.min(1, speedFeel(v)));
    music.setHyperspace(n >= HYPER);
    music.setStarfield(n >= STAR);
    music.settings = { ...music.settings, starTrance: trance, pieceSlow: slow };
  }
  $('num').textContent = words(n);
  $('mps').textContent = `${Math.round(v)} m/s`;
  if (!music) $('bpm').textContent = String(Math.round(n >= HYPER ? 167.5 : targetBpm(defaultMusicSettings(), v, 'synth')));
  const where = $('where');
  where.className = 'where ' + (n >= STAR ? 'star' : n >= HYPER ? 'hyper' : 'city');
  where.textContent = n >= STAR ? `The starfield · ${tuneName()}` : n >= HYPER ? 'Hyperspace · the mountains' : `The city · ${cityGear()}`;
}

/** The city's music playing now: the synthwave, or drum & bass (Liquid) past where it changes up. */
function cityGear(): string {
  const gear = music && ctx ? music.playingAt(ctx.currentTime).gear : 'synth';
  return gear === 'dnb' ? 'drum & bass (Liquid)' : 'synthwave';
}

/** The number as a person would say it, past a million: "12 trillion", "4.5 quadrillion". */
function words(x: number): string {
  if (x < 1e6) return x.toLocaleString('en-GB');
  const names: [number, string][] = [[1e15, 'quadrillion'], [1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million']];
  for (const [at, name] of names) if (x >= at) return `${(x / at).toLocaleString('en-GB', { maximumFractionDigits: x / at < 10 ? 1 : 0 })} ${name}`;
  return String(x);
}

/** What the starfield plays, in words. */
function tuneName(): string {
  if (!trance) return "today's music";
  if (trance <= TRANCE_HOOKS.length) return `trance, hook ${TRANCE_HOOKS[trance - 1].name}`;
  return `trance, ${TRANCE_PIECES[trance - 1 - TRANCE_HOOKS.length].name}`;
}

function rows(): void {
  $('hooks').innerHTML = [`<button data-trance="0" aria-pressed="${trance === 0}">Today's starfield music<small>hyperspace's music with the generated lead</small></button>`]
    .concat(TRANCE_HOOKS.map((h, i) => `<button data-trance="${i + 1}" aria-pressed="${trance === i + 1}">Trance, hook ${i + 1}: ${h.name}<small>${h.about}</small></button>`))
    .join('');
  const first = TRANCE_HOOKS.length + 1;
  $('slow').innerHTML = [[2, 'Slower', 'a beat of the piece to a bar of the trance'], [1, 'As first made', 'a beat of the piece to two of the trance\'s']]
    .map(([k, name, about]) => `<button data-slow="${k}" aria-pressed="${slow === k}">${name}<small>${about}</small></button>`).join('');
  $('pieces').innerHTML = TRANCE_PIECES.map((pc, i) => `<button data-trance="${first + i}" aria-pressed="${trance === first + i}">${pc.name}<small>${pc.about}</small></button>`).join('');
  $('secs').innerHTML = TRANCE_SECTIONS.map((s, i) => `<button data-sec="${i}">${s.name}</button>`).join('');
}

const slider = $('slider') as HTMLInputElement;
slider.style.setProperty('--h', `${(sliderOf(HYPER) * 100).toFixed(1)}%`);
slider.style.setProperty('--s', `${(sliderOf(STAR) * 100).toFixed(1)}%`);
slider.addEventListener('input', () => {
  n = numberAt(Number(slider.value));
  apply();
});
const jumpTo = (to: number) => {
  n = to;
  slider.value = String(sliderOf(to));
  apply();
  if (!playing) start();
};
$('toStar').addEventListener('click', () => jumpTo(Math.round(STAR * 1.2)));
$('toHyper').addEventListener('click', () => jumpTo(Math.round(HYPER * 1.5)));
// (twice the number where the city's music changes up to drum & bass, Liquid: switchSpeedOf, as the game has it)
$('toDnb').addEventListener('click', () => jumpTo(Math.max(3, Math.round(numberOfSpeed(switchSpeedOf(defaultMusicSettings())) * 2))));
$('start').addEventListener('click', () => (playing ? pause() : start()));
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!b) return;
  if (b.dataset.trance) {
    trance = Number(b.dataset.trance);
    rows();
    apply();
  } else if (b.dataset.slow) {
    slow = Number(b.dataset.slow);
    rows();
    apply();
    // (the theme's length changes with it: start the section playing again from its top)
    const at = TRANCE_SECTIONS.findIndex((s) => s.kind === music?.tranceSection);
    if (music && at >= 0) music.tranceJump(at);
  } else if (b.dataset.sec) {
    if (trance === 0) trance = 1;
    if (n < STAR) jumpTo(Math.round(STAR * 1.2));
    music?.tranceJump(Number(b.dataset.sec));
    if (music) music.tranceFrom = Number(b.dataset.sec);
    rows();
    apply();
    if (!playing) start();
  }
});

/** The section playing, shown as it plays. */
function tick(): void {
  requestAnimationFrame(tick);
  if (music && ctx && playing) {
    $('bpm').textContent = String(Math.round(music.playingAt(ctx.currentTime).bpm));
    // (the gear changes up a bar or two after the number passes it: the label follows what plays)
    if (n < HYPER) $('where').textContent = `The city · ${cityGear()}`;
  }
  const kind = music?.tranceSection;
  const playingStar = n >= STAR && trance > 0 && kind;
  const name = playingStar ? TRANCE_SECTIONS.find((s) => s.kind === kind)?.name : null;
  $('sectionNow').textContent = name ? `Playing: ${name}` : 'In the starfield, with the trance on, the section playing shows here.';
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-sec]')) b.setAttribute('aria-current', String(!!name && TRANCE_SECTIONS[Number(b.dataset.sec)].name === name));
}

rows();
apply();
requestAnimationFrame(tick);
