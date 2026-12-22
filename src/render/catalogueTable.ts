/**
 * The obstacle catalogue itself (src/render/obstacleCatalogue.ts picks from it): every variant of every size class,
 * one-lane, two-lane and three-lane, with the long diagonals, the tanks and the big machines from their own files.
 * obstacleCatalogue.ts re-exports CATALOGUE.
 */
import * as THREE from 'three';
import { pick, range } from '../sim/rng';
import { billboardHoarding, billboardTower, HOARDING_ASPECT, HOARDING_BUILDS, HOARDING_LIFTS, hoardingName, TALL_FACES, TOWER_HEIGHTS } from './billboards';
import { AMBER, C } from './obstacleModels';
import {
  apc, armouredCar, arrowBoard, jerseyBlock, trike, bikeWreck, CAR_PAINTS, collapsedScaffold, COLUMN, cone, drum,
  fallenGantry, FADED, fire, generator, kiosk, launcher, marketStall, POLICE, posed, roadSign, scooterPile, skipBin,
  tank, TAXI, trestle, trolley, truck, tyreStack, vending, skewed, gapBarricade, hedgehog, type Body, type Pose
} from './obstacleKit';
import { Variant, ladder, BODIES, POSES, carSpec, NEUTRAL, lightOf } from './catalogueBase';
import { inLivery, scoutOf, SCOUT, SCOUT_BUILDS, ovoidOf } from './catalogueMechs';
import { MACHINES, TANKS } from './catalogueMachines';
import { Show, SHOW_NOTES, LONG_DIAGONAL, layAcross } from './catalogueVehicles';

export const CATALOGUE: Variant[] = [
  // Tiny: 2.
  {
    id: 'cone', name: 'traffic cone', classes: ['cone'], lanes: 1, weight: 4, builds: 4, bomp: true,
    buildName: (b) => ['upright', 'with a lamp', 'leaning', 'knocked over'][b],
    build(k, box, b, rng) {
      const h = box.H * range(rng, 0.8, 0.9);
      const turn = range(rng, 0, Math.PI * 2);
      if (b === 3) cone(k, [0, 0.1, 0], h, { down: Math.PI / 2 - range(rng, 0.05, 0.25), turn });
      else cone(k, [range(rng, -0.05, 0.05), 0, range(rng, -0.05, 0.05)], h, { lamp: b === 1, down: b === 2 ? range(rng, 0.15, 0.35) : range(rng, 0, 0.06), turn });
      return { top: b === 3 ? 0.45 : box.H, debris: 0xd0561c, lightPower: 10 };
    },
  },
  {
    id: 'bollard', name: 'flashing bollard', classes: ['cone'], lanes: 1, weight: 1, builds: 1,
    build(k, box) {
      k.box('paint', 0x1c1c1e, [0, 0.04, 0], [0.4, 0.08, 0.4]);
      k.tint = 0.6;
      k.put('paint', FADED.offWhite, BUILDERS_CYL, [0, box.H * 0.4, 0], [0.26 * 0.77, box.H * 0.72, 0.26]);
      k.tint = 0;
      k.put('glow', new THREE.Color(1.15, 1.12, 1.02), BUILDERS_CYL, [0, box.H * 0.55, 0], [0.27 * 0.77, 0.1, 0.27]);
      k.put('glow', new THREE.Color(1.3, 0.16, 0.1), BUILDERS_CYL, [0, box.H * 0.35, 0], [0.27 * 0.77, 0.08, 0.27]);
      k.sphere('glow', AMBER, [0, box.H * 0.8, 0], [0.16 * 0.77, 0.16, 0.16], 1);
      return { top: box.H, debris: C.white, lightPower: 12 };
    },
  },
  {
    id: 'cone-line', name: 'cone line', classes: ['cone', 'tyres'], lanes: 2, weight: 1, builds: 2, bomp: true,
    build(k, box, b) {
      const n = 7;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const x = -box.W * 0.4 + t * (COLUMN + box.W * 0.8);
        const z = (b ? -1 : 1) * (t - 0.5) * box.L * 1.2;
        if (i === 4) cone(k, [x, 0.1, z], 0.6, { down: Math.PI / 2 - 0.15, turn: 1.2 });
        else cone(k, [x, 0, z], 0.6, { lamp: i % 3 === 0 });
      }
      // Tape strung between them.
      k.cable([-box.W * 0.4, 0.42, (b ? 1 : -1) * box.L * 0.6], [COLUMN + box.W * 0.4, 0.42, (b ? -1 : 1) * box.L * 0.6], 0.06, 0.015, 0x8a2a1a);
      return { top: 0.7, debris: 0xd0561c, lightPower: 10 };
    },
  },
  // Tiny: 3.
  {
    id: 'tyres', name: 'tyre stack', classes: ['tyres'], lanes: 1, weight: 3, builds: 4,
    buildName: (b) => ['three high', 'four high', 'burning', 'toppled'][b],
    build(k, box, b) {
      if (b === 3) {
        tyreStack(k, [0.05, 0, 0.05], box.W * 0.9, 2);
        k.put('paint', C.rubber, BUILDERS_CYL, [-0.1, 0.26, -0.12], [box.W * 1.6 * 0.77, 0.19, box.W * 1.6], [1.2, 0, 0.3]);
      } else tyreStack(k, [0, 0, 0], box.W * 0.95, b === 1 ? 4 : 3, b === 2);
      return { top: box.H, debris: C.rubber, lightPower: 12 };
    },
  },
  {
    id: 'cones3', name: 'cone cluster', classes: ['tyres'], lanes: 1, weight: 2, builds: 2, bomp: true,
    build(k, box, b) {
      cone(k, [-0.16, 0, -0.14], 0.62, { lamp: true });
      cone(k, [0.18, 0, -0.1], 0.58, { turn: 0.4 });
      if (b) cone(k, [0.0, 0.1, 0.2], 0.55, { down: Math.PI / 2 - 0.2, turn: -0.6 });
      else cone(k, [0.02, 0, 0.2], 0.56, { down: 0.2 });
      return { top: box.H, debris: 0xd0561c, lightPower: 10 };
    },
  },
  {
    id: 'trolley', name: 'shopping trolley', classes: ['tyres'], lanes: 1, tallness: 1.25, weight: 1, builds: 2,
    build(k, box, b) {
      trolley(k, [0, 0, 0], b ? 0.5 : -0.3, box.H);
      return { top: box.H, debris: C.chrome, lightPower: 10 };
    },
  },
  // Tiny: 5.
  {
    id: 'drum', name: 'oil drum', classes: ['barrel'], lanes: 1, weight: 3, builds: 4,
    buildName: (b) => ['red', 'blue', 'burning', 'dented'][b],
    build(k, box, b, rng) {
      const paint = pick(rng, [FADED.dullRed, FADED.bleachedBlue, FADED.mustard, FADED.sage, FADED.teal, FADED.offWhite, FADED.rustBrown]);
      k.tint = 0.7;
      drum(k, [0, 0, 0], box.W * range(rng, 0.76, 0.84), box.H * range(rng, 0.8, 0.88), paint, { fire: b === 2, dented: b === 3 });
      k.tint = 0;
      return { top: box.H, debris: paint, lightPower: 14 };
    },
  },
  {
    id: 'road-closed', name: 'road-closed sign', classes: ['barrel'], lanes: 1, weight: 2, builds: 2,
    buildName: (b) => ['road closed', 'no entry'][b],
    build(k, box, b) {
      roadSign(k, [0, 0, 0], box.W * 1.9, box.H, b ? 'noentry' : 'closed', 0);
      return { top: box.H, debris: C.white, lightPower: 14 };
    },
  },
  { id: 'power-cell', name: 'leaking power cell', classes: ['barrel'], lanes: 1, tallness: 3.05, weight: 1, builds: 1, build: ladder('barrel') },
  // The old huge ladder's dying holo-billboard tower among the tiny things, at its full height (Ed, 2026-12-12,
  // question 609: "billboard can appear at the bottom road level", then "what I meant was it appears on the bottom
  // tier of obstacles", then "No, keep it the same size - I like that it was tall, as variety"): a tiny thing's
  // hit-box and lane, its foot and sign within the lane.
  // Its faces (question 610: "some of these are themed adverts, some of these are warning signs (DANGER AHEAD), some of
  // these are mathematical. Most have graffiti on them") from the signs' atlas, at a few heights by its dice
  // ("but each can have a few different heights"; billboards.ts).
  {
    id: 'billboard', name: 'billboard tower', classes: ['cone', 'tyres', 'barrel'], lanes: 1, weight: 0.5, builds: TALL_FACES.length,
    buildName: (b) => TALL_FACES[b].name, ownTop: TOWER_HEIGHTS[TOWER_HEIGHTS.length - 1] + 0.7,
    build(k, _box, b, rng) {
      const out = billboardTower(k, b, pick(rng, TOWER_HEIGHTS), rng);
      return { ...out, lightPower: 55 };
    },
  },
  // Two lanes across ("The two lane billboards can be square rather than tall", then "two lane billboards can have a few
  // different heights: wide, square, tall rectangles"): its face wide, square or a tall rectangle by its build, on legs
  // at three heights, or come down across both lanes.
  {
    id: 'billboard-wide', name: 'billboard across two lanes', classes: ['cone', 'tyres', 'barrel'], lanes: 2, weight: 0.5, builds: HOARDING_BUILDS.length,
    buildName: hoardingName,
    ownTop: HOARDING_LIFTS[HOARDING_LIFTS.length - 1] + (COLUMN + 1.9) * HOARDING_ASPECT.rect + 0.5,
    build(k, _box, b, rng) {
      const h = HOARDING_BUILDS[b];
      return { ...billboardHoarding(k, h.face, h.lift, h.fallen, rng, h.shape), lightPower: 50 };
    },
  },
  {
    id: 'barrel-spill', name: 'spill of barrels', classes: ['barrel'], lanes: 2, weight: 1, builds: 2,
    build(k, box, b) {
      const paints = [FADED.dullRed, FADED.bleachedBlue, FADED.mustard, FADED.sage];
      k.tint = 0.7;
      drum(k, [-0.1, 0, -0.1], 0.36, 0.78, paints[b], { fire: true });
      drum(k, [0.55, 0, 0.25], 0.36, 0.78, paints[(b + 1) % 4], { lying: 0.4 });
      drum(k, [1.3, 0, -0.2], 0.36, 0.78, paints[(b + 2) % 4], { lying: -1.1, dented: true });
      drum(k, [COLUMN, 0, 0.1], 0.36, 0.78, paints[(b + 3) % 4]);
      drum(k, [COLUMN + 0.2, 0, -0.35], 0.3, 0.7, paints[b], { lying: 2.0 });
      k.tint = 0;
      // A spreading slick catching the light.
      k.box('glow', new THREE.Color(0.35, 0.9, 0.3).multiplyScalar(0.6), [COLUMN * 0.5, 0.005, 0.1], [COLUMN + 0.6, 0.004, box.L * 1.4], [0, 0.3, 0], k.failing());
      return { top: box.H, debris: paints[b], lightPower: 30 };
    },
  },
  // Wrecks: 7.
  {
    id: 'bike-wreck', name: 'motorbike wreck', classes: ['wreck'], lanes: 1, weight: 3, builds: 4,
    buildName: (b) => (b % 2 ? 'burning' : 'headlight on'),
    build(k, box, b) {
      bikeWreck(k, [0, 0, 0], Math.PI / 2 + (b - 1.5) * 0.12, box.W * 2.1, { burning: b % 2 === 1 });
      return { top: box.H * 0.6, debris: FADED.slate, lightPower: 16 };
    },
  },
  {
    id: 'vending', name: 'dead vending machine', classes: ['wreck'], lanes: 1, weight: 2, builds: 2,
    build(k, box, b) {
      k.frame([0, 0, 0], [0, Math.PI / 2 + (b ? 0.1 : -0.1), 0], 1, () => vending(k, [0, 0, 0], box.L * 1.9, box.W * 1.9, 0.62, true));
      for (let i = 0; i < 4; i++) k.put('paint', 0x8a2a1c, BUILDERS_CYL, [range(k.seeds, -box.W, box.W), 0.05, range(k.seeds, 0.3, 0.6)], [0.08, 0.1, 0.08], [Math.PI / 2, range(k.seeds, 0, 3), 0]);
      return { top: 0.7, debris: FADED.dullRed, lightPower: 14 };
    },
  },
  {
    id: 'roadworks', name: 'road-works barrier', classes: ['wreck'], lanes: 1, weight: 2, builds: 1,
    build(k, box) {
      trestle(k, [0, 0, 0], box.W * 2, box.H);
      cone(k, [box.W * 0.75, 0, 0.3], 0.55);
      return { top: box.H, debris: C.white, lightPower: 14 };
    },
  },
  {
    id: 'sign-down', name: 'toppled road sign', classes: ['wreck'], lanes: 1, weight: 1, builds: 1,
    build(k, box) {
      roadSign(k, [0, 0, 0.1], box.W * 1.9, box.H, 'chevron', -1.15);
      return { top: 0.7, debris: C.white, lightPower: 14 };
    },
  },
  {
    id: 'jersey', name: 'concrete road barrier', classes: ['wreck'], lanes: 1, weight: 2, builds: 2,
    build(k, box, b) {
      jerseyBlock(k, [0, 0, 0], box.W * 2.0, box.H * 0.86, b ? 0.06 : -0.05);
      return { top: box.H, debris: C.concrete, lightPower: 16 };
    },
  },
  { id: 'scrap-barricade', name: 'scrap barricade', classes: ['wreck'], lanes: 1, tallness: 1.3, weight: 1, builds: 1, build: ladder('barrier') },
  {
    id: 'bike-pile', name: 'pile of two bike wrecks', classes: ['wreck'], lanes: 2, weight: 1, builds: 2,
    build(k, box, b) {
      bikeWreck(k, [0.1, 0, -0.05], Math.PI / 2 - 0.4, 1.8, { burning: b === 0 });
      bikeWreck(k, [COLUMN - 0.1, 0, 0.05], Math.PI / 2 + 0.5, 1.8, { burning: b === 1 });
      for (let i = 0; i < 6; i++) k.box('paint', pick(k.seeds, [FADED.dullRed, FADED.slate, C.gunmetal]), [range(k.seeds, 0, COLUMN), 0.02, range(k.seeds, -box.L, box.L)], [0.25, 0.03, 0.35], [0, range(k.seeds, 0, 3), 0]);
      return { top: box.H * 0.6, debris: FADED.slate, lightPower: 30 };
    },
  },
  // Hedgehogs and a barricade with gaps (Ed, 2026-12-10, question 593): open things the old solid rule ruled out,
  // reading as blocked (daylight through them, no way through). Among the military and war zone's small things.
  {
    id: 'hedgehogs', name: 'anti-tank hedgehogs', classes: ['wreck'], lanes: 1, weight: 1, builds: 3, stageOnly: true,
    buildName: (b) => ['a pair', 'three, staggered', 'one tipped over, wire'][b],
    build(k, box, b) {
      const a = box.H * 0.78;
      k.trim = 0.6;
      if (b === 0) for (const x of [-0.45, 0.45]) hedgehog(k, [x, 0, range(k.seeds, -0.1, 0.1)], a, range(k.seeds, 0, 2.1));
      else if (b === 1) {
        for (const x of [-0.55, 0.55]) hedgehog(k, [x, 0, 0.12], a * 0.85, range(k.seeds, 0, 2.1));
        hedgehog(k, [0, 0, -0.18], a, range(k.seeds, 0, 2.1));
      } else {
        hedgehog(k, [-0.4, 0, 0.05], a, range(k.seeds, 0, 2.1));
        hedgehog(k, [0.45, 0, -0.05], a * 0.8, 0.4, { tipped: true });
        // Barbed wire strung between them, sagging.
        for (const y of [0.35, 0.6]) k.cable([-0.85, y, 0.1], [0.85, y * 0.8, 0.0], 0.12, 0.02, 0x6a6a70);
      }
      k.trim = 1;
      return { top: box.H, debris: C.gunmetal, light: new THREE.Color(1, 0.5, 0.35), lightPower: 18 };
    },
  },
  {
    id: 'gap-barricade', name: 'barricade with gaps', classes: ['wreck'], lanes: 1, weight: 1, builds: 2, stageOnly: true,
    buildName: (b) => ['blocks and doors', 'wired, a fire behind'][b],
    build(k, box, b) {
      gapBarricade(k, [0, 0, 0], box.W * 2.1, box.L * 2, box.H * 0.86, b === 1);
      return { top: box.H, debris: C.concrete, lightPower: 18 };
    },
  },
  {
    id: 'hedgehog-line', name: 'line of hedgehogs across two lanes', classes: ['wreck'], lanes: 2, weight: 1, builds: 2, stageOnly: true,
    build(k, box, b) {
      const a = box.H * 0.78;
      k.trim = 0.6;
      for (let i = 0; i < 4; i++) hedgehog(k, [-0.55 + i * (COLUMN + 1.1) / 3, 0, i % 2 ? -0.12 : 0.12], a * range(k.seeds, 0.85, 1.0), range(k.seeds, 0, 2.1), { tipped: b === 1 && i === 2 });
      for (const y of [0.35, 0.6]) k.cable([-0.85, y, 0.05], [COLUMN + 0.85, y, 0.05], 0.2, 0.02, 0x6a6a70);
      k.lamp([COLUMN / 2, box.H * 0.8, 0.1], 1, 0.15);
      k.trim = 1;
      return { top: box.H, debris: C.gunmetal, lightPower: 26 };
    },
  },
  {
    id: 'gap-barricade-two', name: 'barricade with gaps across two lanes', classes: ['wreck'], lanes: 2, weight: 1, builds: 2, stageOnly: true,
    buildName: (b) => ['blocks and doors', 'wired, a fire behind'][b],
    build(k, box, b) {
      gapBarricade(k, [COLUMN / 2, 0, 0], COLUMN + box.W * 2.1, box.L * 2, box.H * 0.86, b === 1);
      return { top: box.H, debris: C.concrete, lightPower: 26 };
    },
  },
  // Small: 11 and 13.
  {
    id: 'skip', name: 'skip', classes: ['skip'], lanes: 1, tallness: 1.35, weight: 3, builds: 4,
    buildName: (b) => (b === 3 ? 'burning' : ['ochre', 'green', 'blue'][b]),
    build(k, box, b, rng) {
      k.tint = 0.7;
      skipBin(k, [0, 0, 0], box.L * 2, box.W * 2, box.H * 0.82, { paint: pick(rng, [FADED.mustard, FADED.sage, FADED.bleachedBlue, FADED.dullRed, FADED.teal, FADED.slate]), fire: b === 3, turn: range(rng, -0.06, 0.06) });
      k.tint = 0;
      return { top: box.H, debris: FADED.mustard, lightPower: 18 };
    },
  },
  {
    id: 'kiosk', name: 'street kiosk', classes: ['skip'], lanes: 1, weight: 2, builds: 2,
    build(k, box) {
      k.tint = 0.6;
      kiosk(k, [0, 0, 0], box.L * 2, box.W * 2, box.H * 0.95);
      k.tint = 0;
      return { top: box.H + 0.1, debris: FADED.teal, lightPower: 18 };
    },
  },
  {
    id: 'generator', name: 'generator', classes: ['skip'], lanes: 1, tallness: 1.2, weight: 2, builds: 2,
    build(k, box) {
      k.tint = 0.6;
      generator(k, [0, 0, 0], box.L * 2, box.W * 2, box.H * 0.9);
      k.tint = 0;
      return { top: box.H, debris: FADED.mustard, lightPower: 18 };
    },
  },
  {
    id: 'scooters', name: 'scooter pile', classes: ['skip'], lanes: 1, weight: 2, builds: 2,
    build(k, box, b) {
      k.tint = 0.6;
      scooterPile(k, [0, 0, 0], box.L * 2, box.W * 2, 3 + b);
      k.tint = 0;
      return { top: box.H * 0.8, debris: FADED.cream, lightPower: 16 };
    },
  },
  {
    id: 'arrow-board', name: 'arrow-board trailer', classes: ['skip'], lanes: 1, tallness: 1.3, weight: 1, builds: 2,
    build(k, box, b) {
      arrowBoard(k, [0, 0, 0], box.L * 2, box.W * 2, box.H * 1.25, b ? 1 : -1);
      return { top: box.H * 1.25, debris: C.white, lightPower: 22 };
    },
  },
  {
    id: 'trike', name: 'trike', classes: ['skip'], lanes: 1, weight: 1, builds: 2,
    build(k, box, b) {
      trike(k, [0, 0, 0], b ? Math.PI + 0.15 : -0.12, box.L * 1.9);
      return { top: box.H * 0.8, debris: FADED.dullRed, lightPower: 18 };
    },
  },
  {
    id: 'cargo-trike', name: 'cargo trike', classes: ['skip'], lanes: 1, tallness: 1.45, weight: 2, builds: 2,
    build(k, box, b) {
      trike(k, [0, 0, 0], b ? Math.PI + 0.1 : 0.08, box.L * 1.9, { cargo: true });
      return { top: box.H * 1.35, debris: FADED.mustard, light: new THREE.Color(1, 0.6, 0.3), lightPower: 20 };
    },
  },
  { id: 'food-cart', name: 'street-food cart', classes: ['skip'], lanes: 1, tallness: 2.4, weight: 1, builds: 1, build: ladder('skip') },
  {
    id: 'skip-block', name: 'two-skip block', classes: ['skip'], lanes: 2, tallness: 1.35, weight: 1, builds: 2,
    build(k, box, b) {
      k.tint = 0.7;
      skipBin(k, [0, 0, 0.1], box.L * 2, box.W * 2, box.H * 0.82, { paint: FADED.mustard, fire: b === 0, turn: 0.05 });
      skipBin(k, [COLUMN, 0, -0.1], box.L * 2, box.W * 2, box.H * 0.82, { paint: FADED.sage, fire: b === 1, turn: -0.04 });
      k.tint = 0;
      trestle(k, [COLUMN / 2, 0, box.L + 0.15], COLUMN * 0.6, 0.8);
      return { top: box.H, debris: FADED.mustard, lightPower: 30 };
    },
  },
  {
    id: 'barrier-line', name: 'line of road barriers', classes: ['skip'], lanes: 2, weight: 1, builds: 2,
    build(k, box, b) {
      for (let i = 0; i < 3; i++) {
        const t = i / 2;
        jerseyBlock(k, [-box.W * 0.3 + t * (COLUMN + box.W * 0.6), 0, (b ? 1 : -1) * (t - 0.5) * box.L * 1.1], 1.7, 0.85, (b ? -1 : 1) * 0.45, i !== 1);
      }
      return { top: 1.0, debris: C.concrete, lightPower: 22 };
    },
  },
  {
    id: 'stall', name: 'toppled market stall', classes: ['skip'], lanes: 2, tallness: 1.6, weight: 1, builds: 2,
    build(k, box, b) {
      k.tint = 0.6;
      marketStall(k, [COLUMN / 2, 0, 0], box.L * 1.8, COLUMN + box.W * 1.4, box.H * 1.2, b ? 0.18 : -0.12);
      k.tint = 0;
      return { top: box.H * 1.3, debris: FADED.dullRed, lightPower: 24 };
    },
  },
  // Cars: 17 and 19.
  {
    id: 'car', name: 'car', classes: ['car'], lanes: 1, angles: 4, weight: 6, builds: 15,
    buildName: (b) => `${BODIES[b % 5]}, ${POSES[Math.floor(b / 5)]}`,
    build(k, box, b, rng, skew) {
      const s = carSpec(box, BODIES[b % 5], rng);
      k.tint = 1;
      const top = skewed(k, s, POSES[Math.floor(b / 5)], skew, box);
      k.tint = 0;
      return { top, debris: s.paint, light: lightOf(s), lightPower: 20 };
    },
  },
  {
    id: 'car-side', name: 'car on its side', classes: ['car'], lanes: 1, angles: 2, weight: 1, builds: 3,
    build(k, box, b, rng, skew) {
      const s = carSpec(box, BODIES[b], rng, { width: box.H * 0.95, height: box.W * 1.85 * 0.9 });
      k.tint = 1;
      skewed(k, s, 'side', skew, box);
      k.tint = 0;
      return { top: s.width, debris: s.paint, lightPower: 20 };
    },
  },
  {
    id: 'taxi', name: 'taxi', classes: ['car'], lanes: 1, angles: 3, weight: 2, builds: 4,
    buildName: (b) => ['saloon, away', 'saloon, toward', 'estate, on its roof', 'kei, away'][b],
    build(k, box, b, rng, skew) {
      const s = carSpec(box, (['saloon', 'saloon', 'estate', 'kei'] as Body[])[b], rng, { paint: TAXI, livery: 'taxi' });
      k.tint = 1;
      const top = skewed(k, s, (['forward', 'backward', 'roof', 'forward'] as Pose[])[b], skew, box);
      k.tint = 0;
      return { top, debris: TAXI, lightPower: 20 };
    },
  },
  {
    id: 'police', name: 'police cruiser', classes: ['car'], lanes: 1, angles: 3, weight: 2, builds: 3,
    buildName: (b) => ['away', 'toward', 'on its roof'][b],
    build(k, box, b, rng, skew) {
      const s = carSpec(box, 'saloon', rng, { paint: POLICE, livery: 'police', hazards: false, lights: 'on', damage: { dents: b > 0, windows: b === 2 } });
      k.tint = 0.6;
      const top = skewed(k, s, (['forward', 'backward', 'roof'] as Pose[])[b], skew, box);
      k.tint = 0;
      return { top, debris: POLICE, light: lightOf(s), lightPower: 24 };
    },
  },
  {
    id: 'suv', name: 'SUV', classes: ['car'], lanes: 1, angles: 3, weight: 1, builds: 3,
    build(k, box, b, rng, skew) {
      const s = carSpec(box, 'suv', rng, { load: b === 1 });
      k.tint = 1;
      const top = skewed(k, s, (['forward', 'backward', 'roof'] as Pose[])[b], skew, box);
      k.tint = 0;
      return { top, debris: s.paint, light: lightOf(s), lightPower: 20 };
    },
  },
  {
    id: 'burnt-car', name: 'burnt-out car', classes: ['car'], lanes: 1, angles: 2, weight: 1, builds: 3,
    build(k, box, b, rng, skew) {
      const s = carSpec(box, BODIES[b + 1], rng, { damage: { burnt: true } });
      const top = skewed(k, s, b === 2 ? 'roof' : 'forward', skew, box);
      return { top, debris: 0x2a2420 };
    },
  },
  {
    id: 'sports', name: 'sports car', classes: ['car'], lanes: 1, angles: 4, weight: 2, builds: 3,
    buildName: (b) => ['away', 'toward', 'on its roof'][b],
    build(k, box, b, rng, skew) {
      const s = carSpec(box, 'sports', rng, { wheel: 0.36, load: false, paint: pick(rng, [FADED.dullRed, FADED.mustard, FADED.bleachedBlue, FADED.offWhite]) });
      k.tint = 1;
      const top = skewed(k, s, (['forward', 'backward', 'roof'] as Pose[])[b], skew, box);
      k.tint = 0;
      return { top, debris: s.paint, light: lightOf(s), lightPower: 22 };
    },
  },
  {
    id: 'future', name: 'futuristic coupé', classes: ['car'], lanes: 1, angles: 3, weight: 2, builds: 2,
    buildName: (b) => ['away', 'toward'][b],
    build(k, box, b, rng, skew) {
      const s = carSpec(box, 'future', rng, { wheel: 0.34, load: false, paint: pick(rng, [FADED.offWhite, FADED.slate, FADED.teal, FADED.plum]) });
      k.tint = 1;
      const top = skewed(k, s, b ? 'backward' : 'forward', skew, box);
      k.tint = 0;
      return { top, debris: s.paint, light: new THREE.Color(0.6, 0.85, 1.0), lightPower: 24 };
    },
  },
  {
    id: 'cyber', name: 'cyberpunk street car', classes: ['car'], lanes: 1, angles: 3, weight: 2, builds: 2,
    buildName: (b) => ['away', 'toward', 'on its roof'][b],
    build(k, box, b, rng, skew) {
      const s = carSpec(box, 'cyber', rng, { wheel: 0.36, load: false, paint: pick(rng, [FADED.plum, FADED.maroon, FADED.slate, FADED.teal, FADED.mustard]) });
      k.tint = 1;
      const top = skewed(k, s, (['forward', 'backward', 'roof'] as Pose[])[b], skew, box);
      k.tint = 0;
      return { top: top + 0.15, debris: s.paint, light: lightOf(s), lightPower: 24 };
    },
  },
  {
    id: 'battle-car', name: 'battle car', classes: ['car'], lanes: 1, angles: 3, weight: 2, builds: 3,
    buildName: (b) => ['saloon, away', 'estate, toward', 'burnt out'][b],
    build(k, box, b, rng, skew) {
      const s = carSpec(box, b === 1 ? 'estate' : 'saloon', rng, { battle: true, load: false, hazards: false, lights: 'on', damage: b === 2 ? { burnt: true } : { dents: true }, len: box.L * 2 * 0.9, width: box.W * 2 * 0.8, height: box.H * 0.82, lift: box.H * 0.2 });
      k.tint = 1;
      const top = skewed(k, s, b === 1 ? 'backward' : 'forward', skew, box);
      k.tint = 0;
      return { top: top + 0.2, debris: C.gunmetal, light: b === 2 ? new THREE.Color(1, 0.42, 0.06) : NEUTRAL.clone(), lightPower: 24 };
    },
  },
  { id: 'hover-taxi', name: 'burning hover-taxi', classes: ['car'], lanes: 1, tallness: 2.8, weight: 1, builds: 1, build: ladder('car') },
  {
    id: 'pileup', name: 'two-car pile-up', classes: ['car'], lanes: 2, weight: 1, builds: 3,
    build(k, box, b, rng) {
      const a = carSpec(box, BODIES[b], rng, { damage: { dents: true, windows: true } });
      const c = carSpec(box, BODIES[(b + 2) % 5], rng, { damage: { dents: true, door: true }, livery: b === 2 ? 'police' : 'plain', paint: b === 2 ? POLICE : pick(rng, CAR_PAINTS) });
      k.tint = 1;
      posed(k, a, 'forward', [0.1, 0, 0.3], 0.12);
      // The second car slammed into its side at an angle, nose crumpled.
      posed(k, c, 'backward', [COLUMN - 0.15, 0, -0.2], 0.55);
      k.tint = 0;
      fire(k, [COLUMN * 0.5, 0.4, -0.4], 0.7);
      return { top: box.H, debris: a.paint, light: new THREE.Color(1, 0.42, 0.06), lightPower: 40 };
    },
  },
  {
    id: 'car-roof-across', name: 'car on its roof across two lanes', classes: ['car'], lanes: 2, weight: 1, builds: 2,
    build(k, box, b, rng) {
      const s = carSpec(box, b ? 'estate' : 'saloon', rng, { len: COLUMN + box.W * 1.4, width: box.L * 1.0, damage: { dents: true, windows: true } });
      k.tint = 1;
      posed(k, s, 'roof', [COLUMN / 2, 0, 0], Math.PI / 2 - 0.18);
      k.tint = 0;
      for (let i = 0; i < 8; i++) k.box('metal', 0x8a9aa4, [range(k.seeds, -0.5, COLUMN + 0.5), 0.01, range(k.seeds, -box.L, box.L)], [0.06, 0.01, 0.06], [0, range(k.seeds, 0, 3), 0]);
      return { top: box.H * 0.9, debris: s.paint, lightPower: 24 };
    },
  },
  // Vans: 23 to 31.
  {
    id: 'van', name: 'van', classes: ['van'], lanes: 1, angles: 2, weight: 4, builds: 4,
    buildName: (b) => ['away', 'toward', 'away, hazards', 'burnt out'][b],
    build(k, box, b, rng, skew) {
      const s = carSpec(box, 'van', rng, { height: box.H * 0.95, wheel: 0.4, hazards: b === 2, damage: b === 3 ? { burnt: true } : { dents: true } });
      k.tint = 1;
      const top = skewed(k, s, b === 1 ? 'backward' : 'forward', skew, box);
      k.tint = 0;
      if (b !== 3) k.tag([box.W + 0.02, box.H * 0.5, 0.4], 2.0, 0.7, 'x', b * 3 % 8);
      return { top, debris: s.paint, light: lightOf(s), lightPower: 22 };
    },
  },
  {
    id: 'pickup', name: 'pickup', classes: ['van'], lanes: 1, angles: 2, weight: 2, builds: 3,
    build(k, box, b, rng, skew) {
      const s = carSpec(box, 'pickup', rng, { height: box.H * 0.82, wheel: 0.42, load: true });
      k.tint = 1;
      const top = skewed(k, s, (['forward', 'backward', 'roof'] as Pose[])[b], skew, box);
      k.tint = 0;
      return { top: Math.max(top, box.H * 0.9), debris: s.paint, light: lightOf(s), lightPower: 22 };
    },
  },
  {
    id: 'minibus', name: 'minibus', classes: ['van'], lanes: 1, angles: 2, weight: 2, builds: 3,
    build(k, box, b, rng, skew) {
      const s = carSpec(box, 'minibus', rng, { height: box.H * 0.95, wheel: 0.4, load: b === 1 });
      k.tint = 1;
      const top = skewed(k, s, b === 2 ? 'backward' : 'forward', skew, box);
      k.tint = 0;
      return { top, debris: s.paint, light: lightOf(s), lightPower: 22 };
    },
  },
  {
    id: 'battle-van', name: 'battle van', classes: ['van'], lanes: 1, angles: 2, weight: 1, builds: 2,
    buildName: (b) => ['away', 'toward'][b],
    build(k, box, b, rng, skew) {
      const s = carSpec(box, b ? 'pickup' : 'van', rng, { battle: true, height: box.H * (b ? 0.7 : 0.78), wheel: 0.42, load: !!b, hazards: false, lights: 'on', len: box.L * 2 * 0.9, width: box.W * 2 * 0.8, lift: box.H * 0.16 });
      k.tint = 1;
      const top = skewed(k, s, b ? 'backward' : 'forward', skew, box);
      k.tint = 0;
      return { top: top + 0.2, debris: C.gunmetal, lightPower: 26 };
    },
  },
  {
    id: 'ambulance', name: 'ambulance', classes: ['van'], lanes: 1, angles: 2, weight: 1, builds: 2,
    build(k, box, b, rng, skew) {
      const s = carSpec(box, 'van', rng, { height: box.H * 0.97, wheel: 0.4, paint: FADED.offWhite, livery: 'ambulance', hazards: false, lights: 'on' });
      k.tint = 0.6;
      const top = skewed(k, s, b ? 'backward' : 'forward', skew, box);
      k.tint = 0;
      return { top, debris: FADED.offWhite, light: new THREE.Color(1, 0.3, 0.3), lightPower: 26 };
    },
  },
  {
    id: 'police-van', name: 'police van', classes: ['van'], lanes: 1, angles: 2, weight: 1, builds: 2,
    build(k, box, b, rng, skew) {
      const s = carSpec(box, 'van', rng, { height: box.H * 0.97, wheel: 0.4, paint: POLICE, livery: 'police', hazards: false, lights: 'on' });
      k.tint = 0.6;
      const top = skewed(k, s, b ? 'backward' : 'forward', skew, box);
      k.tint = 0;
      return { top, debris: POLICE, light: new THREE.Color(0.55, 0.66, 1.0), lightPower: 26 };
    },
  },
  {
    id: 'van-pileup', name: 'van and car pile-up', classes: ['van'], lanes: 2, weight: 1, builds: 2,
    build(k, box, b, rng) {
      const v = carSpec(box, b ? 'minibus' : 'van', rng, { height: box.H * 0.95, wheel: 0.4, damage: { dents: true, windows: true } });
      const c = carSpec({ L: 1.75, W: 0.72, H: 1.15 }, 'hatch', rng, { damage: { dents: true } });
      k.tint = 1;
      posed(k, v, 'forward', [0, 0, 0.2], -0.1);
      posed(k, c, 'roof', [COLUMN, 0, -0.8], 0.5);
      k.tint = 0;
      fire(k, [COLUMN * 0.55, 0.3, -0.3], 0.8);
      return { top: box.H, debris: v.paint, light: new THREE.Color(1, 0.42, 0.06), lightPower: 40 };
    },
  },
  {
    id: 'van-side-across', name: 'van on its side across two lanes', classes: ['van'], lanes: 2, tallness: 1.25, weight: 1, builds: 2,
    build(k, box, b, rng) {
      const s = carSpec(box, b ? 'minibus' : 'van', rng, { height: box.H * 0.95, wheel: 0.4, damage: { dents: true, windows: true } });
      k.tint = 1;
      // Lying on its side, slewed across both lanes (tipped over about its middle: posed on its side, it lay over the
      // left lane and the line, most of the right lane open).
      // Its roof or its underside toward the bikes, from the build's dice (question 600).
      const show: Show = range(rng, 0, 1) < 0.5 ? 'roof' : 'underside';
      const top = layAcross(k, 'side', 0.55, (kk) => void posed(kk, s, 'forward'), s.height, { show, boxL: box.L });
      k.tint = 0;
      return { top, debris: s.paint, lightPower: 26, note: SHOW_NOTES[show] };
    },
  },
  // Large: 37 to 43.
  {
    id: 'bus', name: 'bus', classes: ['truck'], lanes: 1, weight: 3, builds: 3,
    buildName: (b) => ['faded red', 'sun-bleached blue', 'burnt out'][b],
    build(k, box, b, rng) {
      k.tint = 1;
      truck(k, { kind: 'bus', len: box.L * 2, width: box.W * 2, height: box.H, paint: pick(rng, [FADED.dullRed, FADED.bleachedBlue, FADED.cream, FADED.sage, FADED.mustard, FADED.teal]), burnt: b === 2 });
      k.tint = 0;
      return { top: box.H, debris: FADED.dullRed, lightPower: 26 };
    },
  },
  {
    // A field of big hedgehogs staggered along the road (question 593): a mid piece of the military and war zone.
    id: 'hedgehog-field', name: 'field of anti-tank hedgehogs', classes: ['truck', 'heavy'], lanes: 1, weight: 1, builds: 2, stageOnly: true,
    buildName: (b) => ['three staggered', 'four, one tipped'][b],
    build(k, box, b) {
      const a = Math.min(box.W * 1.15, box.H * 0.6);
      const n = b ? 4 : 3;
      k.trim = 0.6;
      for (let i = 0; i < n; i++) {
        const z = -box.L * 0.75 + (i + 0.5) * (box.L * 1.5) / n;
        hedgehog(k, [(i % 2 ? 1 : -1) * box.W * 0.22, 0, z], a * range(k.seeds, 0.85, 1.0), range(k.seeds, 0, 2.1), { tipped: b === 1 && i === 2 });
      }
      for (let i = 0; i < 4; i++) k.bag([range(k.seeds, -box.W * 0.8, box.W * 0.8), 0, range(k.seeds, -box.L * 0.8, box.L * 0.8)], 0.4, 0x5a5040);
      for (const y of [0.4, 0.75]) k.cable([-box.W * 0.9, y, box.L * 0.7], [box.W * 0.9, y, box.L * 0.75], 0.15, 0.025, 0x6a6a70);
      k.lamp([0, box.H * 0.75, box.L * 0.72], 2, 0.2);
      k.trim = 1;
      return { top: box.H * 0.95, debris: C.gunmetal, lightPower: 26 };
    },
  },
  {
    id: 'box-truck', name: 'box truck', classes: ['truck'], lanes: 1, weight: 2, builds: 2,
    build(k, box, _b, rng) {
      k.tint = 1;
      truck(k, { kind: 'box', len: box.L * 2, width: box.W * 2, height: box.H, paint: pick(rng, [FADED.offWhite, FADED.sage, FADED.slate, FADED.dullRed, FADED.cream]) });
      k.tint = 0;
      return { top: box.H, debris: FADED.offWhite, lightPower: 24 };
    },
  },
  {
    id: 'refuse', name: 'refuse truck', classes: ['truck'], lanes: 1, weight: 1, builds: 1,
    build(k, box) {
      k.tint = 1;
      truck(k, { kind: 'refuse', len: box.L * 2, width: box.W * 2, height: box.H, paint: FADED.sage });
      k.tint = 0;
      return { top: box.H + 0.15, debris: FADED.sage, lightPower: 24 };
    },
  },
  {
    id: 'fire-engine', name: 'fire engine', classes: ['truck'], lanes: 1, weight: 1, builds: 1,
    build(k, box) {
      k.tint = 0.6;
      truck(k, { kind: 'fire', len: box.L * 2, width: box.W * 2, height: box.H, paint: FADED.dullRed });
      k.tint = 0;
      return { top: box.H, debris: FADED.dullRed, light: new THREE.Color(1, 0.3, 0.3), lightPower: 30 };
    },
  },
  {
    id: 'flatbed', name: 'container on a flatbed', classes: ['truck'], lanes: 1, weight: 2, builds: 2,
    build(k, box) {
      k.tint = 1;
      truck(k, { kind: 'flatbed', len: box.L * 2, width: box.W * 2, height: box.H, paint: FADED.slate });
      k.tint = 0;
      return { top: box.H, debris: FADED.rustBrown, lightPower: 24 };
    },
  },
  { id: 'robo-bus', name: 'derelict robo-bus', classes: ['truck'], lanes: 1, weight: 1, builds: 1, build: ladder('bus') },
  // Large: 47 to 61.
  {
    id: 'tanker', name: 'tanker', classes: ['heavy'], lanes: 1, weight: 2, builds: 2,
    build(k, box) {
      k.tint = 1;
      truck(k, { kind: 'tanker', len: box.L * 2, width: box.W * 2, height: box.H, paint: FADED.offWhite });
      k.tint = 0;
      return { top: box.H, debris: C.steel, lightPower: 30 };
    },
  },
  {
    id: 'artic', name: 'articulated lorry', classes: ['heavy'], lanes: 1, weight: 3, builds: 3,
    build(k, box, _b, rng) {
      k.tint = 1;
      truck(k, { kind: 'artic', len: box.L * 2, width: box.W * 2, height: box.H, paint: pick(rng, [FADED.dullRed, FADED.bleachedBlue, FADED.offWhite, FADED.teal, FADED.mustard]), burnt: false });
      k.tint = 0;
      return { top: box.H, debris: FADED.bleachedBlue, lightPower: 26 };
    },
  },
  {
    id: 'transporter', name: 'car transporter', classes: ['heavy'], lanes: 1, weight: 1, builds: 1,
    build(k, box) {
      k.tint = 1;
      truck(k, { kind: 'transporter', len: box.L * 2, width: box.W * 2, height: box.H, paint: FADED.slate });
      k.tint = 0;
      return { top: box.H, debris: C.gunmetal, lightPower: 26 };
    },
  },
  // The scouts (Ed, 2026-12-10, question 567: "small digitigrade biped, open frame, cockpit pod"), in the delivery mech's
  // place at 47 to 61 and among the trucks of 37 to 46.
  { id: 'scout-heavy', name: 'scout mech', classes: ['heavy'], lanes: 1, weight: 1, builds: 3, buildName: SCOUT_BUILDS, tallness: SCOUT * 1.15, build: (k, box, b, rng) => scoutOf(k, box.H * SCOUT, b, rng) },
  { id: 'scout-truck', name: 'scout mech', classes: ['truck'], lanes: 1, weight: 1, builds: 3, buildName: SCOUT_BUILDS, tallness: SCOUT * 1.15, build: (k, box, b, rng) => scoutOf(k, box.H * SCOUT, b, rng) },
  { id: 'ovoid-heavy', name: 'egg walker scout', classes: ['heavy'], lanes: 1, weight: 1, builds: 3, buildName: SCOUT_BUILDS, tallness: SCOUT * 1.15, build: (k, box, b, rng) => ovoidOf(k, box.H * SCOUT, b, rng) },
  {
    id: 'old-tanker', name: 'leaking hydrogen tanker', classes: ['heavy'], lanes: 1, weight: 1, builds: 1,
    build(k, box, b, rng, skew) {
      const out = ladder('tanker')(k, box, b, rng, skew);
      return out;
    },
  },
  {
    id: 'tank', name: 'abandoned tank', classes: ['truck', 'heavy'], lanes: 2, weight: 1, builds: 2,
    build(k, box, b) {
      tank(k, [COLUMN / 2, 0, 0], Math.min(box.L * 2, 7.5), COLUMN + box.W * 1.6, box.H * 0.95, b ? 0.12 : -0.1, b === 1);
      return { top: box.H, debris: 0x4e5636, lightPower: 26 };
    },
  },
  {
    id: 'armoured-car', name: 'six-wheeled armoured car', classes: ['truck', 'heavy'], lanes: 2, weight: 1, builds: 2,
    build(k, box, b, rng) {
      inLivery(k, rng, Math.min(box.L * 2 * 0.9, 6.0), () => armouredCar(k, [COLUMN / 2, 0, 0], Math.min(box.L * 2 * 0.9, 6.0), COLUMN + box.W * 1.0, box.H * 0.95, b ? 0.35 : -0.3));
      return { top: box.H, debris: 0x4e5636, lightPower: 24 };
    },
  },
  {
    id: 'apc', name: 'armoured personnel carrier', classes: ['truck', 'heavy'], lanes: 2, weight: 1, builds: 1,
    build(k, box, _b, rng) {
      inLivery(k, rng, box.L * 2 * 0.9, () => apc(k, [COLUMN / 2, 0, 0], box.L * 2 * 0.9, COLUMN + box.W * 1.5, box.H * 0.95, 0.15));
      return { top: box.H, debris: 0x4e5636, lightPower: 24 };
    },
  },
  {
    id: 'jackknife', name: 'jackknifed lorry', classes: ['heavy'], lanes: 2, weight: 1, builds: 1,
    build(k, box) {
      k.tint = 1;
      // The trailer slewed across both lanes, the cab folded back against it.
      k.frame([COLUMN * 0.55, 0, box.L * 0.25], [0, 0.42, 0], 1, () => {
        truck(k, { kind: 'artic', len: box.L * 1.5, width: box.W * 2 * 0.95, height: box.H, paint: FADED.dullRed });
      });
      k.frame([-0.1, 0, -box.L * 0.6], [0, -0.9, 0], 1, () => {
        truck(k, { kind: 'box', len: 3.6, width: box.W * 1.9, height: box.H * 0.75, paint: FADED.offWhite });
      });
      k.tint = 0;
      return { top: box.H, debris: FADED.dullRed, lightPower: 30 };
    },
  },
  {
    id: 'launcher', name: 'missile launcher', classes: ['heavy'], lanes: 2, weight: 1, builds: 1,
    build(k, box, _b, rng) {
      inLivery(k, rng, box.L * 2 * 0.95, () => launcher(k, [COLUMN / 2, 0, 0], box.L * 2 * 0.95, COLUMN + box.W * 1.4, box.H * 0.95, -0.12));
      return { top: box.H, debris: 0x4e5636, lightPower: 26 };
    },
  },
  // Huge: two-lane.
  {
    id: 'scaffold', name: 'collapsed scaffolding', classes: ['huge', 'industry'], lanes: 2, weight: 1, builds: 1, tallness: 1.55,
    build(k) {
      collapsedScaffold(k, -1.1, COLUMN + 1.1, 6.0, 6.0);
      return { top: 6.0, debris: C.steel, lightPower: 40 };
    },
  },
  {
    id: 'gantry', name: 'fallen gantry', classes: ['huge', 'industry'], lanes: 2, weight: 1, builds: 1,
    build(k) {
      fallenGantry(k, -1.0, COLUMN + 1.0, 5.0, 4.5);
      return { top: 4.5, debris: C.steel, lightPower: 40 };
    },
  },
  ...LONG_DIAGONAL,
  ...TANKS,
  ...MACHINES,
];

/** The ladder's cylinder, reused. */
const BUILDERS_CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
