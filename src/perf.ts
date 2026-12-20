/**
 * The performance overlay (`?perf`, or *perf overlay* in the debug panel's Look folder): a small panel in
 * the top right corner that says how smoothly the game is running on this device, and a hitch log of every
 * frame over 50 ms with what happened in it. A tap on the panel (or its "copy report" button) puts a
 * compact text report in the clipboard, to paste to whoever is looking into it.
 *
 * It costs nothing while off: every hook below is one test of `perf.on`, and nothing is measured, kept
 * or drawn. The rest of the game tells it what it is doing with `perfNote` (something happened this
 * frame) and `perfStart`/`perfEnd` (something took this long), so a slow frame can be put down to an
 * obstacle model being built, a shader compiled, a zeta batch, a new sky, a palette step and so on.
 */
import { timeGlCalls, type GlTiming } from './glTiming';
import { rendererLabel } from './render/graphicsHealth';
import type * as THREE from 'three';
import { switches } from './urlParams';

/** Whether the overlay is on. Hooks test this and nothing else while it is off. */
export const perf = {
  on: false,
  /** with the overlay on, also time every WebGL call (`?perf&gltime`; glTiming.ts): costs a millisecond or two a frame, so asked for */
  glTime: typeof location !== 'undefined' && switches(location.search).has('gltime'),
};

/** A frame longer than this goes in the hitch log (ms). */
const HITCH_MS = 50;
/** How many hitches are kept. */
const KEEP_HITCHES = 20;
/** How many of the longest hitches since the start are kept besides (so a freeze early in a long run stays in the report: question 700). */
const KEEP_LONGEST = 8;
/** How many frame times are kept (enough for 10 s at 120 frames a second). */
const RING = 1200;

interface Hitch {
  /** seconds since the overlay started */
  at: number;
  /** the frame's length, start to start (ms) */
  ms: number;
  /** the JavaScript part of it: the frame callback, start to end (ms) */
  js: number;
  what: string;
  where: string;
  /** where the game was: behind the loading screen, on the title card, in the tutorial, in play or paused (stage()) */
  stage: string;
}

/** The real clock (the bench's harness stands `performance.now` still between its frames; it lends the real one). */
const clock: () => number = (() => {
  const w = typeof window === 'undefined' ? undefined : (window as unknown as { __bench?: { realNow?: () => number } });
  const real = w?.__bench?.realNow;
  return real ? () => real() : () => performance.now();
})();

/**
 * The clock the game's own work budgets read (a body sculpted 2 ms at a time, the frame's build budget, the bikes built
 * ahead): `performance.now`, but under the bench's harness, which stands it still between frames so that its frames come
 * out the same each run, the real clock when the bench asks for it (`--real-budgets`, `__bench.realBudgets`). With the
 * clock stood still every budget is endless, and work the game spreads over frames in play is all done in one: the
 * "rider bodies" stutters of 40 to 110 ms in the bench's reports (2026-12-15, question 657) were that.
 */
export function budgetNow(): number {
  return budgetReal ? budgetReal() : performance.now();
}
const budgetReal: (() => number) | null = (() => {
  const w = typeof window === 'undefined' ? undefined : (window as unknown as { __bench?: { realNow?: () => number; realBudgets?: boolean } });
  return w?.__bench?.realBudgets && w.__bench.realNow ? w.__bench.realNow : null;
})();

// --- What happened this frame ------------------------------------------------------------------------
/** what happened in the frame under way: label → [count, ms] */
const happened = new Map<string, [number, number]>();

/** Something happened this frame (an obstacle model built, a new sky...). */
export function perfNote(what: string, ms = 0): void {
  if (!perf.on) return;
  const n = happened.get(what);
  if (n) {
    n[0]++;
    n[1] += ms;
  } else happened.set(what, [1, ms]);
}

/** Start timing something; hand the result to `perfEnd`. 0 while off. */
export function perfStart(): number {
  return perf.on ? clock() : 0;
}

/** Something started at `t0` (from `perfStart`) is done: note it with how long it took. */
export function perfEnd(t0: number, what: string): void {
  if (!perf.on || t0 === 0) return;
  perfNote(what, clock() - t0);
}

/** Like `perfEnd`, but only noted when it took longer than `over` ms (a part of the frame that is usually quick). */
export function perfSlow(t0: number, what: string, over = 4): number {
  if (!perf.on || t0 === 0) return 0;
  const now = clock();
  if (now - t0 > over) perfNote(what, now - t0);
  return now;
}

function describe(): string {
  const parts: string[] = [];
  for (const [what, [n, ms]] of happened) parts.push(`${n > 1 ? `${n}× ` : ''}${what}${ms >= 0.5 ? ` ${ms.toFixed(0)}ms` : ''}`);
  return parts.join(', ');
}

// --- The overlay -------------------------------------------------------------------------------------
export interface PerfSource {
  renderer: THREE.WebGLRenderer;
  /** the scene, to say what a newly compiled shader is for */
  scene?: THREE.Object3D;
  /** the graphics quality step (3 is all of it) */
  quality: () => number;
  /** the quality step with what else sets the level apart (the light bloom), for the report's frames by level */
  level?: () => string;
  /** the quality ladder: its levels, where it is, the best held, and its changes with their reasons */
  qualityReport?: () => string[];
  /** where in the game we are, for the report and the hitch log (distance, number) */
  where: () => string;
  /**
   * what the game is showing: `loading` (behind the loading screen), `title`, `tutorial`, `play` or `paused`. The hitch
   * log's clock starts with the page, so without it a hitch behind the loading screen read as one in play (the laptop's
   * REPORT 14, issue #494: every "in play" hitch it listed was in its 28 s load, where the rehearsal's distance shows).
   */
  stage?: () => string;
  /** the pause screen's debug text: where, what is around, the machine, a replay code */
  near?: () => string;
  /** the build */
  build?: string;
}

let src: PerfSource | null = null;
let panel: HTMLDivElement | null = null;
let text: HTMLPreElement | null = null;
const times = new Float32Array(RING);
const stamps = new Float64Array(RING);
/** each frame's JavaScript (the frame callback, start to end), beside its time in `times` (question 701: on a phone with no
 * timer on its graphics card, a frame much longer than its JavaScript is waiting on the graphics card) */
const jsTimes = new Float32Array(RING);
/** The last frames at each quality level (its pixel ratio and quality), their times and their JavaScript's, for the
 * report: where the steps' frame time goes (question 701). At most LEVEL_KEEP frames a level; a gap over 250 ms left out. */
const byLevel = new Map<string, { ms: number[]; js: number[] }>();
const LEVEL_KEEP = 600;
let ringAt = 0;
let ringCount = 0;
let frameStart = 0;
let lastStart = 0;
let lastJs = 0;
/** the frame's time inside WebGL calls, while the overlay is on (glTiming.ts) */
let glTiming: GlTiming | null = null;
/** the scene's visible lights at the last frame, one letter each (see perfFrameEnd) */
let lastLights = '';
/** the usual frame time lately (ms), for telling a hitch from a slow device */
let usual = 0;
let startedAt = 0;
let lastShown = 0;
const hitches: Hitch[] = [];
/** the longest hitches since the overlay started, longest first */
const longest: Hitch[] = [];
/** the longest in play alone (the load's are the longest of all, and crowd play's out of `longest`) */
const longestInPlay: Hitch[] = [];
/** when play was first seen (the overlay's clock, ms), for the report's header */
let playFrom = -1;
let lastHeap = 0;
let lastGeos = -1;
let lastTex = -1;
let lastPrograms = -1;
const seenPrograms = new WeakSet<object>();
let gpuName = '';
/** the last frame's draw calls, triangles and programs used (from renderer.info) */
let calls = 0;
let tris = 0;

interface Memory { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number }
const memory = (): Memory | undefined => (performance as unknown as { memory?: Memory }).memory;

function rendererName(r: THREE.WebGLRenderer): string {
  try {
    const gl = r.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return name ? rendererLabel(String(name)) : 'unknown';
  } catch {
    return 'unknown';
  }
}

// --- Shader programs linked ----------------------------------------------------------------------------
// Every program the game's renderer makes, as it is made (Ed's laptop, 2026-12-15, issue #494: getProgramInfoLog at
// 0.39 ms a frame over 10 s of riding, so whole programs were still being linked in play). Always on: it costs
// nothing until a program is made. three.js makes a program again when one it let go is wanted again (its last
// material disposed, then a new material of the same kind), which the count of programs alive does not show.

/** One program made: when, what kind of material, and (worked out at the end of its frame) what in the scene uses it. */
export interface Link {
  /** ms since the page opened, and the game's frame it was made in */
  at: number;
  frame: number;
  type: string;
  name: string;
  /** three's cache key for it: the shader and every switch it was built with */
  key: string;
  /** what in the scene draws with it ("MeshStandard in obstacles"), when it could be found */
  uses: string;
  /** whether the game was in play (after the title card, not paused) */
  play: boolean;
  /**
   * Its first use: when three.js first fetched its uniforms, which is where it waits for the link to finish (ms since the
   * page opened; -1 not yet), the frame, and whether the game was in play then. A program linked aside at load but first
   * drawn in play pays its link there: 61 ms once on Ed's laptop's Intel chip (2026-12-16, issue #494, REPORT 5).
   */
  usedAt: number;
  usedFrame: number;
  usedInPlay: boolean;
}
const links: Link[] = [];
/** the game's frames so far (every call of `perfFrameStart`, overlay on or off) */
let gameFrame = 0;
const unnamed: { link: Link; program: object }[] = [];
let inPlay: () => boolean = () => false;

/** Every program made so far (the bench and the checks read it: `battlebike.perf.links()`). */
export function perfLinks(): readonly Link[] {
  nameLinks();
  return links;
}

function nameLinks(): void {
  if (!unnamed.length || !src) return;
  for (const u of unnamed.splice(0)) u.link.uses = whatUses(new Set([u.program])).join(', ');
}

/** The part of three's WebGLProgram this watches: both fetch what the program's first use fetches. */
interface FirstUse {
  getUniforms: () => unknown;
  getAttributes: () => unknown;
}
const unused = new Map<FirstUse, Link>();

/** Note a program's first use, then get out of its way (its own methods are put back: nothing is added to later calls). */
function watchFirstUse(program: FirstUse, link: Link): void {
  const { getUniforms, getAttributes } = program;
  unused.set(program, link);
  const first = () => {
    program.getUniforms = getUniforms;
    program.getAttributes = getAttributes;
    unused.delete(program);
    link.usedAt = Math.round(performance.now());
    link.usedFrame = gameFrame;
    link.usedInPlay = inPlay();
    if (link.usedInPlay && perf.on) perfNote(`program first used in play: ${link.type.replace('Material', '')}${link.name ? ` ${link.name}` : ''}`);
  };
  program.getUniforms = function () {
    first();
    return getUniforms.call(this);
  };
  program.getAttributes = function () {
    first();
    return getAttributes.call(this);
  };
}

/**
 * Use every program not yet used, `most` of them at a call: three.js fetches its uniforms, which waits for its link, so
 * the wait is here (behind the loading screen or the title card) and not at its first draw in play. Returns how many are
 * still unused.
 */
export function perfUsePrograms(most = Infinity): number {
  let n = 0;
  for (const program of [...unused.keys()]) {
    if (n++ >= most) break;
    try {
      program.getUniforms();
    } catch {
      unused.delete(program);
    }
  }
  return unused.size;
}

function watchLinks(r: THREE.WebGLRenderer): void {
  const programs = r.info.programs as unknown as { type: string; name: string; cacheKey: string }[] | null;
  if (!programs) return;
  const push = programs.push;
  programs.push = function (...made) {
    for (const program of made) {
      const link: Link = { at: Math.round(performance.now()), frame: gameFrame, type: program.type, name: program.name, key: program.cacheKey, uses: '', play: inPlay(), usedAt: -1, usedFrame: -1, usedInPlay: false };
      links.push(link);
      unnamed.push({ link, program });
      watchFirstUse(program as unknown as FirstUse, link);
      if (link.play && perf.on) perfNote(`program linked in play: ${program.type.replace('Material', '')}${program.name ? ` ${program.name}` : ''}`);
    }
    return push.apply(this, made);
  };
}

/** Hand the overlay what it reads. Called once by main; the overlay starts if `?perf` is in the address. */
export function perfSetUp(source: PerfSource, start: boolean, playing?: () => boolean): void {
  src = source;
  if (playing) inPlay = playing;
  watchLinks(source.renderer);
  if (start) setPerf(true);
}

/** Turn the overlay on or off (the debug panel's toggle). */
export function setPerf(on: boolean): void {
  if (on === perf.on || !src) return;
  perf.on = on;
  const info = src.renderer.info;
  // The composer draws in several passes; count them all, not only the last.
  info.autoReset = !on;
  if (!on) {
    panel?.remove();
    panel = null;
    happened.clear();
    unwatchDraws();
    glTiming?.stop();
    glTiming = null;
    return;
  }
  watchDraws(src.renderer);
  // (the time each frame spends inside WebGL calls, for the hitch lines: glTiming.ts)
  if (perf.glTime) glTiming = timeGlCalls(src.renderer.getContext(), clock);
  gpuName ||= rendererName(src.renderer);
  startedAt = clock();
  lastStart = 0;
  ringCount = 0;
  byLevel.clear();
  lastGeos = lastTex = lastPrograms = -1;
  makePanel();
}

function makePanel(): void {
  panel = document.createElement('div');
  panel.id = 'perf';
  panel.style.cssText = [
    'position:fixed', 'top:max(6px, env(safe-area-inset-top))', 'right:max(6px, env(safe-area-inset-right))', 'z-index:20',
    'background:rgba(0,0,0,0.55)', 'color:#d8f0ff', 'font:10px/1.3 ui-monospace,Menlo,Consolas,monospace',
    'padding:5px 7px', 'border-radius:4px', 'pointer-events:auto', 'cursor:pointer', 'max-width:46vw',
    'user-select:none', '-webkit-user-select:none', 'touch-action:manipulation',
  ].join(';');
  text = document.createElement('pre');
  text.style.cssText = 'margin:0;font:inherit;white-space:pre-wrap;word-break:break-all';
  const button = document.createElement('div');
  button.textContent = 'tap: copy report';
  button.style.cssText = 'margin-top:3px;color:#7fd6ff;text-decoration:underline';
  panel.append(text, button);
  // A tap anywhere on the panel copies the report; it never reaches the game as a swipe or a pause.
  for (const type of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown'] as const) {
    panel.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
  }
  panel.addEventListener('click', (e) => {
    e.stopPropagation();
    void copyReport().then((ok) => {
      button.textContent = ok ? 'copied ✓' : 'copy failed: report shown in console';
      setTimeout(() => (button.textContent = 'tap: copy report'), 1800);
    });
  });
  document.body.appendChild(panel);
}

/** The start of a frame (the first thing the frame callback does). */
export function perfFrameStart(): void {
  gameFrame++;
  if (!perf.on || !src) return;
  const now = clock();
  frameStart = now;
  // A drop in the heap since the last frame: the garbage collector ran in the gap (noted with that frame).
  const mem = memory();
  if (mem) {
    const heap = mem.usedJSHeapSize;
    if (lastHeap && heap < lastHeap - 1e6) perfNote(`GC guess (−${((lastHeap - heap) / 1e6).toFixed(1)} MB)`);
    lastHeap = heap;
  }
  if (lastStart) {
    const ms = now - lastStart;
    times[ringAt] = ms;
    jsTimes[ringAt] = lastJs;
    if (ms < 250) {
      // (rounded: behind the loading screen the rehearsal draws at a width's share, 480 px over a 402 px window 1.1940298507462686x)
      const key = `${+src.renderer.getPixelRatio().toFixed(2)}x q${src.level ? src.level() : src.quality()}`;
      let l = byLevel.get(key);
      if (!l) byLevel.set(key, (l = { ms: [], js: [] }));
      l.ms.push(ms);
      l.js.push(lastJs);
      if (l.ms.length > LEVEL_KEEP) {
        l.ms.shift();
        l.js.shift();
      }
    }
    stamps[ringAt] = now;
    ringAt = (ringAt + 1) % RING;
    ringCount = Math.min(RING, ringCount + 1);
    // The usual frame: the median of the last 64, worked out every 16 frames (cheap enough to leave on).
    if (ringCount % 16 === 0 || usual === 0) usual = median(recentN(64));
    // (what the game shows, asked every frame, so the report knows when play first came)
    const stage = stageNow();
    // A gap of a second or more is a pause or a hidden tab, not a hitch. On a device too slow for 20 frames
    // a second every frame is over 50 ms: there a hitch is a frame more than twice as long as usual.
    if (ms > HITCH_MS && ms < 1000 && ms > 2 * usual) {
      const gl = glTiming?.line();
      const h: Hitch = { at: (now - startedAt) / 1000, ms, js: lastJs, what: (describe() || 'nothing noted') + (gl ? ` | ${gl}` : ''), where: src.where(), stage };
      hitches.push(h);
      if (hitches.length > KEEP_HITCHES) hitches.shift();
      keepLongest(longest, h);
      if (h.stage === 'play') keepLongest(longestInPlay, h);
    }
  }
  lastStart = now;
  happened.clear();
  glTiming?.reset();
  const info = src.renderer.info;
  calls = info.render.calls;
  tris = info.render.triangles;
  info.reset();
  if (now - lastShown > 250) {
    lastShown = now;
    show();
  }
}

/** The end of a frame (the last thing the frame callback does): what it built, compiled and uploaded. */
export function perfFrameEnd(): void {
  if (!perf.on || !src) return;
  lastJs = clock() - frameStart;
  // The lights the scene draws with: a light coming or going changes the shader of everything lit, and
  // each is compiled again (Ed's freeze of 2026-12-07, the sky's light leaving on the way into hyperspace).
  if (src.scene) {
    let lights = '';
    src.scene.traverseVisible((o) => {
      if ((o as THREE.Light).isLight) lights += `${o.type[0]}`;
    });
    if (lastLights && lights !== lastLights) perfNote(`lights changed (${lastLights.length} -> ${lights.length}): every lit shader compiles again`);
    lastLights = lights;
  }
  const info = src.renderer.info;
  const geos = info.memory.geometries;
  const tex = info.memory.textures;
  const programs = info.programs ?? [];
  if (lastGeos >= 0 && geos > lastGeos) perfNote(`+${geos - lastGeos} geometries`);
  if (lastTex >= 0 && tex > lastTex) perfNote(`+${tex - lastTex} textures`);
  if (lastPrograms >= 0 && programs.length > lastPrograms) {
    const fresh = new Set<object>();
    for (const p of programs) if (!seenPrograms.has(p)) fresh.add(p);
    perfNote(`shader compiled (${whatUses(fresh).join(', ')})`);
  }
  for (const p of programs) seenPrograms.add(p);
  lastGeos = geos;
  lastTex = tex;
  lastPrograms = programs.length;
  lastFrame.js = lastJs;
  lastFrame.what = describe();
}

/** The last whole frame: its JavaScript time and what happened in it (for the bench). */
const lastFrame = { js: 0, what: '' };
export function perfLast(): { js: number; what: string } {
  return lastFrame;
}

// --- First draws ---------------------------------------------------------------------------------------
// Some graphics drivers (Metal, on iPhones) finish a shader only when it is first drawn, once for each kind
// of buffer and blending it is drawn with. So with the overlay on, each draw is checked: the first of its
// kind is noted ("first draw: MeshStandard in walls to the scene"), and a slow frame with nothing else
// noted can be put down to it.
const drawn = new Set<string>();
let unwatch: (() => void) | null = null;

function watchDraws(r: THREE.WebGLRenderer): void {
  if (unwatch) return;
  const orig = r.renderBufferDirect;
  r.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    const out = orig.call(this, camera, scene, geometry, material, object, group);
    const prog = (r.properties.get(material) as { currentProgram?: { id: number } }).currentProgram;
    if (prog) {
      const target = r.getRenderTarget();
      const into = !target ? 'the screen' : target.depthTexture || target.texture.name === 'frame' ? 'the scene' : 'a buffer';
      const key = `${prog.id}|${into}|${material.blending}|${material.side}|${material.transparent}|${material.depthWrite}|${material.depthTest}`;
      if (!drawn.has(key)) {
        drawn.add(key);
        if (frameStart) {
          let named: THREE.Object3D | null = object;
          while (named && !named.name) named = named.parent;
          perfNote(`first draw: ${material.type.replace('Material', '')}${named ? ` in ${named.name}` : ''} to ${into}`);
        }
      }
    }
    return out;
  };
  unwatch = () => {
    r.renderBufferDirect = orig;
    unwatch = null;
  };
}

function unwatchDraws(): void {
  unwatch?.();
}

/** What in the scene uses these new shader programs: material type, and the name of the thing (or its parent). */
function whatUses(fresh: Set<object>): string[] {
  const out = new Set<string>();
  const props = src!.renderer.properties;
  src!.scene?.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (!m) return;
    for (const mat of Array.isArray(m) ? m : [m]) {
      const prog = (props.get(mat) as { currentProgram?: object }).currentProgram;
      if (!prog || !fresh.has(prog)) continue;
      let named: THREE.Object3D | null = o;
      while (named && !named.name) named = named.parent;
      out.add(`${mat.type.replace('Material', '')}${mat.name ? ` ${mat.name}` : ''}${named ? ` in ${named.name}` : ''}`);
    }
  });
  if (!out.size) out.add(`${fresh.size} not in the scene`);
  return [...out];
}

/** The last `n` frame times. */
function recentN(n: number): number[] {
  const out: number[] = [];
  for (let i = 1; i <= Math.min(n, ringCount); i++) out.push(times[(ringAt + RING - i) % RING]);
  return out;
}

/** The frame times of the last `seconds`, newest last (or, with `ring` = jsTimes, their JavaScript times). */
function recent(seconds: number, ring: Float32Array = times): number[] {
  const out: number[] = [];
  const now = stamps[(ringAt + RING - 1) % RING];
  for (let i = 1; i <= ringCount; i++) {
    const k = (ringAt + RING - i) % RING;
    if (now - stamps[k] > seconds * 1000) break;
    out.push(ring[k]);
  }
  return out.reverse();
}

function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
}

function stats() {
  const last3 = recent(3);
  const last10 = recent(10);
  const med = median(last3);
  const js = median(recent(3, jsTimes));
  const mean = last3.length ? last3.reduce((a, b) => a + b, 0) / last3.length : 0;
  const worst = last10.length ? Math.max(...last10) : 0;
  const over = (ms: number) => last10.filter((t) => t > ms).length;
  const r = src!.renderer;
  const info = r.info;
  const mem = memory();
  return {
    fps: mean > 0 ? 1000 / mean : 0, med, js, worst, over33: over(33.4), over50: over(HITCH_MS), n10: last10.length,
    calls, tris, programs: info.programs?.length ?? 0, geos: info.memory.geometries, tex: info.memory.textures,
    quality: src!.quality(), ratio: r.getPixelRatio(),
    heap: mem ? `${(mem.usedJSHeapSize / 1e6).toFixed(0)}/${(mem.jsHeapSizeLimit / 1e6).toFixed(0)} MB` : 'n/a',
    size: `${r.domElement.width}x${r.domElement.height}`,
  };
}

function show(): void {
  if (!text) return;
  const s = stats();
  const last = hitches[hitches.length - 1];
  text.textContent = [
    `${s.fps.toFixed(0)} fps  med ${s.med.toFixed(1)}ms  js ${s.js.toFixed(1)}ms`,
    `worst 10s ${s.worst.toFixed(0)}ms  >50ms ${s.over50}`,
    `calls ${s.calls}  tris ${(s.tris / 1000).toFixed(0)}k  prog ${s.programs}`,
    `quality ${s.quality}  ratio ${s.ratio}  ${s.size}`,
    `heap ${s.heap}  geo ${s.geos}  tex ${s.tex}`,
    `${gpuName.replace(/^ANGLE \(/, '').slice(0, 44)}`,
    `hitches ${hitches.length}${last ? `: ${last.ms.toFixed(0)}ms ${last.what.slice(0, 40)}` : ''}`,
  ].join('\n');
}

/** What the game is showing now (PerfSource.stage), and when play was first seen. */
function stageNow(): string {
  let st = '';
  try {
    st = src?.stage?.() ?? '';
  } catch {
    st = '';
  }
  if (st === 'play' && playFrom < 0) playFrom = clock();
  return st;
}

/** Keep `h` among the KEEP_LONGEST longest of `list`, longest first. */
function keepLongest(list: Hitch[], h: Hitch): void {
  if (list.length >= KEEP_LONGEST && h.ms <= list[list.length - 1].ms) return;
  list.push(h);
  list.sort((a, b) => b.ms - a.ms);
  if (list.length > KEEP_LONGEST) list.pop();
}

/** One hitch's line: when (the overlay's clock), how long, its JavaScript, where the game was, and what happened. */
export function hitchLine(h: Hitch): string {
  return `  ${h.at.toFixed(1)}s ${h.ms.toFixed(0)}ms (js ${h.js.toFixed(0)})${h.stage ? ` [${h.stage}]` : ''} ${h.where} | ${h.what}`;
}

/** The compact text report: device, the frame rate, the counts, and the last hitches with what happened in them. */
export function perfReport(): string {
  if (!src) return 'perf: not set up';
  const s = stats();
  const lines = [
    `Night Factor perf report ${src.build ?? ''} at ${((clock() - startedAt) / 1000).toFixed(0)} s (the clock starts with the page${playFrom >= 0 ? `; play first at ${((playFrom - startedAt) / 1000).toFixed(1)} s` : ''})`,
    `device: ${gpuName} | ${navigator.userAgent}`,
    `screen ${screen.width}x${screen.height} dpr ${window.devicePixelRatio} canvas ${s.size} ratio ${s.ratio} quality ${s.quality}`,
    `fps ${s.fps.toFixed(1)} | median ${s.med.toFixed(1)} ms (3 s), its JavaScript ${s.js.toFixed(1)} ms | worst ${s.worst.toFixed(0)} ms (10 s) | over 33 ms ${s.over33}/${s.n10}, over 50 ms ${s.over50}/${s.n10} (10 s)`,
    `draw calls ${s.calls} | triangles ${s.tris} | programs ${s.programs} | geometries ${s.geos} | textures ${s.tex} | heap ${s.heap}`,
    `where: ${src.where()}`,
    ...(src.qualityReport ? src.qualityReport() : []),
    ...levelLines(),
  ];
  if (src.near) lines.push(`debug text:\n${src.near()}`);
  lines.push(`hitches (last ${KEEP_HITCHES}, frames over ${HITCH_MS} ms and twice the usual): ${hitches.length ? '' : 'none'}`);
  for (const h of hitches) lines.push(hitchLine(h));
  if (longest.length) {
    lines.push(`longest hitches since the start (${KEEP_LONGEST}, longest first):`);
    for (const h of longest) lines.push(hitchLine(h));
  }
  if (src.stage) {
    lines.push(`longest hitches in play (${KEEP_LONGEST}, longest first): ${longestInPlay.length ? '' : 'none'}`);
    for (const h of longestInPlay) lines.push(hitchLine(h));
  }
  return lines.join('\n');
}

/** Each quality level met: its frames' median and 95th percentile, and their JavaScript's median (question 701). */
function levelLines(): string[] {
  if (!byLevel.size) return [];
  const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length * 0.95)] ?? 0;
  return [
    `frames by level (the last ${LEVEL_KEEP} at each; a frame well over its JavaScript waits on the graphics card):`,
    ...[...byLevel].map(([k, l]) => `  ${k}: ${l.ms.length} frames, median ${median(l.ms).toFixed(1)} ms, p95 ${p95(l.ms).toFixed(1)} ms, JavaScript median ${median(l.js).toFixed(1)} ms`),
  ];
}

/** Put the report in the clipboard (with a fallback for browsers without the clipboard API). */
async function copyReport(): Promise<boolean> {
  const report = perfReport();
  console.info(report);
  try {
    await navigator.clipboard.writeText(report);
    return true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = report;
      area.setAttribute('readonly', '');
      area.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(area);
      area.select();
      area.setSelectionRange(0, report.length);
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/** For automated checks: the hitch log as data, and the report. */
export function perfData(): { hitches: readonly Hitch[]; report: string; last: { js: number; what: string } } {
  return { hitches, report: perfReport(), last: lastFrame };
}
