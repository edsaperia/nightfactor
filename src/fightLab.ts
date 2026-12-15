/**
 * The fight sounds lab (fights.html; Ed, 2026-12-14: "Fights need to be much more pronounced; ... heavier impact, deeper
 * and more intense sound"; question 644): each weapon's exchange (tanks, lasers, rockets, bolts), near (30 m), mid (110 m)
 * or far (250 m), in each style (FIGHT_STYLES: as before, heavy, heaviest) and strength, over the city's music, which
 * dips under a big near hit as in the game. Built as one file with `vite build --mode fightlab`.
 */
import { masterLimiter } from './audio/masterLimiter';
import { Music } from './audio/music';
import { applyFightShock, FIGHT_STYLE, FIGHT_STYLES, fightDuck, fightLag, fightShock, Sfx, type FightSound } from './audio/sfx';
import { defaultMusicSettings } from './audio/tempo';

const $ = (id: string) => document.getElementById(id)!;
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let duck: GainNode | null = null;
/** the world (the music; in the game the effects too) that a big near hit drops and dulls */
let worldFilter: BiquadFilterNode | null = null;
let worldGain: GainNode | null = null;
let sfx: Sfx | null = null;
let music: Music | null = null;
let musicOn = false;
let style = FIGHT_STYLE;
let strength = 1;

function sound(): void {
  if (ctx) return;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  ctx = new Ctor({ latencyHint: 'playback' });
  master = ctx.createGain();
  const lim = masterLimiter(ctx);
  master.connect(lim.input);
  lim.output.connect(ctx.destination);
  worldFilter = ctx.createBiquadFilter();
  worldFilter.type = 'lowpass';
  worldFilter.frequency.value = 20000;
  worldFilter.Q.value = 0.5;
  worldGain = ctx.createGain();
  worldFilter.connect(worldGain);
  worldGain.connect(master);
  duck = ctx.createGain();
  duck.connect(worldFilter);
  sfx = new Sfx(ctx, worldFilter);
  sfx.front = master;
}

function setMusic(on: boolean): void {
  sound();
  if (!ctx || !duck) return;
  void ctx.resume();
  musicOn = on;
  if (music) {
    music.stop();
    try {
      music.out.disconnect();
    } catch {
      /* already */
    }
    music = null;
  }
  if (on) {
    const m = new Music(ctx, duck);
    m.settings = { ...defaultMusicSettings() };
    m.dnbEnabled = false;
    m.skipIntro();
    m.setSpeed(28);
    m.setEnergy(0.8);
    m.start();
    music = m;
  }
  rows();
}

/** One step of a fight, as the game plays it: its sound, and the music's dip under a big near hit. */
function hit(kind: FightSound, size: number, d: number, machine: 'tank' | 'mech'): void {
  if (!ctx || !sfx || !duck) return;
  // (FightEvent.impact as the game sends it: a tank's shell 1, a rocket 0.8, a laser 0.5, a bolt 0.35)
  const impact = kind.startsWith('rocket') ? 0.8 : kind.startsWith('laser') ? 0.5 : kind.startsWith('bolt') ? 0.35 : 1;
  sfx.fight(kind, size, d, machine, style, strength, impact);
  const db = fightDuck(kind, d, style, strength);
  if (db > 0.1) {
    const t = ctx.currentTime + fightLag(d, style);
    duck.gain.cancelScheduledValues(t);
    duck.gain.setValueAtTime(duck.gain.value, t);
    duck.gain.linearRampToValueAtTime(Math.min(duck.gain.value, Math.pow(10, -db / 20)), t + 0.012);
    duck.gain.setTargetAtTime(1, t + 0.06, 0.09);
  }
  // weapons of war: everything else goes quiet and dull for a moment, a very near blast ringing in the ears
  const shock = fightShock(kind, d, style, strength);
  if (shock.db > 0.1 && worldGain && worldFilter) {
    applyFightShock(worldGain, worldFilter, shock, ctx.currentTime + fightLag(d, style));
    sfx.earRing(shock.ring);
  }
}

type Step = [number, FightSound, number, number, 'tank' | 'mech'];
/** Each weapon's exchange, at distance d: [seconds in, sound, size, distance, machine]. */
const FIGHTS: Record<string, (d: number) => Step[]> = {
  'Tank shells': (d) => [
    [0, 'aim', 0, d, 'tank'],
    ...[0.6, 2.4, 4.2].flatMap((t, i): Step[] => [[t, 'shell', 0.45, i % 2 ? d + 8 : d, 'tank'], [t, 'shellHit', 0.45, i % 2 ? d : d + 8, 'tank'], [t, 'jolt', 0, i % 2 ? d : d + 8, 'tank']]),
  ],
  // (Ed, 2026-12-15: the firing sound now what was the impact, the impact a deeper smash: each alone)
  'Cannon firing, alone': (d) => [[0, 'shell', 0.45, d, 'tank']],
  'Shell striking, alone': (d) => [[0, 'shellHit', 0.45, d, 'tank']],
  'Laser duel': (d) => [
    [0, 'aim', 0.4, d, 'mech'],
    ...[0.5, 1.6, 2.5, 3.7].flatMap((t, i): Step[] => [[t, 'laser', 0.4, i % 2 ? d + 10 : d, 'mech'], [t + 0.12, 'laserHit', 0.4, i % 2 ? d : d + 10, 'mech'], [t + 0.12, 'jolt', 0.4, i % 2 ? d : d + 10, 'mech']]),
  ],
  'Rocket salvo': (d) => [
    [0, 'burst', 0.8, d, 'mech'],
    ...[0, 0.25, 0.5, 0.75].flatMap((k): Step[] => [[k, 'rocket', 0.8, d, 'mech'], [k + 0.35, 'rocketHit', 0.8, d + 12, 'mech'], [k + 0.35, 'jolt', 0.5, d + 12, 'mech']]),
  ],
  'Bolt burst': (d) => [
    [0, 'burst', 0.35, d, 'mech'],
    ...Array.from({ length: 6 }, (_, k): Step[] => [[k * 0.09, 'bolt', 0.35, d, 'mech'], [k * 0.09 + 0.06, 'boltHit', 0.35, d + 10, 'mech']]).flat(),
  ],
  // (Ed, 2026-12-15: "the salvos should be three times longer": 18 bolts; the drawing decides how many, the sound follows)
  'Bolt burst, three times longer': (d) => [
    [0, 'burst', 0.35, d, 'mech'],
    ...Array.from({ length: 18 }, (_, k): Step[] => [[k * 0.09, 'bolt', 0.35, d, 'mech'], [k * 0.09 + 0.06, 'boltHit', 0.35, d + 10, 'mech']]).flat(),
  ],
  'Blows and a block': (d) => [
    [0, 'blow', 0.6, d, 'mech'],
    [0.7, 'blow', 0.6, d, 'mech'],
    [1.3, 'block', 0.6, d, 'mech'],
  ],
};

function play(name: string, d: number): void {
  sound();
  if (!ctx) return;
  void ctx.resume();
  for (const [t, kind, size, dist, machine] of FIGHTS[name](d)) setTimeout(() => hit(kind, size, dist, machine), t * 1000);
}

function rows(): void {
  $('musicRow').innerHTML = `<button data-music="1" aria-pressed="${musicOn}">The city</button> <button data-music="0" aria-pressed="${!musicOn}">None</button>`;
  $('styleRow').innerHTML = FIGHT_STYLES.map((n, i) => `<button data-style="${i}" aria-pressed="${style === i}">${n}${i === FIGHT_STYLE ? ' (the game)' : ''}</button>`).join(' ');
  $('strengthRow').innerHTML = [0.5, 1, 1.5].map((k) => `<button data-strength="${k}" aria-pressed="${strength === k}">${k === 1 ? 'As made' : k < 1 ? 'Half' : 'One and a half'}</button>`).join(' ');
}

$('fights').innerHTML = Object.keys(FIGHTS)
  .map((name) => `<div class="take"><span><b>${name}</b></span>` + ([['Near', 30], ['Mid', 110], ['Far', 250]] as const).map(([w, d]) => `<button class="play" data-fight="${name}" data-d="${d}">${w}</button>`).join('') + '</div>')
  .join('');

document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!b) return;
  if (b.dataset.music) return setMusic(b.dataset.music === '1');
  if (b.dataset.style) {
    style = Number(b.dataset.style);
    return rows();
  }
  if (b.dataset.strength) {
    strength = Number(b.dataset.strength);
    return rows();
  }
  if (b.dataset.fight) play(b.dataset.fight, Number(b.dataset.d));
});

rows();
