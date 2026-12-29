/**
 * The sky of hyperspace's levels in the game (Ed, 2026-12-22 and 23): the clouds (clouds.ts), the twelve nights (nights.ts) and the
 * lightning, near and far (lightning.ts), over the levels' own roads (levelRoads.ts) and the rules' own skies (SimState.skies).
 *
 * The clouds' world is the rock's (levelCaves.ts): x across, -z the metres along, y 0 the ground. `CloudPlan` gives the solid the
 * roads and the changes between cloudy and clear, each before any cloud near it is built, and never again: nothing changes in
 * sight. What is as far off as the stars only turns, by the way the camera heads.
 *
 * It decides nothing: which lanes lightning shuts, and where it is cloudy, are the rules'.
 */
import { BESIDE, BesideBolts } from './besideBolts';
import * as THREE from 'three';
import type { Sky } from '../sim/hyperspaceLevels';
import type { CaveRoad } from './caveRock';
import { CloudSky } from './cloudSky';
import { CLOUD_LOOK, nightNow, setNight, updateSky } from './cloudLight';
import { updateLevelLight } from './levelLight';
import { CLOUD_KINDS, CLOUDS, newColumn, TOP_UP, type CloudKind, type CloudSettings, type Front } from './cloudSolid';
import { Clouds } from './clouds';
import { cloudAside, CLOUD_BEHIND, CLOUD_BUILT_AT } from './cloudView';
import { quietly } from './colors';
import { GROUND_UNDER, pieceEnd, roadSight, sections } from './levelCaves';
import { LAID, type LevelRoads, type Road } from './levelRoads';
import { Lightning, type LaneArc } from './lightning';
import { stormSeed } from './lightningPlan';
import { NightBodies } from './nightBodies';
import { joining, MAKE_WAY, Nights, Reopening, type Joined, type NightAt, type NightId } from './nights';

/** the clouds as the game has them: a kind lasts longer than on the test page, for the bikes are faster */
export const GAME_CLOUDS: CloudSettings = { ...CLOUDS, spread: 2600 };
/** the road into hyperspace is given a piece this long at a time, as far as it is known */
const PIECE = 160;
/** a stretch of road lower than this all along is no part of the sky */
const LOW = 47;
/** metres behind the bikes a road still shapes what is drawn */
const BEHIND = CLOUD_BEHIND + 420;
/** no cloud is kept from more than this much of a road's side for the line of sight along it, metres, or over it */
const SEEN: readonly [number, number] = [45, 40];

/** The roads and skies of one stretch of hyperspace, as the clouds are to have them. No drawing: the tests ride on it too. */
export class CloudPlan {
  pieces: { id: number; to: number }[] = [];
  private id = 0;
  private readonly given = new Map<string, { road: Road; to: number }>();
  private readonly jobs: (() => void)[] = [];
  private begun = false;
  /** how far along the skies have been given, whether it was clear there, and the changes given and not yet behind */
  private skyTo = -Infinity;
  private clear = false;
  private passing: number[] = [];

  constructor(private readonly roads: LevelRoads, private readonly lane: number, private readonly to: { lay(r: CaveRoad): void; forget(id: number): void; front(f: Front): void; passFront(): void }, private readonly change = GAME_CLOUDS.change) {}

  update(dist: number, skies: readonly Sky[] | undefined): void {
    // (the skies first: whether a cloud stands beside a road goes by both)
    for (const k of skies ?? []) {
      if (k.from <= this.skyTo) continue;
      if (k.clear !== this.clear && (k.from < dist + LAID || !this.begun)) { this.to.front({ x: 0, z: -k.from, hx: 0, hz: -1, cloudy: !k.clear }); this.passing.push(k.from); this.clear = k.clear; }
      else if (k.clear !== this.clear) break;
      this.skyTo = k.from;
    }
    while (this.passing.length && this.passing[0] + this.change < dist - BEHIND) { this.passing.shift(); this.to.passFront(); }
    const known = dist + LAID;
    for (const r of this.roads.roads) {
      if (r.bare) continue;
      let g = this.given.get(r.key);
      if (!g) this.given.set(r.key, (g = { road: r, to: Math.max(r.from, this.roads.strip - 60) }));
      if (r.left && g.to !== r.from) continue;
      if (r.to !== Infinity && !r.whole) while (g.to < r.to && g.to < known) {
        const a = g.to, b = pieceEnd(r, a);
        g.to = b;
        this.jobs.push(() => this.piece(r, a, b));
      } else while (g.to < r.to) {
        const end = r.to - g.to < PIECE * 1.4 ? r.to : g.to + PIECE;
        if (end > known) break;
        this.piece(r, g.to, end);
        g.to = end;
      }
    }
    // (one a frame: there are fifty metres to spare)
    for (let n = this.begun ? 1 : Infinity; n > 0 && this.jobs.length; n--) this.jobs.shift()!();
    this.begun = true;
    while (this.pieces.length && this.pieces[0].to < dist - BEHIND) this.to.forget(this.pieces.shift()!.id);
    for (const [k, g] of this.given) if (g.to < dist - BEHIND && !this.roads.roads.includes(g.road)) this.given.delete(k);
  }

  private piece(r: Road, from: number, to: number): void {
    if (!(to - from > 1)) return;
    const { c } = sections(r, from, to, this.roads.ground, this.lane);
    if (Math.max(...c.y) < LOW) return;
    const seen = roadSight(r, c.x.length, from, to, this.lane);
    for (let i = 0; i < c.x.length; i++) { seen.left[i] = Math.min(SEEN[0], seen.left[i]); seen.right[i] = Math.min(SEEN[0], seen.right[i]); seen.up[i] = Math.min(SEEN[1], Math.max(0, seen.up[i] - 15)); }
    c.seen = seen;
    c.id = ++this.id;
    this.pieces.push({ id: c.id, to });
    this.pieces.sort((a, b) => a.to - b.to);
    this.to.lay(c);
  }
}

/** how much each kind of cloud rains on the glass of a camera in its midst: the clouds ridden through, and less under a storm's ceiling */
const RAIN: Partial<Record<CloudKind, number>> = { through: 1, ceiling: 0.5 };
/** a bolt's cloud is looked for this many places a frame, and in this many frames at the most (there is one straight over it, or after about thirty places, nearly always) */
const SEEK = { places: 3, frames: 16 };

/** The sky's black after dt seconds, on its way to `stars`: all the way in MAKE_WAY at the quickest, for the stars open at once and the sky may not (a step of all of it is a flash). */
export const blackening = (black: number, stars: number, dt: number): number => black + Math.max(-dt / MAKE_WAY, Math.min(dt / MAKE_WAY, stars - black));

/** a bolt in a lane, as the rules have it: its planting's id, its road and lane there, whether a bike of yours is in its lane */
export interface BoltAt { id: number; d: number; road: Road; lane: number; lit: boolean; /** beside the road (besideBolts.ts) */ once?: number }

export class LevelSky {
  /** as far off as the stars: the sky itself and what is in it */
  readonly back = new THREE.Group();
  /** in the roads' own world, carried as the rock is */
  readonly moved = new THREE.Group();
  readonly clouds: Clouds;
  readonly lightning: Lightning;
  readonly sky: CloudSky;
  readonly bodies: NightBodies;
  /** the night there is */
  readonly night: NightAt = { id: 'layers', phase: 0, aside: 0, n: 0, up: 0, fade: 1, stars: 0 };
  /** a night to show whatever the run's is, for pictures (?night=) */
  held: NightId | null = null;
  /** the bolts in the lanes, as drawn (jumpWatch.ts) */
  readonly bolts: (LaneArc & { d: number; seen: number; look: ReturnType<Clouds['solid']['seek']> | null; looked: number })[] = [];
  private readonly beside = new BesideBolts();
  private nights: Nights | null = null;
  private joined: Joined | null = null;
  /** seconds of play in all, and at each of the pack's joinings (nights.ts `at`) */
  private played = 0;
  private readonly joinedAt: [number, number, number] = [Infinity, Infinity, Infinity];
  /** the Spiral come again where the number has crossed again (Ed's choice 747) */
  readonly reopening = new Reopening();
  private azimuth = 0;
  private shownN = -1;
  private heading = 0;
  /** what is left of a turn being eased, how much of the sky was seen last frame, and whether there were roads */
  private turn = 0;
  private shownBefore = 0;
  private roadsBefore = false;
  private plan: CloudPlan | null = null;
  private strip = NaN;
  private seed = NaN;
  private speed = 0;
  /** how far the ending has gone over to the Spiral */
  private ended = 0;
  /** how much of the sky is the Spiral's black: its stars wink in from the first moment (NightAt.stars), but the sky behind them goes over as the last night goes */
  private black = 0;
  /** how much of the sky is hyperspace's, 0 to 1 */
  private amount = 0;
  private quality = 3;
  private readonly way = new THREE.Vector3();
  /** how far the clouds have come up, once the first of them were all in: 0 to 1 */
  private lit = 0;

  constructor() {
    [this.sky, this.bodies, this.clouds, this.lightning] = quietly(() => [new CloudSky(), new NightBodies(), new Clouds(), new Lightning()] as const);
    this.back.add(this.sky.mesh, this.bodies.mesh);
    this.moved.matrixAutoUpdate = false;
    this.moved.add(this.clouds.group, this.lightning.group);
    this.back.name = 'level sky';
    this.moved.name = 'level clouds';
    this.back.visible = this.moved.visible = false;
  }

  /** Another run. */
  reset(): void {
    this.nights = null;
    this.joined = null;
    this.shownN = -1;
    this.ended = this.played = 0;
    // (none of the last run's sky is left to fade over the new one, nor its way to stand by)
    this.amount = this.shownBefore = 0;
    this.roadsBefore = false;
    this.reopening.reset();
    this.drop();
    this.back.visible = false;
  }
  private drop(): void {
    this.plan = null;
    this.strip = this.seed = NaN;
    this.bolts.length = 0;
    this.beside.clear();
    this.lightning.clear();
    this.moved.visible = false;
  }
  /** how much of the sky is hyperspace's now */
  get shown(): number { return this.amount; }
  /** Whether every cloud wanted here is in (for a picture). */
  get whole(): boolean { return !this.plan || this.clouds.whole; }

  /**
   * Each frame, once the roads are laid (levelRoads.ts update). `amount`: how much of the horizon is hyperspace's (Hyperspace.horizon);
   * `drift`: the palettes' clock, and seconds a palette; `highest`: the highest number of the run; `ending`: whether the ending runs.
   */
  update(p: { roads: LevelRoads; seed: number; dist: number; lane: number; dt: number; speed: number; skies: readonly Sky[] | undefined; amount: number; drift: { seconds: number; step: number }; score: number; highest: number; starfieldAt: number; bolts: readonly BoltAt[]; ending: boolean; quality: number; on: boolean }): void {
    // (no faster than in a third of a second, for the horizon's own share may step as a stretch is laid anew half way in or out)
    const most = p.dt * 3, was = this.amount;
    this.amount = !p.on ? 0 : was > 0 ? Math.max(was - most, Math.min(was + most, p.amount)) : p.amount;
    this.speed = p.speed;
    this.quality = p.quality;
    const { roads, dist } = p;
    // (come up out of nothing, it faces the way ridden now, and what stands in it is placed by that: the last way was another stretch's, or another run's)
    if (was <= 0 && this.amount > 0) { this.heading = Math.atan(roads.heading(dist)); this.turn = 0; this.shownN = -1; }
    this.night_(p);
    if (!p.on || !roads.way) { if (this.plan) this.drop(); return; }
    const fresh = roads.strip !== this.strip || p.seed !== this.seed;
    // (hyperspace come again before the last of it is out of sight: the same sky goes on)
    if (fresh && !(this.plan && p.seed === this.seed && roads.again)) {
      this.clouds.start(GAME_CLOUDS, p.seed, true);
      // (each run's storms its own, and each stretch's)
      this.lightning.seed = stormSeed(p.seed, roads.strip);
      this.lightning.clear();
      this.bolts.length = this.lit = 0;
      this.plan = new CloudPlan(roads, p.lane, this.clouds);
    }
    this.strip = roads.strip;
    this.seed = p.seed;
    this.plan!.update(dist, p.skies);
    this.place(p.on ? [...p.bolts, ...this.beside.near(roads, p.skies, p.seed, dist, (road, d, lane) => this.thickness(roads.place(road, lane, d).x, -d))] : p.bolts, roads, dist, p.dt);
  }

  /** Which night it is, and how much of it. */
  private night_(p: Parameters<LevelSky['update']>[0]): void {
    const n = this.night, { seconds, step } = p.drift;
    if (this.nights?.seed !== p.seed) { this.nights = new Nights(p.seed); this.joined = null; this.shownN = -1; this.joinedAt.fill(Infinity); this.reopening.reset(); }
    if (this.amount <= 0) { if (!this.joined) return; } else this.joined ??= [seconds, Infinity, Infinity];
    // (what joins the pack later than hyperspace began joins after it, though the drift's clock stands still: nothing already up is dealt again)
    this.joined = joining(this.joined!, p.highest, p.starfieldAt, this.played > this.joinedAt[0] ? Math.max(seconds, this.joined![0] + 1e-3) : seconds);
    this.played += p.dt;
    for (let i = 0; i < 3; i++) this.joinedAt[i] = this.joined[i] === Infinity ? Infinity : Math.min(this.joinedAt[i], this.played);
    this.nights.at(seconds, step, this.joined, n, this.played - this.joinedAt[0], this.played - this.joinedAt[2]);
    this.reopening.at(p.dt, p.score >= p.starfieldAt, seconds, step, p.seed, this.joined[2] < Infinity, n);
    if (this.held) Object.assign(n, { id: this.held, up: 1, fade: 1, stars: this.held === 'spiral' ? 1 : 0, phase: n.phase || 0.32, aside: 0.14, n: -2 });
    // The ending has the Spiral, whatever night it was (Ed, question 737): it comes as it does when the starfield opens.
    this.ended = p.ending ? Math.min(2, this.ended + p.dt / MAKE_WAY) : 0;
    if (this.ended && n.id !== 'spiral') {
      n.stars = 1;
      n.fade *= Math.max(0, 1 - this.ended);
      if (this.ended >= 1) Object.assign(n, { id: 'spiral', up: Math.max(0, this.ended - 1), fade: 1 });
    } else if (this.ended) n.stars = Math.max(n.stars, Math.min(1, this.ended));
    // (where it stands is settled as it comes up, by the way ridden then, and is the world's from there on)
    if (n.n !== this.shownN) { this.shownN = n.n; this.azimuth = this.heading + n.aside; }
  }

  /** For the choices panel alone (Ed's choice 747): as it is long after the starfield first opened, another night up, and the number long below. */
  longAfter(drift: { seconds: number; step: number }): void {
    if (!this.joined) return;
    this.held = null;
    if (this.joined[2] === Infinity) { this.joined = [this.joined[0], Math.min(this.joined[1], drift.seconds), drift.seconds]; this.joinedAt[2] = this.played - 60; }
    this.reopening.pretend(drift.seconds, drift.step, this.nights!.seed);
  }

  /** The bolts in the lanes: each worked out once, when it is first there, and faded out if the rules take it away. */
  private place(bolts: readonly BoltAt[], roads: LevelRoads, dist: number, dt: number): void {
    const there = new Map(bolts.map((b) => [b.id, b]));
    for (const b of bolts) {
      if (this.bolts.some((a) => a.id === b.id)) continue;
      const at = (lane: number, d: number): THREE.Vector3 => { const q = roads.place(b.road, lane, d); return new THREE.Vector3(q.x, q.y - roads.ground + GROUND_UNDER, -d); };
      const p = at(b.lane, b.d), along = at(b.lane, b.d + 8).sub(at(b.lane, b.d - 8)).normalize(), across = at(b.lane + 0.45, b.d).sub(at(b.lane - 0.45, b.d)).normalize();
      this.bolts.push({ x: p.x, y: p.y - (b.once === undefined ? 0 : BESIDE.under), z: p.z, once: b.once, from: null, id: b.id, ahead: b.d - dist, along: along.toArray(), across: across.toArray(), lit: b.lit ? 1 : 0, fade: 0, seen: 0, d: b.d, look: null, looked: 0 });
    }
    this.seek(dist);
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const a = this.bolts[i], b = there.get(a.id);
      a.ahead = a.d - dist;
      a.lit += ((b?.lit ? 1 : 0) - a.lit) * Math.min(1, dt * 10);
      a.seen = Math.max(0, Math.min(1, a.seen + (!b ? -dt / 0.4 : a.from ? dt / 0.3 : 0)));
      if (a.ahead < -14 || (!b && a.seen <= 0)) { this.bolts.splice(i, 1); continue; }
    }
  }
  /** The nearest bolt's cloud looked for a little further, if one is still wanted: none is drawn, nor begins to come up, before it has one. Known by now for as far off as bolts are planted; straight up out of the dark if ever there were none. */
  private seek(dist: number): void {
    let a: (typeof this.bolts)[number] | null = null;
    for (const q of this.bolts) if (!q.from && q.d - dist < 1000 && (!a || q.d < a.d)) a = q;
    if (!a) return;
    a.look ??= this.clouds.solid.seek(a.x, a.z);
    for (let n = ++a.looked < SEEK.frames ? SEEK.places : Infinity; n > 0; n--) {
      const got = a.look.next();
      if (got.done) { a.from = got.value ?? [a.x, a.y + 150, a.z]; a.look = null; return; }
    }
  }

  /**
   * Put the sky where the camera sees it (viewCamera.ts), each frame once the camera is placed. `world`: the levels' roads carried to the
   * camera as the rock is (levelCaves.ts frame); null while there are none.
   */
  frame(cam: THREE.PerspectiveCamera, dt: number, tall: number, hazard: THREE.Color, world: { up: number; head: number; across: number; dist: number; fade: number; from: number; to: number; level: number } | null): void {
    this.back.visible = this.amount > 0.001;
    this.moved.visible = !!world && !!this.plan;
    if (!this.back.visible && !this.moved.visible) { this.shownBefore = 0; this.roadsBefore = false; return; }
    // (which way the road heads turns the sky; with the roads gone while some of it is still seen it stays as it was, and come again it is
    // turned to them over a second or two, not at once)
    const seen = this.shownBefore > 0.001;
    if (!seen) this.turn = 0;
    if (world) { const to = Math.atan(world.head); if (seen && !this.roadsBefore) this.turn = this.heading - to; this.turn *= Math.exp(-dt / 0.5); this.heading = to + this.turn; } else if (!seen) this.heading = 0;
    this.shownBefore = this.amount;
    this.roadsBefore = !!world;
    const n = this.night;
    this.black = seen ? blackening(this.black, n.stars, dt) : n.stars;
    setNight(n.id, n.up, n.phase, this.azimuth, n.fade, this.black);
    this.bodies.update();
    updateSky(dt);
    updateLevelLight(this.heading, this.amount);
    this.sky.amount = this.bodies.amount = this.amount;
    this.back.position.copy(cam.position);
    this.back.rotation.y = this.heading;
    if (!world || !this.plan) return;
    const g = world, p = cam.position;
    this.moved.matrix.set(1, 0, g.head, g.head * g.dist - g.across, 0, 1, 0, g.up, 0, 0, 1, g.dist, 0, 0, 0, 1);
    this.moved.matrixWorldNeedsUpdate = true;
    const x = p.x - g.head * p.z + g.across, y = p.y - g.up, z = p.z - g.dist, l = Math.hypot(g.head, 1), hx = g.head / l, hz = -1 / l;
    CLOUD_LOOK.folds = this.quality > 0 ? 0.55 : 0;
    this.clouds.built = CLOUD_BUILT_AT[Math.max(0, Math.min(3, Math.round(this.quality)))];
    this.clouds.aside = cloudAside(Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect);
    this.clouds.shear = g.head;
    cam.getWorldDirection(this.way);
    const wx = this.way.x - g.head * this.way.z, wz = this.way.z, wl = Math.hypot(wx, wz) || 1;
    Object.assign(this.clouds.looks, { x: wx / wl, z: wz / wl });
    // (they come up as the city goes, and go as it comes back: with the sky they are in)
    // (the last stretch's end ridden past, and the next one drawn at once: its clouds come up as any do)
    if (g.from !== this.clouds.ends.from && this.clouds.ends.to < g.dist + 300) this.lit = 0;
    if (this.lit > 0 || this.clouds.whole) this.lit = Math.min(1, this.lit + dt / 1.5);
    // (and through a crash's fade they are gone well before the void is)
    const fade = THREE.MathUtils.smoothstep(g.fade, 0.3, 1);
    Object.assign(this.clouds.ends, { from: g.from, to: g.to, fade: fade * THREE.MathUtils.smoothstep(this.lit, 0, 1) * this.amount });
    this.clouds.update(x, y, z, hx, hz, dt);
    const px = tall / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)));
    // (no far strikes on a machine that cannot keep up)
    const storm = nightNow.id === 'storm' && this.quality >= 2 ? nightNow.up * nightNow.fade * this.amount * fade : 0;
    // (a bolt's top goes with the cloud it comes down from, where that is too far off to be drawn, as on a slow machine it soon is)
    for (const a of this.bolts) { a.fade = a.seen * fade; if (a.from) a.cloud = Math.min(1, 2 * this.clouds.seenAt(-a.from[2], Math.hypot(a.from[0] - x, a.from[1] - y, a.from[2] - z))); }
    this.rain(x, y, z, fade, dt);
    this.lightning.update(dt, storm, this.clouds.solid, [x, y, z], hx, hz, g.level, 1 / px, this.bolts, hazard, this.speed, g.dist);
  }
  /**
   * How thick the cloud is round the camera, 0 to 1, for the rain on its glass (lens.ts uDrops; Ed, 2026-12-29: "When you're in thick clouds it would be cool to have a
   * little 'raindrops on camera lens' effect"): by the weather there (RAIN), and only up among the clouds.
   */
  wet = 0;
  private rain(x: number, y: number, z: number, fade: number, dt: number): void {
    const thick = this.thickness(x, z) * THREE.MathUtils.smoothstep(y, TOP_UP - 70, TOP_UP - 20) * fade * this.amount;
    // (it begins in a second or so, and is slower to dry)
    this.wet += (thick - this.wet) * Math.min(1, dt / (thick > this.wet ? 0.8 : 1.6));
    if (!(this.wet > 0.004)) this.wet = 0;
  }
  /** How thick the weather makes the cloud at a place, 0 to 1. */
  private thickness(x: number, z: number): number {
    const c = this.clouds.solid.column(x, z, this.air);
    return THREE.MathUtils.smoothstep(CLOUD_KINDS.reduce((sum, k, i) => sum + (RAIN[k] ?? 0) * c.w[i], 0), 0.1, 0.6);
  }
  private readonly air = newColumn();
  /** A point of the clouds' world, as it stands in the view (jumpWatch.ts). */
  toView(p: THREE.Vector3): THREE.Vector3 { return p.applyMatrix4(this.moved.matrix); }
}
