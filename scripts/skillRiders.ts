/**
 * Three riders, a beginner, an average one and an expert, on hyperspace's levels, no pictures and no steering for arches: how often each is hit, how often
 * a split, an arch and an obstacle come, and how long a thing is near (Ed, 2026-12-29, on balance). By how late they notice a thing, how far ahead they
 * plan, how quickly they change lanes and how often they choose badly. Seconds, not minutes, and it costs no more than that.
 *
 *   cp scripts/skillRiders.ts test/zz.test.ts && VARIANTS='{"now":{},"slower":{"hyperspaceSpeedFinal":190}}' MIN=4 OUT=out.txt npx vitest run test/zz.test.ts; rm test/zz.test.ts
 */
import { it } from 'vitest'; // @ts-ignore
import { writeFileSync } from 'node:fs';
import { createState, step, type SimState } from '../src/sim/sim';
import { tuning as base } from '../src/sim/tuning';
import { nextPrime } from '../src/sim/primes';
// three riders: how long they take to notice a thing (s), how far ahead they plan (s), seconds between lane changes, share of choices made badly
const RIDERS = { beginner: [0.8, 1.6, 0.45, 0.15], average: [0.5, 2.3, 0.3, 0.06], expert: [0.3, 3.3, 0.2, 0.015] } as const;
const NUMS = { start: 1.2e10, middle: 1e13, top: 6e15 } as const; const SMALL = { 1: 1, 4: 30, 6: 2310 } as const;
const VARIANTS: Record<string, any> = JSON.parse(process.env.VARIANTS ?? '{"now":{}}'); const MIN = Number(process.env.MIN ?? 6);
it('riders', () => { const out: string[] = [];
 for (const [vn, over] of Object.entries(VARIANTS)) for (const [nn, big] of Object.entries(NUMS)) { const cells: string[] = []; let v = 0, vn_ = 0; const seen = { split: 0, arch: 0, obs: 0, near: 0 }; let secs = 0;
  for (const [who, [react, plan, every, bad]] of Object.entries(RIDERS)) for (const k of [1, 4, 6] as const) { let hits = 0, mine = 0;
   for (let seed = 1; seed <= 4; seed++) { const small = SMALL[k], score = small * nextPrime(Math.floor(big / small)); const t = { ...base, hyperLevels: true, startScore: score, ...over };
    const s: SimState = createState(seed, t), f0 = s.factors.map((x) => ({ ...x })); let r = seed * 7919 + k, next = 0, had = 0; const rnd = () => (r = (r * 1103515245 + 12345) % 2147483648) / 2147483648; const noticed = new Map<number, number>(), counted = new Set<string>(); let goal = s.lead;
    for (let i = 0; i < MIN * 3600; i++) { const now = i / 60, inp: any[] = [], hyper = s.hyperspace.some((x) => s.dist > x.from + 200 && s.dist < x.to);
     const sees = s.obstacles.filter((o: any) => o.d > s.dist - 2 && o.d < s.dist + 640 && (o.level === Infinity || o.level > Math.min(...s.factors.map((f: any) => f.p))) && !o.done && !o.hit);
     for (const o of sees) if (!noticed.has(o.id)) noticed.set(o.id, now);
     if (now >= next && s.alive) { next = now + every; const known = sees.filter((o) => now - noticed.get(o.id)! >= react && o.d - s.dist < plan * s.speed);
      const span = (l: number) => (s.facing > 0 ? [l, l + s.factors.length - 1] : [l - s.factors.length + 1, l]); let best = s.lead, val = -1e9;
      for (let l = s.lead - 3; l <= s.lead + 3; l++) { const [a, b] = span(l); if (a < s.roadLeft || b > s.roadRight) continue; const m = known.filter((o) => o.lane >= a - 0.4 && o.lane <= b + 0.4).reduce((m, o) => Math.min(m, (o.d - s.dist) / s.speed), 9); const reach = Math.abs(l - s.lead) * every; const g = (m > 8 ? 9 : m) - 0.25 * Math.abs(l - s.lead) - (m < reach + 0.2 ? 3 : 0); if (g > val) { val = g; best = l; } }
      goal = rnd() < bad ? s.lead + (rnd() < 0.5 ? -1 : 1) : best; if (goal !== s.lead) inp.push({ type: 'lane', dir: goal > s.lead ? 1 : -1 }); }
     const ev = step(s, inp, t); if (hyper) { mine++; for (const e of ev) if (e.type === 'hit' && now - had > 0.6) { hits++; had = now; }
      if (who === 'expert' && k === 4) { v += s.speed; vn_++; secs += 1 / 60; for (const o of sees) if (o.d <= s.dist + 5) counted.has('o' + o.id) || (counted.add('o' + o.id), seen.obs++); for (const e of ev) if (e.type === 'fork') seen.split++; for (const q of (s.plantings ?? []) as any[]) if (q.d <= s.dist && !counted.has('p' + q.id)) { counted.add('p' + q.id); if (q.x > s.roadLeft - 9 && q.x < s.roadRight + 9) seen.near++; } for (const q of s.ramps) if (q.arch && q.d <= s.dist && !counted.has('a' + q.id)) { counted.add('a' + q.id); seen.arch++; } } }
     s.score = score; s.factors = f0.map((x) => ({ ...x })); } }
   cells.push((hits / (mine / 3600)).toFixed(1)); }
  const sp = v / vn_; out.push(`${vn} | ${nn} | ${sp.toFixed(0)} m/s | near (last 150 m) ${(150 / sp).toFixed(2)} s | every: split ${(secs / seen.split).toFixed(0)} s, arch ${(secs / seen.arch).toFixed(0)} s, obstacle ${(secs / seen.obs).toFixed(1)} s | by the road (30 m) every ${(secs / seen.near).toFixed(1)} s | hits a minute with 1/4/6 bikes: beginner ${cells.slice(0, 3).join('/')}, average ${cells.slice(3, 6).join('/')}, expert ${cells.slice(6).join('/')}`); }
 writeFileSync(process.env.OUT ?? 'skill.txt', out.join('\n') + '\n'); }, 900000);
