import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { applyBend } from '../src/render/bend';
import { applyHeadlights, BEAM_CLEAR, beamSink, HEADLIGHT_CAP, headlightLook, headlights, Headlights, withoutHeadlights } from '../src/render/headlights';
import { MAX_SCORE } from '../src/sim/primes';

function shaderFor(lib: 'standard' | 'lambert' | 'basic') {
  const s = THREE.ShaderLib[lib];
  return { uniforms: {} as Record<string, unknown>, vertexShader: s.vertexShader, fragmentShader: s.fragmentShader };
}

describe('the headlights', () => {
  it('have room for every lane: no number up to the ceiling has more distinct primes than the cap', () => {
    const primes = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43];
    let product = 1;
    let most = 0;
    for (const p of primes) {
      if (product * p > MAX_SCORE) break;
      product *= p;
      most++;
    }
    expect(most).toBe(HEADLIGHT_CAP);
  });

  it('reach every lit material through the bend, once, and leave unlit ones alone', () => {
    for (const lib of ['standard', 'lambert'] as const) {
      const sh = shaderFor(lib);
      applyBend(sh);
      applyHeadlights(sh);
      expect(sh.fragmentShader.match(/void headlightsAt/g)?.length).toBe(1);
      expect(sh.vertexShader).toContain('vHeadW =');
      expect(sh.uniforms.uHeadPos).toBe(headlights.uHeadPos);
    }
    const basic = shaderFor('basic');
    applyBend(basic);
    expect(basic.fragmentShader).not.toContain('headlightsAt');
    expect(basic.uniforms.uHeadPos).toBeUndefined();
  });

  it('follow each front bike: its place, its roll and its scale, the beam kept level; and are left off the pause screen', () => {
    const lights = new Headlights();
    const root = new THREE.Group();
    const bike = new THREE.Group();
    root.position.set(3, 1.5, 0);
    bike.position.set(0.2, 0, -0.5);
    bike.scale.setScalar(2);
    const lamp = new THREE.Vector3(0, 0.5, -1);
    lights.begin();
    lights.add(root, bike, lamp, new THREE.Color(1, 1, 1), 1, 1);
    root.position.x = -3;
    bike.rotation.z = 0.4;
    lights.add(root, bike, lamp, new THREE.Color(1, 0, 0), 0.5, 0);
    lights.end();
    expect(headlights.uHeadCount.value).toBe(2);
    const [a, b] = headlights.uHeadPos.value;
    expect(a.x).toBeCloseTo(3.2);
    expect(a.y).toBeCloseTo(2.5);
    expect(a.z).toBeCloseTo(-2.5);
    expect(b.x).toBeLessThan(-2.8 - 0.3);
    expect(b.w).toBeCloseTo(a.w / 2);
    // the second lamp moves with its bike's roll, but its beam stays level (Ed, 2026-12-08)
    expect(headlights.uHeadRight.value[1].y).toBeCloseTo(0);
    expect(headlights.uHeadDir.value[1].x).toBeCloseTo(0);
    // turned with the bike: a bike turned left aims its beam left, still level
    lights.begin();
    bike.rotation.set(0, 0.2, 0.4);
    lights.add(root, bike, lamp, new THREE.Color(1, 1, 1), 1, 1);
    lights.end();
    expect(headlights.uHeadDir.value[0].x).toBeCloseTo(-Math.sin(0.2) * Math.cos(0.12), 2);
    expect(headlights.uHeadRight.value[0].y).toBeCloseTo(0);
    bike.rotation.set(0, 0, 0.4);
    lights.begin();
    lights.add(root, bike, lamp, new THREE.Color(1, 1, 1), 1, 1);
    lights.add(root, bike, lamp, new THREE.Color(1, 0, 0), 0.5, 0);
    lights.end();
    withoutHeadlights(() => expect(headlights.uHeadCount.value).toBe(0));
    expect(headlights.uHeadCount.value).toBe(2);
    // never more than the cap
    lights.begin();
    for (let i = 0; i < HEADLIGHT_CAP + 4; i++) lights.add(root, bike, lamp, new THREE.Color(1, 1, 1), 1, 1);
    lights.end();
    expect(headlights.uHeadCount.value).toBe(HEADLIGHT_CAP);
    lights.clear();
    expect(headlights.uHeadCount.value).toBe(0);
  });

  it('keeps the beam in the air out of the road: its far end stays above the road under the bike (Ed, 2026-12-10)', () => {
    const drop = 13 * Math.sin(headlightLook.pitch) * 0.5;
    for (const high of [0, 0.2, 0.4, 0.6, 0.8, 1.0, 1.5, 3]) {
      const end = high - drop * beamSink(high);
      expect(end).toBeGreaterThanOrEqual(Math.min(high, BEAM_CLEAR) - 1e-9);
    }
    // A lamp high enough sinks with the whole pitch, as before.
    expect(beamSink(BEAM_CLEAR + drop + 0.1)).toBe(1);
  });
});
