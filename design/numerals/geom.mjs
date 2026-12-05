// Stroke geometry for the numeral specimen.
//
// Every glyph is drawn the way a sign-maker or a brush would: as strokes along
// a centre-line (a "skeleton"), each with its own weight profile and its own
// ends (flat, blade-cut at an angle, round, tapered). outline() turns a stroke
// into a closed contour; overlapping contours all wind the same way, so a
// nonzero fill draws their union. Holes (a pad's drill, a tube mount's eye)
// are contours wound the other way.
//
// Coordinates: 100 x 140 grid, y down, baseline y = 128, top of figures y = 12.

const R = (v) => Math.round(v * 10) / 10;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const mul = (a, k) => [a[0] * k, a[1] * k];
const len = (a) => Math.hypot(a[0], a[1]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
// left-hand normal in y-down screen space: heading right, it points up
const nrm = (t) => [t[1], -t[0]];
const rad = (d) => (d * Math.PI) / 180;

// ---- skeleton segments -------------------------------------------------
export const line = (a, b) => [a, b];
/** Elliptical arc around (cx, cy); angles in degrees, 0 = east, 90 = south (screen). */
export function arc(cx, cy, rx, ry, a0, a1) {
  const n = Math.max(4, Math.ceil(Math.abs(a1 - a0) / 6));
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = rad(a0 + ((a1 - a0) * i) / n);
    out.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  }
  return out;
}
export function cubic(p0, p1, p2, p3, n = 16) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return out;
}
export function quad(p0, p1, p2, n = 12) {
  return cubic(p0, add(p0, mul(sub(p1, p0), 2 / 3)), add(p2, mul(sub(p1, p2), 2 / 3)), p2, n);
}
/** Join segments end to end (repeated joining points are dropped). */
export function path(...segs) {
  const out = [];
  for (const s of segs) for (const p of s) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05) out.push(p);
  }
  return out;
}
/** A polyline with every corner rounded to radius r (sign-maker's bends). */
export function bent(pts, r) {
  if (pts.length < 3 || !r) return pts.slice();
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    const d1 = norm(sub(a, b)), d2 = norm(sub(c, b));
    const ang = Math.acos(Math.max(-1, Math.min(1, dot(d1, d2))));
    const rr = Math.min(r, len(sub(a, b)) * 0.5 / Math.max(0.2, 1 / Math.tan(ang / 2)), len(sub(c, b)) * 0.5 / Math.max(0.2, 1 / Math.tan(ang / 2)));
    const cut = rr / Math.tan(ang / 2);
    const p1 = add(b, mul(d1, cut)), p2 = add(b, mul(d2, cut));
    out.push(...quad(p1, b, p2, 8));
  }
  out.push(pts[pts.length - 1]);
  return path(out);
}
/** Chamfer every corner by c (circuit traces). */
export function chamfer(pts, c) {
  if (pts.length < 3) return pts.slice();
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], d = pts[i + 1];
    const cc = Math.min(c, len(sub(a, b)) * 0.5, len(sub(d, b)) * 0.5);
    out.push(add(b, mul(norm(sub(a, b)), cc)), add(b, mul(norm(sub(d, b)), cc)));
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// ---- width profiles ----------------------------------------------------
export function widthAt(w, t) {
  if (typeof w === 'number') return w;
  if (typeof w === 'function') return w(t);
  // piecewise linear [[t, w], ...]
  if (t <= w[0][0]) return w[0][1];
  for (let i = 1; i < w.length; i++) {
    if (t <= w[i][0]) {
      const [t0, w0] = w[i - 1], [t1, w1] = w[i];
      return w0 + ((w1 - w0) * (t - t0)) / (t1 - t0 || 1);
    }
  }
  return w[w.length - 1][1];
}

// ---- outlining ---------------------------------------------------------
/**
 * stroke: { pts, w, cap: [start, end] }
 * caps: 'flat' | 'round' | 'square' | 'point' | number (blade cut: degrees off square, +/- picks the slant)
 */
export function outline(s) {
  const pts = path(s.pts);
  const n = pts.length;
  const cum = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + len(sub(pts[i], pts[i - 1])));
  const L = cum[n - 1] || 1;
  const segT = [];
  for (let i = 0; i < n - 1; i++) segT.push(norm(sub(pts[i + 1], pts[i])));
  const left = [], right = [];
  for (let i = 0; i < n; i++) {
    const h = widthAt(s.w, cum[i] / L) / 2;
    if (i === 0 || i === n - 1) {
      const t = segT[i === 0 ? 0 : n - 2];
      const nn = nrm(t);
      left.push([add(pts[i], mul(nn, h))]);
      right.push([sub(pts[i], mul(nn, h))]);
      continue;
    }
    const t1 = segT[i - 1], t2 = segT[i];
    const n1 = nrm(t1), n2 = nrm(t2);
    const s12 = add(n1, n2);
    const l2 = dot(s12, s12);
    if (l2 < 1e-6) { left.push([add(pts[i], mul(n1, h))]); right.push([sub(pts[i], mul(n1, h))]); continue; }
    const m = mul(s12, 2 / l2); // miter vector, |m| = 1/cos(half-angle)
    const turn = sub(t2, t1);
    const leftOuter = dot(m, turn) < 0;
    const limit = 2.2;
    if (len(m) <= limit) {
      left.push([add(pts[i], mul(m, h))]);
      right.push([sub(pts[i], mul(m, h))]);
    } else {
      const bev = (sign) => [add(pts[i], mul(n1, sign * h)), add(pts[i], mul(n2, sign * h))];
      const inner = (sign) => [add(pts[i], mul(norm(m), sign * h * limit))];
      left.push(leftOuter ? bev(1) : inner(1));
      right.push(leftOuter ? inner(-1) : bev(-1));
    }
  }
  const capPts = (end) => {
    const i = end ? n - 1 : 0;
    const t = segT[end ? n - 2 : 0];
    const dir = end ? t : mul(t, -1); // pointing out of the stroke
    const nn = nrm(t);
    const h = widthAt(s.w, end ? 1 : 0) / 2;
    const cap = (s.cap || ['flat', 'flat'])[end ? 1 : 0];
    const P = pts[i];
    if (cap === 'round') {
      const out = [];
      // from left side round the end to right side (end), or right to left (start)
      for (let k = 1; k < 10; k++) {
        const a = (Math.PI * k) / 10;
        const v = end
          ? add(mul(nn, Math.cos(a) * h), mul(dir, Math.sin(a) * h))
          : add(mul(nn, -Math.cos(a) * h), mul(dir, Math.sin(a) * h));
        out.push(add(P, v));
      }
      return { out, shiftL: [0, 0], shiftR: [0, 0] };
    }
    if (cap === 'square') return { out: [], shiftL: mul(dir, h), shiftR: mul(dir, h) };
    if (cap === 'point') return { out: [add(P, mul(dir, h * 1.4))], shiftL: [0, 0], shiftR: [0, 0] };
    if (cap && typeof cap === 'object' && 'abs' in cap) {
      const u = [Math.cos(rad(cap.abs)), Math.sin(rad(cap.abs))];
      const un = dot(u, nn);
      if (Math.abs(un) > 0.15) {
        const k = (h * dot(u, t)) / un;
        return { out: [], shiftL: mul(t, k), shiftR: mul(t, -k) };
      }
      return { out: [], shiftL: [0, 0], shiftR: [0, 0] };
    }
    if (typeof cap === 'number') {
      const k = Math.tan(rad(cap)) * h;
      return { out: [], shiftL: mul(dir, k), shiftR: mul(dir, -k) };
    }
    return { out: [], shiftL: [0, 0], shiftR: [0, 0] };
  };
  const c0 = capPts(false), c1 = capPts(true);
  const L0 = left.map((a) => a.slice()), R0 = right.map((a) => a.slice());
  L0[0][0] = add(L0[0][0], c0.shiftL); R0[0][0] = add(R0[0][0], c0.shiftR);
  L0[n - 1][0] = add(L0[n - 1][0], c1.shiftL); R0[n - 1][0] = add(R0[n - 1][0], c1.shiftR);
  const contour = [];
  for (const a of L0) contour.push(...a);
  contour.push(...c1.out);
  for (let i = n - 1; i >= 0; i--) contour.push(...R0[i].slice().reverse());
  contour.push(...c0.out);
  return contour;
}

export function circle(cx, cy, r, reverse = false) {
  const out = [];
  const n = Math.max(16, Math.ceil(r * 2.2));
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * (reverse ? n - i : i)) / n;
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}
/** Polygon given clockwise on screen (the same way strokes wind); reverse for a hole. */
export const poly = (pts, reverse = false) => (reverse ? pts.slice().reverse() : pts.slice());

export function toD(contours) {
  return contours
    .map((c) => 'M' + c.map((p) => `${R(p[0])} ${R(p[1])}`).join('L') + 'Z')
    .join('');
}

/** Signed area (positive = clockwise on screen); used to check winding. */
export function area(c) {
  let a = 0;
  for (let i = 0; i < c.length; i++) {
    const p = c[i], q = c[(i + 1) % c.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

// ---- transforms (for ligatures: squeeze a skeleton, keep the pen) -------
export const xf = (pts, sx, sy, dx, dy) => pts.map((p) => [p[0] * sx + dx, p[1] * sy + dy]);
export function xfGlyph(strokes, sx, sy, dx, dy) {
  return strokes.map((s) => (s.raw ? { ...s, raw: s.raw.map((c) => xf(c, sx, sy, dx, dy)) } : { ...s, pts: xf(s.pts, sx, sy, dx, dy) }));
}
const ensureCW = (c) => (area(c) < 0 ? c.slice().reverse() : c);

/** Ming-style triangular serif (uroko) at the end of a horizontal stroke. */
function uroko(s) {
  const pts = path(s.pts);
  const P = pts[pts.length - 1];
  const t = norm(sub(P, pts[pts.length - 2]));
  const n = nrm(t);
  const h = widthAt(s.w, 1) / 2;
  const k = (s.ur === true ? 1 : s.ur) * 0.62;
  const at = (a, b) => add(P, add(mul(t, a * k), mul(n, b)));
  return ensureCW([at(-15, h), at(-6, h + 8 * k), at(2, h + 3 * k), at(3, -h * 0.2), at(-2, -h), at(-15, -h)]);
}

/** Cut a stroke's skeleton where it crosses the blade line, leaving a gap. */
export function sliceStroke(s, sl) {
  if (s.raw || s.noSlice) return [s];
  const pts = path(s.pts);
  const u = [Math.cos(rad(sl.angle)), Math.sin(rad(sl.angle))];
  const Q = [sl.x ?? 50, sl.y];
  const d = (p) => u[0] * (p[1] - Q[1]) - u[1] * (p[0] - Q[0]);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + len(sub(pts[i], pts[i - 1])));
  const L = cum[cum.length - 1];
  const cuts = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = d(pts[i]), b = d(pts[i + 1]);
    if ((a < 0) !== (b < 0) && a !== b) {
      const f = a / (a - b);
      const t = norm(sub(pts[i + 1], pts[i]));
      const sinp = Math.abs(t[0] * u[1] - t[1] * u[0]);
      if (sinp < 0.3) continue;
      const sAt = cum[i] + f * (cum[i + 1] - cum[i]);
      const hg = sl.gap / 2 / sinp;
      if (sAt - hg < 6 || sAt + hg > L - 6) continue; // too near an end: leave it whole
      cuts.push([sAt - hg, sAt + hg]);
    }
  }
  if (!cuts.length) return [s];
  const pointAt = (sv) => {
    for (let i = 1; i < pts.length; i++) if (cum[i] >= sv) {
      const f = (sv - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
      return [pts[i - 1][0] + f * (pts[i][0] - pts[i - 1][0]), pts[i - 1][1] + f * (pts[i][1] - pts[i - 1][1])];
    }
    return pts[pts.length - 1];
  };
  const piece = (s0, s1) => {
    const out = [pointAt(s0)];
    for (let i = 0; i < pts.length; i++) if (cum[i] > s0 && cum[i] < s1) out.push(pts[i]);
    out.push(pointAt(s1));
    return out;
  };
  const caps = s.cap || ['flat', 'flat'];
  const out = [];
  let s0 = 0, c0 = caps[0];
  for (const [a, b] of cuts) {
    const ss = s0;
    out.push({ ...s, ur: false, pts: piece(ss, a), w: (tt) => widthAt(s.w, (ss + tt * (a - ss)) / L), cap: [c0, { abs: sl.angle }] });
    s0 = b; c0 = { abs: sl.angle };
  }
  const ss = s0;
  out.push({ ...s, pts: piece(ss, L), w: (tt) => widthAt(s.w, (ss + tt * (L - ss)) / L), cap: [c0, caps[1]] });
  return out;
}

/**
 * Contours for a glyph. opts.frame stretches the skeleton before it is
 * stroked (the pen keeps its size), opts.slice cuts it with the blade.
 * A part with make(f) is rebuilt at its transformed position (pads stay round).
 */
export function glyphContours(strokes, opts = {}) {
  const fr = opts.frame;
  const f = fr ? (p) => [p[0] * fr.sx + fr.dx, p[1] * fr.sy + fr.dy] : (p) => p;
  const out = [];
  for (const g of strokes) {
    if (opts.layer && (g.layer || 'main') !== opts.layer) continue;
    if (g.make) { out.push(...g.make(f)); continue; }
    if (g.raw) { out.push(...g.raw.map((c) => c.map(f))); continue; }
    const s0 = { ...g, pts: path(g.pts).map(f) };
    const parts = opts.slice && (g.layer || 'main') === 'main' ? sliceStroke(s0, opts.slice) : [s0];
    for (const s of parts) out.push(outline(s));
    if (s0.ur) out.push(uroko(s0));
  }
  return out;
}

/** The standard wide frame, after Zen Dots: figures wider than tall, sitting on y = 128. */
export const WIDE = { sx: 1.3, sy: 0.8, dx: -2, dy: 25.6, adv: 126 };
