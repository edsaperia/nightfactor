/**
 * Hyperspace's encounters (rules 31; Ed, 2026-12-15, questions 670 to 674; src/sim/encounters.ts): the sequence (never
 * the same twice running, breathers at random, the mix shifting from the mountains to the starfield), the rift's
 * span rule ("glow red if you don't have a formation that spans them"), and a seeded run laid the same every time.
 */
import { describe, expect, it } from 'vitest';
import { encounterWeight, pickEncounter, riftTakes, type EncounterKind, type EncounterState } from '../src/sim/encounters';
import { makeRng } from '../src/sim/rng';
import { createState, step, STEP, type SimEvent, type SimState } from '../src/sim/sim';
import { tuning as base, type Tuning } from '../src/sim/tuning';

const t: Tuning = { ...base, hyperspacePuzzle: true, hyperspaceArches: true, hyperspaceSpeed: true, encounters: true, startScore: 2 ** 35, archTrees: false, noHits: true };

describe('the sequence', () => {
  it('never repeats an encounter, and breathers come at random (not always after a gauntlet or a rift)', () => {
    const afterHard = [0, 0];
    for (const way of [0, 0.5, 1]) {
      const e: EncounterState = { last: null, gauntletLeft: 0, rng: makeRng(12345) };
      let prev: EncounterKind | null = null;
      for (let i = 0; i < 2000; i++) {
        const k = pickEncounter(e, way);
        if (prev) expect(k).not.toBe(prev);
        if (prev === 'gauntlet' || prev === 'rift') afterHard[k === 'breather' ? 0 : 1]++;
        e.last = k;
        prev = k;
      }
    }
    // (after a hard one, a breather sometimes and something else mostly)
    expect(afterHard[0]).toBeGreaterThan(0);
    expect(afterHard[1]).toBeGreaterThan(afterHard[0]);
  });
  it('shifts the mix as the number climbs: straights with arches in the mountains, arches at splits in the starfield', () => {
    expect(encounterWeight('straight', 0)).toBeGreaterThan(encounterWeight('split', 0));
    expect(encounterWeight('split', 1)).toBeGreaterThan(encounterWeight('straight', 1));
    // (gauntlets common in both: Ed, "Gauntlets should be common in both"; breathers also drawn at random, q674)
    expect(encounterWeight('gauntlet', 0)).toBe(encounterWeight('gauntlet', 1));
    expect(encounterWeight('breather', 0)).toBeGreaterThan(0);
    const count = (way: number) => {
      const e: EncounterState = { last: null, gauntletLeft: 0, rng: makeRng(7) };
      const n: Record<string, number> = {};
      for (let i = 0; i < 4000; i++) {
        const k = pickEncounter(e, way);
        n[k] = (n[k] ?? 0) + 1;
        e.last = k;
      }
      return n;
    };
    const m = count(0), s = count(1);
    expect(m.straight).toBeGreaterThan(2 * m.split);
    expect(s.split).toBeGreaterThan(2 * s.straight);
  });
  it('rides one encounter on repeat with ?enc=', () => {
    const e: EncounterState = { last: 'rift', gauntletLeft: 0, rng: makeRng(1) };
    for (let i = 0; i < 20; i++) expect(pickEncounter(e, 0.3, 'rift')).toBe('rift');
  });
});

describe('a rift (Ed: "glow red if you don\'t have a formation that spans them")', () => {
  const one = { left: 4, right: 4 };
  const two = { left: 4, right: 5 };
  it('takes the bikes in its lanes', () => {
    expect(riftTakes([4], one)).toEqual([0]);
    expect(riftTakes([3, 4], one)).toEqual([1]);
    expect(riftTakes([4, 5, 6], two)).toEqual([0, 1]);
    expect(riftTakes([5, 6, 7], one)).toEqual([]);
  });
  it('takes none when the formation spans it: a bike in the lane on either side', () => {
    expect(riftTakes([3, 4, 5], one)).toEqual([]);
    expect(riftTakes([3, 4, 5, 6], two)).toEqual([]);
    // (a bike on one side only does not span it)
    expect(riftTakes([3, 4], two)).toEqual([1]);
    expect(riftTakes([5, 6], two)).toEqual([0]);
  });
  it('takes every bike in its lanes, so a formation wholly over it would be a wipeout', () => {
    expect(riftTakes([4, 5], two)).toEqual([0, 1]);
  });
});

/** Ride the strip from 2^35; what was laid and what happened. */
function ride(seed: number, seconds: number, tt: Tuning = t) {
  const s = createState(seed, tt);
  const kinds: string[] = [];
  let fork: SimState['fork'] = null;
  const rifts = new Map<number, string>();
  const lone: number[] = [];
  const falls: SimEvent[] = [];
  for (let i = 0; i < seconds / STEP; i++) {
    if (s.fork && s.fork !== fork) {
      fork = s.fork;
      if (fork.enc) kinds.push(fork.enc);
    }
    for (const r of s.rifts ?? []) rifts.set(r.id, `${Math.round(r.d0)}:${r.left}-${r.right}`);
    for (const r of s.ramps) if (r.arch && !lone.includes(r.id) && !(s.fork && Math.abs(s.fork.d - t.archBefore - r.d) < 1)) lone.push(r.id);
    const ev = step(s, [], tt);
    for (const e of ev) if (e.type === 'forcedOff' && e.rift) falls.push(e);
  }
  return { s, kinds, rifts: [...rifts.values()], lone, falls };
}

describe('a seeded run', () => {
  it('lays the same encounters, rifts and arches every time', () => {
    const a = ride(5, 120), b = ride(5, 120);
    expect(a.kinds.length).toBeGreaterThan(4);
    expect(b.kinds).toEqual(a.kinds);
    expect(b.rifts).toEqual(a.rifts);
    expect(b.s.score).toBe(a.s.score);
  });
  it('rides only the encounter asked for with ?enc=', () => {
    const r = ride(3, 90, { ...t, encOnly: 'rift' });
    expect(r.kinds.length).toBeGreaterThan(2);
    expect(new Set(r.kinds)).toEqual(new Set(['rift']));
    expect(r.rifts.length).toBeGreaterThan(0);
  });
  it('lays rifts the formation must answer, and divides out the bikes that fall in', () => {
    // (held still: a formation that never moves meets a mountains rift in its own lanes; harm on, unlike the autopilot)
    const r = ride(3, 120, { ...t, encOnly: 'rift', startScore: 2 ** 33 * 3 * 5, noHits: false });
    expect(r.rifts.length).toBeGreaterThan(0);
    // (three bikes in a row: a rift in their lanes takes those over it, or every one of them, a wipeout)
    expect(r.falls.length > 0 || !r.s.alive || r.s.score !== 2 ** 33 * 3 * 5).toBe(true);
    for (const e of r.falls) expect(e.type === 'forcedOff' && e.fork).toBe(true);
    // (on the autopilot, nothing harms the bikes: no falls)
    expect(ride(3, 120, { ...t, encOnly: 'rift', startScore: 2 ** 33 * 3 * 5 }).falls).toEqual([]);
  });
  it('keeps a lone arch of 4 to 7 lanes clear of any split on a straight', () => {
    const r = ride(3, 120, { ...t, encOnly: 'straight' });
    expect(r.kinds.every((k) => k === 'straight')).toBe(true);
    expect(r.lone.length).toBeGreaterThan(0);
    for (const a of r.s.ramps.filter((x) => x.arch)) expect(a.span ?? 0).toBeGreaterThanOrEqual(4);
  });
  it('plants the snake of trees only along a straight with an arch (Ed: "Sine wave trees now only happen during straights-with-an-arch")', () => {
    const tt = { ...t, archTrees: true };
    let total = 0;
    for (const seed of [2, 5, 9]) {
      const s = createState(seed, tt);
      const spans = new Map<string, { kind: string; d0: number; d1: number }>();
      const planted = new Map<number, number>();
      for (let i = 0; i < 240 / STEP; i++) {
        step(s, [], tt);
        for (const e of s.encSpans ?? []) spans.set(`${e.kind}:${e.d0}`, e);
        for (const pl of s.plantings ?? []) planted.set(pl.id, pl.d);
      }
      total += planted.size;
      const straights = [...spans.values()].filter((e) => e.kind === 'straight');
      for (const d of planted.values()) expect(straights.some((e) => d >= e.d0 && d < e.d1)).toBe(true);
    }
    expect(total).toBeGreaterThan(10);
  });
  it('marks each gauntlet and rift stretch for its scenery (the forest, the canyon)', () => {
    for (const kind of ['gauntlet', 'rift'] as const) {
      const s = createState(3, { ...t, encOnly: kind });
      const seen = new Set<string>();
      for (let i = 0; i < 60 / STEP; i++) {
        step(s, [], { ...t, encOnly: kind });
        for (const e of s.encSpans ?? []) seen.add(e.kind);
      }
      expect([...seen]).toEqual([kind]);
    }
  });
  it('gives breathers their setpieces: a geode in either phase, the aurora in the mountains, a roll in the starfield', () => {
    const kinds = (score: number, only: Tuning['breathOnly'] = '') => {
      const tt = { ...t, encOnly: 'breather' as const, breathOnly: only, startScore: score };
      const s = createState(4, tt);
      const seen = new Set<string>();
      for (let i = 0; i < 120 / STEP; i++) {
        step(s, [], tt);
        for (const b of s.breathers ?? []) seen.add(b.setpiece);
      }
      return seen;
    };
    expect(kinds(2 ** 35)).toEqual(new Set(['aurora', 'geode']));
    expect(kinds(2 ** 35, 'geode')).toEqual(new Set(['geode']));
    expect(kinds(2 ** 35, 'roll')).toEqual(new Set(['aurora', 'geode']));
  });
  it('keeps the loop of rules 30 when encounters are off', () => {
    const r = ride(5, 90, { ...t, encounters: false });
    expect(r.kinds).toEqual([]);
    expect(r.rifts).toEqual([]);
  });
});
