// Injected before the page: tallies GPU memory per WebGL context by wrapping allocation calls.
(() => {
  const G = (window.__glmem = { contexts: 0, ctxList: [], peak: 0, samples: [], peakHeap: 0 });
  const CH = { 0x1906: 1, 0x1909: 1, 0x190A: 2, 0x1907: 3, 0x1908: 4, 0x1903: 1, 0x8227: 2, 0x1902: 1, 0x84F9: 1, 0x8D94: 1, 0x8228: 2, 0x8D98: 3, 0x8D99: 4 };
  const TS = { 0x1401: 1, 0x1400: 1, 0x1403: 2, 0x1402: 2, 0x1405: 4, 0x1404: 4, 0x1406: 4, 0x140B: 2, 0x8D61: 2, 0x84FA: 4, 0x8033: 2, 0x8034: 2, 0x8363: 2, 0x8368: 4, 0x8C3B: 4, 0x8DAD: 8 };
  const IF = { 0x8058: 4, 0x8051: 3, 0x881A: 8, 0x8814: 16, 0x822E: 4, 0x822D: 2, 0x8229: 1, 0x822F: 8, 0x8230: 8, 0x822B: 2, 0x8C43: 4, 0x8D62: 2, 0x8056: 2, 0x8057: 2, 0x88F0: 4, 0x81A5: 2, 0x81A6: 4, 0x8CAC: 4, 0x8CAD: 8, 0x8C3A: 4, 0x8C3D: 4, 0x8F94: 4, 0x8F95: 3, 0x1908: 4, 0x1907: 3, 0x1909: 1, 0x190A: 2, 0x1906: 1, 0x8D48: 1, 0x80E1: 4 };
  function bppFmt(fmt, type) {
    if (type === 0x84FA) return 4; if (type === 0x8DAD) return 8;
    if (type === 0x8033 || type === 0x8034 || type === 0x8363) return 2;
    return (CH[fmt] || 4) * (TS[type] || 1);
  }
  function wrap(proto) {
    if (!proto || proto.__wrapped) return; proto.__wrapped = true;
    const S = (gl) => gl.__m || (gl.__m = { buf: new Map(), tex: new Map(), rb: new Map(), bound: {}, btex: {}, brb: null, total: 0, peak: 0 });
    const set = (gl, map, key, sub, bytes) => {
      const m = S(gl); let e = map.get(key); if (!e) map.set(key, (e = new Map()));
      m.total += bytes - (e.get(sub) || 0); e.set(sub, bytes);
      if (m.total > m.peak) m.peak = m.total;
      let all = 0; for (const c of G.ctxList) all += c.__m ? c.__m.total : 0; if (all > G.peak) G.peak = all;
    };
    const drop = (gl, map, key) => { const m = S(gl); const e = map.get(key); if (!e) return; for (const v of e.values()) m.total -= v; map.delete(key); };
    const o = {};
    for (const k of ['bindBuffer', 'bufferData', 'deleteBuffer', 'bindTexture', 'texImage2D', 'texImage3D', 'texStorage2D', 'texStorage3D', 'deleteTexture', 'bindRenderbuffer', 'renderbufferStorage', 'renderbufferStorageMultisample', 'deleteRenderbuffer', 'compressedTexImage2D', 'generateMipmap', 'activeTexture']) o[k] = proto[k];
    proto.activeTexture = function (u) { S(this).unit = u; return o.activeTexture.call(this, u); };
    proto.bindBuffer = function (t, b) { S(this).bound[t] = b; return o.bindBuffer.call(this, t, b); };
    proto.bufferData = function (t, d, u) { const b = S(this).bound[t]; const n = typeof d === 'number' ? d : d ? d.byteLength : 0; if (b) set(this, S(this).buf, b, 0, n); return o.bufferData.apply(this, arguments); };
    proto.deleteBuffer = function (b) { drop(this, S(this).buf, b); return o.deleteBuffer.call(this, b); };
    proto.bindTexture = function (t, x) { const m = S(this); m.btex[(m.unit || 0) + ':' + t] = x; return o.bindTexture.call(this, t, x); };
    const cur = (gl, t) => { const m = S(gl); const tt = t >= 0x8515 && t <= 0x851A ? 0x8513 : t; return m.btex[(m.unit || 0) + ':' + tt]; };
    proto.texImage2D = function (t, lvl, ifmt) {
      const a = arguments; let w, h, fmt, type;
      if (a.length >= 9) { w = a[3]; h = a[4]; fmt = a[6]; type = a[7]; } else { const src = a[5]; fmt = a[3]; type = a[4]; w = src.videoWidth || src.naturalWidth || src.displayWidth || src.width; h = src.videoHeight || src.naturalHeight || src.displayHeight || src.height; }
      const x = cur(this, t); if (x) set(this, S(this).tex, x, t + ':' + lvl, w * h * (IF[ifmt] && a.length >= 9 && ifmt !== fmt ? IF[ifmt] : bppFmt(fmt, type)));
      return o.texImage2D.apply(this, a);
    };
    proto.texImage3D = function (t, lvl, ifmt, w, h, d) { const x = cur(this, t); if (x) set(this, S(this).tex, x, t + ':' + lvl, w * h * d * (IF[ifmt] || 4)); return o.texImage3D.apply(this, arguments); };
    proto.texStorage2D = function (t, levels, ifmt, w, h) { const x = cur(this, t); const faces = t === 0x8513 ? 6 : 1; let n = 0, ww = w, hh = h; for (let i = 0; i < levels; i++) { n += ww * hh; ww = Math.max(1, ww >> 1); hh = Math.max(1, hh >> 1); } if (x) set(this, S(this).tex, x, 'st', n * faces * (IF[ifmt] || 4)); return o.texStorage2D.apply(this, arguments); };
    proto.texStorage3D = function (t, levels, ifmt, w, h, d) { const x = cur(this, t); if (x) set(this, S(this).tex, x, 'st', w * h * d * (IF[ifmt] || 4) * (levels > 1 ? 1.34 : 1)); return o.texStorage3D.apply(this, arguments); };
    proto.compressedTexImage2D = function (t, lvl, f, w, h, b, data) { const x = cur(this, t); if (x && data) set(this, S(this).tex, x, t + ':' + lvl, data.byteLength); return o.compressedTexImage2D.apply(this, arguments); };
    proto.generateMipmap = function (t) { const x = cur(this, t); const e = x && S(this).tex.get(x); if (e) { let base = 0; for (const [k, v] of e) if (k.endsWith(':0')) base += v; set(this, S(this).tex, x, 'mips', Math.round(base / 3)); } return o.generateMipmap.call(this, t); };
    proto.deleteTexture = function (x) { drop(this, S(this).tex, x); return o.deleteTexture.call(this, x); };
    proto.bindRenderbuffer = function (t, r) { S(this).brb = r; return o.bindRenderbuffer.call(this, t, r); };
    proto.renderbufferStorage = function (t, f, w, h) { const r = S(this).brb; if (r) set(this, S(this).rb, r, 0, w * h * (IF[f] || 4)); return o.renderbufferStorage.apply(this, arguments); };
    proto.renderbufferStorageMultisample = function (t, s, f, w, h) { const r = S(this).brb; if (r) set(this, S(this).rb, r, 0, w * h * (IF[f] || 4) * Math.max(1, s)); return o.renderbufferStorageMultisample.apply(this, arguments); };
    proto.deleteRenderbuffer = function (r) { drop(this, S(this).rb, r); return o.deleteRenderbuffer.call(this, r); };
  }
  for (const C of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) if (C) { const P = C.prototype; if (P.__prog) continue; P.__prog = 1; const cp = P.createProgram, dp = P.deleteProgram, ss = P.shaderSource; P.shaderSource = function (sh, src) { G.srcBytes = (G.srcBytes || 0) + src.length; G.shaders = (G.shaders || 0) + 1; G.maxSrc = Math.max(G.maxSrc || 0, src.length); return ss.call(this, sh, src); }; P.createProgram = function () { G.programs = (G.programs || 0) + 1; G.peakPrograms = Math.max(G.peakPrograms || 0, G.programs); return cp.call(this); }; P.deleteProgram = function (x) { if (x) G.programs--; return dp.call(this, x); }; }
  const tick = () => { try { const n = G.now(); if (n.total > (G.peakAt?.total || 0)) G.peakAt = { total: n.total, t: performance.now() / 1000 }; } catch {} setTimeout(tick, 50); }; setTimeout(tick, 50);
  for (const C of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) if (C) wrap(C.prototype);
  for (const P of [HTMLCanvasElement.prototype, window.OffscreenCanvas && OffscreenCanvas.prototype]) {
    if (!P) continue; const g = P.getContext;
    P.getContext = function (type) { const c = g.apply(this, arguments); if (c && type === '2d' && !c.__c2) { c.__c2 = 1; (G.c2 = G.c2 || []).push(typeof WeakRef === 'function' ? new WeakRef(this) : { deref: () => this }); } if (c && /webgl/.test(type) && !c.__counted) { c.__counted = true; G.contexts++; G.ctxList.push(c); c.__canvasSize = () => [this.width, this.height]; } return c; };
  }
  G.now = () => {
    let total = 0, buf = 0, tex = 0, rb = 0, canvas = 0;
    for (const c of G.ctxList) { const m = c.__m; if (!m) continue; total += m.total; for (const e of m.buf.values()) for (const v of e.values()) buf += v; for (const e of m.tex.values()) for (const v of e.values()) tex += v; for (const e of m.rb.values()) for (const v of e.values()) rb += v; const [w, h] = c.__canvasSize(); canvas += w * h * 4 * 2; }
    let c2 = 0, c2n = 0, c2big = []; G.c2 = (G.c2 || []).filter((r) => r.deref()); for (const r of G.c2) { const cv = r.deref(); if (!cv) continue; c2 += cv.width * cv.height * 4; c2n++; if (cv.width * cv.height > 1e6) c2big.push(cv.width + 'x' + cv.height); } if (c2 > (G.peakC2 || 0)) G.peakC2 = c2;
    const heap = performance.memory ? performance.memory.usedJSHeapSize : 0; if (heap > G.peakHeap) G.peakHeap = heap;
    return { total, buf, tex, rb, canvas, heap, contexts: G.contexts, programs: G.programs || 0, c2, c2n, c2big: c2big.join(' ') };
  };
})();
