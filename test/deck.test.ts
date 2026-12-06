import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DECK, structureGeometry } from '../src/render/deck';

/** The pieces of the decks' structure, read back from the merged geometry by their tags. */
function pieces() {
  const g = structureGeometry(370, -155, 110);
  const pos = g.getAttribute('position');
  const tag = g.getAttribute('aDeck');
  const v = [] as { x: number; y: number; z: number; across: number; ground: boolean; slot: number; kind: number }[];
  for (let i = 0; i < pos.count; i++) {
    v.push({ x: pos.getX(i), y: pos.getY(i), z: pos.getZ(i), across: tag.getX(i), ground: tag.getY(i) > 0.5, slot: tag.getZ(i), kind: tag.getW(i) });
  }
  return { g, v };
}

describe('the flyovers’ decks', () => {
  it('have cross-beams and piers from behind the bikes to beyond the road drawn ahead', () => {
    // The slots start a whole number of pier spans behind (so a pier always falls on the same places) and,
    // slid back by at most one span, still reach past the 340 m of road drawn ahead.
    const span = DECK.slot * DECK.pierEvery;
    expect(DECK.behind % span).toBe(0);
    expect(DECK.slots * DECK.slot - DECK.behind - span).toBeGreaterThan(340);
    const { v } = pieces();
    const slots = new Set(v.filter((p) => p.slot >= 0).map((p) => p.slot));
    expect(slots.size).toBe(DECK.slots);
    // A pier in every `pierEvery`th slot, and only there.
    const pierSlots = new Set(v.filter((p) => p.kind === 2).map((p) => p.slot));
    expect([...pierSlots].every((s) => s % DECK.pierEvery === 0)).toBe(true);
    expect(pierSlots.size).toBe(Math.ceil(DECK.slots / DECK.pierEvery));
  });

  it('stand their piers on the ground and hang everything else from the deck', () => {
    const { v } = pieces();
    // Only a column's foot is held to the ground, half a metre into it; its top is under the cap beam.
    const grounded = v.filter((p) => p.ground);
    expect(grounded.length).toBeGreaterThan(0);
    expect(grounded.every((p) => p.kind === 2 && Math.abs(p.y + 0.5) < 1e-6)).toBe(true);
    const columns = v.filter((p) => p.kind === 2 && (DECK.columnAt as readonly number[]).includes(p.across));
    expect(columns.filter((p) => !p.ground).every((p) => p.y < -1 - DECK.girders)).toBe(true);
    // Everything held to the deck hangs below the road (the fascia's lip a hair above it, under the barrier).
    expect(v.filter((p) => !p.ground).every((p) => p.y <= 0.03 + 1e-6)).toBe(true);
  });

  it('light only the fascias’ outer faces, and lay the long pieces along the whole road', () => {
    const { v } = pieces();
    const lit = v.filter((p) => p.kind === 1);
    expect(lit.length).toBeGreaterThan(0);
    // The left fascia's light faces left, the right's right, each at the very edge of the road.
    const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
    expect(lit.every((p) => (p.across === 0 ? near(p.x, -DECK.fasciaOut) : p.across === 1 && near(p.x, DECK.fasciaOut)))).toBe(true);
    const long = v.filter((p) => p.slot < 0);
    const zs = long.map((p) => p.z);
    expect(Math.min(...zs)).toBeCloseTo(-155 - 185);
    expect(Math.max(...zs)).toBeCloseTo(-155 + 185);
  });

  it('cut long pieces finely, so the bend never lifts a deck through the road', () => {
    const { v } = pieces();
    const zs = [...new Set(v.filter((p) => p.slot < 0).map((p) => Math.round(p.z * 1000) / 1000))].sort((a, b) => a - b);
    let widest = 0;
    for (let i = 1; i < zs.length; i++) widest = Math.max(widest, zs[i] - zs[i - 1]);
    expect(widest).toBeLessThan(3.5);
  });

  it('is plain data a WebGL buffer can take', () => {
    const { g } = pieces();
    expect(g.getAttribute('position')).toBeInstanceOf(THREE.BufferAttribute);
    expect(g.getAttribute('aDeck').itemSize).toBe(4);
    expect(g.getAttribute('uv')).toBeUndefined();
  });
});
