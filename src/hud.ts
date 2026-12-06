/** On-screen readouts. Plain DOM, driven by state and events; the dial is a small canvas (src/dial.ts). */
import * as THREE from 'three';
import type { SimEvent, SimState } from './sim/sim';
import { live } from './render/colors';
import { Dial } from './dial';


const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export class Hud {
  /** top left: the score, the highest number reached this run */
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
  /** where along the road this run began (the title screen rides for a while first) */
  runStart = 0;
  private dist = el('dist').querySelector('b')!;
  private banner = el('banner');
  private bannerTitle = this.banner.querySelector('h1')!;
  private bannerText = this.banner.querySelector('p')!;
  private flash = el('flash');
  private best = 0;
  private lastDist = -1;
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
    this.pausedCard.querySelector('p')!.textContent = touch ? 'Tap to resume' : 'Esc to resume';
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
  }

  /** A slow glow on the score in the top left and on the dial, for the tutorial's first card. */
  highlightScore(on: boolean): void {
    el('score').classList.toggle('glow', on);
    this.dialBox.classList.toggle('glow', on);
  }

  /** Show or take away the paused card (and switch the pause button to a play triangle). */
  showPaused(on: boolean): void {
    this.root.classList.toggle('paused', on);
  }

  /** The pause button is only there while there is a ride to pause (not on the title or wipeout card). */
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

  private showCrash(state: SimState): void {
    const isBest = state.peak > this.best;
    if (isBest) {
      this.best = state.peak;
      try {
        localStorage.setItem('battlebike.bestScore', String(state.peak));
      } catch {
        /* ignore */
      }
    }
    this.banner.classList.remove('lesson');
    this.bannerTitle.textContent = 'WIPEOUT';
    this.bannerText.innerHTML =
      `Peak score ${state.peak} &middot; ${Math.floor(state.dist - this.runStart)} m<br>` +
      `${isBest ? 'New best' : `Best ${this.best}`}<br>Tap to ride again`;
    this.banner.classList.add('show');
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

  handle(events: readonly SimEvent[], state: SimState): void {
    for (const e of events) {
      if (e.type === 'crash') {
        this.showCrash(state);
        this.flashScreen(0.7, '#ffb060');
      } else if (e.type === 'hit') {
        this.flashScreen(0.45, '#ff3050');
      } else if (e.type === 'smash') {
        this.flashScreen(0.12 + 0.06 * e.obstacle.size, '#fff2d0');
      }
    }
  }

  update(state: SimState): void {
    const d = Math.max(0, Math.floor(state.dist - this.runStart));
    if (d !== this.lastDist) {
      this.dist.textContent = `${d} m`;
      this.lastDist = d;
    }
    if (state.peak !== this.lastScore) {
      this.peak.textContent = String(state.peak);
      // A long score steps down a size, so on a phone it never runs into the distance.
      const digits = this.peak.textContent.length;
      this.peak.classList.toggle('long', digits >= 5 && digits < 7);
      this.peak.classList.toggle('longer', digits >= 7);
      if (this.lastScore >= 0 && state.peak > this.lastScore) this.pulse(this.peak);
      this.lastScore = state.peak;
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
