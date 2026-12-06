/** The sky's light on the rest of the scene (src/render/sky.ts sets it). */
import * as THREE from 'three';

/**
 * Light from the horizon, shared with the zeta range, the city and the road. Every value is zero
 * while the sky is off, so their shaders skip it and draw exactly as before.
 */
export const skyLight = {
  /** rim light on the spires and tower tops: colour, and strength in w */
  uSkyRim: { value: new THREE.Vector4(0, 0, 0, 0) },
  /** the streak down the wet road: colour, and strength in w */
  uSkyStreak: { value: new THREE.Vector4(0, 0, 0, 0) },
  /** where the light is: a unit vector in the world */
  uSkyLightDir: { value: new THREE.Vector3(0, 0.05, -1).normalize() },
  /** the light's direction in view space, for the road's streak (set just before drawing) */
  uSkyLightView: { value: new THREE.Vector3(0, 0, -1) },
  /** how dark the spires stand against the sun (silhouettes) */
  uSkyShade: { value: 0 },
  /** a lightning flash: 0 to 1 */
  uSkyFlash: { value: 0 },
};
