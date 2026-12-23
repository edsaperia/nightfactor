/** Ed's choices by riding (src/choices.ts): off is the game as it is, and what each does when it is on. */
import { afterEach, describe, expect, it } from 'vitest';
import { choiceLine, CHOICES, choose, chosen, PLACES, readChoices, ruleKeys } from '../src/choices';
import { STORM } from '../src/render/cloudLight';
import { GLASS_COLOUR } from '../src/render/grove';
import { LEVELS } from '../src/render/levelLook';
import { LEVEL_LIGHT } from '../src/render/levelLight';
import { nightRow, REOPEN } from '../src/render/nights';
import { AMBER, luminance, PLUM, redness, tame, type RGB } from '../src/render/offRed';
import { paletteById, PALETTES, primeHex, ROAD_EDGE, roadEdge } from '../src/render/palettes';
import { CHEVRONS } from '../src/render/rowLanes';
import { RAMP_STOPS } from '../src/render/zeta';
import { RANGE } from '../src/render/zetaRange';
import { LevelRoads } from '../src/render/levelRoads';
import { factorise } from '../src/sim/primes';
import { CROWD_GAP, climbAt, createState, hyperspaceSoon, inHyperspace, roadAt, step, type SimState } from '../src/sim/sim';
import { tuning as base, type Tuning } from '../src/sim/tuning';

afterEach(() => { for (const c of CHOICES) c.set(0, structuredClone(base)); chosen.clear(); });
const tuned = (over: Partial<Tuning>): Tuning => ({ ...structuredClone(base), noHits: true, ...over });
const ride = (seed: number, t: Tuning, seconds: number, each: (s: SimState) => void, level?: number) => {
  const s = createState(seed, t);
  if (level !== undefined) { hyperspaceSoon(s, t, 400, 3); for (const r of s.road) r.level = level; }
  const hold = factorise(t.startScore);
  let h = seed * 7919 + 13;
  const rnd = () => { h = (Math.imul(h ^ (h >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return h / 2 ** 32; };
  for (let i = 0; i < seconds * 60 && s.alive; i++) {
    step(s, level === undefined && rnd() < 0.02 ? [{ type: 'lane', dir: rnd() < 0.5 ? -1 : 1 }] : [], t);
    // (the number put back once a split has taken some)
    if (level === undefined && s.score !== t.startScore && s.roadRight - s.roadLeft + 1 >= hold.length && !(s.fork && s.fork.d - s.dist < 60)) {
      s.score = t.startScore;
      s.factors = structuredClone(hold);
      s.facing = 1;
      s.lead = Math.max(s.roadLeft, Math.min(s.roadRight - hold.length + 1, s.lead));
    }
    if (inHyperspace(s, s.dist)) each(s);
  }
};
const EIGHT = PLACES[0].score;

describe('the choices', () => {
  it('are read, copied and put back; the first of each is the game as it is', () => {
    const t = structuredClone(base);
    readChoices('742:1,743:1', t);
    expect(choiceLine()).toBe('742 1, 743 1');
    expect(t.crowdObstacles).toBe(true);
    expect(LEVELS.roll).toBe(1);
    readChoices('742 0, 743 0, 746 9, 999 1', t);
    expect(choiceLine()).toBe('742 0, 743 0');
    for (const c of CHOICES) choose(c.id, 0, t);
    expect(t).toEqual(base);
    expect(LEVELS.roll).toBe(0);
    for (const k of ruleKeys) expect(base[k as keyof Tuning]).toEqual(k === 'splitSeconds' ? [10, 18] : false);
  });
});

describe('742: obstacles for six bikes or more', () => {
  it('changes nothing for fewer', () => {
    for (const score of [1000000000039, 2 * 3 * 5 * 7 * 5000000029]) {
      const both = [false, true].map((crowdObstacles) => { const seen: number[] = []; ride(5, tuned({ startScore: score, crowdObstacles }), 60, (s) => { for (const o of s.obstacles) if (!seen.includes(o.id)) seen.push(o.id, o.lane, o.d); }); return seen; });
      expect(both[1]).toEqual(both[0]);
    }
  });

  it('stands some that cost at most one, and never two such close together', { timeout: 60000 }, () => {
    const met = [0, 0];
    let cost = 0;
    [false, true].forEach((crowdObstacles, k) => {
      for (let seed = 1; seed <= 30; seed++) {
        const seen = new Set<number>();
        let last: number | undefined;
        ride(seed, tuned({ startScore: EIGHT, crowdObstacles }), 90, (s) => {
          for (const pl of s.plantings ?? []) if (pl.poles && !seen.has(pl.id)) {
            seen.add(pl.id);
            met[k]++;
            if (s.crowdD !== pl.d || s.fork && pl.d > s.fork.d) continue;
            const road = roadAt(s, pl.d), lanes = s.obstacles.filter((o) => pl.poles!.includes(o.id)).map((o) => o.lane);
            const room = Math.max(Math.min(...lanes) - road.left, road.right - Math.max(...lanes));
            cost++;
            expect(room).toBeGreaterThanOrEqual(Math.min(s.factors.length, road.right - road.left + 1) - 1);
          }
          if (s.crowdD !== last) { if (last !== undefined) expect(s.crowdD! - last).toBeGreaterThan(CROWD_GAP * s.speed * 0.9); last = s.crowdD; }
        });
      }
    });
    expect(cost).toBeGreaterThan(10);
    expect(met[1]).toBeGreaterThan(met[0] * 1.5);
  });
});

describe('743: the top road\'s roll at speed', () => {
  const FAST = PLACES[1].score;
  /** the fastest the road turns, radians a second, and the furthest it leans */
  const rolled = (n: number, score: number) => {
    choose(743, n, structuredClone(base));
    let turn = 0, lean = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const roads = new LevelRoads();
      let was: number | null = null, road: unknown = null;
      ride(seed, tuned({ startScore: score }), 60, (s) => {
        roads.update(s, s.dist, 1 / 60, true, 3);
        const a = roads.way && roads.on?.level(s.dist) === 2 ? roads.way.at(s.dist, 3) : null;
        if (a !== null && was !== null && road === roads.way) { turn = Math.max(turn, Math.abs(a - was) * 60); lean = Math.max(lean, Math.abs(a)); }
        was = a;
        road = roads.way;
      }, 2);
    }
    return { turn, lean };
  };
  it('slower still turns at about two thirds of the rate, or leans less where it has not the time', { timeout: 60000 }, () => {
    const now = rolled(0, 10000000019), slower = rolled(1, 10000000019), fast = rolled(1, FAST);
    expect(slower.turn).toBeLessThan(now.turn * 0.75);
    expect(slower.lean).toBeGreaterThan(now.lean * 0.9);
    expect(fast.turn).toBeLessThan(now.turn * 0.75);
  });
  it('is laid again at once where the road is, and back again as it was', () => {
    const roads = new LevelRoads();
    let done = false;
    ride(1, tuned({ startScore: FAST }), 60, (s) => {
      roads.update(s, s.dist, 1 / 60, true, 3);
      if (done || !roads.way || Math.abs(roads.way.at(s.dist, 3)) < 0.1) return;
      done = true;
      const look = () => { roads.update(s, s.dist, 0, true, 3); return [0, 100, 300].map((x) => [0, 1, 3].map((i) => roads.way!.at(s.dist + x, i as 0))); };
      const now = look();
      choose(743, 1, structuredClone(base));
      const half = look();
      expect(Math.abs(half[0][2])).toBeLessThan(Math.abs(now[0][2]) * 0.9);
      expect(half.map((x) => x.slice(0, 2))).toEqual(now.map((x) => x.slice(0, 2)));
      choose(743, 0, structuredClone(base));
      expect(look()).toEqual(now);
    }, 2);
    expect(done).toBe(true);
  });
});

describe('a ravine to leap', () => {
  it('is quick to go to: one within 13 seconds, ridden straight on', () => {
    const p = PLACES[3];
    let at = 0;
    ride(p.seed!, tuned({ startScore: p.score, noHits: false }), 14, (s) => { const r = roadAt(s, s.dist).rifts?.find((q) => q.to > s.dist); if (!at && r && s.dist > r.from && s.dist < r.to) at = s.time; }, p.level);
    expect(at).toBeGreaterThan(6);
    expect(at).toBeLessThan(13);
  });
});

describe('750: how often the road splits', () => {
  /** seconds from one split to the next, over rides held at a number */
  const between = (n: number, score: number) => {
    const t = tuned({ startScore: score }), out: number[] = [];
    choose(750, n, t);
    for (let seed = 1; seed <= 4; seed++) {
      let last = 0, was: number | null = null;
      ride(seed, t, 120, (s) => {
        if (s.score !== score) { s.score = score; s.factors = factorise(score); }
        const d = s.fork?.free ? s.fork.d : null;
        if (was !== null && s.dist >= was) { if (last) { out.push(s.time - last); expect(was - lastD).toBeGreaterThanOrEqual(base.splitGapMin - 1); } last = s.time; lastD = was; }
        was = d;
      }, 1);
    }
    return out;
  };
  let lastD = 0;
  it('10 to 18 seconds apart at every speed, 16 to 28, or by distance as it was', { timeout: 60000 }, () => {
    for (const score of [10000000019, 35000000000071, PLACES[1].score]) for (const [n, least, most] of [[0, 10, 18], [1, 16, 28]]) {
      const x = between(n, score);
      expect(x.length).toBeGreaterThan(8);
      expect(Math.min(...x)).toBeGreaterThan(least - 0.3);
      expect(Math.max(...x)).toBeLessThan(most + 0.3);
    }
    const was = between(2, PLACES[1].score);
    expect(Math.min(...was)).toBeLessThan(4);
    expect(Math.max(...was)).toBeLessThan(7.5);
  });
});

describe('746: climbs and dives', () => {
  /** of the climbs and dives ridden, how many have an arch or an obstacle on them; and the nearest two arches come */
  const full = (climbArches: boolean, seeds: number, score: number) => {
    let all = 0, some = 0, near = Infinity;
    for (let seed = 1; seed <= seeds; seed++) {
      const seen = new Set<number>();
      let c: { d: number; end: number } | null = null, has = false, last = -Infinity;
      ride(seed * 17, tuned({ startScore: score, climbArches }), 90, (s) => {
        const k = climbAt(s, s.dist);
        if (k && s.dist < k.end && k.d !== c?.d) { c = k; has = false; }
        for (const q of [...s.ramps.filter((r) => r.arch), ...(s.plantings ?? []).filter((p) => p.poles)]) if (q.away === undefined && !seen.has(q.id) && Math.abs(q.d - s.dist) < 8) {
          seen.add(q.id);
          if (c && q.d < c.end) has = true;
          if ('arch' in q) { near = Math.min(near, q.d - last); last = q.d; }
        }
        if (c && c.end > 0 && s.dist >= c.end) { all++; if (has) some++; c = { d: c.d, end: -1 }; }
      });
    }
    return { share: some / all, all, near };
  };
  it('about two in three have something on them, with never two arches in sight', { timeout: 60000 }, () => {
    const off = full(false, 48, 1000000000039), on = full(true, 48, 1000000000039);
    expect(off.all).toBeGreaterThan(50);
    expect(off.share).toBeLessThan(0.55);
    expect(on.share).toBeGreaterThan(0.62);
    expect(on.near).toBeGreaterThanOrEqual(640);
  });
  it('has a place to see it from: a climb and two dives, ridden straight on, empty as it is now', () => {
    const p = PLACES[2];
    const ups = [false, true].map((climbArches) => {
      const list: string[] = [];
      let last = -1, on = 0;
      ride(p.seed!, tuned({ startScore: p.score, noHits: false, climbArches }), 36, (s) => {
        const c = climbAt(s, s.dist);
        if (c && c.d !== last) { last = c.d; list.push(`${c.from}>${c.to}`); }
        if (c && s.dist < c.end && s.ramps.some((r) => r.arch && r.away === undefined && Math.abs(r.d - s.dist) < 3)) on++;
      }, p.level);
      return { list: list.slice(0, 3), on };
    });
    expect(ups[0].list).toEqual(['1>2', '2>1', '1>0']);
    expect(ups[1].list).toEqual(ups[0].list);
    expect(ups[0].on).toBe(0);
    expect(ups[1].on).toBeGreaterThan(0);
  });
});

describe('the looks', () => {
  const knobs = () => structuredClone({ CHEVRONS, LEVEL_LIGHT, RANGE, ROAD_EDGE, REOPEN, GLASS_COLOUR, STORM });
  it('are all as the game is until chosen, and again when put back', () => {
    const asNow = { CHEVRONS: { calm: 0 }, LEVEL_LIGHT: { night: 0, haze: 0 }, RANGE: { offRed: 0 }, ROAD_EDGE: { violet: false }, REOPEN: { on: false }, GLASS_COLOUR: { live: false }, STORM: { light: 0 } };
    expect(knobs()).toEqual(asNow);
    const t = structuredClone(base);
    for (const c of CHOICES) for (let n = 1; n < c.options.length; n++) {
      const before = JSON.stringify([knobs(), LEVELS, t]);
      choose(c.id, n, t);
      expect(JSON.stringify([knobs(), LEVELS, t])).not.toBe(before);
    }
    for (const c of CHOICES) choose(c.id, 0, t);
    expect(knobs()).toEqual(asNow);
  });
  it('745 changes the one palette, and to a colour well off its trails', () => {
    const was = PALETTES.map(roadEdge);
    ROAD_EDGE.violet = true;
    const now = PALETTES.map(roadEdge);
    ROAD_EDGE.violet = false;
    expect(PALETTES.filter((_, i) => was[i] !== now[i]).map((p) => p.id)).toEqual(['violet']);
  });
  it('744 leaves no mountain near the hazard in any palette, as bright as it was', () => {
    const linear = (hex: string) => [1, 3, 5].map((i) => { const u = parseInt(hex.slice(i, i + 2), 16) / 255; return u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4; }) as RGB;
    let red = 0;
    for (const p of PALETTES) for (const s of RAMP_STOPS.slice(1)) {
      const c = linear(primeHex(p, s.prime!)), l = luminance(c);
      red = Math.max(red, redness(c));
      for (const [aside, most] of [[AMBER, 0.4], [PLUM, 0.16]] as const) { const to = tame(c, l, aside); expect(redness(to)).toBeLessThan(most); expect(luminance(to)).toBeCloseTo(l, 6); }
    }
    expect(red).toBeGreaterThan(0.6);
  });
  it('the places name palettes and nights there are', () => {
    for (const p of PLACES) { if (p.palette) expect(paletteById(p.palette)).toBeDefined(); if (p.night) expect(nightRow(p.night).id).toBe(p.night); }
  });
});
