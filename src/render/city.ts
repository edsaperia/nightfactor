/**
 * The city beside the road: three layers of towers (a near row that rises out
 * of the top of the frame, a hazy middle row behind it, and the far skyline).
 * Far off, each tower stands at its full height from the start and comes out of
 * the mist: it dissolves in, in a fine stipple, from the haze's colour to its
 * own look (`cityLook.fade`, and `?cityfade=0` for the old towers growing out of
 * the ground).
 *
 * Each tower is put together from a small library of shapes (set-back towers,
 * tapering spires, twin towers joined by sky-bridges, stacked offset modules,
 * round towers with halo rings, exoskeleton towers, a podium with a slab on
 * it) and dressed with lit edges, light strips, floor bands, crowns, antenna
 * clusters and warning beacons, all from one seed, so the city is varied but
 * the same every time.
 *
 * Cost: every layer is merged into a handful of meshes (one per window style,
 * one for structure and neon, one for the blinking beacons). Each vertex knows
 * which slot along the road its tower stands in, and the vertex shader slides
 * the slot along and wraps it round, so the whole layer is a few draw calls
 * however many towers it has. Glow is faked with bright colours and bloom; no
 * lights are added.
 */
import * as THREE from 'three';
import { freeCanvasOnceUploaded } from './freeCanvas';
import { makeRng, pick, rand, range, chance, int, type Rng } from '../sim/rng';
import { applyBend, withBend } from './bend';
import { skyLight } from './skyLight';
import type { SignSet } from './signs';
import { basePalette, hexNum, live, paletteMoved, quietly } from './colors';
import { CITY_RIVER_GLSL, openFromStops, towerHash, towerScale } from './rivers';
import { GATE_LEN, GATE_WIDE, MOUTH_FROM, MOUTH_TO, type Foot } from './curveAway';
import { LEVEL_HEIGHT } from './elevation';
import { COMBOS, comboCode, grafHash, graffitiAtlas, graffitiShader, MURAL_PIECES, pieceUV, SQUARE_PIECES, WIDE_PIECES } from './graffiti';

/** Window cells: one column is this wide and one floor this tall, in metres. */
const CELL = 2.0;
const FLOOR = 3.8;
const TEX_COLS = 32;
const TEX_ROWS = 64;
const TEX_PX = 8;

/**
 * Debug values for the city (in the debug panel, and `battlebike.cityLook` in the console).
 * blur: how much the nearest faces smear as they rush past (0 = never).
 * detail: the fine detail on near faces, mullions, seams, bands and ledges (0 = none).
 */
export const cityLook = {
  blur: 1,
  detail: 1,
  /**
   * fade: metres over which a far tower comes out of the mist, from nothing (where its layer comes into
   * view) to its full look. Its colour starts as the haze's and its lights come up last. 0 = the old towers
   * growing up out of the ground over each layer's `rise` instead (`?cityfade=0`, for comparison).
   */
  fade: 180,
};

/**
 * Shared by every layer: 1 while towers grow out of the ground as they used to (`cityLook.fade` 0), 0 while
 * they fade in from the mist.
 */
const growOld = { value: 0 };

/** Shared by every layer: how far the near faces are smeared this frame (speed times `cityLook.blur`). */
const blurNow = { value: 0 };

/**
 * Shared by every layer: where the city opens out for a river crossing (rivers.ts), as the distances ahead
 * of the bikes where it starts to thin, is gone, starts to come back and is whole again. Far beyond reach
 * with no crossing in view, so every tower stands at exactly its full height.
 */
const NO_RIVER = new THREE.Vector4(1e6, 1e6 + 10, 1e6 + 20, 1e6 + 30);
const riverOpen = { value: NO_RIVER.clone() };

/** A fine, even stipple that does not crawl as a thing moves (interleaved gradient noise, as the near fade in bend.ts). */
const MIST_DITHER = 'fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))';

/**
 * Make a material come out of the mist as the towers do: `fade` 0 is wholly in it (nothing drawn), 1 wholly out
 * (drawn as usual); between, a stipple of it in a colour from the haze's to its own. For a single thing far off
 * that used to grow out of the ground (the river bridges, rivers.ts). Keeps the bend; no extra draw call.
 */
export function fadeFromMist(mat: THREE.Material, fade: { value: number }): void {
  const haze = { value: live.haze.color };
  mat.onBeforeCompile = withBend((shader: THREE.WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, { uMistFade: fade, uMistHaze: haze });
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float uMistFade;\nuniform vec3 uMistHaze;\nvoid main() {')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (uMistFade < 0.999 && uMistFade <= ${MIST_DITHER}) discard;`)
      .replace('#include <fog_fragment>', `#include <fog_fragment>
        if (uMistFade < 0.999) gl_FragColor.rgb = mix(uMistHaze, gl_FragColor.rgb, uMistFade * uMistFade);`);
  });
  mat.needsUpdate = true;
}

/** The city's own seed: the same city every run. */
const CITY_SEED = 99;

/** Window styles, one texture (and one draw call per layer) each. */
const STYLES = ['grid', 'ribbon', 'fins', 'sparse'] as const;
type Style = (typeof STYLES)[number];
/** How often each style is picked: mostly windows and bands of lit floors, fins and dark glass for contrast. */
const STYLE_WEIGHTS: readonly Style[] = ['grid', 'grid', 'grid', 'ribbon', 'ribbon', 'fins', 'sparse'];

/**
 * A colour taken from the palette, remembering how: slot `slot` of the palette
 * (see PALETTE_SLOTS) times `times`, plus `plus` of white. The city is built once in
 * the page's first palette; each vertex also carries its slot, a and b, so the
 * shader can paint it in the live palette instead (the drift, and later runs).
 */
export class SlotColor extends THREE.Color {
  slot = -1;
  times = 1;
  plus = 0;
  static of(slot: number, hex: string): SlotColor {
    const c = new SlotColor(hexNum(hex));
    c.slot = slot;
    return c;
  }
  override multiplyScalar(s: number): this {
    super.multiplyScalar(s);
    this.times *= s;
    this.plus *= s;
    return this;
  }
  override clone(): this {
    const c = new SlotColor(this.r, this.g, this.b) as this;
    c.slot = this.slot;
    c.times = this.times;
    c.plus = this.plus;
    return c;
  }
  override copy(color: THREE.Color): this {
    super.copy(color);
    const from = color as SlotColor;
    this.slot = from.slot ?? -1;
    this.times = from.times ?? 1;
    this.plus = from.plus ?? 0;
    return this;
  }
  /** `k` of the way to white, as Color.lerp toward white does */
  towardWhite(k: number): this {
    this.lerp(WHITE, k);
    this.plus = this.plus * (1 - k) + k;
    this.times *= 1 - k;
    return this;
  }
}
const WHITE = new THREE.Color(1, 1, 1);

/** The palette colours the city uses, in slot order: structure, roofs, the five window colours, the five neons, the streetlights. */
const PALETTE_SLOTS = () => [live.steel, live.roof, ...live.windows, ...live.neon, live.sodium].map((l) => l.color);
const SLOT_WINDOWS = 2;
const SLOT_NEON = 7;
const SLOT_SODIUM = 12;
/** The facade tints: the palette's window colours (each pick takes the same random number as a plain pick). */
const pickTint = (r: Rng): SlotColor => {
  const i = Math.floor(rand(r) * 5);
  return SlotColor.of(SLOT_WINDOWS + i, basePalette().windows[i]);
};
/** Neon for edges, strips and bands: the palette's neon, and its streetlight colour. */
const neonColour = (r: Rng): SlotColor => {
  const i = Math.floor(rand(r) * 6);
  return i < 5 ? SlotColor.of(SLOT_NEON + i, basePalette().neon[i]) : SlotColor.of(SLOT_SODIUM, basePalette().sodium);
};
/**
 * Structure: dark steel, a shade lighter than the night so silhouettes read.
 * Set from the palette when a city is built (the builders copy them into the meshes).
 */
const STEEL = new SlotColor(0x14121c);
const ROOF = new SlotColor(0x0a0810);
const BEACON = new SlotColor(3, 0.25, 0.2);
/** inside a gate's tunnel mouth */
const MOUTH_DARK = new SlotColor(0x030206);

type V3 = [number, number, number];

/** One merged mesh being built: plain arrays, turned into a geometry at the end. */
class Bucket {
  pos: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  pal: number[] = [];
  slot: number[] = [];
  /** 1 for a sky-bridge reaching back to the slot before its own: it goes if either tower makes way (`City.setJoins`) */
  link: number[] = [];
  idx: number[] = [];
  get empty() {
    return this.idx.length === 0;
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aPal', new THREE.Float32BufferAttribute(this.pal, 3));
    g.setAttribute('aSlot', new THREE.Float32BufferAttribute(this.slot, 1));
    g.setAttribute('aLink', new THREE.Float32BufferAttribute(this.link, 1));
    g.setIndex(this.idx);
    return g;
  }
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** How a facade is painted: which window style, what tint, and where in the texture it starts. */
interface Skin {
  style: Style;
  tint: SlotColor;
  u: number;
  v: number;
}

/**
 * Writes the pieces of the towers of one layer into its buckets. Everything is
 * in the layer's frame: x across the road (absolute), y up from the ground,
 * z along the road relative to the tower's slot.
 */
class Builder {
  facades = new Map<Style, Bucket>(STYLES.map((s) => [s, new Bucket()]));
  solid = new Bucket();
  blink = new Bucket();
  /** graffiti at street level (graffiti.ts): the near layer's only */
  graf = new Bucket();
  /** where along the road the tower being built stands (index × spacing) */
  slot = 0;
  /** 1 while building a sky-bridge back to the slot before */
  link = 0;

  /**
   * One quad, corners in order bottom-left, bottom-right, top-right, top-left
   * as seen from outside. `out` points outward; the winding is fixed to match.
   */
  quad(b: Bucket, p: V3[], out: V3, colour: THREE.Color, uvs: number[] = [0, 0, 0, 0, 0, 0, 0, 0]): void {
    if (dot(cross(sub(p[1], p[0]), sub(p[3], p[0])), out) < 0) {
      p = [p[1], p[0], p[3], p[2]];
      uvs = [uvs[2], uvs[3], uvs[0], uvs[1], uvs[6], uvs[7], uvs[4], uvs[5]];
    }
    const base = b.pos.length / 3;
    for (let k = 0; k < 4; k++) {
      b.pos.push(...p[k]);
      b.uv.push(uvs[k * 2], uvs[k * 2 + 1]);
      b.col.push(colour.r, colour.g, colour.b);
      const sc = colour as SlotColor;
      b.pal.push(sc.slot ?? -1, sc.times ?? 1, sc.plus ?? 0);
      b.slot.push(this.slot);
      b.link.push(this.link);
    }
    b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** A wall with windows on it, running from a to b along the ground, from y0 to y1. */
  wall(skin: Skin, a: [number, number], b: [number, number], y0: number, y1: number, out: V3, topA?: [number, number], topB?: [number, number]): void {
    // Texture coordinates count whole textures: one is TEX_COLS windows across and TEX_ROWS floors up.
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) / (CELL * TEX_COLS);
    const ta = topA ?? a;
    const tb = topB ?? b;
    const v0 = y0 / (FLOOR * TEX_ROWS) + skin.v;
    const v1 = y1 / (FLOOR * TEX_ROWS) + skin.v;
    this.quad(
      this.facades.get(skin.style)!,
      [[a[0], y0, a[1]], [b[0], y0, b[1]], [tb[0], y1, tb[1]], [ta[0], y1, ta[1]]],
      out,
      skin.tint,
      [skin.u, v0, skin.u + len, v0, skin.u + len, v1, skin.u, v1],
    );
  }

  /** A block with windows on all four sides and a dark roof. */
  block(skin: Skin, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, underside = false): void {
    this.wall(skin, [x1, z1], [x1, z0], y0, y1, [1, 0, 0]);
    this.wall(skin, [x0, z0], [x0, z1], y0, y1, [-1, 0, 0]);
    this.wall(skin, [x0, z1], [x1, z1], y0, y1, [0, 0, 1]);
    this.wall(skin, [x1, z0], [x0, z0], y0, y1, [0, 0, -1]);
    this.quad(this.solid, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], ROOF);
    if (underside) this.quad(this.solid, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], ROOF);
  }

  /** A plain box in one colour (structure, neon, beacons). */
  box(b: Bucket, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, colour: THREE.Color, underside = true): void {
    this.quad(b, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], colour);
    this.quad(b, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], colour);
    this.quad(b, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], colour);
    this.quad(b, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], colour);
    this.quad(b, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], colour);
    if (underside) this.quad(b, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], colour);
  }

  /** A square-section beam from p to q (braces, bridges, masts). */
  beam(b: Bucket, p: V3, q: V3, thick: number, colour: THREE.Color): void {
    const d = sub(q, p);
    const len = Math.hypot(...d);
    if (len < 1e-3) return;
    const dir: V3 = [d[0] / len, d[1] / len, d[2] / len];
    const ref: V3 = Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let s = cross(dir, ref);
    const sl = Math.hypot(...s);
    s = [(s[0] / sl) * thick / 2, (s[1] / sl) * thick / 2, (s[2] / sl) * thick / 2];
    let t = cross(dir, s);
    const tl = Math.hypot(...t);
    t = [(t[0] / tl) * thick / 2, (t[1] / tl) * thick / 2, (t[2] / tl) * thick / 2];
    const at = (e: V3, i: number, j: number): V3 => [e[0] + s[0] * i + t[0] * j, e[1] + s[1] * i + t[1] * j, e[2] + s[2] * i + t[2] * j];
    const c = [p, q];
    const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    for (let k = 0; k < 4; k++) {
      const [i1, j1] = corners[k];
      const [i2, j2] = corners[(k + 1) % 4];
      const out: V3 = [s[0] * (i1 + i2) + t[0] * (j1 + j2), s[1] * (i1 + i2) + t[1] * (j1 + j2), s[2] * (i1 + i2) + t[2] * (j1 + j2)];
      this.quad(b, [at(c[0], i1, j1), at(c[0], i2, j2), at(c[1], i2, j2), at(c[1], i1, j1)], out, colour);
    }
    this.quad(b, corners.map(([i, j]) => at(q, i, j)), dir, colour);
    this.quad(b, corners.map(([i, j]) => at(p, i, j)), [-dir[0], -dir[1], -dir[2]], colour);
  }

  /**
   * A many-sided tower round (cx, cz): radius r0 at y0 narrowing to r1 at y1.
   * With a skin it has windows; without, it is solid in one colour.
   */
  prism(cx: number, cz: number, sides: number, r0: number, r1: number, y0: number, y1: number, skin: Skin | null, colour = STEEL, cap = true, turn = 0): void {
    const ring = (r: number, y: number) =>
      Array.from({ length: sides }, (_, k) => {
        const a = turn + (k / sides) * Math.PI * 2;
        return [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r] as V3;
      });
    const lo = ring(r0, y0);
    const hi = ring(r1, y1);
    for (let k = 0; k < sides; k++) {
      const n = (k + 1) % sides;
      const mid: V3 = [(lo[k][0] + lo[n][0]) / 2 - cx, 0, (lo[k][2] + lo[n][2]) / 2 - cz];
      if (skin) {
        this.wall(skin, [lo[k][0], lo[k][2]], [lo[n][0], lo[n][2]], y0, y1, mid, [hi[k][0], hi[k][2]], [hi[n][0], hi[n][2]]);
      } else {
        this.quad(this.solid, [lo[k], lo[n], hi[n], hi[k]], mid, colour);
      }
    }
    if (cap && r1 > 0.01) {
      for (let k = 1; k < sides - 1; k++) this.quad(this.solid, [hi[0], hi[k], hi[k + 1], hi[k + 1]], [0, 1, 0], ROOF);
    }
  }

  /** A thin glowing ring floating round a tower (both faces drawn, so it reads from inside and out). */
  halo(b: Bucket, cx: number, cz: number, r: number, y: number, h: number, colour: THREE.Color, sides = 16): void {
    for (let k = 0; k < sides; k++) {
      const a1 = (k / sides) * Math.PI * 2;
      const a2 = ((k + 1) / sides) * Math.PI * 2;
      const p1: V3 = [cx + Math.cos(a1) * r, y, cz + Math.sin(a1) * r];
      const p2: V3 = [cx + Math.cos(a2) * r, y, cz + Math.sin(a2) * r];
      const out: V3 = [Math.cos((a1 + a2) / 2), 0, Math.sin((a1 + a2) / 2)];
      const quad: V3[] = [p1, p2, [p2[0], y + h, p2[2]], [p1[0], y + h, p1[2]]];
      this.quad(b, quad, out, colour);
      this.quad(b, quad, [-out[0], 0, -out[2]], colour);
    }
  }
}

/** Something that is not merged (signs and screens keep their own materials), placed by its slot each frame. */
interface Attachment {
  mesh: THREE.Mesh;
  slot: number;
  y: number;
  z: number;
}

/** The settings of one layer of the city. */
interface LayerSpec {
  /** distance between slots along the road, and how many slots */
  spacing: number;
  count: number;
  /** how far behind the camera a slot goes before it wraps to the far end */
  behind: number;
  /**
   * the old way in (`cityLook.fade` 0): towers rise out of the ground between these distances ahead. The
   * far end is also where a tower starts to come out of the mist now.
   */
  rise: [number, number];
  fog: boolean;
  /** fine detail on faces near the camera (only the near row is close enough to need it) */
  detail: boolean;
  /** windows per texture cell across and up: above 1 makes this layer's windows smaller */
  windowScale: [number, number];
  /** the near row: its towers make way for the joining roads (`City.setJoins`) */
  gaps?: boolean;
  /** the gates the joining roads come out of: placed one by one (`City.setJoins`), not slid along by slot */
  gate?: boolean;
}

/** Up to this many stretches of the near row make way for joining roads at once (each fork has two joining roads). */
const GAPS = 4;
/** The gates: one for each side of the road and each level (0, 1, 2) a road comes out at. */
const GATES = 6;
/** Which of the gates a road on this side at this level comes out of. */
export const gateIndex = (side: number, level: number): number => (side < 0 ? 0 : 3) + Math.max(0, Math.min(2, level));
/** A vertex sent here is drawn nowhere (a tower making way, a gate not in use). */
const GONE = 'transformed = vec3(0.0, -1.0e4, 0.0);';

/**
 * The live palette, for every layer's shaders: the colour of each slot, whether
 * to paint from them (only once the palette has moved off the page's first one,
 * so until then the city draws exactly as it was built), and the remaps that
 * carry the windows lit in the palette's own colours onto the live ones.
 */
const cityPalette = {
  uCityPal: { value: PALETTE_SLOTS() },
  uCityLive: { value: 0 },
  uWinRemap: { value: live.windows.map((l) => l.remap) },
};

/** A facade's window colours (see makeFacadeTexture) as a texture the shader can read, a texel per window. */
function makeCellTexture(cells: Uint8Array): THREE.DataTexture {
  const data = new Uint8Array(TEX_COLS * TEX_ROWS * 4);
  cells.forEach((v, i) => (data[i * 4] = v));
  const tex = new THREE.DataTexture(data, TEX_COLS, TEX_ROWS, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

/** One layer: its merged meshes, its uniforms, and the signs on it. */
class Layer {
  readonly uniforms = {
    uCityDist: { value: 0 },
    uCitySpan: { value: 1 },
    uCityBehind: { value: 0 },
    uCityLift: { value: 0 },
    uCityRise: { value: new THREE.Vector2() },
    /** where this layer's towers are wholly out of the mist, and where they are wholly in it (metres ahead) */
    uCityFade: { value: new THREE.Vector2() },
    uCityGrowOld: growOld,
    uCityHaze: { value: live.haze.color },
    uCityDetail: { value: 0 },
    uCityBlur: blurNow,
    uCityScale: { value: new THREE.Vector2(1, 1) },
    uRiverOpen: riverOpen,
    /** gaps layer: the stretches making way, each (side, from, to, 0) in metres ahead of the bikes (side 0: none) */
    uCityGaps: { value: Array.from({ length: GAPS }, () => new THREE.Vector4()) },
    /** gate layer: each gate's (z of its near face, x of its wall, 1 if in use, 0) */
    uGate: { value: Array.from({ length: GATES }, () => new THREE.Vector4()) },
  };
  readonly attachments: Attachment[] = [];
  constructor(readonly spec: LayerSpec) {
    this.uniforms.uCitySpan.value = spec.spacing * spec.count;
    this.uniforms.uCityBehind.value = spec.behind;
    this.uniforms.uCityRise.value.set(spec.rise[0], spec.rise[1]);
    this.uniforms.uCityScale.value.set(spec.windowScale[0], spec.windowScale[1]);
  }

  /** Set the strength of near-face detail for this frame. */
  setDetail(v: number): void {
    this.uniforms.uCityDetail.value = this.spec.detail ? v : 0;
  }

  /**
   * Where along the road a mesh of this layer's towers can be, in world z (voidCull.ts): the shader puts each slot at
   * cityZ, between `behind` less the span and `behind`, plus the vertex's own z; the mesh's matrix must not turn x or y
   * into z. False where it cannot tell.
   */
  readonly voidSpan = (mesh: THREE.Mesh, out: number[]): boolean => {
    const g = mesh.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    const box = g.boundingBox;
    const e = mesh.matrixWorld.elements;
    if (!box || box.isEmpty() || e[2] !== 0 || e[6] !== 0 || !(e[10] > 0)) return false;
    const span = this.spec.spacing * this.spec.count;
    out[0] = e[10] * (box.min.z + this.spec.behind - span) + e[14];
    out[1] = e[10] * (box.max.z + this.spec.behind) + e[14];
    return true;
  };

  /** Where a slot is along the road now (the same sum the shader does). */
  slotZ(slot: number, dist: number): number {
    const span = this.spec.spacing * this.spec.count;
    return this.spec.behind - ((((slot - dist) % span) + span) % span);
  }

  /** where a tower is wholly in the mist: the far end of the old rise, kept inside the slot's wrap so none pops */
  private get mistEdge(): number {
    return Math.min(this.spec.rise[1], this.spec.spacing * this.spec.count - this.spec.behind - 10);
  }

  /** Set where this layer's towers come out of the mist, from `cityLook.fade`. */
  setFade(band: number): void {
    const edge = this.mistEdge;
    this.uniforms.uCityFade.value.set(edge - Math.max(1, band), edge);
  }

  /** How tall a tower at z stands (the shader's sum): 1 unless towers grow out of the ground the old way. */
  grow(z: number): number {
    if (growOld.value < 0.5) return 1;
    return 1 - THREE.MathUtils.smoothstep(-z, this.spec.rise[0], this.spec.rise[1]);
  }

  /** How far a tower at z is out of the mist (the shader's sum): 0 wholly in it, 1 wholly out. */
  fade(z: number): number {
    if (growOld.value > 0.5) return 1;
    const f = this.uniforms.uCityFade.value;
    return 1 - THREE.MathUtils.smoothstep(-z, f.x, f.y);
  }

  /** Whether a tower in a slot `ahead` metres ahead on the side of x makes way for a joining road (the shader's sum). */
  makesWay(ahead: number, x: number, link = false): boolean {
    if (!this.spec.gaps) return false;
    for (const g of this.uniforms.uCityGaps.value) {
      if (g.x * x <= 0) continue;
      if (ahead >= g.y && ahead <= g.z) return true;
      if (link && ahead - this.spec.spacing >= g.y && ahead - this.spec.spacing <= g.z) return true;
    }
    return false;
  }

  /** Make a material slide this layer's towers along the road (and follow the live palette; `cells`: a facade's window colours). */
  material<M extends THREE.Material>(mat: M, cells?: THREE.Texture, lightsLag = false): M {
    const uniforms = this.uniforms;
    if (this.spec.gaps) mat.defines = { ...mat.defines, CITY_GAPS: '' };
    if (this.spec.gate) mat.defines = { ...mat.defines, CITY_GATE: '' };
    const own = { tCells: { value: cells ?? null }, uHasCells: { value: cells ? 1 : 0 }, uMistLag: { value: lightsLag ? 1 : 0 } };
    mat.onBeforeCompile = (shader) => {
      applyBend(shader as never, mat);
      Object.assign(shader.uniforms, uniforms, cityPalette, own, skyLight);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <color_vertex>',
          `#include <color_vertex>
          #ifdef USE_COLOR
          // Painted from the live palette once it has moved (slot, times a, plus b of white).
          if (uCityLive > 0.5 && aPal.x > -0.5) vColor.rgb = uCityPal[int(aPal.x + 0.5)] * aPal.y + aPal.z;
          #endif`,
        )
        .replace(
          'void main() {',
          `attribute float aSlot;
          attribute vec3 aPal;
          uniform vec3 uCityPal[13];
          uniform float uCityLive;
          uniform float uCityDist;
          uniform float uCitySpan;
          uniform float uCityBehind;
          uniform float uCityLift;
          uniform vec2 uCityRise;
          uniform vec2 uCityFade;
          uniform float uCityGrowOld;
          uniform vec2 uCityScale;
          varying vec2 vCityCell;
          varying float vCityDepth;
          varying vec3 vCityView;
          varying float vCityFade;
          ${CITY_RIVER_GLSL}
          #ifdef CITY_GATE
          uniform vec4 uGate[${GATES}];
          #endif
          #ifdef CITY_GAPS
          attribute float aLink;
          uniform vec4 uCityGaps[${GAPS}];
          /** whether the tower whose slot is this far ahead, on the side of x, makes way for a joining road (Layer.makesWay) */
          bool cityMakesWay(float ahead, float x) {
            for (int i = 0; i < ${GAPS}; i++) {
              vec4 g = uCityGaps[i];
              if (g.x * x <= 0.0) continue;
              if (ahead >= g.y && ahead <= g.z) return true;
              float before = ahead - ${this.spec.spacing.toFixed(1)};
              if (aLink > 0.5 && before >= g.y && before <= g.z) return true;
            }
            return false;
          }
          #endif
          void main() {
            vCityCell = uv * uCityScale * vec2(${TEX_COLS.toFixed(1)}, ${TEX_ROWS.toFixed(1)});`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          {
            #ifdef CITY_GATE
            // A gate stands where its joining road needs it (City.setJoins), its wall facing the road at x = 0 as built.
            vec4 cityGate = uGate[int(aSlot + 0.5)];
            float cityZ = cityGate.x;
            transformed.x += cityGate.y;
            #else
            // Slide the tower's slot along the road and wrap it round, as wrapZ (uneven.ts) does for single meshes.
            float cityZ = uCityBehind - mod(aSlot - uCityDist, uCitySpan);
            #endif
            // Far off a tower stands at its full height and comes out of the mist (the fragment shader), the same
            // for the whole tower, so no line moves up or along it. The old way it grew out of the ground instead.
            float grow = mix(1.0, 1.0 - smoothstep(uCityRise.x, uCityRise.y, -cityZ), uCityGrowOld);
            vCityFade = mix(1.0 - smoothstep(uCityFade.x, uCityFade.y, -cityZ), 1.0, uCityGrowOld);
            // Towers near a river crossing stand lower or are gone, each by its own share (rivers.ts); 1 with none in view.
            grow *= riverTowerScale(-cityZ, aSlot, position.x);
            transformed.y = transformed.y * max(grow, 0.001) + uCityLift;
            // A tower wholly gone is sunk out of sight under the water, not left as a flat roof on the ground (seen
            // from high over an open drawbridge's gap, where the camera rises: drawbridge.ts).
            if (grow < 0.002) transformed.y -= 400.0;
            transformed.z += cityZ;
            #ifdef CITY_GATE
            if (cityGate.z < 0.5) ${GONE}
            #endif
            #ifdef CITY_GAPS
            if (cityMakesWay(-cityZ, position.x)) ${GONE}
            #endif
          }`,
        )
        .replace('#include <project_vertex>', '#include <project_vertex>\n          vCityDepth = -mvPosition.z;\n          vCityView = mvPosition.xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          'void main() {',
          `uniform float uCityDetail;
          uniform float uCityBlur;
          uniform vec2 uCityScale;
          varying vec2 vCityCell;
          varying float vCityDepth;
          varying vec3 vCityView;
          varying float vCityFade;
          uniform vec3 uCityHaze;
          uniform float uMistLag;
          /** how far out of the mist: the beacons only start once their tower is half out, so none floats ahead of it */
          float cityMist() { return uMistLag > 0.5 ? clamp(vCityFade * 2.0 - 1.0, 0.0, 1.0) : vCityFade; }
          float cityHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          uniform float uCityLive;
          uniform float uHasCells;
          uniform sampler2D tCells;
          uniform mat3 uWinRemap[5];
          uniform vec4 uSkyRim;
          uniform vec3 uSkyLightView;
          #ifdef USE_MAP
          /** The facade at uv; a window lit in one of the palette's colours carried onto the live one. */
          vec4 cityTap(vec2 uv) {
            vec4 t = texture2D(map, uv);
            if (uCityLive > 0.5 && uHasCells > 0.5) {
              int k = int(texture2D(tCells, uv).r * 255.0 + 0.5);
              if (k > 0) t.rgb = uWinRemap[k - 1] * t.rgb;
            }
            return t;
          }
          #endif
          void main() {
            // Out of the mist: a fine stipple (interleaved gradient noise, as the near fade in bend.ts), so a tower
            // half out of it shows the sky through it and never stands as a hard silhouette against it.
            if (vCityFade < 0.999) {
              if (cityMist() <= ${MIST_DITHER}) discard;
            }`,
        )
        .replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
          {
            // Faces running along the road smear as they rush past close by: an average of taps along the face
            // (along the road), dithered so the taps don't show. Faces that look at you don't streak.
            vec3 faceNormal = normalize(cross(dFdx(vCityView), dFdy(vCityView)));
            float alongRoad = 1.0 - smoothstep(0.35, 0.75, abs(faceNormal.z));
            float smear = uCityBlur * alongRoad * (1.0 - smoothstep(12.0, 75.0, vCityDepth));
            vec2 mapUv = vMapUv * uCityScale;
            vec4 tex;
            if (smear > 0.02) {
              float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
              tex = vec4(0.0);
              for (int i = 0; i < 5; i++) {
                float k = (float(i) + jitter) / 5.0 - 0.5;
                tex += cityTap(mapUv + vec2(k * smear * 3.5 * uCityScale.x / ${TEX_COLS.toFixed(1)}, 0.0));
              }
              tex /= 5.0;
            } else {
              tex = cityTap(mapUv);
            }
            // Fine detail on near faces, fading out with distance and as the face smears.
            float near = uCityDetail * (1.0 - smoothstep(30.0, 110.0, vCityDepth)) * (1.0 - smear);
            if (near > 0.01) {
              vec2 c = vCityCell;
              float lit = max(tex.r, max(tex.g, tex.b));
              // Each window split into two panes, with a transom near the top.
              float pane = fract(c.x * 2.0);
              float paneLine = 1.0 - smoothstep(0.04, 0.04 + fwidth(c.x * 2.0), min(pane, 1.0 - pane));
              float transom = 1.0 - smoothstep(0.03, 0.03 + fwidth(c.y), abs(fract(c.y) - 0.74));
              tex.rgb *= 1.0 - 0.8 * max(paneLine, transom) * near;
              // Tone that varies across the face, panel by panel, so no big area is flat.
              vec2 block = floor(c / vec2(4.0, 3.0));
              float tone = mix(0.6, 1.25, cityHash(block));
              tex.rgb *= mix(1.0, tone, near);
              // Panel seams every four windows, and faint sheen on dark glass.
              float seam = 1.0 - smoothstep(0.02, 0.02 + fwidth(c.x * 0.25), min(fract(c.x * 0.25), 1.0 - fract(c.x * 0.25)));
              float sheen = cityHash(block + 17.0) * 0.09 * (1.0 - lit) * fract(c.y / 3.0);
              tex.rgb += (seam * 0.05 + sheen) * near;
              // Every eighth floor a recessed band with a lit lip; now and then a ledge along the foot of a floor.
              float floorIn8 = fract(c.y / 8.0) * 8.0;
              float recess = step(floorIn8, 1.0);
              tex.rgb *= 1.0 - 0.75 * recess * near;
              float lip = 1.0 - smoothstep(0.03, 0.03 + fwidth(c.y), abs(floorIn8 - 1.0));
              float ledgeRow = step(0.82, cityHash(vec2(floor(c.y), floor(c.x / 9.0))));
              float ledge = ledgeRow * (1.0 - smoothstep(0.05, 0.05 + fwidth(c.y), fract(c.y)));
              tex.rgb += (lip * 0.35 + ledge * 0.14) * near;
            }
            diffuseColor *= tex;
          }
          #endif`,
        )
        .replace(
          '#include <opaque_fragment>',
          `// Light from the horizon (src/render/sky.ts): it catches the roofs and grazes the faces running along
          // the road, more of it higher up. Skipped while the sky is off.
          if (uSkyRim.a > 0.0) {
            vec3 skyN = normalize(cross(dFdx(vCityView), dFdy(vCityView)));
            vec3 skyL = normalize(uSkyLightView);
            float graze = (1.0 - abs(skyN.z)) * max(0.0, 0.35 + dot(skyN.xz, normalize(skyL.xz + vec2(0.0, -0.001))) * 0.65);
            float roof = smoothstep(0.6, 0.9, skyN.y);
            float high = smoothstep(14.0, 95.0, vCityView.y + 3.0);
            outgoingLight += uSkyRim.rgb * uSkyRim.a * (graze * high * 0.16 + roof * 0.22);
          }
          #include <opaque_fragment>`,
        )
        .replace(
          '#include <fog_fragment>',
          `#include <fog_fragment>
          // And its colour comes from the haze's: the walls first, the lit windows and neon last.
          if (vCityFade < 0.999) gl_FragColor.rgb = mix(uCityHaze, gl_FragColor.rgb, cityMist() * cityMist());`,
        );
    };
    return mat;
  }

  update(dist: number, here: number, river: readonly [number, number, number, number] | null): void {
    const span = this.spec.spacing * this.spec.count;
    // Kept small on the CPU, so the shader's sum stays exact on long runs.
    this.uniforms.uCityDist.value = ((dist % span) + span) % span;
    this.uniforms.uCityLift.value = -here;
    // Signs and screens on a tower show once it is wholly out of the mist (by then, with the usual band, the fog
    // has them in the haze's colour too, so they come in unseen), and stand lower with it by a river.
    for (const a of this.attachments) {
      const z = this.slotZ(a.slot, dist);
      let g = this.grow(z);
      if (river) g *= towerScale(openFromStops(-z, river), towerHash(a.slot, a.mesh.position.x));
      a.mesh.position.z = z + a.z;
      a.mesh.position.y = a.y * g - here;
      a.mesh.visible = g > 0.98 && this.fade(z) > 0.98 && !this.makesWay(-z, a.mesh.position.x);
    }
  }
}

/**
 * The window textures: dark glass with lit windows, in near-white so a tint can colour them.
 * One window in ten is lit in one of the palette's window colours; `cells` records which
 * (1 to 5, 0 for none) for each window, so the shader can carry it onto the live palette.
 */
function makeFacadeTexture(style: Style, seed: number, cells: Uint8Array, again = false): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = TEX_COLS * TEX_PX;
  c.height = TEX_ROWS * TEX_PX;
  const g = c.getContext('2d')!;
  g.fillStyle = '#06040b';
  g.fillRect(0, 0, c.width, c.height);
  const r = makeRng(seed);
  const lights = ['#fff3dc', '#ffe6c0', '#e4f8ff', '#fff3dc', '#ffe4f6'];
  const accents = basePalette().windows;
  /** the window colour picked last: 0 for a plain light, 1 to 5 for the palette's window colours */
  let accent = 0;
  const light = () => {
    if (chance(r, 0.9)) {
      accent = 0;
      return pick(r, lights);
    }
    const i = Math.floor(rand(r) * accents.length);
    accent = i + 1;
    return accents[i];
  };
  /** Note which window colour fills cells x0..x1-1 of rows y0..y1-1 (rows counted from the top). */
  const mark = (x0: number, x1: number, y0: number, y1: number) => {
    for (let y = Math.max(0, y0); y < Math.min(TEX_ROWS, y1); y++) {
      for (let x = Math.max(0, x0); x < Math.min(TEX_COLS, x1); x++) cells[(TEX_ROWS - 1 - y) * TEX_COLS + x] = accent;
    }
  };
  const P = TEX_PX;
  /** Unlit glass: faint, but enough that the grid of windows reads. */
  const glass = (x: number, y: number) => {
    g.fillStyle = '#8f9cc4';
    g.globalAlpha = 0.16;
    g.fillRect(x * P + 2, y * P + 2, P - 3, P - 4);
  };
  /** A floor with lit rooms in runs, the rest dark glass. */
  const floor = (y: number, litShare: number) => {
    let x = 0;
    while (x < TEX_COLS) {
      const run = int(r, 1, 6);
      const lit = chance(r, litShare);
      const colour = light();
      const colourAccent = accent;
      const alpha = range(r, 0.6, 1);
      for (let k = 0; k < run && x < TEX_COLS; k++, x++) {
        if (!lit) {
          glass(x, y);
          continue;
        }
        g.fillStyle = colour;
        g.globalAlpha = alpha * range(r, 0.8, 1);
        g.fillRect(x * P + 2, y * P + 2, P - 3, P - 4);
        accent = colourAccent;
        mark(x, x + 1, y, y + 1);
      }
    }
  };
  if (style === 'grid') {
    for (let y = 0; y < TEX_ROWS; y++) floor(y, chance(r, 0.2) ? 0.05 : range(r, 0.2, 0.6));
  } else if (style === 'ribbon') {
    // Whole floors lit in runs, with dark floors between: bands of light that read at a glance.
    let y = 0;
    while (y < TEX_ROWS) {
      const run = int(r, 2, 9);
      for (let k = 0; k < run && y < TEX_ROWS; k++, y++) {
        let x = 0;
        while (x < TEX_COLS) {
          const seg = int(r, 3, 12);
          g.fillStyle = light();
          g.globalAlpha = chance(r, 0.15) ? 0.08 : range(r, 0.5, 1);
          g.fillRect(x * P, y * P + 2, seg * P, P - 4);
          mark(x, x + seg, y, y + 1);
          x += seg;
        }
      }
      y += int(r, 1, 4);
    }
  } else if (style === 'fins') {
    // Tall thin vertical slots of light between dark fins.
    for (let x = 0; x < TEX_COLS; x++) {
      let y = 0;
      while (y < TEX_ROWS) {
        const lit = int(r, 3, 18);
        const gap = int(r, 1, 8);
        if (chance(r, 0.7)) {
          g.fillStyle = light();
          g.globalAlpha = range(r, 0.4, 0.9);
          g.fillRect(x * P + 3, y * P, 2, lit * P);
          mark(x, x + 1, y, y + lit);
        }
        y += lit + gap;
      }
    }
  } else {
    // Dark glass, a few lit rooms.
    for (let y = 0; y < TEX_ROWS; y++) floor(y, 0.07);
  }
  g.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.anisotropy = 4;
  if (!again) freeCanvasOnceUploaded(tex, false, () => makeFacadeTexture(style, seed, cells.slice(), true));
  return tex;
}

/** How much detail a layer's towers get. */
interface Detail {
  /** brightness of facades */
  facade: number;
  /** brightness of neon */
  neon: number;
  /** size of a warning beacon */
  beacon: number;
  /** thickness of lit edges and strips (further layers need thicker ones to read) */
  line: number;
  /** add face strips, piping and floor bands, not just edges and crowns */
  rich: boolean;
}

/** Room a tower has: from `inner` (the side nearest the road) out to `outer`, z from -depth/2 to depth/2. */
interface Plot {
  side: number;
  inner: number;
  outer: number;
  depth: number;
  height: number;
}

/** What a finished tower offers to things placed on it later. */
interface Built {
  /** the wall facing the road: its x, and z extent, up to this height */
  roadWall: { x: number; z0: number; z1: number; top: number };
  /** a face pointing down the road (toward you as you approach), for a screen */
  front: { x0: number; x1: number; z: number; y0: number; y1: number } | null;
  /** the main shaft, for sky-bridges to the next slot */
  shaft: { x0: number; x1: number; z0: number; z1: number; top: number };
  /** its podium, a solid block from the ground up (for a joining road to start behind), or null */
  foot: { x0: number; x1: number; z0: number; z1: number } | null;
}

/** Graffiti on the near towers' walls: this far up at most, metres (the shop signs start at 6 m, so it never covers one). */
const GRAF_TOP = 5.6;
/**
 * The near towers' pieces (Ed, 2026-12-12: "Graffiti should be larger ... They can also rotate slightly so they're not all
 * straight"): wide ones this tall (twice as long), square ones this big, metres; turned up to `tilt` radians either way
 * (murals `muralTilt`), by a hash of the place (so the dice, and the pieces' places, are as before).
 */
export const GRAF_WALL = { wide: [1.6, 2.6] as const, square: [2.0, 3.0] as const, tilt: 0.14, muralTilt: 0.05 };

/**
 * Spray the wall a tower turns to the road (graffiti.ts): now and then a mural on a long wall, and a run of tags,
 * throw-ups, stencils and stickers along it at street level, from the graffiti's own dice. Never above GRAF_TOP, so
 * never over a sign, and only on the tower's own wall, so never on the road.
 */
function sprayWall(B: Builder, wall: Built['roadWall'], side: number, r: Rng): void {
  if (!chance(r, 0.62)) return;
  const top = Math.min(GRAF_TOP, wall.top - 0.4);
  if (top < 2) return;
  // Just proud of the wall, toward the road.
  const x = wall.x - side * 0.06;
  /** A piece `w` by `h` with its lower left (as read from the road) at z, y0, turned `tilt` on the wall about its middle. */
  const piece = (index: number, z: number, w: number, y0: number, h: number, tilt: number) => {
    const [u0, v0, u1, v1] = pieceUV(index);
    // Read from the road: its right is down the road (larger z) on the right-hand side, up it on the left.
    const s = side > 0 ? 1 : -1;
    const zc = z + w / 2;
    const yc = y0 + h / 2;
    const cos = Math.cos(tilt);
    const sin = Math.sin(tilt);
    const at = (du: number, dv: number): V3 => [x, yc + du * sin + dv * cos, zc + s * (du * cos - dv * sin)];
    const colour = new THREE.Color(comboCode(int(r, 0, COMBOS.length)), 0, 0);
    B.quad(B.graf, [at(-w / 2, -h / 2), at(w / 2, -h / 2), at(w / 2, h / 2), at(-w / 2, h / 2)], [-side, 0, 0], colour, [u0, v0, u1, v0, u1, v1, u0, v1]);
  };
  /** how tall and long a piece turned `tilt` stands */
  const turned = (w: number, h: number, tilt: number) => [w * Math.abs(Math.cos(tilt)) + h * Math.abs(Math.sin(tilt)), w * Math.abs(Math.sin(tilt)) + h * Math.abs(Math.cos(tilt))];
  let z = wall.z0 + range(r, 0.6, 3);
  const end = wall.z1 - 0.6;
  if (end - z > 11 && top > 4.6 && chance(r, 0.2)) {
    const tilt = (grafHash(wall.x, z, 1) * 2 - 1) * GRAF_WALL.muralTilt;
    let w = Math.min(end - z, 2 * (top - 0.3), range(r, 9.5, 11));
    // turned, it still stands inside the wall's height and length
    const [len, tall] = turned(w, w / 2, tilt);
    w *= Math.min(1, (end - z) / len, (top - 0.3) / tall);
    const [l2, t2] = turned(w, w / 2, tilt);
    piece(pick(r, MURAL_PIECES), z + (l2 - w) / 2, w, 0.3 + (t2 - w / 2) / 2, w / 2, tilt);
    z += l2 + range(r, 1, 4);
  }
  while (z < end - 1.2) {
    const wide = chance(r, 0.65);
    const h = wide ? range(r, GRAF_WALL.wide[0], GRAF_WALL.wide[1]) : range(r, GRAF_WALL.square[0], GRAF_WALL.square[1]);
    const w = wide ? h * 2 : h;
    const tilt = (grafHash(wall.x, z, 2) * 2 - 1) * GRAF_WALL.tilt;
    const [len, tall] = turned(w, h, tilt);
    if (z + len > end) break;
    const y0 = Math.min(range(r, 0.3, 1.2), top - tall);
    if (y0 < 0.15) break;
    piece(pick(r, wide ? WIDE_PIECES : SQUARE_PIECES), z + (len - w) / 2, w, y0 + (tall - h) / 2, h, tilt);
    z += len + range(r, 0.8, 6);
  }
}

/** The near towers' graffiti: the atlas, unlit and dimmed as paint in the street's light, slid along with its towers. */
function graffitiMaterial(layer: Layer, fog: boolean): THREE.Material {
  const mat = layer.material(
    new THREE.MeshBasicMaterial({
      map: graffitiAtlas(), color: new THREE.Color(0.75, 0.75, 0.75), alphaTest: 0.5, fog,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }),
  );
  // The atlas is read as the graffiti reads it (before the city's own facade sampling, which then finds no map to read).
  // (The city's own hook, run second, applies the bend.)
  const before = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    graffitiShader(shader, false);
    before.call(mat, shader, renderer);
  };
  mat.customProgramCacheKey = () => 'city-graffiti';
  return mat;
}

/** Builds towers into one layer. */
class TowerMaker {
  /** each tower has one accent colour, and now and then a second */
  private accent = new SlotColor();
  private second = new SlotColor();
  constructor(private B: Builder, private r: Rng, private d: Detail) {}

  skin(): Skin {
    const r = this.r;
    const tint = pickTint(r).towardWhite(range(r, 0.05, 0.3));
    tint.multiplyScalar(this.d.facade * range(r, 0.8, 1.1));
    return { style: pick(r, STYLE_WEIGHTS), tint, u: int(r, 0, TEX_COLS) / TEX_COLS, v: int(r, 0, TEX_ROWS) / TEX_ROWS };
  }

  neon(scale = 1): SlotColor {
    return (chance(this.r, 0.8) ? this.accent : this.second).clone().multiplyScalar(this.d.neon * scale);
  }

  /** Glowing strips up the four vertical edges of a block. */
  edges(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, colour: THREE.Color): void {
    const t = this.d.line;
    for (const x of [x0, x1]) {
      for (const z of [z0, z1]) {
        const sx = x === x0 ? -1 : 1;
        const sz = z === z0 ? -1 : 1;
        this.B.box(this.B.solid, x - (sx < 0 ? t : 0) - t * 0.2, x + (sx > 0 ? t : 0) + t * 0.2, y0, y1, z - (sz < 0 ? t : 0) - t * 0.2, z + (sz > 0 ? t : 0) + t * 0.2, colour, false);
      }
    }
  }

  /** A glowing band right round a block at height y. */
  band(x0: number, x1: number, z0: number, z1: number, y: number, h: number, colour: THREE.Color): void {
    const o = this.d.line * 0.8;
    this.B.box(this.B.solid, x0 - o, x1 + o, y, y + h, z0 - o, z1 + o, colour);
  }

  /** A blinking red warning light. */
  beacon(x: number, y: number, z: number, size = this.d.beacon): void {
    this.B.box(this.B.blink, x - size / 2, x + size / 2, y, y + size, z - size / 2, z + size / 2, BEACON);
  }

  /** A cluster of antennas on a roof. */
  antennas(cx: number, cz: number, spread: number, top: number, tall: number): void {
    const r = this.r;
    const n = int(r, 2, 5);
    for (let k = 0; k < n; k++) {
      const x = cx + range(r, -spread, spread);
      const z = cz + range(r, -spread, spread);
      const h = tall * range(r, 0.35, 1);
      const th = Math.max(0.35, this.d.line * 0.9) * (k === 0 ? 1.6 : 1);
      this.B.box(this.B.solid, x - th / 2, x + th / 2, top, top + h, z - th / 2, z + th / 2, STEEL);
      if (k === 0 || chance(r, 0.5)) this.beacon(x, top + h, z);
    }
  }

  /** The top of a tower: a ring, antennas, a lit lantern, or a spike. */
  crown(cx: number, cz: number, w: number, dz: number, top: number): number {
    const r = this.r;
    const choice = range(r, 0, 1);
    if (choice < 0.28) {
      // A glowing halo ring floating over the roof on a short core.
      const rad = Math.max(w, dz) * range(r, 0.55, 0.75);
      const core = Math.min(w, dz) * 0.3;
      const lift = range(r, 4, 10);
      this.B.box(this.B.solid, cx - core / 2, cx + core / 2, top, top + lift + 3, cz - core / 2, cz + core / 2, STEEL);
      this.B.halo(this.B.solid, cx, cz, rad, top + lift, this.d.line * 1.6, this.neon(1.4));
      if (chance(r, 0.5)) this.B.halo(this.B.solid, cx, cz, rad * 0.75, top + lift + 4, this.d.line * 1.2, this.neon(1.2));
      this.antennas(cx, cz, core * 0.3, top + lift + 3, range(r, 8, 22));
      return top + lift + 3;
    }
    if (choice < 0.55) {
      this.antennas(cx, cz, Math.min(w, dz) * 0.3, top, range(r, 10, 30));
      return top;
    }
    if (choice < 0.8) {
      // A lit lantern: a smaller glowing box with a dark cap.
      const lw = w * range(r, 0.45, 0.7);
      const ld = dz * range(r, 0.45, 0.7);
      const lh = range(r, 4, 9);
      const glow = this.neon(0.9);
      this.B.box(this.B.solid, cx - lw / 2, cx + lw / 2, top, top + lh, cz - ld / 2, cz + ld / 2, glow);
      this.B.box(this.B.solid, cx - lw / 2 - 0.5, cx + lw / 2 + 0.5, top + lh, top + lh + 1.2, cz - ld / 2 - 0.5, cz + ld / 2 + 0.5, STEEL);
      if (chance(r, 0.5)) this.antennas(cx, cz, lw * 0.2, top + lh + 1.2, range(r, 6, 16));
      return top + lh;
    }
    // A spike.
    const h = range(r, 20, 50);
    this.B.prism(cx, cz, 4, Math.min(w, dz) * 0.18, 0.15, top, top + h, null, STEEL, false, Math.PI / 4);
    this.beacon(cx, top + h, cz);
    return top + h;
  }

  /** Dressing for a block that faces the road: face strips, piping, bands. */
  dress(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, side: number): void {
    const r = this.r;
    const line = this.d.line;
    if (chance(r, 0.45)) this.edges(x0, x1, y0, y1, z0, z1, this.neon());
    if (!this.d.rich) {
      if (chance(r, 0.3)) this.band(x0, x1, z0, z1, y0 + (y1 - y0) * range(r, 0.3, 0.95), line * 1.4, this.neon());
      return;
    }
    // Vertical light strips on the wall facing the road.
    if (chance(r, 0.2)) {
      const roadX = side < 0 ? x1 : x0;
      const colour = this.neon();
      const n = int(r, 1, 3);
      const start = range(r, z0 + 1.5, Math.max(z0 + 1.5, z1 - 1.5 - n * 2.4));
      for (let k = 0; k < n; k++) {
        const z = start + k * range(r, 1.4, 2.6);
        if (z > z1 - 0.5) break;
        const top = y0 + (y1 - y0) * range(r, 0.5, 1);
        this.B.box(this.B.solid, roadX - (side > 0 ? line : 0) - 0.05, roadX + (side < 0 ? line : 0) + 0.05, y0, top, z - line / 2, z + line / 2, colour, false);
      }
    }
    // And on the face that looks down the road at you.
    if (chance(r, 0.25)) {
      const colour = this.neon();
      const n = int(r, 1, 3);
      const start = range(r, x0 + 1, Math.max(x0 + 1, x1 - 1 - n * 1.6));
      for (let k = 0; k < n; k++) {
        const x = start + k * 1.4;
        if (x > x1 - 0.5) break;
        this.B.box(this.B.solid, x - line / 2, x + line / 2, y0, y0 + (y1 - y0) * range(r, 0.4, 0.95), z1, z1 + line, colour, false);
      }
    }
    // Floor bands right round it.
    if (chance(r, 0.35)) {
      const colour = this.neon();
      const n = int(r, 1, 3);
      for (let k = 0; k < n; k++) this.band(x0, x1, z0, z1, y0 + (y1 - y0) * range(r, 0.25, 0.97), line * 1.6, colour);
    }
  }

  /**
   * A gate for a joining road (curveAway.ts): a block GATE_LEN long, its wall facing the road at x = 0 and its near face
   * at z = 0, reaching GATE_WIDE away from the road, with a tower set back on it; in that wall the tunnel mouth a road at
   * height y comes out of, dark inside with a row of tunnel lamps, framed in the tower's neon.
   */
  gate(s: number, y: number): void {
    const r = this.r;
    const B = this.B;
    const span = (u0: number, u1: number): [number, number] => (s > 0 ? [u0, u1] : [-u1, -u0]);
    this.accent.copy(neonColour(r));
    this.second.copy(neonColour(r));
    const top = y + 7.2;
    const lowH = Math.max(top + range(r, 8, 16), range(r, 26, 38));
    const body = span(0, GATE_WIDE);
    B.block(this.skin(), body[0], body[1], 0, lowH, -GATE_LEN, 0);
    this.dress(body[0], body[1], 0, lowH, -GATE_LEN, 0, s);
    this.band(body[0], body[1], -GATE_LEN, 0, lowH - 0.6, this.d.line * 1.6, this.neon());
    // A tower on it, set back from the road.
    const H = range(r, 80, 170);
    const t = span(range(r, 3, 7), GATE_WIDE - range(r, 0, 3));
    const tz: [number, number] = [-GATE_LEN + range(r, 2, 7), -range(r, 2, 7)];
    B.block(this.skin(), t[0], t[1], lowH, H, tz[0], tz[1]);
    this.dress(t[0], t[1], lowH, H, tz[0], tz[1], s);
    this.crown((t[0] + t[1]) / 2, (tz[0] + tz[1]) / 2, t[1] - t[0], tz[1] - tz[0], H);
    // The mouth: dark, a hair proud of the wall (so the road behind the wall's plane is hidden, the road out of it seen).
    const bottom = y > 0 ? y - 4.6 : 0;
    const z0 = -MOUTH_TO;
    const z1 = -MOUTH_FROM;
    const panel = span(-0.16, -0.04);
    B.box(B.solid, panel[0], panel[1], bottom, top, z0, z1, MOUTH_DARK, false);
    const frame = this.neon(1.3);
    const f = span(-0.4, -0.12);
    const w = 0.45;
    B.box(B.solid, f[0], f[1], top, top + w, z0 - w, z1 + w, frame);
    B.box(B.solid, f[0], f[1], bottom, top, z0 - w, z0, frame);
    B.box(B.solid, f[0], f[1], bottom, top, z1, z1 + w, frame);
    // Tunnel lamps along the top inside, in the streetlights' colour.
    const lamp = SlotColor.of(SLOT_SODIUM, basePalette().sodium).multiplyScalar(1.4);
    const l = span(-0.24, -0.1);
    for (let z = z0 + 1.6; z < z1 - 1; z += 3.2) B.box(B.solid, l[0], l[1], top - 1.1, top - 0.8, z - 0.55, z + 0.55, lamp);
  }

  /** Builds one tower on a plot, from the library of shapes. Returns what it offers to signs and bridges. */
  tower(p: Plot, low = false): Built {
    const r = this.r;
    const B = this.B;
    const s = p.side;
    // x from the road outward: u = 0 is the edge of the plot nearest the road.
    const X = (u: number) => s * (p.inner + u);
    const span = (u0: number, u1: number): [number, number] => {
      const a = X(u0);
      const b = X(u1);
      return a < b ? [a, b] : [b, a];
    };
    const roomU = p.outer - p.inner;
    const H = p.height;
    const kinds = ['setback', 'spire', 'twin', 'stack', 'round', 'exo', 'slab'] as const;
    const kind = low ? 'podium' : pick(r, kinds);
    this.accent.copy(neonColour(r));
    this.second.copy(neonColour(r));

    // Most towers stand on a podium that comes up to the road: shops at street level.
    const podiumH = range(r, 8, 18);
    const podiumW = Math.min(roomU, range(r, 18, 30));
    const podiumD = p.depth * range(r, 0.8, 1);
    const hasPodium = low || chance(r, 0.6);
    const pod = { x: span(0, podiumW), z0: -podiumD / 2, z1: podiumD / 2 };
    if (hasPodium) {
      B.block(this.skin(), pod.x[0], pod.x[1], 0, podiumH, pod.z0, pod.z1);
      if (this.d.rich) {
        // A strip of shopfront light along the street.
        this.band(pod.x[0], pod.x[1], pod.z0, pod.z1, podiumH - 1.2, this.d.line * 1.3, this.neon());
      }
    }
    const base = hasPodium ? podiumH : 0;
    // The main shaft sits back from the road a little when there is a podium.
    const setIn = hasPodium ? range(r, 0, 5) : 0;
    const shaftW = Math.min(roomU - setIn, range(r, 14, 26));
    const shaftD = Math.min(p.depth, range(r, 14, p.depth));
    const sx = span(setIn, setIn + shaftW);
    const sz = [-shaftD / 2 + range(r, -1, 1) * (p.depth - shaftD) / 2, 0] as [number, number];
    sz[1] = sz[0] + shaftD;
    let built: Built = {
      roadWall: { x: hasPodium ? X(0) : X(setIn), z0: hasPodium ? pod.z0 : sz[0], z1: hasPodium ? pod.z1 : sz[1], top: hasPodium ? podiumH : H },
      front: null,
      shaft: { x0: sx[0], x1: sx[1], z0: sz[0], z1: sz[1], top: H },
      foot: hasPodium ? { x0: pod.x[0], x1: pod.x[1], z0: pod.z0, z1: pod.z1 } : null,
    };
    const centre = (a: [number, number]) => (a[0] + a[1]) / 2;

    if (kind === 'podium') {
      // A low block between towers: a gap in the wall that lets the towers behind show.
      built.shaft.top = 0;
      built.front = null;
      return built;
    }

    if (kind === 'setback') {
      // Tiers, each narrower than the one below, stepping back from the road.
      const tiers = int(r, 3, 5);
      let y = base;
      let u0 = setIn;
      let u1 = setIn + shaftW;
      let z0 = sz[0];
      let z1 = sz[1];
      const skin = this.skin();
      const ledge = this.neon();
      for (let k = 0; k < tiers; k++) {
        const top = k === tiers - 1 ? H : y + (H - y) * range(r, 0.35, 0.55);
        const x = span(u0, u1);
        B.block(k % 2 && chance(r, 0.4) ? this.skin() : skin, x[0], x[1], y, top, z0, z1);
        if (k === 0) built.front = { x0: x[0], x1: x[1], z: z1, y0: y, y1: top };
        this.dress(x[0], x[1], y, top, z0, z1, s);
        this.band(x[0], x[1], z0, z1, top - 0.6, this.d.line * 1.6, ledge);
        y = top;
        const du = (u1 - u0) * range(r, 0.12, 0.25);
        u0 += du;
        u1 -= du * range(r, 0, 0.5);
        const dz = (z1 - z0) * range(r, 0.06, 0.18);
        z0 += dz;
        z1 -= dz;
      }
      this.crown(centre(span(u0, u1)), (z0 + z1) / 2, Math.abs(u1 - u0), z1 - z0, H);
    } else if (kind === 'spire') {
      // A tower whose top third tapers to a needle.
      const cx = centre(sx);
      const cz = (sz[0] + sz[1]) / 2;
      const rad = Math.min(shaftW, shaftD) / 2;
      const sides = pick(r, [4, 6, 8]);
      const turn = sides === 4 ? Math.PI / 4 : 0;
      const rr = sides === 4 ? rad * Math.SQRT2 : rad;
      const body = base + (H - base) * range(r, 0.55, 0.7);
      const skin = this.skin();
      B.prism(cx, cz, sides, rr, rr, base, body, skin, STEEL, false, turn);
      B.prism(cx, cz, sides, rr, rr * 0.35, body, H, skin, STEEL, true, turn);
      const glow = this.neon(1.2);
      // Lit ribs up the taper.
      for (let k = 0; k < sides; k += sides === 4 ? 1 : 2) {
        const a = turn + (k / sides) * Math.PI * 2;
        B.beam(B.solid, [cx + Math.cos(a) * rr, body, cz + Math.sin(a) * rr], [cx + Math.cos(a) * rr * 0.35, H, cz + Math.sin(a) * rr * 0.35], this.d.line, glow);
      }
      this.band(cx - rad, cx + rad, cz - rad, cz + rad, body - 1, this.d.line * 1.8, glow);
      const needle = range(r, 25, 60);
      B.prism(cx, cz, 4, rr * 0.12, 0.12, H, H + needle, null, STEEL, false, Math.PI / 4);
      this.beacon(cx, H + needle, cz);
      built.front = { x0: cx - rad * 0.7, x1: cx + rad * 0.7, z: cz + rad, y0: base, y1: body };
      built.shaft = { x0: cx - rad * 0.7, x1: cx + rad * 0.7, z0: cz - rad * 0.7, z1: cz + rad * 0.7, top: body };
    } else if (kind === 'twin') {
      // Two slender towers, front and back, joined by sky-bridges.
      const gap = range(r, 4, 8);
      const each = (shaftD - gap) / 2;
      const zA: [number, number] = [sz[0], sz[0] + each];
      const zB: [number, number] = [sz[1] - each, sz[1]];
      const hA = H;
      const hB = H * range(r, 0.7, 1.05);
      const skin = this.skin();
      B.block(skin, sx[0], sx[1], base, hA, zA[0], zA[1]);
      B.block(chance(r, 0.5) ? skin : this.skin(), sx[0], sx[1], base, hB, zB[0], zB[1]);
      this.dress(sx[0], sx[1], base, hA, zA[0], zA[1], s);
      this.dress(sx[0], sx[1], base, hB, zB[0], zB[1], s);
      const bridges = int(r, 1, 3);
      const glow = this.neon(1.1);
      for (let k = 0; k < bridges; k++) {
        const y = base + (Math.min(hA, hB) - base) * range(r, 0.3, 0.85);
        const bw = shaftW * range(r, 0.3, 0.5);
        const bx = centre(sx) + range(r, -1, 1) * (shaftW - bw) / 2;
        B.box(B.solid, bx - bw / 2, bx + bw / 2, y, y + 3.2, zA[1], zB[0], STEEL);
        B.box(B.solid, bx - bw / 2 - 0.05, bx + bw / 2 + 0.05, y - 0.1, y + 0.35, zA[1], zB[0], glow);
      }
      this.crown(centre(sx), (zA[0] + zA[1]) / 2, shaftW, each, hA);
      if (chance(r, 0.5)) this.crown(centre(sx), (zB[0] + zB[1]) / 2, shaftW, each, hB);
      built.front = { x0: sx[0], x1: sx[1], z: zB[1], y0: base, y1: hB };
    } else if (kind === 'stack') {
      // Modules stacked and offset, some hanging out over the one below.
      let y = base;
      let u0 = setIn;
      let w = shaftW;
      let z0 = sz[0];
      let dz = shaftD;
      let first = true;
      while (y < H - 6) {
        const mh = Math.min(H - y, range(r, 14, 36));
        const x = span(u0, u0 + w);
        B.block(this.skin(), x[0], x[1], y, y + mh, z0, z0 + dz, !first);
        if (first) built.front = { x0: x[0], x1: x[1], z: z0 + dz, y0: y, y1: y + mh };
        this.dress(x[0], x[1], y, y + mh, z0, z0 + dz, s);
        // A dark joint with a lit seam between modules.
        if (chance(r, 0.6)) this.band(x[0], x[1], z0, z0 + dz, y + mh - 0.4, this.d.line * 1.2, this.neon());
        y += mh;
        first = false;
        // The next module shifts. It may hang out toward the road only high above the roads.
        const minU = y > 90 ? -6 : 0;
        w = Math.min(roomU, Math.max(9, w * range(r, 0.75, 1.15)));
        u0 = THREE.MathUtils.clamp(u0 + range(r, -6, 6), minU, Math.max(minU, roomU - w));
        dz = Math.min(p.depth, Math.max(9, dz * range(r, 0.8, 1.2)));
        z0 = THREE.MathUtils.clamp(z0 + range(r, -5, 5), -p.depth / 2, p.depth / 2 - dz);
      }
      this.crown(centre(span(u0, u0 + w)), z0 + dz / 2, w, dz, y);
      built.shaft = { ...built.shaft, top: base + (H - base) * 0.4 };
    } else if (kind === 'round') {
      // A round tower ringed with light, with halos round its top.
      const cx = centre(sx);
      const cz = (sz[0] + sz[1]) / 2;
      const rad = Math.min(shaftW, shaftD) / 2;
      const skin = this.skin();
      const waist = chance(r, 0.5) ? range(r, 0.8, 0.95) : 1;
      const mid = base + (H - base) * 0.5;
      B.prism(cx, cz, 12, rad, rad * waist, base, mid, skin, STEEL, false);
      B.prism(cx, cz, 12, rad * waist, rad * (waist < 1 ? 1 : 0.9), mid, H, skin, STEEL, true);
      const glow = this.neon(1.2);
      const rings = int(r, 2, 5);
      for (let k = 0; k < rings; k++) {
        const y = base + (H - base) * ((k + 1) / (rings + 1));
        B.prism(cx, cz, 12, rad + this.d.line, rad + this.d.line, y, y + this.d.line * 1.5, null, glow, false);
      }
      B.halo(B.solid, cx, cz, rad * 1.35, H + 3, this.d.line * 1.8, this.neon(1.4), 20);
      B.halo(B.solid, cx, cz, rad * 1.1, H + 8, this.d.line * 1.4, glow, 20);
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + 0.4;
        B.beam(B.solid, [cx + Math.cos(a) * rad * 0.8, H, cz + Math.sin(a) * rad * 0.8], [cx + Math.cos(a) * rad * 1.35, H + 3, cz + Math.sin(a) * rad * 1.35], 0.5, STEEL);
      }
      this.antennas(cx, cz, rad * 0.25, H, range(r, 12, 30));
      built.front = null;
      built.shaft = { x0: cx - rad * 0.7, x1: cx + rad * 0.7, z0: cz - rad * 0.7, z1: cz + rad * 0.7, top: H };
    } else if (kind === 'exo') {
      // A dark core inside an exoskeleton of columns and cross braces, its edges lit.
      const skin = { ...this.skin(), style: chance(r, 0.5) ? ('sparse' as Style) : ('fins' as Style) };
      const inset = 1.6;
      B.block(skin, sx[0] + inset, sx[1] - inset, base, H, sz[0] + inset, sz[1] - inset);
      const col = 1.2;
      const glow = this.neon(1.1);
      for (const x of [sx[0], sx[1] - col]) {
        for (const z of [sz[0], sz[1] - col]) {
          B.box(B.solid, x, x + col, base, H + 2, z, z + col, STEEL);
          // The strip stands 12 cm proud: at 5 cm, from a couple of hundred metres the depth buffer could no longer tell it from
          // the column's face and it broke up against it (the z-fight sweep, 2026-12-07).
          B.box(B.solid, x + col * 0.3, x + col * 0.7, base, H + 2, z - 0.12, z + col + 0.12, glow, false);
        }
      }
      // X braces on the road face and the front face, a storey band at each node.
      const bays = Math.max(2, Math.round((H - base) / range(r, 22, 34)));
      const roadX = s < 0 ? sx[1] - col / 2 : sx[0] + col / 2;
      for (let k = 0; k < bays; k++) {
        const y0 = base + ((H - base) * k) / bays;
        const y1 = base + ((H - base) * (k + 1)) / bays;
        B.beam(B.solid, [roadX, y0, sz[0] + col / 2], [roadX, y1, sz[1] - col / 2], 0.8, STEEL);
        B.beam(B.solid, [roadX, y0, sz[1] - col / 2], [roadX, y1, sz[0] + col / 2], 0.8, STEEL);
        B.beam(B.solid, [sx[0] + col / 2, y0, sz[1] - col / 2], [sx[1] - col / 2, y1, sz[1] - col / 2], 0.8, STEEL);
        B.beam(B.solid, [sx[1] - col / 2, y0, sz[1] - col / 2], [sx[0] + col / 2, y1, sz[1] - col / 2], 0.8, STEEL);
        this.band(sx[0], sx[1], sz[0], sz[1], y1 - 0.5, this.d.line, k % 2 ? glow : STEEL);
      }
      this.crown(centre(sx), (sz[0] + sz[1]) / 2, shaftW - 2 * inset, shaftD - 2 * inset, H);
      built.front = null;
    } else {
      // A slab: thin across, long along the road, with fins and light strips, on its podium.
      const thin = Math.max(8, shaftW * range(r, 0.45, 0.65));
      const x = span(setIn, setIn + thin);
      const skin = { ...this.skin(), style: chance(r, 0.6) ? ('fins' as Style) : ('ribbon' as Style) };
      B.block(skin, x[0], x[1], base, H, sz[0], sz[1]);
      this.dress(x[0], x[1], base, H, sz[0], sz[1], s);
      // A cantilevered block near the top, hanging out over the road side only high up.
      if (H > 100 && chance(r, 0.6)) {
        const cy = H - range(r, 10, 22);
        const over = range(r, 3, 6);
        const cxs = span(-over, thin + range(r, 0, 6));
        const cz0 = sz[0] + range(r, 0, shaftD * 0.3);
        // Never quite to the slab's front: ending in its face, the two fought over it (the z-fight sweep, 2026-12-07).
        const cz1 = Math.min(sz[1] - 0.1, cz0 + range(r, 10, 18));
        B.block(this.skin(), cxs[0], cxs[1], cy, cy + range(r, 8, 14), cz0, cz1, true);
        this.edges(cxs[0], cxs[1], cy, cy + 0.5, cz0, cz1, this.neon(1.2));
      }
      this.crown(centre(x), (sz[0] + sz[1]) / 2, thin, shaftD, H);
      built.front = { x0: x[0], x1: x[1], z: sz[1], y0: base, y1: H };
      built.shaft = { x0: x[0], x1: x[1], z0: sz[0], z1: sz[1], top: H };
    }
    return built;
  }
}

/** The whole city: near, middle and far layers. */
export class City {
  readonly group = new THREE.Group();
  private layers: Layer[] = [];
  private blinkMats: THREE.MeshBasicMaterial[] = [];

  constructor(roadHalfWidth: number, signs: SignSet, signGeo: THREE.PlaneGeometry) {
    const r = makeRng(CITY_SEED);
    STEEL.set(hexNum(basePalette().steel));
    STEEL.slot = 0;
    ROOF.set(hexNum(basePalette().roof));
    ROOF.slot = 1;
    const cellMaps = new Map(STYLES.map((s) => [s, new Uint8Array(TEX_COLS * TEX_ROWS)]));
    const textures = new Map(STYLES.map((s, i) => [s, makeFacadeTexture(s, 11 + i * 13, cellMaps.get(s)!)]));
    const cellTextures = quietly(() => new Map(STYLES.map((s) => [s, makeCellTexture(cellMaps.get(s)!)])));

    const build = (spec: LayerSpec, name: string, fill: (B: Builder, layer: Layer) => void) => {
      const layer = new Layer(spec);
      const B = new Builder();
      fill(B, layer);
      for (const style of STYLES) {
        const bucket = B.facades.get(style)!;
        if (bucket.empty) continue;
        const mat = layer.material(new THREE.MeshBasicMaterial({ map: textures.get(style)!, vertexColors: true, fog: spec.fog }), cellTextures.get(style));
        this.add(bucket, mat, `${name} towers (${style})`, spec.gate ? undefined : layer);
      }
      if (!B.solid.empty) this.add(B.solid, layer.material(new THREE.MeshBasicMaterial({ vertexColors: true, fog: spec.fog })), `${name} solid`, spec.gate ? undefined : layer);
      if (!B.blink.empty) {
        const mat = layer.material(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }), undefined, true);
        this.blinkMats.push(mat);
        this.add(B.blink, mat, `${name} lights`, spec.gate ? undefined : layer);
      }
      if (!B.graf.empty) this.add(B.graf, graffitiMaterial(layer, spec.fog), `${name} graffiti`, spec.gate ? undefined : layer);
      for (const a of layer.attachments) {
        a.mesh.name ||= `${name} sign`;
        this.group.add(a.mesh);
      }
      this.layers.push(layer);
      return layer;
    };

    // Near: the wall of towers along the road. The nearest walls stand just behind the lamp posts.
    const inner = roadHalfWidth + 10;
    /** Near towers are at most this long along the road, which leaves gaps between them. */
    const NEAR_DEPTH_MAX = 25;
    const NEAR: LayerSpec = { spacing: 30, count: 20, behind: 70, rise: [400, 520], fog: true, detail: true, windowScale: [2, 1.25], gaps: true };
    this.near = NEAR;
    let screenIndex = 0;
    this.nearLayer = build(NEAR, 'near', (B, layer) => {
      const maker = new TowerMaker(B, r, { facade: 0.8, neon: 0.85, beacon: 1.4, line: 0.25, rich: true });
      for (const side of [-1, 1]) {
        let last: Built | null = null;
        for (let i = 0; i < NEAR.count; i++) {
          B.slot = i * NEAR.spacing;
          // Mostly tall, a few very tall, now and then a low block that opens a view of the towers behind.
          const low = chance(r, 0.12);
          const height = chance(r, 0.18) ? range(r, 210, 320) : 45 + 150 * Math.pow(range(r, 0, 1), 1.4);
          const plot: Plot = { side, inner: inner + range(r, 0, 7), outer: inner + range(r, 32, 40), depth: range(r, 15, NEAR_DEPTH_MAX), height };
          const built = maker.tower(plot, low);
          // Each wall its own dice (from the city's seed, its slot and side), so one wall's pieces never move another's.
          sprayWall(B, built.roadWall, side, makeRng(CITY_SEED + 606 + B.slot * 2 + (side > 0 ? 1 : 0)));
          if (built.foot) {
            const fx = [Math.abs(built.foot.x0), Math.abs(built.foot.x1)];
            this.feet.push({ side, slot: B.slot, x0: Math.min(fx[0], fx[1]), x1: Math.max(fx[0], fx[1]), z0: built.foot.z0, z1: built.foot.z1 });
          }

          // A shop sign sticking out from the wall that faces the road, facing down the road so you can read it.
          if (chance(r, 0.5)) {
            const tall = chance(r, 0.75);
            const sign = pick(r, tall ? signs.tall : signs.wide);
            const h = tall ? range(r, 8, 13) : range(r, 2.6, 3.4);
            const w = Math.min(4.2, h * sign.aspect);
            const wall = built.roadWall;
            const y = Math.min(wall.top + 10, range(r, 6, 22)) + h / 2;
            const mesh = new THREE.Mesh(signGeo, sign.material);
            mesh.scale.set(w, h, 1);
            mesh.position.x = wall.x - side * (0.3 + w / 2);
            layer.attachments.push({ mesh, slot: B.slot, y, z: range(r, wall.z0 + 1, wall.z1 - 1) });
          }
          // A big advertising screen: a tall blade sticking out toward the road from the tower's front corner, facing
          // down the road (like the shop signs, so the tower before it doesn't hide it). High up, over the footbridges,
          // and never reaching nearer the road than the shop signs do.
          const f = built.front;
          if (f && f.y1 - f.y0 > 60 && chance(r, 0.6)) {
            const roadX = side < 0 ? f.x1 : f.x0;
            const room = Math.abs(roadX) - (roadHalfWidth + 5.5);
            const sw = Math.min(8, room);
            if (sw > 4) {
              const sh = range(r, 1.8, 3) * sw;
              const mesh = new THREE.Mesh(signGeo, signs.screens[screenIndex++ % signs.screens.length]);
              mesh.scale.set(sw, sh, 1);
              mesh.rotation.y = -side * 0.2;
              mesh.position.x = roadX - side * (0.4 + sw / 2);
              const y = Math.min(f.y1 - sh / 2 - 2, Math.max(32, f.y0 + 6) + range(r, 0, 20) + sh / 2);
              layer.attachments.push({ mesh, slot: B.slot, y, z: f.z - 1.5 });
            }
          }
          // Now and then a sky-bridge across to the next tower up the road.
          if (last && i > 0 && chance(r, 0.3)) {
            // This bridge belongs to the earlier slot's neighbour: built in this slot, reaching back to the last one.
            const x0 = Math.max(last.shaft.x0, built.shaft.x0) + 1;
            const x1 = Math.min(last.shaft.x1, built.shaft.x1) - 1;
            const top = Math.min(last.shaft.top, built.shaft.top) - 8;
            if (x1 - x0 > 4 && top > 40) {
              const y = range(r, 30, top);
              const bw = Math.min(x1 - x0, range(r, 4, 8));
              const bx = range(r, x0 + bw / 2, x1 - bw / 2);
              const zFrom = built.shaft.z1;
              const zTo = last.shaft.z0 + NEAR.spacing;
              if (zTo > zFrom + 1) {
                B.link = 1;
                B.box(B.solid, bx - bw / 2, bx + bw / 2, y, y + 3.4, zFrom, zTo, STEEL);
                B.box(B.solid, bx - bw / 2 - 0.05, bx + bw / 2 + 0.05, y - 0.1, y + 0.4, zFrom, zTo, maker.neon(1.1));
                B.box(B.solid, bx - bw / 2 - 0.05, bx + bw / 2 + 0.05, y + 3.2, y + 3.5, zFrom, zTo, maker.neon(0.8));
                B.link = 0;
              }
            }
          }
          last = built;
        }
      }
    });

    // Middle: taller towers behind the first row, hazy in the fog.
    const MID: LayerSpec = { spacing: 46, count: 14, behind: 90, rise: [440, 560], fog: true, detail: false, windowScale: [1, 1] };
    build(MID, 'mid', (B) => {
      const maker = new TowerMaker(B, r, { facade: 0.5, neon: 0.9, beacon: 2.2, line: 0.7, rich: false });
      for (const side of [-1, 1]) {
        for (let i = 0; i < MID.count; i++) {
          B.slot = i * MID.spacing + range(r, -6, 6);
          const height = range(r, 110, 340);
          maker.tower({ side, inner: inner + range(r, 46, 60), outer: inner + range(r, 85, 100), depth: range(r, 26, 40), height });
        }
      }
    });

    // Far: huge towers far behind, beyond the fog, rising over the horizon as they come into range.
    const FAR: LayerSpec = { spacing: 70, count: 9, behind: 80, rise: [70 * 9 - 80 - 160, 70 * 9 - 80], fog: false, detail: false, windowScale: [1, 1] };
    build(FAR, 'far', (B) => {
      const maker = new TowerMaker(B, r, { facade: 0.32, neon: 0.55, beacon: 5, line: 1.6, rich: false });
      for (const side of [-1, 1]) {
        for (let i = 0; i < FAR.count; i++) {
          B.slot = i * FAR.spacing;
          const width = range(r, 34, 64);
          const x = range(r, 130, 330);
          maker.tower({ side, inner: x, outer: x + width, depth: width, height: range(r, 160, 460) });
        }
      }
    });

    // The gates the joining roads come out of (curveAway.ts): one for each side and level, each drawn only where a road
    // needs it. Their own seed, so the city is exactly as it was.
    const GATE: LayerSpec = { ...NEAR, gaps: false, gate: true };
    this.added = [];
    this.gateLayer = build(GATE, 'gate', (B) => {
      const maker = new TowerMaker(B, makeRng(CITY_SEED + 17), { facade: 0.8, neon: 0.85, beacon: 1.4, line: 0.25, rich: true });
      for (const side of [-1, 1]) {
        for (let level = 0; level <= 2; level++) {
          B.slot = gateIndex(side, level);
          maker.gate(side, level * LEVEL_HEIGHT);
        }
      }
    });
    this.gateMeshes = this.added;
  }

  /** Stand-ins for the gates, hidden while none is in use, so their shaders are compiled with the rest (view.ts warm-up). */
  warmUpSamples(): THREE.Object3D[] {
    return this.gateMeshes.map((m) => {
      const o = new THREE.Mesh(m.geometry, m.material);
      o.frustumCulled = false;
      return o;
    });
  }

  /** The near row's podiums, for the joining roads to start behind (world.ts): x outward from the centre, z as built. */
  private feet: { side: number; slot: number; x0: number; x1: number; z0: number; z1: number }[] = [];
  private near!: LayerSpec;
  private nearLayer!: Layer;
  private gateLayer!: Layer;
  private gaps: readonly { side: number; from: number; to: number }[] = [];
  private gates: readonly { index: number; from: number; wall: number }[] = [];

  /**
   * The first near-row podium on `side` whose far end lies between `from` and `to` (metres along the road) and that
   * is at least `wide` across, as a Foot (curveAway.ts), or null.
   */
  nearFoot(side: number, from: number, to: number, wide: number): Foot | null {
    const { spacing, count, behind } = this.near;
    const span = spacing * count;
    let best: Foot | null = null;
    for (const f of this.feet) {
      if (f.side !== side || f.x1 - f.x0 < wide) continue;
      // A tower in slot s stands at s - behind (plus any number of spans) along the road; its z runs toward you.
      const base = f.slot - behind;
      for (let n = Math.floor((from - base) / span) - 1; n <= Math.floor((to - base) / span) + 1; n++) {
        const slot = base + n * span;
        const d1 = slot - f.z0;
        if (d1 < from || d1 > to || (best && d1 >= best.d1)) continue;
        best = { slot, d0: slot - f.z1, d1, x0: f.x0, x1: f.x1 };
      }
    }
    return best;
  }

  /**
   * Where the joining roads in view need the city to make room (world.ts): stretches of the near row on one side whose
   * towers (by their slots' centres, metres along the road) give way, and the gates the roads come out of, each at its
   * near face along the road with its wall facing the road `wall` metres out from the centre. Applied in `update`.
   */
  setJoins(gaps: readonly { side: number; from: number; to: number }[], gates: readonly { index: number; from: number; wall: number }[]): void {
    this.gaps = gaps;
    this.gates = gates;
  }

  private placeJoins(dist: number): void {
    const gaps = this.nearLayer.uniforms.uCityGaps.value;
    for (let i = 0; i < GAPS; i++) {
      const g = this.gaps[i];
      if (g) gaps[i].set(g.side, g.from - dist, g.to - dist, 0);
      else gaps[i].set(0, 1, 0, 0);
    }
    const gates = this.gateLayer.uniforms.uGate.value;
    for (const g of gates) g.z = 0;
    // No draw calls at all while no joining road needs a gate.
    for (const m of this.gateMeshes) m.visible = this.gates.length > 0;
    for (const g of this.gates) {
      const side = g.index < 3 ? -1 : 1;
      gates[g.index].set(dist - g.from, side * g.wall, 1, 0);
    }
  }

  /** the meshes added since this was last emptied (the gate layer's, kept to hide them while no gate is in use) */
  private added: THREE.Mesh[] = [];
  private gateMeshes: THREE.Mesh[] = [];

  private add(bucket: Bucket, mat: THREE.Material, name: string, layer?: Layer): void {
    const mesh = new THREE.Mesh(bucket.geometry(), mat);
    mesh.name = name;
    this.added.push(mesh);
    // The shader moves the towers, so the mesh's own bounds mean nothing.
    mesh.frustumCulled = false;
    // Where along the road its towers can be, for leaving them out where they have sunk wholly into hyperspace's void
    // (voidCull.ts): each slot slides within the layer's span behind its own place (the shader's cityZ).
    if (layer) mesh.userData.voidSpan = layer.voidSpan;
    this.group.add(mesh);
  }

  /** for the speed that drives the smear on near faces */
  private lastDist = 0;
  private lastTime = 0;
  private speed = 0;

  /** @param river where the city opens out for a river crossing, metres ahead of the bikes (rivers.ts openStops less the distance), or null */
  update(dist: number, here: number, river: readonly [number, number, number, number] | null = null): void {
    const now = performance.now() / 1000;
    const dt = now - this.lastTime;
    if (dt > 0 && dt < 0.5) {
      const v = Math.abs(dist - this.lastDist) / dt;
      this.speed += (Math.min(v, 200) - this.speed) * Math.min(1, dt * 4);
    }
    this.lastDist = dist;
    this.lastTime = now;
    // Starts to smear at cruising speed, full by top speed (22 to 62 m/s since the slower pace of
    // 28 to 65 m/s; it was 30 to 90 for 38 to 95).
    blurNow.value = cityLook.blur * THREE.MathUtils.smoothstep(this.speed, 22, 62);
    cityPalette.uCityLive.value = paletteMoved() ? 1 : 0;
    if (river) riverOpen.value.set(river[0], river[1], river[2], river[3]);
    else riverOpen.value.copy(NO_RIVER);
    growOld.value = cityLook.fade > 0 ? 0 : 1;
    this.placeJoins(dist);
    for (const layer of this.layers) {
      layer.setDetail(cityLook.detail);
      layer.setFade(cityLook.fade);
      layer.update(dist, here, river);
    }
    const blink = 0.35 + 0.65 * Math.max(0, Math.sin(dist * 0.02 + performance.now() * 0.004));
    for (const m of this.blinkMats) m.color.setScalar(blink);
  }
}
