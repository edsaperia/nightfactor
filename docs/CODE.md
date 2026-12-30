# How it's organised

The rules and the drawing are kept apart, so either can change without disturbing the other.

```
src/sim/       The rules. Plain data, fixed 60 Hz step, seeded randomness. No Three.js, no DOM.
  sim.ts         state, step(), intents in, events out; the city's road, rows and crossings; gives out what the next three files export too
  road.ts        the road as the rules keep it: its stretches and levels, a fork coming, the roads beside yours (`roadAt`, `forkBranches`, `forkSideRoads`)
  hyperspace.ts  hyperspace's rules: where the strip starts and ends, its speed, its road (entry, splits with their arches, merges, exit), what of the city's it clears away
  hyperspaceTrees.ts hyperspace's obstacles: the crystal trees planted along the wave, in a lane (poles) or beside the road (scenery)
  hyperspaceLevels.ts hyperspace's three levels (rules 31, a draft: only with ?levels=1): what each level is (LEVEL_RULES), its splits (planLevelSplit) and the arches on their own spacing (planArches), what stands on a climb or a dive (standsAt), and the cloudy and clear stretches of the top's sky (planSkies)
  rifts.ts       the ravines across the middle level's road, leapt: where one is, how wide, and the flight over it
  levelRamps.ts  where a climb or a dive between hyperspace's levels begins and how long it is; the drawing goes by it too
  rampLanes.ts   which lanes a ramp or an arch stands in (`inRampLanes`), asked by the rules and the drawing alike
  primes.ts      factorising, primality and counting primes, fast at any number up to the ceiling (2⁵³ − 1)
  tuning.ts      every gameplay number
  diagonal.ts    a long vehicle on a diagonal across two to four lanes at full size: its turn and where each lane's box stands (pure, shared by the rules and the drawing, tested)
  sizeClasses.ts the size classes: which class each prime is, each class's box, the huge ladder from 67, the big machines' tiers and the titans' primes; the large classes' primes and each lane's of a long vehicle across lanes (`spanPrimes`)
  rng.ts         seeded random numbers
  citySpeed.ts   the city's speed on the number (28 + k ln(n / 2), its top flattened about 10% since rules 25) and its inverse: pure, read by hyperspace.ts's targetSpeed and the music's tempo (src/audio/tempo.ts)
  passable.ts    the one fairness check's geometry (question 598): can a bike, riding as the rules move it (settled in a lane or sliding to the next), get from any free lane at one place to another past a set of footprints; sim.ts's `passable` turns the road and its things into footprints. Pure, tested in test/passable.test.ts (with an independent check of the road ahead, test/passOracle.ts)
  stages.ts      stages and size by comparison (question 578): each stage's classes for each size tier, the stage of a number (blended), the tier of a prime against your number, the stages' variants; pure, tested in test/stages.test.ts
src/input/     Keyboard and touch, turned into intents ("change lane left").
src/render/    Everything you see. Reads the state, listens to events, never changes the rules.
  view.ts        camera, bike lights, bloom, shake: the View, which draws each frame
  viewParts.ts   the View's timings and distances, a drawn bike's slot and riders (Slot, Rider), a rider's next pose, the sharpen shader
  look.ts        `look`: the drawing's settings, set by URL switches and the debug panel, read across src/render
  bikeBuild.ts   a prime's bike in an era (bikeForPrime, at once or in steps) and its recolouring: the game, the pause scene, the garage pages
  viewWarmUp.ts  the View's shader warm-up: compiling every program ahead, drawing each pipeline once, the memory report
  viewQuality.ts the View's quality ladder: judging frames, stepping the level, the start test, the quality lines
  viewReports.ts what the View reports to the checks and the debug text: the bikes as drawn, the camera, the sight line
  viewBikes.ts   the View's bikes: the pools of built bikes and lane roots, a lane's pack of riders, building ahead for the next era and changing to it
  viewPack.ts    how the View rides each lane's pack: every rider's place, trail and sweep in a lane change, the peel's and stagger's starts, fitting the drawn formation to the rules'
  viewEvents.ts  how the View answers the rules' events: hits, smashes, burns through, wipeouts and wrecks, and the jolts and flashes of fights, footfalls and poles
  viewCamera.ts  the View's camera beyond the director's moods: a jump's side shot, the depth of field, the lift that keeps the road in sight, the drawbridge leap, the twist in hyperspace
  viewSigns.ts   what the View places among the bikes each frame: headlights, times signs, the equation's equals sign
  viewSplit.ts   riders of light coming apart and back together in hyperspace: the reform split and riders lost at a split
  viewRoad.ts    the View's broken decks, the critical strip in hyperspace, and the new bike riding in after a wipeout
  warmKeys.ts    the shader warm-up's keys: which shader and graphics state a draw needs (pipelineKey), the bikes it warms with
  director.ts    the camera director: moods that follow the situation, fork pull-back, crane-up,
                 punch-in, the wipeout shot, the hand-held feel
  world.ts       road ribbons, barriers, streetlights, footbridges, lantern strings
  elevation.ts   how high the roads are along their length, ramps and broken decks included, and the bikes' path off a broken deck (pure functions, tested)
  edgeFill.ts    where a road ribbon's strip of edge samples has no road, holds the nearest road's edges and height, so a road starting in mid-air is not dragged down to the bikes' height between samples (pure function, tested)
  drops.ts       broken decks: which roads coming down a level end in one, where the edge is and how far the fall carries,
                 kept clear of everything the rules will judge (pure functions and a small planner, tested)
  brokenDeck.ts  the broken deck as drawn: the ragged edge, the warnings on the approach, the far side of the span
  deck.ts        the flyovers' decks: the slab, its fascia and strip light, the underside's girders, cross-beams and lamps,
                 and the piers, under every road off the ground, shaped on the graphics card from the road's edge samples
  zeta.ts        the zeta range's pure parts: zeta by Euler–Maclaurin, the landscape's height (−log |ζ|, clipped) a row at a time,
                 how far up the strip the range has scrolled for the distance ridden, its colour ramp from the palette (tested)
  zetaRange.ts   the zeta range as drawn: one heightfield mesh behind the city, its heights streamed into a ring texture
  rivers.ts      river crossings' drawing parts: the rules' plan (src/sim/crossings.ts: where they fall, which kind of bridge,
                 where a drawbridge's bascule is) re-exported, how the city thins towards the water tower by tower (tested)
  river.ts       river crossings as drawn: the water, the quays, and six kinds of bridge, each merged by material and built for its crossing as wide as its road
  drawbridge.ts  the open drawbridge's invisible hump: how high the road is drawn over the bascule, and where it is cut away (tested)
  skyLook.ts     the skies' pure parts: what each palette's sky holds, the blend between two, the Dirichlet sums the galaxy is
                 drawn from, the lightning (when it strikes, each bolt's shape, the flash, the thunder) (tested)
  sky.ts         the sky as drawn: one full-screen shader at the far plane, behind the range; its light on the rest (skyLight.ts)
  curveAway.ts   how the branch you did not take bends away behind the towers, and where each joining road comes from, and which branch each side road goes with (pure functions, tested)
  standStill.ts  street furniture stands still once placed: where a lamp, gantry or footbridge may take a new place (only out in the far mist), and when one is taken away instead (pure, tested)
  otherBranch.ts which obstacles are drawn on the branch you did not take (pure, tested)
  city.ts        the towers beside the road, in three layers, built from a library of shapes and merged
  signs.ts       neon signs, road signs and advertising screens, lettered in Chinese
  bike.ts        bike generator: seed + tier + era -> BikeSpec (data) -> model
  armIK.ts       the riders' proportions (a person's, `BODY`) and their hands on the grips: two bones per arm, the elbow placed each pose (two-bone IK), the body leaning only as far as the arms reach; the grips and footpegs fitted to the limbs (`fitGrip`, `fitFoot`)
  handlebars.ts  the handlebars, one design per size family today and per era after, the grips where the hands are put
  stripes.ts     go-faster stripes: which bikes have them, and a ribbon laid along the bodywork by rays cast down onto the paint
  bikeLadder.ts  bikes in two dimensions: each prime's size family and size (tier, grade), the era from the number (with hysteresis), plain numbers
  bikeFuture.ts  the eras from the exo-bike up: their bodywork and wheels, and each size family drawn in them
  lightFigure.ts the riders in hyperspace: figures of light: human bodies filled with glow in the ski-jump pose, leaning by the number, the dark number straight on the back, glitter at the top speeds
  colors.ts      the live palette: every palette colour, one per prime shared by bikes and obstacles, updated as it drifts; and PaletteColours, what is worked out from a whole palette, mixed between two so that it never steps
  hugeColours.ts the colours of primes from 61 up: 31 per palette from its own scale, picked by the prime
  palettes.ts    the palettes: each one's prime scale and city light, and the choice of palette for each run
  drift.ts       the palette drift: the blend in OKLab, the schedule, the colour remap, the pairs it avoids
  remap.ts       the drift's shader pieces: OKLab on the graphics card, and the colour remap
  colorMath.ts   colour difference (CIEDE2000), OKLab and simulated colour blindness, for checking palettes
  labels.ts      floating numbers
  numberPlace.ts where an obstacle's floating number sits and how big (over its own real drawn top, `drawnTop`, tall machines' too), shared with clearance.ts
  programShare.ts  fewer shader programs, nothing drawn differently: white maps, zero normals, one pass, one bloom blur (tested);
                 and more merged: unlit materials through the identity remap, see-through glass in one pass (off: `?progmerge=none`; docs/PERFORMANCE.md)
  riderMerge.ts  every game bike, yours and the enemies' (off: `?ridermerge=0`): a rider's parts in a few draws, one a kind of shader, placed and coloured from small
                 tables of the parts' matrices and materials (docs/PERFORMANCE.md) (its shader pieces tested)
  compileQueue.ts  behind the loading screen, shader programs let into the graphics process a few at a time, and where there is
                 no parallel compile (Firefox) each asked about once it should have finished, or sooner when all eight are
                 out and more wait (`SerialPace`: ?serialpace, ?serialpeak); whether three.js checks
                 each program at its first use (`shaderChecksWanted`: ?perf, ?shadercheck, development) (tested)
  bloomFold.ts   the bloom's blend over the frame done where the frame is read (lens or output pass): one full-screen pass fewer (tested)
  uploadOnce.ts  the CPU cost of a draw: big shared uniform tables uploaded once per program per render, hidden things skipping the matrix walk (tested)
  voidCull.ts  what has sunk wholly into hyperspace's void, drawing nothing, left out of the scene pass (tested)
  lightSkip.ts   lit pixels skip the point lights that cannot reach them (three.js's shared shader text patched once; tested)
  textureCache.ts  the number caches (holograms, labels, jackets): the most recently used kept, nothing freed that the scene still holds
  font.ts        Zen Dots, the typeface of the numbers and the HUD: bundled with the game (SIL Open Font License), never fetched from Google
  titleFont.ts   Mr Dafoe, the script of "Riemann's Revenge" on the title card and the pause screen's logo: bundled (SIL Open Font License,
                 @fontsource/mr-dafoe), never fetched from Google; it replaced Yellowtail (Ed, 2026-12-08)
  obstacles.ts   everything in the road: pooling, enemy riders, running cars' pose and lamps (`CAR_LOOK`, `carPose`), hologram numbers, the lights that follow them
  obstacleParts.ts the obstacles' numbers and helpers: names and debris, the flame shader, falls and burns, how they are lit (`OBSTACLE_LIGHT`, `BEACON_LIGHT`, own lights, white cap), cars' look and pose (`CAR_LOOK`, `carPose`), sign textures, `HAZARD`, riders' paint, struck lanes (obstacles.ts re-exports them)
  obstacleFalls.ts what happens to obstacles once struck or fought over: fights and their poses, mechs stepping, machines felled and falling (in the road and as scenery), obstacles burnt through and smouldering, the lanes a struck piece blocks
  obstacleDress.ts how obstacles are built and dressed: a part made for a kind and dressed as a model at a level, its accents, flames, beacons and lamps, the frame's building budget, enemy riders' bikes, cars driven, a mech's foot warned, which obstacles are lit first
  coneColumns.ts columns' pieces past the first of each lane, drawn a lane and a model at a time: one mesh per material of the model, a copy per piece written when it appears (cones zigzagging, `columnShift`) and folded away when it is smashed (`ConeColumns`, owned by obstacles.ts)
  market.ts      markets: the eight stall designs (`marketStallModel`, `marketDesign`: worn by the rules' stalls, drawn in batches by coneColumns.ts, which turns and shifts them) and the market's surroundings (`MarketScenery`: stalls along both pavements, cables, lit cables with light running along them and strings of coloured lights over the road and out past both pavements, built once per market in the obstacles' materials)
  hazardCalm.ts  the calm hazard look's numbers (Ed, 2026-12-09): each part's share, the fade with distance
  missiles.ts        colourful missiles: each missile's bright gloss body, bands, nose and fins from its own dice (missileLook, missile), and a missile's own colours on a camouflaged machine (ownColours)
  obstacleKit.ts     the kit of parts the catalogue builds from: the car kit (body styles, poses, liveries, damage, turns),
                     trucks and buses, street clutter, military hardware, the huge pieces, the barricades' gates and big pieces
  bigMachines.ts the big machines' models: war machines and titans (67 to 97 is light mechs and heavy tanks since 2026-12-09, drawn by mechs.ts and tanks.ts), the titan arches and their lit passage (original designs, a note on each)
  mechs.ts       the heavy (line) mech (six designs: Bulwark, Longbow, Stevedore, Warden, Brute, Hailstorm) and the scout mech; re-exports the rest of the mech kit, split by job (question 603):
  mechKit.ts     the mechs' frame, named specs (MechSpec, HeavySpec, LanesSpec), the parts that move (part, outer, arm, head), blocks, bells, warning beacons, lit soles, the clearance and lane
  mechFactions.ts the seventeen factions' liveries (FACTIONS, livery) and their chest and back marks
  mechLegs.ts    legs and locomotion: lowerBody, shapedFoot, standing sideways (sidewaysBy), standAmong, the triangular track units (trackedBase, triTrack, laneTracks)
  mechParts.ts   the designs' parts (bodies, heads, pauldrons, arms, mounts, skirts), paints and stances, the presets, the line generator (linePlan) and upper
  mechsOld.ts    the models drawn only for replays before rules 22: the siege mech, the giant mech (fortressMech) and the old felled mech
  mechBuilds.ts  what each build number of the mech variants means, as named tables (FOOT_BUILDS, GIANT_BUILDS, WALKER_BUILDS)
  laneReads.ts   how a blocked lane must read from the rider's seat (LANE_READS_BLOCKED, one constant) and its measure (laneReads, readsBlocked), for test/solidLanes.test.ts and any builder checking a new obstacle
  walkers.ts     the walkers over two to five lanes (Ed, 2026-12-12, questions 607 and 608), original: a boxy biped on legs or on the line mechs' triangular track units, three designs (brawler, lancer, track walker), feet filling their lanes, the three- and five-lane ones arches; every mech on the road since rules 22 (?walkers=0 the old models) (walkerMech, WALKER_FEET, WALKER_HEIGHT); and laid down as the felled mechs (fallenWalker)
  mechConcepts.ts Ed's five concepts (2026-12-10), original designs: the armoured brick and the crouched gunner (line mechs), the egg walker (a scout), the hunchback (a siege mech over two lanes, stomping, lifting and walking), the stilt lander (a siege mech over three lanes); the garage's page=concepts (all drawn only for replays before rules 22, which leaves no one-lane mech and draws the multi-lane ones as walkers)
  roadside.ts    mechs beside the road: scenes of one faction (a pair, two fighting) placed by a hash of the place, where World.roadsideSpot finds the roadside free; drawn with the obstacles' meshes and materials
  camo.ts        the mechs' whole-body patterns: four camouflage patterns in one small texture, the hazard stripes, the colour sets, the code a part's aTint carries and the paint shader's part; the bright vehicles' paints, liveries and their swap clear of the live hazard colour (question 605)
  clearance.ts   footbridges and gantries stand aside: the stretches of road where something taller than them passes, from the rules' obstacles and each kind's drawn height, its floating number included
  motion.ts      idle motion for obstacles: the kinds of motion, how a part's pivot, axis and phase pack into two vertex attributes, and the vertex-shader chunk that turns them by time (a running car's wheels, `drive`, turned in the drawn proportions); the heavy mechs' own gait, arms and heads (`mechTurns`, with `mechMove` its arithmetic on the CPU for the tests)
  duels.ts       mechs and tanks fighting their neighbours as you pass (Ed, 2026-12-10): who pairs with whom (from the ids), the duel
                 table each fighter's shader finds its row in (the turn facing its opponent, its beat), the flashes, tracers (one instanced
                 draw) and sounds; the motion itself is motion.ts's (*Duels*: `duelBeat`, `duelArm`, `tankDuel`, the GLSL beside them)
                 (scenery fights only a partner it is given: Obstacles.fight, a scenery holder's fid and partner; roadside.ts
                 `FOES` gives road fighters their opponents beside the road)
  tanks.ts       the tank family (drone, scout, battle, heavy and fortress tanks, wrecks): one tank in its own frame, turret and gun aimed on their own
  hugeVehicles.ts the huge band's own colossi: launch crawler, radar crawler
  billboards.ts   the billboards among the tiny things (Ed, question 609 and 610): the tall tower and the two-lane hoarding (wide, square or a tall rectangle), and the faces painted into the signs' atlas (`paintSignAtlas`: adverts, warnings, mathematics)
  billboardBrands.ts the billboards' made-up brands from "The Riemann Hypothesis for humans" and three more warnings, each a painter for its face
  signPaint.ts    painting helpers for the signs' atlas (neon tubes, printed text, peeling paper, hazard stripes, text fitted to a width)
  obstacleCatalogue.ts  every variant of every size class, one-lane, two-lane and three-lane, and the running cars (`RUNNING_CARS`); which one an obstacle wears (from its id),
  catalogueTable.ts the catalogue itself (`CATALOGUE`): every variant of every size class, one-, two- and three-lane, with the long diagonals, tanks and big machines from their own files
  catalogueBase.ts the catalogue's groundwork: a class's box (`boxOf`), a variant and what it builds, ladders, cars' specs, a big machine as a variant (`machine`)
  catalogueMachines.ts the catalogue's big machines and tanks: the machines table (`MACHINES`), the colossi's boxes, the tanks (`TANKS`) with their specs and names
  catalogueVehicles.ts the catalogue's vehicles lying down or across lanes: on wheels, side or roof, fitted on their side, laid on a diagonal over two to four lanes (`layDiagonal`, `diagonalBoxes`), the long diagonals, laid across a lane (`layAcross`)
  catalogueMechs.ts the catalogue's mechs: which design, faction and concept stands for an obstacle (and the ?mech, ?faction, ?concept, ?walker previews), scouts and sieges, giants, walkers, felled mechs, `MECH_VARIANTS`, the line, camo and roadside previews (obstacleCatalogue.ts re-exports them)
                     built once per build and cached (the long unused let go); what a wall's lane or a two-lane column wears; long vehicles on a diagonal across two to four lanes at full size (`layDiagonal`, tested)
  graffiti.ts    the graffiti (Ed's question 606): the atlas of Ed's words painted by code at load in inks (hand tags, throw-ups, stencils, stickers, symbols, murals), the pieces, the colour combinations and the live inks, the shader pieces every graffiti shader shares, a piece for a place (`pickPiece`), and the atlas as sprayed for looking at (`graffitiPreview`, `battlebike.graffiti()`); worn by `Kit.tag`, the near towers (city.ts), the barriers (world.ts) and the piers (deck.ts)
  obstacleModels.ts  the obstacle ladder's models (holo-cone to mega-spire; the spire is no longer on the road, kept for `hugeVehicles` below 1), each merged by material and shared; rust, graffiti (graffiti.ts) and failing lights are in the shared materials
  hazardEdges.ts     where the hazard edge strips run: each vertex's distance to its model's real edges (pure, tested)
  ramps.ts       jump ramps: the lit kicker, its chevrons and its "+1"
  jumpMotion.ts  the jump drawn: the bigger arc, the landing's squash, the lone jumper's tricks over time, a pack's riders taking the ramp one after another, and a machine changing in the air riding the rider's hop (pure functions, tested)
  riderVariety.ts  clearly individual riders in a lane change: each rider's own swing size and timing, reflex, lean and drop back
                 from its identity, a pack's riders a bike's gap apart, shrinking near danger (pure, tested; Ed, question 534)
  packLoose.ts     loose packs: each rider's own offset from its grid place and slow wander, and keeping a pack's riders apart (pure, tested)
  sightLine.ts     the sight-line floor's formula (sightFloor; Ed, 2026-12-15): the lowest camera that sees over a rider to the road ahead
  lightSmear.ts    the light smear behind the riders of light crossing lanes (Ed, 2026-12-13): one batched mesh of glowing bands, each from where its rider was a quarter of a second ago to where it is, with its own colour split (red trailing, blue leading); `SMEAR`, `?smear=`
  laneHop.ts       the riders of light cross lanes with the rules' line in hyperspace: brought onto the line, and the cue for the split on each lane crossed (pure, tested)
  freeCanvas.ts    lets go of a painted texture's canvas once the card has it: the sign atlas, the graffiti atlas, the city's signs (tested)
  graphicsHealth.ts  a failed environment map falls back to no reflections; the renderer named as hardware or software; notes for the debug text (tested)
  flock.ts         the flock: much looser packs within the lane, and each rider's fall back and catch-up in a lane change, the same at any speed (pure, tested)
  unroll.ts        each rider leans about its own wheels: its place in its lane's rolled root, so it never sinks into the road (pure, tested)
  walls.ts       smash walls: the striped panels, light strip, lamp posts and road light behind each lane's part
  runup.ts       the ramp run-up: the chevrons painted along a ramp's lane for the 2.5 s before it, at least 100 m (one draw each, painted in its shader)
  rings.ts       the arches of light over a split's wider half, their count-in of polygons and the +1 (one instanced draw, the shape in its shader, and a sprite)
  jumpWatch.ts   the jump watcher (?jumps): what stands ahead in hyperspace compared frame by frame, and what of it jumped
  levelGround.ts the ground of hyperspace's levels: one dark level plane out to the horizon, past where the rock is drawn (caves.ts)
  levelLook.ts   hyperspace's three levels as drawn: one table of each level's shape (LEVEL_LOOK), eased by height; what the roads' one colour is mixed from (ROAD_BODY)
  levelRoads.ts  the levels' roads, each laid once at real places in space, 1,540 m ahead, and never changed; the one function that says where a point on a road is (place); and where the trees below the top road stand
  levels.ts      everything the levels are drawn with, in one file of its own, fetched only with ?levels=1; levelsKit.ts, the door to it for the drawing both share
  levelsCamera.ts the camera, and the road's shape, on the levels
  levelRoll.ts   how the top's road rolls, and the camera with it, and how it bends as it leans: in seconds of riding, never quicker than a set rate, flat to the second derivative at both ends of every move
  levelDeck.ts   the levels' roads: every road a deck of the trees' crystal, one smooth sheet, solid on the ground and the middle, glass on the top (two draws)
  caveRock.ts    the caves of the ground level as one solid: what is rock, from the roads near; the one table of kinds (CAVES). Pure
  cubes.ts       marching cubes' tables, for the rock and the clouds. Pure
  tileStore.ts   the tiles of either: asked of workers (or built on the page if one fails), kept in one mesh that grows when full, dropped, and moved every 16 km
  caveMesh.ts    ...its mesh, in tiles on a grid fixed in the world. Pure
  caveAdrift.ts  ...the pieces of rock joined to nothing, found and left out of it, so that none hangs in the air. Pure
  offRed.ts      a palette's colour kept off the hazard's red and brought to a set brightness: the one place for all the scenery that needs it. Only ever given a palette's own colours, for it steps; colors.ts PaletteColours mixes two palettes' through the drift. Pure
  levelLight.ts  the night's light on the levels' land and rock, and the haze far off (Ed's choice 741): one set of uniforms for the ground and the rock
  caveColours.ts ...its colours from the live palette, as dark in every one and never near the hazard red
  caveRoads.ts   ...roads laid in space with the game's own shapes (a split's Y, a climb, a merge), hollows without a road, and a ravine leapt, for the test page and tests (the game: levelCaves.ts)
  caves.ts       ...drawn: tiles from two workers (caves.worker.ts) in one mesh, and the dark beyond them and the mist from openings (three draws, two programs)
  levelCaves.ts  ...in the game: the levels' roads given to the rock as they are laid, the land's hollows, where things stand on it (stand), and its place in the camera's view
  roofCrystals.ts ...the crystals hanging from their roofs (one instanced draw)
  cloudSolid.ts  the clouds of hyperspace's sky as one solid: what is cloud, by the place in the world and the roads near; its settings (CLOUDS). Pure
  cloudForms.ts  ...the clouds that stand by themselves, ready made: heaps of round lobes on a flat base, and discs, each a solid with its own mesh, in a finer and a lighter sort. Pure
  cloudMesh.ts   ...its mesh, in tiles of two grains, fine beside a road among the clouds, that meet without a crack. Pure
  cloudView.ts   ...how far off cloud is built and seen, and how far ahead roads must be laid
  clouds.ts      ...drawn in flat tones: tiles from the worker (clouds.worker.ts) in one mesh (two draws, one program)
  nights.ts      hyperspace's nights dealt: which it is, how far in or out, its phase, from the seed, the drift's clock and when the number got far enough. Pure
  cloudLight.ts  ...the one light of the whole sky, the night's own: how each lights the clouds (LAMPS); the uniforms all of it shares, and how it looks (CLOUD_LOOK)
  nightBodies.ts ...its moons, black hole and nebula drawn, a patch of sky for the one that is up (one draw, one program)
  cloudColours.ts ...its colours from the live palette, as dark in every one and never near the hazard red
  cloudSky.ts    ...the sky behind: stars, a body's glow, the sunset, storm's cloud and aurora, the far banks of cloud (one draw, one program)
  besideBolts.ts lightning beside the road on the top level, scenery alone: where, and more of it the thicker the cloud
  glitch.ts      what is behind the riders slipping, breaking into blocks and gone, in a headset alone: put into every material's shader by bend.ts
  laneStrikes.ts when lightning strikes a spot in a lane, again and again, on the beat, and never too often for photosensitive players. Pure
  strain.ts      the machine shaking apart towards the end: how hard, in waves, and where that puts each rider and the dial. Pure
  lightningPlan.ts distant lightning: when it strikes, how it flickers (never more than three flashes a second), and where. Pure
  lightningShape.ts ...a bolt's shape: a crystal tree (crystalTree.ts `plan`) upside down; the far sort and the lanes' two rows of one table (BOLTS). Pure
  lightning.ts   ...both sorts drawn (two draws, one program)
  levelSky.ts    the levels' sky in the game: their roads and the rules' skies given to the clouds, the run's nights, the bolts in the lanes, all put where the camera sees it
  rowLanes.ts    the lane dots on hyperspace's floor, your road's and the side roads', and an arch's chevrons (two instanced draws)
  hyperspace.ts  hyperspace drawn: the critical strip as one flat floor, where the side roads are, the vortex and its stars ([HYPERSPACE](HYPERSPACE.md))
  hyperspaceShaders.ts hyperspace's shaders: the floor, the surface beyond it, the vortex's stars
  hyperspaceRibbon.ts hyperspace's floor: its mesh, its shape, and its geometry along the road (the bow, a road's edges as lanes come and go, the camera's roll on it)
  hyperspaceField.ts the critical strip's surface: ζ's heat a row at a time into its texture, the zeros ahead
  hyperspaceVortex.ts the vortex on hyperspace's horizon: the prime spiral's dots, the streaking stars (STARS), turned and pinned to the camera; the lead-in to the horizon; made by makeVortex, for hyperspace and for the clouds' page's sky
  hyperspaceUpdate.ts hyperspace each frame: update sets everything drawn from the scene's state (the void, the floor, where the side roads are, the vortex); shape lays the strip's curve along the road
  hyperspaceParts.ts hyperspace's numbers and pure parts: the cooled colours, the lead-in, the void along the road
  ribbonWidth.ts the wider ribbon: the drawn lane's width in hyperspace, eased with the void (drawing only; view.ts `lane`)
  qualityHold.ts  which frames the quality ladder judges: a beat's hold lets go after 4 s on end, beats count down in real time, a long gap left out only after a pause (question 657; pure, test/qualityHold.test.ts)
  paintEdges.ts  where the road's paint takes the road's edges from: the blend of the samples either side, or the nearer one where the width jumps, so the paint steps instead of sweeping across the lanes (question 643; GLSL and its TypeScript twin, test/forkPaint.test.ts)
  runupPattern.ts  where the run-up's chevrons fall and how bright they are (pure functions, tested; its length is the rules', src/sim/rampRunup.ts)
  pauseScene.ts  the pause screen's picture: the frozen game blurred, and the peak's riders posed in front of it (only while paused)
  posePlan.ts    who stands where on the pause screen (pure, tested)
  closeDetail.ts the pause screen's close-up detail pass over any bike the generator builds (rounded edges, tread, gloves, boots, visor, stitching, occlusion)
  riderBody.ts   the pause screen's sculpted riders: each body one smooth surface on the rider's own skeleton, skinned to its joints, with sculpted gloves and boots
  sdfBody.ts     signed-distance shapes and a surface-nets mesher in small steps, for riderBody.ts
  gameBodies.ts  the nearest riders in play in the sculpted bodies, as rigid pieces, built in the background and put on unseen
  rideIn.ts      the pause screen's ride-in: the approach, the braking skid and the settle (pure, tested)
  times.ts       the times signs: the glowing "×" between neighbouring riders (one instanced draw)
  headlights.ts  the headlights: the front bike of each lane lights the road ahead of itself (in every lit material's shader) and a soft beam in the air (one instanced draw)
  bursts.ts      flashes, shockwave rings, debris
  crashShake.ts  the camera's shake at a crash: as wide as ever, but smooth, so that the blast does not flash; and wreckage shrinking at the lens
  burnHoles.ts   burning through (phase bike on): the holes' shader code in every obstacle material, a burnt model's own copies with its holes, the rim's cooling, and who burns
  trail.ts       tail-light streaks
  titleVeil.ts   the title card's veil blurred by the game itself, ?veil=gl|once (options for Ed, REPORT 16; tested)
  tailLightAt.ts where a rider's tail light is drawn in the world (its lane's roll and turn, its own lean and nose, its size; a trick taken back out): where its streak starts (tested)
  wrecks.ts      wipeouts: destroyed bikes going down and sliding
  bend.ts        curves the road in the distance (drawing only; the rules stay straight); and the other per-vertex marks every
                 material can carry: the near fade, the far mist, the void, the twist, lying on the road as it slopes (layOnRoad, tested in test/onRoad.test.ts)
  batch.ts       merges the meshes that never move relative to each other into one per material (bikes, lamps, footbridges)
  geometryShare.ts  one copy of each shape for every bike that has it (the game's riders and enemy riders), counted and freed with the last (tested)
  gpuMemory.ts   the graphics memory held, estimated from the WebGL uploads and frees, for the crash report
  lens.ts        edge streaking at speed, colour fringing, vignette, grain, depth of field,
                 widescreen flares; the riders' colour split (CA_GLSL: two boxes, the reform's and a split's loss)
src/roadPanel.ts  the road's material with sliders (?roadglass): every setting of levelLook.ts roadGlass, copied for the chat or as a link
src/vr/         The game in a headset (docs/VR.md): there.ts, whether there is one; vr.ts, the session, both eyes' pictures, the dial and the pause panel standing in the air, the picture made smaller when frames are missed; input.ts, the four ways from sticks, D-pad and buttons. Pure but vr.ts
src/audio/     Sound, driven by the same events.
  audio.ts       the sound engine (GameAudio): made in the load on a context left suspended (`prepare`), started by the first
                 tap or key (`unlock`), told the game's events and state each frame; the sound effects played only once it runs
  music.ts       the soundtrack, synthesised live (no audio files), laid bar by bar on a clock whose tempo follows the
                 speed (Ed's curve: 108 beats a minute on 2, 141 just past 100, 167.5 at about a million), changing only
                 on beat boundaries; above the number 100 the Liquid drum & bass gear takes over at the same tempo, after
                 a bar of riser; ?music=synth keeps to the synthwave alone, ?music=fixed is the old fixed-108 soundtrack,
                 &musicset= takes the music lab's copied settings
  tempo.ts       the tempo curves, speed and number, the gear switch with hysteresis, the bar clock (pure, tested)
  scheduler.ts   how far ahead the music is laid (0.35 s, growing to 2 s after a stall and easing back) and what a
                 late bar does (held and played whole); counts bars held late, re-syncs, gaps (pure, tested; from Witch)
  ahead.ts       the music drawn ahead (default in the game but on iPhones, iPads and Safari; ?ahead=0 live, ?ahead=1 drawn ahead): each bar laid by music.ts into an
                 OfflineAudioContext of its own, rendered off the main and audio threads into a dry and a reverb stem,
                 queued on the audio clock through the live tone filter, reverb and limiter; one or two bars ahead,
                 dropped and drawn again when the speed's tempo, the switch, the energy, hyperspace or the settings move
                 (from Witch, question 532)
  watchdog.ts    once a second: resumes a suspended context, rebuilds music silent while it should be heard or with
                 anything not a number in it, and the sound effects likewise (from Witch, question 532)
  noteSweeper.ts the live music's finished notes disconnected: a stand-in for its context that watches what each node
                 connects to and, 2 s after a note's sources end, lets its chain go; buses and anything still fed are
                 kept; the whole graph let go when the watchdog rebuilds the music (issue #538, findings 4 and 11)
  dnb.ts         the drum & bass gear: liquid, neurofunk, jump-up and breakbeat, in the soundtrack's key and chords
  hyper.ts       hyperspace's music, four directions to choose from (autonomic, atmospheric, dub techno, drumless), a
                 layer over the gears with a two-bar way in and out at the same tempo; in the music lab only, not yet
                 wired to the game (Ed, 2026-12-07)
  starLead.ts    the starfield lead (Ed, 2026-12-12): a gated hard trance lead over hyperspace's music past
                 tuning.starfieldAt, its riser and landing, its melody (our own), its three takes (bright, harsh, raw)
  houseBeat.ts   house beats to try under the starfield (the reprise lab only): a small kit and Ed's pattern with variations
  (src/fightLab.ts, fights.html: the fight sounds lab, each weapon near, mid and far, as before and made heavier, over the music)
  (src/lossLab.ts, losses.html: the loss lab, three takes each of the sounds of bikes lost at a split and at a fork, over the music)
  (src/repriseLab.ts, reprise.html: the city reprise lab, the city's hook then the starfield lead reprising it, its colour,
                 fit and place to choose, lab only; npm run build:repriselab for one file)
  (src/leadLab.ts, lead.html: the starfield lead lab, every number of the lead on a slider over the hyperspace music and
                 the whisper, Copy settings to paste back; on the site at /lead.html, and one file by npm run build:leadlab)
  endingRiser.ts the ending's riser (a rising chord over swelling noise), made and set by GameAudio.setEnding and the sound lab
  loudness.ts    loudness as broadcasters measure it (BS.1770 / EBU R128: K-weighting, momentary, short-term, gated
                 integrated) and the limiter's gain reduction; pure, for the sound lab
  (src/soundLab.ts, sounds.html: the sound lab, every sound and state of the music rendered through the game's chain,
                 measured and played, and the sound review's proposals before and after; scripts/sound-review.cjs prints it)
  musicVar.ts    the music's variations, off unless ?musicvar= names them (the improvement loop's proposals, question 706),
                 and the trace the music lab writes while it renders (each bar's chords, each melodic note; null in play)
  musicMeasure.ts  the music lab's measures: band balance, each bar's print and how often bars repeat, clashes of the
                 melody with its chord and of two layers' chords, level steps, loudness range; pure
  (src/musicVarLab.ts, music-lab.html: the music lab for the improvement loop, every state of the music rendered offline,
                 seeded, measured, as it is and with each variation; src/musicLabRun.ts the cruise bot's run it plays,
                 src/musicLabResults.json the loop's measures it shows; scripts/music-loop.cjs runs it headless)
  (fightvars.html: the fights review's look proposals, frames now and with each, and the game with and without
                 `?fightvar=`; a static page, docs/FIGHTS-REVIEW.md)
  masterLimiter.ts  the limiter before the speakers (audio.ts), on its own so the music lab can mix the whisper as in play
  harmony.ts     the key, chords and scale both gears share
  sfx.ts         smashes, hits, score blips, thunder (the smash and wall sounds rendered into buffers ahead of time, in a
                 few batched renders, or in Firefox a context a take, eight at once: `prepareSfxTakes`; `?soundchain` the old chain)
  poleSounds.ts  riding into a pole in hyperspace (Ed, 2026-12-09): explosive glass, then the synthwave chord losing
                 power (`playPoleCrash`), each hit a different variant (`randomVariant`), rendered ahead of time by sfx.ts
                 (four takes each, levelled, played at a random pitch); and the takes Ed chose it from, for the debug panel
  buffer.ts      the output buffer the context asks for (60 ms, more after under-runs; from Witch: Ed's crackle, 2026-12-08)
  outputMeter.ts the audio check's measuring parts, ported from Witch: the mic judge, the clock watch, the click counter (pure)
  audioCheck.ts  ?audiocheck: the audio check's panel over the game, with the mic test (question 520)
  whisper.ts     the whisper: the reading's lines in order, one file each (public/whisper/<id>.m4a), fetched three lines ahead
                 from the first moment of play (never on the loading path); more or less continuously, a break of 3 to 10 s
                 between lines (from the run's seed; nothing in play cues it); low in
                 the mix, no ducking, louder and closer in hyperspace; through the phone line (live: 300-3,400 Hz
                 biquads, a waveshaper's saturation and bit-crush, a faint hiss, the odd dropout and crackle, mixed with
                 the clean voice by its strength); the tape (cassette keys, motor, the answering machine's beeps, a
                 rewind) synthesised at each section's start and end; the place in the reading and the switch saved in
                 localStorage; on the game's AudioContext, so the Sound switch and pausing stop it too
  endingVoice.ts the ending's voice (Ed, 2026-12-09): one file (public/ending/voice.m4a) fetched when the ending begins, played
                 through a Whisper of its own (the same phone line without its hiss, not detuned, louder) into the master; muted by the Sound
                 switch (not the Voice switch, the whisper's: Ed, 2026-12-09); its readiness for VoiceCue (src/ending.ts)
  reading/lines.json  the reading: every line with its id and text, in order, equations said in words, with flags for repeated,
                 slow (word by word), added and moved lines, where each section starts and ends (the tape), and how to say
                 Riemann; ids never move (a cut leaves a gap, a split adds a letter: l019b)
src/hud.ts     The score (the peak), banners, the best score (saved in the browser, shown nowhere), the pause screen's logo, score and controls (Resume, Tutorial, QR code, the Voice and Sound switches, the Credits card, Debug); sizes, places and glows the dial.
src/scoreDots.ts  The High Score drawn as a dot matrix on a small canvas, its "HI SCORE" label in a 5-dot font, and the digits burning at your peak (fire bands; a block glitch in hyperspace). The flame simulation, the bands, the glitch and the label font are pure and tested.
src/qr.ts         The pause screen's QR code for nightf.actor (qrcode-generator, level H): which modules are fixed patterns, each frame's glitch colours (scoreDots' blocks, bright colours only) and the cells to draw; drawn by hud.ts. Pure; decoded in test/qr.test.ts.
src/dial.ts    The dial: ticks counting the number you are on, and the number in segment digits (in the accent colour, with its glow and a slight bloom); the pop, roll and sweep on each change. `dialStats` (its redraws' cost, `battlebike.dial`) and `dialBench` (old drawing against new, timed: `battlebike.dialBench()`).
src/dialShape.ts  The dial's shapes as paths: the slanted seven-segment digits (DIGIT_SEGMENTS, segmentPath, segmentsBox) and the half ring's ticks (DIAL_TICK_SPECS, tickPath), shared by the dial and its glows.
src/dialGlow.ts   The dial's glows made ahead (issue #494: Firefox's long frames were the dial's shadowBlur): each segment's glow and each digit's bloom at flash levels a tenth apart in blur, each tick's glow at rest and in the sweep, as white masks on small canvases of their own, made once per dial size (behind the loading screen) and tinted in the accent as drawn; a redraw copies them and draws only sharp shapes. [PERFORMANCE](PERFORMANCE.md#the-dials-glow-made-ahead-firefox-2026-12-17)
src/liquidCrystal.ts  The dial's liquid-crystal colouring in hyperspace: seamless tiles of angular domains in banded interference colour, a polariser period of them, made a few rows a frame.
src/ending.ts  The ending (Ed, 2026-12-08): its clock (the world's fade, the vortex's glow, the white wash, the music and riser, the
               hand-over to the PROVED loading screen), its words (RIEMANN HYPOTHESIS: PROVED!, QED) and the browser's record of its
               proofs (localStorage nightfactor.proved), and VoiceCue: when the voice over the PROVED curve speaks and when the
               loading screen may let the city in (after its last word; the old timing with no voice). Pure, tested in
               test/ending.test.ts; main.ts runs it on the rules' 'proved'.
               test/cityCeiling.test.ts: why the ending can only come in hyperspace (question 568): the bound on a jump, Ed's
               3^32 run, and a search over jumpers near the threshold.
src/main.ts    Wires it together.
src/lockstep.ts  ?lockstep=lead|follow: two copies of the game kept on one run for the compare page (the lead logs inputs with their steps, the follow copy runs no step past it and takes them; state checks every 30 steps). Tested in test/lockstep.test.ts.
src/compare.ts  The compare page (compare.html): the two copies in iframes, inputs to the lead, the lead's inputs to the follow copy, the checks compared, pause, sound, flip, blink, the OK/NO code. DEVELOPING, *The compare page*.
src/compareCandidates.ts  The compare page's candidates (one link each: name, title, what to look for, switches, start) and the OK/NO code.
src/choices.ts Ed's choices by riding: every open question a switch, off as built (`?choices`, the ride page); src/choicePanel.ts, the sheet they are chosen on
src/debugApi.ts `window.battlebike`: the game as the browser console and the automated checks see it, read through main.ts's `mainContext()`.
src/debugPanels.ts The tuning panels main.ts opens: the debug panel (#debug or the backquote key), the crystal trees' (?crystals)
               and seeing the obstacles (?lights); each reads and sets the running game through main.ts's `mainContext()`.
src/obstacleMix.ts  The obstacle mix and the road's width as options (Ed, questions 573 and 574): the named sets (Spread, Classic; a table), the tuning they set, a − or + press, the "copy options" text and reading it back. Pure; tested in test/obstacleMix.test.ts.
vite.config.ts  The builds (the site, the single-file pages, the labs), and on the site's page the two faces preloaded and Zen Dots declared, so they come with the scripts and the loading screen's word shows sooner (`nf-preload-fonts`; question 703).
cruise/index.html  nightf.actor/cruise: sends you on to /?cruise=cycle (the cruise bot's cycle, drawn; DEVELOPING, *The cycle*).
src/cruise.ts  The cruise bot (?cruise; Ed, questions 692 and 694): targets as numbers (max one below the ceiling), the band of numbers riding within 1 m/s of one (from the rules' targetSpeed), the
               schedule, and the bot, which plays up and down to the band and holds it through the game's inputs (swipes, ramps,
               forks), with real hits choosing each move by playing it forward on copies of the state (rollout); its status line. Pure (no drawing), tested in test/cruise.test.ts; main.ts feeds its intents to the rules.
src/urlParams.ts  The game's address switches read with names in any case (question 694): get and has, values as given. Pure, tested in test/urlParams.test.ts.
src/tunePanel.ts   The options panel over play: each option with − and +, the named sets, "copy options" (`?tune`, O, the pause screen's options link).
src/glTiming.ts  With ?perf&gltime: the time a frame spends inside WebGL calls, by call, for the hitch lines (tested).
src/titleExit.ts The title card's grow as it fades at Play, set by the page each frame so the browser draws nothing again (tested).
src/loadProfile.ts  The load profile: each phase of the load timed (performance.mark/measure), the shader compiles charged to their
               programs, the summary line for the debug text. Summary and breakdown pure, tested in test/loadProfile.test.ts.
src/levelsOn.ts Whether hyperspace is on its three levels (`?levels=1`; docs/DEVELOPING.md, *The levels' switch*): the one place that decides, the names things
               are kept under apart, and a shader's text with or without their part. src/levelsPage.ts: says yes, for the levels' test pages and tests
src/letGo.ts     Large arrays freed at once, not when the browser next clears up: tiles, trees and sculpting scratch
src/wallClock.ts The wall clock, for time-boxing work that is never drawn in play (the pause screen's riders built in the
               background): the bench's real clock where the bench holds performance.now() still; tested in
               test/wallClock.test.ts.
src/faults.ts  `guarded`: the view's event handlers wrapped so a throw in one is counted for the crash report's breadcrumb instead of ending the frame loop (#598, finding 5). Pure, tested in test/soundGuard.test.ts.
src/crashLog.ts  The crash report: a breadcrumb in localStorage every few seconds of play, a clean exit marked when the page is
               hidden or closed, and the last 3 sessions that ended otherwise (iOS killing the page) in the debug text. Pure
               but for `startCrashLog`; tested in test/crashLog.test.ts.
src/musicLab.ts, music.html  The music lab: a fader for the number, the tempo curves to drag, the switch, the styles,
               a level for each part (drums, bass, chords and pads, lead, riser and hits), the bass's tone, and a settings export, on the game's own engine. Not part of the site: `npm run build:lab` makes
               one self-contained file in dist-lab/, opened in the coordinator's session (Ed, 2026-12-06).
src/whisperLab.ts, whisper.html  The whisper lab: a slider for every knob on the voice (VoiceSettings in whisper.ts), the music under it, the settings to copy (see [DEVELOPING](DEVELOPING.md#the-audio-check-and-the-whisper-lab)); on the site, not linked; `npm run build:whisperlab` makes it one file.
src/workshop.ts, workshop/index.html  The workshop at /workshop (Ed, question 602; see [DEVELOPING](DEVELOPING.md#the-workshop)): one model at a time with touch orbit
               (three's OrbitControls), the build stepper and dice, the picker, the comments (localStorage) and "Copy all comments".
src/showroom.ts, showroom.html  The showroom at /showroom.html (Ed, question 706; see [DEVELOPING](DEVELOPING.md#the-showroom)): new variations beside
               their family's models in the game, a tab a family, turnable together, each with its cost, and the comments panel.
               Changes nothing in play.
src/showroomComments.ts  The showroom's comments: kept on the device (localStorage) and copied out as plain text grouped by family
               (`commentsText`; tested in test/showroomComments.test.ts).
src/render/showroomRiders.ts  The showroom's rider and bike kits: machine kits for each era and rider kits, laid on an enemy bike in its own
               materials (`addMachineKit`, `addRiderKit`, `riderCells`); not used in play (tested in test/showroomRiders.test.ts).
src/render/showroomModels.ts  The showroom's new models: variants (`SHOWROOM`) and smash-wall barricades (`NEW_BARRICADES`) built with
               the catalogue's kit, not registered in play (tested in test/showroom.test.ts).
src/workshopEntries.ts  The workshop's list of models and how and where each appears, derived from the catalogue, the tuning, the stages'
               tables and the default obstacle mix (no DOM, no drawing; tested in test/workshop.test.ts).
src/render/crystalTree.ts  The crystal trees' shape, growth plan, planting (from how long the bikes take to reach a tree) and Ed's ranges
               (`TREE_RANGES`, `pickTree`): plain numbers, tested in test/crystals.test.ts ([HYPERSPACE](HYPERSPACE.md#crystal-trees)).
src/render/crystals.ts  The crystal trees drawn: the one dichroic-glass material (growth in its vertex shader), a tree's mesh and its roots.
               Used by the test page, the workshop and hyperspace (grove.ts).
src/render/grove.ts  The crystal trees in hyperspace: draws the rules' plantings (SimState.plantings, from the snake in
               sim/hyperspaceTrees.ts plantTrees; a tree in a lane is pole obstacles), each tree built from its p (entry 0, the transition 1, the
               ceiling 2), lit in the hazard colour when a bike would hit it, in road space so the bend and the twist carry them; groveKnobs and groveGlass, the
               ?crystals panel's knobs (debugPanels.ts openGrovePanel).
src/render/birthLane.ts  Where a new bike first appears across the road: its formation slot, never past the road's edge (view.ts syncFormation).
src/render/qualityMemory.ts  The quality level a device last held, remembered in localStorage under its renderer and screen, so a
               visit starts there (the ladder, qualityLadder.ts, then climbs or steps as ever).
src/render/groveX.ts  Where a planted tree is drawn across the floor, or null where hidden (beside a split's half, on a side road):
               an obstacle tree (Planting.poles) never hidden; a joining road hides scenery only past its split. Used by view.ts.
src/render/grove.worker.ts  Builds the two growth ranges from one seeded plan in crystalTree.ts, transfers the six arrays to Grove.
src/render/groveMesh.ts  Reusable glass mesh. Upload on worker reply, change only the draw range and uniforms as it grows.
src/crystals/, crystals.html  The crystal trees' test page (/crystals.html): Ride and One tree, the knobs (a least and a most for each
               per-tree knob), Copy settings. Not used by the game.
src/rhythm/, rhythm.html  The rhythm test page (see [Hyperspace as a rhythm game: the test page](HYPERSPACE.md#hyperspace-as-a-rhythm-game-the-test-page)): chart.ts its rules (pure,
               tested in test/rhythm.test.ts), scene.ts its picture, main.ts the clock, input, HUD and knobs. Not used by the game.
scripts/       skillRiders.ts, three riders of different skill on the levels, for balance; already-tested.sh, whether these exact files already passed `checks`, so the deploy need not test them again; outside-perf.cjs, a performance report from someone else's computer and browser on the live game, written to perf-reports/ (docs/OUTSIDE-REPORTS.md); scene.cjs, the fast scene harness (jump to a scene, step it on a fixed clock undrawn, draw and shoot only the frames wanted: docs/DEVELOPING.md); picture-check.cjs, fixed scenes compared with reference pictures on frames-store; speed-check.cjs, the draw cost of a busy city and a busy hyperspace against speed-baseline.json; bench.cjs, the performance benchmark; gl-calls.cjs, what each drawn frame sends the graphics card (draws, program switches, uniform kilobytes by name); scene-costs.cjs, every era and scene at a phone and a desktop setting: draws, triangles, programs, passes, the frame's JavaScript by source file, the GPU's time by pass (docs/PERFORMANCE.md, *Where each scene's frame goes*); gl-sync.cjs, on a real clock, every WebGL call a frame makes that hands data back or can make the CPU wait for the GPU, counted, timed and traced; soak.cjs, an hour's automated ride charted, for leaks and decay; soak-guard.cjs (`npm run soak-guard`, the `soak` job of the checks), minutes of play paused again and again with the sound on, failing if anything in either WebGL context, Web Audio or the heap keeps growing (docs/PERFORMANCE.md); replay-deep.cjs (`npm run replay:deep`), the replay guard's long run; hyper-mem.cjs (charts: hyper-mem-plot.cjs), memory over a real-time ride with sound on, Web Audio and WebGL bytes included; load-profile.cjs, a load timed phase by phase on the real clock (with `--press S --gaps` the title card's and Play's first frames over 50 ms; `--sync` the WebGL calls that wait, up to the hand-over); shader-audit.cjs, every shader program's weight, users and what the picture loses without it; pause-mem.cjs, pause and resume twelve times as a phone, failing if the pause screen keeps more textures or shader programs after each (docs/PERFORMANCE.md); replay-mem.cjs, a player's run replayed drawn from start to end with the graphics memory and the caches logged; replay-hitches.cjs, a replay code played on the bench's harness with every slow frame listed and what happened in it; sight-check.cjs (`npm run sight`), the sight line over your riders: the bot at 1920x1080, failing if settled riders hide the road 60-150 m ahead for a quarter of a second, outside jumps and drawbridges; jumps.cjs (`npm run jumps`), hyperspace's levels ridden undrawn with the jump watcher on, failing if anything ahead jumped; flash-wcag.cjs (`npm run flashes`), hyperspace's flashes as drawn, by the published rule; cloud-forms-sheet.cjs, the ready-made clouds from four sides; horizon.cjs (`npm run horizon`), the same levels ridden checking that the horizon stays level and no mountain shows below it or through a road; sight-sweep.cjs, the same over many seeds and sizes, every flagged frame to JSON; seam-sweep.cjs, the places where pieces of the road meet ridden with the canvas read every few steps, thin black seams across the road flagged; camera-jumps.cjs, a replay code played on the bench's harness with the camera and the road on the screen logged every frame and the frames where they jumped listed; variety-frames.cjs, the obstacle catalogue in play (turned cars, two-lane pieces, a mixed wall); pixdiff.cjs, which compares two frames pixel by pixel; lamp-probe.cjs, every lamp post read as a scene is ridden, listing any that moves while in view; og-image.cjs, the social preview (public/og.jpg: the title card over the city, 1200x630); public/overlap.html, a page that spends a set time of JavaScript and of GPU a frame and nothing else, to tell whether the browser lets the two overlap; compare-check.cjs, the compare page played at 1600x900 for minutes with keys, swipes, a pause, a flip, a blink and a wipeout, failing if its two copies ever differ (docs/DEVELOPING.md); playtest.cjs (`npm run playtest`), the playtest bot: hours of sessions of every kind on phone and desktop settings, watched for errors, hangs, long frames, programs linked in play, memory growth, replay mismatches and odd frames (pngGrid.cjs reads its frames; playtest-report.cjs ranks what it found: docs/DEVELOPING.md); trail-probe.cjs, a scene ridden with lane changes, measuring every step how far each tail-light streak starts from its light as drawn (docs/LOOK.md);
               equation-frames.cjs, frames of the dial and the times signs; hud-frames.cjs, the HUD layout; title-sun.cjs, the title card's striped sun measured against the real glyphs of NIGHT FACTOR at ten screen sizes (no bar edge near a letter's top or bottom; the script inside the screen), with `--shots` frames; dial-change-frames.cjs, the dial through changes (a strip per scene; `--canvas` the dial's own pixels, to compare builds; a palette change and hyperspace among its scenes); dial-time.cjs, the dial's drawing timed, old against new (`battlebike.dialBench`); one-long-run-frames.cjs, the wipeout,
               the leap and the landing, the bikes at 30 and 150 m/s, the score kept across two wipeouts; sky-frames.cjs, every sky; star-wink-frames.cjs, the starfield's stars winking in at the transition, then mid-way and near the ceiling;
               duel-frames.cjs, mechs and tanks fighting, held ahead and ridden past, desktop and phone; duel-rate.cjs, fights per minute ridden; duel-census.cjs, fights, flashes and tracer time per minute ridden at held numbers; mech-share.cjs (mechShare.ts), the share of pieces drawn as mechs and over how many lanes, rules 21 against 22; mech-census.cjs (mechCensus.ts), mechs by lane span and feet moved per minute at held numbers, on any rules; model-census.cjs (modelCensus.ts), every catalogue model built in Node with its triangles, vertices, draws, vertex data, build time and a digest of its bytes, to show a builder change leaves every model byte-identical (`--showroom`: the showroom's models beside their families'; docs/PERFORMANCE.md, *Models, 2026-12-20*); same-frames.cjs, the harness's scenes, the garage's pages and the showroom's sheets drawn from two builds and compared byte for byte; switch-diff.cjs, how visible a switch is: the same scenes drawn with and without it, compared (largest and mean difference, pixels over 3 and 8 levels, SSIM) and shown side by side (docs/PERFORMANCE.md); repeat-census.cjs (repeatCensus.ts), which models a ride meets most and how often the same comes back, at held numbers; fight-review.cjs, the fights review's census (every pair seen, its shots, hits and the camera's punch), frames around a shot and the draw calls (docs/FIGHTS-REVIEW.md); fight-census.cjs (fightCensus.ts), the rules' fighting pairs by where they stand, the feet and the giants, on any tuning;
               crystals-frames.cjs, the crystal trees' test page: one tree growing and the ride at three speeds, phone and desktop;
               workshop-frames.cjs, the workshop at phone size (touch) and on a desktop, with comments and the copied text;
               showroom-frames.cjs, the showroom's families on a desktop and a phone and each new model alone, with their costs; showroom-comments-frames.cjs, the showroom's comments on a phone and a desktop (typed, copied, kept, cleared);
               graffiti-atlas.cjs, the graffiti atlas as sprayed in a palette's inks (graffiti.ts);
               machine-frames.cjs, the big machines in play (each tier, and the formation riding past a three-lane titan);
               solid-frames.cjs, the machines closed at ride height, a titan arch ridden through, the colossi and the huge band's mix at 10^4, 10^6 and 10^9;
               sound-batches.cjs, the effects' takes rendered the old way and the new and compared sample by sample (question 697);
               music-clips.cjs, the music's clips rendered offline as MP3 and measured; level-bots.cjs (levelBots.ts), difficulty measured with seeded bots
               (a beginner, a prime-seeker and a power-of-two jumper; `node scripts/level-bots.cjs 12 1,2,3,4,5,6,7,8 rows` the mixed smash rows before and after, `variety` the extra big obstacles below 340);
               mixed-row-frames.cjs, a mixed smash row ahead and a pack of 3s breaking it in the lanes of 2s, desktop and phone;
               whisper-render.py, the whisper's lines rendered offline (Kokoro's voice, whispered by noise resynthesis, AAC) into public/whisper/;
               whisper-check.cjs, the whisper checked headless by its state (order, breaks, mute, pause, the switch, nothing on the title card or in
               the tutorial, carrying on next visit); whisper-samples.cjs, listening samples rendered offline on the game's own code (dry, in game, in the mix);
               ending-voice-render.py, the ending's voice rendered offline (Kokoro's bm_george, spoken, slow; AAC) into public/ending/voice.m4a;
               ending-voice-sample.cjs, it as heard (the phone line, the music under it, the limiter) as MP3, measured against the music;
               ending-voice-check.cjs, the ending's voice checked headless by its timestamps and fallbacks (?ending=now).
public/whisper/  The whisper's sound, one file per line (<id>.m4a, AAC); a real recording replaces them file for file.
public/ending/voice.m4a  The ending's voice (AAC, mono, about 21 s, 130 KB); a real recording replaces it one for one.
test/          Rules tests (factorising, formations, smashing, armour, jump ramps (and that they come whatever the bikes carry), smash walls, determinism;
               the size classes, two-lane obstacles (a lane always open, each column judged by its own number, nothing slipping between, never across a fork or a merge; on the log scale about as often as before it, by the number, `test/twoLaneRate.test.ts`) and mixed walls and their gates; mixed smash rows (`test/mixedRows.test.ts`: every lane filled from 2, 3 and 5, all three present, fair within three swipes in lanes reachable in time with the old fairness rule and coming where it held them back without it, ridden through cleanly by a bot that follows the way through, about half the one-prime walls with the walls where they were, only 2, 3 and 5 at any number); the big machines (their tiers and boxes, three-lane titans: a lane always open, never on narrow roads, across forks, in a ramp's stretch or the respawn's clear road; off exactly as main); titan arches (`test/titanArches.test.ts`: about a third of three-lane titans, the middle lane open with nothing under it, no ramp, no rider steering in, a bike through the passage untouched and one in either outer lane hit); the huge band's colossi (`test/hugeVehicles.test.ts`: every huge thing a colossus at 10^4, 10^6 and just under a billion (no spires on the road), the titans' box and its length kept out of ramps' stretches and the clear road, military two-lane only (the transporter's load), every colossus taller the bigger its number); every blocked lane drawn solid at ride height and every arch's passage clear (`test/solidLanes.test.ts`); footbridges and gantries standing aside (`test/clearance.test.ts`: no kind's height guessed lower than its models are drawn, the stretches and their reach); idle motion (`test/motion.test.ts`: the packing round trip, small swings where a part must stay put, live tanks moving and wrecks, the burning and still things carrying nothing extra, mechs (heavy and light), radar and heavy tanks moving, phases from the id, pivots on the model); the tank family (`test/tanks.test.ts`: one, two and three lanes in their classes, their shares by weight and as picked from ids, away and toward, turrets aimed their own ways);
               the speed from the number, nothing ridden through at 200 m/s, the respawn after a wipeout and the clear road after it;
               huge numbers: obstacle levels, primality and factorising fast up to the ceiling, no step stalls, the ceiling itself), the road height and the broken decks
               (which become drops, the fall, nothing met in the air over 40 seeded runs), the ramp run-up's pattern,
               the palettes (prime scales, hazard colours), the palette drift, the hazard edge strips, the zeta range
               (zeta against known values and zeros, the heights, the scroll, the colour ramp) and the skies (the Dirichlet sums
               against zeta, the low sun, no hazard colour in any sky, the blend, the lightning's timing and bolts).
               `test/handOver.test.ts`: a run handed over from the tutorial (the last card's reset, handOverState in sim.ts)
               replays to the same state from its code (Ed, question 536).
               `test/replayGuard.test.ts`: the replay guard (Ed, question 703): seeded random runs played through a model of
               main.ts's game loop (the title card, the tutorial and its hand-over, pauses, options changed, forks, wipeouts,
               hyperspace, the ceiling and the ending), every pause's code played back as `?replay=` plays it and checked
               against the state it came from; the #538 findings still open are expected failures (OPEN_FINDINGS).
               `npm run replay:deep` (scripts/replay-deep.cjs) plays thousands more, over every core (docs/DEVELOPING.md).
               `test/pauseTutorial.test.ts`: no opening hint when a run starts from Play, and the pause screen's tutorial
               button and its confirm (Yes, No, T and Esc), and its controls (Resume, Tutorial, QR code, Voice, Sound,
               Credits with the licence credit, the copyright, Debug), in the page and the code (no DOM under vitest).
               `test/qr.test.ts`: the pause screen's QR code (src/qr.ts) decodes with jsQR at 50 glitch frames and plain.
               `test/obstacleMix.test.ts`: the obstacle mix's three bands (shares, band C even per decade, Classic's picks
               unchanged), the named sets, the options as text and back, − and + at their limits, the road's width, and replays
               carrying the options and every change made while playing.
               `test/carTraffic.test.ts`: moving traffic (tuning.carTraffic): off leaves seeded runs as on main; the share by
               hash; indicating 1.0 s and crossing 0.7 s with no overshoot; the fairness margin at 28 to 160 m/s; never into a
               blocked lane, nothing run into (riders included); gone behind at a wipeout; none into hyperspace; never across a
               fork's split; and the look (the path onto the lane centre, yaw into the move, roll away, bounded).
```

Adding a mechanic usually means: a new intent in `src/input`, a rule and an event in `src/sim`, numbers in `tuning.ts`, and something in `src/render` that reacts to the event.

## Files the tree above leaves out

Listed on 2026-12-19 from the bug review (issue #538), each in a line; fold them into the tree when a file's part of it changes.

**Core**
- `src/offline/`: playing offline (docs/DEVELOPING.md, *Playing offline*): `register.ts`, the page's side (registers the worker after the load, the title card's offline notes, `?nosw`); `sw.template.js`, the service worker, its precache list filled in by `vite-offline.ts` (the build's plugin, beside `vite.config.ts`, which also writes the web app manifest). `public/icons/`, the app's icons, made by `scripts/app-icons.cjs`; `scripts/offline-check.cjs`, the end-to-end check.
- `src/ideas/`: prototypes behind `?idea=` for Ed to try, outside the rules and the drawing: `hailstone.ts`, the hailstone encounter (`?idea=hailstone`; [IDEAS](IDEAS.md)); `funnel.ts`, the funnel (`?idea=funnel`). Loaded only when its switch is given.
  `wave.ts` is the wave (`?idea=wave`), another such encounter.
- `src/replay.ts`: replay codes: the Recorder, the code's encoding, the Replayer, and the older rules a code can be played on (`RULES`).
- `src/tutorial.ts`: the tutorial: its cards, what it watches for, `holdRoad`, and the hand-over to a run.
- `src/input/input.ts`: keys, swipes and taps turned into intents; the rules never see a key or a finger.
- `src/debugLine.ts`: the pause screen's debug text, and `replayBlockers` (the settings that keep a run from a replay code).
- `src/deviceInfo.ts`: the browser, system and device in short for the debug text, and `musicDrawnAhead`.
- `src/approach.ts`: how long the new 2 is seen and heard riding in before the rules bring it in, after a wipeout.
- `src/loading.ts`: the game's side of the loading screen (index.html draws ζ(½ + it)).
- `src/perf.ts`: the performance overlay (`?perf`) and its hitch log.
- `src/ribbonSliders.ts`: the ribbon's effects menu (`?effects=1`).
- `src/whisperLabLines.ts`: the first lines' sound built into the whisper lab's single file (`npm run build:whisperlab`).
- The garage's pages: `src/garage.ts` (the prime ladder), `src/garageCatalogue.ts` (`?catalogue`), `src/garageEras.ts` (`?eras`), `src/garageFaces.ts` (`?faces`), `src/garageTiers.ts` (`?tiers`).

**`src/render/`**
- `hyperspace.ts`: hyperspace drawn: the void, the vortex, the strip's floor, and the way in and out.
- `calmLane.ts`: calm lane changes when nothing is being avoided (drawing only).
- `convoy.ts`: a prime's power ridden as a convoy, each bike following the front one's path.
- `laneMass.ts`, `peel.ts`: lane changes drawn with mass, and the peel (each bike sets off in turn).
- `faceGear.ts`, `helmets.ts`, `headParts.ts`: riders' face gear and helmets, and the materials their parts are dressed in.
- `jacket.ts`: the number on the back of a rider's jacket.
- `poseFrame.ts`: framing the pause screen's formation.
- `reach.ts`: how far the road reaches behind the bikes, and how far back the camera can be (pure).
- `sparkFloor.ts`: the drawn road surface sparks and debris land on.
- `startProbe.ts`: the first visit's starting quality level, from a quick test at load.
- `surfaces.ts`: everything flat at road level, and how each keeps clear of the others (z-fighting).
- `uneven.ts`: hand-painted, worn lane markings and street furniture not laid with a ruler.
- `wreckRest.ts`: keeping a wreck on top of the road.

**`scripts/`, named in no other doc**
- Frames under the bench's harness: `camera-frames.cjs` (the camera among big obstacles), `city-fade-frames.cjs` (the far city coming into view), `drop-frames.cjs` (a broken deck, `?drop=near`), `headlight-frames.cjs`, `huge-colour-frames.cjs` (huge primes' colours), `invisible-obstacle-frames.cjs`, `level-scale-frames.cjs`, `ramp-ripple-frames.cjs`, `respawn-frames.cjs`, `runup-clear-frames.cjs`, `two-lane-frames.cjs`, `wreck-floor-frames.cjs`.
- From the garage: `face-frames.cjs` (face gear contact sheets), `mech-garage-frames.cjs` (the mechs moving).
- Measuring: `obstacle-drift.cjs` (does every obstacle keep its lane in view), `ramp-bots.cjs` (jump ramps with the level bots), `respawn-rev.cjs` (the new 2's rev rendered offline and measured).
- Helpers: `glmem.js` (injected before a page: GPU memory per WebGL context, for `mem-check.cjs`), `solidFrameIds.test.ts` (which obstacle ids wear which model, for `solid-frames.cjs`).

## The road in the rules

The road is a list of stretches, each with a left and right edge given as lane numbers (`state.road`), plus the next fork (`state.fork`) until you reach it. `roadView()` gives the road as it should be drawn, including side roads: the other branch, and both branches' roads about to merge. They are the same whichever branch the bikes are lined up for (the majority's, `headingFor`: Ed, question 523), so changing lane before a fork never makes a road appear or vanish; the lamps, gantries and footbridges beyond the fork glide to the level of the branch you line up for. After the fork, the branch you did not take runs on beside you for 170 m, then bends away sideways along a widening arc and ends behind the near row of towers 420 m past the fork, well before the rules forget it at 500 m, so it never vanishes in view; its own joining road and anything on it go with it, and so do any of your bikes left on it at the fork, riding on up it (`departing` in `view.ts`). Only what the rules have on that branch goes with it (what was stranded there when you took the fork, `state.offRoad`, and before the fork, what lies beyond it in its lanes): lane numbers carry on across the corridor, so once your own joining road has merged in on that side its lanes share the old branch's numbers, and what stands in them is on your road and drawn there (`onOtherBranch` in `src/render/otherBranch.ts`; Ed, 2026-12-07, "I just hit an invisible obstacle": it used to be hidden with the old branch). `laneCount`, `minLanes`, `maxLanes` and the fork distances in `tuning.ts` control it (`forks: false` switches forks off). The scenery is built round the widest the road can get. The road surface, markings and barriers are ribbons drawn by shaders that read each ribbon's edges and height from a small texture. Everything is drawn relative to the bikes, which stay at height zero: when your road climbs a ramp, the ground, the buildings and the other roads sink away beneath it.
