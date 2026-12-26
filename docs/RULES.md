# Rules of play in full

The complete rules as they stand, with who decided what and when. The short version, and the controls, are in the [README](../README.md); the decisions behind them are in [RULINGS.md](RULINGS.md).

A lane-runner where you ride a whole number and your bikes are its prime factors. Your score is the highest number you reach. It is one long run: a wipeout does not end the game, a new 2 rides in and you carry on, your score kept.

## Your number, your speed and your bikes

- You start on 2. Swipe up for +1, down for -1 (one change every 0.5 s). The number you are on sits in the dial at the top of the screen (at the left middle when the screen is wider than it is tall), and your bikes, with a "×" between each two lanes, are its prime factors (360 = 5 × 3² × 2³). Bottom left is your score, the highest number reached in the run, wipeouts and all (see [The equation on the screen](SCREENS.md#the-equation-on-the-screen)).
- **Your speed follows the number you are on** (Ed, 2026-12-06), on a log scale with no cap: 28 + 5.95 × ln(n ÷ 2) m/s, so 2 rides at 28 m/s, 30 at 44, 360 at 59, 1,000 at 65, a million at about 96 and 10¹² at about 170 (the curve flattened about 10% at the top since rules 25, question 626; 106 and 188 before). The bikes ease towards the new speed like a throttle (about two thirds of the way in 0.5 s when speeding up, in 0.3 s when slowing), so a swipe up or a jump ramp kicks you forward and a hit slows you. Time alone no longer speeds you up. The pace at the bottom is unhurried, so there is time to think (Ed, 2026-12-05): a lane change takes 0.18 s and rows of obstacles come about 1.8 s of riding apart, at whatever speed. Fast is fast: the haze still hides the road beyond 290 m, which is 10 s of warning on 2, 4.5 s at 1,000 and about 3.0 s at a million.
- You ride one bike per different prime in your score, side by side, one lane each: 7 is one bike, 10 is a 5 and a 2, 30 is 5-3-2. Bigger primes are grander bikes.
- **A number with more bikes than the road has lanes is refused** (`shiftScore` in `src/sim/sim.ts`): the swipe does nothing and your number stays, with the same knock and shake as swiping below 2 (a `blocked` event, reason `tooWide`). Roads have 3 to 9 lanes, so it bites only on numbers with many different primes: 210 (four) on a three-lane road, 2,310 (five) on four lanes or fewer, up to 223,092,870 (nine), which only the widest road takes; 6,469,693,230 (ten) never fits in the city. A road that narrows under a formation squeezes it over instead, and a bike with no lane left is lost (*The road*).
- A prime's power is armour: 9 is a 3-bike that can take two hits.
- The lead bike is the largest prime (after a jump, the bike that was). It keeps its lane when the score changes; the others line up beside it, largest first.
- When your score changes, a lane that stays occupied changes its bike on the spot; a lane that becomes occupied gets a bike riding up from behind; a lane that empties has its bike drop back. Bikes that are destroyed, yours or an enemy's, go down and slide in a shower of sparks.

### The bike eras

Which machine the bikes are is set by the number you are on, in eras two thirds of a decade wide from 2 to where hyperspace begins (`ERAS` in `src/render/bikeLadder.ts`; Ed, 2026-12-10, question 568, in [RULINGS](RULINGS.md)); the prime sets the bike's size within its era (`/garage.html?eras` shows every size in every era). The bikes go back to the era before only once the number falls below 0.9 of an era's first number (`ERA_BACK`).

| Era | From your number |
| --- | --- |
| today's bikes | 2 |
| exo-bike | 46 |
| hover bike | 2,150 |
| phase bike | 100,000 |
| light bike | 4.64 million |
| starship | 215 million (to ten billion) |
| figures of light | hyperspace, from ten billion ([HYPERSPACE](HYPERSPACE.md)) |

## Obstacles

### The obstacle mix

**The obstacle mix** (Ed, 2026-12-10, question 573: "How about approx 60% of obstacles are no bigger than your number, 30% are one of the next few primes above it, and 10% are spread across the things that are bigger in a proportionate way?"; `src/obstacleMix.ts`).

Each obstacle's prime comes from one of three bands, one random number choosing the band: **band A** no bigger than your number (the log-scale pick below), **band B** one of the next few primes above it (`overLevelReach`, 3), **band C** anything bigger than band B up to your number × `spreadTop` (1,000), evenly on a log scale (`spreadPrime`), so each size class above you gets its share.

The game rides the named set **Spread**: 60% A, 30% B, 10% C, and no extras below 340 (band C does their work). The named set **Classic** is the rules as they were until then: 88% A, 12% B, no band C, the extras on (and a seeded run on it is exactly as before; it is the rules' own default in `tuning.ts`, as the puzzle field's switch was, so the tests' seeded runs stay as they were). The same named sets carry the road's width (below).

Ed can change every option while playing on the options panel ([SCREENS](SCREENS.md#the-options-panel)); every placement rule holds whatever the mix (an open run as wide as the formation, the clear stretches, forks, drawbridges, hyperspace's poles). Measured with the bots (`node scripts/level-bots.cjs 5 1,2,3,4,5 mix`): the table is in the PR that brought it.

### Stages and size by comparison

**Stages and size by comparison** (Ed, 2026-12-10, question 578: "At very high numbers you're in a mech war zone flying a spaceship and all the cars have run away. It's just whether the journey there makes sense."; `tuning.stages`, `src/sim/stages.ts`). On Spread an obstacle's drawn class (its model, and its hit-box, which follows the drawn class) no longer comes from its prime's value but from two things.

**The stage** your number is in, aligned with the bike eras: the **street** to 1,000 (junk, cars, vans; the odd lorry; a rare lone mech as its giant), **industry** to 100,000 (lorries, the big machines; light mechs and heavy tanks as giants), **military** to 10 million (tanks, armoured cars, launchers, light and line mechs; titans as giants), the **war zone** to hyperspace (wrecks and burnt-out vehicles as its small things, line mechs and titans, colossi as giants); each boundary blended over half a decade, by hash per obstacle.

**Size by comparison**: far smaller than your number (band A but its top quarter on the log scale) is the stage's small things, somewhat smaller (that top quarter, `midShare`) its mid things, just above (band B) its heavies, far above (band C) its giants: on Spread 45 / 15 / 30 / 10, giants 10% at every number.

In the military stage and the war zone the cars and vans have run away: a car there is a drone tank, a battle car or a burnt-out wreck, a van a scout tank, a lorry a tank, an armoured car or a launcher (`STAGE_VARIANTS`), and no car drives (moving traffic only on the street and in industry). Its prime and how it is judged are unchanged.

Two-, three- and four-lane pieces, long vehicles, stomping mechs and titans keep their rules, by the drawn class; a staged piece across lanes gives its other lanes the nearest primes either side of its own. Walls, mixed rows, riders and hyperspace's poles are unchanged. **Classic** draws by value, exactly as before (`?set=classic`, or the panel's *classes: by value*). Measured: the PR that brought it has the table at each power of ten, and the bots.

Each stage's things by tier, with their weights (`STAGE_CLASSES` in `src/sim/stages.ts`; a stage begins at 10^`stageFrom`, 3, 5 and 7, blended over `stageBlend`, half a decade):

| Stage | Your number | Small (far smaller) | Mid (somewhat smaller) | Heavy (just above) | Giant (far above) |
| --- | --- | --- | --- | --- | --- |
| street | to 1,000 | cones 2, tyres 2, drums 2, wrecks 2, skips 2 | cars 3, vans 2 | vans 3, large (37 to 43) 1 | heavy industry |
| industry | 1,000 to 100,000 | skips 2, wrecks 1, cars 2, drums 1 | vans 2, large (37 to 43) 1 | large (37 to 43) 2, large (47 to 61) 2 | heavy industry |
| military | 100,000 to 10 million | wrecks 1, cars 2, vans 1 | large (37 to 43) 1, large (47 to 61) 2 | heavy industry 2, war machines 2 | titans |
| war zone | 10 million to hyperspace | wrecks 2, cars 1, vans 1 | large (47 to 61) 1, heavy industry 2 | war machines 2, titans 1 | colossi |

### Which prime: the log scale

Everything in the road carries a prime, shown as a hologram above it: on Classic usually no bigger than your score, occasionally (12% of the time) one of the next few primes above it (the obstacle mix, above, sets the shares). A bike smashes anything below its own prime, and is hit by anything else.

**The primes are picked on a log scale** (Ed, 2026-12-07: "normal vehicles (cars etc) are not present in too much of the game"): a value evenly placed between log 2 and log of your score, then the largest prime no bigger than it, so every size band gets about the same share of the road at any number, as the log scale gives it: at 1,000 about 30% small things (2 to 13), 19% cars, vans and lorries (17 to 61), 19% big machines (67 to 199) and 22% the huge band (211 up); at a million 15%, 9%, 10% and 55%; just under a billion 9%, 5%, 6% and 68% (the rest is the 12% above your number).

Since Ed's question 491 (2026-12-08) the huge band was two thirds colossi, vehicles and machines, and a third spires; since Ed ditched the spires the same day it is all colossi (see *huge* below). Picked evenly by place among the primes, as before, the spires crowded everything else out past a few thousand (96% of the road at 10,000, all of it from a million).

`levelScale: 'index'` in `tuning.ts` (or `?levels=index`, or *level scale* in the debug panel's Rules folder) picks as before, and a seeded run is then exactly as before; `levelBias` leans either pick towards your score.

### Big things before 200

**Big things before 200** (Ed, 2026-12-08, question 522): on top of that, below 200 a row now and then gets one extra obstacle in an open lane, its prime picked on a log scale from 67 to 199 (heavy industry, war machines, titans), so the big tiers are met long before the number reaches them. Each row's chance is `bigVarietyRate` × its ordinary obstacles: 6% at 2, falling linearly in log n to nothing at 340 (3.3% at 20, 2.2% at 50, 1.4% at 100, 0.6% at 200; it ended at 200 until 2026-12-10, when Ed had the number-keyed obstacle ladders stretched evenly up the log scale with hyperspace's move, to 980 at a trillion and then 340 at ten billion, question 568), drawn from its own random numbers. Nothing in the row is replaced.

Never in the first six rows of a run (about 15 s of riding), never where it would leave the road (or branch) without an open run of lanes as wide as the formation (a titan's two flanks counted as shut, since it may span three lanes), and never against the clear-road rules every obstacle keeps (a jump ramp's run-up and landing, the clear road after a respawn, an open drawbridge, a lane ending under it).

Held at a number (16 seeds × 10 min) the big tiers make 4.9% of things placed at 5, 2.3% at 20, 1.2% at 50, an extra 0.6% at 100 and nothing extra at 199. `bigVariety` in `tuning.ts` scales the rate (0: none, and a seeded run is exactly as before).

### Size classes: what a thing is tells you how big its prime is

**What a thing is tells you how big its prime is** (obstacle variety, Ed, 2026-12-06). Every prime belongs to a **size class**, and every class is a family of many objects, all filling the class's box, so size still reads as danger and each class stands taller than the one below:

- **tiny**: 2 a UK traffic cone (upright, leaning, knocked over, with a flashing lamp) or a flashing bollard; 3 a tyre stack (one burning), a cone cluster, a shopping trolley full of junk; 5 an oil drum (one burning), a road-closed or no-entry sign, the old leaking power cell;
- **wrecks**: 7 a motorbike wreck lying across the lane, a dead vending machine on its back, a road-works barrier, a toppled sign, a concrete road barrier, the old scrap barricade;
- **small**: 11 and 13 a skip, a street kiosk, a generator, a scooter pile, an arrow-board trailer, a trike, a cargo trike, the old street-food cart;
- **cars**: 17 and 19 cars of every shape (hatch, saloon, estate, kei, coupé, SUV, sports, futuristic, cyberpunk, battle car), taxis, police cruisers, burnt-out shells, facing away, facing you, on their roofs or on their sides;
- **vans**: 23 to 31 vans, pickups, minibuses, ambulances, police vans, battle vans;
- **large**: 37 to 43 buses, box trucks, refuse trucks, fire engines, containers on flatbeds, the old robo-bus, a scout mech; 47 to 61 tankers, articulated lorries, car transporters, a scout mech (the delivery mech's place since 2026-12-10; drawing only, [LOOK](LOOK.md)), the old hydrogen tanker;
- **heavy industry** (67 to 97; the big machines, Ed, 2026-12-06 and 07): 80% of the time a machine, since Ed, 2026-12-09 ("remove the industrial machinery, replace with smaller mechs / bigger tanks") a light mech, a heavy tank, a land fortress or (since question 557) a crawler crane with its boom down (one lane), or across two lanes a siege mech over both, a fortress tank, the collapsed scaffolding or the fallen gantry (drawing only: the kind is still `industry`); the other 20% the huge ladder's thing for its prime as before: 67 an overpass pillar with its deck across the road above, 71 two freight pods squatted, 73 three, 79 the abandoned crane, 83 the dying holo-billboard, 89 five pods, 97 the rocket. Which is decided by a hash of the run's seed, the row and the lane.
- **war machines** (101 to 139): a hover tank, a line mech (a heavy mech assembled from parts, in the two-legged walker's place since 2026-12-10; drawing only, [LOOK](LOOK.md)), a missile carrier (one lane), or across two lanes a super-heavy tank or self-propelled artillery.
- **titans** (149 to 199): a heavy mech (one lane; one of six designs, see LOOK.md), a siege mech (two or three lanes), a felled mech (two or three lanes), and across three lanes a landship, a crawler transporter or a mobile factory; a third of the three-lane titans are **arches** (see below): a gatehouse crawler, a bridge-layer or a straddle crane over a lit passage.

**huge**, from 211 (Ed, 2026-12-08, question 491: "vehicles and machines share the huge band"; then the same day "ditch the spires and just use the other big things - it just doesn't make sense for permanent structures to be on roads"): always a **colossus**, a heavy vehicle or machine of the city in decline on the titans' box: the big machines drawn larger (a light mech, a heavy tank, a land fortress, a hover tank, a walker or a heavy mech in one lane; a siege mech, a fortress tank or a super-heavy tank over two), and the huge band's own tall machines (a **launch crawler** with an old rocket upright in its service tower, a **radar crawler** with its lattice mast). The siege tower crawler and the military hardware on a modular transporter went on 2026-12-12 (Ed, his workshop notes: "remove"; drawing only).

There are no spires on the road any more (with question 491 they were about a third of the big things at high numbers, before it 80 to 92%).

A colossus grows decade by decade of its number (one step a decade from 1,000), so bigger numbers still look bigger: the band's own machines from about 15 m drawn at 211 to 35 m just under a billion and 56 m at the ceiling, the big machines drawn larger 8% a decade from 1.6 times their own height.

Its hit-box is the titans' (half length 8.0 m before the 1.25 scale, the drawings as long), it counts its whole length like every machine, and two huge neighbours pair as one colossus across both lanes. Which colossus is the catalogue's, from the obstacle's id (`hugeVehicles: 1` in `tuning.ts`; 0.65 brings back a third of spires as question 491 had it, 0 spires all the way up, and a seeded run exactly as before them). `/garage.html?catalogue&page=colossi&n=1000003` shows every colossus at a number.

Each class's hit-box, in metres before the drawing's 1.25 scale (`CLASS_SHAPE` in `src/sim/sizeClasses.ts`; the drawings stand about 30% taller):

| Class | Primes | Half length | Half width | Height |
| --- | --- | --- | --- | --- |
| tiny | 2 | 0.25 | 0.25 | 0.7 |
| tiny | 3 | 0.4 | 0.4 | 0.8 |
| tiny | 5 | 0.45 | 0.45 | 0.9 |
| wrecks | 7 | 0.4 | 0.85 | 0.95 |
| small | 11 and 13 | 1.1 | 0.85 | 1.05 |
| cars | 17 and 19 | 1.75 | 0.72 | 1.15 |
| vans | 23 to 31 | 2.5 | 0.9 | 1.55 |
| large | 37 to 43 | 4.25 | 1.05 | 2.05 |
| large | 47 to 61 | 5.5 | 1.1 | 2.5 |
| heavy industry | 67 to 97 | 6.5 | 1.1 | 4.0 |
| war machines | 101 to 139 | 6.0 | 1.1 | 4.5 |
| titans | 149 to 199 | 8.0 | 1.1 | 7.0 |
| colossi | 211 up | 8.0 | 1.1 | 7.0 where the drawing starts, taller decade by decade |

### Big machines and three-lane titans

The machines' hit-boxes are longer than the large class's (half lengths 6.5 m for heavy industry, 6.0 for war machines, 8.0 for titans, before the 1.25 scale; a lane wide like every big thing), and heights rise tier by tier.

**Three-lane titans:** a titan becomes one titan across its lane and the lanes either side 60% of the time it can (Ed, 2026-12-07); a neighbour lane its row had blocked joins it (not one with an enemy rider), and an open one is taken only if the row still leaves at least two lanes open on that road, one more than any row leaves (on the log scale, about one three-lane titan every minute or two at numbers in the hundreds and at 1,000, and one every three to five minutes from 10,000 up, where picking by place among the primes left none); each lane is its own obstacle with its own hit-box and its own prime, judged on its own, the outer lanes carrying the titan primes either side of the middle's (151 · **157** · 163), and nothing slips between its lanes.

### Titan arches

**Titan arches** (Ed, 2026-12-08, question 490, a rules change he asked for): a third of three-lane titans (decided by hash, `titanArches` in `tuning.ts`; 0: none, and a seeded run is exactly as before) are archways over their middle lane: a straddle crane, a tracked hull stacked with containers in each outer lane, joined high over the middle by its gantry (the gatehouse crawler and the bridge-layer went on 2026-12-12, Ed's workshop notes: "remove"; drawing only). The middle lane is open in the rules: nothing of the titan stands in it, nothing else is placed under it, no jump ramp (a ramp placed in it takes the arch away whole), and no enemy rider steers into it near the titan; the outer lanes are one-lane hit-boxes of their own (the titan primes either side, as before) that no longer reach toward the middle.

The passage is drawn as a lit road tunnel, 6.3 m high (a bike, the camera behind it and room over both): warm white lamps across its ceiling, lines of light along both walls, a lit portal at each end with green lamps at its feet and a pale pool of light on the road all the way through, in a colour no palette's hazard colour ever is, and no number over it; the solid three-lane titans show no opening anywhere. `?arch=often` (with `?trio=often`) makes every three-lane titan an arch, `?arch=0` none.

Never on a road or branch of fewer than five lanes, across a fork's split or where the road's lanes change within reach.

### Big machines: clear road, numbers and switches

No machine's length reaches into a jump ramp's clear stretch or the clear road after a respawn, and smash walls keep their old pieces. The numbers over a two- or three-lane piece of three-digit primes are drawn smaller, every second lane's a little higher, so they never overlap. `bigMachines: false` in `tuning.ts` (or `?machines=0`) switches them off and a seeded run is exactly as before; a run that never reaches 67 is the same either way. `?trio=often` (with `?score=200`) makes every titan that can span three lanes do so, for review.

### What blocks a lane reads as blocked

**What blocks a lane looks solid across it** (Ed, 2026-12-08, question 490: he crashed into a 97 harvester that looked as if a bike could ride between its tracks): wherever a hit-box blocks a lane, the drawing is closed at ride height across it, from the riding camera, on phone and desktop: belly armour, skirts, ballast, slung pods and cargo, rubble along a felled mech's flanks, sandbags between road barriers, crates under a market stall.

`test/solidLanes.test.ts` casts rays along each blocked lane of every catalogue kind, build and turn (and the huge ladder's things, and every colossus at three heights) and fails on any gap wider than 10 cm from the road up to a bike's height, under or between parts, within the first half of the hit-box's length (for a long vehicle on a diagonal, of that lane's own box).

**Daylight under a vehicle's chassis is allowed** (Ed, 2026-12-10, through the coordinator: "why? daylight under them is what they look like"): a gap lower than two thirds of a rider's shoulders (1.0 m drawn with the hazard look, 0.78 m without) is too low for a bike and its rider to pass and is not filled; taller gaps, and gaps between parts a bike could get through (between a harvester's tracks), still fail. The skirts added under vehicles only for the old, lower allowance (0.65 m) are gone: the under-run guards on the jackknifed lorry, the hydrogen tanker's spill skirt, the missile carrier's chassis belly; the long vehicles on a diagonal never had them.

**Since 2026-12-10, it need only read as blocked** (Ed: "The standing mechs I have seen look like their feet are blocks. Is this in the design?", then "Can we relax this rule to a degree and do a redesign pass?", and "I think all obstacles can relax on this rule"): a lane any obstacle blocks need not be solid but must give no way through from the rider's seat. From the road to a rider's head (1.87 m drawn, 1.15 model units), across the lane (1.0 units either side of its centre, inside the hit-box's 1.1), anywhere along its hit-box, over the part of the lane the thing spans (where it is met at ride height or stands over the road above it: between a mech's legs, under a lorry's body; not the room beside a cone): no clear opening wider than 0.6 m drawn (0.48 units; a bike and rider are about 0.8 m wide), and at least half of that span met by legs, wheels, feet or what it stands among.

Daylight between legs, under a chassis or round feet is fine within that; it relaxes the solid rule above (no gap over 10 cm), so whatever passed that passes this.

The rule and its measure are `LANE_READS_BLOCKED` and `laneReads` in `src/render/laneReads.ts`, one constant to tune and a function any builder can run on a new model; `test/solidLanes.test.ts` holds every catalogue kind, build and variation, the colossi at three heights and the huge ladder's things to it.

Measured on the mechs after their redesign (LOOK.md, *Legs and feet*; across the whole lane, the stricter way): the widest opening 0.35 units (the hunchback's lanes, 0.44 m drawn), most 0.05 to 0.20; the least cover 66% (the hunchback), most 80% to 100%. Nothing below 2.5 m reaching into a lane the rules leave open is unchanged.

### Variants, paint and the hazard colour

Which variant an obstacle wears, and its build (body, pose, faded paint, damage), comes from the obstacle's own id, so a seeded run always looks the same. Cars and vans stand at many angles: skewed, half-turned, nose-in. A turned car keeps its size, so its nose or tail may reach into the next lane in the drawing; the hit-box stays in its own lane. Paint comes from a set of faded colours (dull red, sun-bleached blue, primer, ochre taxi yellow and so on), tinted a little toward the palette's haze so it follows the drift. Nearly everything carries a light, fire or reflective strips, because things that are easy to see are good to dodge.

It is a cyberpunk city in decline: everything is rusting, tagged with graffiti, patched up or stripped, and many lights stutter or have died. Each carries accent lights in its prime's colour.

So that they stand out against the city, every obstacle also carries the palette's **hazard colour** (see [Palettes](LOOK.md#palettes)), as highlights seen from afar (Ed, 2026-12-09): thin glowing strips along its outer edges and a faint rim, at about half strength, that still read through the haze far off and fade out as it comes within 70 to 25 m, so that close up it shows only its own paint and lights. Vehicles carry a lighter hand of it (weaker strips), and concrete road barriers wear it as bold diagonal stripes. (Before 2026-12-09 the colour was stronger, stayed on close up, and added a band of hazard chevrons on the end facing you and a wash over the whole body far off: `look.hazardCalm` 0.)

They are drawn about 30% taller than their size in the rules and may stand a little (up to 5%) out of their lane; what hits what is decided by the rules' sizes, which do not change. Enemy riders sit in a faint pool of the hazard colour.

### Tanks

**Tanks** (Ed, 2026-12-08; drawing only, `src/render/tanks.ts`): which kind stands for a lane's prime is picked from the obstacle's id among its class's kinds, by weight, and tanks are now some of them.

One lane: an autonomous drone tank among the cars (6% of one-lane cars), a light scout tank among the vans (12%), a main battle tank or a wrecked one among the large (13% at 37 to 43, 16% at 47 to 61), a heavy siege tank among the war machines (20%).

Two lanes: a battle tank across both (one of the two-lane large pieces in six at 37 to 43, in eight at 47 to 61, beside the old abandoned tank), two scout tanks (a third of the vans' two-lane pieces), a twin-gun heavy tank (a third of the war machines'). Three lanes: a fortress tank and a tank graveyard (23% of the titans' three-lane pieces that are not arches, since the three-lane siege mech).

Each faces away or toward you, one-lane ones turned as cars are (full size across, reaching into the next lane in the drawing only), two- and three-lane ones also broadside; the turret and gun aimed their own way. Their hit-boxes are their classes', and every lane they block is drawn solid at ride height. `/garage.html?catalogue&page=tanks` shows them all (`&class=van` one class).

### Two-lane obstacles

**Two-lane obstacles.** Now and then two neighbouring blocked lanes of a row hold one piece across both: a cone line, a spill of barrels, a pile of two bike wrecks, a two-skip block, a toppled market stall, a line of road barriers, a two-car pile-up, a car on its roof across both lanes, a van on its side, a jackknifed lorry, a long vehicle on a diagonal (below), collapsed scaffolding, a fallen gantry, and the military hardware (a tank, an armoured personnel carrier, a six-wheeled armoured car, a missile launcher; the three last only as two-lane pieces), and more tanks (below).

Each lane of it carries **its own prime**, from the same size class, with a number over each, and each lane is judged exactly as a one-lane obstacle in that lane would be, except that nothing slips between the two halves: a bike between them (halfway through a lane change) meets both. If one half is met and the other is not, the one met goes (smashed or hitting you, as usual) and the other stands on alone as a one-lane thing of its class.

A pair forms when two neighbouring blocked lanes of a row hold things of the same class (neither an enemy rider), some of the time: on the log scale of primes the chance follows your number (Ed, 2026-12-07, question 478: two-lane pieces about as often as before the log scale, when the spires paired with each other all the time): 35% up to 26, 60% at 157, every time from 2,040 to 90,600, then easing to 70% at 4.5 million and 50% at ten billion (`twoLaneByNumber` in `tuning.ts`, eased between its points on a log scale of the number).

The points were 20, 100, 1,000 to 30,000, a million and a billion until 2026-12-10, when Ed had every number-keyed obstacle threshold re-spaced evenly on the log scale from 2 to where hyperspace begins, as the bike eras are: each old point n moved to 2 · (n ÷ 2)^1.115 (ten billion, question 568; it was 1.345 for a few hours, to a trillion), so the ladder that ended at hyperspace's old start ends at its new one. With the old points that brought them back to about their old rate with the number held (eight seeds × 10 min): 0.74 a minute at 100 (0.75 before the log scale), 3.6 at 100,000 (3.7), 3.8 at a million (3.9) and 3.4 just under a billion (3.7). From 1,000 to 10,000 even every same-class pair joined falls short, since same-class neighbours are rarer there and the pairing rule is kept: 1.6 a minute at 1,000 (2.1 before), 2.2 at 3,000 (3.1), 3.2 at 10,000 (3.7). Picking by place among the primes (`levelScale: 'index'`) it is 35% at any number, as before; a row still leaves at least one lane open, since a pair is two lanes that row had blocked anyway.

Never across a fork's split or where the road's lanes change within reach (a merge opening, a road narrowing), never in a jump ramp's clear stretch. `twoLane: false` in `tuning.ts` (or the debug panel's Rules folder) switches them off, and with `sizeClasses` and `mixedWalls` off too a seeded run is exactly as before obstacle variety.

### Long vehicles on a diagonal

**Long vehicles on a diagonal** (Ed, 2026-12-10, through the coordinator: "all long vehicles can come in 2 lane variants where they are across two lanes at different angles", "and on their sides", "and long vehicles can also be across three or more lanes if they are long / at different angles", and question 566: "why would you shrink a vehicle? if they want to fit on two lanes, they can sit on a diagonal"; a rules change).

A long vehicle (37 to 61) lies **at its full size on a diagonal** across two, three or four lanes, and **each lane's obstacle stands where the vehicle crosses that lane**: its distance along the road is its own, the lanes staggered by a few metres (4 to 8 m from one end to the other), so a lane is blocked where the vehicle actually is.

The diagonal is the one at which the vehicle reaches its lanes' outer edges: shallow across two lanes (13° to 18° off the road's line), steeper across three (27° to 39°) or four (45°); each lane's hit-box stands so that the vehicle's front edge over the lane is in the front half of the box, its end toward you where the vehicle is nearest, and neighbouring lanes' boxes overlap along the road, so nothing slips between them (`diagonalOf` in `src/sim/diagonal.ts`, shared by the rules and the drawing; `diagonalStagger` in `sim.ts`). Which way it slants (its left or right end nearer) is decided by hash.

**Two lanes:** half the pairs of the large classes (`tuning.diagonalPairs` 0.5, by hash) are one long vehicle on a diagonal; the rest stay level two-lane pieces (a tank, an armoured car, a jackknifed lorry...).

**Three or four lanes:** a thing of 37 to 61 becomes one long vehicle across its lane and its neighbours 30% of the time it can (`tuning.wideVehicles`), across four lanes 40% of those times for the heavy class (47 to 61, four primes; 37 to 43's vehicles are too short to reach across four), else three. As the three-lane titans: **each lane carries its own prime of the class** (`spanPrimes`), with a number over each, and is judged on its own, a lane met going and the others standing on; a neighbour lane the row had blocked (not with an enemy rider) joins it, an open one only if the row still leaves two lanes open on that road (`wideOpen`), so it stands only on a road of its lanes and two more.

Every diagonal piece: never within 60 m of a fork ahead nor beyond it, never where the road's lanes change within its reach, none of its lanes' boxes in a jump ramp's clear stretch, on a drawbridge, near hyperspace, back in the clear road after a respawn, or within reach of anything else in that lane; where it cannot be, a pair stays level and a wider one is not made. `diagonalPairs: 0` and `wideVehicles: 0` leave a seeded run exactly as before, and a replay code made before them (rules 6 and older) plays back with them off. How each is drawn: [LOOK](LOOK.md#long-vehicles-on-a-diagonal).

### Columns: cones, traffic jams and tank platoons

**Columns** (Ed, 2026-12-10: "A fun occasional setpiece would be a column of cones; it would be fun to plow through them", then "It would be nice to also occasionally have columns of cars/buses (traffic jams) as well. And columns of tanks too (tank platoon). They can be 2s; no 1s in this game", and question 592; `tuning.coneEvery`, `coneCount`, `coneHitRate`, `coneMinGap`, `coneTwinShare`, `columnJamShare`, `columnPlatoonShare`, `columnVehicles`, `columnBumper`; `planCones`, `placeConeColumn`, `columnPieces`, `fitConeRow`, `classPrimes` in `src/sim/sim.ts`). Now and then a long column runs down one lane, or (about a third of them, on a road of four lanes or more) two side by side, to plough through one after another, or steer round.

| Kind | Share | A lane of it |
| --- | --- | --- |
| Cone column | half | 32 cones, spaced so that at the speed the bikes have when it is planned they plough through eight a second (never closer than 2.8 m; a second lane's half a gap on): about four seconds of hits. Drawn in a zigzag across the lane; the rules keep each cone on the lane's centre, so a bike riding the lane ploughs every one. |
| Traffic jam | 30% | 14 vehicles nose to tail, 1.5 m apart: cars, a fifth vans, a fifth buses, each with its size class's hit-box (car, van, truck). |
| Tank platoon | 20% | 14 tanks the same way: main battle tanks (the truck class's box), a quarter light scout tanks (the van's). |

**The numbers** (Ed, 2026-12-10, question 592). Every cone carries **2**. A jam's and a platoon's pieces carry **their own class's primes**: a car 17 or 19, a van or scout tank 23, 29 or 31, a bus or battle tank 37, 41 or 43, each piece's chosen by the column's own dice (`hash3` of the seed, the column and lane, and the piece's place along it). So they are real walls: a bike bigger than a piece smashes it, one no bigger is hit as by anything of that number. Smashing changes nothing (only a hit changes the number), so a bike big enough ploughs a whole lane through as a long rhythm of smashes. Every number lights in the hazard colour over a lane whose bike it would harm, as anything's does.

**How often.** One every `coneEvery` seconds of play on average (the first 0.4 to 1 of that from the start, then 0.6 to 1.4 of it after each), counted only in play (the title card and the tutorial hold the clock). The game's is 3 minutes, an option on the options panel (*columns, every*: off, ½, 1, 2, 3, 5 or 10 minutes; `cones` in the copied options); the rules' own default is none, as Classic's. At any number, in the city only. If the road where one is due will not take it, it waits for the next row that will, so they come a little less often than the setting.

**Fairness.** A column counts as shutting its lanes. The rows alongside it (from its first piece to 0.6 s of riding past its last) keep out of its lanes, whole pieces and walking mechs' walks included, and if a row would then shut every other lane, the lane nearest the column is cleared, so another lane is always open. It never stands across or within a few seconds before a fork's split, nor within three seconds' riding after a merge or any change of the road, nor in or near a jump ramp's clear stretches (no ramp is stood on it after either), on an open drawbridge, near hyperspace (a strip planned while a column stands starts beyond it), on the clear road after a respawn, or with a smash wall on it (no wall is stood on it after). Enemy riders and running cars never steer into its lanes alongside it. Placed with their own dice (hashes of the seed), so nothing else in a seeded run moves until a column comes. Rules 15: codes made before play back without them.

### Markets

**Markets** (Ed, 2026-12-10, question 597: "I saw there's a market stall in obstacles; we should make it an actual market; appears on the bottom level only, quite rare, rectangular arrangements of stalls with 1 or 2 width columns, all 2s, no motion stall, appropriate sound, continuing into the side scenery, lit with little colourful lights"; then "'No motion stall' I mean, no freeze on hit as markets aren't solid and so you can plough through them", "no people", "any stage", "It should go right across the street, with multiple blocks, and left-right gaps as well (an irregular grid)", and "it's a size check, like a row - you can make it in irregular rows and blocks with empty lanes, little squares, etc, no need to have gaps"; `tuning.marketEvery`, `marketPitch`; `planMarket`, `placeMarket0`, `marketGrid`, `marketCap` in `src/sim/sim.ts`). Now and then the whole road becomes a market: an **irregular field of stall blocks** across the whole road.

| | |
| --- | --- |
| Layout | 14 to 22 rows of stalls 4 m apart (52 to 84 m). Blocks one to three lanes wide (mostly one or two) and one to four rows long are dropped at random places until about half the road is stall, never overlapping; half of them keep a cell clear of the others, so small squares and gaps open between them; a third of markets keep one lane empty the whole way. All by the market's own dice (`hash3` of the seed and the market). |
| Like a row | **Every row of stalls leaves at least one lane open**, as any row does. There is no route kept through for a 2 (Ed: "it's a size check, like a row"): a bike above 2 ploughs through, a 2 steers for the open lanes as it can. |
| Numbers | Every stall carries **2**: a bike above 2 ploughs through its lane's stalls; a 2 is hit by one, as by any 2. |
| Ploughing | A stall is not solid: smashing one has no hit-stop, no slow motion, no screen flash and only a light shake (LOOK.md, *Markets*). Nothing changes but the stall. |
| Where | Only on the road's bottom level (never on a flyover, nor near a river crossing, so never on a bridge), on a road of three lanes or more, in any stage, in the city. |
| How often | One due every `marketEvery` seconds of play on average (the first 0.5 to 1 of that from the start, then 0.6 to 1.4 after each); the game's is 3 minutes, an option on the options panel (*markets, due every*: off, 1, 2, 3, 5, 7, 10 or 15 minutes; `market` in the copied options); the rules' own default is none, as Classic's. A market due waits for a row on the bottom level whose road will take it, so in play one comes about every 7 to 9 minutes (21 in 160 minutes of eight seeded runs at 3 minutes). Counted only in play. |

**Fairness.** No row stands over the market: from 10 m before where riders and cars stop to 0.6 s of riding past its last row, rows are not placed. **Riders and running cars stop short of it** (`marketCap`): 20 m and 0.8 s of your riding before its first row, never riding in; one that could not stop short when it is planned, or placed too close to stop, is taken off the road (it is planned spawnAhead on). It never stands across or within a few seconds before a fork's split, nor within three seconds' riding after a merge or any change of the road, nor in or near a jump ramp's clear stretches (no ramp is stood on it after either), on an open drawbridge, near hyperspace (a strip planned while one stands starts beyond it), on the clear road after a respawn, with a smash wall on it (no wall is stood on it after), or near a column (and no column is planned near it). Rules 17: codes made before play back without markets.

## Mechs

### Mechs that stomp and lift their feet

**Mechs that stomp and lift their feet** (Ed, 2026-12-10, question 564: "two-lane mechs that stomp one of their feet into one of the lanes as you approach", option 1, a lane closing; then "the opposite; mechs with two feet on the ground and one of their feet lifts as you approach").

Heavy industry (67 to 97) and titans (149 to 199) only, a striding mech drawn across both lanes.

**Stomp:** a one-lane mech with an open lane beside it holds a foot raised high over that lane (above ride height: the lane is open, ridden straight through); a second column stands there with its own prime of the class (the next prime up, or down at the top of the class: 151 beside 149, 89 beside 97). When the bikes come within the **foot distance** the foot stomps down and that lane is an obstacle like any other: its prime, its hit-box, smashed by a bigger bike or hitting you; a bike already in it then meets it as any obstacle.

**Lift:** a two-lane mech piece lifts one of its feet at the foot distance, and that lane stops being an obstacle (no prime, no hit-box, nothing in it at ride height).

The foot distance is `footLead` (1.5 s) at the bikes' speed, but never more than `footReach` (0.7) of the distance things appear at (320 m), so the foot is always seen before it moves: 45 m at 30 m/s, 98 m at 65 m/s, 224 m at 150 m/s (1.5 s) and 224 m at 200 m/s (1.1 s), against a reaction and a lane change of about 0.6 s.

The lane glows in the hazard colour for about a second before (brighter before a stomp). Before its last move the foot is drawn lifting and stomping on a steady cycle (Ed, 2026-12-10; LOOK.md), drawing only: the rules' foot moves once, at the foot distance, so the lane is open or shut when you meet it exactly as before.

Fairness: a stomp is placed only if its road still leaves a lane open with the foot down (counting enemy riders); a lift only ever opens a lane.

(Since rules 20 whether a row leaning on a lift can be got through is [the one fairness check](#the-one-fairness-check)'s to say, which counts a lifted lane from 0.4 s after it lifts.) **A lift counts as an open lane** (Ed, 2026-12-10, rules 10: "lifting mechs may fill a road that just fits them (2 on 2, 4 on 4) if the lift is fair"; `liftOpens`): where a stomp would leave its road no open lane, or too narrow a run for the formation, the mech takes that lane all the same with its foot planted there, lifting at the foot distance; a row may lean on a lift for its way through only if every lane of its road is within two lanes of the opening (a reaction and two lane changes, under a second, inside the 1.1 to 1.5 s warning).

Never across a fork's split or within 60 m before one, where the road's lanes change within its reach, near hyperspace, on an open drawbridge, nor any of its length in a jump ramp's clear stretch or the clear road after a respawn.

Decided by hash (no random number drawn): `mechStomp` 0.6 of the mechs that can, `mechLift` 0.6 of the two-lane mech pieces (mechs are rare: about one stomp every one to three minutes where mechs are commonest). Both 0: a seeded run is exactly as before. Replay codes made before carry rules 2 and play back with neither. `?stomp=often` / `?lift=often` every one that can (`?stomp=0` none), `?stomp=near` / `?lift=near` a two-lane titan 300 m ahead across the lead bike's lane and the next, its foot in the next lane moving; the debug text's road line says "a mech stomps lane 3 in 40 m".

### Walking mechs

**Walking mechs** (Ed, 2026-12-10: "With the stomping machines I was thinking it would be more like a mech walking towards or away from you, and the stomping is their walking cycle", "We choose which lanes are open or closed in advance, then the mech walk is timed so the lane is open or closed when you get there. Some are just standing. They walk towards or away, but they walk pretty slowly so that shouldn't matter too much"; rules 12).

`mechWalk` (0.5, by hash, no random number drawn) of the two-lane mech pieces of heavy industry and the titans (the siege mechs, a foot moving or not) walk toward you or away (half each), `mechWalkSpeed` (2 m/s) along their lanes, both lanes' obstacles moving together in the rules (like a car's speed), until the bikes are within the foot distance, where they halt for good as the foot makes its last move; never more than `mechWalkReach` (20 m) in all. The rest stand as before.

Which lanes are open or shut when you meet it is decided in advance exactly as before (its lanes, its foot's stomp or lift at the foot distance, the fairness of the row), so walking changes only where along the road you meet it, by at most 20 m.

Placed only where every rule holds over the whole stretch it can walk: no other row's obstacle within its reach of that stretch (the rows keep their gaps; one walking away only where the next row, a row's gap on, stays clear of it at its furthest), none of it in the clear road after a respawn or a jump ramp's clear stretch, never on an open drawbridge, near hyperspace, across a fork's split or within 60 m before one, and the road the same width all along it (`walkUp` in `src/sim/sim.ts`; `test/sim.test.ts`, *walking mechs*, checks each of these every step of a ride).

Drawn (LOOK.md, *Walking mechs*): its foot's stomping cycle is its walk.

About 0.3 to 0.8 walkers a minute where the two-lane mechs come (seeds 3, 5, 11, two minutes each, at 163, 3,000,000 and 2 billion; none at 20,000 in those rides, where they are rarest). 0: none, and a seeded run is as before; replay codes made before carry rules 11 or older and play back with none. The options panel has the share and the pace (`?tune`, *mechs walking*; changing either in play spoils the replay). `?walk=often` every one that can, `?walk=0` none; `?stomp=near&walk=toward` (or `away`, or with `?lift=near`) makes the review mech 300 m ahead walk.

### Standing stompers and lifters much rarer

**Standing stompers and lifters much rarer** (Ed, 2026-12-10: "Make the previous stomping and lifting machines much less common", then "No, I mean just the previous machine with the spinning light on it"; rules 13).

A two-lane mech piece that would get a moving foot (a stomp or a lift, as above) and does not walk (*Walking mechs*, decided as before) keeps its moving foot, and its spinning beacons, only `mechStandFoot` (0.2, by hash) of the time; otherwise it is a plain mech with no moving foot: the two-lane piece it was, or for a stomp, the one-lane mech it was. Walking mechs are unchanged, and so are the giant mechs' feet. Every fairness rule is as before: a stomp or lift is only ever taken away, never added, and the foot that is kept is placed under the same rules.

Measured over 80 minutes each way (seeds 3 to 37, two minutes each at 163, 20,000, 3,000,000 and 2 billion): standing stompers 0.66 a minute before, 0.11 after; standing lifters 0.06 before, 0.03 after (58 standing in all before, 11 after: about a fifth); walkers 0.35 a minute before, 0.41 after (as before, give or take the rows that change). Codes made on rules 12 play back as they were (every one that did not walk standing with its foot). The options panel has the share (*mech feet standing*).

**Off the roster since rules 19** (Ed, 2026-12-10: "Original stomping machine with spinning light: remove this from the roster"). `mechStandFoot` is 0: a mech piece that does not walk never keeps a moving foot or its beacons, and stands as a plain mech (or a two-lane standing piece, *Lone mechs standing over two lanes*). Only walkers have a moving foot and spinning beacons, their walk and their foot's last move as before. The giants' feet are unchanged. Codes made on rules 13 to 18 play back with 0.2 (STOMPER_RULES in `src/replay.ts`); the options panel's *mech feet standing* row stays, at 0%. `?stomp=near` (or `?lift=near`) now places a walker (toward you; `&walk=away` away).

### Lone mechs standing over two lanes

**Lone mechs standing over two lanes** (Ed, 2026-12-10, question 595: of the coordinator's options after the two- and three-lane mechs went on tracks and almost none stood, "a share of the natural one-lane titans and industry become two-lane pieces"; `tuning.mechPairs`, `mechPairUp` in `src/sim/sim.ts`; rules 16).

A lone one-lane heavy-industry machine or titan (no pair, moving foot, walk, fighting pair, three-lane piece or wall), `mechPairs` of them (0.75, by hash: no random number drawn), takes the lane beside it too: a second column there, its own prime of the class (the next one up, or down at the top of the class), made as a stomping mech's foot lane is, but standing for good (`stands`: it never walks and nothing of it moves). Only where the stomps' rules hold: the lane is free in the row; the road keeps an open lane and an open run as wide as the formation where it had one (counting enemy riders and running cars); the road is steady along it; and the piece is clear of a fork's divide, a jump ramp's clear stretch, the clear road after a respawn, an open drawbridge and hyperspace. It runs after the fighting pairs and before a row just past a merge is checked for a reachable lane (*Merges*), so that rule still holds. Drawn as any standing two-lane piece of its class: about three in ten of the mechs among them on tracks (LOOK.md).

The share was chosen by measuring with the game's obstacle mix (Spread; 10 seeds, three minutes each, the number held), per minute:

| Share | at 211: one-lane titans and industry | standing two-lane | on tracks | at 200,003: one-lane | standing two-lane | on tracks |
| --- | --- | --- | --- | --- | --- | --- |
| 0 (before) | 4.93 | 0 | 0 | 10.97 | 0.13 | 0.07 |
| 0.5 | 4.03 | 0.9 | 0.17 | 9.1 | 2.0 | 0.5 |
| **0.75** | 3.73 | 1.2 | 0.23 | 8.2 | 2.9 | 0.5 |
| 1 | 3.1 | 1.83 | 0.3 | 7.03 | 4.07 | 0.67 |

At 0.75 a tracked two-lane mech comes about every two minutes at 200,003 and about every four at 211 (where many of the two-lane industry pieces are cranes, gantries and fortresses rather than mechs), a standing two-lane piece every 20 to 50 seconds, while about a quarter of the lone one-lane titans and industry (among them the line mechs) become two-lane pieces. Many lone mechs have no free lane beside them, so a higher share adds less. The coordinator aimed for a tracked one every one to two minutes: met at 200,003; at 211 only by converting most of them.
Since rules 22 (*Every mech two to five lanes*) lone war machines and colossi stand over two lanes too, and a standing two-lane piece is always drawn as a mech.
On the `?tune` panel ("mechs standing over two lanes"); 0: none, and a seeded run is as before; replay codes made before rules 16 play back with it off.

### Fighting pairs placed on purpose

**Fighting pairs placed on purpose** (Ed, 2026-12-10: "we can just place scenes or one, two, rarely three mechs fighting"; `tuning.duelPairs`, `duelThree`; `duelUp` in `src/sim/sim.ts`).

A lone one-lane big machine (heavy industry, war machine, titan or colossus; not part of a two- or three-lane piece, a wall, a stomping mech or an extra from the big tiers) is, by hash (no random number drawn), `duelPairs` (0.35) of the time given an opponent of its own class two lanes away in its row, with its own prime of the class (the next prime up, or down at the class's top); `duelThree` (0.15) of those get a second on the other side. The lane between is left as it was. Each is an obstacle like any other (its prime, its hit-box).

Fairness: only where the row keeps at least one open lane and an open run as wide as the formation where it had one, whether the enemy riders' lanes are counted blocked or open; never across a fork's divide or within 60 m before it, where the road's lanes change within its reach, near hyperspace, on an open drawbridge, nor any of its length in a jump ramp's clear stretch or the clear road after a respawn.

The pair are drawn as live mechs fighting each other (LOOK.md, *Mechs and tanks fighting*); since rules 22, with no mech in one lane, as tanks (or, where its look is no tank, as the machine it is, standing). 0: a seeded run exactly as before; replay codes made before carry rules 8 and play back without them (rules 9 with). `?pairs=often` every one that can, `?pairs=0` none.

**Where a pair stands** (Ed, 2026-12-13: "I noticed there were lots of tanks two lanes apart. fighting pairs can be down the road from each other, and/or one is standing off the side of the road"; `tuning.duelDown`, `duelBeside`; rules 28). Of the pairs, by hash: `duelBeside` (0.35) have no opponent on the road: the machine is marked (`Obstacle.duelBeside`, the side of the road nearer it) and the drawing always gives it a gunner at the roadside there, firing across (LOOK.md, *Opponents beside the road*); `duelDown` (0.45) have the opponent down the road, one to three lanes across (either way, by hash, the nearer lanes tried next) and 30 to 70 m nearer the riders, between the rows, where nothing stands within reach of it in that lane, the road there is steady and has the lane, and it is clear of a fork's divide, a jump ramp's clear stretch, the clear road after a respawn, an open drawbridge, a market, a smash wall and hyperspace, kept only if the road can still be got through (the one fairness check); the rest (0.2) stand side by side two lanes apart in the row as before, now and then with a second (`duelThree`). Measured on the game's tuning (seeds 1 to 5, a minute and a half each at 163, 300,000 and 40 million), per minute: side by side 0.98 → 0.36, down the road 0 → 0.62, one at the roadside 0 → 1.11. `duelDown` 0 and `duelBeside` 0: a seeded run as on rules 27; codes made before rules 28 play back so (`DUEL_PLACE_RULES`).

Measured with `node scripts/duel-rate.cjs` on Spread (seeds 3, 5, 11, 3 km each): fights a minute 0.72 at 163, 1.87 at 20,000, 1.68 at 3,000,000, against 0.36, 1.4 and 1.26 with only the opponents beside the road, and none before either.

### Giant mechs, the fortress class

**Giant mechs, the fortress class** (Ed, 2026-12-10, question 567 and his mech rulings: "five-lane mechs with two-lane feet either side and the middle open; three-lane mechs with one-lane feet either side and the middle open; every foot stays, lifts or stomps", and four-lane ones on two two-lane feet; rules 10).

From 211, `mechGiants` (0.12, by hash) of the colossi become a walking platform across five, four or three lanes (a third each wanted, Ed: "three lane ones are fine, I just want a variety between the different kinds"; narrower where the wanted one does not fit), its own lane under a foot: **three lanes**, a one-lane foot either side and the middle lane open; **four**, two two-lane feet, every lane under a foot; **five**, two two-lane feet and the middle open.

Each lane under a foot is its own obstacle, a colossus with its own prime (the nearest primes of 211 and up to its own), judged on its own; a bike between two lanes of the same foot meets it, but nothing reaches into the open middle or a lane whose foot is up. Each foot stays, stomps or lifts (a third each, by hash), both lanes of a two-lane foot together, at the foot distance, as above.

A lane of the row the giant needs is taken (not an enemy rider's, nor a lane of another piece); anything in its open middle goes, and no enemy rider steers into the middle near it.

Fair as the feet are: at the moment the bikes meet it (stomped feet down, lifted ones up) its road keeps a lane open and a run as wide as the formation where it had one, a lift relied on only within two lanes of every lane. Never across a fork's split or within 60 m before one, where the lanes change within its reach, near hyperspace, on a drawbridge, nor any of it in a jump ramp's clear stretch or the clear road after a respawn.

About one and a half to three and a half a minute at a steady number from 10,000 to a billion (0.9 at 300), the three shapes about evenly (a few more three-lane ones where the road is narrower). `mechGiants` 0 and `liftOpens` false: a seeded run is exactly as before; codes made on rules 9 and older play back with both so. `?giant=often` every colossus that can (`?giant=0` none), `?giant=near` a giant 300 m ahead across the lead bike's lane and those beside it (`&giantlanes=3|4|5`, `&gait=0..8`).

**A giant always keeps one foot down** (Ed, 2026-12-14, question 642, after "I just passed the top of a big mech floating in the air, no legs", seed 55882: a three-lane giant whose dice gave both feet lifting had nothing on the road from its last move on; `tuning.giantOneFootDown`; rules 29). Where a giant's dice give both feet lifting, one foot lifts and the other stands, its lanes shut as any standing foot's. Which one is the giant's own dice (no random number drawn, so nothing else in the run moves for it but what follows from that foot standing), the other foot if that one would leave a lane more than two lanes from the opening, and no giant if neither would. Every other foot is as before; `passable` judges its road as any other. About one giant in nine had both feet lifting. `giantOneFootDown` false: both may lift, as on rules 28 and before; codes made before rules 29 play back so (`GIANT_FOOT_RULES`).

### Every mech two to five lanes

**Every mech spans two to five lanes, taller the more it spans** (Ed, 2026-12-12, question 607: "mechs where the more lanes they fill, the taller they are ... the smallest mechs should be two lanes"; question 608: "giant walkers, either legs or giant tracks. They can be arches; 3 lane mechs can fill the outer lanes, and 5 lane mechs can fill the two outer lanes"; `tuning.mechLanes`, `mechArches`; rules 22).

- **No mech in one lane.** A one-lane piece is never drawn as a mech (no scout, light mech, line mech, heavy mech, armoured brick, crouched gunner or egg walker): it is drawn as its class's other things, vehicles, machines and tanks; a titan in one lane, all of whose one-lane looks were mechs, as a heavy tank, a land fortress, a siege tank, a hover tank or a missile carrier. A fighting pair (*Fighting pairs placed on purpose*) is therefore two tanks fighting. Drawing only: what stands in the lane, its prime and its hit-box are as before.
- **Two lanes: both lanes blocked**, a foot in each (the siege mechs and hunchbacks, on legs or tracks; walking, stomping and lifting as before). A standing two-lane mech (*Lone mechs standing over two lanes*) is always drawn as a mech, and now comes among the **war machines and the colossi** too, not only heavy industry and the titans (the war machines' two-lane pieces gain the siege mech and hunchback).
- **Three lanes: an arch.** `mechArches` (0.27, by hash) of the three-lane titans that are not already arches (*Titan arches*) become three-lane mechs: a foot in each outer lane and the **middle lane open**, exactly as a titan arch is in the rules (`arch`, the middle no obstacle at all, nothing placed under it, no rider steering into it near it), marked `mech` for the drawing. 0.27 is the share of the three-lane titans drawn as mechs before (the three-lane siege mech and the stilt lander, 2 of 7.5 by weight), which blocked their middle lane; those two are no longer drawn. A third of three-lane titans are still titan arches, so about half of all three-lane titans now have an open middle.
- **Four lanes: all four blocked** (two two-lane feet), **five lanes: the two outer lanes each side, the middle open**: the giant mechs as they were (*Giant mechs, the fortress class*).
- **Height by lanes** (drawing): about 10 m over two lanes, 15 over three, 20 over four, 25 over five (`MECH_HEIGHT` in `src/render/obstacleCatalogue.ts`); a giant grows from that a fifth each decade of its number after 1,000, as before.

Everything placed goes through the one fairness check (*The one fairness check*): the three-lane mech opens a lane where the solid piece shut one, and the extra standing two-lane mechs are made only where `passable` says the road can still be got through.

**What changed in the mix**, measured with `node scripts/mech-share.cjs` (the number held at each score, every piece counted once, a pair, a three-lane piece or a giant as one; seeds 1, 2 and 3, three minutes each, the game's tuning; a cell is mechs / pieces, then the mechs by how many lanes they take, one to five):

| score | rules 21: mechs / pieces (lanes 1·2·3·4·5) | rules 22: mechs / pieces (lanes 1·2·3·4·5) |
| --- | --- | --- |
| 41 | 21 / 483 = 4.3% (19·1·1·0·0) | 2 / 483 = 0.4% (0·1·1·0·0) |
| 53 | 35 / 497 = 7.0% (27·8·0·0·0) | 12 / 497 = 2.4% (0·11·1·0·0) |
| 71 | 80 / 534 = 15.0% (51·28·1·0·0) | 37 / 534 = 6.9% (0·36·1·0·0) |
| 89 | 83 / 499 = 16.6% (73·10·0·0·0) | 33 / 502 = 6.6% (0·32·1·0·0) |
| 113 | 127 / 604 = 21.0% (113·14·0·0·0) | 48 / 588 = 8.2% (0·48·0·0·0) |
| 131 | 121 / 546 = 22.2% (101·20·0·0·0) | 65 / 538 = 12.1% (0·64·1·0·0) |
| 167 | 122 / 483 = 25.3% (89·32·1·0·0) | 57 / 483 = 11.8% (0·51·6·0·0) |
| 193 | 150 / 539 = 27.8% (109·41·0·0·0) | 79 / 539 = 14.7% (0·78·1·0·0) |
| 5000 | 112 / 475 = 23.6% (84·16·6·3·3) | 135 / 475 = 28.4% (0·124·5·3·3) |
| 50000 | 143 / 485 = 29.5% (110·10·12·6·5) | 154 / 485 = 31.8% (0·131·12·6·5) |
| 3000000 | 133 / 482 = 27.6% (110·14·7·2·0) | 137 / 482 = 28.4% (0·126·9·2·0) |
| all | 1127 / 5627 = 20.0% (886·194·28·11·8) | 759 / 5606 = 13.5% (0·702·38·11·8) |

Overall a fifth of the pieces were mechs and now about one in seven (20.0% to 13.5%); three in four of them had been in one lane. So mechs are rarer below 200, where most of them were in one lane (the scouts of 37 to 97 and the line mechs of 101 to 199 are gone with nothing in their place but the standing two-lane mechs that fit), and a little more common among the colossi, where the standing two-lane mechs are new. `mechLanes` false and `mechArches` 0: a seeded run exactly as on rules 21; codes made before rules 22 play back so (`MECH_LANES_RULES`).

### Bigger mechs lower, and more lifts

**Bigger mechs lower** (Ed, 2026-12-13, question 628: "Bring them lower", after he reported "I don't see larger mechs"; `tuning.mechGiantsLow`; rules 24). `mechGiantsLow` (0.15, by hash) of the lone titans (149 to 199) and war machines (101 to 139) become a giant mech as the colossi's are made (*Giant mechs, the fortress class*): across **four lanes** (two two-lane feet, every lane shut) or **three** (a foot either side, the middle open), half of each wanted, narrower where four does not fit. Every lane under a foot is its own obstacle of the piece's class (a titan's titans, a war machine's war machines), with the nearest primes of 101 to 199 to its own; each foot stays, stomps or lifts, a third each, by hash; everything else (where it may stand, what goes from its lanes, fairness through `passable`) as for the colossi's giants. Drawn as the giant of its lanes at its height by lanes: 15 m over three, 20 over four (`MECH_HEIGHT`).

**More lifts** (Ed, 2026-12-13, question 629: "More lifts only", after he reported "I don't see mechs raise their feet to open lanes"; `tuning.mechLiftShare`; rules 24). Of the walkers whose foot moves into the lane beside them (*Mechs that stomp and lift their feet*), `mechLiftShare` (0.5, by hash) plant the foot in that lane and lift it as you come (the lane solid until the foot moves, `footLead` ahead, and open when you meet it) instead of holding it over the lane and stomping, wherever the road can be got through so; otherwise a stomp, as before. Nothing changes in how a lift is drawn.

Measured with `node scripts/mech-census.cjs 90 1-50 13,30,71,113,167,400,900` (the number held, 50 seeds, 90 s each; mechs per minute by how many lanes they span, and feet moved per minute, as the rules fire them):

| number | 2-lane | 3-lane | 4-lane | 5-lane | lifts | stomps |
| --- | --- | --- | --- | --- | --- | --- |
| 13 | 0.13 | 0 | 0 | 0 | 0 → 0.04 | 0.13 → 0.09 |
| 30 | 0.03 | 0.03 | 0 | 0 | 0.01 → 0.03 | 0.01 → 0 |
| 71 | 3.04 | 0.01 | 0 | 0 | 0.07 → 0.56 | 1.05 → 0.56 |
| 113 | 5.13 → 4.72 | 0 → 0.37 | 0 → 0.25 | 0 | 0.03 → 0.84 | 0.72 → 0.60 |
| 167 | 6.07 → 5.68 | 0.23 → 0.87 | 0 → 0.32 | 0 | 0.07 → 1.43 | 1.60 → 1.23 |
| 400 | 9.20 → 8.95 | 0.35 → 0.52 | 0.20 → 0.39 | 0.11 | 0.40 → 0.92 | 0.93 → 0.81 |
| 900 | 10.17 → 10.08 | 0.48 → 0.64 | 0.12 → 0.19 | 0.13 | 0.80 → 1.25 | 0.73 → 0.64 |

(Before → after; one number where nothing changed.) So from the titans and war machines up, a three- or four-lane mech every minute or two (none below 149 before but the rare three-lane arch), and below 211 lifts about as often as stomps, about one a minute from 71 up. `mechGiantsLow` 0 and `mechLiftShare` 0: a seeded run exactly as on rules 23; codes made before rules 25 play back so (`LOWER_MECH_RULES`).

## The road

### Forks, merges and the road's width

The road starts with six lanes, and every kilometre or so it forks.

**The road's width** (Ed, 2026-12-10, question 574: "the average and max lane size"): after each merge the road has between `minLanes` and `maxLanes` lanes, drawn evenly (as far as the city's 9-lane corridor allows): Classic and Spread both 4 to 9, so 6.5 on average. The options panel sets the average (the range's middle, half a lane a press) and the most (4 to 9; the corridor is 9 wide), the fewest never under 3; a change applies from the next fork planned.

A hatched wedge grows along the dividing line as you approach.

**The larger number takes the branch** (Ed, 2026-12-11, question 604; rules 21, `forkLarger`): you take the branch whose bikes lined up for it leave the larger number: the product of their numbers, riders and powers and all (a 2 carrying three riders counts 8; a jumped bike, the number it carries). So an 11 alone outweighs a 3 and a 2 (6), and a 31 alone a 5, a 3 and a 2 (30), where the majority went the other way. On a tie, the branch your lead bike is on. Any of your bikes on the other side of the divide are lost, the lead bike too if its side leaves the smaller number: the score is divided by their primes (riders and all), they ride on up the branch not taken, out of sight as it bends away behind the towers (no wreck; heard as their engine note peeling away to that side, far off and dull, dropping in pitch and level like a Doppler fade over a second, with the street's echo after it, one sound for all lost at once: `Sfx.forkLoss`, Ed 2026-12-14, question 639, his pick *Distant*), and the new lead bike is the formation's lead bike among those left, in its own lane.

Which side counts is read from the lanes the bikes are steering for, the same reading the road drawn ahead, the camera and the branch taken all use, so what you see lined up ahead is the branch you get.

Before it, **majority rules** (Ed, 2026-12-08, question 523; rules 20 and older, which codes made then still play with): the branch with more of your riders lined up for it (each rider of a pack counted, so a 2 carrying three riders outweighed a 5 and a 3), the lead bike's on a tie. Before that, the lead bike's side, whatever the rest: `forkMajority: false` in `tuning.ts` brings that back, and a seeded run is then exactly as it was.

One branch of every fork is a ramp up or down a level (roads run on the ground or one or two levels above it); the other carries straight on. Your branch (at least two lanes) runs on for a few hundred metres, then another road on the same level slides in from the side and merges with it, giving a road of four to nine lanes again.

### A row just past a merge leaves a lane you can reach

(Since rules 20 [the one fairness check](#the-one-fairness-check) stands in for this rule, which still holds for older codes.)

**A row just past a merge leaves a lane you can reach** (Ed, 2026-12-10, "Unfair lane block": seed 14404, a lone 5 on a two-lane branch met a row 7 to 15 m past its merge whose one open lane was two of the merge's new lanes away; `tuning.mergeFair`, `mergeReact`; `keepReachableLane`, `reachableLanes` in `src/sim/sim.ts`).

Every row leaves at least one lane open; within reach of a place where the road gained lanes, that lane must be one you can be in by then: the lanes you rode in before, and as many beyond them either side as there was time to cross (0.4 s to see them, then a lane per `laneChangeTime`). If none is open, the one of them nearest an open lane is cleared, whole pieces with it. Rules 11: codes made before play back without it.

### Broken decks

Now and then a road coming down a level does not ramp down: its deck simply ends in a collapsed edge, a **broken deck**, true to the city in decline.

As you come up to it, warning beacons along both sides of the deck flash in a chase toward the edge, a warning sign on a gantry hangs over the lanes, and the street lights stop short of it. The edge is ragged lane by lane, with rebar sticking out and bent down, torn girders, a snapped lamp post and strings of dead festoon lights hanging over the gap, rubble on the road below.

Your bikes ride off it one lane after another (each lane's part of the deck reaches its own way out) and **drop** about 18 m to the road below in a heavy arc, nose dipping, and land hard on their suspension in a shower of sparks with a jolt of the camera, which holds back up at the edge as they fall away and then follows them down. Where the road on the deck's level carries on over the road below (the other branch's joining road), it starts beyond the landing in a broken stub: the far side of the collapsed span.

It is only drawn: the rules know nothing of it (they judge hits by lane and distance), so a drop is placed only where the rules' own obstacles leave the edge and the whole fall clear, nothing the bikes could meet in the air and no enemy rider that could get there first.

Rows of obstacles are 1.8 s apart, so the fall fits between two rows: 1.0 to 1.7 s (mostly about 1.5 s), quicker than a real 18 m fall.

About one road coming down a level in three ends in a broken deck (three in four are candidates, chosen from the fork itself so a seeded run always has the same ones, and a little under half of those leave room for a fair fall). It is decided while the edge is still 190 m or more ahead, in the haze; until then the road is drawn as the ramp it would otherwise be, and it eases into the broken deck over 0.6 s.

### Open drawbridges

One river crossing in six is an open drawbridge, which every bike leaps; no number changes. Since rules 27 (Ed, 2026-12-13) **each is sized to the bikes' speed when it is placed**, its leap a true parabola under real gravity: the air time is 1.6 s at 30 m/s rising to 3.0 s at 145 m/s (by the log of the speed), and the leaf angle and the gap between the tips follow from it. The drawing, and what happens when the speed has changed by the time you arrive, are in [LOOK](LOOK.md#open-drawbridges).

| Speed when placed | Air time | Leaf angle | Gap | Crossing, bank to bank |
| --- | --- | --- | --- | --- |
| 30 m/s | 1.6 s | 15.2° | 46 m | 300 m |
| 65 m/s | 2.3 s | 9.9° | 147 m | 392 m |
| 106 m/s | 2.7 s | 7.2° | 286 m | 531 m |
| 145 m/s | 3.0 s | 5.8° | 433 m | 679 m |

What the rules see of it: the crossing is longer (so the city is open for longer, and the stretch to the next fork has less road left), and **nothing is placed** from 40 m before the near hinge to 80 m past the far one: no obstacle, wall, machine or jump ramp, nor a ramp's run-up or landing. The road itself is continuous over the gap, so lanes and hits are as anywhere else. Before rules 27 every drawbridge was 56 m at 15° on a 300 m crossing, clear to 40 m past the far hinge.

## Enemy riders and traffic

### Enemy riders

Enemy riders can carry any prime. Each rides the bike that belongs to its prime, its bodywork a bright gloss in the palette's hazard colour (Ed, 2026-12-10, question 563; blacked out until then). They travel your way, more slowly; they speed up, drop back and change lane, indicating first.

(Since rules 20 [the one fairness check](#the-one-fairness-check) stands in for the rule below and its feet, which hold for older codes.) **A rider or a running car never shuts the last lane through** (Ed, 2026-12-10, "Another unfair placement": seed 51996, a 64 riding a pack of 2s just onto a two-lane branch; a 7 in lane 4 swerved out from behind a 67 truck into lane 3, the branch's only other lane, and rode up to 4 m short of the truck's row, so both lanes were shut at the same place and nothing within reach could break either; rules 14, `tuning.riderKeepsWay`): where things ahead shut every other lane of its road, it does not steer into the lane they leave open anywhere within half a second of your riding of them (plus the two things' lengths and your bike's: about 35 m at 49 m/s), nor ride up that close to them in that lane. **It judges a mech's foot as it will be when you meet it** (Ed, 2026-12-10, "Unfair": seed 4753, a lone 22 on lanes 2 to 5 met a row of a 31 van in lane 2 and a two-lane mech over lanes 4 and 5 stomping into lane 4; a 29 had swerved into lane 3 while the foot was still up, so lane 4 counted open, and when it came down the rider held back in lane 3, 13 m short of the row: every lane shut; rules 18, `tuning.wayFeet`): a stomp to come counts as shut and a lift to come as open, whether the foot has moved yet or not.

It brakes behind what it meant to go round, or holds back. A car's change is checked when it decides and again when its indicating ends, a rider's likewise. Codes made before rules 14 play as they were.

### Moving traffic

**Moving traffic** (Ed, 2026-12-10, question 569: "look into it - note that cars don't swing the way that bikes do"; `tuning.carTraffic`).

Half the things of the car class (17 and 19; chosen by a hash of the seed, row and lane, so no random number is drawn for it) are **running cars**: same prime, same hit-box (half length 1.75 m before the 1.25 scale), and the riders' machinery, more deliberately.

They come from the third row on, travel your way at 6 to 12 m/s, now and then speed up (12 to 16) or drop back (3 to 7), never faster than 4.5 m/s under you (16 m/s once you are down), and decide within 220 m of you (further at speed: time to indicate, cross and two seconds more, up to 320 m, so at 160 m/s and over they keep their lane).

A lane change is **indicated for 1.0 s** (a rider's 0.7) and **takes 0.7 s** (a rider's 0.4), one lane, on a path eased in and out that settles on the new lane's centre and never goes past it.

A car never steers into a lane with anything close by in it (its length, the other's, 4 m gap and the closing over the change), nor into a ramp's lane near the ramp, nor an arch's passage, nor across a fork's split (it looks 60 m ahead, a rider 45).

**The fairness margin**: a car never starts moving into a lane one of your bikes is in (or moving to) while it is alongside the formation or the clear road from your front wheels to its tail is under **1 s of riding at your speed** (28 m at 28 m/s, 65 m at 65 m/s, 100 m at 100 m/s); it is asked when the car decides and again when the indicating ends, and if it fails then (or the lane has been taken) the change is called off.

A car slows to stop 4 m short of anything still ahead in its lane and follows anything moving there at its speed; riders keep the same distance behind a running car (with traffic off nothing changes for them).

Where a car's lane ends (a fork taken, a lane leaving) it moves over or stops short of the end; it stops short of hyperspace (none drives into the strip: rows there are poles). At a wipeout running cars behind the bikes are taken away as riders are, and the respawn's clear road is cleared of them as of everything. Its clear stretch round a jump ramp is a rider's 10 m plus its length.

`?traffic=0` is the game before it (a seeded run exactly as before); a replay code from before it (rules 4 and older) plays with it off.

## The one fairness check

**Every placement and every rider's and car's decision asks one question** (Ed, 2026-12-10, question 598: yes to "a single check, can this row be passed from where the bikes could be, that every placement goes through"; rules 20, `tuning.passable`; `src/sim/passable.ts`, `passable` in `sim.ts`): can a bike still get through the road around here, from any lane it could be in a row's gap and a bit before, with everything as it will be when the bikes meet it?

- **How the bike rides in it**: settled in a lane, or sliding to the next at a lane per `laneChangeTime` at the bikes' speed (their number's if they are still easing up to it), a lane change once begun finished; so it can never hover between two things. Across the road it looks at quarter lanes, along it at a quarter of a lane change. A thing shuts the road where collide would meet it (its reach along, its hit width across, a piece's neighbouring lanes joined so nothing slips between), padded along the road by `passPad` (0.15 s of riding) either side and your bike's length. Each branch of a fork not yet taken must pass on its own.
- **Everything as it will be when met**: a stomp to come counts as down and a lift to come as up, but a lifted lane is only counted on from `mergeReact` (0.4 s) after it lifts, and not in the second before; a walking mech over the whole of its walk; a rider or car in both lanes while it changes; a lane that comes onto the road (a merge, a widening) only from 0.4 s after it appears; a lane that ends squeezes a bike in it over, as on the road.
- **Left out**: smash walls and mixed rows (they come when due, whatever your bikes can clear: Ed, 2026-12-08), markets (Ed, 2026-12-10, question 599: "Markets aren't in the fairness check"; and on PR #370: "Markets are like rows - they don't need paths through": every row of stalls leaves a lane open, as any row does, and that is all), and any stretch near hyperspace (its own rules).
- **Who asks it**: each row as it is placed (if the road around it cannot be got through, a lane of it is cleared, whole pieces with it: the one that opens a way, else the one nearest a lane the row leaves open, and again; nothing is cleared where the road is shut without the row); and before that each piece the row is built from, which is only made if the road can still be got through with it: a two-lane pair or a long vehicle on a diagonal, a three-lane titan, a long vehicle across three or four lanes, a giant mech, a stomping or lifting foot (a stomp where it keeps the formation's run and the road passes, else a lift where that does), a standing two-lane mech, a fighting pair, a big thing below 200, a walking mech's walk. A column's piece that would shut the road is left out. A rider or car only steers into a lane if the road can still be got through with it in both lanes over as far as it could ride before it could stop, and never rides on to where it would shut the road: it stops short of there (looked at every 0.2 s, or 0.6 s where its way is clear for three times as far). None of them is held back where the road is shut without it (it is not to blame).
- **What it stands in for**: the row past a merge keeping a reachable lane (`mergeFair`), a row beside a column leaving a lane open, a lift being relied on only if every lane is within two of it (`liftFair`), and riders and cars keeping the last lane through (`riderKeepsWay`, `wayFeet`). The rules that are not about getting through stay as they were: a row's open lanes as Ed set them (a three-lane titan or a long vehicle across lanes taking an open lane only where two stay open), the formation's open run, the rows keeping their gaps from a walker's walk, a car never moving into your lane within `trafficFairTime`, riders and cars stopping short of a market. Codes made before rules 20 play with each feature's own checks as they were.
- **A row keeps a long vehicle's open lanes** (rules 20, `wideKeepsOpen`; from the register: on rules 14 to 19, seed 5 held at 59 met a row where a four-lane heavy, a fighting pair placed after it and a car left one lane of eight open, where a long vehicle across lanes keeps two): a fighting pair, a standing two-lane mech or a giant mech placed after it never takes a lane where that would leave fewer than `wideOpen`. A stomp still may, under its own rule.

**What it changed, measured** (144 runs of 150 s on the Spread mix, held at 2, 22, 300, 30,000, 3 million and two billion, against the same runs with it off): rows, things, riders and hits within 2%; riders and cars change lane 1 to 5% less often; each kind of piece (two-lane pairs, walkers, fighting and standing pairs, three-lane titans, long vehicles) moves by up to about 12% either way, a different way in each half of the runs, so that is the runs differing from the first change on, not the check. It cleared 27 lanes of rows (of 11,520 rows) and refused 31 pieces, and left out no column piece. (Those runs counted markets in the check, which then took stalls out, 14% to 40% of them by the number; since Ed's ruling, question 599, markets are left out and keep every stall.) An independent check of the road ahead (`test/passOracle.ts`: a bike riding as collide judges, no margins) found the road shut 19 times in 180 runs before (17 of them markets, which are left out as Ed ruled, and 2 mechs and vehicles on a fork's branch), and never since, markets aside, in those runs, in free play, on Classic, and with giants, walkers, long vehicles, pairs, columns, markets and forks made common; nor in Ed's three reported runs (14404, 51996, 4753) once it is switched on. A step costs 1.1 to 1.4 times what it did.

## Hits and wipeouts

A hit divides your score by that bike's prime. The other bikes close ranks and ride on. Reaching 1 leaves no bikes: wipeout.

**A wipeout does not end the game** (Ed, 2026-12-06). The wreck goes down and slides in a blast that no longer whites out the screen, and the camera slows with it and swings round to watch from the side of the road, in slow motion behind letterbox bars.

Two seconds of game time after the crash (about 2.6 to 2.9 s on screen) a **new lone 2 rides in** from behind, its engine heard winding up as it comes, and **leaps over the wreck**, coming into the picture already in the air (its take-off is never seen: Ed, 2026-12-08), and lands in its lane in a shower of sparks; the wreck is left behind on the road.

The camera stays at the side through all of it and only eases back behind the bike, over 0.8 s, once it has landed; at `cinematic` 0 there is no side shot and no letterbox, and the plain camera's own swing towards the wreck holds until the landing. Enemy riders behind the bikes are gone at the wipeout, so nothing rides up past the wreck during the wait.

**The shake at a crash swings, and does not jump** (2026-12-26; `src/render/crashShake.ts`, `CRASH_SHAKE`; drawing only): as wide as it was, 1.6 m at first, 2.2 swings a second. When it jumped to a new place every frame, the blast's glare jumped with it and flashed much of the screen up to 17 times in a second, where three is the most that is safe for photosensitive players ([the flash check](DEVELOPING.md#what-jumps-ahead-in-hyperspace)). For the same reason wreckage within 6 m of the camera shrinks away, for one piece there fills the screen.

Your number is 2 again, so your speed comes back to 28 m/s, but **your score (the peak) is kept**: the whole session is one long run, and reloading the page is the only reset.

The new 2 is in the air, out of reach of everything, for the 0.9 s of the leap, and the road ahead is cleared from just behind it to 4 s of riding at 28 m/s past the landing.

The palette does not jump: it keeps drifting (see [Palettes](LOOK.md#palettes)). `respawnDelay`, `leapTime` and `respawnClear` in `tuning.ts` (and the debug panel) set the timing.

## Jump ramps

### The ramp and its run-up

Now and then a jump ramp stands in one lane, lit, with chevrons up its face and a "+1" above it.

For the 2.5 seconds before it (at least 100 m, at most 200 m, set by your speed when the ramp is placed, out of sight ahead), a run of chevrons painted in the ramp's colour leads along its lane, closer together and brighter as the ramp nears (the **ramp run-up**).

### Ramps look like a gift

**Ramps look like a gift, not a hazard** (Ed, 2026-12-07: "I saw playtesters confuse them for obstacles. Maybe the chevrons should light up in ripples"; drawing only, `src/render/runup.ts`, `src/render/ramps.ts`): **ripples** of light, one every 30 m, run along the run-up toward the ramp and straight on up the kicker's chevrons, like a runway's approach lights, each chevron flaring white-hot as a wave passes, over a soft carpet of the ramp's light down the lane and a row of small lamps along each side that light with the waves; the waves run ahead of the bikes at 26 m/s plus 0.4 of their speed (`rippleLead`), so they lead on at 30 m/s and at the ceiling's 240; the kicker's face glows in the ramp's colour instead of standing dark, its body glows softly, and above it floats just "+1" (Ed, 2026-12-08: "Ramps go back to just saying +1"; for a day it was a badge with an up arrow), the shimmering hologram it had before, in the ramp's colour.

Nothing on a ramp is in the hazard colour or striped. In hyperspace the run-up is drawn after the critical strip (it was hidden under it before). All in the shaders, no extra draw calls.

### Nothing stands on the run-up

**Nothing stands on the run-up** (Ed, 2026-12-07): the ramp's lane is kept clear of obstacles, two- and three-lane pieces and machines (their whole length) over the whole run-up and 8 m beyond its far end, enemy riders steer clear of it as they do of the rest of the ramp's clear stretch, no smash wall stands on it or within 40 m of its far end, and a run-up never reaches back past a merge onto a fork's branch.

The rules fix each run-up's length when they place the ramp (`Ramp.runup`, `src/sim/rampRunup.ts`) and the drawing paints exactly that, so the paint and the clear lane always match; a ramp is placed before any row on its run-up is planned, so nothing already on the road is ever taken away for it.

A swipe up after the ramp is placed leaves its run-up as long as it was (a little under 2.5 s at the new speed).

`rampRunupClear: 0` in `tuning.ts` keeps only the old 40 m before each ramp, the drawing fixing the length as before, and a seeded run is then exactly as before.

### The jump: +1 to the bike

Only the bikes in the ramp's lane jump; bikes in other lanes ride past it untouched. A jumping bike lands one number higher: a 5 lands as a 6, a 13 as a 14, a 2 as a 3.

The formation does not re-factorise on landing: the bike stays a 6 (its jacket number plain, like any other: Ed, 2026-12-07, took out the ring in the ramp's colour it had) until you next swipe up or down, when the new score is factorised into primes and the formation rebuilds as usual.

The score is always the product of the bikes: at 30 = 5·3·2, jumping the 5 gives 6·3·2 = 36, shown at once, and the peak follows.

A jumped bike behaves as its new number: a 6 smashes anything below 6 and is hit by anything of 6 or more, and a hit divides the score by 6.

Every rider of a pack jumps (three 2s land as three 3s), a second jump adds 1 again, and bikes in the air are out of reach of anything in the road.

### How a jump is drawn

**A pack goes over one rider after another** (Ed, 2026-12-07; drawing only, `packJump` in `src/render/jumpMotion.ts`): each rider climbs the face and leaves the lip as it reaches it, flies the same arc through space as the front and lands where that arc ends, so a long train rolls over the kicker like a wave, every rider in the air as long as the rules' air time; riders in other lanes stay down. In the rules the whole bike leaves and lands at once; the last rider of a pack is never half a second behind, so it lands within the stretch kept clear past the landing.

**A machine that changes in the air changes in the air** (Ed's report, 2026-12-08: "some seem to go up while others stay down"): a jump whose +1 takes the number into a new era (2²⁰ to 3²⁰ passes a million and a hundred million) changes every rider's machine, rider by rider 0.07 s apart, and the old machine flies apart along its rider's own arc; before, it was left on the road, so the back of a long train stayed down, whole, through the jump while its new machines, not yet built, flew.

**The jump is drawn big** (Ed, 2026-12-06; `src/render/jumpMotion.ts`, drawing only): about 4 m above the lane at the top, the top of the arc flattened so the bike hangs there, then down hard, the suspension squashing and rebounding, sparks off the tyres, a thump and a jolt of the camera, landing exactly where and when the rules land it.

A jumping bike is in the air for **1.5 s** (Ed, 2026-12-06: "air time can be longer - prioritise the jump being cool"; it was 0.8 s), out of reach of everything in the road all that time, so it flies 42 m at 28 m/s and nearly 100 m at 65 m/s; `rampAirTime` in `tuning.ts`.

### The lane kept clear for the flight

**The ramp's lane is kept clear for the whole flight** (Ed, 2026-12-07): nothing is placed in it from 40 m before the ramp to where a jumper lands plus half a second of riding, at the faster of the speed then and the speed the number would give doubled (a jump raises the number in the air), and never less than 40 m past the ramp, so a jumper never comes down just in front of something (`rampLandingClear` in `tuning.ts`; 0 is the old fixed 40 m).

Smash walls are not moved for it: above about 80 m/s a jumper is still in the air 120 m past the ramp, where a wall may stand, and **sails over the wall untouched**, a reward (Ed, 2026-12-07); the bikes on the road still meet it.

### Tricks, and the camera over a jump

**A rider alone over a ramp** (one bike, one rider; not a pack) **does a trick**, chosen from the ramp: a backflip, a barrel roll, a flat 360 spin, a superman (up off the seat, swung up and back about the grips, legs out behind), a no-hander (both arms up and out) or a heel clicker (legs up over the front, heels together), with a rush of air as they go over.

Every trick starts after the lip and is finished, wheels down and level, at 82% of the air time, so the jacket number reads at the start and the end and the landing is clean and on time; with 1.5 s in the air the turning tricks go round twice (a double backflip, a double barrel roll, a 720), with too little air for a whole turn a smaller trick is done instead, and on the machines whose legs are inside the shell a no-hander replaces the superman and the heel clicker.

The camera rises only the old 0.55 m with the lead bike's jump (risen with the bikes, it would put them at its own eye height, on the horizon, where they read as far down the road rather than high up) and tilts up to follow them instead, by half as much for another bike's jump, so a high jumper climbs above the horizon and stays in frame.

In the debug panel's Look folder, *jump height* (`look.jumpHeight`; 0 is exactly the old, lower arc) and *jump tricks* (`look.jumpTricks`; 0 off).

### How often ramps come

**Ramps come at their usual rate whatever the bikes carry** (Ed, 2026-12-07, question 481): a jumped bike carrying a number that is not prime (a 6 from a 5) no longer holds new ramps back, as it did from 2026-12-06 ("ramps need primes", against riding on and jumping without ever swiping), so a rider may keep jumping.

## Smash walls

Now and then a row is a **smash wall**: one barricade across the whole road, every lane holding the same small prime, standing in front of a battered panel striped in the hazard colour with a lamp post at each end.

It can't be dodged, so it is a puzzle: see it coming and swipe to a number whose every prime is bigger than the wall's. A wall of 2s needs an odd score (9, 15, 25…), a wall of 3s a score with no 2 and no 3 (25, 35…), a wall of 5s one with no 2, 3 or 5 (7, 11, 49…).

Any bike whose number is the wall's prime or smaller is hit as usual: it loses a rider and the score is divided by its number.

The holograms, the panels and the lamps burn bright and flash while the wall would hurt any of your bikes, and go dim and steady once your number clears it.

Clear one with no hit and the rest of it comes down in a burst of wreckage, with a camera punch-in and a longer hit-stop; there is no other reward for now.

### When walls come

The first wall comes after 15 to 25 rows (27 to 45 s), then one every 20 to 30 rows (about 36 to 54 s). The first two are 2s, the next two 2s or 3s, and from the fifth 2s, 3s or 5s.

### A wall comes when it falls due

**A wall comes when it falls due, whatever your bikes can clear** (Ed, 2026-12-08, a rules change he asked for: "The fairness rule only places walls that some move within three swipes can clear — let's remove this rule").

It appears about 320 m ahead (11 s at 28 m/s, 4.9 s at 65 m/s, under 2 s above about 160 m/s), of the prime its schedule draws, and it may take more than three swipes to answer (a lone 2 needs five to reach 7 against 5s) or more time than there is (at very high numbers, where a swipe or two is all there is time for).

A wall that can't be answered costs a rider from each bike it hits, as any hit does; it can't wipe you out unless every bike is a lone rider no bigger than its prime, which only happens on numbers up to 30, ridden slowly enough to swipe clear of any wall even just past the clear road after a respawn (`test/walls.test.ts`), and at a gate wall a pack, or a bike bigger than the wall's prime steered into the gate, always comes through.

`wallFairness: true` in `tuning.ts` brings the old rule back (a wall only when your bikes already clear it, or a number at most three swipes away does, in time; a smaller prime tried if not), and a seeded run is then exactly as before.

Measured with the seeded bots, mixed rows on and ramps whatever the bikes carry (`node scripts/level-bots.cjs 12 1,2,3,4,5,6,7,8 fairness`, and `cases` for the wipeouts; 2026-12-08): from 2, nothing changes for the prime-seeker and the jumper, and the beginner meets about one wall in fifty it could not have met before (a wall of 5s on a lone 2 or 3, 10 to 11 s off, answerable by swiping to 7; it overlooks half the walls, and 3 of its 27 wall wipeouts in 192 minutes, from 2 and from 10,000, were such walls, against 26 with the rule).

Started high (2¹⁴ to 2³⁰, hyperspace off) the jumper, which with the rule met few walls past 10¹⁰ (a power of two breaks none), now meets about 1.1 a minute, a quarter to a third of them ones the rule would have held back: hits rise from 0.7–0.8 to 1.2–1.6 a minute, and its median peak in 12 minutes falls from 4.5·10¹⁵ to 2.3·10¹³ from 2¹⁴ and to 2.1·10¹⁴ from 2³⁰ (from 2²⁰ it stays 1.1·10¹²), with wipeouts still rare (0.01 a minute, none from a held-back wall). Times to 10⁴, 10⁶ and 10⁹ are unchanged.

### Where walls stand, and how they are drawn

It stays put if your number changes after it appears: solve it again.

Walls keep 200 m clear of a fork, 150 m past a merge and 120 m from a jump ramp (a ramp likewise keeps 120 m from a wall already on the road, moving on past it), and never come during the title screen or the tutorial.

Walls draw their own random numbers, so `smashWalls: false` in `tuning.ts` (or the debug panel) leaves a seeded run exactly as it was before them.

Each wall is drawn as one of six barricades, picked from its id: a police roadblock (a striped boom arm across two lanes from a post with its lamp, its tip on a sawhorse with cones), concrete barriers with razor wire (striped in the hazard colour), chained oil drums, a burning tyre line, a scrap barricade of doors and panels under festoon lights, or a line of riot shields with floodlamps.

### Mixed walls

**Mixed walls** (Ed, 2026-12-06): about one smash wall in four is big pieces either side of a **gate** of one or two lanes (two on a road of five or more lanes).

Only the gate carries the wall's small prime, drawn as that design's small barrier; the big lanes are police cruisers nose to nose, tall concrete T-walls, stacked shipping containers, a burning tyre wall five high, a car body welded into the scrap, or an armoured riot van, and carry ordinary primes (the ones that row would have had), always bigger than the wall's, their numbers drawn smaller so the gate's stand out. Line up on the gate with a number that breaks it and you ride through; the rest comes down as for any cleared wall. A big lane can sometimes be smashed by a big enough number too.

A wall is mixed whenever one is owed and the row drew primes bigger than the wall's for its big lanes, otherwise it is an ordinary one and the next is owed as mixed (at most two owed); with the wall fairness rule gone (Ed, 2026-12-08) the gate no longer has to fit a formation within three swipes, though the row's primes still hold the share to about one in five to one in eight. With `wallFairness: true` it must (a number within three swipes breaks the wall's prime with a formation narrow enough for the gate, in time). `mixedWalls: false` in `tuning.ts` switches them off.

### Mixed rows

**Mixed rows** (Ed, 2026-12-08, question 483: the things on the road had come to feel like "2, 3 and big", and walls of one prime let a rider on a power of two coast through by jumping and swiping): about half the smash walls that would have been one prime, from the third wall on, are **mixed rows** instead: one barricade across every lane, each lane carrying its own small prime, 2, 3 or 5, and all three in every row.

Each bike must be bigger than the prime in its own lane, so the puzzle is where to ride as well as what number to be: a pack of 3s finds a lane of 2s, a 5 or anything bigger breaks any lane, and a pure power of two breaks nothing and must reshape first (32 to 31).

The number over each lane says which is which, and each lane's section of the barricade burns and flashes while its own prime would hurt one of your bikes and goes dim once it would not, so the lanes you can take stand out; a police roadblock's mixed row is a sawhorse per lane rather than booms across two.

Clear one with no hit (every bike breaking the lane it meets) and the rest comes down as for any wall (`wallCleared`); each piece smashed pauses the game by its own size, as for walls.

Like any wall it comes when due, whatever your bikes can clear (since Ed removed the wall fairness rule, 2026-12-08; it is the first of its hashed layouts).

With `wallFairness: true` it is placed only where a formation within three swipes of your number, led from lanes it can reach, breaks every lane it meets, with time to see it (2 s), swipe and change lanes at the speed the number gives (the swipes and the lane changes counted one after the other, though you can steer while swiping; a few layouts are tried, and if none is fair the wall stays one prime and the mixed row is owed, at most two).

There are as many walls as before and they stand where they would have, so never on a fork's split, in hyperspace, on a ramp's run-up or clear stretch or on a drawbridge; gate walls keep their share.

`mixedRows: false` in `tuning.ts` switches them off and a seeded run is exactly as before; `mixedRowShare` (0.5) and `mixedRowFrom` (2, the third wall) set how many. Always 2, 3 and 5, at any number (Ed, 2026-12-08, question 484: no 7s).

Measured with the seeded bots (`node scripts/level-bots.cjs 12 1,2,3,4,5,6,7,8 rows`; 2026-12-08): walls a minute from 2 went from 0.78 one-prime and 0.2 gate walls to about 0.5 one-prime, 0.2 gate and 0.27 mixed rows; hits, smashes and wipeouts for the beginner and the prime-seeker barely moved.

**The power-of-two jumper is not slowed by them: it is helped.** From 2 over 16 seeds of 15 minutes it reached 10⁹ in 9 runs with mixed rows against 5 without, with fewer wipeouts, since a mixed row always has a lane of 2s for its pack of 3s (and of 2s or 3s for a jumped 4) where a wall of 3s or 5s would have hit it.

Started high (2¹⁴ to 2³⁰, hyperspace off) it is the same either way and meets few walls: it is soon past 10¹⁰ (about 160 m/s), where only a wall your formation already breaks is placed, and a power of two breaks none.

## Above the city

### The zeta range

Above the city stands the **zeta range**: the real landscape of the Riemann zeta function, height −log |ζ(σ + it)|, as a mountain range in the sky.

Every zero of zeta on the critical line σ = ½ (t = 14.13, 21.02, 25.01, 30.42 …) shoots up as a spire, and the spires stand in one file that recedes diagonally into the distance, nearest and tallest at the front left, smaller towards the horizon on the right.

Beyond σ = 1 the land settles into a plateau behind them; below σ = 0 it falls into a valley in front. It is shaded like terrain, lit from the upper left, in the palette's own colours (its haze for the valley floor, then its prime scale up to near-white tops, so in Ink and vermilion it is close to magma), and follows the palette drift.

Its base melts into the haze on the horizon and its ends and sides fade out, so it never shows an edge; it stands behind every tower, is not reflected in the wet road, and is never bright enough to bloom or throw a flare. It turns with the road's bend as one piece, as the far end of the road does, so it keeps its place on the horizon.

As you ride, t goes up: the file of spires marches past to the left and new spires keep coming up the range from the horizon, one for every 650 m ridden on average (every 10 s at 65 m/s, on 1,000; 23 s at 28 m/s, on 2), however far you go; the spires crowd closer together as t grows, as the real zeros do. Each run starts at t = 9, just before the first zero. It is only drawn: the rules know nothing of it.

Its heights are worked out as you go (Euler–Maclaurin summation with ten Bernoulli corrections, the terms growing with t, at least 45 and t/3 + 15 far up the line, so it stays accurate to about 10⁻⁸ however far you ride, checked against high-precision values up to t = 5,000), a few rows a frame within a fixed amount of work (a row far up the strip costs more), into a small texture that a single mesh reads, so the whole range is one draw call.

### The sky

Behind the zeta range is **the sky** (Ed, 2026-12-06), and each palette has its own, blending into the next as the palette drifts, so a run is a night passing. Each palette's sky:

| Palette | Sky |
| --- | --- |
| Dusk to dawn | a **vaporwave sunset**: a big sun low on the horizon behind the range, gold at the top fading to magenta, its lower half cut into horizontal bands, the spires standing dark against it with glowing rims, the tower tops catching its light, the riders lit on the shoulders as they ride towards it, and its streak running down the middle of the wet road towards you |
| Ink and vermilion | the sun just gone: a red band along the horizon and the first stars high up |
| Moonlight and ice | **night**: sharp stars (a few twinkling), a soft diagonal band of the Milky Way, a full moon, and a **galaxy made of zeta**: the partial sums Σₙ₌₁ᴺ n^−(½ + it) at t = 1,000, N up to 1,500, which curl in the complex plane into whorls joined by arms, drawn as soft light and dust and turning slowly (worked out once, when the sky first shows) |
| Paper lantern | a warm haze and a big low amber moon |
| Poppy and verdigris | an orange aurora, like petals of light, in a deep teal sky |
| Violet and aurora | a bright aurora, mint low down and violet above, among sharp stars |
| Still water and rose | dusk: rose cloud over the range, with no lightning in it |
| Signal and slate | smog: a pale grey-green light behind fog, with no stars |
| Cabernet and butter | a butter-yellow sun low in a wine-red sky |
| Vine and aubergine | a small bright sun in a green haze |
| Pastel and black | black, with a faint pink glow and a few stars |
| Midnight and neon | a thin pink crescent moon over navy |
| Mesa and magenta | dusk: a wide magenta glow |
| Mulberry and ice | a big ice-white moon, stars and a faint Milky Way |
| Coral and stormcloud | heavy pink cloud, with no lightning in it |
| Acid on graphite | a green aurora folding over the range |
| Sodium and jade | a thin crescent moon, the stars and a fainter Milky Way and galaxy |
| Steel to ember | a **storm**: low cloud over the range and, every 6 to 16 s, a forked bolt behind it whose flash lights the clouds and the haze over the city and leaves the spires dark against it, with thunder rolling in a second or two later |

The flashes are gentle (nothing whites out the screen), and the whole sky is kept below the glow of the floating numbers and the hazard colour: the sun sits low, behind the range, dimmed by the haze, and never bright enough to bloom, and no sky uses its palette's hazard colour. The sky, sun, moon, stars, Milky Way, galaxy, aurora, cloud and lightning are one draw call (`src/render/sky.ts`; the pure parts, the skies, the sums and the lightning, in `src/render/skyLook.ts`).

## Hyperspace

**Hyperspace is the strip of splits and arches** (Ed, 2026-12-13, through the coordinator: "Works well on my phone, please put arches live with the performance improvements"; rules 23; in full in [HYPERSPACE.md](HYPERSPACE.md#splits-and-arches)). Past ten billion the city goes out and the road is one flat floor, ridden at hyperspace's own speed (120 m/s at the entry, rising with the number). After a calm entry the road **splits** in a Y and, 450 to 650 m on, a road **merges** in from either side, always making it 7 to 9 lanes. Over the **wider half** of each split stands an **arch**, 4 to 7 lanes: a formation that **fills it exactly**, as many bikes as lanes, each in one, gets **+1 on every bike**; any other rides through for nothing. Arches come 660 to 1,800 m apart, and **an arch is never the width you last scored** until you score a different one, so you have to change number to keep scoring. A wave of crystal trees (trees past the transition at ten trillion too) snakes across the road, leaving a clear stretch round each arch. The city's obstacles, ramps and walls are gone from 320 m before the strip, and the exit is calm: 4 s with nothing on the road while its outer lanes close.

**Rules 31 is a draft**, ridden only with `?levels=1` (Ed, 2026-12-23): hyperspace on three levels. The game is on rules 30, and every code made in it says so. A code made with `?levels=1` is of rules 31 and plays back on the levels whether or not the address has the switch; but as the draft changes, **a code of rules 31 made before a change may stop playing back as it was ridden**, until the levels become the game. Codes of rules 30 and before are not touched.

**Its road on the levels** (rules 31; Ed, 2026-12-23): it splits about every 15 seconds at every speed (11 to 19), as the city's does at a million; at half of the splits one half climbs or dives a level; a ravine to leap comes about once in two to three minutes; and what stands in the way always leaves room for three bikes: with four or more it may cost one, never more ([HYPERSPACE](HYPERSPACE.md#three-levels)).

**Leaving it on the levels** (rules 31, still a draft): no row of the city stands, and none is placed, until 260 m past hyperspace's end, where the city is wholly back (`CITY_BACK`, `rowsFrom` in `src/sim/hyperspace.ts`). Before, the first row could stand a few metres past the end, seen for about a second. A split on the levels comes far enough past a crest to be seen for at least 1.9 s, as every obstacle and arch is (`CREST_SIGHT`; it could come to 1.83 s). Rules 30 and older are as they were.

A slide across lanes there takes at most 0.3 s. Before rules 23 hyperspace was other things ([Hyperspace's old ideas](HYPERSPACE-IDEAS.md)), which this build no longer has: a code made then plays its city, and stops where its run reached hyperspace, saying so.

## Controls

The controls are in the [README](../README.md#controls).

## Huge numbers

**Huge numbers** (Ed, 2026-12-06: the game must never stall, and a perfect bot reaches millions and beyond). The highest number the game holds is **9,007,199,254,740,991** (2⁵³ − 1, the largest whole number a browser counts exactly; it is 6361 × 69431 × 20394401).

At the top a swipe up is refused, like a swipe down on 2, and a bike whose jump would take the score past it rides over the ramp without jumping; everything else goes on as usual.

Nothing in the rules or the drawing grows slower with the number: on the log scale an obstacle's prime is the largest prime below a value, found exactly at any size with a fast exact primality test (Miller–Rabin; the gaps between primes are short, a few dozen near the ceiling); picked by place among the primes (`levelScale: 'index'`), up to a million exactly, above it from an approximation of how many primes there are below a number (Riemann's, from the logarithmic integral), and "one of the next few primes above your score" is still exactly that.

Factorising stays under a few milliseconds at any size (trial division, then Pollard's rho for the two large primes that can be left).

The numbers on jackets and holograms narrow to fit when they are too long, and the textures, colours and spare bikes kept for each prime are capped, so a long run at huge numbers, where nearly every obstacle carries a prime never seen before, does not slowly fill memory.

## The ending

**The ending** (Ed, 2026-12-08, question 521; `src/sim/sim.ts`, the `proved` event, and `src/ending.ts`). The one long run ends when the number hits the ceiling, **9,007,199,254,740,991** (2⁵³ − 1 = 6361 × 69431 × 20394401): when it reaches it, or the first time a rise is refused at it (a swipe up at 2⁵³ − 1, or a bike riding over a ramp or ring because its +1 would pass it; Ed, 2026-12-08, on PR #196: "end the game the first time a rise is refused at the ceiling").

The rules send `proved` once, and from that step on the run is over (`SimState.proved`): no input is taken, and nothing more happens to the bikes (no hit, no smash, no jump, no squeeze; a bike in the air still lands), which ride on at their speed while the ending plays.

**The proof wins within its step** (Ed, PR #196: "as soon as the ceiling is hit or surpassed the game ends, even if you hit a pole immediately afterwards"): a pole, rider or anything else met in the same step as the swipe or ring that proves it is no hit. Starting a run at the ceiling (`?score=`) is not reaching it. A wipeout still never ends the run.

### How it can be reached

Exactly, only two ways: a swipe up from 2⁵³ − 2, which has eight primes (2 · 3 · 5 · 53 · 157 · 1613 · 2731 · 8191), so only on a road of eight lanes or more; or a jump ramp or ring landing exactly on it (a bike p with score × (p + 1) / p = 2⁵³ − 1, so p + 1 must divide 2⁵³ − 1 times the other bikes' product; for instance bikes 6361, 69431 and a jumped 20394400 ringing to 20394401).

Near the ceiling a ramp or ring a bike would take past it is ridden over, so a run climbing by rings stalls somewhere below it; closing the gap then takes swipes (+1 each, every 0.5 s) or rings on big bikes (+score ÷ p each).

In a quick model (scripts not kept: greedy rings on whichever bike gives the biggest allowed rise, any bike able to take any ring, up to 100,000 rings), starting from 10¹⁵ to 4 × 10¹⁵ the climb stalls a median of about 2.5 × 10¹² below the ceiling (a tenth of the runs within 3 × 10⁷), and even allowing 100 well-placed swipes it reached the ceiling exactly in only about one run in six, and then only after tens of thousands of rings. So reaching it exactly is all but impossible in play.

### Hence the refused rise

`provedOn: 'pushed'` in `tuning.ts` is the default: a run that climbs to the top always pushes against the ceiling, so it always ends. `provedOn: 'exact'` (`?ending=exact`) keeps only reaching it exactly, for comparison.

### What happens

Drawing, sound and HUD only (`src/ending.ts` for the timings). The ribbon, poles, rings, riders and HUD fade out over 1.6 s, leaving the void, the vortex and the zeros' gates of light, which stay and, as the ribbon goes, are revealed as full circles, their parts below the surface drawn too (Ed, 2026-12-08: "one thing that shouldn't disappear when you win are the circle arcs ... they should be revealed as full circles") (in the city, where there is no vortex, the scene fades to the night); the dots themselves make the white (Ed, 2026-12-08: "make the screen white by making the dots themselves brighter and brighter until the screen is white"): the vortex fills in where it is kept thin for the strip (its floor, its middle, the lower half), and its streaks brighten (five times their glow), whiten and widen (eight times) ever faster until by 6.4 s their light overlaps and fills the screen; a plain white wash comes up only over the last 0.35 s, so the hand-over is pure white on any device (in the city, with no vortex, the wash rises from 2.2 s instead); the music fades as a riser (a chord climbing an octave over swelling air) builds, cut off at full white.

Held white a moment; then the loading screen takes over at 6.8 s: the white shrinks to a single dot at the centre over 1.8 s, the dot starts tracing ζ(½ + it), and it is the loading screen, saying RIEMANN HYPOTHESIS: PROVED! where it says LOADING (the same face and spacing, the same pulse at each zero), for at least 7.5 s, and over it, 3 s into the tracing, a man's voice says Ed's line through the whisper's phone line; the city waits for its last word (Ed, 2026-12-09; [SCREENS](SCREENS.md), *After the ending*); behind it the game starts again as at a first load (the run from 2, the peak, the palette from its first, the title card; the whisper carries on where it was), and the usual hand-over follows: the city fades in behind the curve, the curve fades, the title card.

The high score reads **QED** in its dots from the moment of the proof, over the white; it is hidden from the hand-over until the street fades back in behind the loading screen (Ed, 2026-12-08), then shows QED on the title card, until Play or Tutorial starts the new run, which counts its own peak as usual.

The browser remembers it has proved it (`localStorage` `nightfactor.proved`: `{count, first, last}`, the dates in ISO 8601); nothing reads it yet.

## Replay codes and the rules they were made on

A replay code (the pause screen's, played back with `?replay=`; [SCREENS](SCREENS.md)) records the rules it was made on, a number raised each time the rules changed what a seeded run does in a way no flag covers (`RULES` in `src/replay.ts`, 30 on this build; it reads codes of rules 1 to 30 and refuses a newer one). A code made on older rules plays back with them, `olderRules` turning off what came after it, and the pause screen says so (`olderRulesText`). A code from rules 2 on starts with an escape (7) in the version's place, so an older build refuses it rather than playing it wrongly.

| Rules | What changed (all Ed, 2026-12-10) | A code made before it plays with |
| --- | --- | --- |
| 1 | hyperspace began at a billion (and ended below 500 million): every code made before 2026-12-10, which carries no number for it | |
| 2 | hyperspace at a trillion, and the number-keyed obstacle ladders (`twoLaneByNumber`, `bigVarietyUntil`) stretched evenly up the log scale with it | hyperspace at a billion, the obstacle ladders as they were (`BILLION_RULES`) |
| 3 | mechs that stomp a foot down or lift one as you approach (question 564; `mechStomp`, `mechLift`) | no stomping or lifting feet |
| 4 | hyperspace at ten billion, the ladders stretched to that instead, and no city jump ramp left before a placed strip (question 568) | hyperspace at a trillion, the ladders stretched to it, city ramps before the strip (`TRILLION_RULES`; rules 2 and 3) |
| 5 | moving traffic: half the car class drive and change lane (question 569; `carTraffic`) | no moving traffic |
| 6 | the obstacle mix and the road's width as options (`src/obstacleMix.ts`; questions 573 and 574): the code carries the options the run started with and every change made while it was played (`MIX_RULES`) | the Classic obstacle mix, and no changes |
| 7 | long vehicles on a diagonal across two, three or four lanes (question 566; `diagonalPairs`, `wideVehicles`) | no diagonals |
| 8 | obstacles drawn by stage and by size against your number (question 578; `stages`): a code's options carry the stages' settings (`STAGE_RULES`) | Spread as it was: classes by the value of their primes |
| 9 | fighting pairs placed on purpose (`duelPairs`, `duelThree`) | no placed pairs |
| 10 | the giant mechs across three, four and five lanes, and a lifting foot counted as an open lane (question 567; `mechGiants`, `liftOpens`) | no giants, no lift relied on |
| 11 | a row just past a merge keeps a lane open you can reach (`mergeFair`) | without it |
| 12 | walking mechs (`mechWalk`) | no walkers |
| 13 | only a fifth of the standing stomping and lifting mechs keep their moving foot (`mechStandFoot`) | every standing one with its foot |
| 14 | an enemy rider or running car never shuts the last lane through (`riderKeepsWay`) | without it |
| 15 | columns now and then: cones, traffic jams and tank platoons (`coneEvery`; a code's options carry how often, `CONE_RULES`) | no columns |
| 16 | lone one-lane heavy-industry machines and titans standing over two lanes (question 595; `mechPairs`) | none made |
| 17 | markets now and then, an irregular field of blocks of stalls of 2 across the bottom road, every row leaving a lane open (question 597; `marketEvery`; a code's options carry how often, `MARKET_RULES`) | no markets |
| 18 | a rider or car keeping the last lane through judges a mech's foot as it will be when you meet it (`wayFeet`) | a foot not yet moved judged as it stands |
| 19 | the standing stomping machine off the roster: no standing mech keeps a moving foot or its beacons, only walkers (`mechStandFoot` 0; `STOMPER_RULES`) | a fifth of them (0.2; rules 12 and older, every one) |
| 20 | the one fairness check: every placement and every rider's and car's decision asks whether the road can still be got through (question 598; `passable`, markets left out; `PASS_RULES`), and a row keeps a long vehicle's open lanes (`wideKeepsOpen`) | each feature's own checks as they were |
| 21 | at a fork, the branch taken is the side whose bikes leave the larger number (question 604; `forkLarger`; `LARGER_RULES`) | the majority of riders' side |
| 22 | every mech two to five lanes: none drawn in one lane, a three-lane mech an arch with its middle open, standing two-lane mechs among the war machines and colossi too, heights by lanes (questions 607 and 608; `mechLanes`, `mechArches`; `MECH_LANES_RULES`) | one-lane mechs, three-lane mechs solid across |
| 23 | hyperspace is the strip of splits and arches, at its own speed; the city's ramps and walls gone before the strip; a change of speed over 25 m/s, in the city too, eases over 3 s (Ed, 2026-12-13; `ARCHES_RULES`) | a hyperspace this build no longer has: the code plays its city (`CITY_ONLY`) and stops where it reached it |
| 24 | titans and war machines become giant mechs across four or three lanes (question 628; `mechGiantsLow`), and about half the walkers' moving feet lift instead of stomping (question 629; `mechLiftShare`; `LOWER_MECH_RULES`) | giant mechs only from 211; a walker lifts only where a stomp would not do |
| 25 | the city's top speed flattened about 10% above 1,000, the same below it (Ed, 2026-12-13, question 626; `speedTopFactor` 0.9; `CITY_SPEED_RULES`) | 28 + 5.95 ln(n ÷ 2) all the way (`speedTopFactor` 1) |
| 26 | every crystal tree's trunk a whole number of lanes, 1 to 4, narrowing in steps to 1 at the transition (Ed, 2026-12-13: "Quantise trunk widths to 1-4 lanes"; `archTreeWhole`; `TRUNK_RULES`) | trunks of in-between widths |
| 27 | an open drawbridge sized to the bikes' speed when it is placed: its gap, leaf angle and the crossing's length from a true parabola under gravity, its cleared stretch 40 m longer past the far hinge (Ed, 2026-12-13; `bridgeLeap`, `bridgeAirSlow`, `bridgeAirFast`; `BRIDGE_LEAP_RULES`) | every drawbridge 56 m at 15° on 300 m |
| 28 | fighting pairs stand down the road from each other or with one at the roadside, far fewer side by side (Ed, 2026-12-13; `duelDown`, `duelBeside`; `DUEL_PLACE_RULES`) | every pair side by side, two lanes apart in its row |
| 29 | a giant mech always keeps one foot down: where its dice give both feet lifting, one lifts and the other stands, its lanes shut (Ed, 2026-12-14, question 642; `giantOneFootDown`; `GIANT_FOOT_RULES`) | both feet may lift, nothing of it on the road |
| 30 | at a fork on one level, the branch not taken's joining road on the side of yours (your branch coming back) has your branch's lanes, never another width; only that side road, the road you ride is as before (Ed, 2026-12-15, question 648; `joinsFromBranch`; `JOINS_RULES`) | its width the fork's own draw, sometimes a lane wider than your branch |
