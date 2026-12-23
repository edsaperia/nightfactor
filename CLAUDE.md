# Night Factor

**Night Factor: Riemann's Revenge** is Ed's game: a lane-runner in which you ride a whole number and your bikes are its prime factors; the score is the highest number reached, in one long run (a wipeout does not end it; only reaching the ceiling, 2^53 − 1, does: the ending). The rules, the controls and how the code is organised (the rules in `src/sim/`, kept apart from the drawing in `src/render/`) are described in the README and the files in `docs/` it links to; together they are the authoritative description.

- When this file describes the code differently from how it is, follow the code, say so, and fix this file in the same PR; when it is hard to tell which is right, ask Ed (a builder through its coordinator). Rules about how we work still win: see dev-ops AGENTS.md.
- **Owner:** Ed (`edsaperia`). Repository `edsaperia/nightfactor`, public, created 2026-11-24. The coordinator was started on 2026-12-05 by the dev-ops coordinator, after PR #1 (forks and wipeouts).
- **Deploys:** **a push to `main` deploys the game to GitHub Pages** (`.github/workflows/deploy.yml`: `npm ci`, `npm test` unless these exact files already passed `checks` on their pull request (`scripts/already-tested.sh`; question 753), `npm run typecheck`, `npm run build`, then Pages). A merge to `main` is a deploy. **Standing permission (Ed, 2026-12-05): the coordinator merges each PR as soon as it is reviewed, its checks pass (run over the PR merged with current `main`) and it merges cleanly, then tells Ed what went live and verifies it on the live site.** It still asks first for anything Ed has not chosen, and for anything that changes the rules of play rather than the look.
- **Tests:** `npm test` (vitest, the rules in `test/sim.test.ts`, no browser) and `npm run typecheck` (vitest does not type-check); `npm run build` must pass too. All three run on every pull request as the `checks` workflow (`.github/workflows/checks.yml`: the tests a quarter on each of four machines, the typecheck and build beside them, and a job named `checks` that is green only when all of them are, beside its `soak` job: the soak guard, [PERFORMANCE](docs/PERFORMANCE.md#the-soak-guard-question-703-2026-12-19)); the typecheck and build run again in the deploy, and the tests too if the files differ in any way from what passed. A test file that takes much over a minute there holds up its whole quarter: split it. A builder still runs all three locally before its FINAL and says which ran; the coordinator merges only on a green `checks` run. The dev-ops rules *Tests that tell the truth* and *Done means seen working* apply; the game is visual, so a FINAL says what was seen in play and what was not.
- **Check visual changes with `scripts/scene.cjs`** (Ed, question 515, 2026-12-08): jump to the scene, step it, shoot it (`node scripts/scene.cjs --scene wall --shots 150,200`; [DEVELOPING](docs/DEVELOPING.md#checking-a-visual-change-the-scene-harness)), and keep the checking short: minutes, not half an hour. While iterating run only the related tests (`npx vitest related <file> --run`); the full suite once before the FINAL.
- **Screenshots never go on `main`** (Ed, question 505, 2026-12-08): `frames/` is git-ignored, so the frame scripts still write there but nothing in it is committed to `main`. Put a folder of frames on the `frames-store` branch with `scripts/push-frames.sh <dir> [name]` (it lands as `frames/<name>/`, and the script prints each file's raw URL), then show them in the PR body by raw URL (`![what it shows](https://raw.githubusercontent.com/edsaperia/nightfactor/frames-store/frames/<name>/<file>)`). `frames-store` is an orphan branch holding `frames/` only: everything that was in `frames/` on `main` up to 2026-12-08, plus the old `frames/*` branches' frames. Never check it out or merge it into `main`.
- **How the project is run:** by the Night Factor Coordinator, under the shared rules in `edsaperia/dev-ops` (AGENTS.md, then owner/PROFILE.md, which is Ed; CONVENTIONS.md; claude/QUESTIONS-PAGE.md). Its row is in dev-ops `owner/projects.md`. The questions page is retired for every project (Ed, 2026-12-07): the coordinator asks Ed everything in its own session, one decision at a time, multiple choice with the recommended option first, and records each ask on GitHub the same turn (a PR comment, an issue or the register, #12). Each builder brief carries the coordinator's session link so a finished builder can wake it.
- **Fast lane for small tweaks** (Ed, question 698, 2026-12-18): when Ed has already chosen exact values by eye (for example on a slider page), the coordinator makes the edit itself, takes one picture with `scripts/scene.cjs` to confirm it matches what Ed chose, and merges on a green `checks` run. There is no builder, no before and after set, and no full frame ritual. Anything new, or anything beyond the values Ed chose, still goes to a builder.
- **Deferred work:** the register is issue #12 (item, why deferred, condition to act, where). The coordinator re-reads it at the end of each task.
- **Issues:** Ed gave this session's coordinator permission to open, comment on and close issues here (session only, 2026-12-05); a new session asks again.

## Where things are written

Keep this file short: it is read every turn. Detail goes in the file for it, in the same PR as the change it describes.

| What | Where |
| --- | --- |
| A ruling by Ed (a decision about the game, with date, question number or PR, and who decided) | [docs/RULINGS.md](docs/RULINGS.md), under its topic |
| A new name for a part of the game | [docs/GLOSSARY.md](docs/GLOSSARY.md) |
| How the game plays, in full (a rule, a number, an obstacle, a wall, a ramp) | [docs/RULES.md](docs/RULES.md); the short version and the controls in [README.md](README.md) |
| Hyperspace, and its rhythm-game test page | [docs/HYPERSPACE.md](docs/HYPERSPACE.md) |
| An idea taken out of hyperspace: how it played, why it went, the last commit that had it | [docs/HYPERSPACE-IDEAS.md](docs/HYPERSPACE-IDEAS.md) |
| The dial, the score, the pause screen, the loading screen, the title card, the tutorial | [docs/SCREENS.md](docs/SCREENS.md) |
| Lighting, the city, the road, the lens, the bike ladder, flyovers, rivers, palettes, riders | [docs/LOOK.md](docs/LOOK.md) |
| A new file or folder, or what a file does | [docs/CODE.md](docs/CODE.md) |
| Frame budget, quality ladder, perf report, benchmark, soak, z-fighting | [docs/PERFORMANCE.md](docs/PERFORMANCE.md) |
| A URL switch, a debug-panel slider, a frame script, a garage page | [docs/DEVELOPING.md](docs/DEVELOPING.md) |
| How to run it, or a new top-level doc | [README.md](README.md) |
| A performance report from someone else's computer | `perf-reports/`, made as [docs/OUTSIDE-REPORTS.md](docs/OUTSIDE-REPORTS.md) says |
| Screenshots and frames for a PR | the `frames-store` branch, by `scripts/push-frames.sh`; never `main` |
| How we work (deploys, tests, permissions, the register) | this file |
