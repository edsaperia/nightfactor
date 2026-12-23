/**
 * The night's light on the land and rock of hyperspace's levels, and the air far off (Ed's choice 741). Each night's own thing in the
 * sky lights the clouds (cloudLight.ts); this is the same light come down to what stands under them: over all of it from what
 * fills the sky, an aurora or a sunset, and as a sheen towards what stands in it, a moon. Far off, land goes over to the palette's haze,
 * at one brightness in every palette, so that near is told from far and the road stands out from the land.
 *
 * One set of uniforms, read by the ground (levelGround.ts) and the rock (caves.ts) alike. Nought everywhere as the game is now.
 */
import * as THREE from 'three';
import { nightNow, skyUniforms } from './cloudLight';
import { live } from './colors';
import { tame, type RGB } from './offRed';

/** how strong each is, 1 as Ed was offered it: the night's light, and the haze far off */
export const LEVEL_LIGHT = { night: 0, haze: 0 };
/** the haze's brightness, luminance: a little over the land's own, well under the road's edges */
const HAZE_TONE = 0.03;
/** the night's light over all the land, and its sheen, at 1; and how much of the first a body in the sky gives where one that fills it gives 1 */
const OVER = 0.08, SHEEN = 0.25, BODY = 0.375;

/** `uAir` the haze and `uAirK` how much; `uNight` the night's light, `uNightDir` which way it is, and `uNightK` how much of it over all and as a sheen, and whether it fills the sky */
export const levelLight = {
  uAir: { value: new THREE.Color() }, uAirK: { value: 0 },
  uNight: { value: new THREE.Color() }, uNightDir: { value: new THREE.Vector3(0, 0.3, -1) }, uNightK: { value: new THREE.Vector3() },
};
const UP = new THREE.Vector3(0, 1, 0);

/** Each frame, once the night is set (levelSky.ts): `heading` which way the camera heads in the world, `amount` how much of the sky is hyperspace's. */
export function updateLevelLight(heading: number, amount: number): void {
  const u = levelLight, s = skyUniforms, n = nightNow, up = n.up * n.fade * amount * LEVEL_LIGHT.night;
  u.uAirK.value = LEVEL_LIGHT.haze;
  if (LEVEL_LIGHT.haze) { const h = live.haze.color; u.uAir.value.setRGB(...tame([h.r, h.g, h.b] as RGB, HAZE_TONE)); }
  const fills = n.size === 0, body = !fills || n.id === 'sunset';
  u.uNightK.value.set(up * OVER * (fills ? 1 : BODY), body ? up * SHEEN * (n.id === 'primes' ? 0.5 : 1) : 0, fills ? 1 : 0);
  if (!up) return;
  const c = u.uNight.value;
  if (n.id === 'aurora') c.copy(s.uAurora.value);
  else if (n.id === 'sunset') c.copy(s.uC2.value).multiplyScalar(1.3);
  else if (fills) c.copy(s.uC1.value).multiplyScalar(1.2);
  else c.copy(s.uC2.value).lerp(s.uC3.value, 0.5);
  u.uNightDir.value.copy(s.uLamp.value).applyAxisAngle(UP, heading);
}
