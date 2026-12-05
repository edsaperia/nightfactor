/**
 * The scenery: road, barriers, streetlights, skyline and sky. Nothing here
 * affects the rules. The bike stays at z = 0 and the world slides past it.
 */
import * as THREE from 'three';
import { makeRng, pick, range, chance } from '../sim/rng';
import type { RoadSegment } from '../sim/sim';
import type { Tuning } from '../sim/tuning';
import { applyBend, BEND_START } from './bend';

/** Things on this layer are left out of the wet-road reflection (the road itself, light patches, labels). */
export const NO_REFLECT = 1;
/** How finely long things are cut up along the road, so they can follow its curve. */
const ALONG = 110;

export const palette = {
  night: 0x08040f,
  haze: 0x1a0a2a,
  sodium: 0xffa040,
  cyan: 0x00e5ff,
  magenta: 0xff2bd6,
  fire: 0xff7a1a,
};

const ROAD_TILE = 12; // metres of road covered by one texture repeat
const ROAD_AHEAD = 340;
const ROAD_BEHIND = 30;
const LAMP_SPACING = 34;
const LAMP_COUNT = 10;
const LAMP_HEIGHT = 7.5;
const STREET_LIGHTS = 3;
/** The road's edges are baked into a strip of samples that shaders read. */
const EDGE_SAMPLES = 256;
const EDGE_BEHIND = 40;
const EDGE_SPAN = 440;
/** A lane tapers in or out over this many metres. */
const TAPER = 70;

const EDGE_GLSL = /* glsl */ `
  uniform sampler2D tEdges;
  uniform float uEdgeDist;
  /** x of the road's left and right edge, D metres along the road. */
  vec2 roadEdges(float D) {
    return texture2D(tEdges, vec2((D - uEdgeDist + ${EDGE_BEHIND.toFixed(1)}) / ${EDGE_SPAN.toFixed(1)}, 0.5)).rg;
  }
`;
const FAR_SPACING = 70;
const FAR_COUNT = 9;
const GANTRY_SPACING = LAMP_SPACING * 5;
const GANTRY_COUNT = 2;
const GANTRY_HEIGHT = 9.5;

/** Soft round blob used for every fake pool of light and glow. */
export function makeGlowTexture(): THREE.Texture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A flat additive patch of light lying on the road. */
export function makeGroundGlow(tex: THREE.Texture, color: number, w: number, l: number, strength = 1, segments = 1) {
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    color: new THREE.Color(color).multiplyScalar(strength),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: true,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, l, 1, segments), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.03;
  mesh.renderOrder = 1;
  mesh.layers.set(NO_REFLECT);
  return mesh;
}

/** Asphalt grain. Lane markings are painted by the road shader, since lanes come and go. */
function makeRoadTexture(): THREE.Texture {
  const w = 512;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = '#17161c';
  g.fillRect(0, 0, w, h);
  const r = makeRng(7);
  for (let i = 0; i < 7000; i++) {
    const s = range(r, 0, 1);
    g.fillStyle = `rgba(${s > 0.5 ? 255 : 0},${s > 0.5 ? 255 : 0},${s > 0.5 ? 255 : 0},${range(r, 0.02, 0.07)})`;
    g.fillRect(range(r, 0, w), range(r, 0, h), range(r, 1, 3), range(r, 1, 4));
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

function makeWindowTexture(seed: number): THREE.Texture {
  const cols = 20;
  const rows = 56;
  const cell = 6;
  const c = document.createElement('canvas');
  c.width = cols * cell;
  c.height = rows * cell;
  const g = c.getContext('2d')!;
  g.fillStyle = '#06040b';
  g.fillRect(0, 0, c.width, c.height);
  const r = makeRng(seed);
  const tints = ['#ffc98a', '#9fe8ff', '#ff7ad9', '#fff1c4', '#8f7bff'];
  const tint = pick(r, tints);
  for (let y = 0; y < rows; y++) {
    const floorLit = chance(r, 0.75);
    for (let x = 0; x < cols; x++) {
      if (!floorLit || !chance(r, 0.38)) continue;
      g.fillStyle = chance(r, 0.85) ? tint : pick(r, tints);
      g.globalAlpha = range(r, 0.35, 1);
      g.fillRect(x * cell + 1, y * cell + 1, cell - 2, cell - 3);
    }
  }
  g.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  return tex;
}

/** A column of made-up glyphs for a neon sign. White on clear; tint with the material. */
function makeSignTexture(seed: number): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d')!;
  const r = makeRng(seed * 977);
  g.strokeStyle = '#ffffff';
  g.fillStyle = '#ffffff';
  g.lineWidth = 5;
  g.lineCap = 'square';
  g.strokeRect(4, 4, 56, 248);
  const glyphs = 5;
  for (let i = 0; i < glyphs; i++) {
    const top = 18 + i * 46;
    // Each glyph: a few strokes on a 3x3 grid.
    const pts = (n: number) => 14 + n * 18;
    for (let k = 0; k < 4; k++) {
      const x1 = Math.floor(range(r, 0, 3));
      const y1 = Math.floor(range(r, 0, 3));
      const horizontal = chance(r, 0.5);
      const x2 = horizontal ? Math.floor(range(r, 0, 3)) : x1;
      const y2 = horizontal ? y1 : Math.floor(range(r, 0, 3));
      g.beginPath();
      g.moveTo(pts(x1), top + y1 * 16);
      g.lineTo(pts(x2), top + y2 * 16);
      g.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSkyTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#05030a');
  grad.addColorStop(0.55, '#0d0618');
  grad.addColorStop(0.82, '#3a0f3f');
  grad.addColorStop(0.94, '#a02a55');
  grad.addColorStop(1, '#ff7a4a');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Position of a repeating thing: slides toward the camera, then wraps far ahead. */
function wrapZ(index: number, spacing: number, count: number, dist: number, behind: number): number {
  const span = spacing * count;
  const rel = (((index * spacing - dist) % span) + span) % span;
  return behind - rel;
}

export class World {
  readonly group = new THREE.Group();
  private roadTex: THREE.Texture;
  private roadMat!: THREE.MeshStandardMaterial;
  private edgeData = new Uint16Array(EDGE_SAMPLES * 2);
  /** uniforms describing where the road's edges are, shared by road, barriers and strips */
  private edges = {
    tEdges: { value: null as THREE.DataTexture | null },
    uEdgeDist: { value: 0 },
  };
  /** uniforms for the wet-road reflection; the view fills these in */
  readonly wet = {
    tMirror: { value: null as THREE.Texture | null },
    uMirrorView: { value: new THREE.Matrix4() },
    uWet: { value: 0 },
    uRoadDist: { value: 0 },
  };
  private farTowers: { mesh: THREE.Mesh; index: number; height: number }[] = [];
  private beacons: THREE.SpriteMaterial;
  private gantries: THREE.Group[] = [];
  private roadLength = ROAD_AHEAD + ROAD_BEHIND;
  private lamps: THREE.Group[] = [];
  private streetLights: THREE.PointLight[] = [];
  private buildings: { mesh: THREE.Mesh; index: number }[] = [];
  private buildingSpacing = 26;
  private buildingCount = 16;
  readonly roadHalfWidth: number;

  /**
   * @param laneCount the most lanes the road can ever have: the scenery is
   *   built round a corridor this wide, and the road moves about inside it
   */
  constructor(readonly laneCount: number, private t: Tuning, readonly glowTex: THREE.Texture) {
    const fullWidth = laneCount * t.laneWidth + 1.4;
    this.roadHalfWidth = fullWidth / 2;

    const edgeTex = new THREE.DataTexture(this.edgeData, EDGE_SAMPLES, 1, THREE.RGFormat, THREE.HalfFloatType);
    edgeTex.magFilter = edgeTex.minFilter = THREE.LinearFilter;
    this.edges.tEdges.value = edgeTex;

    /** Make a long thing follow one edge of the road (side -1 left, 1 right). */
    const followEdge = (mat: THREE.Material, side: number, dashed = false) => {
      mat.onBeforeCompile = (shader) => {
        applyBend(shader);
        Object.assign(shader.uniforms, this.edges, { uSide: { value: side } });
        shader.vertexShader = shader.vertexShader
          .replace('void main() {', `${EDGE_GLSL}\nuniform float uSide;\nvarying float vEdgeD;\nvoid main() {`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            vEdgeD = uEdgeDist - (modelMatrix * vec4(transformed, 1.0)).z;
            vec2 edgeX = roadEdges(vEdgeD);
            transformed.x += uSide < 0.0 ? edgeX.x : edgeX.y;`);
        if (dashed) {
          // Break the neon strip into dashes, so it flickers past at speed.
          shader.fragmentShader = shader.fragmentShader
            .replace('void main() {', 'varying float vEdgeD;\nvoid main() {')
            .replace('#include <map_fragment>', `#include <map_fragment>
              diffuseColor.rgb *= 0.3 + 0.7 * step(fract(vEdgeD / 7.0), 0.72);`);
        }
      };
      return mat;
    };

    // Road.
    this.roadTex = makeRoadTexture();
    this.roadTex.repeat.set(fullWidth / ROAD_TILE, this.roadLength / ROAD_TILE);
    this.roadMat = new THREE.MeshStandardMaterial({ map: this.roadTex, roughness: 0.5, metalness: 0.1 });
    this.roadMat.onBeforeCompile = (shader) => {
      applyBend(shader);
      Object.assign(shader.uniforms, this.wet, this.edges, {
        uLaneWidth: { value: t.laneWidth },
        uLaneCentre: { value: (laneCount - 1) / 2 },
      });
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', `uniform mat4 uMirrorView;\nvarying vec4 vMirror;\nvarying vec3 vRoadWorld;\nvoid main() {`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          vec4 roadWorld = modelMatrix * vec4(transformed, 1.0);
          vRoadWorld = roadWorld.xyz;
          vec4 mirrorMv = uMirrorView * roadWorld;
          float mirrorDepth = max(0.0, -mirrorMv.z - ${BEND_START.toFixed(1)});
          mirrorMv.xy += uBend * mirrorDepth * mirrorDepth;
          vMirror = projectionMatrix * mirrorMv;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', `${EDGE_GLSL}
          uniform sampler2D tMirror;
          uniform float uWet;
          uniform float uRoadDist;
          uniform float uLaneWidth;
          uniform float uLaneCentre;
          float onRoad = 1.0;
          varying vec4 vMirror;
          varying vec3 vRoadWorld;
          float wetHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
          float wetNoise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(wetHash(i), wetHash(i + vec2(1.0, 0.0)), f.x),
                       mix(wetHash(i + vec2(0.0, 1.0)), wetHash(i + vec2(1.0, 1.0)), f.x), f.y);
          }
          void main() {`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          {
            // Paint the road: where it is, its lane lines, and warning hatching where a lane is about to end.
            float D = uRoadDist - vRoadWorld.z;
            float x = vRoadWorld.x;
            vec2 edge = roadEdges(D);
            vec2 edgeAhead = roadEdges(D + 170.0);
            float inside = min(x - edge.x, edge.y - x);
            float soft = max(0.03, fwidth(x) * 1.2);
            onRoad = smoothstep(-soft, soft, inside);
            float lanePos = x / uLaneWidth + uLaneCentre + 0.5;
            float toLine = abs(fract(lanePos + 0.5) - 0.5) * uLaneWidth;
            float dash = step(fract(D / 9.0), 0.4);
            float lane = (1.0 - smoothstep(0.07, 0.07 + soft, toLine)) * dash * smoothstep(0.5, 0.9, inside);
            float border = 1.0 - smoothstep(0.07, 0.07 + soft, abs(inside - 0.22));
            float closing = 1.0 - step(edgeAhead.x, x) * step(x, edgeAhead.y);
            float hatch = closing * step(fract((x * 1.0 + D * 0.5) / 2.2), 0.4);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.77, 0.68), lane);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.7, 0.15), max(border, hatch * 0.85) * onRoad);
            diffuseColor.rgb *= mix(0.2, 1.0, onRoad);
          }`)
        .replace('#include <opaque_fragment>', `
          if (uWet > 0.0) {
            vec2 roadXZ = vec2(vRoadWorld.x, vRoadWorld.z - uRoadDist);
            vec2 muv = vMirror.xy / vMirror.w * 0.5 + 0.5;
            // Ripple the surface, then smear the reflection toward the viewer.
            // The ripple is broad and gentle: fine ripples strobe as the road rushes past.
            float ripple = wetNoise(roadXZ * 0.45) - 0.5;
            muv.x += ripple * 0.006;
            vec3 refl = vec3(0.0);
            float total = 0.0;
            // A fixed dither (it never changes frame to frame) hides the steps between samples.
            float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
            for (int i = 0; i < 8; i++) {
              float k = float(i) + jitter;
              float w = 1.0 - k * 0.11;
              refl += texture2D(tMirror, muv + vec2(0.0, k * 0.009)).rgb * w;
              total += w;
            }
            refl /= total;
            float facing = clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
            float fresnel = 0.06 + 0.94 * pow(1.0 - facing, 2.2);
            float puddle = mix(0.35, 1.0, smoothstep(0.38, 0.62, wetNoise(roadXZ * 0.11) * 0.7 + wetNoise(roadXZ * 0.37) * 0.3));
            outgoingLight += refl * fresnel * puddle * uWet * mix(0.25, 1.0, onRoad);
          }
          #include <opaque_fragment>`);
    };
    const road = new THREE.Mesh(new THREE.PlaneGeometry(fullWidth, this.roadLength, 1, ALONG), this.roadMat);
    road.layers.set(NO_REFLECT);
    road.rotation.x = -Math.PI / 2;
    road.position.z = -(this.roadLength / 2 - ROAD_BEHIND);
    this.group.add(road);

    // Ground beyond the barriers.
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(600, this.roadLength, 1, ALONG),
      new THREE.MeshBasicMaterial({ color: 0x040208 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.05, road.position.z);
    ground.layers.set(NO_REFLECT);
    this.group.add(ground);

    // Barriers with a neon strip each side.
    const barrierGeo = new THREE.BoxGeometry(0.5, 1.0, this.roadLength, 1, 1, ALONG);

    const stripGeo = new THREE.BoxGeometry(0.06, 0.1, this.roadLength, 1, 1, ALONG);
    for (const side of [-1, 1]) {
      // Each of these is built on the centre line and pushed out to the road's edge by its shader.
      const barrier = new THREE.Mesh(
        barrierGeo,
        followEdge(new THREE.MeshStandardMaterial({ color: 0x2a2833, roughness: 0.8 }), side),
      );
      barrier.position.set(side * 0.25, 0.5, road.position.z);
      const color = new THREE.Color(side < 0 ? palette.cyan : palette.magenta).multiplyScalar(1.9);
      const strip = new THREE.Mesh(stripGeo, followEdge(new THREE.MeshBasicMaterial({ color }), side, true));
      strip.position.set(side * -0.02, 0.8, road.position.z);
      const wash = makeGroundGlow(this.glowTex, side < 0 ? palette.cyan : palette.magenta, 5, this.roadLength, 0.16, ALONG);
      followEdge(wash.material as THREE.Material, side);
      wash.position.set(0, 0.02, road.position.z);
      for (const m of [barrier, strip, wash]) {
        m.frustumCulled = false;
        this.group.add(m);
      }
    }

    // Streetlights: bright lamp heads and painted pools of light. Only a few
    // real lights exist, and they hop between the nearest lamps.
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x30303a, roughness: 0.6, metalness: 0.6 });
    const poleGeo = new THREE.CylinderGeometry(0.09, 0.13, LAMP_HEIGHT, 6);
    const armGeo = new THREE.BoxGeometry(3.2, 0.12, 0.12);
    const headGeo = new THREE.BoxGeometry(1.1, 0.12, 0.34);
    const headMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(palette.sodium).multiplyScalar(4) });
    const haloMat = new THREE.SpriteMaterial({
      map: this.glowTex,
      color: new THREE.Color(palette.sodium).multiplyScalar(0.55),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    });
    for (let i = 0; i < LAMP_COUNT; i++) {
      const pair = new THREE.Group();
      for (const side of [-1, 1]) {
        const x = side * (this.roadHalfWidth + 0.7);
        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.set(x, LAMP_HEIGHT / 2, 0);
        const arm = new THREE.Mesh(armGeo, poleMat);
        arm.position.set(x - side * 1.5, LAMP_HEIGHT, 0);
        const head = new THREE.Mesh(headGeo, headMat);
        head.position.set(x - side * 2.9, LAMP_HEIGHT - 0.1, 0);
        const halo = new THREE.Sprite(haloMat);
        halo.position.copy(head.position);
        halo.scale.setScalar(5);
        const pool = makeGroundGlow(this.glowTex, palette.sodium, 11, 18, 0.26);
        pool.position.set(x - side * 3.4, 0.04, 0);
        pair.add(pole, arm, head, halo, pool);
      }
      this.lamps.push(pair);
      this.group.add(pair);
    }
    for (let i = 0; i < STREET_LIGHTS; i++) {
      const light = new THREE.PointLight(palette.sodium, 0, 46, 1.6);
      this.streetLights.push(light);
      this.group.add(light);
    }

    // Skyline: lit-window boxes either side, recycled as they pass.
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    boxGeo.translate(0, 0.5, 0);
    const windowMats = [11, 23, 37, 51, 68].map(
      (seed) => new THREE.MeshBasicMaterial({ map: makeWindowTexture(seed), fog: true }),
    );
    const r = makeRng(99);
    for (let i = 0; i < this.buildingCount; i++) {
      for (const side of [-1, 1]) {
        const w = range(r, 14, 24);
        const d = range(r, 14, 24);
        const h = range(r, 18, 80) * (chance(r, 0.2) ? 1.7 : 1);
        const mesh = new THREE.Mesh(boxGeo, pick(r, windowMats));
        mesh.scale.set(w, h, d);
        mesh.position.x = side * (this.roadHalfWidth + 16 + w / 2 + range(r, 0, 30));
        this.buildings.push({ mesh, index: i });
        this.group.add(mesh);
      }
    }

    // Neon signs on some of the nearer buildings (made-up glyphs).
    const signGeo = new THREE.PlaneGeometry(1, 1);
    const signColors = [palette.magenta, palette.cyan, 0xffd23a, 0xff3b30, 0x7dff5a];
    const signMats = [3, 4, 5, 6].flatMap((seed) =>
      signColors.slice(0, 3 + (seed % 3)).map(
        (c, i) =>
          new THREE.MeshBasicMaterial({
            map: makeSignTexture(seed * 10 + i),
            color: new THREE.Color(signColors[(seed + i) % signColors.length] ?? c).multiplyScalar(1.7),
            transparent: true,
            side: THREE.DoubleSide,
          }),
      ),
    );
    for (const b of this.buildings) {
      if (!chance(r, 0.45)) continue;
      const side = Math.sign(b.mesh.position.x);
      const sign = new THREE.Mesh(signGeo, pick(r, signMats));
      const h = range(r, 9, 22);
      // Signs hang off the road-facing wall, in the building's own (scaled) space.
      sign.scale.set(h * 0.26 / b.mesh.scale.z, h / b.mesh.scale.y, 1);
      sign.rotation.y = -side * Math.PI / 2;
      sign.position.set(-side * (0.5 + 0.6 / b.mesh.scale.x), range(r, 0.25, 0.6) * Math.min(1, 40 / b.mesh.scale.y) + 0.12, range(r, -0.3, 0.3));
      b.mesh.add(sign);
    }

    // A second, hazier skyline of huge towers far behind the first.
    const farMats = windowMats.map((m) => {
      const mat = m.clone();
      mat.color.setRGB(0.3, 0.26, 0.42);
      mat.fog = false;
      return mat;
    });
    this.beacons = new THREE.SpriteMaterial({
      map: this.glowTex,
      color: new THREE.Color(3, 0.25, 0.2),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      fog: false,
    });
    for (let i = 0; i < FAR_COUNT; i++) {
      for (const side of [-1, 1]) {
        const w = range(r, 30, 60);
        const height = range(r, 110, 300);
        const mesh = new THREE.Mesh(boxGeo, pick(r, farMats));
        mesh.scale.set(w, height, w);
        mesh.position.x = side * range(r, 120, 330);
        const beacon = new THREE.Sprite(this.beacons);
        beacon.position.set(0, 1 + 4 / height, 0);
        beacon.scale.set(14 / w, 14 / height, 1);
        mesh.add(beacon);
        this.farTowers.push({ mesh, index: i, height });
        this.group.add(mesh);
      }
    }

    // Overhead sign gantries.
    const steel = new THREE.MeshStandardMaterial({ color: 0x23232b, roughness: 0.5, metalness: 0.7 });
    const tube = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.7, 1.9, 2.2) });
    const span = this.roadHalfWidth * 2 + 2.4;
    for (let i = 0; i < GANTRY_COUNT; i++) {
      const g = new THREE.Group();
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(boxGeo, steel);
        post.scale.set(0.5, GANTRY_HEIGHT, 0.5);
        post.position.x = side * span / 2;
        g.add(post);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(span, 0.9, 0.6), steel);
      beam.position.y = GANTRY_HEIGHT;
      const light = new THREE.Mesh(new THREE.BoxGeometry(span - 1, 0.08, 0.08), tube);
      light.position.set(0, GANTRY_HEIGHT - 0.5, 0.3);
      g.add(beam, light);
      for (let lane = 0; lane < laneCount; lane++) {
        if (!chance(r, 0.6)) continue;
        const board = new THREE.Mesh(signGeo, pick(r, signMats));
        board.scale.set(t.laneWidth * 0.8, 1.5, 1);
        board.position.set((lane - (laneCount - 1) / 2) * t.laneWidth, GANTRY_HEIGHT + 1.3, 0.32);
        g.add(board);
      }
      this.gantries.push(g);
      this.group.add(g);
    }

    // Sky glow on the horizon.
    const sky = new THREE.Mesh(
      new THREE.PlaneGeometry(1600, 420),
      new THREE.MeshBasicMaterial({ map: makeSkyTexture(), fog: false, depthWrite: false }),
    );
    sky.position.set(0, 190, -520);
    sky.renderOrder = -10;
    this.group.add(sky);
  }

  /** Free everything this world made (used when the road is rebuilt). */
  dispose(): void {
    this.group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
      for (const m of mats) {
        const map = (m as THREE.MeshBasicMaterial).map;
        if (map && map !== this.glowTex) map.dispose();
        m.dispose();
      }
    });
    this.group.removeFromParent();
  }

  /** Work out where the road's edges are for the stretch in view, for the shaders. */
  private bakeEdges(road: readonly RoadSegment[], dist: number): void {
    const centre = (this.laneCount - 1) / 2;
    const smooth = (a: number, b: number, v: number) => {
      const k = Math.max(0, Math.min(1, (v - a) / (b - a)));
      return k * k * (3 - 2 * k);
    };
    for (let i = 0; i < EDGE_SAMPLES; i++) {
      const D = dist - EDGE_BEHIND + (i / (EDGE_SAMPLES - 1)) * EDGE_SPAN;
      let left = road[0].left;
      let right = road[0].right;
      for (let k = 1; k < road.length; k++) {
        const c = road[k];
        // A lane that ends tapers away after the point where it closes;
        // a lane that opens widens out before the point where it can be used.
        const narrowing = c.left > left || c.right < right;
        const f = narrowing ? smooth(c.d, c.d + TAPER, D) : smooth(c.d - TAPER, c.d, D);
        left += (c.left - left) * f;
        right += (c.right - right) * f;
      }
      this.edgeData[i * 2] = THREE.DataUtils.toHalfFloat((left - 0.5 - centre - this.laneOrigin) * this.t.laneWidth);
      this.edgeData[i * 2 + 1] = THREE.DataUtils.toHalfFloat((right + 0.5 - centre - this.laneOrigin) * this.t.laneWidth);
    }
    this.edges.tEdges.value!.needsUpdate = true;
    this.edges.uEdgeDist.value = dist;
  }

  /** Lane number of the leftmost lane of the corridor (set by the view for each run). */
  laneOrigin = 0;

  update(dist: number, road: readonly RoadSegment[]): void {
    this.bakeEdges(road, dist);
    // Scroll the asphalt.
    this.roadTex.offset.y = (dist / ROAD_TILE) % 1;

    for (let i = 0; i < this.lamps.length; i++) {
      this.lamps[i].position.z = wrapZ(i, LAMP_SPACING, LAMP_COUNT, dist, LAMP_SPACING);
    }

    // Give the real lights to the lamps nearest the bike, fading in and out so
    // nothing pops when a light moves on.
    const lampSpan = LAMP_SPACING * STREET_LIGHTS;
    for (let i = 0; i < STREET_LIGHTS; i++) {
      const light = this.streetLights[i];
      const z = wrapZ(i, LAMP_SPACING, STREET_LIGHTS, dist, LAMP_SPACING);
      light.position.set(0, LAMP_HEIGHT - 1, z);
      const fadeIn = THREE.MathUtils.smoothstep(z, LAMP_SPACING - lampSpan, LAMP_SPACING - lampSpan + 26);
      const fadeOut = 1 - THREE.MathUtils.smoothstep(z, LAMP_SPACING - 16, LAMP_SPACING);
      light.intensity = 85 * fadeIn * fadeOut;
    }

    for (const b of this.buildings) {
      b.mesh.position.z = wrapZ(b.index, this.buildingSpacing, this.buildingCount, dist, 60);
    }
    for (const f of this.farTowers) {
      const z = wrapZ(f.index, FAR_SPACING, FAR_COUNT, dist, 80);
      f.mesh.position.z = z;
      // Towers rise over the horizon as they come into range, so none pops in.
      const far = FAR_SPACING * FAR_COUNT - 80;
      f.mesh.scale.y = f.height * (1 - THREE.MathUtils.smoothstep(-z, far - 160, far)) + 0.001;
    }
    for (let i = 0; i < this.gantries.length; i++) {
      this.gantries[i].position.z = wrapZ(i, GANTRY_SPACING, GANTRY_COUNT, dist, 40);
    }
    this.beacons.opacity = 0.35 + 0.65 * Math.max(0, Math.sin(dist * 0.02 + performance.now() * 0.004));
    this.wet.uRoadDist.value = dist;
  }
}
