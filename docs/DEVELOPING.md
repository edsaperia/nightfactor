# Developing

How to run the game is in the [README](../README.md#run-it). This file holds the addresses, URL switches, debug panel, garage pages and [the workshop](#the-workshop) used while developing.

## Every URL switch

Every switch the code reads from the address, by page: what it does, where it is read (under `src/`), and where it is described. *here* marks a switch described only in this table. Most switches change only the look and are for review; the ones that change the run (seed, score, rules) are marked *run*. A new switch gets a row here in the PR that adds it.

### The game (`/`)

| Switch | What it does | Read in | Described in |
| --- | --- | --- | --- |
| `?seed=3` | fixes the obstacle layout (*run*) | `main.ts` | [below](#useful-addresses) |
| `&score=30` | the starting score (*run*) | `main.ts` | [below](#useful-addresses) |
| `&lanes=7` | the road's width at the start (*run*) | `main.ts` | [below](#useful-addresses) |
| `&skip=200` | starts that many metres down the road (*run*) | `main.ts`, `sim/stages.ts` | [below](#useful-addresses) |
| `&quality=3` | pins the graphics quality, 0 to 3 (3 everything, 2 no lens, 1 no lens or reflection, 0 the same at 1x; before question 657, 2 was no reflection) | `main.ts` | [below](#useful-addresses), [PERFORMANCE](PERFORMANCE.md) |
| `?scale=0.75` | draws the picture at that share of the window's CSS pixels and holds it, as the quality ladder's levels below 1x do (0.85, 0.75, 0.6: question 665): quality 0 with the light bloom unless `?quality=` or `?bloom=` says otherwise; the browser stretches it to the window and the output pass sharpens it. `&sharpen=0.6` how hard (0 to 1; `look.upscaleSharpen`; 0 shows it unsharpened) | `main.ts`, `render/view.ts` | [PERFORMANCE](PERFORMANCE.md#the-quality-ladder), [LOOK](LOOK.md) |
| `/overlap.html?js=9&gpu=8` | a page of its own, not the game: `js` ms of JavaScript and `gpu` ms of GPU each frame (a shader loop tuned by the GPU's timer) and nothing read back, to tell whether the browser lets the two overlap; it says whether the frame follows their sum or the larger. `&scale=0.6`, `&desync=1` (a low-latency canvas), `&loop=` (no timer) | `public/overlap.html` | [PERFORMANCE](PERFORMANCE.md) |
| `?bloom=lite` | the bloom from quarter resolution (`look.bloomLite`, a step of the quality ladder), the quality pinned; `?bloom=full` from half, as on the top levels | `main.ts` | [PERFORMANCE](PERFORMANCE.md#the-quality-ladder) |
| `&palette=steel` | one palette for the whole run (no drift) | `main.ts` | [LOOK](LOOK.md#palettes) |
| `?notitle` | skips the title card | `main.ts` | [The whisper](#the-whisper) |
| `?harness` | skips the title card and the loading screen (the scene harness) | `main.ts` | [The scene harness](#checking-a-visual-change-the-scene-harness) |
| `?tutorial` | starts on the title card even with other switches given | `main.ts` | [SCREENS](SCREENS.md) |
| `?replay=CODE` | plays a run back to its pause | `main.ts` | [below](#useful-addresses), [SCREENS](SCREENS.md) |
| `&replaylead=9` | plays the replay's last 9 s on screen (2 by default) | `main.ts` | [SCREENS](SCREENS.md) |
| `?slow=0.1` | runs everything, rules and drawing, at that fraction of the speed (0.1 a tenth), to look closely at animations; like `?seed`, it skips the title card | `main.ts` | here |
| `?speed=150` | rides at that speed whatever the number (*run*, for looking only) | `main.ts` | [below](#useful-addresses) |
| `?mirror=half` | the wet-road reflection at half of each scene dimension, as before 2026-12-13 (the default is a third, `look.mirrorScale`; `?mirror=third` names it) | `main.ts` | [PERFORMANCE](PERFORMANCE.md#the-three-trials-on-for-everyone-2026-12-13) |
| `?streak=full` | the lens's five reads along every speed streak, as before 2026-12-13 (the default reads fewer on short streaks, `look.adaptiveStreak`; `?streak=adaptive` names it) | `main.ts` | [PERFORMANCE](PERFORMANCE.md#fewer-lens-reads-on-short-streaks-on-since-2026-12-13-streakfull-for-the-old-five-reads) |
| `?asphalt=texture` | the asphalt's relief from three more texture reads, as before 2026-12-13 (the default takes it from one sample, `look.asphaltGradient`; `?asphalt=gradient` names it) | `main.ts` | [PERFORMANCE](PERFORMANCE.md#asphalt-relief-from-one-sample-on-since-2026-12-13-asphalttexture-for-the-old-reads) |
| `?topspeed=0.85` | flattens the city's top speed by that factor instead of 0.9 (`speedTopFactor`; 1 is the curve before rules 25): the same up to 1,000, eased to that share of the old speed above it (*run*: the run keeps no replay code) | `main.ts` | [RULES](RULES.md#your-number-your-speed-and-your-bikes) |
| `?tune` | opens the options panel at the start | `main.ts` | [SCREENS](SCREENS.md#the-options-panel) |
| `?set=classic` | the named obstacle mix (*run*) | `obstacleMix.ts` | [below](#useful-addresses), [RULES](RULES.md#the-obstacle-mix) |
| `?mix=60,30,10` | the obstacle mix's three shares (*run*) | `obstacleMix.ts` | [below](#useful-addresses) |
| `&above=3` | how many primes above your number band B reaches (*run*) | `obstacleMix.ts` | [below](#useful-addresses) |
| `&top=1000` | band C's top, × your number (*run*) | `obstacleMix.ts` | [below](#useful-addresses) |
| `&road=6.5,9` | the road's average and most lanes (*run*) | `obstacleMix.ts` | [below](#useful-addresses) |
| `&extras=0` | the big extras below 340 off (*run*) | `obstacleMix.ts` | [below](#useful-addresses) |
| `&stages=0` | classes by value, not by stage; `&stages=3,5,7` sets where the stages begin (*run*) | `obstacleMix.ts` | [below](#useful-addresses) |
| `&mid=25` | the share of band A that is the stage's mid things (*run*) | `obstacleMix.ts` | [below](#useful-addresses) |
| `?levels=index` | obstacle primes by place among the primes, as before the log scale (*run*) | `main.ts` | [RULES](RULES.md#which-prime-the-log-scale) |
| `?machines=0` | the big machines off (*run*) | `main.ts` | [RULES](RULES.md#big-machines-clear-road-numbers-and-switches) |
| `?variety=often` | the extra big obstacles below 200 five times as often (*run*) | `main.ts` | [below](#useful-addresses) |
| `?trio=often` | every titan that can spans three lanes (*run*) | `main.ts` | [RULES](RULES.md#big-machines-clear-road-numbers-and-switches) |
| `?arch=often` | every three-lane titan an arch; `?arch=0` none (*run*) | `main.ts` | [RULES](RULES.md#titan-arches) |
| `?mecharch=often` | every three-lane titan a mech over three lanes, its middle open (no titan arches); `?mecharch=0` none, or a share; `?mecharch=near` one 300 m ahead, its open middle in the lead bike's lane (*run*) | `main.ts` | [RULES](RULES.md#every-mech-two-to-five-lanes) |
| `?longwreck=often` | every long vehicle that can lies on a diagonal (*run*) | `main.ts` | [below](#useful-addresses) |
| `?traffic=often` | every car a running car; `?traffic=0` none (*run*) | `main.ts` | [below](#useful-addresses) |
| `?stomp=near` / `?lift=near` | a two-lane titan 300 m ahead whose foot stomps (lifts), walking toward you (`&walk=away` away; since rules 19 only walkers have a moving foot); `=often` every mech that can, `=0` none (*run*) | `main.ts` | [below](#useful-addresses), [RULES](RULES.md#mechs-that-stomp-and-lift-their-feet) |
| `?walk=often` | every two-lane mech piece that can walks; `=0` none; `=toward`/`away` with `?stomp=near` (*run*) | `main.ts` | [below](#useful-addresses), [RULES](RULES.md#walking-mechs) |
| `?giant=near` | a giant mech 300 m ahead; `=often` every colossus that can; `=0` none (*run*) | `main.ts` | [below](#useful-addresses), [RULES](RULES.md#giant-mechs-the-fortress-class) |
| `&giantlanes=3` | the review giant's width, 3, 4 or 5 | `main.ts` | [below](#useful-addresses) |
| `&gait=0..8` | the review giant's feet (stay, stomp, lift) | `main.ts` | [below](#useful-addresses) |
| `?pairs=often` | every lone big machine that can is given an opponent; `=0` none (*run*) | `main.ts` | [below](#useful-addresses), [RULES](RULES.md#fighting-pairs-placed-on-purpose) |
| `?stage=near` | a thing of each size tier in every lane no bike rides in | `main.ts` | [below](#useful-addresses) |
| `?ramp=near` | a jump ramp 150 m ahead; `=often` one every 300 to 500 m (*run*) | `main.ts` | [below](#useful-addresses) |
| `?runupclear=0` | sets `tuning.rampRunupClear` for the run: 0 keeps only the old 40 m clear before each ramp, the drawing fixing the run-up's length as before (*run*) | `main.ts` | here; the setting in [RULES](RULES.md#nothing-stands-on-the-run-up) |
| `?wall=near` | a smash wall of 2s 150 m ahead (`near3`, `near5`, `mixed`, …) (*run*) | `main.ts` | [below](#useful-addresses) |
| `?fork=split` | a fork 220 m ahead whose divide runs past the lead bike (`splitup`) (*run*) | `main.ts` | [below](#useful-addresses) |
| `?drop=near` | the road comes down a level at a fork 220 m ahead, a broken deck (*run*) | `main.ts` | [below](#useful-addresses) |
| `?river=near` | a river crossing just ahead (*run*) | `main.ts` | [below](#useful-addresses) |
| `?bridge=` | the kind of bridge every crossing is | `main.ts` | [GLOSSARY](GLOSSARY.md) |
| `?hyperspace=near` | hyperspace 450 m ahead; `=below` starts just below where it begins (*run*) | `main.ts` | [GLOSSARY](GLOSSARY.md), [HYPERSPACE](HYPERSPACE.md) |
| `?ca=0` | no chromatic aberration on your riders as they reform in hyperspace; `=2` twice as strong (`look.ca`, the debug panel's *reform split*) | `main.ts` | [HYPERSPACE](HYPERSPACE.md#the-riders-are-figures-of-light) |
| `?stars=0.5` | the starfield's stars at that stage whatever the number (0 points just after the transition, 1 long lines at the ceiling; `STARS.stage`); `&wink=2` seconds for the stars to wink in (1); `&starlen=0.08` a streak's length at the ceiling (0.045); `&winkloop=4` the wink-in again every 4 s. The debug panel's Look folder has sliders for the three and a *wink the stars in again* button (`battlebike.view.hyperspace.winkAgain()`); `node scripts/star-wink-frames.cjs` shoots the wink-in at phone size | `main.ts`, `render/hyperspace.ts` | [HYPERSPACE](HYPERSPACE.md#the-stars-wink-in-and-streak) |
| `?smear=0` | no light smear behind the riders of light crossing lanes; `=2` twice as strong; `&smearlen=0.5` seconds of path; `&smearca=0` no colour split in it | `main.ts` | [HYPERSPACE](HYPERSPACE.md) |
| `?hop=0` | in hyperspace the riders of light cross lanes as the bikes do (trailing, drift, arc, lean); as it is they move with the rules' line (`look.hop`, the debug panel's *light riders cross with the rules*). `?hopsplit=0.5`: the reform split's strength on each lane crossed, a share of `?ca`'s (`look.hopSplit`) | `main.ts` | [HYPERSPACE](HYPERSPACE.md) |
| `?hyperdrift=1` | the palette drifts at the city's pace in hyperspace too (3 times as fast by default; `look.hyperDrift`) | `main.ts` | [LOOK](LOOK.md#palette-drift) |
| `?bridgeair=1.6,3.0` | the air time over an open drawbridge placed at 30 m/s and at 145 m/s, seconds (`tuning.bridgeAirSlow`, `bridgeAirFast`; the debug panel's two *drawbridge air time* sliders); `?bridgeleap=0` every drawbridge the fixed 56 m at 15° of before rules 27. No replay code with either. Try with `?river=near&bridge=drawbridge&score=1024` (*run*) | `main.ts` | [LOOK](LOOK.md#open-drawbridges) |
| `?recrystal=0.6` | seconds the dial's liquid crystals take to recrystallise at each change of the number in hyperspace (`RECRYSTAL.time`, 0.6; `0` none, the pattern as it was; the debug panel's Look folder) | `main.ts`, `dial.ts` | [SCREENS](SCREENS.md#the-dial) |
| `?splitloss=0` | your riders lost at a split in hyperspace ride off whole up the other branch, as before: no colour split on them in the polygon tunnel, no coming apart at the divide (`LOSS` in `render/view.ts`; the debug panel's *split loss* sliders). Look only | `main.ts` | [HYPERSPACE](HYPERSPACE.md#riders-lost-at-a-split) |
| `?archchev=0` | no chevrons on an arch's outer lanes in hyperspace (`ARCHCHEV` in `render/rowLanes.ts`; the debug panel's Look folder: on, and their dim level). Look only | `main.ts` | [HYPERSPACE](HYPERSPACE.md#chevrons-on-an-archs-outer-lanes) |
| `?polys=0` | no count-in of polygons before each arch in hyperspace (`look.polys`, the debug panel's *polygon count-in before arches*; on for everyone since 2026-12-14). `?treedim=0.35`: trees off the road at that share of their light, points unlit (`look.treeDim`; off by default; alone, 0.35). Look only | `main.ts` | [HYPERSPACE](HYPERSPACE.md#the-count-in-before-an-arch) |
| `?arches=0` | hyperspace without its splits and arches: the puzzle field as it was, at the speed of the number (`tuning.hyperspaceArches`, on for everyone from rules 23; no replay code). `&archclear=1.5` seconds clear after an arch, `&archpoles=0.2` the wave's density, `&archmax=9` most lanes, `&hspeed=0` the speed of the number in place of hyperspace's own (no replay code either) (*run*) | `main.ts` | [HYPERSPACE](HYPERSPACE.md#splits-and-arches-hyperspace-now) |
| `?crystals` | the crystal trees' panel in play (trees grow in hyperspace's arches, on by default): restart, autopilot, the transition (its number, the wave, the trunks, the beat), the transition viewer (a speed slider and Sweep), the trees' look at entry, transition and end, the ribbon's colours, the glass, Copy settings; `?crystals=0` no trees | `main.ts`, `render/grove.ts` | [HYPERSPACE](HYPERSPACE.md#crystal-trees) |
| `?autopilot` | nothing harms the bikes: every obstacle smashed (`tuning.noHits`), no replay code kept (*run*) | `main.ts`, `sim/sim.ts` | [HYPERSPACE](HYPERSPACE.md#crystal-trees) |
| `?cruise=100` | the cruise bot: plays the run to the number that rides at 100 m/s and holds it (nothing harms the bikes, as `?autopilot`; no replay code). `?cruise=40,100,150@60` holds each 60 s once reached, then holds the last; `&cruiseLoop` goes round the list for ever. It plays ahead, not drawn, until it holds the first speed; `&cruiseAhead=0` to watch the climb. `[` `]` change the speed by 10 m/s in play, `{` `}` by 1, as does the debug panel's Cruise slider. Its line is in the debug text and the perf report's *where* (*run*) | `main.ts`, `cruise.ts` | [below](#the-cruise-bot) |
| `&grove.heightTo=100` | any of the crystal trees' knobs (`groveKnobs`), with `?crystals` | `main.ts` | [HYPERSPACE](HYPERSPACE.md#crystal-trees) |
| `?puzzle=0` | hyperspace as before the puzzle field (*run*) | `main.ts` | [below](#useful-addresses) |
| `?ending=now` | plays the ending; `=exact` ends only on reaching the ceiling exactly (*run*) | `main.ts` | [below](#useful-addresses), [RULES](RULES.md#hence-the-refused-rise) |
| `?trick=backflip` | every lone jumper does that trick | `main.ts` | [below](#useful-addresses) |
| `?jump=0` | the old, lower jump | `main.ts` | [below](#useful-addresses) |
| `?peakfx=on` | the High Score's peak flames always on (`off`, `log`) | `hud.ts` | [below](#useful-addresses) |
| `?hzcalm=0` | the hazard colour as before the calm look | `main.ts` | [below](#useful-addresses), [LOOK](LOOK.md#palettes) |
| `?swipeside=40&swipeup=20` | the swipe's bands in degrees: a lane change within `swipeside` of flat (40 by default; 25 until 2026-12-13), straight up/down within `swipeup` of upright (20), a diagonal between (`swipeAngles` in `input/input.ts`) | `main.ts` | [RULINGS](RULINGS.md#hud-dial-and-tutorial) |
| `?hzlight=` `?wash=` `?rim=` `?fill=` `?selflit=` | seeing the obstacles: the hazard highlight on the models, the headlight wash, the neutral rim, the fill, their own lights (each 0 to 2; defaults 0, 0, 0.1, 0.1, 0.5) | `main.ts` | [LOOK](LOOK.md#palettes) |
| `?whitecap=1.2` | how bright a white light on an obstacle may go before the bloom (signs, lamps; 0 holds nothing; the debug panel's Look folder has it as *white light cap*) | `main.ts` | [LOOK](LOOK.md#palettes) |
| `?lights` | the tuning page for seeing the obstacles: the five sliders, palette, city stage, Copy settings; autopilot, and the lanes the bikes do not ride lined with obstacles of every size | `main.ts` | [below](#useful-addresses) |
| `?blend=ink,jade,0.5` | holds a blend of two palettes | `main.ts` | [LOOK](LOOK.md#palette-drift) |
| `?sky=sunset` | that sky whatever the palette | `main.ts` | [below](#useful-addresses) |
| `&strike=2` | lightning that many seconds in | `main.ts` | [below](#useful-addresses) |
| `?zeta=0` | how strongly the zeta range is drawn | `main.ts` | [below](#useful-addresses) |
| `?zetat=1000` | starts the zeta range that far up the strip | `main.ts` | [below](#useful-addresses) |
| `?zeroshift=M` | hyperspace's zeros come M metres sooner (checks only) | `render/hyperspace.ts` | [below](#useful-addresses) |
| `?hyperlead=0` | how far the horizon goes into hyperspace's lead-in | `main.ts` | [below](#useful-addresses) |
| `?critline=0` | hyperspace's critical line as before | `main.ts` | [below](#useful-addresses) |
| `?dots=0` | the critical line and edges style (0 to 3) | `main.ts` | [below](#useful-addresses) |
| `?edges=0` | the hyperspace ribbon's edges as rails | `main.ts` | [below](#useful-addresses) |
| `?ribbonwidth=1` | hyperspace lane width × the city's | `main.ts` | [below](#useful-addresses) |
| `?deck=0` | the flyovers' deck thickness | `main.ts` | [below](#useful-addresses) |
| `?drops=0` | broken decks as a share of the usual | `main.ts` | [below](#useful-addresses) |
| `?rivers=0` | river crossings as a share of the usual | `main.ts` | [below](#useful-addresses) |
| `?mechfall=0` | every felled mech already down (`look.mechFall`, the share seen standing, shot and falling; 0 to 1) | `main.ts` | [LOOK](LOOK.md) |
| `?scenefall=0` | no scenery mech ever felled; `=4` four times as often (`look.sceneFall`) | `main.ts` | [LOOK](LOOK.md) |
| `?riversky=0` | the sky reflected in the river water, 0 to 1 (`look.riverSky`; 0 the water as before) | `main.ts` | [LOOK](LOOK.md) |
| `?join=portal` | every joining road that can is that kind (`gap`, `crumbled`) | `main.ts` | [LOOK](LOOK.md#lighting-the-city-the-road-and-the-lens) |
| `?cityfade=0` | towers grow out of the ground, as before the mist | `main.ts` | [LOOK](LOOK.md#lighting-the-city-the-road-and-the-lens) |
| `?nearfade=0` | the near fade off | `main.ts` | [GLOSSARY](GLOSSARY.md) |
| `?sightfloor=0` | no sight-line floor: in landscape the camera may sit low enough for your riders to hide the road ahead, as before 2026-12-15; `=80` sees over them to the road 80 m ahead (`cinematic.sightFloor`, 60; the debug panel's Camera folder) | `main.ts`, `render/view.ts` | [LOOK](LOOK.md#the-cameras-sight-line) |
| `?follow=0.5` | how far the camera follows the bikes across the road | `main.ts` | [GLOSSARY](GLOSSARY.md) |
| `?lanefit=0` | the camera pulls back by metres, not by lanes | `main.ts` | [below](#useful-addresses) |
| `?bodies=0` | riders without the game body | `main.ts` | [GLOSSARY](GLOSSARY.md) |
| `?plain` | draws the bikes without their reflections and their surface texture (`bikeDetail` in `src/render/bike.ts`, the switches for a bike's costlier surface parts), to see what a struggling device gains | `main.ts` | here |
| `?noenv` | the bikes without their reflections only (`bikeDetail.reflections`) | `main.ts` | here |
| `?notex` | the bikes without their surface texture only (`bikeDetail.texture`) | `main.ts` | here |
| `?nohl` | no headlights in any shader | `render/headlights.ts` | [PERFORMANCE](PERFORMANCE.md) |
| `?peel=0` | the lane peel off | `main.ts` | [below](#useful-addresses) |
| `?calm=0` | calm lane changes off | `main.ts` | [below](#useful-addresses) |
| `?leanmodel=0` | the lane-change lean as before 2026-12-08 | `main.ts` | [below](#useful-addresses) |
| `?dropback=0` | no drop back on a lane change | `main.ts` | [below](#useful-addresses) |
| `?glide=0` | the snap into the lane, as before the glide | `main.ts` | [below](#useful-addresses) |
| `?swing=0` | the glide's ending, as before the swing | `main.ts`, `render/mechs.ts` | [below](#useful-addresses) |
| `?individual=0` | every rider the same, as before | `main.ts` | [below](#useful-addresses) |
| `?ripple=0` | the convoy alone, no front-to-back ripple | `main.ts` | [LOOK](LOOK.md#the-lane-change-lean) |
| `?loose=0` | each pack on its exact grid | `main.ts` | [below](#useful-addresses) |
| `?flock=0` | the packs and lane changes before the flock | `main.ts` | [below](#useful-addresses) |
| `?duel=often` | every pair that can fight fights; `=0` none; a share | `main.ts` | [below](#useful-addresses) |
| `?crossfire=often` | every pair of armed machines that can trade shots does; `=0` none; a share | `main.ts` | [LOOK](LOOK.md#crossfire) |
| `?fights=0.5` | how big the fights are (flash, fireball, recoil, impact, shake, shot speed): 1 by default (made big, 2026-12-15), `=0.5` the pronounced look of 2026-12-14, `=0` the look before either, up to 2; the Look folder's *fights*; the fight sounds read it too | `main.ts` | [LOOK](LOOK.md#fights-made-big) |
| `?roadside=0` | no mechs beside the road; `=often` more | `main.ts` | [below](#useful-addresses) |
| `?roadscene=pair` | every roadside scene that kind | `render/roadside.ts` | [below](#useful-addresses) |
| `?riverscene=ford` | every river crossing that set piece | `render/roadside.ts` | [below](#useful-addresses) |
| `?mechmotion=0` | the mechs stand still | `main.ts` | [below](#useful-addresses) |
| `?shake=0` | no camera jolt on a mech's footfall (0 to 1) | `main.ts` | [LOOK](LOOK.md#heavy-mechs-moving) |
| `?mechtrack=0` | mech torsos do not turn toward the riders | `main.ts` | [below](#useful-addresses) |
| `?obstaclemotion=0` | the other obstacles' idle motion still | `main.ts` | [below](#useful-addresses) |
| `?mech=bulwark` | every heavy mech that design | `render/obstacleCatalogue.ts` | [below](#useful-addresses) |
| `&mechface=toward` | every heavy mech facing you (`away`) | `render/obstacleCatalogue.ts` | [below](#useful-addresses) |
| `?mechparts=0` | every line mech its design's own parts | `render/obstacleCatalogue.ts` | [below](#useful-addresses) |
| `?mechbase=tracks` | every line mech on tracks (`legs`) | `render/obstacleCatalogue.ts` | [below](#useful-addresses) |
| `?concept=bastion` | that one of Ed's concepts wherever it can come | `render/obstacleCatalogue.ts` | [below](#useful-addresses) |
| `?walkers=0` | the mechs drawn as the old siege, hunchback and giant models instead of walkers, for comparison (drawing only; LOOK.md, *Walkers*) | `render/obstacleCatalogue.ts` | [below](#useful-addresses) |
| `?walker=lancer` | every walker that design (`brawler`, `lancer`, `tracker`) | `render/obstacleCatalogue.ts` | [below](#useful-addresses) |
| `?faction=spire` | every mech in one livery; `=none` the old paints | `render/obstacleCatalogue.ts` | [below](#useful-addresses) |
| `?camo=fleck` | that pattern on every mech | `render/mechs.ts` | [below](#useful-addresses) |
| `?camoset=4` | that colour set on every mech | `render/mechs.ts` | [below](#useful-addresses) |
| `?perf` | the performance overlay and the hitch log | `main.ts` | [PERFORMANCE](PERFORMANCE.md) |
| `?loadprofile` | logs the load's full breakdown | `main.ts` | [The load profile](#the-load-profile) |
| `?noahead` | the first frame drawn straight away, its programs not compiled aside first | `main.ts` | [The load profile](#the-load-profile) |
| `?nodrawahead` | the first frame's draws not done ahead, two a frame | `main.ts` | [The load profile](#the-load-profile) |
| `?gltime` | with `?perf`: every WebGL call timed, and a hitch's line ends with the frame's time inside them and the slowest (`gl 96ms: bufferData 81ms ×4`); costs a millisecond or two a frame | `perf.ts`, `glTiming.ts` | [PERFORMANCE](PERFORMANCE.md#firefox-waits-inside-the-frame) |
| `?noserial` | where the browser cannot compile shaders aside (Firefox): the load hands them all over at once, as before | `main.ts` | [PERFORMANCE](PERFORMANCE.md#firefox-waits-inside-the-frame) |
| `?compilebatch=N` | how many shader programs are at work at once behind the loading screen (0: none held back) | `main.ts` | [The load profile](#the-load-profile) |
| `?warm` | the whole shader warm-up, draw included; `&nodraw` without the draw | `main.ts` | [PERFORMANCE](PERFORMANCE.md) |
| `?nowarm` | no warm-up: each shader compiles at its first draw | `main.ts` | [The scene harness](#checking-a-visual-change-the-scene-harness) |
| `?plainpause` | the old pause card | `main.ts` | [SCREENS](SCREENS.md) |
| `?whisper=now` | the whisper's first line a second into play | `main.ts` | [The whisper](#the-whisper) |
| `?whisperdistance=` | the whisper's distance, for one load | `main.ts` | [The audio check](#the-audio-check-and-the-whisper-lab) |
| `?whisperpitch=` | the whisper's pitch in cents, for one load | `main.ts` | [The audio check](#the-audio-check-and-the-whisper-lab) |
| `?whisperphone=0.5` | the phone line's strength | `main.ts` | [The whisper](#the-whisper) |
| `?music=synth` | the synthwave alone; `=fixed` the old fixed-108 soundtrack | `main.ts` | [CODE](CODE.md) |
| `&musicset=` | the music lab's copied settings | `main.ts` | [CODE](CODE.md) |
| `?starlead=raw` | the starfield lead's take: `bright`, `harsh` (the default), `raw` or `off` | `main.ts` | [HYPERSPACE](HYPERSPACE.md#two-phases-mountains-and-starfield) |
| `?ahead=0` | the music played live anywhere; `=1` drawn ahead anywhere | `main.ts` | [The audio check](#the-audio-check-and-the-whisper-lab) |
| `?audiocheck` | the audio check panel | `main.ts` | [The audio check](#the-audio-check-and-the-whisper-lab) |
| `?latency=` | the audio output buffer for one load | `audio/audio.ts` | [The audio check](#the-audio-check-and-the-whisper-lab) |

The debug panel itself opens with `/#debug` (a hash, not a switch).

### The garage (`/garage.html`)

| Switch | What it does | Read in | Described in |
| --- | --- | --- | --- |
| (none) | the prime ladder, twelve at a time | `garage.ts` | [below](#useful-addresses) |
| `?eras` | every size of bike in every era | `garage.ts`, `garageEras.ts` | [below](#useful-addresses) |
| `?tiers` | the old bike classes | `garage.ts`, `garageTiers.ts` | [below](#useful-addresses) |
| `&side`, `&front` | the eras sheet from the side or the front | `garageEras.ts` | [below](#useful-addresses) |
| `&enemy` | as enemy riders | `garageEras.ts`, `garageTiers.ts` | [below](#useful-addresses) |
| `&primes=2,997` | which primes | `garageEras.ts` | [below](#useful-addresses) |
| `&only=exo,light` | which eras (or catalogue cells) | `garageEras.ts`, `garageCatalogue.ts` | [below](#useful-addresses) |
| `&measure` | build times, draw calls and triangles | `garageEras.ts`, `garageTiers.ts` | [below](#useful-addresses) |
| `&pose=up` | every rider in that pose | `garageEras.ts` | [below](#useful-addresses) |
| `&close` | the camera in on each rider | `garageEras.ts`, `garageTiers.ts` | [below](#useful-addresses) |
| `&n=` | the number hyperspace's figures lean for | `garageEras.ts`, `garageCatalogue.ts` | [below](#useful-addresses) |
| `?catalogue&page=tiny` | the obstacle catalogue, a page at a time | `garage.ts`, `garageCatalogue.ts` | [below](#useful-addresses) |
| `&class=car` | one class of the page | `garageCatalogue.ts` | [below](#useful-addresses) |
| `&tier=industry` | one tier of the machines | `garageCatalogue.ts` | [below](#useful-addresses) |
| `&builds=all` | every build (as found, another pose, burning) | `garageCatalogue.ts` | [below](#useful-addresses) |
| `&view=side` | the camera's view (`front`, `high`, `quarter`) | `garageCatalogue.ts` | [below](#useful-addresses) |
| `&face=toward` | the mechs facing you | `garageCatalogue.ts` | [below](#useful-addresses) |
| `&scale=true` | all at one scale | `garageCatalogue.ts` | [below](#useful-addresses) |
| `&factions` | the six designs across the factions | `garageCatalogue.ts` | [below](#useful-addresses) |
| `&camo=0` | the whole-body patterns (0, 1, 2) | `garageCatalogue.ts` | [below](#useful-addresses) |
| `&line=0` | line mechs from the generator | `garageCatalogue.ts` | [below](#useful-addresses) |
| `&cols=4` | cells a row | `garage.ts`, `garageCatalogue.ts`, `garageFaces.ts` | [below](#useful-addresses) |
| `&hazard=0` | how much of the hazard look the catalogue draws (`Obstacles.hazard`): 0 the look before it, 1 all of it, as the debug panel's *hazard* | `garageCatalogue.ts` | here |
| `&variation=1` | builds each model of the page from another seed (its variation; 0 by default), to see more of what its dice give | `garageCatalogue.ts` | here |
| `&hzcalm`, `&mechmotion`, `&mechtrack`, `&obstaclemotion` | as in the game | `garageCatalogue.ts` | above |
| `?obstacles` | what stands for each prime; `=close` each on its own | `garage.ts` | [below](#useful-addresses) |
| `&from=6&count=6` | which cells, and how many | `garage.ts`, `garageFaces.ts` | [below](#useful-addresses) |
| `?palettes` | every palette's prime scale | `garage.ts` | [below](#useful-addresses) |
| `?sky=`, `&palette=` | as in the game | `garage.ts` | above |
| `?faces` | bare-headed riders close up, each from the front and from three-quarters, with the face gear they wear; `?faces=helmets` the helmets (`&palette=` another palette, `&from=40` another first seed) | `garage.ts`, `garageFaces.ts` | here |
| `&far` | the faces sheet's heads as they are made in play (at most four materials a head), not the close-up detail | `garageFaces.ts` | here |
| `&rows=4` | the faces sheet's rows (4 by default; `&cols` its columns) | `garageFaces.ts` | here |

### The workshop (`/workshop`)

| Switch | What it does | Read in | Described in |
| --- | --- | --- | --- |
| `?m=obstacle:car@car` | opens that model (its key, shown under it; the address keeps up as you move) | `workshop.ts` | [The workshop](#the-workshop) |
| `&b=4` | that build (from 0) | `workshop.ts` | [The workshop](#the-workshop) |
| `&v=7` | that roll of its dice (its variation, 0 to 127) | `workshop.ts` | [The workshop](#the-workshop) |
| `&palette=steel` | another palette | `workshop.ts` | [The workshop](#the-workshop) |

### The fight sounds lab (`/fights.html`)

Ed, 2026-12-14, question 644: "Fights need to be much more pronounced; ... heavier impact, deeper and more intense sound". The lab plays each weapon's exchange (tank shells, each shell sound alone, a laser duel, a rocket salvo, a bolt burst and one three times longer, blows and a block), near (30 m), mid (110 m) or far (250 m), in each style (`FIGHT_STYLES`: *As before (#447)*, *Heavy*, *Heaviest*, *Very big*, and *Weapons of war*, the game's since 2026-12-15, question 660) and at half, as made or one and a half strength (`?fights=` in the game), over the city's music or none, which dips under a big near hit as in the game (with *Weapons of war*, the whole world drops and dulls, and a very near blast rings). A pick is one line: `FIGHT_STYLE`. `npm run build:fightlab` makes it one self-contained file (`dist-fightlab/fights.html`).

### The loss lab (`/losses.html`)

Ed, 2026-12-14, question 639: "Both, each its own": a sound for bikes lost at a split in hyperspace and another for bikes lost at a fork in the city. The lab plays three takes of each (`SPLIT_TAKES`, `FORK_TAKES` in `src/audio/sfx.ts`: *Glass tear*, *Prism*, *Low shimmer*; *Doppler fade*, *Rev and away*, *Distant*), left or right, for one to three bikes lost at once, over no music, hyperspace's starfield or the city's synthwave; the take the game plays is marked: Ed's picks (2026-12-14: "Split: low shimmer. Fork: distant"), *Low shimmer* and *Distant*; the others stay to compare. A pick is one line: `SPLIT_TAKE` or `FORK_TAKE`. `npm run build:losslab` makes it one self-contained file (`dist-losslab/losses.html`). In the game `GameAudio.handle` plays one sound for all the bikes lost in a step (`lostAtFork`), on the side not taken, the city's or the light one by the crossing's fade.

### The city reprise lab (`/reprise.html`)

Ed, 2026-12-13: "I'd like to explore reprising the city melody in starfield, but minor and sped up, and in the lead synth sound", then "Make a few variations of all these ideas in a new music lab". *Play the pair* starts a fresh run: the city's synthwave (108 beats a minute, the synthwave gear alone, past its intro so a hook comes at once) for 4, 8 or 16 bars with the hook it makes (`music.ts` `makeHook`, shown by name), then the throttle up into hyperspace and the starfield lead (167.5 a minute) reprising it (`starLead.ts` `reprisePhrase`, `reprisePlays`; `StarTake.reprise` and its four settings, 0 in play). *Same hook again* replays the run from the same seed, *New hook* rolls another. The choices: the generated melody or the reprise; which hook (the one the city just played, `Music.hooksHeard`, or a fresh one from the same generator); its colour (pentatonic as in the city, natural minor, leaning on the minor third, harmonic minor with G sharp over the E chord, Phrygian with B flat); how it fits the lead's phrases: first four fits, then, after Ed found repeat and climb, then resolve the closest (2026-12-13) and asked for "repeated notes that resolve, with different patterns of repeats", repeated notes: the hook's first note repeated three bars in a pattern, a step higher each phrase of the set, the fourth resolving onto its chord's root. Three rows: how it repeats (straight eighths; the hook's own rhythm twice a bar; crotchet, rest, two quavers, rest, two; three, three, two; offbeats; a gallop; speeding up, crotchets to eighths to sixteenths; and, a little movement allowed, three, three, two with each group's last a step up, and straight eighths stepping up and back at the end of each bar), how it climbs (a step each phrase; two steps; a step each bar as well) and how it resolves (down to the root; up to the root; stepping back down bar by bar; a step higher still, then the root held two bars; the root in the melody's doubles); where (the first set after the crash, every other set, only at the crash, every set); the sound (Ed's harsh take, bright, raw). The whisper reads over it as in play (its switch). Ed, 2026-12-14: "Reprise Lab; introduce variations with more rests and entirely quiet phrases. Make variations more varied." Two more rows, both generated from the run's hook (never a copied melody), and *A new mix* now plays every shape once, each with a different amount of space:
- **Its shape** (`REPRISE_SHAPES`, `StarTake.repriseShape`): the repeated note, as before (its patterns in *How it repeats*), or the hook itself recast:
  - at half speed, a bar's rest between (augmentation);
  - an eighth late (displacement);
  - on the offbeats (syncopation);
  - upside down (inversion);
  - just its first two notes, over and over (a fragment);
  - leaping octaves (register);
  - call and answer, long and low then short and high (two voices of the one lead, gated against struck);
  - only a hint, two long notes of it.

  Every one still climbs a step each phrase and resolves onto the chord's root.
- **How much space** (`REPRISE_SPACES`, `StarTake.repriseSpace`): the bed carries on through every rest.
  - full;
  - rests inside each phrase (every other note left out, its last note kept);
  - sparse (rests, and the second phrase silent);
  - very sparse (rests, and only the first and last phrases);
  - barest (only the last phrase, with rests: the resolve).

Ed, 2026-12-14: "It would be also good to try some 4 on the floor house beats during starfield, e.g. k-.-hh-hh-k-.-hh-hh-k-.-hh-hh-k-.-hh-hh". A *House beat* row (`src/audio/houseBeat.ts`, `HOUSE_BEATS`). The starfield's own breakbeat is left out while a house beat plays (`Music.starBreaks`). Each beat is laid under each of hyperspace's bars as the music lays it (`Music.starBarsLaid` carries each bar's end), so it plays at the music's own tempo, with or without the reprise on top. The beats:
- off (the starfield's own drums);
- Ed's: a kick on every beat, a rest, two hats;
- with an open hat on each offbeat;
- with a clap on 2 and 4;
- shuffled hats, with a ghost kick before the one;
- a half-time drop over four bars: no kick, then half-time, then the kick back with open hats and claps.

**The beat in the main card** (Ed, 2026-12-14, on the live lab: "I don't see any beat options in the reprise lab"; the row was only in the folded *Set it yourself*): a *Beat* chooser sits in the variation card, *Off* and the five house beats, from the next bar. The playing beat is named in the variation's label ("· Beat: …"), kept with it (Keep, *Copy my keeps*), and *A new mix* gives every other variation a house beat (five of its nine), the rest the starfield's own drums; *More like my keeps* may change the beat too. The kit is our own, synthesised: a kick of 2 nodes, a hat or clap of 3. **Cost:** 31 to 38 nodes a bar (`houseCost`, a bar 1.43 s), made only as each bar is laid. Rendered one bar at a time as in play, 46 s of any of them took 190 to 255 ms on the build container, about half a percent of real time. `window.__houseCost(i)` in the lab measures it.

Ed, 2026-12-13: "Maybe you can improve the lab ux to make it easier for me to choose. Perhaps the lab itself can generate variations." So in the starfield the lab auditions variations (a repeat, a climb and a resolve), one a set of four phrases, the next as the set's last bar sounds (`Music.starBarsLaid`, hyperspace's bars as laid). A bar of sixteen cells shows where the lead is in the set, the fourth phrase's resolve marked. *Keep* adds the one playing to the kept list, *Drop* moves on, *Hear it again* plays it another set, *Skip now* moves on at once. *A new mix* queues every pattern of repeats once, each with a climb and resolve not heard yet; *More like my keeps* queues six, each a kept one with one part changed. *Set it yourself* (folded) holds the rows. *Copy my keeps* gives the kept list and the settings as one line; the kept list is saved on the device.  `npm run build:repriselab` makes it one self-contained file (`dist-repriselab/reprise.html`, the first twenty whisper lines built in); `node scripts/music-clips.cjs --reprise` renders a few pairs (one seed, so the same city hook) to `frames/city-reprise/`. The choices are saved on the device (`nightfactor.reprise.v6`).

`node scripts/music-clips.cjs --mechs` renders the mechs' footfalls (`Sfx.footfall`): a small walker and a giant, each near (25 m), mid (110 m) and far (300 m), and a giant walking in from 400 m, over the city's synthwave and the whisper, to `frames/mech-footfalls/`. `--fights` renders the fights between machines (`Sfx.fight`): a tank shell exchange, a laser duel, a rocket salvo and bolt bursts, each near (30 m) and far (220 m), to `frames/fight-sounds/`. `battlebike.fights` holds the last 40 fight events as their sounds were played (for checks).

### The starfield lead lab (`/lead.html`)

The hyperspace music with the starfield lead over it and the whisper reading as in play; every number of the lead's take (`StarTake` in `src/audio/starLead.ts`) on a slider, heard from the next bar; presets for the bright, harsh and raw takes; the melodies as buttons, and *New tune* for a new seed for the generated one; *Copy settings* gives the take as one line of JSON (Ed, 2026-12-12: "Maybe you can give me a tool with a few sliders?"). `npm run build:leadlab` makes it one self-contained file (`dist-leadlab/lead.html`, the first twenty whisper lines built in). The sliders are saved on the device (`nightfactor.leadlab.v9`).

### The rhythm test page (`/rhythm.html`)

| Switch | What it does | Read in | Described in |
| --- | --- | --- | --- |
| `?bot` | a bot plays it; `?bot=0.7` gets 70% of the choices right | `rhythm/main.ts` | [HYPERSPACE](HYPERSPACE.md) |
| `&botmiss=6` | the bot misses that shift | `rhythm/main.ts` | [HYPERSPACE](HYPERSPACE.md) |
| `?mute` | a steady clock without sound | `rhythm/main.ts` | [HYPERSPACE](HYPERSPACE.md) |
| `?seed=` | fixes the chart | `rhythm/main.ts` | [HYPERSPACE](HYPERSPACE.md) |
| `?palette=` | another palette | `rhythm/main.ts` | [HYPERSPACE](HYPERSPACE.md) |
| `?starfield` | the starfield lead comes in 12 s after the music starts; `?starfield=20` after 20 s, `?starfield=12,60` out again at 60 s; `&lead=bright`, `harsh` or `raw` for its takes | `rhythm/main.ts` | [HYPERSPACE](HYPERSPACE.md#two-phases-mountains-and-starfield) |

### The crystal trees' test page (`/crystals.html`)

| Switch | What it does | Read in | Described in |
| --- | --- | --- | --- |
| `?one` | starts on one tree to turn round, rather than the ride | `crystals/main.ts` | [HYPERSPACE](HYPERSPACE.md#crystal-trees) |
| `?grow=0.5` | one tree held at that point of its growth (0 to 1) | `crystals/main.ts` | [HYPERSPACE](HYPERSPACE.md#crystal-trees) |
| `?speed=` `?seed=` `?levels=` | the ride's speed (m/s), the first seed, every tree that many levels (0: from the speed) | `crystals/main.ts` | [HYPERSPACE](HYPERSPACE.md#crystal-trees) |
| `?palette=` `?ring=` | another palette; the film's colours (`palette`, `spectral` or `neon`) | `crystals/main.ts` | [HYPERSPACE](HYPERSPACE.md#crystal-trees) |
| `?still` | no time passes but by `window.crystalStep(seconds)`, for frames | `crystals/main.ts` | [HYPERSPACE](HYPERSPACE.md#crystal-trees) |

The knobs are saved on the device (localStorage, `nightfactor.crystals.v1`); *Copy settings* gives the ones changed from the defaults as one line. `node scripts/crystals-frames.cjs` (it starts its own Vite server) saves one tree at five points of its growth and the ride at 120, 170 and 230 m/s, on a phone and a desktop, to `frames/crystals/` (`--views one,ride`, `--grows`, `--speeds`, `--size`, `--query` narrow it).

## Useful addresses

Useful addresses while developing:

### The debug panel and how lane changes are drawn

- `/#debug` (or press the backquote key) opens a panel of sliders for the rules and the look. Its Rules folder has the speed (`startSpeed` on 2, `fullSpeed` on `fullSpeedAt`, the rise and fall times) and the respawn (`respawnDelay`, `leapTime`, `respawnClear`), and a *restart* button (players never restart: reloading the page is their only reset). Its Camera folder holds the `cinematic` slider (0 is the plain camera, for anyone who gets motion-sick; 1 is everything) and every camera mood and move.
- **The lane peel** (drawing only, Ed, 2026-12-06: "much more pronounced"; `src/render/peel.ts`): when the formation changes lanes the rules move it all at once and judge hits on that, but the bikes are drawn peeling off one after another, the one on the side of travel first, like a squad breaking: each next bike waits 0.07 s more, so six bikes take 0.35 s to set off and about 0.6 s to settle, and each leans and swings back a little as it crosses.

  The riders of one pack set off close together. A drawn bike trails the rules' line by at most one lane.

  Near anything the rules are about to judge (an obstacle, a wall part, a jump ramp, from about a second of riding ahead) in a lane a bike is leaving or entering, that bike's wait runs out sooner and it is drawn in to within an eighth of a lane of where the rules have it, easing in over a few frames, so what you see as a hit or smash is judged matches the rules; the others still peel in full. A forced shove (the road narrowing under the bikes) peels tight too.

  The debug panel's Look folder has *stagger spread* (0.35 s, how long the last bike of a big formation waits; 0 sets every bike off together), *stagger ease* (how softly they swing across) and *peel danger tighten* (1 as designed, 0 never tightens).

  `node scripts/peel-frames.cjs` measures each bike's drawn lag against the line, frame by frame, and saves strips of frames.
- **The organic peel** (drawing only, Ed, 2026-12-06: "more pronounced and organic", not "by sub-column"; `ORGANIC` and `planPeel` in `src/render/peel.ts`): on top of the lane peel, each rider's wait comes from a plan made once per lane change instead of bike by bike and pack by pack.

  The peel runs through the formation as a **ripple**: each rider's start follows how far it is from the side of travel, plus a little for how far back it rides, so the riders of one column set off front to back and neighbouring columns overlap rather than moving as blocks.

  Each rider has its own **reflexes** (a reaction delay of up to 0.05 s and a pull across up to 22% harder or softer than the rest), from its identity, the same every lane change. Each **follows the rider ahead**: it never sets off before its nearest neighbour on the side of travel, and half of that neighbour's lateness carries on to it, so a slow rider holds up the ones behind. Each runs its own **line**, up to 6% of a lane wide or tight of the others while the line moves, nothing once it stops, so it still settles on its lane, never more than the overshoot's tenth of a lane past it. The whole peel **spreads with the formation's size**: 0.11 s for two riders, 0.38 s for six, 0.57 s for sixteen, never more than 0.6 s (plus the reflexes, at most 0.7 s for the last rider).

  The rules, the 0.18 s lane change, the hit-boxes, the one-lane trail limit and the danger tighten are unchanged.

  The debug panel's Look folder has *organic peel* (0 is the block peel before it, as `?peel=0`), *organic spread max*, *peel reflexes*, *peel eagerness*, *peel follow the rider ahead* and *peel lines*. `node scripts/peel-frames.cjs --only two,two-run,six,six-run,sixteen,sixteen-run [--query peel=0]` saves the comparison strips and prints when each rider set off.
- **Lane changes with mass** (drawing only, Ed, 2026-12-06; `src/render/laneMass.ts`): on top of the peel the bikes are drawn as heavy things.

  The rules' 0.18 s lane change and the hit-boxes do not change.

  The line the bikes chase (the **sweep**) speeds up and brakes instead of starting and stopping dead, never faster than the rules' line and never more than about a quarter of a lane from it, and carries its speed through a run of presses up to about a quarter second apart, so crossing three lanes is one continuous sweep rather than stop-start-stop; a press while the sweep is still moving carries on the same move, so nobody waits their turn to peel again.

  Each bike hangs from where the peel puts it on a damped spring: it holds back a little as it sets off and runs a few centimetres past its new lane before springing back, settled in about 0.3 s, once, at the end of a sweep (**overshoot and settle**; never more than a tenth of a lane, 24 cm, no further than a bike already wanders within its lane, and never adding to a trail past what the danger tighten allows).

  Its lean has the shape of a real motorbike's (Ed, 2026-12-08, question 529: "Real shape, same timing"; see [the lane-change lean](LOOK.md#the-lane-change-lean)): set by the drawn bike's sideways acceleration, not its speed, so it leans in as it sets off, passes upright mid-change, leans out as it brakes into the new lane and stands up there, and its nose turns along its path.

  The rider lags the bike: the shoulders follow its roll a beat late, the head a beat after them, both running slightly past before settling.

  The debug panel's Look folder has *lane sweep*, *lane overshoot*, *lane lean spring*, *rider lag*, *lane lean real shape* (`look.laneLeanModel`; `?leanmodel=0` is the lean from the sideways speed, with the nose turned by the lean, as before 2026-12-08) and *lane drop back* (`look.laneDropBack`, 0 to 2; `?dropback=0` for none), default 1, *lane glide into centre (s)* (`look.laneGlide`, 0.22 s; `?glide=0` is the snap into the lane before, see [the glide](LOOK.md#the-lane-change-lean)) and *lane swing past centre (m)* (`look.laneSwing`, 0.7 m, 0 to 0.75; Ed, question 531; `?swing=0` is the glide's ending before, see [the swing](LOOK.md#the-lane-change-lean)); all eight at 0 is exactly the picture before. *riders clearly individual (0 = in sync)* (`look.riderVariety`, 1; Ed, question 534; `?individual=0` is every rider the same swing, timing, reflex, lean and drop back as before, see [clearly individual riders](LOOK.md#the-lane-change-lean); `src/render/riderVariety.ts`). *packs loose (0 = exact grid)* (`look.packLoose`, 1; Ed, 2026-12-08: "Columns of riders line up too neatly"; `?loose=0` is each pack on its exact grid as before, a share between, see [loose packs](LOOK.md#the-bikes); `src/render/packLoose.ts`). *flock (0 = before: tidier packs, stiff lane change)* (`look.flock`, 1; Ed, 2026-12-09; `?flock=0` is the packs and lane changes before it, a share between, see [the flock](LOOK.md#the-bikes); `src/render/flock.ts`).

  `?speed=150` rides at that speed whatever the number (`startSpeed` and `fullSpeed` both set to it; it changes the run, so it is for looking only), to see the drawing at speed with a small formation: `node scripts/scene.cjs --scene custom --score 30 --query speed=150 --inputs 60:left --shots 60,84,108,138`.

  `node scripts/calm-frames.cjs --query calm=0` measures a quick change and a run of three (drawn against the rules' lane, frame by frame, with the lean) and saves strips. `node scripts/lane-mass-frames.cjs` measures each bike's drawn place against the rules' place, frame by frame, and saves strips of frames; `python3 scripts/lane-mass-plot.py DIR` plots them.
- **Calm lane changes** (drawing only, Ed, 2026-12-07: "slower switching when they're not avoiding anything would look much more natural"; `src/render/calmLane.ts`): when nothing is within 1.75 s of riding ahead (or just behind) in any lane between where the bikes are drawn, where the rules have them and where they are heading, the drawn bikes drift across slowly: the sweep crosses a lane in about a second, eased in and out (a run of presses a little faster per lane, three lanes in about 1.7 s), the peel's waits run twice as long, the riders pull more softly, and the overshoot, the counter-steer flick and the lean's springiness are cut to a soft, critically damped lean with next to no overshoot.

  A calm drift may trail the rules' line by up to two lanes (a rider half a lane more). The moment something comes within 1.75 s it fades out over the next few tenths of a second (smoothly, never a snap) and the bikes speed up to the quick change, which is unchanged; the calm is gone before anything reaches the danger tighten (1 s ahead), which still holds every bike to an eighth of a lane near anything being judged. The rules, the 0.18 s lane change and the hit-boxes are unchanged.

  The camera follows the rules' lanes, not the drift, so it does not wallow.

  The debug panel's Look folder has *calm lane changes* (0 is today's quick change always, as `?calm=0`), *calm change time per lane* (1 s) and *calm only if clear ahead* (1.75 s). `node scripts/calm-frames.cjs` saves strips and per-frame drawn and rules lanes; `python3 scripts/calm-plot.py DIR` plots them.

### Review switches in the game

- `?peakfx=on` keeps the High Score's peak flames alight, `?peakfx=off` keeps them out, `?peakfx=log` records the beat against their level (`window.nightfactorPeakFx`); `battlebike.scoreDots` gives the dot grid's size and pitch and whether the flames are alight. `node scripts/peakfx-frames.cjs [--size phone|desktop|landscape]` saves frames of the bottom left at the peak, leaving it, off it, coming back and at the ceiling (real time).
- `?trick=backflip` (or `barrel`, `spin`, `superman`, `nohander`, `heelclick`) makes every lone jumper do that trick, for review; `?jump=0` draws the old, lower jump. `node scripts/jump-frames.cjs` saves frames of a plain jump and of each trick, desktop and phone, under the bench's deterministic harness.
- `/?ramp=near` stands a jump ramp in the lead bike's lane 150 m ahead, whatever the bikes carry; `?ramp=often` puts one every 300 to 500 m. The debug panel's Look folder has *ramp run-up* (`look.rampRunup`): 0 paints no run-up, and the picture is then exactly as before it.
- `?lights` opens the tuning page for seeing the obstacles (Ed, 2026-12-12; [LOOK](LOOK.md#palettes), *Seeing the obstacles*): a panel with the city stage (street 1,001, industry 30,031, military 3,000,017, war zone 300,000,007: the run restarts there), the palette, the five sliders (also on the debug panel's Look folder), the settings as a line, *Copy settings* and *Back to the game's defaults*; the values are kept on the device (localStorage, `nightfactor.lights.v1`). Nothing hits the bikes, their own lanes are kept clear, and every 0.8 s a row of obstacles of a spread of sizes stands 300 m ahead in the other lanes (`showcase` in `main.ts`). Ed's copy was a private Artifact, the game built as one file with the switches baked in: `NF_QUERY='lights&harness' npx vite build --mode single` (`dist-single/index.html`; `NF_QUERY` works with any switches).
- `?hzcalm=0` (or the debug panel's Look folder, *hazard calm*, `look.hazardCalm`, 0 to 1, default 1) draws the hazard colour on obstacles and smash-wall panels as before 2026-12-09 (strong, chevrons, a far wash, on close up too); 1 is the calm look, highlights far off fading out close (see [the calm hazard look](LOOK.md#palettes)). The garage's catalogue takes `&hzcalm=0` too.
- `?zeta=0` (or the debug panel's Look folder, *zeta range*, `look.zetaRange`, 0 to 1) sets how strongly the zeta range is drawn: 0 draws none, and the picture is then exactly as before it.
- `?puzzle=0` rides hyperspace as it was before the puzzle field (`tuning.hyperspacePuzzle`, on in the game since 2026-12-09; the rules' own default is off, so the tests' seeded runs are as before). A replay code records it; one from before it plays with it off. The ribbon-shape panel used while the puzzle field was tried is gone; its settings are fixed in `look.puzzleShape`.
- `?hyperlead=0` (or the debug panel's Look folder, *hyperspace lead-in (horizon)*, `look.hyperLead`, 0 to 1, default 0.6) sets how far the horizon goes over to the void (or back to the city) from the moment the number crosses into or out of hyperspace, ahead of the void itself ([HYPERSPACE.md](HYPERSPACE.md)): 0 is the horizon following the void alone, as before 2026-12-09.
- `?critline=0` (or the debug panel's Look folder, *critical line*, `look.critLine`) draws hyperspace's critical line as the thin silvery line of before 2026-12-09; 1, the default, is the pixel trace that bursts at each zero ([HYPERSPACE.md](HYPERSPACE.md)). `?zeroshift=M` brings the zeros (their gates, hot spots and bursts) M metres sooner, to see one pass at once: the scene harness's `hyperspace` scene with `--query zeroshift=1190` has a zero about 60 m ahead at step 700, under the bikes at about step 790.
- `?dots=0` (2, 3; or the debug panel's Look folder, *critical line + edges style*, `look.ribbonDots`, default 1) sets how hyperspace's critical line, edge studs and curtains are drawn ([HYPERSPACE.md](HYPERSPACE.md)): 1 beads (the default, Ed's choice, 2026-12-09), 0 the pixel style of question 547, 2 cat's eyes, 3 motes. To see them at a zero, `--scene hyperspace --query zeroshift=1190` (as above: a zero about 60 m ahead at step 700). (It was `zeroshift=980` with `score=2000000000` and no `hyperspace=near`, which rode into hyperspace by itself when it began at a billion; that number has been in the city since hyperspace moved past it.)
- `?edges=0` (or the debug panel's Look folder, *ribbon edges: studs + curtain (0 = rails)*, `look.ribbonEdge`, 0 to 1, default 1) sets the hyperspace ribbon's edges ([HYPERSPACE.md](HYPERSPACE.md)): 1 is the rows of studs with a light curtain falling below each edge (Ed, 2026-12-09, question 546); 0 is the continuous rails before, with no curtains; a share between blends the rails into the studs and dims the curtains.
- `?ribbonwidth=1` (or the debug panel's Look folder, *hyperspace lane width (x city, 1 = off)*, `look.ribbonWidth`, 1 to 2, default 1.5) sets how many times the city's lane width the lanes are drawn in hyperspace, the riders' lane changes and packs with them ([HYPERSPACE.md](HYPERSPACE.md)): 1 is the picture as before 2026-12-09.
- `/?river=near` puts a river crossing just ahead (its near quay 250 m on) and moves the next fork beyond it. `?rivers=0` (or the debug panel's Look folder, *rivers*, `look.rivers`, 0 to 1) sets how many crossings there are as a share of the usual: 0 draws none, and the picture is then exactly as before them. The Camera folder's *bridge grand* (`cinematic.bridgeGrand`) is how much of the grand mood a crossing brings.
- `?deck=0` (or the debug panel's Look folder, *deck thickness*, `look.deckThickness`, in metres, 1.5 by default) sets how thick the flyovers' decks are: 0 draws none (paper-thin roads on single square piers, as before), and the picture is then exactly as before them. `node scripts/flyover-frames.cjs` saves frames of chosen moments under the bench's deterministic harness (`--clear` keeps the road empty so nothing ends the ride; `--scan 60` lists where the roads are off the ground).
- `?zetat=1000` starts the zeta range that far up the strip (t = 1,000, hours of riding), the range alone; far up, a fresh range takes a moment to appear (about 1 s at t = 1,000, 7 s at 5,000) while its heights are worked out over many frames. `scripts/zeta-frames.cjs` takes frames of it there.
- `?sky=sunset` (or `night`, `storm`, `afterglow`, `aurora`, `lantern`, `crescent`) shows that sky whatever the palette; without it the sky follows the palette. `?sky=0` (or the debug panel's Look folder, *sky*, `look.sky`, 0 to 1) sets how strongly the sky and its light are drawn: 0 draws none, and the picture is then exactly as before it. `&strike=2` strikes lightning 2 s in (it shows only where there is a storm); the Look folder has a *lightning strike* button and a choice of sky. `node scripts/sky-frames.cjs` saves frames of every sky under the bench's deterministic harness, each also with the towers hidden to show the whole sky.
- `/?fork=split` (or `fork=splitup`, the lead bike's branch climbing a level) puts a fork 220 m ahead whose divide runs just past the lead bike, so the lead bike is alone on its side: where the rest leave the larger number (at 30, a 3 and a 2 make 6 against the 5) they take the other branch and the lead bike rides off up the branch not taken (question 604; at 66 the 11 would win and the rest be lost). Needs two bikes or more (`&score=30`). The scene harness's `fork` scene is this at 30.
- `/?drop=near` puts the road up on level 1 and brings it down at a fork 220 m ahead, with the formation lined up for the branch that drops and the stretch past the fork clear, so it ends in a broken deck. `?drops=0` (or the debug panel's Look folder, *drops*, `look.drops`) sets how many roads coming down a level are broken decks as a share of the usual: 0 draws none, and the picture is then exactly as before them. The Camera folder has *drop follow* and *drop hold max* (`cinematic.dropFollow`, `cinematic.dropHoldMax`), how the camera holds back as the bikes fall.
- `/?wall=near` stands a smash wall of 2s across the road 150 m ahead (`?wall=near3`, `?wall=near5` for 3s or 5s; `?wall=mixed` a mixed one, its gate in front of the bikes; `?wall=row` a mixed row, `?wall=row35232` with those primes, left to right); `?wall=often` brings one every 4 to 6 rows. The debug panel's Camera folder has *wall punch-in* and *wall hit-stop*.
- `/?tune` opens the options panel at the start ([SCREENS](SCREENS.md#the-options-panel)); its last two rows, *mech gait: pace* and *mech gait: in the air (share)*, set the mechs' walking gait in play (`FOOT_CYCLE` in `src/render/motion.ts`; drawing only, not copied with the options nor in the replay code); `?set=classic` rides the obstacle mix as it was before 2026-12-10, `?mix=60,30,10&above=3&top=1000&road=6.5,9&extras=0` any options (what "copy options" gives; each key alone changes just that). `node scripts/level-bots.cjs 5 1,2,3,4,5 mix` measures the named sets against each other: the bots from 2, 1,000 and a million, and the size classes placed at held numbers; `node scripts/level-bots.cjs 3 1,2,3 stages` what is drawn at each power of ten (small / cars+vans / trucks+heavy / machines+mechs / colossi) on each set. `?stage=near` stands a thing of each size tier, drawn by the stages, in every lane no bike rides in ([LOOK](LOOK.md#stages)); `&stages=0` draws classes by value, `&stages=3,5,7&mid=25` sets the stages.
- `/?traffic=often` makes every car of the car class (17, 19) a running car (`tuning.carTraffic` 1; with `&score=19` most things in the road are cars), `?traffic=0` none (parked and wrecked cars only, a seeded run as before 2026-12-10), or a share. `?traffic=near` puts a running 17 120 m ahead beside the formation's middle bike, indicating, which moves across into that bike's lane 1.5 s in (the scene harness's `traffic` scene, at 30: moving at step 90, settled by 132, reached about 210); `?traffic=brake` a running 19 100 m ahead of the middle bike dropping from 12 to 3 m/s, its brake lights on ([RULES](RULES.md), [LOOK](LOOK.md#moving-traffic)).
- `/?cones=near` puts a cone column 150 m ahead in the lead bike's lane, spaced for the speed of the number now (`?cones=near2`: two lanes, the lead's and the one beside it toward the formation); `?jam=near` (`near2`) a traffic jam, `?platoon=near` (`near2`) a tank platoon. `?cones=often` brings a column every 20 s of play, `?cones=0` none, `?cones=1` one a minute on average (an option, as the options panel's *columns, every*, so it is kept in the replay code; `near` and `often` spoil it). For a look: `node scripts/scene.cjs --scene custom --query "seed=3&score=30&quality=3&palette=ink&cones=near2" --shots 175,222,240` (approach at 175, ploughing through from about 215) ([RULES](RULES.md), [LOOK](LOOK.md#columns)).
- `/?market=near` plans a market 200 m ahead across the road (on whatever level the road is, for review), spaced for the number now; `?market=often` one due every 40 s of play, `?market=0` none, `?market=5` one due every 5 minutes (an option, as the options panel's *markets, due every*, so it is kept in the replay code; `near` and `often` spoil it). For a look: `node scripts/scene.cjs --scene custom --query "seed=3&score=30&quality=3&palette=ink&market=near" --shots 270,300,325` at `score=15` (approach, entering, inside) ([RULES](RULES.md#markets), [LOOK](LOOK.md#markets)).
- `/?longwreck=often` lays every long vehicle that can lie on a diagonal so: every thing of 37 to 61 across three or four lanes where it can (`tuning.wideVehicles` 1, half the heavy ones across four), and every pair of 37 to 61 left (`diagonalPairs` 1), to see them (`&score=53`); `?longwreck=0` none, or a share for both.
- `/?variety=often` puts the extra big obstacles below 200 (67 to 199, `tuning.bigVariety`) in the way five times as often (30% of a row's obstacles at 2), to see them; `?variety=0` none (a seeded run as before they came), or a number to scale the rate. `node scripts/level-bots.cjs 10 1,2,3,4,5,6,7,8 variety` measures them: each big tier placed at 5, 20, 50, 100 and 199, and the bots from 2 to 200, before and after.
- `/?ending=now` plays the ending (`src/ending.ts`): the bikes start at the ceiling, 2⁵³ − 1, ride untouched into hyperspace, and a second and a half after they are wholly in the void the game swipes up by itself; the rules refuse it at the ceiling, which sets the ending off, then the PROVED loading screen and the title card with QED, and Play starts a fresh run from 2. `?ending=exact` sets `provedOn: 'exact'` (only reaching the ceiling exactly ends the run) for ordinary play.

  To reach the ceiling exactly by a swipe: `?score=9007199254740990&lanes=8`, then swipe up.

  `node scripts/ending-frames.cjs` saves frames of it all (`--size phone`; the frames follow the ending's own clock, so a slow software renderer only stretches the wait). `battlebike.ending` gives its clock.

  **The voice over the PROVED curve** (Ed, 2026-12-09): `battlebike.endingVoice.status` gives its cue (seconds since the hand-over: `spokeAt`, `heardAt`, `releasedAt` and `why` the hold went: `heard`, `off`, `failed`, `late` or `stuck`), its readiness and the line's length; `battlebike.endingVoice.url('x.m4a')` points it at another file (before the ending begins), `battlebike.endingVoice.rms()` reads its output level.

  `node scripts/ending-voice-check.cjs` (a few minutes) plays `?ending=now` four times on the built game and checks by timestamps that the file is fetched only once the ending begins, the whisper is silent, the voice starts 4.8 s after the hand-over and is heard (its level), the city fades in only after its last word and a 1 s beat, that it still speaks with the Voice switch (the whisper's) off, and with the Sound switch off or the file missing, no voice and the city on the old timing. `python3 scripts/ending-voice-render.py --model kokoro-v1.0.onnx --voices voices-v1.0.bin [--voice bm_george] [--speed 0.78] [--pause 0.55]` renders the line again (Ed's words are in the script, `TEXT`); `node scripts/ending-voice-sample.cjs [--file F ...]` renders it as heard in the ending (the phone line, the music under it at `VOICE_MUSIC`, the master limiter) as MP3 for listening, never on main.
- `?replay=CODE` plays a run back to its pause (the puzzle field's switch is in the code, so it never stops a run having one; a default run, the puzzle on and hyperspace's lanes at the city's width, lists no setting as changed: `buildDefaults` and `replayBlockers` in `src/debugLine.ts`, after #287 left every player without a replay, 2026-12-09) ([SCREENS](SCREENS.md#the-pause-screen), the replay code); a run after the tutorial has one too, recorded from where the last card resets it (Ed, question 536: `handOverState` in `src/sim/sim.ts`). A run with no code (one still in the tutorial, or started with `skip` and the like) gives a near-here address instead, which rides there without steering, so its forks may differ from the run's.
- `npm run sight` (`scripts/sight-check.cjs`; Ed, 2026-12-15, questions 654 and 656; [LOOK](LOOK.md#the-cameras-sight-line)) rides the bench's bot at 1920x1080 over seeds 1 to 3 from 30, 2310 and 1024, 30 s each (about ten minutes), reading `battlebike.view.sightReport(state)` every frame, and fails if your settled riders hide 30% or more of the road 60 to 150 m ahead in the formation's lanes for a quarter of a second or more, outside jumps and drawbridges. `-- --query sightfloor=0` runs it with the floor off (it fails, as main did). Run by builders after a change to the camera; not in CI (it needs the browser). `node scripts/sight-sweep.cjs` is the wider sweep the floor came from (sizes, seeds, starts in the city and hyperspace; every flagged frame to `frames/sight/sight.json`).
- `battlebike.unnumbered` lists what stood on the road ahead last frame drawn without its number: an obstacle whose drawing shows and whose number does not (not a burnt piece's remains), and a column cone whose number is not floated (every cone carries its own). `scripts/scene.cjs` puts it in each shot's info (`unnumbered` in its JSON), so a long seeded ride (`--shots $(seq -s, 100 50 2500)`) counts the sightings; it should be empty.
- `battlebike.lamps` gives every street lamp as drawn last frame (its item, how far along the road, each post's place across and its foot's height); `node scripts/lamp-probe.cjs --query "replay=CODE&replaylead=8"` rides a scene and lists every lamp post that moves while in view ([LOOK](LOOK.md)), `--inputs 80:right,160:left` changes branch on the way.
- `/?seed=3` fixes the obstacle layout. `&score=30` sets the starting score, `&lanes=7` the road width, `&skip=200` starts 200 m down the road, `&quality=3` pins the graphics quality (0 to 3), `&palette=steel` draws every run in one palette (see [Palettes](LOOK.md#palettes)).
- The lanes are 3.0 m since Ed widened them for the drawing's sake (2026-12-06; 2.4 m before). Play is exactly the same at either width: the rules compare everything across the road in lanes (every hit-box's width scales with the lane, `HIT_LANE` in `src/sim/sim.ts`, proven step for step by `test/widerLanes.test.ts`). Obstacles keep their real size, with more room round them; two-lane pieces span the wider lanes; lane changes look the same lane for lane; on a phone held upright the camera backs off only as far as a wide formation needs to stay in frame (`cinematic.laneFit`, `?lanefit=0` pulls back by metres instead). `node scripts/wider-lanes-frames.cjs --measure` takes the before-and-after frames and measures the floating numbers' overlap and the lanes in view.

### The garage

- `/garage.html` shows the prime ladder: each prime with its bike, twelve at a time. Tap for the next twelve.
- `/garage.html?eras` shows every size of bike in every era, all from the same distance so the sizes compare (`&side`, `&front`, `&enemy`, `&primes=2,997`, `&only=exo,light`; `&measure` for build times, draw calls and triangles per era and family). `&pose=up` poses every rider as play does at its biggest (`up`, `tuck`, `fist`, `pipe`, `sway`, `twist`, `fly`, `heels`, `hands`) and `&close` moves the camera in on each rider, to see the hands on the grips (`&side&close&pose=up&primes=7,29,997&only=today,exo,hover,star`).
- `/garage.html?tiers` shows the bike ladder as it was: each old class in the era the old ladder gave it, from behind and three-quarters (`&measure` for build times and draw calls).
- `node scripts/bike-eras-frames.cjs` saves the sizes × eras sheets, their measurements, a formation crossing from 99 to 100 and back, and a pack of 2s against a lone big prime at the same number, desktop and phone; `node scripts/light-riders-frames.cjs` saves the riders in hyperspace (entering at ten billion, at the top, leaving below 5 billion, the pause screen; desktop and phone) with the shader programs before and after the change; `garage.html?eras&only=figure` shows the figures (`&n=` the number they lean for, `&side`); `node scripts/era-change-cost.cjs` measures what a change of era costs with the CPU slowed (`--throttle 4`; `--dist` a build of main to compare).
- `/garage.html?catalogue&page=tiny` shows the obstacle catalogue, every variant and build of a page (`tiny`, `small`, `cars`, `paint`, `angles`, `large`, `huge`, `two`, `across` and `wide` (long vehicles on a diagonal across two, and three or four lanes, each lane's number where the rules stand it), `walls`, `machines`, `colossi` with `&n=` the number, `tanks` with `&class=car|van|truck|heavy|war|titan`, `moving` (every kind with idle motion, moving); `&palette=steel` for another palette, `&only=3,5` for a few cells large).

  The big machines' page (with the tank family's tanks of those classes) takes `&tier=industry|war|titan`, `&builds=all` (as found, another pose, burning) and `&view=side|front|high`.

  `page=mechs` shows the six heavy mechs (`&face=toward` facing you, `&builds=all` every build, `&view=side`); in the game `?mech=bulwark` (or `longbow`, `stevedore`, `warden`, `brute`, `hailstorm`) draws every heavy mech as that design and `&mechface=toward` or `away` turns them all.

  `?roadside=0` draws no mechs beside the road and `?roadside=often` two and a half times as many scenes (`look.roadside`, LOOK.md, *Mechs beside the road*); `?riverscene=ford` (or `none`, `lone`, `crossing`, `battery`, `standoff`, `field`) gives every river crossing that set piece (with `river=near` for one 250 m ahead); `?roadscene=pair` (or `sentinel`, `lineup`, `drill`, `battery`, `tanks`) makes every roadside scene that kind (with `roadside=often` for many; a pair fights); `node scripts/roadside-rate.cjs` measures how often scenes are placed per km ridden; `node scripts/roadside-frames.cjs [--size phone] [--query "score=113&roadside=often"] [--steps 1800] [--every 120]` rides a cleared road on the scene harness and shoots whenever any is shown, logging how many are shown and which pairs fight.

  `?mechmotion=0` stands the mechs still (the debug panel's Look folder, *mechs moving*, `look.mechMotion`, 0 to 1.5; the garage takes it too; see [Heavy mechs moving](LOOK.md)).

  `?stomp=near` (or `?lift=near`) places a two-lane titan 300 m ahead, walking toward you (`&walk=away` away; since rules 19 only a walker has a moving foot), whose foot in the lane right of the lead bike stomps down (or lifts) as you come; `?stomp=often` / `?lift=often` makes every mech that can do it ([RULES](RULES.md#mechs-that-stomp-and-lift-their-feet)); `?walk=often` makes every two-lane mech piece that can walk, `?walk=0` none, and `&walk=toward` (or `away`) with `?stomp=near` or `?lift=near` makes that mech walk ([RULES](RULES.md#walking-mechs)); `?giant=near` stands a giant mech 300 m ahead across the lead bike's lane and those beside it (`&giantlanes=3|4|5`, five by default, no wider than the road; `&giantlevel=167` a titan's, below 211, as from rules 24; `&gait=0..8`, 3 × the left foot's + the right's, 0 stays, 1 stomps, 2 lifts, 7 by default: the left lifts, the right stomps), `?giant=often` makes every colossus that can a giant mech and `?giant=0` none ([RULES](RULES.md#giant-mechs-the-fortress-class));

  `garage.html?catalogue&page=machines&tier=colossus&builds=all` shows the giants, a build for each gait; `garage.html?catalogue&page=machines&builds=all` shows the foot mechs planted.

  The mechs of two to five lanes are walkers (`walkers.ts`); `?walkers=0` draws the old models instead, `?walker=lancer` (`brawler`, `tracker`) every walker one design. For a look: `node scripts/scene.cjs --scene custom --query "seed=3&score=163&skip=0&mecharch=near" --shots 300,330` (riding through a three-lane walker's passage) or `"seed=3&score=163&skip=0&stomp=near"` (a two-lane walker stomping).
  `?concept=bastion` (or `hunker`, `ovoid`, `hunch`, `stilt`) draws that one of Ed's concepts wherever its class and lanes come (the hunchback also on every stomping and walking two-lane piece), and `garage.html?catalogue&page=concepts` shows the five (`&view=front|side|quarter`, `&builds=all`); `node scripts/mech-frames.cjs --only concepts --query concept=hunker` (or `--only concepts79 --query concept=ovoid`) stands them on the road ahead (LOOK.md, *Ed's mech concepts*).

  `?faction=spire` (or `scrap`, `garrison`, `neon`, `works`, or a camouflage faction by its colour set: `jungle`, `sunset`, `ice`, `candy`, `violet`, `blood`, `canary`, `arctic`, `flamingo`, `electric`, `toxic`, `tiger`) dresses every mech in one faction's livery, `?faction=none` the old paints (LOOK.md, *Mech factions*);

  `garage.html?catalogue&page=family` shows every mech in the game (`&scale=true` at one scale), `&factions` each of the seventeen factions, on the designs in turn, `&camo=0` (1, 2) the whole-body patterns (a row each: digital, fleck, splinter, woodland, hazard), four colour sets a page (`&cols=4` lays the rows out). `&line=0` (or `1`) line mechs from the generator, 24 a page, each named with the parts it borrows (`&cols=6`); `?mechparts=0` builds every line mech as its design's own parts; `?mechbase=tracks` (or `legs`) stands every line mech, standing two-lane siege mech, hunchback and standing giant on tracks (or on legs); `&tracks` on the family page shows the two- and three-lane mechs on tracks. `?camo=fleck` (or `digital`, `splinter`, `woodland`) puts that pattern on every camouflaged mech, `?camoset=4` that colour set (a row of `CAMO_SETS` in `src/render/camo.ts`, 0 to 11 the legion's, 12 to 14 the factions' own); both work in the garage too. `node scripts/family-frames.cjs` shoots the factions and the three pattern pages as sheets (`frames/family/`; `"NAME=page=family&..."` for others).

  `?mechtrack=0` stops their torsos turning toward the riders, sweeping and spinning, leaving the idle twist (`look.mechTrack`, 1 by default; the Look folder's *mech torsos turn to you, sweep, spin*, 0 to 1.5; the garage takes it too). `?obstaclemotion=0` stands the other obstacles' idle motion still, and any other value sets its rate (`look.obstacleMotion`, 1 by default, about 0.3 to 0.4 the slow motions' rates before 2026-12-09; the Look folder's *obstacles moving, rate*, 0 to 2; the garage takes it too; see [Idle motion](LOOK.md#idle-motion)).

  `node scripts/mech-frames.cjs [--only toward,away,brute,pass,liveries,scouts53,scouts79] [--size phone] [--query mechmotion=0]` saves strips of mechs moving from the riders' camera, held at one distance ahead over a few seconds (or, `scouts53` and `scouts79`, three scout mechs at 53 and at 79; `liveries`, five mechs 40 to 110 m ahead in their factions' liveries; `pass`, ridden up to and past; `approach` and `approachaway`, ridden up from 200 to 260 m out, where the torsos swing round; `fall`, a felled mech 300 m out with `concept=felled`, ridden up to as it is shot and falls, `Obstacles.stepFalls`).
- `?duel=often` makes every neighbouring pair of live mechs and tanks that can fight, fight (`look.duels` 1; `?duel=0` none, `?duel=0.6` a share; 0.35 by default; the debug panel's Look folder, *mechs and tanks fighting*; LOOK.md, *Mechs and tanks fighting*).

  `node scripts/duel-frames.cjs` stands two pairs of titan mechs and a tank duel (a land fortress shelling another, a heavy tank shelling a light mech) on a cleared road with `?duel=often`, held ahead (`mechs-held`, `tanks-held`) and ridden up to from 150 m and past (`mechs-pass`, `tanks-pass`), the numbers over them hidden so the fights show; `--size both` for desktop and phone, `--only`, `--shots 60,62,64` for other steps, `--query "duel=0"` for the same without the fights; it logs which pairs fought. `beside-pass` rides up to a lone gunner on the road and the opponent the roadside gives it. `node scripts/duel-rate.cjs` counts the fights per minute ridden (`--seeds`, `--km`, `--scores`, `--query`), the road fights and the roadside ones apart. `cross-held`, `cross-pass` and `cross-beside` show crossfire (`?duel=0&crossfire=often`): two war machines' tanks rows apart trading shots, held and ridden past, and a road tank among roadside batteries. `tank-roadside` rides up to roadside tanks trading shots with a road tank (their hits about frames 1000 to 1100). `mech-pair` rides up to roadside pairs of gunner mechs fighting across the road (`roadscene=pair`; their shots and hits about frames 1100 to 1300). `--events` logs every fight event with the frame it came on, to find a shot's and a hit's frames; `--query "fights=0"` for the fights as before they were made pronounced. `node scripts/duel-census.cjs` counts per minute ridden the pairs fighting (road and beside), the flashes made and the seconds a tracer is on screen (`--seeds`, `--km`, `--scores`, `--query`, `--size`).

  `?pairs=often` gives every lone big machine that can an opponent two lanes away in its row (tuning.duelPairs 1; `?pairs=0` none, a seeded run as before them).
- `/garage.html?obstacles` shows what stands for each prime in the road. `?obstacles=close` shows each on its own, framed to fit and named (`&cols=3&from=6&count=6` for larger cells, a few at a time).
- `/garage.html?palettes` shows every palette's prime scale side by side, as deuteranopia sees it too, with the colour difference between neighbours. On the prime ladder, P steps through the palettes; `?palette=` works there as well.

### The workshop

<https://nightf.actor/workshop> (Ed, 2026-12-11, question 602) shows the game's models one at a time, for a phone first: every obstacle variant in every class it stands for (machines, mechs, tanks, giant mechs and colossi among them), the running cars, the six heavy mech designs, the mech beside the road, the smash walls' barricades, the huge ladder, and the bikes and enemy riders in every era. It builds them with the game's own model code, as the garage does, so it always matches the live game.

- One finger turns the view, a pinch zooms, two fingers move it (the mouse's drag, wheel and right drag on a desktop); *Reset* frames the model again, *#* hides its floating number, *Turn* turns it slowly.
- ◀ ▶, a swipe across the panel or the arrow keys move to the previous or next model; − + (or ↑ ↓) step through its builds (as found, another pose, burning, each foot's build, each turn); *Dice* rolls its dice again (the variation an obstacle's id gives it). *Models* opens the list, grouped by class, with a search; a dot marks a model with comments, and *not in new runs* or *garage view* what play no longer shows or never did.
- Under the model: its name, id and key, and how and where it appears: its class and number range on Classic, the stages and tiers that draw it on the default mix (Spread), its share of its pool, the tuning that makes its shape (mechWalk, mechGiants, titanArches, diagonalPairs…), what it does (idle motion, burning, beacons, fighting, walking, a foot stomping or lifting), and the URL switches that show it in play. All of it is derived in `src/workshopEntries.ts` from the catalogue and the tuning (held to it by test/workshop.test.ts), so a build no longer in new runs (the standing mechs with a moving foot while `mechStandFoot` is 0, the spires, the huge ladder on Spread) says so in red.
- A comment box under each build, saved on the device (localStorage, `nightfactor.workshop.comments.v1`). *Copy all comments* copies one plain-text block (each commented model's name, key, id, build and comment, and the game's build hash) and shows it to copy by hand where the clipboard is refused; *Clear all* clears them.
- `node scripts/workshop-frames.cjs` checks it at phone size (touch: a drag, a pinch, a swipe) and on a desktop, with two comments and the copied text (`frames/workshop`).

## The graffiti atlas

`node scripts/graffiti-atlas.cjs --palette ink,jade` saves the graffiti atlas (`src/render/graffiti.ts`, [LOOK](LOOK.md#graffiti)) as sprayed, in each palette's inks: every piece in one colouring (`atlas-ink-0.png`) and in another (`atlas-ink-5.png`), on a dark wall, in `frames/graffiti` (`--out`). In the console, `battlebike.graffiti(shift)` gives the same picture as a PNG data URL, in the live palette. To see it in play: `node scripts/scene.cjs --scene city,fork --size desktop` (the near towers' walls, the barriers), and the workshop for the obstacles.

## The pole-crash takes

The debug panel's Look folder has *play 6 random pole hits (lost bike)* and *(wipeout)*: six of the game's pole crashes one after another, to hear how much they vary (each a different take and pitch; the sound must have started, so tap into play first).

It also has *pole crash sound*: *the game's (7b / 7)* is the sound in play (a lost bike 7b's wipeout take, a wipeout 7's; Ed, 2026-12-09), played from takes rendered once the loading screen has gone; any other choice is one of the takes Ed chose from (`POLE_SOUNDS` in `src/audio/poleSounds.ts`), synthesised on the spot at every pole hit: *Bloom (before)*, the sound before (`Sfx.obliterate`); round 3's six (*Shatter and CRT*, *Turbine*, *Short circuit*, *Implode and cut*, *Bit fade*, *Lights out*); 7 (*Lights out + bit-fade glass*) and its shorter cuts 7a to 7d.

Rounds 1 (glass and glitches) and 2 (explosions) are in the history of the branch `claude/pole-crash-sounds`. Ed's listening page was a private Artifact built from offline renders of these (OfflineAudioContext in headless Chromium, the game's own `Sfx`, through a copy of the master limiter, loudness-matched with ffmpeg's `ebur128`).

## The whisper

The whisper (`src/audio/whisper.ts`, Ed 2026-12-08, questions 510 and 511) reads Olga Holtz's *The Riemann Hypothesis for humans* during play, more or less continuously: a break of 3 to 10 s between lines.

- `?whisper=now` (with `&notitle` to skip the title card) reads the first line a second into play, to hear the reading at once. The place in the reading is saved (`localStorage` `battlebike.whisperAt`, the next line's place) with when it last played (`battlebike.whisperWhen`, saved as each line starts and ends): a reload within four hours carries on from there, a break of four hours or more (`RESTART_AFTER`; Ed, 2026-12-14, questions 634 and 638) starts from the top; clear them, or `battlebike.whisper.jumpTo(0)` in the console, to start from the title. `battlebike.whisper.status()` shows what it is doing; `battlebike.whisper.hurry()` brings the next line forward to now.
- **The script** is `src/audio/reading/lines.json`: every line in order with its `id` (`l001`, `l002`, …) and `text`, as Ed directed it (2026-12-08): an opening line, "It's a proof of the Riemann Hypothesis...", then the paper from "All sums over j use positive integers", every equation read aloud as a mathematician would say it;

  Ed's edit (2026-12-09) cut the acknowledgements (so no line mentions ChatGPT or Claude), the introduction's last two lines and two lines of section 5 (l030, l031, l275, l276, l287 to l292), and split the two lines that said "Then the Riemann Hypothesis holds" twice: each now says it once, and a line of its own follows, slowly, word by word ("The Riemann. Hypothesis. Holds.", l019b; "then the Riemann. Hypothesis. holds.", l279b).

  `...` in a line is a pause. Flags: `repeat` (a critical phrase said twice, or said again), `slow` (said word by word: the render script renders each sentence alone with a 0.6 s pause at each full stop, since Kokoro runs them together), `added` (not in the paper), `moved` (from earlier in the paper; none now); `sectionStart` and `sectionEnd` mark where the tape plays. `skip` entries note what is left out (only the front matter now).

  The `pronunciation` field says how to say names: Riemann is "REE-mun", for a real reader too.

  Changing a line's words means rendering its file again. Ids never move, so every file keeps its name: a cut line leaves a gap in the numbers and a split adds a letter (`l019b` after `l019`); the test only asks that ids are unique and increase.
- **The sound** is one file per line, `public/whisper/<id>.m4a` (AAC in MP4, mono; Safari on iPhone and Chrome both decode it with `decodeAudioData`). A missing file is skipped; after three failures in a row the whisper stops asking for the visit.
- **When lines come** (Ed, 2026-12-08: "take away the whisper reacting to events, and instead have it speak more or less continuously, with random breaks of 3-10s between"): one line after another, a break of 3 to 10 s between them (from the run's seed), the first a break into play (or after the sound or the whisper comes back on); after the last line of the reading, a 2-minute rest, then from the top. Nothing in play cues it. The music is never ducked; the voice's sound is Ed's settings from the whisper lab (`DEFAULT_VOICE`; level 0.06, the same in hyperspace; see RULINGS), the debug panel's *whisper level* slider. `battlebike.whisper.gaps(min, max)` sets the break's range, for checks.
- **The tape** (Ed, 2026-12-08: "answering machine and cassette sounds at the start and end of each section"): synthesised live in `src/audio/whisper.ts`, no files. Before a section's first line: the play key's clunk, the motor and tape hiss coming up, then the answering machine's long 1 kHz beep (through the phone line), and the line starts about 1.6 s later. After a section's last line: three short beeps, the stop key, a short rewind whirr and the key springing back (about 2.1 s, timed on the audio clock so pausing holds it). Five sections: the introduction and sections 2 to 5 (the acknowledgements were the sixth until Ed cut them, 2026-12-09).
- **The test voice**: `python3 scripts/whisper-render.py --model kokoro-v1.0.onnx --voices voices-v1.0.bin` renders every line with Kokoro-82M (Apache-2.0, model and voices; `bf_emma`, a British female voice, via kokoro-onnx), slow, measured and low (speed 0.78, 10% slower again in the whisper, the formants lowered 6%; words the TTS front end gets wrong respelled by the script's `SAY` table, checked phoneme by phoneme: xi is "zai" (not the Roman numeral eleven), the variable a is "eh" (not "uh"), "n-th" is "enth", Alpöge is "AL-puh-gay"; Riemann needs nothing, it already comes out "REE-mun"), then makes it a whisper by resynthesis: the voice's spectral envelope, its pitch harmonics liftered away, shapes white noise every 5 ms, so there is no voiced pitch at all; the lows rolled off and a little breath lift for a soft, close, dry voice; one loudness for every line; AAC at 40 kb/s. `--only l001,l002` renders a few; `--keep-wav DIR` keeps the WAVs. The model files are on the kokoro-onnx releases page (github.com/thewh1teagle/kokoro-onnx, `model-files-v1.0`).
- **The rendered test voice** (2026-12-08; l019, l019b, l279 and l279b rendered again 2026-12-09 for Ed's edit, the same way): all 284 lines, `bf_emma` from the full-precision model (`kokoro-v1.0.onnx`), 34.6 minutes in all, a mean of 7.3 s a line, **10.9 MB** (10.4 MiB) in `public/whisper/` (fetched three lines ahead during play, never all at once). Rendering takes about 8 minutes on the builder's machine.
- `node scripts/whisper-samples.cjs [--out DIR]` renders listening samples offline on the game's own code: chosen lines dry (as rendered) and as heard in the game (the phone line, the tape at a section's start or end), and the opening in the mix with the soundtrack at the whisper's level, as MP3. They go on the frames-store branch (`scripts/push-frames.sh`), never on main.
- **Swapping in a real recording**: record each line as its own file (or cut one long take at the lines), and save each as `public/whisper/<id>.m4a`, e.g. `ffmpeg -i l001.wav -ac 1 -ar 24000 -c:a aac -b:a 48k -movflags +faststart public/whisper/l001.m4a`. No code changes: the game plays whatever file is there. A recording read normally can be whispered the same way as the test voice: `python3 scripts/whisper-render.py --whisper-only l001.wav public/whisper/l001.m4a`. Level each line to about the same loudness (the render script aims at −20 dBFS RMS over the voiced parts). Lines can be replaced a few at a time; the rest keep the test voice. If the recording's credit differs from Kokoro's, change the pause screen's credit (`index.html`, `#paused .credit`) and the README.
- **The phone line** (Ed, 2026-12-08: "a filter on it that makes it sound like a lofi phonecall"): applied live in the Web Audio graph, so a real recording gets it too. Each line goes through two high-passes at 300 Hz, a small nasal bump at 1.6 kHz, a waveshaper (light tanh saturation and a 6-bit bit-crush staircase) and two low-passes at 3,400 Hz. While a line plays there is a faint line hiss (looped noise, through the same band-limit), and about one line in two gets a 40 to 90 ms dropout, with a crackle or two on some. Its strength mixes the clean voice with the phone line: the debug panel's Look folder has *whisper phone line*, 0 to 1 (default 1), and `?whisperphone=0.5` sets it too. Measured in headless Chromium on white noise: at strength 1, 99% of the energy is between 250 Hz and 3,400 Hz (35% at strength 0), and the RMS is 0.18 against 0.155 clean. There is no true sample-rate reduction (that would need an AudioWorklet); the bit-crush stands in for the grit.
- `node scripts/whisper-check.cjs [--dist DIR] [--fixture FILE.m4a]` checks it headless by its state: the order, the breaks, muting (through `battlebike.toggleSound()`, as the pause screen's Sound switch does), pausing, the switch (and that it is saved), nothing on the title card or the loading path, and carrying on next visit. `--fixture` stands any file in for lines not rendered yet.

## The audio check and the whisper lab

- **`?audiocheck`** (Ed, 2026-12-08, question 520; `src/audio/audioCheck.ts`, ported from Witch's mic check): a panel over the game, top right, reporting the AudioContext (state and every change, sample rate, latencies, the buffer asked for), the browser's under-run count (Chrome's `playbackStats`) and the audio clock against the page's; what the game sends to the speakers after the master limiter (level, peak, clipped samples, sharp jumps, the limiter's gain reduction); main-thread stalls over 100 and 250 ms; the whisper's state and the speech band (300-3,400 Hz) of the voice against the music while lines play.

  **Start mic check** asks for the microphone (no echo cancelling, noise suppression or gain control) and adds: the mic's level against the output's and the device's lag, dropouts after the game, clicks the mic hears that the game didn't send (crackle made after the game: the OS, the driver, the speakers), and the speech band in the room during lines and between them. **Play a whisper line now** brings the next line forward; **Copy report** copies it all as text.

  Nothing is recorded but levels and counts.

  The microphone and the output meter need a secure page: open the game as **https://** (on plain http the browser offers neither, and the panel says so).
- **`?latency=`** (a category, `interactive`, `balanced` or `playback`, or seconds, e.g. `0.12`) sets the output buffer for one load (`src/audio/buffer.ts`); by default 60 ms, or what this browser learnt it needs (`localStorage` `battlebike.audioBuffer`: doubled after 20 under-runs in a load, at most 240 ms).
- **The music through stalls** (Ed, question 532, 2026-12-08; from Witch's live engine; `src/audio/scheduler.ts`, `src/audio/watchdog.ts`): the music is laid a bar at a time when its downbeat comes within the look-ahead, 0.35 s normally; after a long main-thread tick the look-ahead grows to 1.5 times that tick, up to 2 s, easing back by 0.1 s a second (about 16 s from 2 s back to 0.35), so a run of stalls is heard once at most. A bar whose downbeat a stall let go by is played from now, whole (held, not squashed or cut), and only past 2 s late is it also laid straight at the speed's tempo (a re-sync). The watchdog, once a second, resumes a context the browser suspended while the game is not paused, rebuilds the music (told its speed, energy, hyperspace and muffle) after 3 s of silence while it should be heard or at once on anything not a number, and rebuilds the sound effects on anything not a number. The audio check's *music* lines and `battlebike.musicStatus()` show bars held late, re-syncs, seconds left unlaid, the look-ahead now, the longest tick and the watchdog's mends.
- **The music drawn ahead** (Ed, question 532, 2026-12-08; from Witch's "music ahead"; `src/audio/ahead.ts`): in the game (not on iPhones, iPads or Safari, where it plays live since Ed's ruling of 2026-12-10; `?ahead=1` draws it ahead there, `?ahead=0` plays it live anywhere) each bar is laid by the same code as live into an OfflineAudioContext of its own and rendered there, off the main thread and off the real-time audio thread, into two stems (the dry mix and the reverb's send), then queued on the audio clock through the live tone filter (so the muffle after a wipeout is heard at once), reverb and limiter.

  The audio thread plays one buffer a bar instead of dozens of oscillators. The next bar is drawn once its downbeat is within a bar and half a second (more after a stall), so one or two bars are queued; a queued bar more than 0.4 s off is dropped and drawn again, with the bars after it, when the speed's tempo moves 2 beats a minute, the speed crosses the drum & bass switch, the energy moves 0.15, hyperspace comes or goes or the settings change, so the tempo follows the speed as soon as live does. The old version stays queued until the new one is back; if a stall makes the new one late, the old one plays on (`stale`) rather than a cut.

  **`?ahead=0`** plays the music live, the old way.

  The audio check's *drawn ahead* line counts bars rendered, redrawn, late and stale, the render time a bar and how far the queue reaches. The music lab, rhythm page and whisper lab play it live.
- `node scripts/music-stall.cjs [seconds]` checks it in headless Chromium (about a minute; not in the CI checks): the game's own sound engine on a real AudioContext, served from the source by Vite with no game drawn, the speed sweeping through the drum & bass switch, the main thread busied for 1.5 s four times and 0.3 s twice, each just before the next bar would be laid; an AudioWorklet counts silence on the audio thread. Hyperspace comes in from 18 s to 30 s.

  It fails if the stalls after the first left anything unlaid, if more than the first stall's excess over 0.35 s was unlaid, if a bar drawn ahead came back after its downbeat, if hyperspace was not heard to come and go, or if the watchdog did not bring back music silenced inside its graph; it also renders 24 s live and drawn ahead with the same song and fails if they differ in loudness by 0.5 dB, or in 250 ms windows by more than live differs from itself started 0.25 s later (about 0.9 dB: the detuned oscillators beat differently). It reports the main thread's cost and the live graph's own rendering cost.

  By default the music is drawn ahead; `AHEAD=0` plays it live, and `AHEAD=0 FIXED=1` keeps the look-ahead at 0.35 s to compare (each 1.5 s stall then leaves about 1.1 s unlaid). Silence heard is low either way: the reverb and echoes ring on through a gap, so the unlaid seconds are the measure.
- **The whisper lab** (`whisper.html`, not linked from the game; `src/whisperLab.ts`): the game's own whisper with a slider for every knob in `VoiceSettings` (level, pitch, the phone line's band and nasal bump, saturation and bits, hiss, crackles, dropouts, presence, distance and the room), the game's music under it (level, speed, hyperspace), lines played one at a time or on and on (3 to 10 s breaks), and **Copy settings**, JSON with the knobs moved from the game's listed first. A double-click on a knob puts it back. `npm run build:whisperlab` makes it one file (`dist-whisperlab/whisper.html`, about 1.2 MB) with the first 20 lines built in (`src/whisperLabLines.ts`; a downloaded page can't fetch them from the site). Pasted settings go into `DEFAULT_VOICE` in `src/audio/whisper.ts`.
- The debug panel's Look folder has *whisper distance* and *whisper pitch (cents)* beside the level and phone line; `?whisperdistance=` and `?whisperpitch=` set them for one load.

**What makes the CPU wait for the GPU.** `node scripts/gl-sync.cjs [--url URL] [--query "notitle&seed=3&scale=0.75"] [--size 2505x1343@1.5] [--gpu intel] [--bot]` loads the game on a real clock (not the bench's harness, whose own pixel read each frame would be counted) and counts and times, frame by frame, every WebGL call that hands data back or can wait on the GPU (get*, is*, check*, readPixels, finish, flush, fences and query reads) and every texture upload from a canvas or image, with where each came from. `--url https://nightf.actor/` measures the live site; `--gpu intel` leaves Chromium on the machine's own graphics instead of SwiftShader. Made for the laptop's report 4 (issue #494): see [PERFORMANCE](PERFORMANCE.md#cpu-and-gpu-adding-up-2026-12-15).

**A jump of the whole view.** `node scripts/camera-jumps.cjs CODE-OR-FILE [--lead 15] [--shots 179,180]` replays a run on the bench's harness, logs the camera (position, direction, fov, roll, the director's offsets) and where the road's edges are drawn on the screen 30 m and 150 m ahead every frame (to `frames/camera-jumps/camera.json`), and lists the frames where one moved far more than in the frames around it; `--shots` saves those frames drawn. How Ed's "I just saw the entire screen jump" (2026-12-10, seed 4753 at t 536 s) was found: the camera director's aim toward a fork's dividing line (`aimX`, up to 2 m) dropped to 0 in the frame the fork was passed, as the fork's gore went with it, turning the view about 4° at once. It now holds the last aim and fades it out with the fork pull-back (`goreAim` in `src/render/director.ts`; `test/cameraContinuity.test.ts`). Its other big entries are the fov kicks on a smash or a pick-up (`fovKick` in `view.ts`), which jump on purpose and ease off over a fraction of a second.

## Checking a visual change: the scene harness

Check a change to the look with `scripts/scene.cjs`: jump to the scene, step it, shoot it. Keep the checking short: a few scenes, a few shots, a few minutes.

```
node scripts/scene.cjs --scene hyperspace --steps 600 --shots 120,300,600 --size phone
node scripts/scene.cjs --scene city,wall,river,hyperspace,pause --size phone,desktop
node scripts/scene.cjs --scene wall --query wall=near5 --shots 150,200 --inputs 100:up,120:left
node scripts/scene.cjs --scene tutorial --card smash --shots 0,10,40 --inputs 5:back,30:next
```

It builds the checkout (under a second; `--dist DIR` uses a build you made), starts Chromium once and reuses one page per size across scenes. The game is loaded with `?harness` (no loading screen, no title card) under the bench's deterministic harness: a fixed 60 Hz clock with the timers and `element.animate()` on it, and `Math.random` seeded. Between shots the game steps with its drawing turned off (`view.drawFrames`, `src/render/view.ts`): the rules, the camera, the peel, the city and everything else still update every step, so the frame drawn for a shot is the same as if every frame had been drawn (checked pixel for pixel), but SwiftShader's few frames a second are spent only on the shots. Nothing waits in real time.

- **Scenes** (`SCENES` in the script): `city` (the bench's address, 800 m down the road at 30), `wall` (a smash wall of 2s 150 m ahead, reached at about step 205), `river` (a crossing 250 m on), `hyperspace` (450 m ahead: the city sinks from about step 300, wholly in it by step 550, poles and rings at 30),  `traffic` (a running car beside the middle bike 120 m ahead, indicating, across into its lane from step 90, settled by 132), `pause` (the city, paused: the pause screen and its posed riders), `fork` (a fork 220 m ahead at 30 that the majority takes away from the lead bike, `?fork=split`: the divide is passed at about step 300 and the lost 5 rides off up its branch), `tutorial`, and `custom` (only what `--query` says). `--query` adds any URL switch (`wall=near5`, `sky=storm`, `drop=near`...); `--seed`, `--palette`, `--quality` and `--score` are shortcuts. Every scene pins the palette (`ink`) and quality 3, so a scene looks the same from run to run.
- **Steps and shots**: `--shots 0,60,120` shoots at those steps (60 a second) after the scene is loaded; `--steps N` runs on to N. Only the step before each shot is drawn (`--draw all` draws them all, for the rare look at something that depends on every frame being drawn; it should not, and is about five times slower).
- **Inputs**: `--inputs 30:up,90:left,200:pause` at those steps: `up`, `down`, `left`, `right`, `upleft`, `upright`, `downleft`, `downright` (the swipes and arrow keys), `pause`, `resume`, and `next` / `back` (the tutorial card's > and <).
- **The tutorial**: `--card smash` plays the tutorial (a pupil steering with the same inputs, undrawn) until that card is up; `--card smash:done` until its task is done (its > lit). Every card is reached in a few seconds.
- **Sizes**: `phone` (390x844, touch), `desktop` (1280x720), `landscape` (844x390, touch), `WxH`, or `WxHt` for a touch screen of that size (drawn at scale 2 with `--final`; the pause screen then reads as on a phone), several comma separated. Scale 1 by default (quick); `--final` draws the phone and landscape at scale 2 as players see them, for the pictures that go in the PR; `--scale` sets it outright.
- **What it writes**: `<scene>-<size>-<step>.png` (or `--format jpeg`) in `frames/scene/` (`--out`), and `scenes.json`: the state at every shot (number, peak, distance, factors, tutorial card and whether its task is done, paused, how far into hyperspace) and how long each scene took. Page errors are printed.
- **What it costs** (a 4-core cloud container): a scene loads in 2 to 3 s; its first shot takes about 6 s (each shader compiles at its first draw), later shots about a second on a phone at scale 1; `city,wall,river,hyperspace,pause` on a phone takes about a minute. `scripts/tutorial-frames.cjs` (every card of the tutorial, desktop and phone, 78 frames) takes 1.5 min; before the harness it took 56 min. The full shader warm-up players get at load is skipped (`?nowarm`; each shader compiles at its first draw instead): the pictures are the same, but sparks and other random things fall differently; `--warm` puts it back (about 15 s more a scene).
- **In a script** of your own: `const { start } = require('./scene.cjs'); const h = await start(); const s = await h.open('phone'); await s.load({ scene: 'wall', query: 'wall=near3' }); await s.step(200, { inputs: { 100: ['up'] } }); await s.shoot('wall.png'); await h.close();`. In the page, `window.nfScene` has `step(n, { draw, inputs })`, `act(name)`, `info()`, `draw()` (draw the frame now without moving time on) and `pupil(card)`. `scripts/tutorial-frames.cjs` is built on it.

`?harness` on its own only skips the title card and the loading screen; it is not shown to players.

## The picture check

`node scripts/picture-check.cjs` draws six fixed scenes on the scene harness (the city, a smash wall about to be hit, a river crossing, hyperspace with its poles on a phone and on a desktop, the pause screen) and compares each with its reference picture, fetched from the `frames-store` branch (`frames/picture-check/`; never on `main`). A pixel differs when a channel differs by more than 40 of 255 (`--tol`); a scene fails when more than 0.5% of its pixels differ (`--max`). It takes about a minute here. A failure leaves the new picture and `<name>-diff.png` (the differing pixels in red over the darkened reference) in `frames/picture-check/`, with `report.json`. The same build draws the same pixels every run (checked: 0 pixels differ), and a deliberate regression is caught (the city hidden: 16% of the city's pixels differ, 4.6% of the pause screen's).

When a change to the look is meant, the check fails on the scenes it touches: look at the differences, then `node scripts/picture-check.cjs --update` draws new references and pushes them to `frames-store` (with `scripts/push-frames.sh`), and say so in the PR. `--only city,wall` runs some of the checks; `--refs DIR` compares with a folder of references instead (`--update --no-push` makes one in `frames/picture-check/ref`). GitHub's raw URLs are cached for up to five minutes, so straight after an `--update` the check still fetches the old references: compare with `--refs frames/picture-check/ref` or wait. The references record the Chromium that drew them; a different Chromium may draw a few pixels differently.

It is not in CI. Tried on a GitHub runner (PR #190), whose Playwright Chromium was 153 against 158 here, every scene differed from the references by 0.01% to 2.7% of its pixels, scattered over the whole picture; three of the six failed. A tolerance loose enough to pass there would come close to missing a real regression (the city hidden changes 4.6% of the pause screen). Run it locally, on the machine and Chromium that drew the references; running it in CI would need references drawn by the runner itself.

The speed check, `node scripts/speed-check.cjs`, is described in [PERFORMANCE](PERFORMANCE.md).

## The seam sweep

`node scripts/seam-sweep.cjs` (Ed, 2026-12-15, question 675: "see if there are other bugs like this in similar situations") rides the places where two pieces of the road meet on the scene harness and reads the canvas straight from WebGL every few steps (`--every`, 3), flagging thin near-black seams across the near road: a run of near-black pixels (at most 1.5 of 255) a few rows tall, at least 8% of the width, with road at 4.5 or more just above and below it. Seed 99580's join (the black line of question 675) was 0 between road of 6 to 40. Each flagged frame is saved to `--out` (`frames/seam-sweep` by default) with `report.json` (the seams' rows and columns).

- Situations (`--only`): `city` (from 800 m at 30, 1,500 steps), `fork` (`?fork=split`), `drop` (a broken deck), `ramp`, `river`, `drawbridge` (an open one, at 1024), `hyperspace` (into the strip), `portal` and `crumbled` (joining roads of those kinds), and `join99580` (Ed's join, played back). `--seeds 3,7` (each situation on each seed), `--steps` to ride further or less.
- Sizes (`--sizes`): `phone75` (402x714 touch at `?scale=0.75`), `phone1` (the same at 1x), `desk1` (1280x720), `desk75`; all at quality 0 with the light bloom, the bottom levels.
- A flag is a lead to look at, not a verdict. Things that pass the test without being a seam: a gantry's beam seen from above as the camera cranes up after a wipeout, a raised deck's edge beside the barrier, a vehicle's underside, and an open drawbridge's gap (meant).
- About 20 s for 300 steps on a phone, several minutes for a whole situation on a desktop, under SwiftShader. On main before #503 it flags seed 99580's join (steps 68 to 78) and the fork scene's start (steps 274 to 308); with #503, nothing that is a seam (2026-12-15: nine situations on phone at 0.75x and desktop at 1x on seeds 3 and 7, and phone at 1x and desktop at 0.75x on seed 11; three desktop runs not finished).

## The load profile

The pause screen's debug text ends with how long this load took, phase by phase along the critical path, which adds up to the load, then what ran alongside (`load 13.0 s = script … + build … + first frame … + shaders … (samples, compile, programs …) + next frame … + hold …; alongside: fonts in at … s; title warm … s (draw … (124 copies), …), done at … s`: the load ends at the title card, and the title warm is the warm-up's draw done behind it), and the last load's before this page.

If a program is first used in play (where three.js waits for its link), the camera line says "N programs first used in play"; each of `battlebike.perf.links()` carries `usedAt`, `usedFrame` and `usedInPlay`, the bench's `programsLinked.firstUsedInPlay` lists them as a problem, and `?nouseprograms` leaves out the using-up of unused programs behind the title card, to compare. If a shader program is linked in play, the camera line says so ("N programs linked in play: …", with what drew them); `battlebike.perf.links()` lists every program made, with `play` true for those. `node scripts/bench.cjs --bot --real-budgets --hitches` reports `programsLinked` (a problem for any after the warm frames) and `slowFrames` (what the frames over 1.5 times the median were doing, by kind: [PERFORMANCE](PERFORMANCE.md#programs-linked-in-play-and-the-slow-frames)).

Behind the loading screen the first frame's programs are compiled aside before it is drawn, and programs go to the graphics process eight at a time ([PERFORMANCE](PERFORMANCE.md#first-visit-jerks-programs-compiled-aside-a-few-at-a-time)): `?nodrawahead` leaves out the draws spread before the first frame, `?noahead` draws the first frame straight away, `?compilebatch=N` sets how many are at work at once (0: none held back), and `battlebike.compileQueue` says whether it is on, how many were at work at once (`peak`) and how many were drawn with before their turn (`early`).

The load line's `rehearsal` is the first seconds of the ride played on a copy of the run and drawn behind the loading screen ([PERFORMANCE](PERFORMANCE.md#the-first-seconds-rehearsed-behind-the-loading-screen)); `?norehearsal` leaves it out, and `battlebike.rehearsal` says what it did (its time, the frames drawn, the obstacles met, the metres ridden). The load line's `pause screen` is the pause screen's warm-up behind the loading screen (the starting riders built, the screen opened and drawn once unseen: [PERFORMANCE](PERFORMANCE.md#the-pause-screen-warmed-behind-the-loading-screen)). `?nopausewarm` leaves it out, to compare; `battlebike.pauseWarm` says what it did (its time, the riders, the programs linked), and `battlebike.pauseScene.programCount` how many programs the pause screen's own context holds. `node scripts/bench.cjs --pause --real-budgets` pauses after the warm frames and reports `pauseOpened` (the first and worst frame's JavaScript, the programs either context linked for the pause), with a problem listed for a frame over 33 ms or any program linked.

To send it: pause (Esc or the pause button), tap **debug** (it copies the whole debug text), and paste it into a message.

Its camera line names the renderer after quality and px, with `(hardware)` or `(software)` (a browser drawing on the processor: SwiftShader, llvmpipe, Microsoft's Basic Render Driver), then anything that went wrong with the graphics since the page opened: `env map failed: fallback`, `pause env map failed: fallback`, `context lost`, `context restored` ([PERFORMANCE](PERFORMANCE.md#when-the-graphics-are-not-healthy)). To see the lost-context note, run `battlebike.renderer.getContext().getExtension('WEBGL_lose_context').loseContext()` in the console, then `.restoreContext()` on the same extension.

The line ends with the loading screen's curve's own frame gaps by phase (`curve worst 7.5 s in rehearsal (…)`, with `longest:` naming what the load had begun at each of its longest gaps over 100 ms; `battlebike.load.curve` in the console gives that part alone). `?loadprofile` also logs the full breakdown (each phase's start and end, the slowest shader programs, the graphics chip, the warm-up mode, whether shaders compile in parallel) to the console; in Chrome, DevTools' Performance panel shows the phases under Timings as `nf …`. `node scripts/load-profile.cjs [--press S]` measures a load here, and the title warm after it (`--press`: Play pressed S seconds after the hand-over).

What each phase is: [PERFORMANCE](PERFORMANCE.md) (the load profile).

## The crash report

When iOS runs short of memory it kills the page and Safari loads it again, back to the loading screen, and the debug text copied after that says nothing of what came before (Ed, 2026-12-08, in hyperspace).

So while playing (not paused, not on the title card), every 4 s the game saves a **breadcrumb** in localStorage (`nightfactor.session`): the time, the seconds since the page opened, the debug text's first three lines and its machine line (quality, pixel ratio, frame rate and the worst frame of the last few seconds, so a page killed in a stalled frame can be told from one killed for memory), the replay code so far (6,000 characters at most), the JavaScript heap where the browser tells it (Chromium only, not Safari), the renderer's live geometries, textures and shader programs, the graphics memory held (an estimate from what was uploaded and freed: `graphics ~120 MB (buffers 40, textures 70, targets 10)`, `src/render/gpuMemory.ts`; Safari tells no heap), the number caches and obstacle models kept with their memory, your riders, the bikes and obstacle visuals pooled, the scene's shapes with their vertex data, the bike shapes shared and the copies that saved (`battlebike.caches`; [PERFORMANCE](PERFORMANCE.md)), and the music drawn ahead's bars held, the OfflineAudioContexts made for it since the page opened and how many are still alive (not yet collected), and the audio they rendered, made and still alive (`audio bars held 4, contexts made 157 (3 alive), audio 380 MB (9 MB alive)`; alive is counted with a FinalizationRegistry, so on a phone it says whether the browser lets the bars go).

The page marks a **clean exit** when it is hidden or closed (`pagehide`, or `visibilitychange` to hidden) and clears the mark when it is shown again.

At the next load, a session that did not exit cleanly and saved a breadcrumb within the last day is kept in `nightfactor.ended` (the last 3, newest first), and the pause screen's debug text (so also the perf report) ends with `Last session ended unexpectedly at <local time> (started <time>): <breadcrumb>` and `Session before (2) …`. Players see nothing else; `battlebike.crashes` gives the list. A crash while the page is hidden is not reported (it was marked clean), and with two tabs of the game open at once the last one to save wins. `src/crashLog.ts`, tested in `test/crashLog.test.ts`.

## The cruise bot

**A bot that gets to any speed and holds it** (Ed, 2026-12-17, question 692: "Useful for testing"; mostly for performance runs). `src/cruise.ts`; switched on by `?cruise` (the table above), and by `--cruise` on `scripts/bench.cjs`, `scripts/scene.cjs` and `scripts/outside-perf.cjs`:

```
node scripts/scene.cjs --scene city --cruise 150 --steps 3600 --shots 600,3600
node scripts/scene.cjs --scene city --cruise 40,100,150@30 --cruise-loop --steps 36000 --shots 600,1200 --format jpeg
node scripts/bench.cjs --cruise 120 --frames 600 --size phone
node scripts/outside-perf.cjs --browser firefox --cruise 150 --seconds 180
```

- **It plays, through the game's own inputs** (lane changes and swipes, as the keys give them), never setting the number (Ed's choice, question 692: play only, up and down). Nothing harms the bikes (`tuning.noHits`). The world is the real one at the number it rides. A run with it keeps no replay code.
- **The number for a speed** is found from the rules' own `targetSpeed` (the city's curve, hyperspace's own speed past ten billion), so a change to either is followed. The **band** held is every whole number riding within 1 m/s of the speed round the lowest such number (130 m/s is held in the city; 150 needs hyperspace); where no whole number rides that near (between 2 and 3, say), the nearest is held and the status says so (*nearest*).
- **Up**: swipes when the band is a few swipes away; otherwise it swipes (up to 40, as time before the next ramp allows) to the nearby number whose formation has the best jump and steers that bike onto ramps (an arch in hyperspace pays every bike). **Down**: forks: it swipes to a nearby number whose formation splits well and lines the split up on the divide (the larger side is kept). **Holding**: it steers round ramps (or swipes to a formation that can) and keeps every bike on one branch at forks (swiping to a formation that fits one, if need be). Each of these is one small function in `src/cruise.ts`.
- **The schedule**: each speed is held for its time once it is near: in the band, within 2% of the speed, or within 5% with nothing bringing it nearer for 45 s (*stuck at the nearest*; a jump can land just past the band where neither a swipe nor a fork can bring the number back by so little). After the last speed it holds that, or with `&cruiseLoop` starts again.
- **How long it takes** (headless, game rules): 100 m/s in 3 to 4 minutes of riding, 150 m/s in 5 to 8, 40 from 150 in about 2 (several forks). Ramps come about every 30 s and are what it climbs by. So `?cruise` plays ahead before the first frame (up to 20 minutes of riding, a few seconds of CPU) until it holds the first speed; the speeds after it are played in real time.
- **What it shows**: one line, `cruise 150 m/s 3/3↻: 149.8 m/s (aim 149.8) on 423644304721, holding 12/30s`: the speed wanted, its place in the schedule, the speed ridden and the speed being eased to, the number, what it is doing (holding, climbing, coming down, near, stuck at the nearest; and a swipe plan: *set up a jump*, *set up the fork*, *get round a ramp*), and the time held. In the pause screen's debug text, the perf report's *where*, `battlebike.cruise.status(battlebike.state)`, each shot's line in `scene.cjs`, the bench report's `cruise` (every 10 s of frames) and `outside-perf.cjs`'s report (every 15 s).
- **When the rules change**: `test/cruise.test.ts` plays it headless on the game's rules (climb to 80 m/s, hold 100, come down to 60, a schedule round a loop, a change of target) and checks the maths (the band, a jump, a fork's split, the swipes that fit the road). If a rule changes how the number moves (a ramp, a fork, an arch, the swipe), the function for it in `src/cruise.ts` is the one place to change: `jumpOne`, `jumpAll`, `forkSplits` and `forkFor` (which side a fork keeps), `reachable` (which swipes the rules allow), and the steering's `cost`.

## Running only the tests a change touches

While iterating, run only the tests related to the change; run the whole suite once before the FINAL (`npm test`, with `npm run typecheck` and `npm run build`).

```
npx vitest run test/peel.test.ts test/laneMass.test.ts   # those files
npx vitest run peel                                      # every test file whose path contains "peel"
npx vitest run -t "settles on its lane"                  # tests whose name matches
npx vitest related src/render/peel.ts --run              # the test files that import this source file, directly or not
npx vitest                                               # watch mode: reruns the tests a saved file affects
```

## Screenshots

The frame scripts in `scripts/` write their pictures into local folders (`frames/<topic>/`, or a `<topic>-out/` folder). `frames/` is git-ignored: screenshots never go on `main`. To show them in a PR:

```
scripts/push-frames.sh frames/hyperspace            # lands as frames/hyperspace/ on the frames-store branch
scripts/push-frames.sh hud-out hud-landscape-after  # any folder, under a name you choose
```

The script commits the folder to the `frames-store` branch (an orphan branch holding `frames/` only) without checking it out or downloading the pictures already there, pushes it, and prints each file's raw URL. A second push of the same name replaces that folder. Put the raw URLs in the PR body as images: `![what it shows](https://raw.githubusercontent.com/edsaperia/nightfactor/frames-store/frames/<name>/<file>)`. The frames that used to be on `main` are on `frames-store` under their old paths.

