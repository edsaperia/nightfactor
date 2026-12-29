/**
 * Sound for the game. Listens to the same events as the drawing does.
 * Browsers only allow sound after a tap or key press: the engine is made in the load (`prepare()`), on a context left
 * suspended, and `unlock()`, called from a tap or key, starts it.
 */
import { keptAs } from '../levelsOn';
import { APPROACH_TIME } from '../approach';
import type { FightEvent } from '../render/duels';
import { applyFightShock, FIGHT_STYLE, fightDuck, fightLag, fightShock } from './sfx';
import { classOf, inHyperspace, speedFeel, type Obstacle, type SimEvent, type SimState } from '../sim/sim';
import { tuning, type Tuning } from '../sim/tuning';
import { bomps } from '../render/obstacleCatalogue';
import { isLoneJump } from '../render/jumpMotion';
import { burnsThrough } from '../render/burnHoles';
import { look } from '../render/look';
import { masterLimiter } from './masterLimiter';
import { Music } from './music';
import { type NoteSweeper, sweepNotes } from './noteSweeper';
import { type AudioMend, AudioWatchdog } from './watchdog';
import { type MusicSettings } from './tempo';

export { masterLimiter } from './masterLimiter';

/** How the soundtrack follows the speed (from the address: ?music=synth, ?music=fixed, &musicset=). */
export interface MusicOptions {
  /** the tempo rises with the speed (default on); off is the old fixed 108 */
  tempoFollowsSpeed: boolean;
  /** the drum & bass gear comes in above the switch point (on: Ed, 2026-12-06) */
  dnb: boolean;
  settings?: MusicSettings;
  /** each bar rendered ahead off the main thread and queued (src/audio/ahead.ts; default on); false: played live (?ahead=0) */
  ahead?: boolean;
}
import { preparedTakes, Sfx } from './sfx';
import { POLE_SOUNDS, type PoleCrash } from './poleSounds';
import { BUFFER, bufferHint, learnBuffer, learntBuffer, nextBuffer } from './buffer';
import { DEFAULT_VOICE, Whisper, whisperSaved, type WhisperStatus } from './whisper';
import { EndingVoice } from './endingVoice';
import { makeRiser, type Riser, setRiser } from './endingRiser';
import type { VoiceReadiness } from '../ending';
import { switches } from '../urlParams';

/** The debug panel's choices of pole-crash sound: the game's, then each take Ed chose from (label to id). */
export const POLE_SOUND_CHOICES: Record<string, string> = {
  'the game’s (7b / 7)': 'game',
  ...Object.fromEntries(POLE_SOUNDS.map((p) => [p.name, p.id])),
};

/** How loud a market's air is, 0 to 1 times MARKET_AIR, where the bikes are now: swelling over the last 120 m before it, full through it, fading over 80 m past it. */
export function marketLevel(state: Pick<SimState, 'market' | 'dist'>): number {
  const m = state.market;
  if (!m) return 0;
  const into = (state.dist - (m.from - 120)) / 120;
  const out = 1 - (state.dist - m.to) / 80;
  const u = Math.max(0, Math.min(1, into, out));
  return MARKET_AIR * u * u * (3 - 2 * u);
}
/** the market's air at its loudest (the effects' own output gain, 0.7, on top) */
export const MARKET_AIR = 0.55;

/** Seconds over which the sounds cross-fade from the city's to the light riders' and back (followLight). */
const LIGHT_EASE = 0.5;

/**
 * A fighter's size for its sounds, 0 to 1, from the height of its chest (FightEvent.size, m: measured in play, a tank's
 * about 2, the mechs' 8 to 21), a tank's gun never under 0.4: a cannon is a cannon.
 */
export function fightSize(chest: number, machine: 'tank' | 'mech' = 'mech', type = ''): number {
  const s = Math.max(0, Math.min(1, (chest - 2) / 18));
  return machine === 'tank' && (type === 'shell' || type === 'shellHit') ? Math.max(0.4, s) : s;
}

/** How far a fight's event is from the camera (m): along the road from a little behind the riders, and across it. */
export function fightDistance(e: { ahead: number; x: number }): number {
  return Math.hypot(e.ahead + 6, e.x);
}

/**
 * The bikes lost at a fork or a split in these events (Ed, 2026-12-14, question 639): how many, and on which side (-1
 * left, 1 right): the side not taken (the 'fork' event, sent in the same step, says the side taken). Null for none.
 */
export function lostAtFork(events: readonly SimEvent[]): { side: -1 | 1; count: number } | null {
  const count = events.filter((e) => e.type === 'forcedOff' && e.fork).length;
  if (!count) return null;
  const taken = events.find((e): e is Extract<SimEvent, { type: 'fork' }> => e.type === 'fork');
  return { side: taken && taken.side > 0 ? -1 : 1, count };
}

/**
 * Whether bikes were left off the edge of a narrowing road in these events (not at a fork, which has its own sound, and
 * not when the run wipes out with them: the wipeout says it all).
 */
export function lostOffEdge(events: readonly SimEvent[]): boolean {
  return events.some((e) => e.type === 'forcedOff' && !e.fork) && !events.some((e) => e.type === 'crash');
}

/** How big a mech is, for its footfall (0 to 1): a giant by its lanes, else by its class, else a two-lane walker. */
export function mechSize(o: Obstacle): number {
  if (o.giant) return 0.75 + (o.giant - 3) * 0.125;
  const cls = classOf(o);
  if (cls === 'colossus' || cls === 'huge') return 0.7;
  if (cls === 'titan') return 0.45;
  return 0.25;
}

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  /** the music's own level, between it and the master (the ending fades it out) */
  private musicBus: GainNode | null = null;
  private musicDuck: GainNode | null = null;
  private worldFilter: BiquadFilterNode | null = null;
  private worldGain: GainNode | null = null;
  /** how strong the fights are (?fights=: 0 their sound before #447's weight, 1 as made; the look builder's knob too) */
  fightStrength = 1;
  /** the ending's riser (setEnding): a rising chord over swelling air, made when the ending starts */
  private riser: Riser | null = null;
  /** the master limiter, the last node before the speakers (masterLimiter) */
  private limiter: AudioNode | null = null;
  private music: Music | null = null;
  private sfx: Sfx | null = null;
  /** the whisper (src/audio/whisper.ts): made with the sound, told what the game is doing every frame */
  private whisper: Whisper | null = null;
  /** the ending's voice (src/audio/endingVoice.ts): made with the sound, its file fetched only when the ending begins */
  private endingVoice: EndingVoice | null = null;
  /** what the whisper should know before sound exists (set by main.ts) */
  private whisperWanted = { on: whisperSaved(), active: false, seed: 1, hyper: false, now: false };
  muted = false;
  /** While the game is paused the whole sound engine is suspended, music clock and all. */
  private paused = false;
  musicOptions: MusicOptions = { tempoFollowsSpeed: true, dnb: true };
  /**
   * What the music was last told, so a rebuilt one (the watchdog's mend) carries on where it was: the ending's level
   * (setEnding), hyperspace, the muffle after a wipeout, the speed and the energy.
   */
  private musicTold = { level: 1, hyper: false, star: false, muffled: false, speed: 28, energy: 0.5 };
  /** the watchdog (src/audio/watchdog.ts): once a second, resumes a suspended context and rebuilds silent music */
  private watchdog: AudioWatchdog | null = null;
  /** times the watchdog has rebuilt the music */
  private musicRebuilds = 0;

  /**
   * Sounds the view asked for with a number that is not a number (NaN or infinite), left unplayed (#598, finding 5): set
   * on an AudioParam, one throws, and the throw came inside the game's frame and stopped it. Counted, with the last, for
   * the crash report's breadcrumb.
   */
  readonly unplayable = { count: 0, last: '' };
  private finite(what: string, ...values: number[]): boolean {
    if (values.every(Number.isFinite)) return true;
    if (this.unplayable.count++ === 0) console.warn(`sound: ${what} given ${values.join(', ')}; left unplayed`);
    this.unplayable.last = `${what}(${values.join(', ')})`;
    return false;
  }
  /** what lets the live music's finished notes go, and its whole graph when it is rebuilt */
  private musicSweep: NoteSweeper | null = null;

  constructor() {
    try {
      this.muted = localStorage.getItem(keptAs('battlebike.muted')) === '1';
    } catch {
      /* no storage: start unmuted */
    }
  }

  private silence: HTMLAudioElement | null = null;

  /**
   * iPhones mute web-page sound while the ring/silent switch is on silent,
   * unless the page is also playing ordinary media. So: ask for the "playback"
   * audio session where the browser offers it, and loop a silent clip.
   */
  private beatSilentSwitch(): void {
    try {
      const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
      if (session) session.type = 'playback';
    } catch {
      /* not offered here */
    }
    if (this.silence) return;
    try {
      // A tenth of a second of silence as a WAV file.
      const rate = 8000;
      const samples = 800;
      const bytes = new Uint8Array(44 + samples);
      const view = new DataView(bytes.buffer);
      const text = (at: number, s: string) => [...s].forEach((ch, i) => view.setUint8(at + i, ch.charCodeAt(0)));
      text(0, 'RIFF');
      view.setUint32(4, 36 + samples, true);
      text(8, 'WAVEfmt ');
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, 1, true);
      view.setUint32(24, rate, true);
      view.setUint32(28, rate, true);
      view.setUint16(32, 1, true);
      view.setUint16(34, 8, true);
      text(36, 'data');
      view.setUint32(40, samples, true);
      bytes.fill(128, 44);
      let binary = '';
      for (const b of bytes) binary += String.fromCharCode(b);
      const el = new Audio(`data:audio/wav;base64,${btoa(binary)}`);
      el.loop = true;
      el.setAttribute('playsinline', '');
      this.silence = el;
      void el.play().catch(() => {
        this.silence = null; // refused: try again on the next tap
      });
    } catch {
      /* no audio element: carry on with Web Audio alone */
    }
  }

  /** True once sound is actually running. */
  get running(): boolean {
    return this.ctx?.state === 'running';
  }

  /**
   * The whole sound engine made before any tap (Ed, 2026-12-17, after question 693: loading belongs behind the loading
   * screen, not in play's first frames): the context, the limiter, the buses, the whisper's and the ending voice's
   * nodes, the effects and the music, all built now, on a context that browsers leave suspended until a gesture. The
   * first tap or key (`unlock`) then only resumes it. Before, all of this was built inside the first gesture, usually
   * Play, and its first frame was 175 to 275 ms with 4 ms of the game's JavaScript (the laptop's REPORT 9, issue #494).
   * The effects are not played until the context runs (`sfx` stays null till then: a sound started on a clock that
   * stands still would all go off at once at the tap). A browser that refuses a context before a gesture is left to
   * `unlock`, as before. Safe to call more than once.
   */
  prepare(): void {
    if (this.ctx) return;
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      // A 60 ms output buffer, not Chrome's 10 ms (src/audio/buffer.ts: Ed's crackle, the fix from Witch).
      let query: string | null = null;
      try {
        query = switches(location.search).get('latency');
      } catch {
        /* no address */
      }
      let ctx: AudioContext;
      try {
        ctx = new Ctor({ latencyHint: bufferHint(BUFFER, query, learntBuffer()) });
      } catch {
        ctx = new Ctor(); // (an old browser that takes no options)
      }
      this.ctx = ctx;
      // (a browser that lets this page sound without a tap starts it running: held until the first tap or key all the
      // same, as before, so nothing is heard during the load or on the title card before one)
      if (ctx.state === 'running' && !this.unlocked) void ctx.suspend().catch(() => {});
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      // A gentle limiter on everything (Ed, 2026-12-08: "the audio is crackling"): the smashes alone peaked at
      // +2.6 dBFS straight into the speakers, and the music, the effects and the voice summed past full scale.
      const limiter = masterLimiter(ctx);
      this.limiter = limiter.output;
      this.master.connect(limiter.input);
      limiter.output.connect(ctx.destination);
      // (the music through its own level, which the ending fades)
      this.musicBus = ctx.createGain();
      // (a short dip under a big near hit in a fight: fightDuck)
      this.musicDuck = ctx.createGain();
      this.musicBus.connect(this.musicDuck);
      // (the world: the music and the effects, but not the fights or the voice, through a low-pass and a level that a
      // big near hit drops for a moment: fightShock)
      this.worldFilter = ctx.createBiquadFilter();
      this.worldFilter.type = 'lowpass';
      this.worldFilter.frequency.value = 20000;
      this.worldFilter.Q.value = 0.5;
      this.worldGain = ctx.createGain();
      this.worldFilter.connect(this.worldGain);
      this.worldGain.connect(this.master);
      this.musicDuck.connect(this.worldFilter);
      this.whisper = new Whisper(ctx, this.master);
      this.applyWhisper();
      this.endingVoice = new EndingVoice(ctx, this.master);
      // (the Sound switch mutes it; the Voice switch, the whisper's, does not: Ed, 2026-12-09)
      this.endingVoice.setMuted(this.muted);
      this.sfxReady = new Sfx(ctx, this.worldFilter);
      this.sfxReady.front = this.master;
      // (its clock stands still until the tap: nothing is laid until then, src/audio/music.ts pump)
      this.buildMusic();
    } catch {
      /* refused before a gesture: unlock tries again */
      this.ctx = null;
    }
  }

  /** the effects, made by `prepare`, played from once the context runs */
  private sfxReady: Sfx | null = null;
  private sfxArmed = false;

  /** The effects played from now if the context runs, else from when it starts to. */
  private armSfx(): void {
    const ctx = this.ctx;
    if (!ctx || this.sfx) return;
    if (ctx.state === 'running') {
      this.sfx = this.sfxReady;
      return;
    }
    if (this.sfxArmed) return;
    this.sfxArmed = true;
    const go = () => {
      if (ctx.state !== 'running' || this.ctx !== ctx) return;
      ctx.removeEventListener('statechange', go);
      this.sfx ??= this.sfxReady;
    };
    ctx.addEventListener('statechange', go);
  }

  /**
   * A mouse button pressed (pointerdown): the context's resume asked now rather than at the button's release, where the
   * browser allows it (Chrome and Firefox count a mouse press as a gesture), since Chrome takes a while to start its
   * output again. Only a mouse: on iPhones and iPads a touch starts sound only at its end (`unlock`, which also plays
   * the sample of silence they need, so that is left to it).
   */
  wake(pointerType: string): void {
    if (pointerType !== 'mouse' || !this.ctx || this.paused || this.ctx.state === 'running') return;
    try {
      void this.ctx.resume().catch(() => {});
    } catch {
      /* not allowed yet: unlock asks again */
    }
  }

  /**
   * Call from a finished tap, a click or a key press: browsers only start
   * sound from those. Safe to call every time. With the engine made in the load (`prepare`) it only resumes the
   * context, plays a sample of silence (older iPhones start a context only for a sound begun in the gesture) and starts
   * the watchdog.
   */
  unlock(): void {
    this.beatSilentSwitch();
    this.unlocked = true;
    try {
      this.prepare();
      if (!this.ctx) return;
      this.startWatchdog();
      if (this.paused) {
        if (this.ctx.state === 'running') void this.ctx.suspend().catch(() => {});
      } else {
        // (asked even if it says running: a suspend asked in prepare may still be on its way)
        void this.ctx.resume().catch(() => {});
        if (!this.kicked) {
          this.kicked = true;
          const src = this.ctx.createBufferSource();
          src.buffer = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
          src.connect(this.ctx.destination);
          src.start();
        }
      }
      // (the effects once the clock runs: Chrome takes 0.2 to 1.7 s after the gesture to start its output again (the laptop's
      // REPORT 11), and effects started meanwhile, on a clock standing still, would all go off at once when it does)
      this.armSfx();
    } catch {
      /* sound refused: the game plays on in silence */
    }
  }

  /** a tap or key has come (unlock): from then on the context is meant to run */
  private unlocked = false;
    /** the sample of silence has been played in a gesture (unlock) */
  private kicked = false;

  /** Make the music (again, after the watchdog finds it silent or broken), told everything the last one was. */
  private buildMusic(): void {
    if (!this.ctx || !this.musicBus) return;
    const old = this.music;
    if (old) {
      old.stop();
      try {
        old.out.disconnect();
      } catch {
        /* already */
      }
      // (and its whole graph, now unheard: its limiter, reverb, drives and buses, and any notes still going; #538, 11)
      this.musicSweep?.dispose();
    }
    // The music's finished notes are disconnected once silent (src/audio/noteSweeper.ts; issue #538, finding 4).
    const sweep = sweepNotes(this.ctx);
    const m = new Music(sweep.ctx, this.musicBus);
    sweep.arm();
    this.musicSweep = sweep;
    if (old) m.lookahead.stats = old.lookahead.stats;
    m.tempoFollowsSpeed = this.musicOptions.tempoFollowsSpeed;
    m.dnbEnabled = this.musicOptions.dnb;
    if (this.musicOptions.settings) m.settings = this.musicOptions.settings;
    const told = this.musicTold;
    m.setSpeed(told.speed);
    m.setEnergy(told.energy);
    m.setHyperspace(told.hyper);
    m.setStarfield(told.star);
    if (told.muffled) m.setMuffled(true);
    this.music = m;
    m.start(this.musicOptions.ahead !== false);
  }

  private startWatchdog(): void {
    if (this.watchdog) return;
    this.watchdog = new AudioWatchdog(
      () => ({
        ctx: this.ctx,
        music: this.music?.out ?? null,
        sfx: this.sfx?.out ?? null,
        musicExpected: !this.muted && this.musicTold.level > 0.05,
        wanted: !this.paused,
      }),
      (what) => this.mendAudio(what),
    );
    setInterval(() => this.watchdog?.check(), 1000);
  }

  private mendAudio(what: AudioMend): void {
    if (what === 'music-silent' || what === 'music-nonfinite') {
      this.musicRebuilds++;
      this.buildMusic();
    } else if (what === 'sfx-nonfinite' && this.ctx && this.master) {
      try {
        this.sfx?.out.disconnect();
      } catch {
        /* already */
      }
      this.sfx = this.sfxReady = new Sfx(this.ctx, this.worldFilter ?? this.master);
      this.sfx.front = this.master;
    }
  }

  /**
   * Pause or resume all sound. Suspending the context stops its clock, so the
   * music's scheduler waits too and picks up on the same beat on resume.
   */
  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!this.ctx) return;
    if (paused) void this.ctx.suspend().catch(() => {});
    else void this.ctx.resume().catch(() => {});
  }

  /** `save` false: not kept for the next visit (the compare page's two copies, src/lockstep.ts) */
  setMuted(muted: boolean, save = true): void {
    this.muted = muted;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.03);
    this.whisper?.setMuted(muted);
    this.endingVoice?.setMuted(muted);
    if (!save) return;
    try {
      localStorage.setItem(keptAs('battlebike.muted'), muted ? '1' : '0');
    } catch {
      /* ignore */
    }
  }

  /**
   * The pole-crash sound (debug panel): 'game' is the game's (Ed, 2026-12-09: 7b's wipeout take for a lost bike, 7's for
   * a wipeout), played from its rendered takes; any other is one of the takes Ed chose from (poleSounds.ts POLE_SOUNDS,
   * 'bloom' the sound before), synthesised on the spot.
   */
  poleSound = 'game';

  /**
   * Six pole crashes one after another, as the game plays them (Ed, 2026-12-09: "make several parameters a bit random, so
   * it's not identical every time"), to hear the spread: from the debug panel. Nothing if the sound has not started.
   */
  demoPoleHits(crash: 'bike' | 'wipeout'): void {
    const gap = crash === 'wipeout' ? 2200 : 1300;
    for (let i = 0; i < 6; i++) {
      setTimeout(() => {
        if (this.sfx && !this.muted) this.poleCrash(this.sfx, crash);
      }, i * gap);
    }
  }

  private poleCrash(sfx: Sfx, crash: PoleCrash): void {
    if (this.poleSound === 'game') sfx.poleCrash(crash);
    else sfx.poleTake(this.poleSound, crash === 'wipeout' ? 1.5 : crash === 'bike' ? 1 : 0.7);
  }

  /**
   * How far the riders are figures of light (src/render/view.ts: in hyperspace, from the moment the formation crosses into
   * the strip until it leaves it), eased over LIGHT_EASE seconds so the sounds cross-fade at the crossings rather than
   * switch (Ed, 2026-12-13: "light riders sounds need to all be hyperspace sounds instead of city sounds").
   */
  private lightK = 0;
  private lightAt = -1;

  /** Follow the riders into light or out of it (from update, each frame). */
  private followLight(state: SimState): void {
    const now = this.ctx?.currentTime ?? 0;
    const dt = this.lightAt < 0 ? 1 : Math.max(0, Math.min(0.25, now - this.lightAt));
    this.lightAt = now;
    const want = inHyperspace(state, state.dist) ? 1 : 0;
    this.lightK += Math.sign(want - this.lightK) * Math.min(Math.abs(want - this.lightK), dt / LIGHT_EASE);
  }

  /**
   * A sound in its city voice and its light voice, each at its share of the cross-fade: the city's alone in the city,
   * the light one alone in hyperspace, both, complementary, across the crossing.
   */
  private either(sfx: Sfx, city: () => void, light: () => void): void {
    const k = this.lightK;
    if (k < 1) sfx.quietly(1 - k, city);
    if (k > 0) sfx.quietly(k, light);
  }

  handle(events: readonly SimEvent[], state: SimState): void {
    const sfx = this.sfx;
    // The new 2 rides in: the music opens back up under its leap (muted or not, so it is never left muffled).
    if (events.some((e) => e.type === 'respawn')) this.muffle(false);
    if (!sfx || this.muted) return;
    // (an event in the same frame as the crossing: the riders' state as it is now)
    if (events.length) this.followLight(state);
    const lightCrash = (c: PoleCrash) => this.poleCrash(sfx, c);
    // Bikes lost at a fork (the city) or a split (hyperspace) (Ed, 2026-12-14, question 639: "Both, each its own"): one
    // sound for all lost at once, on the side not taken (the 'fork' event, sent with them, says the side taken).
    const lost = lostAtFork(events);
    if (lost) this.either(sfx, () => sfx.forkLoss(lost.side, lost.count), () => sfx.splitLoss(lost.side, lost.count));
    // Bikes left off the edge as the road narrows (not at a fork): they were silent until 2026-12-19 (the sound review,
    // question 701); a lost bike's crunch, once for all lost at once, unless the run wipes out with them.
    if (lostOffEdge(events)) this.either(sfx, () => sfx.hit(true), () => lightCrash('bike'));
    for (const e of events) {
      if (e.type === 'smash') {
        // (nothing in the strip can be smashed; were a figure of light to smash something, it glitters as on a pole)
        this.either(sfx, () => {
          // A traffic cone goes "bomp" (Ed): soft and hollow, not the crunch of everything else.
          if (e.obstacle.cone?.of === 'market') sfx.marketSmash();
          // Burnt through, on a phase bike or later (burnHoles.ts): a zap and a hiss, not a crunch.
          else if (burnsThrough(e.obstacle, state.score)) sfx.burnThrough(e.obstacle.size);
          else if (tuning.sizeClasses && bomps(e.obstacle)) sfx.bomp();
          else sfx.smash(e.obstacle.size);
        }, () => sfx.obliterate(0.6));
      }
      else if (e.type === 'wallCleared') this.either(sfx, () => sfx.wallDown(e.rest.length), () => sfx.obliterate(0.8));
      else if (e.type === 'crash') {
        // (into a pole in hyperspace: explosive glass and the power going down, not the city's explosion: Ed, 2026-12-09;
        // and any wipeout of the figures of light, a pole or not, such as being forced off at a split, is the same)
        if (e.obstacle?.kind === 'pole') lightCrash('wipeout');
        else this.either(sfx, () => sfx.wipeout(), () => lightCrash('wipeout'));
        this.revving = false;
        this.muffle(true);
      } else if (e.type === 'respawn') this.either(sfx, () => sfx.jump(), () => sfx.jumpLight()); else if (e.type === 'hit') {
        if (e.obstacle.kind === 'pole') lightCrash(e.lostBike ? 'bike' : 'pack');
        else this.either(sfx, () => sfx.hit(e.lostBike), () => lightCrash(e.lostBike ? 'bike' : 'pack'));
      }
      else if (e.type === 'transform') this.either(sfx, () => sfx.transform(e.to > e.from, state.score), () => sfx.transform(e.to > e.from, state.score, true));
      // (squeeze: the narrowing road shoving the bikes over, heard as the edge's touch of brakes: silent until 2026-12-19)
      else if (e.type === 'blocked' || e.type === 'edgeBump' || e.type === 'squeeze') this.either(sfx, () => sfx.blocked(state.score), () => sfx.blockedLight());
      else if (e.type === 'laneChange') this.either(sfx, () => sfx.lane(state.score), () => sfx.laneLight(e.dir));
      else if (e.type === 'nearMiss') this.either(sfx, () => sfx.nearMiss(), () => sfx.nearMissLight());
      // (a stomp is the mech's footfall in its walking gait, played as it lands: the view's onFootfall calls footfall)
      else if (e.type === 'stomp') { /* footfall */ }
      else if (e.type === 'lift') {
        // A mech's foot lifting ahead (tuning.mechLift): louder the nearer it is.
        const near = 1 - Math.min(1, Math.max(0, (e.obstacle.d - state.dist) / 250));
        // (the city's alone: a mech left behind at the crossing fades with the city)
        sfx.quietly(1 - this.lightK, () => sfx.footLift(near));
      }
      else if (e.type === 'jump') {
        // (through a ring row's last ring, an arch's too, a chime as well: its payoff)
        this.either(sfx, () => sfx.jump(), () => sfx.jumpLight());
        if (e.ramp.arch) sfx.ringGate();
        // A lone rider's trick (src/render/jumpMotion.ts): a rush of air as they go over (none through a ring row: no flight).
        const air = Math.min(1.2, tuning.rampAirTime * 0.75);
        if (!e.ramp.arch && isLoneJump(e.bikes) && look.jumpTricks > 0) this.either(sfx, () => sfx.whoosh(air), () => sfx.whooshLight(air));
      }
      // Every touchdown off a ramp thumps (only one lane jumps a ramp), harder for the bigger jump; as light, a soft swell.
      else if (e.type === 'land') this.either(sfx, () => sfx.land(look.jumpHeight), () => sfx.landLight(look.jumpHeight));
      else if (e.type === 'landed') this.either(sfx, () => sfx.land(), () => sfx.landLight());
    }
  }

  /**
   * Hyperspace's music (Ed chose the sequencer, 2026-12-07): in over two bars at the same tempo while
   * `on`, out again when it goes false. Called each frame from main.ts: on from the moment the city starts to sink
   * ahead of hyperspace, off on riding back into the city or at a wipeout (Hyperspace.musicOn in src/render/hyperspace.ts).
   */
  setHyperspace(on: boolean): void {
    this.musicTold.hyper = on;
    this.music?.setHyperspace(on);
    this.whisperWanted.hyper = on;
    this.whisper?.setHyperspace(on);
  }

  /**
   * Past the starfield (tuning.starfieldAt) or not, every frame from main.ts: the starfield lead over hyperspace's music
   * (src/audio/starLead.ts), in on the next downbeat but one, out over a bar.
   */
  setStarfield(on: boolean): void {
    this.musicTold.star = on;
    this.music?.setStarfield(on);
  }

  private applyWhisper(): void {
    const w = this.whisper;
    if (!w) return;
    const want = this.whisperWanted;
    if (w.isOn !== want.on) w.setOn(want.on);
    w.setSeed(want.seed);
    w.setActive(want.active);
    w.setMuted(this.muted);
    w.setHyperspace(want.hyper);
    w.setPhoneStrength(this.whisperPhone);
    w.setLevel(this.whisperLevel);
    w.pitch = this.whisperPitch;
    w.setDistance(this.whisperDistance);
    if (want.now) {
      // ?whisper=now: the first line straight away.
      w.firstGap = 1;
    }
  }

  /**
   * The whisper's state from the game, every frame: `active` in play (not the title card or the tutorial),
   * the run's seed for its gaps. Pausing needs nothing here: the suspended context stops it.
   */
  setWhisper(active: boolean, seed: number): void {
    const want = this.whisperWanted;
    if (want.active !== active || want.seed !== seed) {
      want.active = active;
      want.seed = seed;
      this.whisper?.setSeed(seed);
      this.whisper?.setActive(active);
    }
    // Not while paused: the context's suspend is asynchronous, so its state alone could let a line start.
    if (!this.paused) this.whisper?.update();
  }


  /** The whisper's phone-line filter, 0 (clean) to 1 (full, the default): the debug panel's slider. */
  whisperPhone = DEFAULT_VOICE.phone;
  setWhisperPhone(s: number): void {
    this.whisperPhone = s;
    this.whisper?.setPhoneStrength(s);
  }

  /** The whisper's level in the mix (the debug panel's slider; low under the music, Ed 2026-12-08; 0.35 since Ed's "lower it in the mix", the same day). */
  whisperLevel = DEFAULT_VOICE.level;
  setWhisperLevel(level: number): void {
    this.whisperLevel = level;
    this.whisper?.setLevel(level);
  }

  /** How far away the whisper sounds, 0 to 1 (Ed, 2026-12-08; the debug panel's slider, ?whisperdistance=). */
  whisperDistance = DEFAULT_VOICE.distance;
  setWhisperDistance(k: number): void {
    this.whisperDistance = k;
    this.whisper?.setDistance(k);
  }

  /** The whisper's pitch, cents up (Ed, 2026-12-08: higher; the debug panel's slider, ?whisperpitch=). */
  whisperPitch = DEFAULT_VOICE.pitch;
  setWhisperPitch(cents: number): void {
    this.whisperPitch = cents;
    if (this.whisper) this.whisper.pitch = cents;
  }

  /** The pause screen's switch. */
  setWhisperOn(on: boolean): void {
    this.whisperWanted.on = on;
    if (this.whisper) this.whisper.setOn(on);
    else {
      try {
        localStorage.setItem(keptAs('battlebike.whisper'), on ? '1' : '0');
      } catch {
        /* not saved */
      }
    }
  }

  get whisperOn(): boolean {
    return this.whisperWanted.on;
  }

  /** ?whisper=now (set before the first tap). */
  whisperNow(): void {
    this.whisperWanted.now = true;
    this.applyWhisper();
  }

  /** The whisper's state, for checks; null before sound has started. */
  whisperStatus(): WhisperStatus | null {
    return this.whisper?.status() ?? null;
  }

  /** For the audio check (?audiocheck, src/audio/audioCheck.ts): the context and the nodes it measures, or null before sound. */
  debugTaps(): { ctx: AudioContext; out: AudioNode; music: AudioNode | null; sfx: AudioNode | null; voice: AudioNode | null } | null {
    if (!this.ctx || !this.limiter) return null;
    return { ctx: this.ctx, out: this.limiter, music: this.music?.out ?? null, sfx: this.sfx?.out ?? null, voice: this.whisper?.voiceOut ?? null };
  }

  /**
   * The ending has begun (src/ending.ts): the whisper stops mid-line if it is speaking (nothing talks over the voice),
   * and the ending's voice is fetched and decoded, quietly, ready for the curve.
   */
  endingVoiceLoad(): void {
    this.whisper?.hush();
    this.endingVoice?.reset();
    this.endingVoice?.load();
  }

  /** The ending's voice speaks now (VoiceCue said so). */
  endingVoiceSpeak(): void {
    this.endingVoice?.speak();
  }

  /** What the ending's voice can do: 'off' with no sound at all (never started), or the Sound switch off. */
  get endingVoiceReadiness(): VoiceReadiness {
    return this.endingVoice?.readiness ?? 'off';
  }

  /** For checks: the ending's voice (its file's address, its length). */
  get endingVoiceForChecks(): EndingVoice | null {
    return this.endingVoice;
  }

  /** For checks: the whisper itself (hurry, jumpTo). */
  get whisperForChecks(): Whisper | null {
    return this.whisper;
  }

  /** Thunder after a lightning flash in the sky (src/render/sky.ts), as loud as `level` (0 to 1). */
  /**
   * A mech's foot coming down (Ed, 2026-12-13: "A stomp sound, like metal crushing asphalt"): `size` 0 to 1 (mechSize),
   * `distance` metres from the camera. The city's alone: it fades with the city at the crossing, as the other mech
   * sounds do. The walking gait's footfalls call it (main.ts, `View.onFootfall`), the rules' stomp among them.
   */
  footfall(size: number, distance: number): void {
    if (!this.finite('footfall', size, distance)) return;
    if (this.sfx && !this.muted) this.sfx.quietly(1 - this.lightK, () => this.sfx!.footfall(size, distance));
  }

  thunder(level: number): void {
    if (!this.finite('thunder', level)) return;
    if (this.sfx && !this.muted) this.sfx.quietly(1 - this.lightK, () => this.sfx!.thunder(level));
  }

  /**
   * A step of a fight between machines (Ed, 2026-12-13, the crossfire: "This will all needs sounds"; render/duels.ts
   * Duels.onEvent): its sound, sized by the machine (`fightSize`) and placed by where it is (`fightDistance`). The
   * city's alone: it fades with the city at the crossing.
   */
  fight(e: FightEvent): void {
    if (!this.sfx || this.muted) return;
    const style = this.fightStrength <= 0 ? 0 : FIGHT_STYLE;
    const d = fightDistance(e);
    if (!this.finite('fight', d, e.size, e.impact ?? 1)) return;
    this.sfx.quietly(1 - this.lightK, () => this.sfx!.fight(e.type, fightSize(e.size, e.machine, e.type), d, e.machine, style, Math.max(1e-3, this.fightStrength), e.impact ?? 1));
    // A big hit near: the music dips a few dB for a quarter second, as it lands (Ed, 2026-12-14, question 644).
    const db = fightDuck(e.type, d, style, this.fightStrength) * (1 - this.lightK);
    const duck = this.musicDuck;
    if (db > 0.1 && duck && this.ctx) {
      const t = this.ctx.currentTime + fightLag(d, style);
      const low = Math.pow(10, -db / 20);
      duck.gain.cancelScheduledValues(t);
      duck.gain.setValueAtTime(duck.gain.value, t);
      duck.gain.linearRampToValueAtTime(Math.min(duck.gain.value, low), t + 0.012);
      duck.gain.setTargetAtTime(1, t + 0.06, 0.09);
    }
    // Weapons of war: everything else goes quiet and dull for a moment, and a very near blast rings in the ears (question
    // 660). (Until 2026-12-19 this sat inside the music's dip above, which weapons of war never makes, so it never played
    // in the game: only in the fight lab.)
    const shock = fightShock(e.type, d, style, this.fightStrength);
    if (shock.db > 0.1 && this.worldGain && this.worldFilter && this.ctx) {
      const k = 1 - this.lightK;
      applyFightShock(this.worldGain, this.worldFilter, { db: shock.db * k, cutoff: shock.cutoff }, this.ctx.currentTime + fightLag(d, style));
      if (shock.ring * k > 0.001) this.sfx.earRing(shock.ring * k);
    }
  }

  /** Mechs and tanks fighting near the riders (src/render/duels.ts): a distant shot, a blow on armour, a blow blocked (the old three, before Duels.onEvent; unused in play). */
  duel(kind: 'shot' | 'thud' | 'clang', level: number): void {
    // (the city's alone: fading with it at the crossing)
    if (this.sfx && !this.muted) this.sfx.quietly(1 - this.lightK, () => this.sfx!.duel(kind, level));
  }

  /** The bikes leap an open drawbridge's gap (the view calls it): a jump's sound and a rush of air going off, a big thump landing. */
  /** Play begins: the first bike leaps onto the road ('off') and lands ('land'), as the new 2 does after a wipeout. */
  entryLeap(phase: 'off' | 'land'): void {
    if (!this.sfx || this.muted) return;
    if (phase === 'off') this.sfx.jump();
    else this.sfx.land();
  }

  bridgeLeap(phase: 'off' | 'land'): void {
    if (!this.sfx || this.muted) return;
    if (phase === 'off') {
      this.sfx.jump();
      this.sfx.whoosh(0.9);
    } else this.sfx.land(1);
  }

  /** A fresh run from the debug panel (players only ever ride one long run), or after the ending. */
  restart(): void {
    this.muffle(false);
    this.setEnding(1, 0);
  }

  /**
   * The ending (src/ending.ts), each frame while it runs: `music` the music's level (1 to 0), `riser` the riser's (0 to
   * 1): a chord of the vortex's light, rising an octave as the screen brightens to white, over swelling air, cut off at
   * full white. setEnding(1, 0) puts the music back and silences the riser.
   */
  setEnding(music: number, riser: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus || !this.master) return;
    const now = ctx.currentTime;
    // (back up gently after the ending, over a few seconds; down promptly)
    const level = Math.max(0, Math.min(1, music));
    this.musicTold.level = level;
    this.musicBus.gain.setTargetAtTime(level, now, level > this.musicBus.gain.value + 0.01 ? 1.2 : 0.08);
    if (riser > 0 && !this.riser) this.riser = makeRiser(ctx, this.master);
    // Up an octave and open, louder as it climbs; cut quickly when it ends.
    if (this.riser && !setRiser(this.riser, riser, now, this.muted)) this.riser = null;
  }

  /** the new 2's engine is already winding up (from its approach to its landing) */
  private revving = false;

  /** the under-run watch (src/audio/buffer.ts): when it last looked, and whether this load has asked for more already */
  private underrunCheckAt = 0;
  private bufferBumped = false;
  /** under-runs the browser has counted since sound started, or null where it doesn't say (Chrome's playbackStats) */
  underruns: number | null = null;

  private watchUnderruns(): void {
    const ctx = this.ctx as (AudioContext & { playbackStats?: { underrunEvents?: number } }) | null;
    if (!ctx || this.bufferBumped || ctx.currentTime - this.underrunCheckAt < 1) return;
    this.underrunCheckAt = ctx.currentTime;
    const n = ctx.playbackStats?.underrunEvents;
    if (typeof n !== 'number') return;
    this.underruns = n;
    const next = nextBuffer(n, ctx.baseLatency ?? 0, learntBuffer());
    if (next !== null) {
      learnBuffer(next);
      this.bufferBumped = true;
    }
  }

  update(state: SimState, t: Tuning): void {
    this.watchUnderruns();
    this.followLight(state);
    // After a wipeout: you hear the new 2 coming, its engine winding up as it rides in, peaking as it
    // takes off over the wreck, settling as it lands.
    if (state.alive) this.revving = false;
    else if (!this.revving && state.respawnIn <= APPROACH_TIME) {
      this.revving = true;
      if (this.sfx && !this.muted) this.sfx.respawnRev(state.respawnIn, t.leapTime);
    }
    // A market's air (question 597): it swells as you ride in and fades behind (marketLevel).
    this.sfx?.marketAir(this.muted || this.paused ? 0 : marketLevel(state));
    // Full energy at 65 m/s (the number 1,000), and no more beyond: the music is already at its busiest.
    this.musicTold.energy = Math.min(1, speedFeel(state.speed, t));
    this.music?.setEnergy(this.musicTold.energy);
    // The tempo follows the speed, and the gear changes up at the switch point.
    this.musicTold.speed = state.speed;
    this.music?.setSpeed(state.speed);
  }

  /** The machine's rattle near the end (render/strain.ts): how hard it shakes now. */
  strain(level: number): void { this.sfx?.strainAir(this.muted || this.paused ? 0 : level); }

  private muffle(on: boolean): void {
    this.musicTold.muffled = on;
    this.music?.setMuffled(on);
  }

  /**
   * The context's clock as heard now: its time less the delay to the speakers (so a picture timed by it
   * meets the sound), or -1 while sound is not running.
   */
  heardTime(): number {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return -1;
    return Math.max(0, ctx.currentTime - (ctx.baseLatency || 0) - (ctx.outputLatency || 0));
  }

  /** Where in its beat the music heard now is (0 on the beat, to 1), or -1 with no music running. */
  beatPhase(): number {
    const t = this.heardTime();
    return t < 0 || !this.music ? -1 : this.music.beatAt(t);
  }

  /** The beats laid lately and the clock as heard now, for checks (?peakfx=log). */
  beatLog(): { heard: number; beats: number[] } | null {
    return this.music ? { heard: this.heardTime(), beats: this.music.recentBeats() } : null;
  }

  /** How far ahead the music is laid now (s; src/audio/scheduler.ts). */
  get musicAhead(): number {
    return this.music?.lookahead.stats.ahead ?? 0.35;
  }

  /**
   * The soundtrack's tempo, gear and main-thread cost, for the debug readout and checks; and how it has weathered
   * stalls (src/audio/scheduler.ts: bars held late, re-syncs, seconds left unlaid, the look-ahead now, the longest
   * tick) and what the watchdog has mended (src/audio/watchdog.ts).
   */
  /** The music drawn ahead's bars held now (src/audio/ahead.ts), or null when it plays live or has not started. */
  aheadHeld(): number | null {
    return this.music?.ahead ? this.music.ahead.held : null;
  }

  musicStatus(): {
    bpm: number;
    gear: string;
    msPerSec: number;
    sourcesPerSec: number;
    sfxTakes: number;
    late: number;
    resyncs: number;
    gap: number;
    ahead: number;
    worstTick: number;
    rebuilds: number;
    /** the live music's nodes made and let go (src/audio/noteSweeper.ts) */
    notesLetGo: { made: number; letGo: number; restored: number } | null;
    mends: string[];
    drawnAhead: { rendered: number; dropped: number; late: number; stale: number; renderMs: number; layMs: number; queuedAhead: number } | null;
  } | null {
    if (!this.music || !this.ctx) return null;
    return {
      bpm: this.music.bpm,
      gear: this.music.gear,
      ...this.music.readCost(performance.now() / 1000),
      sfxTakes: preparedTakes(),
      ...this.music.lookahead.stats,
      rebuilds: this.musicRebuilds,
      notesLetGo: this.musicSweep ? { ...this.musicSweep.stats } : null,
      drawnAhead: this.music.ahead ? { ...this.music.ahead.stats } : null,
      mends: (this.watchdog?.mends ?? []).map((m) => `${m.what} at ${m.at.toFixed(1)} s`),
    };
  }
}


/**
 * Render the first `seconds` of the soundtrack without playing it and report
 * how loud it is, second by second. Used by automated checks.
 */
export async function measureMusic(seconds: number): Promise<{ peak: number; rms: number[] }> {
  const rate = 44100;
  const ctx = new OfflineAudioContext(2, Math.floor(rate * seconds), rate);
  const music = new Music(ctx, ctx.destination);
  music.tempoFollowsSpeed = false;
  music.setEnergy(0.6);
  music.scheduleUntil(seconds);
  const buffer = await ctx.startRendering();
  const data = buffer.getChannelData(0);
  let peak = 0;
  const rms: number[] = [];
  for (let s = 0; s < seconds; s++) {
    let sum = 0;
    for (let i = s * rate; i < (s + 1) * rate && i < data.length; i++) {
      peak = Math.max(peak, Math.abs(data[i]));
      sum += data[i] * data[i];
    }
    rms.push(Math.round(Math.sqrt(sum / rate) * 1000) / 1000);
  }
  return { peak: Math.round(peak * 1000) / 1000, rms };
}

/**
 * Render a sound effect without playing it, for automated checks: the new 2's long rev after a wipeout
 * (`respawn`, its approach and leap at the game's own lengths), or the score-up rev (`up`), to compare.
 */
export async function renderEffect(which: 'respawn' | 'up', leapTime = 0.9): Promise<{ rate: number; samples: Float32Array }> {
  const rate = 44100;
  const seconds = which === 'respawn' ? APPROACH_TIME + leapTime + 0.8 : 0.8;
  const ctx = new OfflineAudioContext(1, Math.floor(rate * seconds), rate);
  const sfx = new Sfx(ctx, ctx.destination);
  if (which === 'respawn') sfx.respawnRev(APPROACH_TIME, leapTime);
  else sfx.transform(true, 2);
  const buffer = await ctx.startRendering();
  return { rate, samples: buffer.getChannelData(0) };
}
