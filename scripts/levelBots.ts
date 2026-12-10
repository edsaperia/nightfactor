/**
 * Obstacle primes on a log scale (Ed, 2026-12-07, question 468): the difficulty, measured with seeded bots, picking
 * by place among the primes ('index', as before) against the log scale ('log', the default). Run with
 * `node scripts/level-bots.cjs [minutes] [seeds]`; prints a report in Markdown.
 *
 * The bots see what a player sees: what stands ahead on the road, from a reaction time on. Three of them:
 * - beginner: reacts late (0.55 s), sometimes misses things, swipes up now and then at random (every ~5 s), never steers for ramps;
 * - prime-seeker: reacts in 0.3 s; climbs to the next prime whenever the road ahead is clear enough for the swipes
 *   (a prime rider smashes everything below it), and otherwise holds;
 * - power-of-two jumper: reacts in 0.3 s; keeps the number a power of two (one lane), steers into every jump ramp
 *   (2^k becomes 3^k, then 4^k) and swipes up and down to re-factorise a jumped 4^k into 2^2k.
 *
 * Also the mix of size bands placed at a held number, both ways.
 */
import { factorise, isPrime, nextPrime } from '../src/sim/primes';
import { classOf, createState, roadAt, roadLaneCount, rowFairAt, rowSolution, step, STEP, wallFairAt, wallSolution, type Intent, type SimEvent, type SimState } from '../src/sim/sim';
import { mainStage } from '../src/sim/stages';
import { tuning, type Tuning } from '../src/sim/tuning';

let TRACE = false;
export function trace(v: boolean): void {
  TRACE = v;
}

type BotName = 'beginner' | 'prime-seeker' | 'jumper';

function lcg(seed: number): () => number {
  let x = (seed * 2654435761) >>> 0 || 1;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

const MILESTONES = [100, 1e4, 1e6, 1e9];
/**
 * How many swipes a bot will make for a wall or a mixed row: the nearest way through, up to six away (a player is
 * not held to the rules' three; the nearest is the same whenever three would do).
 */
const BOT_WALL_SWIPES = 6;

interface Result {
  minutes: number;
  hits: number;
  smashes: number;
  wipeouts: number;
  jumps: number;
  /** jump ramps the rules placed on the road during the run */
  ramps: number;
  peak: number;
  reached: (number | null)[];
  /** minutes until the number first fell below a tenth of where it started (null: never) */
  fell: number | null;
  /** smash walls placed: one-prime walls, gate walls and mixed rows (tuning.mixedRows), and walls cleared whole */
  plain: number;
  gates: number;
  rows: number;
  cleared: number;
  /** walls the old fairness rule would have held back, hits and wipeouts from walls, and those from walls the rule would have held back */
  unfair: number;
  wallHits: number;
  wallWipeouts: number;
  unfairWipeouts: number;
  /** each wipeout from a wall the old rule would have held back: the number and the wall's prime(s) when it appeared, how far off it was (seconds) */
  unfairCases: { score: number; prime: string; seconds: number; kind: string }[];
  /** minutes until the number first reached 200 (null: never), and hits and wipeouts before then */
  to200: number | null;
  hits200: number;
  wipeouts200: number;
}

/** The lanes a formation led from `lead` would take, and whether all of them are on the road just ahead. */
function lanesOf(s: SimState, lead: number): number[] {
  return s.factors.map((_, i) => lead + s.facing * i);
}

/**
 * How bad it is to be at `lead` over the stretch from `near` to `far` metres ahead: each thing in a bike's lane
 * that bike would not smash costs 1 (a smash wall's pieces too), weighted nearer first. Off the road costs a lot.
 */
function danger(s: SimState, lead: number, near: number, far: number, miss: () => boolean): number {
  const lanes = lanesOf(s, lead);
  let cost = 0;
  for (const dd of [near, (near + far) / 2, far]) {
    const r = roadAt(s, s.dist + dd);
    for (const l of lanes) if (l < r.left || l > r.right) cost += 50;
  }
  for (const o of s.obstacles) {
    const ahead = o.d - s.dist;
    if (ahead < near || ahead > far) continue;
    if (miss()) continue;
    lanes.forEach((l, i) => {
      if (Math.abs(o.lane - l) >= 0.75 && Math.abs(o.targetLane - l) >= 0.75) return;
      if (o.level < s.factors[i].p) return; // smashed
      cost += 10 / (1 + ahead / 20);
    });
  }
  return cost;
}

function rampBonus(s: SimState, lead: number, far: number): number {
  let b = 0;
  for (const r of s.ramps) {
    const ahead = r.d - s.dist;
    if (ahead < 5 || ahead > far || r.passed) continue;
    if (lanesOf(s, lead).some((l) => Math.abs(l - r.lane) < 0.5)) b += 3;
  }
  return b;
}

function isPowerOf2(n: number): boolean {
  return n >= 2 && Number.isInteger(Math.log2(n)) && 2 ** Math.round(Math.log2(n)) === n;
}

export function runBot(bot: BotName, seed: number, minutes: number, t: Tuning, start = 2): Result {
  const s = createState(seed, { ...t, startScore: start });
  const rnd = lcg(seed * 7919 + bot.length);
  const react = bot === 'beginner' ? 0.55 : 0.3;
  const missChance = bot === 'beginner' ? 0.15 : 0;
  const res: Result = { minutes, hits: 0, smashes: 0, wipeouts: 0, jumps: 0, ramps: 0, peak: start, reached: MILESTONES.map(() => null), fell: null, plain: 0, gates: 0, rows: 0, cleared: 0, unfair: 0, wallHits: 0, wallWipeouts: 0, unfairWipeouts: 0, unfairCases: [], to200: null, hits200: 0, wipeouts200: 0 };
  const unfairWalls = new Map<number, Result['unfairCases'][number]>();
  const wallsSeen = new Set<number>();
  let blocked = false;
  let wallSeen = -1;
  /** holding the number until this wall is passed */
  let wallHold = 0;
  let laneWait = 0;
  let plan: Intent[] = [];
  const steps = Math.round((minutes * 60) / STEP);
  for (let i = 0; i < steps; i++) {
    const intents: Intent[] = [];
    laneWait -= STEP;
    if (s.alive && s.leap <= 0) {
      const near = Math.max(4, s.speed * react);
      const far = near + Math.max(25, s.speed * 0.9);
      // Steer: one lane at a time.
      if (laneWait <= 0) {
        const lead = Math.round(s.leadX);
        let best = lead;
        let bestCost = Infinity;
        const miss = () => missChance > 0 && rnd() < missChance;
        // Every lane the formation fits on: the cost there, plus each lane on the way (crossed soon), plus a little per lane moved.
        const r = roadAt(s, s.dist + near);
        const width = s.factors.length - 1;
        const lo = s.facing > 0 ? r.left : r.left + width;
        const hi = s.facing > 0 ? r.right - width : r.right;
        const at = new Map<number, number>();
        const cost = (c: number) => {
          if (!at.has(c)) at.set(c, danger(s, c, c === lead ? near * 0.5 : 1, far, miss));
          return at.get(c)!;
        };
        for (let c = Math.min(lo, lead - 1); c <= Math.max(hi, lead + 1); c++) {
          let total = cost(c) + 0.3 * Math.abs(c - lead);
          for (let k = lead; k !== c; k += c > lead ? 1 : -1) if (k !== lead) total += 0.5 * cost(k);
          if (bot === 'jumper' && cost(c) === 0) total -= rampBonus(s, c, far + 40);
          if (total < bestCost) {
            bestCost = total;
            best = c;
          }
        }
        if (best !== lead) {
          intents.push({ type: 'lane', dir: best < lead ? -1 : 1 });
          laneWait = t.laneChangeTime + 0.02;
        }
      }
      // Swipe.
      // A smash wall coming: swipe to the nearest number that breaks it (the beginner sees only every other one).
      const wall = s.walls.find((w) => !w.done && w.d - s.dist > near && w.d - s.dist < s.speed * 6);
      if (wall && wall.id !== wallSeen) {
        wallSeen = wall.id;
        plan = [];
        const lanes = roadAt(s, wall.d).right - roadAt(s, wall.d).left + 1;
        const sees = !(bot === 'beginner' && rnd() < 0.5);
        // A mixed row: the quickest formation within the swipes that breaks every lane it meets, facing the way it
        // needs to (the steering then finds the lanes, since those are the ones with nothing to fear).
        const sol = sees && wall.primes ? rowSolution(s, wall.primes, wall.left, BOT_WALL_SWIPES, t, roadLaneCount(s)) : null;
        const n = !sees ? null : wall.primes ? (sol ? sol.score : null) : wallSolution(s.score, wall.prime, Math.min(lanes, wall.gate ? wall.gate.right - wall.gate.left + 1 : lanes), BOT_WALL_SWIPES);
        if (n !== null && n !== s.score) for (let k = 0; k < Math.abs(n - s.score); k++) plan.push({ type: 'shift', delta: n < s.score ? -1 : 1, side: sol ? sol.facing : 0 });
        wallHold = n !== null ? wall.d : 0;
      }
      if (wallHold && s.dist > wallHold + 2) wallHold = 0;
      if (s.cooldown <= 0 && !plan.length && !wallHold) {
        const calm = danger(s, Math.round(s.leadX), 0, far * 1.5, () => false) === 0;
        if (bot === 'beginner') {
          if (rnd() < STEP / 5) plan.push({ type: 'shift', delta: rnd() < 0.8 ? 1 : -1, side: 0 });
        } else if (bot === 'prime-seeker') {
          if (calm && s.score < 1e15) {
            const target = nextPrime(s.score);
            const swipes = target - s.score;
            if (swipes <= 6) for (let k = 0; k < swipes; k++) plan.push({ type: 'shift', delta: 1, side: 0 });
          }
        } else {
          const f = s.factors;
          const jumped = f.some((b) => b.jumpedFrom !== undefined);
          // A jumped 4^k (one bike carrying 4): up and back down re-factorises it to 2^2k, one lane again.
          // If the formation one up would be too wide, down and back up instead.
          if (jumped && f.length === 1 && !isPrime(f[0].p) && danger(s, Math.round(s.leadX), 0, near + s.speed, () => false) === 0) {
            plan.push(...(blocked ? [-1, 1] : [1, -1]).map((delta) => ({ type: 'shift', delta, side: 0 }) as Intent));
          } else if (!jumped && !isPowerOf2(s.score) && calm) {
            // Back to the nearest power of two within a few swipes.
            const lo = 2 ** Math.floor(Math.log2(s.score));
            const hi = lo * 2;
            const d = s.score - lo <= hi - s.score ? lo - s.score : hi - s.score;
            if (Math.abs(d) <= 8) for (let k = 0; k < Math.abs(d); k++) plan.push({ type: 'shift', delta: d < 0 ? -1 : 1, side: 0 });
          } else if (isPowerOf2(s.score) && s.score < 8 && calm && rnd() < STEP / 2) {
            // Low down, build the stack of 2s by doubling (2 to 4 is two swipes, 4 to 8 four...): up to the next power while it is short.
            const swipes = s.score;
            if (swipes <= 8) for (let k = 0; k < swipes; k++) plan.push({ type: 'shift', delta: 1, side: 0 });
          }
        }
      }
      if (s.cooldown <= 0 && plan.length) intents.push(plan.shift()!);
    } else plan = [];
    const events: SimEvent[] = step(s, intents, t);
    if (TRACE) for (const e of events) if (['jump', 'hit', 'crash', 'blocked'].includes(e.type)) console.log((i * STEP).toFixed(1), e.type, e.type === 'hit' ? `${e.obstacle.kind} L${e.obstacle.level} wall${e.obstacle.wall ?? '-'} lane${e.obstacle.lane.toFixed(1)} lead${s.leadX.toFixed(1)}` : '', s.score, s.factors.map((b) => `${b.p}^${b.e}${b.jumpedFrom ? 'j' : ''}`).join(','), s.ramps.map((r) => Math.round(r.d - s.dist)).join('/'));
    for (const e of events) {
      if (e.type === 'blocked') {
        blocked = !blocked;
        plan = [];
      }
      if (e.type === 'hit') res.hits++;
      else if (e.type === 'smash') res.smashes++;
      else if (e.type === 'crash') res.wipeouts++;
      else if (e.type === 'jump') res.jumps++;
      else if (e.type === 'wallCleared') res.cleared++;
      if (e.type === 'hit' && e.obstacle.wall !== undefined) res.wallHits++;
      if (e.type === 'crash' && e.obstacle?.wall !== undefined) {
        res.wallWipeouts++;
        const c = unfairWalls.get(e.obstacle.wall);
        if (c) {
          res.unfairWipeouts++;
          res.unfairCases.push(c);
        }
      }
    }
    for (const w of s.walls) {
      if (wallsSeen.has(w.id)) continue;
      wallsSeen.add(w.id);
      if (w.primes) res.rows++;
      else if (w.gate) res.gates++;
      else res.plain++;
      // Would the old fairness rule have placed it? (Judged from the step it appeared in.)
      const fair = w.primes ? rowFairAt(s, t, w.d, w.primes, w.left) : wallFairAt(s, t, w.d, w.prime, w.gate ? w.gate.right - w.gate.left + 1 : w.right - w.left + 1);
      if (!fair) {
        res.unfair++;
        unfairWalls.set(w.id, { score: s.score, prime: w.primes ? w.primes.join('') : String(w.prime), seconds: (w.d - s.dist) / Math.max(1, s.speed), kind: w.primes ? 'mixed row' : w.gate ? 'gate wall' : 'wall' });
      }
    }
    if (s.peak > res.peak) res.peak = s.peak;
    if (res.to200 === null && s.peak >= 200) res.to200 = (i * STEP) / 60;
    if (res.to200 === null) {
      res.hits200 = res.hits;
      res.wipeouts200 = res.wipeouts;
    }
    if (res.fell === null && s.score < start / 10) res.fell = (i * STEP) / 60;
    MILESTONES.forEach((m, k) => {
      if (res.reached[k] === null && s.peak >= m) res.reached[k] = (i * STEP) / 60;
    });
  }
  res.ramps = s.rampCount;
  return res;
}

/** The share of each size band among the things placed (no walls, no enemy riders) with the number held at `score`. */
export function mix(score: number, t: Tuning, seconds = 300, seed = 5): Record<string, number> {
  const s = createState(seed, { ...t, startScore: score });
  const seen = new Set<number>();
  const count: Record<string, number> = { small: 0, cars: 0, machines: 0, spires: 0, over: 0 };
  let total = 0;
  for (let i = 0; i < seconds / STEP; i++) {
    s.alive = true;
    if (s.score !== score) {
      s.score = score;
      s.factors = factorise(score);
    }
    step(s, i % 97 === 0 ? [{ type: 'lane', dir: i % 2 ? 1 : -1 }] : [], t);
    for (const o of s.obstacles) {
      if (seen.has(o.id)) continue;
      seen.add(o.id);
      if (o.kind === 'rider' || o.wall !== undefined || o.kind === 'pole') continue;
      total++;
      const p = o.level;
      count[p > score ? 'over' : p <= 13 ? 'small' : p <= 61 ? 'cars' : p < 200 ? 'machines' : 'spires']++;
    }
  }
  for (const k of Object.keys(count)) count[k] = count[k] / Math.max(1, total);
  return count;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const fmtMin = (x: number | null) => (x === null ? '–' : x < 1 ? `${Math.round(x * 60)} s` : `${x.toFixed(1)} min`);

export function report(minutes: number, seeds: number[]): string {
  const out: string[] = [];
  const schemes: [string, Tuning][] = [['index', { ...tuning, levelScale: 'index' }], ['log', { ...tuning, levelScale: 'log' }]];
  out.push('### Mix placed, number held (no walls or enemy riders; "over" is the 12% above the number)\n');
  out.push('| number | scale | small 2–13 | cars 17–61 | machines 67–199 | spires 211+ | over |');
  out.push('|---|---|---|---|---|---|---|');
  for (const n of [100, 1000, 10000, 1000000, 1000000005]) {
    for (const [name, t] of schemes) {
      // Hyperspace is off so the city's things are counted (it began at a billion until 2026-12-10).
      const m = mix(n, { ...t, hyperspace: false });
      out.push(`| ${n.toLocaleString('en-GB')} | ${name} | ${pct(m.small)} | ${pct(m.cars)} | ${pct(m.machines)} | ${pct(m.spires)} | ${pct(m.over)} |`);
    }
  }
  out.push(`\n### Bots: ${minutes} min each, seeds ${seeds.join(', ')} (per minute: means over the seeds; time to reach: median of the seeds that did, and how many did)\n`);
  out.push('| bot | scale | hits/min | smashes/min | wipeouts/min | jumps/min | peak (median) | to 100 | to 10⁴ | to 10⁶ | to 10⁹ |');
  out.push('|---|---|---|---|---|---|---|---|---|---|---|');
  for (const bot of ['beginner', 'prime-seeker', 'jumper'] as BotName[]) {
    for (const [name, t] of schemes) {
      const rs = seeds.map((sd) => runBot(bot, sd, minutes, t));
      const per = (f: (r: Result) => number) => (rs.reduce((a, r) => a + f(r), 0) / rs.length / minutes).toFixed(1);
      const med = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)];
      const peaks = med(rs.map((r) => r.peak));
      const reach = MILESTONES.map((_, k) => {
        const ts = rs.map((r) => r.reached[k]).filter((x): x is number => x !== null);
        return ts.length ? `${fmtMin(med(ts))} (${ts.length}/${rs.length})` : `– (0/${rs.length})`;
      });
      out.push(`| ${bot} | ${name} | ${per((r) => r.hits)} | ${per((r) => r.smashes)} | ${per((r) => r.wipeouts)} | ${per((r) => r.jumps)} | ${peaks.toExponential(1)} | ${reach.join(' | ')} |`);
    }
  }
  out.push(`\n### Holding on high: bots started at a number (hyperspace off, so the city's obstacles are met), ${minutes} min each, the same seeds\n`);
  out.push('Per minute, means over the seeds; "held" is the median minutes until the number first fell below a tenth of its start (– if it never did in most runs), with how many runs fell.\n');
  out.push('| bot | start | scale | hits/min | smashes/min | wipeouts/min | held |');
  out.push('|---|---|---|---|---|---|---|');
  const starts: [BotName, number][] = [
    ['beginner', 10000], ['beginner', 1000000], ['beginner', 1000000000],
    ['prime-seeker', 10007], ['prime-seeker', 1000003], ['prime-seeker', 1000000007],
    ['jumper', 2 ** 14], ['jumper', 2 ** 20], ['jumper', 2 ** 30],
  ];
  for (const [bot, start] of starts) {
    for (const [name, t0] of schemes) {
      const t = { ...t0, hyperspace: false };
      const rs = seeds.map((sd) => runBot(bot, sd, minutes, t, start));
      const per = (f: (r: Result) => number) => (rs.reduce((a, r) => a + f(r), 0) / rs.length / minutes).toFixed(1);
      const fell = rs.map((r) => r.fell).filter((x): x is number => x !== null).sort((a, b) => a - b);
      const held = fell.length * 2 > rs.length ? fmtMin(fell[Math.floor((rs.length - 1) / 2)]) : '–';
      out.push(`| ${bot} | ${start.toLocaleString('en-GB')} | ${name} | ${per((r) => r.hits)} | ${per((r) => r.smashes)} | ${per((r) => r.wipeouts)} | ${held} (${fell.length}/${rs.length}) |`);
    }
  }
  return out.join('\n');
}

/** Per minute with the number held at `score`: smash walls, mixed walls, two-lane pieces and three-lane titans placed. */
export function pieces(score: number, t: Tuning, seconds = 600, seed = 1): { walls: number; mixed: number; twoLane: number; threeLane: number } {
  const s = createState(seed, { ...t, startScore: score });
  const seen = new Set<number>();
  const walls = new Set<number>();
  let mixed = 0;
  let twoLane = 0;
  let threeLane = 0;
  for (let i = 0; i < seconds / STEP; i++) {
    s.alive = true;
    if (s.score !== score) {
      s.score = score;
      s.factors = factorise(score);
    }
    step(s, i % 97 === 0 ? [{ type: 'lane', dir: i % 2 ? 1 : -1 }] : [], t);
    for (const w of s.walls) {
      if (walls.has(w.id)) continue;
      walls.add(w.id);
      if (w.gate) mixed++;
    }
    for (const o of s.obstacles) {
      if (seen.has(o.id)) continue;
      seen.add(o.id);
      if (o.pair !== undefined && o.pairLane! > o.lane) twoLane++;
      if (o.trio && o.trio[1] === o.id) threeLane++;
    }
  }
  const per = seconds / 60;
  return { walls: walls.size / per, mixed: mixed / per, twoLane: twoLane / per, threeLane: threeLane / per };
}

/**
 * Mixed smash rows (Ed, 2026-12-08, question 483): the bots with mixed rows off (before) and on (after), from 2 and
 * held high (hyperspace off at the starts, so the city's walls are met). Run with
 * `node scripts/level-bots.cjs [minutes] [seeds] rows`.
 */
export function rowsReport(minutes: number, seeds: number[]): string {
  const out: string[] = [];
  const schemes: [string, Tuning][] = [['before', { ...tuning, mixedRows: false }], ['after', tuning]];
  const med = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)];
  out.push(`### Mixed smash rows: ${minutes} min each, seeds ${seeds.join(', ')} (per minute: means over the seeds; time to reach: median of the seeds that did, and how many did)\n`);
  out.push('| bot | start | rows | walls/min (one-prime · gate · mixed row) | cleared/min | hits/min | smashes/min | wipeouts/min | jumps/min | peak (median) | to 10⁴ | to 10⁶ | to 10⁹ |');
  out.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  const starts: [BotName, number][] = [
    ['beginner', 2], ['prime-seeker', 2], ['jumper', 2],
    ['jumper', 2 ** 14], ['jumper', 2 ** 20], ['jumper', 2 ** 30],
    ['beginner', 10000], ['prime-seeker', 10007],
  ];
  for (const [bot, start] of starts) {
    for (const [name, t0] of schemes) {
      const t = start > 2 ? { ...t0, hyperspace: false } : t0;
      const rs = seeds.map((sd) => runBot(bot, sd, minutes, t, start));
      const per = (f: (r: Result) => number) => (rs.reduce((a, r) => a + f(r), 0) / rs.length / minutes).toFixed(2);
      const reach = MILESTONES.slice(1).map((m, j) => {
        if (start >= m) return 'start';
        const ts = rs.map((r) => r.reached[j + 1]).filter((x): x is number => x !== null);
        return ts.length ? `${fmtMin(med(ts))} (${ts.length}/${rs.length})` : `– (0/${rs.length})`;
      });
      out.push(`| ${bot} | ${start.toLocaleString('en-GB')} | ${name} | ${per((r) => r.plain)} · ${per((r) => r.gates)} · ${per((r) => r.rows)} | ${per((r) => r.cleared)} | ${per((r) => r.hits)} | ${per((r) => r.smashes)} | ${per((r) => r.wipeouts)} | ${per((r) => r.jumps)} | ${med(rs.map((r) => r.peak)).toExponential(1)} | ${reach.join(' | ')} |`);
    }
  }
  return out.join('\n');
}

/**
 * The wall fairness rule removed (Ed, 2026-12-08): the bots with the old rule on (before) and off (after), from 2
 * and from high starts (hyperspace off there, so the city's walls are met). Run with
 * `node scripts/level-bots.cjs [minutes] [seeds] fairness` (`cases` lists the wipeouts from walls the rule would
 * have held back).
 */
const FAIRNESS_STARTS: [BotName, number][] = [
  ['beginner', 2], ['prime-seeker', 2], ['jumper', 2],
  ['jumper', 2 ** 14], ['jumper', 2 ** 20], ['jumper', 2 ** 30],
  ['beginner', 10000], ['prime-seeker', 1000003],
];
export function fairnessReport(minutes: number, seeds: number[]): string {
  const out: string[] = [];
  const schemes: [string, Tuning][] = [['before', { ...tuning, wallFairness: true }], ['after', { ...tuning, wallFairness: false }]];
  const med = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)];
  out.push(`### Wall fairness removed: ${minutes} min each, seeds ${seeds.join(', ')} (per minute: means over the seeds; time to reach: median of the seeds that did, and how many did)\n`);
  out.push('Walls a minute as one-prime · gate · mixed row; "unfair" walls are those the old rule would have held back (judged as each appears); "wall wipeouts" are wipeouts whose last hit was a wall, "unfair" those from such a wall (totals over all runs).\n');
  out.push('| bot | start | rule | walls/min | unfair walls/min | hits/min | wall hits/min | wipeouts/min | wall wipeouts (unfair) | peak (median) | to 10⁴ | to 10⁶ | to 10⁹ |');
  out.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const [bot, start] of FAIRNESS_STARTS) {
    for (const [name, t0] of schemes) {
      const t = start > 2 ? { ...t0, hyperspace: false } : t0;
      const rs = seeds.map((sd) => runBot(bot, sd, minutes, t, start));
      const per = (f: (r: Result) => number) => (rs.reduce((a, r) => a + f(r), 0) / rs.length / minutes).toFixed(2);
      const sum = (f: (r: Result) => number) => rs.reduce((a, r) => a + f(r), 0);
      const reach = MILESTONES.slice(1).map((m, j) => {
        if (start >= m) return 'start';
        const ts = rs.map((r) => r.reached[j + 1]).filter((x): x is number => x !== null);
        return ts.length ? `${fmtMin(med(ts))} (${ts.length}/${rs.length})` : `– (0/${rs.length})`;
      });
      out.push(`| ${bot} | ${start.toLocaleString('en-GB')} | ${name} | ${per((r) => r.plain)} · ${per((r) => r.gates)} · ${per((r) => r.rows)} | ${per((r) => r.unfair)} | ${per((r) => r.hits)} | ${per((r) => r.wallHits)} | ${per((r) => r.wipeouts)} | ${sum((r) => r.wallWipeouts)} (${sum((r) => r.unfairWipeouts)}) | ${med(rs.map((r) => r.peak)).toExponential(1)} | ${reach.join(' | ')} |`);
    }
  }
  return out.join('\n');
}

/** Every wipeout from a wall the old rule would have held back, in the fairness report's runs (rule off). */
export function unfairCases(minutes: number, seeds: number[]): string {
  const lines: string[] = [];
  for (const [bot, start] of FAIRNESS_STARTS) {
    for (const sd of seeds) {
      const t = start > 2 ? { ...tuning, hyperspace: false } : tuning;
      for (const c of runBot(bot, sd, minutes, t, start).unfairCases) lines.push(`${bot} from ${start}, seed ${sd}: on ${c.score}, a ${c.kind} of ${c.prime} ${c.seconds.toFixed(1)} s away`);
    }
  }
  return lines.join('\n');
}

/**
 * Big variety below 200 (Ed, 2026-12-08, question 522): how often each big tier (heavy industry 67–97, war machines
 * 101–139, titans 149–199) is placed with the number held at 5, 20, 50, 100 and 199, and the bots from 2 to 200, with
 * the extra big obstacles off (before) and on (after). Run with `node scripts/level-bots.cjs [minutes] [seeds] variety`.
 */
export function varietyReport(minutes: number, seeds: number[]): string {
  const out: string[] = [];
  const schemes: [string, Tuning][] = [['before', { ...tuning, bigVariety: 0 }], ['after', tuning]];
  const med = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)];
  out.push('### Big tiers placed, number held (per minute, means over the seeds; share of all things placed, walls and enemy riders left out)\n');
  out.push('| number | before/after | heavy industry 67–97 | war machines 101–139 | titans 149–199 | all three |');
  out.push('|---|---|---|---|---|---|');
  for (const n of [5, 20, 50, 100, 199]) {
    for (const [name, t] of schemes) {
      const c = { industry: 0, war: 0, titan: 0, all: 0 };
      for (const seed of seeds) {
        const s = createState(seed, { ...t, startScore: n });
        const seen = new Set<number>();
        for (let i = 0; i < (minutes * 60) / STEP; i++) {
          s.alive = true;
          if (s.score !== n) {
            s.score = n;
            s.factors = factorise(n);
          }
          step(s, i % 97 === 0 ? [{ type: 'lane', dir: i % 2 ? 1 : -1 }] : [], t);
          for (const o of s.obstacles) {
            if (seen.has(o.id)) continue;
            seen.add(o.id);
            if (o.kind === 'rider' || o.wall !== undefined) continue;
            // A two- or three-lane piece counts once.
            if (o.trio && o.trio[1] !== o.id) continue;
            if (o.pair !== undefined && o.pairLane! < o.lane) continue;
            c.all++;
            if (o.level >= 67 && o.level <= 97) c.industry++;
            else if (o.level >= 101 && o.level <= 139) c.war++;
            else if (o.level >= 149 && o.level <= 199) c.titan++;
          }
        }
      }
      const per = (x: number) => `${(x / seeds.length / minutes).toFixed(2)} (${((x / Math.max(1, c.all)) * 100).toFixed(1)}%)`;
      out.push(`| ${n} | ${name} | ${per(c.industry)} | ${per(c.war)} | ${per(c.titan)} | ${per(c.industry + c.war + c.titan)} |`);
    }
  }
  out.push(`\n### Bots from 2 to 200: ${minutes} min each, seeds ${seeds.join(', ')} (time to 200: median of the seeds that did, and how many did; hits and wipeouts a minute before 200)\n`);
  out.push('| bot | before/after | to 200 | hits/min before 200 | wipeouts/min before 200 | peak (median) |');
  out.push('|---|---|---|---|---|---|');
  for (const bot of ['beginner', 'prime-seeker', 'jumper'] as BotName[]) {
    for (const [name, t] of schemes) {
      const rs = seeds.map((sd) => runBot(bot, sd, minutes, t, 2));
      const ts = rs.map((r) => r.to200).filter((x): x is number => x !== null);
      const span = (r: Result) => Math.max(1 / 60, r.to200 ?? minutes);
      const rate = (f: (r: Result) => number) => (rs.reduce((a, r) => a + f(r) / span(r), 0) / rs.length).toFixed(2);
      out.push(`| ${bot} | ${name} | ${ts.length ? `${fmtMin(med(ts))} (${ts.length}/${rs.length})` : `– (0/${rs.length})`} | ${rate((r) => r.hits200)} | ${rate((r) => r.wipeouts200)} | ${med(rs.map((r) => r.peak)).toExponential(1)} |`);
    }
  }
  return out.join('\n');
}

/**
 * The obstacle mix (Ed, 2026-12-10, questions 573 and 574): Classic against Spread (src/obstacleMix.ts). The bots from
 * 2 and from higher numbers, and what is placed at a held number, by size class.
 */
export function mixReport(minutes: number, seeds: number[], sets: [string, Partial<Tuning>][]): string {
  const out: string[] = [];
  const med = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)];
  out.push(`### Bots: ${minutes} min each, seeds ${seeds.join(', ')} (means a minute over the seeds; peak and progress, medians)\n`);
  out.push('| bot | from | set | hits/min | wipeouts/min | smashes/min | peak | progress (powers of ten a minute) |');
  out.push('|---|---|---|---|---|---|---|---|');
  for (const bot of ['beginner', 'prime-seeker', 'jumper'] as BotName[]) {
    for (const start of [2, 1000, 1e6]) {
      for (const [name, over] of sets) {
        const t = { ...tuning, ...over } as Tuning;
        const rs = seeds.map((sd) => runBot(bot, sd, minutes, t, start));
        const rate = (f: (r: Result) => number) => (rs.reduce((a, r) => a + f(r), 0) / rs.length / minutes).toFixed(2);
        const progress = med(rs.map((r) => Math.log10(Math.max(1, r.peak) / start) / minutes));
        out.push(`| ${bot} | ${start.toLocaleString('en-GB')} | ${name} | ${rate((r) => r.hits)} | ${rate((r) => r.wipeouts)} | ${rate((r) => r.smashes)} | ${med(rs.map((r) => r.peak)).toExponential(1)} | ${progress.toFixed(2)} |`);
      }
    }
  }
  const classes: [string, (o: { level: number; kind: string }) => boolean][] = [
    ['tiny 2–5', (o) => o.level <= 5],
    ['wrecks 7', (o) => o.level === 7],
    ['small 11–13', (o) => o.level >= 11 && o.level <= 13],
    ['cars 17–19', (o) => o.level >= 17 && o.level <= 19],
    ['running cars', (o) => o.kind === 'traffic'],
    ['vans 23–31', (o) => o.level >= 23 && o.level <= 31],
    ['large 37–61', (o) => o.level >= 37 && o.level <= 61],
    ['mechs and tanks 67–97', (o) => o.level >= 67 && o.level <= 97],
    ['war machines 101–139', (o) => o.level >= 101 && o.level <= 139],
    ['titans 149–199', (o) => o.level >= 149 && o.level <= 199],
    ['huge 211+', (o) => o.level >= 211],
    ['stomping or lifting mechs', (o) => !!(o as { foot?: unknown }).foot],
  ];
  out.push(`\n### Placed at a held number (${minutes} min, seeds ${seeds.join(', ')}): share of things placed (walls and enemy riders left out), and above your number\n`);
  out.push(`| number | set | ${classes.map((c) => c[0]).join(' | ')} | above you | per minute |`);
  out.push(`|---|---|${classes.map(() => '---').join('|')}|---|---|`);
  for (const n of [5, 30, 200, 2000, 1e6]) {
    for (const [name, over] of sets) {
      const t = { ...tuning, ...over } as Tuning;
      const c = classes.map(() => 0);
      let all = 0;
      let above = 0;
      for (const seed of seeds) {
        const s = createState(seed, { ...t, startScore: n });
        const seen = new Set<number>();
        for (let i = 0; i < (minutes * 60) / STEP; i++) {
          s.alive = true;
          if (s.score !== n) {
            s.score = n;
            s.factors = factorise(n);
          }
          step(s, i % 97 === 0 ? [{ type: 'lane', dir: i % 2 ? 1 : -1 }] : [], t);
          for (const o of s.obstacles) {
            if (seen.has(o.id)) continue;
            seen.add(o.id);
            if (o.kind === 'rider' || o.wall !== undefined) continue;
            if (o.trio && o.trio[1] !== o.id) continue;
            if (o.pair !== undefined && o.pairLane! < o.lane) continue;
            all++;
            if (o.level > n) above++;
            classes.forEach(([, f], k) => { if (f(o)) c[k]++; });
          }
        }
      }
      const pct = (x: number) => `${((100 * x) / Math.max(1, all)).toFixed(1)}%`;
      out.push(`| ${n.toLocaleString('en-GB')} | ${name} | ${c.map(pct).join(' | ')} | ${pct(above)} | ${(all / seeds.length / minutes).toFixed(0)} |`);
    }
  }
  return out.join('\n');
}

/**
 * Stages and size by comparison (Ed, 2026-12-10, question 578): what is placed at each power of ten, by drawn class
 * (small things, cars and vans, lorries, machines and mechs, colossi and the huge ladder), each named set; and the
 * stage the number is in.
 */
export function stageReport(minutes: number, seeds: number[], sets: [string, Partial<Tuning>][]): string {
  const out: string[] = [];
  const groups: [string, (c: string) => boolean][] = [
    ['small', (c) => ['cone', 'tyres', 'barrel', 'wreck', 'skip'].includes(c)],
    ['cars+vans', (c) => c === 'car' || c === 'van'],
    ['trucks+heavy', (c) => c === 'truck' || c === 'heavy'],
    ['machines+mechs', (c) => c === 'industry' || c === 'war' || c === 'titan'],
    ['colossi', (c) => c === 'colossus' || c === 'huge'],
  ];
  out.push(`### Drawn classes placed at a held number (${minutes} min, seeds ${seeds.join(', ')}; walls and enemy riders left out, a piece across lanes once): small / cars+vans / trucks+heavy / machines+mechs / colossi, percent\n`);
  out.push(`| number | ${sets.map(([n]) => n).join(' | ')} | stage (Spread) |`);
  out.push(`|---|${sets.map(() => '---').join('|')}|---|`);
  for (const n of [10, 30, 100, 300, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9]) {
    const cells: string[] = [];
    for (const [, over] of sets) {
      const t = { ...tuning, ...over } as Tuning;
      const c = groups.map(() => 0);
      let all = 0;
      for (const seed of seeds) {
        const s = createState(seed, { ...t, startScore: n });
        const seen = new Set<number>();
        for (let i = 0; i < (minutes * 60) / STEP; i++) {
          s.alive = true;
          if (s.score !== n) {
            s.score = n;
            s.factors = factorise(n);
          }
          step(s, i % 97 === 0 ? [{ type: 'lane', dir: i % 2 ? 1 : -1 }] : [], t);
          for (const o of s.obstacles) {
            if (seen.has(o.id)) continue;
            seen.add(o.id);
            if (o.kind === 'rider' || o.wall !== undefined || o.kind === 'pole') continue;
            if (o.trio && o.trio[0] !== o.id) continue;
            if (o.pair !== undefined && o.pairLane! < o.lane) continue;
            all++;
            const cls = classOf(o, t);
            groups.forEach(([, f], k) => { if (f(cls)) c[k]++; });
          }
        }
      }
      cells.push(c.map((x) => Math.round((100 * x) / Math.max(1, all))).join('/'));
    }
    const spread = sets.find(([name]) => name === 'Spread')?.[1] as Tuning | undefined;
    out.push(`| ${n.toLocaleString('en-GB')} | ${cells.join(' | ')} | ${spread?.stages ? mainStage(n, { ...tuning, ...spread }) : 'by value'} |`);
  }
  return out.join('\n');
}
