import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BrokenDecks, type DropPlace } from '../src/render/brokenDeck';
import { pipelineKey } from '../src/render/warmKeys';

// (a canvas that draws nothing: the warnings' sign texture is painted on one)
const ctx: object = new Proxy(function () {}, {
  get: (_t, k) => (k === 'measureText' ? () => ({ width: 10 }) : ctx),
  set: () => true,
  apply: () => ctx,
});
(globalThis as { document?: unknown }).document ??= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => ctx }) };

// The shader warm-up's broken deck (question 701): Metal finishes a pipeline for the shape it is first drawn with, so the
// warm-up's samples must have the shapes play builds, not only the stand-in's.
describe("the warm-up's broken deck", () => {
  it("has the pipeline keys of a deck built in play: the edge's, the warnings' and the far side's", () => {
    const decks = new BrokenDecks(3);
    const samples = decks.warmUpSamples();
    expect(samples.map((m) => m.name)).toEqual(['broken deck (near edge)', 'broken deck (glow)', 'broken deck (far side)']);
    const place: DropPlace = {
      forkD: 5321, plan: { edge: 5480, length: 60, morph: 1 }, left: 1, right: 3, x: 2, y: 6, z: -80,
      far: { x: 0, y: 6, z: -140, width: 12, below: { left: -4, right: 5 } },
    };
    decks.update(place, 1 / 60);
    const live = decks.group.children as THREE.Mesh[];
    expect(live.every((m) => m.visible && m.geometry.getAttribute('position'))).toBe(true);
    const keys = new Set(live.map((m) => pipelineKey(m)));
    for (const s of samples) expect(keys.has(pipelineKey(s))).toBe(true);
    // (the stand-in the warm-up also draws does not stand for the warnings: it lacks their glow attribute)
    const stub = new THREE.BufferGeometry();
    for (const [n, k] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]] as const) stub.setAttribute(n, new THREE.Float32BufferAttribute(new Array(9 / 3 * k).fill(0), k));
    expect(pipelineKey(new THREE.Mesh(stub, samples[1].material))).not.toBe(pipelineKey(samples[1]));
  });
  it('leaves the scene\'s decks as they were', () => {
    const decks = new BrokenDecks(3);
    decks.warmUpSamples();
    for (const m of decks.group.children as THREE.Mesh[]) expect(m.geometry.getAttribute('position')).toBeUndefined();
  });
});
