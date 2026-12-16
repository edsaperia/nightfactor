/**
 * The game's side of the loading screen (the inline script at the top of index.html, which draws
 * ζ(½ + it) at a steady pace through the zeros of zeta). When the game says it is ready it starts drawing
 * behind the screen; once a few frames in a row have come smoothly (no first-draw compile stall left to
 * show through), the screen fades the city in behind the curve, then the curve away, then the title card in.
 * Where there is no loading screen (the garage, the tests) these do nothing.
 */
interface Loader {
  ready(quick: boolean): void;
  city(): void;
  showing(): boolean;
  again?(word: string, opts: { intro: number; minShow: number; hold?: boolean }): void;
  hold?(on: boolean): void;
  gaps?(cb: (g: LoaderGaps) => void): void;
}

/** The curve's frame gaps as the loading screen kept them: each gap over 33 ms as (when it ended, ms on the wall clock; how long). */
export interface LoaderGaps {
  frames: number;
  list: number[];
  /** drawn in a worker (true) or on the page itself */
  worker: boolean;
  /** the page's time origin on the same clock */
  origin: number;
}

const loader = (): Loader | undefined =>
  typeof window === 'undefined' ? undefined : (window as unknown as { nfLoad?: Loader }).nfLoad;

/**
 * When the city behind the loading screen is drawing smoothly enough to be shown: `need` frame intervals in a
 * row no longer than `smoothMs`, or `patienceMs` after the first frame however it goes (a slow device shows
 * what it has rather than wait for ever). A slow device's frames count as smooth when they come steadily: no
 * longer than `steadyMs` and within `steadyShare` of the one before (Ed's laptop, 2026-12-09: at 14 to 26 frames a
 * second it never drew a 50 ms frame, so every load waited out the whole patience; what the wait is for is a
 * stall from a shader compiling on first sight, and a steady slow frame is not one).
 */
export class SmoothStart {
  private run = 0;
  private last = -1;
  private first = -1;
  private gap = -1;
  constructor(
    readonly need = 3,
    readonly smoothMs = 50,
    readonly patienceMs = 2500,
    readonly steadyMs = 125,
    readonly steadyShare = 0.35,
  ) {}

  /** A frame was drawn behind the screen at `now` (ms): true once the city can be shown. */
  drawn(now: number): boolean {
    if (this.first < 0) this.first = now;
    else {
      const gap = now - this.last;
      const steady = gap <= this.steadyMs && this.gap > 0 && Math.abs(gap - this.gap) <= this.steadyShare * this.gap;
      this.run = gap <= this.smoothMs || steady ? this.run + 1 : 0;
      this.gap = gap;
    }
    this.last = now;
    return this.run >= this.need || now - this.first >= this.patienceMs;
  }
}

let smooth = new SmoothStart();
let cityAsked = false;

/** Everything is ready. quick: a debug address that skips the title, so hand straight over to play. */
export function loadReady(quick: boolean): void {
  loader()?.ready(quick);
}

/** The game drew a frame behind the loading screen (after loadReady): shows the city once they come smoothly. */
export function loadFrameDrawn(now: number): void {
  if (cityAsked || !smooth.drawn(now)) return;
  cityAsked = true;
  loader()?.city();
}

/** The curve's frame gaps so far (index.html), for the load profile; never called where there is no loading screen. */
export function loadCurveGaps(cb: (g: LoaderGaps) => void): void {
  loader()?.gaps?.(cb);
}

/** True while the loading screen still covers the game (until the title card starts to fade in). */
export function loadingShowing(): boolean {
  return loader()?.showing() ?? false;
}

/**
 * The ending (src/ending.ts): the loading screen again, starting fully white, the white shrinking to the dot over
 * `intro` seconds, saying `word` where it says LOADING, drawing at least `minShow` seconds before the city fades in.
 * The game calls loadReady and draws behind it as at the first load. False where there is no loading screen.
 * `hold`: the city stays out, however long, until loadHold(false) (the ending's voice, until its last word).
 */
export function loadAgain(word: string, intro: number, minShow: number, hold = false): boolean {
  const l = loader();
  if (!l?.again) return false;
  smooth = new SmoothStart();
  cityAsked = false;
  l.again(word, { intro, minShow, hold });
  return true;
}

/** Hold the city out behind the loading screen (true), or let it in (false; not before its least time even so). */
export function loadHold(on: boolean): void {
  loader()?.hold?.(on);
}
