/**
 * The View's bikes: the pools of built bikes and lane roots (getBike, putBike, takeRoot, releaseSlot), the trails,
 * a lane's pack of riders (makeRider, setPack), and building ahead for the next era and changing to it (followEra,
 * prebuildEra, restyle, changeEra). The View keeps the state; these functions take it as `v`.
 */
import * as THREE from 'three';
import { inHyperspace, type SimState } from '../sim/sim';
import { factorise, MAX_SCORE } from '../sim/primes';
import { type Bike } from './bike';
import { aside, livePrime } from './colors';
import { makeLabel } from './labels';
import { Trail } from './trail';
import { makeGroundGlow } from './world';
import { eraAhead, nextEra, type Era } from './bikeLadder';
import { figureGlitter, figureTilt } from './lightFigure';
import { packColumns, packPlace } from './reach';
import { budgetNow, perfEnd, perfStart } from '../perf';
import { MORPH_TIME, STREAM_TIME, TILT_EASE, PREBUILD_MOST, AHEAD_MOST, POOL_EACH, POOL_KEYS, ERA_RIPPLE, type Slot, type Rider, REST, FIGURE_LEAN, AHEAD_SLICE, FORMATION_BUILD_MS } from './viewParts';
import { bikeKey, bikeForPrime, bikeForPrimeSteps, recolourBike } from './bikeBuild';
import type { View } from './view';
import { RIDER_MERGE, riderMergeSoon, unmergeRoot } from './riderMerge';

export function takeRoot(v: View) {
  const spare = v.spareRoots.pop();
  if (spare) {
    spare.root.visible = true;
    return spare;
  }
  const root = new THREE.Group();
  root.name = 'bike';
  const label = makeLabel(1.05);
  // (stretched along a long pack's length: a few segments, to lie on the road as it slopes)
  const under = makeGroundGlow(v.glowTex, 0xffffff, 2.2, 4.0, 1, 6);
  under.name = 'glow under a bike';
  root.add(label);
  v.scene.add(root, under);
  return { root, label, under };
}

export function releaseSlot(v: View, slot: Slot): void {
  for (const r of slot.pack) v.retire(r);
  slot.pack = [];
  slot.root.visible = false;
  slot.under.visible = false;
  v.spareRoots.push({ root: slot.root, label: slot.label, under: slot.under });
}

export function getBike(v: View, prime: number, head: 'random' | 'defer', era: Era = v.era): Bike {
  // (the pool's own bikes first, as they always were taken, and only then one built ahead, which stands in for a bike
  // built now: so the riders come out of the pool as they did before anything was built ahead)
  const list = v.bikePool.get(bikeKey(prime, era));
  let pooled: Bike | undefined;
  if (list?.length) {
    let i = list.length - 1;
    while (i >= 0 && v.builtAhead.has(list[i])) i--;
    pooled = list.splice(i >= 0 ? i : list.length - 1, 1)[0];
  }
  // (the one being built ahead, if it is this very bike: finished now, the rest of its build in this frame, and not a
  // second one built whole beside it)
  if (!pooled && v.aheadJob && v.aheadJob.key === bikeKey(prime, era)) {
    const job = v.aheadJob;
    v.aheadJob = null;
    pooled = aside(() => {
      for (;;) {
        const step = job.run.next();
        if (step.done) return step.value;
      }
    });
  }
  let bike = pooled;
  if (!bike) {
    const t0 = budgetNow();
    bike = bikeForPrime(prime, era, true, head === 'defer' ? null : undefined);
    v.bikeBuildSpent += budgetNow() - t0;
  }
  v.primeOfBike.set(bike, prime);
  recolourBike(bike, prime);
  // A bike from the pool was out of the scene, so the number cache may have freed its jacket's texture: put it on again.
  if (pooled) bike.setJacket(String(prime), livePrime(prime).baseColor);
  v.builtAhead.delete(bike);
  // (?ridermerge=1: the rider in a few draws, riderMerge.ts; undone before the bike is disposed)
  // (merged before the next frame is drawn, and again whenever its head changes)
  if (RIDER_MERGE) {
    riderMergeSoon(bike.group);
    if (!unmergeOnDispose.has(bike)) {
      unmergeOnDispose.add(bike);
      const { dispose, setHead } = bike;
      const group = bike.group;
      bike.dispose = () => {
        unmergeRoot(group);
        dispose.call(bike);
      };
      bike.setHead = (seed, close) => {
        setHead.call(bike, seed, close);
        riderMergeSoon(group);
      };
    }
  }
  return bike;
}
const unmergeOnDispose = new WeakSet<Bike>();

/** Hand a bike model back, ready to be used again. */
export function putBike(v: View, bike: Bike): void {
  v.builtAhead.delete(bike);
  bike.group.removeFromParent();
  bike.group.position.set(0, 0, 0);
  bike.setAssembly(1);
  bike.setPose(REST);
  bike.group.rotation.set(0, 0, 0);
  bike.group.scale.setScalar(bike.spec.scale);
  // A jumped bike's number comes off its jacket before the model is used again.
  const own = v.primeOfBike.get(bike) ?? 0;
  if (own) bike.setJacket(String(own), livePrime(own).baseColor);
  const prime = v.primeOfBike.get(bike) ?? 0;
  const key = bikeKey(prime, bike.spec.era);
  const spare = v.bikePool.get(key) ?? [];
  // A key being built ahead for (the coming era's) keeps what the prebuild wants; any other, two at most: each
  // pooled bike holds a whole bike on the graphics card (Ed's iPhone crash of 2026-12-09: 31 pooled).
  const wanted = v.prebuilding ? v.prebuildWant.find((w) => bikeKey(w.prime, w.era) === key) : undefined;
  const most = wanted ? Math.max(POOL_EACH, Math.min(PREBUILD_MOST, wanted.n)) : POOL_EACH;
  if (spare.length >= most) bike.dispose();
  else spare.push(bike);
  v.bikePool.set(key, spare);
  // Keep the pool small: forget primes that are not on the road, and eras the formation is not in.
  if (v.bikePool.size > POOL_KEYS) {
    const inUse = new Set([
      ...v.slots.map((sl) => bikeKey(sl.prime, v.era)),
      ...(v.prebuilding ? v.prebuildWant.map((w) => bikeKey(w.prime, w.era)) : []),
    ]);
    for (const [p, list] of v.bikePool) {
      if (inUse.has(p)) continue;
      list.forEach((b) => b.dispose());
      v.bikePool.delete(p);
    }
  }
}

export function takeTrail(v: View, color: THREE.Color): Trail {
  let trail = v.spareTrails.pop();
  if (!trail) {
    trail = new Trail(0xffffff);
    trail.mesh.name = 'trail';
    v.scene.add(trail.mesh);
  }
  trail.reset();
  trail.setColor(color.getHex());
  trail.mesh.visible = true;
  return trail;
}

export function dropTrail(v: View, trail: Trail): void {
  trail.mesh.visible = false;
  v.spareTrails.push(trail);
}

/** A rider has gone: hand back its models and its trail. */
export function retire(v: View, r: Rider): void {
  v.putBike(r.bike);
  if (r.old) v.putBike(r.old);
  r.old = null;
  v.dropTrail(r.trail);
}

export function makeRider(v: View, slot: { root: THREE.Group }, prime: number, k: number, n: number, pop: number): Rider {
  const bike = v.getBike(prime, 'defer');
  const head = Math.floor(Math.random() * 1e9);
  bike.setHead(head);
  const at = packPlace(k, n, bike.spec.scale, v.lane / v.t.laneWidth, packColumns(prime, bike.spec.scale, v.lane / v.t.laneWidth));
  slot.root.add(bike.group);
  return {
    bike, ox: at.x, oz: at.z, pop, leave: -1, old: null, morph: 1,
    trail: v.takeTrail(livePrime(prime).color), phase: Math.random() * 100,
    pose: { ...REST }, want: { ...REST }, shiftIn: Math.random() * 2, head,
    lag: 0, lagSpeed: 0, hold: 0, lean: 0, apart: 0, jacket: String(prime),
  };
}

/**
 * Bring a lane's pack to n bikes of a prime.
 * - Bikes already there stay; if the prime has changed, each changes into the new machine where it is.
 * - Extra ones ride up from behind.
 * - Surplus ones drop back, or wipe out if the pack was hit.
 */
export function setPack(v: View, slot: Slot, prime: number, n: number, hit: boolean, state: SimState): void {
  const staying = slot.pack.filter((r) => r.leave < 0);
  // (what this pack was still waiting for from an earlier change stays if it is for this prime and count; else dropped)
  v.deferredBikes = v.deferredBikes.filter((d) => d.slot !== slot || (d.prime === prime && d.n === n));
  const waiting = (k: number) => v.deferredBikes.some((d) => d.slot === slot && d.rider === null && d.k === k);
  if (prime !== slot.prime) {
    // (the front rider at once; the others as the frame's budget allows, the rest in the frames after: deferBike)
    staying.slice(0, n).forEach((r, i) => {
      if (i > 0 && !v.mayGetBike(prime)) v.deferredBikes.push({ slot, prime, rider: r, k: i, n });
      else changeMachine(v, slot, r, prime);
    });
  }
  for (let k = staying.length; k < n; k++) {
    if (waiting(k)) continue;
    if (k > 0 && !v.mayGetBike(prime)) v.deferredBikes.push({ slot, prime, rider: null, k, n });
    else slot.pack.push(v.makeRider(slot, prime, k, n, 0));
  }
  for (let k = staying.length - 1; k >= n; k--) {
    const r = staying[k];
    if (hit) {
      slot.pack.splice(slot.pack.indexOf(r), 1);
      v.wreckRider(slot, r, state, r.ox >= 0 ? 1 : -1);
    } else r.leave = 0;
  }
  slot.prime = prime;
  slot.power = n;
  slot.bike = slot.pack.find((r) => r.leave < 0)!.bike;
}

/** A rider changes into the machine of `prime` where it rides, the old one flying apart as the new one flies together. */
function changeMachine(v: View, slot: Slot, r: Rider, prime: number): void {
  if (r.old) v.putBike(r.old);
  r.old = r.bike;
  r.old.setAssembly(1);
  r.morph = 0;
  r.bike = v.getBike(prime, 'defer');
  r.jacket = String(prime);
  r.bike.setHead(r.head);
  r.bike.setAssembly(0);
  slot.root.add(r.bike.group);
  r.trail.setColor(livePrime(prime).color.getHex());
}

/**
 * Whether a bike for `prime` (in the formation's era) may be had this frame: one waits in the pool or is being built
 * ahead, or the frame has spent less than FORMATION_BUILD_MS building bikes whole (question 701: Ed's iPhone built 18
 * at one change, 94 ms in one frame). Always behind the loading screen (the rehearsal) and on a fresh formation.
 */
export function mayGetBike(v: View, prime: number): boolean {
  if (v.obstacles.unbudgeted || v.bikeBuildSpent < FORMATION_BUILD_MS) return true;
  const key = bikeKey(prime, v.era);
  return !!v.bikePool.get(key)?.length || v.aheadJob?.key === key;
}

/**
 * The formation's bikes left from earlier frames (setPack), in the order they were left, as many as this frame may have:
 * a rider changes machine (the change ripples on along the pack) or rides up into its place. One no longer wanted (its
 * pack gone, changed again, the rider leaving) is dropped. Called each frame before the formation is matched to the
 * number; the frame's spending starts again here.
 */
export function catchUpBikes(v: View): void {
  v.bikeBuildSpent = 0;
  if (!v.deferredBikes.length) return;
  const left: typeof v.deferredBikes = [];
  for (const d of v.deferredBikes) {
    const live = v.slots.includes(d.slot) && d.slot.prime === d.prime && d.slot.power === d.n;
    if (!live || (d.rider && (d.rider.leave >= 0 || !d.slot.pack.includes(d.rider)))) continue;
    if (left.length || !v.mayGetBike(d.prime)) {
      left.push(d);
      continue;
    }
    if (d.rider) changeMachine(v, d.slot, d.rider, d.prime);
    else d.slot.pack.push(v.makeRider(d.slot, d.prime, d.k, d.n, 0));
  }
  v.deferredBikes = left;
}

/**
 * The era follows the whole number (Ed, 2026-12-08, question 496): when it changes, every bike of the
 * formation changes machine together where it rides, the old one flying apart as the new one flies
 * together (the change of machine on a swipe), each rider a beat after the one nearer the middle so the
 * change ripples across rather than popping. A number hovering at a boundary never flickers (nextEra).
 */
export function followEra(v: View, state: SimState, dt: number): void {
  v.numberEra = nextEra(state.score, v.numberEra);
  v.obstacles.era = v.numberEra;
  // In hyperspace the bikes fade out and the riders are figures of light (Ed, question 497): from the moment
  // the formation's front crosses into the strip until it leaves it, and so never flickering.
  v.era = inHyperspace(state, state.dist) ? 'figure' : v.numberEra;
  // How far the figures lean: by the number, eased (no jumps).
  v.tilt += (figureTilt(state.score) - v.tilt) * Math.min(1, dt / TILT_EASE);
  // Figures of light hardly lean into a lane change (Ed, 2026-12-09: "Light riders should hardly lean at all when
  // changing lane"): every lane-change roll is scaled by FIGURE_LEAN while they are figures, eased in and out.
  v.leanScale += ((v.era === 'figure' ? FIGURE_LEAN : 1) - v.leanScale) * Math.min(1, dt * 3);
  // and how far past flat they have turned into streams of glittering light
  v.glitter += (figureGlitter(state.score) - v.glitter) * Math.min(1, dt / TILT_EASE);
}

/**
 * As the number nears an era's boundary (bikeLadder.ts eraAhead), build that era's bikes for the
 * formation's primes ahead of time, one a frame and only with room in the frame's build budget, so the
 * change itself takes them from the pool rather than building the whole formation in one frame. And at any
 * number, the bikes of the number one swipe up, AHEAD_MOST of them at most:
 * every change of number used to build its new primes' bikes in the frame of the swipe, 60 to 145 ms on Ed's
 * laptop (2026-12-15, question 657).
 */
export function prebuildEra(v: View, state: SimState, changed = false): void {
  v.prebuildSpent = 0;
  // In hyperspace: the bikes the riders will re-form into as they leave it, in the number's era.
  const era = v.era === 'figure' ? v.numberEra : eraAhead(state.score, v.era);
  // A jumped formation (a bike carrying a number its machine is not) is usually refactored next, a swipe up and
  // down that puts every bike back into its primes: those machines are built ahead too, so a long pack of 2s
  // (Ed's 4^16 refactored to 2^32, 2026-12-10) does not build every rider in the frame of the swipe.
  const refactor = v.era !== 'figure' && v.slots.some((sl) => sl.jumped);
  // (in hyperspace a swipe brings figures of light, built at once: they are cheap)
  const ahead = v.era !== 'figure';
  v.prebuilding = !!era || refactor || ahead;
  if (!v.prebuilding || !state.alive) return;
  // What to have ready: the formation's own primes in the coming era, and the bikes of the numbers one
  // swipe either way in the era each would bring (across a boundary every prime changes: 99 to 100).
  if (v.prebuildKey !== `${state.score}/${v.era}/${era}/${refactor}/${v.bikesHidden}`) {
    v.prebuildKey = `${state.score}/${v.era}/${era}/${refactor}/${v.bikesHidden}`;
    const want = new Map<string, { prime: number; era: Era; n: number; ahead?: boolean }>();
    const add = (prime: number, e: Era, n: number, ahead = false) => {
      const key = bikeKey(prime, e);
      const had = want.get(key);
      want.set(key, { prime, era: e, n: Math.max(n, had?.n ?? 0), ahead: ahead && (!had || !!had.ahead) });
    };
    // On the title card no bikes ride yet: the starting number's own are built now, so the frame Play is pressed takes
    // them from the pool (Ed, 2026-12-15, question 663: the first seconds after Play; that frame built its bike itself).
    if (v.bikesHidden && v.era !== 'figure') for (const f of state.factors) add(f.jumpedFrom ?? f.p, v.era, f.e);
    if (era) {
      for (const slot of v.slots) add(slot.prime, era, slot.power);
      for (const next of [state.score + 1, state.score - 1]) {
        // (in hyperspace a swipe brings figures of light, built at once: they are cheap)
        if (v.era === 'figure') continue;
        const e = nextEra(next, v.era);
        if (e === v.era || next < 2 || next > MAX_SCORE) continue;
        for (const f of factorise(next)) add(f.p, e, f.e);
      }
    }
    // (the refactored formation: the number's own primes, in the era it is in; those already ridden need no more)
    if (refactor) {
      const e = nextEra(state.score, v.era);
      for (const f of factorise(state.score)) {
        const riding = v.slots.filter((sl) => !sl.jumped && sl.prime === f.p && e === v.era).reduce((c, sl) => c + sl.power, 0);
        if (f.e > riding) add(f.p, e, f.e - riding);
      }
    }
    // (the number one swipe up, the way most swipes go, in the era it would bring: its primes past what the formation
    // already rides in that era, which stays as it is, and no more than AHEAD_MOST bikes; one swipe down builds at
    // the change, as before)
    if (ahead) {
      let room = AHEAD_MOST;
      for (const next of [state.score + 1]) {
        if (next < 2 || next > MAX_SCORE) continue;
        const e = nextEra(next, v.era);
        for (const f of factorise(next)) {
          const riding = e === v.era ? v.slots.filter((sl) => !sl.jumped && sl.prime === f.p).reduce((c, sl) => c + sl.power, 0) : 0;
          const n = Math.min(room, f.e - riding);
          if (n <= 0) continue;
          add(f.p, e, n, true);
          room -= n;
        }
      }
    }
    v.prebuildWant = [...want.values()];
  }
  // (never in the frame the formation changed: that frame has built or fetched its own bikes already)
  if (changed || v.buildRoom() < 1) return;
  // A bike under way: a few milliseconds more of it this frame (bike.ts, buildBikeSteps). Built whole in one frame, a
  // bike ahead was 10 to 20 ms of it, the commonest of the slow frames (issue #494).
  if (!v.aheadJob) {
    for (const w of v.prebuildWant) {
      const key = bikeKey(w.prime, w.era);
      const pool = v.bikePool.get(key) ?? [];
      if (pool.length >= Math.min(PREBUILD_MOST, w.n)) continue;
      // (head-less, as a bike built at the change is: the rider takes its own head when it rides, getBike and makeRider)
      v.aheadJob = { key, prime: w.prime, ahead: !!w.ahead, run: bikeForPrimeSteps(w.prime, w.era, true, null) };
      break;
    }
  }
  // (begun in the frame it is chosen, as when it was built whole: a bike takes the next paint as its build begins, and
  // the paints go round in the order the builds begin)
  if (v.aheadJob) {
    const job = v.aheadJob;
    const t0 = budgetNow();
    const p0 = perfStart();
    // (all of it aside: nothing drawn on the run's random numbers, so what is on the screen is as without it)
    const bike = aside(() => {
      for (;;) {
        const step = job.run.next();
        if (step.done) {
          recolourBike(step.value, job.prime);
          return step.value;
        }
        if (budgetNow() - t0 >= AHEAD_SLICE) return null;
      }
    });
    perfEnd(p0, 'bike ahead');
    v.prebuildSpent = budgetNow() - t0;
    if (!bike) return;
    v.aheadJob = null;
    if (job.ahead) v.builtAhead.add(bike);
    v.primeOfBike.set(bike, job.prime);
    const pool = v.bikePool.get(job.key) ?? [];
    pool.push(bike);
    v.bikePool.set(job.key, pool);
    return;
  }
}

/**
 * Every rider still on a machine of another era changes into this era's, where it rides (a rider whose
 * prime changed at the same swipe already has: syncFormation builds new bikes in the new era).
 */
export function restyle(v: View): void {
  let k = 0;
  for (const slot of v.slots) {
    for (const r of slot.pack) {
      if (r.leave >= 0 || r.bike.spec.era === v.era || r.eraWait !== undefined) continue;
      // (each rider a beat after the one before, ERA_RIPPLE apart: its machine changes, and is built, at its turn)
      r.eraWait = ERA_RIPPLE * k++;
      if (r.eraWait <= 0) v.changeEra(slot, r);
    }
  }
}

/** A rider's turn has come: its machine changes into this era's where it rides, the old one flying apart. */
export function changeEra(v: View, slot: Slot, r: Rider): void {
  r.eraWait = undefined;
  if (r.leave >= 0 || r.bike.spec.era === v.era) return;
  if (r.old) v.putBike(r.old);
  r.old = r.bike;
  r.old.setAssembly(1);
  // Into hyperspace each machine streams away into light, tail first, over about a second, as the
  // rider gathers out of light; out of it the machine flies together round the rider.
  r.morphTime = v.era === 'figure' ? STREAM_TIME : MORPH_TIME;
  r.stream = v.era === 'figure' && !!r.old.streamAway;
  r.morph = 0;
  r.bike = v.getBike(slot.prime, 'defer');
  r.bike.setHead(r.head);
  r.bike.setAssembly(0);
  // (a new bike wears its own prime: a jumped bike's number goes back on)
  const wore = r.jacket;
  r.jacket = String(slot.prime);
  if (wore !== r.jacket) v.putJacket(slot, r, slot.shown);
  slot.root.add(r.bike.group);
  const front = slot.pack.find((x) => x.leave < 0);
  if (front) slot.bike = front.bike;
}
