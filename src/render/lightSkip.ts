/**
 * Lit pixels skip the point lights that cannot reach them (question 701, phone speed). three.js lights every pixel of
 * every lit material by every point light in the scene (seven in the city: the street lights, the obstacles' lights and
 * the beacons', most of them out of reach of most of the screen or at no intensity), working out the whole of the
 * physical light model for each even where the light's colour has come to nothing: beyond its reach its fall-off is
 * exactly 0, and so is a light at no intensity. Its own `directLight.visible` says so; here the light model runs only
 * where it is set. What a skipped light would have added is exactly 0 (its colour is zero, and the model's terms are
 * products of it), so the picture is the same; the work saved is per pixel, on the graphics card.
 *
 * Done once, to three.js's shared shader text, before any program is compiled: every lit program gets it, none is added.
 * `?lightskip=0` leaves three.js's text as it was, for comparison.
 */
import * as THREE from 'three';
import { switches } from '../urlParams';

const CALL = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';

/** The point lights' loop of three.js's `lights_fragment_begin`, with its light model behind `directLight.visible`. */
export function skipDarkPointLights(chunk: string): string {
  const start = chunk.indexOf('#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )');
  const end = start < 0 ? -1 : chunk.indexOf('#endif', chunk.indexOf('#pragma unroll_loop_end', start));
  if (start < 0 || end < 0) return chunk;
  const loop = chunk.slice(start, end);
  const at = loop.lastIndexOf(CALL);
  if (at < 0) return chunk;
  const patched = loop.slice(0, at) + `if ( directLight.visible ) ${CALL}` + loop.slice(at + CALL.length);
  return chunk.slice(0, start) + patched + chunk.slice(end);
}

let done = false;
/** Patch three.js's shared shader text once (before the first program is compiled). */
export function installLightSkip(search = typeof location === 'undefined' ? '' : location.search): void {
  if (done || switches(search).get('lightskip') === '0') return;
  done = true;
  const chunks = THREE.ShaderChunk as unknown as Record<string, string>;
  chunks.lights_fragment_begin = skipDarkPointLights(chunks.lights_fragment_begin);
}
