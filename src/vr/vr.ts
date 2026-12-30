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
  /** the share of the headset's own picture each eye is drawn at to begin with, and at the least */
  scale: 0.8, least: 0.4,
  /** the dial: metres ahead of the eyes, over them, and across */
  dial: { ahead: 11, up: 2.6, wide: 5 },
  panel: { ahead: 5, up: 0, wide: 3.4 },
  /** metres: as near and as far as anything is drawn, the city's and hyperspace's */
  near: 0.1, far: 2400,
};

/** Whether the picture is to be made smaller: half a second in every two of frames slower than the headset asks. Pure. */
export class Pace {
  private frames: number[] = [];
  /** `ms` since the last frame, `want` what one should take; returns true when it is time for a smaller picture */
  step(ms: number, want: number): boolean {
    // (a pause, or a hitch, is not a slow picture)
    if (ms > 200) { this.frames.length = 0; return false; }
    this.frames.push(ms);
    if (this.frames.length < Math.max(30, 2000 / want)) return false;
    const slow = this.frames.filter((m) => m > want * 1.4).length / this.frames.length;
    this.frames.length = 0;
    return slow > 0.25;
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
  update(from: THREE.Vector3, now: number, every: number): void {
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
    this.mesh.position.set(from.x, from.y + p.up, from.z - p.ahead);
    this.mesh.scale.set(p.wide, (p.wide * height) / width, 1);
    this.mesh.updateMatrixWorld();
  }
  dispose(): void { this.texture.dispose(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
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
  private pace = new Pace();
  private scale = VR.scale;
  private lastAt = 0;
  private ms = 0;
  private was: { quality: number; auto: boolean; lite: boolean; ratio: number } | null = null;
  /** where the head was as it began, or as the ride went on: straight ahead and at home from there */
  private home: { at: THREE.Vector3; turn: THREE.Quaternion } | null = null;
  constructor(private readonly view: View, private readonly rider: Rider, private readonly dialCanvas: () => HTMLCanvasElement | null, private readonly ask: { scale?: number; quality?: number } = {}) {}

  get on(): boolean { return !!this.session; }
  /** View.render: the camera is level and still. */
  readonly still = true;

  /** Begin. To be called from a press, and nothing awaited before it. */
  async enter(): Promise<void> {
    if (this.session) return;
    const session = await navigator.xr!.requestSession('immersive-vr', { optionalFeatures: ['local'] });
    try {
      const gl = this.view.renderer.getContext() as WebGL2RenderingContext;
      await gl.makeXRCompatible();
      this.layer = new XRWebGLLayer(session, gl, { antialias: false, depth: false, stencil: false, alpha: false });
      await session.updateRenderState({ baseLayer: this.layer, depthNear: VR.near, depthFar: VR.far });
      this.space = await session.requestReferenceSpace('local').catch(() => session.requestReferenceSpace('viewer'));
    } catch (err) {
      void session.end().catch(() => {});
      throw err;
    }
    session.addEventListener('end', () => this.ended());
    session.addEventListener('visibilitychange', () => { if (session.visibilityState !== 'visible') this.rider.pause(); });
    this.session = session;
    this.scale = this.ask.scale ?? VR.scale;
    this.pace = new Pace();
    this.presses.clear();
    this.home = null;
    this.lastAt = this.ms = 0;
    const v = this.view;
    this.was = { quality: look.quality, auto: look.autoQuality, lite: look.bloomLite, ratio: v.renderer.getPixelRatio() };
    look.autoQuality = false;
    look.quality = this.ask.quality ?? 0;
    look.bloomLite = false;
    v.renderer.setPixelRatio(1);
    v.vr = this;
    v.resize();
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
      if (ms > 0 && !this.rider.paused && this.scale > VR.least && this.pace.step(ms, 1000 / (this.session?.frameRate || 72))) {
        this.scale = Math.max(VR.least, this.scale * 0.85);
        this.view.resize();
      }
      this.hands();
      frame(now);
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
    return { w: Math.max(64, Math.round(eye.w * this.scale)), h: Math.max(64, Math.round(eye.h * this.scale)) };
  }

  private readonly turn = new THREE.Quaternion();
  private readonly at = new THREE.Vector3();
  /** Both eyes, from `view`'s camera, which stands level where the riders' own camera is. */
  draw(dt: number, mirror: () => void): void {
    const pose = this.space && this.frame?.getViewerPose(this.space), layer = this.layer;
    if (!pose || !layer) return;
    const v = this.view, r = v.renderer, cam = v.camera, now = performance.now();
    const base = cam.position.clone(), turned = cam.quaternion.clone();
    if (!this.home) {
      const p = pose.transform.position, q = pose.transform.orientation;
      // (the way the head faces, level: looking down as it begins does not tip the world)
      const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(this.turn.set(q.x, q.y, q.z, q.w));
      this.home = { at: new THREE.Vector3(p.x, p.y, p.z), turn: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(ahead.x, -ahead.z)) };
    }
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
    try {
      for (const eye of pose.views) {
        const port = layer.getViewport(eye);
        if (!port) continue;
        target.viewport.set(port.x, port.y, port.width, port.height);
        target.scissor.copy(target.viewport);
        target.scissorTest = true;
        const p = eye.transform.position, q = eye.transform.orientation;
        cam.position.copy(this.at.set(p.x, p.y, p.z).sub(this.home.at).applyQuaternion(this.home.turn).add(base));
        cam.quaternion.copy(this.home.turn).multiply(this.turn.set(q.x, q.y, q.z, q.w));
        cam.projectionMatrix.fromArray(eye.projectionMatrix);
        cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
        cam.updateMatrixWorld(true);
        v.sky.aim(cam);
        mirror();
        v.composer.render(dt);
        r.setRenderTarget(null);
        r.autoClear = false;
        r.render(this.overlay, cam);
        r.autoClear = clears;
      }
    } finally {
      r.setRenderTarget = set;
      r.autoClear = clears;
      r.setRenderTarget(null);
      cam.position.copy(base);
      cam.quaternion.copy(turned);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld(true);
    }
  }

  private boards(base: THREE.Vector3, now: number): void {
    const canvas = this.dialCanvas();
    if (canvas && !this.dial) this.overlay.add((this.dial = new Board(canvas, VR.dial)).mesh);
    this.dial?.update(base, now, 60);
    if (!this.panel) this.overlay.add((this.panel = new Board(this.paper, VR.panel)).mesh);
    if (!this.rider.paused) { this.panel.mesh.visible = false; return; }
    const fps = this.ms > 0 ? Math.round(1000 / this.ms) : 0;
    this.write(`${this.rider.peak}|${this.presses.last}|${Math.round(fps / 5)}|${this.scale.toFixed(2)}`, fps);
    this.panel.update(base, now, 200);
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
    line(`${this.presses.last ? `last button: ${this.presses.last}` : 'press a button to see its name'}   ·   ${fps} frames a second at ${Math.round(this.scale * 100)}%`, 566, 28, '#8f86a3');
  }
}
