# Night Factor: Riemann's Revenge

A lane-runner where you ride a whole number and your bikes are its prime factors. Your score is the highest number you reach in a run.

- You start on 2. Swipe up for +1, down for -1 (one change every 0.5 s). The screen reads as an equation: the number you are on sits in the dial, bottom left, followed by "=", and your bikes, with a "×" between each two lanes, are its prime factors (360 = 5 × 3² × 2³). Top left is your score, the highest number reached this run (see *The equation on the screen*).
- The pace is unhurried, so there is time to think (Ed, 2026-12-05): you set off at 28 m/s and build to 65 m/s over about a minute, a lane change takes 0.18 s, and rows of obstacles come about 1.8 s apart.
- You ride one bike per different prime in your score, side by side, one lane each: 7 is one bike, 10 is a 5 and a 2, 30 is 5-3-2. Bigger primes are grander bikes.
- A prime's power is armour: 9 is a 3-bike that can take two hits.
- Everything in the road carries a prime, shown as a hologram above it: usually no bigger than your score, occasionally one of the next few primes above it. A bike smashes anything below its own prime, and is hit by anything else.
- What a thing is tells you its prime, and each stands taller than the one before:
  2 battered holo-cone, 3 dead delivery drone on a rubbish heap, 5 leaking power cell venting plasma, 7 scrap barricade round a dying mag-barrier, 11 street-food cart under a patched tarp, 13 burning hover-taxi, 17 stripped delivery pod, 19 rusting maglev freight pod, 23 derelict robo-bus, 29 leaking hydrogen tanker, 31 transporter hauling wrecked taxis, 37 two freight pods stacked and squatted, 41 three, 43 abandoned crane, 47 derelict walker mech, 53 dying holo-billboard tower, 59 five freight pods, 61 decommissioned rocket on its gantry, and from 67 up decaying mega-spires that keep growing.
  It is a cyberpunk city in decline: everything is rusting, tagged with graffiti, patched up or stripped, and many lights stutter or have died. Each carries accent lights in its prime's colour. So that they stand out against the city, every obstacle also carries the palette's **hazard colour** (see *Palettes*): glowing strips along its outer edges, a band of hazard chevrons low across the end facing you, and a faint rim that still reads through the haze far off. They are drawn about 30% taller than their size in the rules and may stand a little (up to 5%) out of their lane; what hits what is decided by the rules' sizes, which do not change. Enemy riders sit in a faint pool of the hazard colour.
- The road starts with six lanes, and every kilometre or so it forks. A hatched wedge grows along the dividing line as you approach. Whichever side your lead bike is on is the branch you take; any of your bikes on the other side of the divide are lost. One branch of every fork is a ramp up or down a level (roads run on the ground or one or two levels above it); the other carries straight on. Your branch (at least two lanes) runs on for a few hundred metres, then another road on the same level slides in from the side and merges with it, giving a road of four to nine lanes again.
- Now and then a road coming down a level does not ramp down: its deck simply ends in a collapsed edge, a **broken deck**, true to the city in decline. As you come up to it, warning beacons along both sides of the deck flash in a chase toward the edge, a warning sign on a gantry hangs over the lanes, and the street lights stop short of it. The edge is ragged lane by lane, with rebar sticking out and bent down, torn girders, a snapped lamp post and strings of dead festoon lights hanging over the gap, rubble on the road below. Your bikes ride off it one lane after another (each lane's part of the deck reaches its own way out) and **drop** about 18 m to the road below in a heavy arc, nose dipping, and land hard on their suspension in a shower of sparks with a jolt of the camera, which holds back up at the edge as they fall away and then follows them down. Where the road on the deck's level carries on over the road below (the other branch's joining road), it starts beyond the landing in a broken stub: the far side of the collapsed span. It is only drawn: the rules know nothing of it (they judge hits by lane and distance), so a drop is placed only where the rules' own obstacles leave the edge and the whole fall clear, nothing the bikes could meet in the air and no enemy rider that could get there first. Rows of obstacles are 1.8 s apart, so the fall fits between two rows: 1.0 to 1.7 s (mostly about 1.5 s), quicker than a real 18 m fall. About one road coming down a level in three ends in a broken deck (three in four are candidates, chosen from the fork itself so a seeded run always has the same ones, and a little under half of those leave room for a fair fall). It is decided while the edge is still 190 m or more ahead, in the haze; until then the road is drawn as the ramp it would otherwise be, and it eases into the broken deck over 0.6 s.
- When your score changes, a lane that stays occupied changes its bike on the spot; a lane that becomes occupied gets a bike riding up from behind; a lane that empties has its bike drop back. Bikes that are destroyed, yours or an enemy's, go down and slide in a shower of sparks.
- Enemy riders can carry any prime. Each rides the bike that belongs to its prime, blacked out. They travel your way, more slowly; they speed up, drop back and change lane, indicating first.
- A hit divides your score by that bike's prime. The other bikes close ranks and ride on. Reaching 1 leaves no bikes: wipeout.
- Now and then a jump ramp stands in one lane, lit, with chevrons and a "+1" above it. For the 2.5 seconds before it (at least 100 m, at most 200 m, set by your speed when it comes into view), a run of worn chevrons painted in the ramp's colour leads along its lane, closer together and brighter as the ramp nears, with a pulse of light running along them toward it (the **ramp run-up**). Only the bikes in the ramp's lane jump; bikes in other lanes ride past it untouched. A jumping bike lands one number higher: a 5 lands as a 6, a 13 as a 14, a 2 as a 3. The formation does not re-factorise on landing: the bike stays a 6 (its number ringed on the jacket) until you next swipe up or down, when the new score is factorised into primes and the formation rebuilds as usual. The score is always the product of the bikes: at 30 = 5·3·2, jumping the 5 gives 6·3·2 = 36, shown at once, and the peak follows. A jumped bike behaves as its new number: a 6 smashes anything below 6 and is hit by anything of 6 or more, and a hit divides the score by 6. Every rider of a pack jumps (three 2s land as three 3s), a second jump adds 1 again, and bikes in the air are out of reach of anything in the road.
- Now and then a row is a **smash wall**: one barricade across the whole road, every lane holding the same small prime, standing in front of a battered panel striped in the hazard colour with a lamp post at each end. It can't be dodged, so it is a puzzle: see it coming and swipe to a number whose every prime is bigger than the wall's. A wall of 2s needs an odd score (9, 15, 25…), a wall of 3s a score with no 2 and no 3 (25, 35…), a wall of 5s one with no 2, 3 or 5 (7, 11, 49…). Any bike whose number is the wall's prime or smaller is hit as usual: it loses a rider and the score is divided by its number. The holograms, the panels and the lamps burn bright and flash while the wall would hurt any of your bikes, and go dim and steady once your number clears it. Clear one with no hit and the rest of it comes down in a burst of wreckage, with a camera punch-in and a longer hit-stop; there is no other reward for now. The first wall comes after 15 to 25 rows (30 to 45 s), then one every 20 to 30 rows (about 36 to 54 s). The first two are 2s, the next two 2s or 3s, and from the fifth 2s, 3s or 5s. A wall is only placed when your bikes already clear it, or a number at most three swipes away does, with time to get there (it appears about 320 m ahead, 4.9 s even at top speed; three swipes take 1 s). It stays put if your number changes after it appears: solve it again. Walls keep 200 m clear of a fork, 150 m past a merge and 120 m from a jump ramp, and never come during the title screen or the tutorial. Walls draw their own random numbers, so `smashWalls: false` in `tuning.ts` (or the debug panel) leaves a seeded run exactly as it was before them.

Controls, one action per swipe:

| Swipe | Keys | Does |
| --- | --- | --- |
| left / right | arrows, A / D | move the formation one lane |
| up / down | arrows, W / S | score +1 / -1 |
| up-left / up-right | Q / E | score +1, new bikes line up to that side of the lead bike |
| down-left / down-right | Z / C | score -1, same |
| pause button (beside the sound button) | Esc | pause and resume (Enter, Space or a tap on the card also resume) |

The lead bike is the largest prime (after a jump, the bike that was). It keeps its lane when the score changes; the others line up beside it, largest first.

## Run it

```
npm install
npm run dev        # then open the address it prints (also works from a phone on the same wifi)
npm test           # rules tests, no browser needed
npm run build      # site in dist/ (game + garage)
npm run build:single   # one self-contained file: dist-single/index.html
node scripts/bench.cjs # performance benchmark (see *Performance* below)
```

Useful addresses while developing:

- `/#debug` (or press the backquote key) opens a panel of sliders for the rules and the look. Its Camera folder holds the `cinematic` slider (0 is the plain camera, for anyone who gets motion-sick; 1 is everything) and every camera mood and move.
- The debug panel's Look folder has *stagger spread* and *stagger ease*: how long the last bike of a big formation waits before following a lane change (0.085 s; 0 sets every bike off together) and how softly the bikes ease across. A bike is never drawn more than half a lane from where the rules have it.
- `/?ramp=near` stands a jump ramp in the lead bike's lane 150 m ahead; `?ramp=often` puts one every 300 to 500 m. The debug panel's Look folder has *ramp run-up* (`look.rampRunup`): 0 paints no run-up, and the picture is then exactly as before it.
- `/?drop=near` puts the road up on level 1 and brings it down at a fork 220 m ahead, with the formation lined up for the branch that drops and the stretch past the fork clear, so it ends in a broken deck. `?drops=0` (or the debug panel's Look folder, *drops*, `look.drops`) sets how many roads coming down a level are broken decks as a share of the usual: 0 draws none, and the picture is then exactly as before them. The Camera folder has *drop follow* and *drop hold max* (`cinematic.dropFollow`, `cinematic.dropHoldMax`), how the camera holds back as the bikes fall.
- `/?wall=near` stands a smash wall of 2s across the road 150 m ahead (`?wall=near3`, `?wall=near5` for 3s or 5s); `?wall=often` brings one every 4 to 6 rows. The debug panel's Camera folder has *wall punch-in* and *wall hit-stop*.
- `/?seed=3` fixes the obstacle layout. `&score=30` sets the starting score, `&lanes=7` the road width, `&skip=200` starts 200 m down the road, `&quality=3` pins the graphics quality (0 to 3), `&palette=steel` draws every run in one palette (see *Palettes*).
- `/garage.html` shows the prime ladder: each prime with its bike, twelve at a time. Tap for the next twelve.
- `/garage.html?obstacles` shows the obstacle ladder: what stands for each prime in the road. `?obstacles=close` shows each on its own, framed to fit and named (`&cols=3&from=6&count=6` for larger cells, a few at a time).
- `/garage.html?palettes` shows every palette's prime scale side by side, as deuteranopia sees it too, with the colour difference between neighbours. On the prime ladder, P steps through the palettes; `?palette=` works there as well.

## How it's organised

The rules and the drawing are kept apart, so either can change without disturbing the other.

```
src/sim/       The rules. Plain data, fixed 60 Hz step, seeded randomness. No Three.js, no DOM.
  sim.ts         state, step(), intents in, events out
  primes.ts      factorising and counting primes
  tuning.ts      every gameplay number
  rng.ts         seeded random numbers
src/input/     Keyboard and touch, turned into intents ("change lane left").
src/render/    Everything you see. Reads the state, listens to events, never changes the rules.
  view.ts        camera, bike lights, bloom, shake
  director.ts    the camera director: moods that follow the situation, fork pull-back, crane-up,
                 punch-in, the wipeout shot, the hand-held feel
  world.ts       road ribbons, barriers, streetlights, footbridges, lantern strings
  elevation.ts   how high the roads are along their length, ramps and broken decks included, and the bikes' path off a broken deck (pure functions, tested)
  drops.ts       broken decks: which roads coming down a level end in one, where the edge is and how far the fall carries,
                 kept clear of everything the rules will judge (pure functions and a small planner, tested)
  brokenDeck.ts  the broken deck as drawn: the ragged edge, the warnings on the approach, the far side of the span
  curveAway.ts   how the branch you did not take bends away behind the towers (pure functions, tested)
  city.ts        the towers beside the road, in three layers, built from a library of shapes and merged
  signs.ts       neon signs, road signs and advertising screens, lettered in Chinese
  bike.ts        bike generator: seed + tier -> BikeSpec (data) -> model
  colors.ts      the live palette: every palette colour, one per prime shared by bikes and obstacles, updated as it drifts
  palettes.ts    the palettes: each one's prime scale and city light, and the choice of palette for each run
  drift.ts       the palette drift: the blend in OKLab, the schedule, the colour remap, the pairs it avoids
  remap.ts       the drift's shader pieces: OKLab on the graphics card, and the colour remap
  colorMath.ts   colour difference (CIEDE2000), OKLab and simulated colour blindness, for checking palettes
  labels.ts      floating numbers
  font.ts        Zen Dots, the typeface of the numbers and the HUD: bundled with the game (SIL Open Font License), never fetched from Google
  obstacles.ts   everything in the road: pooling, enemy riders, hologram numbers, the lights that follow them
  obstacleModels.ts  the obstacle ladder's models (holo-cone to mega-spire), each merged by material and shared; rust, graffiti and failing lights are in the shared materials
  hazardEdges.ts     where the hazard edge strips run: each vertex's distance to its model's real edges (pure, tested)
  ramps.ts       jump ramps: the lit kicker, its chevrons and its "+1"
  walls.ts       smash walls: the striped panels, light strip, lamp posts and road light behind each lane's part
  runup.ts       the ramp run-up: the chevrons painted along a ramp's lane for the 2.5 s before it, at least 100 m (one draw each, painted in its shader)
  runupPattern.ts  how long the run-up is, where its chevrons fall and how bright they are (pure functions, tested)
  times.ts       the times signs: the glowing "×" between neighbouring riders (one instanced draw)
  bursts.ts      flashes, shockwave rings, debris
  trail.ts       tail-light streaks
  wrecks.ts      wipeouts: destroyed bikes going down and sliding
  bend.ts        curves the road in the distance (drawing only; the rules stay straight)
  batch.ts       merges the meshes that never move relative to each other into one per material (bikes, lamps, footbridges)
  lens.ts        edge streaking at speed, colour fringing, vignette, grain, depth of field,
                 widescreen flares
src/audio/     Sound, driven by the same events.
  music.ts       the soundtrack, synthesised live (no audio files)
  sfx.ts         smashes, hits, score blips
src/hud.ts     The score (the peak), distance, banners; places the dial at the bikes' height.
src/dial.ts    The dial: speed ticks, the number you are on in segment digits, and "=".
src/main.ts    Wires it together.
scripts/       bench.cjs, the performance benchmark; pixdiff.cjs, which compares two frames pixel by pixel;
               equation-frames.cjs, frames of the dial and the times signs.
test/          Rules tests (factorising, formations, smashing, armour, jump ramps, smash walls, determinism), the road height and the broken decks
               (which become drops, the fall, nothing met in the air over 40 seeded runs), the ramp run-up's pattern,
               the palettes (prime scales, hazard colours), the palette drift and the hazard edge strips.
```

Adding a mechanic usually means: a new intent in `src/input`, a rule and an event in `src/sim`, numbers in `tuning.ts`, and something in `src/render` that reacts to the event.

Lighting is deliberately cheap. Most light is faked with bright materials, soft additive patches on the road, and bloom. Only a few real lights exist (headlight, tail light, three streetlights, three for obstacles) and they move to whatever is nearest the bikes.

The city is cheap in the same way. Every tower in a layer (near, middle, far) is merged into one mesh per window style, plus one for structure and neon and one for the blinking beacons, so the whole city is 18 draw calls plus its signs and screens. The vertex shader slides each tower's slot along the road and wraps it round to the far end, and a tower grows up out of the ground in the fog as it comes into range, so none pops in. The nearest faces get fine detail in the same shader (smaller windows split into panes, panel seams, recessed bands, ledges, varied tone) and smear along the road as they rush past at speed, so the eye stays on the road; `battlebike.cityLook.blur` and `.detail` (also in the debug panel) set them, and 0 turns either off. The towers come from one fixed seed, so the city is the same every run; the near row repeats every 600 m.

The wet road is a real reflection: the scene is drawn a second time, upside down and at half size, and smeared into the road surface. It doubles the draw calls, so it is the first effect switched off if the frame rate drops (`quality` in the debug panel; see *Performance*).

The lens (`src/render/lens.ts`) is one full-screen pass at the end. It also carries a slight **depth of field**: the lead bike is in focus and the far city a little soft, read from the scene's depth buffer, reusing the reads the edge streak already makes, so it adds no pass. On a near miss the focus pulls briefly to the obstacle just passed; on the crane-up at the top of a climb it pulls out to the city below. The road ahead is never blurred out to `dofClear` metres (110), and nor are the floating numbers. **Widescreen flares** are thin horizontal streaks from bright lights above the horizon (streetlamps, signs, far tail lights), each in its own light's colour, made by two small passes at a sixteenth of the width; they are never drawn across a floating number. The floating numbers are found by the frame's alpha, which their sprites cut. In the debug panel's Look folder, *depth of field*, *focus pulls* and *flares* at 0 switch each off, and the picture is then exactly as it was without them. All of it goes with the lens pass at quality 1 and below.

**Performance.** Most of a frame's draw calls are the bikes (yours and the enemy riders), each built from about seventy parts and drawn twice (the scene and its reflection). Inside a bike's armour, jacket, arms and head nothing moves, so each is drawn as one mesh per material, and the frame's parts too while the bike is whole (it flies apart part by part when it changes); the wheels stay as they are, because their hair-thin spokes would sparkle differently. Lamp poles, gantries and footbridges are merged the same way (`src/render/batch.ts`). A side road's surface is a sheet much wider than its road, so each frame the cells of the sheet wholly off the road are left out of what is drawn: its shader would light them only to throw them away. The lens pass finishes with the tone mapping and encoding for the screen, so there is no separate output pass while it is on.

Phones and tablets (a coarse pointer) start at 1.5x resolution, desktops at up to 2x. If the real frame rate stays under 45 a second (averaged over 90 frames at a time, on the wall clock, not the game's clock, which stands still in a hit-stop; pauses are skipped), the graphics step down one thing at a time and never step back up: first the resolution from 2x to 1.5x, then the reflection, then the lens pass (with its depth of field and flares), then the resolution to 1x. `?quality=3` pins the quality and stops it.

`node scripts/bench.cjs` measures a frame on the software renderer (Chromium with SwiftShader) under a deterministic harness: a fixed 60 Hz clock, seeded `Math.random`, `?seed=3&score=30&skip=800&quality=3`, so the same build always draws the same frames. It reports draw calls, triangles, shader programs, textures and render targets per frame, the JavaScript time (`--profile` splits it by source file), the time of each render pass (`--passes`), a restart (`--restart`), which parts of the scene cost the most (`--ablate`), what each draw call drew (`--breakdown`), and the quality's own steps on a slow clock (`--auto --fps 20`). `--size phone` is 390x844 at 2x; `--shots 12,120,360` saves those frames, and `node scripts/pixdiff.cjs a.png b.png diff.png` compares two. Timings on a software renderer are a proxy for a real graphics chip, not a measurement of one.

The road is a list of stretches, each with a left and right edge given as lane numbers (`state.road`), plus the next fork (`state.fork`) until you reach it. `roadView()` gives the road as it should be drawn, including side roads: the other branch, and both branches' roads about to merge. They are the same whichever branch your lead bike is lined up for, so changing lane before a fork never makes a road appear or vanish; the lamps, gantries and footbridges beyond the fork glide to the level of the branch you line up for. After the fork, the branch you did not take runs on beside you for 170 m, then bends away sideways along a widening arc and ends behind the near row of towers 420 m past the fork, well before the rules forget it at 500 m, so it never vanishes in view; its own joining road and anything on it go with it. `laneCount`, `minLanes`, `maxLanes` and the fork distances in `tuning.ts` control it (`forks: false` switches forks off). The scenery is built round the widest the road can get. The road surface, markings and barriers are ribbons drawn by shaders that read each ribbon's edges and height from a small texture. Everything is drawn relative to the bikes, which stay at height zero: when your road climbs a ramp, the ground, the buildings and the other roads sink away beneath it.

Each prime always gets the same bike: the prime is the generator's seed, and its place in the list of primes sets its class. There are five classes: scooter (2, 3), street bike (5, 7, 11), long low cruiser (13, 17, 19), enclosed superbike (23 to 37) and titan (41 and up). A prime's power shows as layers of armour plating, and the bikes of a formation are joined by beams of light.

## Palettes

A palette (`src/render/palettes.ts`) is the colours of the primes and the light of the city (sky, haze, windows, neon, streetlights, signs). The first run of a page load always starts in **Ink and vermilion**; each restart after a wipeout jumps straight to another, from a shuffled round of the rest, never the one just used and never the one on screen. The others are Steel to ember, Sodium and jade, Dusk to dawn, Acid on graphite, Moonlight and ice, and Paper lantern.

**Palette drift.** During a run the palette changes slowly. It holds for about a minute, then every colour (sky, fog, towers, windows, neon, signs, road, streetlights, the primes on bikes, obstacles and holograms, the hazard colour) eases into the next palette over about two minutes, holds, and moves on (`src/render/drift.ts`). The blend is in OKLab, a perceptual colour space, so the lightness stays even part way. A bike and an obstacle of the same prime read one shared colour, so they always match, mid-blend included. The drift never goes back to one of the last three palettes it showed while another will do, and it blends only between pairs whose hazard colour stays clear part way across: mid-blend the hazard colour can't keep all its rules below (nothing is that far from every colour of two palettes at once), so for the drift it must stay at least 10 apart from every blended prime and city light, and neighbouring primes at least 2 apart, all the way across. Ten pairs fail that and are never blended (`DRIFT_AVOID`). In the debug panel's Look folder, `paletteDrift` sets how fast it goes (0 holds the palette for the whole run, and the picture is then exactly as before the drift) and *palette step* the seconds per step (a third holding, the rest blending). `?blend=ink,jade,0.5` holds a blend half way, for looking at one.

Nothing is rebuilt when the palette changes, at a restart or during a drift. The colours live in one place (`src/render/colors.ts`) and the drawing reads them every frame. The city is built once and each vertex remembers which palette colour it came from, so its shader paints it in the live colours. The sky has one small texture per palette and blends between two in its shader. Textures with palette colours drawn into them (the shop signs, graffiti, ramp chevrons, holograms, jacket numbers, and the windows lit in the palette's own colours) are drawn once in the page's first palette and carried onto the live colours by a colour remap in their shaders, which moves one colour exactly onto another and leaves white and black alone. Bikes are recoloured in place the same way.

Each palette also has a **hazard colour** that obstacles carry, chosen to sit opposite the palette's own hues: no prime, window, neon, barrier strip, streetlight or sky glow is that colour (at least 25 apart in colour difference from every prime and city light, 45° round the hue circle from every one with a hue of its own, and at least 10 apart from every prime as deuteranopia sees them). Ink and vermilion has cold aqua, Steel to ember and Dusk to dawn acid green, Sodium and jade hot pink, Acid on graphite hot magenta, Moonlight and ice hot coral, Paper lantern electric blue. In the debug panel's Look folder, `hazard` at 0 draws obstacles exactly as they were before (no hazard colour, darker, smaller).

A palette's primes are an ordered scale: each prime from 2 to 37 is brighter or warmer than the one below, so "is that bigger than me?" reads at a glance, and neighbouring primes are at least 8 apart in colour difference (CIEDE2000; at least 4.5 as deuteranopia sees them). Beyond 37 each prime takes the top colour a fifth of the remaining way closer to near-white. A bike's bodywork is painted in its prime's hue. `test/palettes.test.ts` checks all of this for every palette.

`?palette=<id>` (ink, steel, jade, dusk, acid, moon, lantern) or the debug panel's `palette` pins one, which also stops the automatic choice and the drift.

## The equation on the screen

The screen reads as an equation along the row of bikes (Ed, 2026-12-06): at 360 with bikes 5, 3, 3, 2, 2, 2 it says **360 = 5 × 3 × 3 × 2 × 2 × 2**, that is 360 = 5 × 3² × 2³.

- **Score**, top left: the highest number reached this run (the peak). It pulses when it rises. Distance stays top right.
- **The dial**, fixed in the bottom left corner (`src/dial.ts`, sized by `src/hud.ts`; Ed, 2026-12-06): a half ring of tick marks from 8 o'clock over the top to 2 o'clock, with no background or panel. The ticks **count the number you are on**, one tick per 2, every fifth longer, lit from 8 o'clock with the leading one white-hot: **one time round is 60**, and past it the ticks start again from 8 o'clock in a deeper colour, over the last lap's (shown dimmer). So 30 is half way round the first lap, 58 nearly all of it, 61 the second lap's first tick, and 360 the seventh lap's; each lap is a deeper shade of the accent, closing on a limit so the deepest still shows. Inside is the number you are on in slanted seven-segment digits, with faint ghost segments behind the lit ones, followed by an **equals sign** in the same style. Up to three digits sit inside the ring; a longer number runs out of the ring's open side to the right, toward the bikes, and shrinks only if it would reach the pause and sound buttons (a bot reaches millions). It is drawn in the palette's accent colour (the jump ramps' colour), the laps as deeper shades of it, and follows the palette drift; it pulses when the number changes and fades out at a wipeout. It is a small canvas at the screen's pixel ratio, redrawn only when the number or the colour changes, and smaller on a phone. It does not show the speed.
- **The times signs** (`src/render/times.ts`): a small glowing "×" floats between each two neighbouring lanes, half way across at about the height of the bikes, so a pack reads as one factor (Ed, 2026-12-06: between lanes, not every bike): at 360 the row reads 5 × 3² × 2³, the jackets carrying the powers. It moves with the formation (the stagger, the drift; a bike riding up from behind fades its signs in), jumps with jumping bikes, never covers a jacket number, is drawn in the palette's accent and follows the drift. It glows on its own and stays clear of the lens: like the floating numbers it cuts the frame's alpha, so no depth blur or flare falls on it, and it is left out of the wet-road reflection. All the signs are one draw call. A jumped bike (a 6 from a 5) keeps its signs: the score is still the product of the bikes, 36 = 6 × 3 × 2. They replace the beams of light that used to join the bikes. In the debug panel's Look folder, *times signs* (`look.timesPerRider`) at 1 puts one between every two riders instead, packs included (5 × 3 × 3 × 2 × 2 × 2), and *times sign size* and *glow* (`look.timesSize`, `look.timesGlow`; 0 hides them) tune them.
- `node scripts/equation-frames.cjs` saves frames of all this under the bench's deterministic harness (scores 30, 48, 58, 360 and 1081080, a lane change, three palettes, a jump, the pause card, the tutorial).

## Reading the numbers

Each of your riders wears their prime on the back of their jacket. A power is a pack: 8 = 2³ rides as three 2s in one lane, two abreast with the third behind, and a hit takes one of them out. Enemy riders wear their number too, and also show it as a hologram overhead, like every other obstacle.

## Title screen and tutorial

The title card offers **Play** (Enter) and **Tutorial** (T). The tutorial (`src/tutorial.ts`) keeps the road clear and asks for one thing at a time, waiting until each is done: it opens with the goal (you ride the number in the dial; make it as big as you can; your score, top left, is the highest you reach) while the score and the dial glow; then change lanes; go up to 4 (two riders on 2: the number of riders is the power); go up to 6 (a prime per lane); go up to 12 (two riders on 2, one on 3). It then sends a single 2 at the 2s (following their lane while it is far off, and sending another if it is missed) and explains the hit: 12 ÷ 2 = 6, the 2's power drops from 2 to 1. Then down to 5 and a row of 2s and 3s to smash, and a jump ramp in the bike's lane (another if it is missed), after which the bike rides as a 6 until the player swipes to re-form. Whenever the player has gone past the number asked for, the card steers them back. Last come the warning (the same number or bigger costs a rider; reach 1 and you are out), "Good luck!", and the same ride carries on as the game. The tutorial only places things on the road and reads the simulation's state and events; `test/tutorial.test.ts` walks every stage on a real simulation. `?tutorial` in the address starts it directly. On a touch screen the cards and the opening hint say "swipe"; with a keyboard they name the arrow keys, in words.

## Riders

Riders shift about in the saddle, easing between poses chosen in `nextPose` (`src/render/view.ts`). Most are small; rarely one looks back, tucks down, sits up, raises a fist, or trails a steel pipe along the road in a shower of sparks. In the console, `battlebike.look.forcePose = 'pipe'` (or `'fist'`) makes every rider do it.
