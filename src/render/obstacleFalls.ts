/**
 * What happens to obstacles once struck or fought over (src/render/obstacles.ts): machines fighting and posed for it
 * (fight, roadFighters, posed, unpose, standing), mechs stepping (stepMechs), machines felled and falling, in the road
 * and as scenery (stepFalls, sceneFalls, pose, fallPoint, shooter, standStill), and obstacles burnt through and left
 * smouldering (burn, settle, updateBurnt, paintHoles, unburn, clearBurnt), with the lanes a struck obstacle blocks
 * (strikeLanes). Obstacles keeps the state; these functions take it as `obs`.
 */
import * as THREE from 'three';
import { trioParts, type Obstacle } from '../sim/sim';
import { tuning } from '../sim/tuning';
import { HOLES_MAX, holedClone, makeHoleUniforms, rimColour } from './burnHoles';
import { SLOTS, type Model } from './obstacleModels';
import { gaitBeat, gaitSteps } from './motion';
import { targetFight, type Fighter } from './duels';
import { Visual, BurnCut, Burnt, BURNT_MOST, FALL, SCENE_FALL, FALL_ROCKET, FALL_FIRE, FALL_SMOKE, FALL_CHUNK, FALL_DUST, BURNT_BEHIND, BURNT_LONGEST, RIM_PAINTED, NO_PARTNERS, STRUCK, STRUCK_HIGH, struckLanes } from './obstacleParts';
import type { Obstacles } from './obstacles';

/** The kinds of big machine crossfire may shoot at (duels.ts `Fighter.target`), and the tallest a target's hit is kept apart by. */
const MACHINE_KINDS = new Set(['industry', 'war', 'titan', 'colossus']);
const TARGET_TOPS = 64;

/** The live mechs and tanks on the road this frame (duels.ts: roadside.ts gives some an opponent beside the road). */
/** Where an obstacle's model stands now (world), if it is drawn: for a roadside opponent of one that cannot fight (roadside.ts). */
export function standing(obs: Obstacles, id: number): { x: number; y: number; z: number; sx: number } | null {
  const v = obs.live.get(id);
  if (!v || !v.group.visible) return null;
  return { x: v.group.position.x, y: v.group.position.y, z: v.group.position.z, sx: v.group.scale.x };
}

export function roadFighters(obs: Obstacles, out: Fighter[] = []): Fighter[] {
  out.length = 0;
  for (const [id, v] of obs.live) {
    const fight = v.model?.fight;
    if (!fight || !v.group.visible || !(v.group.position.z < 30)) continue;
    const { x, y, z } = v.group.position;
    const sc = v.group.scale;
    out.push({ id, x, y, z, sx: sc.x, sy: sc.y, sz: sc.z, fight, partner: v.duel });
  }
  return out;
}

export function fight(obs: Obstacles, partners: ReadonlyMap<number, number> = NO_PARTNERS): void {
  obs.unpose();
  const fighters = obs.roadFighters(obs.fighters);
  if (obs.duels.share <= 0 && obs.duels.cross <= 0) fighters.length = 0;
  else {
    for (const f of fighters) {
      const p = partners.get(f.id);
      if (p !== undefined) f.partner = p;
    }
    for (const h of obs.holders) {
      const fight = h.model?.fight;
      if (h.fid === undefined || !fight || !h.group.visible) continue;
      const { x, y, z } = h.group.position;
      fighters.push({ id: h.fid, x, y, z, sx: h.group.scale.x, sy: h.group.scale.y, sz: h.group.scale.z, fight, turn: h.group.rotation.y, beside: true, partner: h.partner });
    }
    // Crossfire's targets (duels.ts): the big machines on the road that cannot fight, shot at and never firing.
    if (obs.duels.cross > 0) for (const [id, v] of obs.live) {
      const m = v.model;
      if (!m || m.fight || !v.group.visible || !(v.group.position.z < 30) || !MACHINE_KINDS.has(v.kind)) continue;
      const { x, y, z } = v.group.position;
      const sc = v.group.scale;
      fighters.push({ id, x, y, z, sx: sc.x, sy: sc.y, sz: sc.z, fight: (obs.targetFights[Math.min(TARGET_TOPS - 1, Math.round(m.top))] ??= targetFight(Math.min(m.top * 0.6, m.top - 0.5))), target: true });
    }
  }
  obs.duels.update(fighters, obs.time.value, obs.lastDt, obs.lastFightDist);
  obs.posed(fighters);
  obs.sceneFalls(obs.lastDt, obs.lastFightDist);
}

/**
 * Scenery mechs felled now and then: drawing only, nothing to steer round. A live mech beside the road or out by a
 * river, chosen by its key, first seen beyond `SCENE_FALL.at` metres, is shot from off to the side when it comes
 * within it (the fight's flashes, as `stepFalls`), staggers and topples away from the road, its whole holder turned
 * about its feet (after the fights rock it, `posed`; the roadside places it afresh each frame), and lies there smoking.
 */
export function sceneFalls(obs: Obstacles, dt: number, dist: number): void {
  const now = obs.time.value;
  for (const h of obs.holders) {
    const key = h.key;
    if (!key || !h.group.visible || h.model?.fight?.kind !== 'mech') continue;
    const ahead = -h.group.position.z;
    let s = obs.sceneFallen.get(key);
    if (!s) {
      let hash = 2166136261;
      for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619) >>> 0;
      const chosen = (hash % 1000) / 1000 < SCENE_FALL.share * obs.sceneFall && ahead > SCENE_FALL.at;
      // (away from the road, a little along it either way)
      const out = h.group.position.x >= 0 ? 1 : -1;
      s = { t: chosen ? -1 : NaN, yaw: Math.atan2(out, (((hash >>> 10) % 100) / 100 - 0.5) * 1.2), landed: false, seen: now };
      obs.sceneFallen.set(key, s);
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
    obs.sceneAxis.set(Math.cos(s.yaw), 0, -Math.sin(s.yaw));
    obs.sceneQ.setFromAxisAngle(obs.sceneAxis, (q * Math.PI) / 2);
    g.quaternion.premultiply(obs.sceneQ);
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
        obs.duels.flash?.(from.x + (c.x - from.x) * f, from.y + (c.y - from.y) * f, dist - (from.z + (c.z - from.z) * f), FALL_ROCKET, 1.6, 0.25, { core: 1.4 });
      }
      if (t >= FALL.flight) {
        obs.duels.blast(c.x, c.y, dist - c.z, Math.max(4, c.y), g.position.x);
      }
    }
    if (!s.landed && q >= 1) {
      s.landed = true;
      const m = chestAt(top * 0.45);
      obs.duels.flash?.(m.x, 1, dist - m.z, FALL_DUST, top * 1.1, 1.8, { core: 0, tall: 0.5 });
      obs.duels.ring?.(m.x, dist - m.z, FALL_DUST, top * 0.8, 1.0);
      obs.duels.shards?.(m.x, 1, dist - m.z, FALL_CHUNK, 14, 0.35, false, 10);
    }
    // (smoke rising from it as it lies, now and then)
    if (s.landed && Math.floor(t * 3) !== Math.floor((t - dt) * 3)) {
      const m = chestAt(top * 0.6);
      obs.duels.flash?.(m.x, top * 0.25 + 2, dist - m.z, FALL_SMOKE, top * 0.5, 2.2, { core: 0, tall: 1.6 });
      obs.duels.flash?.(m.x, top * 0.12, dist - m.z, FALL_FIRE, top * 0.18, 0.5, { core: 0.3 });
    }
  }
  // (forget what has been out of view a while)
  for (const [key, s] of obs.sceneFallen) if (now - s.seen > 4) obs.sceneFallen.delete(key);
}

/**
 * The fighters rocked and slid by their guns and the hits they take (duels.ts `Duels.pose`, look.fights): their
 * groups tipped about where they stand and slid, drawing only; put back before the next frame's (`unpose`), unless
 * whatever places them has placed them since.
 */
export function posed(obs: Obstacles, fighters: readonly Fighter[]): void {
  if (obs.duels.strength <= 0) return;
  for (const f of fighters) {
    const p = obs.duels.pose(f.id, obs.poseOut);
    if (!p) continue;
    const group = f.beside ? obs.holders.find((h) => h.fid === f.id)?.group : obs.live.get(f.id)?.group;
    if (!group) continue;
    const r = (obs.poses[obs.posedN++] ??= { group, base: new THREE.Vector3(), baseQ: new THREE.Quaternion(), at: new THREE.Vector3(), atQ: new THREE.Quaternion() });
    r.group = group;
    r.base.copy(group.position);
    r.baseQ.copy(group.quaternion);
    // tipped toward (x, z) about the upright's cross with it: its top leans the way it was shoved
    obs.poseAxis.set(p.z, 0, -p.x);
    obs.poseQ.setFromAxisAngle(obs.poseAxis, p.tilt);
    group.quaternion.premultiply(obs.poseQ);
    group.position.x += p.x * p.slide;
    group.position.z += p.z * p.slide;
    r.at.copy(group.position);
    r.atQ.copy(group.quaternion);
  }
}

/** Put back last frame's rocked and slid fighters (`posed`), each only where nothing has moved it since. */
export function unpose(obs: Obstacles): void {
  for (let i = 0; i < obs.posedN; i++) {
    const r = obs.poses[i];
    if (r.group.quaternion.equals(r.atQ)) r.group.quaternion.copy(r.baseQ);
    if (r.group.position.equals(r.at)) r.group.position.copy(r.base);
  }
  obs.posedN = 0;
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
export function strikeLanes(obs: Obstacles, before: Map<number, Obstacle>, place: (o: Obstacle) => { x: number }): void {
  for (const o of struckLanes(before, obs.present, obs.burntAway, (id) => !!obs.live.get(id)?.pairHere)) {
    // The part over the struck lane breaks away (its debris and sound are the smash's or the hit's own: view.ts).
    obs.burn(o, [{ x: place(o).x, y: 0, rx: tuning.laneWidth * 0.5, ry: 0, color: STRUCK, lane: true }], false);
  }
}

export function burn(obs: Obstacles, o: Obstacle, cuts: readonly BurnCut[], quench = true): boolean {
  const v0 = obs.live.get(o.id);
  if (!v0 || v0.kind === 'rider') return false;
  const ids = v0.pairHere ? (o.trio ? trioParts(o) : o.pair !== undefined ? [o.id, o.pair] : [o.id]) : [o.id];
  let drawerId = -1;
  for (const id of ids) {
    const v = obs.live.get(id);
    if (v?.model && v.group.visible) drawerId = id;
  }
  if (drawerId < 0) return false;
  const v = obs.live.get(drawerId)!;
  let keep = obs.pieces.get(v);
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
    const bare = obs.live.get(o.id);
    if (bare) {
      obs.live.delete(o.id);
      obs.release(bare);
    }
  }
  // Each rider's hole in the model's own units: across from its middle and up from its foot.
  const sx = Math.abs(v.group.scale.x) || 1;
  const sy = Math.abs(v.group.scale.y) || 1;
  const reach = obs.halfWidthOf(v) * sx;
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
  obs.paintHoles(keep);
  obs.burntAway.add(o.id);
  // Still standing in another lane: kept whole until it is burnt through there too or goes by.
  if (ids.some((id) => !obs.burntAway.has(id) && obs.live.has(id))) obs.pieces.set(v, keep);
  else obs.settle(keep);
  return true;
}

/** A burnt model with no lane left on the road: kept where it stood until it is behind the camera. */
export function settle(obs: Obstacles, b: Burnt): void {
  obs.pieces.delete(b.v);
  for (const id of b.ids) obs.burntAway.delete(id);
  if (obs.live.get(b.id) === b.v) obs.live.delete(b.id);
  b.v.label.visible = b.v.glow.visible = b.v.pool.visible = false;
  obs.burnt.push(b);
  // Only a few at once (they go behind the camera in a second or so at speed): the oldest let go first.
  while (obs.burnt.length > BURNT_MOST) obs.unburn(obs.burnt.shift()!);
}

/**
 * The footfalls of the mechs in their gait since last frame (motion.ts `gaitSteps`, the shader's own beat: counted
 * from the bikes at the eased speed), into `footfalls`. `camera` is where the camera stands (world), for how near.
 */
export function stepMechs(obs: Obstacles, dist: number): void {
  obs.footfalls.length = 0;
  const speed = obs.mechSpeed.value;
  for (const [id, v] of obs.live) {
    const g = v.model?.gait;
    const o = obs.onRoad.get(id);
    if (!g || !o || !v.group.visible) {
      v.gaitTau = NaN;
      continue;
    }
    const sy = Math.abs(v.group.scale.y) || 1;
    const hip = g.hip * sy;
    const beat = gaitBeat(speed, hip);
    const along = obs.gaitZ.value - v.group.position.z;
    const tau = (along - beat.fd) / beat.v;
    const before = v.gaitTau;
    v.gaitTau = tau;
    if (!Number.isFinite(before) || before - tau > 1) continue;
    for (const step of gaitSteps(before, tau, beat.T, beat.W, (g.bits & 2) !== 0)) {
      // (the moving foot, or a walker's first leg, on its side: bit 1 its +x side)
      const right = step.lead === ((g.bits & 1) !== 0);
      const x = v.group.position.x + (right ? 1 : -1) * 1.5 * (v.model?.lanes ?? 1) * 0.5;
      const z = v.group.position.z;
      const c = obs.camera;
      const distance = Math.hypot(x - c.x, z - c.z);
      obs.footfalls.push({ obstacle: o, size: hip, x, d: dist - z, distance, stomp: step.last });
    }
  }
}

/**
 * The felled mechs falling (Ed, 2026-12-15, question 659: "replace these with mechs that get hit and fall down in the
 * distance"): drawing only, the rules' obstacle is the fallen one throughout. One first seen beyond its fall distance
 * (`FALL.at`, scaled to the speed so the fall reads) stands, a live mech, until it is that far ahead; a shell or rocket
 * comes in from the nearest live fighter on the road or from off to the side, it staggers and topples, and it lies
 * burning in exactly the pose and footprint the wreck has (its model as built, `Model.fall`), well before you reach it.
 * One first seen nearer is simply down.
 */
export function stepFalls(obs: Obstacles, dist: number, dt: number): void {
  const speed = obs.mechSpeed.value;
  for (const [id, v] of obs.live) {
    const F = v.model?.fall;
    const o = obs.onRoad.get(id);
    if (!F || !o) {
      if (v.fallT !== undefined) obs.standStill(v);
      continue;
    }
    const ahead = o.d - dist;
    // (its own distance, 200 to 400 m by its id and the speed: about three and a half seconds before it)
    const jitter = ((id * 2654435761) >>> 0) / 4294967296;
    const at = Math.min(FALL.far, Math.max(FALL.near, speed * FALL.lead)) * (0.92 + 0.16 * jitter);
    if (v.fallT === undefined || Number.isNaN(v.fallT)) {
      const share = (((id * 40503) ^ 0x9e37) >>> 0) % 1000 / 1000;
      v.fallT = obs.mechFall > 0 && share < obs.mechFall && ahead > at ? -1 : Infinity;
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
    obs.pose(v, F, q);
    v.fallQ = q;
    if (t < 0 || t === Infinity) continue;
    const sc = v.group.scale;
    // The shot: from its shooter to its chest, a streak of flashes along the way; the hit as it lands.
    const chest = obs.fallPoint(v, F, F.height * 0.72);
    if (t - dt < FALL.flight) {
      const from = obs.shooter(v, chest);
      const a = Math.min(1, Math.max(0, (t - dt) / FALL.flight));
      const b = Math.min(1, t / FALL.flight);
      for (let k = 0; k < 4; k++) {
        const f = a + ((b - a) * (k + 1)) / 4;
        obs.duels.flash?.(from.x + (chest.x - from.x) * f, from.y + (chest.y - from.y) * f, dist - (from.z + (chest.z - from.z) * f), FALL_ROCKET, 1.4, 0.25, { core: 1.4 });
      }
      if (t >= FALL.flight) {
        // (the fights' own explosion made big: fireball, shockwave, chunks, embers, smoke column; duels.ts `blast`)
        obs.duels.blast(chest.x, chest.y, dist - chest.z, Math.max(6, chest.y * 1.5), v.group.position.x);
        obs.duels.onSound?.('thud', 1);
      }
    }
    // Its landing: a thud (the camera's jolt and a footfall's sound, by how far), dust along its length, its fire lit.
    const landAt = FALL.flight + FALL.stagger + FALL.topple;
    if (!v.fallLanded && t >= landAt) {
      v.fallLanded = true;
      const head = obs.fallPoint(v, F, F.height * 0.6);
      const mid = obs.fallPoint(v, F, F.height * 0.3);
      for (const p of [mid, head]) {
        obs.duels.flash?.(p.x, 1, dist - p.z, FALL_DUST, 14 * sc.y, 1.6, { core: 0, tall: 0.5 });
        obs.duels.ring?.(p.x, dist - p.z, FALL_DUST, 10 * sc.y, 0.9);
      }
      obs.duels.shards?.(head.x, 1, dist - head.z, FALL_CHUNK, 18, 0.35, false, 10);
      const c = obs.camera;
      obs.footfalls.push({ obstacle: o, size: F.height * sc.y * 0.6, x: mid.x, d: dist - mid.z, distance: Math.hypot(mid.x - c.x, mid.z - c.z), stomp: false });
    }
  }
}

/** A point of a falling mech, `up` model units above its feet along its body as it is now (world). */
export function fallPoint(obs: Obstacles, v: Visual, F: NonNullable<Model['fall']>, up: number): THREE.Vector3 {
  const p = obs.fallV.set(F.pivot[0], F.pivot[1] + up, F.pivot[2]);
  // (its body turned as far as it has fallen: as its parts are, `pose`)
  const mesh = v.parts.paint!;
  p.applyQuaternion(mesh.quaternion).add(mesh.position);
  v.group.updateMatrix();
  return p.applyMatrix4(v.group.matrix);
}

/** Where the shot that fells it comes from (world): the nearest live fighter on the road, or off to one side, high. */
export function shooter(obs: Obstacles, v: Visual, to: THREE.Vector3): THREE.Vector3 {
  let best: Visual | null = null;
  let near = FALL.shooterReach;
  for (const w of obs.live.values()) {
    if (w === v || !w.model?.fight || !w.group.visible || w.model.fall) continue;
    const d = Math.hypot(w.group.position.x - to.x, w.group.position.z - to.z);
    if (d < near && d > 12) {
      near = d;
      best = w;
    }
  }
  if (best) {
    const g = best.group;
    return obs.fallP.set(g.position.x, g.position.y + (best.model!.top * 0.7) * g.scale.y, g.position.z);
  }
  const side = to.x >= 0 ? 1 : -1;
  return obs.fallP.set(to.x + side * 70, to.y + 22, to.z - 90);
}

/** Stand a felled mech `q` of the way through its fall (0 standing, 1 lying as built): its parts turned about its feet. */
export function pose(obs: Obstacles, v: Visual, F: NonNullable<Model['fall']>, q: number): void {
  obs.fallAxis.set(F.axis[0], F.axis[1], F.axis[2]);
  obs.fallQ.setFromAxisAngle(obs.fallAxis, F.angle * (q - 1));
  // (turned about its feet: p' = R (p - pivot) + pivot)
  const off = obs.fallOff.set(F.pivot[0], F.pivot[1], F.pivot[2]).applyQuaternion(obs.fallQ).negate();
  off.x += F.pivot[0];
  // (standing, its feet on the road: the wreck's feet are raised by its body lying under them, as far as the pivot is)
  off.y += F.pivot[1] - F.pivot[1] * Math.max(0, 1 - q);
  off.z += F.pivot[2];
  const down = q >= 1;
  for (const slot of SLOTS) {
    const m = v.parts[slot];
    if (!m) continue;
    m.quaternion.copy(obs.fallQ);
    m.position.copy(off);
  }
  // Its fire and its ember lamps only once it is down (a live mech standing is not burning).
  if (v.flame) {
    v.flame.visible = down && !!v.model?.flames;
    v.flame.quaternion.copy(obs.fallQ);
    v.flame.position.copy(off);
  }
  if (v.parts.glow) v.parts.glow.visible = down && !!v.model?.geos.glow;
}

/** Put a visual's parts back as built (it no longer wears a felled mech). */
export function standStill(_obs: Obstacles, v: Visual): void {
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

/** half the model's width, in its own units (from its parts' shapes, measured once each) */
export function halfWidthOf(_obs: Obstacles, v: Visual): number {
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
export function paintHoles(_obs: Obstacles, b: Burnt): void {
  for (let i = 0; i < b.cuts.length; i++) {
    if (b.cuts[i].smash) b.holes.uHoleCol.value[i].setRGB(0, 0, 0);
    else rimColour(b.age - b.cuts[i].born, b.cuts[i].color, b.holes.uHoleCol.value[i]);
  }
}

/** a burnt model let go: its own materials back, the copies thrown away, and it goes back to the spares */
export function unburn(obs: Obstacles, b: Burnt): void {
  for (const w of b.worn) {
    w.mesh.material = w.own;
    w.copy.dispose();
  }
  b.worn.length = 0;
  obs.release(b.v);
}

/** The burnt models: where they stand as the road goes by, their rims cooling; gone once behind the camera. */
export function updateBurnt(obs: Obstacles, dist: number, dt: number): void {
  // (a new run, or a jump back along the road: none of them stands on this road)
  if (dist < obs.burntDist - 50) obs.clearBurnt();
  obs.burntDist = dist;
  // Pieces burnt in some lanes: their rims cooling; drawn where they stand if their drawing lane is gone; settled once
  // no lane of them is on the road.
  for (const b of obs.pieces.values()) {
    b.age += dt;
    if (!b.ids.some((id) => !obs.burntAway.has(id) && obs.present.has(id))) {
      b.counted = true;
      obs.settle(b);
      continue;
    }
    if (!obs.present.has(b.id)) b.v.group.position.z = -(b.d - dist);
    // (a piece with no hole cut yet has no rim to paint: "reading 'born'" of none stopped the game)
    if (b.cuts.length && b.age - b.cuts[b.cuts.length - 1].born < RIM_PAINTED) obs.paintHoles(b);
  }
  for (let i = obs.burnt.length - 1; i >= 0; i--) {
    const b = obs.burnt[i];
    // (settled this frame from a piece: its age already counted)
    if (!b.counted) b.age += dt;
    b.counted = false;
    const z = -(b.d - dist);
    b.v.group.position.z = z;
    if (z > BURNT_BEHIND || b.age > BURNT_LONGEST) {
      obs.unburn(b);
      obs.burnt.splice(i, 1);
      continue;
    }
    if (b.cuts.length && b.age - b.cuts[b.cuts.length - 1].born < RIM_PAINTED) obs.paintHoles(b);
  }
}

/** Let every burnt model go (a new run, the scene harness's jumps). */
export function clearBurnt(obs: Obstacles): void {
  for (const b of obs.pieces.values()) {
    if (obs.live.get(b.id) === b.v) obs.live.delete(b.id);
    obs.unburn(b);
  }
  obs.pieces.clear();
  obs.burntAway.clear();
  for (const b of obs.burnt) obs.unburn(b);
  obs.burnt.length = 0;
}
