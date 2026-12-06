/** On-screen readouts. Plain DOM, driven by state and events; the dial is a small canvas (src/dial.ts). */
import * as THREE from 'three';
import type { SimEvent, SimState } from './sim/sim';
import { live, livePrime } from './render/colors';
import { factorise } from './sim/primes';
import { Dial } from './dial';


/** `?pausescore=number` writes the peak alone on the pause screen; otherwise as its equation. */
const PAUSE_SCORE = new URLSearchParams(location.search).get('pausescore') ?? 'equation';

const WHITE = new THREE.Color(1, 1, 1);

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export class Hud {
  /** top left: the score, the highest number reached in this one long run (a wipeout keeps it) */
  private peak = el('score').querySelector<HTMLElement>('.now')!;
  /** bottom left: the number you are on now, in the dial, and counted round it */
  private dialBox = el('dial');
  private dial = new Dial(this.dialBox.querySelector('canvas')!);
  private accent = { r: 0, g: 0, b: 0 };
  private mute = el<HTMLButtonElement>('mute');
  private pauseButton = el<HTMLButtonElement>('pause');
  private pausedCard = el('paused');
  private pausable: boolean | null = null;
  private root = el('hud');
  private banner = el('banner');
  private bannerTitle = this.banner.querySelector('h1')!;
  private bannerText = this.banner.querySelector('p')!;
  private flash = el('flash');
  /** the best score ever reached in this browser (kept in its storage), shown on the title card */
  private best = 0;
  private bestLine = el('title').querySelector<HTMLElement>('.best')!;
  private lastScore = -1;
  private lastNumber = -1;

  /**
   * onPause is called when the pause button or the paused card is tapped;
   * main.ts decides whether that pauses or resumes.
   */
  constructor(muted: boolean, onMute: (muted: boolean) => void, onPause: () => void) {
    for (const target of [this.pauseButton, this.pausedCard]) {
      // Keep the tap away from the swipe handler on the canvas underneath.
      target.addEventListener('pointerdown', (e) => e.stopPropagation());
      target.addEventListener('click', () => onPause());
    }
    // Touch screens have no Esc key: tell them to tap.
    const touch = window.matchMedia?.('(pointer: coarse)').matches;
    this.pausedCard.querySelector('.card p')!.textContent = touch ? 'Tap to resume' : 'Esc to resume';
    this.pausedCard.querySelector('.hint')!.textContent = touch ? 'Paused \u00b7 tap to resume' : 'Paused \u00b7 Esc to resume';
    this.mute.classList.toggle('off', muted);
    this.mute.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.mute.addEventListener('click', () => {
      const off = this.mute.classList.toggle('off');
      onMute(off);
    });
    try {
      this.best = Number(localStorage.getItem('battlebike.bestScore')) || 0;
    } catch {
      /* storage unavailable: play without a saved best */
    }
    // The title card shows the best score ever reached here, once there is one worth showing.
    if (this.best > 2) {
      this.bestLine.querySelector('b')!.textContent = String(this.best);
      this.bestLine.hidden = false;
    }
  }

  /** A new best: remember it in the browser for the title card next time (the run itself goes on). */
  private saveBest(peak: number): void {
    if (peak <= this.best) return;
    this.best = peak;
    try {
      localStorage.setItem('battlebike.bestScore', String(peak));
    } catch {
      /* ignore */
    }
  }

  /** A slow glow on the score in the top left and on the dial, for the tutorial's first card. */
  highlightScore(on: boolean): void {
    el('score').classList.toggle('glow', on);
    this.dialBox.classList.toggle('glow', on);
  }

  /**
   * Show or take away the paused card (and switch the pause button to a play triangle).
   * @param posed the pause screen's picture is drawn under the card (src/render/pauseScene.ts): the card
   *              then shows the logo and the score (the peak) over it; otherwise it blurs the frame itself
   */
  showPaused(on: boolean, peak = 0, posed = false): void {
    this.root.classList.toggle('posed', on && posed);
    document.documentElement.classList.toggle('nf-posed', on && posed);
    if (on && posed) this.writePausedScore(peak);
    this.root.classList.toggle('paused', on);
  }

  /**
   * The pause screen's score: the peak, large, alone or as its equation (360 = 5 × 3 × 3 × 2 × 2 × 2, the
   * primes in their colours, largest first; written with powers, 5 × 3² × 2³, once there are more than
   * eight riders). `?pausescore=number` shows the number alone (a call for Ed).
   */
  private writePausedScore(peak: number): void {
    const box = this.pausedCard.querySelector<HTMLElement>('.eq')!;
    const text = String(peak);
    const w = window.innerWidth;
    const h = window.innerHeight;
    // Zen Dots is wide (a digit is about 0.9 em): the number shrinks to fit the screen's width.
    const size = Math.max(18, Math.min(h < 560 ? 44 : 64, w * 0.15, (w - 40) / (text.length * 0.92)));
    box.style.fontSize = `${Math.round(size)}px`;
    box.style.setProperty('--glow', `#${live.accent.color.getHexString()}`);
    box.textContent = '';
    const span = (cls: string, content: string, color?: string) => {
      const e = document.createElement('span');
      e.className = cls;
      e.textContent = content;
      if (color) e.style.color = color;
      return e;
    };
    box.append(span('n', text));
    const equation = PAUSE_SCORE !== 'number' && peak >= 2;
    box.classList.toggle('equation', equation);
    if (!equation) return;
    const factors = factorise(peak);
    const riders = factors.reduce((sum, f) => sum + f.e, 0);
    const rest = document.createElement('span');
    rest.className = 'rest';
    rest.append(span('op', '='));
    let first = true;
    for (const f of factors) {
      // The prime's colour, lifted a little so a dark prime still reads against the night.
      const color = `#${livePrime(f.p).color.clone().lerp(WHITE, 0.3).getHexString()}`;
      const times = riders > 8 ? 1 : f.e;
      for (let k = 0; k < times; k++) {
        if (!first) rest.append(span('op', '\u00d7'));
        first = false;
        const term = span('f', String(f.p), color);
        if (riders > 8 && f.e > 1) {
          const sup = document.createElement('sup');
          sup.textContent = String(f.e);
          term.append(sup);
        }
        rest.append(term);
      }
    }
    box.append(rest);
  }

  /** The pause button is only there while there is a ride to pause (not on the title card, nor in the moments of a wipeout). */
  setPausable(on: boolean): void {
    if (on === this.pausable) return;
    this.pausable = on;
    this.root.classList.toggle('unpausable', !on);
  }

  /** Take the title card away and bring up the readouts. */
  hideTitle(): void {
    this.root.classList.remove('titled');
  }

  /** Put a message in the middle of the screen until it is replaced or cleared (the tutorial's prompts). */
  say(title: string, html: string): void {
    this.bannerTitle.textContent = title;
    this.bannerText.innerHTML = html;
    this.banner.classList.toggle('lesson', title === '');
    this.banner.classList.add('show');
  }

  clear(): void {
    this.banner.classList.remove('show');
  }

  showStart(): void {
    this.banner.classList.remove('lesson');
    this.bannerTitle.textContent = '';
    const touch = window.matchMedia?.('(pointer: coarse)').matches;
    this.bannerText.innerHTML = touch
      ? 'Swipe up +1 &middot; down &minus;1<br>Swipe sideways to steer'
      : 'Up arrow +1 &middot; down arrow &minus;1<br>Left and right arrows to steer';
    this.banner.classList.add('show');
    window.setTimeout(() => {
      if (this.bannerTitle.textContent === '') this.banner.classList.remove('show');
    }, 3200);
  }

  private flashScreen(strength: number, color: string): void {
    this.flash.style.transition = 'none';
    this.flash.style.background = color;
    this.flash.style.opacity = String(strength);
    requestAnimationFrame(() => {
      this.flash.style.transition = 'opacity 0.5s';
      this.flash.style.opacity = '0';
    });
  }

  handle(events: readonly SimEvent[], _state: SimState): void {
    for (const e of events) {
      if (e.type === 'crash') {
        // No card: a new 2 rides in a moment later and the run goes on. The flash reads as the biggest
        // hit there is without whiting out the screen (Ed, 2026-12-06; it was 0.7): the wreck, the road
        // and the new 2 arriving stay in sight.
        this.flashScreen(0.3, '#ffb060');
      } else if (e.type === 'hit') {
        this.flashScreen(0.45, '#ff3050');
      } else if (e.type === 'smash') {
        this.flashScreen(0.12 + 0.06 * e.obstacle.size, '#fff2d0');
      }
    }
  }

  update(state: SimState, playing = true): void {
    if (state.peak !== this.lastScore) {
      this.peak.textContent = String(state.peak);
      // A long score steps down a size, so on a phone it never runs into the pause and sound buttons' side.
      const digits = this.peak.textContent.length;
      this.peak.classList.toggle('long', digits >= 5 && digits < 7);
      this.peak.classList.toggle('longer', digits >= 7);
      if (this.lastScore >= 0 && state.peak > this.lastScore) this.pulse(this.peak);
      this.lastScore = state.peak;
      // Only the game proper counts towards the best (not the title screen or the tutorial).
      if (playing) this.saveBest(state.peak);
    }
    if (state.score !== this.lastNumber) {
      if (this.lastNumber >= 0) this.pulse(this.dialBox);
      this.lastNumber = state.score;
    }
    this.dialBox.classList.toggle('down', !state.alive);
  }

  private pulse(target: HTMLElement): void {
    target.classList.add('pulse');
    requestAnimationFrame(() => requestAnimationFrame(() => target.classList.remove('pulse')));
  }

  /**
   * The dial, fixed in the bottom left corner (CSS places it): its number, the ticks counting it, and its
   * size, smaller on a narrow screen. A long number runs out to the right, never as far as the
   * pause and sound buttons.
   */
  updateDial(state: SimState): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const narrow = w < 560;
    const radius = Math.round(narrow ? THREE.MathUtils.clamp(w * 0.13, 40, 54) : THREE.MathUtils.clamp(h * 0.1, 50, 80));
    const room = Math.max(radius * 3, w - (narrow ? 10 : 16) - 130);
    live.accent.color.getRGB(this.accent, THREE.SRGBColorSpace);
    this.dial.update(state.score, this.accent.r, this.accent.g, this.accent.b, radius, room);
  }
}
