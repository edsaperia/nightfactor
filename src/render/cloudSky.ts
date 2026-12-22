/**
 * The sky behind the clouds (Ed, 2026-12-22: "There won't always be clouds, sometimes there will be aurora. different types of
 * clouds, close and far"): the sunset's glow, the moon and its halo, stars, the aurora in hanging curtains, and the far
 * clouds, flat layered banks along the horizon. All of it in the clouds' own flat tones (cloudLight.ts) and a function of the way
 * you look alone, as far off as the stars, so nothing in it can come, go or change as you ride but by the light changing.
 *
 * One mesh, one draw call, one program, centred on the camera and drawn first.
 */
import * as THREE from 'three';
import { skyUniforms, TONES_GLSL } from './cloudLight';

const VERT = /* glsl */ `
varying vec3 vP;
void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const FRAG = /* glsl */ `
varying vec3 vP;
uniform vec4 uLight;
uniform vec3 uSun, uMoon, uAurora, uAuroraTop;
uniform float uTime, uShafts, uRain;
${TONES_GLSL}
float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float h3(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
// a row of rounded heaps round the horizon: how high it stands at azimuth a (whole numbers of heaps, so it meets itself)
float heaps(float a, float s) {
  float big = 0.5 + 0.5 * sin(a * 3.0 + s * 2.1 + sin(a * 2.0 + s)), k = floor(9.0 + s * 2.0);
  float h = abs(sin(a * k + s + 0.7 * sin(a * 5.0 + s))) * 0.55 + abs(sin(a * (k * 2.0 + 3.0) + s * 3.0)) * 0.28 + abs(sin(a * (k * 5.0 + 1.0) + s * 5.0)) * 0.13;
  return big * big * (0.35 + 0.65 * h);
}
void main() {
  vec3 r = normalize(vP);
  float y = r.y, a = atan(r.x, -r.z), up = max(y, 0.0);
  float sun = max(0.0, dot(r, uSun)), moon = dot(r, uMoon);
  float low7 = exp(-up * 7.0), low5 = exp(-up * 5.0);
  float q = uLight.x * (0.13 + 0.60 * low7 * (0.32 + 0.68 * pow(sun, 5.0)) + 0.32 * pow(sun, 60.0))
    + uLight.y * (0.09 + 0.22 * low5 + 0.10 * pow(max(0.0, moon), 14.0)) + uLight.z * (0.04 + 0.13 * low5) + uLight.w * (0.05 + 0.15 * exp(-up * 6.0));
  // shafts of sunlight, fanned from where the sun is
  if (uShafts > 0.01 && uLight.x > 0.01) {
    float round_ = atan(y - uSun.y, a - atan(uSun.x, -uSun.z)), fan = sin(round_ * 23.0 + 2.0 * sin(round_ * 7.0)) * sin(round_ * 11.0 + 1.0);
    q += uShafts * uLight.x * 0.22 * smoothstep(0.05, 0.5, fan) * pow(sun, 7.0) * smoothstep(0.02, 0.10, y);
  }
  vec3 c = ramp(band(q, uTones * 1.35));
  // stars, fewer in the sunset's light
  vec3 p = r * 90.0, cell = floor(p);
  float s = h3(cell);
  if (s > 0.945 && y > 0.04) c += vec3(0.62, 0.62, 0.85) * smoothstep(0.10, 0.03, length(p - cell - 0.3 - 0.4 * vec3(h3(cell + 1.0), h3(cell + 2.0), h3(cell + 3.0)))) * (0.2 + 0.8 * h3(cell + 5.0)) * smoothstep(0.04, 0.2, y) * (1.0 - 0.6 * uLight.x) * (1.0 - 0.75 * uLight.z);
  // the moon and its halo
  if (uLight.y > 0.001) {
    float m = acos(clamp(moon, -1.0, 1.0)), f = max(fwidth(m), 1e-4);
    c += uLight.y * (ramp(0.62) * 0.55 * smoothstep(0.012, 0.012 - 0.004 - f, abs(m - 0.200)) + ramp(0.42) * 0.7 * smoothstep(0.018, 0.018 - 0.004 - f, abs(m - 0.228)));
    c = mix(c, vec3(0.92, 0.92, 0.88), uLight.y * smoothstep(0.050 + f, 0.050 - f, m));
  }
  // the aurora: three curtains, each hanging from a folded foot, rayed, in the same few tones; they drift slowly
  if (uLight.w > 0.001) for (int k = 0; k < 3; k++) {
    float f = float(k), x = a + f * 2.1, t = uTime * 0.020;
    float foot = 0.13 + f * 0.13 + 0.085 * sin(x * 4.0 + f + t) + 0.045 * sin(x * 11.0 - t * 2.0 + f * 2.0) + 0.012 * sin(x * 29.0 + t * 3.0);
    float v = (y - foot) / (0.44 - 0.06 * f);
    if (v <= 0.0 || v >= 1.0) continue;
    float ray = 0.60 + 0.40 * sin(x * 61.0 + 5.0 * sin(x * 7.0) + t * 5.0) * sin(x * 23.0 + f - t * 2.0);
    float i = band((1.0 - v) * (1.0 - v) * smoothstep(0.0, 0.05, v) * ray, 6.0);
    c += uLight.w * mix(uAurora, uAuroraTop * 1.5, smoothstep(0.05, 0.7, v)) * i * (1.15 - 0.27 * f);
  }
  // Far clouds: three banks along the horizon, the furthest highest and palest, each a flat tone or two with its edge lit.
  float near = pow(sun, 4.0) * uLight.x, bright = 0.10 + 0.05 * uLight.y - 0.03 * uLight.z;
  for (int k = 0; k < 3; k++) {
    float f = float(k), top = 0.012 + heaps(a, 3.0 + f * 1.7) * (0.150 - 0.040 * f), d = top - y, w = max(fwidth(d), 1e-4) + 0.0006;
    if (d < -w) continue;
    float inner = heaps(a + 0.03, 9.0 + f * 1.7) * 0.05;
    float t = bright + 0.05 * (2.0 - f) + near * (0.42 - 0.09 * f) + 0.13 * smoothstep(0.030, 0.0, d) * (0.4 + 2.2 * near + 0.5 * uLight.y) + 0.07 * step(d, 0.012 + inner);
    // (rain hanging from the furthest, slanting)
    if (k == 1 && uRain > 0.01) {
      float veil = smoothstep(0.55, 0.9, sin(a * 3.0 + 1.0) * 0.5 + 0.5) * (0.6 + 0.4 * sin((a + y * 0.35) * 160.0));
      c = mix(c, ramp(band(bright + 0.12 + 0.25 * near, uTones)), uRain * 0.6 * veil * smoothstep(top, 0.0, y) * step(0.0, y));
    }
    c = mix(c, ramp(band(t, uTones)), smoothstep(-w, w, d));
  }
  if (uLight.w > 0.001) c += uLight.w * uAurora * 0.03 * low5;
  // under the horizon, night
  c = mix(c, ramp(0.05), smoothstep(-0.015, -0.09, y));
  gl_FragColor = vec4(c, 1.0);
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
}
`;

export class CloudSky {
  readonly mesh: THREE.Mesh;
  constructor(radius = 7000) {
    const { uC0, uC1, uC2, uC3, uTones, uSoft, uLight, uSun, uMoon, uAurora, uAuroraTop, uTime, uShafts, uRain } = skyUniforms;
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 20), new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false, depthTest: false,
      uniforms: { uC0, uC1, uC2, uC3, uTones, uSoft, uLight, uSun, uMoon, uAurora, uAuroraTop, uTime, uShafts, uRain },
    }));
    this.mesh.renderOrder = -20;
    this.mesh.frustumCulled = false;
    this.mesh.name = 'cloud sky';
  }
}
