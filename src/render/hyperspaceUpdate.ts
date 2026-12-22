/**
 * Hyperspace each frame (src/render/hyperspace.ts): update reads the scene's state (HyperspaceScene) and sets everything
 * drawn: the void, the floor, where the side roads are, and the vortex; shape lays the strip's curve, bow and twist along
 * the road for the shaders. Hyperspace keeps the state; these functions take it as their first parameter.
 */
import type { Stretch } from '../sim/sim';
import { TWIST_FROM, TWIST_SAMPLES, TWIST_STEP } from './bend';
import { live, primeColor } from './colors';
import { ribbonCool, T0, THIN_IN, THIN_OUT, ROWS, DT, AHEAD_MAX, JOIN_SHOW, SWEEP_TIGHT, BRANCH_GONE_MOST, FLOOR_MARGIN, JOIN_FADE, JOIN_SLIDE, JOIN_FAR, JOIN_GAP, ALONG, ROLL_AHEAD, ROLL_MIN, voidAt } from './hyperspaceParts';
import { LEVELS } from './levelLook';
import { bankAlong, bowAlong, cupAlong, besideRoad, edgesAt } from './hyperspaceRibbon';
import type { Hyperspace, HyperspaceScene, SideRoad } from './hyperspace';

/** how many branches, and how many roads merging in, are followed at once (addSides) */
const SIDE_ROADS = 2;

export function update(v: Hyperspace, p: HyperspaceScene): void {
  const { dist } = p;
  v.time += p.dt;
  v.strips = p.hyperspace;
  // The stretch to draw: the first not yet wholly behind (a wipeout's, until the city is back).
  let cur: Stretch | null = null;
  for (const x of p.hyperspace) {
    const keep = x.wipe ? x === v.current && v.wipeLeft(x) > 0 : x.to + THIN_OUT > dist - 60;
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
      v.markedTo = -Infinity;
    }
    v.current = cur;
  }
  const wipe = cur?.wipe ? v.wipeLeft() : 1;
  v.fade = cur ? wipe : 0;
  // (An open stretch ends at Infinity, which a shader must never see.)
  // (A wipeout's stretch is drawn as if open: all of it fades back to the city together, by `fade`.)
  if (cur) v.zone.set(cur.from - dist, cur.wipe ? 1e7 : Math.min(1e7, cur.to - dist), THIN_IN, THIN_OUT);
  // (on the levels: an end just placed brings the city in from far off, not all at once; and a crash past it leaves it there)
  if (cur && p.strands) {
    if (!cur.wipe && cur.to !== Infinity) v.ends.set(cur.from, cur.to);
    const to = v.ends.get(cur.from);
    if (to !== undefined) v.zone.y = Math.min(1e7, to - dist + (1 - v.endK) * (1 - v.endK) * 1200);
  }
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
  // The floor: one flat strip across the corridor, whatever your road's lanes (Ed, 2026-12-11, "one flat floor and roads
  // are just lane dots").
  const [lo, hi] = p.field;
  v.main.field_ = p.field;
  let anyMain = false;
  for (let i = 0; i < ALONG; i++) {
    const a = v.aheads[i];
    const d = dist + a;
    const alpha = voidAt(only, d, wipe);
    anyMain ||= alpha > 0;
    const left = lo + 0.5 - FLOOR_MARGIN, right = hi - 0.5 + FLOOR_MARGIN;
    const fb = p.floorBendAt?.(d) ?? 0;
    // (its points gathered over your road and three lanes either side)
    const r = edgesAt(p.road, d);
    v.main.set(i, p.floorToX(left - 0.5) + fb, p.floorToX(right + 0.5) + fb, p.lift(d) - 0.02, -a, right - left + 1, alpha, left - 0.5,
      [p.laneToX(r.left - 3.5), p.laneToX(r.right + 3.5)]);
  }
  // (off on the levels, whose roads are decks of their own: levelLook.ts LEVELS.floor)
  v.main.done(anyMain && p.floor !== false);
  // The side roads, sample by sample, for their lane dots (rowLanes.ts addSides): always as many, null where there is none.
  v.sides = [];
  const side = (at: (d: number) => SideRoad | null): void => {
    v.sides.push({ dist, aheads: v.aheads, vals: Array.from(v.aheads, (a) => at(dist + a)) });
  };
  const splits = p.aux.filter((a) => a.kind === 'split' && a.d < dist + AHEAD_MAX && a.d > dist - 400).slice(0, SIDE_ROADS);
  for (let j = 0; j < SIDE_ROADS; j++) {
    const a = splits[j];
    side((d) => {
      const at = a && d >= a.d ? p.auxAt(a, d) : null;
      if (!a || !at) return null;
      const lanes = a.joined && d >= a.joined.d ? a.joined : a;
      // The branch not taken fades as it curves away (from one road's width aside to three), so it never crosses the view.
      const across = p.laneToX(lanes.right + 0.5) - p.laneToX(lanes.left - 0.5);
      const away = Math.abs(at.shift) / Math.max(1, across);
      const alpha = voidAt(only, d, wipe) * (1 - Math.min(1, Math.max(0, (away - 1) / 2)) ** 2);
      return [p.laneToX(lanes.left - 0.5) + at.shift, p.laneToX(lanes.right + 0.5) + at.shift, at.y, lanes.right - lanes.left + 1, alpha, lanes.left - 0.5];
    });
  }
  // The roads that merge in (Ed, 2026-12-11: "We don't see merging lanes"): each slides in from its side over the last
  // JOIN_SLIDE metres before it meets your road, coming out of the void (faded in over JOIN_FADE) from JOIN_SHOW before.
  // (only those merging into your road: the branch you did not take has its own, in its lanes, which once lay right over
  // yours; Ed, 2026-12-11, "There is a bug in the way lanes are being drawn")
  const joins = p.aux.filter((a) => a.kind === 'join' && a.d > dist - 20 && a.d - JOIN_SHOW < dist + AHEAD_MAX && besideRoad(p.road, a)).slice(0, SIDE_ROADS);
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
  for (let j = 0; j < SIDE_ROADS; j++) {
    const a = joins[j];
    const left = a?.fork ? v.branchGone.get(a.fork.d) : undefined;
    const from = a ? Math.max(a.d - JOIN_SHOW, left && left.side === a.side ? left.d + 20 : -Infinity) : 0;
    side((d) => {
      if (!a || d > a.d || d < from) return null;
      const across = p.laneToX(a.right + 0.5) - p.laneToX(a.left - 0.5);
      // (in from well out to the side over all the way it is shown, never waiting alongside: Ed, 2026-12-11, "They come
      // in from the side off camera and join to add lanes")
      const u = Math.min(1, (a.d - d) / Math.max(JOIN_SLIDE, a.d - from));
      const shift = a.side * (across + JOIN_GAP + JOIN_FAR) * u * u * (3 - 2 * u);
      const alpha = voidAt(only, d, wipe) * Math.min(1, (d - from) / JOIN_FADE);
      return [p.laneToX(a.left - 0.5) + shift, p.laneToX(a.right + 0.5) + shift, p.lift(d), a.right - a.left + 1, alpha, a.left - 0.5];
    });
  }

  // The levels' roads as decks (levelDeck.ts); which there are, and where, is levelRoads.ts's.
  v.rollShare = p.strands ? LEVELS.follow : 1;
  if (p.strands) v.sides = [];
  v.deck.update(!!p.strands, dist, p.strands ?? [], p.laneToX, (d) => v.roadVoid(d));

  // colours, live from the palette (its drift carries through)
  u.uC0.value.copy(primeColor(2));
  u.uC1.value.copy(primeColor(7));
  u.uC2.value.copy(primeColor(17));
  u.uC3.value.copy(primeColor(31));
  u.uNight.value.copy(live.night.color);
  v.hot.copy(primeColor(59)).lerp(v.white, 0.4);
  // the surface's hottest, where |ζ| is least (at each zero): RIBBON_HOT, cooled below
  u.uHeat.value.copy(v.hotPink);
  // The ribbon cooled: its heat from black to one purple, not up through the palette's blues, purples and pinks
  // (Ed, 2026-12-13: "we should cool the ribbon; at the moment it goes from black to blue purple pink; it should go
  // from black to purple"; then "there should be shades of blue between black and purple!"): black, the blue, the purple;
  // ζ's direction still tints it, in shades between them.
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

  v.markZeros(tNow);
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
 * transition), eased in over 300 m. A roll is placed only with no fork within it, the strip
 * covering it all, and none within 700 m of the last. It eases in over half a second, so it never pops. Each part's
 * strength is look.ribbonShape's: today long sweeps and slight rises and dives, no bow, twist or rolls. The table goes to the shaders (bend.ts `twistTable`); the camera rolls with the strip at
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
  // tight, drawn out only from 650 m to 200 m ahead). Only where no fork is near it and well inside the
  // strip; never within 700 m of the last.
  // (Ed, 2026-12-09: "We should make these ribbon shape effects much much more gentle than they were before, as there is now
  // a puzzle and it's not just dodging and reaction speed. Let's reintroduce them one by one"): each of the shape's parts
  // scaled by p.shape (0 none, 1 as in the first hyperspace); rolls and dives only where it is above 0.
  const g = p.shape;
  if (!(g.roll > 0)) view.rolls = [];
  if (!(g.dive > 0)) view.dives = [];
  view.rolls = view.rolls.filter((r) => r.d + r.length > dist - 100);
  const scale = p.rollTime / 2.2;
  // (a roll slower as g.roll is less, a turn over rollTime / g.roll seconds of riding)
  const slow = 1 / Math.max(0.05, g.roll);
  const full = Math.max(ROLL_MIN, Math.min(520 * scale, p.speed * p.rollTime) * slow);
  for (const r of view.rolls) {
    r.morph = Math.min(1, r.morph + p.dt / 0.5);
    r.length = r.full;
  }
  if (!cur.wipe) {
    const last = view.rolls[view.rolls.length - 1];
    const d0 = dist + ROLL_AHEAD;
    const clear =
      (!last || d0 > last.d + last.full + 700) &&
      d0 - 300 >= cur.from && d0 + full + 300 <= cur.to &&
      // (clear of the stretch where the twist holds still round a fork, which begins 350 m before it)
      !(p.fork && p.fork.joinD > d0 - 150 && p.fork.d < d0 + full + 400);
    if (clear && g.roll > 0) view.rolls.push({ d: d0, full, length: full, dir: Math.sin(d0 * 0.013) > 0 ? 1 : -1, morph: 0 });
  }
  // dives: now and then the strip curves downwards and plunges, 50 to 90 m over 350 to 550 m, and goes on lower down.
  // Placed 400 m ahead (eased in over 0.8 s), well inside hyperspace, clear of forks, at least 1,100 m apart.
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
      !(p.fork && p.fork.joinD > d0 - 150 && p.fork.d < d0 + length + 200);
    // (rises as well as dives, about half each, the road curving up ahead like a hillside, so more of
    // it shows; Ed, 2026-12-09: "I'd like to see ... rises, and dives where the camera tilts")
    const rise = Math.sin(d0 * 0.0137 + 0.6) > 0;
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
  // (on the levels the shape is the level's, by the road's height there: levelLook.ts)
  const at = p.shapeAt ?? (() => g);
  // (a level's half-pipe and its roll ease away only where a split's halves are parting and both in sight; the wandering
  // twist's stretch, 900 m of every split, left hardly any road between splits to roll on)
  // (and past a split still ahead there is none at all: the road there is not yet yours, and a half-pipe or a roll about one
  // half would lift the other; it comes in once the split is taken)
  for (const z of view.holds) z.open = p.fork?.d === z.fork ? 0 : Math.min(1, (z.open ?? 0) + p.dt / 1.5);
  const parting = (d: number) => Math.min(1, view.holds.reduce((w, z) => w + z.morph * smooth(z.fork - 130, z.fork - 30, d) * (1 - (z.open ?? 0) * smooth(z.fork + 230, z.fork + 350, d)), 0));
  // (on the levels the end comes over the shape in a second and more: placed near, it straightened the whole road ahead at once)
  if (cur.wipe && p.strands) { /* (as it was at the crash) */ } else if (cur.to === Infinity || !p.strands) view.endK = p.strands ? 0 : 1;
  else view.endK = Math.min(1, view.endK + p.dt / 1.4);
  const ending = smooth(0, 1, view.endK);
  // (nor does the next stretch's shape begin all at once when the last is left behind)
  if (view.shapedFrom !== cur.from) { view.startK = p.strands && Number.isFinite(view.shapedFrom) ? 0 : 1; view.shapedFrom = cur.from; }
  view.startK = Math.min(1, view.startK + p.dt / 1.4);
  const starting = smooth(0, 1, view.startK);
  const envAt = (d: number) => {
    const envIn = smooth(cur.from + 150, cur.from + 450, d);
    const envOut = cur.to === Infinity ? 1 : 1 - ending * smooth(cur.to - 450, cur.to - 150, d);
    return { envIn, envOut, env: wipe * starting * envIn * envOut };
  };
  const angleAt = (d: number) => {
    const { envIn, envOut } = envAt(d);
    let roll = 0;
    for (const r of view.rolls) roll += r.dir * r.morph * Math.PI * 2 * smooth(r.d, r.d + r.length, d);
    const bank = at(d).bank ?? 0;
    const inside = envIn * (turned(twistS(d)) * g.twist + roll + (bank ? bank * bankAlong(d - cur.from) * (1 - parting(d)) : 0));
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
    // (its own copy: `at` hands out one object, written over by the angles asked for below. Kept, each place ahead took the
    // curve of the level its last dive was on, and the whole road ahead snapped sideways when that dive was forgotten)
    const h = { ...at(d) };
    view.bowTable[i] = env * (bowAlong(s0) * h.bow * (1 - holding(d)) + (h.cup ? h.cup * cupAlong(s0) * (1 - parting(d)) : 0));
    const angle = angleAt(d);
    // Long turns through space, side to side and up and down, and a gentle ripple on them; and the dives.
    const [fx, fy] = diveAt(d);
    // (and the swing that parts a split's two halves equally: bendAt)
    // (the side-to-side turns come twice as often: at their old length, a swing over three
    // kilometres, the camera following, they could not be seen at all; Ed, 2026-12-12, "Sweeps don't seem to do anything")
    const sw = s0 * SWEEP_TIGHT;
    const rx = env * h.sweep * (24 * Math.sin(sw / 520 + 1) + 7 * Math.sin(sw / 170) + 0.7 * Math.sin(sw / 95 + 1.3)) + fx + wipe * (p.bendAt?.(d) ?? 0);
    const ry = env * updown * h.sweep * (14 * Math.sin(s0 / 430) + 4 * Math.sin(s0 / 120 + 0.5) + 1.2 * Math.sin(s0 / 48)) + fy;
    any ||= Math.abs(view.bowTable[i]) > 1e-6 || Math.abs(angle) > 1e-4 || Math.abs(rx) > 1e-3 || Math.abs(ry) > 1e-3;
    view.shapeTable[i].set(angle, p.lift(d), rx, ry);
  }
  // The centre line across: the floor's middle (a split or a merge of your road does not move its shape).
  // (on the levels there is no floor: the middle of the road itself)
  if (p.centreAt) for (let i = 0; i < TWIST_SAMPLES; i++) view.axisTable[i] = p.laneToX(p.centreAt(dist + TWIST_FROM + TWIST_STEP * i));
  else view.axisTable.fill(p.floorToX((p.field[0] + p.field[1]) / 2));
  view.twisting = any;
}
