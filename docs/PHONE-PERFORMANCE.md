# Phone performance plan

Night Factor is primarily a mobile game. Optimise for the time from opening the link to steering, and for smooth steering after ten minutes of play. Keep releasing music, effects and tuning throughout. The first experiment is small enough to remove in one commit.

## What counts as a win

Provisional targets for investigation, not promises.

| Device | Sustained play | 99th percentile frame interval |
| --- | ---: | ---: |
| Recent iPhone and Android | 60 fps | ≤25 ms |
| Older iPhone and inexpensive Android | 30 fps | ≤50 ms |

Start with Safari on an iPhone and Chrome on an inexpensive Android. Record model, OS, browser, refresh rate, battery saver and game revision. Use normal portrait play, sound on, then check landscape and a return from the background. Log taps that visibly lag, missed frames over 50 ms, quality changes and memory warnings. Compare runs at the same visual quality first. Repeat with the automatic ladder to see whether the gain buys better pictures.

For loading, measure cold navigation to an enabled Play button and the delay from tapping Play to the first steerable frame separately. Aim for two seconds to playable on a good connection, recording network conditions and excluding the player's wait. Repeat with a warm cache. Track peak memory during entry and after a restart against [the existing budgets](PERFORMANCE.md).

## Keep creative work independent

- Keep one simulation, input path, audio clock, camera, palettes and set of artistic controls. Never make a second copy of a tuning table. Compare seeded state and event order when changing scheduling.
- Use a short-lived branch and an opt-in URL per experiment. Keep the ordinary URL as the control. Lazy-load substantial new implementations so other players pay no download or warm-up cost. If a second renderer becomes worthwhile, make it consume the same state and controls.
- Rebase before comparison. When the art changes, regenerate both sides from the same revision. Store pairs on frames-store. Review moving footage as well as stills, especially spokes, glow, reflections and obstacle legibility.
- Promote one change at a time. Require a repeatable gain on a physical target phone, unchanged rules, no regressions in startup or memory, and visual approval. Remove failed experiments. Keep the existing renderer available until replacements have passed those checks.

## Experiments in order

1. **Wet road.** The reflection draws the city a second time. Try a smaller reflection texture with the same geometry, cadence, main resolution and HUD. If pixel savings do little, measure reflected bike draws and test simpler reflected meshes before reducing main-scene detail.
2. **Loading.** Use scripts/load-profile.cjs to separate transfer, JS, texture creation, shader compilation and first draw. Defer the largest measured late-only cost. Test immediate Play, replay and jumps to hyperspace. Warm every required program before its first visible use.
3. **Screen effects.** Measure scene, bloom, flare and lens separately. Try a smaller bloom chain first if it dominates. Preserve bright edges, beam colours and number readability. The lens already handles final output when enabled.
4. **City and formations.** Compare one bike with a large formation. Profile existing batches before merging more static parts by material or simplifying distant riders. Check joints, transformations, splits and crashes.
5. **Long rides.** Measure the live arches transition and settled starfield. Check for worker backlog, uploads, transparent overdraw and thermal slowdown. Consider a separate GPU implementation only if a measured bottleneck remains across scenes.

## The first three trials: on for everyone

Ed, 2026-12-13: "Merge and activate #415, #417 and #419 (not opt in)". The wet road at a third (#415), fewer lens reads on short streaks (#417) and asphalt relief from one sample (#419) are now the defaults, before measurements on a physical phone; the switches `?mirror=half`, `?streak=full` and `?asphalt=texture` bring each old behaviour back, so the device comparisons below are still possible (control = those switches, trial = the normal URL). Measurements: [PERFORMANCE](PERFORMANCE.md#the-three-trials-on-for-everyone-2026-12-13).

## First comparison

Use the same build with `?mirror=half` (the old wet road; the control since the trial went live) and at the normal URL (a third; `?mirror=third` still names it). The trial changes only the wet-road target from half to one third of each scene dimension. This removes about 56% of its pixels. It still submits the same objects. At quality levels without a wet-road pass there is no rendering benefit.

```sh
npm run build
node scripts/bench.cjs --dist dist --size phone --query 'palette=ink&mirror=half' --frames 12 --warm 3 --shots 10 --passes --label control
node scripts/bench.cjs --dist dist --size phone --query 'palette=ink' --frames 12 --warm 3 --shots 10 --passes --label third
```

Check the reported targets first. The phone preset now emulates touch, so the starting ratio is 1.5 on a 2× screen. Older bench runs used a fine pointer. Use `--size 390x844@2` for that historical comparison. The pass timings include synchronisation waits. SwiftShader is useful for repeatability and spotting mistakes, and cannot predict mobile GPU speed.

Use scripts/scene.cjs with `--size phone --final` for matched stills. Start with city, wall, fork and hyperspace, then cover the tutorial, large formations, rain, jumps, collisions, the starfield and the ending. For a device decision alternate control and trial, then reverse the order after cooling. Repeat three pairs per phone. Report individual results and the median, including any slower runs.
