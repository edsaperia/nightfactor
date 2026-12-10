/**
 * Stages and size by comparison (Ed, 2026-12-10, question 578; his answer: "do it!"). With tuning.stages on, the class
 * an obstacle is drawn as (and so its hit-box: OBSTACLE_SHAPE follows its kind) comes from two things:
 *
 * 1. The STAGE your number is in, which picks the kinds of thing that exist, aligned with the bike eras: the street to
 *    10^3 (junk, cars, vans; the odd lorry; a rare lone mech as its giant), industry to 10^5 (lorries, buses, the big
 *    machines; light mechs and heavy tanks as giants), military to 10^7 (tanks, armoured cars, launchers, light and line
 *    mechs; titans as giants), the war zone to the strip at 10^10 (burnt-out vehicles and wrecks as its small things,
 *    line mechs and titans, colossi as giants). Each boundary is blended over stageBlend decades (half a decade), so a
 *    stage comes in gradually rather than at a snap.
 * 2. SIZE BY COMPARISON: how the obstacle's prime compares with your number picks the tier within the stage: far smaller
 *    (band A but its top midShare on the log scale) its small things; somewhat smaller (that top) its mid things; just
 *    above (band B) its heavies; far above (band C) its giants. On Spread (60/30/10, midShare 0.25) that is 45 / 15 / 30 /
 *    10, giants 10% at every number.
 *
 * Its prime, and how it is judged (smashed below a bike's prime, a hit otherwise), do not change. Pure: the tables are
 * here, in one place, and chosen by hash (no random numbers drawn).
 */
import type { SizeClass } from './sizeClasses';

export type Stage = 'street' | 'industry' | 'military' | 'warzone';
export const STAGES: readonly Stage[] = ['street', 'industry', 'military', 'warzone'];
export const STAGE_NAMES: Record<Stage, string> = { street: 'street', industry: 'industry', military: 'military', warzone: 'war zone' };

export type Tier = 'small' | 'mid' | 'heavy' | 'giant';
export const TIERS: readonly Tier[] = ['small', 'mid', 'heavy', 'giant'];

/** Each stage's classes for each tier, with their weights. Only the size classes below 'huge' (colossi stand for it). */
export const STAGE_CLASSES: Record<Stage, Record<Tier, readonly [SizeClass, number][]>> = {
  street: {
    small: [['cone', 2], ['tyres', 2], ['barrel', 2], ['wreck', 2], ['skip', 2]],
    mid: [['car', 3], ['van', 2]],
    heavy: [['van', 3], ['truck', 1]],
    giant: [['industry', 1]],
  },
  industry: {
    small: [['skip', 2], ['wreck', 1], ['car', 2], ['barrel', 1]],
    mid: [['van', 2], ['truck', 1]],
    heavy: [['truck', 2], ['heavy', 2]],
    giant: [['industry', 1]],
  },
  military: {
    small: [['wreck', 1], ['car', 2], ['van', 1]],
    mid: [['truck', 1], ['heavy', 2]],
    heavy: [['industry', 2], ['war', 2]],
    giant: [['titan', 1]],
  },
  warzone: {
    small: [['wreck', 2], ['car', 1], ['van', 1]],
    mid: [['heavy', 1], ['industry', 2]],
    heavy: [['war', 2], ['titan', 1]],
    giant: [['colossus', 1]],
  },
};

export interface StageTuning {
  stageFrom: readonly number[];
  stageBlend: number;
  midShare: number;
  overLevelReach: number;
}

const smooth = (x: number) => {
  const u = Math.max(0, Math.min(1, x));
  return u * u * (3 - 2 * u);
};

/** How far into each later stage the number n is (0 to 1 for each boundary), blended over stageBlend decades. */
export function stageWeights(n: number, t: Pick<StageTuning, 'stageFrom' | 'stageBlend'>): number[] {
  const x = Math.log10(Math.max(2, n));
  const w = Math.max(1e-6, t.stageBlend);
  return t.stageFrom.map((b) => smooth((x - (b - w / 2)) / w));
}

/** The stage of one obstacle at n: `h` (0 to 1, from a hash) falls on one side or the other of a boundary being blended. */
export function stageAt(n: number, t: Pick<StageTuning, 'stageFrom' | 'stageBlend'>, h = 0.5): Stage {
  const k = stageWeights(n, t).filter((p) => h < p).length;
  return STAGES[Math.min(STAGES.length - 1, k)];
}

/** The stage the number is mostly in (for the panel and the debug text). */
export function mainStage(n: number, t: Pick<StageTuning, 'stageFrom' | 'stageBlend'>): Stage {
  return stageAt(n, t, 0.5);
}

/**
 * The tier of a prime at the number n: far above (past band B: `bandTop`, the last of the next overLevelReach primes),
 * just above (above n), somewhat smaller (the top midShare of band A on its log scale), or far smaller.
 */
export function tierFor(level: number, n: number, bandTop: number, t: Pick<StageTuning, 'midShare'>): Tier {
  if (level > bandTop) return 'giant';
  if (level > n) return 'heavy';
  if (n <= 2) return 'small';
  const u = Math.log(Math.max(2, level) / 2) / Math.log(n / 2);
  return u >= 1 - t.midShare ? 'mid' : 'small';
}

/** One of a list by weight, at `h` (0 to 1). */
export function byWeight<T>(list: readonly [T, number][], h: number): T {
  const total = list.reduce((a, [, w]) => a + w, 0);
  let r = h * total;
  for (const [x, w] of list) {
    if (r < w) return x;
    r -= w;
  }
  return list[list.length - 1][0];
}

/** The class an obstacle is drawn as: its stage's class for its tier (hashes h1 for the stage's blend, h2 for the pick). */
export function stagedClass(stage: Stage, tier: Tier, h: number): SizeClass {
  return byWeight(STAGE_CLASSES[stage][tier], h);
}

/**
 * The share of each tier on a mix of the three bands (percent weights): band A split by midShare, B heavies, C giants.
 * For the panel: what the road is drawn as.
 */
export function tierShares(below: number, above: number, spread: number, midShare: number): Record<Tier, number> {
  const total = Math.max(1e-9, below + above + spread);
  return { small: (below * (1 - midShare)) / total, mid: (below * midShare) / total, heavy: above / total, giant: spread / total };
}

/** The nearest primes either side of a prime, in turn (below, above, below, above...): a staged piece's other lanes. */
export function nearPrimes(level: number, n: number, at: number, prev: (x: number) => number, next: (x: number) => number): number[] {
  const others: number[] = [];
  let lo = level;
  let hi = level;
  while (others.length < n - 1) {
    const down = lo > 2 ? prev(lo - 1) : 0;
    if (down >= 2 && down < lo && others.length < n - 1) {
      others.push(down);
      lo = down;
    }
    if (others.length < n - 1) {
      hi = next(hi);
      others.push(hi);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(i === at ? level : others.shift()!);
  return out;
}

/**
 * Which of a class's variants (src/render/obstacleCatalogue.ts ids) each stage draws, where it is not all of them: in
 * the military stage and the war zone the cars and vans have run away (Ed): a car there is a drone tank, a battle car or
 * a burnt-out wreck; a van a scout tank; a lorry a tank, an armoured car or a launcher. Drawing only; a class not listed
 * draws all its variants.
 */
export const STAGE_VARIANTS: Partial<Record<Stage, Partial<Record<SizeClass, readonly string[]>>>> = {
  military: {
    wreck: ['bike-wreck', 'scrap-barricade', 'jersey', 'sign-down', 'bike-pile', 'hedgehogs', 'gap-barricade', 'hedgehog-line', 'gap-barricade-two'],
    car: ['drone-tank', 'battle-car', 'burnt-car', 'car-side'],
    van: ['scout-tank', 'scout-pair', 'battle-van', 'ambulance', 'police-van'],
    truck: ['battle-tank', 'tank-wreck', 'tank-across', 'tank', 'armoured-car', 'apc', 'hedgehog-field'],
    heavy: ['battle-tank', 'tank-wreck', 'tank-across', 'tank', 'armoured-car', 'apc', 'launcher', 'mech-hauler', 'hedgehog-field'],
  },
  warzone: {
    wreck: ['bike-wreck', 'scrap-barricade', 'jersey', 'bike-pile', 'hedgehogs', 'hedgehog-line'],
    car: ['burnt-car', 'car-side', 'drone-tank', 'hover-taxi'],
    van: ['scout-tank', 'scout-pair', 'van-side-across'],
    truck: ['tank-wreck', 'tank-across', 'apc', 'armoured-car', 'hedgehog-field'],
    heavy: ['tank-wreck', 'launcher', 'apc', 'armoured-car', 'tank', 'hedgehog-field'],
  },
};
