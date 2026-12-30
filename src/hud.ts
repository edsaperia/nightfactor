/** On-screen readouts. Plain DOM, driven by state and events; the dial is a small canvas (src/dial.ts). */
import { keptAs } from './levelsOn';
import { TITLE_EXIT_S, titleExitScale } from './titleExit';
import { makeQr, QR_STEP, QR_URL, QUIET, qrCells, qrGlitch, type QrCell, type QrCode } from './qr';
import * as THREE from 'three';
import type { SimEvent, SimState } from './sim/sim';
import { live } from './render/colors';
import { Dial } from './dial';
import { defaultMusicSettings, targetBpm } from './audio/tempo';
import { ScoreDots } from './scoreDots';
import { QED } from './ending';
import type { CardView } from './tutorial';
import { burnsThrough } from './render/burnHoles';
import { switches } from './urlParams';

/** The pause screen's tutorial button asks first from this score up (Ed, 2026-12-09): below it there is little to lose. */
export const TUTORIAL_CONFIRM_FROM = 12;

/** What the pause screen's tutorial button needs from the game (main.ts). */
export interface TutorialGame {
  /** the tutorial is running */
  running(): boolean;
  /** the score: the peak of this run, which starting the tutorial would end */
  score(): number;
  /** end this run and start the tutorial */
  start(): void;
  /** end the tutorial, for play from here */
  end(): void;
}

/** The music's beat, read for the score's flames at your peak (src/audio/audio.ts, GameAudio). */
export interface BeatSource {
  /** 0 on the beat heard now, rising to 1 just before the next; -1 with no music running */
  beatPhase(): number;
  /** the context's clock as heard now, or -1 */
  heardTime(): number;
  beatLog(): { heard: number; beats: number[] } | null;
  readonly muted: boolean;
}

/** ?peakfx=on forces the flames on, off keeps them off; log records the beat against the flames' level (window.nightfactorPeakFx). */
const peakFxParam = switches(window.location.search).get('peakfx');


const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export class Hud {
  /** bottom left: the score, the highest number reached in this one long run (a wipeout keeps it) */
  private scoreBox = el('score');
  private peak = this.scoreBox.querySelector<HTMLElement>('.now')!;
  private peakText = this.peak.querySelector<HTMLElement>('.n')!;
  /** the score drawn as a dot matrix, with flames at your peak (src/scoreDots.ts) */
  private dots = new ScoreDots(this.peak.querySelector('canvas')!, this.peakText);
  /** how far into hyperspace (0 to 1, the void's own blend; set by main.ts each frame), for the flames' neon */
  voidK = 0;
  dotsInfo = () => this.dots.info();
  /** the beat when there is no music to follow, and the last frame's time */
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
  /** where the dial stands across the screen (CSS pixels from the left) */
  private dialLeft = NaN;
  private dialTop = 0;
  private dialSide: boolean | null = null;
  private dialBottom = -1;
  /** the sound is off (the pause screen's Sound switch; the corner ♫ button is gone, Ed, 2026-12-09) */
  private muted: boolean;
  private onMute: (muted: boolean) => void;
  private pauseButton = el<HTMLButtonElement>('pause');
  private pausedCard = el('paused');
  private pausable: boolean | null = null;
  private root = el('hud');
  private flash = el('flash');
  /** the best score ever reached in this browser (kept in its storage), shown on the title card */
  private best = 0;
  private lastScore = -1;
  /** the flash's warm and cool tints, read from the palette */
  private warm = { r: 0, g: 0, b: 0 };
  private cool = { r: 0, g: 0, b: 0 };

  /**
   * onPause is called when the pause button or the paused card is tapped;
   * main.ts decides whether that pauses or resumes.
   */
  constructor(muted: boolean, onMute: (muted: boolean) => void, onPause: () => void) {
    this.muted = muted;
    this.onMute = onMute;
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
    // Resume is a button of its own now: the hint says only that the game is paused (and the keys, on a keyboard).
    this.pausedCard.querySelector('.hint')!.textContent = touch ? 'Paused' : 'Paused \u00b7 Space or Esc to resume';
    // The pause screen's own Resume button and Sound switch: Resume is the same as the pause button; Sound is the only
    // sound control on screen now (Ed, 2026-12-09: the corner ♫ button is gone from play).
    const resume = this.pausedCard.querySelector<HTMLButtonElement>('.resume');
    resume?.addEventListener('pointerdown', (e) => e.stopPropagation());
    resume?.addEventListener('click', (e) => {
      e.stopPropagation();
      resume.blur();
      onPause();
    });
    const sound = this.pausedCard.querySelector<HTMLButtonElement>('.sound');
    sound?.addEventListener('pointerdown', (e) => e.stopPropagation());
    sound?.addEventListener('click', (e) => {
      e.stopPropagation();
      sound.blur();
      this.toggleSound();
    });
    this.showSound();
    this.wireCredits();
    this.attachCardSwipe();
    this.wireQr();
    try {
      this.best = Number(localStorage.getItem(keptAs('battlebike.bestScore'))) || 0;
    } catch {
      /* storage unavailable: play without a saved best */
    }
    // The best is no longer shown on the title card (Ed, 2026-12-08); it is still kept, though nothing reads it now.
  }

  /** Sound on or off (the pause screen's Sound switch). */
  toggleSound(): void {
    this.muted = !this.muted;
    this.showSound();
    this.onMute(this.muted);
  }

  /** The pause screen's Sound switch shows whether the sound is on. */
  private showSound(): void {
    const sound = this.pausedCard.querySelector<HTMLButtonElement>('.sound');
    if (!sound) return;
    const on = !this.muted;
    sound.classList.toggle('off', !on);
    sound.setAttribute('aria-pressed', String(on));
    sound.querySelector('.state')!.textContent = on ? 'on' : 'off';
  }

  /** The credits card (the whisper's CC BY credit and the copyright), over the pause screen like the QR card. */
  private wireCredits(): void {
    const button = this.pausedCard.querySelector<HTMLElement>('.credits');
    const card = this.pausedCard.querySelector<HTMLElement>('.creditcard');
    if (!button || !card) return;
    const keep = (target: HTMLElement, act: () => void) => {
      target.addEventListener('pointerdown', (e) => e.stopPropagation());
      target.addEventListener('click', (e) => {
        e.stopPropagation();
        act();
      });
    };
    keep(button, () => {
      if (!this.root.classList.contains('paused') || this.sharing || this.confirming) return;
      this.pausedCard.classList.add('crediting');
      card.querySelector<HTMLButtonElement>('.close')?.focus();
    });
    keep(card, () => this.closeCredits());
    keep(card.querySelector<HTMLElement>('.box')!, () => {});
    keep(card.querySelector<HTMLElement>('.close')!, () => this.closeCredits());
  }

  /** The credits card is up over the pause screen. */
  get crediting(): boolean {
    return this.pausedCard.classList.contains('crediting');
  }

  closeCredits(): void {
    if (!this.crediting) return;
    this.pausedCard.classList.remove('crediting');
    (document.activeElement as HTMLElement | null)?.blur?.();
  }

  /** false where the ride is not the game from its start (`?hyperspace=first`): its number is no best score */
  keepsBest = true;
  /** A new best: remember it in the browser (shown nowhere since Ed, 2026-12-08; kept so it is not lost). */
  private saveBest(peak: number): void {
    if (peak <= this.best || !this.keepsBest) return;
    this.best = peak;
    try {
      localStorage.setItem(keptAs('battlebike.bestScore'), String(peak));
    } catch {
      /* ignore */
    }
  }

  /** The High Score in the bottom left is hidden while the tutorial runs (Ed, 2026-12-08); it fades back for play. */
  hideScore(on: boolean): void {
    this.scoreBox.classList.toggle('tutorial-hidden', on);
  }

  /** A slow glow on the score in the bottom left and on the dial, for the tutorial's first card. */
  highlightScore(on: boolean): void {
    el('score').classList.toggle('glow', on);
    this.dialBox.classList.toggle('glow', on);
  }

  /**
   * The pause screen's Voice switch (the whisper, src/audio/whisper.ts): reads "Voice on" or "Voice off", its lamp lit
   * when on. Its tap neither resumes nor reaches the game.
   */
  whisperSwitch(on: boolean, onChange: (on: boolean) => void): void {
    const button = this.pausedCard.querySelector<HTMLButtonElement>('.whisper');
    if (!button) return;
    const show = (v: boolean) => {
      button.querySelector('.state')!.textContent = v ? 'on' : 'off';
      button.classList.toggle('off', !v);
      button.setAttribute('aria-pressed', v ? 'true' : 'false');
    };
    show(on);
    button.addEventListener('pointerdown', (e) => e.stopPropagation());
    button.addEventListener('click', (e) => {
      e.stopPropagation();
      button.blur();
      on = !on;
      show(on);
      onChange(on);
    });
  }

  /**
   * The pause screen's tutorial button (Ed, 2026-12-08, question 526; 2026-12-09). Outside the tutorial it starts it:
   * at once while the run is worth little (a score under 12), otherwise after asking "End this run and start the
   * tutorial?" in the pause screen's style (Yes starts it; No, Esc or a tap beside the box goes back to the pause
   * screen). In the tutorial it is lit, like a switch that is on, and one tap ends the tutorial. Its taps neither
   * resume nor reach the game.
   */
  /** The pause screen's way into a headset, shown only where there is one (src/vr/vr.ts). `enter` is called from the press itself, as a browser asks. */
  vrButton(enter: () => Promise<void>): void {
    const button = this.pausedCard.querySelector<HTMLButtonElement>('.vr');
    if (!button) return;
    const name = button.querySelector<HTMLElement>('.name')!, usual = name.textContent;
    button.hidden = false;
    button.addEventListener('pointerdown', (e) => e.stopPropagation());
    button.addEventListener('click', (e) => {
      e.stopPropagation();
      button.disabled = true;
      enter().then(() => (name.textContent = usual), (err) => {
        console.warn('VR did not start:', err);
        name.textContent = 'VR did not start';
      }).finally(() => (button.disabled = false));
    });
  }

  tutorialButton(game: TutorialGame): void {
    this.tutorialGame = game;
    const button = this.pausedCard.querySelector<HTMLButtonElement>('.learn');
    const confirm = this.pausedCard.querySelector<HTMLElement>('.confirm');
    if (!button || !confirm) return;
    const keep = (target: HTMLElement, act: () => void) => {
      target.addEventListener('pointerdown', (e) => e.stopPropagation());
      target.addEventListener('click', (e) => {
        e.stopPropagation();
        act();
      });
    };
    keep(button, () => {
      button.blur();
      this.pressTutorial();
    });
    keep(confirm, () => this.closeConfirm());
    keep(confirm.querySelector<HTMLElement>('.box')!, () => {});
    keep(confirm.querySelector<HTMLElement>('.no')!, () => this.closeConfirm());
    keep(confirm.querySelector<HTMLElement>('.yes')!, () => {
      this.closeConfirm();
      game.start();
    });
  }
  private tutorialGame: TutorialGame | null = null;

  /**
   * The tutorial button, or T on the pause screen: in the tutorial, end it; otherwise start it, asking first only when
   * the score is 12 or more (Ed, 2026-12-09: "If your number is less than 12, you're not asked to confirm").
   */
  pressTutorial(): void {
    const game = this.tutorialGame;
    if (!game || !this.root.classList.contains('paused') || this.confirming) return;
    if (game.running()) game.end();
    else if (game.score() < TUTORIAL_CONFIRM_FROM) game.start();
    else this.askTutorial();
  }

  /** Light the pause screen's tutorial button while the tutorial runs ("Tutorial on"), as a switch that is on. */
  private showTutorial(on: boolean): void {
    const button = this.pausedCard.querySelector<HTMLButtonElement>('.learn');
    if (!button) return;
    button.classList.toggle('on', on);
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', on ? 'Tutorial on: end the tutorial' : 'Start the tutorial');
    const state = button.querySelector('.state');
    if (state) state.textContent = on ? 'on' : '';
  }

  /**
   * The pause screen's QR card (Ed, 2026-12-08: "a QR code button on the pause page that opens a card that takes you
   * to nightf.actor"; the hyperspace High Score glitch as the code's texture): src/qr.ts makes the code and each frame's
   * colours; drawn here while the card is open, the glitch re-thrown every QR_STEP. A tap beside the card, close or Esc
   * closes it (back to the pause screen; it never resumes); plain shows the ordinary dark-on-light code. Also the
   * copyright's link (a new tab), whose tap neither resumes nor reaches the game.
   */
  private wireQr(): void {
    const button = this.pausedCard.querySelector<HTMLElement>('.qr');
    const card = this.pausedCard.querySelector<HTMLElement>('.qrcard');
    for (const link of this.pausedCard.querySelectorAll<HTMLElement>('.copyright a')) {
      link.addEventListener('pointerdown', (e) => e.stopPropagation());
      link.addEventListener('click', (e) => e.stopPropagation());
    }
    if (!button || !card) return;
    const keep = (target: HTMLElement, act: () => void) => {
      target.addEventListener('pointerdown', (e) => e.stopPropagation());
      target.addEventListener('click', (e) => {
        e.stopPropagation();
        act();
      });
    };
    keep(button, () => this.openQr());
    keep(card, () => this.closeQr());
    keep(card.querySelector<HTMLElement>('.box')!, () => {});
    keep(card.querySelector<HTMLElement>('.close')!, () => this.closeQr());
    const plain = card.querySelector<HTMLElement>('.plain')!;
    keep(plain, () => {
      this.qrPlain = !this.qrPlain;
      plain.setAttribute('aria-pressed', String(this.qrPlain));
      this.drawQr();
    });
  }

  private qrCode: QrCode | null = null;
  private qrPlain = false;
  private qrFrame = 0;
  private qrSeed = 0x5eed;
  private qrLoop = 0;
  private qrGlitchNow: Uint8Array | null = null;

  /** The QR card is up over the pause screen. */
  get sharing(): boolean {
    return this.pausedCard.classList.contains('sharing');
  }

  openQr(): void {
    if (!this.root.classList.contains('paused') || this.sharing || this.confirming) return;
    this.qrCode ??= makeQr(QR_URL);
    this.pausedCard.classList.add('sharing');
    this.pausedCard.querySelector<HTMLButtonElement>('.qrcard .close')?.focus();
    let last = -Infinity;
    const tick = (now: number) => {
      if (!this.sharing) return;
      if (now - last >= QR_STEP * 1000) {
        last = now;
        this.qrGlitchNow = qrGlitch(this.qrCode!.size, () => this.qrRand());
        this.drawQr();
      }
      this.qrLoop = requestAnimationFrame(tick);
    };
    this.qrLoop = requestAnimationFrame(tick);
    this.drawQr();
  }

  closeQr(): void {
    if (!this.sharing) return;
    this.pausedCard.classList.remove('sharing');
    cancelAnimationFrame(this.qrLoop);
    (document.activeElement as HTMLElement | null)?.blur?.();
  }

  /** Mulberry32: the pause screen never draws on Math.random. */
  private qrRand(): number {
    let t = (this.qrSeed = (this.qrSeed + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** One frame of the code: the ground, the glitching data modules as rounded squares, the steady patterns glowing. */
  private drawQr(): void {
    const canvas = this.pausedCard.querySelector<HTMLCanvasElement>('.qrcard canvas');
    const code = this.qrCode;
    if (!canvas || !code) return;
    const css = canvas.getBoundingClientRect().width || 333;
    const px = Math.round(css * Math.min(3, window.devicePixelRatio || 1));
    if (canvas.width !== px) canvas.width = canvas.height = px;
    const g = canvas.getContext('2d');
    if (!g) return;
    this.qrFrame++;
    const frame = qrCells(code, this.qrPlain ? null : this.qrGlitchNow, this.qrPlain);
    const m = px / frame.span;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.shadowBlur = 0;
    g.fillStyle = frame.ground;
    g.fillRect(0, 0, px, px);
    const round = (x: number, y: number, w: number, h: number, r: number) => {
      g.beginPath();
      g.roundRect(x, y, w, h, r);
      g.fill();
    };
    // The data modules, rounded; the timing and alignment modules square.
    const byColour = new Map<string, QrCell[]>();
    for (const c of frame.cells) {
      if (c.kind === 1) continue;
      const list = byColour.get(c.colour) ?? [];
      list.push(c);
      byColour.set(c.colour, list);
    }
    for (const [colour, list] of byColour) {
      g.fillStyle = colour;
      g.beginPath();
      for (const c of list) {
        if (c.kind === 0) g.roundRect(c.x * m, c.y * m, m, m, m * 0.12);
        else g.rect(c.x * m, c.y * m, m, m);
      }
      g.fill();
    }
    // The finders: a glowing rounded ring and its centre, steady.
    g.fillStyle = frame.cells.find((c) => c.kind === 1)?.colour ?? '#fff';
    if (!this.qrPlain) {
      g.shadowColor = g.fillStyle;
      g.shadowBlur = m * 0.9;
    }
    for (const [fx, fy] of [[QUIET, QUIET], [QUIET + code.size - 7, QUIET], [QUIET, QUIET + code.size - 7]]) {
      g.beginPath();
      g.roundRect(fx * m, fy * m, 7 * m, 7 * m, m * 1.4);
      g.roundRect((fx + 1) * m, (fy + 1) * m, 5 * m, 5 * m, m * 0.7);
      g.fill('evenodd');
      round((fx + 2) * m, (fy + 2) * m, 3 * m, 3 * m, m * 0.7);
    }
    g.shadowBlur = 0;
  }

  /** The tutorial's confirm is up over the pause screen. */
  get confirming(): boolean {
    return this.pausedCard.classList.contains('confirming');
  }

  /** Ask "End this run and start the tutorial?" (the tutorial button, or T on the pause screen). */
  askTutorial(): void {
    if (!this.root.classList.contains('paused') || this.confirming) return;
    this.pausedCard.classList.add('confirming');
    // No has the focus, so Enter or Space on its own never ends the run.
    this.pausedCard.querySelector<HTMLButtonElement>('.confirm .no')?.focus();
  }

  /** Back to the pause screen. */
  closeConfirm(): void {
    if (!this.confirming) return;
    this.pausedCard.classList.remove('confirming');
    (document.activeElement as HTMLElement | null)?.blur?.();
  }

  /**
   * Show or take away the paused card (the corner gear steps aside while it is up), lighting its tutorial button in the tutorial.
   * @param posed the pause screen's picture is drawn under the card (src/render/pauseScene.ts): the card
   *              then shows the logo and the score (the peak) over it; otherwise it blurs the frame itself
   */
  showPaused(on: boolean, peak = 0, posed = false): void {
    this.hideCopy();
    if (!on) {
      this.closeConfirm();
      this.closeQr();
      this.closeCredits();
    }
    this.root.classList.toggle('posed', on && posed);
    document.documentElement.classList.toggle('nf-posed', on && posed);
    this.root.classList.toggle('paused', on);
    if (on) this.showTutorial(this.tutorialGame?.running() ?? false);
    if (on && posed) this.writePausedScore(peak);
    if (on) this.dots.quench();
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
        button.textContent = button.dataset.label ?? 'debug';
        button.classList.remove('done');
      }, 1600);
    };
    const fallback = () => {
      const ok = copyBySelection(text);
      done(ok);
      if (!ok) this.showCopy(text);
    };
    try {
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(() => done(true), fallback);
      else fallback();
    } catch {
      fallback();
    }
  }

  private copySheet: HTMLElement | null = null;
  /**
   * The debug text to copy by hand, where the browser refuses both ways (an iPhone, in a page inside another page): all
   * selected, with a Copy button (a tap of its own, on text in sight, which some browsers allow where they refused before).
   */
  private showCopy(text: string): void {
    this.hideCopy();
    const sheet = document.createElement('div');
    sheet.className = 'copysheet';
    sheet.innerHTML = '<p>This browser would not copy it. Press Copy, or hold a finger on the text, choose Select All, then Copy.</p><textarea readonly></textarea><div><button type="button" class="again">Copy</button><button type="button" class="close">Close</button></div>';
    const box = sheet.querySelector('textarea')!;
    box.value = text;
    const pick = () => { box.focus(); box.setSelectionRange(0, text.length); };
    const again = sheet.querySelector<HTMLButtonElement>('.again')!;
    again.addEventListener('click', () => {
      pick();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      again.textContent = ok ? 'Copied \u2713' : 'Copy it by hand';
    });
    sheet.querySelector('.close')!.addEventListener('click', () => this.hideCopy());
    // (nothing here reaches the game: a tap would resume it, a key steer it)
    for (const k of ['pointerdown', 'click', 'touchstart', 'touchmove', 'keydown'] as const) sheet.addEventListener(k, (e) => { e.stopPropagation(); if ((e as KeyboardEvent).key === 'Escape') this.hideCopy(); });
    document.body.appendChild(sheet);
    this.copySheet = sheet;
    pick();
  }
  private hideCopy(): void { this.copySheet?.remove(); this.copySheet = null; }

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
    const title = document.getElementById('title');
    const showing = this.root.classList.contains('titled');
    // (its grow as it fades, set here each frame and not by a transition, which would redraw the card: titleExit.ts)
    if (title && showing && typeof requestAnimationFrame === 'function') {
      const run = ++this.titleRun;
      title.style.transform = 'scale(1)';
      let from = -1;
      const step = (now: number) => {
        if (run !== this.titleRun) return;
        if (from < 0) from = now;
        const ms = now - from;
        if (ms < TITLE_EXIT_S * 1000) {
          // (?titlegrow=0: it fades where it stands, to time the grow's cost to the compositor: main.ts)
          title.style.transform = document.documentElement.classList.contains('nf-nogrow') ? 'scale(1)' : `scale(${titleExitScale(ms)})`;
          requestAnimationFrame(step);
        } else {
          // (gone: the stylesheet's own hidden state holds from here)
          title.style.transform = '';
        }
      };
      requestAnimationFrame(step);
    }
    this.root.classList.remove('titled');
  }
  /** which of the title card's exits is under way (a later exit, or its return, ends an earlier one) */
  private titleRun = 0;

  /** Bring the title card back (after the ending, as at a first load). */
  showTitle(): void {
    this.titleRun++;
    const title = document.getElementById('title');
    if (title) title.style.transform = '';
    this.root.classList.add('titled');
  }

  /**
   * The ending (src/ending.ts; Ed, question 521: "your high score becomes QED"): the high score reads QED, in the
   * same dots, instead of a number, over everything (the white, the PROVED loading screen and the title card),
   * until the next run begins.
   */
  private qed = false;
  setQed(on: boolean): void {
    if (on === this.qed) return;
    this.qed = on;
    this.root.classList.toggle('qed', on);
    this.lastScore = -1;
  }

  /** The ending's fade: the HUD goes, all but the high score (index.html, #hud.ending). */
  setEnding(on: boolean): void {
    this.root.classList.toggle('ending', on);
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
  private cardDots = this.lesson.querySelector<HTMLElement>('.dots')!;
  /** the card shown (-1 none yet), what it allows, and where a swipe has left it (CSS pixels across) */
  private cardIndex = -1;
  private cardView: CardView | null = null;
  private dragOff = 0;
  private slide: Animation | null = null;
  private snapTimer = 0;

  /**
   * The tutorial's card (Ed, 2026-12-08): moving on, the old card leaves to the left and the new one comes in
   * from the right (going back, the other way round), eased; a change on the same card (the steer-back line,
   * the task done) is made in place. < is dimmed on the first card, > until the card's task is done (then gold
   * and pulsing; on the last card it closes the tutorial).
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
    // Active (filled gold, pulsing) whenever there is a card to go on to: the task done, or an earlier card
    // shown (Ed, 2026-12-08). On the last card (no task) > is live but plain: it closes the tutorial.
    this.nextButton.classList.toggle('ready', view.forward && (view.done || view.index < view.reached));
    if (this.cardDots.children.length !== view.count) this.cardDots.innerHTML = '<i></i>'.repeat(view.count);
    [...this.cardDots.children].forEach((d, i) => {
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

  /** A copy of the card on screen, with its < and >, leaves to the left (step 1, on) or the right (step -1, back), from wherever a swipe left it (Ed, 2026-12-08). */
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
          // (on, the way the finger went: left; until 2026-12-13 the sign was the other way round, so a card swiped left
          // turned and left to the right, and the next came in from the left: Ed, "tutorial swipe cards don't move in the
          // expected way")
          { transform: `translateX(${-step * this.offscreen}px)`, opacity: 0.2 },
        ],
        { duration: 380, easing: 'cubic-bezier(0.4, 0, 0.7, 0.6)', fill: 'forwards' },
      )
      .finished.then(() => out.remove(), () => out.remove());
  }

  /** The card, with its < and >, comes in from the right (step 1, on) or the left (step -1, back) and eases to a stop. */
  private slideIn(step: number): void {
    clearTimeout(this.snapTimer);
    this.dragOff = 0;
    this.lessonSlide.style.transform = '';
    this.slide?.cancel();
    if (typeof this.lessonSlide.animate !== 'function') return;
    this.slide = this.lessonSlide.animate(
      [
        { transform: `translateX(${step * this.offscreen}px)`, opacity: 0.2 },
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
   * the card follows the finger across; let go past a third of its width, or flicked, it moves on (left)
   * or back (right) if that way is open, and otherwise eases back. A way that is closed drags stiffly.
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
      // Swiped left: on to the next card; right: back (Ed, 2026-12-08).
      const open = dx < 0 ? this.cardView?.forward : this.cardView?.back;
      this.dragOff = open ? dx : dx * 0.25;
      card.style.transform = `translateX(${this.dragOff}px)`;
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = null;
      if (!this.dragging) return;
      this.dragging = false;
      const dir = dx < 0 ? 1 : -1;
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

  /** Take the card away: faded (the number passed 7), or slid off to the left (the last card swiped on: closed). */
  clear(closed = false): void {
    if (closed && this.lesson.classList.contains('show') && this.cardIndex >= 0) this.slideOut(1);
    this.lesson.classList.remove('show');
    this.cardIndex = -1;
    this.cardView = null;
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
        // No card: a new 2 rides in a moment later and the run goes on. The flash reads as the biggest
        // hit there is without whiting out the screen (Ed, 2026-12-06; it was 0.7): the wreck, the road
        // and the new 2 arriving stay in sight.
        this.flashScreen(0.3, '#ffb060');
      } else if (e.type === 'hit') {
        this.flashScreen(0.45, '#ff3050');
      } else if (e.type === 'smash') {
        // (burnt through, on a phase bike or later: no flash, burnHoles.ts; Ed, 2026-12-12, question 612)
        if (burnsThrough(e.obstacle, state.score)) continue;
        // (a cone column's cones: only the first of each lane flashes the screen, never a strobe down the column)
        if (!e.obstacle.cone || (e.obstacle.cone.i === 0 && e.obstacle.cone.of !== 'market')) this.flashScreen(0.12 + 0.06 * e.obstacle.size, '#fff2d0');
      }
    }
  }

  /**
   * A high score carried over a tutorial started from the pause screen (Ed, 2026-12-09, question 548: "Tutorial keeps
   * the score"): the run's high score as it was when the tutorial began, shown while it is higher than the peak since.
   * Kept out of the rules (the simulation's peak starts afresh, so replays are untouched); 0 for none.
   */
  keptPeak = 0;
  /** the high score shown: the peak, or the high score kept over a tutorial while it is higher */
  shownPeak(state: SimState): number {
    return Math.max(state.peak, this.keptPeak);
  }

  update(state: SimState, playing = true): void {
    const peak = this.shownPeak(state);
    if (peak !== this.lastScore) {
      const text = this.qed ? QED : String(peak);
      this.peakText.textContent = text;
      this.dots.setText(text);
      // A long score steps down a size, so on a phone it never runs into the pause and sound buttons beside it.
      const digits = text.length;
      this.peak.classList.toggle('long', digits >= 5 && digits < 7);
      this.peak.classList.toggle('longer', digits >= 7 && digits < 11);
      this.peak.classList.toggle('longest', digits >= 11);
      this.peak.classList.toggle('most', digits >= 14);
      if (this.lastScore >= 0 && peak > this.lastScore) this.pulse(this.peak);
      // (QED is shown until setQed(false), which asks for the number again)
      this.lastScore = peak;
      // Only the game proper counts towards the best (not the title screen or the tutorial).
      if (playing) this.saveBest(peak);
    }
    this.dialBox.classList.toggle('down', !state.alive);
    this.peakEffect(state);
  }

  /**
   * At your peak (Ed, 2026-12-08, question 512, replacing the cycling neon of 2026-12-07): while the number
   * you are on is your score and above 20, the score's digits burn (src/scoreDots.ts: flames off their tops,
   * a stepped blue-to-red gradient via yellow; a block glitch in hyperspace), flaring as you reach it and dying down over about half a second when you
   * leave it. They are off during the wipeout shot (letterbox), on the title card and on the pause screen.
   * The music's beat, read from the music engine's own clock, feeds them a little more on each beat (more
   * gently with the sound muted); with no music running at all they keep a gentle beat of their own at the
   * tempo the music would have at this speed.
   */
  /** the --fire last set on the score (see peakEffect) */
  private fireShown = 0;
  private peakEffect(state: SimState): void {
    const now = performance.now();
    const dt = this.fxLast < 0 ? 0 : Math.min(0.1, (now - this.fxLast) / 1000);
    this.fxLast = now;
    const atPeak = state.alive && state.score === this.shownPeak(state) && this.shownPeak(state) > 20;
    const hidden =
      this.qed || this.root.classList.contains('titled') || this.root.classList.contains('paused') || document.documentElement.classList.contains('letterboxed');
    const want = peakFxParam === 'off' ? false : (peakFxParam === 'on' || atPeak) && !hidden;
    // The beat: from the music heard when it is running, else a beat of our own at the tempo it would have.
    let phase = this.beat ? this.beat.beatPhase() : -1;
    const fromMusic = phase >= 0;
    if (fromMusic) this.fxPhase = phase;
    else {
      this.fxPhase = (this.fxPhase + (dt * targetBpm(this.fxTempo, state.speed, 'synth')) / 60) % 1;
      phase = this.fxPhase;
    }
    // A quick swell into the beat (the last 7% of the one before) and a decay through it: strongest on the beat.
    const lead = phase > 0.93 ? ((phase - 0.93) / 0.07) ** 2 : 0;
    const env = Math.max(lead, Math.exp(-5 * phase));
    const gentle = !fromMusic || this.beat!.muted;
    const level = this.dots.update(want, now, gentle ? 0.9 + 0.15 * env : 0.8 + 0.4 * env, this.voidK);
    // Burning, the score is brighter and blooms a little (Ed, 2026-12-09: "needs to be brighter when it's on fire ...
    // maybe slight bloom"): --fire, 0 to 1, lifts the canvas's brightness and a soft glow round it (index.html).
    const fire = Math.round(Math.min(1, level) * 20) / 20;
    if (fire !== this.fireShown) {
      this.fireShown = fire;
      this.scoreBox.style.setProperty('--fire', String(fire));
    }
    if (peakFxParam === 'log' && level > 0) this.logBeat(now, phase, level, fromMusic);
  }

  /** ?peakfx=log: each frame's time, the clock heard, the beat phase and the flames' level, for checks (window.nightfactorPeakFx). */
  private logBeat(now: number, phase: number, level: number, fromMusic: boolean): void {
    const w = window as unknown as { nightfactorPeakFx?: { samples: number[][]; beats: () => unknown } };
    if (!w.nightfactorPeakFx) w.nightfactorPeakFx = { samples: [], beats: () => this.beat?.beatLog() ?? null };
    const samples = w.nightfactorPeakFx.samples;
    samples.push([now, this.beat ? this.beat.heardTime() : -1, phase, level, fromMusic ? 1 : 0]);
    if (samples.length > 4000) samples.splice(0, 1000);
  }

  private pulse(target: HTMLElement): void {
    target.classList.add('pulse');
    requestAnimationFrame(() => requestAnimationFrame(() => target.classList.remove('pulse')));
  }

  /**
   * The dial (Ed, 2026-12-06): its number, the ticks counting it, and its size, smaller on a narrow
   * screen. On a portrait screen it stands at the top centre, a little way down from the top (Ed,
   * 2026-12-08: "move the dial down a bit on narrow screens"): the ring stays in the middle while
   * the number fits; a long number runs out of the ring to the right, and once it would pass the
   * screen's edge the whole dial slides left (CSS eases it), shrinking the digits only when even the
   * full width is not enough. On a landscape screen (a desktop, a phone on its side) it stands at
   * the top left instead (Ed, 2026-12-08: "maybe to the top left on wide screens"; it was the left
   * middle), the number running out to the right, at most about a third of the way across. Each
   * change of the number pops, rolls and sweeps (src/dial.ts), unless the dial is hidden. It tells
   * the tutorial's cards where it ends (--dial-h; nothing in landscape).
   */
  /**
   * @param equation where the tutorial's "=" stands on screen (src/render/view.ts, `equalsAnchor`): while it
   *        shows (w > 0) the dial moves beside it (see `equationPlace`), blended by w, so it eases there and back.
   */
  /** The dial shaken with the riders near the end (render/strain.ts). */
  strain(s: { dial(): [number, number, number]; now: number }): void {
    const still = s.now < 0.005, el = (this.dialEl ??= document.getElementById('dial')!);
    if (still && this.dialStill) return;
    const [x, y, turn] = s.dial();
    el.style.translate = still ? '' : `${x.toFixed(1)}px ${y.toFixed(1)}px`;
    el.style.rotate = still ? '' : `${turn.toFixed(2)}deg`;
    this.dialStill = still;
  }
  private dialEl: HTMLElement | null = null;
  private dialStill = true;

  updateDial(state: SimState, equation?: { x: number; y: number; size: number; w: number }): void {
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
      this.dots.setColour(accentCss);
    }
    // In landscape the number runs at most about a third of the way across, short of the bikes, even at
    // the ceiling's 16 digits on a phone on its side (the digits narrow to fit).
    const room = side ? Math.round(w * 0.36) - margin : w - 2 * margin;
    // The flash on a change: warm (the street lights' sodium) going up, cool (the sky's light) going down.
    live.sodium.color.getRGB(this.warm, THREE.SRGBColorSpace);
    live.hemiSky.color.getRGB(this.cool, THREE.SRGBColorSpace);
    this.dial.tints(this.warm, this.cool);
    // Played only while it can be seen: not during a wipeout, the wipeout shot, the title card or the pause screen.
    const shown =
      state.alive &&
      !this.root.classList.contains('titled') &&
      !this.root.classList.contains('paused') &&
      !document.documentElement.classList.contains('letterboxed');
    this.dial.update(state.score, this.accent.r, this.accent.g, this.accent.b, radius, room, performance.now(), shown, this.voidK);
    // Across (CSS pixels from the left; at the top left, the ticks' glow just off the edge) and down: in
    // portrait 3.5% of the height below the top (under a notch and the wipeout shot's bars, by CSS).
    const left = side ? margin - Math.round(radius * 0.12) : Math.round(Math.max(margin, Math.min(w / 2 - this.dial.centre, w - margin - this.dial.width)));
    const top = side ? 0 : Math.round(h * 0.035);
    const k = equation ? equation.w : 0;
    if (k > 0) {
      this.equationPlace(equation!, left, top, k, margin, w, h);
    } else if (this.dialInEquation) {
      this.equationRoom = 0;
      // Back home: the last eased step was there already, so CSS easing takes over again without a jump.
      this.dialInEquation = false;
      this.dialBox.classList.add('placed');
      this.dialLeft = NaN;
    }
    if (k > 0) {
      // placed by equationPlace
    } else if (left !== this.dialLeft || top !== this.dialTop) {
      // The first placing is not eased (it would slide in from the corner).
      if (Number.isNaN(this.dialLeft)) requestAnimationFrame(() => this.dialBox.classList.add('placed'));
      this.dialLeft = left;
      this.dialTop = top;
      this.dialBox.style.transform = `translate(${left}px, ${top}px)`;
      this.dialBox.style.transformOrigin = '';
    }
    if (side !== this.dialSide) {
      this.dialSide = side;
      this.dialBox.classList.toggle('side', side);
    }
    const bottom = side ? 0 : top + this.dial.height;
    if (bottom !== this.dialBottom) {
      this.dialBottom = bottom;
      this.root.style.setProperty('--dial-h', `${bottom}px`);
    }
  }

  /** how far from the left edge the "=" must stand for the dial to fit beside it at 72% (CSS pixels; 0 when not shown) */
  equationRoom = 0;
  /** the dial is (partly) in its equation place: its transform is set here each frame, not eased by CSS */
  private dialInEquation = false;
  /** the equation place, eased (screen CSS pixels and scale; NaN before the first) */
  private eqX = NaN;
  private eqY = NaN;
  private eqS = NaN;
  private eqLast = -1;

  /**
   * The tutorial's equation (Ed, 2026-12-08, question 518): on the factorisation cards the dial stands at
   * the left of the screen, its number level with the "=" and just left of it, so the line reads
   * [number] = 5 × 3 × 2. It is drawn at 72% of its size ("a little smaller"), shrinking to fit between the
   * screen's edge and the "=" down to 45%. Where even that does not fit (on a phone, a formation of three
   * in the far left lanes puts the "=" about 30 pixels from the edge), it stands just above the "=", its
   * number over it, at 45%, rather than cover it. Kept inside the screen. The place is eased (so a change
   * between beside and above, or a lane change, glides) and blended from the usual one by `k` (the "="
   * fading in), so the dial slides there and back smoothly.
   */
  private equationPlace(eq: { x: number; y: number; size: number }, homeLeft: number, homeTop: number, k: number, margin: number, w: number, h: number): void {
    if (!this.dialInEquation) {
      this.dialInEquation = true;
      this.dialBox.classList.remove('placed');
      this.eqX = NaN;
    }
    const width = Math.max(1, this.dial.width);
    const c = this.dial.centre;
    const right = eq.x - Math.max(10, eq.size * 0.7);
    // What the dial needs beside the "=" at 72%: the camera backs off until the "=" stands there (src/render/view.ts).
    this.equationRoom = margin + width * 0.72 + Math.max(10, eq.size * 0.7) + 4;
    let s = Math.min(0.72, (right - margin) / width);
    let x: number;
    let y: number;
    if (s >= 0.45) {
      // Beside the "=": the number (about the ring's middle) level with it.
      x = right - width * s;
      y = eq.y - c * s;
    } else {
      // Above it: the ring's middle over the "=", its lowest ticks just clear of it.
      s = 0.45;
      x = eq.x - c * s;
      y = eq.y - Math.max(10, eq.size * 0.7) - this.dial.height * s;
    }
    x = THREE.MathUtils.clamp(x, margin, w - margin - width * s);
    y = THREE.MathUtils.clamp(y, margin, h - margin - this.dial.height * s);
    const now = performance.now();
    const dt = this.eqLast < 0 ? 0 : Math.min(0.1, (now - this.eqLast) / 1000);
    this.eqLast = now;
    if (Number.isNaN(this.eqX)) {
      this.eqX = x;
      this.eqY = y;
      this.eqS = s;
    } else {
      const f = 1 - Math.exp(-dt / 0.15);
      this.eqX += (x - this.eqX) * f;
      this.eqY += (y - this.eqY) * f;
      this.eqS += (s - this.eqS) * f;
    }
    // The box's own place (CSS top and left, before the transform).
    const bx = this.eqX - this.dialBox.offsetLeft;
    const by = this.eqY - this.dialBox.offsetTop;
    const lx = homeLeft + (bx - homeLeft) * k;
    const ly = homeTop + (by - homeTop) * k;
    const ls = 1 + (this.eqS - 1) * k;
    this.dialBox.style.transformOrigin = '0 0';
    this.dialBox.style.transform = `translate(${lx.toFixed(1)}px, ${ly.toFixed(1)}px) scale(${ls.toFixed(3)})`;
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
