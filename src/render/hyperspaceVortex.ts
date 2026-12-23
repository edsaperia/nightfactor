/**
 * The vortex on hyperspace's horizon (src/render/hyperspace.ts): the prime spiral of Dirichlet's theorem, its dots
 * placed once (VORTEX_P_MAX, primesTo) and drawn as streaking stars (STARS, starStage), turned and pinned to the
 * camera's view (drawVortex, placeVortex, pinVortex), and the horizon led into hyperspace (leadOn). Hyperspace keeps
 * the state; the functions take it as their first parameter. hyperspace.ts re-exports STARS and starStage.
 */
import { levelsText } from '../levelsOn';
import * as THREE from 'three';
import type { Stretch } from '../sim/sim';
import { live } from './colors';
import { MAX_SCORE } from '../sim/primes';
import { keepUntwisted } from './bend';
import { PTS_FRAG, PTS_VERT } from './hyperspaceShaders';
import { T0, METRES_PER_T, LEAD_EASE, leadTargets, horizonOf, VORTEX_TURN_M, TUNNEL_FAR, TUNNEL_NEAR, TUNNEL_CURVE } from './hyperspaceParts';
import type { Hyperspace, HyperspaceScene } from './hyperspace';

/** what the vortex needs kept for it: hyperspace keeps it, or whoever else shows it in their sky (src/clouds/spiral.ts) */
export type VortexState = Pick<Hyperspace, 'vortex' | 'vortexMat' | 'vortexGlow' | 'winkT' | 'starStage' | 'starDim' | 'endGlow' | 'endWiden' | 'horizon' | 'speed' | 'zeros' | 'tAt' | 'placeVortex' | 'pinRoll' | 'aimQ' | 'zAxis' | 'forward' | 'white'> & { current: Pick<Stretch, 'from'> | null };

/**
 * The vortex (Ed, 2026-12-07: "by dirichlet spiral I mean something like this, that goes all the way off the edge of
 * the screen and grows and glows in a bright colour"; then "I think it might have to do with polar coordinates"): the
 * prime spiral of Dirichlet's theorem, as 3Blue1Brown draws it. Every prime p is a dot at polar coordinates (r, θ) =
 * (p, p), the angle in radians. Since 2π is very nearly 44/7, the whole numbers up to a few thousand fall on 44 curved
 * arms, one for each remainder on division by 44; the primes keep only to the 20 arms whose remainder shares no factor
 * with 44 (Dirichlet's theorem: those are the ones with primes, and in equal shares), so a field of glowing dots on
 * twenty-odd arms sweeps out from a dense centre, a galaxy. As the number grows, primes further out are added (from the
 * primes to 60,000 at ten billion, where hyperspace begins, to 120,000 near the ceiling), the arms reach further; drawn as a tunnel (placeVortex).
 * Its dots are placed once (their directions worked out in double precision; the GPU only scales and turns them), one
 * draw call.
 */
export const VORTEX_P_MAX = 120000;
/**
 * The starfield's stars (Ed, 2026-12-13: "The dirichilet dots winks into existence when the transition into starfield
 * happens. At first they don't streak at all and are just dots, like a night sky. Towards the end they're long bright
 * lines"): HyperspaceScene.starStage.
 * - `wink`: seconds over which the stars come out, one by one, from the moment the starfield is shown (the transition).
 * - `maxLen`: a streak's length at the ceiling, as a share of the tunnel (about the longest before, at the top speed).
 * - `dotScale`: a star's size as a dot, times a streak's width.
 * - `ease`: the streaks' growth from the transition to the ceiling, on the log scale, to this power (most of it late).
 * - `still`: how fast the stars pour past just after the transition, a share of their pace at the ceiling.
 * - `dim`: their brightness just after the transition, a share of theirs at the ceiling (the most, as before).
 * - `stage`: 0 to 1 sets the stage whatever the number (`?stars=`), below 0 the number's.
 */
export const STARS = { wink: 1, maxLen: 0.045, dotScale: 1.4, ease: 2, still: 0.12, dim: 0.75, stage: -1 };

/** How far the number is from the transition (starfieldAt) to the ceiling, 0 to 1, on the log scale (STARS). */
export function starStage(score: number, starfieldAt: number): number {
  const a = Math.log(Math.max(2, starfieldAt));
  const b = Math.log(MAX_SCORE);
  return b > a ? Math.min(1, Math.max(0, (Math.log(Math.max(1, score)) - a) / (b - a))) : 1;
}
/** The primes up to n (a sieve). */
export function primesTo(n: number): number[] {
  const sieve = new Uint8Array(n + 1);
  const out: number[] = [];
  for (let i = 2; i <= n; i++) {
    if (sieve[i]) continue;
    out.push(i);
    for (let j = i * i; j <= n; j += i) sieve[j] = 1;
  }
  return out;
}

/** The vortex's mesh, one draw call, not yet placed. `sky`: as far off as the stars, so that everything in the world stands before it. */
export function makeVortex(sky = false): { mesh: THREE.Mesh; material: THREE.ShaderMaterial } {
  const primes = primesTo(VORTEX_P_MAX);
  // one quad, x along the streak (0 tail, 1 head), y across; one instance a prime
  const vgeo = new THREE.InstancedBufferGeometry();
  vgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -0.5, 0, 1, -0.5, 0, 1, 0.5, 0, 0, 0.5, 0]), 3));
  vgeo.setIndex([0, 1, 2, 0, 2, 3]);
  vgeo.setAttribute('aP', new THREE.InstancedBufferAttribute(Float32Array.from(primes), 1));
  const directions = new Float32Array(primes.length * 2);
  for (let i = 0; i < primes.length; i++) {
    directions[2 * i] = Math.cos(primes[i]);
    directions[2 * i + 1] = Math.sin(primes[i]);
  }
  vgeo.setAttribute('aDir', new THREE.InstancedBufferAttribute(directions, 2));
  vgeo.instanceCount = primes.length;
  const material = new THREE.ShaderMaterial({
    vertexShader: levelsText(PTS_VERT),
    fragmentShader: PTS_FRAG,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTurn: { value: 0 }, uCount: { value: 1500 }, uFlow: { value: 0 }, uLen: { value: 0.02 }, uNear: { value: TUNNEL_NEAR },
      uFar: { value: TUNNEL_FAR }, uR0: { value: 30 }, uR1: { value: 70 }, uWidthPx: { value: 2.5 }, uViewport: { value: new THREE.Vector2(1280, 720) },
      uOpacity: { value: 0 }, uA: { value: new THREE.Color() }, uHot: { value: new THREE.Color() }, uOpen: { value: 0 },
      uWinkT: { value: 1e3 }, uWinkDur: { value: 1 }, uDotScale: { value: 1.4 }, uBehind: { value: sky ? 1 : 0 },
    },
  });
  keepUntwisted(material);
  const mesh = new THREE.Mesh(vgeo, material);
  mesh.frustumCulled = false;
  mesh.name = 'vortex';
  return { mesh, material };
}

/**
 * The lead-in on the horizon (Ed, 2026-12-09; leadTargets, horizonOf): eased, so it never jumps, and turning back
 * smoothly if what it was heading for is taken away (a wipeout before the strip was reached forgets it).
 */
export function leadOn(v: Hyperspace, p: HyperspaceScene, cur: Stretch | null): void {
  const strength = Math.max(0, Math.min(1, p.lead ?? 0));
  const aim = leadTargets(p.hyperspace, p.dist, strength);
  // through a wipeout's fade the lead-out is held where it was (the void gives way over WIPE_FADE on its own)
  if (cur?.wipe) aim.out = v.leadOut;
  const k = 1 - Math.exp(-Math.max(0, p.dt) / LEAD_EASE);
  v.leadIn += (aim.into - v.leadIn) * k;
  v.leadOut += (aim.out - v.leadOut) * k;
  if (aim.into === 0 && v.leadIn < 1e-3) v.leadIn = 0;
  if (aim.out === 0 && v.leadOut < 1e-3) v.leadOut = 0;
  v.horizon = horizonOf(v.here, v.leadIn, v.leadOut);
}

/**
 * The vortex, as far as the horizon has gone over to the void: whole in the void, and with the lead-in (Ed, 2026-12-09)
 * already rising faintly at the end of the street from the moment the number reaches ten billion (and dimming from the
 * moment the strip's end is placed). It hangs in the camera's own frame (pinVortex), apart from the strip's group, so
 * it is drawn while the strip is not yet, and eases away if a wipeout forgets the strip coming.
 */
export function drawVortex(v: VortexState, p: Pick<HyperspaceScene, 'vortexShare' | 'speed' | 'starStage' | 'dt' | 'dist' | 'score'>): void {
  const sky = v.horizon * p.vortexShare;
  v.vortex.visible = sky > 0.01;
  v.speed = p.speed;
  v.starStage = p.starStage;
  // (the wink-in's clock: held at 0 while the starfield is not shown, so the stars come out whenever it is)
  if (!v.vortex.visible) v.winkT = 0;
  else v.winkT = Math.min(1e3, v.winkT + p.dt);
  if (v.vortex.visible) v.placeVortex(p.dist, p.score, p.dt);
  const vu = v.vortexMat.uniforms;
  // (as bright overall however many primes it draws: twice as many at the top speeds would otherwise double the glare
  // at its centre, where the road heads, and swallow the poles coming)
  vu.uWinkT.value = v.winkT;
  vu.uWinkDur.value = Math.max(0.01, STARS.wink);
  vu.uDotScale.value = STARS.dotScale;
  vu.uOpacity.value = 0.55 * sky * v.vortexGlow * v.starDim * v.endGlow * Math.min(1, Math.sqrt(60000 / Math.max(60000, vu.uCount.value)));
  // a bright colour from the palette: its accent (the jump ramps' colour), warming to near-white at the brightest dots
  vu.uA.value.copy(live.accent.color).multiplyScalar(1.3);
  vu.uHot.value.copy(live.accent.color).lerp(v.white, 0.65).multiplyScalar(1.4);
  // The ending: the dots themselves whiten as they brighten, so their light adds up to white (not to the accent's hue).
  if (v.endGlow > 1) {
    const k = Math.min(1, (v.endGlow - 1) / 4);
    vu.uA.value.lerp(v.white, k);
    vu.uHot.value.lerp(v.white, k);
  }
}

/**
 * The vortex as a tunnel (Ed, 2026-12-07: "I'd like the dirichlet spiral to feel more tunnel-like ... can we make it
 * 3D and the further out points are closer?"): each prime, at its place on the spiral, stands in a funnel round the
 * road, its centre far ahead at the vanishing point and its outer arms coming round past the camera; the points pour
 * towards you with the bikes' speed (each fading out before it reaches the camera and in again at the far centre).
 * It turns as t climbs, widens a little as the bikes ride deeper in and as the number grows (primes further out).
 */
export function placeVortex(v: VortexState, dist: number, score: number, dt: number): void {
  const t = v.tAt(dist + 1150);
  const deep = Math.min(1, Math.max(0, dist - (v.current?.from ?? dist)) / 3000);
  // (powers of ten past hyperspace's start, ten billion: about six to the ceiling)
  const digits = Math.max(0, Math.log10(Math.max(1, score)) - 10);
  const u = v.vortexMat.uniforms;
  // (a tunnel wants many: the primes to 60,000 at ten billion, about 6,000 points, to 120,000 at the ceiling; one draw call.
  // It doubled over 6.5 powers of ten when hyperspace began at a billion, over 3.9 from a trillion; now over the six it has from ten billion.)
  u.uCount.value = Math.min(VORTEX_P_MAX, 60000 * Math.pow(2, digits / 5.9));
  // (turning with the road ridden, so faster the faster you go, but slowly: 0.2 rad per VORTEX_TURN_M metres; Ed,
  // 2026-12-09, "the spin should speed up as you go faster, but slowly overall"; it was per 36 m, a turn in about 7.6 s
  // at a billion, now about 23 s there and 14 s at the ceiling)
  u.uTurn.value = -(t - T0) * 0.2 * (METRES_PER_T / VORTEX_TURN_M);
  // Pouring towards the camera with the speed: half way along a point comes on at about 1.3 times the bikes' speed,
  // near the camera at about their own; the faster they go the faster it pours past.
  const span = (TUNNEL_FAR - TUNNEL_NEAR) * TUNNEL_CURVE * Math.pow(0.5, TUNNEL_CURVE - 1);
  // (the stars' stage sets their pour, their streaks and their brightness: STARS; Ed, 2026-12-13)
  const stage = STARS.stage >= 0 ? Math.min(1, STARS.stage) : v.starStage;
  const grown = Math.pow(Math.max(0, stage), STARS.ease);
  v.starDim = STARS.dim + (1 - STARS.dim) * grown;
  const pour = STARS.still + (1 - STARS.still) * grown;
  u.uFlow.value = (u.uFlow.value + (dt * v.speed * 1.3 * pour) / span) % 1;
  // A tight centre, widening to pass the camera beyond the screen's edges; a little wider deeper in and as the number grows.
  u.uR0.value = 4;
  u.uR1.value = 55 * (0.9 + 0.1 * deep) * (1 + 0.04 * digits);
  // the streaks: none just after the transition (points), then short dashes, long lines near the ceiling
  u.uLen.value = STARS.maxLen * grown;
  // Its centre is pinned to the middle of the screen (pinVortex). The zeros, which used to swing its centre across the
  // road, now brighten it instead: a pulse as each zero passes under the bikes.
  const tNow = v.tAt(dist);
  let near = Infinity;
  for (const z of v.zeros) near = Math.min(near, Math.abs(z - tNow) * METRES_PER_T);
  const pulse = Math.exp(-((near / 14) ** 2));
  v.vortexGlow = (0.75 + 0.25 * deep) * (1 + 0.45 * pulse);
}

/**
 * The vortex's centre pinned to the middle of the screen, the tunnel set in the camera's own frame (its far centre on
 * the line of sight), and turned as the camera rolls with the strip (Ed, 2026-12-07: "the spiral in the background moves around
 * a lot; I think the center should be pinned to the middle of the screen and it rotates as you rotate"). Each frame,
 * once the camera is placed.
 */
export function pinVortex(v: VortexState, camera: THREE.Camera, roll: number, width: number, height: number, aim: THREE.Vector3 | null = null): void {
  if (!v.vortex.visible) return;
  camera.updateMatrixWorld();
  // the tunnel's frame is the camera's own: its far centre on the line of sight, its points coming round past it
  v.vortex.position.copy(camera.position);
  const u = v.vortexMat.uniforms;
  u.uViewport.value.set(width, height);
  // about 2.5 pixels wide on a 720-line screen, as wide for its size on any other
  // (the ending: the streaks widen as they brighten, until they overlap and fill the screen with their light)
  u.uWidthPx.value = 2.5 * Math.max(0.75, height / 720) * v.endWiden;
  v.pinRoll.setFromAxisAngle(v.zAxis, -roll);
  v.vortex.quaternion.copy(camera.quaternion);
  // (the puzzle field: its centre on where the road goes, `aim` the direction there in the camera's frame, so the far
  // end of a curving road never slides across the tunnel: Ed, 2026-12-09, "I'd like to see the background following the
  // road")
  if (aim) v.vortex.quaternion.multiply(v.aimQ.setFromUnitVectors(v.forward, aim));
  v.vortex.quaternion.multiply(v.pinRoll);
  if (v.vortex.parent) v.vortex.parent.worldToLocal(v.vortex.position);
}
