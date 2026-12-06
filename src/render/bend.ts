/**
 * Bends the world so the road curves and rolls in the distance. The game
 * itself is played on a straight road: this only moves where things are drawn.
 * Everything nearer than `BEND_START` metres stays exactly where the rules
 * say it is, so what you dodge is where it looks.
 *
 * It works by patching every material's vertex shader as it is compiled.
 */
import * as THREE from 'three';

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
  return `${this.onBeforeCompile.toString()}|nearFade${softFade(this) ? (this.blending === THREE.AdditiveBlending ? '+' : '~') : ''}${nearReach(this) === 1 ? '' : `x${nearReach(this)}`}`;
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

export function applyBend(shader: Shader, material?: THREE.Material): void {
  const patched = bendVertexShader(shader.vertexShader);
  if (patched !== shader.vertexShader) {
    shader.vertexShader = patched;
    shader.uniforms.uBend = bend;
  }
  if (material?.userData.nearFade) applyNearFade(shader, material);
  const frag = shader.fragmentShader;
  if (frag && frag.includes('#include <colorspace_fragment>') && !frag.includes('isnan(gl_FragColor)')) {
    shader.fragmentShader = frag.replace('#include <colorspace_fragment>', `#include <colorspace_fragment>${SANITISE}`);
  }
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
