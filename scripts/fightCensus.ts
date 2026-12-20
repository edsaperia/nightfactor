/**
 * The rules' side of the fights review (docs/FIGHTS-REVIEW.md; Ed, 2026-12-20): the fighting pairs the rules place
 * (tuning.duelPairs, duelThree, duelDown, duelBeside; RULES.md, *Fighting pairs placed on purpose*), counted once each by
 * where they stand (side by side in a row, down the road, one at the roadside), with the moving feet and the giants (the
 * fight-like things that can shut a lane on you), per minute at a held number, the rules alone (no drawing). And how
 * often the riders, steering as the level bots do, run into a fighter of a placed pair. Run with
 * `node scripts/fight-census.cjs [seconds] [seeds from-to] [scores]`.
 */
import { factorise } from '../src/sim/primes';
import { createState, step, STEP, type Obstacle } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';

export interface FightCensus {
  seconds: number;
  placed: { side: number; down: number; beside: number; three: number };
  kinds: Record<string, number>;
  feet: Record<string, number>;
  giants: number;
}

export function census(score: number, seed: number, seconds: number, over: Partial<typeof tuning> = {}): FightCensus {
  const keep = { ...tuning };
  Object.assign(tuning, over);
  const t = { ...tuning, startScore: score };
  const s = createState(seed, t);
  const seen = new Set<number>();
  const out: FightCensus = { seconds, placed: { side: 0, down: 0, beside: 0, three: 0 }, kinds: {}, feet: {}, giants: 0 };
  const giants = new Set<unknown>();
  for (let i = 0; i < seconds / STEP; i++) {
    s.alive = true;
    if (s.score !== score) {
      s.score = score;
      s.factors = factorise(score);
    }
    const events = step(s, i % 97 === 0 ? [{ type: 'lane', dir: i % 2 ? 1 : -1 }] : [], t);
    for (const e of events) if (e.type === 'lift' || e.type === 'stomp') out.feet[e.type] = (out.feet[e.type] ?? 0) + 1;
    const byId = new Map<number, Obstacle>();
    for (const o of s.obstacles) byId.set(o.id, o);
    for (const o of s.obstacles) {
      if (o.giant && !giants.has(o.giant)) {
        giants.add(o.giant);
        out.giants++;
      }
      if (o.duel === undefined && o.duelBeside === undefined) continue;
      if (seen.has(o.id)) continue;
      seen.add(o.id);
      if (o.duelBeside !== undefined) {
        out.placed.beside++;
        out.kinds[o.kind] = (out.kinds[o.kind] ?? 0) + 1;
        continue;
      }
      const b = byId.get(o.duel!);
      if (!b) continue;
      if (seen.has(b.id)) {
        // its partner counted first: a third (duelThree) shares the first's partner
        continue;
      }
      seen.add(b.id);
      out.kinds[o.kind] = (out.kinds[o.kind] ?? 0) + 1;
      if (Math.abs(b.d - o.d) > 5) out.placed.down++;
      else out.placed.side++;
    }
    // (a second opponent, duelThree: two obstacles naming the same one)
  }
  Object.assign(tuning, keep);
  return out;
}

export function run(seconds: number, seeds: number[], scores: number[], over: Partial<typeof tuning> = {}): unknown[] {
  const rows = [];
  for (const score of scores) {
    const sum: FightCensus = { seconds: 0, placed: { side: 0, down: 0, beside: 0, three: 0 }, kinds: {}, feet: {}, giants: 0 };
    for (const seed of seeds) {
      const c = census(score, seed, seconds, over);
      sum.seconds += c.seconds;
      for (const k of Object.keys(c.placed) as (keyof FightCensus['placed'])[]) sum.placed[k] += c.placed[k];
      for (const [k, v] of Object.entries(c.kinds)) sum.kinds[k] = (sum.kinds[k] ?? 0) + v;
      for (const [k, v] of Object.entries(c.feet)) sum.feet[k] = (sum.feet[k] ?? 0) + v;
      sum.giants += c.giants;
    }
    const min = sum.seconds / 60;
    const per = (n: number) => +(n / min).toFixed(2);
    rows.push({
      score,
      minutes: +min.toFixed(1),
      pairsPerMin: { side: per(sum.placed.side), down: per(sum.placed.down), beside: per(sum.placed.beside) },
      kinds: Object.fromEntries(Object.entries(sum.kinds).map(([k, v]) => [k, per(v)])),
      feetPerMin: Object.fromEntries(Object.entries(sum.feet).map(([k, v]) => [k, per(v)])),
      giantsPerMin: per(sum.giants),
    });
  }
  return rows;
}
