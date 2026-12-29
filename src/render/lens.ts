/**
 * The lens: a screen-wide finishing pass. Streaks the edges of the picture
 * outward as speed builds, splits colours slightly toward the corners,
 * darkens the corners, and adds a little film grain. It is the last pass, and
 * finishes with the output step too (tone mapping and encoding for the screen),
 * which saves a whole pass over the screen; the view switches Three.js's
 * OutputPass off while the lens is on.
 *
 * Two optional parts ride in the same pass, each off (and skipped) at 0:
 * - depth of field: a slight blur by distance from the point in focus, read from
 *   the scene's depth buffer. It reuses the five reads the streak already makes,
 *   spread over a small disc, so it costs one extra read (the depth) and no pass.
 *   The road ahead, from just past the bikes out to `uGuard.y` metres, is never
 *   blurred, and nor are the floating numbers.
 * - widescreen flares: thin horizontal streaks from bright lights, in each light's
 *   own colour, made at low resolution by FlarePass and added here with one read.
 *   Never drawn across a floating number.
 *
 * The floating numbers are found by the frame's alpha: their sprites cut it
 * (src/render/labels.ts), while everything else leaves it at 1 or more. The bloom
 * pass adds its own alpha on top, so that is read back and taken off.
 *
 * Every read of the frame goes through `frameAt` (bloomFold.ts), shared with the output pass's colour split. Here
 * `uBloomAdd` stays 0: with the lens on, the bloom's blend over the frame is kept (a bloom read added to each of the
 * lens's reads cost more than the blend: question 665), so `frameAt` is the plain read.
 */
import { levelsText } from '../levelsOn';
import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { frameGlsl } from './bloomFold';

/** the most depth-of-field blur, in pixels of the frame: past this, five reads show as copies, not blur */
const DOF_CAP_PX = 3;

/**
 * The lens pass's own switches: the same tone mapping and encoding as the renderer's. Set at each draw, and before the
 * pass is compiled aside (View.compileAhead), so that is the program it is drawn with.
 */
export function lensSwitches(pass: ShaderPass, renderer: THREE.WebGLRenderer): void {
  // The same tone mapping and encoding as the renderer's (and as OutputPass would choose).
  const defines = pass.material.defines;
  const aces = renderer.toneMapping === THREE.ACESFilmicToneMapping;
  const srgb = THREE.ColorManagement.getTransfer(renderer.outputColorSpace) === THREE.SRGBTransfer;
  if (('ACES_FILMIC_TONE_MAPPING' in defines) !== aces || ('SRGB_TRANSFER' in defines) !== srgb) {
    delete defines.ACES_FILMIC_TONE_MAPPING;
    delete defines.SRGB_TRANSFER;
    if (aces) defines.ACES_FILMIC_TONE_MAPPING = '';
    if (srgb) defines.SRGB_TRANSFER = '';
    pass.material.needsUpdate = true;
  }
}

/**
 * Chromatic aberration on your riders as they reform in hyperspace (Ed, 2026-12-12: "When you switch numbers in
 * hyperspace, there should be a brief chromatic aberration effect on your riders as they reform"). Inside the riders'
 * box on the screen (`uCARect`: x0, y0, x1, y1 in 0..1, fading out softly past it), red is read from one side and blue from
 * the other, each `uCA` of the width off (about a rider's width: a red ghost on one side, a blue one on the other),
 * a little of the green moved a quarter as far (its cyan fringe): the difference
 * from the frame as it is, to add to the colour. Shared by the lens and the plain output pass (view.ts), so it is
 * there at every quality; one more uniform in each, no program of its own.
 */
export const CA_GLSL = /* glsl */ `
  uniform float uCA;
  uniform vec4 uCARect;
  // (a second box: your riders about to be lost at a split, and torn apart as they are: view.ts lossSplit, LOSS)
  uniform float uCA2;
  uniform vec4 uCA2Rect;
  // The riders alone, white on black (view.ts renderRiderMask; Ed, 2026-12-16, question 688, "Riders on a different
  // layer? Does that make sense?" ... "Great, go for it!"): only the riders split, never the lanes, the × signs, the
  // trails or the floor between and round them.
  uniform sampler2D tRiders;
  float riderAt(vec2 uv) { return texture2D(tRiders, uv).r; }
  vec3 caBox(vec2 uv, vec3 here, float amt, vec4 rect, float edge) {
    // Whole inside the box, fading out over the edge given, outside it (so no edge of the box is seen).
    vec2 out2 = max(max(rect.xy - uv, uv - rect.zw), 0.0);
    float m = 1.0 - smoothstep(0.0, edge, max(out2.x, out2.y * 0.6));
    if (m <= 0.0) return vec3(0.0);
    vec2 off = vec2(amt, 0.0);
    vec2 gOff = vec2(-amt * 0.25, amt * 0.12);
    // Each colour moves only where it comes from a rider or lands on one: a rider's red steps off its edge one way, its
    // blue the other, and a pixel with no rider at either end keeps its own colour.
    float here0 = riderAt(uv);
    float mr = max(here0, riderAt(uv + off));
    float mb = max(here0, riderAt(uv - off));
    float mg = max(here0, riderAt(uv + gOff));
    if (mr + mb + mg <= 0.0) return vec3(0.0);
    float r = frameAt(uv + off).r;
    float g = frameAt(uv + gOff).g;
    float b = frameAt(uv - off).b;
    return m * (vec3(mr * (r - here.r), mg * 0.5 * (g - here.g), mb * (b - here.b)));
  }
  vec3 caSplit(vec2 uv, vec3 here) {
    vec3 d = vec3(0.0);
    if (uCA > 0.0) d += caBox(uv, here, uCA, uCARect, uCA * 1.5);
    // (the loss's box fades out over a narrow edge however wide its split, so it never spills onto the riders beside it)
    if (uCA2 > 0.0) d += caBox(uv, here, uCA2, uCA2Rect, min(uCA2 * 1.5, 0.012));
    return d;
  }
`;

export function makeLensPass(adaptiveStreak = false): ShaderPass {
  const pass = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uTime: { value: 0 },
      /** 0..1: how hard the edges streak */
      uRush: { value: 0 },
      /** a near big hit's screen flash, added (View.fightJolt): 0 none */
      uPunch: { value: new THREE.Vector3() },
      uFringe: { value: 1 },
      uVignette: { value: 1 },
      uGrain: { value: 1 },
      /** rain on the glass, in the levels' thick cloud (Ed, 2026-12-29: "it would be cool to have a little 'raindrops on camera lens' effect") */
      uDrops: { value: 0 },
      /** the glass cracking from its corners near the end (strain.ts): how far it has, and how hard it shakes now */
      uStrain: { value: new THREE.Vector2() },
      uCentre: { value: new THREE.Vector2(0.5, 0.56) },
      /** the scene's depth, set each frame from the buffer being read */
      tDepth: { value: null as THREE.Texture | null },
      /** the bloom as it was added to the frame (its alpha is taken off to find the numbers) */
      tBloom: { value: null as THREE.Texture | null },
      /** 1: the bloom's blend over the frame was skipped, and is added at each read of the frame here (bloomFold.ts) */
      uBloomAdd: { value: 0 },
      /** FlarePass's streaks */
      tFlare: { value: null as THREE.Texture | null },
      /** depth of field: 0 = off (skipped); 1 = the default subtle blur */
      uDof: { value: 0 },
      /** the most blur, as a radius in screen heights */
      uDofMax: { value: 0.0025 },
      /** distance in focus, and how far either side of it stays sharp (metres) */
      uFocus: { value: 8 },
      uFocusDepth: { value: 3 },
      /** things nearer than the focus blur this much less */
      uNearScale: { value: 0.6 },
      /** never blurred between these distances (metres): the road ahead, as far as it is read */
      uGuard: { value: new THREE.Vector2(10, 110) },
      uCamNear: { value: 0.1 },
      uCamFar: { value: 900 },
      uAspect: { value: 1 },
      /** the frame's height in pixels: the blur is capped at DOF_CAP_PX, past which five reads show as copies */
      uHeight: { value: 720 },
      /** flare strength: 0 = off (skipped) */
      uFlare: { value: 0 },
      /** 1 in hyperspace: the glow is taken back off the figures' dark numbers (lightFigure.ts), so they cut through it */
      uCut: { value: 0 },
      /** the riders' chromatic aberration as they reform in hyperspace (CA_GLSL): its offset (a share of the width) and their screen box */
      uCA: { value: 0 },
      uCARect: { value: new THREE.Vector4(0, 0, 0, 0) },
      /** the second split: your riders about to be lost at a split, and torn apart as they are (view.ts lossSplit) */
      uCA2: { value: 0 },
      uCA2Rect: { value: new THREE.Vector4(0, 0, 0, 0) },
      /** the riders alone, white on black, for the splits (view.ts renderRiderMask) */
      tRiders: { value: null as THREE.Texture | null },
      /** the renderer's exposure, for the tone mapping this pass finishes with (see below) */
      toneMappingExposure: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: levelsText(/* glsl */ `
      #include <packing>
      #include <tonemapping_pars_fragment>
      uniform sampler2D tDiffuse;
      ${frameGlsl(true)}
      uniform sampler2D tDepth;
      uniform sampler2D tFlare;
      uniform float uTime;
      uniform float uRush;
      uniform float uFringe;
      uniform float uVignette;
      uniform float uGrain;
      //@levels
      uniform vec2 uStrain; // the machine near the end (strain.ts): how far the glass has cracked, how hard it shakes
      uniform float uDrops; // rain on the glass, 0 none to 1 (the levels' thick cloud: levelSky.ts wet)
      //@end
      uniform vec2 uCentre;
      uniform float uDof;
      uniform float uDofMax;
      uniform float uFocus;
      uniform float uFocusDepth;
      uniform float uNearScale;
      uniform vec2 uGuard;
      uniform float uCamNear;
      uniform float uCamFar;
      uniform float uAspect;
      uniform float uHeight;
      uniform float uFlare;
      uniform vec3 uPunch;
      uniform float uCut;
      ${CA_GLSL}
      varying vec2 vUv;

      //@levels
      // One layer of drops: each cell of the glass has one now and then, which lands, stands, and is blown outwards as it dries. xy: how far
      // it bends the picture there; z: how much of a drop there is.
      vec3 drops(vec2 p, float cells, float seed) {
        vec2 q = p * cells, id = floor(q), f = fract(q) - 0.5;
        float a = fract(sin(dot(id + seed, vec2(12.9898, 78.233))) * 43758.5453), b = fract(a * 57.31), c = fract(a * 131.7);
        // (none over the riders or the road ahead of them)
        float clear = smoothstep(0.15, 0.27, length(((id + 0.5) / cells + vec2(0.0, 0.03)) * vec2(1.25, 0.8)));
        float life = fract(uTime * (0.22 + 0.2 * b) + a), there = step(c, uDrops * 0.55) * clear * smoothstep(0.0, 0.06, life) * smoothstep(1.0, 0.55, life);
        vec2 o = f - (vec2(b, c) - 0.5) * 0.5 - normalize(p + 1e-4) * 0.28 * life * life;
        float r = (0.1 + 0.16 * b) * there, d = length(o) / max(r, 1e-3);
        return r < 0.01 ? vec3(0.0) : vec3(o / r, 1.0) * (1.0 - smoothstep(0.75, 1.0, d));
      }
      //@end
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

      /** the five depth-of-field taps: the centre and four round a unit circle */
      vec2 tap(int i) {
        if (i == 1) return vec2(0.8, 0.6);
        if (i == 2) return vec2(-0.6, 0.8);
        if (i == 3) return vec2(-0.8, -0.6);
        if (i == 4) return vec2(0.6, -0.8);
        return vec2(0.0);
      }

      #ifdef ADAPTIVE_STREAK
      // Each channel keeps its own fringe offset, even where the streak vanishes.
      vec3 fringeAt(vec2 uv, vec2 offset, float green) {
        return vec3(frameAt(uv - offset).r, green, frameAt(uv + offset).b);
      }
      #endif

      void main() {
        vec2 fromCentre = vUv - uCentre;
        float r2 = dot(fromCentre, fromCentre);
        float streak = uRush * 0.1 * smoothstep(0.03, 0.5, r2);
        float fringe = uFringe * 0.012 * r2;

        // The frame at this pixel, read once: the first of the reads below is the same one.
        vec4 here = frameAt(vUv);

        // Where a floating number is drawn (1), from the frame's alpha less the bloom's.
        float number = 0.0;
        vec3 b = vec3(0.0);
        if (uDof > 0.0 || uFlare > 0.0 || uCut > 0.0) {
          b = texture2D(tBloom, vUv).rgb;
          float sceneAlpha = here.a - max(b.r, max(b.g, b.b));
          number = smoothstep(0.08, 0.4, 1.0 - sceneAlpha);
        }

        // Depth of field: a blur radius from the distance to the point in focus.
        vec2 blur = vec2(0.0);
        if (uDof > 0.0) {
          float d = -perspectiveDepthToViewZ(texture2D(tDepth, vUv).x, uCamNear, uCamFar);
          float off = max(0.0, abs(d - uFocus) - uFocusDepth);
          float c = clamp(off / max(d, 0.1), 0.0, 1.0);
          if (d < uFocus) c *= uNearScale;
          float guard = smoothstep(uGuard.x - 1.5, uGuard.x, d) * (1.0 - smoothstep(uGuard.y, uGuard.y * 1.6, d));
          c *= (1.0 - guard) * (1.0 - number);
          float radius = min(uDofMax * uDof * c, ${DOF_CAP_PX.toFixed(1)} / uHeight);
          blur = vec2(radius / uAspect, radius);
        }

        vec3 col = vec3(0.0);
        if (uDof > 0.0) {
          // As below, spread over a small disc. A read that lands on a floating number is left
          // out (its alpha is cut), so no ghost of the number spreads round it.
          float total = 0.0;
          for (int i = 0; i < 5; i++) {
            float k = float(i) / 4.0;
            vec2 uv = vUv - fromCentre * streak * k + tap(i) * blur;
            // (The first read is at this very pixel: no offset, no blur.)
            vec4 g = i == 0 ? here : frameAt(uv);
            float w = i == 0 ? 1.0 : smoothstep(0.6, 0.95, g.a);
            col.r += frameAt(uv - fromCentre * fringe).r * w;
            col.g += g.g * w;
            col.b += frameAt(uv + fromCentre * fringe).b * w;
            total += w;
          }
          col /= total;
        #ifdef ADAPTIVE_STREAK
        } else if (streak == 0.0) {
          col = fringeAt(vUv, fromCentre * fringe, here.g);
        } else if (length(fromCentre * vec2(uAspect, 1.0) * streak) * uHeight <= 3.0) {
          // Up to three render pixels, sample the ends and twice the midpoint. This
          // preserves the five taps' mean and variance. Keep all five for long neon trails.
          vec2 mid = vUv - fromCentre * (0.5 * streak);
          vec2 endUV = vUv - fromCentre * streak;
          vec2 offset = fromCentre * fringe;
          col = 0.25 * (fringeAt(vUv, offset, here.g)
                      + 2.0 * fringeAt(mid, offset, frameAt(mid).g)
                      + fringeAt(endUV, offset, frameAt(endUV).g));
        #endif
        } else {
          for (int i = 0; i < 5; i++) {
            float k = float(i) / 4.0;
            vec2 uv = vUv - fromCentre * streak * k;
            col.r += frameAt(uv - fromCentre * fringe).r;
            col.g += (i == 0 ? here : frameAt(uv)).g;
            col.b += frameAt(uv + fromCentre * fringe).b;
          }
          col /= 5.0;
        }
        // Your riders reforming in hyperspace: their red and blue split sideways (caSplit, below).
        if (uCA > 0.0 || uCA2 > 0.0) col += caSplit(vUv, here.rgb);
        if (uCut > 0.0) {
          // A dark number on a figure of light (it cuts the alpha as the floating numbers do, and is dark where
          // they are bright): the glow spread over it is taken back off, so it cuts through the glow round it.
          // (generous: a long number's thin digits cover only part of their pixels)
          float dark = 1.0 - smoothstep(0.3, 1.2, dot(max(here.rgb - b, 0.0), vec3(0.3, 0.59, 0.11)));
          float cover = smoothstep(0.02, 0.25, 1.0 - (here.a - max(b.r, max(b.g, b.b))));
          col = max(col - b * (uCut * cover * dark), 0.0);
        }
        if (uFlare > 0.0) {
          // Soft-capped, so a flare never washes out what is behind it.
          vec3 f = texture2D(tFlare, vUv).rgb * uFlare;
          col += f / (1.0 + f) * (1.0 - number);
        }
        // A near big hit in a fight (View.fightJolt): the whole frame flashes, white to orange, for a tenth of a second.
        col += uPunch * (1.0 - number);
        //@levels
        if (uDrops > 0.01) {
          vec2 g = (vUv - 0.5) * vec2(uAspect, 1.0);
          vec3 a = drops(g, 7.0, 0.0), b = drops(g, 15.0, 31.0), w = a.z > 0.0 ? a : b;
          if (w.z > 0.0) {
            // (each a small lens: the picture upside down in it, brighter to one side, darker at its rim)
            float rim = dot(w.xy, w.xy);
            vec3 seen = texture2D(tDiffuse, clamp(vUv - w.xy * vec2(0.05 / uAspect, 0.05), 0.0, 1.0)).rgb;
            col = mix(col, min(seen, 2.5) * (1.12 - 0.5 * rim * rim) + 0.1 * smoothstep(0.5, 1.0, w.y) * w.z, w.z * 0.9);
          }
        }
        // The glass cracked from its corners, further in the nearer the end; the middle, where the road is, stays whole.
        if (uStrain.x > 0.0) {
          float out_ = length((vUv - 0.5) * 2.0), from = mix(1.42, 0.98, uStrain.x);
          if (out_ > from - 0.12) {
            // (long splinters that point at the middle: cells by the angle round it, 34 of them, and by how far out; bent a little, so none is straight)
            vec2 g = (vUv - 0.5) * vec2(uAspect, 1.0);
            vec2 p = vec2(atan(g.y, g.x) * 5.4113 + 0.25 * sin(out_ * 17.0), out_ * 2.6), at = floor(p);
            float one = 9.0, two = 9.0, mine = 0.0;
            for (int i = 0; i < 9; i++) {
              vec2 c = at + vec2(float(i % 3), float(i / 3)) - 1.0;
              float h = fract(sin(dot(vec2(mod(c.x, 34.0), c.y), vec2(12.9898, 78.233))) * 43758.5453), d = length(c + 0.5 + (vec2(h, fract(h * 57.31)) - 0.5) * 0.9 - p);
              if (d < one) { two = one; one = d; mine = h; } else if (d < two) two = d;
            }
            float in_ = smoothstep(from, from + 0.16, out_ + (mine - 0.5) * 0.22);
            // (each piece turned a little its own way, and trembling)
            vec2 off = (vec2(mine, fract(mine * 57.31)) - 0.5) * (0.012 + 0.008 * uStrain.y * sin(uTime * 60.0 + mine * 40.0)) * in_;
            col = mix(col, min(texture2D(tDiffuse, clamp(vUv + off, 0.0, 1.0)).rgb, 2.5), in_ * 0.8);
            float crack = 1.0 - smoothstep(0.0, max(0.03, 1.6 * length(fwidth(g)) * 5.4 / max(0.2, length(g))), two - one);
            col = mix(col, col * 0.4 + 0.22 + 0.1 * mine, crack * in_ * 0.75);
          }
        }
        //@end
        col *= 1.0 - uVignette * 0.6 * smoothstep(0.12, 0.75, r2 * 1.5);
        float lum = dot(col, vec3(0.3, 0.59, 0.11));
        col += (hash(vUv * 1000.0 + fract(uTime) * 61.0) - 0.5) * 0.028 * uGrain * (1.0 - clamp(lum, 0.0, 1.0) * 0.6);
        gl_FragColor = vec4(max(col, 0.0), 1.0);
        // The output step, done here instead of in a pass of its own (Three.js's OutputPass): the colour as
        // that pass read it back from the half-precision buffer in between, then tone mapped and encoded.
        gl_FragColor.rgb = vec3(unpackHalf2x16(packHalf2x16(gl_FragColor.rg)), unpackHalf2x16(packHalf2x16(gl_FragColor.bb)).x);
        #ifdef ACES_FILMIC_TONE_MAPPING
          gl_FragColor.rgb = ACESFilmicToneMapping(gl_FragColor.rgb);
        #endif
        #ifdef SRGB_TRANSFER
          gl_FragColor = sRGBTransferOETF(gl_FragColor);
        #endif
      }
    `),
  });
  // The output step is written into the shader above, so Three.js must not add its own.
  pass.material.toneMapped = false;
  if (adaptiveStreak) pass.material.defines.ADAPTIVE_STREAK = 1;
  // The depth comes from whichever buffer the pass reads this frame (the composer swaps them).
  const render = pass.render.bind(pass);
  pass.render = (renderer, writeBuffer, readBuffer, deltaTime, maskActive) => {
    pass.uniforms.tDepth.value = readBuffer.depthTexture;
    pass.uniforms.toneMappingExposure.value = renderer.toneMappingExposure;
    lensSwitches(pass, renderer);
    render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
  };
  return pass;
}

/** The flare streaks are this many times narrower than the screen, and half as tall. */
const FLARE_X = 16;
/** taps each side of the long horizontal blur, two flare texels apart */
const FLARE_TAPS = 12;

/**
 * Widescreen flares: the bright parts of the frame (the bloom's bright pass, at half
 * size) squeezed to a sixteenth of the width, then smeared a long way sideways. Two
 * small passes into two small render targets; the lens pass adds the result. The
 * floating numbers give off no flare (their alpha is cut, see the lens pass).
 */
export class FlarePass extends Pass {
  /** the bright parts of the frame (UnrealBloomPass's renderTargetBright), half size */
  source: THREE.Texture | null = null;
  private squeeze = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private streak = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private quad = new FullScreenQuad();
  private squeezeMat = new THREE.ShaderMaterial({
    uniforms: { tSrc: { value: null }, uStep: { value: 0 }, uHorizon: { value: 0.6 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tSrc;
      uniform float uStep;
      uniform float uHorizon;
      varying vec2 vUv;
      vec3 bright(float dx) {
        vec4 t = texture2D(tSrc, vUv + vec2(dx * uStep, 0.0));
        // The numbers' cut alpha keeps them out; the brightest lights count for most.
        vec3 c = t.rgb * clamp(t.a, 0.0, 1.0);
        float m = max(c.r, max(c.g, c.b));
        return c * clamp(m, 0.0, 2.0);
      }
      void main() {
        // Only lights up at the horizon or above give off flares (streetlamps, signs, far tail
        // lights), never the lit road or the riders below it.
        float above = smoothstep(uHorizon - 0.1, uHorizon + 0.02, vUv.y);
        gl_FragColor = vec4((bright(-3.0) + bright(-1.0) + bright(1.0) + bright(3.0)) * 0.25 * above, 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
  });
  private streakMat = new THREE.ShaderMaterial({
    uniforms: { tSrc: { value: null }, uStep: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tSrc;
      uniform float uStep;
      varying vec2 vUv;
      void main() {
        vec3 sum = vec3(0.0);
        float total = 0.0;
        for (int j = -${FLARE_TAPS}; j < ${FLARE_TAPS}; j++) {
          // Halfway between two texels, so each read averages a pair and none is skipped.
          float o = float(j) * 2.0 + 0.5;
          float w = exp(-abs(o) / ${(FLARE_TAPS * 0.6).toFixed(1)});
          sum += texture2D(tSrc, vUv + vec2(o * uStep, 0.0)).rgb * w;
          total += w;
        }
        gl_FragColor = vec4(sum / total, 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
  });

  constructor() {
    super();
    this.needsSwap = false;
  }

  /** where the horizon is on the screen, 0 (bottom) to 1 (top); set each frame */
  set horizon(y: number) {
    this.squeezeMat.uniforms.uHorizon.value = y;
  }

  get texture(): THREE.Texture {
    return this.streak.texture;
  }

  /** the two render targets this pass adds, for measuring */
  get targets(): THREE.WebGLRenderTarget[] {
    return [this.squeeze, this.streak];
  }

  setSize(width: number, height: number): void {
    const w = Math.max(1, Math.ceil(width / FLARE_X));
    const h = Math.max(1, Math.ceil(height / 2));
    this.squeeze.setSize(w, h);
    this.streak.setSize(w, h);
    this.squeezeMat.uniforms.uStep.value = 1 / Math.max(1, Math.round(width / 2));
    this.streakMat.uniforms.uStep.value = 1 / w;
  }

  render(renderer: THREE.WebGLRenderer): void {
    if (!this.source) return;
    this.squeezeMat.uniforms.tSrc.value = this.source;
    this.quad.material = this.squeezeMat;
    renderer.setRenderTarget(this.squeeze);
    this.quad.render(renderer);
    this.streakMat.uniforms.tSrc.value = this.squeeze.texture;
    this.quad.material = this.streakMat;
    renderer.setRenderTarget(this.streak);
    this.quad.render(renderer);
  }

  dispose(): void {
    this.squeeze.dispose();
    this.streak.dispose();
    this.squeezeMat.dispose();
    this.streakMat.dispose();
    this.quad.dispose();
  }
}
