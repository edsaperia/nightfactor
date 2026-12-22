/**
 * The camera director: moves the camera with the situation and reacts to events.
 *
 * View places the camera as it always has (the base rig: behind and above the
 * bikes, following the road, with its shake, the tilt and turn on a run across
 * the lanes, the ramp tilt and the wipeout swing). The director only works out offsets from that rig, and View
 * adds them, scaled by `cinematic.amount`. At 0 nothing is added at all, so the
 * camera is exactly the base rig.
 *
 * - Camera moods follow the situation and blend over several seconds: raised
 *   (on a raised level), narrow (a narrow branch after a fork), speed (as speed
 *   builds) and grand (as the lead bike's prime gets big). The blends hold while
 *   something is close ahead in the lead bike's lane.
 * - Event moves: the fork pull-back, the ramp crane-up, the smash punch-in,
 *   and the wipeout shot (from the side, held while the new 2 rides in and leaps
 *   over the wreck, with letterbox bars). The first three only
 *   happen while nothing is close ahead of the formation.
 * - The hand-held feel: a faint slow wander of position and aim, and a fine
 *   vibration that rises with speed.
 *
 * Reads the simulation, never changes it. Uses no Math.random, so it never
 * disturbs anything else that does.
 */
import type { SimEvent, SimState } from '../sim/sim';
import { BURN_FROM, burnsThrough } from './burnHoles';

/** One set of rig settings, as offsets from the base rig. */
export interface RigSettings {
  /** metres up */
  height: number;
  /** metres further back */
  back: number;
  /** metres to the right */
  side: number;
  /** metres higher that the camera aims */
  lookY: number;
  /** metres further ahead that the camera aims */
  lookAhead: number;
  /** degrees wider */
  fov: number;
  /** degrees of horizon tilt (positive tips the horizon down to the right) */
  tilt: number;
}

const rig = (height: number, back: number, side: number, lookY: number, lookAhead: number, fov: number, tilt: number): RigSettings => ({
  height, back, side, lookY, lookAhead, fov, tilt,
});

/** Every number the director uses; the debug panel's Camera folder shows them all. */
export const cinematic = {
  /**
   * How far the camera follows the bikes across the road (Ed, 2026-12-06): 0 keeps to the road's
   * middle, as before; 1 rides right behind the formation. Part of the base rig, so not scaled by `amount`.
   */
  follow: 1,
  /**
   * Wider lanes (Ed, 2026-12-06): how the camera's pull-back for a wide formation counts its width.
   * 0 in metres (so on 3.0 m lanes it pulls back a quarter more per lane than it did on 2.4 m ones, and
   * the bikes are drawn smaller); 1 in lanes, as on 2.4 m lanes (the bikes keep their size on screen).
   */
  laneFit: 1,
  /**
   * Obstacles and walls dissolve, in a fine stipple, where they come within this many metres of the
   * camera, and are gone within 40% of it, so the camera never seems to pass through them (see
   * `nearFade` in bend.ts). 0 = off. Also part of the base rig.
   */
  nearFade: 3,
  /**
   * In hyperspace the camera sits this many metres higher than in the city (Ed, 2026-12-08, question 506: "Raise it
   * about 1 m"), eased in and out with the city's sinking into the void, so it never jumps. Base rig. 0 = as before.
   * (1.5: Ed, 2026-12-08, "raise camera slightly", half a metre more; it was 1.)
   */
  hyperLift: 1.5,
  /**
   * The sight-line floor (Ed, 2026-12-15, questions 654 and 656; sightLine.ts): the camera never sits below the height
   * that sees over your settled riders (each model's true top, `sightMargin` metres clear) to the road this many metres
   * ahead in the formation's lanes, climbs included. Not during jumps, drawbridges or the wipeout's shot. 0 = off
   * (`?sightfloor=0`). Base rig, not scaled by `amount`.
   */
  sightFloor: 60,
  /** metres of clearance over the riders' tops for the floor */
  sightMargin: 0.25,
  /** 0 = the plain camera, exactly as before the director; 1 = everything. Also for players who get motion-sick. */
  amount: 1,
  /** the hand-held wander and the speed vibration; 0 = steady as a rock */
  handheld: 1,
  /** seconds for a mood blend to get most of the way (it takes about twice this to settle) */
  blendTime: 2.2,
  /** something in the lead bike's lane closer than this many seconds ahead holds the mood blends */
  holdSeconds: 0.9,
  /** big moves (fork pull-back, crane-up, punch-in) only start or grow while nothing in the formation's lanes is closer than this many seconds */
  safeSeconds: 0.6,
  /** metres the camera rises with the bikes when the lead bike goes over a jump ramp */
  jumpLift: 0.55,
  /** smashes count as big from this share of the lead bike's prime upward */
  bigSmash: 0.45,
  /** extra seconds the game holds still on a big smash, from the smallest big smash to the biggest */
  hitStopMin: 0.04,
  hitStopMax: 0.07,
  /** how far the punch-in goes when a smash wall is cleared (1 is as far as for the biggest smash; 0 none) */
  wallPunch: 0.85,
  /** extra seconds the game holds still when a smash wall is cleared */
  wallStop: 0.09,
  /** how much of the grand mood a river crossing brings, out over the water with the sky open (0 = none) */
  bridgeGrand: 0.7,
  /** how much of the grand mood an open drawbridge brings, from its approach until the bikes have landed on the far leaf */
  drawbridgeGrand: 1,
  /**
   * The camera over an open drawbridge, at its height (from the climb up the near leaf until the bikes are down): up and
   * back, looking down, so the far leaf (which falls away from the bikes, so is out of sight from a camera at the usual
   * height until they are over it) shows as they leap.
   */
  drawbridge: rig(6, 4, 0, -2.8, 4, 4, 0),
  /** show one mood fully, for looking at it: 'raised', 'narrow', 'speed', 'grand', or 'all' at once ('' = follow the situation) */
  forceMood: '',
  moods: {
    /** on a raised level: higher and wider, to show the drop */
    raised: rig(2.0, 1.6, 0, -0.5, 0, 5, 0),
    /** in the narrow branch after a fork: low and tight */
    narrow: rig(-0.55, -0.9, 0, -0.15, 0, -4, 0),
    /** at top speed: lower and more urgent */
    speed: rig(-0.45, -0.5, 0, -0.1, 0, 3, 0),
    /** with a big prime in the lead: grander, a little off to one side */
    grand: rig(1.2, 1.8, 0.7, 0.3, 0, 2, 1.2),
  },
  /** at the height of the fork pull-back, before the formation reaches the fork */
  fork: rig(2.4, 3.0, 0, -0.3, 0, 6, 0),
  /** degrees the camera banks with the branch taken */
  forkBank: 2.5,
  /** at the height of the crane-up at the top of a climb */
  crane: rig(4.0, 2.4, 0, -0.9, 0, 5, 0),
  craneTime: 2.4,
  /**
   * Off a broken deck (src/render/drops.ts): the camera holds back up at the edge as the bikes drop
   * away, then follows them down. How readily it follows (per second; lower holds back longer), and
   * the most it lags behind them, metres.
   */
  dropFollow: 2.4,
  dropHoldMax: 7,
  /** at the height of the punch-in on the biggest smash */
  punch: rig(-0.3, -1.6, 0, 0, 0, -6, 0),
  /** the wipeout: how fast the camera circles the wreck (radians a second), and the letterbox's height (share of the screen, each bar) */
  orbitSpeed: 0.05,
  letterbox: 0.11,
  /**
   * The wipeout shot is seen from the side, and stays there while the new 2 rides in and leaps over
   * the wreck (Ed, 2026-12-06). How readily the camera swings round to the side (per second of game
   * time, so it swings slowly through the slow motion), the angle it settles at (radians round from
   * straight behind), and the seconds it takes to ease back behind the bikes once the new 2 has landed.
   */
  sideIn: 1.6,
  sideAngle: 1.2,
  sideOut: 0.8,
  /** hand-held: metres and degrees of slow wander; metres of vibration at top speed */
  wanderMetres: 0.035,
  wanderDegrees: 0.3,
  vibrationMetres: 0.012,
};

export type MoodName = keyof typeof cinematic.moods;
const MOODS = Object.keys(cinematic.moods) as MoodName[];
const KEYS: (keyof RigSettings)[] = ['height', 'back', 'side', 'lookY', 'lookAhead', 'fov', 'tilt'];

/**
 * How big a smash is, 0..1: the smashed thing's prime as a share of the lead bike's prime
 * (the most the formation could smash), from `cinematic.bigSmash` (0) up to just under it (1).
 * Small smashes are 0.
 */
export function smashWeight(e: SimEvent, state: SimState): number {
  if (e.type !== 'smash') return 0;
  // Burnt through (burnHoles.ts; Ed, 2026-12-12, question 612: "with no motion stop"): no punch-in, no hit-stop.
  if (burnsThrough(e.obstacle, state.score)) return 0;
  const lead = state.factors[0]?.p ?? 2;
  const share = e.obstacle.level / lead;
  const from = cinematic.bigSmash;
  return share <= from ? 0 : Math.min(1, (share - from) / (1 - from));
}

/** Smooth noise in -1..1 from three sines at unrelated rates: never repeats visibly. */
function noise(t: number, seed: number): number {
  return (
    0.5 * Math.sin(t * 1.0 + seed) +
    0.3 * Math.sin(t * 2.37 + seed * 1.9 + 0.7) +
    0.2 * Math.sin(t * 4.11 + seed * 3.1 + 2.3)
  );
}

const smoothstep = (a: number, b: number, v: number): number => {
  const k = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** What the director asks of the camera this frame, all to be scaled by `cinematic.amount`. */
export interface CameraOffsets {
  /** camera position, metres */
  x: number;
  y: number;
  z: number;
  /** aim point, metres */
  aimX: number;
  aimY: number;
  aimZ: number;
  /** degrees wider */
  fov: number;
  /** radians of roll, then of hand-held pitch and yaw applied after aiming */
  roll: number;
  pitch: number;
  yaw: number;
  /** radians to circle the aim point after a wipeout */
  orbit: number;
  /** 0..1: how far the camera has gone over to the side shot of the wipeout and the new 2's leap (View places it) */
  side: number;
  /** letterbox bars, 0..1 of their full height */
  letterbox: number;
}

/** What the director needs to know about this frame that only View works out. */
export interface Situation {
  /** how far the road is above the ground here, metres, and the height of one level */
  elevation: number;
  levelHeight: number;
  /** the road's slope here (rise over run) */
  slope: number;
  /** 0 at the starting speed, 1 at top speed */
  speedK: number;
  /** where the camera is centred across the road, and where the fork's dividing line is, metres */
  camX: number;
  goreX: number | null;
  /** the interpolated distance travelled */
  dist: number;
  alive: boolean;
  /** metres the lead bike has fallen off a broken deck so far, until a little after it lands (0 = none) */
  fallen?: number;
  /** how open the city is where the bikes are, 0..1: 1 out over a river crossing (rivers.ts) */
  open?: number;
  /** on an open drawbridge (the bikes leap its gap: drawbridge.ts): 1 from its approach until the bikes are down, else 0 */
  drawbridge?: number;
  /** how far up the camera's rise over an open drawbridge is, 0..1 (the view's shape of it along the bascule) */
  drawbridgeLift?: number;
}

export class CameraDirector {
  /** the mood blend, as rig settings, two stages of easing so it starts and stops gently */
  private moodA = rig(0, 0, 0, 0, 0, 0, 0);
  private moodB = rig(0, 0, 0, 0, 0, 0, 0);
  /** the big moves' strengths, eased */
  private forkK = 0;
  /**
   * the fork's aim toward the dividing line, in metres, eased; held when the fork has passed (its gore gone) so it fades
   * out with `forkK` instead of snapping to 0 (Ed, 2026-12-10, "I just saw the entire screen jump": the view turned 4° in one frame)
   */
  private goreAim = 0;
  /** the camera's rise over an open drawbridge, eased */
  private bridgeK = 0;
  private bank = 0;
  private bankTarget = 0;
  private bankHold = 0;
  /** seconds into the crane-up (-1 = none), and how long it may still wait for a safe moment to start */
  private craneT = -1;
  private craneWait = 0;
  private slopePeak = 0;
  private punchK = 0;
  private punchTarget = 0;
  /** off a broken deck: how far the camera has followed the bikes down, and whether this fall gets the move */
  private fallCam = 0;
  private dropMove = false;
  /** nothing close ahead of the formation: big moves may start or grow */
  private clear = true;
  private wipeT = -1;
  /** seconds since the new 2 landed after a wipeout (the side shot easing back behind it), or -1 */
  private backT = -1;
  /** the side shot and the letterbox as they stood when the new 2 landed, to ease back from */
  private sideFrom = 0;
  private barsFrom = 0;
  private sideNow = 0;
  /** how far round the wreck the camera has circled (radians) */
  private orbitNow = 0;
  /** seconds since the lead bike left a jump ramp, or -1 */
  private jumpT = -1;
  private jumpAir = 0.8;
  /** how much the camera rises with a jump, times jumpLift: the view sets it from the jump's size (1 = the old jump) */
  jumpScale = 1;
  /** a jump by the lead bike lifts and tilts the camera; one by another bike only tilts it, half as much (so a high one stays in frame) */
  private jumpWho = 1;
  private bars = 0;
  /** 1 while the run is on, easing to 0.5 after a wipeout (the moods ease off for the wipeout shot) */
  private moodScale = 1;
  private clock = 0;
  /** what the moods are being blended toward, and whether they are holding (for the debug readout) */
  readonly moodWeights: Record<MoodName, number> = { raised: 0, narrow: 0, speed: 0, grand: 0 };
  holding = false;
  readonly out: CameraOffsets = {
    x: 0, y: 0, z: 0, aimX: 0, aimY: 0, aimZ: 0, fov: 0, roll: 0, pitch: 0, yaw: 0, orbit: 0, side: 0, letterbox: 0,
  };

  /** how strongly each big move is playing, 0..1, and how safe it is for them (for the debug readout) */
  get moves(): Record<string, number> {
    return {
      fork: this.forkK, bank: this.bank, crane: this.craneK(), punch: this.punchK, clear: this.clear ? 1 : 0, letterbox: this.bars,
      drop: this.dropHold,
    };
  }

  reset(): void {
    for (const k of KEYS) {
      this.moodA[k] = 0;
      this.moodB[k] = 0;
    }
    this.forkK = 0;
    this.goreAim = 0;
    this.bridgeK = 0;
    this.bank = 0;
    this.bankTarget = 0;
    this.bankHold = 0;
    this.craneT = -1;
    this.craneWait = 0;
    this.slopePeak = 0;
    this.punchK = 0;
    this.punchTarget = 0;
    this.fallCam = 0;
    this.dropMove = false;
    this.clear = true;
    this.wipeT = -1;
    this.backT = -1;
    this.sideNow = 0;
    this.orbitNow = 0;
    this.jumpT = -1;
    this.bars = 0;
    this.moodScale = 1;
    this.holding = false;
  }

  handle(events: readonly SimEvent[], state: SimState): void {
    for (const e of events) {
      if (e.type === 'fork') {
        this.bankTarget = e.side;
        this.bankHold = 1.4;
      } else if (e.type === 'smash') {
        // Only when nothing else is close ahead: a push-in narrows the view.
        const k = smashWeight(e, state);
        if (k > 0 && this.secondsAhead(state, false, e.obstacle.id) >= cinematic.safeSeconds) {
          this.punchTarget = Math.max(this.punchTarget, k);
        }
      } else if (e.type === 'wallCleared') {
        // Clearing a whole smash wall is the biggest smash there is: punch in, if the road beyond is clear.
        if (cinematic.wallPunch > 0 && state.score < BURN_FROM && this.secondsAhead(state, false) >= cinematic.safeSeconds) {
          this.punchTarget = Math.max(this.punchTarget, Math.min(1, cinematic.wallPunch));
        }
      } else if (e.type === 'jump' && !e.ramp.arch) {
        // (A ring row's +1 has no flight, so no ride up.)
        // The camera rides up a little with the jump: fully for the lead bike's, half for another's
        // (smaller news, but the bigger jumps fly high enough to need it to stay in frame).
        const lead = e.bikes.some((b) => b.index === 0);
        this.jumpT = 0;
        // (At the old jump size, jumpScale 1, another bike's jump does not move the camera, as before.)
        this.jumpWho = lead ? 1 : 0.5;
        this.jumpAir = state.factors[e.bikes[0]?.index ?? 0]?.air ?? 0.8;
      } else if (e.type === 'crash') {
        this.wipeT = 0;
        this.backT = -1;
      } else if (e.type === 'landed' && this.wipeT >= 0) {
        // The new 2 is down: the side shot ends, and the camera eases back behind it.
        this.wipeT = -1;
        this.backT = 0;
        this.sideFrom = this.sideNow;
        this.barsFrom = this.bars;
      }
    }
  }

  /** metres the camera is holding back above the bikes as they fall off a broken deck */
  private get dropHold(): number {
    return this.dropMove ? Math.max(0, (this.fallenNow ?? 0) - this.fallCam) : 0;
  }
  private fallenNow = 0;

  /** how strongly the crane-up is playing, 0..1 (the lens pulls focus out to the city with it) */
  get crane(): number {
    return this.craneK();
  }

  /** the crane-up's strength: up and back down again over `craneTime` */
  private craneK(): number {
    const t = this.craneT / cinematic.craneTime;
    return t >= 0 && t <= 1 ? Math.sin(Math.PI * t) ** 2 : 0;
  }

  /**
   * Nearest thing ahead, in seconds of riding, in the lead bike's lane (lead = true)
   * or in any lane the formation covers.
   */
  private secondsAhead(state: SimState, leadOnly: boolean, except = -1): number {
    const n = leadOnly ? 1 : Math.max(1, state.factors.length);
    const a = Math.min(state.lead, state.lead + state.facing * (n - 1)) - 0.6;
    const b = Math.max(state.lead, state.lead + state.facing * (n - 1)) + 0.6;
    let nearest = Infinity;
    for (const o of state.obstacles) {
      const ahead = o.d - state.dist;
      if (ahead < 0 || ahead >= nearest || o.lane < a || o.lane > b || o.id === except) continue;
      nearest = ahead;
    }
    return nearest / Math.max(1, state.speed);
  }

  update(state: SimState, s: Situation, dt: number): CameraOffsets {
    const c = cinematic;
    const o = this.out;
    this.clock += dt;

    // --- Safety: big moves only start or grow while nothing is close ahead of the formation.
    // Something coming near holds a move where it is rather than pulling it back, so the camera
    // never bobs with each row of obstacles.
    this.clear = this.secondsAhead(state, false) >= c.safeSeconds;

    // --- Moods ------------------------------------------------------------------------
    const w = this.moodWeights;
    const lanes = state.roadRight - state.roadLeft + 1;
    const lead = state.factors[0]?.p ?? 2;
    const lv = s.levelHeight;
    w.raised = 0.75 * clamp01(s.elevation / lv) + 0.25 * clamp01((s.elevation - lv) / lv);
    w.narrow = clamp01((4.5 - lanes) / 1.5);
    w.speed = s.speedK;
    w.grand = clamp01(Math.log(lead / 13) / Math.log(67 / 13));
    // Out over a river the city falls away and the sky opens: the camera grows grander with it (blended in slowly, as every mood is).
    if (s.open) w.grand = Math.max(w.grand, s.open * c.bridgeGrand);
    // An open drawbridge is a big moment: the full grand mood from its approach until the bikes are down (the crane-up
    // comes of itself at the top of the near leaf's climb, as at the top of any climb). No side shot.
    if (s.drawbridge) w.grand = Math.max(w.grand, s.drawbridge * c.drawbridgeGrand);
    if (c.forceMood in c.moods || c.forceMood === 'all') for (const m of MOODS) w[m] = m === c.forceMood || c.forceMood === 'all' ? 1 : 0;
    // Hold the blend while something is close in the lead bike's lane (a forced mood never holds).
    this.holding = s.alive && !c.forceMood && this.secondsAhead(state, true) < c.holdSeconds;
    if (!this.holding) {
      const rate = Math.min(1, dt / Math.max(0.05, c.blendTime));
      for (const k of KEYS) {
        let target = 0;
        for (const m of MOODS) target += w[m] * c.moods[m][k];
        this.moodA[k] += (target - this.moodA[k]) * rate;
        this.moodB[k] += (this.moodA[k] - this.moodB[k]) * rate;
      }
    }

    // --- Fork pull-back: rises as the hatched wedge approaches, settles after ---------
    const toFork = state.fork ? state.fork.d - s.dist : Infinity;
    const forkTarget = s.alive ? smoothstep(230, 80, toFork) : 0;
    if (forkTarget < this.forkK) this.forkK += (forkTarget - this.forkK) * Math.min(1, dt * 1.0);
    else if (this.clear) this.forkK += (forkTarget - this.forkK) * Math.min(1, dt * 1.6);
    // After the fork, bank gently with the branch taken, then level out.
    this.bankHold -= dt;
    if (this.bankHold <= 0) this.bankTarget = 0;
    this.bank += (this.bankTarget - this.bank) * Math.min(1, dt * 1.5);

    // --- Crane-up at the top of a climb ------------------------------------------------
    // A climb's slope rises and falls again: near the top it has fallen well below its peak.
    if (s.slope > 0.01) this.slopePeak = Math.max(this.slopePeak, s.slope);
    const topped = this.slopePeak > 0.05 && s.slope < this.slopePeak * 0.45;
    if (topped && this.craneT < 0 && this.craneWait === 0 && s.alive) this.craneWait = 1.5;
    if (this.craneWait > 0) {
      // Wait up to a second and a half for a clear moment; otherwise let it go.
      this.craneWait = Math.max(0, this.craneWait - dt);
      if (this.clear && s.alive) {
        this.craneT = 0;
        this.craneWait = 0;
      } else if (this.craneWait === 0) this.craneT = c.craneTime + 1;
    } else if (this.craneT >= 0 && this.craneT <= c.craneTime) this.craneT += dt;
    if (s.slope <= 0.01 && this.craneWait === 0 && !(this.craneT >= 0 && this.craneT <= c.craneTime)) {
      // Back on the level: ready for the next climb.
      this.slopePeak = 0;
      this.craneT = -1;
    }
    const crane = this.craneK();

    // --- Punch-in on a big smash: in quickly, back out over half a second -------------
    if (this.punchTarget > 0) {
      this.punchK += (this.punchTarget - this.punchK) * Math.min(1, dt * 22);
      if (this.punchK >= this.punchTarget - 0.02) this.punchTarget = 0;
    } else this.punchK *= Math.exp(-dt * 4);

    // --- Off a broken deck: hold back up at the edge as the bikes drop away, then follow them down.
    // A big move: it starts only if the road ahead is clear as the fall begins (the drop is only ever
    // planned where it is), and once started it plays out, so the camera never jerks mid-fall.
    const fallen = s.fallen ?? 0;
    this.fallenNow = fallen;
    if (fallen <= 0) {
      this.fallCam = 0;
      this.dropMove = false;
    } else {
      if (this.fallCam === 0 && !this.dropMove) this.dropMove = this.clear && s.alive;
      this.fallCam += (fallen - this.fallCam) * Math.min(1, dt * c.dropFollow);
      if (fallen - this.fallCam > c.dropHoldMax) this.fallCam = fallen - c.dropHoldMax;
    }
    const hold = this.dropHold;

    // --- Wipeout: letterbox bars slide in, and the camera goes round to the side ------------
    // The shot lasts from the crash until the new 2 has landed, then eases back over sideOut seconds.
    const wiped = this.wipeT >= 0;
    let easeBack = 1;
    if (wiped) {
      this.wipeT += dt;
      this.bars += (1 - this.bars) * Math.min(1, dt * 2.2);
      this.sideNow += (1 - this.sideNow) * Math.min(1, dt * c.sideIn);
      this.orbitNow = c.orbitSpeed * this.wipeT;
    } else if (this.backT >= 0) {
      this.backT += dt;
      const u = Math.min(1, this.backT / Math.max(0.05, c.sideOut));
      easeBack = 1 - u * u * (3 - 2 * u);
      this.bars = this.barsFrom * easeBack;
      this.sideNow = this.sideFrom * easeBack;
      if (u >= 1) {
        this.backT = -1;
        this.sideNow = this.bars = this.orbitNow = 0;
      }
    } else {
      this.bars += (0 - this.bars) * Math.min(1, dt * 2.2);
      this.sideNow = 0;
      this.orbitNow = 0;
    }

    // --- Add it all up -------------------------------------------------------------------
    const mood = this.moodB;
    this.moodScale += ((s.alive && !wiped ? 1 : 0.5) - this.moodScale) * Math.min(1, dt * 1.5);
    // Over an open drawbridge the camera rises and looks down, so the far leaf the bikes come down on shows from the air.
    this.bridgeK += ((s.alive && !wiped ? s.drawbridgeLift ?? 0 : 0) - this.bridgeK) * Math.min(1, dt * 3);
    const sum = (k: keyof RigSettings) =>
      mood[k] * this.moodScale + this.forkK * c.fork[k] + crane * c.crane[k] + this.punchK * c.punch[k] + this.bridgeK * c.drawbridge[k];
    const back = sum('back');
    o.x = sum('side');
    // Stay on the ramp's slope when moving back, as the base rig does.
    o.y = sum('height') - s.slope * back;
    o.z = back;
    o.aimY = sum('lookY');
    o.aimZ = -sum('lookAhead');
    // Before a fork, aim a little toward the dividing line, so both branches show.
    // (Once the fork has passed there is no gore: the last aim is held and fades with forkK. A new gore while the last
    // one's aim still shows is eased to, never jumped to.)
    if (s.goreX !== null) {
      const want = Math.max(-2, Math.min(2, (s.goreX - s.camX) * 0.35));
      this.goreAim = this.forkK < 0.01 ? want : this.goreAim + (want - this.goreAim) * Math.min(1, dt * 4);
    }
    o.aimX = this.goreAim * this.forkK;
    o.fov = sum('fov');
    o.roll = (sum('tilt') + this.bank * c.forkBank) * (Math.PI / 180);
    // Off to the side through the wipeout and the new 2's leap, drifting slowly round; back behind it after.
    o.side = this.sideNow < 1e-4 ? 0 : this.sideNow;
    o.orbit = o.side ? this.orbitNow * easeBack : 0;
    // Held back up at the edge: higher than the rig and a little further back, looking down at the bikes.
    o.y += hold;
    o.z += hold * 0.3;
    o.aimY -= hold * 0.8;
    o.letterbox = this.bars;
    // A jump: rise with the bikes and come down with them.
    if (this.jumpT >= 0) {
      this.jumpT += dt;
      const u = this.jumpT / Math.max(0.1, this.jumpAir);
      if (u >= 1) this.jumpT = -1;
      else {
        // The camera itself rises only the old amount: risen with a big jump, it would put the bikes at
        // its own eye height, on the horizon, where they read as far down the road rather than high up.
        // Instead it tilts up to follow them (jumpScale above 1), so they climb above the horizon and stay in frame.
        const k = Math.sin(Math.PI * u);
        const lead = this.jumpWho >= 1 ? 1 : 0;
        o.y += c.jumpLift * lead * k;
        o.aimY += c.jumpLift * Math.max(0, this.jumpScale - 1) * 2.5 * this.jumpWho * k;
      }
    }

    // --- Hand-held: a faint slow wander, and a fine vibration that rises with speed ---
    const h = c.handheld;
    const t = this.clock;
    const wm = c.wanderMetres * h;
    const wr = c.wanderDegrees * h * (Math.PI / 180);
    const vib = c.vibrationMetres * h * s.speedK * s.speedK * (s.alive ? 1 : 0);
    o.x += wm * noise(t * 0.37, 1.3) + vib * noise(t * 61, 4.2);
    o.y += wm * noise(t * 0.29, 7.1) + vib * noise(t * 53, 9.4);
    o.z += wm * 0.5 * noise(t * 0.23, 3.8);
    o.pitch = wr * noise(t * 0.31, 5.5);
    o.yaw = wr * noise(t * 0.26, 2.2);
    return o;
  }
}
