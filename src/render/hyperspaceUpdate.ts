/**
 * Hyperspace each frame (src/render/hyperspace.ts): update reads the scene's state (HyperspaceScene) and sets everything
 * drawn: the void, the ribbons and their branches, the poles, their skirts and rises, the gates, the starfield and the
 * vortex; shape lays the strip's curve, bow and twist along the road for the shaders. Hyperspace keeps the state; these
 * functions take it as their first parameter.
 */
import * as THREE from 'three';
import type { Stretch } from '../sim/sim';
import { TWIST_FROM, TWIST_SAMPLES, TWIST_STEP } from './bend';
import { live, livePrime, primeColor } from './colors';
import { MAX_SING, SKIRT_BEHIND, SKIRT_HEIGHT } from './skirtShape';
import { glitchCell } from './glitch';
import { ribbonCool, T0, METRES_PER_T, THIN_IN, THIN_OUT, ROWS, DT, AHEAD_MAX, JOIN_SHOW, SIDE_DROP, SWEEP_TIGHT, BRANCH_GONE_MOST, FLOOR_MARGIN, JOIN_FADE, JOIN_SLIDE, JOIN_FAR, JOIN_GAP, ALONG, MAX_MARKS, ROLL_AHEAD, ROLL_MIN, POLE_FADE_IN, POLE_R, EDGE_STUD_SPACING, EDGE_STUD_LEN, EDGE_WRAP, POLE_SINK, POLE_SCALE, poleSaturate, poleTopStep, POLE_SEAR, PoleRise, planRises, riseAt, voidAt } from './hyperspaceParts';
import { FULL_SHAPE, NO_SHAPE, bowAlong, besideRoad, edgesAt } from './hyperspaceRibbon';
import type { Hyperspace, HyperspaceScene } from './hyperspace';

export function update(v: Hyperspace, p: HyperspaceScene): void {
  const { dist } = p;
  v.distNow = dist;
  v.time += p.dt;
  // The stretch to draw: the first not yet wholly behind (a wipeout's, until the city is back).
  let cur: Stretch | null = null;
  for (const x of p.hyperspace) {
    const keep = x.wipe ? x === v.current && v.wipeLeft() > 0 : x.to + THIN_OUT > dist - 60;
    if (keep) {
      cur = x;
      break;
    }
  }
  if (cur && cur.wipe) {
    const key = `${cur.from}:${cur.to}`;
    if (key !== v.wipeKey) {
      v.wipeKey = key;
      v.wipeAt = v.time;
    }
    // (held while a moved corridor is still settling under the road: the city comes back once the floor has stopped
    // sliding; Ed, 2026-12-11)
    if (p.holdWipe) v.wipeAt = v.time;
  }
  if (cur !== v.current) {
    if (!cur || !v.current || cur.from !== v.current.from) {
      v.texStart = NaN;
      v.zeros = [];
      v.grams = [];
      v.markedTo = -Infinity;
    }
    v.current = cur;
  }
  const wipe = cur?.wipe ? v.wipeLeft() : 1;
  v.fade = cur ? wipe : 0;
  // (An open stretch ends at Infinity, which a shader must never see.)
  // (A wipeout's stretch is drawn as if open: all of it fades back to the city together, by `fade`.)
  if (cur) v.zone.set(cur.from - dist, cur.wipe ? 1e7 : Math.min(1e7, cur.to - dist), THIN_IN, THIN_OUT);
  const only = cur ? [cur] : [];
  v.here = voidAt(only, dist, wipe);
  v.leadOn(p, cur);
  v.drawVortex(p);
  const ahead = voidAt(only, dist + AHEAD_MAX, wipe);
  v.group.visible = !!cur && v.fade > 0 && (v.here > 0 || ahead > 0 || cur.from - dist < AHEAD_MAX + THIN_IN);
  if (!cur) return;
  // ζ is worked out from the strip's start as soon as the stretch is known (720 m ahead: well before it shows).
  v.fillRows(cur, dist);
  if (!v.group.visible) {
    v.twisting = false;
    return;
  }

  const u = v.mat.uniforms;
  const tNow = v.tAt(dist);
  const kNow = (tNow - T0) / DT;
  u.uRowNow.value = (((kNow - v.rowBase) % ROWS) + ROWS) % ROWS;
  // the edges: studs and curtains (look.ribbonEdge), their pattern fixed to the road; a stud drawn a frame's travel
  // longer, so at speed it streams past as a dash rather than strobing
  // (the puzzle field: none of the edges' own light, neither studs, curtains nor rail glow; the surface carried on past
  // them stays. Ed, 2026-12-09: "Ribbon edge: keep the continuation, remove the rest")
  // (its edges' alpha kept as with the studs, uFlat taking the studs' light away: with the rails' alpha instead the dark
  // margin left a dark line down each side; Ed, 2026-12-09)
  const edgeK = Math.max(0, Math.min(1, p.ribbonEdge ?? 1));
  u.uFlat.value = p.flat ? 1 : 0;
  u.uEdgeK.value = edgeK;
  u.uEdgeAlong.value = ((dist % EDGE_WRAP) + EDGE_WRAP) % EDGE_WRAP;
  u.uStudLen.value = Math.min(EDGE_STUD_SPACING * 0.5, EDGE_STUD_LEN + (Math.max(0, p.speed) / 60) * 0.8);
  // the ribbons: the road you are on, and the branches of a fork
  for (const r of [v.main, ...v.branches, ...v.joins]) r.field_ = p.field ?? null;
  u.uFieldMirror.value = p.floor && p.field ? 1 : 0;
  v.sides = [];
  const floor = p.floor ? p.field ?? null : null;
  let anyMain = false;
  for (let i = 0; i < ALONG; i++) {
    const a = v.aheads[i];
    const d = dist + a;
    const alpha = voidAt(only, d, wipe);
    anyMain ||= alpha > 0;
    // (one floor across the corridor, whatever your road's lanes: Ed, 2026-12-11, "one flat floor and roads are just lane dots")
    const e = floor ? { left: floor[0] + 0.5 - FLOOR_MARGIN, right: floor[1] - 0.5 + FLOOR_MARGIN } : edgesAt(p.road, d);
    const fx = floor && p.floorToX ? p.floorToX : p.laneToX;
    const fb = floor ? p.floorBendAt?.(d) ?? 0 : 0;
    // (its points gathered over your road and three lanes either side, where the poles' skirts are)
    let dense: [number, number] | null = null;
    if (floor) {
      const r = edgesAt(p.road, d);
      dense = [p.laneToX(r.left - 3.5), p.laneToX(r.right + 3.5)];
    }
    v.main.set(i, fx(e.left - 0.5) + fb, fx(e.right + 0.5) + fb, p.lift(d) - 0.02, -a, e.right - e.left + 1, alpha, e.left - 0.5, dense);
  }
  v.main.done(anyMain, edgeK > 0 && !p.flat);
  const splits = p.aux.filter((a) => a.kind === 'split' && a.d < dist + AHEAD_MAX && a.d > dist - 400).slice(0, v.branches.length);
  v.branches.forEach((b, j) => {
    const a = splits[j];
    v.setRibbon(b, dist, edgeK > 0 && !p.flat, (d) => {
      const at = a && d >= a.d ? p.auxAt(a, d) : null;
      if (!a || !at) return null;
      const lanes = a.joined && d >= a.joined.d ? a.joined : a;
      // The branch not taken fades as it curves away (from one road's width aside to three), so it never crosses the view.
      const across = p.laneToX(lanes.right + 0.5) - p.laneToX(lanes.left - 0.5);
      const away = Math.abs(at.shift) / Math.max(1, across);
      const alpha = voidAt(only, d, wipe) * (1 - Math.min(1, Math.max(0, (away - 1) / 2)) ** 2);
      // (a little under your road, SIDE_DROP, so where it peels away from beside it the two surfaces never fight)
      return [p.laneToX(lanes.left - 0.5) + at.shift, p.laneToX(lanes.right + 0.5) + at.shift, at.y - (floor ? 0 : SIDE_DROP), lanes.right - lanes.left + 1, alpha, lanes.left - 0.5];
    }, !!floor);
  });
  // The roads that merge in (Ed, 2026-12-11: "We don't see merging lanes"): each slides in from its side over the last
  // JOIN_SLIDE metres before it meets your road, coming out of the void (faded in over JOIN_FADE) from JOIN_SHOW before.
  // (only those merging into your road: the branch you did not take has its own, in its lanes, which once lay right over
  // yours; Ed, 2026-12-11, "There is a bug in the way lanes are being drawn")
  const joins = p.aux.filter((a) => a.kind === 'join' && a.d > dist - 20 && a.d - JOIN_SHOW < dist + AHEAD_MAX && besideRoad(p.road, a)).slice(0, v.joins.length);
  // (one coming in on the side the branch not taken left by shows only from where that branch is out of sight, so the
  // two are never there together: Ed, 2026-12-11. Worked out while the branch is still known, and kept by its fork.)
  for (const sp of p.aux) {
    // (looked at afresh while the fork is still ahead: which branch is the one not taken changes as the bikes change lanes)
    if (sp.kind !== 'split' || (v.branchGone.has(sp.d) && p.fork?.d !== sp.d)) continue;
    let gone = sp.d + BRANCH_GONE_MOST;
    for (let d = sp.d; d < sp.d + BRANCH_GONE_MOST; d += 20) {
      const at = p.auxAt(sp, d);
      const lanes = sp.joined && d >= sp.joined.d ? sp.joined : sp;
      const across = p.laneToX(lanes.right + 0.5) - p.laneToX(lanes.left - 0.5);
      if (!at || Math.abs(at.shift) / Math.max(1, across) >= 3) { gone = d; break; }
    }
    v.branchGone.set(sp.d, { side: sp.side, d: gone });
  }
  for (const k of v.branchGone.keys()) if (k < dist - 3000) v.branchGone.delete(k);
  v.joins.forEach((b, j) => {
    const a = joins[j];
    const left = a?.fork ? v.branchGone.get(a.fork.d) : undefined;
    const from = a ? Math.max(a.d - JOIN_SHOW, left && left.side === a.side ? left.d + 20 : -Infinity) : 0;
    v.setRibbon(b, dist, edgeK > 0 && !p.flat, (d) => {
      if (!a || d > a.d || d < from) return null;
      const across = p.laneToX(a.right + 0.5) - p.laneToX(a.left - 0.5);
      // (in from well out to the side over all the way it is shown, never waiting alongside: Ed, 2026-12-11, "They come
      // in from the side off camera and join to add lanes")
      const u = Math.min(1, (a.d - d) / Math.max(JOIN_SLIDE, a.d - from));
      const shift = a.side * (across + JOIN_GAP + JOIN_FAR) * u * u * (3 - 2 * u);
      const alpha = voidAt(only, d, wipe) * Math.min(1, (d - from) / JOIN_FADE);
      return [p.laneToX(a.left - 0.5) + shift, p.laneToX(a.right + 0.5) + shift, p.lift(d) - (floor ? 0 : SIDE_DROP), a.right - a.left + 1, alpha, a.left - 0.5];
    }, !!floor);
  });

  // colours, live from the palette (its drift carries through)
  u.uC0.value.copy(primeColor(2));
  u.uC1.value.copy(primeColor(7));
  u.uC2.value.copy(primeColor(17));
  u.uC3.value.copy(primeColor(31));
  u.uRailL.value.copy(live.edgeLeft.color);
  u.uRailR.value.copy(live.edgeRight.color);
  if (p.flat) {
    u.uRailL.value.setRGB(0, 0, 0);
    u.uRailR.value.setRGB(0, 0, 0);
  }
  u.uNight.value.copy(live.night.color);
  u.uHot.value.copy(primeColor(59)).lerp(v.white, 0.4);
  // the surface's hottest, where |ζ| is least (at each zero): the hot colour, or in the puzzle field hot pink, so the
  // zeros no longer glow white under the white circles (Ed, 2026-12-09: "can we change the palette instead, so that
  // it's hot pink?")
  if (p.flat) u.uHeat.value.copy(v.hotPink);
  else u.uHeat.value.copy(u.uHot.value);
  u.uHazard.value.copy(live.hazard.color);
  // The ribbon cooled: its heat from black to one purple, not up through the palette's blues, purples and pinks
  // (Ed, 2026-12-13: "we should cool the ribbon; at the moment it goes from black to blue purple pink; it should go
  // from black to purple"; then "there should be shades of blue between black and purple!"): black, the blue, the purple;
  // ζ's direction still tints it, in shades between them. The poles' feet follow (heatAt).
  const cool = ribbonCool.amount;
  if (cool > 0) {
    const pur = v.paletteNear(ribbonCool.hue[1], ribbonCool.lum[1], v.coolCol);
    // (the palette's night, nearly black)
    u.uNight.value.lerp(v.coolTmp.copy(live.night.color).multiplyScalar(0.25), cool);
    const blue = v.paletteNear(ribbonCool.hue[0], ribbonCool.lum[0], v.coolBlue);
    u.uC0.value.lerp(blue, cool);
    u.uC1.value.lerp(v.coolTmp.copy(blue).lerp(pur, 0.5), cool);
    u.uC2.value.lerp(pur, cool);
    u.uC3.value.lerp(v.coolTmp.copy(pur).multiplyScalar(1.15), cool);
    u.uHeat.value.lerp(v.coolTmp.copy(pur).multiplyScalar(ribbonCool.peak), cool);
  }

  // the zeros and Gram points ahead
  v.markZeros(tNow);
  const zs = u.uZeros.value as number[];
  let zn = 0;
  for (const z of v.zeros) {
    if (zn >= MAX_MARKS) break;
    zs[zn++] = (z - tNow) * METRES_PER_T;
  }
  // the critical line's look (look.critLine), its clock, where along the road, and its block size
  u.uCritLine.value = p.flat ? -1 : p.critLine ?? 1;
  u.uDots.value = Math.round(Math.max(0, Math.min(3, p.ribbonDots ?? 1)));
  u.uTime.value = v.time;
  u.uDist.value = dist % 4096;
  u.uCell.value = glitchCell(p.drawHeight ?? 800);
  u.uZeroN.value = zn;
  u.uGramN.value = 0;
  v.placeGates(p, only, wipe, tNow);

  // the poles
  let n = 0;
  const su = u.uSing.value as THREE.Vector4[];
  const sc = u.uSingCol.value as THREE.Color[];
  // (a pole past the bikes is no longer drawn from 15 m behind, but its skirt stays in the ribbon, easing down to
  // nothing by SKIRT_BEHIND: the skirt reaches far along the road, and dropping it at once jerked the ribbon and all on
  // it down; Ed, 2026-12-09: "Things jerk downwards after a skirt")
  const near = p.poles.filter((o) => !o.hidden && o.d - dist > -15 && o.d - dist < 900);
  near.sort((x, y) => x.d - y.d);
  // Each fades in over POLE_FADE_IN seconds from when it is first drawn (wherever that is: the rules place them from
  // spawnAhead out to a row's gap further), so none pops in (Ed, 2026-12-07: "poles ... aren't drawn far enough away").
  const seenNow = new Map<number, number>();
  // the pole tops' colours: the hazard colour, then the palette's scale far out, each as bright as the hazard colour
  const hz = live.hazard.color;
  const peak = Math.max(hz.r, hz.g, hz.b, 1e-3);
  v.topCols[0].copy(hz);
  POLE_SCALE.forEach((q, j) => {
    const l = livePrime(q).color;
    const [r, g, b] = poleSaturate([l.r, l.g, l.b]);
    const c = v.topCols[j + 1].setRGB(r, g, b);
    c.multiplyScalar(peak / Math.max(c.r, c.g, c.b, 1e-3));
  });
  for (const [id, at] of v.poleHits) if (v.time - at > POLE_SEAR) v.poleHits.delete(id);
  const top = (ahead: number, id: number | undefined, i: number, threat = false) => {
    const step = poleTopStep(ahead);
    const k = Math.min(POLE_SCALE.length - 1, Math.floor(step));
    if (p.flat) {
      // the puzzle field: white, near and far, as bright as the hazard colour (Ed, 2026-12-09: "poles stay white
      // instead of going red"; they went from white far off to red near); the hazard colour while it would harm the
      // bike in its lane if you don't steer (Ed, 2026-12-10: "Poles should also go from white to hazard colour")
      if (threat) v.topOut.copy(hz);
      else v.topOut.copy(v.white).multiplyScalar(peak);
    } else v.topOut.copy(v.topCols[k]).lerp(v.topCols[k + 1], step - k);
    v.poleTop.setXYZ(i, v.topOut.r, v.topOut.g, v.topOut.b);
    const hit = id === undefined ? undefined : v.poleHits.get(id);
    v.poleHit.setX(i, hit === undefined ? 0 : Math.exp(-(v.time - hit) / (POLE_SEAR * 0.35)));
  };
  // Growing from flat (look.poleRise > 0): the poles first drawn this frame are planned nearest first, none starting
  // with another (planRise); 0 is the fade in of before.
  const rising = p.poleRise > 0;
  if (rising && near.some((o) => o.id !== undefined && !v.poleRises.has(o.id))) {
    // the new poles and those planned but not yet started, planned again together, clear of those under way
    const started: number[] = [];
    const todo: { id: number; ahead: number }[] = [];
    for (const o of near) {
      if (o.id === undefined) continue;
      const r = v.poleRises.get(o.id);
      if (r && r.start <= v.time) {
        if (r.start > v.time - 1) started.push(r.start);
      } else todo.push({ id: o.id, ahead: o.d - dist });
    }
    for (const [id, r] of planRises(todo, v.time, p.speed, started, p.poleRise)) v.poleRises.set(id, r);
  }
  const risesNow = new Map<number, PoleRise>();
  for (const o of near) {
    if (n >= v.poles.instanceMatrix.count) break;
    const first = o.id === undefined ? v.time - POLE_FADE_IN : v.poleSeen.get(o.id) ?? v.time;
    if (o.id !== undefined) seenNow.set(o.id, first);
    const rise = o.id === undefined ? undefined : v.poleRises.get(o.id);
    if (rise && o.id !== undefined) risesNow.set(o.id, rise);
    const grow = rising ? (rise ? riseAt(rise, v.time) : 1) : 1;
    // (rising: the flat spot shows quickly as it starts to stretch; else the fade in of before)
    const fade = rising ? Math.min(1, grow / 0.12) : Math.min(1, (v.time - first) / POLE_FADE_IN);
    const lift = rising ? grow : fade;
    // (standing on top of its own skirt, its foot sunk into it; growing, both scaled from flat together)
    v.m4.makeTranslation(o.x, o.y + (SKIRT_HEIGHT - POLE_SINK) * lift, -(o.d - dist));
    top(o.d - dist, o.id, n, o.threat);
    v.poles.setMatrixAt(n, v.m4);
    v.poleFade.setX(n, fade * fade * (3 - 2 * fade));
    v.poleGrow.setX(n, grow);
    v.heatAt(p, o.x, o.d, v.footCol);
    v.poleFoot.setXYZ(n, v.footCol.r, v.footCol.g, v.footCol.b);
    if (n < MAX_SING) { su[n].set(o.x, o.d - dist, POLE_R, lift); sc[n].copy(v.topOut); }
    if (o.id !== undefined) v.poleLast.set(o.id, { x: o.x, y: o.y, d: o.d, fade: lift });
    n++;
  }
  // A pole the rules take away while still ahead (those beyond hyperspace's end, once it is placed) fades out where it
  // stood instead of vanishing.
  for (const [id, last] of v.poleLast) {
    if (seenNow.has(id)) continue;
    v.poleLast.delete(id);
    // (one passed: its skirt eases away behind the bikes, below)
    if (last.d - dist <= 3) v.skirtsBehind.push({ x: last.x, d: last.d, fade: last.fade });
    if (last.d - dist > 3) v.poleGhosts.push({ ...last, at: v.time });
  }
  v.poleGhosts = v.poleGhosts.filter((g) => g.d - dist > -15 && v.time - g.at < POLE_FADE_IN);
  for (const g of v.poleGhosts) {
    if (n >= v.poles.instanceMatrix.count) break;
    const left = g.fade * (1 - (v.time - g.at) / POLE_FADE_IN);
    v.m4.makeTranslation(g.x, g.y + (SKIRT_HEIGHT - POLE_SINK) * left, -(g.d - dist));
    top(g.d - dist, undefined, n);
    v.poles.setMatrixAt(n, v.m4);
    v.poleFade.setX(n, left * left * (3 - 2 * left));
    v.poleGrow.setX(n, 1);
    v.heatAt(p, g.x, g.d, v.footCol);
    v.poleFoot.setXYZ(n, v.footCol.r, v.footCol.g, v.footCol.b);
    if (n < MAX_SING) { su[n].set(g.x, g.d - dist, POLE_R, left); sc[n].copy(v.topOut); }
    n++;
  }
  // the skirts of the poles just passed, in the slots left (nearest first), easing away (their poles are not drawn)
  let sk = Math.min(n, MAX_SING);
  v.skirtsBehind = v.skirtsBehind.filter((o) => o.d - dist > -SKIRT_BEHIND).sort((x, y) => y.d - x.d);
  for (const o of v.skirtsBehind) {
    if (sk >= MAX_SING) break;
    const k = Math.max(0, Math.min(1, (o.d - dist + SKIRT_BEHIND) / (SKIRT_BEHIND - 15)));
    su[sk].set(o.x, o.d - dist, POLE_R, o.fade * k * k * (3 - 2 * k));
    if (p.flat) sc[sk].copy(v.white).multiplyScalar(peak);
    else sc[sk].copy(v.topCols[0]);
    sk++;
  }
  v.skirtsN = sk;
  v.poleSeen = seenNow;
  v.poleRises = risesNow;
  v.poleFade.needsUpdate = n > 0;
  v.poleGrow.needsUpdate = n > 0;
  v.poleFoot.needsUpdate = n > 0;
  v.poleTop.needsUpdate = n > 0;
  v.poleHit.needsUpdate = n > 0;
  v.poles.count = n;
  v.poles.instanceMatrix.needsUpdate = n > 0;
  u.uSingN.value = Math.max(Math.min(n, MAX_SING), v.skirtsN);
  const pu = v.poleMat.uniforms;
  pu.uTime.value = v.time;
  pu.uSize.value.set(4.2, p.poleHeight);
  pu.uSizeY.value = p.poleHeight;
  pu.uGlow.value = p.poleGlow;
  pu.uPixel.value = p.pixel;

  v.shape(p, cur, wipe);

}

/**
 * The strip's shape (Ed, 2026-12-07: "twist and ripple and barrel-roll, with you staying in your lane and not falling
 * off"; "it should feel like it's twisting and turning freely in space; we lose all sense of up and down; the ribbon
 * still lines up with the bottom of the screen when it gets close"; drawing only, the rules stay in lanes). The strip
 * turns about its centre line all the time, its angle wandering on and on round (never rocking back to level), sweeps
 * in long turns from side to side and up and down through space, is always bowed across into a U or a ^ (bowAlong), now
 * and then curves downwards into a dive, and now
 * and then does a full barrel roll, one turn over 2.2 s of riding. All of it only well inside the strip (none within 150 m of its ends, so never through the
 * transition), eased in over 300 m. A roll is placed 150 m ahead of the bikes only while the road there is clear: no
 * pole in the formation's lanes (or either side) from the bikes to past the roll's end, no jump ramp near it (its run-up
 * and flight), no fork within it, the strip covering it all, and none within 700 m of the last. It eases in over half
 * a second, so it never pops. The table goes to the shaders (bend.ts `twistTable`); the camera rolls with the strip at
 * the bikes (View.twistCamera), so the near strip stays level with the bottom of the screen while the void wheels round.
 */
export function shape(view: Hyperspace, p: HyperspaceScene, cur: Stretch, wipe: number): void {
  const { dist } = p;
  const updown = p.upright ? 0.6 : 1;
  const smooth = (a: number, b: number, v: number) => {
    const k = Math.max(0, Math.min(1, (v - a) / (b - a)));
    return k * k * (3 - 2 * k);
  };
  // Rolls (Ed, 2026-12-07: "barrel rolls need to be drawn further away"; "transitions into barrel rolls aren't
  // smooth"): a roll is placed ROLL_AHEAD (700 m) down the road, eased in, a turn over rollTime seconds of riding
  // (look.stripRoll) and never over less than ROLL_MIN metres, so it is gentle wherever it is seen (Ed, 2026-12-08:
  // "hyperspace twists get too tight": it used to be seen coming as a corkscrew a third of its length, three times as
  // tight, drawn out only from 650 m to 200 m ahead). Only where no ramp or fork is near it and well inside the strip;
  // never within 700 m of the last. A ramp or fork that turns up near one still far off (more than 250 m) eases it away.
  // The puzzle field (Ed, 2026-12-09: "Let's try this with a totally flat ribbon (we can put bow, twist etc back)"; then
  // "We should make these ribbon shape effects much much more gentle than they were before, as there is now a puzzle
  // and it's not just dodging and reaction speed. Let's reintroduce them one by one"): each of the shape's parts
  // scaled by p.gentle (0 none, 1 as in the city's hyperspace); rolls and dives only where it is above 0.
  const g = p.flat ? p.gentle ?? NO_SHAPE : FULL_SHAPE;
  if (!(g.roll > 0)) view.rolls = [];
  if (!(g.dive > 0)) view.dives = [];
  view.rolls = view.rolls.filter((r) => r.d + r.length > dist - 100 && !(r.cancel && r.morph <= 0));
  const scale = p.rollTime / 2.2;
  // (the puzzle field: a roll slower as g.roll is less, a turn over rollTime / g.roll seconds of riding)
  const slow = p.flat ? 1 / Math.max(0.05, g.roll) : 1;
  const full = Math.max(ROLL_MIN, Math.min(520 * scale, p.speed * p.rollTime) * slow);
  for (const r of view.rolls) {
    const ahead = r.d - dist;
    const blocked =
      p.ramps.some((d) => d > r.d - 300 && d < r.d + r.full + 150) || (!!p.fork && p.fork.joinD > r.d - 150 && p.fork.d < r.d + r.full + 400);
    if (blocked && ahead > 250 && !p.flat) r.cancel = true;
    r.morph = r.cancel ? Math.max(0, r.morph - p.dt / 0.5) : Math.min(1, r.morph + p.dt / 0.5);
    r.length = r.full;
  }
  if (!cur.wipe) {
    const last = view.rolls[view.rolls.length - 1];
    const d0 = dist + ROLL_AHEAD;
    const clear =
      (!last || d0 > last.d + last.full + 700) &&
      d0 - 300 >= cur.from && d0 + full + 300 <= cur.to &&
      (p.flat || !p.ramps.some((d) => d > d0 - 300 && d < d0 + full + 150)) &&
      // (clear of the stretch where the twist holds still round a fork, which begins 350 m before it)
      !(p.fork && p.fork.joinD > d0 - 150 && p.fork.d < d0 + full + 400);
    if (clear && g.roll > 0) view.rolls.push({ d: d0, full, length: full, dir: Math.sin(d0 * 0.013) > 0 ? 1 : -1, morph: 0 });
  }
  // dives: now and then the strip curves downwards and plunges, 50 to 90 m over 350 to 550 m, and goes on lower down.
  // Placed 400 m ahead (eased in over 0.8 s), well inside hyperspace, clear of forks and ramps, at least 1,100 m apart.
  view.dives = view.dives.filter((v) => v.d + v.length > dist + TWIST_FROM - 50);
  for (const v of view.dives) v.morph = Math.min(1, v.morph + p.dt / 0.8);
  if (!cur.wipe) {
    const last = view.dives[view.dives.length - 1];
    const d0 = dist + 400;
    const h = Math.abs(Math.sin(d0 * 0.0071));
    const length = 350 + 200 * h;
    const clear =
      (!last || d0 > last.d + last.length + 1100) &&
      d0 - 300 >= cur.from && d0 + length + 300 <= cur.to &&
      // (the puzzle field: anywhere, its jumps every few seconds leaving no room otherwise; gentle there)
      (p.flat || !p.ramps.some((d) => d > d0 - 300 && d < d0 + length + 150)) &&
      !(p.fork && p.fork.joinD > d0 - 150 && p.fork.d < d0 + length + 200);
    // (the puzzle field: rises as well as dives, about half each, the road curving up ahead like a hillside, so more of
    // it shows; Ed, 2026-12-09: "I'd like to see ... rises, and dives where the camera tilts")
    const rise = p.flat && Math.sin(d0 * 0.0137 + 0.6) > 0;
    if (clear && g.dive > 0) view.dives.push({ d: d0, length, depth: (50 + 40 * h) * g.dive * (rise ? -1 : 1), morph: 0 });
  }
  // Forks (Ed, 2026-12-07: "when the ribbon splits, the two sides sometimes collide, or at least don't separate
  // cleanly"): from 250 m before a fork to 450 m past it the twist holds still and the bow eases away, so both branches
  // are turned as one rigid piece while they part. The held stretch is remembered (and its length carried on once it
  // is behind), so the twist beyond it never jumps; one seen late eases in.
  if (p.fork && !view.holds.some((z) => z.fork === p.fork!.d)) view.holds.push({ fork: p.fork.d, a: p.fork.d - 250, b: p.fork.d + 450, morph: 0 });
  for (const z of view.holds) z.morph = Math.min(1, z.morph + p.dt / 1.0);
  const RAMP = 100;
  const F = (u: number) => { const k = Math.max(0, Math.min(1, u)); return k * k * k - (k * k * k * k) / 2; };
  const heldBy = (z: { a: number; b: number }, d: number) =>
    RAMP * F((d - z.a + RAMP) / RAMP) + Math.max(0, Math.min(d, z.b) - z.a) + (d > z.b ? Math.min(d - z.b, RAMP) - RAMP * F((d - z.b) / RAMP) : 0);
  const holdFull = (z: { a: number; b: number }) => RAMP + (z.b - z.a);
  view.holds = view.holds.filter((z) => {
    if (z.b + RAMP >= dist + TWIST_FROM - 10) return true;
    view.heldBehind += z.morph * holdFull(z);
    return false;
  });
  const held = (d: number) => view.heldBehind + view.holds.reduce((sum, z) => sum + z.morph * heldBy(z, d), 0);
  const holding = (d: number) => Math.min(1, view.holds.reduce((w, z) => w + z.morph * smooth(z.a - RAMP, z.a, d) * (1 - smooth(z.b, z.b + RAMP, d)), 0));

  let any = false;
  // On and on round: a sixth of a turn every kilometre or so, wandering faster and slower, and the rolls on top.
  // (look.stripTwist scales how fast it turns along the road: 1 as first built, 0.5 half as fast)
  const turned = (s0: number) => {
    const u = s0 * p.twistRate;
    return u * 0.0021 + 1.1 * Math.sin(u / 640) + 0.35 * Math.sin(u / 190 + 2);
  };
  const twistS = (d: number) => d - cur.from - held(d);
  // Out of hyperspace it eases to the whole turn nearest where it is as it starts to leave, so it never unwinds.
  const level = cur.to === Infinity ? 0 : Math.PI * 2 * Math.round((turned(twistS(cur.to - 450)) * g.twist) / (Math.PI * 2));
  const envAt = (d: number) => {
    const envIn = smooth(cur.from + 150, cur.from + 450, d);
    const envOut = cur.to === Infinity ? 1 : 1 - smooth(cur.to - 450, cur.to - 150, d);
    return { envIn, envOut, env: wipe * envIn * envOut };
  };
  const angleAt = (d: number) => {
    const { envIn, envOut } = envAt(d);
    let roll = 0;
    for (const r of view.rolls) roll += r.dir * r.morph * Math.PI * 2 * smooth(r.d, r.d + r.length, d);
    const inside = envIn * (turned(twistS(d)) * g.twist + roll);
    return wipe * (inside + (level - inside) * (1 - envOut));
  };
  // A dive drops away beneath the bikes whichever way up the strip is: down in the strip's own frame where it falls,
  // added up along the dive, so once it is behind it is the same drop everywhere (the camera-relative table cancels
  // it, and forgetting it changes nothing). (It used to be turned by the strip's angle at every point ahead, so after
  // a dive the road ahead swung round in loops through a roll, and jumped when the dive was forgotten.)
  const SUB = 16;
  const diveAt = (d: number): [number, number] => {
    let fx = 0;
    let fy = 0;
    for (const v of view.dives) {
      const end = v.d + v.length;
      for (let k = 0; k < SUB; k++) {
        const x0 = v.d + (v.length * k) / SUB;
        if (x0 >= d) break;
        const x1 = Math.min(v.d + (v.length * (k + 1)) / SUB, d);
        const drop = v.depth * v.morph * (smooth(v.d, end, x1) - smooth(v.d, end, x0));
        const mid = (x0 + x1) / 2;
        const e = envAt(mid).env * updown;
        const A = angleAt(mid);
        fx += drop * e * Math.sin(A);
        fy -= drop * e * Math.cos(A);
      }
    }
    return [fx, fy];
  };
  for (let i = 0; i < TWIST_SAMPLES; i++) {
    const d = dist + TWIST_FROM + TWIST_STEP * i;
    const { env } = envAt(d);
    const s0 = d - cur.from;
    view.bowTable[i] = env * bowAlong(s0) * (1 - holding(d)) * g.bow;
    const angle = angleAt(d);
    // Long turns through space, side to side and up and down, and a gentle ripple on them; and the dives.
    const [fx, fy] = diveAt(d);
    // (and, with arches, the swing that parts a split's two halves equally: bendAt)
    // (on one floor, with arches, the side-to-side turns come twice as often: at their old length, a swing over three
    // kilometres, the camera following, they could not be seen at all; Ed, 2026-12-12, "Sweeps don't seem to do anything")
    const sw = s0 * (p.floor ? SWEEP_TIGHT : 1);
    const rx = env * g.sweep * (24 * Math.sin(sw / 520 + 1) + 7 * Math.sin(sw / 170) + 0.7 * Math.sin(sw / 95 + 1.3)) + fx + wipe * (p.bendAt?.(d) ?? 0);
    const ry = env * updown * g.sweep * (14 * Math.sin(s0 / 430) + 4 * Math.sin(s0 / 120 + 0.5) + 1.2 * Math.sin(s0 / 48)) + fy;
    any ||= Math.abs(view.bowTable[i]) > 1e-6 || Math.abs(angle) > 1e-4 || Math.abs(rx) > 1e-3 || Math.abs(ry) > 1e-3;
    view.shapeTable[i].set(angle, p.lift(d), rx, ry);
  }
  // The centre line across: the road's middle at each entry, smoothed (a fork or a merge moves it over a few entries).
  const raw = Array.from({ length: TWIST_SAMPLES }, (_, i) => {
    // (on one floor, the floor's middle: a split or a merge of your road does not move its shape)
    if (p.floor && p.field && p.floorToX) return p.floorToX((p.field[0] + p.field[1]) / 2);
    const e = edgesAt(p.road, dist + TWIST_FROM + TWIST_STEP * i);
    return p.laneToX((e.left + e.right) / 2);
  });
  for (let i = 0; i < TWIST_SAMPLES; i++) {
    let sum = 0;
    let n = 0;
    for (let j = Math.max(0, i - 2); j <= Math.min(TWIST_SAMPLES - 1, i + 2); j++, n++) sum += raw[j];
    view.axisTable[i] = sum / n;
  }
  view.twisting = any;
}
