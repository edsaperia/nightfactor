/**
 * The game in a headset, from inside its world (Ed, 2026-12-30, questions 766 and 767: "Inside the world would look awesome"), by WebXR in the browser. Fetched only
 * where the browser says it can (there.ts); begun by the pause screen's button, for a browser lets no page begin it by itself.
 *
 * The whole picture is drawn as it always is, twice, once from each eye, and laid into the headset's buffer: so the glow and all the colours are the game's own and
 * nothing is compiled anew. What is different: the camera is level, and neither shakes nor rolls nor swings (View.render asks `still`); there is no lens and no wet
 * reflection unless asked (`?vrquality=2`); the dial floats ahead, and a panel stands there when paused, for nothing of the page is seen in a headset.
 * The picture is made smaller when the headset's frames are missed (`Pace`), and is never made larger again in that ride.
 */
import * as THREE from 'three';
import type { View } from '../render/view';
import { glitch } from '../render/glitch';
import { look } from '../render/look';
import { Presses, type Held, type Way } from './input';

export const VR = {
  /** how sharp the headset's own buffer is asked to be, over what its browser recommends, up to the panels' own; the share of it each eye is drawn at to begin with, and at the least */
  sharper: 1.3, scale: 1, least: 0.5,
  /** edges smoothed: samples a pixel */
  samples: 4,
  /** seconds the camera takes to come in behind the riders as they change lane, and to swing round as their road turns */
  follow: 0.28, swing: 0.45,
  /** the dial: metres ahead of the eyes, over them, and across */
  dial: { ahead: 11, up: 2.6, wide: 5 },
  panel: { ahead: 5, up: 0, wide: 3.4 },
  /** metres: as near and as far as anything is drawn, the city's and hyperspace's */
  near: 0.1, far: 2400,
};

/**
 * How large a picture the headset can keep up with. A couple of seconds of frames, a quarter of them late, and the next is smaller, a step at a time (a headset shows a
 * frame or waits a whole one, so one step may show nothing). But if the smallest is no quicker, it was not the picture that was slow (the page's own work, or the stream to
 * the headset), and it goes back to the first and stays, for a smaller one would only be a worse one. Pure.
 */
export class Pace {
  private frames: number[] = [];
  private first: { scale: number; ms: number } | null = null;
  settled = false;
  constructor(public scale: number, private readonly least: number) {}
  /** `ms` since the last frame, `want` what one should take, `work` what of it was the page's own; true when `scale` has changed */
  step(ms: number, want: number, work = 0): boolean {
    // (a pause, or a hitch, is not a slow picture)
    if (ms > 200) { this.frames.length = 0; return false; }
    if (this.settled) return false;
    this.frames.push(ms);
    if (this.frames.length < Math.max(30, 2000 / want)) return false;
    const n = this.frames.length, slow = this.frames.filter((m) => m > want * 1.4).length / n, mean = this.frames.reduce((a, b) => a + b, 0) / n;
    this.frames.length = 0;
    if (slow <= 0.25) { this.first = null; return false; }
    if (this.scale <= this.least) {
      if (!this.first || mean < this.first.ms * 0.85) return false;
      this.scale = this.first.scale;
      return (this.settled = true);
    }
    if (work > want * 0.9) return false;
    this.first ??= { scale: this.scale, ms: mean };
    this.scale = Math.max(this.least, this.scale * 0.82);
    return true;
  }
}

const QUAD_VERT = `precision highp float; uniform mat4 modelViewMatrix, projectionMatrix; attribute vec3 position; attribute vec2 uv; varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const QUAD_FRAG = `precision highp float; uniform sampler2D tMap; varying vec2 vUv; void main() { gl_FragColor = texture2D(tMap, vUv); }`;
/** A canvas standing in the air, as it is (no bend of the road, no tone mapping: its own shader). */
class Board {
  readonly mesh: THREE.Mesh;
  private texture: THREE.CanvasTexture;
  private w = 0;
  private h = 0;
  private at = -1e9;
  constructor(private readonly canvas: HTMLCanvasElement, private readonly place: { ahead: number; up: number; wide: number }) {
    this.texture = this.fresh();
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.RawShaderMaterial({ vertexShader: QUAD_VERT, fragmentShader: QUAD_FRAG, uniforms: { tMap: { value: this.texture } },
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
    this.mesh.frustumCulled = false;
  }
  private fresh(): THREE.CanvasTexture {
    const t = new THREE.CanvasTexture(this.canvas);
    t.colorSpace = THREE.NoColorSpace;
    t.premultiplyAlpha = true;
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
    return t;
  }
  /** Stood ahead of `from`; its picture sent again at most every `every` ms. */
  update(from: THREE.Vector3, facing: THREE.Quaternion, now: number, every: number): void {
    const { width, height } = this.canvas, p = this.place;
    if (width < 2 || height < 2) { this.mesh.visible = false; return; }
    this.mesh.visible = true;
    // (another size is another texture)
    if (width !== this.w || height !== this.h) {
      this.texture.dispose();
      this.texture = this.fresh();
      (this.mesh.material as THREE.RawShaderMaterial).uniforms.tMap.value = this.texture;
      this.w = width; this.h = height; this.at = -1e9;
    }
    if (now - this.at >= every) { this.texture.needsUpdate = true; this.at = now; }
    this.mesh.position.set(0, p.up, -p.ahead).applyQuaternion(facing).add(from);
    this.mesh.quaternion.copy(facing);
    this.mesh.scale.set(p.wide, (p.wide * height) / width, 1);
    this.mesh.updateMatrixWorld();
  }
  dispose(): void { this.texture.dispose(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}

const UPRIGHT = new THREE.Vector3(0, 1, 0);
/** `eye`, straight behind riders at `z`, swung round them so that it looks along a road that runs `turn` to the right. Pure. */
export function swungBehind(eye: { x: number; z: number }, z: number, turn: number): void {
  const back = eye.z - z;
  eye.x -= Math.sin(turn) * back;
  eye.z = z + Math.cos(turn) * back;
}

export interface Rider {
  /** a way pressed while riding */ press(way: Way): void;
  /** pause, or ride on */ pause(): void; resume(): void; readonly paused: boolean;
  /** the headset has been left, or has gone */ left(): void;
  readonly dist: number; readonly peak: number;
}

export class Vr {
  private session: XRSession | null = null;
  private space: XRReferenceSpace | null = null;
  private layer: XRWebGLLayer | null = null;
  private target: THREE.WebGLRenderTarget | null = null;
  private frame: XRFrame | null = null;
  private readonly overlay = new THREE.Scene();
  private dial: Board | null = null;
  private panel: Board | null = null;
  private readonly paper = document.createElement('canvas');
  private written = '';
  private readonly presses = new Presses();
  private pace = new Pace(VR.scale, VR.least);
  /** the page's own work in a frame, ms, eased */
  private work = 0;
  /** how far across the camera has been moved to stand behind the riders */
  private behind = NaN;
  private readonly riders = new THREE.Vector3();
  /** how far round the view is turned to look along the road, radians, to the right */
  private along = NaN;
  private lastAt = 0;
  private ms = 0;
  private was: { quality: number; auto: boolean; lite: boolean; ratio: number } | null = null;
  /** where the head was as it began, or as the ride went on: straight ahead and at home from there */
  private home: { at: THREE.Vector3; turn: THREE.Quaternion } | null = null;
  constructor(private readonly view: View, private readonly rider: Rider, private readonly dialCanvas: () => HTMLCanvasElement | null, private readonly ask: { scale?: number; quality?: number } = {}) {}

  get on(): boolean { return !!this.session; }
  /** View.render: the camera is level and still. */
  readonly still = true;
  /** the picture is smaller than the headset's, and stretched to it: sharpened a little (View.resize) */
  get small(): boolean { return this.pace.scale < 0.98; }

  /** Begin. To be called from a press, and nothing awaited before it. */
  async enter(): Promise<void> {
    if (this.session) return;
    const session = await navigator.xr!.requestSession('immersive-vr', { optionalFeatures: ['local'] });
    try {
      const gl = this.view.renderer.getContext() as WebGL2RenderingContext;
      await gl.makeXRCompatible();
      // (as many pixels as the panels have, where the browser says how many that is, but no more than `sharper` of what it recommends)
      const native = XRWebGLLayer.getNativeFramebufferScaleFactor?.(session) || 1;
      this.layer = new XRWebGLLayer(session, gl, { antialias: false, depth: false, stencil: false, alpha: false, framebufferScaleFactor: Math.max(1, Math.min(native, VR.sharper)) });
      await session.updateRenderState({ baseLayer: this.layer, depthNear: VR.near, depthFar: VR.far });
      this.space = await session.requestReferenceSpace('local').catch(() => session.requestReferenceSpace('viewer'));
    } catch (err) {
      void session.end().catch(() => {});
      throw err;
    }
    session.addEventListener('end', () => this.ended());
    session.addEventListener('visibilitychange', () => { if (session.visibilityState !== 'visible') this.rider.pause(); });
    this.session = session;
    this.pace = new Pace(this.ask.scale ?? VR.scale, VR.least);
    this.behind = this.along = NaN;
    this.presses.clear();
    this.home = null;
    this.lastAt = this.ms = this.work = 0;
    const v = this.view;
    this.was = { quality: look.quality, auto: look.autoQuality, lite: look.bloomLite, ratio: v.renderer.getPixelRatio() };
    look.autoQuality = false;
    look.quality = this.ask.quality ?? 0;
    look.bloomLite = false;
    v.renderer.setPixelRatio(1);
    v.vr = this;
    this.smooth(VR.samples);
    v.resize();
  }
  /** The scene drawn with that many samples a pixel: the frame's buffers are made again. */
  private smooth(samples: number): void {
    for (const t of [this.view.composer.renderTarget1, this.view.composer.renderTarget2]) { t.dispose(); t.samples = samples; }
  }
  leave(): void { void this.session?.end().catch(() => {}); }
  private ended(): void {
    const v = this.view, was = this.was;
    this.session = this.space = this.layer = this.frame = null;
    this.target?.dispose();
    this.target = null;
    this.dial?.dispose(); this.panel?.dispose();
    this.dial = this.panel = null;
    this.overlay.clear();
    v.vr = null;
    glitch.much.value = 0;
    this.smooth(0);
    if (was) { look.quality = was.quality; look.autoQuality = was.auto; look.bloomLite = was.lite; v.renderer.setPixelRatio(was.ratio); }
    v.resize();
    this.rider.left();
  }

  /** The next frame, on the headset's own clock. */
  next(frame: (now: number) => void): void {
    this.session!.requestAnimationFrame((now, xr) => {
      this.frame = xr;
      const ms = this.lastAt ? now - this.lastAt : 0;
      this.lastAt = now;
      if (ms > 0) this.ms += (ms - this.ms) * (this.ms ? 0.05 : 1);
      if (ms > 0 && !this.rider.paused && this.pace.step(ms, 1000 / (this.session?.frameRate || 72), this.work)) this.view.resize();
      const began = performance.now();
      this.hands();
      frame(now);
      this.work += (performance.now() - began - this.work) * (this.work ? 0.05 : 1);
      this.frame = null;
    });
  }
  private hands(): void {
    const held: Held[] = [];
    for (const s of this.session?.inputSources ?? []) if (s.gamepad) held.push({ hand: s.handedness, pad: s.gamepad });
    // (none of its own, but a gamepad held: that. Never both, for they may be one and the same)
    if (!held.length) for (const p of navigator.getGamepads?.() ?? []) if (p?.connected && p.mapping === 'standard') held.push({ hand: '', pad: p });
    const { ways, pause } = this.presses.step(held);
    if (this.rider.paused) {
      if (pause || ways.includes('up')) { this.home = null; this.rider.resume(); }
      else if (ways.includes('down')) this.leave();
    } else if (pause) this.rider.pause();
    else for (const w of ways) this.rider.press(w);
  }

  /** each eye's picture as it is drawn, before it is laid into the headset's */
  size(): { w: number; h: number } {
    const l = this.layer!, eye = { w: l.framebufferWidth / 2, h: l.framebufferHeight };
    return { w: Math.max(64, Math.round(eye.w * this.pace.scale)), h: Math.max(64, Math.round(eye.h * this.pace.scale)) };
  }

  private readonly turn = new THREE.Quaternion();
  private readonly at = new THREE.Vector3();
  private readonly facing = new THREE.Quaternion();
  /** Both eyes, from `view`'s camera, which stands level where the riders' own camera is. */
  draw(dt: number, mirror: () => void): void {
    const pose = this.space && this.frame?.getViewerPose(this.space), layer = this.layer;
    if (!pose || !layer) return;
    const v = this.view, r = v.renderer, cam = v.camera, now = performance.now();
    const stood = cam.position.clone(), base = stood.clone(), turned = cam.quaternion.clone();
    if (!this.home) {
      const p = pose.transform.position, q = pose.transform.orientation;
      // (the way the head faces, level: looking down as it begins does not tip the world)
      const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(this.turn.set(q.x, q.y, q.z, q.w));
      this.home = { at: new THREE.Vector3(p.x, p.y, p.z), turn: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(ahead.x, -ahead.z)) };
    }
    // (always right behind the riders: following the road's middle, as on a screen, left them well off to one side in a bend or an outer lane; Ed, 2026-12-30: "the riders
    // are off to the side which makes it hard to steer")
    if (v.ridersAt(this.riders)) {
      const to = this.riders.x - base.x, cut = Number.isNaN(this.behind) || Math.abs(to - this.behind) > 20;
      this.behind = cut ? to : this.behind + (to - this.behind) * (1 - Math.exp(-dt / VR.follow));
    }
    if (!Number.isNaN(this.behind)) base.x += this.behind;
    // ... and round behind them, looking the way they ride: hyperspace's roads weave to either side of the way the picture on a screen faces, by 15 degrees and more
    const to = v.roadTurn(this.riders);
    this.along = Number.isNaN(this.along) || Math.abs(to - this.along) > 0.6 ? to : this.along + (to - this.along) * (1 - Math.exp(-dt / VR.swing));
    swungBehind(base, this.riders.z, this.along);
    this.facing.setFromAxisAngle(UPRIGHT, -this.along);
    this.boards(base, now);
    // (behind the riders, and the camera, which backs off behind a long pack: glitch.ts)
    glitch.much.value = 1;
    glitch.at.value.set((now / 1000) % 1000, this.rider.dist % 16384, Math.max(0, base.z - 10));
    const target = (this.target ??= new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }));
    // (three.js's own way in for a headset's buffer, though its types leave it out)
    (r as unknown as { setRenderTargetFramebuffer(t: THREE.WebGLRenderTarget, f: WebGLFramebuffer | null): void }).setRenderTargetFramebuffer(target, layer.framebuffer);
    const set = r.setRenderTarget, clears = r.autoClear;
    // (what would go to the screen goes to the headset)
    r.setRenderTarget = (t, ...rest) => set.call(r, t ?? target, ...rest);
    const walks = v.scene.matrixWorldAutoUpdate;
    try {
      for (const eye of pose.views) {
        const port = layer.getViewport(eye);
        if (!port) continue;
        target.viewport.set(port.x, port.y, port.width, port.height);
        target.scissor.copy(target.viewport);
        target.scissorTest = true;
        const p = eye.transform.position, q = eye.transform.orientation;
        cam.position.copy(this.at.set(p.x, p.y, p.z).sub(this.home.at).applyQuaternion(this.home.turn).applyQuaternion(this.facing).add(base));
        cam.quaternion.copy(this.facing).multiply(this.home.turn).multiply(this.turn.set(q.x, q.y, q.z, q.w));
        cam.projectionMatrix.fromArray(eye.projectionMatrix);
        cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
        cam.updateMatrixWorld(true);
        v.sky.aim(cam);
        mirror();
        v.composer.render(dt);
        // (everything stands where it stood for the first eye)
        v.scene.matrixWorldAutoUpdate = false;
        r.setRenderTarget(null);
        r.autoClear = false;
        r.render(this.overlay, cam);
        r.autoClear = clears;
      }
    } finally {
      v.scene.matrixWorldAutoUpdate = walks;
      r.setRenderTarget = set;
      r.autoClear = clears;
      r.setRenderTarget(null);
      cam.position.copy(stood);
      cam.quaternion.copy(turned);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld(true);
    }
  }

  private boards(base: THREE.Vector3, now: number): void {
    const canvas = this.dialCanvas();
    if (canvas && !this.dial) this.overlay.add((this.dial = new Board(canvas, VR.dial)).mesh);
    this.dial?.update(base, this.facing, now, 60);
    if (!this.panel) this.overlay.add((this.panel = new Board(this.paper, VR.panel)).mesh);
    if (!this.rider.paused) { this.panel.mesh.visible = false; return; }
    const fps = this.ms > 0 ? Math.round(1000 / this.ms) : 0;
    this.write(`${this.rider.peak}|${this.presses.last}|${Math.round(fps / 5)}|${this.pace.scale.toFixed(2)}|${Math.round(this.work / 2)}`, fps);
    this.panel.update(base, this.facing, now, 200);
  }
  private write(what: string, fps: number): void {
    if (what === this.written) return;
    this.written = what;
    const c = this.paper, g = c.getContext('2d')!;
    c.width = 1024; c.height = 640;
    g.fillStyle = 'rgba(8,5,16,0.86)';
    g.beginPath(); g.roundRect(4, 4, 1016, 632, 48); g.fill();
    g.strokeStyle = '#ff9a3c'; g.lineWidth = 4; g.stroke();
    g.textAlign = 'center';
    const line = (text: string, y: number, px: number, colour: string) => { g.font = `600 ${px}px system-ui, sans-serif`; g.fillStyle = colour; g.fillText(text, 512, y, 960); };
    line('PAUSED', 118, 84, '#fff');
    line(`High score ${this.rider.peak.toLocaleString('en-GB')}`, 190, 42, '#ffb46a');
    line('▲  Ride on', 312, 66, '#fff');
    line('▼  Leave VR', 402, 66, '#fff');
    line('Sticks, D-pad or buttons: ◀ ▶ change lane, ▲ ▼ change number. Trigger: pause.', 494, 28, '#cfc4dc');
    const eye = this.size();
    line(this.presses.last ? `last button: ${this.presses.last}` : 'press a button to see its name', 542, 28, '#8f86a3');
    line(`${fps} frames a second   ·   ${eye.w} × ${eye.h} an eye, ${Math.round(this.pace.scale * 100)}%   ·   ${this.work.toFixed(0)} ms of work`, 590, 28, '#8f86a3');
  }
}
