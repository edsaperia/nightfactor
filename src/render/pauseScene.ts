/**
 * The pause screen's picture (Ed, 2026-12-06): the riders of your high score's formation, posed facing the
 * camera from a low angle like a band photo, in front of the game frozen and blurred behind them.
 *
 * Drawing only, and only while paused: nothing here is made until the first pause, and nothing is drawn
 * during play. It uses the game's own renderer (no second graphics context) and the game's own bikes
 * (`bikeForPrime`, the same machines, palette colours and numbers as on the road).
 *
 * On pausing, main.ts draws the game's frame once more and hands it over at once (`open`), so it can be
 * copied off the screen before the browser clears it. That copy is blurred and dimmed once, and each
 * paused frame draws it behind the formation, which is rendered with a little bloom of its own.
 *
 * Everything is made `quietly`, so a seeded run draws exactly what it drew before (three.js and the bike
 * generator both draw on Math.random).
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import type { Bike } from './bike';
import { live, livePrime, quietly } from './colors';
import { makeLabel, setLabel } from './labels';
import { bikeForPrime, recolourBike } from './view';
import { factorise } from '../sim/primes';

/** the most riders drawn; a prime with more riders than fit shows a few and a "× n" for the rest */
export const POSE_MAX_RIDERS = 12;
/** the most riders of one prime drawn side by side (2⁴⁰ shows four 2s and "× 36") */
export const POSE_MAX_PACK = 4;

export interface PosedRider {
  prime: number;
  /** across (metres, + is the camera's right) and depth (+ is further from the camera) */
  x: number;
  z: number;
  /** which row, 0 at the front */
  row: number;
  /** turned this far (radians) from facing the camera, outward on its side */
  turn: number;
  /** riders of this prime not drawn, to be shown as "× n" beside this one (0 for most) */
  more: number;
}

/**
 * Who stands where. Biggest in the middle, smaller to the sides (Ed, 2026-12-06): the riders, largest
 * prime first, take the places centre, left, right, further left, further right… so 360 = 5 × 3 × 3 × 2 × 2 × 2
 * puts the 5 in the middle, a 3 either side of it and the 2s outside them. Up to `perRow` stand in the
 * front row; the rest stand behind in the gaps, in the same order. Pure, for the tests.
 */
export function poseFormation(peak: number, perRow: number, spacing = 1.3): PosedRider[] {
  const factors = factorise(Math.max(2, peak));
  // How many riders of each prime are drawn: one each first (there are at most 13 different primes
  // below the ceiling), then a pack fills out, largest prime first, while there is room.
  const shown = factors.map(() => 1);
  let total = factors.length;
  for (let pass = 1; pass < POSE_MAX_PACK && total < POSE_MAX_RIDERS; pass++) {
    for (let i = 0; i < factors.length && total < POSE_MAX_RIDERS; i++) {
      if (factors[i].e > shown[i]) {
        shown[i]++;
        total++;
      }
    }
  }
  const list: { prime: number; more: number }[] = [];
  factors.forEach((f, i) => {
    for (let k = 0; k < shown[i]; k++) list.push({ prime: f.p, more: k === shown[i] - 1 ? f.e - shown[i] : 0 });
  });
  // The front row has the biggest in the very middle, so it takes an odd number of riders; the rest stand
  // behind in the gaps (a lone smaller rider over the leader's shoulder, at 360).
  const rows: (typeof list)[] = [];
  let front = Math.min(perRow, list.length);
  if (front % 2 === 0 && front > 1) front--;
  rows.push(list.slice(0, front));
  for (let i = front; i < list.length; i += perRow) rows.push(list.slice(i, i + perRow));
  const out: PosedRider[] = [];
  rows.forEach((row, r) => {
    // centre-out places: the front row 0, −1, +1, −2, +2 …; a row behind in the gaps, −½, +½, −1½ …
    const places = row.map((_, k) =>
      r === 0 ? Math.ceil(k / 2) * (k % 2 ? -1 : 1) : (k % 2 ? 1 : -1) * (Math.floor(k / 2) + 0.5),
    );
    const widen = 1 + 0.08 * r;
    row.forEach((rider, k) => {
      const x = places[k] * spacing * widen;
      // The sides stand a little further back, so the row is a shallow arc round the camera.
      const side = Math.abs(places[k]);
      out.push({
        prime: rider.prime,
        more: rider.more,
        row: r,
        x,
        z: r * 2.0 + 0.16 * side * side,
        turn: Math.sign(places[k]) * Math.min(0.55, 0.18 + 0.09 * side),
      });
    });
  });
  return out;
}

const COMPOSITE = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tBack: { value: null as THREE.Texture | null },
    uFade: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tBack;
    uniform float uFade;
    varying vec2 vUv;
    void main() {
      vec3 back = texture2D(tBack, vUv).rgb;
      vec4 riders = texture2D(tDiffuse, vUv);
      // The riders were drawn over nothing (alpha 0): what they cover goes, their light is added.
      vec3 lit = riders.rgb;
      #ifdef TONE_MAPPING
        lit = toneMapping(lit);
      #endif
      lit = linearToOutputTexel(vec4(lit, 1.0)).rgb;
      float a = clamp(riders.a, 0.0, 1.0) * uFade;
      gl_FragColor = vec4(back * (1.0 - a) + lit * uFade, 1.0);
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

interface Posed {
  bike: Bike;
  rider: PosedRider;
  phase: number;
  label: THREE.Sprite;
  more: THREE.Sprite | null;
}

export class PauseScene {
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  private hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1.2);
  private key = new THREE.DirectionalLight(0xffffff, 2.0);
  private rimL = new THREE.DirectionalLight(0xffffff, 2.2);
  private rimR = new THREE.DirectionalLight(0xffffff, 2.2);
  /** a light passing slowly across the riders, left to right and round again */
  private sweep = new THREE.PointLight(0xffffff, 0, 9, 1.6);
  private floor: THREE.Mesh;
  private posed: Posed[] = [];
  private peak = -1;
  private time = 0;
  private fade = 0;
  private ready = false;
  private snapshot: THREE.FramebufferTexture | null = null;
  private blurA: THREE.WebGLRenderTarget | null = null;
  private blurB: THREE.WebGLRenderTarget | null = null;
  private blurQuad: THREE.Mesh | null = null;
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private composer: EffectComposer | null = null;
  private composite: ShaderPass | null = null;
  private bloom: UnrealBloomPass | null = null;
  private layoutKey = '';
  /** what the HTML around the picture needs: where the formation's top and bottom fall (0 top to 1 bottom) */
  readonly frame = { top: 0.3, bottom: 0.8 };

  constructor() {
    this.camera.layers.enable(1); // the numbers over the riders
    this.scene.add(this.hemi, this.key, this.rimL, this.rimR, this.sweep);
    this.key.position.set(-2, 1.2, 6);
    this.rimL.position.set(-6, 4, -6);
    this.rimR.position.set(6, 3, -6);
    // The ground they stand on: dark, wet, fading out all round so it never shows an edge.
    const floorMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uColor: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() } },
      vertexShader: /* glsl */ `
        varying vec2 vP;
        void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform vec3 uGlow;
        varying vec2 vP;
        void main() {
          float r = length(vP * vec2(0.09, 0.2));
          float a = smoothstep(1.0, 0.25, r);
          // a soft pool of the palette's light under the riders
          vec3 c = uColor + uGlow * smoothstep(0.7, 0.0, r) * 0.6;
          gl_FragColor = vec4(c, a * 0.92);
        }`,
    });
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(26, 12), floorMat);
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.set(0, 0, -2.5);
    this.floor.renderOrder = -1;
    this.scene.add(this.floor);
  }

  /**
   * Pausing: call straight after the game has drawn a frame to the screen, in the same task, so it can be
   * copied. Builds the formation for `peak` (unless it is already built) and starts compiling its shaders;
   * it fades in once they are ready, so the pause itself never waits on them.
   */
  open(renderer: THREE.WebGLRenderer, peak: number): void {
    quietly(() => {
      const size = renderer.getDrawingBufferSize(new THREE.Vector2());
      if (!this.snapshot || this.snapshot.image.width !== size.x || this.snapshot.image.height !== size.y) {
        this.snapshot?.dispose();
        this.snapshot = new THREE.FramebufferTexture(size.x, size.y);
      }
      renderer.copyFramebufferToTexture(this.snapshot);
      this.ensureTargets(renderer, size);
      this.blurBackground(renderer, size);
      this.paint();
      if (peak !== this.peak) this.build(peak);
    });
    this.fade = 0;
    this.time = 0;
    this.ready = false;
    renderer
      .compileAsync(this.scene, this.camera)
      .catch(() => undefined)
      .then(() => (this.ready = true));
  }

  /** Resuming: the picture's buffers go (the bikes stay built for the next pause, until the peak changes). */
  close(): void {
    this.composer?.dispose();
    this.composer = null;
    this.blurA?.dispose();
    this.blurB?.dispose();
    this.blurA = this.blurB = null;
    this.snapshot?.dispose();
    this.snapshot = null;
    this.layoutKey = '';
  }

  private ensureTargets(renderer: THREE.WebGLRenderer, size: THREE.Vector2): void {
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
    if (!this.composer) {
      const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
      const composer = new EffectComposer(renderer, target);
      composer.addPass(new RenderPass(this.scene, this.camera, undefined, new THREE.Color(0), 0));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.5, 0.45, 1.0);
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
    this.hemi.color.copy(live.hemiSky.color).multiplyScalar(1.4);
    this.hemi.groundColor.copy(live.hemiGround.color);
    this.key.color.copy(live.sodium.color).lerp(new THREE.Color(1, 1, 1), 0.5);
    this.rimL.color.copy(live.neon[0].color);
    this.rimR.color.copy(live.neon[1].color);
    this.sweep.color.copy(live.accent.color);
    const fm = this.floor.material as THREE.ShaderMaterial;
    fm.uniforms.uColor.value.copy(live.night.color).multiplyScalar(0.6);
    fm.uniforms.uGlow.value.copy(live.accent.color).multiplyScalar(0.25);
    for (const p of this.posed) {
      recolourBike(p.bike, p.rider.prime);
      setLabel(p.label, String(p.rider.prime), livePrime(p.rider.prime).color);
      if (p.more) setLabel(p.more, `×${p.rider.more}`, livePrime(p.rider.prime).color);
    }
  }

  private build(peak: number): void {
    for (const p of this.posed) {
      p.bike.group.removeFromParent();
      p.bike.dispose();
      p.label.removeFromParent();
      p.more?.removeFromParent();
    }
    this.posed = [];
    this.peak = peak;
    this.layoutKey = '';
    // The widest row is laid out when the screen's shape is known (layout); build the riders now.
    for (const rider of poseFormation(peak, 99)) {
      const bike = bikeForPrime(rider.prime);
      const label = makeLabel(0.55);
      const more = rider.more > 0 ? makeLabel(0.5) : null;
      this.scene.add(bike.group, label);
      if (more) this.scene.add(more);
      this.posed.push({ bike, rider, phase: this.posed.length * 1.7, label, more });
    }
    this.paint();
  }

  /** Stand the riders for this screen shape: a narrow screen takes fewer per row. */
  private layout(aspect: number, compact: boolean): void {
    const key = `${aspect.toFixed(3)}|${compact}`;
    if (key === this.layoutKey) return;
    this.layoutKey = key;
    const n = this.posed.length;
    const perRow = aspect < 0.8 ? (n <= 3 ? n : Math.min(5, Math.ceil(n / Math.ceil(n / 5)))) : n <= 7 ? n : Math.ceil(n / 2);
    const places = poseFormation(this.peak, Math.max(1, perRow));
    let maxX = 0;
    let rows = 1;
    places.forEach((place, i) => {
      const p = this.posed[i];
      p.rider = place;
      const b = p.bike;
      // Facing the camera, turned a little outward on each side, the further out the more.
      b.group.position.set(place.x, 0, -place.z);
      b.group.rotation.set(0, Math.PI + place.turn, 0);
      maxX = Math.max(maxX, Math.abs(place.x) + 1.1);
      rows = Math.max(rows, place.row + 1);
    });
    // The low camera: about knee height, looking up a touch, far enough back for the whole formation.
    const fov = THREE.MathUtils.degToRad(this.camera.fov);
    const hFov = 2 * Math.atan(Math.tan(fov / 2) * aspect);
    const depth = (rows - 1) * 2.0;
    const wide = (maxX / Math.tan(hFov / 2)) * 1.04;
    const tall = 1.7 / Math.tan(fov / 2);
    const dist = Math.max(wide, tall, 5);
    this.camera.position.set(0, 0.32, dist);
    // On a tall phone the formation sits lower than centre, the logo above and the score below it.
    const aimY = compact ? 1.0 : 0.95;
    this.camera.lookAt(0, aimY + depth * 0.12, -depth * 0.5);
    this.camera.updateMatrixWorld();
    // Where the formation falls on the screen, for the HTML around it.
    const top = new THREE.Vector3(0, 2.6, -depth).project(this.camera);
    const bottom = new THREE.Vector3(0, -0.15, 0.4).project(this.camera);
    this.frame.top = 0.5 - top.y / 2;
    this.frame.bottom = 0.5 - bottom.y / 2;
  }

  /**
   * Draw a paused frame. The camera keeps its framing; the riders breathe, and a light passes along them.
   * @param dt wall-clock seconds since the last frame
   */
  render(dt: number): void {
    if (!this.composer || !this.blurB) return;
    this.time += dt;
    if (this.ready) this.fade = Math.min(1, this.fade + dt / 0.45);
    const w = window.innerWidth;
    const h = window.innerHeight;
    const aspect = w / Math.max(1, h);
    this.camera.aspect = aspect;
    // On a phone the formation sits in a narrower band of the screen, between the logo and the score.
    const compact = aspect < 0.8;
    this.camera.fov = compact ? 34 : 26;
    this.camera.updateProjectionMatrix();
    this.layout(aspect, compact);

    const t = this.time;
    for (const p of this.posed) {
      const { bike, rider } = p;
      // Breathing: sitting up tall, chest rising and falling, the head turned to the camera.
      const breath = Math.sin(t * 1.6 + p.phase);
      const out = rider.turn;
      bike.setPose({
        lean: 0.2 + 0.025 * breath,
        sway: 0.03 * Math.sin(t * 0.5 + p.phase),
        twist: -out * 0.45,
        head: -out * 0.9 + 0.06 * Math.sin(t * 0.37 + p.phase * 2),
        tilt: 0,
        nod: -0.12 + 0.02 * breath,
        // The biggest, in the middle of the front row, raises a fist.
        fist: rider.row === 0 && Math.abs(rider.x) < 0.01 ? 1 : 0,
        pipe: 0,
      });
      const top = bike.height + 0.38 + 0.03 * Math.sin(t * 1.3 + p.phase);
      p.label.position.set(rider.x, top, -rider.z);
      p.label.renderOrder = 5;
      if (p.more) p.more.position.set(rider.x + (rider.x >= 0 ? 1.1 : -1.1), bike.height * 0.6, -rider.z + 0.3);
    }
    // The passing light: across the formation every 7 s, above head height, in the palette's accent.
    const span = 10;
    const s = ((t / 7) % 1) * 2 - 1;
    this.sweep.position.set(s * span * 0.6, 2.4, 1.2);
    this.sweep.intensity = 6 * Math.sin(Math.PI * (s * 0.5 + 0.5));

    const u = (this.composite!.material as THREE.ShaderMaterial).uniforms;
    u.tBack.value = this.blurB.texture;
    u.uFade.value = this.fade * this.fade * (3 - 2 * this.fade);
    this.composer.render(dt);
  }
}
