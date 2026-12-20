# Ideas: encounters

A builder's review of the game, written 2026-12-20 for Ed's question 706 ("offbeat ways to improve the game, and a prototype"). The first prototype, the factor beat (each bike playing its prime as a rhythm and a chord tone), was turned down the same night: Ed, through the coordinator, "I don't like the offbeat idea, can you get that builder to think of something else? I'm hoping for an interesting encounter (could be any gear, not just hyperspace)." That branch is kept, unmerged (`claude/ideas-factor-beat`, `?idea=beat`). This file is the encounters that came after it, ranked, and the one built.

An **encounter** here is a set piece on the road that the player sees coming and has to deal with. The game already has many: in the city smash walls and mixed rows, columns (cones, jams, tank platoons), markets, mechs that stomp, lift and walk, colossi, the fights, jump ramps, forks and merges, broken decks, rivers and open drawbridges; in hyperspace splits and arches, rings, and (on the encounters branch, rules 31) gauntlets, rifts, the aurora and geode breathers and the barrel roll. Almost all of them ask the same two questions: *which lane?* and *is my prime big enough?* None of them asks the question the game is named for: *which number should I be?*, beyond being bigger. The ideas below are chosen to ask it.

## The ranking

| | Encounter | In a line | Cost |
| --- | --- | --- | --- |
| 1 | **The hailstone** (built: `?idea=hailstone`) | eight Collatz gates: odd ×3+1, even ÷2; choose the number you enter on, swipe off at the top | small: one file, no change to the rules' code |
| 2 | **The wave** (built: `?idea=wave`) | a wall of static chases you with a number of its own; only climbing outruns it | small: one file, no change to the rules' code |
| 3 | **The funnel** (built: `?idea=funnel`) | barriers close the road lane by lane to one; ride through as one bike, a prime or a prime's power | small: one file, no change to the rules' code |
| 4 | The sieve | Eratosthenes' gantries, 2 then 3 then 5 then 7, each burning its own prime's bike | medium |
| 5 | The neighbour | a rival formation rides n + 1 beside you, sharing no prime with you, ever | medium to large |
| 6 | The Goldbach split | an even number meets a split and parts into two primes, one per branch | large |
| 7 | The Ulam roundabout | a spiral interchange whose exits are the primes on Ulam's diagonals | large |
| 8 | The prime gap | the city's lights go out for as long as your number sits in a long prime gap | small, but mostly look |
| 9 | The Mersenne lift | a chain of ramps that doubles and takes one: 2^k − 1 rides it to the top | small |
| 10 | The amicable duel | 220 and 284 ride out to meet you; become the other to pass | small, but a curiosity |

## 1. The hailstone (built)

**What the player meets.** About seven seconds ahead, a run of eight neon gates stands across the whole road, and the road empties in front of them. Above the dial a banner says *HAILSTONE IN 6 s · 27 PEAKS AT 142*, and a small chart shows the next eight steps of the Collatz map from the number you are on: an odd number becomes 3n + 1 (a pink gate, *×3+1 82*), an even one is halved (a cyan gate, *÷2 41*). The gates show this live, so as you swipe up and down on the empty approach the whole hailstone redraws: 27 soars to 142; 28 only wanders up to 52; 31 climbs by half at every other gate (94, 47, 142, 71, 214, 107, 322, 161). You pick the one you like and ride in. At each gate the number changes, the formation re-forms on the spot (a 3³ pack becomes a 41 and a 2, then a lone 41, then a 31 and a 2²…), the speed kicks up or drops back with it, and a flash in the gate's colour fills the screen. The highest number reached is your score, as everywhere. A swipe inside gets you off: the hailstone breaks, the gates left go dark, and you ride on with the number you swiped to. So the second decision is when to get off: at the top, before it halves you back down.

**Why it fits.** It makes the player think about *their number* as a number: its parity, its shape, what it becomes. Up to now the only choice about the number is "bigger, if it fits the road". The Collatz map is one of the most famous unsolved problems about whole numbers (every hailstone is believed to fall to 1, unproved, as the Riemann hypothesis is); it sits naturally beside Riemann. It changes the factors violently (3n + 1 shares no prime with n), so the bikes do something they never do otherwise: the whole formation transforms at once, again and again, at speed. And it needs no new obstacle or art direction to read: a gate, a sign, a number.

**What it cost.** One new file, `src/ideas/hailstone.ts` (the rules' half and the drawing's half), and three lines in `main.ts`. The rules' code (`src/sim/`) is untouched: the hailstone plans itself after each step, clears its stretch with the rules' own fields (`clearRoadTo`, `noRamp`, `noWall`, the next fork pushed past it), and changes the number between steps as `shiftScore` would. It draws no random number from the run's generators.

**What it risks, plainly.**
- *It is a rules change*, the first that changes the number by anything other than ±1, a hit's division or a ramp's +1. It needs Ed's go before it could join the game, and would be a new rules version for replay codes (behind the switch, replays neither carry it nor are changed by it).
- *Score inflation.* Eight gates can multiply a number by up to about ten (31 → 322 peak), never more than about 1.5 per two gates on average. That is a big jump at the bottom and a modest one higher up (speed follows the log). The number of gates, how often a hailstone comes (now: the first soon after play begins, then one every 70 s of riding) and whether it can appear at all past some number are the levers.
- *Too wide*: 3n + 1 can have more distinct primes than the road has lanes. The gate then ends the hailstone (*TOO WIDE FOR THE ROAD*) and you keep your number. Rare below a million.
- *Readability at speed.* At a million the gates come 1.2 s apart at about 96 m/s; the chart and the gate colours carry it, but a phone at high numbers is untested.
- *Not in hyperspace yet.* It waits for a straight city road: no fork, river, market or hyperspace near it. In the strip it would need its own look (rings of light, perhaps, as ramps became rings).

## 2. The wave (built)

**What the player meets.** Static starts to rise from the foot of the screen, and a banner says *THE WAVE · 50 m BEHIND · 24 s / RIDE ABOVE 24*. Behind the bikes a wall of white static has risen on the road, and it carries a number of its own: a little below yours when it rises, climbing two a second (as fast as you can swipe). Every number it is ahead of you it gains 0.35 m/s on you; every number you are ahead of it, it falls back as much. The static on the screen climbs as it nears. So you climb: swipe after swipe, while the road throws its usual obstacles at you, and a hit that knocks your number down lets it surge. The banner turns green while you are above it (*47 OUTRUNS ITS 44*). If it reaches you it takes your lead bike's prime out of your number (never below 2), as a hit does, flashes the screen, and drops back 40 m to come again. After 24 seconds it sinks away: *OUTRAN THE WAVE*, or *THE WAVE CAUGHT YOU TWICE*.

**Why it fits.** It is a chase, which the game does not have, and it uses its one law of motion (the number is the throttle) to make *climbing* the defence. Every other encounter asks you to be the right number; this one asks you to keep becoming a bigger one, and to keep your formation alive while it widens (30 → 31 → 32 → 33 changes the bikes every half second). It gives "Riemann's Revenge" something that is literally after you.

**What it cost.** One file, `src/ideas/wave.ts`, and a few lines in `main.ts`; no change to `src/sim/`, no random number drawn from the run's generators. The wave's number and its gap are its own; a catch changes the number between steps as a hit would.

**What it risks, and a choice made plainly.** The first try raced the wave's *speed* against yours, the city's own speed (which follows the number). That made no chase at all above a hundred or so: speed follows the log of the number, so a swipe barely moves it up there, and holding still was never caught. The wave now races *numbers*, the same at any size of number (tested at 30 and at a million). The price is that the wave on the road is a picture of a race between numbers, not of speeds: the bikes are not visibly slower than the wave when it closes. Riding it, a hit or two inside a wave is usually enough to be caught once; whether that is fun or just punishing is the question for a ride. Not in hyperspace yet (it ends if the strip comes near).

## 3. The funnel (built)

**What the player meets.** About six seconds ahead the road empties, and a banner says *THE FUNNEL IN 5 s · DOWN TO ONE LANE*, with a hint under it: the nearest numbers to yours that ride as a single bike (*ONE BIKE: 29 ↓ · ↑ 31*; for a number whose nearest is a prime's power, *↑ 16 = 2⁴*). Then tall hazard-orange barriers close in from both kerbs, a row a second, each row one lane narrower, down to a single lane held for three rows, the open gap's edges drawn in cyan. A bike in a closed lane hits the barrier like anything too big: its prime is divided out of your number, one power at a time. So a 5-3-2 formation that does nothing comes out a lone 5; one that swipes to 31 first slips through whole; 32 goes through as one 2-bike with five armour. Once in, the banner counts the lanes open against your bikes (*3 LANES OPEN · 2 BIKES*), and at the end says how it went (*THROUGH THE FUNNEL WHOLE*, or *THE FUNNEL TOOK 2 HITS*).

**Why it fits.** It is the one encounter where a prime number is the answer, because a prime is one bike, and where armour (a prime's power) is what you want. It plays on the road's width rule (more bikes than lanes is refused) from the other side: the road taking lanes away instead of you asking for too many. The decision is the same kind as the hailstone's: which number to be, before it arrives.

**What it cost.** One file, `src/ideas/funnel.ts`, and a few lines in `main.ts`. The barriers in the rules are smash-wall pieces (`placeObstacle`, each row's closed lanes on either side a `Wall` of its own) of a prime above twice your number, so the rules' own collisions do the work: no change to `src/sim/`. The tall orange blocks and cyan edges are drawn over them by the funnel's own view. Its stretch is kept clear like the hailstone's.

**What it risks.** At big numbers primes thin out (about one in 14 near a million, one in 23 near ten billion), so becoming one bike may take more swipes than the six seconds allow; the funnel may want a longer lead there, or to narrow only to two lanes past some number. The barriers' prime (above twice your number) floats above them as any obstacle's does, a large number that means nothing; a funnel of its own would hide it. It narrows towards the road's middle lane, always: it could wander.

## 4. The sieve

A row of gantries, each with one prime on it, 2, then 3, then 5, then 7, then 11, a second apart. Each sweeps the road with a beam that burns its own prime's bike (an armoured bike loses one power instead). To ride through whole you change your number before each gantry so that it has no factor of that prime: odd before the 2, not a multiple of 3 before the 3, and so on; what survives Eratosthenes' sieve is a prime or a product of big primes. It differs from a smash wall (which hits everything smaller) by being exact and in sequence: a rhythm of re-forming. Cost: medium. Risk: at low numbers it is easy to fall to a prime and stay there; it may want a reward for leaving with more than one bike.

## 5. The neighbour

A rival formation rides in beside you on n + 1. Consecutive numbers share no prime, so its bikes are never yours; it mirrors every swipe (you go to 30, it becomes 31). Where the road narrows the two must share it, and the rival's bikes are obstacles with their primes on them: a bike of yours smashes any of its bikes that is smaller. Make n + 1 a prime and it is a single big bike you cannot beat; make it a power of two and it is all 2s, smashable. A rival that is your own number's shadow. Cost: medium to large (a second formation in the rules). Risk: confusing at a glance; it needs a strong look to tell the two formations apart.

## 6. The Goldbach split

At a split in the road, an even number is shown as the sum of two primes (Goldbach: every even number above 2 is, unproved), and the formation parts into two riders, one up each branch. You steer to the branch you keep, and the other rides off as the bikes lost at a fork do. A fork that asks addition instead of multiplication. Cost: large (it changes what a fork does). Risk: it mixes sums into a game of products, which may muddy the core idea.

## 7. The Ulam roundabout

A huge spiral interchange, seen from above as you enter it, whose lanes are Ulam's spiral: the primes light up along its diagonals. Exits leave at lit numbers; the exit you take sets your number. A spectacle, and a picture people remember. Cost: large (a new road shape, a camera move). Risk: mostly a look; the decision (which exit) is a menu.

## 8. The prime gap

When your number is in a long gap between primes (from 1,327 to 1,361 there are none; gaps grow with the numbers), the city's lights go out and the road is lit only by the bikes, until you leave the gap. The game's world reacts to where your number sits among the primes. Cost: small. Risk: it is a mood more than an encounter; nothing to *do* except notice.

## 9. The Mersenne lift

A chain of ramps, each doubling the bike it lifts and taking one away (2n − 1): a 2 rides it 3, 5, 9, 17…; a 3 becomes 5, 9, 17. Primes of the form 2^k − 1 are Mersenne primes; the record primes are all of this kind. Cost: small (ramps exist). Risk: ramps are already the gift; a second kind of ramp may blur them.

## 10. The amicable duel

Two riders, 220 and 284, ride out together (each is the sum of the other's proper divisors). They let you past only when your number is one of them. A curiosity, good once. Cost: small. Risk: it is trivia; a single number to aim for is a sign, not a choice.

## Trying the hailstone

On the phone: <https://nightf.actor/?idea=hailstone&hail=near> once the coordinator has put it live (a preview build, or the branch's own address: see the PR). Tap Play; the first hailstone is planned at once and reached about seven seconds later. `?idea=hailstone` alone plans the first one about 250 m into the run (a few seconds), then one every 70 s of riding. Good numbers to try it on: 27 (rises to 142), 31 (to 322), 28 (only wanders up to 52). Add `&score=27` to start there.
