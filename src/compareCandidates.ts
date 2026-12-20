/**
 * The compare page's candidates (compare.html, src/compare.ts; Ed, 2026-12-20): one link each,
 * `/compare.html?candidate=<name>`, opens straight into the comparison, the default on the left and the candidate's
 * switches on the right, on the same seed, started where what is compared shows soon. The page shows `title` and `look`
 * over the two, and Ed answers with OK or NO, which makes a code to paste to the coordinator (`CMP <name> OK`).
 *
 * To add one: a new entry below (the builder making the candidate fills it in, in the same PR as the switch).
 */
export interface CompareCandidate {
  /** the name in the link (`?candidate=<name>`) and in the code Ed pastes: lower case, letters, digits and dashes */
  name: string;
  /** a short heading: what the candidate is */
  title: string;
  /** one or two short lines: what changed, and what to look for ("the riders: their outlines and colours, near and far") */
  look: string;
  /** the switches for the side with the change (the right, until flipped), as in an address without the `?`: `ridermerge=1` */
  right: string;
  /** the switches for the other side; absent or '' for the default game */
  left?: string;
  /**
   * switches for both sides, to start where what is compared shows soon: a number with many riders (`score=210`), a
   * place on the road (`skip=3000`), lanes (`lanes=5`). The seed is the page's own, the same on both sides.
   */
  start?: string;
  /** a fixed seed, to compare on the same road every time (absent: a new seed each time the page opens) */
  seed?: number;
}

export const COMPARE_CANDIDATES: CompareCandidate[] = [
  {
    name: 'lightskip',
    title: 'Point lights skipped where they cannot reach (question 701), against every light worked out',
    look: 'The right side works out every point light for every pixel, as before question 701. The picture should be the same: look at the headlights and streetlights on the road and the obstacles; only the frame time should differ.',
    left: '',
    right: 'lightskip=0',
    start: 'score=60',
  },
];

/** The candidate of this name (any case), or undefined. */
export function compareCandidate(name: string | null): CompareCandidate | undefined {
  if (!name) return undefined;
  const n = name.toLowerCase();
  return COMPARE_CANDIDATES.find((c) => c.name === n);
}

/** The code Ed pastes to the coordinator: `CMP <name> OK`, or `CMP <name> NO: <note>` (a note after either, if given). */
export function verdictCode(name: string, ok: boolean, note = ''): string {
  const n = note.replace(/\s+/g, ' ').trim();
  return `CMP ${name || 'free'} ${ok ? 'OK' : 'NO'}${n ? `: ${n}` : ''}`;
}
