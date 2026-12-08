import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SkyDome } from '../src/render/sky';

describe("the sky's light", () => {
  it('stays in the scene when the sky fades out (hyperspace), at no intensity, so no shader is compiled again', () => {
    const sky = new SkyDome();
    const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 900);
    expect(sky.light.visible).toBe(true);
    sky.update(1 / 60, 0, camera, 800);
    expect(sky.light.visible).toBe(true);
    expect(sky.light.intensity).toBe(0);
  });
});
