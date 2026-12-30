/**
 * Bends the world so the road curves and rolls in the distance. The game
 * itself is played on a straight road: this only moves where things are drawn.
 * Everything nearer than `BEND_START` metres stays exactly where the rules
 * say it is, so what you dodge is where it looks.
 *
 * It works by patching every material's vertex shader as it is compiled.
 */
import { levels } from '../levelsOn';
import { applyGlitch } from './glitch';
import * as THREE from 'three';
import { uploadOnce } from './uploadOnce';
import { applyHeadlights } from './headlights';
import { applyHoles } from './burnHoles';

/** x: sideways curve, y: rise or fall, in metres per metre-squared of distance. */
export const bend = { value: new THREE.Vector2(0, 0) };
export const BEND_START = 28;

const DECL = `uniform vec2 uBend;\n`;
const APPLY = `
  {
    float bendDepth = max(0.0, -mvPosition.z - ${BEND_START.toFixed(1)});
    mvPosition.xy += uBend * bendDepth * bendDepth;
  }
  gl_Position = projectionMatrix * mvPosition;
`;

/** Add the bend to a vertex shader. Returns it unchanged if there is nowhere to add it. */
export function bendVertexShader(src: string): string {
  if (src.includes('uBend')) return src;
  if (src.includes('#include <project_vertex>')) {
    return DECL + src.replace('#include <project_vertex>', '#include <project_vertex>' + APPLY);
  }
  if (src.includes('gl_Position = projectionMatrix * mvPosition;')) {
    return DECL + src.replace('gl_Position = projectionMatrix * mvPosition;', APPLY);
  }
  return src;
}

type Shader = { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader?: string };

/**
 * One broken pixel (not-a-number, or infinitely bright) is smeared over the
 * whole screen by the bloom, which leaves the picture black. Some phone
 * graphics chips produce such pixels where others quietly give zero, so
 * every lit material ends by replacing them with black and capping the rest.
 */
const SANITISE = `
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
  gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 48.0);
`;

/**
 * The near fade (Ed, 2026-12-06: "your camera goes through big obstacles even when your bikes
 * don't"). The camera rides behind and above the bikes, so it sweeps past things the bikes have
 * already cleared, a bus in the next lane or the top of a stack, and the screen's near edge would
 * cut into them. Whatever is marked with `fadeNearCamera` dissolves, in a fine stipple, as it comes
 * within `nearFade.value.y` metres of the camera, and is gone within `nearFade.value.x`. It goes by
 * each pixel's own distance, so only the part of a thing that is close fades, whatever its size or
 * shape. Both 0: off.
 */
export const nearFade = { value: new THREE.Vector2(1.2, 3) };

const NEAR_VERT_DECL = `varying float vNearDist;\n`;
const NEAR_FRAG_DECL = `uniform vec2 uNearFade;\nvarying float vNearDist;\n`;
const NEAR_K = `clamp((vNearDist - uNearFade.x) / max(0.001, uNearFade.y - uNearFade.x), 0.0, 1.0)`;
/** solid things: a stipple, so they keep writing depth and sorting as before */
const NEAR_STIPPLE = `
  if (vNearDist < uNearFade.y) {
    // Interleaved gradient noise: an even stipple that does not crawl as the thing moves.
    float nearDither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (${NEAR_K} <= nearDither) discard;
  }
`;
/** see-through and glowing things (the holograms, glows and pools): a smooth fade, as a stipple would bloom */
const nearSoft = (additive: boolean): string => `
  if (vNearDist < uNearFade.y) gl_FragColor${additive ? '.rgb' : '.a'} *= ${NEAR_K};
`;

/** Whether a material fades smoothly (see-through or glowing) rather than in a stipple. */
const softFade = (m: THREE.Material): boolean => m.transparent || m.blending === THREE.AdditiveBlending;

function applyNearFade(shader: Shader, m: THREE.Material): void {
  const frag = shader.fragmentShader;
  const line = 'gl_Position = projectionMatrix * mvPosition;';
  if (!frag || !shader.vertexShader.includes(line) || shader.vertexShader.includes('vNearDist')) return;
  const soft = softFade(m);
  const at = soft ? '#include <colorspace_fragment>' : '#include <clipping_planes_fragment>';
  if (!frag.includes(at)) return;
  // A thing marked with a longer reach fades as far out as that many times the distances (its distance counts for less).
  const reach = nearReach(m);
  const dist = reach === 1 ? 'length(mvPosition.xyz)' : `length(mvPosition.xyz) / ${reach.toFixed(2)}`;
  shader.vertexShader = NEAR_VERT_DECL + shader.vertexShader.replace(line, `vNearDist = ${dist};\n  ${line}`);
  shader.fragmentShader = NEAR_FRAG_DECL + frag.replace(at, `${at}${soft ? nearSoft(m.blending === THREE.AdditiveBlending) : NEAR_STIPPLE}`);
  shader.uniforms.uNearFade = nearFade;
}

/** `customProgramCacheKey` for a marked material: its hook's own key (as three.js uses), told apart from the unmarked. */
function nearCacheKey(this: THREE.Material): string {
  const near = this.userData.nearFade
    ? `|nearFade${softFade(this) ? (this.blending === THREE.AdditiveBlending ? '+' : '~') : ''}${nearReach(this) === 1 ? '' : `x${nearReach(this)}`}`
    : '';
  return `${this.onBeforeCompile.toString()}${near}${this.userData.farMist ? '|farMist' : ''}${this.userData.onRoad ? '|onRoad' : ''}${this.userData.holes ? '|holes' : ''}`;
}

/**
 * Mark a material to carry the burnt holes' code (burnHoles.ts): its programs told apart from the unmarked. Everything
 * marked reads no holes unless it is a burnt model's own clone (`holedClone`).
 */
export function markHoles(m: THREE.Material): void {
  if (m.userData.holes) return;
  m.userData.holes = true;
  const own = m.customProgramCacheKey;
  if (own === THREE.Material.prototype.customProgramCacheKey) m.customProgramCacheKey = nearCacheKey;
  else if (own !== nearCacheKey) {
    m.customProgramCacheKey = function (this: THREE.Material) {
      return `${own.call(this)}|holes`;
    };
  }
  m.needsUpdate = true;
}

/**
 * The far mist (Ed, 2026-12-07: "overpass popped in"). The street furniture, the footbridges and the other roads
 * are recycled along the road and come into being a little beyond the fog's far edge, where the fog has painted
 * them the haze's flat colour; against the sky that is a silhouette, and a glow sprite there adds the haze's colour
 * outright, so they popped in. Whatever is marked with `fadeFromFarMist` comes out of the mist as the far towers do
 * (`fadeFromMist` in city.ts): gone beyond `farMist.value.y` metres from the camera (its depth, as the fog
 * measures), in a fine stipple from the haze's colour between there and `farMist.value.x`, wholly itself nearer.
 * See-through and glowing things fade smoothly instead (a stipple would bloom). By each pixel's own depth, so a
 * long thing comes out of the mist along its length. x 0 and y 0: off.
 */
export const farMist = { value: new THREE.Vector2(160, 260) };
/** The haze's colour, which the view keeps up with the palette. */
export const farMistHaze = { value: new THREE.Color() };

const FAR_VERT_DECL = `varying float vFarDepth;\n`;
const FAR_FRAG_DECL = `uniform vec2 uFarMist;\nuniform vec3 uFarHaze;\nvarying float vFarDepth;
float farMistK() { return uFarMist.y <= 0.0 ? 1.0 : 1.0 - smoothstep(uFarMist.x, uFarMist.y, vFarDepth); }\n`;
/** solid things: the towers' stipple (interleaved gradient noise, as above), so they keep writing depth */
const FAR_STIPPLE = `
  if (vFarDepth > uFarMist.x) {
    float farDither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float farK = farMistK();
    if (farK < 0.999 && farK <= farDither) discard;
  }
`;
/** ...coloured from the haze's to their own as they come out, as the towers are */
const FAR_TINT = `
  if (vFarDepth > uFarMist.x) { float farT = farMistK(); gl_FragColor.rgb = mix(uFarHaze, gl_FragColor.rgb, farT * farT); }
`;
const farSoft = (additive: boolean): string => `
  if (vFarDepth > uFarMist.x) gl_FragColor${additive ? '.rgb' : '.a'} *= farMistK();
`;

function applyFarMist(shader: Shader, m: THREE.Material): void {
  const frag = shader.fragmentShader;
  const line = 'gl_Position = projectionMatrix * mvPosition;';
  if (!frag || !shader.vertexShader.includes(line) || shader.vertexShader.includes('vFarDepth')) return;
  // After the fog (it would paint the haze back over a faded glow), or after the colour space where there is none.
  const end = frag.includes('#include <fog_fragment>') ? '#include <fog_fragment>' : '#include <colorspace_fragment>';
  if (!frag.includes(end)) return;
  const soft = softFade(m);
  if (!soft && !frag.includes('#include <clipping_planes_fragment>')) return;
  shader.vertexShader = FAR_VERT_DECL + shader.vertexShader.replace(line, `vFarDepth = -mvPosition.z;\n  ${line}`);
  let f = FAR_FRAG_DECL + frag;
  if (soft) f = f.replace(end, `${end}${farSoft(m.blending === THREE.AdditiveBlending)}`);
  else f = f.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>${FAR_STIPPLE}`).replace(end, `${end}${FAR_TINT}`);
  shader.fragmentShader = f;
  shader.uniforms.uFarMist = farMist;
  shader.uniforms.uFarHaze = farMistHaze;
}

/** Mark every material under `root` (meshes and sprites) to come out of the far mist. Marking twice does nothing. */
export function fadeFromFarMist(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (!m) return;
    if (Array.isArray(m)) m.forEach(markFarMist);
    else markFarMist(m);
  });
}

/** Mark one material to come out of the far mist. */
export function markFarMist(m: THREE.Material): void {
  if (m.userData.farMist) return;
  m.userData.farMist = true;
  m.customProgramCacheKey = nearCacheKey;
  m.needsUpdate = true;
}

/**
 * Hyperspace's void (src/render/hyperspace.ts). Whatever is marked with `sinkIntoVoid` (the whole world: towers,
 * road, barriers, lamps, ground) sinks and dissolves where the road is the critical strip: by each vertex's
 * distance along the road (metres ahead of the bikes, from the camera's world matrix), it is gone over `thinIn`
 * metres before the strip's start (`voidZone.value.x` ahead) and back over `thinOut` after its end (`.y`); `.z` and
 * `.w` are those two lengths. `voidFade` (0 to 1) scales it all (a wipeout's return to the city). Off: voidFade 0.
 */
export const voidZone = { value: new THREE.Vector4(1e9, 1e9, 320, 260) };
export const voidFade = { value: 0 };
export const voidCam = { value: new THREE.Matrix4() };
/** how far a thing sinks, metres, where it is wholly in the void */
const VOID_SINK = 80;

const VOID_VERT_DECL = `uniform vec4 uVoidZone;\nuniform float uVoidFade;\nuniform mat4 uVoidCam;\nvarying float vVoidK;\n`;
const VOID_VERT = `
  if (uVoidFade > 0.0) {
    float voidAhead = -(uVoidCam * mvPosition).z;
    vVoidK = uVoidFade * smoothstep(uVoidZone.x - uVoidZone.z, uVoidZone.x, voidAhead) * (1.0 - smoothstep(uVoidZone.y, uVoidZone.y + uVoidZone.w, voidAhead));
    mvPosition.xyz -= (viewMatrix * vec4(0.0, vVoidK * vVoidK * ${VOID_SINK.toFixed(1)}, 0.0, 0.0)).xyz;
  } else vVoidK = 0.0;
`;
const VOID_FRAG_DECL = `varying float vVoidK;\n`;
const VOID_STIPPLE = `
  if (vVoidK > 0.0) {
    float voidDither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (vVoidK >= 0.999 || vVoidK > voidDither) discard;
  }
`;
const voidSoft = (additive: boolean): string => `
  if (vVoidK > 0.0) gl_FragColor${additive ? '.rgb' : '.a'} *= 1.0 - vVoidK;
`;

function applyVoid(shader: Shader, m: THREE.Material): void {
  const frag = shader.fragmentShader;
  const line = 'gl_Position = projectionMatrix * mvPosition;';
  if (!frag || !shader.vertexShader.includes(line) || shader.vertexShader.includes('vVoidK')) return;
  const soft = softFade(m);
  // A material of its own (a screen on a tower) has neither: it is dissolved at the start of its fragment shader instead.
  const own = !frag.includes('#include <colorspace_fragment>') && !frag.includes('#include <clipping_planes_fragment>');
  const at = own ? 'void main() {' : soft ? '#include <colorspace_fragment>' : '#include <clipping_planes_fragment>';
  if (!frag.includes(at)) return;
  // Before the bend: the distance ahead is the straight road's.
  shader.vertexShader = VOID_VERT_DECL + shader.vertexShader.replace(/\n\s*\{\s*\n\s*float bendDepth|gl_Position = projectionMatrix \* mvPosition;/, (hit) => `${VOID_VERT}${hit}`);
  shader.fragmentShader = VOID_FRAG_DECL + frag.replace(at, `${at}${soft && !own ? voidSoft(m.blending === THREE.AdditiveBlending) : VOID_STIPPLE}`);
  Object.assign(shader.uniforms, { uVoidZone: voidZone, uVoidFade: voidFade, uVoidCam: voidCam });
  // (which way it goes wholly into the void: its fragments thrown away, or drawn with no alpha (or no colour, added);
  // voidCull.ts leaves out of the frame what draws nothing there)
  m.userData.voidWay = soft && !own ? (m.blending === THREE.AdditiveBlending ? 'added' : 'soft') : 'discard';
}

/** Mark every material under `root` to sink into the critical strip's void. Marking twice does nothing. */
export function sinkIntoVoid(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (!m) return;
    for (const x of Array.isArray(m) ? m : [m]) {
      if (x.userData.voidSink) continue;
      x.userData.voidSink = true;
      // Keep whatever told its programs apart before (a material's own key, or the near fade's), told apart from the unmarked.
      const own = x.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey ? nearCacheKey : x.customProgramCacheKey;
      x.customProgramCacheKey = function (this: THREE.Material) {
        return `${own.call(this)}|void`;
      };
      x.needsUpdate = true;
    }
  });
}

/**
 * Hyperspace's twist (Ed, 2026-12-07: "the strip should twist and ripple and barrel-roll, with you staying in your
 * lane and not falling off"; drawing only). Every vertex of everything (but the far scenery, marked `noTwist`: the sky,
 * the zeta range, the vortex, the stars) is turned about the road's centre line by the angle the strip has at its
 * distance ahead, and carried where the strip goes there, all relative to the camera: the camera itself never moves (so
 * nothing near it is culled by where it would be untwisted), and the far scenery is turned the other way instead. The
 * table is filled each frame (View.twistCamera, from the strip's shape in hyperspace.ts): one entry every TWIST_STEP metres
 * from TWIST_FROM ahead, (angle, height of the road's centre line there, where that point of the centre line goes, across
 * and up). So whatever is on the strip stays on it, in its lane, at any angle. `twistOn` 0: nothing is done.
 */
// (from 125 m behind the bikes: the camera backs off up to about 85 m for the longest pack, and the strip reaches past
// it; Ed, 2026-12-08: "I'm still seeing the close end of the ribbon". It was 48 entries from 75 m behind.)
export const TWIST_SAMPLES = 50;
export const TWIST_STEP = 25;
export const TWIST_FROM = -125;
/**
 * On hyperspace's levels, each road's own row (levelRoads.ts; the one function that gives a place on a road is `Road.at` and
 * `LevelRoads.place` there, and TWIST below): a sample every GRID metres along, at fixed places along the road, so the table
 * holds the road itself, not a picture of it that slides along with the bikes. Which row carries a thing is said in the
 * fourth number of its place (`rowW`: 1, and a hair more for each row), where nothing else looks: in the flat world every
 * road lies in the rules' lanes, so what is near is near. Row 0 is the way the bikes ride.
 */
export const GRID = 25;
const ROW_W = 1 / 16384;
export const rowW = (row: number): number => 1 + row * ROW_W;
/** Stand a mesh or a sprite on the road of that row. */
export function standOn(o: THREE.Object3D, row: number): void {
  const had = o.userData.row !== undefined;
  o.userData.row = row;
  if (had) return;
  o.updateMatrix = function (this: THREE.Object3D) {
    THREE.Object3D.prototype.updateMatrix.call(this);
    const w = rowW(this.userData.row as number);
    if (this.matrix.elements[15] !== w) { this.matrix.elements[15] = w; this.matrixWorldNeedsUpdate = true; }
  };
}
export const ROWS = 40;
/** the table the shaders read, two texels an entry: (angle, height, across, up) and (bow, axis); a row a road */
const TABLE_WIDE = TWIST_SAMPLES * 2;
let made: { table: Float32Array; texture: THREE.DataTexture } | null = null;
/** ... made when it is first wanted, which without the levels is never */
export function roads(): { table: Float32Array; texture: THREE.DataTexture } {
  if (made) return made;
  const table = new Float32Array(TABLE_WIDE * ROWS * 4), texture = new THREE.DataTexture(table, TABLE_WIDE, ROWS, THREE.RGBAFormat, THREE.FloatType);
  texture.needsUpdate = true;
  return (made = { table, texture });
}
/** metres ahead of the bikes the levels' first entry is at this frame (a whole number of GRIDs along the road) */
export const twistFrom = { value: TWIST_FROM };
/** Set one entry of a road's row. */
export function setRoadEntry(row: number, i: number, angle: number, across: number, up: number, bow: number, axis: number): void {
  const k = (row * TABLE_WIDE + i * 2) * 4, roadTable = roads().table;
  roadTable[k] = angle; roadTable[k + 1] = 0; roadTable[k + 2] = across; roadTable[k + 3] = up;
  roadTable[k + 4] = bow; roadTable[k + 5] = axis;
}
export const twistTable = { value: Array.from({ length: TWIST_SAMPLES }, () => new THREE.Vector4()) };
export const twistOn = { value: 0 };
/**
 * At each entry: the strip's bow across its width (a U above 0, a ^ below: the centre line's height plus bow · across²),
 * and where its centre line is across (the road's own middle there, smoothed, so a widened road turns about itself).
 */
export const twistBow = { value: Array.from({ length: TWIST_SAMPLES }, () => new THREE.Vector2()) };
/** the camera's world matrix, the very one the frame is drawn with (set by reference, so never a frame behind) */
export const twistCam = { value: new THREE.Matrix4() };
// (the table, 50 vec4 and 50 vec2 on nearly every material, uploaded once per program per render, and not at all while
// the twist is off, when no shader reads it: uploadOnce.ts, question 665)
uploadOnce(twistTable, () => twistOn.value < 0.5);
uploadOnce(twistBow, () => twistOn.value < 0.5);

/**
 * How far out the strip's bow goes on rising, metres: past its road it levels off (a bow of x² went on to the scenery
 * beside the ground level's half-pipe, 50 m and more up in the air and lying on its side). At the road's edges, 13 m out, it
 * is nearly the x² it was.
 */
export const BOW_REACH = 26;
/** how far up a bow of 1 is `x` metres out from the strip's middle (the shader's twE, squared) */
export const bowRise = (x: number): number => (levels.on ? (BOW_REACH * Math.tanh(x / BOW_REACH)) ** 2 : x * x);

const rowEntry = (row: number, i: number, c: number): number => roads().table[(row * TABLE_WIDE + i * 2) * 4 + c];
/** twistPoint on the levels, for a point on the road of that row. */
function roadPoint(p: THREE.Vector3, row: number): THREE.Vector3 {
  const f = Math.max(1, Math.min(TWIST_SAMPLES - 2, (-p.z - twistFrom.value) / GRID)), i = Math.floor(f + 0.5), t = f - i;
  const a = 0.5 * (0.5 - t) ** 2, b = 0.75 - t * t, c = 0.5 * (0.5 + t) ** 2;
  const g = (k: number) => rowEntry(row, i - 1, k) * a + rowEntry(row, i, k) * b + rowEntry(row, i + 1, k) * c;
  const x = p.x - g(5), y = p.y + g(4) * bowRise(x), cos = Math.cos(g(0)), sin = Math.sin(g(0));
  return p.set(g(2) + cos * x - sin * y, g(3) + sin * x + cos * y, p.z);
}

/** A point standing on the strip, carried where the shader's twist carries it (TWIST, below), in the world; the camera's own bend left out. */
export function twistPoint(p: THREE.Vector3, _cam: THREE.Camera, row = 0): THREE.Vector3 {
  if (twistOn.value < 0.5) return p;
  if (twistOn.value > 1.5) return roadPoint(p, row);
  const f = Math.max(0, Math.min(TWIST_SAMPLES - 1.001, (-p.z - TWIST_FROM) / TWIST_STEP));
  const i = Math.floor(f), u = f - i;
  const A = twistTable.value[i], B = twistTable.value[i + 1], a = twistBow.value[i], b = twistBow.value[i + 1];
  const mix = (x: number, y: number) => x + (y - x) * u;
  const angle = mix(A.x, B.x), axis = mix(a.y, b.y);
  const x = p.x - axis, y = p.y - mix(A.y, B.y) + mix(a.x, b.x) * bowRise(x);
  const c = Math.cos(angle), s = Math.sin(angle);
  return p.set(mix(A.z, B.z) + c * x - s * y, mix(A.w, B.w) + s * x + c * y, p.z);
}

const TWIST_DECL_OFF = `uniform vec4 uTwist[${TWIST_SAMPLES}];\nuniform vec2 uTwistBow[${TWIST_SAMPLES}];\nuniform float uTwistOn;\nuniform mat4 uTwistCam;\n`;
/** ... and on hyperspace's levels, whose roads have each a row of a table (src/levelsOn.ts) */
const TWIST_DECL = `uniform vec4 uTwist[${TWIST_SAMPLES}];\nuniform vec2 uTwistBow[${TWIST_SAMPLES}];\nuniform float uTwistOn;\nuniform highp sampler2D uRoads;\nuniform float uTwistFrom;\nuniform mat4 uTwistCam;\nfloat twE(float x) { return ${BOW_REACH.toFixed(1)} * tanh(x / ${BOW_REACH.toFixed(1)}); }\nfloat twD(float x) { float e = twE(x); return 2.0 * e * (1.0 - e * e / ${(BOW_REACH * BOW_REACH).toFixed(1)}); }\n`;
const TWIST_OFF = `
  if (uTwistOn > 0.5) {
    vec4 twW = uTwistCam * mvPosition;
    float twF = clamp((-twW.z - (${TWIST_FROM.toFixed(1)})) / ${TWIST_STEP.toFixed(1)}, 0.0, ${(TWIST_SAMPLES - 1.001).toFixed(3)});
    int twI = int(twF);
    vec4 twA = mix(uTwist[twI], uTwist[twI + 1], twF - float(twI));
    vec2 twB = mix(uTwistBow[twI], uTwistBow[twI + 1], twF - float(twI));
    vec2 twQ = twW.xy - vec2(twB.y, twA.y);
    // Standing on the bow (Ed, 2026-12-08: "objects on it should point according to the normal vector"): the surface
    // there is y = bow · x², and what stands on it turns rigidly with the surface's normal at its own origin (each mesh's,
    // or each instance's), so a pole or a bike in an outer lane leans with the slope; flat things on the surface (glows,
    // chevrons, sparks at rest) follow the surface point by point, blending to the rigid turn over their lowest 0.3 m.
    #ifdef USE_INSTANCING
      vec4 twO = uTwistCam * (modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0));
    #else
      vec4 twO = uTwistCam * (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0));
    #endif
    float twAx = twO.x - twB.y;
    float twSl = 2.0 * twB.x * twAx;
    float twNc = inversesqrt(1.0 + twSl * twSl);
    float twNs = twSl * twNc;
    float twDx = twQ.x - twAx;
    float twH = twQ.y;
    vec2 twFlat = vec2(twQ.x, twQ.y + twB.x * twQ.x * twQ.x);
    vec2 twRigid = vec2(twAx + twDx * twNc - twH * twNs, twB.x * twAx * twAx + twDx * twNs + twH * twNc);
    // (a surface, the critical strip, follows the bow point by point; what stands off it rises along the bowed surface's
    // own normal there)
    #ifdef TWIST_SURFACE
      float twSs = 2.0 * twB.x * twQ.x;
      float twSc = inversesqrt(1.0 + twSs * twSs);
      twQ = vec2(twQ.x - twH * twSs * twSc, twB.x * twQ.x * twQ.x + twH * twSc);
    #else
      twQ = mix(twFlat, twRigid, smoothstep(0.0, 0.3, twH));
    #endif
    float twCos = cos(twA.x), twSin = sin(twA.x);
    twW.xy = twA.zw + vec2(twCos * twQ.x - twSin * twQ.y, twSin * twQ.x + twCos * twQ.y);
    mvPosition = viewMatrix * twW;
  }
`;
const TWIST = `
  if (uTwistOn > 0.5) {
    vec4 twW = uTwistCam * mvPosition;
    vec4 twA;
    vec2 twB;
    if (uTwistOn > 1.5) {
      // (on hyperspace's levels: this road's own row, a smooth curve through its samples; levelRoads.ts Road.at)
      int twR = int(clamp(floor((twW.w - 1.0) * ${(1 / (1 / 16384)).toFixed(1)} + 0.5), 0.0, ${(ROWS - 1).toFixed(1)}));
      twW.w = 1.0;
      float twF = clamp((-twW.z - uTwistFrom) / ${GRID.toFixed(1)}, 1.0, ${(TWIST_SAMPLES - 2).toFixed(1)});
      float twC = floor(twF + 0.5), twT = twF - twC;
      vec3 twM = vec3(0.5 * (0.5 - twT) * (0.5 - twT), 0.75 - twT * twT, 0.5 * (0.5 + twT) * (0.5 + twT));
      int twI = int(twC) * 2;
      twA = texelFetch(uRoads, ivec2(twI - 2, twR), 0) * twM.x + texelFetch(uRoads, ivec2(twI, twR), 0) * twM.y + texelFetch(uRoads, ivec2(twI + 2, twR), 0) * twM.z;
      twB = texelFetch(uRoads, ivec2(twI - 1, twR), 0).xy * twM.x + texelFetch(uRoads, ivec2(twI + 1, twR), 0).xy * twM.y + texelFetch(uRoads, ivec2(twI + 3, twR), 0).xy * twM.z;
    } else {
      float twF = clamp((-twW.z - (${TWIST_FROM.toFixed(1)})) / ${TWIST_STEP.toFixed(1)}, 0.0, ${(TWIST_SAMPLES - 1.001).toFixed(3)});
      int twI = int(twF);
      twA = mix(uTwist[twI], uTwist[twI + 1], twF - float(twI));
      twB = mix(uTwistBow[twI], uTwistBow[twI + 1], twF - float(twI));
    }
    vec2 twQ = twW.xy - vec2(twB.y, twA.y);
    // Standing on the bow (Ed, 2026-12-08: "objects on it should point according to the normal vector"): the surface
    // there is y = bow · x², and what stands on it turns rigidly with the surface's normal at its own origin (each mesh's,
    // or each instance's), so a pole or a bike in an outer lane leans with the slope; flat things on the surface (glows,
    // chevrons, sparks at rest) follow the surface point by point, blending to the rigid turn over their lowest 0.3 m.
    #ifdef USE_INSTANCING
      vec4 twO = uTwistCam * (modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0));
    #else
      vec4 twO = uTwistCam * (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0));
    #endif
    float twAx = twO.x - twB.y;
    float twSl = twB.x * twD(twAx);
    float twNc = inversesqrt(1.0 + twSl * twSl);
    float twNs = twSl * twNc;
    float twDx = twQ.x - twAx;
    float twH = twQ.y;
    vec2 twFlat = vec2(twQ.x, twQ.y + twB.x * twE(twQ.x) * twE(twQ.x));
    vec2 twRigid = vec2(twAx + twDx * twNc - twH * twNs, twB.x * twE(twAx) * twE(twAx) + twDx * twNs + twH * twNc);
    // (a surface, the critical strip, follows the bow point by point; what stands off it rises along the bowed surface's
    // own normal there)
    #ifdef TWIST_SURFACE
      float twSs = twB.x * twD(twQ.x);
      float twSc = inversesqrt(1.0 + twSs * twSs);
      twQ = vec2(twQ.x - twH * twSs * twSc, twB.x * twE(twQ.x) * twE(twQ.x) + twH * twSc);
    #else
      twQ = mix(twFlat, twRigid, smoothstep(0.0, 0.3, twH));
    #endif
    float twCos = cos(twA.x), twSin = sin(twA.x);
    twW.xy = twA.zw + vec2(twCos * twQ.x - twSin * twQ.y, twSin * twQ.x + twCos * twQ.y);
    mvPosition = viewMatrix * twW;
  }
`;

function applyTwist(shader: Shader): void {
  if (!shader.vertexShader.includes('gl_Position = projectionMatrix * mvPosition;') || shader.vertexShader.includes('uTwistOn')) return;
  if (levels.on) {
    // (a sprite faces the camera, and is turned with its road by the twist below: so on the levels, whose camera is itself rolled,
    // it is set upright first, or it would be turned twice)
    shader.vertexShader = shader.vertexShader.replace('mvPosition.xy += rotatedPosition;', `{
      vec2 twUp = uTwistOn > 1.5 ? normalize(vec2(uTwistCam[1].y, uTwistCam[0].y)) : vec2(1.0, 0.0);
      mvPosition.xy += vec2(twUp.x * rotatedPosition.x + twUp.y * rotatedPosition.y, twUp.x * rotatedPosition.y - twUp.y * rotatedPosition.x);
    }`);
  }
  // Before the bend (and the void's sink), on the straight road.
  shader.vertexShader = (levels.on ? TWIST_DECL : TWIST_DECL_OFF) + shader.vertexShader.replace(/\n\s*\{\s*\n\s*float bendDepth|gl_Position = projectionMatrix \* mvPosition;/, (hit) => `${levels.on ? TWIST : TWIST_OFF}${hit}`);
  Object.assign(shader.uniforms, { uTwist: twistTable, uTwistBow: twistBow, uTwistOn: twistOn, uTwistCam: twistCam });
  if (levels.on) Object.assign(shader.uniforms, { uRoads: { value: roads().texture }, uTwistFrom: twistFrom });
}

/**
 * Leave a material out of hyperspace's twist (the far scenery: the sky, the zeta range, the vortex, the stars). Its
 * program is told apart from the twisted ones, or three.js would share one compiled program between it and, say, a
 * bike's material of the same kind, and the bike would be left untwisted.
 */
export function keepUntwisted(m: THREE.Material): void {
  if (m.userData.noTwist) return;
  m.userData.noTwist = true;
  const own = m.customProgramCacheKey;
  m.customProgramCacheKey = function (this: THREE.Material) {
    return `${own.call(this)}|noTwist`;
  };
  m.needsUpdate = true;
}

/** How many times the near fade's distances a marked material fades over (1 unless marked with a longer reach). */
const nearReach = (m: THREE.Material): number => (typeof m.userData.nearFade === 'number' ? m.userData.nearFade : 1);

/**
 * Mark every material under `root` (meshes and sprites) to fade out close to the camera. Marking twice does nothing.
 * `reach`: fade over that many times the usual distances (for a thin thing, such as a lamp post, that is gone off the
 * edge of the screen before it comes within them).
 */
export function fadeNearCamera(root: THREE.Object3D, reach = 1): void {
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (!m) return;
    if (Array.isArray(m)) m.forEach((x) => markNearFade(x, reach));
    else markNearFade(m, reach);
  });
}

/** Mark one material to fade out close to the camera (over `reach` times the usual distances). */
export function markNearFade(m: THREE.Material, reach = 1): void {
  if (m.userData.nearFade) return;
  m.userData.nearFade = reach === 1 ? true : reach;
  m.customProgramCacheKey = nearCacheKey;
  m.needsUpdate = true;
}

/**
 * Lying on the road as it really is (Ed, 2026-12-10: "street lights and headlights shining on roads beneath them expect
 * them to be flat, and are half cut off if they are sloping"). A pool of light is a flat patch set at the road's height
 * at its own middle; where the road slopes (a ramp between levels, a drawbridge's leaf) its uphill half went under the
 * road and its downhill half floated over it. Whatever is marked with `layOnRoad` is bent, vertex by vertex, onto the
 * surface things on your road ride: each vertex is raised by how much higher that surface is under it than under the
 * patch's own middle. The surface is a strip of samples along the road (`rideSurface`, filled each frame by the World
 * from your road's own samples, so it is the road exactly as drawn, plus an open drawbridge's hump). A step of more than
 * RIDE_STEP metres (a broken deck's edge) is not followed: the patch stays flat there, as before. `userData.onRoad.value`
 * 0 turns it off for one material (a bike's pool while it rides off up the branch not taken).
 */
export const rideSurface = {
  tRide: { value: null as THREE.Texture | null },
  /** x: the distance the samples are baked at, y: metres of them behind it, z: metres they span */
  uRide: { value: new THREE.Vector3(0, 0, 1) },
};
/** metres: a change in the surface's height under a patch larger than this is a step, not a slope */
const RIDE_STEP = 2.5;

const ON_ROAD_DECL = `uniform sampler2D tRide;\nuniform vec3 uRide;\nuniform float uOnRoad;
float rideAt(float D) { return texture2D(tRide, vec2((D - uRide.x + uRide.y) / uRide.z, 0.5)).r; }\n`;
const ON_ROAD = `
  if (uOnRoad > 0.5) {
    float orUp = rideAt(uRide.x - (modelMatrix * vec4(transformed, 1.0)).z) - rideAt(uRide.x - modelMatrix[3].z);
    if (abs(orUp) < ${RIDE_STEP.toFixed(1)}) mvPosition.xyz += (viewMatrix * vec4(0.0, orUp, 0.0, 0.0)).xyz;
  }
`;

function applyOnRoad(shader: Shader, m: THREE.Material): void {
  if (!shader.vertexShader.includes('#include <project_vertex>') || shader.vertexShader.includes('uOnRoad')) return;
  // Straight after the patch's own place is worked out: before the twist, the void's sink and the bend, which carry it on.
  shader.vertexShader = ON_ROAD_DECL + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>${ON_ROAD}`);
  Object.assign(shader.uniforms, rideSurface, { uOnRoad: m.userData.onRoad });
}

/**
 * Mark a material to lie on the road as it really is (see rideSurface). Call it again on a clone (three.js does not
 * copy a material's program key): its programs are told apart from the unmarked.
 */
export function layOnRoad(m: THREE.Material): void {
  if (!m.userData.onRoad) m.userData.onRoad = { value: 1 };
  const own = m.customProgramCacheKey;
  if (own === nearCacheKey || (own as { onRoad?: boolean }).onRoad) return;
  const key = own === THREE.Material.prototype.customProgramCacheKey
    ? nearCacheKey
    : Object.assign(function (this: THREE.Material) {
      return `${own.call(this)}|onRoad`;
    }, { onRoad: true });
  m.customProgramCacheKey = key;
  m.needsUpdate = true;
}

/** Turn lying on the road on or off for one marked material (no new program: a uniform). */
export function setOnRoad(m: THREE.Material, on: boolean): void {
  if (m.userData.onRoad) m.userData.onRoad.value = on ? 1 : 0;
}

export function applyBend(shader: Shader, material?: THREE.Material): void {
  const patched = bendVertexShader(shader.vertexShader);
  if (patched !== shader.vertexShader) {
    shader.vertexShader = patched;
    shader.uniforms.uBend = bend;
  }
  if (material?.userData.onRoad) applyOnRoad(shader, material);
  if (material?.userData.roadCut) applyRoadCut(shader);
  if (material?.userData.nearFade) applyNearFade(shader, material);
  if (material?.userData.farMist) applyFarMist(shader, material);
  if (material?.userData.voidSink) applyVoid(shader, material);
  if (!material?.userData.noTwist) applyTwist(shader);
  if (material?.userData.holes) applyHoles(shader, material);
  // The bikes' headlights, on everything lit (headlights.ts).
  applyHeadlights(shader);
  // (and behind the riders, for a headset, all but the far scenery glitches out)
  if (!material?.userData.noTwist) applyGlitch(shader, voidCam);
  const frag = shader.fragmentShader;
  if (frag && frag.includes('#include <colorspace_fragment>') && !frag.includes('isnan(gl_FragColor)')) {
    shader.fragmentShader = frag.replace('#include <colorspace_fragment>', `#include <colorspace_fragment>${SANITISE}`);
  }
}

/**
 * The road cut away over an open drawbridge's bascule (drawbridge.ts): the leaves are the bridge's own, and the
 * gap between them is open water. Whatever is marked with `cutWithRoad` (your road's surface, its barriers and
 * their glow) is not drawn between `roadCut.value.x` and `.y`, in the world's z (the bikes at 0, ahead negative;
 * x the nearer). Both 1e6: nothing cut, as before.
 */
export const roadCut = { value: new THREE.Vector2(1e6, 1e6) };

function applyRoadCut(shader: Shader): void {
  const frag = shader.fragmentShader;
  const line = 'gl_Position = projectionMatrix * mvPosition;';
  if (!frag || !shader.vertexShader.includes(line) || shader.vertexShader.includes('vRoadCutZ') || !frag.includes('void main() {')) return;
  shader.vertexShader = 'varying float vRoadCutZ;\n' + shader.vertexShader.replace(line, `vRoadCutZ = (modelMatrix * vec4(transformed, 1.0)).z;\n  ${line}`);
  shader.fragmentShader = 'uniform vec2 uRoadCut;\nvarying float vRoadCutZ;\n' + frag.replace('void main() {', 'void main() {\n  if (vRoadCutZ < uRoadCut.x && vRoadCutZ > uRoadCut.y) discard;');
  shader.uniforms.uRoadCut = roadCut;
}

/** Mark a material to be cut away over an open drawbridge (see roadCut). Its programs are told apart from the unmarked. */
export function cutWithRoad(m: THREE.Material): void {
  if (m.userData.roadCut) return;
  m.userData.roadCut = true;
  const key = m.customProgramCacheKey;
  m.customProgramCacheKey = function (this: THREE.Material) {
    return `${key.call(this)}|roadCut`;
  };
}

type Hook = (shader: never, renderer: never) => void;

/**
 * A material that sets its own `onBeforeCompile` replaces the default one that
 * `installBend` puts on every material, and with it the bend: it would then be
 * drawn on the straight road while the road curves away under it (far
 * obstacles off to one side, sliding into their lane as they come near). Wrap
 * such a hook in this to keep the bend. The hook's own text is kept as the
 * program cache key, so materials that told their programs apart before still do.
 */
export function withBend<T extends Hook>(hook: T): T {
  const wrapped = function (this: THREE.Material, shader: never, renderer: never) {
    applyBend(shader as unknown as Shader, this);
    hook(shader, renderer);
  } as unknown as T;
  wrapped.toString = () => hook.toString();
  return wrapped;
}

let installed = false;
/** Make every material bend by default. Call once, before anything is drawn. */
export function installBend(): void {
  if (installed) return;
  installed = true;
  THREE.Material.prototype.onBeforeCompile = function (this: THREE.Material, shader) {
    applyBend(shader as unknown as Shader, this);
  };
}

/** Set the bend for a point along the road: slow, wandering curves and gentle hills. */
export function updateBend(dist: number, strength = 1): void {
  const curve = Math.sin(dist / 410) * 0.55 + Math.sin(dist / 173 + 1.3) * 0.3 + Math.sin(dist / 97 + 4.1) * 0.15;
  const hill = Math.sin(dist / 330 + 0.7) * 0.6 + Math.sin(dist / 141 + 2.2) * 0.4;
  bend.value.set(curve * 0.0011 * strength, hill * 0.00022 * strength);
}
