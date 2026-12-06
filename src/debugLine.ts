/**
 * The pause screen's debug line (Ed, 2026-12-06): where you are in the game, as small text in the corner, so
 * a screenshot of the pause screen says where it was taken. It carries an address that starts a run with the
 * same seed, distance, number and palette, to get back near that spot.
 */
import type { SimState } from './sim/sim';
import { paletteBlend } from './render/colors';

declare const __BUILD__: string;
export const BUILD = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';

/** Where you are: build, seed, distance, number, peak, palette, mode, and an address that starts near here. */
export function whereLine(state: SimState, mode: string, tutorialStage: string | null): string {
  const blend = paletteBlend();
  const palette = blend.w > 0.001 ? `${blend.from.id}→${blend.to.id} ${blend.w.toFixed(2)}` : blend.from.id;
  const lanes = state.corridorRight - state.corridorLeft + 1;
  const near = `?seed=${state.seed}&skip=${Math.floor(state.dist)}&score=${state.score}&lanes=${lanes}&palette=${blend.w > 0.5 ? blend.to.id : blend.from.id}`;
  return [
    `Night Factor ${BUILD}`,
    `seed ${state.seed}`,
    `${Math.floor(state.dist)} m`,
    `on ${state.score}`,
    `peak ${state.peak}`,
    `${state.alive ? 'riding' : 'wipeout'}`,
    `respawns ${state.respawns}`,
    `palette ${palette}`,
    tutorialStage ? `tutorial ${tutorialStage}` : mode,
    near,
  ].join(' · ');
}
