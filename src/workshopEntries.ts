/**
 * The workshop's list of models (nightf.actor/workshop; Ed, 2026-12-11, question 602), and how and where each appears in
 * the game. No DOM and no drawing: the list is built from the game's own catalogue (src/render/obstacleCatalogue.ts),
 * the bike ladder and the tuning, so it always matches the live game; src/workshop.ts draws it. Every fact shown is
 * derived here from the catalogue, the tuning, the stages' tables and the default obstacle mix, never hand-written
 * per model, so a change to the game changes the workshop with it (test/workshop.test.ts holds it to that).
 */
import { CATALOGUE, GIANTS, MECH_VARIANTS, WALKER_VARIANTS, ROADSIDE_MECH, RUNNING_CARS, variantsFor, HUGE_VARIATIONS, type Variant } from './render/obstacleCatalogue';
import { BARRICADES, BARRICADE_NAMES, type Barricade } from './render/obstacleKit';
import { ERAS, LADDER, type Era } from './render/bikeLadder';
import { MECH_DESIGNS } from './render/mechs';
import { CLASS_NAMES, hugeKind, type SizeClass } from './sim/sizeClasses';
import { STAGE_CLASSES, STAGE_NAMES, STAGE_VARIANTS, STAGES, TIERS, type Stage, type Tier } from './sim/stages';
import { tuning } from './sim/tuning';
import { DEFAULT_SET } from './obstacleMix';
import { nthPrime, primeIndex } from './sim/primes';

/** What a workshop entry shows. */
export type Subject =
  | { type: 'variant'; variant: Variant; cls: SizeClass; running?: boolean }
  | { type: 'huge'; level: number }
  | { type: 'wall'; design: Barricade }
  | { type: 'bike'; era: Era; enemy: boolean }
  | { type: 'crystal' };

/** The crystal tree's builds: how many levels of branches (the most it is planted with first). */
export const CRYSTAL_LEVELS = [6, 5, 4];

export interface Facts {
  /** label and text, in order */
  rows: [string, string][];
  /** set when this build no longer appears in new runs: why */
  gone?: string;
  /** a plain note shown above the facts (garage-only views and the like) */
  note?: string;
  /** a garage view, worn by nothing on the road */
  view?: boolean;
  /** URL switches of the game that show it in play (DEVELOPING.md), each with what it does */
  switches: [string, string][];
}

export interface Entry {
  /** stable across builds of the game: the comments are saved under it */
  key: string;
  group: string;
  name: string;
  /** the game's own id for it */
  id: string;
  builds: number;
  buildName(b: number): string;
  subject: Subject;
  facts(b: number): Facts;
  /** whether some build of it appears in new runs ('play'), none does ('gone'), or it is a view only, never on the road ('view') */
  status: 'play' | 'gone' | 'view';
}

const pct = (x: number): string => `${Math.round(x * 1000) / 10}%`;
const num = (n: number): string => n.toLocaleString('en-GB');
const LANES = ['', 'one lane', 'two lanes', 'three lanes', 'four lanes', 'five lanes'];

/** The default obstacle mix's stages (Spread): where each begins, powers of ten. */
const STAGE_FROM = DEFAULT_SET.options.stageFrom;
const STAGES_ON = DEFAULT_SET.options.stages;
/** The numbers each stage covers on the default mix, in words. */
export function stageRange(stage: Stage): string {
  const i = STAGES.indexOf(stage);
  const lo = i === 0 ? 0 : 10 ** STAGE_FROM[i - 1];
  const hi = i < 3 ? 10 ** STAGE_FROM[i] : 1e10;
  return i === 0 ? `below ${num(hi)}` : `${num(lo)} to ${num(hi)}`;
}
const TIER_WORDS: Record<Tier, string> = { small: 'its small things (far below your number)', mid: 'its mid things (somewhat below)', heavy: 'its heavies (just above your number)', giant: 'its giants (far above)' };

/**
 * The variants a class draws in a stage (as `pickVariant` does with `stage` given), with their weights; on Classic (no
 * stage) every variant of the class and lanes but the stage-only ones.
 */
export function poolFor(cls: SizeClass, lanes: number, arch: boolean, diagonal: boolean, stage?: Stage): Variant[] {
  if (lanes > 4) return [];
  let list = variantsFor(cls, lanes as 1 | 2 | 3 | 4, arch && lanes === 3, diagonal);
  const only = stage ? STAGE_VARIANTS[stage]?.[cls] : undefined;
  list = list.filter((v) => !v.stageOnly || !!only?.includes(v.id));
  if (only) {
    const mine = list.filter((v) => only.includes(v.id));
    if (mine.length) list = mine;
  }
  return list;
}

/** A variant's share of its pool, or 0 if it is not in it. */
function shareIn(v: Variant, pool: Variant[]): number {
  if (!pool.includes(v)) return 0;
  const total = pool.reduce((n, x) => n + x.weight, 0);
  return total > 0 ? v.weight / total : 0;
}

/** Where a variant of a class is drawn on the default mix (by stage): each stage and tier, and its share there. */
function stageRows(v: Variant, cls: SizeClass): { text: string; any: boolean } {
  const parts: string[] = [];
  for (const stage of STAGES) {
    const tiers = TIERS.filter((t) => STAGE_CLASSES[stage][t].some(([c]) => c === cls));
    if (!tiers.length) continue;
    const share = shareIn(v, poolFor(cls, v.lanes, !!v.arch, !!v.diagonal, stage));
    if (!share) continue;
    const of = tiers.map((t) => {
      const list = STAGE_CLASSES[stage][t];
      const w = list.find(([c]) => c === cls)![1] / list.reduce((n, [, x]) => n + x, 0);
      return `${TIER_WORDS[t]}, ${pct(w)} of them ${CLASS_NAMES[cls].split(' (')[0]}`;
    });
    parts.push(`${STAGE_NAMES[stage]} (${stageRange(stage)}): ${of.join('; ')}; ${pct(share)} of those`);
  }
  return { text: parts.join('. '), any: parts.length > 0 };
}

const FOOT_DOES = ['stomps on the left', 'stomps on the right', 'lifts on the left', 'lifts on the right'];
/** A foot build's moving foot (0 to 3 standing, 4 to 11 walking with a foot moving, 12 and 13 walking only). */
const footOf = (b: number) => (b >= 12 ? undefined : { stomp: b % 4 < 2, right: b % 2 === 1 });
const walkOf = (b: number): 'toward' | 'away' | undefined => (b < 4 ? undefined : b < 8 || b === 12 ? 'toward' : 'away');

const CONCEPTS = ['bastion', 'hunker', 'ovoid', 'hunch', 'stilt'];
const isMechDesign = (id: string) => id.startsWith('mech-');

/** What a variant does, from its built model's flags (passed in: building is the drawing's job). */
export interface Built {
  moves?: boolean;
  flickers?: boolean;
  fight?: boolean;
  beacons?: boolean;
  bomp?: boolean;
}

function variantFacts(v: Variant, cls: SizeClass, b: number, built: Built, running = false): Facts {
  const rows: [string, string][] = [];
  const switches: [string, string][] = [];
  let gone: string | undefined;
  let note: string | undefined;
  let view = false;
  const base = b % v.builds;
  const angle = Math.floor(b / v.builds);
  rows.push(['Class', `${CLASS_NAMES[cls]}`]);
  rows.push(['Lanes', `${LANES[v.lanes]}${v.arch ? ', an arch: its middle lane a lit passage, open' : ''}${v.diagonal ? ', lying on a diagonal across them at full size' : ''}`]);
  if (v.angles && v.angles > 1) rows.push(['Angles', angle ? `this build is turned (angle class ${angle} of ${v.angles - 1}); straight and turned builds are picked alike` : `straight; it also comes turned (${v.angles - 1} classes of turn)`]);

  const garageOnly = v.weight === 0 && !v.foot && !GIANTS.includes(v);
  if (running) {
    const share = shareIn(v, RUNNING_CARS);
    rows.push(['How often', `a running car: ${pct(tuning.carTraffic)} of the things drawn as cars drive (carTraffic), and ${pct(share)} of those wear this (weight ${v.weight})`]);
    rows.push(['Where', 'wherever a car is drawn: by its prime (17, 19) on Classic, and by stage on the default mix (Spread)']);
    switches.push(['?traffic=often', 'every car a running car']);
  } else if (isMechDesign(v.id)) {
    const design = v.id.slice(5);
    view = true;
    note = 'A garage view of one of the six heavy mech designs. In play, the heavy mechs (titans, one lane) and the line mechs pick a design by the obstacle\'s id, and the line mechs are assembled from the designs\' parts.';
    rows.push(['How often', `one design in ${MECH_DESIGNS.length}`]);
    switches.push([`?mech=${design}`, 'every heavy mech this design'], ['&mechface=toward', 'every heavy mech facing you']);
  } else if (v === ROADSIDE_MECH) {
    note = 'Beside the road, not in it: drawing only, never in the rules.';
    rows.push(['Where', 'the roadside scenes (a mech, a pair, two fighting), placed by a hash of the place where the roadside is free']);
    switches.push(['?roadside=often', 'more mechs beside the road'], ['?roadscene=pair', 'every roadside scene that kind']);
  } else if (GIANTS.includes(v)) {
    rows.push(['How often', `${pct(tuning.mechGiants)} of the colossi become a giant mech (mechGiants), three, four or five lanes wide, a third each wanted; ${base === 9 ? 'three in ten of the standing ones stand on tracks (this build)' : 'the build is its gait'}`]);
    rows.push(['Where', `colossi: the huge band (211 and up) on Classic; on the default mix the war zone's giants (${stageRange('warzone')})`]);
    switches.push([`?giant=near&giantlanes=${v.lanes}${base < 9 ? `&gait=${base}` : ''}`, 'this giant mech 300 m ahead']);
  } else if (v.foot) {
    const walk = walkOf(base);
    const foot = footOf(base);
    if (!walk) gone = `Standing with a moving foot and spinning beacons: no longer in new runs (tuning.mechStandFoot ${tuning.mechStandFoot}; since rules 19 only a walking mech has a moving foot). Replays of older runs still show it.`;
    const hunch = v.id.startsWith('hunch');
    rows.push(['How often', `a two-lane mech piece of the ${CLASS_NAMES[cls].split(' (')[0]}: ${pct(tuning.mechWalk)} of them walk (mechWalk); ${hunch ? 'a third' : 'two thirds'} of those wear the ${hunch ? 'hunchback' : 'siege mech'}, by the piece's dice`]);
    if (walk) rows.push(['Walks', `${walk === 'toward' ? 'toward you' : 'away from you'} at ${tuning.mechWalkSpeed} m/s, at most ${tuning.mechWalkReach} m, halting as its foot makes its last move`]);
    if (foot) rows.push(['Foot', `${FOOT_DOES[base % 4]} as the bikes come (${tuning.footLead} s ahead): ${foot.stomp ? 'a stomp closes the lane under it (mechStomp)' : 'a lift opens the lane under it (mechLift)'}`]);
    if (walk) switches.push(foot ? [`?${foot.stomp ? 'stomp' : 'lift'}=near${walk === 'away' ? '&walk=away' : ''}`, `a two-lane titan 300 m ahead whose foot ${foot.stomp ? 'stomps' : 'lifts'}, walking ${walk === 'away' ? 'away' : 'toward you'}`] : ['?walk=often', 'every two-lane mech piece that can walks']);
  } else if (WALKER_VARIANTS.includes(v)) {
    view = true;
    note = 'A garage view of the walkers (Ed, 2026-12-12, questions 607 and 608: every mech spans two to five lanes, giant walkers on legs or giant tracks), every build of a lane count. On the road (rules 22) they are the two-lane mechs, the three-lane arches and the giant mechs. The design (brawler, lancer, track walker), its faction and which way it faces come from the dice.';
    switches.push(['?walker=lancer', 'every walker this design (brawler, lancer, tracker)']);
  } else if (garageOnly) {
    view = true;
    note = 'A garage view: worn by nothing on the road.';
  } else {
    const classic = shareIn(v, poolFor(cls, v.lanes, !!v.arch, !!v.diagonal));
    const how: string[] = [];
    if (classic) how.push(`${pct(classic)} of the ${['', 'one', 'two', 'three', 'four', 'five'][v.lanes]}-lane pieces drawn as ${CLASS_NAMES[cls].split(' (')[0]} (weight ${v.weight} of ${poolFor(cls, v.lanes, !!v.arch, !!v.diagonal).reduce((n, x) => n + x.weight, 0)})`);
    if (v.lanes === 3 && cls === 'titan') how.push(v.arch ? `an arch: ${pct(tuning.titanArches)} of the three-lane titans (titanArches)` : `a titan spans three lanes ${pct(tuning.threeLaneChance)} of the time it can (threeLaneChance)${tuning.titanArches ? `, ${pct(1 - tuning.titanArches)} of those solid` : ''}`);
    if (v.diagonal) how.push(v.lanes === 2 ? `${pct(tuning.diagonalPairs)} of the two-lane large pieces lie on a diagonal (diagonalPairs)` : `a large thing lies across ${LANES[v.lanes].split(' ')[0]} lanes ${pct(tuning.wideVehicles)} of the time it can (wideVehicles)${v.lanes === 4 ? `, four lanes ${pct(tuning.wideFour)} of those (wideFour)` : ''}`);
    if (cls === 'industry' && v.lanes === 1) how.push(`on Classic ${pct(tuning.industryShare)} of the one-lane things of 67 to 97 are machines (industryShare)`);
    if (cls === 'colossus') how.push(`from 211 every thing is a colossus (hugeVehicles ${tuning.hugeVehicles})`);
    if (how.length) rows.push(['How often', how.join('; ')]);
    const st = stageRows(v, cls);
    const classicWhere = cls === 'colossus' ? 'the huge band, 211 and up' : CLASS_NAMES[cls].replace(/^[^(]*\(|\)$/g, '');
    if (cls === 'huge') rows.push(['Where', 'with the big machines off (?machines=0): a two-lane piece of 67 and up']);
    else rows.push(['Where', `${classic ? `on Classic, by its prime: ${classicWhere}` : 'never on Classic'}. ${STAGES_ON ? `On the default mix (Spread), by stage: ${st.any ? st.text : 'no stage draws it'}` : ''}`]);
    if (v.stageOnly) rows.push(['Stage only', `worn only where a stage names it: ${STAGES.filter((s) => STAGE_VARIANTS[s]?.[cls]?.includes(v.id)).map((s) => STAGE_NAMES[s]).join(' and ') || 'none'}`]);
    if (cls === 'huge') gone = `The old huge class: with the big machines (67 to 199) and every thing from 211 a colossus (hugeVehicles ${tuning.hugeVehicles}), nothing is drawn as it in new runs (only with ?machines=0).`;
    else if (!classic && !st.any) gone = 'Not drawn in new runs: no pool picks it on Classic or on the default mix.';
    if (v.diagonal) switches.push(['?longwreck=often', 'every long vehicle that can lies on a diagonal']);
    if (v.arch) switches.push(['?trio=often&arch=often', 'every titan that can spans three lanes, every one an arch']);
    else if (v.lanes === 3 && cls === 'titan') switches.push(['?trio=often&arch=0', 'every titan that can spans three lanes, none an arch']);
    const concept = CONCEPTS.find((c) => v.id.startsWith(c));
    if (concept) switches.push([`?concept=${concept}`, 'this concept wherever it can come']);
    if (v.id === 'war-mech' || v.id === 'line-mech') switches.push(['?mech=bulwark', 'every heavy mech one design (bulwark, longbow, stevedore, warden, brute, hailstorm)']);
    if (v.id.includes('tracks')) switches.push(['?mechbase=tracks', 'every standing two-lane siege mech and hunchback on tracks']);
  }
  const does: string[] = [];
  if (built.moves) does.push('idle motion (turrets, guns, legs, torso, radar…)');
  if (built.flickers) does.push('burning: flames and a flickering light');
  if (built.beacons) does.push('spinning warning beacons');
  if (built.bomp) does.push('goes "bomp" when smashed');
  if (built.fight && v.lanes === 1 && !running) {
    does.push(`can fight a neighbour of its class as you pass (duelPairs ${pct(tuning.duelPairs)} of lone one-lane big machines get one)`);
    switches.push(['?pairs=often', 'every lone big machine that can is given an opponent'], ['?duel=often', 'every pair that can fight fights']);
  }
  if (running) does.push('drives your way, indicates before changing lane');
  if (does.length) rows.push(['Does', does.join('; ')]);
  if (v.buildName) rows.push(['Build', `${base + 1} of ${v.builds}: ${v.buildName(base)}`]);
  return { rows, switches, gone, note, view };
}

/** The huge ladder's facts (the old ladder from 67, and the spires). */
function hugeFacts(level: number): Facts {
  const kind = hugeKind(level);
  const rows: [string, string][] = [['Prime', `${level}: the huge ladder's ${kind}`]];
  let gone: string | undefined;
  if (kind === 'spire') {
    gone = `Spires: no longer in new runs; from 211 every thing is a colossus (hugeVehicles ${tuning.hugeVehicles}).`;
  } else {
    rows.push(['Where', `Classic only: the one-lane things of 67 to 97 that are not machines (${pct(1 - tuning.industryShare)}, 1 − industryShare). The default mix (Spread) draws by stage, and no stage draws the huge ladder.`]);
    if (STAGES_ON) gone = 'Not in new runs on the default mix (Spread draws by stage, and no stage draws the huge ladder); only on Classic (?set=classic).';
  }
  return { rows, gone, switches: kind === 'spire' ? [] : [['?set=classic', 'the Classic obstacle mix']] };
}

function wallFacts(design: Barricade, b: number): Facts {
  return {
    rows: [
      ['What', `a smash wall built as ${BARRICADE_NAMES[design]}: the road filled with small primes; swipe to a number whose every prime is bigger`],
      ['How often', `one of ${BARRICADES.length} barricades, picked by the wall's id`],
      ['Build', b === 0 ? 'every lane the wall\'s small prime (every lane is the gate)' : 'mixed: big pieces either side of a gate one or two lanes wide'],
    ],
    switches: b === 0 ? [['?wall=near', 'a smash wall of 2s 150 m ahead (near3, near5…)']] : [['?wall=mixed', 'a mixed wall ahead']],
  };
}

/** The bikes' primes, a prime of each size family and on up (the builds of a bike entry). */
export const BIKE_PRIMES = [2, 3, 5, 7, 13, 17, 23, 29, 41, 97, 997, 999_983, 1_000_000_007, 1_000_000_000_039];

function eraRange(era: Era): string {
  if (era === 'figure') return '10,000,000,000 and up: hyperspace, the riders as figures of light';
  const i = ERAS.findIndex((e) => e.era === era);
  const next = ERAS[i + 1]?.from ?? 1e10;
  return `${num(ERAS[i].from)} to ${num(next)} (your whole number; every bike of the formation shares the era)`;
}
function familyOf(p: number): string {
  let c = LADDER[0];
  for (const l of LADDER.slice(0, 5)) if (p >= l.from) c = l;
  return `${c.name}: ${c.blurb}`;
}

function bikeFacts(era: Era, enemy: boolean, b: number): Facts {
  const p = BIKE_PRIMES[b];
  return {
    rows: [
      ['Prime', `${num(p)}: its size family and size come from the prime (smashing power)`],
      ['Family', familyOf(p)],
      ['Era', eraRange(era)],
      ['Who', enemy ? 'an enemy rider: travels your way more slowly and indicates before changing lane; rides the formation\'s era' : 'one of your bikes: one per prime factor of your number'],
    ],
    switches: [],
  };
}

const ERA_NAME = (era: Era) => ERAS.find((e) => e.era === era)?.name ?? 'figure of light (hyperspace)';

/** A group's place in the picker, by size class. */
const CLASS_ORDER: SizeClass[] = ['cone', 'tyres', 'barrel', 'wreck', 'skip', 'car', 'van', 'truck', 'heavy', 'industry', 'war', 'titan', 'colossus', 'huge'];
const GROUP_OF: Record<string, string> = {
  cone: 'Tiny (2, 3, 5)', tyres: 'Tiny (2, 3, 5)', barrel: 'Tiny (2, 3, 5)', wreck: 'Wrecks (7)', skip: 'Small (11, 13)', car: 'Cars (17, 19)', van: 'Vans (23 to 31)',
  truck: 'Large (37 to 61)', heavy: 'Large (37 to 61)', industry: 'Heavy industry: scouts, siege mechs, tanks (67 to 97)', war: 'War machines (101 to 139)', titan: 'Titans and siege mechs (149 to 199)', colossus: 'Colossi and giant mechs (211 up)', huge: 'Huge, the old class (67 up)',
};

/** Every model the workshop shows, in the picker's order. */
export function workshopEntries(built: (v: Variant, b: number, cls: SizeClass) => Built = () => ({})): Entry[] {
  const out: Entry[] = [];
  const variant = (v: Variant, cls: SizeClass, group: string, running = false): void => {
    const builds = v.builds * (v.angles ?? 1);
    const facts = (b: number) => variantFacts(v, cls, b, built(v, b, cls), running);
    const probe = Array.from({ length: Math.min(builds, 16) }, (_, b) => variantFacts(v, cls, b, {}, running));
    const status = probe.some((f) => !f.gone && !f.view) ? 'play' : probe.some((f) => f.view) ? 'view' : 'gone';
    out.push({
      key: `${running ? 'running' : 'obstacle'}:${v.id}@${cls}`, group, name: v.name, id: v.id, builds, subject: { type: 'variant', variant: v, cls, running },
      buildName: (b) => {
        const base = b % v.builds;
        const angle = Math.floor(b / v.builds);
        return `${v.buildName ? v.buildName(base) : v.builds > 1 ? `build ${base + 1}` : 'the build'}${angle ? `, turned (class ${angle})` : ''}`;
      },
      facts, status,
    });
  };
  for (const cls of CLASS_ORDER) {
    for (const v of CATALOGUE) if (v.classes.includes(cls)) variant(v, cls, GROUP_OF[cls]);
    if (cls === 'car') for (const v of RUNNING_CARS) variant(v, 'car', 'Running cars (traffic)', true);
  }
  for (const v of MECH_VARIANTS) variant(v, 'titan', 'Heavy mech designs (garage views)');
  for (const v of WALKER_VARIANTS) variant(v, v.classes[0], 'Walkers, two to five lanes (garage views)');
  variant(ROADSIDE_MECH, 'titan', 'Beside the road');
  for (const design of BARRICADES) {
    out.push({
      key: `wall:${design}`, group: 'Smash walls', name: `smash wall: ${BARRICADE_NAMES[design]}`, id: design, builds: 2, subject: { type: 'wall', design },
      buildName: (b) => (b ? 'mixed, round a gate' : 'all small primes'), facts: (b) => wallFacts(design, b), status: 'play',
    });
  }
  for (let i = primeIndex(67); nthPrime(i) < 100; i++) {
    const level = nthPrime(i);
    out.push({
      key: `huge:${level}`, group: 'The huge ladder (Classic)', name: `${hugeKind(level)} (${level})`, id: `huge-${level}`, builds: HUGE_VARIATIONS, subject: { type: 'huge', level },
      buildName: (b) => `variation ${b + 1} of ${HUGE_VARIATIONS}`, facts: () => hugeFacts(level), status: STAGES_ON ? 'gone' : 'play',
    });
  }
  out.push({
    key: 'huge:211', group: 'The huge ladder (Classic)', name: 'spire (211 up)', id: 'huge-spire', builds: HUGE_VARIATIONS, subject: { type: 'huge', level: 211 },
    buildName: (b) => `variation ${b + 1} of ${HUGE_VARIATIONS}`, facts: () => hugeFacts(211), status: 'gone',
  });
  const eras: Era[] = [...ERAS.map((e) => e.era), 'figure'];
  for (const enemy of [false, true]) for (const era of eras) {
    if (enemy && era === 'figure') continue;
    out.push({
      key: `${enemy ? 'rider' : 'bike'}:${era}`, group: enemy ? 'Enemy riders, by era' : 'Your bikes, by era', name: enemy ? `enemy rider, ${ERA_NAME(era)}` : ERA_NAME(era), id: era,
      builds: BIKE_PRIMES.length, subject: { type: 'bike', era, enemy }, buildName: (b) => `${num(BIKE_PRIMES[b])}`, facts: (b) => bikeFacts(era, enemy, b), status: 'play',
    });
  }
  out.push({
    key: 'scenery:crystal-tree', group: 'Hyperspace scenery', name: 'crystal tree', id: 'crystal-tree', builds: CRYSTAL_LEVELS.length, subject: { type: 'crystal' },
    buildName: (b) => `${CRYSTAL_LEVELS[b]} levels, growing over and over`,
    facts: (b) => ({
      note: 'In hyperspace, beside the road: built first here and on the test page (/crystals.html) to judge the growth and the glass, then set in place in hyperspace (Ed, 2026-12-12, question 617).',
      rows: [
        ['What', 'A fractal tree of dichroic glass that grows out of the ground as the bikes come towards it, its roots spreading under the surface (docs/LOOK.md, Crystal trees).'],
        ['Levels', `${CRYSTAL_LEVELS[b]}: ${CRYSTAL_LEVELS[b] === 6 ? 'planted when the bikes take 9 s or more to reach it' : 'planted when the bikes are faster'}; none are planted towards the starfield.`],
        ['Dice', 'Each roll is another seed: another tree, its shape, size and colours picked from the ranges.'],
      ],
      switches: [['?crystals', 'the trees\' panel in play (with &arches=1&autopilot&hyperspace=near&score=10000000019; trees grow only with arches)'], ['?crystals=0', 'no trees']],
    }),
    status: 'play',
  });
  return out;
}
