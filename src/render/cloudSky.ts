/**
 * The sky behind the clouds: stars, the glow round the night's light, what fills the sky on some nights (a sunset, a storm's
 * cloud, the aurora in hanging curtains), and the far clouds, flat layered banks along the horizon (Ed, 2026-12-22: "There won't
 * always be clouds, sometimes there will be aurora. different types of clouds, close and far"). The bodies, moons and the rest,
 * are nightBodies.ts's. All of it in the clouds' own flat tones (cloudLight.ts) and a function of the way you look
 * alone, as far off as the stars: it turns as you turn, and nothing in it comes, goes or changes but with the night.
 *
 * One mesh, one draw call, one program, centred on the camera and drawn first.
 */
import * as THREE from 'three';
import { keepUntwisted } from './bend';
import { skyUniforms, TONES_GLSL } from './cloudLight';

const VERT = /* glsl */ `
varying vec3 vP;
// (behind all there is, however near the camera's far plane)
void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.999995; }
`;
const FRAG = /* glsl */ `
varying vec3 vP;
uniform vec4 uFill;
uniform vec3 uLamp, uHalo, uAurora, uAuroraTop;
uniform float uTime, uShafts, uRain, uAmount;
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
  float y = r.y, a = atan(r.x, -r.z), up = max(y, 0.0), low5 = exp(-up * 5.0);
  // (round from the light)
  float da = a - atan(uLamp.x, -uLamp.z);
  da -= 6.28318 * floor(da / 6.28318 + 0.5);
  float to = max(0.0, dot(r, uLamp));
  float shaft = 0.0, q = 0.07 + 0.16 * low5 - 0.03 * uFill.y;
  // (the Spiral's space is black, and has no stars but its own)
  q *= 1.0 - 0.65 * uFill.w;
  if (uFill.x > 0.001) {
    // the sunset: flat rings of light one in another over where the sun has gone, dimmer low down, where the road goes
    float e = length(vec2(da * 0.62, (y - 0.03) * 1.25)), low = 0.62 + 0.38 * smoothstep(0.02, 0.16, y);
    q += uFill.x * 0.80 * exp(-e * 1.32) * low;
    // and shafts fanned from it
    float w = atan(da, max(y + 0.02, 0.001)), f = max(fwidth(w * 17.0), 1e-4), k = cos(w * 17.0);
    shaft = uFill.x * uShafts * smoothstep(0.30 - f, 0.30 + f, k) * smoothstep(0.08, 0.2, y) * smoothstep(1.2, 0.3, e);
  }
  vec3 c = ramp(band(q, uTones * 1.1));
  c = mix(c, ramp(0.88), 0.16 * shaft);
  // the glow round a body: four flat rings, each fainter
  if (uHalo.x > 0.001) {
    float m = acos(clamp(dot(r, uLamp), -1.0, 1.0)) / uHalo.z, f = max(fwidth(m), 1e-4), k = 0.0;
    k += 0.055 * smoothstep(3.3 + f, 3.3 - f, m) + 0.07 * smoothstep(2.5 + f, 2.5 - f, m) + 0.09 * smoothstep(1.85 + f, 1.85 - f, m) + 0.12 * smoothstep(1.4 + f, 1.4 - f, m);
    c = mix(c, ramp(uHalo.y), k * uHalo.x);
  }
  // stars, fewer in a sunset's light and behind a storm
  vec3 p = r * 90.0, cell = floor(p);
  float s = h3(cell);
  if (s > 0.945 && y > 0.04) c += vec3(0.62, 0.62, 0.85) * smoothstep(0.10, 0.03, length(p - cell - 0.3 - 0.4 * vec3(h3(cell + 1.0), h3(cell + 2.0), h3(cell + 3.0)))) * (0.2 + 0.8 * h3(cell + 5.0)) * smoothstep(0.04, 0.2, y) * (1.0 - 0.6 * uFill.x) * (1.0 - 0.9 * uFill.y) * (1.0 - 0.45 * uFill.z) * (1.0 - uFill.w);
  // the aurora: three curtains, each hanging from a folded foot, rayed, in the same few tones; they drift slowly
  if (uFill.z > 0.001) for (int k = 0; k < 3; k++) {
    float f = float(k), x = a + f * 2.1, t = uTime * 0.020;
    float foot = 0.13 + f * 0.13 + 0.085 * sin(x * 4.0 + f + t) + 0.045 * sin(x * 11.0 - t * 2.0 + f * 2.0) + 0.012 * sin(x * 29.0 + t * 3.0);
    float v = (y - foot) / (0.44 - 0.06 * f);
    if (v <= 0.0 || v >= 1.0) continue;
    float ray = 0.60 + 0.40 * sin(x * 61.0 + 5.0 * sin(x * 7.0) + t * 5.0) * sin(x * 23.0 + f - t * 2.0);
    float i = band((1.0 - v) * (1.0 - v) * smoothstep(0.0, 0.05, v) * ray, 6.0);
    c += uFill.z * mix(uAurora, uAuroraTop * 1.5, smoothstep(0.05, 0.7, v)) * i * (1.15 - 0.27 * f);
  }
  // a storm's cloud, hanging from overhead in rolls, the lowest darkest, each with its underside a tone lighter
  if (uFill.y > 0.001) for (int k = 0; k < 3; k++) {
    float f = float(k), x = a + f * 1.3, n = floor(13.0 + f * 4.0);
    float hang = 0.60 - f * 0.055 + 0.05 * sin(a * 3.0 + f * 2.0) - 0.11 * pow(abs(sin(x * n * 0.5 + 0.5 * sin(a * 4.0 + f))), 0.6) * (0.6 + 0.4 * sin(a * 5.0 + f * 3.0));
    float d = y - hang, w = max(fwidth(d), 1e-4);
    if (d < -w) continue;
    float t = 0.13 + 0.035 * f + 0.10 * smoothstep(0.032 + w, 0.032 - w, d) + 0.05 * smoothstep(0.075 + w, 0.075 - w, d);
    c = mix(c, ramp(band(t, uTones * 1.6)), uFill.y * smoothstep(-w, w, d));
  }
  // Far clouds: three banks along the horizon, the furthest highest and palest, each a flat tone or two with its edge lit.
  float near = pow(to, 4.0) * (uFill.x + 0.45 * min(1.0, uHalo.x)), bright = 0.12 - 0.02 * uFill.y;
  for (int k = 0; k < 3; k++) {
    float f = float(k), top = 0.012 + heaps(a, 3.0 + f * 1.7) * (0.150 - 0.040 * f), d = top - y, w = max(fwidth(d), 1e-4) + 0.0006;
    float inner = heaps(a + 0.03, 9.0 + f * 1.7) * 0.05;
    float t = bright + 0.05 * (2.0 - f) + near * (0.36 - 0.08 * f) + 0.13 * smoothstep(0.030, 0.0, d) * (0.5 + 2.0 * near) + 0.07 * step(d, 0.012 + inner);
    // (rain hanging from the furthest, slanting)
    if (k == 1 && uRain > 0.01) {
      float veil = smoothstep(0.55, 0.9, sin(a * 3.0 + 1.0) * 0.5 + 0.5) * (0.6 + 0.4 * sin((a + y * 0.35) * 160.0));
      c = mix(c, ramp(band(bright + 0.12 + 0.25 * near, uTones)), uRain * 0.8 * veil * smoothstep(max(top, 0.17), 0.02, y) * step(0.0, y));
    }
    if (d > -w) c = mix(c, ramp(band(t, uTones)), smoothstep(-w, w, d));
  }
  if (uFill.z > 0.001) c += uFill.z * uAurora * 0.03 * low5;
  // under the horizon, night
  c = mix(c, ramp(0.05), smoothstep(-0.015, -0.09, y));
  gl_FragColor = vec4(c, uAmount);
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0, 0.0, 0.0, uAmount);
}
`;

export class CloudSky {
  readonly mesh: THREE.Mesh;
  private readonly own = { uAmount: { value: 1 } };
  /** how much of the sky it is, over what else is there */
  set amount(k: number) { this.own.uAmount.value = k; }
  constructor(radius = 1000) {
    const { uC0, uC1, uC2, uC3, uTones, uSoft, uLamp, uFill, uHalo, uAurora, uAuroraTop, uTime, uShafts, uRain } = skyUniforms;
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 20), new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false, transparent: true,
      uniforms: { uC0, uC1, uC2, uC3, uTones, uSoft, uLamp, uFill, uHalo, uAurora, uAuroraTop, uTime, uShafts, uRain, ...this.own },
    }));
    keepUntwisted(this.mesh.material as THREE.Material);
    // (after the game's own sky, sky.ts's -9.5, and before the mountains, zetaRange.ts's -9)
    this.mesh.renderOrder = -9.4;
    this.mesh.frustumCulled = false;
    this.mesh.name = 'cloud sky';
  }
}
