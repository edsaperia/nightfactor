/** For tests of hyperspace's three levels, while the game is without them (src/levelsOn.ts): the rules' settings with the levels on, and the drawing's switch with them. */
import '../src/levelsPage';
import { tuning as game, type Tuning } from '../src/sim/tuning';
export type { Tuning };
export const tuning: Tuning = { ...structuredClone(game), hyperLevels: true };
