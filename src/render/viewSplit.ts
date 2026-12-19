/**
 * The riders of light coming apart and back together in hyperspace: the reform split as the riders cross lanes
 * (reformSplit), riders lost at a split coming apart (disintegrate, lossSplit), and the box on screen the split is
 * drawn over (screenBox). The View keeps the state; these functions take it as their first parameter.
 */
import * as THREE from 'three';
import { headingFor, type SimState } from '../sim/sim';
import { livePrime } from './colors';
import { ARCH_POLY_SECONDS } from './rings';
import { look } from './look';
import { CA, LOSS, LOSS_TINTS, type Slot, type Rider } from './viewParts';
import type { View } from './view';

/**
 * Your riders reforming in hyperspace (Ed, 2026-12-12): when the number changes (a swipe, a jump or arch, a hit) while
 * they are figures of light, their image splits into red, green and blue for a moment (CA, CA_GLSL), in their box on
 * the screen only. Drawing only.
 */
export function reformSplit(v: View, state: SimState, dt: number): void {
  if (state.score !== v.caScore) {
    if (v.era === 'figure' && v.caScore >= 0) {
      v.caAge = 0;
      v.caK = 1;
    }
    v.caScore = state.score;
  } else v.caAge += dt;
  // (and a lighter one on each lane crossed, unless a reform's own is still plain: Ed, 2026-12-13)
  if (v.hopped && look.hopSplit > 0 && (v.caK <= look.hopSplit || v.caAge > CA.settle * 0.5)) {
    v.caAge = 0;
    v.caK = look.hopSplit;
  }
  v.hopped = false;
  const t = v.caAge / CA.settle;
  const outputs = [v.lens.uniforms, v.output.uniforms] as { uCA: { value: number }; uCARect: { value: THREE.Vector4 } }[];
  if (t >= 1 || look.ca <= 0 || v.era !== 'figure' || !v.slots.length) {
    for (const u of outputs) u.uCA.value = 0;
    return;
  }
  // The riders' box on the screen, from each rider's own bounds.
  let widths = 0;
  let riders = 0;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const box = v.caBox;
  const c = v.caCorner;
  for (const slot of v.slots) {
    for (const r of slot.pack) {
      if (!r.bike.group.visible) continue;
      box.setFromObject(r.bike.group);
      if (box.isEmpty()) continue;
      // As tall and wide as the rider will stand once gathered (it gathers out of light from the feet up).
      const g = r.bike.group;
      const k = g.getWorldScale(c).y / Math.max(1e-6, g.scale.y);
      const tall = r.bike.height * k;
      const half = Math.max((box.max.x - box.min.x) / 2, tall * 0.2);
      const mid = (box.min.x + box.max.x) / 2;
      box.max.y = Math.max(box.max.y, box.min.y + tall);
      box.min.x = Math.min(box.min.x, mid - half);
      box.max.x = Math.max(box.max.x, mid + half);
      let rx0 = Infinity, rx1 = -Infinity;
      for (let k = 0; k < 8; k++) {
        c.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).project(v.camera);
        if (c.z > 1) continue;
        x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x); y0 = Math.min(y0, c.y); y1 = Math.max(y1, c.y);
        rx0 = Math.min(rx0, c.x); rx1 = Math.max(rx1, c.x);
      }
      // its width on the screen (a share of the frame's), for the split's size
      if (rx1 > rx0) {
        widths += (rx1 - rx0) / 2;
        riders++;
      }
    }
  }
  if (!(x1 > x0)) {
    for (const u of outputs) u.uCA.value = 0;
    return;
  }
  const ease = (1 - t) * (1 - t);
  const beat = Math.floor(v.caAge * 30) % 3 === 1 ? 1 - CA.flicker : 1;
  // About a rider's width (the riders' average on the screen) at the start (Ed, 2026-12-12: "make it clearly visible - the
  // aberration should be around the width of a rider").
  const amount = look.ca * v.caK * CA.start * (riders ? widths / riders : 0.03) * ease * beat;
  for (const u of outputs) {
    u.uCA.value = amount;
    u.uCARect.value.set(x0 * 0.5 + 0.5, y0 * 0.5 + 0.5, x1 * 0.5 + 0.5, y1 * 0.5 + 0.5);
  }
}

/**
 * A rider of light cut away at a split comes apart (LOSS; Ed, 2026-12-14): over LOSS.time seconds the figure thins
 * away (its gathering run backwards) while motes of red, green and blue light and of its own colour tear off it, carried
 * on up the lost branch as they fade; its split on the screen rises meanwhile (lossSplit). True once it is gone.
 */
export function disintegrate(view: View, g: { slot: Slot; d: number; v: number; cut?: number; motes?: number }, away: number, y: number, dt: number): boolean {
  const t = (g.cut = (g.cut ?? 0) + dt);
  const k = Math.min(1, t / Math.max(0.05, LOSS.time));
  const slot = g.slot;
  slot.under.visible = k < 0.5;
  for (const r of slot.pack) r.bike.setAssembly(Math.max(0, 1 - k * k));
  // the motes: a burst as it is cut, then more torn off it as it goes (every 0.08 s)
  const due = Math.floor(t / 0.08) + 1;
  const col = livePrime(slot.number).color;
  while ((g.motes ?? 0) < due && k < 1) {
    const first = !g.motes;
    g.motes = (g.motes ?? 0) + 1;
    for (const r of slot.pack) {
      const x = slot.x + away + r.ox;
      const h = (r.bike.height || 1.8) * (0.3 + 0.6 * Math.random());
      const at = g.d - r.oz;
      for (const tint of LOSS_TINTS) view.bursts.debris(x, y + h, at, tint, first ? 14 : 4, g.v * 1.02, 0.05, true);
      view.bursts.debris(x, y + h, at, col, first ? 16 : 4, g.v * 1.02, 0.06, true);
    }
  }
  return k >= 1;
}

/**
 * The split over your riders about to be lost at a split, and torn apart as they are (LOSS; lens.ts CA_GLSL, its
 * second box). Warning: from where the count-in's first polygon stands before the split's arch, each rider that would
 * be lost if the split came now, read as the rules read it (headingFor: the lanes the bikes are steering for and the
 * larger number), so a rider crossing to the safe side, or the formation changing which side wins, settles at once.
 */
export function lossSplit(v: View, state: SimState): void {
  const outputs = [v.lens.uniforms, v.output.uniforms] as { uCA2: { value: number }; uCA2Rect: { value: THREE.Vector4 } }[];
  let amount = 0;
  const riders: Rider[] = [];
  if (LOSS.on > 0 && v.era === 'figure') {
    const f = state.fork;
    if (f && f.free && state.alive) {
      const divide = f.d;
      const from = divide - v.t.archBefore - Math.max(1, state.speed) * ARCH_POLY_SECONDS;
      const w = Math.max(0, Math.min(1, (state.dist - from) / Math.max(1, divide - from)));
      if (w > 0) {
        const heading = headingFor(state);
        state.factors.forEach((fa, i) => {
          const lane = state.lead + state.facing * i;
          const right = lane > f.boundary;
          if ((heading === 'right') === right) return;
          const slot = v.slots.find((sl) => sl.number === fa.p);
          if (slot) for (const r of slot.pack) if (r.leave < 0) riders.push(r);
        });
        if (riders.length) amount = LOSS.warn * w * w * (0.85 + 0.15 * Math.sin(state.dist * 0.9));
      }
    }
    for (const g of v.departing) {
      if (g.cut === undefined) continue;
      const k = Math.min(1, g.cut / Math.max(0.05, LOSS.time));
      amount = Math.max(amount, LOSS.warn + (LOSS.peak - LOSS.warn) * Math.sqrt(k)) * (Math.floor(g.cut * 30) % 3 === 1 ? 0.75 : 1);
      for (const r of g.slot.pack) riders.push(r);
    }
  }
  const width = amount > 0 ? v.screenBox(riders, v.lossBox) : 0;
  for (const u of outputs) {
    u.uCA2.value = width > 0 ? amount * CA.start * width : 0;
    if (width > 0) u.uCA2Rect.value.copy(v.lossBox);
  }
}

/** The riders' box on the screen (0 to 1 each way) into `out`, as reformSplit finds it; their average width on the screen, 0 if none shows. */
export function screenBox(v: View, riders: readonly Rider[], out: THREE.Vector4): number {
  let widths = 0;
  let n = 0;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const box = v.caBox;
  const c = v.caCorner;
  for (const r of riders) {
    const g = r.bike.group;
    if (!g.visible) continue;
    g.updateWorldMatrix(true, false);
    box.setFromObject(g);
    if (box.isEmpty()) continue;
    // (as tall as the rider stands whole, so the box does not shrink with it as it comes apart)
    const k = g.getWorldScale(c).y / Math.max(1e-6, g.scale.y);
    const tall = r.bike.height * k;
    const half = Math.max((box.max.x - box.min.x) / 2, tall * 0.2);
    const mid = (box.min.x + box.max.x) / 2;
    box.max.y = Math.max(box.max.y, box.min.y + tall);
    box.min.x = Math.min(box.min.x, mid - half);
    box.max.x = Math.max(box.max.x, mid + half);
    let rx0 = Infinity, rx1 = -Infinity;
    for (let j = 0; j < 8; j++) {
      c.set(j & 1 ? box.max.x : box.min.x, j & 2 ? box.max.y : box.min.y, j & 4 ? box.max.z : box.min.z).project(v.camera);
      if (c.z > 1) continue;
      x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x); y0 = Math.min(y0, c.y); y1 = Math.max(y1, c.y);
      rx0 = Math.min(rx0, c.x); rx1 = Math.max(rx1, c.x);
    }
    if (rx1 > rx0) {
      widths += (rx1 - rx0) / 2;
      n++;
    }
  }
  if (!(x1 > x0) || !n) return 0;
  out.set(x0 * 0.5 + 0.5, y0 * 0.5 + 0.5, x1 * 0.5 + 0.5, y1 * 0.5 + 0.5);
  return widths / n;
}
