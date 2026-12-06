/**
 * The game's side of the loading screen (the inline script at the top of index.html, which draws
 * ζ(½ + it) until the first zero). The game reports how far it has got; the loading screen maps
 * that to t, and when the game says it is ready the curve runs on to the origin and hands over.
 * Where there is no loading screen (the garage, the tests) these do nothing.
 */
export type LoadStage = 'modules' | 'city' | 'frame';

interface Loader {
  step(stage: LoadStage): void;
  ready(quick: boolean): void;
  showing(): boolean;
}

const loader = (): Loader | undefined =>
  typeof window === 'undefined' ? undefined : (window as unknown as { nfLoad?: Loader }).nfLoad;

/** A milestone reached: all the scripts have run, the city is built, the first frame is drawn. */
export function loadStep(stage: LoadStage): void {
  loader()?.step(stage);
}

/** Everything is ready. quick: a debug address that skips the title, so hand straight over to play. */
export function loadReady(quick: boolean): void {
  loader()?.ready(quick);
}

/** True while the loading screen still covers the game. */
export function loadingShowing(): boolean {
  return loader()?.showing() ?? false;
}
