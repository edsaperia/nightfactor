/**
 * How the View answers the rules' events (handle): hits, smashes, burns through, wipeouts and wrecks, forks and
 * drops, and the jolts, flashes and sparks of fights, footfalls and poles. The View keeps the state; these functions
 * take it as `v`.
 */
import * as THREE from 'three';
import { type Obstacle, type SimEvent, type SimState } from '../sim/sim';
import { BIG, WEAPONS, type FightEvent } from './duels';
import { live, livePrime, primeColor } from './colors';
import { obstacleDebris } from './obstacles';
import { columnShift } from './coneColumns';
import { rampColor } from './ramps';
import { chooseTrick, isLoneJump } from './jumpMotion';
import { ringScale, rowMid, sidesOf } from './rings';
import { BURN_FROM, burnsThrough } from './burnHoles';
import { look } from './look';
import { SHOVE_TIGHT, FOOT_JOLT_REACH, FIGHT_JOLT, FIGHT_JOLT_REACH, FOOT_DUST, WRECKAGE, jumpReview, type Slot, type Rider, SPARK, MARKET_DEBRIS, MARKET_BULB, BURN_SPARK, WHITE_HOT, BURN_DRIP, WHITE_LIGHT } from './viewParts';
import type { View } from './view';

export function handle(v: View, events: readonly SimEvent[], state: SimState): void {
  v.director.handle(events, state);
  for (const e of events) {
    if (e.type === 'edgeBump' || e.type === 'blocked') v.shake = Math.max(v.shake, 0.14);
    else if (e.type === 'squeeze') {
      v.shake = Math.max(v.shake, 0.35);
      // The road is closing on the lane the bikes are in: no lingering in it.
      v.shoved = SHOVE_TIGHT;
    }
    else if (e.type === 'forcedOff' && e.fork) {
      // Left on the branch not taken: no wreck, it rides on up that branch (placeDeparting).
      const branch = [...state.aux].reverse().find((a) => a.kind === 'split');
      if (branch) v.forkLost.set(e.prime, branch);
      else v.lostPrimes.add(e.prime);
    }
    else if (e.type === 'forcedOff') {
      v.shake = Math.max(v.shake, 0.6);
      v.lostPrimes.add(e.prime);
      const slot = v.slots.find((sl) => sl.number === e.prime);
      if (slot) v.bursts.spawn(slot.x, 1.0, state.dist, slot.color, 6, 0.35);
    }
    else if (e.type === 'nearMiss') {
      v.fovKick = Math.max(v.fovKick, 1.2);
      v.pull = { id: e.obstacle.id, t: 0, depth: v.focus };
    }
    else if (e.type === 'transform') v.fovKick = Math.max(v.fovKick, 2.5);
    else if (e.type === 'stomp' || e.type === 'lift') {
      // A mech's foot ahead (tuning.mechStomp, mechLift): stomped down, dust and grit thrown up and a jolt of the
      // camera the nearer it is; lifted off, a puff of dust.
      const x = v.laneToX(e.obstacle.lane);
      const big = e.obstacle.size;
      const dust = new THREE.Color(0x9a8f80);
      if (e.type === 'stomp') {
        // (the camera's jolt is the footfall's own: `footfalls`)
        v.bursts.spawn(x, 0.4, e.obstacle.d, dust, 10 * big, 0.6, { tall: 1.2 });
        v.bursts.debris(x, 0.3, e.obstacle.d, dust, Math.round(30 * big), 14, 0.14 * big, false);
        v.bursts.spawn(x, 0.2, e.obstacle.d, live.hazard.color.clone(), 4 * big, 0.25);
      } else v.bursts.spawn(x, 0.3, e.obstacle.d, dust, 5 * big, 0.5);
    }
    else if (e.type === 'smash' && e.obstacle.cone?.of === 'market') {
      // A market stall ploughed through (Ed, 2026-12-10, question 597: markets "aren't solid"): a light shake and no jolt
      // of the view; produce, crates and awning cloth thrown ahead with the bikes, and a little of the stall's bulbs' light.
      v.shake = Math.max(v.shake, 0.12);
      const x = v.laneToX(e.obstacle.lane);
      const d = e.obstacle.d;
      for (const [colour, count, size] of MARKET_DEBRIS) v.bursts.debris(x, 0.9, d, colour, count, state.speed * 1.05, size, false);
      const cloth = obstacleDebris(e.obstacle);
      if (cloth) v.bursts.debris(x, 1.8, d, cloth, 6, state.speed * 0.9, 0.16, false);
      v.bursts.spawn(x, 1.6, d, MARKET_BULB, 3, 0.2, { follow: true });
    } else if (e.type === 'smash' && e.obstacle.cone) {
      // A column's piece (tuning.coneEvery): cones eight or so a second, a jam's cars or a platoon's tanks four or five: a
      // small flash in the bike's colour and chunks of it flung ahead (more and bigger for a vehicle), no white flash or
      // pillar of fire (a strobe at that rate), the camera barely shaken.
      const vehicle = e.obstacle.cone.of !== 'cones';
      v.shake = Math.max(v.shake, vehicle ? 0.35 : 0.22);
      v.fovKick = Math.max(v.fovKick, vehicle ? 3.5 : 2.5);
      const x = v.laneToX(e.obstacle.lane) + columnShift(e.obstacle);
      v.bursts.spawn(x, 0.8, e.obstacle.d, primeColor(e.prime), vehicle ? 6.5 : 4.5, 0.25, { follow: true });
      v.bursts.debris(x, 0.6, e.obstacle.d, WRECKAGE, vehicle ? 16 : 8, state.speed * 1.1, vehicle ? 0.16 : 0.1);
      const chunks = obstacleDebris(e.obstacle);
      if (chunks) v.bursts.debris(x, 0.7, e.obstacle.d, chunks, vehicle ? 18 : 12, state.speed * 1.05, vehicle ? 0.22 : 0.2, false);
    } else if (e.type === 'smash' && burnsThrough(e.obstacle, state.score)) {
      v.burnThrough(e.obstacle, state);
    } else if (e.type === 'smash') {
      const big = e.obstacle.size;
      v.shake = Math.max(v.shake, 0.5 + 0.22 * big);
      v.fovKick = Math.max(v.fovKick, 4 + 2 * big);
      const x = v.laneToX(e.obstacle.lane);
      const c = WRECKAGE;
      const mine = primeColor(e.prime);
      // A flash, a pillar of fire, and wreckage thrown forward with the bikes (no shock rings on the road: Ed, 2026-12-08).
      v.bursts.spawn(x, 1.2, e.obstacle.d, c, 11 * big, 0.4);
      v.bursts.spawn(x, 1.0, e.obstacle.d, mine, 7 * big, 0.3, { follow: true });
      v.bursts.spawn(x, 2.0, e.obstacle.d, c, 5 * big, 0.55, { tall: 2.4 });
      v.bursts.debris(x, 0.8, e.obstacle.d, c, Math.round(26 * big), state.speed * 1.15, 0.16 * big);
      v.bursts.debris(x, 1.4, e.obstacle.d, mine, Math.round(8 * big), state.speed * 0.8, 0.09 * big);
      // And chunks of whatever it was: painted panels, metal, glass.
      const chunks = obstacleDebris(e.obstacle);
      if (chunks) v.bursts.debris(x, 1.0, e.obstacle.d, chunks, Math.round(14 * big), state.speed * 1.0, 0.22 * big, false);
      // An enemy rider you ram goes down and slides.
      v.wipeOutRider(e.obstacle, state.speed * 0.8, state);
    } else if (e.type === 'wallCleared') {
      // The whole wall comes down: every part left standing breaks up, wreckage and torn hazard
      // panels thrown forward (no shock ring across the road: Ed, 2026-12-08, "expanding circles under a smash, please remove"). (The bikes' own smashes have
      // already flashed: no more flashes, so the bikes stay in sight.)
      // (burnt through, on a phase bike or later: a lighter jolt and no jump of the view, Ed's "no motion stop")
      const burnt = state.score >= BURN_FROM;
      v.shake = Math.max(v.shake, burnt ? 0.3 : 1.1);
      if (!burnt) v.fovKick = Math.max(v.fovKick, 9);
      const hazard = live.hazard.color.clone();
      const mid = v.laneToX(state.leadX + state.facing * (state.factors.length - 1) * 0.5);
      for (const o of e.rest) {
        const x = v.laneToX(o.lane);
        const big = o.size;
        v.bursts.debris(x, 0.8, o.d, WRECKAGE, Math.round(12 * big), state.speed * 1.1, 0.15 * big, false);
        v.bursts.debris(x, 0.6, o.d, hazard, 10, state.speed * 0.9, 0.12, false);
        const chunks = obstacleDebris(o);
        if (chunks) v.bursts.debris(x, 1.0, o.d, chunks, Math.round(10 * big), state.speed, 0.2 * big, false);
      }
      // The panels behind the parts the bikes smashed go too.
      v.bursts.debris(mid, 0.5, e.wall.d, hazard, 12 * e.smashed, state.speed * 1.2, 0.14, false);
    } else if (e.type === 'hit' && e.obstacle.kind === 'pole') {
      // A pole in hyperspace (Ed, 2026-12-08: "the sound and effect of crashing into a pole should be different,
      // something more 'laser beam' like"): no wreckage; the pole sears white-hot its whole height, a beam of its light
      // stands up where the bike was, and the rider's light scatters.
      v.hitPrimes.add(e.prime);
      if (e.lostBike) v.lostPrimes.add(e.prime);
      const slot = v.slots.find((s) => s.number === e.prime);
      v.poleSear(slot ? slot.x : v.laneToX(e.obstacle.lane), e.obstacle, state.speed, e.lostBike ? 1 : 0.7);
    } else if (e.type === 'hit') {
      v.shake = Math.max(v.shake, 1.0);
      v.fovKick = Math.max(v.fovKick, 5);
      v.hitPrimes.add(e.prime);
      if (e.lostBike) v.lostPrimes.add(e.prime);
      // A rider that hits you goes down too.
      v.wipeOutRider(e.obstacle, e.obstacle.v, state);
      const slot = v.slots.find((s) => s.number === e.prime);
      const x = slot ? slot.x : v.laneToX(e.obstacle.lane);
      const c = primeColor(e.prime);
      v.bursts.spawn(x, 1.0, e.obstacle.d, c, e.lostBike ? 12 : 9, 0.5);
      v.bursts.spawn(x, 1.6, e.obstacle.d, WRECKAGE, 6, 0.6, { tall: 2.2 });
      // (no ring on the ground: Ed, 2026-12-15, "remove ground circles on collisions with obstacles")
      v.bursts.debris(x, 0.8, e.obstacle.d, c, e.lostBike ? 30 : 18, state.speed * 0.6, 0.15);
      v.bursts.debris(x, 0.6, e.obstacle.d, WRECKAGE, 14, state.speed * 0.9, 0.12);
    } else if (e.type === 'jump' && e.ramp.ring) {
      // Through a ring row's last ring (hyperspace): the +1 with no flight, in a flash of the ramp's light round each bike,
      // and the last ring's light bursting outward round them (Ed, 2026-12-08: "some kind of effect when you go through
      // the last one"; rings.ts).
      // (in the puzzle field the circle's own blue, so the bikes' flash matches the circle they filled: Ed, 2026-12-09)
      const c = e.ramp.span && e.ramp.span > 1 ? v.puzzleBlue.clone() : rampColor();
      for (const b of e.bikes) {
        const slot = v.slots[b.index];
        if (!slot) continue;
        v.bursts.spawn(slot.x, 1.2, e.ramp.d, c, 8, 0.45, { follow: true });
        v.bursts.ring(slot.x, e.ramp.d, c, 9, 0.5);
      }
      v.rings.burst(v.laneToX(rowMid(e.ramp)), e.ramp.id, sidesOf(e.ramp), ringScale(e.ramp.span));
      v.fovKick = Math.max(v.fovKick, 5);
    } else if (e.type === 'jump') {
      // Off the lip: each bike in the ramp's lane takes off, in a spray of the ramp's light.
      const c = rampColor();
      const lone = isLoneJump(e.bikes) && look.jumpTricks > 0;
      for (const b of e.bikes) {
        const slot = v.slots[b.index];
        if (!slot) continue;
        slot.jumpT = 0;
        slot.touchT = -1;
        // A pack takes the ramp one rider after another, each as it reaches the lip (packs jump plain).
        slot.packT = b.riders > 1 ? 0 : -1;
        // One rider alone over the ramp does a trick (packs and anything else jump plain).
        slot.trick = lone ? chooseTrick(e.ramp.id, v.t.rampAirTime, slot.pack[0]?.bike.hasLegs ?? false, jumpReview.trick) : null;
        v.bursts.spawn(slot.x, 0.6, e.ramp.d, c, 5, 0.3, { follow: true });
        v.bursts.debris(slot.x, 0.9, e.ramp.d, c, 14, state.speed * 0.9, 0.06);
      }
      v.fovKick = Math.max(v.fovKick, 3);
    } else if (e.type === 'land') {
      // Touchdown: harder the bigger the jump, with sparks off the tyres and a kick of the camera to match.
      const slot = v.slots[e.index];
      const h = Math.max(0, look.jumpHeight);
      v.shake = Math.max(v.shake, 0.3 + 0.45 * h);
      v.fovKick = Math.max(v.fovKick, 2.5 * h);
      if (slot) {
        v.bursts.debris(slot.x, 0.1, state.dist, SPARK, Math.round(12 + 18 * h), state.speed * 0.4, 0.05);
        if (h > 0.3) v.bursts.debris(slot.x, 0.25, state.dist, WRECKAGE, Math.round(6 * h), state.speed * 0.3, 0.08);
      }
    } else if (e.type === 'crash') {
      v.shake = 1.5;
      v.crashTime = state.time;
      v.wipeShot = true;
      v.swingBackT = -1;
      v.sideAimSet = false;
      // The side shot goes to the side of the road with more room.
      const x = v.laneToX(state.leadX);
      const roomRight = v.laneToX(state.roadRight) - x;
      const roomLeft = x - v.laneToX(state.roadLeft);
      v.sideSign = roomRight >= roomLeft ? 1 : -1;
      if (e.obstacle?.kind === 'pole') {
        // Into a pole (hyperspace): the laser's sear, bigger, and no wreckage thrown (poleSear).
        v.poleSear(x, e.obstacle, state.speed, 1.5);
        continue;
      }
      // One big blast, though no longer one that whites out the screen (Ed, 2026-12-06): the size of
      // a smash's flash or smaller, with a dimmer core, so the wreck and the road stay in sight through it.
      // (It goes off right in front of the camera, nearer than any smash, so it is smaller than a smash's.)
      v.bursts.spawn(x, 1.5, state.dist, WRECKAGE, 8, 0.6, { core: 0.5 });
      v.bursts.spawn(x, 2.5, state.dist, WRECKAGE, 4.5, 0.8, { tall: 3, core: 0.45 });
      // No ring of light across the road at the crash (Ed, 2026-12-06).
      v.bursts.debris(x, 1.0, state.dist, WRECKAGE, 50, state.speed * 0.7, 0.2);
    } else if (e.type === 'respawn') {
      // One long run: a new 2 rides in and leaps over the wreck (its slot is made in the next frame).
      v.crashTime = -1;
      v.leapPending = true;
    } else if (e.type === 'landed') {
      if (v.wipeShot) {
        // The new 2 is down: the camera eases back behind it.
        v.wipeShot = false;
        v.swingBackT = 0;
        v.swingFrom = v.swing;
      }
      const slot = v.slots[0];
      v.shake = Math.max(v.shake, 0.7);
      v.fovKick = Math.max(v.fovKick, 3);
      if (slot) {
        // No ring of light on the road where it lands (Ed, 2026-12-06): sparks and a jolt are enough.
        v.bursts.debris(slot.x, 0.15, state.dist, SPARK, 24, state.speed * 0.5, 0.06);
      }
    }
  }
}

/**
 * Burnt through on a phase bike or later (Ed, 2026-12-12, question 612: "When you're on a phase bike and above, and
 * you smash through an obstacle smaller than you, it would be cool if instead of knocking it out of the way you just
 * burned a hole straight through it, leaving the model there but with a glowing hole, with no motion stop"; and "if
 * there are multiple bikes colliding they will all cut holes"; burnHoles.ts). The model stays where it stood with a
 * hole for every rider whose lane goes through it; sparks and molten drips at the rims; a light shake, no flash, no
 * jump of the view (and no stillness: main.ts; nor the director's punch-in: smashWeight).
 */
export function burnThrough(v: View, o: Obstacle, state: SimState): void {
  v.shake = Math.max(v.shake, 0.15);
  // Every rider in its lane went through it (each lane of a two- or three-lane piece is smashed on its own, and the
  // piece stays whole, burnt in the lanes burnt through: Ed, 2026-12-12, question 615).
  const cuts = v.cuts;
  cuts.length = 0;
  const laneX = v.laneToX(o.lane);
  for (const slot of v.slots) {
    if (slot.air > 0.3) continue;
    if (Math.abs(laneX - slot.x) >= v.lane * 0.5) continue;
    const h = Math.max(1, slot.bike.height);
    cuts.push({ x: slot.x, y: h * 0.5, rx: 0.62 * (slot.pack.length > 1 ? 1.15 : 1), ry: h * 0.6, color: slot.color });
  }
  v.obstacles.burn(o, cuts);
  // Sparks thrown off the rims, white-hot in the rider's colour, and molten drips falling where it stands.
  for (const c of cuts) {
    const spark = BURN_SPARK.copy(c.color).lerp(WHITE_HOT, 0.5);
    v.bursts.debris(c.x, c.y, o.d, spark, 12, state.speed * 0.45, 0.05);
    v.bursts.debris(c.x, c.y * 0.6, o.d, BURN_DRIP, 8, state.speed * 0.08, 0.06);
    v.bursts.spawn(c.x, c.y, o.d, spark, 2.2, 0.18, { core: 0.6 });
  }
}

/** If that obstacle was an enemy rider, turn it into a sliding wreck. */
export function wipeOutRider(v: View, o: Obstacle, speed: number, state: SimState): void {
  if (o.kind !== 'rider') return;
  const taken = v.obstacles.surrenderRider(o.id);
  if (!taken) return;
  // Thrown away from the middle of your formation.
  const side = taken.x >= v.laneToX(state.leadX + state.facing * (state.factors.length - 1) * 0.5) ? 1 : -1;
  // (Its height above the road under it: it was drawn on the road, which may be a side road's ramp.)
  v.wrecks.add(taken.bike, taken.x, taken.y - v.lift(o.d), o.d, speed, side);
}

/** Turn one bike of a pack into a sliding wreck. */
export function wreckRider(v: View, slot: Slot, rider: Rider, state: SimState, side: number): void {
  // A figure of light (hyperspace) is no machine to wreck: it is obliterated, in a glittering flash of pure energy.
  if (rider.bike.spec.era === 'figure') {
    v.obliterate(slot, rider, state);
    return;
  }
  const bike = rider.bike;
  bike.group.removeFromParent();
  bike.group.position.set(0, 0, 0);
  bike.group.rotation.x = 0;
  bike.setAssembly(1);
  bike.group.scale.setScalar(bike.spec.scale);
  if (rider.old) v.putBike(rider.old);
  v.dropTrail(rider.trail);
  // The model is the wreck's now: a fresh one is built if that prime comes back.
  // It goes over from wherever it was: on the road, in the air over a ramp, or falling off a broken deck.
  const d = state.dist - rider.oz;
  v.wrecks.add(bike, slot.x + rider.ox, slot.air + (rider.airY ?? 0) - v.lift(d), d, state.speed, side);
}

/**
 * A figure of light lost (Ed, 2026-12-08: "light riders hitting poles should be obliterated in a 'pure energy' kind of way
 * instead of a physical collision; a glittering flash and a new sound"): no wreck, nothing tumbling or sliding; the
 * figure is gone at once in a white-hot flash in its own colour, and bursts into a cloud of glittering motes of its
 * light, thrown out all round and carried on with the bikes' speed, streaming past and falling behind as they fade.
 * (The sound, on a pole: Sfx.poleCrash, explosive glass and the power going down, from the audio's own events.)
 */
export function obliterate(v: View, slot: Slot, rider: Rider, state: SimState): void {
  const c = v.glitterCol.copy(livePrime(slot.number).color);
  const x = slot.x + rider.ox;
  const y = slot.air + (rider.airY ?? 0) + 1.0;
  const d = state.dist - rider.oz;
  v.retire(rider);
  // the flash, carried with the bikes so it is seen at any speed: its colour round a white-hot core
  v.bursts.spawn(x, y, d, c, 6, 0.32, { follow: rider.oz < 3, core: 2.6 });
  v.bursts.spawn(x, y, d, WHITE_LIGHT, 2.5, 0.16, { follow: rider.oz < 3, core: 3 });
  // the glitter: tiny glowing motes of its colour and of white, thrown out round it at about the bikes' own speed
  v.bursts.debris(x, y - 0.4, d, c, 64, state.speed * 1.15, 0.07, true);
  v.bursts.debris(x, y - 0.2, d, WHITE_LIGHT, 30, state.speed * 1.1, 0.05, true);
}

/** Turn every bike in a lane into sliding wrecks. */
export function wipeOutSlot(v: View, slot: Slot, state: SimState, side: number): void {
  slot.pack.forEach((r, k) => {
    if (r.leave >= 0) v.retire(r);
    else v.wreckRider(slot, r, state, slot.pack.length > 1 ? (k % 2 ? 1 : -1) : side);
  });
  slot.pack = [];
  slot.root.visible = false;
  slot.under.visible = false;
  v.spareRoots.push({ root: slot.root, label: slot.label, under: slot.under });
}

/**
 * A bike ridden into a pole in hyperspace (Ed, 2026-12-08: "more 'laser beam' like"; `size` 0.7 a pack's rider, 1 a
 * lost bike, 1.5 the wipeout): the pole sears white-hot its whole height (hyperspace.ts, POLE_SEAR), a beam of its light
 * the pole's height flares up where the bike was and a hard white flash at the contact (no ring across the road); the rider of light is
 * obliterated in a glittering flash of its own (obliterate). No wreckage, no fireball: nothing of a city crash.
 */
/**
 * The mechs' footfalls this frame (obstacles.ts `Footfall`; Ed, 2026-12-13: "We can have screenshake on heavy steps
 * (bigger for bigger robots, and nearer you are to their foot landing)"): a short, sharp jolt of the camera, mostly
 * down and back, as big as the mech (its hips' height) and falling off fast with how far the foot came down from the
 * camera; several at once never add up (the hardest wins). A little dust thrown up where it landed (the rules' stomp
 * has its own, bigger: `handle`). Each is handed on to `onFootfall` (the sound).
 */
/**
 * A hit in a fight near the riders shakes the camera a little (2026-12-14, question 644; look.fights): as the
 * footfalls' jolt, as hard as the hit is heavy (`FightEvent.impact`) and falling off fast with how far ahead it
 * landed; `?shake=` (look.footShake) turns it down or off with them.
 */
export function fightJolt(v: View, e: FightEvent): void {
  const blow = e.type === 'blow' || e.type === 'block';
  if (look.fights <= 0 || !(e.type.endsWith('Hit') || blow)) return;
  // (look.fights 0.5 the shake as it was pronounced; above it, made big, stronger and reaching further: duels.ts BIG)
  const K = look.fights * 2;
  const B = Math.max(0, K - 1);
  // (a blow shakes only when made big: before, only shots did)
  if (blow && B <= 0) return;
  const near = 1 / (1 + (Math.max(0, e.ahead) / (FIGHT_JOLT_REACH + BIG.joltReach * B)) ** 2);
  // (weapons of war, 2026-12-15, question 660: the punch much stronger, WEAPONS.jolt)
  const hard = FIGHT_JOLT * (e.impact ?? 0.5) * near * Math.min(1, K) * (1 + (BIG.jolt + WEAPONS.jolt) * Math.min(1, B) + BIG.jolt * Math.max(0, B - 1));
  if (hard <= 0.02) return;
  // Timed with the thump: when the sound is heard (FightEvent.thumpIn), not when the shot lands.
  v.punches.push({ in: e.thumpIn ?? 0, hard, b: Math.min(1, B), heavy: (e.impact ?? 0.5) >= 0.8 });
}

/**
 * A near big hit lands (its thump heard): the camera jolts (as a footfall, the hardest wins), and, made big, the
 * whole camera shakes a little, the field of view kicks out with the lens's edge streak (a brief radial blur) and
 * the frame flashes, white for a heavy one going orange: each by how hard, `?shake=` turning the shake down.
 */
export function punchesNow(v: View, dt: number, state?: SimState): void {
  // (the fights review's `calm`, look.fightVar: held back while something stands in the riders' way within 1.2 s)
  const hold = state && v.punches.length > 0 && look.fightVar.includes('calm') ? calmPunch(state) : 1;
  for (let i = v.punches.length - 1; i >= 0; i--) {
    const p = v.punches[i];
    p.in -= dt;
    if (p.in > 0) continue;
    v.punches.splice(i, 1);
    const now = v.jolt * Math.exp(-v.joltT / 0.07);
    if (p.hard > now) {
      v.jolt = Math.min(1, p.hard);
      v.joltT = 0;
    }
    if (p.b <= 0) continue;
    const h = Math.min(1, p.hard) * p.b * hold;
    v.shake = Math.max(v.shake, 0.55 * h * look.footShake);
    v.fovKick = Math.max(v.fovKick, WEAPONS.kick * h);
    if (h > v.punch) {
      v.punch = h;
      v.punchColor.setRGB(1, p.heavy ? 0.82 : 0.9, p.heavy ? 0.6 : 0.8);
    }
  }
  v.punch = Math.max(0, v.punch - dt / WEAPONS.flashFor);
}

/**
 * The fights review's `calm` (docs/FIGHTS-REVIEW.md; `?fightvar=calm`): how much of a near hit's camera punch (the
 * field of view's kick, the screen flash, the shake) to keep now: a quarter while something stands within 1.2 s ahead
 * within a lane and a half of the lead bike or the pack beside it (the moment the player is reading the road), else all
 * of it. The footfall-sized jolt is left as it is.
 */
export function calmPunch(state: SimState): number {
  const reach = Math.max(10, state.speed * 1.2);
  const lo = Math.min(state.leadX, state.leadX + state.facing * (state.factors.length - 1)) - 1.5;
  const hi = Math.max(state.leadX, state.leadX + state.facing * (state.factors.length - 1)) + 1.5;
  for (const o of state.obstacles) {
    const ahead = o.d - state.dist;
    if (ahead > 0 && ahead < reach && o.lane >= lo && o.lane <= hi) return 0.25;
  }
  return 1;
}

export function footfalls(v: View): void {
  for (const f of v.obstacles.footfalls) {
    const near = 1 / (1 + (f.distance / FOOT_JOLT_REACH) ** 2);
    const hard = Math.min(1, Math.max(0.25, f.size / 9)) * near;
    const now = v.jolt * Math.exp(-v.joltT / 0.07);
    if (hard > now && hard > 0.02) {
      v.jolt = Math.min(1, hard);
      v.joltT = 0;
    }
    if (!f.stomp && f.distance < 160) v.bursts.spawn(f.x, 0.3, f.d, FOOT_DUST, 2 + f.size * 0.5, 0.45, { tall: 0.6 });
    v.onFootfall?.(f);
  }
}

export function poleSear(v: View, x: number, pole: Obstacle, speed: number, size: number): void {
  v.hyperspace.poleHitBy(pole.id);
  const hot = v.searHot.copy(live.hazard.color).lerp(WHITE_LIGHT, 0.55);
  const H = look.poleHeight;
  const w = 6 * size;
  // (carried with the bikes: at these speeds the pole itself is behind the camera in a tenth of a second)
  v.bursts.spawn(x, H * 0.45, pole.d, hot, w, 0.45, { follow: true, tall: H / (1.3 * w), core: 2.2 });
  v.bursts.spawn(x, 1.4, pole.d, hot, 5 * size, 0.22, { follow: true, core: 2.4 });
  // (the rider itself is obliterated in its own glittering flash: obliterate)
  v.bursts.debris(x, 1.6, pole.d, live.hazard.color, Math.round(12 * size), speed * 0.7, 0.06, true);
  // (no ring of light across the road: Ed, 2026-12-06, at the city's crash; it read as a thick white hoop on the ribbon)
  v.shake = Math.max(v.shake, 0.5 * size);
  v.fovKick = Math.max(v.fovKick, 6 * size);
}

/** A lightning flash lights the haze over the city and the riders, gently; put back exactly after. */
export function lightFlash(v: View, flash: number): void {
  if (flash <= 0 && !v.flashLit) return;
  const fog = v.scene.fog as THREE.Fog;
  fog.color.copy(live.haze.color);
  v.hemi.intensity = 1.5;
  v.flashLit = flash > 0;
  if (!v.flashLit) return;
  fog.color.lerp(v.flashTint, flash * 0.16);
  v.hemi.intensity = 1.5 * (1 + 0.6 * flash);
}
