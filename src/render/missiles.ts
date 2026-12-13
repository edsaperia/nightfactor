/**
 * Colourful missiles (src/render/missiles.ts): the paint and the build of a missile, for the vehicles, the machines, the
 * old ladder's rocket and the mechs' launchers. (Its own module: obstacleModels.ts uses it too, and obstacleKit.ts
 * imports obstacleModels.ts.)
 */
import { makeRng, range } from '../sim/rng';
import { BRIGHT_PAINTS, LIVERY_COLOURS, packLivery } from './camo';
import { deltaEHex } from './colorMath';
import { cylGeo, type Kit } from './obstacleModels';

const hexOf = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;

/**
 * Colourful missiles (Ed, 2026-12-13: "There's at least one vehicle with a big missile on it. Can the missiles be more
 * colourful?"): each missile a bright gloss body (one of BRIGHT_PAINTS, never black, worn as a gloss livery so it is
 * swapped while the live palette's hazard colour is near it, as the vehicles' are), with bands, a nose cone and fins in
 * two contrasting colours of LIVERY_COLOURS (clear of every palette's hazard colour), and a stencil stripe down one side.
 * From dice of its own (the model's seed and the missile's number), so the model's other dice are as they were.
 */
export interface MissileLook {
  body: number;
  code: number;
  band: number;
  tip: number;
}
const MISSILE_BLACK = BRIGHT_PAINTS.indexOf(0x111114);
export function missileLook(k: Kit, n = 0): MissileLook {
  const r = makeRng(((k.seed >>> 0) ^ 0x6d15511e) + n * 7919);
  let i = Math.floor(range(r, 0, BRIGHT_PAINTS.length - 1));
  if (i >= MISSILE_BLACK) i++;
  const body = BRIGHT_PAINTS[i];
  const clear = (c: number, from: number[]) => from.every((f) => deltaEHex(hexOf(LIVERY_COLOURS[c]), hexOf(f)) >= 25);
  const m = LIVERY_COLOURS.length;
  const start = Math.floor(range(r, 0, m)) % m;
  let a = start;
  for (let j = 0; j < m && !clear(a, [body]); j++) a = (start + j + 1) % m;
  let b = (a + 3) % m;
  for (let j = 0; j < m && !clear(b, [body, LIVERY_COLOURS[a]]); j++) b = (a + 4 + j) % m;
  return { body, code: packLivery('gloss', a, b, i), band: LIVERY_COLOURS[a], tip: LIVERY_COLOURS[b] };
}

/**
 * A missile in the current frame along its +y, its tail at the frame's origin and its nose `len` up, `d` across: the
 * body in `look`'s bright gloss, two bands, a nose cone, a stencil stripe and (`fins`) four fins at the tail.
 */
export function missile(k: Kit, len: number, d: number, look: MissileLook, fins = true): void {
  ownColours(k, () => missileParts(k, len, d, look, fins));
}

/**
 * Draw `draw` with the model's whole-body pattern and repainting (a faction's camouflage or livery: Kit.camo,
 * Kit.recolour) set aside, so a missile keeps its own colours on a camouflaged machine.
 */
export function ownColours(k: Kit, draw: () => void): void {
  const camo = k.camo;
  const recolour = k.recolour;
  k.camo = 0;
  k.recolour = null;
  try {
    draw();
  } finally {
    k.camo = camo;
    k.recolour = recolour;
  }
}

function missileParts(k: Kit, len: number, d: number, look: MissileLook, fins: boolean): void {
  const t = k.tint;
  const prev = k.livery;
  const nose = Math.min(len * 0.3, d * 1.8);
  const bodyLen = len - nose;
  k.liveryFrame(look.body, look.code, d / 2, len);
  k.tint = 0;
  k.put('paint', look.body, cylGeo(16), [0, bodyLen / 2, 0], [d, bodyLen, d]);
  k.livery = prev;
  for (const at of [0.22, 0.78]) k.put('paint', look.band, cylGeo(16), [0, bodyLen * at, 0], [d * 1.03, Math.max(0.06, bodyLen * 0.07), d * 1.03]);
  k.put('paint', look.tip, cylGeo(16, 0.02, 0.5), [0, bodyLen + nose / 2, 0], [d, nose, d]);
  k.box('paint', look.tip, [d * 0.51, bodyLen * 0.5, 0], [0.02, bodyLen * 0.4, d * 0.12]);
  if (fins) for (let q = 0; q < 4; q++) {
    const a = (q * Math.PI) / 2 + Math.PI / 4;
    k.box('paint', look.band, [Math.cos(a) * d * 0.62, d * 0.55, Math.sin(a) * d * 0.62], [d * 0.5, d * 1.1, 0.05], [0, -a, 0]);
  }
  k.tint = t;
}

