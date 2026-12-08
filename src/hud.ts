/** On-screen readouts. Plain DOM, driven by state and events; the dial is a small canvas (src/dial.ts). */
import * as THREE from 'three';
import type { SimEvent, SimState } from './sim/sim';
import { live } from './render/colors';
import { Dial } from './dial';
import { defaultMusicSettings, targetBpm } from './audio/tempo';
import type { CardView } from './tutorial';

/** The music's beat, read for the score's glow at your peak (src/audio/audio.ts, GameAudio). */
export interface BeatSource {
  /** 0 on the beat heard now, rising to 1 just before the next; -1 with no music running */
  beatPhase(): number;
  /** the context's clock as heard now, or -1 */
  heardTime(): number;
  beatLog(): { heard: number; beats: number[] } | null;
  readonly muted: boolean;
}

/** ?peakfx=on forces the peak effect on, off keeps it off; log records the beat against the glow (window.nightfactorPeakFx). */
const peakFxParam = new URLSearchParams(window.location.search).get('peakfx');


const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export class Hud {
  /** bottom left: the score, the highest number reached in this one long run (a wipeout keeps it) */
  private scoreBox = el('score');
  private peak = this.scoreBox.querySelector<HTMLElement>('.now')!;
  private peakText = this.peak.querySelector<HTMLElement>('.n')!;
  /**
   * At your peak (Ed, 2026-12-07): the score's neon copy (faded in and out) and its halo (beating with the
   * music), each driven by a held opacity animation whose time is set each frame (no styles written).
   */
  private fxCopies = [...this.peak.querySelectorAll<HTMLElement>('.pfx > span')];
  private fxGlow = this.holdOpacity(this.peak.querySelector<HTMLElement>('.pfx .glow')!);
  private fxNeon = this.holdOpacity(this.peak.querySelector<HTMLElement>('.pfx .neon')!);
  /** how far the effect is in (0 to 1), eased; the glow last set; the beat when there is no music to follow */
  private fxK = 0;
  private fxGlowSet = -1;
  private fxNeonSet = -1;
  private fxOn = false;
  private fxPhase = 0;
  private fxLast = -1;
  private fxTempo = defaultMusicSettings();
  /** the music's beat (set by main.ts once the sound exists) */
  beat: BeatSource | null = null;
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
    // The debug button copies the debug text; the tap neither resumes nor reaches the game.
    const copy = this.pausedCard.querySelector<HTMLButtonElement>('.copydebug')!;
    copy.addEventListener('pointerdown', (e) => e.stopPropagation());
    copy.addEventListener('click', (e) => {
      e.stopPropagation();
      // Space and Esc must still resume, not press the button again.
      copy.blur();
      this.copyDebug(copy);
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
    this.attachCardSwipe();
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

  /** The pause screen's debug text (src/debugLine.ts), kept for the debug button to copy; not shown. */
  setWhere(text: string): void {
    this.debugText = text;
  }
  private debugText = '';
  private copiedTimer = 0;

  /**
   * Copy the debug text to the clipboard (Ed, 2026-12-07: "a small copy button that says 'debug'"). The
   * clipboard is written within the tap itself, which iPhone Safari requires; where the browser refuses
   * (an old one, or an insecure page), a hidden text box is selected and copied the old way.
   */
  private copyDebug(button: HTMLElement): void {
    const text = this.debugText;
    const done = (ok: boolean) => {
      button.textContent = ok ? 'copied \u2713' : 'not copied';
      button.classList.toggle('done', ok);
      clearTimeout(this.copiedTimer);
      this.copiedTimer = window.setTimeout(() => {
        button.textContent = 'debug';
        button.classList.remove('done');
      }, 1600);
    };
    const fallback = () => done(copyBySelection(text));
    try {
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(() => done(true), fallback);
      else fallback();
    } catch {
      fallback();
    }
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

  /** The tutorial's card (src/tutorial.ts): a swipe or a tap on < or > (+1 the next card, -1 the one before). Set by main.ts. */
  onCardNav: ((dir: 1 | -1) => void) | null = null;
  private lesson = el('lesson');
  /** <, the card and > together: what slides and is dragged */
  private lessonSlide = this.lesson.querySelector<HTMLElement>('.slide')!;
  private lessonCard = this.lesson.querySelector<HTMLElement>('.card')!;
  private lessonText = this.lessonCard.querySelector('p')!;
  private lessonRow = this.lesson.querySelector<HTMLElement>('.row')!;
  private prevButton = this.lesson.querySelector<HTMLButtonElement>('.prev')!;
  private nextButton = this.lesson.querySelector<HTMLButtonElement>('.next')!;
  private dots = this.lesson.querySelector<HTMLElement>('.dots')!;
  /** the card shown (-1 none yet), what it allows, and where a swipe has left it (CSS pixels across) */
  private cardIndex = -1;
  private cardView: CardView | null = null;
  private dragOff = 0;
  private slide: Animation | null = null;
  private snapTimer = 0;

  /**
   * The tutorial's card (Ed, 2026-12-08): a new card slides in from the left and the old one leaves to the
   * right (going back, the other way round), eased; a change on the same card (the steer-back line, the tick)
   * is made in place. < is dimmed on the first card, > until the card's task is done (then gold) or on the last.
   */
  card(view: CardView): void {
    const step = this.cardIndex < 0 ? 1 : Math.sign(view.index - this.cardIndex);
    const wasShown = this.lesson.classList.contains('show');
    // The task just done on the card in view: the whole card pulses once (Ed, 2026-12-08).
    const justDone = step === 0 && wasShown && view.done && !this.cardView?.done && view.index === view.reached;
    if (step !== 0 && wasShown && this.cardIndex >= 0) this.slideOut(step);
    this.cardIndex = view.index;
    this.cardView = view;
    this.lessonText.innerHTML = view.html;
    this.lessonCard.classList.toggle('done', view.done);
    this.prevButton.disabled = !view.back;
    this.nextButton.disabled = !view.forward;
    this.nextButton.classList.toggle('ready', view.forward && view.index === view.reached);
    if (this.dots.children.length !== view.count) this.dots.innerHTML = '<i></i>'.repeat(view.count);
    [...this.dots.children].forEach((d, i) => {
      d.classList.toggle('reached', i <= view.reached);
      d.classList.toggle('here', i === view.index);
    });
    this.lesson.classList.add('show');
    if (step !== 0) this.slideIn(step);
    else if (this.dragOff !== 0 && !this.dragging) this.springBack();
    if (justDone) this.pulseCard();
  }

  /** One gold pulse of the whole card: a swell and a glow that fades, as its task is done. */
  private pulseCard(): void {
    const card = this.lessonCard;
    if (typeof card.animate !== 'function' || this.dragging) return;
    card.animate(
      [
        { transform: 'scale(1)', boxShadow: '0 0 0 rgba(255, 225, 77, 0)' },
        { transform: 'scale(1.07)', boxShadow: '0 0 26px 6px rgba(255, 225, 77, 0.65)', offset: 0.35 },
        { transform: 'scale(1)', boxShadow: '0 0 0 rgba(255, 225, 77, 0)' },
      ],
      { duration: 650, easing: 'cubic-bezier(0.3, 0.7, 0.4, 1)', composite: 'add' },
    );
  }

  /** How far a card travels to leave the screen, CSS pixels. */
  private get offscreen(): number {
    return window.innerWidth / 2 + this.lessonSlide.offsetWidth / 2 + 24;
  }

  /** A copy of the card on screen, with its < and >, leaves to the right (step 1) or the left (step -1), from wherever a swipe left it. */
  private slideOut(step: number): void {
    const out = this.lessonSlide.cloneNode(true) as HTMLElement;
    out.classList.add('out');
    out.setAttribute('aria-hidden', 'true');
    out.querySelectorAll('button').forEach((b) => (b.tabIndex = -1));
    this.lessonRow.appendChild(out);
    const from = this.dragOff;
    if (typeof out.animate !== 'function') return out.remove();
    out
      .animate(
        [
          { transform: `translateX(${from}px)`, opacity: 1 },
          { transform: `translateX(${step * this.offscreen}px)`, opacity: 0.2 },
        ],
        { duration: 380, easing: 'cubic-bezier(0.4, 0, 0.7, 0.6)', fill: 'forwards' },
      )
      .finished.then(() => out.remove(), () => out.remove());
  }

  /** The card, with its < and >, comes in from the left (step 1) or the right (step -1) and eases to a stop. */
  private slideIn(step: number): void {
    clearTimeout(this.snapTimer);
    this.dragOff = 0;
    this.lessonSlide.style.transform = '';
    this.slide?.cancel();
    if (typeof this.lessonSlide.animate !== 'function') return;
    this.slide = this.lessonSlide.animate(
      [
        { transform: `translateX(${-step * this.offscreen}px)`, opacity: 0.2 },
        { transform: 'translateX(0)', opacity: 1 },
      ],
      { duration: 460, delay: 60, easing: 'cubic-bezier(0.16, 0.84, 0.3, 1)', fill: 'backwards' },
    );
  }

  /** A swipe that did not move to another card: the card eases back to the middle. */
  private springBack(): void {
    clearTimeout(this.snapTimer);
    const from = this.dragOff;
    this.dragOff = 0;
    this.lessonSlide.style.transform = '';
    if (from === 0 || typeof this.lessonSlide.animate !== 'function') return;
    this.slide?.cancel();
    this.slide = this.lessonSlide.animate([{ transform: `translateX(${from}px)` }, { transform: 'translateX(0)' }], {
      duration: 260,
      easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)',
    });
  }

  private dragging = false;

  /**
   * Swipes on the card (they never reach the game underneath, so they neither steer nor change the number):
   * the card follows the finger across; let go past a third of its width, or flicked, it moves on (right)
   * or back (left) if that way is open, and otherwise eases back. A way that is closed drags stiffly.
   * Taps on < and > do the same; on a keyboard, comma and full stop (the < and > keys).
   */
  private attachCardSwipe(): void {
    const card = this.lessonSlide;
    // The row takes the swipe; the card and its < and > move together.
    const row = this.lessonRow;
    let id: number | null = null;
    let x0 = 0;
    let y0 = 0;
    let t0 = 0;
    let dx = 0;
    row.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (id !== null) return;
      id = e.pointerId;
      x0 = e.clientX;
      y0 = e.clientY;
      t0 = performance.now();
      dx = 0;
      this.dragging = false;
    });
    row.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      dx = e.clientX - x0;
      const dy = e.clientY - y0;
      if (!this.dragging) {
        if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return;
        this.dragging = true;
        this.slide?.cancel();
        clearTimeout(this.snapTimer);
        try {
          row.setPointerCapture(e.pointerId);
        } catch {
          /* the drag still works while the pointer stays over the card */
        }
      }
      const open = dx > 0 ? this.cardView?.forward : this.cardView?.back;
      this.dragOff = open ? dx : dx * 0.25;
      card.style.transform = `translateX(${this.dragOff}px)`;
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = null;
      if (!this.dragging) return;
      this.dragging = false;
      const dir = dx > 0 ? 1 : -1;
      const open = dir > 0 ? this.cardView?.forward : this.cardView?.back;
      const speed = Math.abs(dx) / Math.max(1, performance.now() - t0);
      const far = Math.abs(dx) > Math.min(90, card.offsetWidth / 3) || (speed > 0.5 && Math.abs(dx) > 30);
      if (open && far && e.type === 'pointerup') {
        this.onCardNav?.(dir);
        // The tutorial takes it at its next step; if nothing comes (paused), ease back.
        this.snapTimer = window.setTimeout(() => this.springBack(), 300);
      } else this.springBack();
    };
    row.addEventListener('pointerup', end);
    row.addEventListener('pointercancel', end);
    // A drag that ends over a button is not a tap on it.
    const tap = (button: HTMLButtonElement, dir: 1 | -1) => {
      button.addEventListener('click', (e) => {
        e.stopPropagation();
        button.blur();
        if (Math.abs(dx) < 8 && !button.disabled) this.onCardNav?.(dir);
      });
    };
    tap(this.prevButton, -1);
    tap(this.nextButton, 1);
    window.addEventListener('keydown', (e) => {
      if (!this.lesson.classList.contains('show') || e.repeat) return;
      if ((e.key === ',' || e.key === '<') && this.cardView?.back) this.onCardNav?.(-1);
      else if ((e.key === '.' || e.key === '>') && this.cardView?.forward) this.onCardNav?.(1);
    });
  }

  clear(): void {
    this.lesson.classList.remove('show');
    this.cardIndex = -1;
    this.cardView = null;
  }

  showStart(): void {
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
      const text = String(state.peak);
      this.peakText.textContent = text;
      for (const copy of this.fxCopies) copy.textContent = text;
      // A long score steps down a size, so on a phone it never runs into the pause and sound buttons beside it.
      const digits = text.length;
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
    this.peakEffect(state);
  }

  /** A paused animation of an element's opacity from 0 to 1 over 1000 ms: its currentTime sets the opacity. */
  private holdOpacity(target: HTMLElement): Animation | null {
    if (typeof target.animate !== 'function') return null;
    const a = target.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 1000, fill: 'both' });
    a.pause();
    a.currentTime = 0;
    return a;
  }

  /**
   * At your peak (Ed, 2026-12-07; question 459: cycling neon that pulses on the beat): while the number you
   * are on is your score and above 20, the score cycles slowly through the logo's cyan, pink and gold (CSS)
   * and its halo swells on each beat of the music heard, read from the music engine's own clock. It eases in
   * within about a third of a second and out a little slower; it is off during the wipeout shot (letterbox), on the
   * title card and on the pause screen. With the sound muted it still follows the (silent) music's beat,
   * more gently; with no music running at all it keeps a gentle beat of its own at the tempo the music
   * would have at this speed.
   */
  private peakEffect(state: SimState): void {
    const now = performance.now();
    const dt = this.fxLast < 0 ? 0 : Math.min(0.1, (now - this.fxLast) / 1000);
    this.fxLast = now;
    const atPeak = state.alive && state.score === state.peak && state.peak > 20;
    const hidden =
      this.root.classList.contains('titled') || this.root.classList.contains('paused') || document.documentElement.classList.contains('letterboxed');
    const want = peakFxParam === 'off' ? 0 : (peakFxParam === 'on' || atPeak) && !hidden ? 1 : 0;
    // Eased both ways, never snapping, but quick (Ed, 2026-12-07: faster): in with a time constant of 0.12 s, out with 0.18 s.
    this.fxK += (want - this.fxK) * (1 - Math.exp(-dt / (want > this.fxK ? 0.12 : 0.18)));
    if (want === 0 && this.fxK < 0.003) this.fxK = 0;
    const on = this.fxK > 0;
    if (on !== this.fxOn) {
      this.fxOn = on;
      this.scoreBox.classList.toggle('peakfx', on);
    }
    if (!on) return;

    // The beat: from the music heard when it is running, else a beat of our own at the tempo it would have.
    let phase = this.beat ? this.beat.beatPhase() : -1;
    const fromMusic = phase >= 0;
    if (fromMusic) this.fxPhase = phase;
    else {
      this.fxPhase = (this.fxPhase + (dt * targetBpm(this.fxTempo, state.speed, 'synth')) / 60) % 1;
      phase = this.fxPhase;
    }
    // A quick swell into the beat (the last 7% of the one before) and a decay through it: brightest on the beat.
    const lead = phase > 0.93 ? ((phase - 0.93) / 0.07) ** 2 : 0;
    const env = Math.max(lead, Math.exp(-5 * phase));
    const gentle = !fromMusic || this.beat!.muted;
    const glow = this.fxK * (gentle ? 0.25 + 0.35 * env : 0.15 + 0.85 * env);
    if (this.fxNeon && Math.abs(this.fxK - this.fxNeonSet) > 0.002) {
      this.fxNeonSet = this.fxK;
      this.fxNeon.currentTime = this.fxK * 1000;
    }
    if (this.fxGlow && Math.abs(glow - this.fxGlowSet) > 0.002) {
      this.fxGlowSet = glow;
      this.fxGlow.currentTime = glow * 1000;
    }
    if (peakFxParam === 'log') this.logBeat(now, phase, glow, fromMusic);
  }

  /** ?peakfx=log: each frame's time, the clock heard, the beat phase and the glow, for checks (window.nightfactorPeakFx). */
  private logBeat(now: number, phase: number, glow: number, fromMusic: boolean): void {
    const w = window as unknown as { nightfactorPeakFx?: { samples: number[][]; beats: () => unknown } };
    if (!w.nightfactorPeakFx) w.nightfactorPeakFx = { samples: [], beats: () => this.beat?.beatLog() ?? null };
    const samples = w.nightfactorPeakFx.samples;
    samples.push([now, this.beat ? this.beat.heardTime() : -1, phase, glow, fromMusic ? 1 : 0]);
    if (samples.length > 4000) samples.splice(0, 1000);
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

/** Copy text the old way: select it in a hidden text box and ask the browser to copy (true if it did). */
function copyBySelection(text: string): boolean {
  const box = document.createElement('textarea');
  box.value = text;
  box.readOnly = true;
  // 16px, so iPhone Safari does not zoom in to it; off screen, so nothing flickers.
  box.style.cssText = 'position:fixed;left:-9999px;top:0;font-size:16px;opacity:0;';
  document.body.appendChild(box);
  let ok = false;
  try {
    box.focus();
    box.select();
    box.setSelectionRange(0, text.length);
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  box.remove();
  window.getSelection?.()?.removeAllRanges();
  return ok;
}
