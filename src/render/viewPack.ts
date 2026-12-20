/**
 * How the View rides each lane's pack: where every rider is drawn as the formation moves (ridePack), its trail and
 * sweep through a lane change (trail, riderSweep), the peel's and the stagger's starts, the jacket's number, and
 * fitting the drawn formation to the rules' (syncFormation). The View keeps the state; these functions take it as `v`.
 */
import * as THREE from 'three';
import { type SimState } from '../sim/sim';
import { baseColorOf, livePrime } from './colors';
import { RAMP_HEIGHT, RAMP_LENGTH } from './ramps';
import { carryOldMachine, packJump, packJumpDone } from './jumpMotion';
import { birthLane } from './birthLane';
import { packColumns, packPlace } from './reach';
import { calmLoose } from './calmLane';
import { PEEL, peelBias, peelCap, peelEagerness, peelGap, planPeel } from './peel';
import { MASS, RiderBody, sweepStep } from './laneMass';
import { keepApart, keepApartFrom, LOOSE, looseOffset, looseWander } from './packLoose';
import { unroll } from './unroll';
import { tailLightAt } from './tailLightAt';
import { flockFree, rippleDelay, flockLength, flockLong, flockLoose, FLOCK, packRoom, softRoom } from './flock';
import { riderSwingLanes, riderTraits, spreadPacks, varietyAmount, varietyReflex } from './riderVariety';
import { look } from './look';
import { ARRIVE_FROM, RIDE_HALF_W, RIDE_HALF_L, ARRIVE_TIME, LEAVE_TIME, STAGGER_JITTER, PEEL_PLAN, TIGHTEN_PULL, SEP_EASE, OWN_LEAN_EASE, RIDER_ROLL_CAP, TIGHTEN_HOLD, LOSS, STAGGER_CARRY, MORPH_TIME, JUMP_TICK, LEAP_FROM, type Slot, type Rider, REST, LAGGED, LOOSE_OFF, UNROLLED, FLOCK_LOOSE, FLOCK_LONG, SPARK, nextPose } from './viewParts';
import type { View } from './view';

const TAIL_AT = new THREE.Vector3();

/**
 * Match the drawn bikes to the state's prime factors, lane by lane:
 * - a lane that stays occupied changes its bike on the spot;
 * - a lane that becomes occupied gets a bike riding up from behind;
 * - a lane that empties has its bike drop back;
 * - a destroyed bike wipes out.
 */
export function syncFormation(v: View, state: SimState, leadX: number): boolean {
  // On the title card no bikes are drawn; when they come back, the first leaps in (below).
  if (v.wasHidden && !v.bikesHidden) {
    v.leapPending = true;
    v.entryLeap = true;
    v.onEntry?.('off');
  }
  v.wasHidden = v.bikesHidden;
  if (v.bikesHidden) {
    const had = v.slots.length > 0;
    for (const slot of v.slots) v.releaseSlot(slot);
    v.slots = [];
    v.formationKey = 'hidden';
    return had;
  }
  const key = state.factors.map((f) => `${f.p}^${f.e}${f.jumpedFrom ? `j${f.jumpedFrom}` : ''}`).join('.') + (state.facing > 0 ? '>' : '<');
  /** the machine a bike rides: a jumped bike keeps the one it had before the jump */
  const machine = (f: { p: number; jumpedFrom?: number }) => f.jumpedFrom ?? f.p;
  if (key === v.formationKey) return false;
  v.formationKey = key;
  // Bikes caught part way through a lane change slide on from where they are drawn (their `settle`,
  // below, takes in how far they trailed), so nobody trails the formation any more.
  for (const slot of v.slots) {
    slot.lag = 0;
    for (const r of slot.pack) v.stopTrailing(r);
  }

  const targets = state.factors.map((_, i) => v.laneToX(leadX + state.facing * i));
  const next: (Slot | undefined)[] = state.factors.map(() => undefined);
  const free = new Set(v.slots);
  const fresh = v.slots.length === 0 && v.leavers.length === 0;

  // First, bikes that are still in the formation keep their models (they may slide to a new lane).
  state.factors.forEach((f, i) => {
    let kept = [...free].find((sl) => sl.prime === machine(f));
    if (kept) free.delete(kept);
    else {
      // Was it just dropping back? Then it comes forward again.
      const returning = v.leavers.findIndex((l) => l.slot.prime === machine(f));
      if (returning >= 0) {
        kept = v.leavers[returning].slot;
        kept.pop = 1 - v.leavers[returning].t;
        kept.x = targets[i];
        kept.drift = 0;
        v.leavers.splice(returning, 1);
      }
    }
    if (!kept) return;
    // (Its wander is added back on top of the settle, so take it out here or the bike would jump.)
    kept.settle = kept.x - kept.drift - targets[i];
    v.setPack(kept, machine(f), f.e, v.hitPrimes.has(f.p), state);
    kept.number = f.p;
    kept.jumped = f.jumpedFrom !== undefined;
    next[i] = kept;
  });

  state.factors.forEach((f, i) => {
    if (next[i]) return;
    const color = livePrime(machine(f)).color;
    // Is there already a bike in this lane? Then it changes into the new one where it is.
    const here = [...free].find(
      (sl) => !v.lostPrimes.has(sl.number) && Math.abs(sl.x - targets[i]) < v.lane * 0.5,
    );
    let slot: Slot;
    if (here) {
      free.delete(here);
      slot = here;
      v.setPack(slot, machine(f), f.e, false, state);
      slot.color = color;
      slot.settle = slot.x - slot.drift - targets[i];
      v.bursts.spawn(targets[i], 0.9, 0, color, 3.2, 0.26, { follow: true });
    } else {
      // An empty lane: a new bike rides up into it (the first bikes of a run are simply there).
      const parts = v.takeRoot();
      // (the first bikes of a run all at once; later, the pack's front rider at once and the others as the frame's
      // budget allows, riding up in the frames after: viewBikes.ts, question 701)
      const later: number[] = [];
      const pack: ReturnType<typeof v.makeRider>[] = [];
      for (let k = 0; k < f.e; k++) {
        if (k > 0 && !fresh && !v.mayGetBike(machine(f))) later.push(k);
        else pack.push(v.makeRider(parts, machine(f), k, f.e, 1));
      }
      slot = {
        prime: machine(f), number: f.p, jumped: false, shown: f.p, jumpT: -1, air: 0, power: f.e, bike: pack[0].bike, pack, color, settle: 0, pop: fresh ? 1 : 0, x: targets[i],
        phase: Math.random() * 100, drift: 0, calm: 0, lag: 0, lean: 0, ...parts,
      };
      // (on the road, never past its edge: where the rules push the formation in as it is born, it starts where they
      // put it and the formation's ease across is taken up by its settle; birthLane.ts)
      slot.x = v.laneToX(birthLane(leadX + state.facing * i, state.roadLeft, state.roadRight));
      slot.settle = slot.x - targets[i];
      for (const k of later) v.deferredBikes.push({ slot, prime: machine(f), rider: null, k, n: f.e });
    }
    v.beamColor((slot.under.material as THREE.MeshBasicMaterial).color, color).multiplyScalar(0.4);
    slot.number = f.p;
    slot.jumped = f.jumpedFrom !== undefined;
    if (v.leapPending && i === 0) {
      // The new 2 after a wipeout: it starts behind the wreck, in its line, and leaps over it.
      v.leapPending = false;
      const wreck = v.wrecks.nearest(state.dist);
      slot.pop = 1;
      slot.leapT = 0;
      slot.leapX = wreck ? wreck.x : targets[i];
      // It takes off out of sight (Ed, 2026-12-08): never closer than its usual start, and further back until
      // the camera cannot see the take-off, so it comes into the picture already in the air.
      slot.leapFrom = v.unseenFrom(slot, slot.leapX, Math.max(LEAP_FROM, (wreck ? state.dist - wreck.d : 0) + LEAP_FROM));
    }
    next[i] = slot;
  });

  // Whatever is left has no lane any more.
  let n = 0;
  for (const gone of free) {
    const branch = v.forkLost.get(gone.number);
    // (a figure of light comes apart as it is cut away: LOSS; Ed, 2026-12-14)
    if (branch && state.alive) v.departing.push({ slot: gone, d: state.dist, v: state.speed, branch, ...(LOSS.on > 0 && v.era === 'figure' ? { cut: 0, motes: 0 } : {}) });
    else if (v.lostPrimes.has(gone.number) || !state.alive) v.wipeOutSlot(gone, state, n++ % 2 ? -1 : 1);
    else v.leavers.push({ slot: gone, t: 0 });
  }
  v.lostPrimes.clear();
  v.forkLost.clear();
  v.hitPrimes.clear();
  v.slots = next as Slot[];
  return true;
}

export function stopTrailing(_v: View, r: Rider): void {
  r.lag = 0;
  r.lagSpeed = 0;
  r.hold = 0;
}

/**
 * The formation has just set off for another lane, heading `dir`: decide when each bike and rider
 * follows. The bike nearest the side it is heading for goes first, the far one last; within a pack,
 * the rider on that side first. Each bike adds `PEEL.step` (a pack's riders `PEEL.rider` of that),
 * until a wide formation is squeezed into `look.staggerSpread`.
 */
export function staggerStart(v: View, dir: number): void {
  if (look.peel > 0) {
    v.organicStart(dir);
    return;
  }
  const bikes = [...v.slots].sort((a, b) => dir * (b.x - a.x));
  const turns: { r: Rider; turn: number }[] = [];
  bikes.forEach((slot, rank) => {
    const riders = slot.pack.filter((r) => r.leave < 0).sort((a, b) => dir * (b.ox - a.ox) || a.oz - b.oz);
    riders.forEach((r, k) => turns.push({ r, turn: rank + k * PEEL.rider }));
  });
  const last = turns.reduce((m, x) => Math.max(m, x.turn), 0);
  const gap = peelGap(last, look.staggerSpread, PEEL.step);
  for (const { r, turn } of turns) r.hold = turn * gap + (gap > 0 ? Math.random() * STAGGER_JITTER : 0);
}

/** The organic peel's plan (src/render/peel.ts, `planPeel`): each rider's wait from its place, reflexes and the rider ahead. */
export function organicStart(v: View, dir: number): void {
  const p = v.peelPlan;
  let n = 0;
  let lane = 0;
  for (const slot of v.slots) {
    for (const r of slot.pack) {
      if (r.leave >= 0) continue;
      if (n >= p.x.length) {
        const grow = (a: Float64Array) => { const b = new Float64Array(a.length * 2); b.set(a); return b; };
        p.x = grow(p.x); p.z = grow(p.z); p.id = grow(p.id); p.start = grow(p.start); p.lane = grow(p.lane); p.at = grow(p.at);
      }
      p.riders[n] = r;
      p.x[n] = slot.x + r.ox;
      p.z[n] = r.oz;
      p.id[n] = r.head;
      p.lane[n] = lane;
      n++;
    }
    lane++;
  }
  // Clearly individual riders (question 534): longer reflexes, and a pack's riders a bike's gap apart,
  // shrunk back near anything about to be judged.
  let tight = 0;
  for (const slot of v.slots) tight = Math.max(tight, slot.tight ?? 0);
  const vary = varietyAmount(look.riderVariety, v.shoved > 0 ? 1 : tight);
  const o = PEEL_PLAN;
  // The flock: a longer wave through the formation (src/render/flock.ts).
  const flock = Math.min(1, Math.max(0, look.flock));
  o.spreadMax = look.peelSpreadMax + Math.max(0, FLOCK.spread - look.peelSpreadMax) * flock;
  o.reflex = varietyReflex(look.peelReflex, vary);
  o.follow = look.peelFollow;
  spreadPacks(p.x, p.z, p.lane, n, dir, v.lane, vary, p.at);
  planPeel(p.at, p.z, p.id, n, dir, o, p.start);
  // (The ripple: a rider further back sets off that much later again, in seconds: src/render/flock.ts `RIPPLE`.)
  for (let i = 0; i < n; i++) p.riders[i].hold = p.start[i] + rippleDelay(p.z[i], look.ripple * (1 - tight));
  p.riders.length = 0;
}

/** How far a rider may trail the rules' line across, lanes: the peel's own, more with the flock (src/render/flock.ts). */
export function peelLoose(_v: View): number {
  const flock = Math.min(1, Math.max(0, look.flock));
  return PEEL.loose + Math.max(0, FLOCK.trail - PEEL.loose) * flock;
}

/** A bike's identity for its own lean and drop back: its front rider's (0 for an empty pack). */
export function slotId(_v: View, slot: Slot): number {
  for (const r of slot.pack) if (r.leave < 0) return r.head;
  return 0;
}

/**
 * One rider's own sweep (clearly individual riders, src/render/riderVariety.ts; question 534): the line it
 * chases, stepped as the formation's sweep is (same limits, glide and brake) but with its own swing size and
 * timing at `vary` (0..1), and waiting while the rider waits its turn. Started from the formation's sweep. Returns how far it is from the rules' line, metres.
 */
export function riderSweep(v: View, r: Rider, lead: number, leadLane: number, shift: number, vary: number, dt: number, glide: number, firm: number, swingCalm: number): number {
  const lw = v.lane;
  let s = r.sweep;
  if (!s) s = r.sweep = { x: v.sweep.x, v: v.sweep.v, past: v.sweep.past };
  else {
    if (shift !== 0) {
      s.x += shift;
      if (s.past !== undefined) s.past += shift;
    }
    const tr = riderTraits(r.head, vary, v.traits);
    const lim = v.sweepLim;
    const swing = riderSwingLanes(look.laneSwing, tr.swing, lw, MASS.swing.line, swingCalm, tr.omega);
    // While the rider still waits its turn its sweep waits too (held within its gap of the line), so the
    // swing comes at the rider's own time: a late rider swings as far as an early one, just later.
    if (r.hold <= 0) sweepStep(s, lead, lim.v, lim.accel, lim.brake, dt, glide, firm, swing, MASS.swing.omega * tr.omega);
    const off = s.x - leadLane;
    if (Math.abs(off) > lim.gap) s.x = leadLane + Math.sign(off) * lim.gap;
  }
  return look.laneSweep * (s.x - leadLane) * lw;
}

/**
 * One rider's share of a lane change: it waits out its hold where it is, then pulls after the
 * formation's line on a critically damped spring, so it eases away rather than jumping off, and
 * eases into the lane after the line has stopped. Near danger (`tight`, 0..1) its wait runs out
 * sooner and it is drawn in close to the line.
 * @param moved how far the formation moved across this frame (metres)
 * @param togo how far the formation still has to go (metres)
 * @param rest where the sweep is, from the line (metres): the rider chases that, not the line itself
 * @param chase how far the sweep moved across this frame (metres)
 */
export function trail(v: View, r: Rider, moved: number, togo: number, dt: number, tight: number, rest = 0, chase = moved): void {
  if (dt <= 0) return;
  // Once the line has arrived the bikes still set off in their turns: the last of a big formation
  // waits longer than the line takes to cross.
  if (togo <= 0 && r.hold <= 0 && rest === 0) {
    if (Math.abs(r.lag) < 0.002 && Math.abs(r.lagSpeed) < 0.05) {
      v.stopTrailing(r);
      return;
    }
  }
  // Small steps, so the stiff spring stays steady however long the frame.
  const n = Math.max(1, Math.ceil(dt / 0.004));
  const h = dt / n;
  const step = moved / n;
  // Near danger the sweep is held to the tightened cap too, and the rider matches the line's own speed.
  // (A calm lane change lets a rider trail further, pull more softly and wait out its turn for longer.)
  const loose = calmLoose(v.calm, v.peelLoose());
  const cap = peelCap(v.lane, loose, PEEL.tight, tight, look.peelTighten);
  const k = Math.min(1, Math.max(0, tight * look.peelTighten));
  // The organic peel: each rider runs a little wide or tight while the line moves, and pulls its own way.
  const organic = look.peel > 0;
  if (organic) {
    const lw = v.lane;
    const moving = (chase / dt) * v.t.laneChangeTime / lw;
    rest -= Math.sign(chase) * peelBias(r.head, look.peelLines, moving) * lw;
  }
  rest = Math.max(-cap, Math.min(cap, rest)) * (1 - k);
  const formation = ((chase + (moved - chase) * k) / dt) * STAGGER_CARRY;
  const pull = Math.max(1, look.staggerEase * v.calmB.pull * (organic ? peelEagerness(r.head, look.peelEager) : 1));
  const drain = (1 + TIGHTEN_HOLD * tight) / v.calmB.stretch;
  // In a calm change a rider still waiting its turn when the line has run its full trail ahead sets
  // off now, rather than being dragged along and stopping again once the line stops.
  // (The flock: so does any rider, so nobody is dragged across rigidly at the end of its trail.)
  if (r.hold > 0 && (v.calm > 0 || look.flock > 0) && Math.abs(r.lag) >= 0.9 * cap) r.hold = 0;
  for (let i = 0; i < n; i++) {
    if (r.hold > 0) {
      r.hold -= h * drain;
      r.lagSpeed = 0;
    } else {
      r.lagSpeed += (-pull * pull * (r.lag - rest) - 2 * pull * (r.lagSpeed - formation)) * h;
    }
    r.lag += r.lagSpeed * h - step;
  }
  // With the sweep on, its extra trail is drawn in quickly near danger, even when the press that
  // turned the bike towards it came late: what is seen as a hit or smash is judged stays the rules'.
  const quick = k * look.laneSweep;
  if (quick > 0) {
    const was = r.lag;
    r.lag = rest + (r.lag - rest) * Math.exp(-dt * TIGHTEN_PULL * quick);
    r.lagSpeed += (r.lag - was) / dt;
  }
  // Never more than a lane behind; near danger, drawn in to the tightened cap over a few frames.
  const hard = loose * v.lane;
  let held = THREE.MathUtils.clamp(r.lag, -hard, hard);
  if (Math.abs(held) > cap) held = Math.sign(held) * (cap + (Math.abs(held) - cap) * Math.exp(-dt * TIGHTEN_PULL));
  if (held !== r.lag) {
    r.lagSpeed += (held - r.lag) / dt;
    r.lag = held;
  }
}

/**
 * Put `shown` on a rider's jacket, if it is not there already. A jumped bike's number is plain like any other (Ed,
 * 2026-12-07: its ring in the ramp's colour taken out); `jacket` still reads "6*" for it, for the debug text.
 */
export function putJacket(_v: View, slot: Slot, r: Rider, shown: number): void {
  const jacket = `${shown}${slot.jumped && shown === slot.number ? '*' : ''}`;
  if (r.jacket === jacket) return;
  r.jacket = jacket;
  r.bike.setJacket(String(shown), baseColorOf(slot.color));
}

/**
 * Move the bikes of one lane's pack to their places, turn their wheels and lay their trails.
 * @returns how far back the pack reaches, in metres
 */
export function ridePack(v: View, slot: Slot, speed: number, dt: number, dist: number, rootBack: number, streak: number, alive: boolean): number {
  const n = slot.pack.reduce((c, r) => c + (r.leave < 0 ? 1 : 0), 0);
  let k = 0;
  let depth = 0;
  // how far the pack's riders are drawn either side of the slot (for the camera's fit on the wider ribbon)
  let reachL = 0;
  let reachR = 0;
  const rippling = (slot.packT ?? -1) >= 0;
  const air = v.t.rampAirTime;
  let packBack = 0;
  // Riders whose turn to change era has come (restyle): before anything is placed, so the new machine is placed this frame.
  for (const r of slot.pack) {
    if (r.eraWait === undefined) continue;
    r.eraWait -= dt;
    if (r.eraWait <= 0) v.changeEra(slot, r);
  }
  for (let i = slot.pack.length - 1; i >= 0; i--) {
    const r = slot.pack[i];
    if (r.leave < 0) continue;
    r.leave += dt / LEAVE_TIME;
    if (r.leave >= 1) {
      slot.pack.splice(i, 1);
      v.retire(r);
    }
  }
  // Where each rider is drawn, before the convoy and its own lane-change move: its place (loose, below), how far
  // it has still to ride up or has dropped back, and its jockeying. Worked out for the whole pack first, so
  // loose packs can be kept apart (src/render/packLoose.ts).
  const loosen = look.packLoose;
  // The flock (src/render/flock.ts): much looser, each rider within its lane's room, and its own fall back.
  const flock = Math.min(1, Math.max(0, look.flock));
  const lv = flock > 0 ? flockLoose(flock, FLOCK_LOOSE) : LOOSE;
  const room = packRoom(v.lane, slot.bike.spec.scale, look.drift * 0.5 * v.lane);
  const m = slot.pack.length;
  if (v.packX.length < m) {
    v.packX = new Float64Array(m * 2);
    v.packZ = new Float64Array(m * 2);
    v.packPlaceZ = new Float64Array(m * 2);
    v.liveX = new Float64Array(m * 2);
    v.liveZ = new Float64Array(m * 2);
  }
  let live = 0;
  // (The flock's fall back is towards the back of the pack: none falls more than `FLOCK.past` behind its tail.)
  // (On the wider ribbon the pack spreads across with the lane, and the small primes ride three abreast: reach.ts.)
  const wide = v.lane / v.t.laneWidth;
  const cols = packColumns(slot.number, slot.bike.spec.scale, wide);
  const tail = n > 0 ? packPlace(n - 1, n, slot.bike.spec.scale, wide, cols).z : 0;
  for (let i = 0; i < m; i++) {
    const r = slot.pack[i];
    let back = 0;
    let placeZ = 0;
    let rank = 0;
    v.packPlaceZ[i] = 0;
    if (r.leave < 0) {
      // Close up or spread out as the pack changes size.
      rank = k;
      const at = packPlace(k++, n, r.bike.spec.scale, wide, cols);
      placeZ = at.z;
      v.packPlaceZ[i] = at.z;
      // Loose packs (Ed, 2026-12-08: "Columns of riders line up too neatly"): each rider a little off its place, its own way.
      const off = loosen > 0 ? looseOffset(r.head, at.x, r.bike.spec.scale, loosen, LOOSE_OFF, lv) : null;
      const ax = at.x + (off ? off.x * wide : 0);
      const az = at.z + (off ? off.z : 0);
      const ease = Math.min(1, dt * 12);
      r.ox += (ax - r.ox) * ease;
      r.oz += (az - r.oz) * ease;
      r.pop = Math.min(1, r.pop + dt / ARRIVE_TIME);
      back = (1 - r.pop) * (1 - r.pop) * ARRIVE_FROM;
      depth = Math.max(depth, az);
    } else back = r.leave * r.leave * ARRIVE_FROM;
    // In a pack nobody holds a perfect line: each rider drifts about its place, jockeying a little.
    const loose = n > 1 || r.leave >= 0 ? 1 : 0;
    const t = v.time;
    let z = r.oz + back + loose * (0.3 * Math.sin(r.phase * 13) + 0.32 * Math.sin(t * 0.6 + r.phase * 2.1) + 0.14 * Math.sin(t * 1.7 + r.phase * 0.6));
    let x = r.ox + loose * (0.05 * Math.sin(r.phase * 7) + 0.07 * Math.sin(t * 0.9 + r.phase) + 0.04 * Math.sin(t * 2.3 + r.phase * 1.7));
    if (loosen > 0 && loose > 0) {
      // ...and a slow wander of its own on top, so the loose shape breathes.
      const w = looseWander(r.head, r.bike.spec.scale, t, loosen, LOOSE_OFF, lv);
      x += w.x * wide;
      z += w.z;
    }
    if (flock > 0) {
      if (n > 1) x += (softRoom(x, room) - x) * flock;
      if (r.leave < 0 && r.flock) {
        // (Further at the back of a long pack, but never nearer the camera than `FLOCK.long.camera`: it never chases the tail.)
        const kl = flockLength(rank, n);
        const fl = flockLong(kl, FLOCK_LONG);
        const room = Math.min(Math.max(fl.past, tail - placeZ + fl.past), Math.max(FLOCK.tight, flockFree(kl, v.flockBack) - placeZ));
        z += softRoom(r.flock.drawn(fl.max), room);
      }
    }
    v.packX[i] = x;
    v.packZ[i] = z;
    if (r.leave < 0) {
      // (With the flock, where it is across in its own lane change too: two a lane apart in mid-move can pass.)
      v.liveX[live] = x + (flock > 0 ? r.lag - slot.lag : 0);
      v.liveZ[live] = z;
      live++;
    }
  }
  // Loose, but never on top of one another nor exactly abreast (the riders still in the pack; one dropping back is left be).
  if (loosen > 0 && live > 1 && flock > 0) {
    // The flock: kept apart from where they were last frame, so riders drift past one another without a jump.
    if (v.liveSX.length < live) {
      v.liveSX = new Float64Array(live * 2);
      v.liveSZ = new Float64Array(live * 2);
    }
    for (let i = 0, j = 0; i < m; i++) {
      const r = slot.pack[i];
      if (r.leave >= 0) continue;
      v.liveSX[j] = r.sepX ?? 0;
      v.liveSZ[j++] = r.sepZ ?? 0;
    }
    keepApartFrom(v.liveX, v.liveZ, v.liveSX, v.liveSZ, live, slot.bike.spec.scale, Math.exp(-dt * SEP_EASE), lv);
    for (let i = 0, j = 0; i < m; i++) {
      const r = slot.pack[i];
      if (r.leave >= 0) continue;
      const x = v.liveX[j] - (r.lag - slot.lag);
      v.packX[i] += (softRoom(x, room) - v.packX[i]) * flock + (x - v.packX[i]) * (1 - flock);
      // (Never nearer the camera than `FLOCK.long.camera`, even when kept apart, but for the back of a long pack:
      // `flockFree`.)
      const zz = v.liveZ[j];
      const free = flockFree(flockLength(j, live), v.flockBack);
      v.packZ[i] = zz > 0 && free < Infinity ? softRoom(zz, free) : zz;
      r.sepX = v.liveSX[j];
      r.sepZ = v.liveSZ[j++];
    }
  } else if (loosen > 0 && live > 1) {
    keepApart(v.liveX, v.liveZ, live, slot.bike.spec.scale, lv);
    for (let i = 0, j = 0; i < m; i++) if (slot.pack[i].leave < 0) v.packZ[i] = v.liveZ[j++];
  }
  // The back rider of the pack: the one riding furthest back (the only one who may trail the pipe).
  let backI = -1;
  for (let i = 0; i < m; i++) if (slot.pack[i].leave < 0 && (backI < 0 || v.packZ[i] > v.packZ[backI])) backI = i;
  for (let i = 0; i < m; i++) {
    const r = slot.pack[i];
    const loose = n > 1 || r.leave >= 0 ? 1 : 0;
    const t = v.time;
    // In a lane change each rider of a pack sets off in their own turn, a little apart from the pack's middle.
    const apart = r.leave < 0 ? r.lag - slot.lag : 0;
    const z = v.packZ[i];
    // The convoy: where the front was, across the road, turned and leaning, when it stood where this rider is now.
    let convoyX = 0;
    let yaw = 0;
    let roll = 0;
    // (The ripple: each rider a little later again for its place behind the front, in seconds, so the wave from
    // front to back is as clear at 240 m/s as at 30: src/render/flock.ts `RIPPLE`.)
    const ripple = r.leave < 0 ? rippleDelay(v.packPlaceZ[i], look.ripple) * speed : 0;
    if (slot.convoy && slot.trail && slot.trail.at(dist - z - ripple, v.trailPoint)) {
      convoyX = v.trailPoint.x - slot.x;
      yaw = v.trailPoint.yaw;
      roll = v.trailPoint.roll - (slot.rollNow ?? 0);
    }
    const x = v.packX[i] + apart + convoyX;
    // Over a jump ramp in a pack, each rider takes it as it reaches it: up the face, its own flight and
    // landing, the same arc through space as the front's, so the pack ripples over (src/render/jumpMotion.ts).
    let hopY = 0;
    let hopPitch = 0;
    let hopSquash = 1;
    if (rippling) {
      const was = r.hop?.phase;
      const hop = (r.hop = packJump(slot.packT!, rootBack + z, speed, air, look.jumpHeight, RAMP_HEIGHT, RAMP_LENGTH, r.hop));
      hopY = hop.y;
      hopPitch = hop.pitch;
      hopSquash = hop.squash;
      packBack = Math.max(packBack, rootBack + z);
      // Each rider's own touchdown throws its own sparks (the front's come with the rules' landing).
      if (hop.phase === 'land' && was === 'air' && rootBack + z > 0.5 && alive) {
        v.bursts.debris(slot.x + x, 0.1, dist - (rootBack + z), SPARK, Math.round(6 + 8 * Math.max(0, look.jumpHeight)), speed * 0.4, 0.05);
      }
      // The jacket number ticks up part way through its own flight.
      v.putJacket(slot, r, hop.t >= JUMP_TICK * air ? slot.number : slot.shown);
    } else if (r.hop) r.hop = undefined;
    // Over the poles' skirts each rider rides its own swell, where it is in the pack, across its whole footprint: the
    // root rides the front's, and a rider beside it or far behind it (the flock falls back many metres) met a
    // different swell and sank into it (Ed, 2026-12-09: "Light riders go into the ribbon (probably pole skirts again)").
    const sc = r.bike.spec.scale;
    r.rideY = v.hyperspace.rideFoot(slot.x + x, -(rootBack + z), speed, RIDE_HALF_W * sc, RIDE_HALF_L * sc) - (slot.ride ?? 0);
    r.airY = hopY + r.rideY;
    // The lane's lean rolls its root about the lane's own line; a rider out to the side of it (a loose pack, a rider
    // still lagging across in its own turn, a few metres out) would ride up and down with that roll like a seesaw,
    // sinking into the road and bobbing (Ed, 2026-12-09: "Bikers now appear to be sinking into the floor when changing
    // lanes"; "the bikes look like they bob up and down as if on the surface of water"). So each rider is placed in
    // the rolled root where it stands on the road (`unroll`), and leans about its own wheels.
    unroll(x, r.airY, slot.rollNow ?? 0, UNROLLED);
    r.bike.group.position.set(UNROLLED.x, UNROLLED.y, z);
    if (r.leave < 0) {
      // (as wide as it looks from the camera: a rider dropped back towards it stands further out on screen)
      const camD = Math.max(2, v.camera.position.z);
      const near = camD / Math.max(camD * 0.4, camD - (rootBack + z));
      const wx = v.camX + (slot.root.position.x + x - v.camX) * near - slot.root.position.x;
      reachL = Math.min(reachL, wx);
      reachR = Math.max(reachR, wx);
    }
    r.bike.group.rotation.x = hopPitch;
    r.bike.group.rotation.y = yaw;
    // ...and leans into their own move on top of the pack's lean.
    const ownLean = n > 1 && dt > 0 ? THREE.MathUtils.clamp(-((apart - r.apart) / dt) * 0.022, -0.3, 0.3) : 0;
    r.apart = apart;
    r.lean += (ownLean - r.lean) * Math.min(1, dt * OWN_LEAN_EASE);
    // (The whole of a rider's roll, its lane's and its own, never past the lean cap and a little: Ed, 2026-12-09.)
    const ownRoll = (loose * 0.05 * Math.sin(t * 1.3 + r.phase * 3.1) + r.lean + roll) * v.leanScale;
    const laneRoll = slot.rollNow ?? 0;
    r.bike.group.rotation.z = THREE.MathUtils.clamp(laneRoll + ownRoll, -RIDER_ROLL_CAP, RIDER_ROLL_CAP) - laneRoll;
    // The rider's body follows the bike's roll a beat late, shoulders then head (src/render/laneMass.ts).
    // (A barrel roll's own turn is left out: the body rides round with the bike, and only the lean lags.)
    if (r.leave < 0) (r.sway ??= new RiderBody()).step(dt, slot.root.rotation.z - (slot.trickNow?.roll ?? 0) + r.bike.group.rotation.z, alive ? look.riderLag : 0);
    // Changing machine on the spot: the old one shrinks away as the new one swells, with a little bounce.
    let grow = 1;
    if (r.old) {
      r.morph += dt / (r.morphTime ?? MORPH_TIME);
      const m = Math.max(0, Math.min(1, r.morph));
      // The old machine flies apart, part by part, as the new one's parts fly in and lock together
      // (or, going into hyperspace, streams away tail first as the figure of light gathers).
      // It flies apart where the rider is, in the air too: over a ramp it rides the rider's own hop (carryOldMachine).
      carryOldMachine(r.old.group, r.bike.group, r.old.spec.scale, hopSquash);
      // (the machine may have been swapped since the stream began, for one that cannot stream: it flies apart instead)
      if (r.stream && r.old.streamAway) r.old.streamAway(1 - m);
      else r.old.setAssembly(Math.max(0, 1 - m / 0.6));
      r.bike.setAssembly(Math.min(1, m / 0.92));
      grow = r.stream ? 1 : 1 + Math.sin(m * Math.PI) * 0.06;
      if (m >= 1) {
        r.bike.setAssembly(1);
        v.putBike(r.old);
        r.old = null;
        r.stream = false;
        r.morphTime = MORPH_TIME;
      }
    }
    r.bike.setTilt?.(v.tilt);
    r.bike.setGlitter?.(v.glitter);
    r.bike.tick?.(dt);
    r.bike.group.scale.setScalar(r.bike.spec.scale * grow);
    r.bike.group.scale.y *= hopSquash;
    // The rider shifts about, easing from one way of sitting to the next.
    r.shiftIn -= dt;
    if (r.want.pipe > 0 && i !== backI) {
      // No longer at the back (the pack re-formed): put the pipe away.
      r.want = { ...r.want, pipe: 0 };
    }
    if (r.shiftIn <= 0) {
      const next = nextPose(i === backI && !v.pipeInUse(r));
      r.want = next.pose;
      r.shiftIn = next.hold;
    }
    const ease = Math.min(1, dt * 3.5);
    for (const key of Object.keys(REST) as (keyof typeof REST)[]) r.pose[key]! += (r.want[key]! - r.pose[key]!) * ease;
    // A trick's pose (superman, no-hander, heel clicker): the body follows the trick a beat late with the
    // rider lag on, never so late that it is not back on the bike, wheels down, for the landing.
    const tk = slot.trickNow;
    const follow = look.riderLag > 0 ? Math.min(1, dt * 25) : 1;
    const onGround = slot.jumpT < 0;
    r.fly = onGround ? 0 : (r.fly ?? 0) + ((tk?.fly ?? 0) - (r.fly ?? 0)) * follow;
    r.hands = onGround ? 0 : (r.hands ?? 0) + ((tk?.hands ?? 0) - (r.hands ?? 0)) * follow;
    r.heels = onGround ? 0 : (r.heels ?? 0) + ((tk?.heels ?? 0) - (r.heels ?? 0)) * follow;
    const tricking = r.fly > 1e-4 || r.hands > 1e-4 || r.heels > 1e-4;
    if (tricking || (r.leave < 0 && r.sway && (r.sway.torso !== 0 || r.sway.head !== 0))) {
      // (sway and tilt roll the other way to the bike's roll: the rider is built side on, then turned)
      Object.assign(LAGGED, r.pose);
      if (r.leave < 0 && r.sway) {
        LAGGED.sway -= r.sway.torso;
        LAGGED.tilt -= r.sway.head;
      }
      LAGGED.fly = r.fly;
      LAGGED.hands = r.hands;
      LAGGED.heels = r.heels;
      // Hands off the bars: no fist in the air and no pipe on the road at the same time.
      if (r.hands > 0 || r.fly > 0) LAGGED.fist *= 1 - Math.max(r.hands, r.fly);
      if (r.hands > 0 || r.fly > 0) LAGGED.pipe *= 1 - Math.max(r.hands, r.fly);
      r.bike.setPose(LAGGED);
    } else r.bike.setPose(r.pose);
    // The pipe throws sparks only where it is on the road: not with the bike in the air (a jump, the drop off a
    // broken deck, a pack's ripple over a ramp) nor over an open drawbridge's channel, where there is no road.
    const tipX = slot.x + x + r.bike.pipeTip.x;
    const tipD = dist - (rootBack + z + r.bike.pipeTip.z);
    const flying = slot.jumpT >= 0 || (slot.leapT ?? -1) >= 0 || (slot.above ?? 0) > 0.05 || hopY > 0.05;
    if (r.pose.pipe > 0.9 && alive && !flying && Number.isFinite(v.floor(tipX, tipD))) {
      v.bursts.debris(tipX, 0.06, tipD, SPARK, 2 + Math.floor(Math.random() * 3), speed * 0.35, 0.05);
      if (Math.random() < 0.5) v.bursts.spawn(tipX, 0.1, tipD, SPARK, 1.3, 0.14);
    }
    for (let w = 0; w < 2; w++) r.bike.wheels[w].rotation.z -= (speed * dt) / r.bike.wheelRadii[w];
    r.trail.mesh.visible = alive;
    // (from the light as drawn: leaning, turned and sized with the bike, so the streak never parts from it: tailLightAt.ts)
    const light = tailLightAt(slot, r, TAIL_AT);
    r.trail.update(dist, light.x, light.y, light.z, r.bike.tailWidth * 1.15, streak);
  }
  // The pack's jump is over once its last rider has landed and settled: every jacket shows the new number.
  if (rippling && slot.packT! >= packJumpDone(packBack, speed, air)) {
    slot.packT = -1;
    slot.shown = slot.number;
    for (const r of slot.pack) {
      r.hop = undefined;
      r.airY = r.rideY ?? 0;
      r.bike.group.position.y = r.airY;
      r.bike.group.rotation.x = 0;
      v.putJacket(slot, r, slot.number);
    }
  }
  slot.reachL = reachL;
  slot.reachR = reachR;
  return depth;
}
