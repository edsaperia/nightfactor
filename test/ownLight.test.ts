import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { placeOwnLight } from '../src/render/obstacles';
import type { Model } from '../src/render/obstacleModels';

// Ed, 2026-12-13: "I have seen very bright shins on mechs". An obstacle's own light hung 2.6 m up, 1.5 m on from its
// middle: over a car, but inside a mech's height, a hand's width from its shins. `placeOwnLight` keeps it there on low
// things and hangs it clear of a tall model's near end.
const modelOf = (size: [number, number, number], at: [number, number, number] = [0, size[1] / 2, 0]): Model => {
  const geo = new THREE.BoxGeometry(...size).translate(...at);
  return { geos: { paint: geo }, top: size[1] } as unknown as Model;
};

describe('an obstacle\'s own light', () => {
  it('hangs over a low thing as it always did', () => {
    const light = new THREE.PointLight();
    const group = new THREE.Group();
    group.position.set(3, 0, -40);
    placeOwnLight(light, group, modelOf([1.8, 1.4, 4.4]));
    expect(light.position.toArray()).toEqual([3, 2.6, -38.5]);
  });

  it('hangs clear of a tall model, over its middle across', () => {
    const light = new THREE.PointLight();
    const group = new THREE.Group();
    group.position.set(6, 0, -40);
    group.scale.set(1.25, 1.25, 1.25);
    // a two-lane walker: built from its left column, 8 units tall, reaching 2.5 units toward you
    const model = modelOf([6, 8, 4], [1.5, 4, 0.5]);
    placeOwnLight(light, group, model);
    expect(light.position.x).toBeCloseTo(6 + 1.5 * 1.25);
    expect(light.position.y).toBeCloseTo(2.6);
    expect(light.position.z).toBeCloseTo(-40 + 2.5 * 1.25 + 4);
    // nothing of it is nearer the light than 4 m
    expect(light.position.z - (-40 + 2.5 * 1.25)).toBeGreaterThanOrEqual(4);
  });
});
