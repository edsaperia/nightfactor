/**
 * Everything in the road, the debris of a cyberpunk city in decline. What a
 * thing is tells you its prime: a battered holo-cone is 2, a dead drone on a
 * rubbish heap 3, a leaking power cell 5, and so on up through a street-food
 * cart, wrecked taxis, rusting freight pods and a derelict robo-bus to an
 * abandoned crane, a derelict walker mech, a decommissioned rocket and the
 * decaying mega-spires. Enemy riders are the exception: they ride the bike
 * that belongs to their prime.
 *
 * The models are in `obstacleModels.ts`, built once per kind and shared. They
 * keep their natural materials, rusting and tagged with graffiti; their accent
 * lights, like the hologram number above each, take the prime's colour from
 * the current palette, and many of their lights are failing or dying. Visuals are pooled and reused, and a handful of real
 * lights follow whatever is nearest.
 */
import * as THREE from 'three';
import { calmShare, HAZARD_CALM } from './hazardCalm';
import { footDistance, OBSTACLE_SCALE, OBSTACLE_SHAPE, trioParts, type LadderKind, type Obstacle, type ObstacleKind, type Wall } from '../sim/sim';
import { tuning } from '../sim/tuning';
import { columnModel, dressFor, dressReady, stageDress } from './obstacleCatalogue';
import { ConeColumns } from './coneColumns';
import { MarketScenery } from './market';
import { budgetNow, perfEnd, perfNote, perfStart } from '../perf';
import { bikeDetail, bikeEnvironment, generateBike, generateBikeSteps, wornTexture, type Bike, type Era } from './bike';
import { hazardHolo, live, liveColorVersion, livePrime, primeTier, colourKey } from './colors';
import { fadeNearCamera, markHoles, markNearFade, nearFade, withBend } from './bend';
import { HOLES_MAX, holedClone, makeHoleUniforms, rimColour } from './burnHoles';
import { addRemap } from './remap';
import { easeLit, LIT_FLOOR, litOf, makeLabel, setHologram, setHologramLit } from './labels';
import { drawnTop, NUMBER_ABOVE, NUMBER_LIFT, NUMBER_SCALE, NUMBER_SIZE, TALL_TOP } from './numberPlace';
import { BUILDERS, modelFor, SLOTS, type Model, type Slot } from './obstacleModels';
import { graffitiAtlas, graffitiShader, updateGraffitiInks } from './graffiti';
import { addMotion, gaitBeat, gaitSteps } from './motion';
import { Duels, targetFight, type Fighter, type Pose } from './duels';
import type { Fight } from './obstacleModels';
/** The kinds of big machine crossfire may shoot at (duels.ts `Fighter.target`), and the tallest a target's hit is kept apart by. */
const MACHINE_KINDS = new Set(['industry', 'war', 'titan', 'colossus']);
const TARGET_TOPS = 64;
import { makeGroundGlow } from './world';
import { REAL_LIGHTS, NO_SHAPE, SPARE_RIDER_BIKES, trimSpares, BUILD_BUDGET, ACCENT, flameVertex, flameFragment, Visual, Footfall, BurnCut, Burnt, BURNT_MOST, FALL, SCENE_FALL, FALL_ROCKET, FALL_FIRE, FALL_SMOKE, FALL_CHUNK, FALL_DUST, BURNT_BEHIND, BURNT_LONGEST, RIM_PAINTED, WHITE_LIGHT, OBSTACLE_LIGHT_DEFAULTS, OBSTACLE_WHITE_CAP, CAR_LOOK, carPose, BEACON_LIGHT, makeArrowTexture, makeSignTexture, decay, HazardUniforms, HAZARD, recolourRider, enemyPaintOf, paintRider, NO_PARTNERS, SceneryHolder, STRUCK, placeOwnLight, STRUCK_HIGH, struckLanes, RIDER_SLICE, REHEARSAL_ROOM } from './obstacleParts';
export { trimSpares, obstacleName, obstacleDebris, type Footfall, type BurnCut, OBSTACLE_LIGHT_DEFAULTS, OBSTACLE_WHITE_CAP, OBSTACLE_LIGHT, CAR_LOOK, carPose, BEACON_LIGHT, HAZARD, enemyPaintOf, enemyPaintUnder, type SceneryHolder, placeOwnLight, struckLanes } from './obstacleParts';

export class Obstacles {
  readonly group = new THREE.Group();
  private spare = new Map<ObstacleKind, Visual[]>();
  private spareBikes = new Map<string, Bike[]>();
  /** the era enemy riders are built in: the formation's (View.followEra), so they ride the same machines as you */
  era: Era = 'today';
  private bikeKey = (prime: number) => `${prime}/${this.era}`;
  private live = new Map<number, Visual>();
  private lights: THREE.PointLight[] = [];
  private time = { value: 0 };
  private arrowTex = makeArrowTexture();
  /** hazard lamps: two sets that flash in turn */
  private blink = { a: { value: 1 }, b: { value: 1 } };
  /** the hazard look (\`look.hazard\`, which the view copies in) and the palette's hazard colour */
  private hz: HazardUniforms = {
    uHazard: { value: 1 }, uHazardColor: { value: live.hazard.color }, uStripeYellow: { value: 0 },
    uHzMix: { value: new THREE.Vector4() }, uHzMix2: { value: new THREE.Vector4() },
    uLightLook: { value: new THREE.Vector4(OBSTACLE_LIGHT_DEFAULTS.highlight, OBSTACLE_LIGHT_DEFAULTS.wash, OBSTACLE_LIGHT_DEFAULTS.rim, OBSTACLE_LIGHT_DEFAULTS.fill) }, uWash: { value: new THREE.Vector4(0, 1.5, 0, 0) },
    uWashCol: { value: new THREE.Color(1.0, 0.94, 0.85) }, uRimCol: { value: new THREE.Color() }, uFillCol: { value: new THREE.Color() },
  };
  /** the models' own lamps, panels, screens and accents: extra brightness (0: as built) */
  private selfLit = { value: OBSTACLE_LIGHT_DEFAULTS.selfLit };
  /** the brightest a white light may go (OBSTACLE_WHITE_CAP; 0: no hold) */
  private whiteCap = { value: OBSTACLE_WHITE_CAP };

  /**
   * How the obstacles are seen (Ed, 2026-12-12; OBSTACLE_LIGHT): the hazard highlight (1: as before, 0: none), the
   * bikes' headlight wash, a neutral rim in the sky's colour, more fill light, and their own lights brighter. Uniforms
   * only: no program is compiled.
   */
  setLight(l: { highlight: number; wash: number; rim: number; fill: number; selfLit: number; whiteCap?: number }): void {
    this.hz.uLightLook.value.set(Math.max(0, l.highlight), Math.max(0, l.wash), Math.max(0, l.rim), Math.max(0, l.fill));
    this.selfLit.value = Math.max(0, l.selfLit);
    if (l.whiteCap !== undefined) this.whiteCap.value = l.whiteCap;
  }

  /** The rim's and the fill's colours from the palette's sky light, as it drifts: its hue, brightened evenly. */
  private lightColours(): void {
    const sky = live.hemiSky.color;
    const top = Math.max(sky.r, sky.g, sky.b, 1e-3);
    this.hz.uRimCol.value.copy(sky).multiplyScalar(1 / top).lerp(WHITE_LIGHT, 0.35).multiplyScalar(0.8);
    this.hz.uFillCol.value.copy(sky).multiplyScalar(1 / top).lerp(WHITE_LIGHT, 0.5).multiplyScalar(0.45);
  }

  /** Where the formation is across the road (metres: its middle and half its width), for the headlight wash. */
  setWash(middle: number, halfWidth: number): void {
    this.hz.uWash.value.set(middle, halfWidth, 0, 0);
  }

  /** How calm the hazard look is (HAZARD_CALM): 0 the look before 2026-12-09, 1 the calm look. */
  set hazardCalm(k: number) {
    const c = HAZARD_CALM;
    this.hz.uHzMix.value.set(calmShare(c.body, k), calmShare(c.chevrons, k), calmShare(c.edges, k), calmShare(c.rim, k));
    this.hz.uHzMix2.value.set(calmShare(c.wash, k), calmShare(c.width, k), calmShare(0, k), Math.max(0, Math.min(1, k)));
  }

  /** Concrete road barriers' stripes always yellow (true) or in the palette's hazard colour (false). */
  set stripeYellow(on: boolean) {
    this.hz.uStripeYellow.value = on ? 1 : 0;
  }
  /** the live colours this was last painted in (see liveColorVersion) */
  private painted = -1;

  /** How much of the hazard look to draw: 0 is the look before it, 1 is all of it. */
  set hazard(amount: number) {
    this.hz.uHazard.value = Math.max(0, amount);
  }
  get hazard(): number {
    return this.hz.uHazard.value;
  }

  // Shared materials, one per slot; the accents one per prime.
  private materials: Record<Exclude<Slot, 'accent'>, THREE.Material>;
  /**
   * The moving copies of the paint, metal and lights (idle motion, motion.ts): the same materials with the turns in
   * their vertex shader, for models with moving parts. A model wears one set or the other, so no draw call is added.
   */
  private moving: Record<'paint' | 'metal' | 'glow', THREE.Material>;
  /** how much the heavy mechs move (\`look.mechMotion\`, which the view copies in; 0 still) */
  readonly mechMotion = { value: 1 };
  /** how much the heavy mechs' torsos turn toward the riders, sweep or spin (\`look.mechTrack\`; 0 the idle twist alone) */
  readonly mechTrack = { value: 1 };
  /** the riders' speed (m/s), from how far they went in the last frame: a mech's torso swings round in about a second */
  readonly mechSpeed = { value: 55 };
  /**
   * Where the mechs' gait keeps time from (motion.ts `uGaitZ`, world z): the bikes, so its distance is the rules' own
   * (`footDistance` counts from them) and a stomping foot lands at the rules' moment, wherever the camera is.
   */
  readonly gaitZ = { value: 0 };
  /** this frame's footfalls of the mechs in their gait (`stepMechs`): for the camera's jolt, the dust and the sound */
  readonly footfalls: Footfall[] = [];
  /** mechs and tanks fighting their neighbours (duels.ts; \`look.duels\`, which the view copies into \`duels.share\`) */
  readonly duels = new Duels();
  private fighters: Fighter[] = [];
  private lastDist = Number.NaN;
  /**
   * The idle motion's own clock (`uIdleTime`): it runs at `idleRate` times real time, so the rate can be tuned
   * without the turns jumping. `idleRate` is `look.obstacleMotion` (1 by default, 0 still), which the view copies in.
   */
  readonly idleTime = { value: 0 };
  idleRate = 1;
  private accents = new Map<number, THREE.MeshBasicMaterial>();
  /** the same, as a list (walked without allocating) */
  private accentList: { level: number; m: THREE.MeshBasicMaterial }[] = [];
  private sign: THREE.MeshBasicMaterial;
  /** textures to put on the card in the warm-up, before play (the sign atlas: its canvas is freed once it is there) */
  warmUpTextures: () => THREE.Texture[] = () => [];
  private tags: THREE.MeshStandardMaterial;

  /**
   * Lights in a city in decline (see \`LIGHT_KINDS\`): steady, hazard lamps
   * flashing in turn, failing (stuttering, with bad spells), or dying (dark
   * with the odd sputter). Used by the lights, the accents and the signs.
   */
  private lightsShader = (shader: THREE.WebGLProgramParametersWithUniforms): void => {
    shader.uniforms.uBlinkA = this.blink.a;
    shader.uniforms.uBlinkB = this.blink.b;
    shader.uniforms.uTime = this.time;
    shader.uniforms.uSelfLit = this.selfLit;
    shader.uniforms.uWhiteCap = this.whiteCap;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aBlink;\nvarying float vBlink;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBlink = aBlink;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uBlinkA;
uniform float uBlinkB;
uniform float uTime;
uniform float uSelfLit;
uniform float uWhiteCap;
varying float vBlink;
float lHash(float n) { return fract(sin(n) * 43758.5453); }
float lightLevel(float b) {
  float kind = floor(b + 0.001);
  float seed = fract(b) * 97.0;
  if (kind < 0.5) return 1.0;
  if (kind < 1.5) return uBlinkA;
  if (kind < 2.5) return uBlinkB;
  if (kind > 4.5) {
    // running: bright pulses travelling along the cable, four at a time, a soft glow between
    float x = fract(fract(b) * 4.0 - uTime * 0.45);
    return 0.12 + 2.4 * smoothstep(0.78, 0.97, x) * (1.0 - smoothstep(0.97, 1.0, x));
  }
  float tick = floor(uTime * 14.0 + seed);
  if (kind < 3.5) {
    float spell = step(0.8, lHash(seed + floor(uTime * 1.7 + seed)));
    float h = lHash(seed * 3.1 + tick);
    return spell > 0.5 ? (h > 0.5 ? 1.0 : 0.05) : (h > 0.06 ? 1.0 : 0.3);
  }
  return lHash(seed * 7.3 + tick) > 0.93 ? 0.8 : 0.03;
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb *= lightLevel(vBlink) * (1.0 + uSelfLit);
// (white light held to uWhiteCap as far as it is white: OBSTACLE_WHITE_CAP)
if (uWhiteCap > 0.0) {
  float hi = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
  float lo = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
  float white = 1.0 - smoothstep(0.3, 0.7, (hi - lo) / max(hi, 1e-4));
  if (hi > uWhiteCap) diffuseColor.rgb *= mix(1.0, uWhiteCap / hi, white);
}`);
  };

  constructor(private glowTex: THREE.Texture) {
    // The calm hazard look unless told otherwise (look.hazardCalm).
    this.hazardCalm = 1;
    const worn = bikeDetail.texture ? wornTexture() : null;
    const env = bikeEnvironment();
    const paint = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.82, metalness: 0.3, map: worn, roughnessMap: worn, bumpMap: worn, bumpScale: 1.5,
      envMap: env, envMapIntensity: 0.45,
    });
    const metal = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.5, metalness: 0.85, map: worn, roughnessMap: worn, envMap: env, envMapIntensity: 1.0,
    });
    paint.onBeforeCompile = withBend(decay(0.9, this.hz, true));
    metal.onBeforeCompile = withBend(decay(0.6, this.hz, false));
    const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
    glow.onBeforeCompile = withBend(this.lightsShader);
    this.sign = new THREE.MeshBasicMaterial({ map: makeSignTexture(), color: new THREE.Color(1.5, 1.5, 1.5) });
    this.warmUpTextures = () => (this.sign.map ? [this.sign.map] : []);
    this.sign.onBeforeCompile = withBend(this.lightsShader);
    addRemap(this.sign, { value: live.neon[0].remap });
    // Graffiti (graffiti.ts): the atlas painted in inks, coloured by each piece's combination in the live palette's inks.
    this.tags = new THREE.MeshStandardMaterial({
      map: graffitiAtlas(), emissive: 0xffffff, emissiveIntensity: 0.3, alphaTest: 0.5, roughness: 0.85, metalness: 0,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    this.tags.onBeforeCompile = withBend((shader: THREE.WebGLProgramParametersWithUniforms) => graffitiShader(shader, true));
    this.materials = { paint, metal, glow, sign: this.sign, decal: this.tags };
    const moved = (m: THREE.Material, hook: (shader: THREE.WebGLProgramParametersWithUniforms) => void): THREE.Material => {
      const c = m.clone();
      c.onBeforeCompile = withBend((shader: THREE.WebGLProgramParametersWithUniforms) => {
        hook(shader);
        addMotion(shader, this.time, this.mechMotion, this.idleTime, this.mechTrack, this.mechSpeed, this.duels.table, this.gaitZ);
      });
      markNearFade(c);
      const own = c.customProgramCacheKey;
      c.customProgramCacheKey = function (this: THREE.Material) {
        return `${own.call(this)}|motion`;
      };
      return c;
    };
    this.moving = { paint: moved(paint, decay(0.9, this.hz, true)), metal: moved(metal, decay(0.6, this.hz, false)), glow: moved(glow, this.lightsShader) };
    // Every one of them can be burnt through (burnHoles.ts): the hole code in their programs from the load on.
    for (const m of [...Object.values(this.materials), ...Object.values(this.moving)]) markHoles(m);

    this.group.add(this.duels.fx.mesh);
    for (let i = 0; i < REAL_LIGHTS; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 30, 1.7);
      this.lights.push(light);
      this.group.add(light);
    }
    this.group.add(this.scenery);
    // The warning beacons' light (beaconLight): made here, at load, so none is made in play; the obstacles' own glow
    // sprites' material (the glow texture, added light), so no new shader program.
    for (let i = 0; i < BEACON_LIGHT.most * 2; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      s.visible = false;
      s.renderOrder = 5;
      // (fading near the camera as the obstacles' own glow sprites do, which also makes it their shader program)
      markNearFade(s.material);
      this.beaconSprites.push(s);
      this.group.add(s);
    }
    // Cone columns (tuning.coneEvery): every cone of a column lane but its first, in one mesh per material (coneColumns.ts).
    // Markets' surroundings (market.ts): stalls along the pavements and strings of lights across the road.
    this.marketScenery = new MarketScenery(this.group, (slot) => (slot === 'accent' ? this.accent(2) : this.materials[slot]), (g) => fadeNearCamera(g));
    this.coneColumns = new ConeColumns(this.group, (slot) => (slot === 'accent' ? this.accent(2) : this.materials[slot]), columnModel, (g) => fadeNearCamera(g));
  }

  /** columns' pieces, drawn a lane and a model at a time (coneColumns.ts), and the scale a piece is drawn at this frame */
  readonly coneColumns: ConeColumns;
  /** the market in view's surroundings (market.ts) */
  readonly marketScenery: MarketScenery;
  private coneScale = new THREE.Vector3(OBSTACLE_SCALE, OBSTACLE_SCALE, OBSTACLE_SCALE);
  private columnScale = (model: Model): THREE.Vector3 => {
    // As a one-lane obstacle's visual is scaled (above): never wider than its lane, the hazard look's stretch.
    const hz = this.hz.uHazard.value;
    const halfWidth = model.halfWidth ?? OBSTACLE_SHAPE.cone.halfWidth;
    const inLane = HAZARD.inLane * tuning.laneWidth;
    const outLane = HAZARD.halfWidth * tuning.laneWidth;
    const k = Math.min(1, hz);
    const across = Math.min(OBSTACLE_SCALE, inLane / halfWidth);
    const wide = Math.min(OBSTACLE_SCALE * (1 + HAZARD.taller * k), (inLane + (outLane - inLane) * k) / halfWidth);
    return this.coneScale.set(hz > 0 ? wide : across, OBSTACLE_SCALE * (hz > 0 ? 1 + HAZARD.taller * k : 1), OBSTACLE_SCALE);
  };

  /** the warning beacons' beams and flares (beaconLight), and how many are in use this frame */
  private beaconSprites: THREE.Sprite[] = [];
  private beaconUsed = 0;
  private beaconAt = new THREE.Vector3();

  /**
   * A mech's rotating warning beacons (mechs.ts `warningBeacon`; Ed, 2026-12-10: "The hazard beacon is a solid yellow
   * rotating bar instead of a light"): from each dome, a soft beam of yellow light turning about the upright, fading
   * along its length and to its edges (the glow texture, stretched, added to what is behind it, hiding nothing), seen
   * from the side as it crosses and shortening as it turns toward or away from you; and the dome's flare, a glow that
   * flashes bright as the beam sweeps toward you and dims as it turns away, which is what catches the eye far off.
   */
  private beaconLight(v: Visual, o: Obstacle, dist: number): void {
    const marks = v.model?.beacons;
    if (!marks || !v.group.visible) return;
    const ahead = o.d - dist;
    if (ahead > BEACON_LIGHT.far || ahead < -30) return;
    v.group.updateMatrix();
    const walking = !!o.walk && ahead > footDistance(Math.max(this.mechSpeed.value, tuning.startSpeed));
    const dim = walking ? BEACON_LIGHT.walkDim : 1;
    const len = (v.model!.top || 8) * v.group.scale.y * BEACON_LIGHT.beam * dim;
    for (const [i, b] of marks.entries()) {
      if (this.beaconUsed + 2 > this.beaconSprites.length) return;
      const p = this.beaconAt.set(b[0], b[1], b[2]).applyMatrix4(v.group.matrix);
      // Its beam's heading (each beacon its own phase), and how squarely it points back up the road toward you.
      const a = this.idleTime.value * BEACON_LIGHT.spin + (((v.oid * 0.618034 + i * 0.37) % 1) + 1) * Math.PI * 2;
      const dx = Math.sin(a);
      const dz = Math.cos(a);
      const tx = -p.x;
      const tz = -p.z + 6;
      const tn = Math.hypot(tx, tz) || 1;
      const toward = Math.max(0, (dx * tx + dz * tz) / tn);
      const flare = toward ** 6;
      const beam = this.beaconSprites[this.beaconUsed++];
      const glow = this.beaconSprites[this.beaconUsed++];
      // The beam: across the screen as much as it points sideways, a third of it behind the dome's middle so its
      // brightest part is near the dome and it fades out along its length.
      beam.position.copy(p);
      beam.center.set(0.3, 0.5);
      beam.material.rotation = dx >= 0 ? 0 : Math.PI;
      beam.scale.set(Math.max(0.12, Math.abs(dx)) * len, len * BEACON_LIGHT.width, 1);
      beam.material.color.copy(BEACON_LIGHT.color).multiplyScalar(BEACON_LIGHT.beamBright * dim * (0.35 + 0.65 * Math.abs(dx)));
      beam.visible = true;
      // The dome's glow, flaring as the beam comes round toward you.
      glow.position.copy(p);
      glow.center.set(0.5, 0.5);
      glow.material.rotation = 0;
      // (len is already dimmed: the dome's glow kept its size, the flare dimmed)
      glow.scale.setScalar((len / dim) * (BEACON_LIGHT.glow + BEACON_LIGHT.flareSize * flare * dim));
      glow.material.color.copy(BEACON_LIGHT.color).multiplyScalar(BEACON_LIGHT.glowBright + BEACON_LIGHT.flareBright * flare * dim);
      glow.visible = true;
    }
  }

  /** The glowing accent for a prime: its palette colour, bright enough to bloom. */
  private accent(prime: number): THREE.MeshBasicMaterial {
    // One material per live colour: huge primes share a few (colourKey), so nothing grows with the number.
    const key = colourKey(prime);
    let m = this.accents.get(key);
    if (!m) {
      m = this.makeAccent(prime);
      this.accents.set(key, m);
      this.accentList.push({ level: prime, m });
    }
    return m;
  }

  private makeAccent(level: number): THREE.MeshBasicMaterial {
    const m = new THREE.MeshBasicMaterial({ color: livePrime(level).color.clone().multiplyScalar(ACCENT) });
    m.onBeforeCompile = withBend(this.lightsShader);
    markNearFade(m);
    markHoles(m);
    return m;
  }

  /** The fire on a burning model (its own seed, so no two burn alike). */
  private flameMaterial(light: THREE.Color): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      vertexShader: flameVertex,
      fragmentShader: flameFragment,
      uniforms: { uTime: this.time, uSeed: { value: Math.random() * 50 }, uColor: { value: light.clone() }, uNearFade: nearFade },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }

  /**
   * Things made only once they are first needed, made now and handed back (not kept), so the shaders they
   * need can be compiled while the loading screen is up (View.warmUp): a model's parts, its number, glow,
   * pool and fire, an accent, and an enemy rider's
   * bike. Made quietly (no Math.random) by the caller; none of it goes in the pools, so what is made in
   * play, and when, is exactly as before.
   */
  warmUpSamples(stub: THREE.BufferGeometry): THREE.Object3D[] {
    const v = this.make('car');
    this.group.remove(v.group);
    for (const slot of SLOTS) {
      const mesh = v.parts[slot]!;
      mesh.geometry = stub;
      mesh.visible = true;
    }
    v.parts.accent!.material = this.makeAccent(2);
    // The number over it, with a picture on it as it always has in play (a material with a map is another shader).
    (v.label.material as THREE.SpriteMaterial).map = this.glowTex;
    const flame = new THREE.Mesh(stub, this.flameMaterial(new THREE.Color(1, 0.5, 0.1)));
    v.group.add(flame);
    // The moving copies of the paint, metal and lights (idle motion).
    for (const slot of ['paint', 'metal', 'glow'] as const) v.group.add(new THREE.Mesh(stub, this.moving[slot]));
    const out: THREE.Object3D[] = [v.group];
    const rider = this.make('rider');
    this.group.remove(rider.group);
    const bike = generateBike(3, { tier: primeTier(3), neonColor: livePrime(3).baseColor.getHex(), hostile: true });
    // A blank jacket (a number's would go in the jackets' cache, which play then finds).
    bike.setJacket(' ', livePrime(3).baseColor);
    rider.bikeHolder!.add(bike.group);
    out.push(rider.group);
    // An enemy rider's bike of the later eras: its smoked glass, and on the machines of light its glass in the hazard
    // paint, a see-through two-sided material (two programs, back faces then front). It is the bike's own, let go with
    // the bike, so without one kept here its programs were compiled in play each time such a rider came, and thrown
    // away each time the last one left.
    for (const era of ['exo', 'light'] as const) {
      const later = generateBike(3, { tier: primeTier(3), era, neonColor: livePrime(3).baseColor.getHex(), hostile: true });
      later.setJacket(' ', livePrime(3).baseColor);
      out.push(later.group);
    }
    return out;
  }

  private make(kind: ObstacleKind): Visual {
    const group = new THREE.Group();
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
    );
    const pool = makeGroundGlow(this.glowTex, 0xffffff, 8, 8, 1, 4);
    const label = makeLabel(1.9);
    // (No extra Object3D here: each takes random numbers for its id, which would change what the
    // seeded runs draw, and \`look.hazard\` 0 must match the look before it exactly.)
    const v: Visual = {
      kind, group, stretch: new THREE.Vector2(1, 1), label, glow, pool, parts: {}, flame: null, model: null, phase: Math.random() * 10, level: 0, oid: -1, bareTop: 0, pairHere: false, small: false, spanIndex: -1, spanLong: false,
      danger: null, bike: null, bikeHolder: null, arrow: null, gaitTau: NaN, lastLane: 0, lean: 0, lamps: null, lastV: 0, braking: 0,
    };
    if (kind === 'rider') {
      v.bikeHolder = new THREE.Group();
      group.add(v.bikeHolder);
      v.arrow = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: this.arrowTex, transparent: true, depthWrite: false, fog: false, color: new THREE.Color(1.5, 1.5, 0.6) }),
      );
      v.arrow.scale.setScalar(1.3);
      v.arrow.visible = false;
      v.arrow.renderOrder = 6;
      group.add(v.arrow);
      glow.visible = pool.visible = false;
    } else {
      for (const slot of SLOTS) {
        const mesh = new THREE.Mesh(undefined, slot === 'accent' ? undefined : this.materials[slot]);
        mesh.visible = false;
        v.parts[slot] = mesh;
        group.add(mesh);
      }
      if (kind === 'traffic') {
        // A running car's lamps: glows like the one over every obstacle (the same program), shown only while lit.
        const lamp = (mat: THREE.SpriteMaterial) => {
          const s = new THREE.Sprite(mat);
          s.visible = false;
          s.renderOrder = 3;
          group.add(s);
          return s;
        };
        v.lamps = { turn: lamp(this.lampMaterial('turn')), brakes: [lamp(this.lampMaterial('brake')), lamp(this.lampMaterial('brake'))] };
      }
    }
    group.add(glow, pool, label);
    // Dissolves where it comes close to the camera, which rides behind and above the bikes (see bend.ts).
    fadeNearCamera(group);
    this.group.add(group);
    return v;
  }

  /**
   * Scenery mechs beside the road (roadside.ts; Ed, 2026-12-10, question 571: "mechs can also be placed off to the side
   * of the road, towering over it"): drawing only, no hit-box. A holder is made once (at load, so play makes no objects)
   * and dressed with a model's geometry and the obstacles' own materials, so no shader program is added.
   */
  readonly scenery = new THREE.Group();
  /** every scenery holder made (roadside.ts), for the fights */
  private holders: SceneryHolder[] = [];
  private lastDt = 0;
  private lastFightDist = 0;
  /** the fighters rocked and slid this frame (`posed`), to be put back */
  private poses: { group: THREE.Object3D; base: THREE.Vector3; baseQ: THREE.Quaternion; at: THREE.Vector3; atQ: THREE.Quaternion }[] = [];
  private posedN = 0;
  private poseOut: Pose = { x: 0, z: 0, tilt: 0, slide: 0 };
  private poseAxis = new THREE.Vector3();
  private poseQ = new THREE.Quaternion();

  /** The live mechs and tanks on the road this frame (duels.ts: roadside.ts gives some an opponent beside the road). */
  /** Where an obstacle's model stands now (world), if it is drawn: for a roadside opponent of one that cannot fight (roadside.ts). */
  standing(id: number): { x: number; y: number; z: number; sx: number } | null {
    const v = this.live.get(id);
    if (!v || !v.group.visible) return null;
    return { x: v.group.position.x, y: v.group.position.y, z: v.group.position.z, sx: v.group.scale.x };
  }

  roadFighters(out: Fighter[] = []): Fighter[] {
    out.length = 0;
    for (const [id, v] of this.live) {
      const fight = v.model?.fight;
      if (!fight || !v.group.visible || !(v.group.position.z < 30)) continue;
      const { x, y, z } = v.group.position;
      const sc = v.group.scale;
      out.push({ id, x, y, z, sx: sc.x, sy: sc.y, sz: sc.z, fight, partner: v.duel });
    }
    return out;
  }

  /**
   * Live mechs and tanks fight (duels.ts): drawing only. The road's own, and scenery holders given a fighter id, where
   * they stand now: called each frame once everything that places scenery has (View.update, after the roadside).
   */
  /** crossfire's targets' fights, by their model's height (whole model units): shared, never made each frame */
  private targetFights: Fight[] = [];
  fight(partners: ReadonlyMap<number, number> = NO_PARTNERS): void {
    this.unpose();
    const fighters = this.roadFighters(this.fighters);
    if (this.duels.share <= 0 && this.duels.cross <= 0) fighters.length = 0;
    else {
      for (const f of fighters) {
        const p = partners.get(f.id);
        if (p !== undefined) f.partner = p;
      }
      for (const h of this.holders) {
        const fight = h.model?.fight;
        if (h.fid === undefined || !fight || !h.group.visible) continue;
        const { x, y, z } = h.group.position;
        fighters.push({ id: h.fid, x, y, z, sx: h.group.scale.x, sy: h.group.scale.y, sz: h.group.scale.z, fight, turn: h.group.rotation.y, beside: true, partner: h.partner });
      }
      // Crossfire's targets (duels.ts): the big machines on the road that cannot fight, shot at and never firing.
      if (this.duels.cross > 0) for (const [id, v] of this.live) {
        const m = v.model;
        if (!m || m.fight || !v.group.visible || !(v.group.position.z < 30) || !MACHINE_KINDS.has(v.kind)) continue;
        const { x, y, z } = v.group.position;
        const sc = v.group.scale;
        fighters.push({ id, x, y, z, sx: sc.x, sy: sc.y, sz: sc.z, fight: (this.targetFights[Math.min(TARGET_TOPS - 1, Math.round(m.top))] ??= targetFight(Math.min(m.top * 0.6, m.top - 0.5))), target: true });
      }
    }
    this.duels.update(fighters, this.time.value, this.lastDt, this.lastFightDist);
    this.posed(fighters);
    this.sceneFalls(this.lastDt, this.lastFightDist);
  }

  /**
   * How often a scenery mech is felled (Ed, 2026-12-15, question 659: "You can add mechs falling as scenery beside the
   * road or far off as well"; `look.sceneFall`, which the view copies in): 0 never; 1 about one in eight of the mechs
   * beside the road or out by a river (`SCENE_FALL.share`), first seen beyond their fall; up to 4.
   */
  sceneFall = 1;
  /** each scenery mech felled or chosen to fall (by its key): seconds since the shot (-1 not yet), which way it falls */
  private sceneFallen = new Map<string, { t: number; yaw: number; landed: boolean; seen: number }>();
  private sceneQ = new THREE.Quaternion();
  private sceneAxis = new THREE.Vector3();

  /**
   * Scenery mechs felled now and then: drawing only, nothing to steer round. A live mech beside the road or out by a
   * river, chosen by its key, first seen beyond `SCENE_FALL.at` metres, is shot from off to the side when it comes
   * within it (the fight's flashes, as `stepFalls`), staggers and topples away from the road, its whole holder turned
   * about its feet (after the fights rock it, `posed`; the roadside places it afresh each frame), and lies there smoking.
   */
  private sceneFalls(dt: number, dist: number): void {
    const now = this.time.value;
    for (const h of this.holders) {
      const key = h.key;
      if (!key || !h.group.visible || h.model?.fight?.kind !== 'mech') continue;
      const ahead = -h.group.position.z;
      let s = this.sceneFallen.get(key);
      if (!s) {
        let hash = 2166136261;
        for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619) >>> 0;
        const chosen = (hash % 1000) / 1000 < SCENE_FALL.share * this.sceneFall && ahead > SCENE_FALL.at;
        // (away from the road, a little along it either way)
        const out = h.group.position.x >= 0 ? 1 : -1;
        s = { t: chosen ? -1 : NaN, yaw: Math.atan2(out, (((hash >>> 10) % 100) / 100 - 0.5) * 1.2), landed: false, seen: now };
        this.sceneFallen.set(key, s);
      }
      s.seen = now;
      if (Number.isNaN(s.t)) continue;
      if (s.t < 0) {
        if (ahead > SCENE_FALL.at) continue;
        s.t = 0;
      } else s.t += dt;
      const t = s.t;
      let q = 0;
      if (t >= FALL.flight) {
        const u = t - FALL.flight;
        if (u < FALL.stagger) q = -0.05 * Math.sin((Math.PI * u) / FALL.stagger) + 0.08 * Math.max(0, u / FALL.stagger - 0.5);
        else {
          const w = (u - FALL.stagger) / FALL.topple;
          q = w >= 1 ? 1 : 0.04 + 0.96 * w * w;
        }
      }
      const g = h.group;
      const top = (h.model?.top ?? 8) * g.scale.y;
      // tipped toward (sin yaw, cos yaw) about its feet, a quarter turn when down, lifted a little as it lies (its body's depth)
      this.sceneAxis.set(Math.cos(s.yaw), 0, -Math.sin(s.yaw));
      this.sceneQ.setFromAxisAngle(this.sceneAxis, (q * Math.PI) / 2);
      g.quaternion.premultiply(this.sceneQ);
      g.position.y += 0.12 * top * Math.max(0, Math.min(1, q));
      const chestAt = (up: number) => ({ x: g.position.x + Math.sin(s!.yaw) * up * Math.sin((q * Math.PI) / 2), y: g.position.y + up * Math.cos((q * Math.PI) / 2), z: g.position.z + Math.cos(s!.yaw) * up * Math.sin((q * Math.PI) / 2) });
      if (t - dt < FALL.flight) {
        const c = chestAt(top * 0.7);
        const side = g.position.x >= 0 ? 1 : -1;
        const from = { x: c.x + side * 60, y: c.y + 25, z: c.z - 80 };
        const a = Math.max(0, (t - dt) / FALL.flight);
        const b = Math.min(1, t / FALL.flight);
        for (let k = 0; k < 4; k++) {
          const f = a + ((b - a) * (k + 1)) / 4;
          this.duels.flash?.(from.x + (c.x - from.x) * f, from.y + (c.y - from.y) * f, dist - (from.z + (c.z - from.z) * f), FALL_ROCKET, 1.6, 0.25, { core: 1.4 });
        }
        if (t >= FALL.flight) {
          this.duels.blast(c.x, c.y, dist - c.z, Math.max(4, c.y), g.position.x);
        }
      }
      if (!s.landed && q >= 1) {
        s.landed = true;
        const m = chestAt(top * 0.45);
        this.duels.flash?.(m.x, 1, dist - m.z, FALL_DUST, top * 1.1, 1.8, { core: 0, tall: 0.5 });
        this.duels.ring?.(m.x, dist - m.z, FALL_DUST, top * 0.8, 1.0);
        this.duels.shards?.(m.x, 1, dist - m.z, FALL_CHUNK, 14, 0.35, false, 10);
      }
      // (smoke rising from it as it lies, now and then)
      if (s.landed && Math.floor(t * 3) !== Math.floor((t - dt) * 3)) {
        const m = chestAt(top * 0.6);
        this.duels.flash?.(m.x, top * 0.25 + 2, dist - m.z, FALL_SMOKE, top * 0.5, 2.2, { core: 0, tall: 1.6 });
        this.duels.flash?.(m.x, top * 0.12, dist - m.z, FALL_FIRE, top * 0.18, 0.5, { core: 0.3 });
      }
    }
    // (forget what has been out of view a while)
    for (const [key, s] of this.sceneFallen) if (now - s.seen > 4) this.sceneFallen.delete(key);
  }

  /**
   * The fighters rocked and slid by their guns and the hits they take (duels.ts `Duels.pose`, look.fights): their
   * groups tipped about where they stand and slid, drawing only; put back before the next frame's (`unpose`), unless
   * whatever places them has placed them since.
   */
  private posed(fighters: readonly Fighter[]): void {
    if (this.duels.strength <= 0) return;
    for (const f of fighters) {
      const p = this.duels.pose(f.id, this.poseOut);
      if (!p) continue;
      const group = f.beside ? this.holders.find((h) => h.fid === f.id)?.group : this.live.get(f.id)?.group;
      if (!group) continue;
      const r = (this.poses[this.posedN++] ??= { group, base: new THREE.Vector3(), baseQ: new THREE.Quaternion(), at: new THREE.Vector3(), atQ: new THREE.Quaternion() });
      r.group = group;
      r.base.copy(group.position);
      r.baseQ.copy(group.quaternion);
      // tipped toward (x, z) about the upright's cross with it: its top leans the way it was shoved
      this.poseAxis.set(p.z, 0, -p.x);
      this.poseQ.setFromAxisAngle(this.poseAxis, p.tilt);
      group.quaternion.premultiply(this.poseQ);
      group.position.x += p.x * p.slide;
      group.position.z += p.z * p.slide;
      r.at.copy(group.position);
      r.atQ.copy(group.quaternion);
    }
  }

  /** Put back last frame's rocked and slid fighters (`posed`), each only where nothing has moved it since. */
  private unpose(): void {
    for (let i = 0; i < this.posedN; i++) {
      const r = this.poses[i];
      if (r.group.quaternion.equals(r.atQ)) r.group.quaternion.copy(r.baseQ);
      if (r.group.position.equals(r.at)) r.group.position.copy(r.base);
    }
    this.posedN = 0;
  }

  makeSceneryHolder(): SceneryHolder {
    const group = new THREE.Group();
    const parts: Partial<Record<Slot, THREE.Mesh>> = {};
    for (const slot of ['paint', 'metal', 'glow', 'decal'] as const) {
      const mesh = new THREE.Mesh(undefined, this.materials[slot]);
      mesh.visible = false;
      parts[slot] = mesh;
      group.add(mesh);
    }
    group.visible = false;
    fadeNearCamera(group);
    this.scenery.add(group);
    const h: SceneryHolder = { group, parts, model: null };
    this.holders.push(h);
    return h;
  }
  /** Dress a scenery holder in `model` (its paint, metal, lights and graffiti; no number, accent, glow or fire), or null to hide it. */
  dressScenery(h: SceneryHolder, model: Model | null): void {
    if (h.model === model) return;
    h.model = model;
    for (const slot of ['paint', 'metal', 'glow', 'decal'] as const) {
      const mesh = h.parts[slot]!;
      const geo = model?.geos[slot];
      mesh.visible = !!geo;
      mesh.geometry = geo ?? NO_SHAPE;
      if (slot !== 'decal') mesh.material = model?.moves ? this.moving[slot] : this.materials[slot];
    }
    if (!model) h.group.visible = false;
  }

  private lampMaterials: Partial<Record<'turn' | 'brake', THREE.SpriteMaterial>> = {};
  /** A running car's lamp's glow: amber for the indicators, red for the brake lights; shared by every running car. */
  private lampMaterial(which: 'turn' | 'brake'): THREE.SpriteMaterial {
    return (this.lampMaterials[which] ??= new THREE.SpriteMaterial({
      map: this.glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
      color: which === 'turn' ? new THREE.Color(1, 0.5, 0.08).multiplyScalar(2.4) : new THREE.Color(1, 0.06, 0.04).multiplyScalar(2.2),
    }));
  }

  /**
   * A running car this frame (tuning.carTraffic): its body yawed into a lane change and rolled away from it (never
   * moved off where the rules have it), its indicator flashing on the side it is moving to while it indicates and
   * crosses, its brake lights while it slows hard or stands.
   */
  private driveCar(v: Visual, o: Obstacle, dt: number, t: number): void {
    const lateral = dt > 0 ? (o.lane - v.lastLane) / dt : 0;
    v.lastLane = o.lane;
    v.lean += (lateral - v.lean) * Math.min(1, dt * CAR_LOOK.follow);
    const pose = carPose(v.lean);
    v.group.rotation.set(0, pose.yaw, pose.roll);
    if (dt > 0) {
      const decel = (v.lastV - o.v) / dt;
      v.braking = decel > CAR_LOOK.brakeDecel || o.v < 0.3 ? CAR_LOOK.brakeHold : Math.max(0, v.braking - dt);
    }
    v.lastV = o.v;
    const lamps = v.lamps;
    if (!lamps) return;
    const s = v.group.scale;
    const dir = Math.sign(o.targetLane - o.lane);
    const lit = dir !== 0 && ((t * CAR_LOOK.blinkRate + v.phase) % 1) < CAR_LOOK.blinkOn;
    lamps.turn.visible = lit && v.group.visible;
    if (lit) {
      lamps.turn.position.set(dir * CAR_LOOK.turnX, CAR_LOOK.lampY, CAR_LOOK.lampZ);
      lamps.turn.scale.set(CAR_LOOK.turnSize / s.x, CAR_LOOK.turnSize / s.y, 1);
    }
    const braking = v.braking > 0 && v.group.visible && !!v.model;
    for (let i = 0; i < 2; i++) {
      const b = lamps.brakes[i];
      b.visible = braking;
      if (braking) {
        b.position.set((i ? 1 : -1) * CAR_LOOK.brakeX, CAR_LOOK.lampY, CAR_LOOK.lampZ);
        b.scale.set(CAR_LOOK.brakeSize / s.x, (CAR_LOOK.brakeSize * 0.7) / s.y, 1);
      }
    }
  }

  /** Dress a visual in the model for its number. */
  private wear(v: Visual, model: Model, level: number): void {
    v.glow.visible = v.pool.visible = true;
    v.bareTop = 0;
    if (v.model !== model) {
      v.model = model;
      for (const slot of SLOTS) {
        const mesh = v.parts[slot]!;
        const geo = model.geos[slot];
        mesh.visible = !!geo;
        if (geo) mesh.geometry = geo;
        if (slot === 'paint' || slot === 'metal' || slot === 'glow') mesh.material = model.moves ? this.moving[slot] : this.materials[slot];
      }
      if (model.flames) {
        if (!v.flame) {
          v.flame = new THREE.Mesh(model.flames, this.flameMaterial(model.light));
          v.flame.renderOrder = 2;
          v.group.add(v.flame);
        }
        v.flame.geometry = model.flames;
        (v.flame.material as THREE.ShaderMaterial).uniforms.uColor.value.copy(model.light);
      }
      if (v.flame) v.flame.visible = !!model.flames;
      const light = model.light;
      v.glow.position.y = Math.min(model.top, 2.2) * 0.7;
      v.glow.material.color.copy(light).multiplyScalar(0.16);
      (v.pool.material as THREE.MeshBasicMaterial).color.copy(light).multiplyScalar(0.28);
      v.footGlow = undefined;
    }
    v.parts.accent!.material = this.accent(level);
  }

  /**
   * Float the number above something `top` model units tall, centred over it: tall machines too, so it never
   * covers them (Ed, 2026-12-10, question 583; src/render/numberPlace.ts). Tall things' numbers are drawn larger.
   */
  private placeLabel(v: Visual, top: number): void {
    const size = top > TALL_TOP ? 'tall' : 'small';
    // The group may be stretched by the hazard look: the number rides on the stretched top, keeping its own size
    // and its height above the top.
    const { x: sx, y: sy } = v.stretch;
    // Over a piece of two or three lanes (big machines), every second lane's number floats higher, and long
    // numbers are drawn smaller still, so neighbours one lane apart never overlap.
    const lift = v.spanIndex % 2 === 1 ? NUMBER_LIFT[size] : 0;
    v.label.position.set(0, top + (NUMBER_ABOVE[size] + lift) / sy, 0);
    // Every number 10% smaller than it was before the lanes widened (Ed, 2026-12-07): with the wider lanes
    // that clears most of the overlap between neighbouring lanes' numbers.
    const k = NUMBER_SCALE * (v.small ? 0.68 : 1) * (v.spanIndex >= 0 && v.spanLong ? 0.7 : 1);
    const [w, h] = NUMBER_SIZE[size];
    v.label.scale.set((w * k) / sx, (h * k) / sy, 1);
  }

  /** An enemy rider's bike under way for `prime`, a slice of it: true once it is among the spares. */
  private stepRiderBike(prime: number, t0: number): boolean {
    const key = this.bikeKey(prime);
    let job = this.riderJobs.get(key);
    if (!job) {
      job = generateBikeSteps(prime, { tier: primeTier(prime), era: this.era, neonColor: livePrime(prime).baseColor.getHex(), hostile: true, share: true });
      this.riderJobs.set(key, job);
      // (jobs for riders that left before their bikes were done are few: the oldest is let go)
      if (this.riderJobs.size > 4) this.riderJobs.delete(this.riderJobs.keys().next().value!);
    }
    const p0 = perfStart();
    for (;;) {
      const step = job.next();
      if (step.done) {
        this.riderJobs.delete(key);
        const spare = this.spareBikes.get(key) ?? [];
        spare.push(step.value);
        this.spareBikes.set(key, spare);
        perfEnd(p0, 'enemy bike ahead');
        return true;
      }
      if (budgetNow() - t0 >= RIDER_SLICE) {
        perfEnd(p0, 'enemy bike ahead');
        return false;
      }
    }
  }
  private riderJobs = new Map<string, Generator<void, Bike>>();

  private takeBike(prime: number): Bike {
    const spare = this.spareBikes.get(this.bikeKey(prime));
    if (spare?.length) return spare.pop()!;
    // The same machine you would ride for this prime, blacked out.
    // Built in its prime's colour in the page's first palette, and recoloured to the live one (see repaint).
    return generateBike(prime, { tier: primeTier(prime), era: this.era, neonColor: livePrime(prime).baseColor.getHex(), hostile: true, share: true });
  }

  private recolourVisual = (vis: Visual): void => {
    if (vis.bike) {
      recolourRider(vis.bike, vis.level);
      paintRider(vis.bike, vis.paint ?? 0);
    }
  };

  /** Follow the live palette: the accents in their primes' colours, and the enemy riders' bikes. */
  private repaint(): void {
    const v = liveColorVersion();
    if (v === this.painted) return;
    this.painted = v;
    // The graffiti's inks (graffiti.ts), shared with the city's walls, barriers and piers.
    updateGraffitiInks();
    for (let i = 0; i < this.accentList.length; i++) {
      const a = this.accentList[i];
      a.m.color.copy(livePrime(a.level).color).multiplyScalar(ACCENT);
    }
    this.live.forEach(this.recolourVisual);
  }

  /**
   * Take a visual's model off: its parts hidden and holding no model's shape, so the model cache
   * (src/render/obstacleCatalogue.ts) can let the model go once nothing on the road wears it. A spare left
   * dressed kept its last model for good (the crash of 2026-12-09: 88 models held against a cap of 48).
   */
  private undress(v: Visual): void {
    v.model = null;
    for (const slot of SLOTS) {
      const mesh = v.parts[slot];
      if (!mesh) continue;
      mesh.visible = false;
      mesh.geometry = NO_SHAPE;
    }
    if (v.flame) {
      v.flame.visible = false;
      v.flame.geometry = NO_SHAPE;
    }
  }

  /** Enemy riders' bikes kept for the next, and visuals kept for the next obstacle (the crash report). */
  get spares(): { bikes: number; visuals: number } {
    let bikes = 0;
    let visuals = 0;
    for (const l of this.spareBikes.values()) bikes += l.length;
    for (const l of this.spare.values()) visuals += l.length;
    return { bikes, visuals };
  }

  private release(v: Visual): void {
    v.group.visible = false;
    v.group.rotation.set(0, 0, 0);
    if (v.lamps) {
      v.lamps.turn.visible = false;
      for (const b of v.lamps.brakes) b.visible = false;
    }
    if (v.kind !== 'rider') this.undress(v);
    if (v.bike && v.bikeHolder) {
      v.bikeHolder.remove(v.bike.group);
      const key = `${v.level}/${v.bike.spec.era}`;
      // (most recently put back last, so the oldest key is the first let go)
      const list = this.spareBikes.get(key) ?? [];
      this.spareBikes.delete(key);
      list.push(v.bike);
      this.spareBikes.set(key, list);
      v.bike = null;
      // Keep the spares few: at huge numbers nearly every rider carries a prime never seen before, so a spare is
      // seldom used again, and each holds a whole bike on the graphics card (Ed's iPhone crash of 2026-12-09: 26
      // kept, with 31 of your own, about 2,000 of the 3,700 shapes).
      trimSpares(this.spareBikes, SPARE_RIDER_BIKES, (b) => b.dispose());
    }
    v.level = 0;
    v.oid = -1;
    v.pairHere = false;
    v.small = false;
    // (its number, glow and pool were hidden if it was burnt: shown again for whatever wears it next, or that obstacle
    // would carry no number; Ed, 2026-12-14: "I see some obstacles without numbers above")
    v.label.visible = true;
    v.spanIndex = -1;
    const list = this.spare.get(v.kind) ?? [];
    list.push(v);
    this.spare.set(v.kind, list);
  }

  /**
   * Which model each obstacle wears, if not the ladder's for its kind and number (the catalogue's,
   * picked from its id). Null from it: no model at all, only the number (the second column of a
   * two-lane obstacle, whose first column draws the whole thing).
   */
  models: ((o: Obstacle) => Model) | null = null;
  /** Whether an obstacle shows only its number, its model drawn by its other column (with `models`). */
  bare: (o: Obstacle) => boolean = () => false;
  /** The catalogue on the road (tuning.sizeClasses): each obstacle wears its variant, walls their barricades. */
  get variety(): boolean {
    return tuning.sizeClasses;
  }
  /** The smash walls on the road (the view hands the state's list over each frame), for their barricades' gates. */
  walls: readonly Wall[] = [];
  /** the ids on the road this frame (reused) */
  private present = new Set<number>();
  /** The obstacles on the road by id (a giant's feet in its other lanes: obstacleCatalogue.ts `giantFeetDrawn`). */
  private onRoad = new Map<number, Obstacle>();
  /** Last frame's `onRoad`, swapped with it each frame (a lane of a piece struck between the two: `strikeLanes`). */
  private onRoadSpare = new Map<number, Obstacle>();
  private peer = (id: number): Obstacle | undefined => this.onRoad.get(id);
  /** the lit things nearest the bikes this frame (reused) */
  private nearest: Visual[] = [];

  /**
   * Models are built when first needed, in the frame an obstacle comes onto the road, 320 m ahead and
   * beyond the haze (it is first seen at about 290 m). A row can bring several new ones at once (a smash
   * wall's barricade, four or more), too much for one frame on a slow phone. So a frame builds models
   * (and enemy riders' bikes) for at most `BUILD_BUDGET` ms; past it, an obstacle waits for the next
   * frame with only its number showing, still out in the haze. (Not in another model of its kind: a pooled
   * model may since have been let go by the catalogue, and drawing it would upload it again.) A frame always
   * builds one (the first), so nothing waits long. Timed on `performance.now`, which the bench's harness
   * holds still within a frame: there every model is built when it always was, so the frames are as before.
   */
  private buildSpent = 0;

  /** What is left of this frame's build budget (ms), for building in the background (the pause screen's riders). */
  buildRoom(): number {
    return this.unbudgeted ? REHEARSAL_ROOM : Math.max(0, BUILD_BUDGET - this.buildSpent);
  }

  /**
   * No frame budget for building: every model asked for is built in the frame that asks. Only for the rehearsal behind
   * the loading screen (src/render/view.ts, rehearse), where a long frame costs nothing.
   */
  unbudgeted = false;

  /** Charge work done elsewhere (building a scenery mech, roadside.ts) to this frame's build budget, from `t0`. */
  spendBuild(t0: number): void {
    this.built(t0);
  }

  /** Whether this frame may build another model. */
  private canBuild(): boolean {
    return this.unbudgeted || this.buildSpent < BUILD_BUDGET;
  }

  /** Count what building took (since `t0`) against this frame's budget. */
  private built(t0: number): void {
    this.buildSpent += budgetNow() - t0;
  }

  /** Set an obstacle's number, and anything about it that depends on the number. */
  private setLevel(v: Visual, o: Obstacle): void {
    const level = o.level;
    if (v.level === level && ((!this.models && !this.variety) || v.oid === o.id)) return;
    if (v.kind === 'rider' ? v.bikeHolder && !this.spareBikes.get(this.bikeKey(level))?.length : !this.models && (this.variety || !(v.kind in BUILDERS))) {
      const wall = o.wall === undefined ? undefined : this.walls.find((w) => w.id === o.wall);
      const ready = v.kind === 'rider' ? false : dressReady(o, v.pairHere, wall, this.peer);
      if (!ready) {
        if (!this.canBuild()) {
          // Over this frame's budget: next frame, and only its number until then.
          perfNote('obstacle model waits a frame');
          if (v.kind !== 'rider' && (v.model || v.oid !== -2)) {
            this.unclothe(v, level, OBSTACLE_SHAPE[v.kind].height);
            v.oid = -2;
          }
          return;
        }
        const t0 = budgetNow();
        // An enemy rider's bike a few milliseconds a frame (bike.ts, buildBikeSteps): built whole it was 10 to 20 ms of
        // the frame the rider joined the road, far off, where it shows only its number until its bike is ready (issue
        // #494). (In the rehearsal behind the loading screen, at once.)
        if (v.kind === 'rider' && !this.unbudgeted && !this.stepRiderBike(level, t0)) {
          this.built(t0);
          return;
        }
        // A variant's model in two frames, its parts and then their merging (obstacleCatalogue.ts, stageDress): it wears
        // only its number meanwhile, far off in the haze where it joined the road. (A rider's bike, and everything in the
        // rehearsal behind the loading screen, at once.)
        if (v.kind !== 'rider' && !this.unbudgeted && !stageDress(o, v.pairHere, wall, this.peer)) {
          this.built(t0);
          if (v.model || v.oid !== -2) {
            this.unclothe(v, level, OBSTACLE_SHAPE[v.kind].height);
            v.oid = -2;
          }
          return;
        }
        this.dress(v, o, level);
        this.built(t0);
        return;
      }
    }
    this.dress(v, o, level);
  }

  private dress(v: Visual, o: Obstacle, level: number): void {
    v.level = level;
    v.oid = o.id;
    v.danger = null;
    v.lit = undefined;
    if (v.kind === 'rider') {
      if (!v.bikeHolder) return;
      v.bike = this.takeBike(level);
      // Enemy riders wear their number as well as showing it overhead.
      v.bike.setJacket(String(level), livePrime(level).baseColor);
      recolourRider(v.bike, level);
      v.paint = enemyPaintOf(o.id);
      paintRider(v.bike, v.paint);
      v.bikeHolder.add(v.bike.group);
      this.placeLabel(v, v.bike.height);
    } else if (this.models) {
      const model = this.models(o);
      if (this.bare(o)) this.unclothe(v, level, drawnTop(model));
      else this.wear(v, model, level);
    } else if (this.variety || !(v.kind in BUILDERS)) {
      const wall = o.wall === undefined ? undefined : this.walls.find((w) => w.id === o.wall);
      const dress = dressFor(o, v.pairHere, wall, this.peer);
      v.small = dress.block;
      // Its place across a piece drawn whole (two-lane pieces of three-digit numbers, and three-lane titans).
      const whole = v.pairHere && (o.trio || o.pair !== undefined);
      v.spanIndex = !whole ? -1 : o.trio ? o.trio.indexOf(o.id) : o.pairLane! > o.lane ? 0 : 1;
      v.spanLong = whole && o.level >= 100;
      // Two-lane pieces of shorter numbers keep their numbers as they were.
      if (!o.trio && !v.spanLong) v.spanIndex = -1;
      if (dress.bare) this.unclothe(v, level, drawnTop(dress.model));
      else this.wear(v, dress.model, level);
    } else this.wear(v, modelFor(v.kind as LadderKind, level), level);
  }

  /** No model, only the number (over the second column of a two-lane obstacle). */
  private unclothe(v: Visual, level: number, top: number): void {
    this.undress(v);
    v.bareTop = top;
    v.glow.visible = false;
    v.pool.visible = false;
    v.parts.accent!.material = this.accent(level);
  }

  /**
   * Hand over an enemy rider's bike, for a wipeout. Returns the model and
   * where it is, or null if that obstacle is not a rider on screen.
   */
  surrenderRider(id: number): { bike: Bike; x: number; y: number } | null {
    const v = this.live.get(id);
    if (!v || !v.bike || !v.bikeHolder) return null;
    const bike = v.bike;
    v.bikeHolder.remove(bike.group);
    v.bike = null;
    return { bike, x: v.group.position.x, y: v.group.position.y };
  }

  /** models burnt through, kept where they stood until they pass behind the camera (burn) */
  private burnt: Burnt[] = [];
  private burntDist = 0;
  /**
   * Two- and three-lane pieces burnt through in some of their lanes while the rest still stand (Ed, 2026-12-12, question
   * 615): kept whole, by the visual that draws them, until no lane of them is on the road; then they join `burnt`.
   */
  private pieces = new Map<Visual, Burnt>();
  /** the lanes (obstacle ids) of those pieces already burnt through: gone from the rules, still drawn as part of the piece */
  private burntAway = new Set<number>();
  /** how many burnt models are kept now (the perf report, the tests) */
  get burntCount(): number {
    return this.burnt.length + this.pieces.size;
  }

  /**
   * Burn through an obstacle the bikes have smashed (burnHoles.ts; Ed, 2026-12-12, question 612): its model is kept
   * where it stood, with a hole straight through it along the road for each rider in `cuts`, until it passes behind the
   * camera. A two- or three-lane piece drawn whole stays whole (question 615): each lane gets its holes as it is burnt
   * through, and its lanes not yet burnt stay as they were (live obstacles, solid, their numbers and hazard look as
   * normal) until they are burnt through in turn or the piece goes by. Returns whether it was kept.
   * @param cuts each rider through this lane of it: across (metres, as obstacles are placed), the middle's height above
   * the road, half width and half height (metres), and its colour
   */
/**
   * A lane of a piece drawn whole (a mech over two to five lanes, a titan, a two-lane piece) that a bike hit or smashed
   * without burning through it has left the road while its other lanes stand (Ed, 2026-12-13: "Mechs turn into other
   * models when you crash into them"): the piece stays the model it was, standing, as a burnt-through lane keeps it
   * (`burn`, its lamps lit), until its other lanes go too; and the part of it over the struck lane breaks away (Ed: "Can
   * we have just part of the mech that was hit be destroyed when struck? Similar to burning holes logic but more like a
   * normal smash effect": a cut of the whole column over that lane, `BurnCut.lane`). Before, its other lanes lost the piece and
   * each was dressed again as a one-lane obstacle of its own, from its own dice: another model.
   */
  private strikeLanes(before: Map<number, Obstacle>, place: (o: Obstacle) => { x: number }): void {
    for (const o of struckLanes(before, this.present, this.burntAway, (id) => !!this.live.get(id)?.pairHere)) {
      // The part over the struck lane breaks away (its debris and sound are the smash's or the hit's own: view.ts).
      this.burn(o, [{ x: place(o).x, y: 0, rx: tuning.laneWidth * 0.5, ry: 0, color: STRUCK, lane: true }], false);
    }
  }


  burn(o: Obstacle, cuts: readonly BurnCut[], quench = true): boolean {
    const v0 = this.live.get(o.id);
    if (!v0 || v0.kind === 'rider') return false;
    const ids = v0.pairHere ? (o.trio ? trioParts(o) : o.pair !== undefined ? [o.id, o.pair] : [o.id]) : [o.id];
    let drawerId = -1;
    for (const id of ids) {
      const v = this.live.get(id);
      if (v?.model && v.group.visible) drawerId = id;
    }
    if (drawerId < 0) return false;
    const v = this.live.get(drawerId)!;
    let keep = this.pieces.get(v);
    if (!keep) {
      // Its own copies of its materials, holding its holes (the same programs: no compile, no draw call added).
      keep = { v, id: drawerId, ids, d: o.d, holes: makeHoleUniforms(), cuts: [], age: 0, worn: [] };
      for (const slot of SLOTS) {
        const mesh = v.parts[slot];
        if (!mesh || !mesh.visible) continue;
        const own = mesh.material as THREE.Material;
        const copy = holedClone(own, keep.holes);
        keep.worn.push({ mesh, own, copy });
        mesh.material = copy;
      }
      // Its fire and its lamps go with the first burn (not when a lane of it is only struck: `strikeLanes`).
      if (quench && v.flame) v.flame.visible = false;
      if (quench && v.lamps) {
        v.lamps.turn.visible = false;
        for (const b of v.lamps.brakes) b.visible = false;
      }
    }
    // This lane's number goes with it (the drawer's own, with its glow and pool; another lane's, its visual).
    if (o.id === drawerId) v.label.visible = v.glow.visible = v.pool.visible = false;
    else {
      const bare = this.live.get(o.id);
      if (bare) {
        this.live.delete(o.id);
        this.release(bare);
      }
    }
    // Each rider's hole in the model's own units: across from its middle and up from its foot.
    const sx = Math.abs(v.group.scale.x) || 1;
    const sy = Math.abs(v.group.scale.y) || 1;
    const reach = this.halfWidthOf(v) * sx;
    for (const c of cuts) {
      const n = keep.cuts.length;
      if (n >= HOLES_MAX) break;
      const dx = c.x - v.group.position.x;
      if (Math.abs(dx) > reach + c.rx) continue;
      if (c.lane) {
        // Only what the riders crash into: the lane from the road up to `STRUCK_HIGH` (an ellipse as wide as the lane
        // at the road and at that height, bulging a little between and rounding off over it), so a giant loses a foot,
        // a walker its leg below the knee, and what is overhead stays standing (Ed, 2026-12-13).
        const h = STRUCK_HIGH;
        keep.holes.uHole.value[n].set(dx / sx, h * 0.5, (c.rx / sx) * 1.3, h * 0.75);
      } else keep.holes.uHole.value[n].set(dx / sx, c.y / sy, c.rx / sx, c.ry / sy);
      keep.cuts.push({ color: c.color.clone(), born: keep.age, smash: c.lane });
    }
    keep.holes.uHoleN.value = keep.cuts.length;
    this.paintHoles(keep);
    this.burntAway.add(o.id);
    // Still standing in another lane: kept whole until it is burnt through there too or goes by.
    if (ids.some((id) => !this.burntAway.has(id) && this.live.has(id))) this.pieces.set(v, keep);
    else this.settle(keep);
    return true;
  }

  /** A burnt model with no lane left on the road: kept where it stood until it is behind the camera. */
  private settle(b: Burnt): void {
    this.pieces.delete(b.v);
    for (const id of b.ids) this.burntAway.delete(id);
    if (this.live.get(b.id) === b.v) this.live.delete(b.id);
    b.v.label.visible = b.v.glow.visible = b.v.pool.visible = false;
    this.burnt.push(b);
    // Only a few at once (they go behind the camera in a second or so at speed): the oldest let go first.
    while (this.burnt.length > BURNT_MOST) this.unburn(this.burnt.shift()!);
  }

  /**
   * The footfalls of the mechs in their gait since last frame (motion.ts `gaitSteps`, the shader's own beat: counted
   * from the bikes at the eased speed), into `footfalls`. `camera` is where the camera stands (world), for how near.
   */
  private stepMechs(dist: number): void {
    this.footfalls.length = 0;
    const speed = this.mechSpeed.value;
    for (const [id, v] of this.live) {
      const g = v.model?.gait;
      const o = this.onRoad.get(id);
      if (!g || !o || !v.group.visible) {
        v.gaitTau = NaN;
        continue;
      }
      const sy = Math.abs(v.group.scale.y) || 1;
      const hip = g.hip * sy;
      const beat = gaitBeat(speed, hip);
      const along = this.gaitZ.value - v.group.position.z;
      const tau = (along - beat.fd) / beat.v;
      const before = v.gaitTau;
      v.gaitTau = tau;
      if (!Number.isFinite(before) || before - tau > 1) continue;
      for (const step of gaitSteps(before, tau, beat.T, beat.W, (g.bits & 2) !== 0)) {
        // (the moving foot, or a walker's first leg, on its side: bit 1 its +x side)
        const right = step.lead === ((g.bits & 1) !== 0);
        const x = v.group.position.x + (right ? 1 : -1) * 1.5 * (v.model?.lanes ?? 1) * 0.5;
        const z = v.group.position.z;
        const c = this.camera;
        const distance = Math.hypot(x - c.x, z - c.z);
        this.footfalls.push({ obstacle: o, size: hip, x, d: dist - z, distance, stomp: step.last });
      }
    }
  }

  /**
   * How many of the felled mechs on the road are seen falling (Ed, 2026-12-15, question 659; `look.mechFall`, which the
   * view copies in): 0 none, every one already down as before; 1 every one first seen beyond its fall.
   */
  mechFall = 1;
  private fallQ = new THREE.Quaternion();
  private fallAxis = new THREE.Vector3();
  private fallP = new THREE.Vector3();
  private fallV = new THREE.Vector3();
  private fallOff = new THREE.Vector3();

  /**
   * The felled mechs falling (Ed, 2026-12-15, question 659: "replace these with mechs that get hit and fall down in the
   * distance"): drawing only, the rules' obstacle is the fallen one throughout. One first seen beyond its fall distance
   * (`FALL.at`, scaled to the speed so the fall reads) stands, a live mech, until it is that far ahead; a shell or rocket
   * comes in from the nearest live fighter on the road or from off to the side, it staggers and topples, and it lies
   * burning in exactly the pose and footprint the wreck has (its model as built, `Model.fall`), well before you reach it.
   * One first seen nearer is simply down.
   */
  private stepFalls(dist: number, dt: number): void {
    const speed = this.mechSpeed.value;
    for (const [id, v] of this.live) {
      const F = v.model?.fall;
      const o = this.onRoad.get(id);
      if (!F || !o) {
        if (v.fallT !== undefined) this.standStill(v);
        continue;
      }
      const ahead = o.d - dist;
      // (its own distance, 200 to 400 m by its id and the speed: about three and a half seconds before it)
      const jitter = ((id * 2654435761) >>> 0) / 4294967296;
      const at = Math.min(FALL.far, Math.max(FALL.near, speed * FALL.lead)) * (0.92 + 0.16 * jitter);
      if (v.fallT === undefined || Number.isNaN(v.fallT)) {
        const share = (((id * 40503) ^ 0x9e37) >>> 0) % 1000 / 1000;
        v.fallT = this.mechFall > 0 && share < this.mechFall && ahead > at ? -1 : Infinity;
        v.fallLanded = v.fallT === Infinity;
      }
      if (v.fallT < 0 && ahead <= at) v.fallT = 0;
      else if (v.fallT >= 0 && Number.isFinite(v.fallT)) v.fallT += dt;
      const t = v.fallT;
      // How far it has fallen (0 standing, 1 down): the shot in flight, the stagger (rocked back by the hit, then
      // forward), the topple (gathering speed as a falling thing does), and a small settle as it lands.
      let q = 0;
      if (t === Infinity) q = 1;
      else if (t >= FALL.flight) {
        const s = t - FALL.flight;
        if (s < FALL.stagger) q = -0.05 * Math.sin((Math.PI * s) / FALL.stagger) + 0.08 * Math.max(0, s / FALL.stagger - 0.5);
        else {
          const u = (s - FALL.stagger) / FALL.topple;
          q = u >= 1 ? 1 - 0.035 * Math.max(0, Math.sin(Math.min(1, (u - 1) * 3) * Math.PI)) : 0.04 + 0.96 * u * u;
        }
      }
      this.pose(v, F, q);
      v.fallQ = q;
      if (t < 0 || t === Infinity) continue;
      const sc = v.group.scale;
      // The shot: from its shooter to its chest, a streak of flashes along the way; the hit as it lands.
      const chest = this.fallPoint(v, F, F.height * 0.72);
      if (t - dt < FALL.flight) {
        const from = this.shooter(v, chest);
        const a = Math.min(1, Math.max(0, (t - dt) / FALL.flight));
        const b = Math.min(1, t / FALL.flight);
        for (let k = 0; k < 4; k++) {
          const f = a + ((b - a) * (k + 1)) / 4;
          this.duels.flash?.(from.x + (chest.x - from.x) * f, from.y + (chest.y - from.y) * f, dist - (from.z + (chest.z - from.z) * f), FALL_ROCKET, 1.4, 0.25, { core: 1.4 });
        }
        if (t >= FALL.flight) {
          // (the fights' own explosion made big: fireball, shockwave, chunks, embers, smoke column; duels.ts `blast`)
          this.duels.blast(chest.x, chest.y, dist - chest.z, Math.max(6, chest.y * 1.5), v.group.position.x);
          this.duels.onSound?.('thud', 1);
        }
      }
      // Its landing: a thud (the camera's jolt and a footfall's sound, by how far), dust along its length, its fire lit.
      const landAt = FALL.flight + FALL.stagger + FALL.topple;
      if (!v.fallLanded && t >= landAt) {
        v.fallLanded = true;
        const head = this.fallPoint(v, F, F.height * 0.6);
        const mid = this.fallPoint(v, F, F.height * 0.3);
        for (const p of [mid, head]) {
          this.duels.flash?.(p.x, 1, dist - p.z, FALL_DUST, 14 * sc.y, 1.6, { core: 0, tall: 0.5 });
          this.duels.ring?.(p.x, dist - p.z, FALL_DUST, 10 * sc.y, 0.9);
        }
        this.duels.shards?.(head.x, 1, dist - head.z, FALL_CHUNK, 18, 0.35, false, 10);
        const c = this.camera;
        this.footfalls.push({ obstacle: o, size: F.height * sc.y * 0.6, x: mid.x, d: dist - mid.z, distance: Math.hypot(mid.x - c.x, mid.z - c.z), stomp: false });
      }
    }
  }

  /** A point of a falling mech, `up` model units above its feet along its body as it is now (world). */
  private fallPoint(v: Visual, F: NonNullable<Model['fall']>, up: number): THREE.Vector3 {
    const p = this.fallV.set(F.pivot[0], F.pivot[1] + up, F.pivot[2]);
    // (its body turned as far as it has fallen: as its parts are, `pose`)
    const mesh = v.parts.paint!;
    p.applyQuaternion(mesh.quaternion).add(mesh.position);
    v.group.updateMatrix();
    return p.applyMatrix4(v.group.matrix);
  }

  /** Where the shot that fells it comes from (world): the nearest live fighter on the road, or off to one side, high. */
  private shooter(v: Visual, to: THREE.Vector3): THREE.Vector3 {
    let best: Visual | null = null;
    let near = FALL.shooterReach;
    for (const w of this.live.values()) {
      if (w === v || !w.model?.fight || !w.group.visible || w.model.fall) continue;
      const d = Math.hypot(w.group.position.x - to.x, w.group.position.z - to.z);
      if (d < near && d > 12) {
        near = d;
        best = w;
      }
    }
    if (best) {
      const g = best.group;
      return this.fallP.set(g.position.x, g.position.y + (best.model!.top * 0.7) * g.scale.y, g.position.z);
    }
    const side = to.x >= 0 ? 1 : -1;
    return this.fallP.set(to.x + side * 70, to.y + 22, to.z - 90);
  }

  /** Stand a felled mech `q` of the way through its fall (0 standing, 1 lying as built): its parts turned about its feet. */
  private pose(v: Visual, F: NonNullable<Model['fall']>, q: number): void {
    this.fallAxis.set(F.axis[0], F.axis[1], F.axis[2]);
    this.fallQ.setFromAxisAngle(this.fallAxis, F.angle * (q - 1));
    // (turned about its feet: p' = R (p - pivot) + pivot)
    const off = this.fallOff.set(F.pivot[0], F.pivot[1], F.pivot[2]).applyQuaternion(this.fallQ).negate();
    off.x += F.pivot[0];
    // (standing, its feet on the road: the wreck's feet are raised by its body lying under them, as far as the pivot is)
    off.y += F.pivot[1] - F.pivot[1] * Math.max(0, 1 - q);
    off.z += F.pivot[2];
    const down = q >= 1;
    for (const slot of SLOTS) {
      const m = v.parts[slot];
      if (!m) continue;
      m.quaternion.copy(this.fallQ);
      m.position.copy(off);
    }
    // Its fire and its ember lamps only once it is down (a live mech standing is not burning).
    if (v.flame) {
      v.flame.visible = down && !!v.model?.flames;
      v.flame.quaternion.copy(this.fallQ);
      v.flame.position.copy(off);
    }
    if (v.parts.glow) v.parts.glow.visible = down && !!v.model?.geos.glow;
  }

  /** Put a visual's parts back as built (it no longer wears a felled mech). */
  private standStill(v: Visual): void {
    v.fallT = undefined;
    v.fallLanded = undefined;
    v.fallQ = undefined;
    for (const slot of SLOTS) {
      const m = v.parts[slot];
      if (!m) continue;
      m.quaternion.identity();
      m.position.set(0, 0, 0);
    }
    if (v.flame) {
      v.flame.quaternion.identity();
      v.flame.position.set(0, 0, 0);
      v.flame.visible = !!v.model?.flames;
    }
    if (v.parts.glow) v.parts.glow.visible = !!v.model?.geos.glow;
  }

  /** where the camera stood last frame (world), for how near a footfall is: set by the view */
  readonly camera = new THREE.Vector3(0, 3, 8);

  /** half the model's width, in its own units (from its parts' shapes, measured once each) */
  private halfWidthOf(v: Visual): number {
    let w = 0;
    for (const slot of SLOTS) {
      const mesh = v.parts[slot];
      if (!mesh || !mesh.visible) continue;
      const g = mesh.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      const b = g.boundingBox!;
      if (!b.isEmpty()) w = Math.max(w, Math.abs(b.min.x), Math.abs(b.max.x));
    }
    return w;
  }

  /** each hole's rim, as hot as it is now (burnHoles.ts rimColour) */
  private paintHoles(b: Burnt): void {
    for (let i = 0; i < b.cuts.length; i++) {
      if (b.cuts[i].smash) b.holes.uHoleCol.value[i].setRGB(0, 0, 0);
      else rimColour(b.age - b.cuts[i].born, b.cuts[i].color, b.holes.uHoleCol.value[i]);
    }
  }

  /** a burnt model let go: its own materials back, the copies thrown away, and it goes back to the spares */
  private unburn(b: Burnt): void {
    for (const w of b.worn) {
      w.mesh.material = w.own;
      w.copy.dispose();
    }
    b.worn.length = 0;
    this.release(b.v);
  }

  /** The burnt models: where they stand as the road goes by, their rims cooling; gone once behind the camera. */
  private updateBurnt(dist: number, dt: number): void {
    // (a new run, or a jump back along the road: none of them stands on this road)
    if (dist < this.burntDist - 50) this.clearBurnt();
    this.burntDist = dist;
    // Pieces burnt in some lanes: their rims cooling; drawn where they stand if their drawing lane is gone; settled once
    // no lane of them is on the road.
    for (const b of this.pieces.values()) {
      b.age += dt;
      if (!b.ids.some((id) => !this.burntAway.has(id) && this.present.has(id))) {
        b.counted = true;
        this.settle(b);
        continue;
      }
      if (!this.present.has(b.id)) b.v.group.position.z = -(b.d - dist);
      // (a piece with no hole cut yet has no rim to paint: "reading 'born'" of none stopped the game)
      if (b.cuts.length && b.age - b.cuts[b.cuts.length - 1].born < RIM_PAINTED) this.paintHoles(b);
    }
    for (let i = this.burnt.length - 1; i >= 0; i--) {
      const b = this.burnt[i];
      // (settled this frame from a piece: its age already counted)
      if (!b.counted) b.age += dt;
      b.counted = false;
      const z = -(b.d - dist);
      b.v.group.position.z = z;
      if (z > BURNT_BEHIND || b.age > BURNT_LONGEST) {
        this.unburn(b);
        this.burnt.splice(i, 1);
        continue;
      }
      if (b.cuts.length && b.age - b.cuts[b.cuts.length - 1].born < RIM_PAINTED) this.paintHoles(b);
    }
  }

  /** Let every burnt model go (a new run, the scene harness's jumps). */
  clearBurnt(): void {
    for (const b of this.pieces.values()) {
      if (this.live.get(b.id) === b.v) this.live.delete(b.id);
      this.unburn(b);
    }
    this.pieces.clear();
    this.burntAway.clear();
    for (const b of this.burnt) this.unburn(b);
    this.burnt.length = 0;
  }

  /**
   * Match the drawn obstacles to the ones the simulation currently has.
   * @param place where an obstacle sits: across the road, and how high (side roads climb), or hidden (on a road that has gone out of sight)
   */
  /**
   * A mech's foot about to move in its lane (tuning.mechStomp, mechLift; Ed, 2026-12-10, question 564): for about a
   * second before its last move, the lane under it glows in the hazard colour, pulsing; brighter for a stomp (the lane is
   * about to close) than for a lift (about to open). (The arrows and the cross over it, #324 and #325, gave way to the
   * mech's own warning beacons: Ed, 2026-12-10, "instead of up and down UI arrows, stomping and lifting machines just
   * have in-character warning lights"; mechs.ts `warningBeacon`.)
   */
  private footWarning(v: Visual, o: Obstacle, dist: number, t: number): void {
    const f = o.foot;
    let k = 0;
    if (f && f.lane === o.lane && !f.done) {
      const speed = Math.max(this.mechSpeed.value, tuning.startSpeed);
      const lead = speed * 1.0;
      const u = (footDistance(speed) + lead - (o.d - dist)) / lead;
      if (u > 0) k = Math.min(1, u) * (0.65 + 0.35 * Math.sin(t * 16)) * (f.kind === 'stomp' ? 1 : 0.45);
    }
    const mat = v.pool.material as THREE.MeshBasicMaterial;
    if (k > 0) {
      v.footGlow ??= { visible: v.pool.visible, color: mat.color.clone() };
      v.pool.visible = true;
      mat.color.copy(this.hz.uHazardColor.value).multiplyScalar(0.9 * k);
      v.pool.scale.set(0.75 / v.stretch.x, 1, 1.8);
    } else if (v.footGlow) {
      v.pool.visible = v.footGlow.visible;
      mat.color.copy(v.footGlow.color);
      v.footGlow = undefined;
    }
  }

  /** metres past the bikes a lit number still counts as ahead in its lane (it is being ridden into) */
  private static readonly LIT_BEHIND = 1;
  /** each numbered obstacle that would harm you (`danger`) now, and its place among its lane's lit numbers ahead, nearest 0 */
  private readonly threats = new Set<number>();
  private readonly litRank = new Map<number, number>();
  private readonly litAhead: Obstacle[] = [];
  private readonly laneCount = new Map<number, number>();

  /**
   * Lit numbers fade along a lane (Ed, 2026-12-10: "When there are multiple obstacles in a lane and their numbers are lit,
   * their brightness fades to unlit over five obstacles"): rank the lit numbers still ahead of the bikes lane by lane,
   * nearest first. Every cone of a column carries its number, so each takes its place.
   */
  private rankLit(obstacles: readonly Obstacle[], dist: number, danger: (o: Obstacle) => boolean): void {
    this.threats.clear();
    this.litRank.clear();
    this.laneCount.clear();
    const ahead = this.litAhead;
    ahead.length = 0;
    for (const o of obstacles) {
      if (!danger(o)) continue;
      this.threats.add(o.id);
      // (one ridden past is out of the count, keeping its full strength as it goes)
      if (o.d >= dist - Obstacles.LIT_BEHIND) ahead.push(o);
    }
    ahead.sort((a, b) => a.d - b.d);
    for (const o of ahead) {
      const lane = Math.round(o.lane);
      const n = this.laneCount.get(lane) ?? 0;
      this.laneCount.set(lane, n + 1);
      this.litRank.set(o.id, n);
    }
  }

  private seenObstacles: readonly Obstacle[] = [];
  private seenDist = 0;

  /**
   * What stood on the road ahead last frame drawn without its number (for checks: `battlebike.unnumbered`; Ed,
   * 2026-12-14: "I see some obstacles without numbers above"): each obstacle whose drawing shows and whose number does
   * not (not a burnt piece's remains), and each column cone whose number is not floated.
   */
  unnumbered(): { id: number; kind: string; level: number; d: number; why: string }[] {
    const out: { id: number; kind: string; level: number; d: number; why: string }[] = [];
    for (const o of this.seenObstacles) {
      if (o.kind === 'rider' || o.d < this.seenDist) continue;
      if (o.cone?.of === 'cones' && ConeColumns.batched(o)) {
        // (every cone of a column carries its own number: Ed, 2026-12-14)
        if (!this.coneColumns.labelled(o.id)) out.push({ id: o.id, kind: 'column cone', level: o.level, d: Math.round(o.d - this.seenDist), why: 'number not floated' });
        continue;
      }
      if (ConeColumns.batched(o)) continue;
      const v = this.live.get(o.id);
      if (!v || !v.group.visible || this.burntAway.has(o.id)) continue;
      if (!v.label.visible) out.push({ id: o.id, kind: o.kind, level: o.level, d: Math.round(o.d - this.seenDist), why: 'number hidden' });
    }
    return out;
  }


  /** how lit an obstacle's number should be: by its rank in its lane (litOf) if it would harm you, else 0 */
  private readonly litTarget = (o: Obstacle): number => (this.threats.has(o.id) ? litOf(this.litRank.get(o.id) ?? 0) : 0);

  update(
    obstacles: readonly Obstacle[],
    dist: number,
    place: (o: Obstacle) => { x: number; y: number; hidden?: boolean },
    dt: number,
    danger: (o: Obstacle) => boolean = () => true,
  ): void {
    this.seenObstacles = obstacles;
    this.seenDist = dist;
    this.time.value += dt;
    this.idleTime.value += dt * this.idleRate;
    this.lightColours();
    // The riders' speed, eased (a jump in the distance, a respawn or a new run, is not a speed).
    if (dt > 0 && Number.isFinite(this.lastDist)) {
      const v = (dist - this.lastDist) / dt;
      if (v >= 0 && v < 400) this.mechSpeed.value += (v - this.mechSpeed.value) * Math.min(1, dt * 4);
    }
    this.lastDist = dist;
    const t = this.time.value;
    this.buildSpent = 0;
    this.repaint();

    // Hazard lamps flash in turn.
    const on = Math.sin(t * 9) > 0;
    this.blink.a.value = on ? 3 : 0.25;
    this.blink.b.value = on ? 0.25 : 3;

    const before = this.onRoad;
    this.onRoad = this.onRoadSpare;
    this.onRoadSpare = before;
    this.present.clear();
    this.onRoad.clear();
    for (let i = 0; i < obstacles.length; i++) {
      this.present.add(obstacles[i].id);
      this.onRoad.set(obstacles[i].id, obstacles[i]);
    }
    this.strikeLanes(before, place);
    for (const s of this.beaconSprites) s.visible = false;
    this.beaconUsed = 0;
    this.rankLit(obstacles, dist, danger);
    for (const o of obstacles) {
      // (a cone column's cones past the first of each lane are drawn together: below)
      if (ConeColumns.batched(o)) continue;
      let v = this.live.get(o.id);
      if (!v) {
        v = this.spare.get(o.kind)?.pop() ?? this.make(o.kind);
        v.lit = undefined;
        v.group.visible = true;
        v.lastLane = o.lane;
        v.gaitTau = NaN;
        // (a visual that wore a felled mech, put back as built: a felled mech of its own decides its fall afresh)
        if (v.fallT !== undefined) this.standStill(v);
        // (one that is a ghost before it is ever drawn never shows)
        v.ghost = o.ghost ? 1 : 0;
        v.lean = 0;
        v.lastV = o.v;
        v.braking = 0;
        this.live.set(o.id, v);
      }
      // A two-lane column whose partner has gone (smashed, or it hit you) stands alone from now on.
      // A three-lane titan likewise: drawn whole while all three lanes are on the road.
      if (this.variety && (o.pair !== undefined || o.trio)) {
        const here = o.trio ? trioParts(o).every((id) => this.present.has(id) || this.burntAway.has(id)) : this.present.has(o.pair!) || this.burntAway.has(o.pair!);
        if (here !== v.pairHere) {
          v.pairHere = here;
          v.oid = -1;
        }
      }
      this.setLevel(v, o);
      // A number that would hurt you burns in the palette's hazard colour (Ed, 2026-12-10: "obstacles bigger
      // than you should use the hazard colour for their floating number"); one you can ride through is dim,
      // a grey with a hint of its prime's hue. Along a lane the lit ones fade, nearest brightest (litTarget).
      v.lit = easeLit(v.lit, this.litTarget(o), dt);
      const lit = v.lit > LIT_FLOOR;
      if (lit !== v.danger) {
        v.danger = lit;
        const c = lit ? hazardHolo : livePrime(o.level);
        setHologram(v.label, String(o.level), c.baseColor, lit, c.holoRemap, lit);
      }
      if (lit) setHologramLit(v.label, v.lit);
      v.duel = o.duel;
      const at = place(o);
      v.group.position.set(at.x, at.y, -(o.d - dist));
      v.group.visible = !at.hidden;
      // A ghost (the city's, where the strip's ribbon already is) sinks away over half a second and is gone.
      if (o.ghost) {
        v.ghost = Math.min(1, (v.ghost ?? 0) + dt / 0.5);
        v.group.position.y -= 16 * v.ghost * v.ghost;
        if (v.ghost >= 1) v.group.visible = false;
      } else v.ghost = 0;
      // Built large, but never wider than its lane.
      const hz = this.hz.uHazard.value;
      if (o.kind !== 'rider') {
        // A two-lane model spans both lanes as built: never squeezed into one, nor widened out of them.
        const fixed = (v.model?.lanes ?? 1) >= 2 || !!v.model?.fixedWidth;
        const halfWidth = fixed ? 9 : (v.model?.halfWidth ?? OBSTACLE_SHAPE[o.kind].halfWidth);
        // Its limits across follow the lane (wider lanes, Ed 2026-12-06): a model keeps its size, room allowing.
        const inLane = HAZARD.inLane * tuning.laneWidth;
        const outLane = HAZARD.halfWidth * tuning.laneWidth;
        const across = Math.min(OBSTACLE_SCALE, inLane / halfWidth);
        // The hazard look: taller, and wider up to a little out of its lane. Only the drawing grows;
        // the rules' box (and so what hits what) stays the same.
        const k = Math.min(1, hz);
        const wide = Math.min(OBSTACLE_SCALE * (1 + HAZARD.taller * k), (inLane + (outLane - inLane) * k) / halfWidth);
        if (hz > 0) v.stretch.set(wide / across, 1 + HAZARD.taller * k);
        else v.stretch.set(1, 1);
        const sy = v.stretch.y;
        v.group.scale.set(fixed ? OBSTACLE_SCALE : hz > 0 ? wide : across, OBSTACLE_SCALE * sy, OBSTACLE_SCALE);
        if (fixed) v.stretch.x = 1;
        // The number keeps its size; so do the glow over the model and the pool under it (below).
        // (a felled mech still standing, or falling, carries its number over its head: `stepFalls`)
        if (v.model) this.placeLabel(v, drawnTop(v.model) + (v.model.fall && v.fallQ !== undefined ? Math.max(0, v.model.fall.height - drawnTop(v.model)) * Math.max(0, Math.min(1, 1 - v.fallQ)) : 0));
        else if (v.bareTop) {
          // A lane showing only its number takes the top of the lane drawing the piece, so every number across a
          // giant, a titan or a two-lane machine floats at one height (its own number may build a lower model:
          // 999983 against 1000033 across a decade).
          const drawer = this.live.get(o.trio ? o.trio[0] : (o.pair ?? -1))?.model;
          this.placeLabel(v, drawer ? drawnTop(drawer) : v.bareTop);
        }
      } else {
        // An enemy rider sits in a faint pool of the hazard colour, which none of your bikes ever wear.
        v.pool.visible = hz > 0;
        if (hz > 0) {
          (v.pool.material as THREE.MeshBasicMaterial).color.copy(this.hz.uHazardColor.value).multiplyScalar(HAZARD.riderPool * Math.min(1, hz));
          v.pool.scale.setScalar(0.42);
        }
      }
      const flicker = v.model?.flickers ? 0.85 + 0.15 * Math.sin(t * 13 + v.phase) * Math.sin(t * 7.3 + v.phase * 2) : 1;
      v.glow.scale.set((5 * flicker) / v.stretch.x, (5 * flicker) / v.stretch.y, 5 * flicker);
      if (o.kind !== 'rider') v.pool.scale.set(flicker / v.stretch.x, flicker, flicker);
      this.footWarning(v, o, dist, t);
      this.beaconLight(v, o, dist);
      // Holograms shimmer, and now and then glitch.
      const glitch = Math.sin(t * 3.1 + v.phase * 7) > 0.985 ? 0.35 : 1;
      v.label.material.opacity = (0.86 + 0.14 * Math.sin(t * 31 + v.phase)) * glitch;

      if (o.kind === 'traffic') this.driveCar(v, o, dt, t);
      if (o.kind === 'rider' && v.bike && v.bikeHolder) {
        const lateral = dt > 0 ? (o.lane - v.lastLane) / dt : 0;
        v.lastLane = o.lane;
        v.lean += (THREE.MathUtils.clamp(-lateral * 0.25, -0.5, 0.5) - v.lean) * Math.min(1, dt * 10);
        v.bikeHolder.rotation.set(0, v.lean * 0.4, v.lean);
        for (let w = 0; w < 2; w++) v.bike.wheels[w].rotation.z -= (o.v * dt) / v.bike.wheelRadii[w];
        // (an overloaded jacket number steps through its pages, glitching: jacket.ts)
        v.bike.tick?.(dt);
        if (v.arrow) {
          const dir = Math.sign(o.targetLane - o.lane);
          const blinking = o.signal > 0 && Math.sin(t * 22) > -0.2;
          v.arrow.visible = dir !== 0 && (blinking || o.signal <= 0);
          v.arrow.position.set(dir * 1.25, 1.1, 0);
          v.arrow.material.rotation = dir < 0 ? Math.PI : 0;
        }
      }
    }
    for (const [id, v] of this.live) {
      // (a piece burnt through in the lane that draws it, standing on in another: updateBurnt keeps it)
      if (!this.present.has(id) && !this.pieces.has(v)) {
        this.release(v);
        this.live.delete(id);
      }
    }
    this.updateBurnt(dist, dt);
    this.coneColumns.update(obstacles, dist, place, this.columnScale, this.litTarget, dt);
    this.lastDt = dt;
    this.lastFightDist = dist;

    this.stepMechs(dist);
    this.stepFalls(dist, dt);

    // Real lights go to whatever lit thing is nearest the bikes (the nearest few, ties to the first met,
    // as a stable sort would have them, without making a list each frame).
    const nearest = this.nearest;
    nearest.length = 0;
    for (const v of this.live.values()) {
      const z = v.group.position.z;
      if (!v.model || !v.group.visible || !(z < 8 && z > -90)) continue;
      let k = nearest.length;
      while (k > 0 && Math.abs(nearest[k - 1].group.position.z) > Math.abs(z)) k--;
      if (k >= this.lights.length) continue;
      nearest.splice(k, 0, v);
      if (nearest.length > this.lights.length) nearest.length = this.lights.length;
    }
    for (let i = 0; i < this.lights.length; i++) {
      const light = this.lights[i];
      const v = nearest[i];
      if (!v) {
        light.intensity = 0;
        continue;
      }
      const z = v.group.position.z;
      const model = v.model!;
      placeOwnLight(light, v.group, model);
      light.color.copy(model.light);
      const near = 1 - THREE.MathUtils.smoothstep(Math.abs(z), 45, 90);
      const flicker = model.flickers ? 0.8 + 0.2 * Math.sin(t * 17 + v.phase) * Math.sin(t * 9.1 + v.phase) : 0.9;
      light.intensity = model.lightPower * near * flicker;
    }
  }
}
