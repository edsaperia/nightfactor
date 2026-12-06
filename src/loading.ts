/**
 * The game's side of the loading screen (the inline script at the top of index.html, which draws
 * ζ(½ + it) at a steady pace through the zeros of zeta). When the game says it is ready, the screen
 * hands over at the next zero the curve reaches. Where there is no loading screen (the garage, the
 * tests) these do nothing.
 */
interface Loader {
  ready(quick: boolean): void;
  showing(): boolean;
}

const loader = (): Loader | undefined =>
  typeof window === 'undefined' ? undefined : (window as unknown as { nfLoad?: Loader }).nfLoad;

/** Everything is ready. quick: a debug address that skips the title, so hand straight over to play. */
export function loadReady(quick: boolean): void {
  loader()?.ready(quick);
}

/** True while the loading screen still covers the game. */
export function loadingShowing(): boolean {
  return loader()?.showing() ?? false;
}
