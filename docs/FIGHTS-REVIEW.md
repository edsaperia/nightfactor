# Fights review (2026-12-20)

Ed, 2026-12-20 (overnight, question 706's rule: nothing Ed sees or hears changes by default): review the fights
(road duels, crossfire, the mech and colossus fights, punches and stomps, the `FightEvent` hooks and their sounds), how
they hit or threaten the player and what the player can do about them; watch them, measure them, rank what a player
would notice, and propose improvements, look and sound ones behind a switch, rules ones written up with a census.

Everything here is a reading of the game as it is on `main` at #550; nothing in the default changes. The proposals are
behind `?fightvar=` (look only, off unless named) and on the page `/fightvars.html`, each beside the game as it is now.

## How it was watched

- **The census** (`node scripts/fight-review.cjs census`): the scene harness rides the road with the number held (the
  obstacles within 12 m of the bikes taken away, as `duel-census.cjs` does), and for every fighting pair seen within
  240 m it records how long it fights in view, the shots it fires, what kinds, where they land, and the camera's punch
  on a near heavy hit (`WEAPONS`) with what stood in the lead bike's lane then. Ten seeds (1 to 10), 3 km each, at 13
  numbers from 13 to 2 billion: 113 minutes of riding.
- **The rules' census** (`node scripts/fight-census.cjs [seconds] [seeds] [scores] ['{tuning}']`, the rules alone, no
  drawing): the fighting pairs the rules place (`duelPairs`, `duelDown`, `duelBeside`) by where they stand, the moving
  feet that fire (stomps and lifts) and the giant mechs, per minute; 20 seeds, a minute each.
- **Frames** (`node scripts/fight-review.cjs film`): the moments a shot is fired or lands 25 to 200 m ahead, at 71, 163,
  20,000 and a million, phone (390×844) and desktop (1280×720), the road 40 m ahead kept clear so the fight is not hidden
  behind the next obstacle; and the proposals against now at the same moments (the harness is deterministic). On the
  `frames-store` branch, `frames/fights-review/`, and on `/fightvars.html`.
- **Cost** (`node scripts/fight-review.cjs cost`): draw calls and triangles with the fights on, at `fights=0`, and with
  none (`duel=0&crossfire=0`).

## What the census found

Per minute ridden, the number held (ten seeds, 3 km each; "pairs" are the fighting pairs seen within 240 m; a hit is
every shot or bolt landing; a punch is the camera's kick on a heavy hit within 70 m):

| number | minutes | pairs seen /min | firing /min | passed before firing /min | share of the ride a fight is on | seconds a pair fights (median) | hits /min | hit ahead (median m) | hits within 60 m /min | hits beside the road | camera punches /min |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 13 | 12.8 | 1.25 | 1.17 | 0.08 | 8% | 4.1 | 8.8 | 161 | 0.78 | 0% | 0.47 |
| 37 | 11.1 | 1.72 | 1.53 | 0.18 | 9% | 3.6 | 14.7 | 123 | 2.26 | 20% | 0.09 |
| 71 | 10.2 | 2.85 | 2.46 | 0.39 | 15% | 3.6 | 18.1 | 132 | 3.34 | 52% | 0.69 |
| 113 | 9.7 | 3.83 | 3.21 | 0.62 | 17% | 3.3 | 22.3 | 114 | 4.76 | 50% | 1.66 |
| 163 | 9.2 | 3.14 | 2.49 | 0.65 | 13% | 3.2 | 14.3 | 113 | 3.03 | 23% | 0.32 |
| 400 | 9.6 | 2.19 | 1.98 | 0.21 | 11% | 3.5 | 19.2 | 132 | 2.6 | 36% | 0.1 |
| 900 | 9.2 | 2.06 | 1.84 | 0.22 | 8% | 3.1 | 9.2 | 165 | 1.19 | 35% | 0 |
| 5,000 | 7.2 | 2.5 | 2.22 | 0.28 | 10% | 2.8 | 9.4 | 150 | 1.11 | 74% | 1.11 |
| 20,000 | 6.9 | 1.45 | 1.45 | 0 | 5% | 2.2 | 8.0 | 130 | 0.58 | 7% | 0 |
| 300,000 | 6.5 | 3.23 | 2.46 | 0.77 | 8% | 1.4 | 9.4 | 165 | 0.46 | 39% | 0.15 |
| 1,000,003 | 6.3 | 6.83 | 4.77 | 2.07 | 16% | 1.3 | 12.2 | 116 | 2.54 | 1% | 0.48 |
| 40,000,000 | 5.1 | 5.83 | 4.27 | 1.55 | 12% | 1.4 | 9.7 | 139 | 1.36 | 14% | 0.58 |
| 2,000,000,011 | 4.5 | 4.44 | 2.66 | 1.77 | 12% | 1.2 | 5.8 | 109 | 0.89 | 4% | 0.67 |

Who fights, per minute (crossfire: an armed machine and the nearest machine it can shoot; found: two neighbours on the
road paired by `look.duels`; staged: a pair given each other, a road machine and its roadside gunner or a roadside
scene's pair), and what is fired (each bolt and rocket of a burst or salvo counted):

| number | crossfire, road | crossfire, beside | found on the road | staged, on the road | staged, one beside | mech–mech | mech–tank | tank–tank | shells | lasers | bolts | rockets | blows and blocks |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 13 | 0.88 | 0 | 0.24 | 0.16 | 0 | 0.16 | 0.64 | 0.48 | 24% | 7% | 69% | 0% | 0 |
| 37 | 0.63 | 0.18 | 0.09 | 0.09 | 0.72 | 0.72 | 0.72 | 0.27 | 10% | 4% | 82% | 4% | 0 |
| 71 | 0.8 | 0.6 | 0.2 | 0 | 1.3 | 1.7 | 0.6 | 0.6 | 11% | 9% | 68% | 12% | 0 |
| 113 | 0.9 | 0.8 | 0.1 | 0.1 | 1.8 | 2.1 | 0.9 | 0.7 | 14% | 7% | 66% | 14% | 0 |
| 163 | 0.77 | 0.99 | 0.33 | 0.11 | 0.99 | 1.1 | 1.54 | 0.55 | 14% | 11% | 67% | 8% | 0 |
| 400 | 0.3 | 0.6 | 0.4 | 0.1 | 0.7 | 1.3 | 0.6 | 0.2 | 4% | 5% | 86% | 4% | 0 |
| 900 | 0.55 | 0.77 | 0.22 | 0 | 0.55 | 1.1 | 0.88 | 0.11 | 4% | 11% | 64% | 21% | 0 |
| 5,000 | 0.7 | 0.14 | 0 | 0.14 | 1.54 | 1.54 | 0.42 | 0.56 | 25% | 16% | 31% | 28% | 0 |
| 20,000 | 0.3 | 0.3 | 0.15 | 0 | 0.75 | 0.9 | 0.3 | 0.3 | 11% | 5% | 64% | 20% | 0 |
| 300,000 | 1.95 | 0.6 | 0 | 0 | 0.6 | 0.75 | 1.8 | 0.6 | 15% | 13% | 68% | 4% | 0 |
| 1,000,003 | 5.92 | 0.32 | 0.32 | 0 | 0.32 | 1.76 | 4.16 | 0.96 | 15% | 21% | 59% | 5% | 0 |
| 40,000,000 | 2.09 | 1.9 | 0 | 0.19 | 1.52 | 1.71 | 2.66 | 1.33 | 20% | 18% | 50% | 12% | 0 |
| 2,000,000,011 | 2.64 | 0.44 | 0 | 0.66 | 0.66 | 1.1 | 0.44 | 2.86 | 62% | 8% | 19% | 12% | 0 |

The rules' fighting pairs (`fight-census.cjs`, 20 seeds, a minute each), per minute, by where they stand, and the feet
and giants (the fight-like things that do shut lanes on you):

| number | side by side | down the road | one at the roadside | stomps fired | lifts fired | giant mechs |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 13 | 0 | 0 | 0 | 0.05 | 0.05 | 0 |
| 71 | 0.15 | 0.25 | 1.0 | 0.65 | 0.4 | 0 |
| 113 | 0.55 | 1.35 | 1.65 | 0.4 | 0.7 | 0.6 |
| 163 | 0.55 | 0.9 | 2.4 | 1.4 | 0.85 | 0.85 |
| 400 | 0.35 | 0.45 | 1.5 | 1.15 | 1.3 | 0.8 |
| 900 | 0.15 | 0.6 | 1.3 | 0.5 | 0.9 | 0.65 |
| 5,000 | 0.2 | 0.65 | 0.95 | 1.25 | 0.8 | 1.2 |
| 20,000 | 0.1 | 0.3 | 1.35 | 0.75 | 0.9 | 0.95 |
| 300,000 | 0.05 | 0.3 | 0.65 | 1.45 | 0.9 | 1.05 |
| 1,000,003 | 0.1 | 0.2 | 0.5 | 0.8 | 1.3 | 1.4 |
| 40,000,000 | 0.1 | 0.45 | 0.35 | 1.65 | 1.15 | 1.5 |
| 2,000,000,011 | 0.1 | 0.05 | 0.1 | 2.0 | 1.15 | 1.85 |

How many of the rules' pairs the drawing makes fight, when they come within 240 m (six seeds, 3 km each, at 71, 113,
163, 5,000 and a million: small samples): down the road 67% to 100%; side by side 0% to 67% (none of them at a million);
with one at the roadside 0% to 50% (the roadside gunner is only drawn where the roadside is free, and a road machine
whose look is not a fighter never fights).

**Cost.** Draw calls and triangles are the same with the fights on and at `fights=0` (163, phone, seeds 1 and 11,
fights made common, every 20th frame of 1,200: 551 draws on average, 733 at most, 272,000 triangles; the run with no
fights at all did not finish here): the flashes are the impact effects' pooled sprites and the tracers one
instanced draw. What a fight costs on a phone is fill: big additive flashes (a tank's muzzle flash 18.7 m, a fireball
1.4 times its target's chest height across) near the camera; PERFORMANCE.md's fight scene measured no change in draws.
The census's frames-with-a-fight are 5% to 17% of the ride, so a phone's worst frames are unlikely to be a fight's.

## The review, ranked by what a player would notice

1. **Most fights are far off and small** (readability, phone). The median hit lands 109 to 165 m ahead at every number;
   at phone size a machine there is a small figure near the vanishing point, and its hit is a warm blob near the vanishing
   point. In the frames at 20,000 and a million most shots are a few bright pixels by the horizon; only at 71 to 163,
   where the machines are big and the roadside gunners stand close, does a fight read as one. Fewer than five hits a
   minute land within 60 m. *Proposal `far`.*
2. **You cannot tell who is shooting whom** (readability). A shell or bolt crosses in four frames, a laser at once, and
   some shots are fired 250 to 350 m ahead (the shooter in the haze) to land 80 to 130 m ahead; what reads is a flash on
   the target, which then whites it out for a quarter of a second (the frames at 71 and 163: the mech vanishes inside its
   own fireball). The shooter, its recoil and its muzzle flash are seldom in the same glance. *Proposal `tell`.*
3. **What just happened is gone at once** (readability, variety). After the fireball the target stands as it was:
   nothing on a machine records that it was hit, so a fight of six hits looks like six unconnected flashes, and over a
   long run a fight never ends, nothing is ever won or lost (the felled mechs of question 659 are their own staging).
   *Proposal `scar`; a rules idea for an ending below (R3).*
4. **At speed a fight is over before it starts** (spectacle, from 300,000 up). A pair fights 1.2 to 1.4 s in view
   (3 to 4 s below 1,000) and a quarter to two fifths of the pairs at a million and over are passed before they fire
   (2.07 of 6.83 a minute at a million). Above 300,000 the fights are mostly crossfire between a road tank and a mech
   (4.16 a minute at a million), seen as a flash or two.
5. **Bolts are most of the fight** (variety, sound). Bolts are 50% to 86% of all shots below 40 million (a salvo of 9 to
   18 since question 660), so most of what is heard is a run of electric snaps, and most of what is seen is a row of
   small flashes on one target. Shells (the big boom Ed asked for) are 4% to 25% of shots below 2 billion; at 2 billion
   62% (tank against tank). Hand-to-hand blows and blocks never happen (0 at every number): since rules 22 there is no
   mech in one lane, and the roadside's pairs are gunners, so Brute's fist, Warden's blade and Bulwark's pile driver
   (and their crash sound) are never seen.
6. **The rules' placed pairs often do not fight** (variety; a rules feature mostly unseen). The rules place 0.4 to 1.9
   road pairs a minute from 71 to 163, but a side-by-side pair is two tanks two lanes apart whose turrets cannot turn to
   each other (`DUEL_TANK_REACH`), and a pair with one at the roadside gets its gunner only where the roadside is free:
   half or more of the roadside pairs, and a third to all of the side-by-side ones, never fire. Down-the-road pairs fight
   two thirds of the time or more. *Rules idea R1.*
7. **A near heavy hit lands on you while you read the road** (fairness, rare). The camera's punch (the field of view
   kicked out 5°, a screen flash, a shake) and the sound's shock (the world dropped up to 14 dB and dulled to a few
   hundred Hz for 1.5 s, an ear-ring within 40 m) come 0 to 1.7 times a minute; at most of them (all of them at 71, 113,
   163, 400 and a million) something stood in the lead bike's lane within 2 s, the median 0.4 to 1.7 s ahead. The shock
   also dulls your own cues (the smash, the near miss, the engine) in the second you need them. No fight ever aims at
   the riders, shuts a lane or uses the hazard's red, and the flashes over the road dim within 60 m: the danger is never
   false, but the punch is badly timed when it lands. *Proposal `calm`; the sound side is written below (S2).*
8. **The fights never threaten the player and the player cannot affect them** (design). Crossfire is "between machines
   only, not at you" (Ed, 2026-12-13), and every fight is drawing only. The fights that do touch the player are the
   rules' own: the walkers' and giants' feet (a stomp shuts a lane with a second of the hazard's glow, a lift opens one;
   0.4 to 3 a minute from 71 up) and the placed pairs, which are obstacles like any other. Smashing through a fighter
   mid-fight is the same as any smash. This is a fixed point (Ed's ruling); the rules ideas below would change it only
   with his go, on rules 31.
9. **The near blasts are the loudest sound in the game** (sound). The sound review measured a near rocket salvo or shell
   10 LU over the music and driving the limiter 9 to 10 dB (SOUND-REVIEW.md, finding 2, proposal A: the near heavy
   blasts 6 dB down, on `/sounds.html`). Still open; with the world's drop under them, they stand out by contrast as Ed
   chose.
10. **Cost is fine** (phone). No draw calls or triangles added; fill from big flashes near the camera only, on a small
   share of frames.

## Proposals

Look only, each behind `?fightvar=` (comma separated, e.g. `?fightvar=tell,far`), off by default: with no `fightvar` the
game draws exactly as before (proved: `scripts/scene.cjs` frames byte-identical to `main`'s, below). See them against now
on `/fightvars.html` (before and after frames, and the game at a fight-rich address with and without each).

- **`tell`: who shoots whom.** For 0.42 s before a gunner fires, a thin line from its muzzle to its target (amber for
  a tank, cyan for a mech), brightening, and a glint at the muzzle as it starts (`FIGHT_VARS.tell`). Like every streak,
  drawn only 3 m or more over the road. The eye goes to the shooter and along the line to the target before the flash.
- **`far`: far fights read.** A fight's flashes and streaks drawn bigger the further ahead they are, up to 1.8 times
  from 60 m to 200 m (`FIGHT_VARS.far`), on top of the roadside's own growth (`BESIDE_GROW`). Near fights as now.
- **`scar`: hits leave marks.** A machine hit keeps, while it stands in view, a column of smoke and a flickering dim
  fire where it was last struck, renewed every 0.32 s, bigger with each hit up to four (`FIGHT_VARS.scar`): after the
  flash you can still see who was hit, and a long exchange leaves a battered machine. Counted against the fights' 44
  flashes (smoke and fire are the lesser ones, left out first). Subtle at phone size in the frames: if Ed likes the
  idea it can be turned up.
- **`calm`: no punch while you read the road.** A near hit's camera punch (the field of view's kick, the screen flash
  and the whole camera's shake) is held to a quarter while anything stands within 1.2 s ahead within a lane and a half of
  the pack; the footfall-sized jolt stays. Look only.

Not built (sound, for the music builder, with Ed's choice):

- **S1**: the sound review's proposal A (the near heavy blasts 6 dB down), already on `/sounds.html`.
- **S2**: the sound's shock (the world's drop and dulling) held back as `calm` holds the punch, while something stands
  within 1.2 s: the game's own smash and near miss heard when they matter. `GameAudio.fight` would need the road ahead
  (the view knows it), a small change.
- **S3**: bolts: a salvo's snaps thinned (every second bolt heard), since bolts are most of what is fired and heard.

Rules ideas (written only; each would be rules 31 with Ed's go; nothing built):

- **R1: place pairs where they can fight.** Side-by-side pairs are two tanks that cannot turn to each other. With
  `duelDown` 0.65 (from 0.45) and no side-by-side pairs, the rules' census (20 seeds, a minute each) gives, per minute,
  down the road 0.9 → 1.45 at 163, 1.35 → 2.0 at 113, 0.45 → 0.8 at 400, 0.2 → 0.3 at a million (side by side 0.55, 0.55,
  0.35, 0.1 → 0); the roadside ones unchanged. Down-the-road pairs fought 67% to 100% of the time in the drawing, side by
  side 0% to 67%. The one fairness check holds as for any placed pair.
- **R2: stray fire that you can read and dodge.** Now and then a shot that lands on a road machine near the road sets a
  lane ahead burning (a crater, a fire, an obstacle with its prime), announced as a stomp is (the lane in the hazard's
  glow a second before), placed only where the one fairness check passes. The fights would then touch the player, fairly.
  The census's road hits within 60 m (0.5 to 4.8 a minute) are the opportunities; one in four would be 0.1 to 1.2 a
  minute. A change to Ed's ruling of 2026-12-13 ("not at you"), so a question first.
- **R3: a fight that ends.** A machine hit four times by a pair placed on purpose is felled (as question 659's felled
  mechs fall), and its lane opens, announced as a lift is: a reward for watching, and a fight with a story. Rules,
  because a lane opens; the fairness as a lift's.

## The default is unchanged

With no `fightvar`, the game draws exactly as on `main`: `scripts/scene.cjs` frames from a build of `main` (#550) and of
this branch are byte-identical, 26 of 26 (city, wall, river and pause at steps 60 and 200, and a fight-rich ride at 163,
`duel=often&crossfire=often&roadside=often`, seed 11, at five steps, phone and desktop). No sound code changed: the
fights' events, their order and their values are as before (the switches only add drawing, or scale the camera's punch
in the view), so the audio is identical by construction. `calm` was checked to work: at 113 (seeds 1 to 3, a minute each,
fights made common) the screen flash's total over the ride 42 → 23 and the field of view's kick 1,260 → 682.

What was seen: the census and the frames above, phone and desktop, on the harness (SwiftShader); `tell`, `far`, `scar`
and `calm` in frames at 71, 113 and 163. Not seen: the proposals at play speed on a real phone, and with sound.

## Questions for Ed

One at a time, the recommended option first (also on the PR, #568):

1. **Who shoots whom (`tell`)**: (a) on by default; (b) on, with a thicker line; (c) leave as it is.
2. **Far fights drawn bigger (`far`)**: (a) on by default; (b) on, half as much (1.4 at 200 m); (c) leave.
3. **Hits leave marks (`scar`)**: (a) on, turned up (brighter fire, bigger smoke); (b) on as it is; (c) leave.
4. **No punch while you read the road (`calm`)**: (a) on by default, and the sound's shock the same (S2); (b) the look
   only; (c) leave.
5. **Rules 31, R1 (pairs placed where they can fight)**: (a) brief it (no side-by-side pairs, more down the road);
   (b) leave.
6. **Fights that touch the player (R2 stray fire, R3 a fight that ends)**: (a) R3 first (a reward, nothing new to dodge);
   (b) R2; (c) both; (d) neither: fights stay scenery.
