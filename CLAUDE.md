# Night Factor

**Night Factor: Riemann's Revenge** is Ed's game: a lane-runner in which you ride a whole number and your bikes are its prime factors; the score is the highest number reached in a run. The README is the authoritative description of the rules, the controls and how the code is organised (the rules in `src/sim/`, kept apart from the drawing in `src/render/`).

- **Owner:** Ed (`edsaperia`). Repository `edsaperia/nightfactor`, public, created 2026-11-24. The coordinator was started on 2026-12-05 by the dev-ops coordinator, after PR #1 (forks and wipeouts).
- **Deploys:** **a push to `main` deploys the game to GitHub Pages** (`.github/workflows/deploy.yml`: `npm ci`, `npm test`, `npm run build`, then Pages). A merge to `main` is a deploy. **Standing permission (Ed, 2026-12-05): the coordinator merges each PR as soon as it is reviewed, its checks pass (run over the PR merged with current `main`) and it merges cleanly, then tells Ed what went live and verifies it on the live site.** It still asks first for anything Ed has not chosen, and for anything that changes the rules of play rather than the look.
- **Tests:** `npm test` (vitest, the rules in `test/sim.test.ts`, no browser) and `npm run typecheck` (vitest does not type-check); `npm run build` must pass too. All three run on every pull request as the `checks` workflow (`.github/workflows/checks.yml`, one named step each) and again in the deploy job before anything goes live. A builder still runs all three locally before its FINAL and says which ran; the coordinator merges only on a green `checks` run. The dev-ops rules *Tests that tell the truth* and *Done means seen working* apply; the game is visual, so a FINAL says what was seen in play and what was not.
- **How the project is run:** by the Night Factor Coordinator, under the shared rules in `edsaperia/dev-ops` (AGENTS.md, then owner/PROFILE.md, which is Ed; CONVENTIONS.md; claude/QUESTIONS-PAGE.md). Its row is in dev-ops `owner/projects.md`, which records that it is **off the page**: Ed works with the coordinator directly in its session, not through his questions page (Ed, 2026-12-05). It asks him everything there, one decision at a time, multiple choice with the recommended option first, and puts nothing on the page until he says otherwise. Each builder brief carries the coordinator's session link so a finished builder can wake it.
- **Deferred work:** the register is issue #12 (item, why deferred, condition to act, where). The coordinator re-reads it at the end of each task.
- **Issues:** Ed gave this session's coordinator permission to open, comment on and close issues here (session only, 2026-12-05); a new session asks again.
- **Rulings so far (2026-12-05):** the camera follows the middle of the road, not the bikes, with a heavily smoothed roll and turn felt only on fast multi-lane moves (#7). Numbers and HUD are in Zen Dots (#8); bespoke numerals were explored and not pursued (#9 closed, branch kept). Primes keep distinct colours, from a sophisticated scheme rather than a rainbow (the colour pass, after the skyline). The setting is **a cyberpunk city in decline**; obstacles are designed accordingly (#25). **Jump ramps:** only the bikes in the ramp's lane jump, each lands one number higher, and the formation does not re-form until the player changes the number again (#27). **Obstacles stand out** in a hazard colour per palette that nothing else uses, brighter and taller, drawn up to 5% out of their lane while the hit-box is unchanged (#29). **Palette drift:** the palette blends slowly into the next during a run and jumps to another on a restart after a wipeout; the first game is always Ink and vermilion; the drift uses only the 11 readable pairs (#30); a step is 180 s, a third holding and the rest blending. **Score changes:** one every 0.5 s (`transformTime`; Ed asked for 25% longer than 0.4 s, 2026-12-05).

## Glossary

Names for the parts of the game, literal and stable, added as they are decided. The README's terms hold: score, peak, lead bike, formation, fork, wipeout, the garage.

- **drift**: each bike's slow wander within its own lane (drawing only; `look.drift`).
- **stagger**: bikes setting off on a lane change one after another, side of travel first (drawing only).
- **pause button**: the round button beside the sound button; Esc does the same.
- **unevenness**: worn lane paint and irregular street furniture (`look.uneven`; 0 is perfectly regular).
- **merge seam**: the barrier and hatching that keep a joining road closed until the rules open it.
- **jump ramp**: a lit kicker in one lane (chevrons, "+1"); the bikes in its lane jump and land one number higher (PR #27, `src/render/ramps.ts`, rules in `jumpRamps`/`placeRamps`).
- **ramp run-up**: the chevrons painted along a jump ramp's lane for the 2.5 s before it, at least 100 m (at most 200 m), the length fixed when it comes into view (`src/render/runup.ts`, `src/render/runupPattern.ts`, `look.rampRunup`).
- **jumped bike**: a bike carrying the number a jump ramp gave it (a 6 from a 5), its jacket number ringed in the ramp's colour, until the next swipe re-factorises the score (`jumpedFrom` in the state).
- **smash wall**: a row that fills every lane with one small prime (2, then 3, then 5), drawn as one barricade across the road; only a formation whose every bike is bigger than that prime breaks it cleanly. Placed only when a score within three swipes clears it (PR #41, rules `chooseWall`/`placeWall` in `src/sim/sim.ts`, drawing `src/render/walls.ts`, `tuning.smashWalls`, `?wall=near`).
- **wall cleared**: breaking a whole smash wall with no hit; the rest of it comes down (`wallCleared` event, where a reward would hang).
- **broken deck**: a road coming down a level that ends in a collapsed edge instead of a ramp (drawing only; about one in three level-downs, only where the rules' obstacles leave the edge and the fall clear; `src/render/drops.ts`, `src/render/brokenDeck.ts`, `look.drops`, `?drop=near`, PR #42).
- **the drop**: the bikes riding off a broken deck's edge, lane by lane along its ragged line, and falling in an arc to the road below (1.0 to 1.7 s); the camera holds back up at the edge, then follows them down (`cinematic.dropFollow`, `dropHoldMax`).
- **far side**: the broken stub where the road on the deck's level carries on beyond the gap (the other branch's joining road, which then starts beyond the landing).
- **zeta range**: the landscape −log |ζ(σ + it)| as a mountain range in the sky behind the city; each zero on the critical line is a spire, in one file receding diagonally to the right; t advances one spire per 650 m ridden, so the file marches past (drawing only; `src/render/zeta.ts`, `src/render/zetaRange.ts`, `look.zetaRange`, `?zeta=`, PR #43).

Camera (PR #14, `src/render/director.ts`):

- **base rig**: the camera without the director: behind and above the bikes, following the road and keeping the formation in frame, with shake, the tilt and turn on a run across the lanes, the ramp tilt and the wipeout swing.
- **camera director**: adds offsets to the base rig, scaled by the **cinematic** slider (`cinematic.amount`, 0 to 1; 0 is exactly the base rig).
- **camera moods**: *raised*, *narrow*, *speed*, *grand*; rig settings blended over several seconds by the situation. The blend **holds** while something is close ahead in the lead bike's lane.
- **big moves**: the **fork pull-back**, the **crane-up** (top of a climb) and the **punch-in** (big smash). They only start or grow while the road ahead of the formation is **clear**.
- **hit-stop**: the game holding still for an instant. Every smash and hit already had one; a **big smash** adds a little more.
- **wipeout shot**: the slow motion, slow circle round the wreck and **letterbox** bars after a wipeout.
- **hand-held**: the faint slow wander of the camera and the fine vibration that rises with speed.
