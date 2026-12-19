/**
 * The obstacle mix and the road's width, as options Ed can tune while playing (Ed, 2026-12-10, questions 573 and 574:
 * "How about approx 60% of obstacles are no bigger than your number, 30% are one of the next few primes above it, and
 * 10% are spread across the things that are bigger in a proportionate way?"; "give me a control that changes the
 * parameters of this spawn rate/proportion, and also adjusts the average and max lane size ... + and - buttons rather
 * than a slider, and give me a "copy options" button. We should also give a name to the current settings").
 *
 * Pure: no drawing, no DOM. The options (`MixOptions`) map onto the rules' tuning (`mixTuning`): the three bands of
 * the obstacle pick (`pickLevel` in src/sim/sim.ts), the extra big things below 340 (bigVariety), and the range the
 * road's width after a merge is drawn from (minLanes to maxLanes; its middle is the average). Named sets are a small
 * table (`NAMED_SETS`); the panel (src/tunePanel.ts) shows which one is on, or "custom".
 */
import type { Tuning } from './sim/tuning';
import { switches } from './urlParams';

export interface MixOptions {
  /** the three bands' weights, percent: no bigger than your number, one of the next few primes above it, spread above that */
  below: number;
  above: number;
  spread: number;
  /** how many primes above your number band B reaches (the "next few") */
  reach: number;
  /** band C reaches up to your number times this */
  top: number;
  /** the road's width after a merge: the middle of the range it is drawn from (lanes), and the most */
  lanes: number;
  maxLanes: number;
  /** the extra big things below 340 (tuning.bigVariety), Classic's; band C does their work in Spread */
  extras: boolean;
  /**
   * classes by stage and size by comparison (tuning.stages; Ed, question 578), or by value (false: Classic's); where the
   * industry, military and war zone stages begin (powers of ten), and the share of band A drawn as the stage's mid things
   * (percent)
   */
  stages: boolean;
  stageFrom: [number, number, number];
  mid: number;
  /** columns of cones, jams or tanks (tuning.coneEvery): one every this many minutes of play on average; 0 none */
  cones: number;
  /** markets (tuning.marketEvery): one due every this many minutes of play on average (it waits for the bottom level); 0 none */
  market: number;
}

export interface NamedSet {
  id: string;
  name: string;
  options: MixOptions;
  /** a line for the panel */
  about: string;
}

/**
 * The named sets. Classic: the rules until 2026-12-10 (88% no bigger than your number, 12% one of the next three
 * primes, the extras below 340, roads of 4 to 9 lanes). Spread: Ed's proposal (60/30/10, band C up to 1,000 times your
 * number, no extras), the game's from 2026-12-10. The first is the game's default. Add a row to add a set.
 */
export const NAMED_SETS: readonly NamedSet[] = [
  {
    id: 'spread', name: 'Spread', about: '60% ≤ you, 30% just above, 10% spread up to ×1000; drawn by stage and size',
    options: { below: 60, above: 30, spread: 10, reach: 3, top: 1000, lanes: 6.5, maxLanes: 9, extras: false, stages: true, stageFrom: [3, 5, 7], mid: 25, cones: 3, market: 3 },
  },
  {
    id: 'classic', name: 'Classic', about: 'as before 2026-12-10: 88% ≤ you, 12% just above, extras below 340',
    options: { below: 88, above: 12, spread: 0, reach: 3, top: 1000, lanes: 6.5, maxLanes: 9, extras: true, stages: false, stageFrom: [3, 5, 7], mid: 25, cones: 0, market: 0 },
  },
];

export const DEFAULT_SET = NAMED_SETS[0];
export const CLASSIC = NAMED_SETS.find((x) => x.id === 'classic')!.options;

/** The limits of each option (the panel's buttons stop there; a parsed value is held inside them). */
export const LIMITS = {
  share: [0, 100],
  reach: [1, 12],
  /** band C's top, as steps of this ladder */
  tops: [10, 30, 100, 300, 1000, 3000, 10000, 100000, 1000000],
  /** the city's corridor is 9 lanes wide (sim.ts createState): the road never goes past it */
  maxLanes: [4, 9],
  /** the fewest lanes a merged road's range may start at */
  minLanes: 3,
  /** the stages' boundaries, powers of ten (half a decade a press, at least a decade apart, before the strip at 10^10) */
  stageFrom: [1, 10],
  stageGap: 1,
  /** cone columns, minutes between them on average (0: none) */
  cones: [0, 0.5, 1, 2, 3, 5, 10],
  /** markets, minutes between them on average (0: none) */
  market: [0, 1, 2, 3, 5, 7, 10, 15],
} as const;

type MixTuning = Pick<Tuning, 'overLevelChance' | 'spreadChance' | 'overLevelReach' | 'spreadTop' | 'minLanes' | 'maxLanes' | 'bigVariety' | 'stages' | 'stageFrom' | 'midShare' | 'coneEvery' | 'marketEvery'>;

/** The tuning the options set (the three bands' shares are their weights over the total). */
export function mixTuning(o: MixOptions): MixTuning {
  const total = o.below + o.above + o.spread;
  const share = (w: number) => (total > 0 ? w / total : 0);
  return {
    overLevelChance: total > 0 ? share(o.above) : 0,
    spreadChance: share(o.spread),
    overLevelReach: o.reach,
    spreadTop: o.top,
    minLanes: Math.round(2 * o.lanes - o.maxLanes),
    maxLanes: o.maxLanes,
    bigVariety: o.extras ? 1 : 0,
    stages: o.stages,
    stageFrom: [...o.stageFrom] as [number, number, number],
    midShare: o.mid / 100,
    coneEvery: o.cones * 60,
    marketEvery: o.market * 60,
  };
}

/** The options a tuning has (the inverse of `mixTuning`, to the nearest percent). */
export function mixOptions(t: MixTuning): MixOptions {
  const above = Math.round(t.overLevelChance * 100);
  const spread = Math.round(t.spreadChance * 100);
  return {
    below: 100 - above - spread, above, spread, reach: t.overLevelReach, top: t.spreadTop,
    lanes: (t.minLanes + t.maxLanes) / 2, maxLanes: t.maxLanes, extras: t.bigVariety > 0,
    stages: t.stages, stageFrom: [...t.stageFrom] as [number, number, number], mid: Math.round(t.midShare * 100),
    cones: t.coneEvery / 60,
    market: t.marketEvery / 60,
  };
}

/** Whether two sets of options are the same (the shares as their proportions). */
export function sameOptions(a: MixOptions, b: MixOptions): boolean {
  const ta = a.below + a.above + a.spread;
  const tb = b.below + b.above + b.spread;
  const close = (x: number, y: number) => Math.abs(x - y) < 1e-9;
  return close(a.below * tb, b.below * ta) && close(a.above * tb, b.above * ta) && close(a.spread * tb, b.spread * ta)
    && a.reach === b.reach && a.top === b.top && a.lanes === b.lanes && a.maxLanes === b.maxLanes && a.extras === b.extras && a.cones === b.cones && a.market === b.market
    // (the stages' settings count only while classes go by stage)
    && a.stages === b.stages && (!a.stages || (a.mid === b.mid && a.stageFrom.every((x, i) => x === b.stageFrom[i])));
}

/** The named set these options are, or null (custom). */
export function namedSet(o: MixOptions): NamedSet | null {
  return NAMED_SETS.find((x) => sameOptions(x.options, o)) ?? null;
}

/** Its name, or "custom". */
export function setName(o: MixOptions): string {
  return namedSet(o)?.name ?? 'custom';
}

/** Hold options inside their limits (whole percents, half lanes, a top from the ladder, the average within the range). */
export function clampOptions(o: MixOptions): MixOptions {
  const share = (v: number) => Math.max(LIMITS.share[0], Math.min(LIMITS.share[1], Math.round(Number.isFinite(v) ? v : 0)));
  // (the three as shares adding to 100: weights given otherwise are scaled to them, the rounding left to band A)
  let below = share(o.below);
  let above = share(o.above);
  let spread = share(o.spread);
  if (below + above + spread === 0) below = 100;
  const total = below + above + spread;
  if (total !== 100) {
    above = Math.round((100 * above) / total);
    spread = Math.round((100 * spread) / total);
    below = 100 - above - spread;
  }
  const maxLanes = Math.max(LIMITS.maxLanes[0], Math.min(LIMITS.maxLanes[1], Math.round(o.maxLanes)));
  const least = (LIMITS.minLanes + maxLanes) / 2;
  const lanes = Math.max(least, Math.min(maxLanes, Math.round((Number.isFinite(o.lanes) ? o.lanes : 6.5) * 2) / 2));
  const top = LIMITS.tops.reduce((best, x) => (Math.abs(Math.log(x / Math.max(1, o.top))) < Math.abs(Math.log(best / Math.max(1, o.top))) ? x : best), LIMITS.tops[0] as number);
  // The stages' boundaries: half decades, in order at least a decade apart, within 10^1 to 10^10.
  const half = (v: number, d: number) => Math.round((Number.isFinite(v) ? v : d) * 2) / 2;
  const from = [0, 1, 2].map((i) => half(o.stageFrom?.[i], [3, 5, 7][i]));
  from[0] = Math.max(LIMITS.stageFrom[0], Math.min(LIMITS.stageFrom[1] - 2 * LIMITS.stageGap, from[0]));
  from[1] = Math.max(from[0] + LIMITS.stageGap, Math.min(LIMITS.stageFrom[1] - LIMITS.stageGap, from[1]));
  from[2] = Math.max(from[1] + LIMITS.stageGap, Math.min(LIMITS.stageFrom[1], from[2]));
  return {
    below, above, spread, reach: Math.max(LIMITS.reach[0], Math.min(LIMITS.reach[1], Math.round(o.reach) || 1)), top, lanes, maxLanes,
    extras: !!o.extras, stages: o.stages !== false, stageFrom: from as [number, number, number],
    mid: Math.max(0, Math.min(100, Math.round((Number.isFinite(o.mid) ? o.mid : 25) / 5) * 5)),
    market: LIMITS.market.reduce((best, x) => (Math.abs(x - (Number.isFinite(o.market) ? o.market : 3)) < Math.abs(best - (Number.isFinite(o.market) ? o.market : 3)) ? x : best), LIMITS.market[0] as number),
    cones: LIMITS.cones.reduce((best, x) => (Math.abs(x - (Number.isFinite(o.cones) ? o.cones : 3)) < Math.abs(best - (Number.isFinite(o.cones) ? o.cones : 3)) ? x : best), LIMITS.cones[0] as number),
  };
}

/** One press of a − or + on an option: the options after it (held inside the limits). */
export type MixKey = 'below' | 'above' | 'spread' | 'reach' | 'top' | 'lanes' | 'maxLanes' | 'extras' | 'stages' | 'industry' | 'military' | 'warzone' | 'mid' | 'cones' | 'market';
export function stepOption(o: MixOptions, key: MixKey, dir: -1 | 1): MixOptions {
  const next = { ...o };
  if (key === 'below' || key === 'above' || key === 'spread') {
    // The shares add to 100: band B or C trades with band A, and band A with band B.
    const other: 'below' | 'above' = key === 'below' ? 'above' : 'below';
    next[key] = o[key] + 5 * dir;
    next[other] = o[other] - 5 * dir;
    if (next[key] < 0 || next[key] > 100 || next[other] < 0 || next[other] > 100) return o;
  } else if (key === 'reach') next.reach = o.reach + dir;
  else if (key === 'top') {
    const i = LIMITS.tops.indexOf(o.top as (typeof LIMITS.tops)[number]);
    next.top = LIMITS.tops[Math.max(0, Math.min(LIMITS.tops.length - 1, (i < 0 ? 4 : i) + dir))];
  } else if (key === 'lanes') next.lanes = o.lanes + 0.5 * dir;
  else if (key === 'maxLanes') {
    next.maxLanes = o.maxLanes + dir;
    if (next.maxLanes < LIMITS.maxLanes[0] || next.maxLanes > LIMITS.maxLanes[1]) return o;
    // (the average moves with the most, keeping the range's width, as far as the limits allow)
    next.lanes = o.lanes + dir / 2;
  } else if (key === 'stages') next.stages = !o.stages;
  else if (key === 'market') {
    const i = LIMITS.market.indexOf(o.market as (typeof LIMITS.market)[number]);
    next.market = LIMITS.market[Math.max(0, Math.min(LIMITS.market.length - 1, (i < 0 ? 3 : i) + dir))];
  } else if (key === 'cones') {
    const i = LIMITS.cones.indexOf(o.cones as (typeof LIMITS.cones)[number]);
    next.cones = LIMITS.cones[Math.max(0, Math.min(LIMITS.cones.length - 1, (i < 0 ? 4 : i) + dir))];
  }
  else if (key === 'mid') next.mid = o.mid + 5 * dir;
  else if (key === 'industry' || key === 'military' || key === 'warzone') {
    // A boundary moves half a decade; one that would pass its neighbour (or a limit) does not move.
    const i = key === 'industry' ? 0 : key === 'military' ? 1 : 2;
    const from = [...o.stageFrom] as [number, number, number];
    from[i] += 0.5 * dir;
    const ok = from[0] >= LIMITS.stageFrom[0] && from[2] <= LIMITS.stageFrom[1] && from[1] - from[0] >= LIMITS.stageGap && from[2] - from[1] >= LIMITS.stageGap;
    if (!ok) return o;
    next.stageFrom = from;
  } else next.extras = !o.extras;
  return clampOptions(next);
}

/** The options as an address query (`?mix=60,30,10&above=3&top=1000&road=6.5,9&extras=0`; road, not lanes, which is the starting width), which `parseOptions` reads back. */
export function serialiseOptions(o: MixOptions): string {
  const stages = o.stages ? `&stages=${o.stageFrom.join(',')}&mid=${o.mid}` : '&stages=0';
  return `?mix=${o.below},${o.above},${o.spread}&above=${o.reach}&top=${o.top}&road=${o.lanes},${o.maxLanes}&extras=${o.extras ? 1 : 0}${stages}&cones=${o.cones}&market=${o.market}`;
}

/** The "copy options" text: the set's name, then the query, so it can be pasted to the coordinator or into the address. */
export function copyText(o: MixOptions): string {
  return `Night Factor options (${setName(o)}): ${serialiseOptions(o)}`;
}

/**
 * Read options from text: an address query, a whole address, or a copied line. `set=classic` (or spread) starts from
 * that set; mix, above, top, road and extras change it. Starts from `base` (the default set). Null if the text names
 * no option at all.
 */
export function parseOptions(text: string, base: MixOptions = DEFAULT_SET.options): MixOptions | null {
  const q = text.includes('?') ? text.slice(text.indexOf('?') + 1) : text;
  // (names in any case, as every switch: ruling 694; issue #538, finding 9)
  const params = switches(q.trim().split(/\s+/)[0]);
  const keys = ['set', 'mix', 'above', 'top', 'road', 'extras', 'stages', 'mid', 'cones', 'market'];
  if (!keys.some((k) => params.has(k))) return null;
  let o = { ...base };
  const set = NAMED_SETS.find((x) => x.id === (params.get('set') ?? '').toLowerCase());
  if (set) o = { ...set.options };
  const nums = (k: string) => (params.get(k) ?? '').split(',').map(Number);
  if (params.has('mix')) {
    const [a, b, c] = nums('mix');
    o.below = a;
    o.above = b ?? 0;
    o.spread = c ?? 0;
  }
  if (params.has('above')) o.reach = nums('above')[0];
  if (params.has('top')) o.top = nums('top')[0];
  if (params.has('road')) {
    const [avg, most] = nums('road');
    if (most !== undefined && Number.isFinite(most)) o.maxLanes = most;
    o.lanes = avg;
  }
  if (params.has('extras')) o.extras = params.get('extras') !== '0';
  // stages=0: classes by value (Classic's); stages=3,5,7: by stage, from those powers of ten; mid: band A's share drawn mid
  if (params.has('stages')) {
    const v = nums('stages');
    o.stages = !(v.length === 1 && v[0] === 0);
    if (o.stages && v.length === 3 && v.every(Number.isFinite)) o.stageFrom = v as [number, number, number];
  }
  if (params.has('mid')) o.mid = nums('mid')[0];
  // cones: minutes between cone columns on average (0: none)
  if (params.has('cones')) o.cones = nums('cones')[0];
  // market: minutes between markets on average (0: none)
  if (params.has('market')) o.market = nums('market')[0];
  return clampOptions(o);
}

/** A line for the debug text: the set's name, and the options in full. */
export function debugLine(o: MixOptions): string {
  const stages = o.stages ? `, by stage from 10^${o.stageFrom.join('/10^')}, mid ${o.mid}%` : ', classes by value';
  return `obstacle mix ${setName(o)}: ${o.below}/${o.above}/${o.spread} (above ${o.reach}, top ×${o.top}${o.extras ? ', extras' : ''}), lanes ${o.lanes} avg, ${o.maxLanes} max${stages}, columns ${o.cones ? `every ${o.cones} min` : 'off'}, markets ${o.market ? `every ${o.market} min` : 'off'}`;
}
