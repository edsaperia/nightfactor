/**
 * The levels' drawing, once it is loaded (src/levelsOn.ts): the rest of the drawing asks for it here, never by an import of its own, or
 * it would be in everyone's download (test/levelsOff.test.ts holds that). main.ts loads it before the View is made.
 */
type Kit = typeof import('./levels');
export const kit: { now: Kit | null } = { now: null };
export async function loadLevels(): Promise<void> { kit.now ??= await import('./levels'); }
