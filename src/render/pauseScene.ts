/**
 * The pause screen's picture (Ed, 2026-12-06): the bikes and riders of your high score's formation, posed
 * facing a camera almost on the ground, in front of the game frozen and blurred behind them.
 *
 * Drawing only, and only while paused: nothing here is made until the first pause, and nothing is drawn
 * during play. The bikes are the game's own (`bikeForPrime`: the same machines and palette colours).
 *
 * Two layers, so the riders stand in front of the logo (Ed: heads may run into it, in front of it):
 * - the game's canvas: on pausing, main.ts draws the game's frame once more and hands it over at once
 *   (`open`), so it can be copied off the screen before the browser clears it; the copy is blurred and
 *   dimmed once, and the game's renderer shows it there while paused;
 * - a transparent canvas of its own (`#posed`), above the logo and below the score, where the riders are
 *   drawn with a renderer of their own, made at the first pause and kept, idle, for the next.
 *
 * Everything is made `quietly`, so a seeded run draws exactly what it drew before (three.js and the bike
 * generator both draw on Math.random).
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { bikeEnvironment, makeBikeEnvironment, type Bike } from './bike';
import { live, quietly } from './colors';
import { bikeForPrime, recolourBike } from './view';
import { poseFormation, type PosedRider } from './posePlan';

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

interface Posed {
  bike: Bike;
  rider: PosedRider;
  phase: number;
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
  private showQuad: THREE.Mesh | null = null;
  private showScene = new THREE.Scene();
  /** the riders' own renderer, on the transparent canvas above the logo; made at the first pause */
  private riders: THREE.WebGLRenderer | null = null;
  /** the bikes' reflections, made for that renderer (the game's own belong to the game's renderer) */
  private env: THREE.Texture | null = null;
  private main: THREE.WebGLRenderer | null = null;
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private composer: EffectComposer | null = null;
  private composite: ShaderPass | null = null;
  private bloom: UnrealBloomPass | null = null;
  private layoutKey = '';

  constructor(private canvas: HTMLCanvasElement) {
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
      if (!this.riders) {
        this.riders = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: false, premultipliedAlpha: true });
        this.riders.setClearColor(0, 0);
        this.riders.toneMapping = THREE.ACESFilmicToneMapping;
        this.env = bikeEnvironment() ? makeBikeEnvironment(this.riders) : null;
      }
      this.riders.toneMappingExposure = renderer.toneMappingExposure;
      this.riders.setPixelRatio(renderer.getPixelRatio());
      this.riders.setSize(window.innerWidth, window.innerHeight, false);
      this.ensureComposer(this.riders);
      if (peak !== this.peak) this.build(peak);
      this.paint();
    });
    this.fade = 0;
    this.time = 0;
    this.ready = false;
    this.riders!
      .compileAsync(this.scene, this.camera)
      .catch(() => undefined)
      .then(() => (this.ready = true));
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
  }

  private ensureComposer(renderer: THREE.WebGLRenderer): void {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    if (!this.composer) {
      const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
      const composer = new EffectComposer(renderer, target);
      composer.addPass(new RenderPass(this.scene, this.camera, undefined, new THREE.Color(0), 0));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.32, 0.4, 1.0);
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
    }
  }

  private build(peak: number): void {
    for (const p of this.posed) {
      p.bike.group.removeFromParent();
      p.bike.dispose();
    }
    this.posed = [];
    this.longest = 0;
    this.peak = peak;
    this.layoutKey = '';
    // The widest row is laid out when the screen's shape is known (layout); build the riders now.
    for (const rider of poseFormation(peak, 99)) {
      const bike = bikeForPrime(rider.prime);
      // A head for each rider, in full close-up detail (every part in its own colours, the face gear): the
      // pause screen is close enough to see it. In play the folded version is kept. Chosen from the prime and
      // the rider's place, so the same peak always poses the same faces.
      bike.setHead(rider.prime * 7919 + this.posed.length * 104729, true);
      // Reflections from this renderer's own copy of the city the bikes reflect.
      const gameEnv = bikeEnvironment();
      bike.group.traverse((o) => {
        const mats = (o as THREE.Mesh).material;
        for (const m of Array.isArray(mats) ? mats : mats ? [mats] : []) {
          const std = m as THREE.MeshStandardMaterial;
          if (gameEnv && std.envMap === gameEnv) std.envMap = this.env;
        }
      });
      this.scene.add(bike.group);
      this.longest = Math.max(this.longest, this.box.setFromObject(bike.group).getSize(this.probe).z);
      this.posed.push({ bike, rider, phase: this.posed.length * 1.7 });
    }
    this.paint();
  }

  /**
   * Stand the riders for this screen shape and frame them in `band` (the part of the screen between the
   * logo and the score, 0 at the top to 1 at the bottom): a narrow screen takes fewer per row.
   */
  private layout(aspect: number, compact: boolean, band: { top: number; bottom: number }): void {
    const key = `${aspect.toFixed(3)}|${compact}|${band.top.toFixed(3)}|${band.bottom.toFixed(3)}`;
    if (key === this.layoutKey) return;
    this.layoutKey = key;
    this.camera.aspect = aspect;
    // A wide lens close in (Ed, 2026-12-06: lower, more perspective, mostly the bikes).
    this.camera.fov = compact ? 74 : 58;
    this.camera.updateProjectionMatrix();
    const n = this.posed.length;
    const perRow = compact ? (n <= 5 ? n : Math.min(5, Math.ceil(n / 2))) : n <= 7 ? n : Math.ceil(n / 2);
    // Spaced by the biggest machine shown: a titan is several times a scooter's length.
    const spacing = Math.max(compact ? 1.15 : 1.3, this.longest * 0.62);
    const places = poseFormation(this.peak, Math.max(1, perRow), spacing);
    let maxX = 0;
    let rows = 1;
    let tallest = 0;
    places.forEach((place, i) => {
      const p = this.posed[i];
      p.rider = place;
      const b = p.bike;
      // Facing the camera, turned a little outward on each side, the further out the more.
      b.group.position.set(place.x, 0, -place.z);
      b.group.rotation.set(0, Math.PI + place.turn, 0);
      if (Math.abs(place.x) + spacing * 0.7 > maxX) {
        maxX = Math.abs(place.x) + spacing * 0.7;
        this.outerZ = place.z;
      }
      rows = Math.max(rows, place.row + 1);
      if (place.row === 0) tallest = Math.max(tallest, b.height);
    });
    const depth = Math.max(...places.map((pl) => pl.z)) * (rows > 1 ? 1 : 0);
    // The camera almost on the ground, looking up at the bikes through a wide lens, so the machines fill the
    // picture and the riders rise above them in steep perspective. Its distance is whatever fits the front
    // row's bikes and riders into the band and across the screen.
    const cam = this.camera;
    const fit = (dist: number) => {
      cam.position.set(0, 0.07, dist);
      cam.lookAt(0, 0.6, -depth * 0.5 - 1);
      cam.updateMatrixWorld();
      // fitted to the bikes and the riders' chests: their heads may rise into the logo, in front of it (Ed)
      const top = this.probe.set(0, tallest * 0.72, 0).project(cam).y;
      const bottom = this.probe.set(0, -0.05, this.longest * 0.5).project(cam).y;
      const right = this.probe.set(maxX, 0.4, -this.outerZ + 0.6).project(cam).x;
      return { top, bottom, right };
    };
    const bandH = Math.max(0.1, band.bottom - band.top) * 2; // in clip space
    let dist = 6;
    for (let i = 0; i < 12; i++) {
      const f = fit(dist);
      // too tall or too wide: further back (the ratio is close to how size falls off with distance)
      // (a phone lets the outermost bikes run a little off the sides, for a bolder picture)
      const over = Math.max((f.top - f.bottom) / bandH, f.right / (compact ? 1.12 : 0.94));
      if (Math.abs(over - 1) < 0.01) break;
      dist = Math.max(2.2, dist * over);
    }
    const f = fit(dist);
    // Then slide the picture up or down so the formation sits in the band.
    // (on a tall phone a little below the middle, nearer the score)
    const at = band.top + (band.bottom - band.top) * (compact ? 0.6 : 0.5);
    const want = 1 - 2 * at; // in clip space
    const shift = want - (f.top + f.bottom) / 2;
    cam.projectionMatrix.elements[9] = -shift;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  }
  private probe = new THREE.Vector3();
  private box = new THREE.Box3();
  /** the longest machine in the formation (metres) */
  private longest = 0;
  /** how far back the outermost rider stands */
  private outerZ = 0;

  /**
   * Draw a paused frame. The camera keeps its framing; the riders breathe, and a light passes along them.
   * @param dt wall-clock seconds since the last frame
   */
  render(dt: number, band: { top: number; bottom: number }): void {
    if (!this.composer || !this.blurB || !this.riders) return;
    this.time += dt;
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
    if (this.ready) this.fade = Math.min(1, this.fade + dt / 0.45);
    const aspect = w / Math.max(1, h);
    // On a phone (portrait) the riders stand in more rows, seen through a wider lens.
    this.layout(aspect, aspect < 0.8, band);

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
    }
    // The passing light: across the formation every 7 s, above head height, in the palette's accent.
    const span = 10;
    const s = ((t / 7) % 1) * 2 - 1;
    this.sweep.position.set(s * span * 0.6, 2.4, 1.2);
    this.sweep.intensity = 6 * Math.sin(Math.PI * (s * 0.5 + 0.5));

    const u = (this.composite!.material as THREE.ShaderMaterial).uniforms;
    u.uFade.value = this.fade * this.fade * (3 - 2 * this.fade);
    this.composer.render(dt);
  }
}
