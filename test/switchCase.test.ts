/**
 * The switches read outside main.ts take their names in any case too (ruling 694; issue #538, finding 9): the obstacle
 * mix's and the shader checks' are tested here; the rest read `switches()` the same way.
 */
import { describe, expect, it } from 'vitest';
import { parseOptions } from '../src/obstacleMix';
import { shaderChecksWanted } from '../src/render/compileQueue';

describe('switch names in any case outside main.ts (#538, finding 9)', () => {
  it('the obstacle mix reads ?SET, ?Mix, ?CONES as ?set, ?mix, ?cones', () => {
    const lower = parseOptions('?set=classic&mix=60,30,10&above=2&top=3&road=4,6&extras=0&stages=3,5,7&mid=20&cones=2&market=3');
    const upper = parseOptions('?SET=classic&Mix=60,30,10&ABOVE=2&Top=3&ROAD=4,6&Extras=0&STAGES=3,5,7&Mid=20&CONES=2&Market=3');
    expect(lower).not.toBeNull();
    expect(upper).toEqual(lower);
    expect(parseOptions('?SEED=3')).toBeNull();
  });

  it('?PERF and ?ShaderCheck turn the shader checks on, ?NoShaderCheck off', () => {
    expect(shaderChecksWanted('?PERF', false)).toBe(true);
    expect(shaderChecksWanted('?seed=1&ShaderCheck', false)).toBe(true);
    expect(shaderChecksWanted('?perf&NOSHADERCHECK=1', false)).toBe(false);
    expect(shaderChecksWanted('?seed=1', false)).toBe(false);
    expect(shaderChecksWanted('?seed=1', true)).toBe(true);
  });
});
