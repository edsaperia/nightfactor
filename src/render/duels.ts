/**
 * Duels (Ed, 2026-12-10: "The obvious extension with our mechs (and other things like tanks!) is to have ones that are
 * fighting each other while you drive past them; simple scripted setpiece attacks, nothing fancy, they hit or shoot
 * each other, block attacks, etc ... They don't all need to be fighting when we see them"). Drawing only: nothing here
 * touches the rules, the hit-boxes, where anything stands or the seeded runs (no Math.random).
 *
 * Each frame the obstacles hand over the live mechs and tanks on the road (`Fighter`: where each stands, its scale and
 * what its model says about fighting, `Model.fight`). Neighbours pair up: within `REACH_ALONG` metres of each other
 * along the road when either has a gun (`MELEE_ALONG` when both fight hand to hand) and three lanes across (never side
 * by side in neighbouring lanes, where their shoulders already meet), chosen from their ids (a share of the pairs, `share`,
 * `look.duels`); a pair stays a pair while both stand. A tank only fights what its turret can turn to face within
 * `DUEL_TANK_REACH`. Some pairs are already fighting when they come into view; the rest start as you come within 110
 * to 210 m, easing in over most of a second.
 *
 * Each fighter's row of the duel table (motion.ts `Duel`) turns its torso or turret toward its opponent and gives it
 * its beat; the shader does the rest. The flashes are the impact effects' own (bursts.ts), small: a muzzle flash as
 * a shot leaves, sparks where a blow or a shot lands. The tracers are one instanced draw (`DuelFx`) in the same
 * material as the debris, so no new shader. Nothing is drawn across an open lane at ride height: a tracer is drawn
 * only where it is 3 m or more above the road, a tank's muzzle flash only over its own lane (or above 2.5 m), the
 * sparks of a blow 3 m up or more and those on a tank within its own lane.
 *
 * Crossfire (Ed, 2026-12-13: "I'd also like to see tanks and mechs shoot from their guns occasionally ... Crossfire
 * between machines only, not at you ... Machines can hit each other but not other scenery"): an armed machine (a tank, a
 * gunner mech) that is not already fighting is paired, a share `cross` of the time, with the nearest machine it can
 * shoot at: on the road across the rows, between the road and beside it, or across the road between two beside it (never
 * two on the same side). Its gun swings onto its target over about a second, fires (the kick, the flash and a puff of
 * smoke, the tracer or lobbed shell), and the target jolts and sparks; then the other answers, if it has a gun. A
 * crossfire pair's beat is long (`CROSS_PER`), so each fires every four to six seconds. Shots go from one machine to
 * another and land on it, never at the riders nor at anything else. The same table, flashes and tracers as the duels.
 */
import * as THREE from 'three';
import type { Fight } from './obstacleModels';
import { DUEL_FIRE, DUEL_HIT, DUEL_SLOTS, DUEL_TANK_REACH, duelBeat, duelTwist, emptyDuels, type Duel, type DuelTable } from './motion';

/**
 * A live mech or tank, as drawn this frame: where its model stands (world), its scale, its fight. A road fighter is an
 * obstacle's (its id the obstacle's); a fighter beside the road (`beside`) is scenery (roadside.ts: a scene's mech, or the
 * opponent a road fighter is given), turned about the upright by `turn` (its group's rotation), and fights only the
 * `partner` it is given. Any two fighters whose `partner` names the other fight each other whatever stands near them:
 * the hook for scenes that stage their own fights (`Obstacles.fight`, a scenery holder's `fid` and `partner`).
 */
export interface Fighter {
  id: number;
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  fight: Fight;
  turn?: number;
  beside?: boolean;
  partner?: number;
  /**
   * only a target for crossfire (a big machine on the road that cannot fight: artillery, a carrier, a crawler, a two-lane
   * mech): it is shot at, sparks and stands as it is, and never fights or fires
   */
  target?: boolean;
}

/** A target-only fighter's fight (`Fighter.target`): hit at `chest` (its model's frame), low and boxy as a vehicle is. */
export function targetFight(chestY: number): Fight {
  return { kind: 'tank', gun: false, pivot: [0, 0, 0], front: -Math.PI / 2, muzzle: [0, chestY, 0], chest: [0, chestY, 0] };
}

/**
 * How far apart along the road two fighters may be (m), and across (m: three lanes and a little), when either has a
 * gun (a tank, Longbow, Hailstorm); two that fight hand to hand must be within `MELEE_ALONG` along. Live mechs and tanks
 * are few on the road (fewer than one in view on average, even in the millions) and the rows that hold them stand
 * about 100 m apart, so two seldom stand within 30 m: gun fights reach across a row.
 */
export const REACH_ALONG = 130;
export const REACH_ACROSS = 9.6;
/** A road fighter and an opponent beside the road: how far apart along the road and across it (m). */
export const BESIDE_ALONG = 90;
export const BESIDE_ACROSS = 60;
/**
 * Two fighters both beside the road (a roadside scene's pair, a river standoff's lines across the water: roadside.ts):
 * how far apart along the road they may be (m), across a river crossing's 300 m of water and its quays.
 */
export const SCENE_ALONG = 400;
const MELEE_ALONG = 24;
/** Closer than this along the road, two fighters must be at least this far apart across (m): two lanes, not one. */
const SIDE_ALONG = 6;
const SIDE_ACROSS = 5;
/** A fist reaches its opponent within this (m); further off a hand-to-hand fighter only feints. */
const MELEE = 14;
/** No tracer is drawn lower than this above the road (m), nor a blow's sparks. */
export const TRACER_FLOOR = 3;
/** Fights nearer than this ahead (m) make their flashes and tracers; nearer than `HEARD`, their sounds. */
const SEEN = 240;
const HEARD = 110;
/** the tracers drawn at once at most */
const TRACERS = 48;
/** A crossfire pair's beat (s): its least, and how much longer its hash may make it (each fires once a beat). */
const CROSS_PER = 8;
const CROSS_MORE = 4;
/** A crossfire pair is made only once the nearer of the two is this near ahead (m), within the flashes' reach. */
const CROSS_SEEN = 220;
/** Crossfire's reach along the road (m): a gun reaches further than a duel's pair stands apart, on the road and to beside it. */
const CROSS_ALONG = 200;
const CROSS_BESIDE_ALONG = 160;
/** How big the flashes are, and how thick the tracers (m): seen at phone size from 100 m and more (Ed, 2026-12-13). */
const FLASH = { tank: 5.5, mech: 4.5, sparks: 5, smoke: 7, tracer: 0.7, burst: 0.5 };

interface Pair {
  a: number;
  b: number;
  off: number;
  per: number;
  /** already fighting when it came into view */
  already: boolean;
  /** how far ahead (m) it starts fighting, if not already */
  at: number;
  /** how far in the fight, 0 to 1 (eased when handed to the shader) */
  e: number;
  /** staged (a partner given): fights whatever the share's pick */
  forced: boolean;
  /** crossfire (`Duels.cross`): a long beat, guns only */
  cross: boolean;
  /** crossfire: the one that cannot shoot back (no gun, or a turret that cannot turn to the other), if either */
  quiet?: number;
}

/** A shot in flight: from and to in road coordinates (x, height, distance along the road), over a time, lobbed or not. */
interface Shot {
  from: [number, number, number];
  to: [number, number, number];
  ground: number;
  t0: number;
  t1: number;
  lob: number;
}

/** A well-mixed hash of two whole numbers, 0 to 1 (picks never touch Math.random). */
export function pairHash(a: number, b: number, salt = 0): number {
  let h = (Math.imul(Math.min(a, b) | 0, 0x9e3779b1) ^ Math.imul(Math.max(a, b) | 0, 0x85ebca77) ^ Math.imul(salt + 1, 0xc2b2ae3d)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const wrap = (x: number): number => Math.atan2(Math.sin(x), Math.cos(x));
const sstep = (x: number): number => {
  const u = Math.min(1, Math.max(0, x));
  return u * u * (3 - 2 * u);
};

/** Where a point of a fighter's model (its own frame) is in the world, turned about its pivot by `yaw` (the motion's sense). */
export function fighterPoint(f: Fighter, p: readonly number[], yaw = 0): [number, number, number] {
  const [px, , pz] = f.fight.pivot;
  const dx = p[0] - px;
  const dz = p[2] - pz;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const lx = (px + dx * c + dz * s) * f.sx;
  const lz = (pz + dz * c - dx * s) * f.sz;
  // Its group's own turn about the upright (scenery; three.js's rotation.y, the motion's sense).
  const C = Math.cos(f.turn ?? 0);
  const S = Math.sin(f.turn ?? 0);
  return [f.x + lx * C + lz * S, f.y + p[1] * f.sy, f.z + lz * C - lx * S];
}

/** The turn (the motion's sense) that faces a fighter's front toward a point in the world. */
export function yawToward(f: Fighter, at: readonly number[]): number {
  const wx = at[0] - f.x;
  const wz = at[2] - f.z;
  const C = Math.cos(f.turn ?? 0);
  const S = Math.sin(f.turn ?? 0);
  const x = (wx * C - wz * S) / f.sx - f.fight.pivot[0];
  const z = (wz * C + wx * S) / f.sz - f.fight.pivot[2];
  return wrap(f.fight.front - Math.atan2(z, x));
}

/** Can these two fight (where they stand, and a tank's turret able to turn to the other)? */
export function canDuel(f: Fighter, g: Fighter): boolean {
  if (!inReach(f, g)) return false;
  for (const [s, o] of [[f, g], [g, f]] as const) if (!canAim(s, o)) return false;
  return true;
}

/** Whether `s` can turn its gun or torso onto `o` (a tank's turret only so far: `DUEL_TANK_REACH`). */
function canAim(s: Fighter, o: Fighter): boolean {
  return s.fight.kind !== 'tank' || Math.abs(yawToward(s, fighterPoint(o, o.fight.chest))) <= DUEL_TANK_REACH;
}

/** Whether two fighters stand near enough, and far enough apart, to fight (whichever can aim); `cross`: crossfire's reach. */
function inReach(f: Fighter, g: Fighter, cross = false): boolean {
  const pf = fighterPoint(f, f.fight.pivot);
  const pg = fighterPoint(g, g.fight.pivot);
  const along = Math.abs(pf[2] - pg[2]);
  const across = Math.abs(pf[0] - pg[0]);
  if (f.beside || g.beside) {
    // A road fighter and one beside the road: a gun fight across the roadside, never two hand-to-hand fighters.
    if (!f.fight.gun && !g.fight.gun) return false;
    if (along > (f.beside && g.beside ? SCENE_ALONG : cross ? CROSS_BESIDE_ALONG : BESIDE_ALONG) || across > BESIDE_ACROSS) return false;
  } else {
    if (along > (cross ? CROSS_ALONG : f.fight.gun || g.fight.gun ? REACH_ALONG : MELEE_ALONG) || across > REACH_ACROSS) return false;
    if (along < SIDE_ALONG && across < SIDE_ACROSS) return false;
  }
  return true;
}

/**
 * Can `f` (armed) shoot at `g` across the crossfire's reach: as `canDuel`, but never two beside the road on the same side
 * (a shot along the roadside would cross whatever stands there), and only a fighter with a gun shoots.
 */
export function canCross(f: Fighter, g: Fighter): boolean {
  if (!f.fight.gun) return false;
  if (f.beside && g.beside && Math.sign(f.x) === Math.sign(g.x)) return false;
  // (only the shooter need turn to its target: a target that cannot answer takes the shots and jolts)
  return inReach(f, g, true) && canAim(f, g);
}

/** Sounds of a fight: a shot, a blow on armour, a blow blocked. */
export type DuelSound = 'shot' | 'thud' | 'clang';

/** The flashes a fight makes (bursts.ts's `spawn`, in road coordinates: across, height above the road, along). */
export type Flash = (x: number, y: number, d: number, color: THREE.Color, size: number, life: number) => void;

const MUZZLE = new THREE.Color(1.0, 0.86, 0.66);
const SMOKE = new THREE.Color(0.32, 0.3, 0.28);
const SPARKS = new THREE.Color(0.75, 0.88, 1.0);
const TRACER = new THREE.Color(2.2, 1.95, 1.6);

/**
 * The tracers: one instanced draw of thin boxes, each a streak along a shot's path, in the debris's material
 * (bursts.ts: an instanced MeshBasicMaterial, white, coloured per instance), so the same shader program.
 */
export class DuelFx {
  readonly mesh: THREE.InstancedMesh;
  private used = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private static readonly Z = new THREE.Vector3(0, 0, 1);
  private static readonly HIDE = new THREE.Matrix4().makeScale(0, 0, 0);

  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), TRACERS);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'duel tracers';
    for (let i = 0; i < TRACERS; i++) {
      this.mesh.setMatrixAt(i, DuelFx.HIDE);
      this.mesh.setColorAt(i, TRACER);
    }
    this.mesh.count = 0;
  }

  /** Start a frame's streaks. */
  begin(): void {
    this.used = 0;
  }

  /** A streak from a to b (world), `width` thick. */
  streak(a: readonly number[], b: readonly number[], width: number): void {
    if (this.used >= TRACERS) return;
    this.dir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = this.dir.length();
    if (len < 1e-3) return;
    this.q.setFromUnitVectors(DuelFx.Z, this.dir.divideScalar(len));
    this.v.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    this.s.set(width, width, len);
    this.m.compose(this.v, this.q, this.s);
    this.mesh.setMatrixAt(this.used++, this.m);
  }

  /** Finish the frame: draw only the streaks made. */
  end(): void {
    this.mesh.count = this.used;
    this.mesh.visible = this.used > 0;
    if (this.used) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** The pairs, the duel table for the shader, and the fights' flashes, tracers and sounds. */
export class Duels {
  readonly table: DuelTable = emptyDuels();
  readonly fx = new DuelFx();
  /** the share of the pairs that fight (`look.duels`: 0 none) */
  share = 0.35;
  /** the share of the armed machines' other neighbours they trade shots with (`look.crossfire`: 0 none) */
  cross = 0;
  /** where the flashes go (the view's impact effects), and the sounds */
  flash: Flash | null = null;
  onSound: ((kind: DuelSound, level: number) => void) | null = null;
  private pairs = new Map<number, Pair>();
  private shots: Shot[] = [];
  private lastSound = -1;
  private byId = new Map<number, Fighter>();
  private order: Fighter[] = [];
  private rows: { f: Fighter; o: Fighter; p: Pair; role: number; ahead: number }[] = [];

  /** The pairs fighting now, as [id, id] (for tests and the debug line). */
  get fighting(): [number, number][] {
    const out: [number, number][] = [];
    for (const [id, p] of this.pairs) if (id === p.a) out.push([p.a, p.b]);
    return out;
  }

  /** Forget every pair (a new run). */
  clear(): void {
    this.pairs.clear();
    this.shots.length = 0;
    this.table.n.value = 0;
  }

  /**
   * Pair the fighters, fill the table and make this frame's effects. `t` is the motion's clock (uMoveTime), `dist` how
   * far the riders have come (road distance = dist - z).
   */
  update(fighters: readonly Fighter[], t: number, dt: number, dist: number): void {
    this.byId.clear();
    for (const f of fighters) this.byId.set(f.id, f);
    // Pairs end when either is gone (smashed, passed, or no longer a live fighter) or the share is turned down.
    for (const [id, p] of this.pairs) {
      const off = p.cross ? pairHash(p.a, p.b, 7) >= this.cross : (!p.forced && pairHash(p.a, p.b) >= this.share) || this.share <= 0;
      if (!this.byId.has(p.a) || !this.byId.has(p.b) || off) this.pairs.delete(id);
    }
    // New pairs: nearest first, each with its nearest free neighbour that can fight it and whose pair is picked.
    this.order.length = 0;
    for (const f of fighters) if (!this.pairs.has(f.id)) this.order.push(f);
    this.order.sort((a, b) => b.z - a.z || a.id - b.id);
    // Staged pairs first: a fighter given a partner fights it, if both are here (and the share is not 0).
    if (this.share > 0) for (const f of this.order) {
      if (this.pairs.has(f.id) || f.partner === undefined) continue;
      const g = this.byId.get(f.partner);
      if (!g || this.pairs.has(g.id) || !canDuel(f, g)) continue;
      this.pair(f.id, g.id, true);
    }
    for (const f of this.order) {
      // (Scenery fights only the partner it is given.)
      if (f.beside) continue;
      if (this.pairs.has(f.id)) continue;
      let best: Fighter | null = null;
      let bestD = Infinity;
      if (f.target) continue;
      for (const g of this.order) {
        if (g === f || g.beside || g.target || this.pairs.has(g.id) || pairHash(f.id, g.id) >= this.share || !canDuel(f, g)) continue;
        const d = Math.hypot(g.x - f.x, g.z - f.z);
        if (d < bestD || (d === bestD && best && g.id < best.id)) {
          best = g;
          bestD = d;
        }
      }
      if (!best) continue;
      this.pair(f.id, best.id, false);
    }
    // Crossfire: an armed machine still free, with the nearest free machine it can shoot at, a share of the time.
    // (made only within sight, `CROSS_SEEN` ahead, so its first shot, soon after, is seen)
    if (this.cross > 0) for (const f of this.order) {
      if (this.pairs.has(f.id) || !f.fight.gun || f.target) continue;
      let best: Fighter | null = null;
      let bestD = Infinity;
      for (const g of this.order) {
        if (g === f || this.pairs.has(g.id) || -Math.max(f.z, g.z) > CROSS_SEEN || pairHash(f.id, g.id, 7) >= this.cross || !canCross(f, g)) continue;
        const d = Math.hypot(g.x - f.x, g.z - f.z);
        if (d < bestD || (d === bestD && best && g.id < best.id)) {
          best = g;
          bestD = d;
        }
      }
      if (best) this.pair(f.id, best.id, false, true, best.fight.gun && canCross(best, f) ? undefined : best.id, t, f.id);
    }
    // Their rows: the nearest pairs first, as many as the table holds.
    this.rows.length = 0;
    for (const [id, p] of this.pairs) {
      if (id !== p.a) continue;
      const fa = this.byId.get(p.a)!;
      const fb = this.byId.get(p.b)!;
      const ahead = -Math.max(fa.z, fb.z);
      if (!p.already && ahead <= p.at) p.e = Math.min(1, p.e + dt / 0.7);
      this.rows.push({ f: fa, o: fb, p, role: 0, ahead }, { f: fb, o: fa, p, role: 1, ahead });
    }
    this.rows.sort((r, s) => r.ahead - s.ahead || r.p.a - s.p.a || r.role - s.role);
    const n = Math.min(this.rows.length, DUEL_SLOTS);
    const A = this.table.a.value;
    const B = this.table.b.value;
    for (let i = 0; i < n; i++) {
      const { f, o, p, role } = this.rows[i];
      const yaw = yawToward(f, fighterPoint(o, o.fight.chest));
      const far = f.fight.kind === 'mech' && !f.fight.gun && Math.hypot(o.x - f.x, o.z - f.z) > MELEE;
      A.set([f.x, f.y, f.z, yaw], i * 4);
      // (the quiet one of a crossfire pair only half turns to it, and never fires: effects)
      B.set([p.off, p.per, role + (far ? 2 : 0), sstep(p.e) * (p.quiet === f.id ? 0.4 : 1)], i * 4);
    }
    this.table.n.value = n;
    this.effects(t, dt, dist, n);
  }

  /** Pair two fighters: their beat and whether they are already fighting, from their ids. */
  private pair(x: number, y: number, forced: boolean, cross = false, quiet?: number, t = 0, first?: number): void {
    const [a, b] = x < y ? [x, y] : [y, x];
    // (crossfire: already trading shots when made, within sight, on its long beat)
    const already = cross || pairHash(a, b, 1) < 0.45;
    const per = cross ? CROSS_PER + CROSS_MORE * pairHash(a, b, 3) : 2.6 + pairHash(a, b, 3);
    const at = cross ? 140 + 90 * pairHash(a, b, 4) : 110 + 100 * pairHash(a, b, 4);
    // (crossfire: the shooter's first shot 0.6 to 1.6 s after the pair is made, its gun swinging round meanwhile: at
    // speed a pair is in range only a few seconds, less than its long beat)
    let off = pairHash(a, b, 2) * 10;
    if (cross) {
      const half = first === b ? 0.5 : 0;
      off = (((half + DUEL_FIRE / 2) * per - 0.6 - pairHash(a, b, 5) - t) % per + per) % per;
    }
    const p: Pair = { a, b, off, per, already, at, e: already ? 1 : 0, forced, cross, quiet };
    this.pairs.set(a, p);
    this.pairs.set(b, p);
  }

  /** This frame's flashes, tracers and sounds, from where each fighter is in its beat now and a frame ago. */
  private effects(t: number, dt: number, dist: number, n: number): void {
    this.fx.begin();
    if (dt > 0) for (let i = 0; i < n; i++) {
      const { f, o, p, role, ahead } = this.rows[i];
      const eng = sstep(p.e);
      if (eng < 0.6 || ahead > SEEN || ahead < 4 || p.quiet === f.id) continue;
      const d: Duel = { yaw: 0, off: p.off, per: p.per, role, eng };
      const now = duelBeat(t, d).atk;
      const was = duelBeat(t - dt, d).atk;
      if (now < 0 || was < 0 || was > now) continue;
      const yaw = this.table.a.value[i * 4 + 3];
      const ground = (f.y + o.y) / 2;
      const target = fighterPoint(o, o.fight.chest);
      const far = this.table.b.value[i * 4 + 2] >= 2;
      if (f.fight.gun && was < DUEL_FIRE && now >= DUEL_FIRE) {
        // The shot: a flash at the muzzle, its tracer (a shell lobbed over the road by a tank, a burst from a mech's shoulder).
        const turn = f.fight.kind === 'tank' ? Math.min(DUEL_TANK_REACH, Math.max(-DUEL_TANK_REACH, yaw)) : yaw + duelTwist(now);
        const m = fighterPoint(f, f.fight.muzzle, turn);
        const high = m[1] - f.y >= 2.5;
        if (high || Math.abs(m[0] - f.x) <= 1.2) {
          this.flash?.(m[0], m[1] - f.y, dist - m[2], MUZZLE, f.fight.kind === 'tank' ? FLASH.tank : FLASH.mech, 0.2);
          // (and a puff of smoke from the gun)
          this.flash?.(m[0], m[1] - f.y, dist - m[2], SMOKE, FLASH.smoke, 0.9);
        }
        const flight = ((DUEL_HIT - DUEL_FIRE) * p.per) / 2;
        const rounds = f.fight.kind === 'tank' ? 1 : 3;
        for (let r = 0; r < rounds; r++) {
          const t0 = t + r * 0.06;
          this.shots.push({ from: [m[0], m[1], dist - m[2]], to: [target[0], target[1], dist - target[2]], ground, t0, t1: t0 + flight, lob: f.fight.kind === 'tank' ? Math.max(3.5, 0.2 * Math.hypot(target[0] - m[0], target[2] - m[2])) : 0.4 });
        }
        if (ahead < HEARD) this.sound('shot', ahead);
      }
      if (was < DUEL_HIT && now >= DUEL_HIT && !(far && !f.fight.gun)) {
        // Where it lands: on the opponent's chest (a shot), or where a fist meets it, a little toward the striker.
        const hit = f.fight.gun ? target : [target[0] + (f.x - o.x) * 0.25, target[1], target[2] + (f.z - o.z) * 0.25];
        let y = hit[1] - o.y;
        let x = hit[0];
        if (o.fight.kind === 'tank') x = o.x + Math.max(-0.6, Math.min(0.6, x - o.x));
        else y = Math.max(y, TRACER_FLOOR + 0.2);
        this.flash?.(x, y, dist - hit[2], SPARKS, f.fight.gun ? FLASH.sparks : 2.8, 0.3);
        if (ahead < HEARD) this.sound(f.fight.gun ? 'thud' : pairHash(p.a, p.b, Math.floor((t + p.off) / p.per)) < 0.5 ? 'clang' : 'thud', ahead);
      }
    }
    // The tracers in flight: a streak behind each shell, drawn only where it is high enough over the road.
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      if (t > s.t1 || t < s.t0 - 1) {
        this.shots.splice(i, 1);
        continue;
      }
      if (t < s.t0) continue;
      const k = (t - s.t0) / (s.t1 - s.t0);
      const a = this.along(s, Math.max(0, k - 0.35), dist);
      const b = this.along(s, k, dist);
      if (a[1] - s.ground >= TRACER_FLOOR && b[1] - s.ground >= TRACER_FLOOR) this.fx.streak(a, b, s.lob > 1 ? FLASH.tracer : FLASH.burst);
    }
    this.fx.end();
  }

  /** A point `k` of the way along a shot's path, in the world now. */
  private along(s: Shot, k: number, dist: number): [number, number, number] {
    return [
      s.from[0] + (s.to[0] - s.from[0]) * k,
      s.from[1] + (s.to[1] - s.from[1]) * k + 4 * s.lob * k * (1 - k),
      -(s.from[2] + (s.to[2] - s.from[2]) * k - dist),
    ];
  }

  private sound(kind: DuelSound, ahead: number): void {
    if (!this.onSound) return;
    const now = performance.now();
    if (now - this.lastSound < 180) return;
    this.lastSound = now;
    this.onSound(kind, 0.3 * (1 - ahead / HEARD));
  }
}
