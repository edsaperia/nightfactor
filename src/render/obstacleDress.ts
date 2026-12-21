/**
 * How obstacles are built and dressed (src/render/obstacles.ts): a part made for a kind (make) and dressed as a model
 * at a level (setLevel, dress, wear, unclothe, undress, release, placeLabel), with its accents, flames, beacons and
 * lamps (accent, makeAccent, flameMaterial, beaconLight, lampMaterial), within each frame's building budget (canBuild,
 * built); enemy riders' bikes built in steps and handed over (stepRiderBike, takeBike, surrenderRider, repaint); cars
 * driven (driveCar); a mech's foot warned (footWarning); and the obstacles lit first (rankLit). Obstacles keeps the
 * state; these functions take it as `obs`.
 */
import * as THREE from 'three';
import { footDistance, OBSTACLE_SHAPE, type LadderKind, type Obstacle, type ObstacleKind } from '../sim/sim';
import { tuning } from '../sim/tuning';
import { dressFor, dressReady, stageDress } from './obstacleCatalogue';
import { budgetNow, perfEnd, perfNote, perfStart } from '../perf';
import { generateBike, generateBikeSteps, type Bike } from './bike';
import { mergeBike } from './riderMerge';
import { liveColorVersion, livePrime, primeTier, colourKey } from './colors';
import { fadeNearCamera, markHoles, markNearFade, nearFade, withBend } from './bend';
import { makeLabel } from './labels';
import { drawnTop, NUMBER_ABOVE, NUMBER_LIFT, NUMBER_SCALE, NUMBER_SIZE, TALL_TOP } from './numberPlace';
import { BUILDERS, modelFor, SLOTS, type Model, type Slot } from './obstacleModels';
import { updateGraffitiInks } from './graffiti';
import { makeGroundGlow } from './world';
import { NO_SHAPE, SPARE_RIDER_BIKES, trimSpares, BUILD_BUDGET, ACCENT, flameVertex, flameFragment, Visual, CAR_LOOK, carPose, BEACON_LIGHT, recolourRider, enemyPaintOf, paintRider, SceneryHolder, RIDER_SLICE } from './obstacleParts';
import type { Obstacles } from './obstacles';

/** metres past the bikes a lit number still counts as ahead in its lane (it is being ridden into) */
const LIT_BEHIND = 1;

/**
 * A mech's rotating warning beacons (mechs.ts `warningBeacon`; Ed, 2026-12-10: "The hazard beacon is a solid yellow
 * rotating bar instead of a light"): from each dome, a soft beam of yellow light turning about the upright, fading
 * along its length and to its edges (the glow texture, stretched, added to what is behind it, hiding nothing), seen
 * from the side as it crosses and shortening as it turns toward or away from you; and the dome's flare, a glow that
 * flashes bright as the beam sweeps toward you and dims as it turns away, which is what catches the eye far off.
 */
export function beaconLight(obs: Obstacles, v: Visual, o: Obstacle, dist: number): void {
  const marks = v.model?.beacons;
  if (!marks || !v.group.visible) return;
  const ahead = o.d - dist;
  if (ahead > BEACON_LIGHT.far || ahead < -30) return;
  v.group.updateMatrix();
  const walking = !!o.walk && ahead > footDistance(Math.max(obs.mechSpeed.value, tuning.startSpeed));
  const dim = walking ? BEACON_LIGHT.walkDim : 1;
  const len = (v.model!.top || 8) * v.group.scale.y * BEACON_LIGHT.beam * dim;
  for (const [i, b] of marks.entries()) {
    if (obs.beaconUsed + 2 > obs.beaconSprites.length) return;
    const p = obs.beaconAt.set(b[0], b[1], b[2]).applyMatrix4(v.group.matrix);
    // Its beam's heading (each beacon its own phase), and how squarely it points back up the road toward you.
    const a = obs.idleTime.value * BEACON_LIGHT.spin + (((v.oid * 0.618034 + i * 0.37) % 1) + 1) * Math.PI * 2;
    const dx = Math.sin(a);
    const dz = Math.cos(a);
    const tx = -p.x;
    const tz = -p.z + 6;
    const tn = Math.hypot(tx, tz) || 1;
    const toward = Math.max(0, (dx * tx + dz * tz) / tn);
    const flare = toward ** 6;
    const beam = obs.beaconSprites[obs.beaconUsed++];
    const glow = obs.beaconSprites[obs.beaconUsed++];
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
export function accent(obs: Obstacles, prime: number): THREE.MeshBasicMaterial {
  // One material per live colour: huge primes share a few (colourKey), so nothing grows with the number.
  const key = colourKey(prime);
  let m = obs.accents.get(key);
  if (!m) {
    m = obs.makeAccent(prime);
    obs.accents.set(key, m);
    obs.accentList.push({ level: prime, m });
  }
  return m;
}

export function makeAccent(obs: Obstacles, level: number): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color: livePrime(level).color.clone().multiplyScalar(ACCENT) });
  m.onBeforeCompile = withBend(obs.lightsShader);
  markNearFade(m);
  markHoles(m);
  return m;
}

/** The fire on a burning model (its own seed, so no two burn alike). */
export function flameMaterial(obs: Obstacles, light: THREE.Color): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: flameVertex,
    fragmentShader: flameFragment,
    uniforms: { uTime: obs.time, uSeed: { value: Math.random() * 50 }, uColor: { value: light.clone() }, uNearFade: nearFade },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

export function make(obs: Obstacles, kind: ObstacleKind): Visual {
  const group = new THREE.Group();
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: obs.glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
  );
  const pool = makeGroundGlow(obs.glowTex, 0xffffff, 8, 8, 1, 4);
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
      new THREE.SpriteMaterial({ map: obs.arrowTex, transparent: true, depthWrite: false, fog: false, color: new THREE.Color(1.5, 1.5, 0.6) }),
    );
    v.arrow.scale.setScalar(1.3);
    v.arrow.visible = false;
    v.arrow.renderOrder = 6;
    group.add(v.arrow);
    glow.visible = pool.visible = false;
  } else {
    for (const slot of SLOTS) {
      const mesh = new THREE.Mesh(undefined, slot === 'accent' ? undefined : obs.materials[slot]);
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
      v.lamps = { turn: lamp(obs.lampMaterial('turn')), brakes: [lamp(obs.lampMaterial('brake')), lamp(obs.lampMaterial('brake'))] };
    }
  }
  group.add(glow, pool, label);
  // Dissolves where it comes close to the camera, which rides behind and above the bikes (see bend.ts).
  fadeNearCamera(group);
  obs.group.add(group);
  return v;
}

export function makeSceneryHolder(obs: Obstacles): SceneryHolder {
  const group = new THREE.Group();
  const parts: Partial<Record<Slot, THREE.Mesh>> = {};
  for (const slot of ['paint', 'metal', 'glow', 'decal'] as const) {
    const mesh = new THREE.Mesh(undefined, obs.materials[slot]);
    mesh.visible = false;
    parts[slot] = mesh;
    group.add(mesh);
  }
  group.visible = false;
  fadeNearCamera(group);
  obs.scenery.add(group);
  const h: SceneryHolder = { group, parts, model: null };
  obs.holders.push(h);
  return h;
}

/** Dress a scenery holder in `model` (its paint, metal, lights and graffiti; no number, accent, glow or fire), or null to hide it. */
export function dressScenery(obs: Obstacles, h: SceneryHolder, model: Model | null): void {
  if (h.model === model) return;
  h.model = model;
  for (const slot of ['paint', 'metal', 'glow', 'decal'] as const) {
    const mesh = h.parts[slot]!;
    const geo = model?.geos[slot];
    mesh.visible = !!geo;
    mesh.geometry = geo ?? NO_SHAPE;
    if (slot !== 'decal') mesh.material = model?.moves ? obs.moving[slot] : obs.materials[slot];
  }
  if (!model) h.group.visible = false;
}

/** A running car's lamp's glow: amber for the indicators, red for the brake lights; shared by every running car. */
export function lampMaterial(obs: Obstacles, which: 'turn' | 'brake'): THREE.SpriteMaterial {
  return (obs.lampMaterials[which] ??= new THREE.SpriteMaterial({
    map: obs.glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
    color: which === 'turn' ? new THREE.Color(1, 0.5, 0.08).multiplyScalar(2.4) : new THREE.Color(1, 0.06, 0.04).multiplyScalar(2.2),
  }));
}

/**
 * A running car this frame (tuning.carTraffic): its body yawed into a lane change and rolled away from it (never
 * moved off where the rules have it), its indicator flashing on the side it is moving to while it indicates and
 * crosses, its brake lights while it slows hard or stands.
 */
export function driveCar(_obs: Obstacles, v: Visual, o: Obstacle, dt: number, t: number): void {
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
export function wear(obs: Obstacles, v: Visual, model: Model, level: number): void {
  v.glow.visible = v.pool.visible = true;
  v.bareTop = 0;
  if (v.model !== model) {
    v.model = model;
    for (const slot of SLOTS) {
      const mesh = v.parts[slot]!;
      const geo = model.geos[slot];
      mesh.visible = !!geo;
      if (geo) mesh.geometry = geo;
      if (slot === 'paint' || slot === 'metal' || slot === 'glow') mesh.material = model.moves ? obs.moving[slot] : obs.materials[slot];
    }
    if (model.flames) {
      if (!v.flame) {
        v.flame = new THREE.Mesh(model.flames, obs.flameMaterial(model.light));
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
  v.parts.accent!.material = obs.accent(level);
}

/**
 * Float the number above something `top` model units tall, centred over it: tall machines too, so it never
 * covers them (Ed, 2026-12-10, question 583; src/render/numberPlace.ts). Tall things' numbers are drawn larger.
 */
export function placeLabel(_obs: Obstacles, v: Visual, top: number): void {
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
export function stepRiderBike(obs: Obstacles, prime: number, t0: number): boolean {
  const key = obs.bikeKey(prime);
  let job = obs.riderJobs.get(key);
  if (!job) {
    job = generateBikeSteps(prime, { tier: primeTier(prime), era: obs.era, neonColor: livePrime(prime).baseColor.getHex(), hostile: true, share: true });
    obs.riderJobs.set(key, job);
    // (jobs for riders that left before their bikes were done are few: the oldest is let go)
    if (obs.riderJobs.size > 4) obs.riderJobs.delete(obs.riderJobs.keys().next().value!);
  }
  const p0 = perfStart();
  for (;;) {
    const step = job.next();
    if (step.done) {
      obs.riderJobs.delete(key);
      const spare = obs.spareBikes.get(key) ?? [];
      spare.push(step.value);
      obs.spareBikes.set(key, spare);
      perfEnd(p0, 'enemy bike ahead');
      return true;
    }
    if (budgetNow() - t0 >= RIDER_SLICE) {
      perfEnd(p0, 'enemy bike ahead');
      return false;
    }
  }
}

export function takeBike(obs: Obstacles, prime: number): Bike {
  const spare = obs.spareBikes.get(obs.bikeKey(prime));
  if (spare?.length) return spare.pop()!;
  // The same machine you would ride for this prime, blacked out.
  // Built in its prime's colour in the page's first palette, and recoloured to the live one (see repaint).
  return generateBike(prime, { tier: primeTier(prime), era: obs.era, neonColor: livePrime(prime).baseColor.getHex(), hostile: true, share: true });
}

/** Follow the live palette: the accents in their primes' colours, and the enemy riders' bikes. */
export function repaint(obs: Obstacles): void {
  const v = liveColorVersion();
  if (v === obs.painted) return;
  obs.painted = v;
  // The graffiti's inks (graffiti.ts), shared with the city's walls, barriers and piers.
  updateGraffitiInks();
  for (let i = 0; i < obs.accentList.length; i++) {
    const a = obs.accentList[i];
    a.m.color.copy(livePrime(a.level).color).multiplyScalar(ACCENT);
  }
  obs.live.forEach(obs.recolourVisual);
}

/**
 * Take a visual's model off: its parts hidden and holding no model's shape, so the model cache
 * (src/render/obstacleCatalogue.ts) can let the model go once nothing on the road wears it. A spare left
 * dressed kept its last model for good (the crash of 2026-12-09: 88 models held against a cap of 48).
 */
export function undress(_obs: Obstacles, v: Visual): void {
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

export function release(obs: Obstacles, v: Visual): void {
  v.group.visible = false;
  v.group.rotation.set(0, 0, 0);
  if (v.lamps) {
    v.lamps.turn.visible = false;
    for (const b of v.lamps.brakes) b.visible = false;
  }
  if (v.kind !== 'rider') obs.undress(v);
  if (v.bike && v.bikeHolder) {
    v.bikeHolder.remove(v.bike.group);
    const key = `${v.level}/${v.bike.spec.era}`;
    // (most recently put back last, so the oldest key is the first let go)
    const list = obs.spareBikes.get(key) ?? [];
    obs.spareBikes.delete(key);
    list.push(v.bike);
    obs.spareBikes.set(key, list);
    v.bike = null;
    // Keep the spares few: at huge numbers nearly every rider carries a prime never seen before, so a spare is
    // seldom used again, and each holds a whole bike on the graphics card (Ed's iPhone crash of 2026-12-09: 26
    // kept, with 31 of your own, about 2,000 of the 3,700 shapes).
    trimSpares(obs.spareBikes, SPARE_RIDER_BIKES, (b) => b.dispose());
  }
  v.level = 0;
  v.oid = -1;
  v.pairHere = false;
  v.small = false;
  // (its number, glow and pool were hidden if it was burnt: shown again for whatever wears it next, or that obstacle
  // would carry no number; Ed, 2026-12-14: "I see some obstacles without numbers above")
  v.label.visible = true;
  v.spanIndex = -1;
  const list = obs.spare.get(v.kind) ?? [];
  list.push(v);
  obs.spare.set(v.kind, list);
}

/** Whether this frame may build another model. */
export function canBuild(obs: Obstacles): boolean {
  return obs.unbudgeted || obs.buildSpent < BUILD_BUDGET;
}

/** Count what building took (since `t0`) against this frame's budget. */
export function built(obs: Obstacles, t0: number): void {
  obs.buildSpent += budgetNow() - t0;
}

/** Set an obstacle's number, and anything about it that depends on the number. */
export function setLevel(obs: Obstacles, v: Visual, o: Obstacle): void {
  const level = o.level;
  if (v.level === level && ((!obs.models && !obs.variety) || v.oid === o.id)) return;
  if (v.kind === 'rider' ? v.bikeHolder && !obs.spareBikes.get(obs.bikeKey(level))?.length : !obs.models && (obs.variety || !(v.kind in BUILDERS))) {
    const wall = o.wall === undefined ? undefined : obs.walls.find((w) => w.id === o.wall);
    const ready = v.kind === 'rider' ? false : dressReady(o, v.pairHere, wall, obs.peer);
    if (!ready) {
      if (!obs.canBuild()) {
        // Over this frame's budget: next frame, and only its number until then.
        perfNote('obstacle model waits a frame');
        if (v.kind !== 'rider' && (v.model || v.oid !== -2)) {
          obs.unclothe(v, level, OBSTACLE_SHAPE[v.kind].height);
          v.oid = -2;
        }
        return;
      }
      const t0 = budgetNow();
      // An enemy rider's bike a few milliseconds a frame (bike.ts, buildBikeSteps): built whole it was 10 to 20 ms of
      // the frame the rider joined the road, far off, where it shows only its number until its bike is ready (issue
      // #494). (In the rehearsal behind the loading screen, at once.)
      if (v.kind === 'rider' && !obs.unbudgeted && !obs.stepRiderBike(level, t0)) {
        obs.built(t0);
        return;
      }
      // A variant's model in two frames, its parts and then their merging (obstacleCatalogue.ts, stageDress): it wears
      // only its number meanwhile, far off in the haze where it joined the road. (A rider's bike, and everything in the
      // rehearsal behind the loading screen, at once.)
      if (v.kind !== 'rider' && !obs.unbudgeted && !stageDress(o, v.pairHere, wall, obs.peer)) {
        obs.built(t0);
        if (v.model || v.oid !== -2) {
          obs.unclothe(v, level, OBSTACLE_SHAPE[v.kind].height);
          v.oid = -2;
        }
        return;
      }
      obs.dress(v, o, level);
      obs.built(t0);
      return;
    }
  }
  obs.dress(v, o, level);
}

export function dress(obs: Obstacles, v: Visual, o: Obstacle, level: number): void {
  v.level = level;
  v.oid = o.id;
  v.danger = null;
  v.lit = undefined;
  if (v.kind === 'rider') {
    if (!v.bikeHolder) return;
    v.bike = obs.takeBike(level);
    // Enemy riders wear their number as well as showing it overhead.
    v.bike.setJacket(String(level), livePrime(level).baseColor);
    recolourRider(v.bike, level);
    v.paint = enemyPaintOf(o.id);
    paintRider(v.bike, v.paint);
    v.bikeHolder.add(v.bike.group);
    // (the rider in a few draws: riderMerge.ts, on unless ?ridermerge=0)
    mergeBike(v.bike);
    obs.placeLabel(v, v.bike.height);
  } else if (obs.models) {
    const model = obs.models(o);
    if (obs.bare(o)) obs.unclothe(v, level, drawnTop(model));
    else obs.wear(v, model, level);
  } else if (obs.variety || !(v.kind in BUILDERS)) {
    const wall = o.wall === undefined ? undefined : obs.walls.find((w) => w.id === o.wall);
    const dress = dressFor(o, v.pairHere, wall, obs.peer);
    v.small = dress.block;
    // Its place across a piece drawn whole (two-lane pieces of three-digit numbers, and three-lane titans).
    const whole = v.pairHere && (o.trio || o.pair !== undefined);
    v.spanIndex = !whole ? -1 : o.trio ? o.trio.indexOf(o.id) : o.pairLane! > o.lane ? 0 : 1;
    v.spanLong = whole && o.level >= 100;
    // Two-lane pieces of shorter numbers keep their numbers as they were.
    if (!o.trio && !v.spanLong) v.spanIndex = -1;
    if (dress.bare) obs.unclothe(v, level, drawnTop(dress.model));
    else obs.wear(v, dress.model, level);
  } else obs.wear(v, modelFor(v.kind as LadderKind, level), level);
}

/** No model, only the number (over the second column of a two-lane obstacle). */
export function unclothe(obs: Obstacles, v: Visual, level: number, top: number): void {
  obs.undress(v);
  v.bareTop = top;
  v.glow.visible = false;
  v.pool.visible = false;
  v.parts.accent!.material = obs.accent(level);
}

/**
 * Hand over an enemy rider's bike, for a wipeout. Returns the model and
 * where it is, or null if that obstacle is not a rider on screen.
 */
export function surrenderRider(obs: Obstacles, id: number): { bike: Bike; x: number; y: number } | null {
  const v = obs.live.get(id);
  if (!v || !v.bike || !v.bikeHolder) return null;
  const bike = v.bike;
  v.bikeHolder.remove(bike.group);
  v.bike = null;
  return { bike, x: v.group.position.x, y: v.group.position.y };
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
export function footWarning(obs: Obstacles, v: Visual, o: Obstacle, dist: number, t: number): void {
  const f = o.foot;
  let k = 0;
  if (f && f.lane === o.lane && !f.done) {
    const speed = Math.max(obs.mechSpeed.value, tuning.startSpeed);
    const lead = speed * 1.0;
    const u = (footDistance(speed) + lead - (o.d - dist)) / lead;
    if (u > 0) k = Math.min(1, u) * (0.65 + 0.35 * Math.sin(t * 16)) * (f.kind === 'stomp' ? 1 : 0.45);
  }
  const mat = v.pool.material as THREE.MeshBasicMaterial;
  if (k > 0) {
    v.footGlow ??= { visible: v.pool.visible, color: mat.color.clone() };
    v.pool.visible = true;
    mat.color.copy(obs.hz.uHazardColor.value).multiplyScalar(0.9 * k);
    v.pool.scale.set(0.75 / v.stretch.x, 1, 1.8);
  } else if (v.footGlow) {
    v.pool.visible = v.footGlow.visible;
    mat.color.copy(v.footGlow.color);
    v.footGlow = undefined;
  }
}

/**
 * Lit numbers fade along a lane (Ed, 2026-12-10: "When there are multiple obstacles in a lane and their numbers are lit,
 * their brightness fades to unlit over five obstacles"): rank the lit numbers still ahead of the bikes lane by lane,
 * nearest first. Every cone of a column carries its number, so each takes its place.
 */
export function rankLit(obs: Obstacles, obstacles: readonly Obstacle[], dist: number, danger: (o: Obstacle) => boolean): void {
  obs.threats.clear();
  obs.litRank.clear();
  obs.laneCount.clear();
  const ahead = obs.litAhead;
  ahead.length = 0;
  for (const o of obstacles) {
    if (!danger(o)) continue;
    obs.threats.add(o.id);
    // (one ridden past is out of the count, keeping its full strength as it goes)
    if (o.d >= dist - LIT_BEHIND) ahead.push(o);
  }
  ahead.sort((a, b) => a.d - b.d);
  for (const o of ahead) {
    const lane = Math.round(o.lane);
    const n = obs.laneCount.get(lane) ?? 0;
    obs.laneCount.set(lane, n + 1);
    obs.litRank.set(o.id, n);
  }
}
