# Night Factor

**Night Factor: Riemann's Revenge** is Ed's game: a lane-runner in which you ride a whole number and your bikes are its prime factors; the score is the highest number reached, in one long run (a wipeout does not end it; only reaching the ceiling, 2^53 − 1, does: the ending). The rules, the controls and how the code is organised (the rules in `src/sim/`, kept apart from the drawing in `src/render/`) are described in the README and the files in `docs/` it links to; together they are the authoritative description.

- When this file describes the code differently from how it is, follow the code, say so, and fix this file in the same PR; when it is hard to tell which is right, ask Ed (a builder through its coordinator). Rules about how we work still win: see dev-ops AGENTS.md.
- **Owner:** Ed (`edsaperia`). Repository `edsaperia/nightfactor`, public, created 2026-11-24. The coordinator was started on 2026-12-05 by the dev-ops coordinator, after PR #1 (forks and wipeouts).
- **Deploys:** **a push to `main` deploys the game to GitHub Pages** (`.github/workflows/deploy.yml`: `npm ci`, `npm test`, `npm run build`, then Pages). A merge to `main` is a deploy. **Standing permission (Ed, 2026-12-05): the coordinator merges each PR as soon as it is reviewed, its checks pass (run over the PR merged with current `main`) and it merges cleanly, then tells Ed what went live and verifies it on the live site.** It still asks first for anything Ed has not chosen, and for anything that changes the rules of play rather than the look.
- **Tests:** `npm test` (vitest, the rules in `test/sim.test.ts`, no browser) and `npm run typecheck` (vitest does not type-check); `npm run build` must pass too. All three run on every pull request as the `checks` workflow (`.github/workflows/checks.yml`, one named step each) and again in the deploy job before anything goes live. A builder still runs all three locally before its FINAL and says which ran; the coordinator merges only on a green `checks` run. The dev-ops rules *Tests that tell the truth* and *Done means seen working* apply; the game is visual, so a FINAL says what was seen in play and what was not.
- **Check visual changes with `scripts/scene.cjs`** (Ed, question 515, 2026-12-08): jump to the scene, step it, shoot it (`node scripts/scene.cjs --scene wall --shots 150,200`; [DEVELOPING](docs/DEVELOPING.md#checking-a-visual-change-the-scene-harness)), and keep the checking short: minutes, not half an hour. While iterating run only the related tests (`npx vitest related <file> --run`); the full suite once before the FINAL.
- **Screenshots never go on `main`** (Ed, question 505, 2026-12-08): `frames/` is git-ignored, so the frame scripts still write there but nothing in it is committed to `main`. Put a folder of frames on the `frames-store` branch with `scripts/push-frames.sh <dir> [name]` (it lands as `frames/<name>/`, and the script prints each file's raw URL), then show them in the PR body by raw URL (`![what it shows](https://raw.githubusercontent.com/edsaperia/nightfactor/frames-store/frames/<name>/<file>)`). `frames-store` is an orphan branch holding `frames/` only: everything that was in `frames/` on `main` up to 2026-12-08, plus the old `frames/*` branches' frames. Never check it out or merge it into `main`.
- **How the project is run:** by the Night Factor Coordinator, under the shared rules in `edsaperia/dev-ops` (AGENTS.md, then owner/PROFILE.md, which is Ed; CONVENTIONS.md; claude/QUESTIONS-PAGE.md). Its row is in dev-ops `owner/projects.md`. The questions page is retired for every project (Ed, 2026-12-07): the coordinator asks Ed everything in its own session, one decision at a time, multiple choice with the recommended option first, and records each ask on GitHub the same turn (a PR comment, an issue or the register below). Each builder brief carries the coordinator's session link so a finished builder can wake it.
- **Deferred work:** the register is the table under [Deferred work](#deferred-work) below (item, why deferred, condition to act, where). The coordinator re-reads it at the end of each task.
- **Issues:** Ed gave this session's coordinator permission to open, comment on and close issues here (session only, 2026-12-05); a new session asks again.

## Where things are written

Keep this file short: it is read every turn. Detail goes in the file for it, in the same PR as the change it describes.

| What | Where |
| --- | --- |
| A ruling by Ed (a decision about the game, with date, question number or PR, and who decided) | [docs/RULINGS.md](docs/RULINGS.md), under its topic |
| A new name for a part of the game | [docs/GLOSSARY.md](docs/GLOSSARY.md) |
| How the game plays, in full (a rule, a number, an obstacle, a wall, a ramp) | [docs/RULES.md](docs/RULES.md); the short version and the controls in [README.md](README.md) |
| Hyperspace, and its rhythm-game test page | [docs/HYPERSPACE.md](docs/HYPERSPACE.md) |
| The dial, the score, the pause screen, the loading screen, the title card, the tutorial | [docs/SCREENS.md](docs/SCREENS.md) |
| Lighting, the city, the road, the lens, the bike ladder, flyovers, rivers, palettes, riders | [docs/LOOK.md](docs/LOOK.md) |
| A new file or folder, or what a file does | [docs/CODE.md](docs/CODE.md) |
| Frame budget, quality ladder, perf report, benchmark, soak, z-fighting | [docs/PERFORMANCE.md](docs/PERFORMANCE.md) |
| A URL switch, a debug-panel slider, a frame script, a garage page | [docs/DEVELOPING.md](docs/DEVELOPING.md) |
| How to run it, or a new top-level doc | [README.md](README.md) |
| Screenshots and frames for a PR | the `frames-store` branch, by `scripts/push-frames.sh`; never `main` |
| How we work (deploys, tests, permissions, the register) | this file |

## Deferred work

The coordinator's register of deferred work. Each item gives what it is, why it is deferred, the condition to act, and where it lives.

| # | Item | Why deferred | Condition to act | Where |
|---|---|---|---|---|
| 1 | **Colour pass.** Let go of the bright rainbow and give the game a subtler, more sophisticated palette (Ed, 2026-12-05). **Primes still get different colours, but from a sophisticated scheme rather than a rainbow** (Ed, 2026-12-05). The coordinator brings Ed a page of palette directions first. | It re-colours everything, so both the directions page and the build come after the new skyline (Ed chose to wait, 2026-12-05). PR #11 merged to `main` (2026-12-05 12:01): **condition met; building on branch `palette-per-run`.** Ed (12:17): one palette per run; the first game is always Ink and vermilion; each restart after a wipeout picks another; add a few more alternatives. | coordinator: options page, then a builder |
| 12 | **The billboard-tower obstacle's sign follows only its first neon colour in the drift; a jumped bike's ring follows its prime, not the ramp colour, mid-blend.** From PR #30. | Small, not yet seen. | Ed sees either. | `makeSignTexture` in `obstacles.ts`; `jacket.ts`, `Bike.recolour` |
| 13 | **Ramp run-up: no garage view, and it reads clearly only from about 60 m.** From PR #31. | The garage has no road scene; far readability is tied to Ed's open call on length (173). | Ed wants road features in the garage (`garage.html?road`). The run-up now scales with speed (PR #35, 100–200 m); Ed kept the 200 m ceiling (185-1). | `src/render/runup.ts`, `runupPattern.ts` (`RUNUP_FAR_LEVEL`) |
| 14 | **Performance leftovers** (PR #33): skipping lights for pixels they don't reach (exact, slower on a software renderer, about 15 lines); lamp heads, halos and pools and the city's shop signs (about 60 calls); the road surface is now the largest single cost; the slow first frame after a restart was not reproduced (item 11). | Need a real phone GPU to judge, or change the picture. | A profile on a real phone, or Ed asks for a lighter road, or a phone shows a restart hitch. | `world.ts`, `city.ts`; `scripts/bench.cjs` measures |
| 16 | **Open the sky over the road so the zeta range shows** (PR #43's call 1: in ordinary riding the city hides most of the range). Also possible: ramps tuned for each palette (its call 4B). | Ed hasn't answered 330. | Ed chooses 330. | `src/render/zetaRange.ts`, `city.ts` |
| 20 | **Warning time at huge numbers:** the haze stays 290 m, so 2.7 s at a million and 1.5 s at 10¹²; smash walls above about 160 m/s only come when already cleared. From PR #49's calls 3–4 (recommended: leave). | Ed hasn't ruled; recommended options built. | Ed asks. | fog, `spawnAhead`, `chooseWall` |
| 21 | **Moving vehicles** (obstacles that drive forward in their lane). Ed: later, after the variety and two-lane pass (378-2). | Most complex: closing speeds, bunching, fairness of walls and ramps. | The variety pass (branch `obstacle-variety`) has merged and Ed wants them. | `src/sim/sim.ts`, riders as a base |
