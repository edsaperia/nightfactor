/**
 * Ed's to choose by riding (Ed, 2026-12-23, of the review's nine questions: "These all need a play to judge."): each question a
 * switch, 0 always the game as it is now. On the ride page (scripts/levels-page.cjs) and with `?choices` only: the panel is
 * src/choicePanel.ts, and `?choices=746:1,743:1` begins with some chosen. In the ordinary game nothing here is ever set.
 *
 * To add one: a line in CHOICES. `options` are its options in plain words, the first the game as it is now; `set` puts the n-th
 * into the game's own knob. A look is set at once, in the same place. One with `rule`, the tuning it changes, or `laid` begins the ride
 * again on the same road, for a ride is one set of rules from its start (so its replay code holds: see `ruleKeys`).
 */
import { STORM } from './render/cloudLight';
import { refreshColors } from './render/colors';
import { GLASS_COLOUR } from './render/grove';
import { LEVELS, type RollChoice } from './render/levelLook';
import { LEVEL_LIGHT } from './render/levelLight';
import { REOPEN, type NightId } from './render/nights';
import { ROAD_EDGE } from './render/palettes';
import { RANGE } from './render/zetaRange';
import type { Tuning } from './sim/tuning';

export interface Choice {
  /** the question's number */
  id: number;
  what: string;
  options: readonly string[];
  set(n: number, t: Tuning): void;
  /** the tuning it changes, if it is one of the rules */
  rule?: keyof Tuning | readonly (keyof Tuning)[];
  /** a look the roads are laid by, and what is built round them: those in sight cannot change, so it begins the ride again too */
  laid?: true;
}
/** Whether a choice begins the ride again. */
export const beginsAgain = (c: Choice): boolean => !!c.rule || !!c.laid;

export const CHOICES: readonly Choice[] = [
  { id: 741, what: 'The night\'s light on the land and rock', options: ['none: only clouds and sky are lit', 'its light on them, and haze far off', 'only the haze far off'], set: (n) => { LEVEL_LIGHT.night = n === 1 ? 1 : 0; LEVEL_LIGHT.haze = n ? 1 : 0; } },
  { id: 743, what: 'The top road\'s roll', options: ['slow and smooth', 'slower still'], laid: true, set: (n) => { LEVELS.roll = n as RollChoice; } },
  { id: 744, what: 'Mountains near danger red', options: ['red-orange in some palettes', 'turned to amber', 'turned to plum'], set: (n) => { RANGE.offRed = n as 0 | 1 | 2; } },
  { id: 745, what: 'The road in Violet and aurora', options: ['teal, as many trails are', 'violet'], set: (n) => { ROAD_EDGE.violet = n === 1; refreshColors(); } },
  // (balance: Ed, 2026-12-29: "it should feel fast but not impossible, and it's a shame if you only see things far away and as they whip past")
  { id: 758, what: 'How fast hyperspace is', options: ['120 metres a second at first, 270 at the ceiling', '110 to 190', '100 to 160'], rule: ['hyperspaceSpeedEntry', 'hyperspaceSpeedFinal'], set: (n, t) => { [t.hyperspaceSpeedEntry, t.hyperspaceSpeedFinal] = ([[120, 270], [110, 190], [100, 160]] as const)[n]; } },
  { id: 759, what: 'How near things stand', options: ['mostly far off, till late on', 'nearer, and in your lanes sooner', 'nearer still'], rule: ['archTreeSwing', 'archTreeSwingEnd'], set: (n, t) => { t.archTreeSwing = [[40, 10], [14, 5], [9, 4]][n] as [number, number]; t.archTreeSwingEnd = [3, 2.5, 2][n]; } },
  { id: 760, what: 'Ravines and flights', options: ['always as deep, and as high', 'deeper and shallower, higher and lower, slowly'], rule: 'levelHeights', set: (n, t) => { t.levelHeights = LEVELS.heights = n === 1; } },
  { id: 746, what: 'Climbs and dives', options: ['over half are empty', 'an arch on more of them'], rule: 'climbArches', set: (n, t) => { t.climbArches = n === 1; } },
  { id: 747, what: 'The Spiral, crossing ten trillion again', options: ['opens once a ride', 'opens again after a minute below'], set: (n) => { REOPEN.on = n === 1; } },
  { id: 748, what: 'Trees and crystals', options: ['the same colours in every palette', 'the palette\'s own, kept off red'], set: (n) => { GLASS_COLOUR.live = n === 1; } },
  { id: 749, what: 'A Storm night', options: ['very dark', 'somewhat lighter'], set: (n) => { STORM.light = n as 0 | 1; } },
  { id: 750, what: 'How often the road splits', options: ['every 15 seconds, as in the city at a million', 'every 11, as in the city at its fastest', 'every 20, as in the city at ten thousand'], rule: 'splitSeconds', set: (n, t) => { t.splitSeconds = ([[11, 19], [8.5, 13.5], [15, 25]] as const)[n]; } },
  { id: 751, what: 'How much the top\'s road bends as it leans', options: ['as physics has it', 'twice as much', 'three times as much'], laid: true, set: (n) => { LEVELS.bend = n + 1; } },
];

/** Places to judge them from: a ride begun just before hyperspace. `seed`, if the road matters; `palette` and `night`, held until another place is gone to. */
export interface Place { name: string; score: number; level: number; seed?: number; palette?: string; night?: NightId }
export const PLACES: readonly Place[] = [
  // (2 · 3 · 5 · 7 · 11 · 13 · 17 · 1999993)
  { name: 'Eight bikes, middle', score: 1021016426430, level: 1 },
  { name: 'The top at 270 m/s', score: 8900000000000159, level: 2 },
  // (a road that climbs and dives by itself, ridden straight on: test/choices.test.ts)
  { name: 'A climb and two dives', score: 1000000000039, level: 1, seed: 567 },
  // (a ravine to leap about 12 seconds on, ridden straight on: the same)
  { name: 'A ravine jump', score: 1000000000039, level: 1, seed: 34 },
  // (one bike of a big prime, so that no split can end hyperspace; the seeds have trees beside the road, and cloud with lightning, soon)
  { name: 'An aurora, middle', score: 1000000000039, level: 1, seed: 31, palette: 'ink', night: 'aurora' },
  { name: 'A sunset, middle', score: 1000000000039, level: 1, seed: 31, palette: 'coral', night: 'sunset' },
  { name: 'A storm, top', score: 1000000000039, level: 2, seed: 34, palette: 'ink', night: 'storm' },
  // (19 · 23 · 29 · 100000007: three of its four trails are teal there)
  { name: 'Teal riders, Violet and aurora', score: 1267300088711, level: 1, seed: 31, palette: 'violet', night: 'layers' },
  { name: 'Mountains, Paper lantern', score: 1000000000039, level: 1, seed: 31, palette: 'lantern', night: 'layers' },
  { name: 'Mountains, Signal and slate', score: 1000000000039, level: 1, seed: 31, palette: 'signal', night: 'layers' },
  { name: 'Trees, Sodium and jade', score: 1000000000039, level: 1, seed: 31, palette: 'jade', night: 'layers' },
  { name: 'Arches, many bikes, fast', score: 2100000006300063, level: 2, seed: 6, palette: 'ink', night: 'layers' },
  // (swipe up twice to cross)
  { name: 'Just below ten trillion', score: 9999999999998, level: 2, seed: 3, palette: 'ink' },
];

/** The numbers a fall below the starfield and the crossing back are made with: both of a few bikes. */
export const FALL = { below: 9999999999998, above: 10000000000000, seconds: 2.5 };

/** What is chosen now, by question; only those touched. */
export const chosen = new Map<number, number>();

export function choose(id: number, n: number, t: Tuning): Choice | null {
  const c = CHOICES.find((x) => x.id === id);
  if (!c || !(n in c.options)) return null;
  chosen.set(id, n);
  c.set(n, t);
  return c;
}

/** `743:1,746:1`, or as the panel copies it, `743 1, 746 1`. */
export function readChoices(text: string, t: Tuning): void {
  for (const m of text.matchAll(/(\d+)\s*[: ]\s*(\d+)/g)) choose(Number(m[1]), Number(m[2]), t);
}

/** What has been chosen, for Ed to paste back: `743 1, 746 1`. */
export const choiceLine = (): string => [...chosen].sort((a, b) => a[0] - b[0]).map(([id, n]) => `${id} ${n}`).join(', ');

/** The rules' own settings a choice may change: not in a replay code, so its debug text says how to begin the replay with them. */
export const ruleKeys: readonly string[] = CHOICES.flatMap((c) => c.rule ?? []);
