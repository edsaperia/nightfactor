import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { applyBend, bendVertexShader, withBend } from '../src/render/bend';

/** The shader Three.js hands to onBeforeCompile, for a built-in material. */
function shaderFor(lib: 'standard' | 'basic') {
  const s = THREE.ShaderLib[lib];
  return { uniforms: {} as Record<string, unknown>, vertexShader: s.vertexShader, fragmentShader: s.fragmentShader };
}

describe('the road bend', () => {
  it('reaches the built-in materials obstacles use', () => {
    for (const lib of ['standard', 'basic'] as const) {
      const sh = shaderFor(lib);
      applyBend(sh);
      expect(sh.vertexShader).toContain('uBend');
      expect(sh.uniforms.uBend).toBeDefined();
    }
  });

  it('is kept by a material hook wrapped in withBend, which still runs its own changes', () => {
    let ran = false;
    const hook = (shader: { vertexShader: string }) => {
      ran = true;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n// mine');
    };
    const sh = shaderFor('standard');
    (withBend(hook) as (s: unknown, r: unknown) => void)(sh, undefined);
    expect(ran).toBe(true);
    expect(sh.vertexShader).toContain('// mine');
    expect(sh.vertexShader).toContain('uBend');
    expect(sh.uniforms.uBend).toBeDefined();
    // The program cache key (the hook's text) is unchanged, so programs are shared exactly as before.
    expect(String(withBend(hook))).toBe(String(hook));
  });

  it('is not added twice', () => {
    const once = bendVertexShader(shaderFor('standard').vertexShader);
    expect(bendVertexShader(once)).toBe(once);
  });

  // A material's own onBeforeCompile replaces the default hook that bends everything, so every one
  // must put the bend back (withBend, applyBend, or addRemap's chaining to the hook before it).
  // Without it far obstacles were drawn on the straight road and slid into their lanes as they came near.
  it('is put back by every material that sets its own onBeforeCompile', () => {
    const sources = import.meta.glob('../src/render/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    expect(Object.keys(sources).length).toBeGreaterThan(20);
    const missing: string[] = [];
    for (const [file, src] of Object.entries(sources)) {
      const f = file.split('/').pop();
      const lines = src.split('\n');
      lines.forEach((line, i) => {
        if (!/\.onBeforeCompile\s*=/.test(line) || /prototype\.onBeforeCompile/.test(line)) return;
        const rhs = line.split('=').slice(1).join('=');
        if (/withBend\(|before\.call/.test(rhs)) return;
        // An inline hook that calls applyBend, or the hook it replaced, in its first lines.
        if (/=>\s*\{\s*$/.test(line) && lines.slice(i + 1, i + 3).some((l) => /applyBend\(|before\.call\(/.test(l))) return;
        missing.push(`${f}:${i + 1}`);
      });
    }
    expect(missing).toEqual([]);
  });
});
