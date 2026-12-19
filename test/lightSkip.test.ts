import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { skipDarkPointLights } from '../src/render/lightSkip';

describe('point lights skipped where they cannot reach (question 701)', () => {
  const original = (THREE.ShaderChunk as unknown as Record<string, string>).lights_fragment_begin;
  const patched = skipDarkPointLights(original);

  it("finds three.js's point-light loop (fails if an upgrade of three.js changes its text)", () => {
    expect(patched).not.toBe(original);
  });

  it('puts only the point lights behind directLight.visible', () => {
    const guarded = patched.split('if ( directLight.visible ) RE_Direct(').length - 1;
    expect(guarded).toBe(1);
    const point = patched.slice(patched.indexOf('NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )'), patched.indexOf('NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )'));
    expect(point).toContain('if ( directLight.visible ) RE_Direct(');
    // everything else as it was
    expect(patched.replace('if ( directLight.visible ) RE_Direct(', 'RE_Direct(')).toBe(original);
  });

  it('leaves text without the loop alone', () => {
    expect(skipDarkPointLights('void main() {}')).toBe('void main() {}');
  });
});
