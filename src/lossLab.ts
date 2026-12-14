/**
 * The loss lab (losses.html; Ed, 2026-12-14, question 639: "Both, each its own"): the sounds of bikes lost at a split in
 * hyperspace (Sfx.splitLoss) and at a fork in the city (Sfx.forkLoss), three takes of each, left or right, one to three
 * bikes at once, over the starfield's music or the city's, so Ed can pick before they are heard in the game (where
 * SPLIT_TAKE and FORK_TAKE in sfx.ts say which plays). Built as one file with `vite build --mode losslab`.
 */
import { masterLimiter } from './audio/masterLimiter';
import { Music } from './audio/music';
import { FORK_TAKE, FORK_TAKES, Sfx, SPLIT_TAKE, SPLIT_TAKES } from './audio/sfx';
import { defaultMusicSettings } from './audio/tempo';

const $ = (id: string) => document.getElementById(id)!;
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let sfx: Sfx | null = null;
let music: Music | null = null;
let musicKind: 'none' | 'city' | 'star' = 'none';
let count = 1;

function sound(): void {
  if (ctx) return;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  ctx = new Ctor({ latencyHint: 'playback' });
  master = ctx.createGain();
  const lim = masterLimiter(ctx);
  master.connect(lim.input);
  lim.output.connect(ctx.destination);
  sfx = new Sfx(ctx, master);
}

/** The music under the sounds: none, the city's synthwave, or hyperspace with the starfield lead. */
function setMusic(kind: typeof musicKind): void {
  sound();
  if (!ctx || !master) return;
  void ctx.resume();
  musicKind = kind;
  if (music) {
    music.stop();
    try {
      music.out.disconnect();
    } catch {
      /* already */
    }
    music = null;
  }
  if (kind !== 'none') {
    const m = new Music(ctx, master);
    m.settings = { ...defaultMusicSettings() };
    m.dnbEnabled = false;
    m.skipIntro();
    m.setSpeed(kind === 'star' ? 161 : 28);
    m.setEnergy(kind === 'star' ? 1 : 0.8);
    if (kind === 'star') {
      m.setHyperspace(true);
      m.setStarfield(true);
    }
    m.start();
    music = m;
  }
  showRows();
}

function showRows(): void {
  $('musicRow').innerHTML = (
    [
      ['none', 'None'],
      ['star', 'Hyperspace, the starfield'],
      ['city', 'The city'],
    ] as const
  )
    .map(([k, name]) => `<button data-music="${k}" aria-pressed="${musicKind === k}">${name}</button>`)
    .join(' ');
  $('countRow').innerHTML = [1, 2, 3].map((n) => `<button data-count="${n}" aria-pressed="${count === n}">${n}</button>`).join(' ');
}

function takes(el: HTMLElement, kind: 'split' | 'fork', names: readonly string[], inGame: number): void {
  el.innerHTML = names
    .map(
      (name, i) =>
        `<div class="take"><span><b>${name}</b>${i === inGame ? '<span class="game">· in the game</span>' : ''}</span>` +
        `<button class="play" data-kind="${kind}" data-take="${i}" data-side="-1">◀ Left</button>` +
        `<button class="play" data-kind="${kind}" data-take="${i}" data-side="1">Right ▶</button></div>`,
    )
    .join('');
}

document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!b) return;
  if (b.dataset.music) return setMusic(b.dataset.music as typeof musicKind);
  if (b.dataset.count) {
    count = Number(b.dataset.count);
    return showRows();
  }
  if (b.dataset.kind) {
    sound();
    if (!ctx || !sfx) return;
    void ctx.resume();
    const side = Number(b.dataset.side) as -1 | 1;
    const take = Number(b.dataset.take);
    if (b.dataset.kind === 'split') sfx.splitLoss(side, count, take);
    else sfx.forkLoss(side, count, take);
  }
});

takes($('splitTakes'), 'split', SPLIT_TAKES, SPLIT_TAKE);
takes($('forkTakes'), 'fork', FORK_TAKES, FORK_TAKE);
showRows();
