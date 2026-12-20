/**
 * Faults that must not stop the game (#598, finding 5). The view calls its event handlers (a mech's footfall, a fight,
 * thunder, a leap) inside the game's frame, so a throw in one (a NaN set on an AudioParam) ended the frame loop and froze
 * the game. `guarded` wraps a handler: a throw is counted, the last kept for the crash report's breadcrumb, the first
 * logged, and the frame goes on. A handler that does not throw runs exactly as before. Pure, tested in
 * test/faults.test.ts.
 */
export interface Faults {
  count: number;
  last: string;
}

export function guarded<A extends unknown[]>(faults: Faults, name: string, f: (...a: A) => void): (...a: A) => void {
  return (...a: A) => {
    try {
      f(...a);
    } catch (e) {
      if (faults.count++ === 0) console.warn(`${name} threw:`, e);
      faults.last = `${name}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200);
    }
  };
}
