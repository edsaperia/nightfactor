/**
 * The look's settings: what the drawing does and how strongly (bloom, trails, the lane peel, the jump, the
 * obstacles' light and much more). URL switches (main.ts) and the debug panel set them; src/render/view.ts and
 * the rest of the drawing read them.
 */
import { OBSTACLE_LIGHT_DEFAULTS, OBSTACLE_WHITE_CAP } from './obstacles';
import { CALM } from './calmLane';
import { ORGANIC, PEEL } from './peel';
import { MASS } from './laneMass';

export const look = {
  /** the crystal trees in hyperspace (Ed, 2026-12-12: "great - ship it"; ?crystals=0 off; src/render/grove.ts) */
  crystals: true,
  /** the nearest riders in the sculpted bodies, as rigid pieces (Ed, 2026-12-08, question 487; ?bodies=0 off; src/render/gameBodies.ts) */
  riderBodies: true,
  bloomStrength: 0.42,
  bloomRadius: 0.5,
  bloomThreshold: 1.0,
  exposure: 1.0,
  trailLength: 11,
  shake: 1,
  /** the camera's jolt on a mech's heavy footfall (Ed, 2026-12-13; `?shake=`, 0 to 1): 0 none */
  footShake: 1,
  /** the sky reflected in the river water (Ed, 2026-12-15, question 655; `?riversky=`, 0 to 1): 0 the water as before */
  riverSky: 1,
  /** felled mechs seen falling (Ed, 2026-12-15, question 659; `?mechfall=`, 0 to 1): the share first seen standing, shot and toppling; 0 all already down */
  mechFall: 1,
  /** scenery mechs beside the road or far off now and then hit and falling (Ed, 2026-12-15, question 659; `?scenefall=`): 0 none, 1 the usual, up to 4 */
  sceneFall: 1,
  /**
   * The bloom from quarter resolution instead of half (question 657, fix 4: on a weak GPU bloom costs far more than the
   * reflection). Set by the quality ladder; `?bloom=lite` or `?bloom=full` pins it.
   */
  bloomLite: false,
  /**
   * whether the quality ladder has its light-bloom steps (qualityLadder.ts ladderFor). Not on iPhones, iPads and Safari
   * (Ed, 2026-12-20, question 710: "Drop them now"): there they measured slower than full bloom. `?applebloom=lite` keeps them.
   */
  ladderLiteBloom: true,
  /** wet-road reflection strength; 0 = dry */
  wet: 0.6,
  /** edge streaking at speed, colour fringing, corner darkening, film grain */
  rush: 1,
  /**
   * Fewer lens reads where the speed streak is short (Ed, 2026-12-13: "Merge and activate #415, #417 and #419 (not opt
   * in)"; docs/PHONE-PERFORMANCE.md). Chosen when the lens pass is made, before shader warm-up. `?streak=full` for the
   * five reads everywhere, as before.
   */
  adaptiveStreak: true,
  fringe: 1,
  /**
   * Your riders' chromatic aberration as they reform in hyperspace (Ed, 2026-12-12; `?ca=0` off): how strong (1 the
   * default: red and blue each about a rider's width off at the start, settling over CA.settle seconds).
   */
  ca: 1,
  /**
   * The riders of light cross lanes with the rules' line, with none of the bikes' trailing, drift, arc or lean (Ed,
   * 2026-12-13; laneHop.ts; `?hop=0` they move as the bikes do), and how strong the reform split is on each lane crossed
   * (a share of look.ca's; `?hopsplit=`).
   */
  hop: 1,
  hopSplit: 0.5,
  /**
   * A count-in of polygons before each arch, as many shapes as the arch has lanes, the arch its last (Ed, 2026-12-13;
   * rings.ts archPolySides). On for everyone (Ed, 2026-12-14: "They're good, make them default"); `?polys=0` off.
   */
  polys: 1,
  /** trees off the road: their light, times this, and below 1 their points unlit (grove.ts groveDim; `?treedim=0.35`) */
  treeDim: 1,
  vignette: 1,
  grain: 1,
  /**
   * Depth of field: the far city slightly soft, the lead bike in focus. 0 = off. The road ahead,
   * out to `dofClear` metres, and the floating numbers are never blurred. Off by default: Ed wants
   * no blur in the distance (2026-12-06); kept as a debug slider.
   */
  dof: 0,
  /** never blurred out to this distance ahead (metres): as far as the road is read */
  dofClear: 110,
  /**
   * Focus pulls on events: to the obstacle just passed on a near miss, out to the city below on the
   * crane-up at the top of a climb. 0 = the focus stays on the lead bike. Needs `dof`.
   */
  focusPull: 1,
  /** widescreen flares: thin horizontal streaks from bright lights, in their own colour. 0 = off. None in hyperspace (Ed, 2026-12-09) */
  flare: 0.35,
  /**
   * 3 = everything, 2 = no reflections, 1 = also no lens pass (nor its depth of field and
   * flares), 0 = also lower
   * resolution. Drops by itself if the frame rate is poor.
   */
  quality: 3,
  autoQuality: true,
  /**
   * How hard the picture is sharpened when drawn below 1x (the quality ladder's lowest levels: question 665), 0 to 1: a
   * contrast-adaptive sharpen (after AMD's CAS) in the output pass, as the picture is drawn, before the browser stretches it.
   */
  upscaleSharpen: 0.6,
  /** ?scale=0.75: the picture drawn at this share of the window's CSS pixels, pinned (0 = the ladder's or the screen's) */
  renderScale: 0,
  /**
   * Wet-road target as a fraction of each scene dimension: a third (Ed, 2026-12-13, activating #415 for everyone).
   * `?mirror=half` for half, as before.
   */
  mirrorScale: 1 / 3,
  /** how strongly the road curves and rolls in the distance; 0 = dead straight */
  bend: 1,
  /**
   * How uneven the lane markings and street furniture are: worn paint, varied spacing, the odd
   * dead lamp. 0 = perfectly regular, as the road used to be.
   */
  uneven: 1,
  /**
   * Asphalt relief from the colour sample's screen-space derivatives instead of three more reads (Ed, 2026-12-13,
   * activating #419 for everyone). Chosen when the world is built, before warm-up. `?asphalt=texture` for the old reads.
   */
  asphaltGradient: true,
  /**
   * How much obstacles stand out: edge hyperspace, chevrons and a rim in the palette's hazard colour,
   * brighter bodies, and drawn taller and a little wider (the rules' sizes do not change).
   * 0 = the look before it.
   */
  hazard: 1,
  /**
   * How calm the hazard look is (Ed, 2026-12-09, question 539; HAZARD_CALM in obstacles.ts): 1 = only the highlights
   * (edge strips and rim) at about half far off, fading out from 120 m to 50 m, so close up an obstacle shows its own
   * paint and lights; the smash wall's panel likewise. 0 = the full hazard look as before.
   */
  hazardCalm: 1,
  /**
   * Seeing the obstacles (Ed, 2026-12-12; OBSTACLE_LIGHT in obstacles.ts), each 0 to 2: the hazard highlight on the
   * obstacle models (1: the look until 2026-12-12, 0: none, Ed's choice; the numbers are left alone), the bikes' headlight wash on the faces turned
   * toward them, a neutral rim in the sky's colour, more fill light, and their own lamps, panels and screens brighter.
   */
  // (Ed's values from the tuning page: OBSTACLE_LIGHT_DEFAULTS)
  obstacleHighlight: OBSTACLE_LIGHT_DEFAULTS.highlight,
  obstacleWash: OBSTACLE_LIGHT_DEFAULTS.wash,
  obstacleRim: OBSTACLE_LIGHT_DEFAULTS.rim,
  obstacleFill: OBSTACLE_LIGHT_DEFAULTS.fill,
  obstacleSelfLit: OBSTACLE_LIGHT_DEFAULTS.selfLit,
  /** how bright a white light on an obstacle may go before the bloom (OBSTACLE_WHITE_CAP; Ed, 2026-12-13); 0 holds nothing */
  obstacleWhiteCap: OBSTACLE_WHITE_CAP,
  /**
   * The ramp run-up: chevrons painted along a jump ramp's lane for the last 100 m before it,
   * closer together and brighter as it nears, with ripples of light running toward it. 0 = none.
   */
  rampRunup: 1,
  /**
   * Broken decks (src/render/drops.ts): how many of the roads coming down a level end in a collapsed
   * edge the bikes fall from, as a share of the usual. 0 = none, and the picture is exactly as before them.
   */
  drops: 1,
  /**
   * The zeta range (src/render/zetaRange.ts): the landscape −log |ζ| as a mountain range in the sky
   * behind the city, its zeros standing as spires. 0 = none, and the picture is exactly as before it.
   */
  zetaRange: 1,
  /**
   * Hyperspace (src/render/hyperspace.ts). `stripTwist`: how fast the strip's wandering twist turns, as a share of
   * the first build's (Ed, 2026-12-07: "the twisting or barrel rolling speed is too high ... turn them down a bit"):
   * 0.35 (Ed, 2026-12-08: "lower max twist"): at most 0.0020 rad a metre, 0.29 rad/s at 147 m/s and 0.48 at 240 (0.5
   * before that: 0.0028 rad a metre, 0.42 and 0.68 rad/s; 1 at first, 0.0057 and 0.83).
   * `stripRoll`: seconds of riding a barrel roll takes (6, never over less than ROLL_MIN, so at most 0.007 rad a metre,
   * about 1.4 rad/s at 200 m/s; it was 4.4 s and 0.010 rad a metre, 2.0 rad/s, and 2.2 s at first).
   * `poleHeight`: metres a pole stands (52, Ed 2026-12-08: "50% taller"; 35 before that, then 22, and 11 at first). `poleGlow`: how bright a pole glows (1; 0 is the first build's,
   * with no glow).
   */
  stripTwist: 0.35,
  /**
   * The wider ribbon (Ed, 2026-12-09; src/render/ribbonWidth.ts): how many times the city's lane width the lanes are
   * drawn in hyperspace, eased in as the city sinks and out as it returns; the riders' lane changes and packs widen
   * with it. Drawing only: the rules compare in lanes. 1 = off, the picture as before (`?ribbonwidth=1`).
   */
  ribbonWidth: 1.5,
  /**
   * The puzzle field's ribbon shape (the hyperspace now; `?puzzle=0` the one before; Ed, 2026-12-09: "much much more gentle than they were before ... Let's
   * reintroduce them one by one"): each part as a share of the full hyperspace's, 0 none. Brought back one at a time:
   * the long sweeps first, at a quarter ("that's fine"); then the bow, at a quarter ("good"); then the twist, at a fifth, and
   * then half ("stronger twist"), twice the full to see what it does, then none ("let's turn off twist for now"); then the
   * dives, at a quarter of their depth (12 to 22 m, not 50 to 90), anywhere in the field; then "less curve": the sweeps
   * at a tenth, and the road's own curve (look.bend) at `bend` in hyperspace. Set on an on-screen panel while it was
   * tried, and fixed here at Ed's last settings when it went live (the panel removed: Ed, 2026-12-09, "Don't forget to
   * remove the ribbon control settings").
   */
  // (rolls, rises and dives, and the road's curve and its rate as Ed set them on the sliders, 2026-12-09: "road curve 0.55,
  // curve rate 0.15, rises and dives 1.5, barrel rolls 1. Fix those")
  // (then the last three, from the sliders: "twist 0, bow 0.35, sweeps 0.65")
  // (and the rolls halved: "halve the barrel rolls", a turn over twice as long)
  // (and then as Ed set them on the sliders, 2026-12-09, with a picture: rolls 0.2, rises and dives 0.85, road curve 1.1)
  // (and tamer, so the poles stay in sight further ahead; Ed, 2026-12-09, copied from the panel: "sweeps 0.40, bow 0.30,
  // twist 0.00, barrel rolls 0.10, rises & dives 0.60, road curve 0.80, curve rate 0.15")
  puzzleShape: { sweep: 0.4, bow: 0.3, twist: 0, roll: 0.1, dive: 0.6, bend: 0.8, bendRate: 0.15 },
  stripRoll: 6,
  /**
   * The lead-in to and out of hyperspace on the horizon (Ed, 2026-12-09: "at least I should see the horizon start
   * changing as soon as I go above or below the threshold"; hyperspace.ts LEAD_SPAN): how far the sky, the zeta range
   * and the fog's and background's colour go over to the void (or back to the city) ahead of the void itself, from the
   * moment the number crosses. 0 = none, and the horizon follows the void alone, as before.
   */
  hyperLead: 0.6,
  poleHeight: 52,
  poleGlow: 1,
  /**
   * `poleRise`: poles grow from flat, stretching up from their base with their skirts swelling, fast then settling, over
   * 1 to 1.9 s times this, each its own and never two starting together (Ed, 2026-12-09: "They should be flat and then
   * stretch up rather than rigid and rise up"; hyperspace.ts planRise); 0 is the 0.35 s fade in of before.
   */
  poleRise: 1,
  /**
   * `critLine`: the critical line in hyperspace as a pixel trace, in blocks of screen pixels with a red and cyan split,
   * a stretch stepping a block aside now and then, breaking into a datamosh burst of the strip's colours at each zero
   * (Ed, 2026-12-09, question 547; hyperspace.ts CRIT_GLSL, the pieces in glitch.ts); 0 is the thin silvery line of
   * before (`?critline=0`).
   */
  critLine: 1,
  /**
   * The ribbon's edges in hyperspace (Ed, 2026-12-09, question 546: "A low light curtain but going down instead of up,
   * and studs instead of a line"; hyperspace.ts EDGE_STUD_SPACING): 1 = each rail a row of studs of light, with a curtain
   * of light hanging below each edge; 0 = the continuous rails before, and no curtains; a share between.
   */
  ribbonEdge: 1,
  /**
   * The critical line's and the edges' language in hyperspace (Ed, 2026-12-09: "Pixellated style for the critical line
   * and edges feels wrong mixed with the rest of the ribbon which is smooth. Instead let's look at a dots and studs and
   * motes direction"; hyperspace.ts DOTS_GLSL, lightDots.ts): 1 beads, Ed's choice ("beads it is", 2026-12-09); 0 the
   * pixel style of question 547, 2 cat's eyes, 3 motes, kept for comparison (`?dots=0`).
   */
  ribbonDots: 1,
  /**
   * River crossings (src/render/rivers.ts, river.ts): now and then the towers end and the road crosses a
   * river on a bridge, the sky and the zeta range open over the water. The share of the usual crossings:
   * 0 = none, and the picture is exactly as before them.
   */
  rivers: 1,
  /**
   * The flyovers' decks (src/render/deck.ts): the slab's thickness in metres under the elevated roads and
   * their ramps, with its fascia and strip light, the underside's girders, cross-beams and lamps, and the
   * piers. 0 = none, and the picture is exactly as before them (paper-thin roads on single square piers).
   */
  deckThickness: 1.5,
  /**
   * The sky behind the zeta range (src/render/sky.ts): each palette's own, a sunset, a night with the
   * moon, the Milky Way and the Dirichlet galaxy, an aurora, a storm. 0 = none, and the picture is
   * exactly as before it.
   */
  sky: 1,
  /** for looking at the rare rider poses: 'pipe' or 'fist' makes every rider do it */
  forcePose: '',
  /**
   * The palette this run is drawn in (src/render/palettes.ts). Chosen afresh at each
   * restart after a wipeout; `?palette=` or the debug panel pins it.
   */
  palette: 'ink',
  /**
   * Palette drift: how fast the palette drifts from one into the next during a run
   * (1 as designed, 0 never: the palette then changes only at a restart).
   */
  paletteDrift: 1,
  /** seconds per drift step: the first third holding the palette, the rest easing into the next */
  paletteStep: 180,
  /**
   * How much faster the palette drifts while you are in hyperspace (Ed, 2026-12-13, question 620: hyperspace should drift
   * through the palettes as the city does, "yes it should"; `?hyperdrift=`): it always drifted there, at the city's pace,
   * but at a step of three minutes and under the ribbon's heat it hardly showed. 3: a step a minute in the void, eased
   * with the crossing (view.hyperspace.here). 1 = the city's pace.
   */
  hyperDrift: 3,
  /**
   * How far each bike wanders from side to side within its lane, as a share of
   * the lane's width (the most it can ever be off centre); 0 = dead on the line.
   */
  drift: 0.1,
  /** how quickly the bikes wander; 1 = a slow amble of several seconds per sway */
  driftSpeed: 1,
  /**
   * The lane peel: the most the last bike of a big formation waits before following a lane change,
   * seconds (0 = every bike sets off together). Fewer bikes wait less, 0.07 s more per bike
   * (`PEEL.step`), so six bikes peel off over 0.35 s (Ed, 2026-12-06: "much more pronounced"; was
   * 0.085 s, 0.025 s a bike, before).
   */
  staggerSpread: PEEL.spread,
  /**
   * How hard a bike pulls after the formation once it sets off, per second (a critically damped
   * spring): lower eases across more softly and settles later (was 55 before the slower pace).
   */
  staggerEase: 24,
  /**
   * The danger tighten: near something the rules are about to judge (an obstacle, a wall part, a
   * ramp, within about a second of riding) in a lane a bike is leaving or entering, that bike's
   * peel tightens back to the rules' line. 1 as designed (a bike then trails at most `PEEL.tight`
   * of a lane), 0 never tightens (bikes may trail up to a lane even as a hit is judged).
   */
  peelTighten: 1,
  /**
   * The organic peel (src/render/peel.ts, `ORGANIC`; Ed, 2026-12-06): 1 a wave through the formation
   * by each rider's place, with its own reflexes, reacting to the rider ahead, on its own line,
   * spread over longer the bigger the formation; 0 the block peel before it (`?peel=0`).
   */
  peel: 1,
  /** the longest the organic wave takes from first rider to last, seconds (a big formation) */
  peelSpreadMax: ORGANIC.spreadMax,
  /** each rider's own reaction delay, up to this many seconds */
  peelReflex: ORGANIC.reflex,
  /** how much harder or softer each rider pulls across, ± share */
  peelEager: ORGANIC.eager,
  /** the share of the rider ahead's lateness passed on to the one behind (0 to 0.9) */
  peelFollow: ORGANIC.follow,
  /** how far wide or tight of the line each rider runs while it moves, ± lanes */
  peelLines: ORGANIC.lines,
  /**
   * Lane changes with mass (src/render/laneMass.ts; Ed, 2026-12-06), each 0 to 1, 0 exactly as
   * before. The sweep: the line the bikes chase speeds up and brakes instead of starting and stopping
   * dead, and carries its speed through a run of lane changes, staying within about a quarter of a
   * lane of the rules' line.
   */
  laneSweep: 1,
  /** overshoot and settle: a bike runs a few centimetres past its new lane and springs back (never more than a tenth of a lane) */
  laneOvershoot: 1,
  /** the springier lean: a counter-steer flick away, a deeper lean in, back past upright, a small wobble */
  laneLean: 1,
  /** the rider's shoulders, then head, follow the bike's roll a beat late and run slightly past */
  riderLag: 1,
  /**
   * The real shape of a lane change (src/render/laneMass.ts `MASS.real`; Ed, 2026-12-08, question 529:
   * "Real shape, same timing"), drawing only: 1 leans from the drawn bike's sideways acceleration (into
   * the move as it sets off, upright at its middle, out as it brakes, upright in the new lane) and turns
   * its nose along its path; 0 is exactly as before (the lean from its sideways speed, `?leanmodel=0`).
   */
  laneLeanModel: 1,
  /**
   * The drop back (src/render/laneMass.ts `MASS.drop`; Ed, 2026-12-08: "If really fast change a bike could
   * fall backwards and catch up"), drawing only: in a fast change a bike falls a little behind its place
   * along the road, the speed its angled path costs, and catches up. 0 is none (`?dropback=0`).
   */
  laneDropBack: 1,
  /**
   * Calm lane changes (src/render/calmLane.ts; Ed, 2026-12-07), drawing only: with nothing close ahead
   * in the lanes being left and entered, the bikes drift across slowly and softly, and speed up
   * smoothly the moment something comes close. 1 as designed, 0 today's quick change always (`?calm=0`).
   */
  laneCalm: 1,
  /** a calm lane change's time per lane, seconds */
  laneCalmTime: CALM.perLane,
  /** calm only while nothing is within this many seconds of riding ahead in those lanes */
  laneCalmAhead: CALM.ahead,
  /**
   * The glide into the lane (src/render/laneMass.ts `MASS.glide`; Ed, 2026-12-08: "Lane changing is a bit too
   * floppy right now because they're going for the lane center very fast; the bikes can take longer to
   * centre in the lane"), drawing only: a quick change crosses most of the way at the rules' pace, then
   * eases the last quarter lane into the centre, its time constant this many seconds (about three times
   * that to settle), with a heavier, less springy settle. 0 is the snap into the lane before (`?glide=0`).
   */
  laneGlide: MASS.glide.tail,
  /**
   * The swing past the new lane's centre, metres (src/render/laneMass.ts `MASS.swing`; Ed, 2026-12-08, question
   * 531: about 70 cm): the bikes carry their momentum through the centre and curve back to it in one arc, in
   * place of the glide's brake-and-creep ending. Within a quarter of a lane; 0 is the glide exactly (`?swing=0`).
   */
  laneSwing: 0.7,
  /**
   * Clearly individual riders (src/render/riderVariety.ts; Ed, 2026-12-08, question 534), drawing only: 1 gives
   * each rider, from its identity, its own swing size (±35%) and timing (±25%), reaction delay (up to 0.15 s),
   * lean (±20%) and drop back, and the riders of a pack set off a full bike's gap apart; all of it shrinks back
   * to the shared tight line near anything about to be judged. 0 is exactly as before (`?individual=0`).
   */
  riderVariety: 1,
  /**
   * Loose packs (src/render/packLoose.ts; Ed, 2026-12-08: "Columns of riders line up too neatly"), drawing only:
   * 1 gives each rider of a pack, from its identity, its own place off the grid (about ±18 cm across, row gaps
   * ±30%, a pair's two not exactly abreast) and a slow wander of its own on top, never overlapping and keeping
   * to about the pack's room. 0 is exactly the grid as before (`?loose=0`).
   */
  packLoose: 1,
  /**
   * The flock (src/render/flock.ts; Ed, 2026-12-09: "The bike columns are still too neat", and "changing lanes
   * at speed still looks like a stick instead of a flock"), drawing only: 1 makes packs much looser (about
   * ±0.4 m across, row gaps ±50%, each rider wandering forward and back a metre or more) and every lane change a
   * flock's: a longer peel, and each rider that moves across falls back along the road (about 2 m a lane, at
   * most 3 m) and catches up over about a second, the same at any speed; all of it pulled back to the rules'
   * line near anything about to be judged. 0 is exactly as before (`?flock=0`).
   */
  flock: 1,
  /**
   * The ripple (src/render/flock.ts `RIPPLE`; Ed, 2026-12-09: "The bikes all start leaning in sync too much; there
   * should be a clear ripple from front to back, even at high speeds"), drawing only: 1 makes each rider of a pack
   * set off and lean 0.05 s later for every metre it rides behind its front (up to a second), the same at any
   * speed, on top of the convoy's own delay; 0 the convoy alone, as before (`?ripple=0`).
   */
  ripple: 1,
  /**
   * The heavy mechs moving (src/render/motion.ts `mechTurns`; Ed, 2026-12-09: "animate the mechs so they're moving
   * their arms and stepping and turning their heads and torsos"), drawing only: 1 the full motion (torsos twisting
   * and dipping, steps, arms by design, heads following the riders), 0 still (`?mechmotion=0`).
   */
  mechMotion: 1,
  /**
   * The heavy mechs' torsos turning (src/render/motion.ts `mechTorsoYaw`; Ed, 2026-12-10: "I also don't see enough
   * mechs turning at the waist as I approach" and "Some mechs can just be rotating back and forth, or simply
   * spinning"): 1 most swing round toward the riders as they come, some sweep side to side, a few spin; 0 the idle
   * twist alone (`?mechtrack=0`). Under `mechMotion`, which scales it too.
   */
  mechTrack: 1,
  /**
   * Mechs and tanks fighting each other as you ride past (src/render/duels.ts; Ed, 2026-12-10: "have ones that are
   * fighting each other while you drive past them ... They don't all need to be fighting when we see them"), drawing
   * only: the share of the neighbouring pairs of live mechs and tanks that fight, picked from their ids. 0.35 by
   * default, 0 none (`?duel=0`), 1 every pair that can (`?duel=often`).
   */
  duels: 0.35,
  /**
   * How pronounced the fights are (src/render/duels.ts `PRONOUNCED`, `RECOIL`; Ed, 2026-12-14, question 644: "Fights
   * need to be much more pronounced; brighter flash and recoil, heavier impact"): bigger, white-hot muzzle flashes with a
   * pool of light and hanging smoke, recoil and jolts of the whole machine, white-orange-smoke hits with sparks, chunks,
   * an ember and a ring of dust, a small camera shake on a hit near the riders, faster shells, bolts and rockets. Then
   * made big (Ed, 2026-12-15: "they still feel weedy", question 658: "lets make them very big and dial it back if
   * necessary"; duels.ts `BIG`): fireballs, shockwaves, lingering smoke, fire and embers, bigger flashes, a harder shake.
   * 1 by default (big), 0.5 the pronounced look of 2026-12-14, 0 the look before either (`?fights=`), up to 2.
   */
  fights: 1,
  /**
   * Crossfire (src/render/duels.ts; Ed, 2026-12-13: "I'd also like to see tanks and mechs shoot from their guns
   * occasionally ... Crossfire between machines only, not at you ... Machines can hit each other but not other scenery"),
   * drawing only: the share of the neighbouring pairs of armed machines not already fighting (on the road, the road and
   * beside it, or across the road beside it) that trade a shot every few seconds; below the military stage (100,000)
   * three fifths of it. 0 none (`?crossfire=0`), 1 every pair that can (`?crossfire=often`).
   */
  crossfire: 0.7,
  /**
   * The fights review's proposals (docs/FIGHTS-REVIEW.md; Ed, 2026-12-20), drawing only, each off unless named in
   * `?fightvar=` (comma separated): `tell` a gunner's aim line and a glint at its muzzle just before it fires, so who is
   * shooting whom reads; `scar` a machine that has been hit keeps smoking and glowing where it was struck while in view;
   * `far` a fight's flashes and streaks drawn bigger the further ahead it is, so a hit 150 m off reads at phone size;
   * `calm` a near hit's camera punch (the field of view's kick, the screen flash and the shake) held back while something
   * stands in the riders' way within 1.2 s. Empty: everything exactly as before.
   */
  fightVar: '' as string,
  /**
   * Mechs beside the road (src/render/roadside.ts; Ed, 2026-12-10, question 571: "mechs can also be placed off to the
   * side of the road, towering over it"), drawing only: how many scenes there are, as a share of the usual (1); 0 none
   * (`?roadside=0`), and the picture is then as before them; `?roadside=often` 2.5.
   */
  roadside: 1,
  /**
   * How fast the obstacles' idle motion runs (src/render/motion.ts; Ed, 2026-12-09: "Moving obstacles are
   * imperceptible; please make the movement faster"): 1 the faster motion of 2026-12-09, about 0.3 to 0.4 the slow motions' old rates
   * (the swings are a little larger than before even so), 0 still (`?obstaclemotion=0`). The mechs have their own,
   * `mechMotion`.
   */
  obstacleMotion: 1,
  /**
   * Jumps (src/render/jumpMotion.ts; Ed, 2026-12-06), drawing only: the rules' air time and landing are
   * unchanged. jumpHeight 1 is the bigger arc (about 3 m above the lane at the top, more hang, a harder
   * landing), 0 exactly the old one. jumpTricks 0 turns off the trick a rider alone over a ramp does.
   */
  jumpHeight: 1,
  jumpTricks: 1,
  /**
   * The times signs between the bikes (src/render/times.ts): 0 puts one only between lanes, so a
   * pack reads as one factor (Ed, 2026-12-06); 1 between every two riders, packs included.
   */
  timesPerRider: 0,
  /** how big a times sign is, metres across, and how bright (0 hides them) */
  timesSize: 0.46,
  timesGlow: 1.6,
};
