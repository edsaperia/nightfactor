/**
 * Whether this page's hyperspace is on its three levels (rules 31): **the one place that decides** (Ed, 2026-12-23: "Can we put it
 * live behind a parameter?"). The game is as it was without them, exactly, and `?levels=1` asks for them; a replay code says for
 * itself (src/replay.ts), whatever the address asks. Settled before anything is made, and never changed after.
 *
 * **On the day the levels become the game, make LEVELS_ARE_THE_GAME true**: then every page has them but one with `?levels=0`.
 *
 * With them off nothing of theirs is loaded (src/render/levels.ts is a file of its own, fetched only for them), made or
 * compiled, and every shader both share is word for word as it is without them (levelsText).
 */
export const LEVELS_ARE_THE_GAME = false;

/** this page's: read it freely; only main.ts and the test pages set it, before anything else is made */
export const levels = { on: LEVELS_ARE_THE_GAME };

/** Whether an address asks for them, by its `levels` switch (`?levels=index` is another matter: main.ts). */
export const asksForLevels = (value: string | null): boolean => value === '1' || (LEVELS_ARE_THE_GAME && value !== '0');

/** The name a thing is kept under between visits: the game's own, or, with the levels otherwise than the game has them, apart, so neither's best score nor settings are ever the other's. */
export const keptAs = (name: string): string => (levels.on === LEVELS_ARE_THE_GAME ? name : `${name}.${levels.on ? 'levels' : 'nolevels'}`);

/**
 * A shader's text for this page. What only the levels need stands between lines `//@levels` and `//@end`, and what is there
 * instead without them after `//@else`; the lines themselves go.
 */
export const levelsText = (text: string, on = levels.on): string =>
  text.replace(/^[ \t]*\/\/@levels\n([\s\S]*?)(?:^[ \t]*\/\/@else\n([\s\S]*?))?^[ \t]*\/\/@end\n/gm, (_all, withThem: string, without?: string) => (on ? withThem : without ?? ''));
