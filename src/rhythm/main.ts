/**
 * rhythm.html: a playable mock-up of hyperspace as a rhythm game (Ed, 2026-12-07). Not linked from the game and not
 * part of it: the game's rules and its hyperspace are unchanged. The rules of the mock-up are in chart.ts, the picture
 * in scene.ts; this file keeps the music and the game on one clock (the audio clock drives the beat), reads swipes
 * and keys, and draws the HUD and the knobs.
 *
 * Address extras: ?bot (plays itself; ?bot=0.7 gets 70% of choices right), ?mute (no sound, a steady clock), ?seed=,
 * ?palette= (one of the game's palettes), ?starfield (the starfield lead, src/audio/starLead.ts: in 12 s after the music starts;
 * ?starfield=20 after 20 s; ?starfield=12,60 out again at 60 s; &lead=bright, harsh or raw for its three takes).
 */
import '@fontsource/zen-dots/400.css';
import { Music } from '../audio/music';
import { Sfx } from '../audio/sfx';
import { defaultMusicSettings, STAR_LEADS, type StarLeadSound } from '../audio/tempo';
import { setPalette } from '../render/colors';
import { FIRST_PALETTE } from '../render/palettes';
import { applyReward, defaultKnobs, formationOf, Gauntlet, REWARDS, speedOf, widthOf, type BeatEvent, type Knobs, type Row, type Swipe } from './chart';
import { AHEAD_MAX, RhythmScene, type RowView } from './scene';

const $ = (id: string) => document.getElementById(id)!;
const params = new URLSearchParams(location.search);
const BOT = params.has('bot') ? Number(params.get('bot') || 1) : 0;
const MUTE = params.has('mute');
const SEED = Number(params.get('seed') || 0) || Math.floor(Math.random() * 1e9);
const BPM = 167.5;
/** ?starfield: [in, out] seconds after the music starts, for the starfield lead (Ed, 2026-12-12) */
const STAR = params.has('starfield') ? (params.get('starfield') || '12').split(',').map(Number) : null;
const LEAD = params.get('lead') ?? 'harsh';

// --- Knobs ------------------------------------------------------------------------------------

const STORE = 'nightfactor.rhythm.v1';
interface PageKnobs extends Knobs {
  ghosts: boolean;
  /** milliseconds added to the clock the picture and the judging use (positive: later), for a slow speaker */
  offset: number;
  motion: number;
  beatLines: boolean;
}
const knobs: PageKnobs = { ...defaultKnobs(), ghosts: false, offset: 0, motion: 0.6, beatLines: true };
try {
  Object.assign(knobs, JSON.parse(localStorage.getItem(STORE) || '{}'));
} catch {
  /* private window: the defaults */
}
if (!REWARDS.includes(knobs.reward)) knobs.reward = '×1.05';
const save = () => {
  try {
    localStorage.setItem(STORE, JSON.stringify(knobs));
  } catch {
    /* fine */
  }
};

// --- Clock: the music's, as heard -------------------------------------------------------------

let ctx: AudioContext | null = null;
let music: Music | null = null;
let sfx: Sfx | null = null;
let master: GainNode | null = null;
let muted = MUTE;
const period = 60 / BPM;
/** a steady clock when there is no sound */
const t00 = performance.now() / 1000;
/** the audio clock at the last frame, and the page's clock then (to place a swipe's own time on the audio clock) */
let frameAudio = 0;
let framePerf = 0;

const latency = () => (ctx ? (ctx.outputLatency || 0) + (ctx.baseLatency || 0) : 0);
/** The music's clock as it is being heard now. */
function heardNow(): number {
  if (!ctx) return performance.now() / 1000 - t00;
  return ctx.currentTime - latency() + knobs.offset / 1000;
}
/** An input event's moment on the same clock. */
function heardAt(evStamp: number): number {
  if (!ctx) return evStamp / 1000 - t00;
  return frameAudio + (evStamp - framePerf) / 1000 - latency() + knobs.offset / 1000;
}

function startSound(): void {
  if (ctx || MUTE) return;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  try {
    ctx = new Ctor({ latencyHint: 'interactive' });
  } catch {
    ctx = null;
    return;
  }
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 1;
  master.connect(ctx.destination);
  music = new Music(ctx, master);
  music.settings = defaultMusicSettings();
  if ((STAR_LEADS as readonly string[]).includes(LEAD)) music.settings.starLead = LEAD as StarLeadSound;
  music.dnbEnabled = true;
  if (STAR) {
    const [inAt, outAt] = [Number.isFinite(STAR[0]) ? STAR[0] : 12, Number.isFinite(STAR[1]) ? STAR[1] : Infinity];
    const began = performance.now() / 1000;
    setInterval(() => {
      const t = performance.now() / 1000 - began;
      music?.setStarfield(t >= inAt && t < outAt);
    }, 100);
  }
  // Hyperspace from the first bar (the sequencer, Ed's choice), at the tempo of a billion and up: 167.5 a minute.
  music.setSpeed(150);
  music.setEnergy(1);
  music.setHyperspace(true);
  music.start();
  sfx = new Sfx(ctx, master);
  void ctx.resume();
}

/** The music's first downbeat, once it has laid a bar (the beat grid hangs from it). */
function musicDownbeat(): number | null {
  const b = music?.recentBeats() ?? [];
  return b.length >= 4 ? b[b.length - 4] : null;
}

/** A soft click on the audio clock (the count-in), at `when` (heard time). */
function click(when: number, hi: boolean): void {
  if (!ctx || !master) return;
  const t = when + latency() - knobs.offset / 1000;
  if (t < ctx.currentTime) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.frequency.value = hi ? 1760 : 1320;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.22, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0008, t + 0.09);
  o.connect(g);
  g.connect(master);
  o.start(t);
  o.stop(t + 0.1);
}

// --- The game ---------------------------------------------------------------------------------

// The game's first palette, Ink and vermilion (?palette= for another).
if (!setPalette(params.get('palette') ?? FIRST_PALETTE)) setPalette(FIRST_PALETTE);
const scene = new RhythmScene($('game') as HTMLCanvasElement);
let g: Gauntlet | null = null;
let speed = speedOf(knobs.start);
let dist = 0;
let lastSmash = -100;
/** when the bikes last rode over a jump ramp (heard time of its beat) */
let lastRamp = -100;
let lastFrame = performance.now();
let countinScheduled = -1;
let started = false;

function newGauntlet(): void {
  const now = heardNow();
  let t0 = now;
  const d = musicDownbeat();
  if (d !== null) t0 = d;
  const first = Math.max(0, Math.round((now - t0) / period) + 1);
  g = new Gauntlet(knobs, t0, period, SEED, first);
  speed = speedOf(g.n);
  countinScheduled = -1;
  lastSmash = -100;
  lastRamp = -100;
  showNumber(true);
}

function restart(): void {
  if (started) newGauntlet();
}

// --- Input: swipes and arrow keys, timed on the event's own clock ------------------------------

function onSwipe(s: Swipe, stamp: number): void {
  if (!g) return;
  handle(g.swipe(s, heardAt(stamp)));
}

window.addEventListener('keydown', (e) => {
  const k: Record<string, Swipe> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', a: 'left', d: 'right', w: 'up', s: 'down' };
  const s = k[e.key];
  if (!s || e.repeat) return;
  if (!started) return begin();
  e.preventDefault();
  onSwipe(s, e.timeStamp);
});

// A swipe counts the moment the finger has moved far enough, not when it lifts: that moment is the beat.
let touch: { id: number; x: number; y: number; done: boolean } | null = null;
const canvas = $('game');
canvas.addEventListener('pointerdown', (e) => {
  if (!started) return begin();
  touch = { id: e.pointerId, x: e.clientX, y: e.clientY, done: false };
});
canvas.addEventListener('pointermove', (e) => {
  if (!touch || touch.id !== e.pointerId || touch.done) return;
  const dx = e.clientX - touch.x;
  const dy = e.clientY - touch.y;
  if (Math.hypot(dx, dy) < 18) return;
  touch.done = true;
  onSwipe(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down', e.timeStamp);
});
const lift = (e: PointerEvent) => {
  if (touch && touch.id === e.pointerId) touch = null;
};
canvas.addEventListener('pointerup', lift);
canvas.addEventListener('pointercancel', lift);

// --- HUD --------------------------------------------------------------------------------------

const fmt = (n: number) => n.toLocaleString('en-GB');
let shownN = -1;
function showNumber(force = false): void {
  if (!g || (!force && g.n === shownN)) return;
  shownN = g.n;
  $('num').textContent = fmt(g.n);
  const el = $('num');
  el.classList.remove('glow');
  void el.offsetWidth;
  el.classList.add('glow');
}

function judgeText(text: string, cls: string): void {
  const el = $('judge');
  el.textContent = text;
  el.className = cls;
  void el.offsetWidth;
  el.classList.add('show');
}

function handle(ev: BeatEvent[]): void {
  if (!g) return;
  for (const e of ev) {
    if (e.type === 'judged') {
      if (e.rewarded) judgeText(e.judge === 'perfect' ? 'Perfect' : 'Good', e.judge + (e.row === 'choice' ? ' choice' : ''));
      else if (e.row === 'shift') judgeText('Miss', 'miss');
      else judgeText('·', 'quiet');
    } else if (e.type === 'smash') {
      lastSmash = heardNow();
      sfx?.hit(true);
      sfx?.smash(2);
      music?.setMuffled(true);
      setTimeout(() => music?.setMuffled(false), 1100);
      const f = $('flash');
      f.classList.remove('on');
      void f.offsetWidth;
      f.classList.add('on');
    }
    if (e.type === 'ramp') {
      lastRamp = g.beatTime(e.beat);
      sfx?.jump();
    }
    if (e.type === 'judged') stats[e.rewarded ? e.judge : e.row === 'choice' ? 'choiceMissed' : 'miss']++;
    if (e.type === 'smash') stats.smash++;
  }
  showNumber();
}

// --- The frame --------------------------------------------------------------------------------

const stats = { perfect: 0, good: 0, miss: 0, choiceMissed: 0, smash: 0 };
const rowsView: RowView[] = [];
function frame(): void {
  requestAnimationFrame(frame);
  const nowPerf = performance.now();
  const dt = Math.min(0.1, (nowPerf - lastFrame) / 1000);
  lastFrame = nowPerf;
  if (ctx) {
    frameAudio = ctx.currentTime;
    framePerf = nowPerf;
  }
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (w !== lastW || h !== lastH) {
    lastW = w;
    lastH = h;
    scene.resize(w, h);
  }

  if (started && !g && (MUTE || !ctx || musicDownbeat() !== null)) newGauntlet();
  const now = heardNow();
  let beatPhase = 0;
  let strength = 1;
  if (g) {
    // Keep the grid on the music's own beats (they are laid a bar at a time on the same arithmetic, so this is a
    // safety net against drift, not a correction heard in play).
    const d = musicDownbeat();
    if (d !== null) {
      const k = Math.round((d - g.t0) / period);
      const err = d - g.beatTime(k);
      if (Math.abs(err) > 0.002) g.t0 += err;
    }
    if (BOT) bot(now);
    handle(g.update(now));
    // The count-in's clicks, laid on the audio clock as soon as the restart is known.
    if (g.phase !== 'play' && countinScheduled !== g.restartAt) {
      countinScheduled = g.restartAt;
      for (let i = 4; i >= 1; i--) click(g.beatTime(g.restartAt - i), i === 4);
    }
    const kNow = Math.floor((now - g.t0) / period);
    beatPhase = Math.max(0, Math.min(1, (now - g.beatTime(kNow)) / period));
    strength = g.phase !== 'play' && kNow >= g.restartAt - 4 && kNow < g.restartAt ? 2.2 : kNow % 4 === 0 ? 1.25 : 1;
    // The speed follows the number, eased like a throttle (0.5 s up, 0.3 s down).
    const target = speedOf(g.n);
    speed += (target - speed) * (1 - Math.exp(-dt / (target > speed ? 0.5 : 0.3)));
    dist += speed * dt;
    // Rows: placed as far as can be seen, each drawn where it will be on its beat.
    const farBeat = g.beatAt(now + AHEAD_MAX / speed);
    g.placeUpTo(farBeat);
    rowsView.length = 0;
    for (const row of g.rows.values()) {
      const ahead = speed * (g.beatTime(row.beat) - now);
      if (ahead > AHEAD_MAX) break;
      const band = g.bandOf(row);
      const ramp = row.kind === 'shift' && row.ramp ? { left: g.gapLeft(row), width: g.gapWidth(row) } : undefined;
      rowsView.push({ ahead, poles: g.poleLanes(row), band: band ? { left: band.left, factors: formationOf(band.n) } : undefined, ramp });
    }
    const beats: { ahead: number; down: boolean }[] = [];
    if (knobs.beatLines)
      for (let k = kNow + 1; beats.length < 24; k++) {
        const ahead = speed * (g.beatTime(k) - now);
        if (ahead > AHEAD_MAX) break;
        beats.push({ ahead, down: k % 4 === 0 });
      }
    const up = g.n + 1;
    const down = Math.max(2, g.n - 1);
    scene.render({
      time: now, dt, beatPhase, beatStrength: strength, speed, dist, lanes: knobs.lanes, L: g.L,
      factors: formationOf(g.n), rows: rowsView, beats,
      ghosts: knobs.ghosts
        ? { up: formationOf(up), down: formationOf(down), upLeft: g.clampLane(g.L, widthOf(up)), downLeft: g.clampLane(g.L, widthOf(down)) }
        : null,
      sinceSmash: now - lastSmash, sinceRamp: now - lastRamp, motion: knobs.motion,
    });
    hud(kNow);
  } else {
    dist += speed * dt;
    scene.render({
      time: nowPerf / 1000, dt, beatPhase: (nowPerf / 1000 / period) % 1, beatStrength: 0.6, speed, dist, lanes: knobs.lanes, L: 4,
      factors: formationOf(knobs.start), rows: [], beats: [], ghosts: null, sinceSmash: 100, sinceRamp: 100, motion: knobs.motion,
    });
  }
}
let lastW = 0;
let lastH = 0;

function hud(kNow: number): void {
  if (!g) return;
  $('combo').innerHTML = g.combo > 0 ? `<span>combo</span><b>${g.combo}</b>${g.combo > g.knobs.streakAt ? '<i>streak</i>' : ''}` : '';
  $('peak').innerHTML = `<span>score</span><b>${fmt(g.peak)}</b>`;
  // Banked steps waiting for the downbeat: what they will make of the number.
  const pend = $('pending');
  if (g.pending > 0) {
    const r = applyReward(g.n, g.knobs.reward, g.pending) / g.n;
    pend.textContent = g.knobs.reward.startsWith('+') ? `+${fmt(applyReward(g.n, g.knobs.reward, g.pending) - g.n)}` : `×${r.toFixed(r < 1.1 ? 3 : 2)}`;
  } else pend.textContent = '';
  // The count-in: four dots filling on the beats.
  const dots = $('count');
  if (g.phase !== 'play' && kNow >= g.restartAt - 4) {
    const n = kNow - (g.restartAt - 4) + 1;
    dots.innerHTML = [1, 2, 3, 4].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('');
    dots.style.opacity = '1';
  } else if (g.phase === 'breather') {
    dots.innerHTML = [1, 2, 3, 4].map(() => '<i></i>').join('');
    dots.style.opacity = '0.5';
  } else dots.style.opacity = '0';
  readouts.speed = `${speed.toFixed(0)} m/s`;
  readouts.section = g.section(kNow);
  readouts.best = g.bestCombo;
  readouts.smashes = g.smashes;
}

// --- A bot that plays (?bot): for checks and frames ------------------------------------------

let botDone = -1;
let botShifts = 0;
const BOT_MISS = Number(params.get('botmiss') || 0);
function bot(now: number): void {
  if (!g) return;
  const k = g.beatAt(now);
  const row: Row | undefined = g.rows.get(k);
  if (!row || botDone === k || now < g.beatTime(k) - 0.01) return;
  botDone = k;
  const stamp = (now - heardNow()) * 1000 + performance.now();
  if (row.kind === 'shift') {
    if (++botShifts === BOT_MISS) return;
    const want = g.gapLeft(row);
    if (want !== g.L) onSwipe(want < g.L ? 'left' : 'right', stamp);
  } else onSwipe((row.answer > 0) === Math.random() < BOT ? 'up' : 'down', stamp);
}

// --- Start, sound, knobs ----------------------------------------------------------------------

function begin(): void {
  if (started) return;
  started = true;
  startSound();
  $('start').classList.add('gone');
}
$('start').addEventListener('click', begin);

function setMuted(m: boolean): void {
  muted = m;
  if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.02);
  $('sound').textContent = m ? 'Sound off' : 'Sound on';
  $('sound').setAttribute('aria-pressed', String(!m));
}
$('sound').addEventListener('click', () => setMuted(!muted));
setMuted(muted);

const readouts = { speed: '', section: '', best: 0, smashes: 0 };
let gui: { show: (v?: boolean) => void; _hidden: boolean } | null = null;
async function openKnobs(): Promise<void> {
  if (gui) {
    gui.show(gui._hidden);
    return;
  }
  const { default: GUI } = await import('lil-gui');
  const panel = new GUI({ title: 'Knobs', container: $('knobs') });
  gui = panel as unknown as typeof gui;
  const change = (fresh: boolean) => () => {
    save();
    if (fresh) restart();
  };
  panel.add(knobs, 'reward', [...REWARDS]).name('Reward per beat').onChange(change(false));
  panel.add(knobs, 'streakAt', 2, 64, 1).name('Streak after').onChange(change(false));
  panel.add(knobs, 'streakBonus', 1, 4, 1).name('Streak bonus ×').onChange(change(false));
  panel.add(knobs, 'rampEvery', { 'Every bar': 1, 'Every 2 bars': 2, 'Every 4 bars': 4 }).name('Jump ramps (pay out)').onChange(change(true));
  panel.add(knobs, 'breather', 0, 8, 0.5).name('Breather (s)').onChange(change(false));
  panel.add(knobs, 'smashCost', { 'Nothing': 1, '÷2': 2, '÷10': 10 }).name('A smash costs').onChange(change(false));
  panel.add(knobs, 'window', 40, 200, 5).name('Timing window (ms)').onChange(change(false));
  panel.add(knobs, 'perfect', 15, 100, 5).name('Perfect within (ms)').onChange(change(false));
  panel.add(knobs, 'early', 0, 250, 10).name('Early allowance (ms)').onChange(change(false));
  panel.add(knobs, 'density', { 'Every two beats': 'sparse', 'Phrases': 'phrased', 'Every beat': 'dense' }).name('Note density').onChange(change(true));
  panel.add(knobs, 'ghosts').name('Ghosts (n ± 1)').onChange(change(false));
  panel.add(knobs, 'start', { 'A billion': 1e9, 'Ten billion': 1e10, 'A trillion': 1e12, '10¹⁴': 1e14, 'A thousand': 1000 }).name('Starting number').onChange(change(true));
  panel.add(knobs, 'lanes', 7, 13, 1).name('Lanes').onChange(change(true));
  panel.add(knobs, 'motion', 0, 1, 0.05).name('Strip motion').onChange(change(false));
  panel.add(knobs, 'beatLines').name('Beat lines').onChange(change(false));
  panel.add(knobs, 'offset', -200, 200, 5).name('Audio offset (ms)').onChange(change(false));
  const info = panel.addFolder('Now');
  info.add(readouts, 'speed').name('Speed').listen().disable();
  info.add(readouts, 'section').name('Section').listen().disable();
  info.add(readouts, 'best').name('Best combo').listen().disable();
  info.add(readouts, 'smashes').name('Smashes').listen().disable();
  panel.add({ restart }, 'restart').name('Start again');
  panel.add(
    {
      reset: () => {
        Object.assign(knobs, { ...defaultKnobs(), ghosts: false, offset: 0, motion: 0.6, beatLines: true });
        save();
        panel.controllersRecursive().forEach((c) => c.updateDisplay());
        restart();
      },
    },
    'reset',
  ).name('Knobs as made');
}
$('knobsBtn').addEventListener('click', () => void openKnobs());

if (BOT) begin();
requestAnimationFrame(frame);
(window as unknown as { rhythm: unknown }).rhythm = {
  get g() {
    return g;
  },
  get speed() {
    return speed;
  },
  heardNow,
  knobs,
  stats,
  get sinceRamp() {
    return heardNow() - lastRamp;
  },
  get rowsView() {
    return rowsView;
  },
};
