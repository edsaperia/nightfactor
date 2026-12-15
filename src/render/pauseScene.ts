/**
 * The pause screen's picture (Ed, 2026-12-06): the bikes and riders of your high score's formation, posed
 * facing a camera almost on the ground, in front of the game frozen and blurred behind them.
 *
 * Drawing only. The bikes are the game's own machines (`bikeForPrime`: the same classes and palette colours),
 * built again for this screen and refined for close-ups (src/render/closeDetail.ts: rounded edges, tread,
 * gloves, boots, a mirror visor, stitching, occlusion where parts meet). That is done in the background during
 * play (`prebuild`: in the browser's idle time between frames, or within what the obstacles leave of the
 * frame's build budget where there is no idle time to ask for), so the models are usually ready before the
 * pause; nothing is drawn during play.
 *
 * On pausing, the riders ride in out of the dark, brake, skid into their poses and settle (src/render/rideIn.ts).
 * If the models are not ready yet (a slow phone, a new formation), the headlights are seen first, far off and
 * creeping in, until they are; the bikes appear far back in the dark, behind their own glare, so nothing pops.
 *
 * Lit for close-ups: reflections of the city as it is at the pause (the frozen frame, wrapped round the
 * riders), soft shadows from the key light, rim lights in the palette's neon.
 *
 * Two layers, so the riders stand in front of the logo (Ed: heads may run into it, in front of it):
 * - the game's canvas: on pausing, main.ts draws the game's frame once more and hands it over at once
 *   (`open`), so it can be copied off the screen before the browser clears it; the copy is blurred and
 *   dimmed once, and the game's renderer shows it there while paused;
 * - a transparent canvas of its own (`#posed`), above the logo and below the score, where the riders are
 *   drawn with a renderer of their own, made at the first pause and kept, idle, for the next.
 *
 * Everything is made `quietly` (the background building `aside`), so a seeded run draws exactly what it drew
 * before (three.js and the bike generator both draw on Math.random).
 */
import * as THREE from 'three';
import { trackRenderer } from './uploadOnce';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { bikeEnvironment, type Bike } from './bike';
import { wallNow } from '../wallClock';
import { guardedEnvironment } from './graphicsHealth';
import { aside, live, quietly } from './colors';
import { bikeForPrime, recolourBike } from './view';
import { eraOf, type Era } from './bikeLadder';
import { poseFormation, type PosedRider } from './posePlan';
import { frameFormation } from './poseFrame';
import { detailBike, detailPhase, type DetailStats } from './closeDetail';
import { rideFrame, RIDE_FROM, RIDE_STAGGER, waitingDistance } from './rideIn';
import { perfEnd, perfStart } from '../perf';
import { TextureCache } from './textureCache';

const COMPOSITE = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uFade: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uFade;
    varying vec2 vUv;
    void main() {
      // The riders were drawn over nothing (alpha 0), so their colour is already weighted by their cover:
      // out onto the transparent canvas as it is, the glow of their lights adding to what lies behind.
      vec4 riders = texture2D(tDiffuse, vUv);
      vec3 lit = riders.rgb;
      #ifdef TONE_MAPPING
        lit = toneMapping(lit);
      #endif
      lit = linearToOutputTexel(vec4(lit, 1.0)).rgb;
      gl_FragColor = vec4(lit, clamp(riders.a, 0.0, 1.0)) * uFade;
    }`,
};

/** The frozen game, blurred and dimmed as the old pause card's backdrop did it (3 px blur, 55% night). */
const BLUR = {
  uniforms: {
    tSrc: { value: null as THREE.Texture | null },
    uStep: { value: new THREE.Vector2() },
    uDim: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tSrc;
    uniform vec2 uStep;
    uniform float uDim;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tSrc, vUv).rgb * 0.2270270;
      c += (texture2D(tSrc, vUv + uStep * 1.3846154).rgb + texture2D(tSrc, vUv - uStep * 1.3846154).rgb) * 0.3162162;
      c += (texture2D(tSrc, vUv + uStep * 3.2307692).rgb + texture2D(tSrc, vUv - uStep * 3.2307692).rgb) * 0.0702703;
      // The second pass dims it, as the card's rgba(7, 4, 13, 0.55) did, a little more at the bottom where the riders stand.
      float dim = uDim * (0.55 + 0.12 * (1.0 - vUv.y));
      c = mix(c, vec3(7.0, 4.0, 13.0) / 255.0, dim);
      gl_FragColor = vec4(c, 1.0);
    }`,
};

/** The blurred frame, shown on the game's canvas while paused. */
const SHOW = {
  uniforms: { tSrc: { value: null as THREE.Texture | null } },
  vertexShader: BLUR.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tSrc;
    varying vec2 vUv;
    void main() { gl_FragColor = vec4(texture2D(tSrc, vUv).rgb, 1.0); }`,
};


/** A detailed rider for the pause screen, built (or being built) in the background. */
interface Entry {
  key: string;
  prime: number;
  /** the era it is drawn in: the peak's */
  era: Era;
  /** the head's seed: from the prime and the rider's place, so the same peak always poses the same faces */
  seed: number;
  /** how many ride in its formation (a small formation is seen bigger: its riders are sculpted finer) */
  count: number;
  bike: Bike | null;
  job: Generator<boolean | void, DetailStats> | null;
  /** the next step is a long one (building the bike, or a merge): only with time to spare */
  heavy: boolean;
  stats: DetailStats | null;
  /** milliseconds spent building it, and in how many steps */
  ms: number;
  steps: number;
  /** when it was last wanted (for letting old ones go) */
  used: number;
  /** its materials point at this screen's reflections */
  adopted: boolean;
}

interface Posed {
  entry: Entry;
  bike: Bike;
  rider: PosedRider;
  phase: number;
}

/** how many detailed riders are kept (a formation shows at most 12) */
const KEEP = 18;
/** the peak must hold this long before the background starts on its formation (seconds): idle moments */
const SETTLED = 0.6;
/** the building a paused frame may do while the riders are still coming (ms) */
const PAUSED_BUDGET = 12;
/** at most this many steps of building in one call, whatever the clock says (a step is usually well under a millisecond) */
const MAX_STEPS = 48;
/** the most building one frame of play does, ms (Ed, 2026-12-15, question 657: the pause riders never cost a long frame in play) */
export const SLICE = 4;
/** one step of the detail pass runs this long before it yields (ms), so a slice is two steps at most */
const STEP_MS = 2;
/** the idle time a whole bike's building waits for (ms) */
const IDLE_NEEDED = 12;
/** seconds without idle time before the background uses the frame's build budget instead */
const STARVED = 2;

/** The formation's riders for a peak, with their keys in the cache. */
function wanted(peak: number): Want[] {
  const riders = poseFormation(peak, 99);
  // Every bike in the era of the number shown, each its own prime's size (the same rule as in play).
  // Always bikes on their machines, never hyperspace's figures of light (Ed, 2026-12-08: "Pause screen biker
  // lineup should max before the light riders"): the peak's own bike era, up to the light bike from 4.64
  // million and the starship from 215 million (bikeLadder.ts ERAS), even when paused in hyperspace.
  const era: Era = eraOf(peak);
  return riders.map((r, i) => ({ key: `${r.prime}/${era}/${i}`, prime: r.prime, era, seed: r.prime * 7919 + i * 104729, count: riders.length }));
}
type Want = { key: string; prime: number; era: Era; seed: number; count: number };

/**
 * The sculpted riders' grids for a formation of `count` riders (metres; src/render/riderBody.ts): finer
 * when they are seen bigger, coarser when there are many on the screen at once.
 */
export function sculptCells(count: number): { bodyCell: number; gloveCell: number; bootCell: number } {
  if (count <= 2) return { bodyCell: 0.012, gloveCell: 0.0056, bootCell: 0.0095 };
  if (count <= 5) return { bodyCell: 0.014, gloveCell: 0.0066, bootCell: 0.011 };
  return { bodyCell: 0.017, gloveCell: 0.008, bootCell: 0.013 };
}

/** A soft round glow, for headlights seen far off through the dark. */
function glowTexture(): THREE.Texture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.12, 'rgba(255,250,235,0.85)');
  grad.addColorStop(0.35, 'rgba(255,230,200,0.25)');
  grad.addColorStop(1, 'rgba(255,220,190,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  // a faint horizontal streak, as a lens draws a bright light
  const streak = g.createLinearGradient(0, 0, size, 0);
  streak.addColorStop(0, 'rgba(255,240,220,0)');
  streak.addColorStop(0.5, 'rgba(255,240,220,0.35)');
  streak.addColorStop(1, 'rgba(255,240,220,0)');
  g.fillStyle = streak;
  g.fillRect(0, size / 2 - 2, size, 4);
  return new THREE.CanvasTexture(c);
}

export class PauseScene {
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 400);
  private hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1.0);
  private key = new THREE.DirectionalLight(0xffffff, 2.2);
  private rimL = new THREE.DirectionalLight(0xffffff, 2.8);
  private rimR = new THREE.DirectionalLight(0xffffff, 2.8);
  /** a light passing slowly across the riders, left to right and round again */
  private sweep = new THREE.PointLight(0xffffff, 0, 9, 1.6);
  private fog = new THREE.Fog(0x000000, 30, 70);
  private posed: Posed[] = [];
  private peak = -1;
  private time = 0;
  private fade = 0;
  /** the models are built and their shaders compiled */
  private ready = false;
  private compiling = false;
  /** seconds spent waiting for the models, and riding in since they were ready */
  private waitT = 0;
  private rideT = -1;
  /** how far back the ride began (metres) */
  private from = RIDE_FROM;
  private snapshot: THREE.FramebufferTexture | null = null;
  private blurA: THREE.WebGLRenderTarget | null = null;
  private blurB: THREE.WebGLRenderTarget | null = null;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private blurQuad: THREE.Mesh | null = null;
  private quadScene = new THREE.Scene();
  private showQuad: THREE.Mesh | null = null;
  private showScene = new THREE.Scene();
  /** the riders' own renderer, on the transparent canvas above the logo; made at the first pause */
  private riders: THREE.WebGLRenderer | null = null;
  /** the bikes' reflections: the city as it was at the pause, made for that renderer */
  private env: THREE.Texture | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private main: THREE.WebGLRenderer | null = null;
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private composer: EffectComposer | null = null;
  private composite: ShaderPass | null = null;
  private bloom: UnrealBloomPass | null = null;
  private layoutKey = '';
  /** the detailed riders, built or under way */
  private cache = new Map<string, Entry>();
  /** the peak the background is building for, and since when (seconds of play) */
  private target = -1;
  private settled = 0;
  private headlights: THREE.Sprite[] = [];
  private glowTex: THREE.Texture | null = null;
  /** what the background building has done: per rider, ms and steps (for the build log, `?perf`) */
  readonly buildLog: { key: string; ms: number; steps: number; bikeMs: number; worstStep: number; trisBefore: number; trisAfter: number; energy: boolean; bodyTris: number; bodyParts?: { body: number; gloves: number; boots: number } }[] = [];

  constructor(private canvas: HTMLCanvasElement) {
    TextureCache.roots.add(this.scene);
    this.scene.add(this.hemi, this.key, this.key.target, this.rimL, this.rimR, this.sweep);
    this.key.position.set(-3, 4.5, 6);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(1024, 1024);
    this.key.shadow.radius = 4;
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.02;
    this.rimL.position.set(-6, 4, -6);
    this.rimR.position.set(6, 3, -6);
    this.scene.fog = this.fog;
    // No ground (Ed, 2026-12-06): a floor seen from a camera almost on it is edge-on, a bright line under the wheels.
  }

  // --- Building in the background --------------------------------------------------------------------

  /** One step of a rider's building (made aside: neither Math.random nor the quiet generator moves). */
  private step(e: Entry): number {
    const t0 = wallNow();
    const p0 = perfStart();
    aside(() => {
      if (e.heavy) this.heavySteps++;
      e.heavy = false;
      if (!e.bike) {
        e.bike = bikeForPrime(e.prime, e.era);
      } else if (!e.job && !e.stats) {
        // A head for each rider, in full close-up detail (every part in its own colours, the face gear).
        e.bike.setHead(e.seed, true);
        e.bike.group.traverse((o) => {
          o.castShadow = true;
          o.receiveShadow = true;
        });
        e.job = detailBike(e.bike, { ...sculptCells(e.count), riderSeed: e.seed, stepMs: STEP_MS, now: wallNow });
      } else if (e.job) {
        const r = e.job.next();
        if (r.done) {
          e.stats = r.value;
          e.job = null;
        } else e.heavy = r.value === true;
      }
    });
    const ms = wallNow() - t0;
    perfEnd(p0, e.steps === 0 ? 'pause rider bike' : 'pause rider detail');
    if (e.steps === 0) this.bikeMs.set(e.key, ms);
    e.ms += ms;
    e.steps++;
    if (e.stats && !this.buildLog.some((l) => l.key === e.key)) {
      this.buildLog.push({
        key: e.key, ms: Math.round(e.ms * 10) / 10, steps: e.steps, bikeMs: Math.round((this.bikeMs.get(e.key) ?? 0) * 10) / 10,
        worstStep: Math.round(Math.max(ms, this.worst.get(e.key) ?? 0) * 10) / 10,
        trisBefore: e.stats.trisBefore, trisAfter: e.stats.trisAfter, energy: e.stats.energy, bodyTris: e.stats.bodyTris, bodyParts: e.stats.bodyParts,
      });
      if (this.buildLog.length > 40) this.buildLog.shift();
    } else if (e.steps > 1) this.worst.set(e.key, Math.max(ms, this.worst.get(e.key) ?? 0));
    if (e.steps > 2) this.phaseWorst[detailPhase.name] = Math.max(this.phaseWorst[detailPhase.name] ?? 0, Math.round(ms * 10) / 10);
    return ms;
  }
  private worst = new Map<string, number>();
  private bikeMs = new Map<string, number>();
  /** the slowest step of each phase of the detail pass so far (ms), for the build log */
  readonly phaseWorst: Record<string, number> = {};

  private entry(w: Want): Entry {
    let e = this.cache.get(w.key);
    if (!e) {
      e = { ...w, bike: null, job: null, heavy: true, stats: null, ms: 0, steps: 0, used: 0, adopted: false };
      this.cache.set(w.key, e);
    }
    e.used = performance.now();
    return e;
  }

  /** Build for `peak`'s formation for up to `budget` ms; true once every rider is done. */
  private buildFor(peak: number, budget: number, heavyOk: boolean): boolean {
    // (on the wall clock, src/wallClock.ts: the bench holds performance.now() still within a frame, and a time-box
    // read on that never ran out there)
    const t0 = wallNow();
    // Also a cap on the steps, should the clock not move (a coarse one).
    let steps = 0;
    for (const w of wanted(peak)) {
      const e = this.entry(w);
      while (!e.stats) {
        const spent = wallNow() - t0;
        if (spent >= budget || steps++ >= MAX_STEPS) return false;
        // A long step (a whole bike, a merge) only when allowed: idle time, or the pause itself.
        if (e.heavy && !heavyOk) return false;
        this.step(e);
        heavyOk = false;
      }
    }
    this.trim(peak);
    return true;
  }

  /** Let go of the riders not in the formation shown or wanted, beyond `KEEP`. */
  private trim(peak: number): void {
    if (this.cache.size <= KEEP) return;
    const keep = new Set([...wanted(peak), ...(this.peak > 0 ? wanted(this.peak) : [])].map((w) => w.key));
    const old = [...this.cache.values()].filter((e) => !keep.has(e.key)).sort((a, b) => a.used - b.used);
    while (this.cache.size > KEEP && old.length) {
      const e = old.shift()!;
      this.cache.delete(e.key);
      e.bike?.group.removeFromParent();
      e.bike?.dispose();
    }
  }

  /**
   * During play, every frame: build the detailed riders of `peak`'s formation in the background, once the
   * peak has held for a moment: in the browser's idle time, or (without it) within `room` ms, what the
   * frame's build budget has left.
   */
  prebuild(peak: number, room: number, dt: number): void {
    if (peak !== this.target) {
      this.target = peak;
      this.settled = 0;
      return;
    }
    this.settled += dt;
    if (this.settled < SETTLED) return;
    // In the browser's idle time, between frames, where it holds nothing up: small steps while the idle
    // stretch lasts, a long one (a whole bike, the generator's work in one piece; merging a batch) only when
    // it has a good stretch. Where there is no idle callback (Safari), in the frame, within what is left of
    // its build budget, a long step only in a frame whose budget is untouched.
    this.starved += dt;
    this.sinceHeavy += dt;
    // (a busy device may never be idle: after 2 s without idle time, the frame's budget is used after all,
    // a long step at most every half second)
    if (typeof requestIdleCallback !== 'function' || this.starved > STARVED) {
      if (room > 0.5) {
        const heavyOk = room >= 3.5 && this.sinceHeavy > 0.5;
        const before = this.heavySteps;
        this.buildFor(peak, Math.min(room, SLICE), heavyOk);
        if (this.heavySteps !== before) this.sinceHeavy = 0;
      }
    }
    if (typeof requestIdleCallback !== 'function' || this.idleAsked || this.isBuilt(peak)) return;
    this.idleAsked = true;
    requestIdleCallback((deadline) => {
      this.idleAsked = false;
      if (this.target !== peak) return;
      for (const w of wanted(peak)) {
        const e = this.entry(w);
        while (!e.stats) {
          const left = deadline.timeRemaining();
          if (left < (e.heavy ? IDLE_NEEDED : 3)) return;
          this.step(e);
          this.starved = 0;
        }
      }
      this.trim(peak);
    });
  }
  /** seconds of play without idle time to build in, and since the last long step in a frame */
  private starved = 0;
  private sinceHeavy = 0;
  private heavySteps = 0;
  private idleAsked = false;

  /** Whether the riders for `peak` are all built (for the checks). */
  isBuilt(peak: number): boolean {
    return wanted(peak).every((w) => this.cache.get(w.key)?.stats);
  }

  // --- Pausing -----------------------------------------------------------------------------------------

  /**
   * Pausing: call straight after the game has drawn a frame to the screen, in the same task, so it can be
   * copied. Takes the formation for `peak` from the background's work (what is missing is built while the
   * headlights come), captures the city for the reflections, and starts the ride-in.
   */
  open(renderer: THREE.WebGLRenderer, peak: number): void {
    this.main = renderer;
    quietly(() => {
      const size = renderer.getDrawingBufferSize(new THREE.Vector2());
      if (!this.snapshot || this.snapshot.image.width !== size.x || this.snapshot.image.height !== size.y) {
        this.snapshot?.dispose();
        this.snapshot = new THREE.FramebufferTexture(size.x, size.y);
      }
      renderer.copyFramebufferToTexture(this.snapshot);
      this.ensureTargets(size);
      this.blurBackground(renderer, size);
      this.showBackground();
      const pixels = this.readCity(renderer);
      if (!this.riders) {
        this.riders = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: false, premultipliedAlpha: true });
        trackRenderer(this.riders);
        this.riders.setClearColor(0, 0);
        this.riders.toneMapping = THREE.ACESFilmicToneMapping;
        this.riders.shadowMap.enabled = true;
        this.riders.shadowMap.type = THREE.PCFShadowMap;
        this.glowTex = glowTexture();
      }
      this.riders.toneMappingExposure = renderer.toneMappingExposure;
      // (never below 1x: the game's lowest levels draw smaller than the window, question 665, but the pause stands still)
      this.riders.setPixelRatio(this.lighter >= 2 ? 1 : Math.max(1, renderer.getPixelRatio()));
      this.riders.setSize(window.innerWidth, window.innerHeight, false);
      this.makeEnvironment(pixels);
      this.ensureComposer(this.riders);
      if (peak !== this.peak) this.build(peak);
      for (const p of this.posed) this.adopt(p.entry);
      this.paint();
    });
    this.fade = 0;
    this.time = 0;
    this.waitT = 0;
    this.rideT = -1;
    this.ready = false;
    this.compiling = false;
    this.layoutKey = '';
    for (const p of this.posed) if (p.bike) p.bike.group.visible = false;
  }

  /** The blurred city, small, read back for the reflections (the riders' renderer is another context). */
  private readCity(renderer: THREE.WebGLRenderer): Uint8Array | null {
    if (!this.blurB) return null;
    const W = 128;
    const H = 64;
    if (!this.envTarget) this.envTarget = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false });
    const mat = this.showQuad!.material as THREE.ShaderMaterial;
    mat.uniforms.tSrc.value = this.blurB.texture;
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(this.envTarget);
    renderer.render(this.showScene, this.quadCam);
    const out = new Uint8Array(W * H * 4);
    renderer.readRenderTargetPixels(this.envTarget, 0, 0, W, H, out);
    renderer.setRenderTarget(before);
    return out;
  }

  /**
   * The reflections: the frozen city wrapped round the riders (mirrored to fill the sphere, its top as the
   * sky, its bottom as the wet road), its neon pushed bright so paint and chrome catch it, then prefiltered.
   */
  private makeEnvironment(px: Uint8Array | null): void {
    if (!this.riders) return;
    const W = 256;
    const H = 128;
    const data = new Uint16Array(W * H * 4);
    const toLin = (c: number) => Math.pow(c / 255, 2.2);
    for (let y = 0; y < H; y++) {
      const lat = y / (H - 1); // 0 the bottom of the sphere, 1 the top
      for (let x = 0; x < W; x++) {
        // mirrored twice round, so the seam never shows
        const u = x / W;
        const m = 1 - Math.abs(((u * 2) % 2) - 1);
        let r = 0.02;
        let g = 0.015;
        let b = 0.03;
        if (px) {
          const sx = Math.min(127, Math.floor(m * 127));
          const sy = Math.min(63, Math.floor(lat * 63));
          const o = (sy * 128 + sx) * 4;
          r = toLin(px[o]);
          g = toLin(px[o + 1]);
          b = toLin(px[o + 2]);
        }
        const lum = 0.3 * r + 0.6 * g + 0.1 * b;
        // the bright parts are lights: lift them well above white
        const gain = (1.3 + 10 * lum * lum) * (lat < 0.45 ? 0.6 : 1);
        const o = (y * W + x) * 4;
        data[o] = THREE.DataUtils.toHalfFloat(r * gain);
        data[o + 1] = THREE.DataUtils.toHalfFloat(g * gain);
        data[o + 2] = THREE.DataUtils.toHalfFloat(b * gain);
        data[o + 3] = THREE.DataUtils.toHalfFloat(1);
      }
    }
    const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.LinearSRGBColorSpace;
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    // Over it, the same street lights the game's reflections are made of (makeBikeEnvironment): lamps
    // overhead, cyan and magenta neon either side, a pink glow ahead. They carry the paint's colour.
    const scene = new THREE.Scene();
    scene.background = tex;
    const strip = (color: number, power: number, x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) }));
      m.position.set(x, y, z);
      scene.add(m);
    };
    strip(0xffb060, 5, 0, 9, 0, 3, 0.3, 26);
    strip(0xffb060, 3.5, 0, 9, -14, 14, 0.3, 2);
    strip(0x00e5ff, 3, -12, 2.5, 0, 0.4, 3, 30);
    strip(0xff2bd6, 3, 12, 2.5, 0, 0.4, 3, 30);
    strip(0xff5a8a, 1.6, 0, 4, -30, 50, 9, 0.5);
    strip(0x6a4a8a, 0.6, 0, 6, 30, 50, 12, 0.5);
    // (should its shaders not link in this context, the riders go without reflections: graphicsHealth.ts)
    const riders = this.riders;
    const rt = guardedEnvironment(
      riders,
      'pause env map failed: fallback',
      () => {
        const pmrem = new THREE.PMREMGenerator(riders);
        const made = pmrem.fromScene(scene, 0.03);
        pmrem.dispose();
        return made;
      },
      (made) => made.dispose(),
    );
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
    tex.dispose();
    this.envRT?.dispose();
    this.envRT = rt;
    this.env = rt ? rt.texture : null;
    for (const e of this.cache.values()) e.adopted = false;
  }

  /** Point a rider's reflections at this screen's city. */
  private adopt(e: Entry): void {
    if (e.adopted || !e.bike) return;
    e.adopted = true;
    const gameEnv = bikeEnvironment();
    e.bike.group.traverse((o) => {
      const mats = (o as THREE.Mesh).material;
      for (const m of Array.isArray(mats) ? mats : mats ? [mats] : []) {
        const std = m as THREE.MeshStandardMaterial;
        if (std.isMeshStandardMaterial && (std.envMap === gameEnv || std.envMap === null || std.envMap !== this.env)) std.envMap = this.env;
      }
    });
  }

  /** The blurred frame on the game's canvas (again after a resize, which clears it). */
  private showBackground(): void {
    if (!this.main || !this.blurB) return;
    if (!this.showQuad) {
      this.showQuad = new THREE.Mesh(
        new THREE.PlaneGeometry(2, 2),
        new THREE.ShaderMaterial({ ...SHOW, uniforms: THREE.UniformsUtils.clone(SHOW.uniforms), depthTest: false, depthWrite: false }),
      );
      this.showScene.add(this.showQuad);
    }
    (this.showQuad.material as THREE.ShaderMaterial).uniforms.tSrc.value = this.blurB.texture;
    this.main.setRenderTarget(null);
    this.main.render(this.showScene, this.quadCam);
  }

  /** Resuming, at once: the picture's buffers go (the riders stay built for the next pause). */
  close(): void {
    this.composer?.dispose();
    this.composer = null;
    this.blurA?.dispose();
    this.blurB?.dispose();
    this.blurA = this.blurB = null;
    this.snapshot?.dispose();
    this.snapshot = null;
    this.layoutKey = '';
    this.rideT = -1;
    this.riders?.clear();
  }

  private ensureTargets(size: THREE.Vector2): void {
    const w = Math.max(1, Math.round(size.x / 2));
    const h = Math.max(1, Math.round(size.y / 2));
    if (!this.blurA || this.blurA.width !== w || this.blurA.height !== h) {
      this.blurA?.dispose();
      this.blurB?.dispose();
      this.blurA = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false });
      this.blurB = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false });
    }
    if (!this.blurQuad) {
      this.blurQuad = new THREE.Mesh(
        new THREE.PlaneGeometry(2, 2),
        new THREE.ShaderMaterial({ ...BLUR, uniforms: THREE.UniformsUtils.clone(BLUR.uniforms), depthTest: false, depthWrite: false }),
      );
      this.quadScene.add(this.blurQuad);
    }
    if (!this.showQuad) this.showBackground();
  }

  private ensureComposer(renderer: THREE.WebGLRenderer): void {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    if (!this.composer) {
      const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
      const composer = new EffectComposer(renderer, target);
      composer.addPass(new RenderPass(this.scene, this.camera, undefined, new THREE.Color(0), 0));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.2, 0.35, 1.25);
      composer.addPass(this.bloom);
      this.composite = new ShaderPass(COMPOSITE);
      (this.composite.material as THREE.ShaderMaterial).toneMapped = true;
      composer.addPass(this.composite);
      this.composer = composer;
    }
    this.composer.setPixelRatio(1);
    this.composer.setSize(size.x, size.y);
  }

  /** Blur the copied frame into blurB: across at half size, then down (where it is dimmed too). */
  private blurBackground(renderer: THREE.WebGLRenderer, size: THREE.Vector2): void {
    const mat = this.blurQuad!.material as THREE.ShaderMaterial;
    const u = mat.uniforms;
    // The card blurred by 3 CSS pixels; at half size that is 1.5 pixels per pixel of screen density.
    const dpr = size.x / Math.max(1, window.innerWidth);
    const spread = (1.5 * dpr) / 1.6;
    const before = renderer.getRenderTarget();
    u.tSrc.value = this.snapshot;
    u.uStep.value.set(spread / this.blurA!.width, 0);
    u.uDim.value = 0;
    renderer.setRenderTarget(this.blurA);
    renderer.render(this.quadScene, this.quadCam);
    u.tSrc.value = this.blurA!.texture;
    u.uStep.value.set(0, spread / this.blurA!.height);
    u.uDim.value = 1;
    renderer.setRenderTarget(this.blurB);
    renderer.render(this.quadScene, this.quadCam);
    renderer.setRenderTarget(before);
  }

  /** Light the riders in the palette's colours as they are now. */
  private paint(): void {
    this.hemi.color.copy(live.hemiSky.color).multiplyScalar(1.2);
    this.hemi.groundColor.copy(live.hemiGround.color);
    this.key.color.copy(live.sodium.color).lerp(new THREE.Color(1, 1, 1), 0.5);
    this.rimL.color.copy(live.neon[0].color);
    this.rimR.color.copy(live.neon[1].color);
    this.sweep.color.copy(live.accent.color);
    for (const p of this.posed) if (p.bike) recolourBike(p.bike, p.rider.prime);
  }

  /** Take the formation for `peak`: its riders from the cache (missing ones are built while paused). */
  private build(peak: number): void {
    for (const p of this.posed) p.bike?.group.removeFromParent();
    this.posed = [];
    this.longest = 0;
    this.peak = peak;
    this.layoutKey = '';
    const riders = poseFormation(peak, 99);
    wanted(peak).forEach((w, i) => {
      const entry = this.entry(w);
      // a stand-in until it is built: posed is filled in as riders finish (see `render`)
      this.posed.push({ entry, bike: entry.bike!, rider: riders[i], phase: i * 1.7 });
    });
    for (const s of this.headlights) s.removeFromParent();
    this.headlights = [];
    for (let i = 0; i < this.posed.length; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0xfff1dc, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
      s.visible = false;
      this.scene.add(s);
      this.headlights.push(s);
    }
    this.bloomBoost = 0;
  }

  /** Once every rider is built: put them in the scene, measured, and compile their shaders. */
  private assemble(): void {
    let energy = false;
    for (const p of this.posed) {
      p.bike = p.entry.bike!;
      this.adopt(p.entry);
      if (!p.bike.group.parent) this.scene.add(p.bike.group);
      p.bike.group.position.set(0, 0, 0);
      p.bike.group.rotation.set(0, 0, 0);
      p.bike.group.updateMatrixWorld(true);
      this.longest = Math.max(this.longest, this.box.setFromObject(p.bike.group).getSize(this.probe).z);
      if (p.entry.stats?.energy) energy = true;
    }
    // Bikes of light glow more on this screen: their struts of light bloom (Ed, 2026-12-09, a pause-screen photo of light
    // bikes whose purple struts did not glow; it was 0.45 with a threshold of 0.8, under which they never bloomed; Ed chose
    // this, the strongest of the glows shown to him: "I like this one").
    this.bloomBoost = energy ? 0.85 : 0;
    this.paint();
    this.layoutKey = '';
    this.compiling = true;
    for (const p of this.posed) p.bike.group.visible = true;
    const done = () => {
      this.ready = true;
      this.compiling = false;
    };
    this.riders!.compileAsync(this.scene, this.camera).catch(() => undefined).then(done);
    for (const p of this.posed) p.bike.group.visible = false;
  }
  private bloomBoost = 0;

  /**
   * Stand the riders for this screen shape and frame them in `band` (the part of the screen between the
   * logo and the score, 0 at the top to 1 at the bottom): a narrow screen takes fewer per row.
   */
  private layout(aspect: number, compact: boolean, band: { top: number; bottom: number }): void {
    const key = `${aspect.toFixed(3)}|${compact}|${band.top.toFixed(3)}|${band.bottom.toFixed(3)}|${this.ready}`;
    if (key === this.layoutKey) return;
    this.layoutKey = key;
    this.camera.aspect = aspect;
    // A wide lens close in (Ed, 2026-12-06: lower, more perspective, mostly the bikes).
    this.camera.fov = compact ? 74 : 58;
    this.camera.updateProjectionMatrix();
    const n = this.posed.length;
    const perRow = compact ? (n <= 5 ? n : Math.min(5, Math.ceil(n / 2))) : n <= 7 ? n : Math.ceil(n / 2);
    // Spaced by the biggest machine shown: a titan is several times a scooter's length.
    const longest = this.longest || 2.2;
    const spacing = Math.max(compact ? 1.15 : 1.3, longest * 0.62);
    const places = poseFormation(this.peak, Math.max(1, perRow), spacing);
    const boxes: THREE.Box3[] = [];
    places.forEach((place, i) => {
      const p = this.posed[i];
      p.rider = place;
      if (!p.bike) {
        // not built yet: a stand-in box the size of a street bike, to frame the headlights by
        boxes.push(new THREE.Box3(new THREE.Vector3(place.x - 0.5, 0, -place.z - 1.1), new THREE.Vector3(place.x + 0.5, 1.6, -place.z + 1.1)));
        return;
      }
      const b = p.bike;
      // Facing the camera, turned a little outward on each side, the further out the more.
      b.group.position.set(place.x, 0, -place.z);
      b.group.rotation.set(0, Math.PI + place.turn, 0);
      // measured as posed (sitting up, the leader's fist raised)
      this.pose(p, 0, 1);
      b.group.updateMatrixWorld(true);
      boxes.push(new THREE.Box3().setFromObject(b.group));
    });
    // The camera stands back until every machine's whole box fits (src/render/poseFrame.ts).
    frameFormation(this.camera, boxes, band);
    // The fog: nothing posed is touched by it; further back up the road the dark closes in.
    const all = new THREE.Box3();
    for (const b of boxes) all.union(b);
    const far = this.camera.position.distanceTo(new THREE.Vector3(all.min.x, 0, all.min.z));
    this.fog.near = far + 2;
    this.fog.far = far + 38;
    // The key light's shadow covers the formation.
    const c = all.getCenter(new THREE.Vector3());
    const r = all.getSize(new THREE.Vector3()).length() / 2 + 0.5;
    this.key.target.position.copy(c);
    this.key.position.copy(c).add(new THREE.Vector3(-3, 4.5, 6).normalize().multiplyScalar(r + 6));
    const sc = this.key.shadow.camera;
    sc.left = sc.bottom = -r;
    sc.right = sc.top = r;
    sc.near = 0.5;
    sc.far = r * 2 + 12;
    sc.updateProjectionMatrix();
    this.key.target.updateMatrixWorld();
  }

  /** Sitting: breathing, chest rising and falling, the head turned to the camera; `sit` 0 is tucked in, riding. */
  private pose(p: Posed, t: number, sit: number): void {
    const breath = Math.sin(t * 1.6 + p.phase) * sit;
    const out = p.rider.turn * sit;
    p.bike.setPose({
      lean: -0.16 + 0.36 * sit + 0.025 * breath,
      sway: 0.03 * Math.sin(t * 0.5 + p.phase) * sit,
      twist: -out * 0.45,
      head: -out * 0.9 + 0.06 * Math.sin(t * 0.37 + p.phase * 2) * sit,
      tilt: 0,
      nod: 0.12 - 0.24 * sit + 0.02 * breath,
      // The biggest raises a fist, once stopped.
      fist: p === this.posed[0] ? Math.max(0, sit * 2 - 1) : 0,
      pipe: 0,
    });
  }

  private probe = new THREE.Vector3();
  private box = new THREE.Box3();
  /** the longest machine in the formation (metres) */
  private longest = 0;
  private lamp = new THREE.Vector3();

  /**
   * Draw a paused frame: the headlights while the models finish, then the ride-in, then the riders breathing
   * as a light passes along them.
   * @param dt wall-clock seconds since the last frame
   */
  render(dt: number, band: { top: number; bottom: number }): void {
    if (!this.composer || !this.blurB || !this.riders) return;
    this.time += dt;
    // (an overloaded jacket number steps through its pages, glitching: jacket.ts)
    for (const p of this.posed) p.bike?.tick?.(dt);
    const w = window.innerWidth;
    const h = window.innerHeight;
    const cw = Math.round(w * this.riders.getPixelRatio());
    const ch = Math.round(h * this.riders.getPixelRatio());
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      // The screen changed shape: both canvases are cleared, so size the riders' and show the frame again.
      this.riders.setSize(w, h, false);
      this.ensureComposer(this.riders);
      this.showBackground();
    }
    // Whatever is still to build, while the headlights come.
    if (!this.ready && !this.compiling) {
      if (this.buildFor(this.peak, PAUSED_BUDGET, true)) quietly(() => this.assemble());
    }
    this.fade = Math.min(1, this.fade + dt / 0.45);
    const aspect = w / Math.max(1, h);
    // On a phone (portrait) the riders stand in more rows, seen through a wider lens.
    this.layout(aspect, aspect < 0.8, band);

    const t = this.time;
    if (!this.ready) this.waitT += dt;
    else if (this.rideT < 0) {
      // Ready: ride in from where the headlights are (or from the usual distance, if they were never seen).
      this.rideT = 0;
      this.from = this.waitT < 0.15 ? RIDE_FROM : waitingDistance(this.waitT);
      for (const p of this.posed) p.bike.group.visible = true;
    } else this.rideT += dt;

    const n = this.posed.length;
    this.posed.forEach((p, i) => {
      const s = this.headlights[i];
      const place = p.rider;
      if (!this.ready) {
        // Far off up the road, a pair of lights creeping in through the dark.
        const d = waitingDistance(this.waitT + i * 0.05);
        s.visible = true;
        s.position.set(place.x, 0.85, -place.z - d);
        s.scale.setScalar(1.7 + 0.15 * Math.sin(t * 13 + i));
        s.material.opacity = Math.min(1, this.waitT * 2.5);
        return;
      }
      // the outer riders set off first, the leader last
      const f = rideFrame(this.rideT - RIDE_STAGGER * (n - 1 - i), this.from);
      const b = p.bike;
      const side = place.turn === 0 ? 1 : Math.sign(place.turn);
      b.group.position.set(place.x * (1 + 0.35 * (f.dist / Math.max(1, this.from))), 0, -place.z - f.dist);
      b.group.rotation.set(-f.dive, Math.PI + place.turn * f.turn, side * f.roll, 'YXZ');
      // the wheels turn with the ground going by
      const scale = b.spec.scale || 1;
      for (let k = 0; k < 2; k++) b.wheels[k].rotation.z += (f.speed * dt) / Math.max(0.05, b.wheelRadii[k] * scale);
      this.pose(p, t, f.sit);
      // the headlight's glare, fading as the bike comes out of the dark into the light
      this.lamp.copy(b.headLight).applyEuler(b.group.rotation).add(b.group.position);
      const near = 1 - f.dist / Math.max(1, this.from);
      s.visible = near < 0.85;
      s.position.copy(this.lamp);
      s.scale.setScalar(1.7 * (1 - near * 0.5));
      s.material.opacity = 1 - Math.min(1, near / 0.85);
    });
    // The passing light: across the formation every 7 s, above head height, in the palette's accent.
    const span = 10;
    const sw = ((t / 7) % 1) * 2 - 1;
    this.sweep.position.set(sw * span * 0.6, 2.4, 1.2);
    this.sweep.intensity = 6 * Math.sin(Math.PI * (sw * 0.5 + 0.5));
    if (this.bloom) {
      // Bikes of light: their lines of light bloom (a lower threshold, a little more strength).
      this.bloom.strength = 0.2 + this.bloomBoost;
      this.bloom.threshold = this.bloomBoost > 0 ? 0.6 : 1.25;
      this.bloom.radius = this.bloomBoost > 0 ? 0.6 : 0.35;
    }
    this.govern(dt);

    const u = (this.composite!.material as THREE.ShaderMaterial).uniforms;
    u.uFade.value = this.fade * this.fade * (3 - 2 * this.fade);
    this.composer.render(dt);
  }

  /**
   * Keeping the pause screen smooth on a device that struggles with it: once the riders are drawn, if the
   * frames run slower than about 40 a second (the median over 45 frames), the shadows go; if still slow, the
   * pixel ratio drops to 1. Kept for later pauses (it is the device).
   */
  private govern(dt: number): void {
    if (!this.ready || this.lighter >= 2 || dt <= 0 || dt >= 0.5) return;
    this.frameTimes.push(dt);
    if (this.frameTimes.length < 45) return;
    const median = [...this.frameTimes].sort((a, b) => a - b)[22];
    this.frameTimes.length = 0;
    if (median < 0.025) return;
    this.lighter++;
    if (this.lighter === 1) this.key.castShadow = false;
    else if (this.riders) {
      this.riders.setPixelRatio(1);
      this.riders.setSize(window.innerWidth, window.innerHeight, false);
      this.ensureComposer(this.riders);
    }
  }
  private frameTimes: number[] = [];
  /** how far the pause screen has been lightened on this device (0 not at all, 1 no shadows, 2 also 1x) */
  private lighter = 0;

  /** For the checks: the ride's state. */
  get rideState(): { ready: boolean; waiting: number; riding: number; riders: number; lighter: number } {
    return { ready: this.ready, waiting: this.waitT, riding: this.rideT, riders: this.posed.length, lighter: this.lighter };
  }
}
