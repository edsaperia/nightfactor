#!/usr/bin/env node
/**
 * The z-fight sweep: finds every place where two surfaces fight over the same pixels (z-fighting), under the
 * bench's deterministic harness (a fixed 60 Hz clock, seeded Math.random, Chromium on SwiftShader).
 *
 *   npm run zfight -- [--dist DIR] [--out DIR] [--only NAME,NAME] [--size desktop|phone|both] [--quick]
 *                     [--ulps 2] [--min 4] [--no-intra] [--list] [--report-only]
 *   npm run zfight -- --replay "CODE" [--lead 8] [--quality 0] [--at 120,240]   (a player's run)
 *   npm run zfight -- --query "seed=5258&skip=7300&score=31&lanes=9" [--quality 0] [--at 120,240]   (an address)
 *
 * For each sample (a place in a run: a fork, a merge, a ramp, a bridge, a wall, the pause scene...), it rides
 * there drawn tiny, settles at full size, saves the frame as drawn, then draws the scene again as an
 * **object-ID pass**: every mesh a flat colour of its own (no light, fog, blending or post), its depth rounded
 * down to `--ulps` steps of a 24-bit depth buffer, so surfaces that lie within that much of each other tie. It
 * draws that twice, once in one order and once in the reverse order (meshes reversed, and with `--intra`, the
 * default, the triangles inside each mesh too, so a mesh fighting itself shows). Where a pixel's winner changes
 * with the order, nothing but the order decides it: that is a fight. It does this three times, at the camera as
 * drawn, moved 1 mm forward, and shifted by a fraction of a pixel (the camera jiggle), and counts a pixel that
 * fights at any of them, since many fights come and go with distance.
 *
 * Two checks keep out ties that are no fight. Where two surfaces meet at a crease (a roof on a wall, a beam through a
 * girder) they tie along the crease's line on any graphics card: the pass also draws how the depth changes across the
 * screen, both orders, and a pixel whose two winners do not change alike (not one plane) counts as a crease, apart.
 * And a pair's **area** is its pixels whose four neighbours fight in the same pair too: faces in one plane that only
 * abut tie along a line a pixel wide, area 0, a seam that shows as nothing. Pairs are ranked by area.
 *
 * A pixel fights as the PAIR of meshes that won it either way; pairs are named by the meshes' names (with their
 * parents': "world / road (side) ✕ world / road (yours)"), and placed by their median distance from the camera
 * and where they are on the screen. See-through and glowing things (drawn blended, with no depth written) are
 * drawn solid in the pass, so a fight with one is marked "blended": a glow over a surface it should lie on still
 * flickers if it lies in the same plane, but two blended things never hide each other.
 *
 * Writes <out>/report.md (ranked by pixels fighting, over all samples, then sample by sample), <out>/report.json,
 * and per sample <out>/<sample>.jpg (the frame) and <out>/<sample>-pair<k>.jpg (a crop round each of the worst
 * pairs by area, fighting pixels in magenta, other fights in yellow, twice the size). `--list` prints the samples.
 * `--quick` takes one shot per sample and desktop only. `--report-only` writes report.md again from report.json.
 * Pairs of glows (both blended, neither writing depth) are listed apart: they add up and never hide each other.
 *
 * What it cannot see: fights only in the mirror pass (the wet road's reflection); fights inside one instanced
 * draw (instances are not reordered); fights that need more than 1 mm or a sub-pixel of camera travel to show.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { build, serve, harness, ready } = require('./bench.cjs');

const SIZES = {
  desktop: { width: 1280, height: 720, scale: 1 },
  phone: { width: 390, height: 844, scale: 2 },
};

/**
 * The samples. `query` is added to `quality=3&palette=ink`. `seek` names a moment to ride to (see SEEK in the
 * page code) within `limit` frames; without one the shots are at frames `at`. `shots` are frames after the moment.
 */
/** Ed's replay of 2026-12-07 (build 4c2fbe8, seed 40455), paused 55 m past a fork with his ramp under a metre up. */
const ED_40455 = '65E0Y 9AA6T ZHBV8 RJZF9 Q3E5D 1F306 C2EKR 5Q2Q0 AG50A B11G9 PBS1B 2410B P3B58 0WSDR 4JB11 6JPGA B6GAH 7BJFV QGHM7 F4NJ2 S0WAJ AKS7C JHX2A 7JESK W6P08 QJBS3 XYS0C HPBZ4 FK172 BP2Y6 C3PHH S5WR6 8F4BK KS2CM Y46TY DMTHP CJPAB 4DP88 8D828 JME9N JRJ42 JM8YG THQKD 6J940 P1D2M 326Y9 088W4 82D48 J1A2X 18RKV GF6AY 5PJS0 QHC2Y 5WAYY DSV3G J2A25 D2EA1 XY8V2 JWHG8 F4E1B 1AF4K QZ4NJ 12T20 6WDWW HMKGV 05RAH 9FD0Q 1YVXJ R742B SNKWS 42H0N YGAX'.replace(/ /g, '-');

const SAMPLES = [
  // Ed's fork (PR #117): seed 93347 at 14010 m, the branch not taken beside your road.
  { name: 'fork-93347', query: 'seed=93347&skip=13900', seek: 'forkBehind', shots: [0, 40] },
  ...[93347, 3, 7, 21, 42].map((seed) => ({ name: `wedge-s${seed}`, query: `seed=${seed}&skip=${seed === 93347 ? 13900 : 400}`, seek: 'rampLow', shots: [0] })),
  ...[3, 7, 21, 42].flatMap((seed) => [
    { name: `fork-ahead-s${seed}`, query: `seed=${seed}&skip=400`, seek: 'forkAhead', shots: [0, 30] },
    { name: `fork-behind-s${seed}`, query: `seed=${seed}&skip=400`, seek: 'forkBehind', shots: [0, 50] },
    { name: `join-s${seed}`, query: `seed=${seed}&skip=400`, seek: 'join', shots: [0, 40] },
  ]),
  ...[5, 13].map((seed) => ({ name: `level-s${seed}`, query: `seed=${seed}&skip=600`, seek: 'levelChange', shots: [0, 60, 120] })),
  ...[9].map((seed) => ({ name: `flat-fork-s${seed}`, query: `seed=${seed}&skip=500`, seek: 'flatFork', shots: [0, 40] })),
  { name: 'up-high-s3', query: 'seed=3&skip=800', seek: 'upHigh', shots: [0, 90] },
  { name: 'drop', query: 'seed=3&skip=800&drop=near', at: [150, 300, 380, 430, 480] },
  ...['suspension', 'cable', 'arch', 'causeway', 'truss'].map((b) => ({
    name: `bridge-${b}`, query: `seed=4&skip=500&river=near&bridge=${b}`, at: [120, 260, 380, 520],
  })),
  { name: 'wall-2', query: 'seed=3&skip=300&wall=near', at: [90, 170] },
  { name: 'wall-mixed', query: 'seed=6&skip=300&wall=mixed', at: [90, 170] },
  { name: 'ramp', query: 'seed=3&skip=300&ramp=near', at: [60, 150, 210] },
  { name: 'big-machines', query: 'seed=12&skip=600&score=900&trio=often', seek: 'bigPiece', shots: [0, 25] },
  { name: 'two-lane', query: 'seed=8&skip=400&score=60', seek: 'twoLane', shots: [0, 20] },
  { name: 'fast-1000', query: 'seed=5&skip=900&score=1000', at: [200, 400] },
  { name: 'pause', query: 'seed=3&skip=600', at: [120], pause: true },
  // Ed's dark patch on the left (2026-12-07, seed 40455 at 5845 m): your ramp under a metre up, the branch below.
  { name: 'ed-40455', raw: true, query: `replay=${ED_40455}&replaylead=8&quality=0`, at: [470] },
];

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'zfight-out', size: 'both', ulps: 2, min: 4, intra: true, quick: false, crops: 3 };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--only') o.only = v().split(',');
    else if (k === '--size') o.size = v();
    else if (k === '--ulps') o.ulps = Number(v());
    else if (k === '--min') o.min = Number(v());
    else if (k === '--crops') o.crops = Number(v());
    else if (k === '--no-intra') o.intra = false;
    else if (k === '--quick') o.quick = true;
    else if (k === '--list') o.list = true;
    else if (k === '--report-only') o.reportOnly = true;
    else if (k === '--replay') o.replay = v().trim().replace(/\s+/g, '-');
    else if (k === '--lead') o.lead = Number(v());
    else if (k === '--quality') o.quality = Number(v());
    else if (k === '--at') o.at = v().split(',').map(Number);
    else if (k === '--query') o.query = v();
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

/** In the page, before anything: the GL hook that gives each draw its mesh's colour, and the pass itself. */
function zfInstall() {
  let cur = null;
  let active = false;
  let quant = 0;
  let mode = 0;
  const locs = new WeakMap();
  const protos = [window.WebGL2RenderingContext && WebGL2RenderingContext.prototype].filter(Boolean);
  for (const proto of protos) {
    for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) {
      const orig = proto[k];
      if (!orig) continue;
      proto[k] = function (...a) {
        if (active) {
          const p = this.getParameter(this.CURRENT_PROGRAM);
          let l = locs.get(p);
          if (l === undefined) {
            l = { id: this.getUniformLocation(p, 'uZfId'), q: this.getUniformLocation(p, 'uZfQ'), m: this.getUniformLocation(p, 'uZfMode') };
            locs.set(p, l);
          }
          if (!l.id) return undefined; // a program the pass did not patch (a post pass): not drawn
          this.uniform2f(l.id, cur ? cur[0] : 0, cur ? cur[1] : 0);
          this.uniform1f(l.q, quant);
          this.uniform1f(l.m, mode);
        }
        return orig.apply(this, a);
      };
    }
  }

  const MAIN = /void\s+main\s*\(\s*(void)?\s*\)\s*\{/;
  const patchShader = (shader) => {
    if (!MAIN.test(shader.vertexShader) || !MAIN.test(shader.fragmentShader)) return;
    shader.vertexShader = shader.vertexShader.replace(MAIN, (m) => `flat varying int vZfSub;\n${m}\n  vZfSub = gl_VertexID;\n`);
    shader.fragmentShader = shader.fragmentShader.replace(MAIN, 'void zfMain() {') + `
uniform vec2 uZfId;
uniform float uZfQ;
uniform float uZfMode;
flat varying int vZfSub;
void main() {
  zfMain();
  float zfZ = uZfQ > 0.0 ? floor(gl_FragCoord.z * uZfQ) / uZfQ : gl_FragCoord.z;
  gl_FragDepth = zfZ;
  if (uZfMode > 2.5) {
    // Which vertex leads this triangle (24 bits): for a mesh fighting itself, which of its parts these are.
    float zfV = float(vZfSub);
    gl_FragColor = vec4(floor(zfV / 65536.0) / 255.0, mod(floor(zfV / 256.0), 256.0) / 255.0, mod(zfV, 256.0) / 255.0, 1.0);
  } else if (uZfMode > 1.5) {
    // How the depth changes across the screen here, in 24-bit steps per pixel: its direction and size. Two surfaces
    // in one plane change alike; two meeting at a crease do not.
    vec2 zfG = vec2(dFdx(gl_FragCoord.z), dFdy(gl_FragCoord.z)) * 16777216.0;
    float zfM = log2(length(zfG) + 1e-6);
    gl_FragColor = vec4(atan(zfG.y, zfG.x) / 6.2831853 + 0.5, clamp((zfM + 8.0) / 40.0, 0.0, 1.0), 0.0, 1.0);
  } else if (uZfMode > 0.5) {
    float zfD = gl_FragCoord.z * 16777215.0;
    gl_FragColor = vec4(floor(zfD / 65536.0) / 255.0, mod(floor(zfD / 256.0), 256.0) / 255.0, mod(floor(zfD), 256.0) / 255.0, 1.0);
  } else {
    uint zfH = uint(vZfSub) * 2654435761u;
    gl_FragColor = vec4(uZfId, float((zfH >> 24) & 255u) / 255.0, 1.0);
  }
}
`;
  };

  window.__zfPatch = patchShader;
  window.__zfSet = (a, q, m) => { active = a; quant = q; mode = m; };
  window.__zfCur = (c) => { cur = c; };
}

/** The pass itself, run with page.evaluate (the THREE classes are reached through objects the game made). */
function zfRun(opts) {
  const bb = window.battlebike;
  const view = bb.view;
  const renderer = view.renderer;
  const scene = opts.pause ? bb.pauseScene.scene : view.sceneForChecks;
  const cam0 = opts.pause ? bb.pauseScene.camera : view.camera;
  const V3 = cam0.position.constructor;
  const M4 = cam0.matrixWorld.constructor;
  const W = renderer.domElement.width;
  const H = renderer.domElement.height;
  const RT = view.composer.renderTarget1.constructor;
  const rt = new RT(W, H, { depthBuffer: true });

  // --- what is drawn: every mesh, each with an id; lines and points, and things drawn over everything, left out.
  const objs = [null];
  const hidden = [];
  const mats = new Set();
  const label = (o) => {
    const parts = [];
    for (let p = o; p && p !== scene; p = p.parent) if (p.name) parts.unshift(p.name);
    if (!o.name) {
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      // Unnamed: say what it is made of, and the shader key a patched material gives itself (often telling).
      let key = '';
      try { key = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey') ? String(m.customProgramCacheKey()).slice(0, 40) : ''; } catch { /* none */ }
      parts.push(`(unnamed ${o.isInstancedMesh ? 'instanced ' : ''}${o.geometry?.type ?? o.type}, ${m?.type ?? ''}${m?.name ? ' ' + m.name : ''}${key ? ` "${key}"` : ''})`);
    }
    return parts.join(' / ');
  };
  scene.traverse((o) => {
    if (!o.visible) return;
    if (o.isLine || o.isPoints) { hidden.push(o); return; }
    if (!(o.isMesh || o.isSprite)) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    if (list.some((m) => !m || m.depthTest === false || m.visible === false)) { if (list.every((m) => !m || m.depthTest === false)) hidden.push(o); }
    const blended = list.some((m) => m && (m.transparent || m.blending === 2 || m.depthWrite === false));
    o.__zfId = objs.length;
    objs.push({ o, name: label(o), blended });
    for (const m of list) if (m && m.depthTest !== false) mats.add(m);
  });
  for (const o of hidden) o.visible = false;

  // --- patch every material: its shaders end with the id; solid, depth written, no blending.
  const saved = [];
  for (const m of mats) {
    const own = Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile');
    const ownKey = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey');
    const s = { m, obc: m.onBeforeCompile, own, key: m.customProgramCacheKey, ownKey, transparent: m.transparent, depthWrite: m.depthWrite, blending: m.blending };
    const baseKey = m.customProgramCacheKey();
    const obc = m.onBeforeCompile;
    m.onBeforeCompile = function (shader, r) { obc.call(this, shader, r); window.__zfPatch(shader); };
    m.customProgramCacheKey = () => `zf|${m.type}|${baseKey}`;
    m.transparent = false;
    m.depthWrite = true;
    m.blending = 0;
    m.needsUpdate = true;
    saved.push(s);
  }
  const onBR = [];
  for (let i = 1; i < objs.length; i++) {
    const o = objs[i].o;
    const id = i;
    const prev = o.onBeforeRender;
    onBR.push([o, prev, Object.prototype.hasOwnProperty.call(o, 'onBeforeRender')]);
    o.onBeforeRender = function (...a) { window.__zfCur([(id & 255) / 255, ((id >> 8) & 255) / 255]); return prev.apply(this, a); };
  }

  // --- reversing the triangles inside each mesh (its draw range, or each group), for the reverse order.
  const geos = new Set();
  for (let i = 1; i < objs.length; i++) if (objs[i].o.geometry && objs[i].o.geometry.index) geos.add(objs[i].o.geometry);
  const geoSaved = new Map();
  const reverseTris = (g) => {
    const idx = g.index;
    const arr = idx.array;
    geoSaved.set(g, arr.slice());
    const ranges = g.groups.length ? g.groups.map((gr) => [gr.start, gr.count]) : [[g.drawRange.start, g.drawRange.count]];
    for (const [start, count0] of ranges) {
      const end = Math.min(arr.length, count0 === Infinity ? arr.length : start + count0);
      const n = Math.floor((end - start) / 3);
      for (let a = 0, b = n - 1; a < b; a++, b--) {
        for (let k = 0; k < 3; k++) {
          const t = arr[start + a * 3 + k];
          arr[start + a * 3 + k] = arr[start + b * 3 + k];
          arr[start + b * 3 + k] = t;
        }
      }
    }
    idx.needsUpdate = true;
  };
  const restoreTris = () => {
    for (const [g, arr] of geoSaved) { g.index.array.set(arr); g.index.needsUpdate = true; }
    geoSaved.clear();
  };

  // --- the cameras: as drawn, 1 mm forward, and a fraction of a pixel across.
  const camAt = (kind) => {
    const c = cam0.clone();
    c.matrixAutoUpdate = false;
    c.matrixWorldAutoUpdate = false;
    c.matrixWorld.copy(cam0.matrixWorld);
    c.projectionMatrix.copy(cam0.projectionMatrix);
    if (kind === 'mm') {
      const fwd = new V3(0, 0, -0.001).applyMatrix4(new M4().extractRotation(cam0.matrixWorld));
      c.matrixWorld.premultiply(new M4().makeTranslation(fwd.x, fwd.y, fwd.z));
    }
    if (kind === 'subpx') {
      c.projectionMatrix.elements[8] += (2 * 0.37) / W;
      c.projectionMatrix.elements[9] += (2 * 0.61) / H;
    }
    c.matrixWorldInverse.copy(c.matrixWorld).invert();
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    return c;
  };

  const bg = scene.background;
  const fog = scene.fog;
  scene.background = null;
  const colorOf = [...mats].find((m) => m.color && m.color.isColor);
  const clear = renderer.getClearColor(colorOf.color.clone());
  const clearA = renderer.getClearAlpha();
  const prevTarget = renderer.getRenderTarget();
  const autoClear = renderer.autoClear;
  renderer.autoClear = true;
  renderer.setClearColor(0x000000, 0);
  const Q = opts.ulps > 0 ? 16777216 / opts.ulps : 0;
  const draw = (cam, sign, m) => {
    renderer.setOpaqueSort((a, b) => sign * ((a.object.__zfId ?? 0) - (b.object.__zfId ?? 0) || a.material.id - b.material.id || (a.group ? a.group.start : 0) - (b.group ? b.group.start : 0)));
    renderer.setTransparentSort((a, b) => sign * ((a.object.__zfId ?? 0) - (b.object.__zfId ?? 0)));
    window.__zfSet(true, m === 1 ? 0 : Q, m);
    renderer.setRenderTarget(rt);
    renderer.render(scene, cam);
    window.__zfSet(false, 0, 0);
    const px = new Uint8Array(W * H * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, W, H, px);
    return px;
  };

  const fight = new Uint32Array(W * H); // pair index + 1 (the last pair seen there)
  const creased = new Uint8Array(W * H);
  const pairs = new Map();
  const pairList = [];
  let total = 0;
  const kinds = ['base', 'mm', 'subpx'];
  let depthPx = null;
  try {
    for (const kind of kinds) {
      const cam = camAt(kind);
      const fwd = draw(cam, 1, 0);
      if (kind === 'base') depthPx = draw(cam, 1, 1);
      if (opts.intra) for (const g of geos) reverseTris(g);
      const rev = draw(cam, -1, 0);
      const gRev = draw(cam, -1, 2);
      const vRev = kind === 'base' ? draw(cam, -1, 3) : null;
      restoreTris();
      const gFwd = draw(cam, 1, 2);
      const vFwd = kind === 'base' ? draw(cam, 1, 3) : null;
      const vid = (px, o) => px[o] * 65536 + px[o + 1] * 256 + px[o + 2];
      // Whether the two winners at pixel o lie in one plane (their depth changes alike across the screen).
      const planar = (o) => {
        let da = Math.abs(gFwd[o] - gRev[o]) / 255;
        da = Math.min(da, 1 - da);
        const dm = (Math.abs(gFwd[o + 1] - gRev[o + 1]) / 255) * 40;
        return da < 0.03 && dm < 0.35;
      };
      for (let i = 0; i < W * H; i++) {
        const o = i * 4;
        const a = fwd[o] | (fwd[o + 1] << 8);
        const b = rev[o] | (rev[o + 1] << 8);
        if (a === b && (!opts.intra || fwd[o + 2] === rev[o + 2])) continue;
        if (!a && !b) continue;
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        const key = lo * 65536 + hi;
        let p = pairs.get(key);
        if (p === undefined) {
          p = pairList.length;
          pairs.set(key, p);
          pairList.push({ a: lo, b: hi, n: 0, crease: 0, x0: W, y0: H, x1: 0, y1: 0, depths: [], cams: new Set() });
        }
        const P = pairList[p];
        // A crease (two surfaces meeting at an angle, a roof on a wall) ties only along its line, as it does on any
        // graphics card, and is no fight: counted apart, once a pixel.
        if (!a || !b || !planar(o)) {
          if (!creased[i]) { creased[i] = 1; P.crease++; }
          continue;
        }
        P.cams.add(kind);
        if (vFwd && a === b) {
          // A mesh fighting itself: tally which two triangles (by their leading vertex), to tell its parts apart.
          const u = vid(vFwd, o);
          const w = vid(vRev, o);
          const k2 = `${Math.min(u, w)}-${Math.max(u, w)}`;
          P.verts ||= new Map();
          P.verts.set(k2, (P.verts.get(k2) || 0) + 1);
        }
        if (fight[i] === p + 1) continue;
        if (!fight[i]) total++;
        fight[i] = p + 1;
        P.n++;
        const x = i % W;
        const y = H - 1 - Math.floor(i / W);
        if (x < P.x0) P.x0 = x;
        if (y < P.y0) P.y0 = y;
        if (x > P.x1) P.x1 = x;
        if (y > P.y1) P.y1 = y;
        if (P.depths.length < 4000) P.depths.push(i);
      }
    }
  } finally {
    restoreTris();
    renderer.setOpaqueSort(null);
    renderer.setTransparentSort(null);
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(clear, clearA);
    renderer.autoClear = autoClear;
    scene.background = bg;
    scene.fog = fog;
    for (const o of hidden) o.visible = true;
    for (const s of saved) {
      if (s.own) s.m.onBeforeCompile = s.obc; else delete s.m.onBeforeCompile;
      if (s.ownKey) s.m.customProgramCacheKey = s.key; else delete s.m.customProgramCacheKey;
      s.m.transparent = s.transparent;
      s.m.depthWrite = s.depthWrite;
      s.m.blending = s.blending;
      s.m.needsUpdate = true;
    }
    for (const [o, prev, own] of onBR) { if (own) o.onBeforeRender = prev; else delete o.onBeforeRender; }
    rt.dispose();
  }

  // --- where each pair is: median distance from the camera, and the point there (as drawn, bent).
  const near = cam0.near;
  const far = cam0.far;
  const lin = (z) => (near * far) / (far - z * (far - near));
  const creases = pairList.reduce((n, P) => n + P.crease, 0);
  // Each pair's area: its pixels with all four neighbours its own too. Two faces in one plane that only abut (a tower's
  // tiers sharing a wall line) tie along that line alone, one pixel wide, which shows as nothing: a seam, area 0.
  const area = new Uint32Array(pairList.length);
  let totalArea = 0;
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      const f = fight[i];
      if (f && fight[i - 1] === f && fight[i + 1] === f && fight[i - W] === f && fight[i + W] === f) {
        area[f - 1]++;
        const P = pairList[f - 1];
        if (!(objs[P.a] && objs[P.a].blended && objs[P.b] && objs[P.b].blended)) totalArea++;
      }
    }
  }
  const out = pairList.filter((P) => P.n >= opts.min).sort((p, q) => q.n - p.n).map((P) => {
    const ds = P.depths.map((i) => {
      const o = i * 4;
      return (depthPx[o] * 65536 + depthPx[o + 1] * 256 + depthPx[o + 2]) / 16777215;
    }).filter((z) => z > 0 && z < 1).sort((u, v) => u - v);
    const zMed = ds.length ? ds[ds.length >> 1] : 1;
    const iMed = P.depths[P.depths.length >> 1];
    const sx = ((iMed % W) + 0.5) / W * 2 - 1;
    const sy = (Math.floor(iMed / W) + 0.5) / H * 2 - 1;
    const p = new V3(sx, sy, zMed * 2 - 1).applyMatrix4(cam0.projectionMatrixInverse).applyMatrix4(cam0.matrixWorld);
    const A = objs[P.a];
    const B = objs[P.b];
    return {
      a: A ? A.name : '(background)', b: B ? B.name : '(background)',
      blended: !!(A && A.blended) || !!(B && B.blended),
      // Both drawn blended, without writing depth: neither ever hides the other in the game, so not a fight there.
      bothBlended: !!(A && A.blended) && !!(B && B.blended),
      self: P.a === P.b,
      pixels: P.n, area: area[pairList.indexOf(P)], crease: P.crease, cams: [...P.cams], box: [P.x0, P.y0, P.x1, P.y1], metres: Math.round(lin(zMed) * 10) / 10,
      centre: [iMed % W, H - 1 - Math.floor(iMed / W)],
      at: [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100, Math.round(p.z * 10) / 10],
      key: pairList.indexOf(P) + 1,
      verts: P.verts ? [...P.verts.entries()].sort((x, y) => y[1] - x[1]).slice(0, 5).map(([k2, n]) => `${k2}×${n}`) : undefined,
    };
  });
  // Masks for the crops of the worst pairs: magenta for this pair, yellow for any other fight (top-down rows).
  out.sort((p, q) => (q.bothBlended ? -1 : q.area) - (p.bothBlended ? -1 : p.area) || q.pixels - p.pixels);
  const masks = out.slice(0, opts.crops).map((p) => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d');
    const img = g.createImageData(W, H);
    for (let i = 0; i < W * H; i++) {
      if (!fight[i]) continue;
      const x = i % W;
      const y = H - 1 - Math.floor(i / W);
      const o = (y * W + x) * 4;
      const mine = fight[i] === p.key;
      img.data[o] = 255;
      img.data[o + 1] = mine ? 0 : 230;
      img.data[o + 2] = mine ? 255 : 0;
      img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c.toDataURL('image/png');
  });
  return { W, H, total, totalArea, creases, pairs: out, masks, meshes: objs.length - 1, materials: mats.size, dist: bb.state.dist, score: bb.state.score };
}

/**
 * In the page: where to skip to for a moment at the next fork (`target`, a distance for `?skip=`), or past it
 * (`next`) when the fork there turns out not to be the kind wanted. Null when there is no fork planned.
 */
function planAt(name) {
  const s = window.battlebike.state;
  const f = s.fork;
  if (!f) return null;
  const T = { forkAhead: f.d - 120, forkBehind: f.d + 20, rampLow: f.d + 45, join: f.joinD - 140, levelChange: f.d + 100, flatFork: f.d + 10, upHigh: f.joinD + 150 };
  // The wedge and the decks need your road to be the ramp: skip to before the fork and steer onto that branch.
  if (name === 'rampLow' || name === 'upHigh') {
    const lane = f.ramp === 'left' ? f.boundary : f.boundary + 1;
    return { target: Math.round(f.d - 110), steer: lane, rideTo: Math.round(T[name] - 15), next: Math.round(f.joinD + 60) };
  }
  return { target: Math.round(T[name]), next: Math.round(f.joinD + 60) };
}

/** In the page: whether the moment a sample wants is on screen now. */
function seekAt(name) {
  const s = window.battlebike.state;
  const ahead = (d, lo, hi) => d - s.dist >= lo && d - s.dist <= hi;
  const splits = s.aux.filter((a) => a.kind === 'split');
  const joins = s.aux.filter((a) => a.kind === 'join');
  let mine = s.road[0];
  for (const r of s.road) if (r.d <= s.dist) mine = r;
  const SEEK = {
    forkAhead: () => s.fork && ahead(s.fork.d, 40, 160),
    forkBehind: () => splits.some((a) => ahead(a.d, -120, 0)),
    // Your ramp under a metre up, just past a fork whose branches part on levels (PR #117's dark wedge).
    rampLow: () => splits.some((a) => mine.level !== a.fromLevel && ahead(a.d, -90, -20)),
    join: () => joins.some((a) => ahead(a.d, 30, 200)),
    levelChange: () => splits.some((a) => (a.level !== a.fromLevel || mine.level !== a.fromLevel) && ahead(a.d, -300, -30)),
    flatFork: () => splits.some((a) => a.level === a.fromLevel && mine.level === a.fromLevel && ahead(a.d, -80, 0)),
    upHigh: () => mine.level > 0,
    bigPiece: () => s.obstacles.some((ob) => ahead(ob.d, 25, 70) && !!ob.trio),
    twoLane: () => s.obstacles.some((ob) => ahead(ob.d, 20, 60) && ob.pair !== undefined),
  };
  return !!SEEK[name]();
}

/** moments found by riding rather than skipping */
const RIDE = new Set(['bigPiece', 'twoLane']);
const T0 = Date.now();
const log = (m) => { if (process.env.ZF_VERBOSE) console.log(`  [${((Date.now() - T0) / 1000).toFixed(1)}s] ${m}`); };

async function main() {
  const o = args();
  // A replayed run (a player's replay code): its last `--lead` seconds on screen, shots at `--at` frames into them,
  // at the player's quality (`--quality`), the palette as the run had it.
  let samples = o.replay
    ? [{ name: 'replay', raw: true, query: `replay=${o.replay}&replaylead=${o.lead ?? 8}&quality=${o.quality ?? 3}`, at: o.at ?? [120, 240, 360, 470] }]
    : o.query
      // An address (a debug text's "near here" switches, for a run with no replay): shots at `--at` frames after load.
      ? [{ name: 'address', raw: true, query: `${o.query}&quality=${o.quality ?? 3}`, at: o.at ?? [120, 240, 360] }]
      : SAMPLES;
  if (o.only) samples = samples.filter((s) => o.only.some((n) => s.name === n || s.name.startsWith(n)));
  if (o.list) { for (const s of samples) console.log(`${s.name}\t${s.query}\t${s.seek ?? s.at.join(',')}`); return; }
  if (o.reportOnly) {
    const { results } = JSON.parse(fs.readFileSync(path.join(o.out, 'report.json'), 'utf8'));
    fs.writeFileSync(path.join(o.out, 'report.md'), report(results, o));
    return;
  }
  const sizes = o.quick ? ['desktop'] : o.size === 'both' ? ['desktop', 'phone'] : [o.size];
  const dist = path.resolve(o.dist || build());
  fs.mkdirSync(o.out, { recursive: true });
  const server = await serve(dist);
  const port = server.address().port;
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync'],
  });
  const results = [];
  for (const sizeName of sizes) {
    const size = SIZES[sizeName];
    for (const sample of samples) {
      const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
      const page = await context.newPage();
      page.on('pageerror', (e) => console.error(`  page error: ${e}`));
      await page.addInitScript(harness);
      await page.addInitScript(zfInstall);
      await page.addInitScript(() => { window.__noLoader = true; });
      const client = await context.newCDPSession(page);
      const step = (n) => page.evaluate((k) => { for (let d = 0; d < k; d += 6) window.__bench.step(Math.min(6, k - d)); }, n);
      const tiny = () => page.setViewportSize({ width: 160, height: 90 });
      const full = () => page.setViewportSize({ width: size.width, height: size.height });
      const load = async (skip) => {
        const q = skip === undefined ? sample.query : `${sample.query.replace(/(^|&)skip=\d+/, '')}&skip=${skip}`;
        await page.goto(`http://127.0.0.1:${port}/index.html?${sample.raw ? q : `quality=3&palette=ink&${q}`}`);
        await ready(page);
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(`window.__zfSeek = ${seekAt.toString()}; window.__zfPlan = ${planAt.toString()}`);
      };
      log(`${sample.name}: loading`);
      await load();
      let frames = sample.at ? [...sample.at] : null;
      let at = 0;
      let foundSkip = null;
      if (sample.seek && !RIDE.has(sample.seek)) {
        // Skip (the rules alone, quickly) to the next fork's moment; if that fork is not the kind wanted, on past it.
        for (let tries = 0; tries < 8 && foundSkip === null; tries++) {
          const plan = await page.evaluate((k) => window.__zfPlan(k), sample.seek);
          if (!plan) break;
          await load(plan.target);
          if (plan.steer !== undefined) {
            // Steer onto the branch wanted, then ride (drawn tiny, the way just ahead kept clear) to the moment.
            await tiny();
            await page.evaluate(([lane, to]) => {
              const bb = window.battlebike;
              for (let f = 0; f < 4000 && bb.state.dist < to; f += 6) {
                const s = bb.state;
                if (f % 18 === 0 && s.lead !== lane) bb.input.push({ type: 'lane', dir: lane > s.lead ? 1 : -1 });
                window.__bench.step(6);
                s.obstacles = s.obstacles.filter((ob) => ob.d - s.dist > 15 || ob.d < s.dist - 5);
              }
            }, [plan.steer, plan.rideTo]);
          }
          await full();
          await step(30);
          if (await page.evaluate((k) => window.__zfSeek(k), sample.seek)) foundSkip = plan.target;
          else await load(plan.next);
        }
        at = 30;
        frames = sample.shots.map((s) => 30 + s);
      } else if (sample.seek) {
        // Ride (drawn tiny, the way just ahead of the bikes kept clear so no wipeout stops the ride) until it is in view.
        await tiny();
        const found = await page.evaluate(([name, limit]) => {
          for (let f = 0; f < limit; f += 6) {
            if (f >= 30 && window.__zfSeek(name)) return f;
            window.__bench.step(6);
            const s = window.battlebike.state;
            s.obstacles = s.obstacles.filter((ob) => ob.d - s.dist > 15 || ob.d < s.dist - 5);
          }
          return -1;
        }, [sample.seek, sample.limit ?? 3000]);
        if (found >= 0) foundSkip = `ride ${found}`;
        at = found;
        frames = sample.shots.map((s) => found + s);
        await full();
      }
      if (sample.seek && foundSkip === null) {
        console.log(`${sizeName} ${sample.name}: not found (${sample.seek})`);
        results.push({ sample: sample.name, size: sizeName, missing: sample.seek });
        await context.close();
        continue;
      }
      if (sample.seek) log(`found: ${foundSkip}`);
      if (o.quick) frames = frames.slice(0, 1);
      for (const f of frames) {
        if (f - at > 40) { await tiny(); await step(f - at - 30); at = f - 30; await full(); }
        await full();
        await step(f - at);
        at = f;
        if (sample.pause) {
          await page.evaluate(() => window.battlebike.pause());
          await step(20);
          at += 20;
        }
        const label = `${sizeName}-${sample.name}-f${f}`;
        const shot = await client.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale } });
        const shotPng = path.join(o.out, `${label}.png`);
        fs.writeFileSync(shotPng, Buffer.from(shot.data, 'base64'));
        log('id pass');
        const r = await page.evaluate(zfRun, { ulps: o.ulps, min: o.min, intra: o.intra, crops: o.crops, pause: !!sample.pause });
        const crops = [];
        r.masks.forEach((dataUrl, k) => {
          const p = r.pairs[k];
          const maskPng = path.join(o.out, `.mask-${label}-${k}.png`);
          fs.writeFileSync(maskPng, Buffer.from(dataUrl.split(',')[1], 'base64'));
          const sw = size.width * size.scale;
          const sh = size.height * size.scale;
          const fx = sw / r.W;
          const fy = sh / r.H;
          // A window round the pair's middle pixel (or its whole box, if that is smaller), shown at twice the size.
          const cw = Math.min(sw, Math.max(160, Math.min(360, (p.box[2] - p.box[0]) * fx + 60)));
          const ch = Math.min(sh, Math.max(100, Math.min(220, (p.box[3] - p.box[1]) * fy + 60)));
          const x0 = Math.round(Math.max(0, Math.min(sw - cw, p.centre[0] * fx - cw / 2)));
          const y0 = Math.round(Math.max(0, Math.min(sh - ch, p.centre[1] * fy - ch / 2)));
          const x1 = Math.round(x0 + cw);
          const y1 = Math.round(y0 + ch);
          const crop = path.join(o.out, `${label}-pair${k + 1}.jpg`);
          try {
            execFileSync('convert', [
              shotPng, '(', maskPng, '-resize', `${sw}x${sh}!`, '-morphology', 'Dilate', 'Disk:1.5', '-channel', 'A', '-evaluate', 'multiply', '0.8', '+channel', ')',
              '-composite', '-crop', `${x1 - x0}x${y1 - y0}+${x0}+${y0}`, '+repage', '-resize', '200%', '-quality', '85', crop,
            ]);
            crops.push(path.basename(crop));
          } catch (e) {
            console.error(`  no crop (ImageMagick): ${e.message}`);
          }
          fs.rmSync(maskPng, { force: true });
        });
        // The frame itself, small, as a JPEG; the PNG is dropped.
        const frameJpg = path.join(o.out, `${label}.jpg`);
        try { execFileSync('convert', [shotPng, '-resize', '960x960>', '-quality', '80', frameJpg]); fs.rmSync(shotPng); } catch { /* keep the PNG */ }
        const worst = r.pairs.filter((p) => !p.bothBlended).slice(0, 3).map((p) => `${p.area}/${p.pixels}px ${p.a} ✕ ${p.b}`).join('; ');
        console.log(`${label}: d ${r.dist.toFixed(0)} ${r.meshes} meshes, ${r.totalArea} px area (${r.total} in all)${worst ? ` — ${worst}` : ''}`);
        results.push({ sample: sample.name, size: sizeName, frame: f, dist: r.dist, score: r.score, total: r.total, area: r.totalArea, creases: r.creases, W: r.W, H: r.H, meshes: r.meshes, pairs: r.pairs.map((p) => ({ ...p, crop: crops[r.pairs.indexOf(p)] })), image: path.basename(frameJpg) });
      }
      await context.close();
    }
  }
  await browser.close();
  server.close();
  fs.writeFileSync(path.join(o.out, 'report.json'), JSON.stringify({ options: { ulps: o.ulps, min: o.min, intra: o.intra }, results }, null, 1));
  fs.writeFileSync(path.join(o.out, 'report.md'), report(results, o));
  console.log(`report: ${path.join(o.out, 'report.md')}`);
}

/** Glows named in reports written before pairs carried `bothBlended`. */
const BLENDED_NAMES = /lamp pool|edge wash|pool$/;

/** The markdown report: pairs ranked over every sample, then each sample's pairs. */
function report(results, o) {
  const byPair = new Map();
  for (const r of results) {
    for (const p of r.pairs ?? []) {
      const key = `${p.a} ✕ ${p.b}`;
      const e = byPair.get(key) ?? { a: p.a, b: p.b, blended: p.blended, bothBlended: p.bothBlended ?? (BLENDED_NAMES.test(p.a) && BLENDED_NAMES.test(p.b)), pixels: 0, area: 0, shots: 0, seen: new Set(), worst: null };
      e.pixels += p.pixels;
      e.area += p.area ?? 0;
      e.seen.add(`${r.size}-${r.sample}-f${r.frame}`);
      e.shots = e.seen.size;
      if (!e.worst || p.pixels > e.worst.pixels) e.worst = { ...p, label: `${r.size}-${r.sample}-f${r.frame}` };
      byPair.set(key, e);
    }
  }
  const all = [...byPair.values()].sort((a, b) => b.area - a.area || b.pixels - a.pixels);
  const ranked = all.filter((e) => !e.bothBlended && e.area > 0);
  const seams = all.filter((e) => !e.bothBlended && e.area === 0);
  const glows = all.filter((e) => e.bothBlended);
  const shots = results.filter((r) => !r.missing);
  const L = [];
  L.push('# Z-fight sweep');
  L.push('');
  L.push(`${shots.length} shots; depth rounded to ${o.ulps} steps of a 24-bit buffer; pairs under ${o.min} px left out; ${o.intra ? 'triangles inside meshes reversed too' : 'meshes reordered only'}. Made by \`npm run zfight\` (scripts/zfight-sweep.cjs).`);
  const missing = results.filter((r) => r.missing);
  if (missing.length) L.push(`\nNot reached: ${missing.map((r) => `${r.size} ${r.sample} (${r.missing})`).join(', ')}.`);
  L.push('');
  L.push('## Pairs, over all shots');
  L.push('');
  if (!ranked.length) L.push('No fights found.');
  else {
    L.push('| area (px) | pixels | shots | pair | blended | worst shot | at (m from camera) | crop |');
    L.push('|---:|---:|---:|---|---|---|---:|---|');
    for (const e of ranked) {
      L.push(`| ${e.area} | ${e.pixels} | ${e.shots} | ${e.a} ✕ ${e.b} | ${e.blended ? 'yes' : ''} | ${e.worst.label} (${e.worst.pixels} px) | ${e.worst.metres} | ${e.worst.crop ? `![](${e.worst.crop})` : ''} |`);
    }
  }
  if (seams.length) {
    L.push('');
    L.push('## Lines only, over all shots');
    L.push('');
    L.push('Pairs that fight along lines with no area: a seam (two faces in one plane that only abut, which shows as nothing) or a thin strip of real overlap seen from far off (which flickers). Judged one by one.');
    L.push('');
    L.push('| pixels | shots | pair | worst shot | at (m from camera) | crop |');
    L.push('|---:|---:|---|---|---:|---|');
    for (const e of seams.sort((x, y) => y.pixels - x.pixels)) {
      L.push(`| ${e.pixels} | ${e.shots} | ${e.a} ✕ ${e.b} | ${e.worst.label} (${e.worst.pixels} px) | ${e.worst.metres} | ${e.worst.crop ? `![](${e.worst.crop})` : ''} |`);
    }
  }
  if (glows.length) {
    L.push('');
    L.push(`Left out, as both are drawn blended without writing depth (they add up and never hide each other in the game): ${glows.map((e) => `${e.a} ✕ ${e.b} (${e.pixels} px)`).join('; ')}.`);
  }
  L.push('');
  L.push('## Shot by shot');
  for (const r of shots) {
    L.push('');
    L.push(`### ${r.size} ${r.sample} frame ${r.frame} (at ${r.dist.toFixed(0)} m, score ${r.score}): ${r.area ?? '?'} px of area, ${r.total} px in all, ${r.creases ?? '?'} px of creases left out`);
    L.push('');
    L.push(`![](${r.image})`);
    for (const p of r.pairs.filter((q) => !(q.bothBlended ?? (BLENDED_NAMES.test(q.a) && BLENDED_NAMES.test(q.b)))).slice(0, 12)) {
      L.push(`- ${p.area ?? '?'} px area, ${p.pixels} px: ${p.a} ✕ ${p.b}${p.blended ? ' (blended)' : ''}${p.self ? ` (inside one mesh${p.verts && p.verts.length ? `; triangles led by vertices ${p.verts.join(', ')}` : ''})` : ''}, ${p.metres} m away, at (${p.at.join(', ')}), seen at ${p.cams.join('/')}${p.crop ? ` — ![](${p.crop})` : ''}`);
    }
  }
  return L.join('\n') + '\n';
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { SAMPLES };
