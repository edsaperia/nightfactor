import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { inject } from '../src/render/riderMerge';

/** A merged rider's shader (?ridermerge=1): every line it reads its tables into is found in three.js's own shaders. */
describe('a rider in a few draws: the shader tables', () => {
  const tables = { part: { value: new Float32Array(32 * 12) }, pal: { value: new Float32Array(8 * 12) } };
  for (const [name, lib] of [['standard', THREE.ShaderLib.standard], ['basic', THREE.ShaderLib.basic]] as const) {
    it(`finds every line it changes in the ${name} material's shader`, () => {
      const shader = { vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, uniforms: {} } as unknown as THREE.WebGLProgramParametersWithUniforms;
      expect(inject(shader, tables)).toEqual([]);
      expect(shader.vertexShader).toContain('transformed = (rmM * vec4(transformed, 1.0)).xyz;');
      expect(shader.fragmentShader).toContain('vec4 diffuseColor = vec4( vRMa.rgb, vRMa.a );');
      expect(shader.fragmentShader).not.toContain('vec4( diffuse, opacity )');
      if (name === 'standard') {
        expect(shader.vertexShader).toContain('objectNormal = mat3(rmM) * objectNormal;');
        expect(shader.fragmentShader).toContain('vec3 totalEmissiveRadiance = vRMb.rgb;');
        expect(shader.fragmentShader).toContain('float roughnessFactor = vRMc.y;');
        expect(shader.fragmentShader).toContain('float metalnessFactor = vRMc.x;');
        expect(shader.fragmentShader).toContain('#define envMapIntensity vRMc.z');
        expect(shader.fragmentShader).toContain('#define bumpScale vRMc.w');
      }
      expect(shader.uniforms.uRMPart).toBe(tables.part);
    });
  }
});
