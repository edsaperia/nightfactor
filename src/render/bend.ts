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

export function applyBend(shader: Shader): void {
  const patched = bendVertexShader(shader.vertexShader);
  if (patched !== shader.vertexShader) {
    shader.vertexShader = patched;
    shader.uniforms.uBend = bend;
  }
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
  const wrapped = ((shader: never, renderer: never) => {
    applyBend(shader as unknown as Shader);
    hook(shader, renderer);
  }) as T;
  wrapped.toString = () => hook.toString();
  return wrapped;
}

let installed = false;
/** Make every material bend by default. Call once, before anything is drawn. */
export function installBend(): void {
  if (installed) return;
  installed = true;
  THREE.Material.prototype.onBeforeCompile = function (shader) {
    applyBend(shader as unknown as Shader);
  };
}

/** Set the bend for a point along the road: slow, wandering curves and gentle hills. */
export function updateBend(dist: number, strength = 1): void {
  const curve = Math.sin(dist / 410) * 0.55 + Math.sin(dist / 173 + 1.3) * 0.3 + Math.sin(dist / 97 + 4.1) * 0.15;
  const hill = Math.sin(dist / 330 + 0.7) * 0.6 + Math.sin(dist / 141 + 2.2) * 0.4;
  bend.value.set(curve * 0.0011 * strength, hill * 0.00022 * strength);
}
