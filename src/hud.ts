/** On-screen readouts. Plain DOM, driven by state and events; the dial is a small canvas (src/dial.ts). */
import * as THREE from 'three';
import type { SimEvent, SimState } from './sim/sim';
import { live } from './render/colors';
import { Dial } from './dial';


const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export class Hud {
  /** bottom left: the score, the highest number reached in this one long run (a wipeout keeps it) */
  private peak = el('score').querySelector<HTMLElement>('.now')!;
  /** top centre (left middle in landscape): the number you are on now, in the dial, and counted round it */
  private dialBox = el('dial');
  private dialCanvas = this.dialBox.querySelector('canvas')!;
  private dial = new Dial(this.dialCanvas);
  private accent = { r: 0, g: 0, b: 0 };
  private accentCss = '';
  /** where the dial stands across the screen (CSS pixels from the left), and the glow running on it */
  private dialLeft = NaN;
  private dialTop = 0;
  private dialSide: boolean | null = null;
  private dialBottom = -1;
  private glow: Animation | null = null;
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
    // The debug text can be selected to copy it: a click that ends a selection does not resume.
    this.pausedCard.querySelector('.debug')!.addEventListener('click', (e) => {
      if (String(window.getSelection?.() ?? '').length > 0) e.stopPropagation();
    });
    // Touch screens have no Esc key: tell them to tap.
    const touch = window.matchMedia?.('(pointer: coarse)').matches;
    this.pausedCard.querySelector('.card p')!.textContent = touch ? 'Tap to resume' : 'Space or Esc to resume';
    this.pausedCard.querySelector('.hint')!.textContent = touch ? 'Paused \u00b7 tap to resume' : 'Paused \u00b7 Space or Esc to resume';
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

  /** A slow glow on the score in the bottom left and on the dial, for the tutorial's first card. */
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
    this.root.classList.toggle('paused', on);
    if (on && posed) this.writePausedScore(peak);
  }

  /** The pause screen's debug text, small in the corner: where you are in the game and a replay code (src/debugLine.ts). */
  setWhere(text: string, long = false): void {
    const debug = this.pausedCard.querySelector('.debug')!;
    debug.textContent = text;
    // A long replay code: a size smaller, so it still fits beside the riders.
    debug.classList.toggle('long', long);
  }

  /** The part of the screen the pause screen's riders stand in, between the logo and the score (0 top, 1 bottom). */
  pausedStage(): { top: number; bottom: number } {
    const r = this.stage.getBoundingClientRect();
    const h = Math.max(1, window.innerHeight);
    return { top: r.top / h, bottom: r.bottom / h };
  }
  private stage = this.pausedCard.querySelector<HTMLElement>('.stage')!;

  /** The pause screen's score: the peak, large, the number alone (Ed, 2026-12-06: no factorisation). */
  private writePausedScore(peak: number): void {
    const box = this.pausedCard.querySelector<HTMLElement>('.eq')!;
    const text = String(peak);
    const w = window.innerWidth;
    const h = window.innerHeight;
    // Zen Dots is wide (a digit is about 0.9 em): the number shrinks to fit the screen's width.
    const size = Math.max(18, Math.min(h < 560 ? 44 : 64, w * 0.15, (w - 40) / (text.length * 0.92)));
    box.style.fontSize = `${Math.round(size)}px`;
    box.style.setProperty('--glow', `#${live.accent.color.getHexString()}`);
    box.textContent = text;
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
      // A long score steps down a size, so on a phone it never runs into the pause and sound buttons beside it.
      const digits = this.peak.textContent.length;
      this.peak.classList.toggle('long', digits >= 5 && digits < 7);
      this.peak.classList.toggle('longer', digits >= 7 && digits < 11);
      this.peak.classList.toggle('longest', digits >= 11);
      this.peak.classList.toggle('most', digits >= 14);
      if (this.lastScore >= 0 && state.peak > this.lastScore) this.pulse(this.peak);
      this.lastScore = state.peak;
      // Only the game proper counts towards the best (not the title screen or the tutorial).
      if (playing) this.saveBest(state.peak);
    }
    if (state.score !== this.lastNumber) {
      if (this.lastNumber >= 0 && state.alive) this.glowDial();
      this.lastNumber = state.score;
    }
    this.dialBox.classList.toggle('down', !state.alive);
  }

  private pulse(target: HTMLElement): void {
    target.classList.add('pulse');
    requestAnimationFrame(() => requestAnimationFrame(() => target.classList.remove('pulse')));
  }

  /**
   * The pulse: each time the number you are on changes (and with it the speed), the dial blooms
   * softly and fades back over 0.45 s (Ed, 2026-12-06). It brightens the accent at most as far as
   * the hazard colour's own lightness (and by no more than a third), so it never outshines what
   * stands in the road; a soft halo in the accent does the rest. A new change restarts it.
   */
  private glowDial(): void {
    // A real flash on each change (Ed, 2026-12-06: "needs to flash more"): a bright pop with a wide
    // halo in the accent and a small swell, fading over 0.6 s.
    if (typeof this.dialCanvas.animate !== 'function') return;
    const c = (v: number) => Math.round(THREE.MathUtils.clamp(v, 0, 1) * 255);
    const rgb = `${c(this.accent.r)},${c(this.accent.g)},${c(this.accent.b)}`;
    const blur = Math.round(this.dial.width > 0 ? Math.max(10, this.dial.centre * 0.22) : 14);
    const edge = 'drop-shadow(0 0 2px rgba(0, 0, 0, 0.85))';
    // Swell about the ring's middle, not the canvas's (the number runs out to the right).
    this.dialCanvas.style.transformOrigin = `${Math.round(this.dial.centre)}px ${Math.round(this.dial.centre)}px`;
    this.glow?.cancel();
    this.glow = this.dialCanvas.animate(
      [
        { filter: `${edge} brightness(2.1) drop-shadow(0 0 ${blur}px rgba(${rgb},0.95)) drop-shadow(0 0 ${Math.round(blur * 0.4)}px rgba(255,255,255,0.8))`, transform: 'scale(1.06)' },
        { filter: `${edge} brightness(1.4) drop-shadow(0 0 ${Math.round(blur * 0.7)}px rgba(${rgb},0.6)) drop-shadow(0 0 0px transparent)`, transform: 'scale(1.02)', offset: 0.35 },
        { filter: `${edge} brightness(1) drop-shadow(0 0 0px transparent) drop-shadow(0 0 0px transparent)`, transform: 'scale(1)' },
      ],
      { duration: 600, easing: 'cubic-bezier(0.2, 0.6, 0.35, 1)' },
    );
  }

  /**
   * The dial (Ed, 2026-12-06): its number, the ticks counting it, and its size, smaller on a narrow
   * screen. On a portrait screen it stands at the top centre: the ring stays in the middle while
   * the number fits; a long number runs out of the ring to the right, and once it would pass the
   * screen's edge the whole dial slides left (CSS eases it), shrinking the digits only when even the
   * full width is not enough. On a landscape screen (a desktop, a phone on its side) it stands at
   * the left middle instead, the number running out to the right, at most about a third of the way across. It tells
   * the tutorial's cards where it ends (--dial-h; nothing in landscape).
   */
  updateDial(state: SimState): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const side = w > h;
    const narrow = w < 560;
    // Half as big again (Ed, 2026-12-06).
    const radius = Math.round(narrow ? THREE.MathUtils.clamp(w * 0.255, 78, 105) : THREE.MathUtils.clamp(h * 0.195, 98, 156));
    const margin = narrow ? 12 : 16;
    live.accent.color.getRGB(this.accent, THREE.SRGBColorSpace);
    // The score wears the palette's accent too, not white (Ed, 2026-12-06), drifting with the palette.
    const c = (v: number) => Math.round(THREE.MathUtils.clamp(v, 0, 1) * 255);
    const accentCss = `${c(this.accent.r)}, ${c(this.accent.g)}, ${c(this.accent.b)}`;
    if (accentCss !== this.accentCss) {
      this.accentCss = accentCss;
      this.root.style.setProperty('--accent-rgb', accentCss);
    }
    // In landscape the number runs at most about a third of the way across, short of the bikes and the
    // opening hint even at the ceiling's 16 digits on a phone on its side (the digits narrow to fit).
    const room = side ? Math.round(w * 0.36) - margin : w - 2 * margin;
    this.dial.update(state.score, this.accent.r, this.accent.g, this.accent.b, radius, room);
    // Across (CSS pixels from the left) and, in landscape, down: the ring's middle at the screen's middle.
    const left = side ? margin - Math.round(radius * 0.12) : Math.round(Math.max(margin, Math.min(w / 2 - this.dial.centre, w - margin - this.dial.width)));
    const top = side ? Math.round(h / 2 - this.dial.centre) : 0;
    if (left !== this.dialLeft || top !== this.dialTop) {
      // The first placing is not eased (it would slide in from the corner).
      if (Number.isNaN(this.dialLeft)) requestAnimationFrame(() => this.dialBox.classList.add('placed'));
      this.dialLeft = left;
      this.dialTop = top;
      this.dialBox.style.transform = `translate(${left}px, ${top}px)`;
    }
    if (side !== this.dialSide) {
      this.dialSide = side;
      this.dialBox.classList.toggle('side', side);
    }
    const bottom = side ? 0 : this.dial.height;
    if (bottom !== this.dialBottom) {
      this.dialBottom = bottom;
      this.root.style.setProperty('--dial-h', `${bottom}px`);
    }
  }

}
