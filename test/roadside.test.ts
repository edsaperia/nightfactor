/**
 * Mechs beside the road (Ed, 2026-12-10, question 571; src/render/roadside.ts): scenery, drawing only. Each place's
 * scene comes from the place alone; scenes are of one faction; a drill and a missile battery are one model repeated
 * (so they move in step), the battery the missile mech's own parts (its launchers); and every mech's parts below 2.5 m
 * drawn stay inside the footprint the roadside places it by, turned as it stands, so none reaches over the road at ride
 * height.
 */
import { describe, expect, it } from 'vitest';
import { footprint, reachOf, riverScene, ROADSIDE, roadsideScene, yawOf, type Facing } from '../src/render/roadside';
import { ROADSIDE_MECH, variantModel } from '../src/render/obstacleCatalogue';
import { FACTION_COUNT, MECH_CLEAR } from '../src/render/mechs';

describe('mechs beside the road', () => {
  it('a river crossing has the same set piece every time: often none or one mech on the move, sometimes a big one', () => {
    const kinds = new Map<string, number>();
    for (let i = 0; i < 2000; i++) {
      const start = 2000 + i * 6513.7;
      const end = start + 300;
      const a = riverScene(start, end);
      expect(riverScene(start, end)).toEqual(a);
      kinds.set(a.kind, (kinds.get(a.kind) ?? 0) + 1);
      if (a.kind === 'none') expect(a.members).toEqual([]);
      if (a.kind === 'lone') expect(a.members.length).toBe(1);
      for (const m of a.members) {
        // Clear of the bridge, in the open; a wader in the water and walking within it, the rest on a quay standing.
        expect(m.out).toBeGreaterThanOrEqual(ROADSIDE.river.clear);
        expect(m.lo).toBeLessThanOrEqual(m.hi);
        expect(m.d).toBeGreaterThanOrEqual(m.lo);
        expect(m.d).toBeLessThanOrEqual(m.hi);
        if (m.wading) {
          expect(m.lo).toBeGreaterThan(start);
          expect(m.hi).toBeLessThan(end);
          // Waders walk, but for a field of them, standing.
          if (a.kind === 'field') expect(m.walk).toBe(0);
          else expect(m.walk).not.toBe(0);
        } else {
          expect(m.walk).toBe(0);
          expect(m.d < start || m.d > end).toBe(true);
        }
      }
      // One faction a column or a battery; a standoff two, one on each quay.
      const factions = new Set(a.members.map((m) => Math.floor(m.build / 6) % FACTION_COUNT));
      if (a.kind === 'standoff') expect(factions.size).toBe(2);
      else if (a.members.length) expect(factions.size).toBe(1);
      // A field is one mech repeated: one model, so they stand and move exactly alike; never more than the pool holds.
      if (a.kind === 'field') {
        expect(new Set(a.members.map((m) => `${m.build}:${m.variation}`)).size).toBe(1);
        expect(a.members.length).toBeGreaterThan(8);
        expect(a.members.length).toBeLessThanOrEqual(ROADSIDE.pool);
      }
    }
    for (const k of ['none', 'lone', 'ford', 'crossing', 'battery', 'standoff', 'field']) expect(kinds.get(k), k).toBeGreaterThan(80);
    // About a quarter have nothing, a quarter one mech alone.
    expect(kinds.get('none')! / 2000).toBeGreaterThan(0.2);
    expect(kinds.get('none')! / 2000).toBeLessThan(0.3);
  });

  it('a place has the same scene every time, and about the share asked of places have one', () => {
    let n = 0;
    for (let item = 0; item < 2000; item++) {
      const a = roadsideScene(item, 0.4);
      expect(roadsideScene(item, 0.4)).toEqual(a);
      if (a) n++;
    }
    expect(n / 2000).toBeGreaterThan(0.35);
    expect(n / 2000).toBeLessThan(0.45);
    for (let item = 0; item < 200; item++) expect(roadsideScene(item, 0)).toBeNull();
  });

  it('scenes are of one faction (a pair, two fighting); drills and batteries repeat one model; batteries are missile mechs with their own parts', () => {
    const kinds = new Set<string>();
    let sentinels = 0;
    for (let item = 0; item < 3000; item++) {
      const s = roadsideScene(item, 1)!;
      kinds.add(s.kind);
      if (s.kind === 'sentinel') sentinels++;
      const factions = new Set(s.members.map((m) => Math.floor(m.build / 6) % FACTION_COUNT));
      // (a pair is two factions fighting: test/roadsideFights.test.ts)
      expect(factions.size, `${s.kind} at ${item}`).toBe(s.kind === 'pair' ? 2 : 1);
      expect(s.d).toBeGreaterThanOrEqual(item * ROADSIDE.spacing);
      expect(s.d).toBeLessThan((item + 0.5) * ROADSIDE.spacing);
      if (s.kind === 'drill' || s.kind === 'battery') {
        expect(new Set(s.members.map((m) => `${m.build}:${m.variation}`)).size).toBe(1);
        expect(s.members.length).toBeGreaterThanOrEqual(2);
      }
      if (s.kind === 'tanks') {
        expect(s.members.length).toBeGreaterThanOrEqual(2);
        for (const m of s.members) {
          expect(['heavy-tank', 'land-fortress']).toContain(m.tank);
          // (sound, facing away or toward: never the burning or abandoned builds)
          expect([0, 1]).toContain(m.build);
        }
      } else for (const m of s.members) expect(m.tank).toBeUndefined();
      if (s.kind === 'battery') for (const m of s.members) {
        expect(m.build % 6).toBe(5);
        expect(Math.floor(m.build / (6 * FACTION_COUNT))).toBe(7);
      }
    }
    // (and tanks parked beside the road: Ed, 2026-12-13, question 630)
    expect([...kinds].sort()).toEqual(['battery', 'drill', 'lineup', 'pair', 'sentinel', 'tanks']);
    // Each scene an event: a lone sentinel the rarest (question 577).
    expect(sentinels / 3000).toBeLessThan(0.15);
  });

  it('every part of a mech below the clearance stays inside the footprint it is placed by, however it is turned', () => {
    for (let b = 0; b < ROADSIDE_MECH.builds; b += 7) {
      const m = variantModel(ROADSIDE_MECH, b, 'titan', b);
      const f = footprint(m);
      for (const facing of ['road', 'up', 'down'] as Facing[]) for (const side of [-1, 1] as const) {
        const yaw = yawOf(facing, side);
        const r = reachOf(f, yaw);
        const c = Math.cos(yaw);
        const n = Math.sin(yaw);
        for (const g of Object.values(m.geos)) {
          if (!g) continue;
          const p = g.attributes.position;
          for (let i = 0; i < p.count; i++) {
            if (p.getY(i) >= MECH_CLEAR) continue;
            // Turned about the upright: its x across the road.
            const x = p.getX(i) * c + p.getZ(i) * n;
            expect(Math.abs(x), `build ${b} facing ${facing} on ${side}`).toBeLessThanOrEqual(r.across + 1e-6);
          }
        }
      }
      // Facing up or down the road it is narrow: its stride along the road, not across it.
      expect(reachOf(f, yawOf('up', 1)).across).toBeLessThan(reachOf(f, Math.PI / 2).across);
    }
  }, 120_000); // (about 15 s here; the 17 factions of #389 built more mechs, and the CI machine took over 30 s)
});
