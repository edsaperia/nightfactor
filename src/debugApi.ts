/**
 * The game as the browser console and the automated checks see it: `window.battlebike`, made by main.ts. It reads
 * and drives the running game through main.ts's context (`m`: mainContext).
 */
import { measureMusic, renderEffect } from './audio/audio';
import { preparedTakes, takeWay } from './audio/sfx';
import { cityLook } from './render/city';
import { dialBench, dialStats } from './dial';
import { graffitiPreview } from './render/graffiti';
import { farMist } from './render/bend';
import { drift, forceBlend } from './render/colors';
import { look } from './render/look';
import { cinematic } from './render/director';
import { headlightLook } from './render/headlights';
import { step, type SimState } from './sim/sim';
import { tuning } from './sim/tuning';
import { curveLine, fullText, loadReport, summaryLine } from './loadProfile';
import { catalogueStats } from './render/obstacleCatalogue';
import { perfData, perfLast, perfLinks, setPerf } from './perf';
import type { MainContext } from './main';

/** The game as the browser console and the automated checks see it (`window.battlebike`). */
export function battlebikeApi(m: MainContext) {
  return {
    /** the cruise bot (?cruise), for the scripts: its target, band and status */
    cruise: m.cruise,
    /** the graffiti atlas as sprayed in the live palette (a PNG data URL; `shift` recolours every piece), graffiti.ts */
    graffiti: (shift = 0) => graffitiPreview(shift),
    /** sound on or off, as the pause screen's Sound switch does (the corner ♫ button is gone), for automated checks */
    toggleSound: () => m.hud.toggleSound(),
    get state() {
      return m.state;
    },
    /** the last 40 steps of the fights between machines (render/duels.ts FightEvent), as their sounds were played */
    get fights() {
      return m.fightLog;
    },
    /** where each of your bikes is drawn across the road, and its lane's centre (metres) */
    get bikes() {
      return m.view.drawnBikes(m.state);
    },
    /** what stood on the road ahead last frame drawn without its number (for checks; Ed, 2026-12-14) */
    get unnumbered() {
      return m.view.unnumbered();
    },
    /** the streetlights as drawn last frame: each lamp's item, how far along the road it stands and its two posts across it (for checks) */
    get lamps() {
      return m.view.lampReport();
    },
    /** the camera as drawn last frame, and what the camera director is doing */
    get camera() {
      return m.view.cameraReport(m.state);
    },
    /** the ending (src/ending.ts): seconds since it began (-1 when none), and how far into the void the bikes are */
    get ending() {
      return { t: m.ending.t, void: m.view.hyperspace.here, proved: m.state.proved, mode: m.mode };
    },
    /**
     * the voice over the PROVED curve: the cue (seconds since the hand-over: when it spoke, was heard to its end, and the
     * hold let go, and why), what the sound can do, the line's length; `url(u)` points it at another file (for checks)
     */
    endingVoice: {
      get status() {
        const v = m.audio.endingVoiceForChecks;
        return { t: m.voiceCue.t, spokeAt: m.voiceCue.spokeAt, heardAt: m.voiceCue.heardAt, releasedAt: m.voiceCue.releasedAt, why: m.voiceCue.why, readiness: m.audio.endingVoiceReadiness, duration: v?.duration ?? null };
      },
      url: (u: string) => {
        const v = m.audio.endingVoiceForChecks;
        if (v) v.url = u;
      },
      /** the voice's output level now (RMS), for checks */
      rms: () => m.audio.endingVoiceForChecks?.rms() ?? 0,
    },
    /** pause and resume, for automated checks */
    pause: () => m.pause(),
    /** move the tutorial's card on (1) or back (-1), as a swipe on it or a tap on > or < does, for automated checks */
    nav: (dir: 1 | -1) => m.hud.onCardNav?.(dir),
    /** whether the game is paused */
    get paused() {
      return m.paused;
    },
    /** step the rules `n` times without drawing (`each` runs before every step), for frame scripts to fast-forward */
    advance: (n: number, each?: (s: SimState) => void) => {
      for (let i = 0; i < n; i++) {
        each?.(m.state);
        step(m.state, [], tuning);
      }
    },
    /** the High Score's dot grid and flames (src/scoreDots.ts), for the frame scripts */
    get scoreDots() {
      return m.hud.dotsInfo();
    },
    /** the pause screen, for automated checks */
    get pauseScene() {
      return m.pauseScene;
    },
    /** what the first visit's start test did: the levels timed (ms), the level chosen, how long it took (null: it did not run) */
    get startTest() {
      return m.view.startTest;
    },
    /** what the rehearsal of the first seconds behind the loading screen did (null: it did not run) */
    get rehearsal() {
      return m.rehearsal;
    },
    /** what the pause screen's warm-up behind the loading screen did (null: it did not run) */
    get pauseWarm() {
      return m.pauseWarm;
    },
    /** the obstacle catalogue's models: cached, their MB, built so far, and built again after being let go */
    get catalogue() {
      return catalogueStats();
    },
    /** the nearest riders' sculpted bodies in play, for the checks (src/render/gameBodies.ts) */
    get gameBodies() {
      return m.view.gameBodies.stats;
    },
    /** the renderer, for the checks (its counts: programs, triangles and draw calls in a frame) */
    get renderer() {
      return m.view.renderer;
    },
    resume: () => m.resume(),
    /** the replay code of the run so far (src/replay.ts), and the address that replays it */
    get replay() {
      const r = m.replayCode();
      return r.code ? `${location.origin}${location.pathname}?replay=${r.code.replace(/ /g, '-')}` : (r as { off: string }).off;
    },
    /**
     * the replay code of the run so far in full, even past the ten minutes the pause screen shows (`code`), or why
     * there is none (`off`), for the playtest bot (scripts/playtest.cjs), which replays long runs
     */
    get replayFull() {
      const r = m.replayCode();
      return { code: r.code ? r.code.replace(/ /g, '-') : null, off: 'off' in r ? r.off : null };
    },
    /** the number caches and obstacle models kept, with their memory */
    get caches() {
      return m.cachesNow();
    },
    /** how many sound takes are rendered so far (behind the loading screen, from the start of the load) */
    get sfxTakes() {
      return preparedTakes();
    },
    /** how they were rendered: batches, parallel (Firefox), or chain (?soundchain) (src/audio/sfx.ts, prepareSfxTakes) */
    get sfxWay() {
      return takeWay();
    },
    /** shader programs compiled a few at a time behind the loading screen (src/render/compileQueue.ts) */
    /** what the dial's drawing has cost: redraws, their time, the glows made ahead (src/dial.ts, dialStats) */
    get dial() {
      return { ...dialStats };
    },
    /** the dial's drawing timed, old (shadowBlur) against new (the glows made ahead): `await battlebike.dialBench()` (src/dial.ts) */
    dialBench,
    get compileQueue() {
      return { on: m.compileQueue.on, parallel: m.compileQueue.parallel, pace: m.compileQueue.pace, max: m.compileQueue.max, waiting: m.compileQueue.waiting, inFlight: m.compileQueue.inFlight, peak: m.compileQueue.peak, early: m.compileQueue.early };
    },
    /** the load profile (src/loadProfile.ts): the report, and its text */
    get load() {
      const r = m.loadFinished ?? loadReport();
      return { report: r, text: fullText(r), done: !!m.loadFinished, warmed: !!m.loadFinished && (!m.warmLater || m.titleWarmed), line: summaryLine(r), curve: r.curve ? curveLine(r.curve) : 'curve: no numbers yet (the load is not done, or there is no loading screen)' };
    },
    /** the past sessions that ended unexpectedly (src/crashLog.ts) */
    get crashes() {
      return m.crashes;
    },
    /** the pause screen's debug text */
    get where() {
      return m.whereText();
    },
    /** the tutorial's stage, or null when it is not running */
    get tutorial() {
      return m.tutorial?.stage ?? null;
    },
    cinematic,
    /** the renderer, for automated checks that measure the scenery */
    view: m.view,
    tuning,
    look,
    cityLook,
    /** the headlights' beam: shape and strength (render/headlights.ts) */
    headlightLook,
    /** where roadside things come out of the mist, metres from the camera: x wholly out, y gone (render/bend.ts) */
    farMist: farMist.value,
    input: m.input,
    /** ?lockstep: the compare page's hold on this copy (src/lockstep.ts), or null */
    lockstep: m.lockstep,
    measureMusic,
    renderEffect,
    /** the soundtrack's tempo, gear and main-thread cost since the last call */
    musicStatus: () => m.audio.musicStatus(),
    /** the whisper: its state, and for checks `hurry()` (the next line now) and `jumpTo(i)` */
    whisper: {
      status: () => m.audio.whisperStatus(),
      hurry: () => m.audio.whisperForChecks?.hurry(),
      jumpTo: (i: number) => m.audio.whisperForChecks?.jumpTo(i),
      /** for checks: the gap range, seconds (the earliest a line may come after the last, and the latest) */
      gaps: (min: number, max: number) => {
        const w = m.audio.whisperForChecks;
        if (w) Object.assign(w, { gapMin: min, gapMax: max });
      },
    },
    /** the palette drift: `forceBlend('ink', 'jade', 0.5)` holds a blend, `forceBlend(null)` lets it run */
    palette: { drift, forceBlend, restart: () => m.restart() },
    /** the performance overlay: on/off, and its hitch log and report */
    perf: { set: setPerf, data: perfData, last: perfLast, links: perfLinks },
    /**
     * Force the quality ladder to level n (0 the cheapest; `battlebike.perf.data().report` lists them) now, with the hitch
     * log on, to see what a change of level costs and in which frame (DEVELOPING.md; the laptop's REPORT 8). It stays
     * there, the ladder judging nothing, until the next setLevel; setLevel(null) lets the ladder judge again.
     */
    setLevel(n: number | null): string {
      setPerf(true);
      return m.view.forceLevel(n);
    },
  };
}
