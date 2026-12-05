/**
 * The lens: a screen-wide finishing pass. Streaks the edges of the picture
 * outward as speed builds, splits colours slightly toward the corners,
 * darkens the corners, and adds a little film grain.
 */
import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

export function makeLensPass(): ShaderPass {
  return new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uTime: { value: 0 },
      /** 0..1: how hard the edges streak */
      uRush: { value: 0 },
      uFringe: { value: 1 },
      uVignette: { value: 1 },
      uGrain: { value: 1 },
      uCentre: { value: new THREE.Vector2(0.5, 0.56) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform float uTime;
      uniform float uRush;
      uniform float uFringe;
      uniform float uVignette;
      uniform float uGrain;
      uniform vec2 uCentre;
      varying vec2 vUv;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

      void main() {
        vec2 fromCentre = vUv - uCentre;
        float r2 = dot(fromCentre, fromCentre);
        float streak = uRush * 0.1 * smoothstep(0.03, 0.5, r2);
        float fringe = uFringe * 0.012 * r2;
        vec3 col = vec3(0.0);
        for (int i = 0; i < 5; i++) {
          float k = float(i) / 4.0;
          vec2 uv = vUv - fromCentre * streak * k;
          col.r += texture2D(tDiffuse, uv - fromCentre * fringe).r;
          col.g += texture2D(tDiffuse, uv).g;
          col.b += texture2D(tDiffuse, uv + fromCentre * fringe).b;
        }
        col /= 5.0;
        col *= 1.0 - uVignette * 0.6 * smoothstep(0.12, 0.75, r2 * 1.5);
        float lum = dot(col, vec3(0.3, 0.59, 0.11));
        col += (hash(vUv * 1000.0 + fract(uTime) * 61.0) - 0.5) * 0.028 * uGrain * (1.0 - clamp(lum, 0.0, 1.0) * 0.6);
        gl_FragColor = vec4(max(col, 0.0), 1.0);
      }
    `,
  });
}
