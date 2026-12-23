/**
 * Ed's to choose by riding (Ed, 2026-12-23, of the review's nine questions: "These all need a play to judge."): each question a
 * switch, 0 always the game as it is now. On the ride page (scripts/levels-page.cjs) and with `?choices` only: the panel is
 * src/choicePanel.ts, and `?choices=742:1,743:1` begins with some chosen. In the ordinary game nothing here is ever set.
 *
 * To add one: a line in CHOICES. `options` are its options in plain words, the first the game as it is now; `set` puts the n-th
 * into the game's own knob. A look is set at once, in the same place. One with `rule`, the tuning it changes, begins the ride
 * again on the same road, for a ride is one set of rules from its start (so its replay code holds: see `ruleKeys`).
 */
import { LEVELS, type RollChoice } from './render/levelLook';
import type { Tuning } from './sim/tuning';

export interface Choice {
  /** the question's number */
  id: number;
  what: string;
  options: readonly string[];
  set(n: number, t: Tuning): void;
  /** the tuning it changes, if it is one of the rules */
  rule?: keyof Tuning;
}

export const CHOICES: readonly Choice[] = [
  { id: 742, what: 'Six bikes or more', options: ['almost no obstacles', 'some that can cost you one bike'], rule: 'crowdObstacles', set: (n, t) => { t.crowdObstacles = n === 1; } },
  { id: 743, what: 'The top road\'s roll', options: ['slow and smooth', 'slower still'], set: (n) => { LEVELS.roll = n as RollChoice; } },
  { id: 746, what: 'Climbs and dives', options: ['over half are empty', 'an arch on more of them'], rule: 'climbArches', set: (n, t) => { t.climbArches = n === 1; } },
];

/** Places to judge them from: a ride begun just before hyperspace. `seed`, if the road matters. */
export interface Place { name: string; score: number; level: number; seed?: number }
export const PLACES: readonly Place[] = [
  // (2 · 3 · 5 · 7 · 11 · 13 · 17 · 1999993)
  { name: 'Eight bikes, middle', score: 1021016426430, level: 1 },
  { name: 'The top at 270 m/s', score: 8900000000000159, level: 2 },
  // (a road that climbs and dives by itself, ridden straight on: test/choices.test.ts)
  { name: 'A climb and two dives', score: 1000000000039, level: 1, seed: 48 },
  // (a ravine to leap about 12 seconds on, ridden straight on: the same)
  { name: 'A ravine jump', score: 1000000000039, level: 1, seed: 79 },
];

/** What is chosen now, by question; only those touched. */
export const chosen = new Map<number, number>();

export function choose(id: number, n: number, t: Tuning): Choice | null {
  const c = CHOICES.find((x) => x.id === id);
  if (!c || !(n in c.options)) return null;
  chosen.set(id, n);
  c.set(n, t);
  return c;
}

/** `742:1,743:1`, or as the panel copies it, `742 1, 743 1`. */
export function readChoices(text: string, t: Tuning): void {
  for (const m of text.matchAll(/(\d+)\s*[: ]\s*(\d+)/g)) choose(Number(m[1]), Number(m[2]), t);
}

/** What has been chosen, for Ed to paste back: `742 1, 743 1`. */
export const choiceLine = (): string => [...chosen].sort((a, b) => a[0] - b[0]).map(([id, n]) => `${id} ${n}`).join(', ');

/** The rules' own settings a choice may change: not in a replay code, so its debug text says how to begin the replay with them. */
export const ruleKeys: readonly string[] = CHOICES.flatMap((c) => (c.rule ? [c.rule] : []));
