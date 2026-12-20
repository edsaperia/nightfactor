/**
 * The title card's veil blurred by the game itself, not by the page (Ed's question after the laptop's REPORT 16, issue
 * #494). The card darkens and blurs the live game behind it with a CSS `backdrop-filter: blur(3px)` (index.html,
 * `#title::before`). In Firefox on Intel UHD that blur, done by the compositor again every frame over the whole game,
 * made a frame of 64 to 92 ms every quarter second on the title card, and frames over 140 ms through the card's fade at
 * Play (REPORT 16: gone with `?noveilblur`). Chrome was not affected. Firefox draws it the `gl` way since 2026-12-20 (Ed,
 * question 714: "veil gl"); everywhere else the page's blur stays. Each way can be asked for by its switch, to compare
 * (`?veil=css` is the page's blur):
 *
 * - `?veil=gl`: each frame while the card shows, the game copies its own finished frame and blurs it into the canvas
 *   (two passes, a Gaussian as wide as CSS's 3 px blur at the canvas's own scale), mixed with the sharp frame by the card's
 *   opacity, so it fades as the card does. The page's veil keeps its darkening and drops its blur. The city behind
 *   still moves.
 * - `?veil=once`: the same blur made once, the first frame the card is fully shown, and held as a still behind the card
 *   (as the pause screen holds its picture); at Play it fades to the live game with the card. The city behind stands
 *   still while the card shows.
 * - `?veil=fade`: the page's blur as now while the card shows, dropped at once as its fade begins at Play (index.html):
 *   the title card's own frames as before, the first second after Play without it.
 *
 * `veilMode` reads the switch; `TitleVeil` does the drawing (main.ts calls it after the frame is drawn).
 */
import * as THREE from 'three';

export type VeilMode = 'css' | 'gl' | 'once' | 'fade';

/**
 * The veil's way: `?veil=css|gl|once|fade` if the address says; otherwise `gl` in Firefox (`gecko`: Ed, 2026-12-20,
 * question 714, "veil gl", after the laptop's REPORT 16) and the page's own blur everywhere else, as before.
 */
export function veilMode(search: string, gecko = false): VeilMode {
  const m = /[?&]veil=([a-z]+)/i.exec(search);
  const v = m ? m[1].toLowerCase() : '';
  if (v === 'css' || v === 'gl' || v === 'once' || v === 'fade') return v;
  return gecko ? 'gl' : 'css';
}

/** The CSS blur's radius in CSS pixels (index.html, `--veil-blur`). CSS's blur(r) is a Gaussian of standard deviation r. */
export const VEIL_BLUR_CSS_PX = 3;
/** taps each side of the centre: three standard deviations at the largest scale met (2x device pixels a CSS pixel) */
const TAPS = 18;

/** Gaussian weights for a standard deviation of `sigma` device pixels, `TAPS` each side, normalised (index 0 the centre). */
export function gaussWeights(sigma: number): number[] {
  const w: number[] = [];
  for (let i = 0; i <= TAPS; i++) w.push(sigma > 0 ? Math.exp(-(i * i) / (2 * sigma * sigma)) : i === 0 ? 1 : 0);
  const sum = w[0] + 2 * w.slice(1).reduce((a, b) => a + b, 0);
  return w.map((x) => x / sum);
}

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
const FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform sampler2D tSharp;
uniform vec2 uStep;
uniform float uW[${TAPS + 1}];
uniform float uMix;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(tSrc, vUv) * uW[0];
  for (int i = 1; i <= ${TAPS}; i++) {
    vec2 o = uStep * float(i);
    c += (texture2D(tSrc, vUv + o) + texture2D(tSrc, vUv - o)) * uW[i];
  }
  // (the second pass mixes the blur over the sharp frame by the card's opacity; the first has uMix 1)
  gl_FragColor = mix(texture2D(tSharp, vUv), c, uMix);
}
`;

export class TitleVeil {
  readonly mode: VeilMode;
  private sharp: THREE.FramebufferTexture | null = null;
  private across: THREE.WebGLRenderTarget | null = null;
  private still: THREE.WebGLRenderTarget | null = null;
  private stillMade = false;
  private readonly mat: THREE.ShaderMaterial;
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private sigma = -1;

  constructor(mode: VeilMode) {
    this.mode = mode;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        tSrc: { value: null },
        tSharp: { value: null },
        uStep: { value: new THREE.Vector2() },
        uW: { value: gaussWeights(1) },
        uMix: { value: 1 },
      },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    quad.frustumCulled = false;
    this.scene.add(quad);
  }

  /** Whether the game draws the blur (gl, once); the page then drops its own (index.html, html.nf-veil-gl). */
  get drawsBlur(): boolean {
    return this.mode === 'gl' || this.mode === 'once';
  }

  /**
   * After the frame is drawn to the screen: blur it over itself by `amount` (the card's opacity, 0 to 1). `cssScale`:
   * the canvas's device pixels per CSS pixel. With `once`, the blur is made at the first frame the card is fully shown
   * and held; it is let go once the card has gone.
   */
  draw(renderer: THREE.WebGLRenderer, amount: number, cssScale: number): void {
    if (!this.drawsBlur) return;
    if (amount <= 0.001) {
      if (this.stillMade) this.release();
      return;
    }
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const w = size.x;
    const h = size.y;
    if (!this.sharp || this.sharp.image.width !== w || this.sharp.image.height !== h) {
      this.release();
      this.sharp?.dispose();
      this.sharp = new THREE.FramebufferTexture(w, h);
    }
    const sigma = VEIL_BLUR_CSS_PX * cssScale;
    if (sigma !== this.sigma) {
      this.sigma = sigma;
      this.mat.uniforms.uW.value = gaussWeights(sigma);
    }
    const before = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(null);
    renderer.copyFramebufferToTexture(this.sharp);
    const u = this.mat.uniforms;
    u.tSharp.value = this.sharp;
    let blurred: THREE.Texture;
    if (this.mode === 'once' && this.stillMade && this.still) blurred = this.still.texture;
    else {
      // across, into a buffer of its own
      this.across ??= new THREE.WebGLRenderTarget(w, h, { depthBuffer: false });
      if (this.across.width !== w || this.across.height !== h) this.across.setSize(w, h);
      u.tSrc.value = this.sharp;
      u.uStep.value.set(1 / w, 0);
      u.uMix.value = 1;
      renderer.setRenderTarget(this.across);
      this.mat.uniformsNeedUpdate = true;
      renderer.render(this.scene, this.cam);
      if (this.mode === 'once') {
        // down, into the still, once the card is fully shown (before that, each frame, as `gl`)
        this.still ??= new THREE.WebGLRenderTarget(w, h, {
          depthBuffer: false,
        });
        if (this.still.width !== w || this.still.height !== h) this.still.setSize(w, h);
        u.tSrc.value = this.across.texture;
        u.uStep.value.set(0, 1 / h);
        renderer.setRenderTarget(this.still);
        this.mat.uniformsNeedUpdate = true;
        renderer.render(this.scene, this.cam);
        if (amount >= 0.999) this.stillMade = true;
        blurred = this.still.texture;
      } else blurred = this.across.texture;
    }
    // to the screen: down (or the still as it is), over the sharp frame by the card's opacity
    if (blurred === this.across?.texture) {
      u.tSrc.value = blurred;
      u.uStep.value.set(0, 1 / h);
    } else {
      u.tSrc.value = blurred;
      u.uStep.value.set(0, 0);
      u.uW.value = gaussWeights(0);
      this.sigma = -1;
    }
    u.uMix.value = Math.min(1, amount);
    renderer.setRenderTarget(null);
    this.mat.uniformsNeedUpdate = true;
    renderer.render(this.scene, this.cam);
    renderer.setRenderTarget(before);
    renderer.autoClear = autoClear;
  }

  /** Compile its program ahead (behind the loading screen), so the first title frame does not. */
  warm(renderer: THREE.WebGLRenderer): void {
    if (this.drawsBlur) void renderer.compileAsync(this.scene, this.cam);
  }

  private release(): void {
    this.stillMade = false;
    this.still?.dispose();
    this.still = null;
  }
}
