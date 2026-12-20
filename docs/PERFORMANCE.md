# Performance

See the [phone performance plan](PHONE-PERFORMANCE.md) for device checks and experiment order. Its first three trials (the wet road at a third, fewer lens reads on short streaks, asphalt relief from one sample) are on for everyone since 2026-12-13 (Ed: "Merge and activate #415, #417 and #419 (not opt in)"); `?mirror=half`, `?streak=full` and `?asphalt=texture` bring back the old behaviour for comparison.

## Budgets and current measurements

The budgets the checks hold the game to, and where it stands. Measured on 2026-12-10 on `main` at fe3477c, in this cloud container (software rendering, so the times are a proxy for a real graphics chip); each row says how to measure it again.

| What | Budget | Now | Measured by |
| --- | --- | --- | --- |
| Graphics memory at load (as a phone) | 160 MB | 80 MB | `npm run mem` (`scripts/mem-check.cjs`, `BUDGET`) |
| JavaScript heap at load | 220 MB | 95 MB | `npm run mem` |
| 2D canvases at load | 44 MB | 30 MB | `npm run mem` |
| Shader programs at load | 140 | 114 | `npm run mem` |
| WebGL contexts | 1 | 1 | `npm run mem` |
| The speed check's city (step 120) | 1.6 × its baseline | 1.03 × (14.94 against 14.45 yardsticks; 768 draw calls, 318,993 triangles) | `node scripts/speed-check.cjs` ([below](#the-speed-check)) |
| The speed check's hyperspace (step 640) | 1.6 × its baseline | 1.11 × (12.36 against 11.16 yardsticks; 304 draw calls, 239,781 triangles, a quarter over the baseline's 159,130, so reported) | `node scripts/speed-check.cjs` |
| The bench's frame (`?seed=3&score=30&skip=800&quality=3`) | none | 693 draw calls, 294,469 triangles, 70 programs used (117 alive), 100 textures | `node scripts/bench.cjs` ([below](#the-bench)) |
| Obstacle models built in one frame | 4 ms | | `BUILD_BUDGET` in `src/render/obstacles.ts` |
| The quality ladder stepping down | under 45 frames a second over 90 frames, or under 30 over any 30 | | `src/render/qualityLadder.ts` ([below](#the-quality-ladder)) |
| The quality ladder stepping up | 10 s smooth: at least 55 a second, 95 in 100 frames under 25 ms, hardly any over 50 ms | | `src/render/qualityLadder.ts` |
| A load on Ed's laptop (Intel UHD) | none | 22.4 s (2026-12-10, after #284 and #286) | the load profile ([below](#eds-laptop-after-284-and-286-2026-12-10-224-s)) |

## The frame and the quality ladder

### Where each scene's frame goes (2026-12-20)

The overnight performance push (Ed, question 706): every era and scene measured at a phone setting and a desktop one, to find what to cut with nothing on the screen changed. `node scripts/scene-costs.cjs` (on the scene harness, 20 drawn frames a scene after its lead-in; `--draws` lists one frame's draws by pass and owner): **phone** 402x714 at 1.5x, quality 3; **q0** the same phone at 1x, quality 0 (no lens, no reflection); **desktop** 1280x720 at 2x, quality 3. `main` at 6e25794. Draws and triangles are all passes together and the same every run; the times are SwiftShader's in this container, a proxy for a graphics chip, and vary by a fifth from run to run (the desktop column and the last quarter of the phone columns ran beside other work, so read them as proportions); the GPU's are each pass timed between waits for the GPU, proportions only. Programs are those used in a frame (the harness compiles each at its first draw, without the warm-up). Garbage is the profile's garbage collection a frame, phone. Ranked by draws, the biggest JavaScript cost.

| scene | draws (phone · q0 · desktop) | triangles | programs | passes (framebuffer switches) | JavaScript ms, median (phone · q0 · desktop) | garbage ms | whole frame ms (phone · q0 · desktop) | GPU by pass, phone q3 (scene · reflection · bloom · lens) | JavaScript by part, phone (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| city's top end, 2^33 (33 riders) | 2312 · 1188 · 2312 | 978k · 546k | 71 | 19 · 15 | 35.6 · 33.8 · 30.6 | 0.51 | 558 · 255 · 1847 | 439.4 · 68.6 · 38.9 · 80.9 | three.js 24.38, uploadOnce 2.23, world 0.67, scoreDots 0.55 |
| the 2^20 convoy (20 riders) | 1892 · 978 · 1892 | 721k · 418k | 74 | 19 · 15 | 27.6 · 21.6 · 28.2 | 3.18 | 504 · 202 · 1907 | 340.1 · 61.4 · 41.3 · 76.8 | three.js 18.31, uploadOnce 1.96, world 0.54, view 0.37 |
| near the ceiling, 2^52 (the starfield, 52 figures) | 1320 · 1319 · 1321 | 586k · 586k | 56 | 15 · 15 | 23.4 · 33.1 · 47.2 | 0.12 | 351 · 236 · 1512 | 226.6 · – · 38 · 72.8 | three.js 14.83, uploadOnce 3.33, hyperspace 0.41, view 0.37 |
| a pack of ten 2s (1,024) | 1294 · 680 · 1292 | 542k · 328k | 72 | 19 · 15 | 22.3 · 16.2 · 29.3 | 0.2 | 394 · 156 · 1770 | 268.1 · 47 · 39.4 · 75.5 | three.js 15.6, uploadOnce 1.29, world 0.53, view 0.48 |
| city at 30, today's bikes (the bench) | 709 · 395 · 707 | 329k · 221k | 75 | 19 · 15 | 14.8 · 19.6 · 24 | 0.56 | 402 · 156 · 1732 | 252.5 · 31.8 · 38.3 · 75 | three.js 8.91, uploadOnce 0.65, view 0.55, world 0.54 |
| a cone column (two lanes) | 672 · 392 · 676 | 296k · 189k | 62 | 19 · 15 | 11.8 · 18.6 · 12.8 | 0.13 | 349 · 141 · 1719 | 206.7 · 33.8 · 40.3 · 71.3 | three.js 7.26, uploadOnce 0.74, view 0.53, world 0.27 |
| a giant mech | 657 · 355 · 658 | 269k · 175k | 66 | 19 · 15 | 11.2 · 15.2 · 17.7 | 0.06 | 345 · 142 · 1634 | 223.4 · 38.6 · 45.6 · 79.7 | three.js 6.76, view 0.58, uploadOnce 0.46, programShare 0.2 |
| city at 1,009, exo-bikes | 513 · 291 · 512 | 278k · 196k | 72 | 19 · 15 | 13.5 · 21.1 · 16.6 | 0 | 391 · 149 · 1682 | 270.3 · 31.6 · 47.9 · 95.2 | three.js 9.02, uploadOnce 0.68, world 0.57, view 0.43 |
| river, suspension bridge | 554 · 304 · 554 | 308k · 201k | 63 | 19 · 15 | 12.4 · 8.1 · 17.6 | 0 | 330 · 119 · 1586 | 206.8 · 31.1 · 38.1 · 76.2 | three.js 7.41, uploadOnce 0.68, view 0.4, pauseScene 0.35 |
| river, cable-stayed | 554 · 304 · 554 | 328k · 212k | 63 | 19 · 15 | 11.8 · 8.2 · 19 | 0 | 339 · 117 · 1531 | 252 · 39.2 · 50.5 · 97 | three.js 7.29, uploadOnce 0.7, view 0.41, world 0.32 |
| river, arches | 554 · 304 · 554 | 306k · 201k | 63 | 19 · 15 | 12.1 · 13.2 · 17.9 | 0.02 | 353 · 122 · 1448 | 265.9 · 35.4 · 53.7 · 97.8 | three.js 7.79, uploadOnce 0.68, view 0.62, scoreDots 0.24 |
| river, causeway | 552 · 303 · 552 | 295k · 197k | 63 | 19 · 15 | 10.6 · 11.6 · 14.7 | 0.02 | 316 · 135 · 1457 | 186.9 · 25.6 · 39.4 · 72.8 | three.js 6.74, uploadOnce 0.65, view 0.28, world 0.23 |
| river, truss | 552 · 303 · 552 | 308k · 202k | 63 | 19 · 15 | 13.9 · 8.3 · 24.8 | 1.78 | 330 · 134 · 1696 | 215.8 · 35 · 44 · 80.2 | three.js 8.69, uploadOnce 1.08, view 0.5, programShare 0.44 |
| a fork, split | 539 · 301 · 538 | 250k · 171k | 65 | 19 · 15 | 12.7 · 9.4 · 11.8 | 0.88 | 343 · 126 · 1569 | 270.9 · 24.3 · 41.1 · 85.5 | three.js 7.72, uploadOnce 0.66, world 0.48, geometryShare 0.34 |
| a broken deck | 531 · 297 · 528 | 282k · 202k | 67 | 19 · 15 | 11.6 · 9.3 · 20.9 | 0 | 357 · 128 · 1926 | 218.6 · 21.8 · 41.1 · 73.7 | three.js 8.37, uploadOnce 0.6, world 0.57, view 0.37 |
| mechs fighting (163) | 514 · 294 · 513 | 285k · 199k | 72 | 19 · 15 | 12.3 · 12.7 · 23.8 | 0.02 | 388 · 156 · 1894 | 270.1 · 29.4 · 37.4 · 72.4 | three.js 7.01, uploadOnce 0.56, world 0.53, programShare 0.44 |
| a market, inside | 509 · 278 · 508 | 428k · 255k | 64 | 19 · 15 | 10.4 · 9 · 10.7 | 0 | 414 · 176 · 1929 | 233 · 54.7 · 39.2 · 72.7 | three.js 5.9, uploadOnce 0.72, view 0.33, world 0.26 |
| hyperspace entered | 502 · 271 · 502 | 348k · 221k | 58 | 19 · 15 | 17.4 · 25.6 · 50.8 | 0.12 | 363 · 163 · 1919 | 222.4 · 44 · 39 · 72 | three.js 7.2, hyperspace 0.84, uploadOnce 0.62, view 0.47 |
| river, drawbridge | 424 · 230 · 423 | 263k · 179k | 59 | 19 · 15 | 10.3 · 9.2 · 20.6 | 0 | 319 · 112 · 1675 | 173.8 · 21.2 · 38 · 70.9 | three.js 6.26, uploadOnce 0.62, world 0.28, scoreDots 0.22 |
| city at 1,000,003, phase bikes | 366 · 216 · 366 | 246k · 180k | 72 | 19 · 15 | 10 · 10.7 · 20.8 | 0.09 | 401 · 168 · 1763 | 282 · 25.1 · 38.5 · 74.8 | three.js 5.66, world 0.44, uploadOnce 0.41, view 0.34 |
| city at 10,000,019, light bikes | 352 · 208 · 353 | 225k · 170k | 74 | 19 · 15 | 9.6 · 11.6 · 9.2 | 0 | 387 · 176 · 1707 | 261.2 · 21.7 · 39.5 · 77 | three.js 5.48, uploadOnce 0.63, world 0.45, scoreDots 0.41 |
| city at 10,007, hover bikes | 344 · 207 · 344 | 216k · 165k | 71 | 19 · 15 | 10.7 · 13.2 · 15.3 | 0.06 | 406 · 164 · 1803 | 287.3 · 23.4 · 38.6 · 74.5 | three.js 6.77, world 0.65, uploadOnce 0.43, view 0.34 |
| city at 1,000,000,007, starships | 330 · 198 · 330 | 226k · 170k | 72 | 19 · 15 | 11.2 · 19.8 · 13.2 | 0.14 | 428 · 189 · 1752 | 368.1 · 28.1 · 38.1 · 95.2 | three.js 6.65, view 0.63, uploadOnce 0.6, scoreDots 0.57 |
| hyperspace at 10^10 (arches) | 161 · 158 · 163 | 196k · 196k | 58 | 17 · 15 | 15.3 · 21.3 · 47.1 | 0 | 290 · 157 · 1520 | 254.8 · – · 37.5 · 71.2 | three.js 4.26, liquidCrystal 2.28, scoreDots 0.57, hyperspace 0.47 |
| hyperspace ridden | 134 · 133 · 134 | 192k · 192k | 50 | 15 · 15 | 6.6 · 12.5 · 14.8 | 0.01 | 276 · 144 · 1702 | 173.3 · – · 36.9 · 70.9 | three.js 3.45, hyperspace 0.6, view 0.26, uploadOnce 0.23 |
| the ending | 132 · 131 · 131 | 208k · 208k | 50 | 15 · 15 | 9.1 · 9.8 · 14.5 | 0.08 | 285 · 149 · 1441 | 187.5 · – · 36.2 · 72.7 | three.js 2.75, hyperspace 2.26, scoreDots 0.57, view 0.38 |
| the pause screen | 17 · 17 · 18 | 0k · 0k | 10 | 27 · 27 | 14.1 · 13.9 · 13.9 | 0.26 | 89 · 48 · 303 | – · – · – · – | sdfBody 7.16, three.js 3.33, riderBody 3.24, pauseScene 0.17 |

**Where the frame goes, and the biggest wins** (ranked):

1. **The riders' draws.** Each rider is about 65 draws and is drawn twice (the scene and its reflection): 1,572 of 2,312 draws at the city's top end, 880 of 1,320 at the starfield's 52 figures, 258 of 709 in the bench's city. three.js's own per-draw JavaScript (setProgram, uniform uploads, renderBufferDirect) is 60 to 70% of the frame's JavaScript everywhere, 24 ms of 36 at 2^33 on the phone. Cutting the count needs a rider's parts instanced or merged across riders, which computes each vertex's place another way and moves the last bit of some pixels (as the lamps did, question 676): not byte-identical, so a "for Ed" question, not done overnight.
2. **The scene pass on the GPU**: 55 to 75% of the GPU's frame in every scene (the city's towers, road and riders, lit by the headlights and lamps); the lens 15 to 25% at quality 3, the bloom about 10%, the reflection 5 to 15% (up to 20% with a big pack). The lens and the bloom are full-screen and cannot be cut without changing the picture.
3. **The city drawn while sunk in hyperspace**: in hyperspace the city's towers, road, barriers, lamps, footbridges and gantries are still drawn, sunk 80 m and every fragment thrown away: about 90 of the 134 draws a frame (all of them hidden at once leave the picture the same). What can be shown to draw nothing is left out (see below): 18 draws and 11% of the triangles. The towers and the road are rewritten in place (their bounds are stale, so they cannot be judged by them) and the lamps' glows add to the frame's alpha (which the lens reads): left out, they would need the city to say where its towers are, a larger change.
4. **The jacket number looked up again**: the number on each rider's back, see-through and two-sided, made three.js look its program up again four times a rider a frame (its parameters worked out, its cache key joined): 80 look-ups and about 400 kB of garbage a frame for the 2^20 convoy, the 3 ms of garbage collection there. Two one-sided meshes now (see below).
5. **The matrix walk** (`uploadOnce.ts`'s `skipHidden`, `updateMatrix` and `updateMatrixWorld`): 2 to 3.3 ms a frame with a big pack or the starfield's figures, half of it `updateMatrix`'s check of each object's place. Already cut twice (question 665); what is left is the walk itself.
6. **programShare's hook at every draw**: two WeakSet lookups a draw, 0.4 to 0.6 ms a frame at 2,300 draws. Skipped for an object already evened out (see below).
7. **Smaller**: the High Score's dot matrix at the peak (`scoreDots`, 0.3 to 0.6 ms: its flames redrawn 30 times a second, as designed); the liquid crystals' tiles made in the first second of hyperspace above ten billion (`liquidCrystal`, 2.3 ms a frame for about 2 s, a stutter-free build; making them behind the loading screen would show the finished tiles from the first frame, a change to the picture: for Ed); the pause screen's riders sculpted in steps (`sdfBody`, `riderBody`, 10 ms a frame on the phone for the first seconds of a pause, already in steps of 2 ms on a real clock).

**Cut overnight, every frame byte-identical** (`scripts/scene.cjs` frames before and after, the same to the last bit):

- **programShare's hook**: runs again for an object only when its material or shape is another than last time (#580). At 2,312 draws, the hook's own time 0.38 to 0.57 → 0.11 to 0.13 ms a frame (bench `--profile`, two runs each).
- **The jacket number's plate as two one-sided meshes** (`jacketPlate` in `src/render/jacket.ts`, #582): its back faces, and a child on the same shape for its front faces, drawn in the same order with the same two programs; no program look-ups (the convoy's 80 a frame → 0).
- **What has sunk wholly into the void, left out of the scene pass** (`src/render/voidCull.ts`, #585): a mesh whose material draws nothing there (its fragments discarded, or see-through with the normal blend and no depth written), culled by three.js by its bounds, and whose bounds lie 2 m inside the void's zone, the void whole, is hidden for the scene pass and shown again straight after. Hyperspace at ten billion: 128 → 110 draws, 193k → 173k triangles; the frame's times within SwiftShader's spread. A first version that trusted every mesh's bounds hid the towers coming back at the strip's end: the frames caught it.
- **The jacket's measure**: the convoy's frame JavaScript 45.0 → 33.9 and 34.8 → 26.2 ms median (bench `--profile`, two runs each), three.js's own time a quarter less.

To measure again: `node scripts/scene-costs.cjs --json out.json --md out.md` (about an hour for all three settings; `--only city-today,fork --sizes phone` for a few).

### Where a frame's draw calls go

**Performance.** Most of a frame's draw calls are the bikes (yours and the enemy riders), each built from about seventy parts and drawn twice (the scene and its reflection). Inside a bike's armour, jacket, upper arms, forearms and head nothing moves, so each is drawn as one mesh per material (the forearm hinges at the elbow so the hands stay on the grips: `src/render/armIK.ts`; that cost 2 more draw calls a bike, 4 on the phase bikes, light bikes and starships, whose sleeves carry light on both halves, and took the bench's frame from 833 to 853 draw calls, triangles and shader programs unchanged); the laser lines' halo on the machines of light ([LOOK](LOOK.md#the-bikes), `laserHalo`) is one more draw call a phase bike, light bike or starship and 120 to 500 more triangles (the garage's `?eras&measure`: a light bike 35 to 36 draw calls, a starship 31 to 32), in a program the bike already uses, so no shader program is added, and the frame's parts too while the bike is whole (it flies apart part by part when it changes); the wheels stay as they are, because their hair-thin spokes would sparkle differently. Lamp poles, gantries and footbridges are merged the same way (`src/render/batch.ts`). A side road's surface is a sheet much wider than its road, so each frame the cells of the sheet wholly off the road are left out of what is drawn: its shader would light them only to throw them away. The lens pass finishes with the tone mapping and encoding for the screen, so there is no separate output pass while it is on.

### The CPU cost of a draw (question 665 (c), 2026-12-15)

Ed (2026-12-15): "we should keep doing optimisations until it runs well" (a steady 60 fps on his Intel UHD at his size), and of question 665, "All three now". His laptop's report (issue #494, suspect 5): the frame's JavaScript took 11 to 36 ms on the Intel against 8 ms on the RTX, the same CPU, and its profile was three.js's program switches and uniform uploads (`setValueV4fArray`, `setValueV2fArray`), then `updateMatrixWorld`. Performance only: nothing drawn changes.

- **What was sent** (`node scripts/gl-calls.cjs`, which counts each drawn frame's WebGL calls on the scene harness): in the city, per frame, 736 draws, 241 program switches, 4,291 uniform calls carrying **703 kB**. Of that, the hyperspace twist table (`uTwist`, 50 vec4, and `uTwistBow`, 50 vec2, bend.ts) was 487 kB, sent 415 times a frame, though the twist is off in the city and the table the same all frame; the headlights' four tables (`uHeadPos`, `uHeadDir`, `uHeadRight`, `uHeadCol`) 87 kB, 115 times each. three.js uploads every uniform of a material whenever the material drawn changes, and never checks an array against what the program already holds (it also copies an array of vectors into a buffer each time).
- **Uploaded once per program per render** (`src/render/uploadOnce.ts` `uploadOnce`, `trackRenderer`): a shared table answers three.js's `needsUpdate` true the first time a program draws in a render (each pass is a render) and false after, so each program gets it once; and never while its shaders do not read it (the twist off; no headlight on; no one fighting, for the duel table). Only while a tracked renderer (the game's, the pause riders') is rendering; any other uploads as before.
- **Hidden things skip the matrix walk** (`skipHidden`): three.js walked all 1,520 objects of the scene each frame, 887 of them hidden (pooled obstacles and impact effects, parts a model or a bike keeps hidden). Each frame, before drawing, an object is walked only while it is visible (`matrixWorldAutoUpdate`), and one shown again is walked whole that frame. The walk: 1,519 objects → 581.
- **After** (city): uniform uploads 703 → **150 kB** a frame (hyperspace 537 → 165, a fight 593 → 122), uniform calls 4,291 → 3,113; draws and program switches as they were (736 and 241: not yet cut, below). On the bench's real clock (`--real-budgets --profile`, two runs each, main → this): the frame's JavaScript median 15.2 → 10.3 and 11.1 → 9.2 ms, p95 24.6 → 17.8 and 17.6 → 13.9, p99 24.5 → 17.3 (second run); three.js's own time 11.3 → 7.2 and 8.4 → 6.0 ms. The software renderer's runs vary by a third from run to run; the direction held in both.
- **Not a pixel changed:** `scripts/scene.cjs` frames byte-identical to main's at the city, a fork, hyperspace, a fight (roadside mech pairs at 163), the pause screen, a wall and a river, phone and desktop, drawn only at the shots and drawn every frame (34 frames).
- **Not done yet:** the program switches (241 a frame for 736 draws; three.js already sorts opaque things by program, the rest are see-through things sorted by distance, where a change of order could change pixels) and the draw count itself (instancing or merging repeated meshes). The laptop checks this on the Intel through issue #494.

### The street lamps drawn instanced (question 676, 2026-12-15)

Ed (2026-12-15, question 676, whether pixels may differ to cut draws): "Yes, ≤1 shade is fine". Every lamp's pole and arm, and its head, are now drawn at once, one instanced draw a side for each (`lampPoles`, `lampHeads` in `src/render/world.ts`; they were a draw each per post, about 32 a pass). Each lamp's post keeps its place, lean, missing and taken-away states as before (`dressLamp`, `updateLamp`), and `lampToInstances` copies them each frame: lamp i is instance i, a hidden one scaled to nothing; a head's colour (its brightness, a dead lamp's dark glass) is its instance's colour on a white material. The near and far fades are the lamps' own (by each pixel's place, so per instance). The halos (sprites, which three.js cannot instance) and the pools on the road (laid on the road by each one's own middle) are drawn as before.

- **Draws** (`scripts/gl-calls.cjs`, all passes): city 752 → 696, a fight 562 → 503; uniform calls 3,191 → 3,038 and 2,566 → 2,405; program switches as they were (245, 214). Shader programs: 114 at load, as before (the instanced lamps' programs took the place of the posts' own); none more in play than on main.
- **Pixels:** of 30 frames (city, fork, hyperspace, wall at phone and desktop, a fight), 23 byte-identical; the other 7 differ in 1 to 3 pixels each (at most 0.001% of the frame), on the edge of a thin pole far off: the pole's place is now computed by the instance's matrix on the graphics card rather than by its own matrix, which moves its edge by a hair, and a pixel on the edge goes from pole to background or back. Such a pixel can differ by more than a shade (up to 49 of 255) though the frame is otherwise the same: no merge or instancing can avoid it. Measured with `scripts/pixdiff.cjs`-style statistics (largest difference, how many pixels).
- **Not instanced:** the bikes (no two parts of a bike share a material and stay rigid together: a probe of every pair over 120 frames found none; the rider's limbs, head and body all move), the obstacles (each its own model), the halos and the pools (above), and the gantries, signs and barriers, which are a few draws each.

### Draws, program switches and the matrix walk (question 665 (c), the second round, 2026-12-15)

After #498 the laptop measured on the Intel (issue #494, REPORT 2): the frame's JavaScript 42.6 → 8.6 ms median, uniforms 334 → 21.5 kB; and per frame 276 draws, 100 program switches, 210 vertex-array binds, 1,259 uniform calls (579 of them `uniformMatrix4fv`), three.js's render internals 6.9 ms, `updateMatrixWorld` 1.2 ms. Ed (2026-12-15): "we should keep doing optimisations until it runs well". Asked: fewer draws, fewer program switches, static matrices, every frame byte-identical.

- **The matrix walk** (done; `src/render/uploadOnce.ts` `installMatrixSkips`, with the first tracked renderer):
  - **A matrix recomposed only when its object moved.** three.js's `updateMatrix` composes position, rotation and scale into a matrix every frame for every object; when none of them (nor its pivot) changed, the matrix is the very one it was, so it is left, and its world matrix not marked for recomputing on its account. A probe of every visible object's local place over 120 frames in the city and a fight: about 400 of the 580 drawn never moved in their parent (a model's parts, the lamps', gantries' and strips' pieces, the bikes' rigid parts). No part has to be marked static by hand: parts that do move (a mech's parts as it falls, wheels, lamps) recompose as they always did.
  - **A hidden branch really skipped.** This three.js walks every child whatever its `matrixWorldAutoUpdate` (the flag spares only the object's own multiply), so #498's `skipHidden` saved less than it seemed. Now, while a tracked renderer renders, a branch `skipHidden` marked hidden is not walked at all; outside a render (a model baked, batch.ts, wreckRest.ts) every child is walked as before.
  - **A world matrix computed outside the walk passes its change down** (question 684, Ed, 2026-12-16: "Yes, fix and merge"). Ed's report: on his iPhone at 0.6x (seed 12500) the riders of light did not show after the hyperspace entry, only their glow and beam. Bisected on his replay with the scene harness, every frame drawn through the entry (`--draw all`, `replaylead=12`; a short replay builds the riders fresh and hides it): #504 (96126148) draws them, #505 (a94996db, these matrix skips) does not, at 0.6x and at 1x alike. The cause: three.js's `updateWorldMatrix(x, false)`, which `Box3.setFromObject` calls on each node in turn (lightSmear.ts measures every rider so each frame, as do the figure era's colour split and the departing riders' box in view.ts), recomputes a node and clears its flag without telling its children. Before #505 every child's `updateMatrix` marked it anyway each frame; after, a light figure's meshes, which never move within it, kept the world matrix of their first frame of gathering (about 0.04 tall), and the frame's walk, finding the figure's flag cleared, passed nothing down. Now `installMatrixSkips` patches `updateWorldMatrix` too: a node recomputed without its children marks them for recomputing, and its own flag is cleared only when its world matrix was computed (not while `skipHidden` has it hidden). It costs a few flags a frame (the children of the nodes recomputed outside the walk). Tested in `test/uploadOnce.test.ts`.
  - **Measured** (bench `--real-budgets --profile`, two runs each, main → this): `updateMatrixWorld` and `updateMatrix` together 0.62 → 0.39 and 0.64 → 0.40 ms a frame (about 35% less); the frame's JavaScript median 14.1 → 13.7 and 12.5 → 14.5 ms (p95 20.0 → 18.9 and 18.5 → 20.6, p99 27.9 → 30.4 and 29.8 → 37.0): the saving is under the software renderer's run-to-run spread of about ±2 ms; the Intel, where the walk took 1.2 ms, is the real test.
- **Program switches** (measured, not changed): `scripts/gl-calls.cjs` now gives each frame's least possible switches (each render's distinct programs, `programFloor`) and the switches among see-through draws (`blendedSwitches`). City (every pass): 245 switches against a floor of 121, 99 of them among see-through draws, whose order is by distance and cannot change without changing pixels; about 25 come from opaque draws in different `renderOrder` groups interleaving (the decals, a road's pieces), whose order matters where surfaces lie at the same depth. three.js already sorts the opaque ones by program within a group. So with every frame byte-identical there are only about 25 switches a frame to gain.
- **Draws** (not changed): the city's draws are the bikes (127 a pass), the obstacles (75), the lamp posts and halos (33 + 33), the blocks (19), the strips (22). Merging or instancing them changes how each vertex's place is computed (a transform baked into the geometry, or applied in the shader), and so the last bit of some pixels: not byte-identical. Cutting draws needs that allowed (pixels within a least-significant bit, by `scripts/pixdiff.cjs`), and the see-through halos' order would change too.

### Fewer lens reads on short streaks (on since 2026-12-13; `?streak=full` for the old five reads)

With the lens enabled (quality 3; quality 2 or 3 before question 657) and depth of field off, the lens reads three colour channels at five positions along the streak. The first green sample reuses the centre read. The adaptive streak (the default since 2026-12-13; `?streak=full` turns it off) samples each channel once where there is no streak. For a streak up to three render pixels long, it takes the start, middle and end, counting the middle twice. This keeps the same total weight, centre and variance along the streak with nine scene reads instead of fifteen. Longer streaks keep all five positions. A trial with three positions everywhere broke up thin neon at the edges. The bloom, flares, floating-number protection, grain and tone mapping stay in place.

The URL selects the shader source once when the pass is made. Turning depth of field on still uses the original five disc taps in the same program. Lower quality levels skip the lens as before. `?streak=full` keeps the five-position streak.

To compare, use the touch preset from #415 and `scripts/bench.cjs --size phone --frames 9 --warm 2 --passes --query 'score=32&skip=800&palette=ink'`. Repeat with `&streak=full` (the old behaviour) and separately with `&plain` (the existing bike material control). Compare the lens medians separately from whole frames. Use `--ablate` to redraw one city frame with groups hidden. This includes geometry, overdraw, changes to what is visible behind a group and its shading. The savings cannot be added. The headlight row hides only the cones.

### Asphalt relief from one sample (on since 2026-12-13; `?asphalt=texture` for the old reads)

The gradient asphalt (the default since 2026-12-13; `?asphalt=texture` turns it off) changes how the main and side roads catch the light. The colour and bump maps use the same repeating asphalt texture. Normally Three.js reads it once for colour and three more times for height differences. The trial takes the screen-space derivatives of the first sample's height, before the lane paint and road-edge discards, and feeds them into the same normal calculation. `?asphalt=texture` retains the original forward differences. The choice is fixed when the world is built, before warm-up.

Adjacent pixels can now share an estimate of the slope. Check texture grain and moving highlights under headlights, along lane edges and on raised forks. The shoulder of the main sheet is still drawn where it fills gaps beside the lanes. Side roads already omit cells outside their footprint. Neither the geometry nor the wet reflection target changes.

Compare the touch preset from #415 with `scripts/bench.cjs --dist dist --size phone --query 'score=32&skip=800&palette=ink' --frames 9 --warm 2 --passes`, then append `&asphalt=texture` (the old behaviour) to the query. Compare the scene pass separately from the reflection and post-processing. For visual checks use `scripts/scene.cjs --scene fork --query 'fork=splitup&autopilot' --size phone --final --shots 275,345,420` in both modes.

At 585×1266 in Chromium with SwiftShader, the five-bike city scene took 895 → 798 ms and the whole frame including pass waits took 1,324 → 1,234 ms (30 samples). The seven separately timed frames gave 1,391 → 1,326 ms. Both submitted 918 draws and 381,713 triangles at the median. These are software timings. (Measured while it was an opt-in trial; Ed made it the default on 2026-12-13 before real-phone measurements.) With `fork=splitup`, score 30 takes the lower branch. Use score 10 to ride up instead.

### The three trials on for everyone (2026-12-13)

Ed, 2026-12-13: "Merge and activate #415, #417 and #419 (not opt in)". The wet-road target is a third of each scene dimension (`look.mirrorScale`), the lens takes fewer reads on short streaks (`look.adaptiveStreak`) and the asphalt's relief comes from one sample (`look.asphaltGradient`). Each is chosen when its pass or the world is built, before `View.warmUp`, so the warm-up compiles the programs that are drawn and none is compiled in play; the switches back (`?mirror=half`, `?streak=full`, `?asphalt=texture`) are read in the same place.

`node scripts/bench.cjs --size phone --passes` (390×844 at 2×, touch; SwiftShader, so a proxy), the old behaviour against the new:

| | old (`?mirror=half&streak=full&asphalt=texture`, = main before) | new (default) |
| --- | ---: | ---: |
| whole frame, median | 615 ms | 477 ms |
| scene pass | 464 ms | 370 ms |
| reflection pass | 35.7 ms | 27.9 ms |
| lens pass | 80.1 ms | 70.7 ms |
| bloom pass | 44.1 ms | 45.7 ms |
| programs used / alive | 73 / 120 | 73 / 120 |

`npm run mem`: 118 shader programs at load either way (budget 140); graphics memory 59 MB, against 62 MB with the old behaviour.

### The quality ladder

**The quality ladder** (Ed, 2026-12-07; `src/render/qualityLadder.ts`). The graphics quality is a ladder of nine levels (six until question 665 added three below 1x: below), cheapest first: *1x, no lens or reflection, light bloom*; *1.5x, no lens or reflection, light bloom*; *1.5x, no lens, light bloom*; *1.5x, everything, light bloom*; *1.5x, everything*; *2x, everything* ("1.5x" is the pixel ratio; "reflection" the wet-road reflection; "lens" the lens pass with its grain, colour fringe, edge streak and flares; "light bloom" the bloom from quarter resolution instead of half).

Each step down gives up what shows least for what it saves: 2x over 1.5x is hard to see on a small screen, so it goes first; then the bloom's sharpness, then the lens, then the reflection; and 1x, which shows most on a phone's sharp screen, goes last.

**Reordered for weak GPUs** (Ed, 2026-12-15, question 657, fix 4). On his laptop's Intel graphics at a 3840×2160 canvas the passes took (median GPU time) scene 44.7 ms, bloom 21.1, lens 13.1, reflection 7.1, flare 2.6 (on its RTX 4060: 7.5, 1.3, 2.1, 2.7, 0.4), yet the ladder gave up the reflection first, the cheapest of the three since it went to a third of the size (2026-12-13). Now the first effect step is **light bloom** (`look.bloomLite`: the bloom's buffers from quarter resolution, so its blurs work on a quarter of the pixels; the glows a little softer, the flare streak a little dimmer), kept on every level below; then the **lens** goes, before the **reflection** (`look.quality` 2 is now *no lens*, the reflection kept; 1 *no lens or reflection*). Measured on SwiftShader at 1280×720 and 1.5 (a proxy: software rendering, every pass far slower than any GPU, but the shares similar), the bench's frame, median ms:

| | reflection | bloom | lens (or plain output) | whole frame |
| --- | ---: | ---: | ---: | ---: |
| everything (before: the top two levels) | 46.6 | 107.0 | 197.0 | 927.7 |
| everything, light bloom | 38.9 | 38.0 | 167.5 | 782.9 |
| no lens, light bloom | 42.9 | 39.8 | 29.6 | 664.8 |
| no lens or reflection, light bloom | 0.3 | 38.7 | 28.8 | 546.1 |

Before, the first effect step (no reflection) saved about the reflection's 47 ms; light bloom saves about 145 ms, and each step after it about 120 ms. What a real weak GPU saves at each step is not measured here: SwiftShader's costs scale with pixels and instructions, a GPU's with fill rate, bandwidth and its own bottlenecks; the order follows Ed's Intel measurements. `?bloom=lite` and `?bloom=full` pin the bloom (with the quality pinned) for comparison.

A screen with fewer pixels than a level asks for has that level capped (a desktop at 1x has three levels). Phones and tablets (a coarse pointer) start at *1.5x, everything*, desktops at the top.

If the middle frame (the median) of 90 frames is slower than 1/45 s (of 45 just after stepping up, so a level that proves too much goes quickly; or slower than 1/30 s over any 30), it steps **down** one level.

After 10 s **smooth** (the median frame at least 55 a second, three in four under 25 ms, and no more than 15% over 50 ms) it tries the level **up**; a level that had to be left is not tried again for 20 s, then 40, 80 and so on up to 10 minutes (the **back-off**).

Only real frame times count: nothing until 2 s after the loading screen has gone, nothing during the warm-up, nothing in slow motion or a hit-stop, and nothing across a pause, a hidden tab or lost graphics; for a second after a change nothing is judged. `?quality=3` pins the quality and stops it.

**The ladder judges play** (Ed, 2026-12-15, question 657; `src/render/qualityHold.ts`, `test/qualityHold.test.ts`). On Ed's laptop (Intel graphics, 2560×1440 at 1.5) the game ran at 6 to 8 frames a second for 40 to 60 s after Play with no step down, the hold reading on the whole time; on the title card the ladder had stepped down within 6 s. Two safeguards, and one fault fixed:
- A **beat's hold** (a hit-stop, slow motion) lets go after 4 s of real time on end (`HOLD_MAX`): the longest real beat, the wipeout's slow motion and hit-stop, is about 1.6 s, so one that outlasts it is stuck and the device is judged again. The warm-up holds for as long as it lasts (its frames are slow on purpose).
- A hit-stop and slow motion **count down in real time** (`beatElapsed`), never backwards: they counted down by the game's step, capped at 0.1 s a frame, so on a slow device a beat held the ladder several times its length (at 2 frames a second a 1.4 s slow motion held it for 7 s). At 60 frames a second nothing changes.
- **A device too slow to draw two frames a second is judged**: every gap of half a second or more was taken for a pause and skipped, so such a device was never judged and never stepped down (SwiftShader at 2560×1440 and 1.5, 0.4 frames a second, stayed at the top for minutes). Now a long gap is left out only just after a pause, a hidden tab or lost graphics (`markFrameGap`), and a long gap that is judged counts as 250 ms (`LONG_COUNTS`), so one hitch on a smooth device cannot carry a block over the line on its own. On a real clock that device now steps down after its first 30 frames.

What held Ed's ride turned out to be the test itself (the coordinator, from Ed's laptop session, 2026-12-15): its scripts started straight in play, so the Space they sent to press Play paused the game. Run with the real flow, the ladder steps down in play, before and after the change; the safeguards above stay, as the fixes for very slow devices are right.

**The GPU's load, not the CPU's hitches** (Ed, 2026-12-15, question 657). On the laptop's RTX 4060, which draws the bench's frame in about 16 ms, the ladder fell to the bottom within about 8 s and never climbed back in a minute: the judged means (40 to 58 ms, 95th percentile 55 to 178 ms) came from the JavaScript stutters early in a ride (number changes rebuilding bikes and riders), which no lower quality helps. The decisions are now on the **median** frame (down: of the block; up: the median and the third quartile, with up to 15% of frames over 50 ms allowed), so a fast GPU with a 100 ms hitch every tenth frame stays at the top and climbs back to it, while a steadily slow GPU raises the median and steps down as before, and a very slow one too (`test/qualityLadder.test.ts`). A level that proves too much after stepping up is still caught by the shorter blocks that follow. Not checked: a real-clock run on the RTX (SwiftShader cannot be a fast GPU), nor whether the laptop's built-in screen, driven by the Intel chip, slowed the RTX's frames.

**Below 1x** (Ed, 2026-12-15, question 665: "All three now", part (a)). On his laptop's Intel graphics at 2505x1343 CSS (1.5x) the frame is bound by the pixels drawn (issue #494, report 1, measured with the GPU's timer queries on a real clock): about 9 ms of the GPU a million pixels, with a floor of 3 to 4 ms. The bottom level, 1x, draws 3.36 million: 30 ms. So three levels now sit below it, at quality 0 with the light bloom: the picture drawn at 0.85, 0.75 and 0.6 of the window's CSS pixels (`LADDER` in `src/render/qualityLadder.ts`; the renderer's pixel ratio below 1). The browser stretches the canvas to the window, and the output pass sharpens the picture as it draws it (a contrast-adaptive sharpen, `SHARPEN_GLSL` in `src/render/view.ts`, `look.upscaleSharpen` 0.6). That's four more texture reads a pixel at the smaller size, in the pass that runs anyway. Its uniform is 0 at 1x and above, and the program is the same at every level: compiled at load, no new pass, no new program (112 alive, as before).

- **The ladder reaches them on its own**, by the same rules as every level (#490's medians, #485's judging of play only). It never starts below 1x. A phone at 58 frames a second at 0.6x climbs back one level per smooth stretch.
- **On the model of Ed's Intel** (`test/qualityLadder.test.ts`): 1x is 33 ms and 0.85x 25 ms (too slow, a median over 1/45 s), and 0.75x is 20 ms. At 0.75x the ladder holds: about 50 frames a second, neither too slow to step down nor smooth enough to step up. 0.6x would be about 14 ms, but the ladder only goes there if 0.75x proves too slow; 60 frames a second on that machine is the remaining work of question 665's parts (b) and (c).
- `?scale=0.75` pins a level and `&sharpen=0` turns the sharpening off ([DEVELOPING](DEVELOPING.md)).

Measured on the software renderer (SwiftShader, this container; not a real GPU) at 2505x1343@1.5, `bench.cjs --auto --passes --frames 150 --query "scale=..."`, median ms per frame:

| level | scene | bloom | output | whole frame | share of 1x |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1x | 822 | 59 | 45 | 771 | 1.00 |
| 0.85x | 611 | 43 | 81 | 629 | 0.82 |
| 0.75x | 515 | 35 | 65 | 524 | 0.68 |
| 0.6x | 340 | 22 | 41 | 358 | 0.46 |
| 0.6x, not sharpened | 337 | 22 | 17 | 317 | 0.41 |

The scene and bloom fall with the pixels, as on the Intel. The sharpening makes the output pass about 2.4 times as dear at the same size: on the Intel, where the plain output pass was 3.5 to 4 ms at 1x, that is perhaps 1 to 2 ms more at 0.6x. That's a guess; the laptop will measure it through issue #494.

**It remembers the level a device held** (after the laptop's report 4, issue #494). On Intel graphics every visit started at the top (1.5x with everything, 90 to 100 ms of the GPU) and took about 27 s and 7 steps to reach 0.6x, so the first half minute ran at 5 to 30 frames a second. Now a level held for `heldFor` (10 s of judged play) is written to localStorage under the graphics renderer's name and the screen's size and sharpness (`src/render/qualityMemory.ts`). The next visit starts there if that is below where it would start, and never above it; then it climbs or steps down as ever, with #485's play-only judging and #490's medians. Another GPU or another monitor has another key, and starts afresh. Storage refused or full: it starts as before. A pinned `?quality=` or `?scale=` neither reads nor writes it.

**A first visit starts where a quick test says** (Ed, 2026-12-16, question 682: "Quick test at load"; the laptop's report 6 in issue #494: with nothing remembered, the Intel chip on its built-in panel started at the top, 2x with everything, ran at 5 frames a second for 3 s and about 28 for the first 15 s, and took 19 s to reach 1x, where it held 60). With no level remembered for this device and the ladder on, the loading screen's last phase, *start test*, draws the scene at the top level and at 1x, three frames each (the first settles the new size and is not timed; `View.testStart`), timing the other two on the graphics card with `EXT_disjoint_timer_query_webgl2` (read only once answered, a frame at a time) or, without it, as whole frames waited for. Each level's cost is then read off a line through the two, by its pixels times what a pixel costs at that level (the lens with the light bloom 16% more, the full bloom 29%, the reflection 4%: report 1), and the ladder starts at the highest level that fits **12 ms of the GPU** (15 ms for whole frames): 60 frames a second with room to spare (`chooseStart` in `src/render/startProbe.ts`; `test/startProbe.test.ts`). On report 6's figures (1x 5.6 ms, the top about 35) it starts at 1x; a GPU whose top level takes 12 ms or less starts at the top. Then the ladder judges play as ever and climbs if it can. A device with a level remembered skips the test. `battlebike.startTest` gives the levels timed, the level chosen and how long it took.
  - What it adds to the load: on SwiftShader at 1280x720 (a software renderer, no timer queries, 160 to 300 ms a frame), 1.4 s, its worst loading-screen frame 293 ms (a frame is yielded to the loading screen after each draw). On a real GPU it is six frames and a few waits for the timer: estimated 0.2 to 0.4 s on the Intel chip (three frames at its top level, about 35 ms each), less on a fast GPU. Not measured on a real GPU here.
  - A GPU on the edge (the RTX 4060 on Ed's 4K monitor took about 14 ms at its top level, report 1) starts one level below the top and climbs after its first 10 s smooth.

**A failed climb is not tried again and again** (Ed, 2026-12-16, question 682; report 6: at 1x the Intel chip tried 1.5x every 25 to 45 s, failed every time within 2 to 4.5 s, and those were its worst windows, 53 to 59 frames a second with a 1% low of 21 to 26). A level the ladder has had to leave waits `backOffMs` (now 60 s, was 20 s) before it is tried again, doubling each time, up to 10 minutes; one left twice in a visit is not tried again in that visit (`triesPerVisit`). A step down from a level it climbed to before holding it is a **failed climb**, remembered per level under the device's key (`…|climbs`; `rememberFailedClimb` in `src/render/qualityMemory.ts`): on the next visit that level's first try waits the back-off it has earned (one failure 60 s, two 120 s, and so on). A level held clears its count (`test/qualityLadder.test.ts`, `test/qualityMemory.test.ts`).

**No light bloom on iPhones, iPads and Safari** (Ed, 2026-12-20, question 710: "Drop them now"). There the ladder is 1x, 1.5x with no lens or reflection, 1.5x with no lens, 1.5x with everything, 2x, every step with the full bloom (`ladderFor(…, false)`, `look.ladderLiteBloom`, set from the browser in `main.ts`). Taken in turn on Ed's iPhone (`?levelcycle` on 801d14e), 1.5x with everything and light bloom took a median 33 ms a frame and 1.5x with no lens and light bloom 33 ms, against 19 ms for 1.5x with everything at full bloom. Measured by pixels, light bloom is the cheaper one (the bench, SwiftShader: the bloom pass 14.5 ms against 36.4 ms, the rest of the frame the same), so the likeliest cause is the phone settling at every second refresh with its clocks lowered: both slow levels sat at exactly 33.0 ms, and their JavaScript took 7 ms against 4. That is an inference, not a measurement. Other devices keep the light-bloom steps (Ed's Intel laptop, question 657). A level remembered with light bloom from before (`qualityMemory.ts`) starts at the same sharpness and quality with the full bloom. `?applebloom=lite` brings the light-bloom steps back on Apple devices. Tests: `test/qualityLadder.test.ts`, `test/qualityMemory.test.ts`.

**Frames that miss a clean 60 count too** (Ed, 2026-12-16, question 685: "All, ladder first"; the laptop's report 7 in issue #494: on the Intel chip's built-in panel, 120 Hz, the top level ran at 51 to 62 frames a second for 3 minutes, its median frame 16.7 ms while 10 to 34% of frames took a third refresh, 25 ms, with 1% lows about 30; #490's median rule never saw them). A frame over 20 ms and up to 50 ms (`missedMs`, `hitchMs`) missed a refresh at 60: on a 120 Hz panel it is the 25 ms frame, on a 60 Hz screen the 33 ms one. Frames over 50 ms are the CPU's hitches and stay with #490's rule (`smoothLongShare`), so a fast GPU with a hitch every tenth frame still climbs. In `src/render/qualityLadder.ts`:
- **Down:** more than 20% (`missedDown`) of the last 300 frames (about 5 s; `missedWindow`) missed, or of the last 120 just after a climb (`missedTrialWindow`), steps down a level.
- **Up:** a climb needs, besides #490's median and third quartile, at most 8% (`missedUp`) of the smooth stretch's frames missed.
- **Why these:** report 7's 15 s windows at the top level missed 8 to 34% of frames, 22.5% over the 3 minutes: the 51 to 55 frames-a-second windows 20 to 34%, the 61-frame windows 8 to 10.5%. A level missing more than a fifth is not a clean 60 and is left (on report 7 it would step down to 1.25x with the light bloom within the first window it ran so); one missing a twelfth or less is clean enough to climb to the next. Between the two it stays where it is, and a climb that fails is backed off and tried at most twice a visit (#514), so it cannot swing. A single hitch is one frame in 300, nothing.
- Steady frames just over 20 ms (about 50 frames a second, the model of Ed's Intel at 2505x1343 at 0.75x) now step down to the level that makes 60 (0.6x there), where #490 held them.
- Tests: `test/qualityLadder.test.ts`, *frames that miss a clean 60*: 70% at 17 ms with 30% at 25 ms steps down and never climbs back; a clean 60 with a 25 ms frame in fifty and a 120 ms hitch in two hundred climbs and never steps down; 14% missed neither steps down nor climbs.
- **Not a frame made late by its own JavaScript** (Ed, 2026-12-19, question 705: "1"). A frame whose callback, the one that began it, ran over 16 ms (`cpuFrameMs`; `View.lastFrameJs`, set by the main loop) was late for the CPU's work: bikes built at a number change, rider bodies, sounds. It says nothing about the level's pixels, so it counts neither for stepping down nor against a climb. On Ed's iPhone, which has no timer on its graphics card, a frame's JavaScript is the only part of it that can be told apart: at 1.5x with everything its frames were median 17 ms and p95 37 to 39 ms, and the ladder stepped down within 24 to 42 s by this rule (question 701). `?ladderjs=0` counts every frame as before. Tests: *a frame made late by its own JavaScript* (30% of frames at 30 ms with 25 ms of JavaScript: no step down; with 6 ms: a step down; 12% of them: a climb, which the rule before refused).

**Phones back at their sharpness** (Ed, 2026-12-16, question 686: "Fix all three (Recommended)", after "Reflections on performance work: frame rate on mobile is now very good but resolution is too low" and "Does it ever step up in quality if it's running well?"; his iPhone was at 0.6x, at a steady 59 frames a second, 584 s into a ride). Three faults kept phones low, all fixed (`test/phoneLadder.test.ts`):
- **Frames judged by the display's refresh.** The ladder timed each frame when its work ended (`performance.now()` after drawing), so a gap was 16.7 ms plus this frame's JavaScript less the last one's: on a steady 60 with JavaScript swinging by 2 to 3 ms, 12 to 21% of frames read as 20 to 50 ms and #517 counted them as missed refreshes. It stepped a phone down to 0.6x within two minutes, and a climb (8% at most) never came. Now it takes the frame's `requestAnimationFrame` timestamp, the display's refresh (`View.frameStamp`, set by the main loop), so the gaps are 16.7, 25 or 33.3 and only real missed refreshes count. This changes what the ladder sees on every device.
- **No start test on a phone without a timer on its graphics card** (Safari: every iPhone). There only whole frames could be timed, the frame's JavaScript and a wait for the card in them, and #514's test chose 1x or lower on phones that hold 1.5x. Such a device starts where phones always did, 1.5x with everything (`startTestWanted` in `src/render/startProbe.ts`), and the ladder judges play. The test never starts any device above its usual start.
- **No levels below 1x for small pictures.** 0.85x, 0.75x and 0.6x (#495) are kept only where 1x is over 1.5 million pixels (`BELOW_1X_FROM_PIXELS`; Ed's laptop drew 3.4 million at 1x, for which they were made). A phone at 1x is about a third of a million, already soft: its floor is 1x.
- **The lock only after failed climbs, and for 10 minutes.** #514 locked a level for the rest of the visit once it had been left twice, for any reason, so on a long ride every heavy moment (hyperspace, a big pack) used up the levels it stepped down from, and a phone ended a 10-minute ride at 0.85x with every level above locked. Now only a failed climb (a step down from a level climbed to and not yet held) counts: it doubles that level's back-off, and two in a visit lock the level for the back-off's cap, 10 minutes, not the rest of the visit. A step down from a level it was holding waits the plain back-off (60 s, doubled only by failed climbs before it).
- **One level a burst** (Ed, 2026-12-16, question 687: "Yes, one level a burst (Recommended)"). Each 5 s burst (40 ms frames) used to cost three levels, a "far too slow" step every 2 s. Now after a step down the new level is judged for 3 s (`downHoldMs`) on its own frames before another step down. A device that really is far too slow everywhere still comes down to the bottom, about a level every 5 s instead of every 2.
- The phone trace: 10 minutes at a steady 60 with heavy 5 s bursts at 90, 200, 330 and 450 s ended at 0.85x with everything above locked; it now ends at its top level, each burst having cost one level for about a minute.
- **What was remembered before is forgotten.** The levels learnt under the old timing are not read (the memory's key is now `nightfactor.quality2|…`, its failed climbs with it), so every device learns its level again.

To re-check on Ed's laptop: where the ladder settles on the built-in panel (report 7's 1.25x screen: now with no levels below 1x there, 1x being 0.87 million pixels; the external monitor's 2505x1343 keeps them), the share of 25 ms frames at that level, and whether #517 still steps down from the top on refresh-timed gaps.


### CPU and GPU adding up (2026-12-15)

The laptop's report 4 (issue #494, Intel UHD at 2505x1343, real clock): frames follow the JavaScript's time **plus** the GPU's, not the larger. At 0.75x, 14 ms of GPU and 11 of JavaScript made 25 ms, two vsyncs a frame. At 0.6x, 8.5 + 9.5 made frames flip between one vsync and two. Something might be making the CPU wait for the GPU every frame.

**Counted on SwiftShader** (`node scripts/gl-sync.cjs --query "notitle&seed=3&scale=0.75" --bot`, 15 s, every WebGL call that hands data back or can wait, frame by frame, with its stack):
- **No `readPixels`, `getError`, `finish`, `flush`, fence or query read in play at all.** The game's own GPU timer queries are only the bench's and the laptop's.
- `getParameter`: about 6 a frame, but in only 13 of 83 frames. Every one is the graphics-memory tally (`gpuMemory.ts`) asking which buffer or texture is bound when one is uploaded (a trail's or a label's new data). Chrome answers binding queries from the page's own record, without asking the GPU process.
- One shader program linked in play (`getProgramInfoLog`, `getProgramParameter`, `getActiveUniform`, in one frame): three.js's check of a program met for the first time. It makes the CPU wait, but once, not every frame (the laptop's report 2 also saw it).
- `texSubImage2D` from a canvas: in 4 frames of 83, at most 2.5 ms (a number's texture painted anew).

So no call in the frame makes the CPU wait for the GPU every frame. The guess is the browser's own pipeline: with one frame in flight (as Chrome on D3D11 with a flip swap chain may allow), the next frame's JavaScript can't start until the last frame's GPU work is done. That isn't anything the game does.

**What the laptop should time to confirm**:
1. `/overlap.html?js=9&gpu=8` on the Intel at Ed's size (and `&scale=0.6`). The page spends 9 ms of JavaScript and 8 ms of GPU a frame and reads nothing back, and says whether the frame follows the sum or the larger. If the sum, it's the browser or the driver: then try `&desync=1` (a low-latency canvas), the built-in panel against the external monitor, and Edge and Chrome against Playwright's Chromium.
2. `node scripts/gl-sync.cjs --url https://nightf.actor/ --gpu intel --query "notitle&seed=3&scale=0.75" --size 2505x1343@1.5 --bot`: the same count on the real Intel. Look for any call whose time is in milliseconds rather than microseconds.

### Savings at every level that change nothing on the screen (2026-12-15)

Ed, 2026-12-15, question 665 ("All three now"), part (b), after the GPU audit of question 664 (fill-bound at Ed's size: about 9 ms of Intel GPU per megapixel; issue #494, REPORT 1). Measured with `bench.cjs --auto --real-budgets --passes` and the scene harness under SwiftShader (software rendering: its times are proportions, not GPU times).

- **The bloom added by the output pass** (`src/render/bloomFold.ts`, `test/bloomFold.test.ts`). UnrealBloomPass ended by blending its glow over the whole frame, a full-size pass reading and writing every pixel of the half-precision frame: about 16 bytes a pixel, 54 MB a frame at 2505x1343 (the bottom level on Ed's laptop), 121 MB at 1.5x that, 34 MB at 1920x1080. Below the lens level (quality 0 to 2, and every level below 1x) that blend is skipped and the output pass, which reads the frame once anyway, adds the bloom with one more read of the quarter-size bloom buffer. On the Intel a plain full-screen pass cost 3.5 to 4 ms at 2505x1343 (the output pass, REPORT 1), so this should save about 3 ms there and about 9 ms at 1.5x: an estimate; the laptop will time it through #494.
  - With the lens on (quality 3) the blend stays: the lens reads the frame up to fifteen times a pixel, and a bloom read added to each made the lens far dearer than the blend it saved (bench, 2505x1343@1.5: lens 749 to 1335 ms against bloom 160 to 90).
  - The sum is not rounded to half precision as the buffer stored it: rounding by arithmetic in the output pass's GLSL 1 cost more than the blend (output 54 to 155 ms). Unrounded, about one pixel in sixty differs from before by one level of 255 (q0 and q2, 16 frames at 1280x720: at most 1.9% of pixels, never by more than 1); q3 is byte-identical.
  - Below 1x the sharpening (#495) is done on the scene's colour before the bloom is added, so the glow is not sharpened: the dark ring the sharpening drew round bright lamps at 0.6x is gone (the only visible change; up to 190 levels at those few pixels).
  - SwiftShader, bloom plus output pass, median ms, before and after: 0.6x (2505x1343@1.5) 75.9 to 67.9; 1x 125.3 to 114.6; 1.5x quality 2 270.9 to 251.9; 1920x1080 quality 0 78.2 to 71.2. The whole frame moves with the scene pass's noise.
- **The frame's depth as a texture only with the lens** (`View.frameDepth`). Only the lens's depth of field reads it; below quality 3 the composer's two buffers have a plain depth buffer. The buffers are made again when the lens comes or goes (a change of quality level). No bytes a frame are saved (the same depth format); what a GPU gains (depth compression on a buffer never read back) is not measured here. Byte-identical frames.
- **The reflection's buffer let go below quality 2** (`View.renderMirror`): 3 MB at 2505x1343 (6.7 MB at 1.5x, plus its depth), made again the first frame it is drawn. Memory only. Switching between quality 0 and 3 twelve times leaves no texture, framebuffer or renderbuffer behind.
- **Tried and dropped: a lighter colour buffer** (R11G11B10F, half the bytes of the frame) below the lens level: 30 to 60% of the pixels changed, up to 35 levels, in contour bands across the road and sky. RGBA8 after tone mapping is not possible (the bloom works on the colour before tone mapping).
- **Fewer bloom mips: not done.** At the light bloom the chain's two smallest mips (79x42 and 40x21 at 2505x1343) are under 5% of the chain's work, itself about 1 ms on the Intel once the blend is gone; dropping them would lose the widest haze for nothing measurable.
- **No per-frame uploads to remove.** The audit's 25 to 40 `bufferData` and one `generateMipmap` a frame were the scene harness skipping the shader warm-up (first draws); over 150 frames of play after the first 30 there are none (10 `bufferSubData` and 5 texture rows a frame: the zeta range's).

### Point lights skipped where they cannot reach (question 701)

Ed's iPhone (2026-12-19, question 701: Safari 27, iOS 18, 402x714 at dpr 3) stepped down from *1.5x everything* to *1x no lens or reflection, light bloom* within about 50 s of play; at the bottom it held about 55 frames a second. Each lit pixel of the city is lit by three.js by every point light in the scene (seven: the street lights, the obstacles' lights and the beacons'), and the whole physical light model was worked out for each, even where the light's colour had come to nothing: beyond its reach (`distance`) its fall-off is exactly 0, as is a light at no intensity, and most of the screen is out of reach of most of them. three.js marks that (`directLight.visible`); now the light model runs only where it is set (`src/render/lightSkip.ts`, `test/lightSkip.test.ts`: three.js's shared `lights_fragment_begin` text, patched once before the first program is compiled; no program added, none compiled again).

- **The same picture:** what a skipped light would have added is exactly 0. `scripts/scene.cjs` frames at the city, a wall, a fork and a river (phone, quality 3, steps 60 and 150): 15 of 16 byte-identical, the river's step 60 one pixel by one level of 255.
- **What it saves is the graphics card's, per pixel, and not measured here.** SwiftShader runs both sides of such a branch, so the bench shows nothing either way (402x714@1.5, quality 3, two runs each: scene pass 191 and 184 ms with `?lightskip=0`, 202 and 191 ms with it). With every point light taken out the scene pass was 172 ms against 185, so on SwiftShader the lights are a small part of a pixel's cost; on a phone's graphics card, where a branch the pixels nearby take alike is skipped, it may be more. `?lightskip=0` brings back the old shaders, to compare on the phone.

### Reading the perf report

**Reading the perf report** (what the copied report says, line by line):
- `quality ladder: 1x … < 2x everything; now 1.5x everything; highest held 2x everything`: the levels this screen has, the one it is on, and the best one it has run on smoothly for 10 s. If the level above is backed off, how long for.
- `quality changes:` one line each, oldest first: when (seconds since the page opened), `up` or `down`, from and to, why (`smooth for 10 s`, `too slow`, `too slow after stepping up`, `far too slow`), the frames that decided it (their mean and 95th percentile) and how long the frame after the change took (`next frame`: the cost of the change itself, as the resolution change reallocates the frame's buffers). A change also appears in the hitch log if that frame was slow.
- `fps … | median 33.3 ms (3 s), its JavaScript 9.1 ms`: the median frame and the median of its JavaScript (the frame callback, start to end); the panel's first line shows it as `js`. A frame well over its JavaScript is waiting on the graphics card (or the browser's own drawing), which is how a phone without a timer on its graphics card (Safari) shows where a frame's time goes (question 701).
- `frames by level`: at each quality level met in the visit (its pixel ratio, quality step and light bloom), the last 600 frames' median and 95th percentile, and their JavaScript's median. Levels that differ only in pixels with the same JavaScript and a longer frame are drawing-bound (the graphics card's pixels); frames that stay long at a level with fewer pixels and no lens or reflection are bound by the JavaScript or the draws sent.
- `frames by level` compares levels fairly only if they were measured alike: on Ed's iPhone (question 701, run 2) the ladder's lighter levels, each measured later in the ride than the one above it, came out slower than the top one (1.5x with everything 17 ms, 1.5x with no lens or reflection 26 ms), which a busier stretch of road or a warmer phone would explain as well as the level. `?perf&levelcycle=10` takes the levels in turn, 10 s each from the top down and round again, the ladder judging nothing (`cycleLevels` in `main.ts`), so each level's frames come from the whole ride.
- The pixel ratio in a level's name is rounded to two places. A level of about 1.19x with a handful of frames is the rehearsal, drawn behind the loading screen at 480 pixels across (`REHEARSAL_WIDTH`): on a 402-pixel-wide iPhone, 1.1940298507462686x before the rounding (Ed's `?warm` run on 1e7a92c).
- In the hitch log, `first draw: MeshStandard in walls to the scene`: something drawn for the first time with that shader into that kind of buffer. Some graphics drivers (Metal, on iPhones and Macs) only finish a shader there, so a slow frame with only first draws noted is that. `warm-up draw` is the one-off draw behind the loading screen that does them early.
- `lights changed (9 -> 8): every lit shader compiles again`: a light came or went, so every lit material's shader is compiled again in that frame (seconds on an iPhone). Nothing in the game should do this any more: the sky's light stays in the scene at no intensity when the sky fades out, as it does in hyperspace (Ed's freeze of 2026-12-07).

### The perf overlay

**The perf overlay** (`?perf`, or *perf overlay* in the debug panel's Look folder; `src/perf.ts`): a small panel in the top right corner with the frame rate and the median frame time over the last 3 s, the worst frame in the last 10 s, draw calls, triangles and shader programs, the quality step and pixel ratio, the JavaScript heap (where the browser tells it), live geometries and textures, and the device's graphics chip. It keeps a **hitch log**: every frame over 50 ms (and over twice the usual frame, so a device too slow for 20 frames a second still logs only its real hitches), with what happened in it (an obstacle model or a bike built, a shader compiled and what for, a zeta batch, a palette step, a new sky, a river or broken deck, textures and geometries added, a garbage collection guessed from the heap, and any part of the frame that took unusually long). A tap on the panel copies a short text report, the last 20 hitches and the pause screen's debug text (replay code and all) included, to paste into a message. Off, it costs nothing: every hook is one test of a flag.

## Shaders and loading

**Loading belongs behind the loading screen** (Ed, after question 693, 2026-12-17: "in general it is better to have loading during the loading screen, where players expect to wait, than as stutters during play"): work moves into the load even if the load gets longer, and the title card is nearly play, no long frames there either ([below](#loading-behind-the-loading-screen-question-693)).

### No shaders compiled in play

**No shaders compiled in play.** Every shader the game can need is compiled while the loading screen is up (`View.warmUp`): everything in the scene, seen or not (bridges, broken decks), and samples of what is made only when first needed (an obstacle's parts, number, fire and accent, an enemy rider, walls, ramps, run-ups, bursts, sixteen kinds of bike, and a broken deck's edge, warnings and far side in the shapes play builds: `BrokenDecks.warmUpSamples`, since the decks in the scene have no shape until one is planned, and their stand-in, though compiled to the same programs, lacks the warnings' glow attribute; Ed's iPhone met a near edge's first draw of 115 ms 164 s into his `?warm` run on 1e7a92c, question 701; `test/brokenDeckWarm.test.ts`). The samples are made aside and thrown away, so a seeded run draws exactly what it did. Once compiled, one copy of each distinct pipeline in the scene and the samples (the same compiled program, graphics state, kind of object and shape layout: `pipelineKey` in `src/render/view.ts`; 124 copies where every mesh, 4,225, used to be drawn) is drawn once, offscreen and tiny, into buffers made like the scene's and the reflection's, and the plain output pass once (used only below the lens level): some graphics drivers (Metal, on iPhones) finish a shader only at its first real draw. Behind the loading screen that draw is spread over frames, eight meshes a frame, so no frame makes every graphics pipeline at once (2026-12-07, after the live game crashed on Ed's iPhone right after loading).

**With `?titlewarm`**, where the loading screen hands over to the title card (a plain load with the full warm-up: not an address that goes straight into play, not with `?nodraw`), **the draw is done behind the title card instead, after the load** (the **title warm**, the default from 2026-12-10 to 2026-12-17; since then the draw is behind the loading screen again, [below](#loading-behind-the-loading-screen-question-693)): a frame draws copies until 12 ms have gone (at least one; `TITLE_WARM_MS` in `src/main.ts`), and the quality ladder does not judge those frames. Play or Tutorial pressed before it is done waits for it: what is left is drawn up to 200 ms a frame (`WARM_HURRY_MS`), the button pulsing, and the ride starts two frames later, once the graphics card has worked through it ([SCREENS](SCREENS.md#loading-screen)). The copies are drawn on two layers of their own (`WARM_SEEN`, `WARM_REFLECTED`) that only the warm-up's cameras and, meanwhile, the scene's lights see, so each draw is of its copies and not the whole scene again.

**On iPhones, iPads and Safari the warm-up draws too, since 2026-12-19** (question 701). From 2026-12-07 they only compiled, without the draw: the draw, then all in one frame, had crashed the live game on Ed's iPhone. Spread over frames as it is now, `?warm` loaded and played on his iPhone without a crash (his run on 1e7a92c: load 6.2 s, of which the draw 0.3 s for 103 copies, the pause screen 1.0 s and the rehearsal 0.2 s; the longest hitch in 186 s 161 ms, against 364 ms and first draws of 150 to 306 ms with compiling alone, Metal finishing each shader at its first draw in play). So the pause screen's whole warm-up and the rehearsal now run there too, and `npm run mem`, run as an iPhone, now makes the pause screen's second graphics context and its programs at load, as a desktop has since 2026-12-15 (146 programs and 2 contexts, against 117 and 1; its budgets 175 and 2). `?nodraw` is the way back: compiling alone, as iPhones had it. Under it the pause screen's whole warm-up is not run either, so the first pause linked three programs on the game's renderer (the background's blur, and the blurred frame shown to the screen and read into a buffer for the reflections): 71 to 291 ms on Ed's iPhone (question 701, his runs 2 to 4 on e6325e2). Now the load draws those once behind the loading screen (`PauseScene.warmMain`, after the compiling; not with `?plainpause`): the blur and the buffer's variant drawn into scraps of buffers, the screen's variant compiled only (drawn to the screen during the load, the game's canvas stayed black in the scene harness's every-frame drawing; not understood). Copies of the two materials, made aside and kept, so three.js keeps their programs and the pause's own quads share them; on SwiftShader as an iPhone loads (`--warm --query nodraw`) the first pause makes no program, and the city (drawn every frame and drawn at the shot) and the pause screen are byte-identical to main's.

`?nowarm` skips the warm-up everywhere, `?nodraw` keeps the compiling but not the draw, and `?nohl` takes the headlights out of every shader (their glare on the wet road still declared, as none, so the road compiles; it did not before 2026-12-10, and the road was not drawn; `test/headlightsOff.test.ts`): switches for finding what a phone cannot take.

`npm run mem` (after a build) loads the game as a phone in Chromium and fails if graphics memory, the heap, 2D canvases, shader programs or WebGL contexts at load pass their budgets (`scripts/mem-check.cjs`). A figure within 15% of its budget is printed as `NEAR` (not a failure), so creep is seen before it breaks the budget.

`node scripts/pause-mem.cjs` (after a build) pauses and resumes 12 times as a phone and fails if the pause screen's own context keeps more textures after each pause (issue #538, finding 1: three's `EffectComposer.dispose` does not dispose the passes added to it, so every pause left the bloom's 11 half-float targets behind, about 15 MB at phone size; measured on 2026-12-19, 24, 35, 46 … 79 textures over six pauses before, a flat 13 after). Since #558 it fails too if the pause screen's shader programs grow: #549's fix rebuilt the bloom and composite at each pause, and as the pause renderer keeps every program it links (`keepPrograms`), each pause left 8 more (37, 45, 53 … 93 over eight pauses). Now `PauseScene.parkComposer` keeps the composer and its passes across pauses and resizes them to 1×1 at resume, which makes three dispose every one of their render targets, so the buffers are still freed. Measured 2026-12-19, twelve pauses as a phone: a flat 29 programs and 13 textures, and the same 24.1 MB after each resume.

### The soak guard (question 703, 2026-12-19)

`npm run mem` looks at the load; the **soak guard** looks at what play keeps. `npm run build && npm run soak-guard` (`scripts/soak-guard.cjs`) plays four minutes in headless Chromium on the real clock with the sound on, as an iPhone (its user agent, so the music is played live; `--as desktop` draws it ahead in OfflineAudioContexts, as Chromium does), at 360x640, from `?seed=3&score=44&nowarm`, with no warm-up behind the loading screen (the warm-up's draw, which iPhones get since #561, held SwiftShader on GitHub's runner for minutes: the page waited on it from about 25 s into the load and never answered; probes on the runner, 2026-12-20, #577: `&nowarm` loads in 19 s, `&nodraw` in 32 s, while with the draw it did not load in 300 s. The warm-up has nothing to do with leaks). The guard rides on the game's own inputs: it swings the number across an era's first number, a swipe at a time (up to 48, down to 41, around 46; nothing hitting the bikes), until two era changes, then rides recklessly into real hits until a wipeout, and again. Each phase ends on what it was for, not on the clock (capped at 150 s and 60 s), so a slow machine only takes longer: on one core here, about 5 frames a second, it still made 5 era changes and 2 wipeouts in four minutes. Every 3 to 9 s it pauses with Esc, looks at the pause screen for 1 to 2.5 s and resumes. At each resume, after a forced garbage collection, it counts:

- in **each** WebGL context, the game's and the pause screen's (`#posed`): live textures, framebuffers, renderbuffers, buffers and shader programs, and the bytes held (`scripts/glmem.js`, as `npm run mem` counts them); and three.js's geometries and textures in each renderer;
- Web Audio nodes alive on the live context and on offline ones, and OfflineAudioContexts alive (a FinalizationRegistry, so what the browser has let go of is not counted);
- the JavaScript heap.

After the first 120 s (the first pause builds its riders; the game's textures fill for about the first 3 to 4 minutes of riding and then hold: 113 at 1 minute, 135 at 2, 139 from 4 to 10 minutes, measured 2026-12-20), each count's lowest over the last third of the run is compared with its highest over the first third; growing by more than its bound (`GROWTH`), having risen at a quarter of the pauses or more (`RISES`), fails. A cache that fills and is pruned passes, even in one big step (the pause screen building a new high score's riders: on the first CI run, its textures went from 11 to 21 at one pause and stayed there); something that grows every pause fails. It also fails if the ride did not go where it should (fewer than 10 pauses, 2 era changes or 1 wipeout; no music) or the page threw. It runs on every pull request as the `soak` job of the checks (its own job beside `checks`; it adds no time to `checks`): about 7 minutes per push: in the job the ride is 5 minutes (GitHub's runner is about three times slower than a desktop: its first full run, 2026-12-20, loaded in 32 s and made 15 pauses, 2 era changes and 1 wipeout in 4 minutes, just the minimums), the load about 30 s, and installing Chromium and building under a minute; the script's own deadline is then 12 minutes, inside the job's 15.

**It says where it is as it goes** (2026-12-20, after runs that were cut off at the job's 15-minute limit with no output): every line is stamped with the seconds since the start, each phase is named (launching Chromium, opening, loading every 10 s, each pause), and nothing waits on the page for ever: a page that does not answer in 30 s is reported with the phase it was in, the load has 300 s (`--load-limit`), and the whole run a deadline (`--deadline`, by default the ride plus the load limit plus two minutes: 11 minutes), past which it prints where it stopped, the page's errors and its last console lines (and with `--out` saves `stuck.png`) and fails, inside the job's limit. A page that does not answer while loading is stopped by the debugger every 30 s and its call stack printed, mapped to the source lines where the build has source maps (the `soak` job builds with `vite build --sourcemap`). A main thread held in the browser's own code (waiting on the graphics process, say) cannot be stopped and says so. It also prints the browser's graphics device once, and in the job Chromium's own log (`DEBUG=pw:browser`). That is how the hang on GitHub's runner was found (2026-12-20): there Chromium put its compositing, rasterization and 2D canvases on SwiftShader too (`gpu_compositing`, `rasterization` and `2d_canvas` enabled; here all three are software), and the page's main thread waited on that one slow graphics process from the first second, never running JavaScript. The guard now turns those three off (`--disable-gpu-compositing --disable-gpu-rasterization --disable-accelerated-2d-canvas`), leaving only WebGL on SwiftShader, as here.

**Leaks known and not fixed** are listed in `OPEN` in the script: their counts may grow (printed `GROWS (open)`), and once none of them grows the guard fails with "fixed?", so whoever fixes one takes it out of the list and the guard holds it from then on. `--strict` ignores the list.

- **#538 finding 1** (every pause left the bloom's 11 render targets in the pause screen's context) was held there until #549 fixed it: before, 11 textures and 11 framebuffers more at every pause (77 to 263 textures in four minutes); after, flat.
- **Shader programs kept at every pause, after #549**: the pause screen's context gained 8 programs a pause (16, 24, 32 … 210 over 23 pauses; before #549 it held at about 35 over eight minutes), as `PauseScene.keepPrograms` pins every program the pause renderer makes and each pause built a new bloom and composite. Held there until #562 kept the composer across pauses; after it, 31 to 33 over 22 pauses (2026-12-20). Nothing is open now.

The pause screen's buffers, geometries and bytes step up when a new high score brings a new formation to pose (about 400 buffers, 80 geometries and 9 MB a formation at 360x640), within the riders it keeps; their bounds allow that, while its textures, framebuffers and programs must stay put.

**Watched, not settled** (2026-12-20, 10 minutes here): the game's GL buffers and three.js geometries swing with how many bikes are ridden (about 1,000 buffers and 300 geometries between a small number and 45), and their lows drift up over the ride (buffers about 2,900 at 4 minutes, 3,200 to 3,400 at 5 to 7, 4,100 to 4,250 at 9 to 10). It may be a cache still widening, or a slow leak; ten minutes do not tell. `node scripts/soak.cjs --minutes 60` (an hour on the fixed clock) would.

What it measured on main, 2026-12-19 (four minutes, after the settle): the game's context flat (textures +6, framebuffers 0, programs 0, 89 to 95 MB, buffers and geometries rising and pruned); live music 200 to 300 nodes alive, flat; music drawn ahead 0 to 200 offline nodes and one OfflineAudioContext alive, flat; heap 45 to 52 MB, flat (the same on today's main, after #549, but for the programs above). SwiftShader: the counts are exact, the timings are not a phone's. Chromium frees finished audio nodes that are still connected, so a WebKit that does not (#538 finding 4, unconfirmed) cannot show here.

### Shader programs: compiled for the wrong shape, and compiled in play (December 2026)

Ed, 2026-12-14, question 640, of the count flagged by the memory check (120 to 122 of 140 starting in hyperspace and at the city's top end): "Yes, look now".

**What was found**, by listing every program with what draws with it, when it first appears and whether anything draws with it after Play (a hook on `useProgram`), at seven starting points:

- **Programs nothing ever drew with.** The warm-up compiles every material in the scene for the shape its mesh has then. A mesh still waiting for its shape, or holding a placeholder without normals, was compiled for that placeholder: a second program for the same material that is never used once the real shape (with normals) arrives. About seven of them.
- **Shaders compiled in play**, against the rule. Up to five in a minute at the city's top end:
  - **The jump ramps' body and face.** A ramp's materials are marked to fade near the camera when the first ramp is made, and the mark is part of which shader they need. The warm-up compiled them unmarked (two programs never drawn) and the marked ones were compiled in play.
  - **An enemy rider's bike of the later eras**: its smoked glass is a see-through two-sided material, two programs. It belongs to the bike and goes with it, so the pair was compiled each time such a rider came and thrown away each time the last one left: the same two programs compiled again and again.
  - **The plain output pass.** The last pass to the screen is the lens at quality 3 (2 and over before question 657) and the plain output below it; whichever was not in use at load was compiled the first time the quality ladder crossed 2, in play, on exactly the devices that are struggling.
  - **A bike's trail**, from the title card: the first trail is made as play begins, and was compiled then.

**What was done** (`View.warmUp`, `Ramps.warmUpSamples`, `Obstacles.warmUpSamples`; no visible change):

- For the compile, a scene mesh with a lit material and no shape or no normals borrows the stand-in shape, and has its own back straight after.
- The ramps' materials are marked before they are compiled, with their pool of light and "+1" as a made ramp has them.
- An enemy bike of the `exo` and `light` eras is among the warm-up's samples, and is kept, so its programs stay.
- Both last passes are drawn once into a scrap target during the warm-up.
- A trail is among the warm-up's samples.

| Shader programs after a minute | before | after | compiled in play, before | after |
| --- | --- | --- | --- | --- |
| from the start | 118 | 114 | 1 to 2 (the trail; the output pass) | 0 |
| starting in hyperspace (`?score=10000000019`) | 120 | 114 | 1 (the output pass) | 0 |
| the city's top end (`?score=8589934592`) | 122 to 124 | 114 | up to 5 | 0 |

Also none in play at 300 million, with a drawbridge, a broken deck and a smash wall near (`?river=near&bridge=drawbridge`, `?drop=near`, `?wall=near`). Sixteen frames (the city at three numbers, hyperspace, hyperspace at quality 1, a drawbridge, a jump ramp) are the same to the last bit before and after.

The aim was 110 at the worst point; this is 114, and the same everywhere, which is what the warm-up compiling everything means. What is left to merge changes shader code or what a material is, not just when it is compiled: the city's near towers and gate towers are the same three shaders twice over, apart by one define (three programs to gain, by making it a uniform); pairs apart only by vertex colours (white ones could be given to the shapes without, at a cost in memory); pairs apart by fog or by being see-through, which cannot be merged without a visible change.

**To look again**: `node scripts/shader-audit.cjs --no-impact` lists every program with its defines and the others that share its source. For which are drawn and when each first appears, poll `renderer.info.programs` through a run and hook `useProgram`, as was done here.


### 2D canvases: the creep of December 2026, and freeing painted textures' canvases

**What the figure is.** `npm run mem`'s 2D-canvas figure is the peak, over the first minute, of the pixels of every 2D canvas the page has made and not emptied (4 bytes a pixel). The check holds on to each canvas, so one the game has dropped still counts unless the game emptied it (width and height 0).

**The creep** (Ed, 2026-12-14: "Start on memory creep"). Starting in hyperspace (`?score=10000000019`) the figure went 54 MB when arches went live (#414), 59 at #445, 61 at #451, against a budget of 64. Found by listing every canvas with where it was made, at #414 and on main, and comparing group by group (quicker and more exact than building each of the merges between). Of the 9 MB of growth:

| What | Then | Now | Change |
| --- | --- | --- | --- |
| The dial's liquid-crystal tiles (16 of 256x256, made over the first seconds in hyperspace; #430, #434) | 0 | 3.8 MB | +3.8 |
| The dial's own canvases: a third full-size layer for the lit shapes, and all three larger (#430 to #434) | 2.6 | 6.7 | +4.1 |
| Rider jackets drawn in the minute (21 against 15) | 4.7 | 6.6 | +1.9 |
| Holograms drawn in the minute (5 against 11) | 1.4 | 0.6 | -0.8 |

None of that was a leak: each is a fixed set that stops growing. It was simply never weighed against the budget, which at 64 was twice the figure when it was set.

**What was done** (`src/render/freeCanvas.ts`; no visible change: seven city frames are pixel for pixel the same before and after). A texture painted on a 2D canvas keeps that canvas, a second copy of its pixels, for as long as it lives, though three.js reads it only at the upload. `freeCanvasOnceUploaded` empties the canvas once the card has the texture and nothing will paint it again:

- **The obstacles' sign atlas** (1024x3968, 15.5 MB): put on the card as soon as it is painted, during loading (`View`'s constructor), and freed at once, before the rest of the loading's canvases are made. It used to wait for the first billboard to be drawn, so its canvas sat through the whole load and beyond.
- **The graffiti atlas** (4 MB), freed once its repaint in the bundled fonts is on the card.
- **The city's signs and screens** (about 12 MB of canvases), each freed at its first upload.
- **Rider jackets** (256x320 each) were freed too, and are kept again (2026-12-14): the pause screen draws the same textures in a graphics context of its own, which uploads them again from the canvas, so the posed riders' jackets came out blank (`WebGL: INVALID_VALUE: texSubImage2D: no canvas`). At most 20 are cached, about 6 MB.

Not freed: the road's texture (4 MB; the drawbridges clone it with other settings, which needs the canvas again), the facades (2 MB), the dial's three layers and its liquid-crystal tiles (drawn from every frame), and the small caches.

| `npm run mem` | 2D canvases before | after | graphics memory before | after |
| --- | --- | --- | --- | --- |
| from the start | 51 MB | 30 MB | 60 MB | 80 MB |
| starting in hyperspace (`?score=10000000019`) | 61 MB | 32 MB | 78 MB | 96 MB |
| the city's top end (`?score=8589934592`) | not measured | 28 to 33 MB (two runs) | not measured | 91 to 94 MB |

Graphics memory at load is about 20 MB higher because the sign atlas (with its mipmaps) is on the card from the start instead of from the first billboard. In play it was always going to be there; what is saved is the 15.5 MB canvas that used to stay beside it for the rest of the run.

**Catching the next creep.** The 2D-canvas budget is now 44 MB (about a third over today's worst case), and any figure within 15% of its budget prints `NEAR`. To see what a figure is made of, list the canvases by where they were made (an unminified build, `npx vite build --minify false`, and a hook on `getContext('2d')` that records `new Error().stack`), as was done here.


**Obstacle models** are built when an obstacle comes onto the road, 320 m ahead in the haze; a frame spends at most 4 ms on them (and on enemy riders' bikes), and past that an obstacle waits a frame with only its number showing, still in the haze (`BUILD_BUDGET` in `src/render/obstacles.ts`).

### Immediate Play during title warm-up (on by default; `?warmStill=0` off)

On for everyone since 2026-12-15 (Ed, through the coordinator, question 652: "Merge and put both live"); `?warmStill=0` restores the old behaviour, drawing the city while Play waits.

Pressing Play or Learn before the title warm-up finishes makes the game hurry the remaining shader draws. The trial holds the last city picture while the button pulses. It skips the reflection and composer passes only during that wait. The simulation, view updates, shader samples and two settling frames still run. The idle title, a late press and the default Apple WebKit compile-only path are unaffected.

After a production build, run `node scripts/load-profile.cjs --size phone --press 0 --ride-frames 5` and repeat with `--query warmStill=0` (the old behaviour). The phone preset shares the bench's 390×844 touch viewport and 2× device scale. Compare the **actual** press time relative to hand-over, city frames submitted while waiting, total time to title exit, then the first animation-frame gaps and WebGL program links. The first gap starts at title exit. A link count of zero says nothing about driver work at first draw. Use `--query nodraw` to exercise the compile-only policy in Chromium. This does not emulate WebKit.

On Linux Chromium with `--skip-draws`, one isolated run each submitted 19 city frames by default and 2 with the trial. Both warmed 138 copies and linked zero programs in the first five ride frames. Draw-disabled runs check coverage only. On physical phones check the button pulse, any jump in the city at hand-over, and the first few seconds of movement before considering a default change.

### Painting texture grain at load (2026-12-14)

The asphalt in `world.ts` and the worn metal and leather in `bike.ts` use two fixed fill colours per surface and vary `globalAlpha` for each mark. This avoids building and parsing 95,000 CSS colour strings. Reset opacity to 1 before painting the next layer. Keep the random draws in order so the grain, repairs and seams stay in place.

In Linux Chromium with a phone viewport, painting all three canvases and reading the pixels back took a median 721.5 ms on 82cc5ab and 334 ms with numeric opacity. Ten pairs alternated which version painted first after one warm-up pair. The last pair matched byte for byte across all three textures. These timings isolate canvas work on a shared CPU. For end-to-end results use the load profile below on a phone.

### The load profile

**The load profile** (Ed, 2026-12-09: "the loading screen when I start the game is very long (30+ seconds); how can we profile this?"; `src/loadProfile.ts`).

Every load is timed on the real clock from the page's navigation start, each phase marked with `performance.mark`/`measure` (named `nf …`, so they show in DevTools' Performance panel under Timings): **script** (the HTML until the game's script runs: fetching and parsing it and its imports), **build** (the script setting up the city, the road and the view, until the first frame), **first frame** (drawing it, which compiles what it draws), **shaders** (the warm-up, `View.warmUp`: **samples**, building the thrown-away samples a few a frame; **compile**, every other shader; **draw**, where the warm-up draws everything once offscreen), **sounds** (the smash, wall and pole takes rendered offline, `prepareSfxTakes`; shown only if they run during the load: they start once it is done, see below), **fonts**, **next frame** (from everything ready to the frame that tells the loading screen: long when the graphics card is still busy with work already sent) and **hold** (from then until the loading screen hands over: smooth frames, the curve's least time on screen, its fade).

The shader compiles are timed by wrapping the WebGL calls that wait on them (compiling, linking, asking whether either has finished, the first use), each charged to its program as three.js names it (`MeshStandardMaterial`, or a ShaderMaterial's name); the profile says how many programs were compiled, the time waited on them, the slowest five, and whether the browser compiles in parallel (`KHR_parallel_shader_compile`).

The one-line summary is the pause screen's debug text's last line but the crash report, written as the **critical path**, the phases that follow one another to the hand-over and add up to the load (give or take the HTML), then what ran **alongside** by when it was done (Ed's laptop, 2026-12-09: `load 19.9 s: …, fonts 7.5, …` read as if the fonts took 7.5 s of it; they ran from the start and reported in when his 5.6 s first frame let the page go, at 7.8 s, long before the shaders were done at 17.1 s, so they never held the hand-over): `load 19.9 s = script 0.3 + build 1.9 + first frame 5.6 + shaders 9.3 (samples 1.3, compile 2.4, draw 5.5 (125 copies), 120 programs, 6.4 s waiting on them, slowest MeshStandardMaterial 0.5 s, parallel) + next frame 0.1 + hold 2.9; alongside: fonts in at 7.8 s`, followed by the last load's line before this page (kept in localStorage, `nightfactor.load`, so a load that ended in a crash or reload can still be read).

`?loadprofile` logs the whole breakdown to the console when the load ends; `battlebike.load` gives the report and its text.

#### A first visit on a phone (question 703, 2026-12-19)

**Ed's iPhone** (Safari 27, iOS 18), its first visit after a deploy: `load 25.4 s = script 2.0 + build 1.3 + first frame 13.4 + shaders 4.3 (compile 4.0, 112 programs, 3.6 s waiting on them) + sound 0.0 + hold 2.4; fonts in at 18.6 s`. Later visits 5.4 to 9.4 s (script 0.4, first frame 0.7 to 2.0); a private tab with no website data, but iOS's shader cache kept, 8.8 s (script 3.0, first frame 2.0). What each part is:

- **The downloads are small.** A cold load fetches 29 files, about 770 kB over the wire (GitHub Pages gzips; it serves no Brotli, and `cache-control: max-age=600` on everything, which Pages does not let us change): the page (16 kB), 25 scripts (three.js about 150 kB of it, the game about 600 kB), the two faces (31 kB). Nothing else is fetched until play: the whisper's lines and the ending's voice come only once the sound runs. Here, Chromium with a cold cache: on a phone-like 4G (9 Mbit/s, 85 ms) every file is in by 1.4 s and the script phase is 1.2 s; on 3G (1.6 Mbit/s, 150 ms) by 4.3 s, script 4.1 s. So the iPhone's script phase of 2 to 3 s is downloads, and the whole of it; the first frame and the shaders are not. The two biggest pieces that only play needs (the sound: about 60 kB gzipped; hyperspace: 38 kB, imported by the view at its building) would save about 0.1 s at 4G and 0.4 s at 3G if fetched behind the loading screen; not done, while view.ts and main.ts are being split (and hyperspace is part of the view's own building).
- **The fonts were never late**: the load line ended the fonts' phase only after the first frame was drawn, so a 13 s first frame showed as "fonts in at 18.6 s". It now ends when they are in, and the line's `net` part says when the files arrived. They were asked for only once the scripts had run (4.4 s on 3G); the page now preloads both (`vite.config.ts`, `nf-preload-fonts`), so they come with the scripts (0.7 s on 3G), and declares Zen Dots itself, so the loading screen's LOADING (which waits for that face, or 3 s) shows at 0.6 s on 3G instead of 3.0 s. One request each, as before (the game's own `FontFace` takes the preloaded file).
- **The first frame's 13 s is the shaders on a cold shader cache**, not a download: the private tab, with every file fetched afresh but the shader cache kept, drew its first frame in 2.0 s. Most of it is not in the line's "waiting on them" (the graphics process compiles while JavaScript only waits on a draw or on the compile aside), so the line now says how long the first frame's compile aside (`compileAhead`) took and whether it ran out of its 10 s patience: `first frame 13.4 (ahead 10.0, gave up)`. Every new player meets this on their first visit, and Ed after a deploy that changes a shader. Fewer or cheaper programs for the title card's first frame is the way to cut it (phone speed's work).
- **The hold of 2.4 s is the hand-over itself**, not a wait: about 0.1 s for three smooth frames, then the city fades in over 1.0 s and the curve out until 2.6 s, the title card beginning at 2.25 s (`HANDOVER` in `index.html`; [SCREENS](SCREENS.md#loading-screen)). The city is on screen from the start of it. It could be quicker; that is a change to the look, so it is Ed's.

To read a first visit on the iPhone: open a **new private tab** (nothing cached; iOS still keeps its shader cache, so this measures the downloads, not the shaders), go to nightf.actor, wait for the title card, tap pause (or Play, then pause), tap **debug**, and paste. The line `load … s = …; …; net 29 files, 770 kB, last in at 1.9 s, fonts at 0.6 s` gives the downloads; `first frame … (ahead …)` the shaders' part of the first frame. In WebKit, `transferSize` may be 0 for files it does not give sizes for: then the line says `no sizes given`, and `last in at` still holds.

#### The curve's frame gaps

**Why the loading screen is sometimes jerky** (Ed, 2026-12-15; question 681, 2026-12-16: "Measure first (E), then fix"). The curve is drawn in a worker wherever the browser can, so JavaScript on the page does not stall it: on a test page three seconds of busy JavaScript left the worker's worst frame at 17 ms. What stalls it is the graphics process held by one long stretch of work (shader links, and the first draws that wait on them): nothing on the page can present meanwhile, the worker's canvas included. Measured here on the software renderer (which exaggerates it; no real GPU was measured), at 1874408, the curve's worst gap was 0.3 to 8 s in the shaders phase, 1.6 to 2.3 s in the pause screen's warm-up, 6 to 8.5 s at the start of the rehearsal, and 300 to 400 ms on every game frame of the hold; the script, the build and the first frame were smooth. With the worker path off the curve drew 2 to 37 frames a phase.

So the curve now counts its own gaps (`index.html`: each gap over 33 ms, with when it ended, on the wall clock; `nfLoad.gaps`), and once the loading screen has handed over they are set against the phases (`curveGaps` in `src/loadProfile.ts`: a gap belongs to the phase it overlaps most). The load line ends `; curve worst 7.5 s in rehearsal (worst by phase: shaders 5.6 s, …; over 100 ms: shaders 2, …; over 33 ms: 61; 1204 frames, in a worker)`, or `curve smooth (…)`; `?loadprofile`'s text has a line a phase. In the console, once the title card is up: `battlebike.load.curve`. It changes nothing drawn and nothing about the load. The fixes (cutting the long stretches into pieces with a frame between, the hold's frames, browsers without the worker path) wait for a real machine's numbers.

`node scripts/load-profile.cjs [--size 1864x983] [--query …] [--runs 3]` loads the built game in Chromium on the real clock, loading screen and all, and prints the breakdown. On SwiftShader here (desktop, 1864x983, the full warm-up) the load took 28 s, of which the warm-up's draw was 20 s; a software renderer's seconds are not a laptop's, but which phase is long is. Two changes followed (2026-12-09): the warm-up draws one copy a pipeline instead of every mesh (4,225 copies, now 124; the draw 18 to 20 s, now 2.3 to 2.8 s), and the sound takes are rendered once the loading screen has handed over instead of behind it (a smash before its take is ready is built live, as it always was), so they no longer take the main thread from the load. Here the load went from 25.5 to 28.2 s to 22.2 to 23.3 s; what is left on SwiftShader is building the samples (about 4.6 s of work on the main thread), the graphics process finishing the 120 programs at their first draw (`next frame`, about 7 s; with `?nodraw` that waits for play), the hold (the curve's hand-over, about 2.9 s, after up to 2.5 s waiting for smooth frames) and the first frame. The hitch log of a 500-frame bench ride (`--hitches --bot`) is the same before and after (75 programs used, 129 alive, the same one ramp hitch).

#### First-visit jerks: programs compiled aside, a few at a time

**What the laptop's cold loads showed** (REPORT 6, issue #494; Ed, question 683, 2026-12-16: "Fix first-visit jerks"). On a first visit (cold shader cache) the curve's worst gap was 1.1 s in `shaders` on Intel UHD and 0.68 s on the RTX 4060, and `first frame` held 7 and 9 gaps over 100 ms, 0.49 and 0.57 s at worst. Warm, nothing was over about 0.1 s, so the rehearsal and the pause screen's warm-up, the worst here on the software renderer, do not matter on a real chip.

**Why.** A program that is drawn with before it has finished compiling makes the graphics process wait for it, and nothing can be shown meanwhile. Two places did that:

- *The first frame* drew straight away: each of its 42 programs was compiled, linked and waited for as it was first drawn with.
- *The warm-up* asked for some seventy programs aside in one go, then at once drew the lens and output passes into a scrap buffer; that draw's own program waited behind everything just asked for (the load line's "slowest ShaderMaterial 1.1 s" on Intel, 0.7 s on the RTX: the same figures as the curve's gap).

**What changed**, only behind the loading screen and only where the browser has `KHR_parallel_shader_compile` (elsewhere, and in the bench and the frame scripts, everything is as before):

- **The first frame's programs are compiled aside before it is drawn** (`View.compileAhead`, `src/main.ts`): one render with nothing drawn sets the scene up, the scene's programs and the passes' (the bloom, the flare, the lens with its own switches set: `lensSwitches`) are asked for aside, and the frame is drawn once they are in (or after 10 s). The shadows' depth programs and the output pass cannot be reached that way and are compiled at the draw as before; with the rest already in they wait for themselves alone. It counts in the load line's `first frame`.
- **Programs go to the graphics process eight at a time** (`src/render/compileQueue.ts`, `COMPILE_BATCH`): the compile and link calls are held back and let through as earlier ones finish; a waiting program answers "not finished", which is all three.js's compileAsync asks, and anything else asked of it lets it through at once. So a program drawn early waits behind at most eight, not a hundred. Nothing is held back once the load's warm-up is done.
- **The spare lens pass is compiled aside before its scrap draw**, which now waits for everything asked for to be in.

**Measured here**, where the software renderer has no parallel compile and no cache to be cold: with the extension faked by a script (a program "finishes" 150 ms after its link), the programs drawn with before they had finished went from 42 to 0 in the first frame and from 2 to 1 in the shaders phase (the output pass, by itself), and the most at work at once from 58 to 8. With the fake on, a ride of 40 s after the title card linked no program in play and first used none; without it the load, the program count and those checks are as on `main`. One program more is made than before (a hidden obstacle material compiled once before its picture is in). **Not measured:** a real chip, a cold cache, the curve's gaps, and how the load's length changes; the laptop's `battlebike.load.line` on a fresh profile is the check, and `battlebike.compileQueue` says how many were at work at once (`peak`) and how many were drawn with before their turn (`early`). Still there: the build's 0.26 to 0.35 s gaps (the environment map's three programs, drawn at once) and the pause screen's warm-up, which draws its own programs straight away.

`?noahead` draws the first frame straight away, and `?compilebatch=N` sets how many programs are at work at once (0: none held back), to compare.

#### The cold load's remaining jerks: draws and compiles in small pieces

**The laptop's REPORT 7** (issue #494; Ed, question 685, 2026-12-16), a cold Intel visit after #515: the curve's worst gap was 278 ms in `first frame` (2 over 100 ms), 242 ms in `shaders`, 192 ms in `build`, 128 ms in `pause screen`; the slowest wait on a program was down to 0.1 s. So what is left is not a program waited for. Two things it can be, neither of which shows on the software renderer here:

- *A program's first draw is not free even when it is linked*: the driver finishes it for the shape and buffer it is drawn with, and the draw's textures are uploaded. The first frame did all of that for some forty programs in one frame.
- *Eight programs handed over in one go* is sixteen shaders for the graphics process to take in at once.

**What changed** (behind the loading screen, where the browser compiles in parallel, as #515):

- **The first frame's draws, ahead and spread** (`View.drawAhead`): after `compileAhead`, one copy of each distinct pipeline the scene shows is drawn offscreen, two a frame (`AHEAD_DRAW_BATCH`), the way the warm-up's own draw does it; then the first frame. The warm-up's draw behind the title card leaves those out, so that is shorter by as many.
- **Programs two at a time** (`COMPILE_PER_TICK` in `src/render/compileQueue.ts`): still at most eight at work, but no more than two let through in one task, the calls flushed and the next two a timer's turn later.
- **The long gaps are named**: the load notes what it begins (`doing` in `src/loadProfile.ts`: scene set up, compile ahead, draw ahead, first frame drawn, warm-up samples, textures, compile, spare passes drawn, pause screen warm-up, rehearsal, start test, hold), and the curve's part of the load line ends `longest: 278 ms first frame drawn, 242 ms warm-up compile, …`: the six longest gaps over 100 ms, each with the last thing begun when it started.

**Measured here** with the extension faked (a program "finishes" 150 ms after its link): 34 pipelines drawn ahead, two a frame; the title warm's draw 111 copies where it was 150; a 40 s ride linked no program in play and first used none; at most eight at work at once. Without the fake, the load and the checks are as on `main`. **Not measured:** the gaps themselves, and how much a cold load grows (the draws ahead are about 17 frames, the pacing of the compiles at least 0.25 s); the laptop's cold `battlebike.load.line` is the check, and its `longest:` says what to do next if anything is still over 200 ms. Left alone: `build` (192 ms: the environment map's programs, drawn as they are made) and `pause screen` (128 ms), both under the aim.

`?nodrawahead` leaves out the draws ahead, to compare.

#### The long frame just after Play: the title card drawn again

**The laptop's REPORT 7** (issue #494; Ed, question 685, 2026-12-16): one frame of 175 ms about 0.2 s after Play, with 3.3 ms of JavaScript (REPORT 6: 184 ms on a remembered visit), then 50 and 75 ms.

**Not the game.** In the second after Play the game's WebGL context makes nothing new: no texture is created or resized, no buffer over a few kilobytes is filled, no program is linked (every such call was logged, here, on the real clock). What does happen is in the browser's own drawing of the page: a trace of Chromium around the click shows the title card's layer drawn again (rasterised) just as Play is pressed, 23 to 64 ms of it here on the CPU, where the second before has about 1 ms. Hiding the logo's lettering (its glows and shadows are what cost) or taking the card away with no fade removes it. On the laptop the page is drawn by the graphics chip, in the same graphics process as the game's frames, so they wait for it.

Three things each drew the card again at Play, found by switching them off one at a time:

- the card became a layer of its own only when its fade began;
- its grow as it fades (to 1.06) was a transition on `transform`, and the browser draws a layer again at the size a transform animation will reach;
- a pressed button's scale and brightness repainted the card it was part of.

**The fix** (`index.html`, `Hud.hideTitle`, `src/titleExit.ts`): the card is always a layer of its own (`will-change`), and so is each button; the grow is set by the page each frame with the transition's own easing, which only stretches the layer. Taking the layers away again once the card has gone drew what lay under them again half a second into the ride, so they stay. Measured here (Chromium's trace, 2.4 s from the click): 23 to 64 ms of drawing the page, the slowest piece 9.5 to 20.5 ms, down to 2.8 to 3.9 ms, the slowest piece 0.4 to 0.7 ms. The card's opacity and scale read back each frame follow the same course as before, ending hidden at 1.06. **Not measured:** the frame itself on a real chip; the software renderer here draws the page on the CPU, so it shows the work but not the wait.

#### Three programs linked in hyperspace: the world's spare materials

**Ed's iPhone, 2026-12-16** (Safari, a 584 s ride, `main` 6017f48): "3 programs linked in play": a MeshStandard in a river bridge's structure and underside, a MeshBasic in its lights and beacons, a MeshBasic in the sky. Not the iPhone's compile-only warm-up, and not fog, lights or a define: it happens on any device (here with `?hyperspace=near&river=near`, the bridge's two; the sky's with `?hyperspace=near` alone, the three known since #507).

**Why.** Everything in the world is marked to sink into hyperspace's void (`sinkIntoVoid` in `bend.ts`), which gives its material another program (its key ends `|void`). The world is marked as it is built, so that variant is the one compiled while loading. But a river bridge's materials are on no mesh until a crossing is built, and the sky's blend is swapped in only while the palette drifts: both were compiled plain by the warm-up's samples, and then marked the first time hyperspace found them in the world's tree (it looks again a few times a second), which made each program again, in play.

**The fix** (`View.reset`): the world's spare materials (`World.warmUpSamples`) are marked with the world. Each now has the one program, compiled while loading. Checked on the real clock as an iPhone and as a desktop: with a bridge in hyperspace, 3 programs linked in play before and 0 after (114 programs in all, where the three made it 117); the river scene's frames (`scripts/scene.cjs --scene river`) are the same picture byte for byte.

#### Firefox: waits inside the frame

**What was found** (the friend's report, `perf-reports/2026-12-16-firefox-parshendi.md`; the laptop's REPORT 8 part 3, issue #494; Ed, question 691). The same replay on the same Intel UHD: Chrome 66 fps, the game's JavaScript at most 25 ms a frame; Firefox 54 fps, 78 frames over 50 ms, each nearly all "js" (50 to 109 of 52 to 111 ms), while the pack grew. The notes on those frames ("palette step", "zeta rows", "bike ahead 3ms") add up to a few milliseconds: a palette step is under half a millisecond anywhere (colours copied into uniforms; it is on many long frames only because it happens a few times a second). Replayed here in Chromium, no frame's JavaScript was long. So the time is inside WebGL calls: a frame's "js" runs from its start to its end, calls included, and a call that has to wait for the graphics process waits there.

**What the game asked that can wait.** In play, no readPixels, getError, finish or query. One thing: the memory estimate (`src/render/gpuMemory.ts`) asked the context which buffer or texture was bound (`getParameter`) each time a new buffer was filled or a texture's storage set, 3.7 times a frame on that replay, because a ride makes about four new buffers a frame (22 MB in 40 s: bikes, rider bodies, obstacle models, zeta rows). It now keeps track of the bindings itself (bindBuffer, bindVertexArray, activeTexture, bindTexture and bindRenderbuffer are wrapped) and asks nothing: 0 such calls a frame on the replay, the estimate the same to within a megabyte.

**Naming the call** (`src/glTiming.ts`): with `?perf&gltime` every call on the game's context is timed, summed by name over the frame, and a hitch's line ends `| gl 96ms: bufferData 81ms ×4, …`. Asked for, not always on: here it added 1.4 to 1.7 ms to a frame's JavaScript, and without it a frame's JavaScript is as before (7.8 against 7.6 ms).

**The load without parallel compile.** Firefox has no `KHR_parallel_shader_compile`, so nothing can be asked about a program without waiting for it, and the first thing asked waits for every program handed over before it: the page stood still for ten seconds in one piece ("slowest ShaderMaterial 10.4 s"). There, behind the loading screen (not on iPhones, iPads and Safari, left as they were), the compile queue (`compileQueue.ts`, `serial`) now holds programs back the same way and lets them through two at a time, a frame's length between handfuls (until 2026-12-17 each handful was waited for as it went through; now a program is asked about only once it should have finished: [below](#loading-behind-the-loading-screen-question-693)); the first frame's programs go that way before it is drawn, its draws are spread as in Chrome, and the spare passes are drawn only once none waits (`settled`). The compiling takes as long; the page is never held for more than a handful. Here, where Chromium's software renderer has no parallel compile either, that path ran for real: the load 27.7 s against 27.9 s with `?noserial`, 34 pipelines drawn ahead, no program linked or first used in play, none unused at Play.

**Not measured:** Firefox. Whether the binding question was what Firefox waited on, how long its load's pieces are, and whether the stalls while the pack grows are gone, are for the laptop's Firefox to say; `?perf&gltime` is there to name the call if they are not. The new buffers themselves (reusing them, or a cap on bytes a frame) are not changed here.

#### Loading behind the loading screen (question 693)

**Ed's ruling (after question 693, 2026-12-17): "in general it is better to have loading during the loading screen, where players expect to wait, than as stutters during play."** Work goes into the loading screen even when the load gets longer, and the title card counts as nearly play: no frame there over about 100 ms either ([RULINGS](RULINGS.md#performance)). On the laptop's REPORTS 8 to 10 (issue #494), four changes:

- **The sound engine made in the load** (`GameAudio.prepare`, the load's `sound` phase, after the start test): the context, the limiter and buses, the whisper's and the ending voice's nodes, the effects and the music, on a context the browser leaves suspended (and suspended by the game where a browser would let it run: nothing is heard before a tap, as before). The first tap or key (`unlock`) only resumes it, plays one sample of silence (older iPhones start a context only for a sound begun in the gesture) and starts the watchdog; the effects play only once it runs. Before, all of it was built in Play's gesture: REPORT 9 found the 175 to 275 ms "nothing noted" frame just after Play was that, and it moved to a click on the title picture when there was one. `?nosoundload` builds it in the gesture as before.
- **The warm-up's offscreen draw and the effects' takes behind the loading screen**, not the title card: the title warm had frames of 794 to 880 ms there on the laptop ("warm-up draw", "shader compiled (MeshStandard in obstacles)", "first draw: … broken deck / crumbled start"), and the takes' building ran there too. The takes now start at the first frame, alongside the load (`sounds in at … s`; since question 697 at the start of the load, in a few renders: [below](#the-effects-takes-in-a-few-renders-report-13-question-697)), and the `sound` phase waits for the rest (up to 15 s); the load waits up to 45 s for the warm-up with its draw (8 s before, which only covered the compiling). `?titlewarm` brings back the title warm. The rehearsal's "reflection pass" frames (233 to 387 ms on the laptop) were already behind the loading screen.
- **Firefox's link waits** (REPORT 10: 67 synchronous `PWebGL::GetLinkResult` round trips, 13.2 s of a 14.4 s first-frame stage, the longest 1.5 s). The compile queue without parallel compile (`serial`) no longer asks each handful's link status straight after linking it: at most eight are handed over and not yet asked, and each is asked only once it should have finished (a learnt time after the one before it was found finished: the graphics side links them in order), so the page goes on with the load while they link and an ask rarely waits. (That pacing nearly doubled Firefox's load on the laptop and was replaced the same day: [below](#firefoxs-load-nearly-doubled-report-11).) And three.js's own check at each program's first use (its link status and logs: `renderer.debug.checkShaderErrors`, on by default and never set before) is off for players, in the game's renderer and the pause screen's; on with `?perf`, `?shadercheck` or in `npm run dev`, off again with `?noshadercheck` (`shaderChecksWanted` in `compileQueue.ts`). A program's first use still asks about its uniforms (three.js must), which waits for its link if it is not done. In play no WebGL call that waits was found here (`scripts/gl-sync.cjs --bot`, 10 s: texture uploads only).
- **`battlebike.setLevel(n)`** forces a quality level now with the hitch log on ([DEVELOPING](DEVELOPING.md#the-load-profile)), for the 1008 ms frame 1.3 s after a step down from 1.25x to 1x in REPORT 8 part 2. Not reproduced here: on SwiftShader at 640x360 and a pixel ratio of 2, eight forced changes between 1x, 1.5x and 1.5x with everything had no frame over 2.6 times the median in the 3 s after (the next frame 83 to 217 ms against a median of 83 to 217 ms), so the render targets' remaking costs a frame, not a second, here. A driver or the graphics memory on Intel UHD may differ: for the laptop to measure.

**Measured here** (SwiftShader, 480x270, `node scripts/load-profile.cjs --query perf --press 12 --gaps`, one clean run each, main at 4f98782 against this; a software renderer's milliseconds, not a laptop's, where the usual frame is 67 ms):

| | main | this |
|---|---|---|
| the load, to the hand-over | 26.3 s | 35.6 s (+9.3 s: the draw 1.2 s, the pause screen 4.0 → 10.9 s while the takes render alongside, `sound` 3.7 s) |
| everything done (main: the title warm's end) | 33.7 s | 35.6 s (+1.9 s) |
| the title card's worst frame | 1583 ms (warm-up draws of 367 to 1217 ms) | 83 ms |
| Play's first frame | 150 ms | 83 ms |
| WebGL calls that wait, up to the hand-over (`--sync`, no `?perf`) | 4.80 s (link status 1.49 s, longest 136 ms; program logs 2.50 s) | 1.51 s (link status 0.50 s, longest 21 ms; no logs; uniform counts at first use 0.66 s) |

Earlier runs on a busy machine gave the same shape (the title card 1383 and 2000 ms on main, 133 and 167 ms with this). **Not measured here:** Firefox (none here; its waits are cross-process there, where SwiftShader's are Chrome's GPU process), the laptop's Intel UHD, and iPhone Safari's sound at Play (a context made before the tap and resumed in it).

#### The effects' takes in a few renders (REPORT 13, question 697)

**The cause** (the laptop's REPORT 13, part 5, issue #494; Firefox profile https://share.firefox.dev/4D8tSRp): `prepareSfxTakes` (`src/audio/sfx.ts`) rendered the effects' 87 takes (smashes, footfalls, the market, the fights' heavy sounds, walls, pole crashes: 159 s of audio at 48 kHz) one at a time, each on its own `OfflineAudioContext`, 30 ms apart, from the end of the first frame. Each take needed the main thread twice (its render's promise, then the pause), so whenever the main thread was held, the whole chain waited: in Firefox the shader stage holds it for seconds at a time on synchronous shader-link waits (4.1 s, 2.3 s, 1.7 s…), and the chain took 20 s there against 5.5 s alone (2.8 s with no pause); in Chrome 12 s against 4.5 s. The load then waited 2 to 9 s in its `sound` phase in Firefox, about 2 s in Chrome. Ed chose the fix (question 697, 2026-12-18); loading only: the game sounds and plays the same.

**The fix:**
- **Started at the start of the load** (`main.ts`, straight after the address is read), not at the end of the first frame, with no pause between takes. The context the game plays from is still made in the `sound` phase and left suspended until the first tap (`GameAudio.prepare`, `armSfx`), as before: only the offline renders moved.
- **In a few renders, not 87** (`renderBatches`): the takes sorted by length and packed into batches of up to 32 channels (`BATCH_CHANNELS`, the Web Audio floor for an `OfflineAudioContext`'s channels and a `ChannelMergerNode`'s inputs), a new batch when a take is over 1.6 times the batch's shortest (`BATCH_STRETCH`), so the market's 8 s air renders alone: 6 batches in all. Each take is on a channel of its own (two for a pole crash), its Sfx into its own `ChannelMergerNode` input through a gain of 1 with the channel count and mixing its own context's destination had; all start at the batch's time 0, so each take is the same graph at the same times as on its own context, and nothing in one channel reaches another. The batch is rendered once and cut into the takes' `AudioBuffer`s (with `copyFromChannel` and `copyToChannel` through one scratch array). The graphs are built in the takes' own order (the first take makes the noise from its own dice, as before) in slices of about 8 ms (`BUILD_SLICE_MS`), handing back to the page between; a batch starts rendering once its last take is built, at most two at once (`BATCH_RENDERS`), and its context is let go once it is cut up. A batch the browser refuses is rendered take by take.
- **Firefox: each take on its own context, eight rendering at once** (`renderParallel`, `PARALLEL_RENDERS`). In Firefox a take's samples depend on the other takes on its context: batched, they came out up to 28 dB under its peak apart from the chain's in a laser, 45 dB or more in the rest (walls and the market's air the same; `scripts/sound-batches.cjs --browser firefox --way batches`). Found by elimination here: a smash's samples changed when a second, silenced take shared its context only if that take played triangle oscillators (its clatter), never with sines, noise bursts or a lone oscillator. That fits Gecko's band-limited oscillator tables, one per shape (square, triangle, sawtooth) per context, which, as we read its source, are rebuilt and normalised again when an oscillator asks for a lower note than any before (not checked against the source here). Chrome makes its tables once, whole, and its batches match. A stalled main thread now holds one round of renders, not every take.
- **Memory:** the takes are the same 87 buffers as before (about 33 MB of samples); while the batches render, up to two whole batches (the largest 9.4 MB: 32 channels of 1.6 s) are held beside them. A first version cut the takes with `getChannelData` and rendered all six batches at once: `npm run mem`'s JavaScript heap peak went from 112 to 117 MB (main, three runs) to 141 to 188 MB (budget 220). On a blank page (`--js-flags=--expose-gc`) both ways came back to the same 1.3 MB once the takes were dropped, so nothing leaked; Chrome counts a buffer's samples on the JavaScript heap once a script has asked for its channel data (the chain's takes after a collection: 21.7 MB; the batches' copies: 38.9 MB). Cut through a scratch array, two batches at once: 21.8 MB, as the chain. Now (three runs): 117 to 122 MB, against main's 112 to 117 MB and the old way's 117 MB in this build (`?soundchain`): the takes are now all in before the measure, where main's were still rendering.
- **Switches:** `?soundchain` the way before (one at a time, 30 ms apart, from the end of the first frame); `?soundway=batches|parallel|chain` any way (from the start of the load; `chain` from the first frame); `?soundfrom=load|frame` when (question 700). `battlebike.sfxWay` says which ran. Since question 700 WebKit renders `parallel` too (below).

**It sounds the same** (`node scripts/sound-batches.cjs [--browser firefox]`: every take rendered both ways on a blank page, `src/audio/sfx.ts` alone, compared sample by sample after the levelling):
- **Firefox 155** (Playwright's, here): all 87 takes identical to the sample, the parallel renders against the chain; both ways repeat exactly from run to run.
- **Chromium 158** (headless, here): the chain itself is not the same to the sample from one run to the next (a float's last bit or two). Six runs of the batches against the chain, by kind, the largest difference and, in brackets, against the take's peak; beside it three runs of the chain against itself:

| takes | count | batches against the chain | the chain against itself |
| --- | --- | --- | --- |
| smash | 26 | 6.0e-7 (−129 dB) | 4.8e-7 (−130 dB) |
| footfall | 12 | 4.8e-7 (−130 dB) | 4.8e-7 (−130 dB) |
| market, market air | 3 + 1 | 6.0e-8 (−139 dB) | 6.0e-8 (−139 dB) |
| fight: shell, its hit | 4 + 4 | 6.0e-7 (−129 dB) | 7.2e-7 (−130 dB) |
| fight: rocket | 4 | 0 | 0 |
| fight: rocket's blast, jolt, laser, blow | 4 each | 5.4e-7 (−128 dB) | 5.4e-7 (−130 dB) |
| wall | 9 | 3.6e-7 (−132 dB) | 4.8e-7 (−130 dB) |
| pole crash (stereo) | 8 | 5.4e-7 (−128 dB) | 5.4e-7 (−127 dB) |

  So the batches differ from the chain no more than the chain differs from itself: the largest, 6e-7, is 124 dB under full scale, far under a 16-bit sample's step (−96 dB) and far below hearing. (Four runs of the batches against themselves: up to 6.6e-7. A first version, all six batches at once, once differed from itself by 1.9e-5, −100 dB, in one take of five runs.) Alone, the takes took 1.6 to 1.7 s batched against the chain's 5.2 to 5.7 s (with its 30 ms pauses) in Chromium, 1.2 s in parallel against 6.7 s in Firefox.

**Measured here** (`node scripts/load-profile.cjs`, 1864x983; main at 7ac5672 against this, two cold runs each; Chromium on SwiftShader, Firefox 155 on llvmpipe under `xvfb-run --headed`, after one run each way to fill Mesa's shader cache, which made the first pair 59.7 against 30.6 s):

| | main | this |
| --- | --- | --- |
| Chromium: the load | 42.5, 42.6 s | 38.6, 39.8 s |
| Chromium: `sound` | 3.2, 3.3 s | 0.1, 0.1 s |
| Chromium: sounds in at | 37.5, 37.5 s | 8.5, 9.2 s (4.0, 4.2 s with all six batches at once) |
| Firefox: the load | 34.6, 30.9 s | 26.2, 27.3 s |
| Firefox: `sound` | 4.6, 4.3 s | 0.0, 0.0 s |
| Firefox: sounds in at | 30.6, 27.6 s | 3.6, 3.6 s |
| Chromium, this with `?soundchain` | | 41.8 s; `sound` 3.6 s; sounds in at 36.8 s (the way before, as main) |

The first frame here was up to about 1 s longer with this (the takes rendering beside it, on the same CPU as the software renderer); the load as a whole 3 to 4 s shorter in Chromium and 4 to 8 s in Firefox. (Firefox measured before the batches were capped at two at once; Firefox renders in parallel, which that does not touch.) **Not measured here:** the laptop's Firefox and Chrome (for the laptop to measure, against REPORT 13's 32.8 s and the `sound` phase's 2.3 to 3.2 s), and iPhone Safari (batches, as Chrome; its takes not compared here).

#### iPhone freezes after the batches (question 700)

**What Ed saw** (iPhone, Safari, 2026-12-19): since #534 the game froze for well over half a second on pressing Play, on pausing, and during the ride (the pause screen's worst frame: 640 ms at t 31 s on a first visit, 806 ms between about t 14 and 19 s in a fresh private tab), always after the takes were all in. With `?soundchain` the worst frames were 207 and 47 ms.

**What was found here, and what was not.** The cause is not confirmed on an iPhone. Here, in WebKitGTK 2.52 (Ubuntu's `webkit2gtk-driver`, driven over WebDriver under Xvfb with a PulseAudio null sink; Playwright's own WebKit could not be downloaded in this container), on a blank page with `src/audio/sfx.ts` alone:
- the 87 takes took 1.1 s batched, 1.5 s in parallel and 5.0 s in the chain, with no gap over 50 ms on the main thread in any way while they rendered;
- every OfflineAudioContext was collected afterwards in every way (a FinalizationRegistry: 6 of 6 batches, 87 of 87 in the chain), so the batches leave nothing behind for good; one batch's context lived about 15 s longer than the rest;
- the takes then played every 150 ms for 30 s, with suspends and resumes and garbage made each time, with no gap over 50 ms in either way. But the live AudioContext there stayed `interrupted` (no sound device the container's WebKit would use), so a take played on a running context was not reproduced.
- From WebKit's source: both ways render at 48 kHz (`TAKE_RATE`), so neither is resampled more than the other; a buffer made with `createBuffer` and filled with `copyToChannel` (the batches' takes) is played exactly as a context's rendered buffer (the chain's); a finished OfflineAudioContext holds nothing that keeps it alive.

So two suspects remain, and Ed's runs tell them apart: (a) the batches themselves: about 40 MB of whole-batch renders made and dropped, and graphs of up to 32 takes on one context, garbage that a large collection or iOS memory pressure may meet later in play; (b) the timing: since #534 the takes render from the start of the load, alongside the shader warm-up, and the load no longer waits about 3.4 s for them in its `sound` phase.

**The change:** WebKit (`appleAudio` in `src/audio/sfx.ts`: "AppleWebKit/" without "Chrome/", so Safari and every iPhone browser) renders the takes as Firefox does, `parallel`: each take on its own context as in the chain, the takes the contexts' own rendered buffers (nothing cut, no whole batch held), eight rendering at once, from the start of the load. That rules out suspect (a) and keeps most of #534's speed (1.5 s against the chain's 5.0 s here). Chrome keeps the batches. `?soundfrom=load|frame` sets when the takes start whatever the way; the `?perf` report now ends with the 8 longest hitches since the start as well as the last 20 (Ed's first `?perf` run kept only the last 20, from 51.8 s of 104 s, so the press of Play was out of it); and the hitch log notes `sound takes in (way)` and `a take played for the first time`, so the iPhone's runs can separate (a) from (b).

#### The dial's glow made ahead (Firefox, 2026-12-17)

**What was found** (the laptop's REPORT 10, issue #494, the Graphics profile of the friend's replay in Firefox 162: https://share.firefox.dev/4ARZIAE). About 77% of the samples in the 177 frames over 50 ms (100 to 317 ms each) were the dial's seven-segment painter (`src/dial.ts`): each lit segment filled with a `shadowBlur` glow and filled again with a wider one for the bloom, on every redraw (each change of the number, each frame of the third of a second a change plays, each visible step of the palette's drift), plus the ticks' glow. Firefox's 2D canvas blurs a shadow in software, a segment at a time; Chrome's does it off the main thread. GC was about 3% of those frames.

**The fix** (`src/dialGlow.ts`, `src/dialShape.ts`; Ed chose "all of it" for the Firefox work, question 693, under his ruling that loading belongs behind the loading screen, not in play). Nothing is blurred on a redraw any more:

- **Every glow is made once, as a white mask on a small canvas of its own**: each segment's own glow and each digit's bloom at the flash levels a change passes through (the blur widens with the flash: levels a tenth apart in blur, 14 for the segments' and 7 for the bloom's, `GLOW_LEVELS`; a redraw takes the nearest), each tick's glow at rest, and each tick's glow in the sweep at three widths. They are drawn exactly as the dial drew them, `shadowBlur` and all, but shadows only (the shape thrown far off the canvas, its shadow thrown back), the wide ones at a lower resolution (never under 4 pixels of blur) and drawn back up smoothly. 292 cells, 1.1 to 1.4 million pixels (about 5 MB) at a desktop's or a phone's size, and a tinted copy of each cell once it is first drawn (about 50 at rest); made in 14 to 20 ms here, at the dial's first draw (behind the loading screen) and again only if the window changes size (the old ones then dropped). `npm run mem`: 2D canvases 30 MB on main, 35 MB with this (budget 44).
- **The colour costs nothing to change**: each cell is tinted in the accent on a second small canvas when it is next drawn after the colour moves (a palette change, or the drift's steps), so a palette change in play remakes nothing and tints only the cells drawn. (One sheet for all the cells, tinted whole or a cell at a time, was tried first: a canvas drawn into is copied whole the next time it is drawn from, and the sheet's tinting cost more than the shadows had.)
- **A redraw copies the glows and draws only the sharp shapes**, in the old order: each segment's glow and then the segment (each glow laid over the segments before it, which shows in the flash), then the bloom added. The ghost segments, the ticks and the sweep's strokes are plain paths as before.
- **The halo the old drawing left is kept.** Drawn with `shadowBlur`, the dial left the bloom's blur set after its last digit, so each redraw after the first laid the ticks in with that blur as a shadow: a wide soft halo round the whole half ring (and, while crossing into hyperspace, round the crystals and their glow). It was never meant, but it is the look players have had since the bloom came in (2026-12-10), so it stays: the ticks (or the crystals) halved down to a few pixels of blur, blurred on a canvas a few dozen pixels across, and drawn back up under them (`Dial.shadowUnder`).
- `?dialshadow` draws the glow the old way, to compare.

**Does it look the same?** The dial's own canvas over a plain ground (`node scripts/dial-change-frames.cjs --canvas`), main at c28ead5 against this, every frame of six scenes (up and down, 99 to 100, a second lap, 15 to 16 digits, a palette change at rest and a change after it, a change in hyperspace) on a desktop and a phone (pixel ratio 2): the mean difference per channel 1.1 to 2.3 levels of 255 by scene; the largest in any pixel 33; at rest about 0.75. The two runs of main against each other: 0 (the harness is exact). What differs is faint: the wide glows' nearly clear pixels round a level differently (8-bit sums of a blur made ahead against one made on the spot), most where many digits roll at once at low alpha (16 digits rolling: up to 5 levels' mean for the fifth of a second the roll takes). By eye, side by side, they are the same.

**What it costs now.** `battlebike.dialBench()` (`node scripts/dial-time.cjs`, Chromium here, software 2D canvas): a dial off the page through 30 changes, each drawn for its third of a second, a drift step at rest after each; per redraw, the script alone (`js`) and with the canvas made to finish drawing (`done`, which is what a browser drawing the canvas on the main thread pays), median / 95th percentile / worst, ms:

| | `shadowBlur` (before) | made ahead (this) |
|---|---|---|
| desktop, 5 digits, done | 9.3 / 14.4 / 19.6 | 3.6 / 7.4 / 24.3 |
| desktop, 12 digits, done | 26.6 / 38.9 / 64.6 | 5.7 / 12.7 / 52.4 |
| phone (ratio 2), 5 digits, done | 33.1 / 48.7 / 63.4 | 7.9 / 15.3 / 37.7 |
| phone (ratio 2), 12 digits, done | 442 / 723 / 1081 | 17.4 / 36.3 / 65.6 |
| script alone (any) | 0.2 to 0.4 median | 0.5 to 0.7 median |

The script alone is a little more (more calls, each cheap); what the canvas has to do is 3 to 25 times less, most for long numbers at a high pixel ratio, where the old blur's area grew with every digit. The glows' making: 14 to 19 ms, once.

**The friend's replay on the bench** (`node scripts/replay-hitches.cjs CODE --lead 30 --over 50`, Chromium on SwiftShader at 236x420, 1950 frames; the code from `perf-reports/2026-12-16-firefox-parshendi.md`): 12 frames over 50 ms on main and 12 with this, run one after the other on an otherwise idle machine (an earlier pair, run beside other work, gave 6 and 10). None is the dial: every one is rider bodies, obstacle models, the bike ahead or the reflection pass. Chromium draws the dial's canvas off the main thread, so this replay could not show the dial's cost here; the long frames it fixes are Firefox's.

**Two allocations in play** from the same report's JS Allocations profile (https://share.firefox.dev/4k0OiDp): the programs' evening-out hook on every object's `onBeforeRender` (`shareObject` in `src/render/programShare.ts`) made an array of one material per object per draw (10% of the sampled bytes): it no longer makes one. The road's height at a distance (`src/render/elevation.ts`, called many times a frame) looked for the fork with `find` and a closure on every call (17%): a plain loop now.

**Not measured:** Firefox (no Firefox here); `await battlebike.dialBench()` in the laptop's Firefox console gives its numbers, and the friend's replay under its profiler whether the long frames have gone.

#### Firefox's load nearly doubled (REPORT 11)

**What the laptop saw** (Firefox 162 on Intel UHD, ANGLE D3D11, no parallel compile, `?perf&noshadercheck`; REPORT 11 on issue #494): after #527 the load took 54 to 62 s, against 28 s (REPORT 9) and 36.9 s profiled (REPORT 10). The shaders stage grew from 7.6 to 12.7 s to 28 to 32 s, its compile from 6.7 to 9.8 s to 22 to 27 s, with `peak 8`. It was smoother (one stall over 100 ms instead of several of 1 to 2 s), and about 155 synchronous link-status round trips were still made, with 8 s less waiting in them.

**Why.** #527's `serial` pacing asked each program its link status only once it should have finished: `lag` after the one before it, `lag` learnt from the asks that waited. One slow program (the laptop's slowest took 1.5 to 4.3 s) taught it a `lag` up to its cap of 1.5 s, and an ask that did not wait shrank it by only 15%. Meanwhile all eight let through sat unasked, the queue could not let any more through, and the graphics side, long finished with them, had nothing to link: after each slow program about ten seconds went by mostly idle. In a model of the load (`test/compileQueue.test.ts`: the graphics side links in turn, an ask waits for its program, 125 programs of 20 to 100 ms with four of 1 to 2 s and one of 4 s), 17 s of linking took 27 s with that pacing, 19 s with the pacing before #527 and 17.2 s with the one below.

**What was done** (`src/render/compileQueue.ts`, `SerialPace`; Chrome and anything with parallel compile untouched):

- **`full`, the default.** The learnt `lag` is capped at 250 ms. When all eight are out and more wait their turn, the oldest is asked anyway once it has been out as long as all eight should take (`max × lag` from its own hand-over, not from the one before it). So after a slow one, those linked behind it are asked at once and the graphics side is given the next. In the model, the load is as long as the linking itself (17.2 s for 17.1 s), and the page waits 11 s in asks, against 17 s before #527 and 8 s with #527's pacing.
- **`?serialpace=learnt`** brings back #527's pacing and **`?serialpace=now`** the one before it (each go's two programs asked straight after their link). **`?serialpeak=N`** sets how many are out and not yet asked (8 by default; `?compilebatch` sets it everywhere). The load line says which ran: `not parallel (full, peak 8 of 8)`, and so does `battlebike.compileQueue` (`pace`, `max`).
- `checkShaderErrors` stays off for players (#527 removed 192 synchronous compile-status calls).

**Measured here:** only the model. Playwright's Firefox 155 runs here (`load-profile.cjs --browser firefox --headed` under `xvfb-run`), but on llvmpipe, where a link takes no time: the three pacings load alike there (23.8 to 24.0 s, compile 0.6 to 0.7 s; the build before #527, 34.0 s, its rehearsal 13.5 s against 8 s now). Firefox's slow links are ANGLE's D3D11 compile on Windows: **for the laptop to time**, `?perf&noshadercheck` against `&serialpace=now`, `&serialpace=learnt` and `&serialpeak=2`.

Also since REPORT 11:

- **`battlebike.setLevel(n)` holds the level** until the next `setLevel`, and `setLevel(null)` frees the ladder ([DEVELOPING](DEVELOPING.md#the-load-profile)). A forced step up used to come back down about 2 s later, "too slow after stepping up".
- **Sound at Play.** In Chrome the context ran 0.67 to 1.71 s after Play on the laptop, `resume()` asked 0.02 s after the key. The context is made before any gesture and kept suspended, so Chrome starts its output only at `resume()`; in headless Chromium here `resume()` resolved 0.16 s after a key and the state change came at 0.26 s. A page cannot start the output before a gesture, and a key is the earliest one. Two things changed. A **mouse press** (`pointerdown`, which Chrome and Firefox count as a gesture) now asks for the resume, not only its release: here the context ran 0.07 s after the press, before the button came up. Touches are left to `unlock` at their end, with its sample of silence, as iPhones need. And **the effects wait for the clock to run** (`armSfx`): before, they were let loose at the gesture, and any started before the output had come up were all heard at once when it did.
- **The title card's frame of 142 to 150 ms in Chrome** ("nothing noted", js 0) was not reproduced here: SwiftShader's worst on the card is 83 ms, and its usual frame is 50 to 67 ms. With no JavaScript in it, the frame is the browser's own work: the compositor, painting or the GPU. A guess, untested: the card's first showing, where its layers (the blurred veil over the live game, the lettering at device pixel ratio 2) are painted for the first time.

#### Firefox: "in-play" hitches that were the load (REPORT 14)

**What was read** (the laptop's REPORT 14, issue #494, Firefox 162 on Intel UHD): the report's "longest hitches since the start" were taken for hitches in play: 905, 876, 630, 496, 450 and 405 ms with js 0 to 1 and nothing noted, a 585 to 713 ms frame at about 23 s with `shader compiled (3 not in the scene)`, and a 528 ms frame at 12.4 s with 416 ms of JavaScript and about 70 first draws.

**What they were:** the load. The hitch log's clock starts with the page, not with Play, and the load took 27.9 s: every one of them, at 3.1 to 23.2 s, was behind the loading screen, where the distance shown is the rehearsal's and the warm-up's (10 to 316 m "on 2"). Set against the phases of a load like it (REPORT 14's A1: first frame 1.4 to 13.4 s, shaders to 21.8 s, pause screen to 24.8 s), 23.2 s is in the pause screen phase, the pause screen's warm-up making its three programs on the game's renderer, as it should; 12.4 s is near the end of the first frame, drawn once its ahead-compile had given up, its first draws all at once; the js 0 frames fall in the first frame and shader stages, where Firefox's graphics process links and the page waits on it. None reached the screen as a stall: the loading screen's curve, drawn in a worker, had one gap over 100 ms in A1 (1.4 s, compile ahead). Reproduced here (Firefox 155 and Chromium, riding with pauses): hitches behind the loading screen carry the rehearsal's distances; no program was linked or first used after Play, at the first pause included, on main and on 6e25794.

**The change** (`src/perf.ts`, `src/main.ts`'s `stage`; the overlay only, players see nothing): each hitch line says where the game was (`[loading]`, `[title]`, `[tutorial]`, `[play]`, `[paused]`), the report's first line says when play first came (`at 51 s (the clock starts with the page; play first at 29.4 s)`), and the report ends with the eight longest hitches in play alone, which the load's otherwise crowd out of "longest hitches since the start".

**Not known:** play's own hitches on the laptop in Firefox: REPORT 14's ride ended at 54 fps with a worst of 91 ms over its last 10 s, and the pause's opening frames were 124 to 261 ms; the in-play list will say.

#### Firefox: programs made for placeholders (question 703)

**What the waits say** (REPORT 13 part 5, the laptop's profile: the main thread's long stalls in Firefox were all synchronous waits for a link, in the compile queue's `askDue`, in its wrapped program calls and in three.js's `getUniforms`). Firefox has no `KHR_parallel_shader_compile`, and its graphics process links programs one at a time, in the order they were handed over: a first ask about any program (its link status, or three.js's `ACTIVE_UNIFORMS` at its first use) waits for every link handed over before it. So fewer asks, or later ones, move the wait but do not shorten it: the linking itself is the cost, about 145 ms a program on the laptop (REPORT 13: a first frame of 11.5 s, in which 79 programs are linked, by the count here). Asking lazily, reading uniforms lazily or batching the asks keeps the main thread free while the links run, but the load waits for the last link all the same; it pays only where the main thread has work to do in the meantime, and in the shader stages it has little (the warm-up's samples, 0.5 s on the laptop). Fewer programs to link is what shortens it.

**What was found** (`load-profile.cjs --sync`, which now sets each wait in its load phase and lists the longest first asks with what asked, here in Firefox 155 on llvmpipe with Mesa's shader cache emptied before each load): 7 of the 125 programs were for placeholders, parts whose shape has no positions yet (an obstacle's and a rider's parts until a vehicle is shown, the broken deck and the crumbled start until one is planned, the broken deck's glow). The scene's were already compiled on the stand-in (`compileScene`), but the warm-up's samples were compiled as they were, and the warm-up's draw drew a copy of each: three.js picks a program before it finds there is nothing to draw, so each made one for a shape with no positions or normals (five lit, MeshStandard with the city's point lights, two MeshBasic), linked at that first draw. Play does not draw with them (none was linked in play in the bench runs below): a part has its real shape by the time it is shown.

**The change** (`placeholder` and `keepPlaceholders` in `src/render/warmKeys.ts`, `src/render/viewWarmUp.ts`): the warm-up compiles the samples' placeholders on the stand-in, as `compileScene` does the scene's, and draws no copy of a placeholder. 118 programs at the hand-over instead of 125, 96 warm-up draws instead of 103. `?placeholders` compiles and draws them as before, to compare. Every browser, loading only: nothing drawn changes (two frames of the city, steps 60 and 180, pixel-identical to main's).

**Measured here** (main at 5a2f523 against this, two cold loads each, one after the other):

| | main | this |
|---|---|---|
| Firefox: programs, warm-up draws | 125, 103 | 118, 96 |
| Firefox: WebGL calls that wait, in all | 10.4, 11.2 s | 8.5, 7.9 s |
| Firefox: waits in the warm-up's draw | 2.5, 2.5 s (7, longest 2.0 s) | none over 5 ms |
| Firefox: the load | 41.3, 45.6 s | 42.3, 41.0 s |
| Chromium (SwiftShader): the load | 33.9, 33.5 s | 32.7, 31.8 s |
| Chromium: the warm-up's draw | 0.8, 0.9 s | 0.2, 0.3 s |

Firefox's whole load here is too noisy to read (llvmpipe draws in software: its pause screen phase ran from 5.7 to 14.8 s from load to load, its draw stage 0.3 to 8.5 s with no link waited for in it); the waits are the measure. Programs linked in play: none in four bench runs (`bench.cjs`, 900 to 1500 frames: seed 3; seed 7 at a million; seed 11 from 6 km; seed 19 at five million from 3 km), none first used in play.

**Not measured:** the laptop. At about 145 ms a link, seven fewer programs would be about 1 s of Firefox's load, more if the lit ones link slower than the average, as they do here; and seven fewer draws in the warm-up's draw stage. **For the laptop to time:** default against `?placeholders`, and, now that the sound no longer waits at the end of the load (#534), `?serialpace=now` again: in REPORT 12 it gave the shortest first frame and shader stages (10.1 to 10.5 s and 8.7 to 8.8 s against 11.4 to 11.5 s and 9.4 to 9.5 s), and lost only to the `sound` wait.

**Next, if the laptop confirms the shape:** fewer programs still. The rest of the 118 are real (each drawn in play), but some may merge with no change to the picture, as the 35 did (`scripts/shader-audit.cjs`, [the shader audit](#the-shader-audit-and-the-programs-merged)); and the warm-up's samples (0.5 s on the laptop) could be built while the first frame's programs link.

### Warm-up and frame costs, 2026-12-12

Compared with `73d717d`, the sample stage builds 17 throwaway bikes instead of 37. The retained bodies and fixed head seeds covered 33 distinct bike pipelines in a Chromium audit of the original bodies and heads 1–100. Recheck coverage after changing materials or vertex layouts. The offscreen draws use a small scene with the same light types and fog so each batch avoids two walks of the city.

CPU sample construction yields to the browser between 12 ms batches, so it can proceed when a slow frame delays the next animation callback. GPU uploads and draws stay spread across frames. To isolate construction when a software renderer stalls, pass `--skip-draws` to the load profiler. This disables WebGL draws and invalidates overall timing.

With full draws enabled, `node scripts/load-profile.cjs --angle default --size 640x360` gave the following results in headless Chromium on the same cloud host with the test suite idle. One run per production build, so treat the differences as indicative. Both compiled 113 programs before the title and one during the title warm.

| Milestone | Main | Updated |
| --- | ---: | ---: |
| Sample construction | 4.4 s | 3.9 s |
| Title visible from navigation | 15.2 s | 14.4 s |
| Title warm complete from navigation | 32.9 s | 31.4 s |

The title warm still dominates the remaining delay for an immediate Play. Software rendering magnifies this cost. Retest on physical devices before changing which programs are drawn ahead.

A separate 390×220 seeded city run (seed 3, score 30, skip 800, quality 3, frames 11–40) submitted the same median 747.5 draw calls and 317,664 triangles. Median JavaScript time went from 16 to 15 ms and p95 from 51.8 to 49.5 ms. Frames over 100 ms went from one to two. This short sample still shows hitches. At frames 15 and 40 the total absolute RGB difference across each screenshot was eight channel levels.

* Hyperspace streams at most 18 rows of 1 KiB each per ordinary frame. The first upload and a large hidden backlog use the full 2 MiB texture. Without a fork, two hidden ribbons skip 26,280 vertex updates per frame.
* Across 805 seeded obstacle builds, the three across-road transporters had the highest median build times. They use roughly 7,800 triangles each. Tank graveyards reach about 10,000 and the tracked industrial mech about 7,000. All sampled geometry attributes matched byte for byte after changing the edge and colour builders.
* For device checks, record a cold load and immediate Play, then compare `?market=near` with `?market=0`, `?river=near&seed=5&riverscene=field` with `riverscene=none`, and the first jump at `?score=65536&ramp=near`. Look for long frames on first appearance separately from sustained slow frames.

### Ed's laptop (Windows, Chrome, Intel UHD, 2026-12-09)

**Ed's laptop (Windows, Chrome, Intel UHD, 2026-12-09)** loaded in 19.9 s after #280: the first frame 5.6 s and the warm-up's draw 5.5 s (125 copies, about 44 ms each: there the graphics pipeline is made at the first draw), the compile itself 2.4 s with parallel compiling.

Two things followed. The first frame's shaders were compiled in parallel before it was drawn (`View.precompile`, the `precompile` phase, #284; taken out again on 2026-12-10, below); `node scripts/load-profile.cjs --fake-parallel` runs the parallel path here (a stand-in for the extension; its times mean nothing, SwiftShader has none).

And the program count was looked into: 129 programs after a load (64 MeshBasic, 33 MeshStandard, 22 ShaderMaterial, 8 Sprite, 2 others), which differ by their maps, vertex colours, defines and their own shader hooks (the bend, the mists, the near fade, the remap, motion); folding them together is a larger change to the materials, not made here.

A plain reload on the same build was slower, not faster (31.9 s: first frame 6.1, compile 4.2, draw 8.1, hold 5.5): Chrome's cache of compiled programs did not help there, so what costs is making each pipeline at its first draw (about 65 ms each that time), and the number of distinct programs is what would cut it.

His hold of 2.9 to 5.5 s was the loading screen waiting for three frames under 50 ms that a 14 to 26 frames a second device never draws, then its 2.5 s patience: frames that come steadily now count as smooth too (`SmoothStart`, [SCREENS](SCREENS.md#loading-screen)).

Drawing the warm-up's copies for what can only appear far into a run (hyperspace, the later eras' bikes) after the hand-over was tried and left out: only 14 of the 125 copies are theirs alone (the rest share pipelines with what is drawn from the start), about 0.6 s on his laptop.

### Ed's laptop after #284 and #286 (2026-12-10): 22.4 s

**Ed's laptop after #284 and #286 (2026-12-10): 22.4 s**, `script 0.3 + build 1.3 + precompile 4.8 + first frame 4.1 + shaders 9.2 (samples 1.0, compile 2.8, draw 5.4 (124 copies), 108 programs, parallel) + next frame 0.3 + hold 3.0; alongside: fonts in at 10.7 s`.

**The precompile did not pay for itself, and is gone.** It compiled the right programs (here, of the first frame's 69 programs 62 were made by the precompile and only 7 more by the first frame: no key differed, nothing was compiled twice), but on his laptop the first frame still took 4.1 s after it, 8.9 s together against 5.6 s without: there the cost is making each pipeline at its first draw, which compiling ahead does not do.

**The warm-up's draw is done behind the title card** (above): the load now ends once the city's first frame is drawn, the rest of the shaders compiled and the fonts in (or 4 s of waiting for them), and the hold met. The samples and the compiling stay in the load: they cost little more than its wait for the fonts, and behind the title card, where each frame also draws the city, the samples took about four times as long.

**The load profile's line goes on after the load**: `load … s = … + hold …; alongside: fonts in at … s; title warm 7.5 s (draw 7.5 (124 copies), 1 programs, 0.1 s waiting on them), done at 20.5 s` (`title warm still going` until it is; `titleWarmBegin` and `titleWarmDone` in `src/loadProfile.ts`; the stored line is written again when it is done).

Measured here (SwiftShader, 1200x803, `node scripts/load-profile.cjs`, which now waits for the title warm too, and `--press S` to press Play S seconds after the hand-over): the load **20.9 s on main, 11.1 to 12.2 s with this** (19.9 to 10.3 to 11.5 s with `--fake-parallel`); the title warm 12.5 to 13.8 s here (a frame of the title card is about 480 ms on SwiftShader, so it goes at one copy a frame); Play pressed 1 s after the hand-over waited about 6 to 7 s, the pulse showing, and the ride's first frames were not slow. Without the layers, the title warm's draw was 36 s here, with them 13 to 19 s. In play the same one program was linked at the start of the ride as on main (none more).

**Expected on Ed's laptop**: the load about 22.4 − 4.8 (precompile) − 5.4 (draw) + 1.5 (the first frame without the precompile) ≈ 13 to 14 s, then the title warm about 5.4 s of drawing spread over some 124 frames of the title card (10 to 12 s, the title card's city at about 10 frames a second meanwhile); Play pressed at once waits at most the 5.4 s the draw would have added to the load, so the time to play is never longer than before and is about 8 s shorter for anyone who reads the title card first.

### The shader audit, and the programs merged

**The shader audit, and the programs merged** (Ed, 2026-12-09: "shaders are the heaviest part of the game, and we have 129. Are they all the same weight…?"; then question 559, "yes, merge the 35").

`node scripts/shader-audit.cjs [--only city-start,hyperspace] [--no-impact] [--out FILE]` loads the built game on the bench's harness at five places (the city at the start, a busy city, the city at a million, a sunset city in the steel palette, hyperspace) and lists every program the renderer has made: its kind and name, its defines and the game's own uniforms, which objects use it, its vertex and fragment source as compiled, and the time to compile and link it alone in a fresh context (the first time only: the browser caches programs by source). Then, for each frame and each program drawn in it, it hides every material using that program and draws the frame again, counting the pixels that change by more than 8 of 255 (pixels that differ between two draws of the unchanged frame are left out). Programs count as the same from page to page by their kind, name, source and defines (three.js's cache key carries ids). The audit, with a table of every program and its recommendation, was published for Ed as a page. It found 129 programs with only 79 distinct sources. Built, 16 of them merged with nothing drawn differently, 129 to 113 over the five places (`src/render/programShare.ts`, a hook on every mesh's and sprite's onBeforeRender and on the warm-up's samples before they compile):
- **Unlit materials without a texture get a 1×1 white one.** Colour times white is the colour, so they share the textured variant's program (`USE_MAP`). The city's towers are left out: their own hooks branch on `USE_MAP`.
- **Shapes drawn only unlit get zero normals** (`HAS_NORMAL`). An unlit material reads normals only to take shadows, which the game's scene never does.
- **One pass for some see-through two-sided materials.** three.js draws these twice, back faces then front, each pass its own program (`FLIP_SIDED`). One pass draws the same for additive materials that write no depth (light adds the same in any order), and for the neon signs, which are flat sheets where no pixel shows both sides.
- **The bloom's five blurs are one program.** Each now has the longest kernel's number of taps, its own padded with zero weights, and a loop that stops at its own length: the same taps, the same cost.

The audit had counted 35. `OPAQUE` (transparency and blending), `FLIP_SIDED` and `DOUBLE_SIDED` on lit materials (they flip the normals the light falls on) cannot be evened out without changing what is drawn, nor can fog, flat shading or the environment maps; those 15 look-changing merges wait for Ed to see side by side. Checked: the five places, a deeper hyperspace frame and the pause screen drawn on main and with the merges are identical to the pixel (0 of 921,600 pixels differ in each). To count again, run the audit with `--no-impact`.

## Measuring a build

### The bench

`node scripts/bench.cjs` measures a frame on the software renderer (Chromium with SwiftShader) under a deterministic harness: a fixed 60 Hz clock, seeded `Math.random`, `?seed=3&score=30&skip=800&quality=3`, so the same build always draws the same frames. It reports draw calls, triangles, shader programs, textures and render targets per frame, the JavaScript time (`--profile` splits it by source file), the time of each render pass (`--passes`), a restart (`--restart`), which parts of the scene cost the most (`--ablate`), what each draw call drew (`--breakdown`), and the quality's own steps on a slow clock (`--auto --fps 20`). `--size phone` is 390x844 at 2x; `--shots 12,120,360` saves those frames, and `node scripts/pixdiff.cjs a.png b.png diff.png` compares two.

`--profile` also lists the functions that cost the most (`profileTopFunctions`, by where each starts in the source, three.js's own included), and the report gives the frame's JavaScript p99 beside its median and p95. `node scripts/gl-calls.cjs` counts what each drawn frame sends the graphics card on the scene harness: draws, program switches, uniform calls and kilobytes by uniform name, texture binds and buffer uploads (`--scene city,hyperspace,fight`, `--dist` another build); its JavaScript times include the counting, so compare builds with it, never a real clock.

`--hitches` turns on the overlay's notes and lists every frame whose JavaScript took over 50 ms with what happened in it (with `--real-budgets` the game's own time budgets read the real clock, as in play: below, *A change of number*), `--bot` rides (a swipe up every 1.5 s, a lane change now and then, its own dice) so new things keep arriving, `--alloc` says which source files, lines and call stacks allocate the most memory a frame, and `--eval "code"` runs a line in the page once the game has started (`battlebike.look.paletteStep = 15`, say). Timings on a software renderer are a proxy for a real graphics chip, not a measurement of one.

### The speed check

**The speed check** (Ed's housekeeping plan, question 505): `node scripts/speed-check.cjs` times a busy city (the bench's address at step 120) and a busy hyperspace (deep in it, at step 640), on the desktop at 1280x720, on the scene harness. Each frame is timed whole (JavaScript, then the GPU waited for), 20 frames after 10 not counted, and the fastest of 3 tries is kept. Machines differ in speed, so it also times a fixed WebGL workload (the yardstick: a full-screen shader, the same every build) and compares each scene's cost in yardsticks with `scripts/speed-baseline.json`. It fails when a scene costs more than 1.6 times its baseline (`--margin`); the draw calls and triangles are reported when they grow by a quarter. It takes about 2.5 minutes. Here the same build varied by up to 12% between runs; a build that drew every frame twice failed at 2.0 and 2.1 times. `--update` saves a new baseline: do it, and say so in the PR, when a change is meant to cost more. It is not in CI, because a shared runner's timing is noisier than the margin allows for.

### What a smash costs

`node scripts/smash-frames.cjs` measures what a smash costs, under the same harness with sound on and a rider that steers into things it can smash: the JavaScript time of the frames that handle a smash against the rest, and the shader programs, textures, buffers, materials, geometries, objects and Web Audio nodes each smash makes. `--throttle 4` slows the CPU (Chromium only), `--mute` leaves the sound off, and `--webkit PATH/pw_run.sh` runs Playwright's WebKit instead, the nearest thing here to Safari on an iPhone.

### The soak

`node scripts/soak.cjs` rides for an hour of game time on the same harness, with the clock at 10 frames a second (0.1 s of game time a frame), a rider that weighs a lane either way and the number up to three swipes either way against what is coming, and swipes up when the way is clear, riding on through wipeouts. Every 5 s of game time it records the frame time, draw calls, triangles, live geometries, textures, programs and WebGL buffers, and the heap (after a forced garbage collection once a minute), and draws them as charts (`soak.html`, `soak.png`, with `soak.json`, in `frames/perf-soak/` unless `--out` says otherwise).

`node scripts/soak.cjs` also takes `--dpr 1.5` (the device pixel ratio) and `--base "seed=…&score=…&quality=…"` (the address before `--query`), to soak at a phone's size and from another start.

## Memory

### Memory on a real-time ride, sound on

**Memory on a real-time ride, sound on** (Ed's iPhone reloaded to the loading screen in hyperspace, 2026-12-08: iOS killing the page for memory).

`node scripts/hyper-mem.cjs` runs the built game on the real clock with the sound unlocked (so the music drawn ahead renders bar after bar as on a phone), at 402x714 and a pixel ratio of 1.5 by default, from `?seed=54178&score=1073741824&quality=3`. Every `--every` seconds it forces a garbage collection and records the heap, three.js's live geometries and textures, shader programs, WebGL buffers (and their bytes), textures and renderbuffers (bytes estimated from size and format), and the Web Audio objects still alive against those made (OfflineAudioContexts, the music's 4-channel bars, other rendered buffers, buffer sources), counted with a FinalizationRegistry. `--safe` takes away the obstacles just ahead each frame, so the ride never hits anything and stays in hyperspace; `--out DIR` writes `mem.json`.

`node scripts/hyper-mem-plot.cjs OUT.png "label=DIR/mem.json" …` charts runs together. Add `&nodraw` to the query to load as an iPhone does: with the warm-up's offscreen draw on, a software renderer is still drawing its copies (8 meshes a frame) minutes after loading, holding the warm-up's bikes and samples meanwhile, which looks like a leak and is not one.

Measured 2026-12-09 (Chromium, SwiftShader, `&nodraw`), charts in `frames/ios-crash-memory/` on `frames-store`: nothing grows without bound. A pack of 30 (2^30) entering hyperspace peaks at about 1,100 geometries, 38 MB of heap, 20 MB of WebGL buffers and 47 MB of textures, then holds at 203 geometries and 25 to 28 MB of heap for four minutes; one bike on a prime past a billion holds at 155 geometries and 18 MB.

The music drawn ahead renders about 2 MB of audio a second, and only 4 to 6 bars are alive at once (all freed).

**The live music's nodes** (issue #538, finding 4, 2026-12-19). Where the music is played live (iPhones, iPads and Safari: `musicDrawnAhead`), each note builds its own chain of nodes into the music's buses, about 60 to 75 nodes a second, and nothing disconnected them: 20,726 `connect()` calls and no `disconnect()` in a 218 s ride. Chromium collects finished nodes that are still connected, but whether WebKit does could not be measured. `src/audio/noteSweeper.ts` now disconnects each note's chain 2 s after its sources end. As an iPhone in Chromium (`?cruise`, sound on, real time), the nodes held stayed between 250 and 330 over 75 s (the buses, and the notes still sounding or within their 2 s), while about 60 a second were made and let go. Nothing heard changes. The music was rendered offline with and without it (24 s each of the city at 40 m/s, drum & bass at 150 m/s, hyperspace and the starfield, `Math.random` seeded the same): every sample agrees to within 0.000006, the same as two renders without it (0.0000045). Let go at the instant a note ended (no wait), it differed by up to 0.0009, from filter tails, which is why it waits. The watchdog's rebuild (finding 11) now lets the old music's whole graph go too (its limiter, reverb and drives), not only its output. `?audiocheck` shows `nodes: made … let go … held …`.

`?ahead=0`, `?loose=0`, `?individual=0` and quality 2 change the peak by a few per cent.

Back in the city after hits, geometries, textures and heap climb over the first minutes as bikes of new primes and eras are built and pooled, and level off (the 8-minute city soak: about 2,500 geometries, 138 textures, 52 MB of heap).

The sound effects rendered ahead of time and held for the whole visit: the smash and wall takes (35, mono, about 9 MB) and, since 2026-12-09, the pole crashes' (8, stereo, about 5 MB: four variants each of a lost bike's 1.15 s and a wipeout's 2.05 s, 48 kHz). What a real iPhone does (Safari's garbage collection of audio buffers, Metal's memory) cannot be measured here; the crash report ([DEVELOPING](DEVELOPING.md#the-crash-report)) records the next one.

### The number caches and the obstacle models after a fall from a huge peak

**The number caches and the obstacle models after a fall from a huge peak** (Ed's iPhone deaths of 2026-12-08 and 09, caught by the crash report: both in the city at about 95 m/s, after falling from 2^48 and 3^27, with 323 and 395 live textures).

`node scripts/replay-mem.cjs CODE` replays a run with every frame drawn (the bench's harness at 10 frames a second, loaded as an iPhone loads, `&nodraw`) and logs, every `--every` frames, the live geometries and textures, programs, WebGL buffer and texture bytes, how many number textures the scene holds, the bike pools, and `battlebike.caches` (each cache's size and memory); `--who` groups the live textures by where they were made.

Both of Ed's runs replay to the metre and the number of his breadcrumbs, and reproduce it: after the fall nearly every obstacle carries a number and a model never seen before, and three caches filled to their limits and stayed there.

The holograms and labels (`src/render/labels.ts`) held 240 textures of 256x128, the jackets (`src/render/jacket.ts`) up to 200 of 256x320, each with its canvas; the obstacle models (`src/render/obstacleCatalogue.ts`) were let go only when not asked for in 200 asks, and nearly every obstacle is a model of its own, so about 160 were kept (60 MB of vertex data, kept in JavaScript too). The scene never holds more than 29 number textures and 5 jackets at once.

Now the number caches keep 64 and 32 and the models 48 (`TextureCache` in `src/render/textureCache.ts`; `KEEP` and `STALE` in the catalogue, see below), and none of them frees what anything under `TextureCache.roots` (the game's scene and the pause screen's) still holds, seen or not: freed while in use, three.js would quietly upload it again outside the cache, and nothing would ever free it.

A bike taken from the pool puts its jacket on again (the cache may have freed the texture while it was out of the scene).

Measured on the two replays, before and after: live textures 328 and 402, now 177 and 178; WebGL buffers 76 and 78 MB, now 42 and 39 MB; textures (estimated) 127 and 149 MB at the pause, now 100 MB each; geometries about 2,100 and 2,260, now 1,730 and 1,880. Charts in `frames/ios-crash-textures/` on `frames-store`. The crash report's breadcrumb now carries the caches and the models kept (`caches numbers 64 (19 MB), jackets 32 (23 MB), obstacle models 52 (17 MB)`).

### Bikes kept in the pools, and models kept by spares

**Bikes kept in the pools, and models kept by spares** (Ed's iPhone death of 2026-12-09 on the capped build: a steady climb to 3^18, eighteen riders, in the city at 120 m/s; 3,665 geometries, obstacle models 88 against a cap of 48). Replayed with `node scripts/replay-mem.cjs CODE` (his code was whole; it reproduces at 3,910 geometries and 89 models). Two things held it. A visual kept for the next obstacle kept its last model on, so the model cache could never let that model go; and the cache let none go that had been asked for in its last 40 asks, so it reached 48 + 40. Now a visual taken off the road drops its model (`undress` in `src/render/obstacles.ts`, its parts holding an empty shape), and the cache lets go of anything nothing in the scene wears but the last 8 asks (`STALE`). And bikes waiting in the pools each hold a whole bike on the graphics card: 31 of your own and 26 enemy riders' were kept, about 2,000 of the shapes. Now the enemy riders' spares are 6 in all (`SPARE_RIDER_BIKES`, `trimSpares`; at huge numbers a spare is seldom used again), and your own pool keeps 2 a prime and era (`POOL_EACH`; up to `PREBUILD_MOST`, 12, for the era being built ahead) and forgets the unused past 10 primes and eras (`POOL_KEYS`; it was 4 and 30).

Measured on his replay, before and after: geometries 3,910 and 2,291, WebGL buffers 57 and 39 MB, obstacle models 89 and 49; textures unchanged (176). Charts in `frames/ios-crash-geometry/` on `frames-store`. The 133 audio contexts of that crash report are the music drawn ahead's bars (one OfflineAudioContext a bar, about 0.65 a second), with 4 held: released, as measured in Chromium before. The breadcrumb now also carries your riders, the bikes pooled (yours and enemy riders'), the obstacle visuals pooled, and the scene's shapes with their vertex and index data (`View.memoryReport`).

### Build the rider's head once (2026-12-15)

On leaving the title, a new bike used to build, batch and share a random head, then replace it with the rider's own before the first draw. `View.getBike` requests a deferred head for a new rider, a machine change or an era change. The caller immediately supplies the rider's seed. `headSeed: null` still consumes the initial random draw so the rider and later draws stay in sequence. The incoming respawn bike needs its initial head. Pool hits and the pinned warm-up samples keep their existing paths.

In a Chromium build of the generator with a 390×844 touch viewport, fitting the starting 2 with its jacket and rider took a median 26.60 ms before and 21.45 ms after. Thirty paired seeds after three warm-up pairs, alternating order, 19 faster. These are CPU timings for construction with warm textures. They exclude upload, rendering and the rest of the first frame.

### A change of number: the next number's bikes built ahead (2026-12-15)

Ed's laptop report (question 657, fix 3): with `--bot --hitches`, every change of number built its new primes' bikes, the formation and the riders' bodies in one frame, 60 to 145 ms ("6× bike built 84, formation update 100, rider bodies 34"). Measured on a real clock first, as the coordinator asked.

- **"Rider bodies" was mostly the bench's clock.** The harness stands `performance.now` still within a frame, and a body is sculpted 2 ms at a time by that clock (`Clock` in `sdfBody.ts`), as is the frame's build budget. So on the bench every budget was endless, and a whole body, 40 to 110 ms, was sculpted in one frame. In play it is 4 to 5 ms a frame. `bench.cjs --real-budgets` lets the game's own budgets read the real clock, as in play (`budgetNow` in `src/perf.ts`: the body's `Clock`, `GameBodies`, the obstacles' build budget, the roadside's models, the bikes built ahead). Without it the bench's frames stay the same from run to run, and these budgets stay endless there. The pause screen's riders, which the puzzle builder's `wallNow` covers, are another case of the same thing.
- **The bikes were real.** A bike costs 10 to 30 ms to build here (`generateBike`; about a quarter of it the go-faster stripes' rays, a sixth sharing its shapes), and a bike for a prime already ridden costs as much as the first. A swipe from 31 to 32 built four 2s in its frame.
- **Now the bikes of the number one swipe up are built ahead**, one a frame, in what is left of the frame's build budget and never in the frame the formation changes. Up to 4 bikes are built (`AHEAD_MOST`), headless and aside from the run's random numbers, as the era's bikes were already (`prebuildEra` in `src/render/view.ts`). Taking a bike from the pool, the pool's own bikes go first and a bike built ahead after them, and no rider's body goes onto one built ahead while it waits (`builtAhead`). So the riders come out as they would have without it. A swipe down builds at the change, as before.
- **Stripes are laid once for each bodywork** (`stripes.ts`, kept by everything the rays see) and copied to the next bike of the same prime and era.

`node scripts/bench.cjs --frames 600 --bot --hitches --real-budgets`, two runs each, change frames being the 8 frames in which the number changed (JavaScript per frame, ms):

| | change frame, median | change frame, worst | frames over 33 ms | over 50 ms |
| --- | --- | --- | --- | --- |
| before (this branch with nothing built ahead and the stripe cache off) | 32 to 35 | 67 to 73 | 6, 7 | 3, 3 |
| after | 23, 24 | 34 to 43 | 6, 7 | 2, 2 |

The frames that build a bike ahead take 18 to 36 ms, one bike each. The cost moves to frames where nothing else is changing, rather than coming all at once in the frame of the swipe. On the bench's still clock, as in Ed's report, the change frames went from a median of 76 to 87 ms to 50. What is left of a change is mostly the new riders' heads (`setHead`, about 2.5 ms each) and their first upload to the graphics card.

The picture: with nothing built ahead, frames at 30, 1,000 and 65,536 with swipes up and down are byte for byte those of main. With it, a bike built ahead draws its small random details (which way its parts fly in, its tail light's pick) from the quiet generator at the moment it is built, as every bike does, so those details fall differently. The bikes, riders and everything else are the same.

### Bike shapes shared between riders, and the models capped by size

**Bike shapes shared between riders, and the models capped by size** (Ed's iPhone death of 2026-12-10, on build afa7c0b: a pack of twenty riders on 3^20 in the phase era, in the city at 153 m/s; 2,346 geometries, scene shapes 3,328 (26 MB), obstacle models 49 (21 MB)). Replayed with `node scripts/replay-mem.cjs CODE` on his build and on main, it reproduces (at the same metre: 2,382 and 2,074 geometries, 3,086 and 3,043 shapes, 26 and 24 MB, 21 and 22 MB of models).

What grew was the pack: every rider of a prime in an era rides the same machine (the prime is its seed), yet each built its own copy of every tyre, spoke, panel and limb, about 120 to 160 shapes a bike (0.55 MB of vertex data), and once a bike has flown together its parts are on the graphics card beside their merged meshes.

Now the game's riders and the enemy riders share their shapes (`src/render/geometryShare.ts`, `BikeOptions.share`): when a bike is built, and when its head is changed, every shape exactly the same as one already shared (every attribute, the index, the groups; hashed, then compared in full) is swapped for the shared one and its own copy freed; the shared one is counted, each shape the bike made lets go of it when freed as before (by the bike, a batch or a head change), and it is freed with the last. Twenty riders of one machine hold about 270 shapes (1.6 MB) where they held about 2,500 (11 MB), with no build time added.

The pause screen's bikes do not share (the close detail pass refines and repaints their shapes in place), and the one place play changes a bike's shape in place, laying the number onto a game body's back (`applyLaying` in `riderBody.ts`), first takes a copy of its own (`ownShape`): shared, that plate was laid onto every rider's back, under the jacket (caught by the scene harness: the numbers were gone from the whole pack; now the frames are identical to main's, pixel for pixel, in the city at 3^20 and 2^30, the pause screen, traffic and hyperspace).

And the obstacle model cache lets go of models nothing in the scene wears past 12 MB as well as past 48 models (`KEEP_MB` in `obstacleCatalogue.ts`; colossi and the generated mechs are several times a small machine's size).

On Ed's replay, main against this change, in play with the twenty riders at his last breadcrumb's metre: geometries 1,796 and 1,010, WebGL buffers 43 and 29 MB, scene shapes 3,237 (24 MB) and 772 (15 MB), obstacle models 49 (22 MB) and 24 (12 MB); textures unchanged (177, about 57 MB, of which the number caches are 42 MB).

The crash report now carries the graphics memory held, estimated from the WebGL calls that upload and free it (`src/render/gpuMemory.ts`: `graphics ~… MB (buffers …, textures …, targets …)`; Safari tells no heap), which matched `replay-mem.cjs`'s own counters to a few per cent, and the shapes shared (`bike shapes shared 1,188 (5 MB, 18,143 copies saved)`).

`replay-mem.cjs` takes `--fail-over geometries=1500,bufferMb=40,shapes=1500` to make a ride a soak that fails on a limit passed or a steady climb, and its `--who` lists the biggest textures first. (A replay's last sample is taken with the pause screen open, which adds its own bikes and about 20 MB of textures: read the one before it.)Soaks of 4 minutes of game time on that limit (`--ride "seed=20635&score=…" --hold --frames 2400`, 402x714): from 3^20 and 2^30 the rider climbs into hyperspace and holds flat there (509 and 494 geometries, 31 and 33 MB of buffers), from 5^12 it falls through the city and back (465 to 675 geometries, 22 to 27 MB); all three pass, and main fails the 3^20 one (42 MB of buffers, models 24 MB).

### The music drawn ahead's audio, and smaller number caches

**The music drawn ahead's audio, and smaller number caches** (Ed's iPhone death of 2026-12-10 at 08:07, on the build with the shared bike shapes: at 132 with four riders, 229 s up, 982 geometries and only about 81 MB of graphics memory by the breadcrumb's new estimate, `contexts made 157`). Replayed (`replay-mem.cjs CODE --query quality=0`, 402x714) it reproduces at 984 geometries, and nothing on the graphics card or in the JavaScript heap grows: a real-time ride of 4 minutes with the sound on (`hyper-mem.cjs --seconds 240 --query "seed=47883&score=132&quality=0"`) holds 32 to 35 MB of heap after a collection, about 60 MB of buffers and textures.

What flows is the music drawn ahead: each bar its own OfflineAudioContext, rendering 4 channels of 32-bit samples for the bar and its 2.5 s tail; 169 contexts for 126 bars in those 4 minutes (the rest drawn again for a new speed), 417 MB of audio made, about 1.7 MB a second, of which Chromium keeps only a few bars alive. None of it can be freed by the game: it goes when the browser collects it, and how promptly Safari does cannot be measured here.

So the breadcrumb now says it: the contexts made and still alive, and the audio made and still alive, counted with a FinalizationRegistry (`contexts made 157 (3 alive), audio 380 MB (9 MB alive)`; `aheadCountsText` in `src/audio/ahead.ts`); a phone that dies with hundreds of MB alive there is killed by the music drawn ahead, and `?ahead=0` (the music live, no contexts at all) is the test of it.

And the number caches are smaller: jackets 20 (was 32), numbers 40 (was 64), the scene holding at most about 5 and 29 at once and your own number's two pages of three frames fitting; on Ed's replay 15 and 12 MB where they were 23 and 19 (canvases included).

`replay-mem.cjs --query` now overrides its defaults (`quality=0` was ignored behind its `quality=3`).

**Then the music live on iPhone** (Ed, 2026-12-10, after a fourth crash at 08:21, up 245 s, 188 contexts, ~100 MB of graphics memory): his four deaths that day came after 183, 171, 157 and 188 bars drawn ahead, at 277, 428, 229 and 245 s up, at numbers from 27 to 3^20 and graphics memory from 81 to 100 MB; the bars, not the drawing, are what they share. On iPhones, iPads and Safari the music now plays live (`musicDrawnAhead`, `src/deviceInfo.ts`): no OfflineAudioContexts but the 43 sound-effect takes made once (`hyper-mem.cjs --query "…&ahead=0"`: 0 bar contexts, 14 MB of audio made in all, against 417 MB in 4 minutes drawn ahead).

## Models, 2026-12-20

Every 3D model the game builds, audited for what it costs and how often it appears (Ed, question 706: optimise every model with no visible change; anything that shows goes to a "for Ed" PR with before and after). Made with `node scripts/model-census.cjs` (every catalogue model built in Node: triangles, vertices, draws, vertex data, build time, and a digest of its bytes; `--met` counts how often each is met per minute ridden), `node scripts/bench.cjs --breakdown` (draws and, since this audit, triangles per owner and pass in one frame, desktop, quality 3) and `garage.html?eras&measure` (each bike's build, draws and triangles). Times are this 4-core cloud container's (Node for the obstacles, Chromium under SwiftShader for the bikes); a phone is several times slower, so the ranking matters more than the numbers.

**Ranked by cost × how often it appears:**

| # | Model | Appears | Draws | Triangles | Build | Memory | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | **Your bikes** (bike.ts, riderBody, heads) | always: one per rider, drawn twice (the scene and the wet road's reflection) | 41–46 a bike a pass: 258 of a frame's ~800 at 30 (three bikes) | 12–17k a bike a pass | 10–25 ms here (32 ms on Ed's iPhone); about one per change of number, each rider's | per bike: its own geometries and materials (shapes shared between riders: geometryShare.ts) | 12–28 of a bike's draws were its wheels' parts (spokes, rings, caps): merged since, below; about 9 are multi-material parts. Over half a bike's build was `Batch` merging, most of that `geometry.clone()` building a throwaway default shape (fixed: #570) |
| 2 | **Obstacles on the road** (obstacleCatalogue, obstacleKit, obstacleModels, walkers, mechs, tanks) | 49–67 new models built a minute ridden (one a second); 32–77 draws and 10–29k triangles on the road a pass | 2–6 a model (one per material: paint, metal, lights, accents, signs, graffiti, flames) | 300–10,000 a model (median 1,600) | 1–75 ms a model (median 3.8): the mechs, transporters and felled titans 10–75 | 70 KB to 2.4 MB of vertex data a model (median 320 KB), capped at 48 models or 12 MB (`KEEP`, `KEEP_MB`) | every model non-indexed, 17 floats a vertex (21 to 25 when it moves): position, normal, uv, colour, blink, tint, trim, edge distances. Build cuts in the "for Ed" PR below |
| 3 | **The city's towers** (city.ts) | always, twice | 19 a pass (merged by layer) | 24k a pass | at load | | already merged; nothing found to cut without a change in the picture |
| 4 | **The road, its barriers and light strips** (world.ts strips) | always | 22 + 8 transparent in the scene, 6 in the reflection | 20k + 2k + 6k | at load and a strip at a time | | |
| 5 | **Street lamps** (world.ts) | always | 32 transparent in the scene, 16 in the reflection (halos, pools), the posts and heads instanced (2 each) | a few hundred | at load | | instanced since question 676 |
| 6 | **Footbridges, gantries** (world.ts) | most of a ride | 5–10 and 2–4 a pass | 0.5–1k | | | |
| 7 | **The most-met obstacle models** (`--met`) | at 30: cone clusters 6.5 a minute, vans 4.5, traffic cones 5.5, tyre stacks 5; at 163: siege tanks 5.5, hover tanks 5.5, hunchback mechs over two lanes 3.5 (8,200 triangles); at a million: siege mechs over two lanes 18.5 a minute (4,000), spires 10 | | 2–6 | 300–9,000 | | | the costliest by triangles × count: the two-lane siege and hunchback mechs from 163 up, then the land fortresses and heavy tanks |

**What was cut, with nothing on the screen changed** (each PR's frames compared byte for byte with `scripts/same-frames.cjs`, every model's bytes with the census):

- **#570: a bike's merging.** `Batch` copied each part with `geometry.clone()`, which for a cylinder, sphere, torus or box first builds a default one through the shape's constructor and then copies over it: about 2 of the 2.5 s the bikes measured spent merging. A plain copy gives the same arrays: merging 2.6 s → 1.0 s, a bike's build about a sixth faster. 33 of 33 shots byte-identical.
- **#596: a bike's wheels merged** (question 706). Each wheel's spokes and rings are now merged by material under the wheel (`bike.ts`, a `Batch` a wheel), as the armour, arms and head already were; they turn with it. It had been left out for fear that merged hair-thin spokes would land a pixel differently, but `same-frames.cjs` finds all 33 shots byte-identical (the garage's eras page, every bike, included) under SwiftShader. A real GPU may round a merged corner's last bit differently. The bench at 30 (`--query score=30 --breakdown`, one frame): **691 → 607 draw calls** (about 14 a bike a pass), triangles the same.
- **#597: a felled walker's sinking** (`laneReads.ts`): each try at a depth read the walker's triangles corner by corner into a plain list before measuring the lanes; a part already laid out triangle by triangle in floats is now read as it is (the same numbers). The six felled titans 387 → 327 ms here (best of six), every model byte-identical, the frames too.
- **Planned as a "for Ed" PR, not yet made: the obstacles' building** (byte-identical models; only the harness's random sparks move, once; the first builder's branches were never pushed, so this is still to do; two of its cuts, the unit shapes unrolled once and `boxMapUV` without vectors, are made in #589 below without moving them). Every obstacle model is now made inside `quietly()`. three.js draws `Math.random` for each geometry's id, so until now *how* a model was made (how many shapes along the way) moved a seeded run's sparks and flames; afterwards build cuts leave them be. The cuts: the unit shapes unrolled once (`toNonIndexed` on the shared box, cylinder and sphere for every part), extruded profiles kept by their points, a part copied with only the attributes it keeps, the probes that measure a vehicle on a diagonal or a felled walker read from its parts instead of a whole merged model with edge strips, the edge strips' table typed, `boxMapUV` without vectors, and a felled walker's sinking reading its triangles as laid. All 649 catalogue models in 4.7 s → 3.4 s (the mechs and transporters 25–55% faster; a felled titan 74 → 48 ms).

- **#589: every model's building, byte for byte, with nothing else moved** (`node scripts/model-census.cjs --compare`: all 649 catalogue models and all 307 of the showroom's byte-identical; `scripts/same-frames.cjs`, the showroom's sheets added, every shot byte-identical, the harness's sparks included). Three passes every model goes through, worked out the same way, float for float, with less work: the edge strips (`hazardEdges.ts`: each side's edge found once in a table of typed arrays, not a `Map` keyed by number; the lengths and heights worked out inline, step for step as `Vector3` works them out); a unit shape's triangles laid out once and copied for each part (`unrolled` in obstacleModels.ts, in place of `toNonIndexed` for every part; it still makes one geometry a part, so the seeded `Math.random` three.js draws for each geometry's id is drawn as before); the texture coordinates read straight from the array (`boxMapUV`); and the outer frame's tolerances worked out once a model (`outerFrame`). All 649 catalogue models in 4.3 s → 3.5 s here (three runs each); the showroom's models and their families' about a third faster (2.4 s → 1.6 s, weighted by builds). The cuts in the plan above that make fewer geometries are still to do, and still move the harness's sparks.

**The showroom's new models** (#566, `/showroom.html`; Ed: "Get the model optimiser to look at the new models when they're done"), audited the same way: `node scripts/model-census.cjs --showroom` builds each beside its family's models in the game (every build, every class but huge; a wall as the showroom lays it, six lanes, its cost the sum of its distinct lane models, built once and kept). Each family's dearest model in the game is its budget (`test/showroom.test.ts` holds every new one to one and a half times its triangles and one draw call more); **over it**:

| Family (its dearest now) | New model | Triangles | Draws | Vertex data | Build here | Over by |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Tiny (cones3 1,164; 3 draws) | gas bottles | 860 | 3.5 | 166 KB | 1.2 ms | a draw on its burning build (the fire): 4 |
| | wheelie bin | 215 | 3.3 | 42 KB | 1.2–3.1 ms | a draw on its burning build (the fire, beside its graffiti): 4 |
| Cars and vans (pickup 1,732) | food truck | 2,109 | 3 | 411 KB | 3.0 ms | 22% triangles |
| | camper van | 2,047 | 3 | 406 KB | 3.5 ms | 18% |
| | ice-cream van | 1,872 | 3 | 370 KB | 2.5 ms | 8% |
| Mechs over two lanes (war-mech-striding 3,533) | walker with flank shields | 4,216 | 3 | 1.2 MB | 6.4 ms | 19% (the walker itself plus its kit) |
| | with a sensor dish | 4,006 | 3 | 1.1 MB | 6.0 ms | 13% |
| | with a reactor pack | 3,960 | 3 | 1.1 MB | 5.9 ms | 12% |
| | with war banners | 3,648 | 3 | 1.0 MB | 6.3 ms | 3% |
| Smash walls (scrap 12,582 a wall; 23 draws) | wall of crushed cars | 13,348–16,260 | 20–22 | 2.6–3.2 MB | 16 ms (the dearest build on the page) | 6–29% triangles: twelve whole cars a wall |

Within their families' budgets: the tiny delineator post, water barrier, pallets, traffic drum and sandbags; every small one (phone kiosk 468 triangles, pipe, portable toilet, crates); the auto-rickshaw (600); the cement mixer (1,816), logging lorry (2,456) and mobile crane (2,128) against the transporter's 7,796 (though over the artic's 1,986, the next dearest, and the mixer and lorry take 5–7 ms to build, twice a lorry's); the three heavy tanks (3,326–3,476, between the heavy tank and the land fortress); the three crawlers (2,409–2,831, under both in the game); the other four walls (sandbags 4,584–5,280, water barriers 3,964–4,532, pallets 5,496–5,592 in 12 draws, the fewest of any wall, pipes 4,092–4,692). None adds a shader program: the obstacles' own materials draw them all.

Nothing was cut from their triangles: a cut that shows is Ed's to choose, and hidden faces are not hidden everywhere (a model in the far mist, near the camera, in hyperspace's void or burnt through is drawn in a stipple or with holes, so what is behind its skin shows there). Whichever Ed picks joins already built with #589's faster passes.

**The showroom's rider and machine kits** (#592, `showroomRiders.ts`, the riders tabs, an era each), measured from the page's own costs (`window.showroom.cells`: visible meshes and triangles a bike) against the same enemy rider without a kit: the triangles hardly move (+37 to +424 on bikes of 8,300 to 14,800, 0–5%), but **every kit costs draw calls**, a mesh per material it wears: today's machine kits +4 to +5 (the sidecar 5), the exo-bikes' +3 to +4, the hover bikes' +2 to +3, the machines of light's +1, the rider kits +1 (scarf) to +4 (pack, banner). An enemy rider is met every 3 s and drawn twice a frame (the scene and the wet road), on 24 to 53 draws of its own, so a sidecar on every enemy would be 10 more draws for each in view. Kept for when one joins play: laid on *before* the bike's batches are made (as the brief already says, before its parts are listed), its meshes in the bike's own materials merge into the frame's, the arms' and the head's batches (`batch.ts`, as the wheels now do, #596) and cost almost nothing (+0 to +1 a kit). Laid on afterwards, as the showroom lays them, each stays a draw of its own. No byte-identical cut to make in the showroom itself: its kits are already one mesh per material.

**Left, and why:**

- **The obstacles' vertex layout**: 68 bytes a vertex (100 when it moves), with blink, tint and trim the same over whole parts. Packing them (colours as bytes, the constants as uniforms) would roughly halve the models' memory but changes what the shader reads by rounding: a "for Ed" PR, and close to the performance push's shaders.
- **Indexing the obstacles**: each corner carries its own triangle's edge distances, so almost no corners are shared; nothing to gain.

## What features cost

### Crystal trees with arches (2026-12-13)

The rules still plant every tree. The renderer drops the hidden roots, starts a worker during entry and transfers six typed arrays per planting. The reply task submits the buffers on the main WebGL context, outside the render callback. Driver work can still stall a frame. If a browser blocks the worker, separate timer tasks keep the hazards visible at the cost of main-thread builds. Up to four spare geometries keep their high-water capacity until a reset or exit. A distant shoot and the full tree share the same buffers and warmed glass program. Growth chooses the draw range, so approaching a tree needs no new upload.

To repeat the busy mountain sample, build and run:

```
node scripts/bench.cjs --size phone --dist dist --grove --hitches --frames 32 --warm 5 --shots 16 --query 'score=10000000019&skip=9459&arches=1&autopilot&palette=ink'
```

Use `score=10000000000037&skip=15716` to start just above `starfieldAt`. The sky is still fading at frame 16. Add `--eval 'window.battlebike.view.starfield=1'` to see the settled sky. The benchmark waits for worker replies between steps. Its build medians include the initial batch, and uploads include mesh setup and submission, excluding GPU completion. The tree counts are meshes submitted after culling. Triangles per tree divide all tree triangles by all submitted trees across the measured frames. Use the same script against both builds. The final state hash checks the seeded ride.

| Seed 3, phone, 10–11 trees drawn | Calls/tree | Triangles/tree | Median build ms, main → worker | Median upload task ms |
| --- | ---: | ---: | ---: | ---: |
| Mountains | 2 → 1 | 2,986 → 1,528 | 3.30 → 3.55 | 0.20 |
| Entering starfield | 2 → 1 | 766 → 431 | 0.80 → 0.90 | 0.15 |

Chromium with SwiftShader, 27 measured frames per scene, compared with 36a859c. The work moved off the render path. These timings cannot establish phone FPS. The perf log still showed slow hyperspace updates. The second run shared CPU with tests and one upload task reached 44 ms. Check on a phone before enabling arches by default. No change to glass or the quality ladder.

### The one fairness check

**The one fairness check** (question 598; `src/sim/passable.ts`, `passable` in `sim.ts`) runs in the rules, not the drawing: once for each row placed and each piece of it, once a column piece, and for each rider and car every 0.2 s (skipped where nothing else stands near enough to it to matter). A rider's or car's answer is kept three times as long where it holds for three times the stretch; a stretch with a lane clear all the way is answered at once; its grid is reused from call to call. Measured headlessly with it on and off: twelve 150 s runs held at 2 to two billion on the Spread mix, 1.08 s against 0.95 s (1.13 times); ten five-minute runs on the default tuning, forced alive with scripted swipes (`test/rampWallClearance.test.ts`'s, the busiest for riders), 2.47 s against 1.83 s (1.35 times). The test suite took 192 s with it (its own tests about 40 s of that), 179 s on main before it.

### Idle motion

**Idle motion** (obstacles moving in place, `src/render/motion.ts`; Ed, 2026-12-08) costs no draw calls and no work per frame on the CPU: a moving part's pivot, axis and phase are baked into its model's merged geometry (two vec4 attributes, only on models that move) and the vertex shader turns it by time. Models that move wear moving copies of the paint, metal and light materials (three more shader programs, compiled in the warm-up with the other samples); still models are drawn exactly as before and carry nothing extra.

Measured with `node scripts/bench.cjs --query "score=150" --bot --frames 400` (desktop, SwiftShader), before and after: draw calls 733 and 733, triangles 277,707 and 277,707, shader programs in use 74 and 75, render median 11.90 ms and 12.05 ms, JavaScript median 12.6 ms and 12.8 ms (both within the run-to-run noise).

**The heavy mechs moving** (Ed, 2026-12-09; `mechTurns` in `motion.ts`) use the same two attributes and materials: each mech is split into rigid parts (pelvis, each leg, torso, head, each arm or weapon) by what is baked into its vertices, so it adds no meshes, draw calls or CPU work; the vertex shader's mech branch runs only on mech vertices, skips itself beyond 220 m and at `look.mechMotion` 0, and works out the camera in the model's frame only for head vertices. Burning mechs now move too, so they wear the moving materials (two more programs in use when one is on screen).

Measured with `node scripts/bench.cjs --query "score=163" --bot --frames 400` (desktop, SwiftShader; every titan at 163 is a mech), main against this change: draw calls 700 and 700, triangles 292,814 and 292,814, programs in use 74 and 76, render median 14.7 ms and 15.2 ms, JavaScript median 15.3 ms and 15.6 ms; the same build with `?mechmotion=0` measured 16.5 ms and 17.2 ms, so the differences are run-to-run noise. No quality level drops the motion: it costs no draw calls and too little vertex work to measure. Making it faster (Ed, 2026-12-09) changed only the shader's constants and gave the idle motion its own clock (`uIdleTime`, one addition a frame on the CPU, so `look.obstacleMotion` can change the rate without a jump): no draw calls, meshes or programs added.

**The torsos turning toward the riders, sweeping and spinning** (Ed, 2026-12-10; `mechTorsoYaw`) are two more uniforms on the same materials (`uMechTrack`, `uMechSpeed`, the riders' speed eased from the distance each frame): no programs, meshes or draw calls added. The camera in the model's frame is now worked out for every mech vertex from the model matrix's columns (three dot products, in place of the `inverse()` the head vertices did), and past 220 m a torso's vertices still work out its turn (a few sines), the rest of the mech skipping itself as before.

Measured with `node scripts/bench.cjs --query "score=163" --bot --frames 400` (desktop, SwiftShader), the same build with the turn and with `?mechtrack=0`: render median 11.0 ms and 11.7 ms, JavaScript median 11.5 ms and 12.05 ms, so run-to-run noise.

### Mechs and tanks fighting

**Mechs and tanks fighting** (Ed, 2026-12-10; `src/render/duels.ts`, the motion in `motion.ts`) adds no shader programs, meshes per fighter or draw calls per fighter: the fight is three more uniforms on the moving materials (`uDuelA`, `uDuelB`, a 16-row table, and `uDuelN`), which a fighter's vertices look up by where the model stands (a loop of at most 16 compares, run only for a mech's vertices and a turret's traverse and gun lift, and skipped at once when no one fights); the tracers are one instanced draw in the same material as the debris (the same program), drawn only while a shot is in flight; the flashes are the impact effects' own sprites. On the CPU the pairing is a few comparisons over the live mechs and tanks each frame (fewer than one in view on average).

Measured with `node scripts/bench.cjs --query "score=163&lanes=7&duel=often" --frames 300 --eval "…"` (desktop, SwiftShader), the eval standing six titan mechs 36 to 95 m ahead and holding them there (the scene of `scripts/duel-frames.cjs`, `mechs-held`, where two or three pairs fight), against the same with `duel=0`, two runs each: draw calls (median) 394 and 394, triangles 225,807 and 225,807, programs in use 61 and 61, render median 8.6 and 7.8 ms off against 8.0 and 8.2 ms on, JavaScript median 9.25 and 8.25 ms off against 8.5 and 8.6 ms on: run-to-run noise. At the plain bench address (`score=163`, the bot riding) no two fighters came near enough to fight, and off and on measured the same draw calls (735.5), triangles and programs (72).

**Opponents beside the road** (roadside.ts `FOES`) are scenery holders like the roadside scenes' mechs (the same pool of 16, the same materials and programs): each draws its paint, metal, lights and graffiti only while in view, at most 4 at once, their models built within the obstacles' build budget in the haze. Pairing them costs a few comparisons per road fighter once, when it is decided.

### Bridges built per crossing

**Bridges built per crossing** (Ed, 2026-12-10, seed 6046): a bridge is built as wide as the road crossing it (LOOK, river crossings), when its crossing comes within 1.3 km (it comes into view at 700 m), instead of all six kinds at load. Measured in Node (V8), one bridge takes 3 to 15 ms to build (the suspension bridge the most); a phone may take two or three times that, once a crossing, about every 6.5 km. Only the two latest are kept, so memory holds two bridges instead of six, and the warm-up compiles their materials on stand-ins (`Rivers.warmUpSamples`) so nothing compiles when one comes into view.

### Riders over the skirts

**Riders over the skirts** (hyperspace; Ed, 2026-12-09): each rider of a pack now works out its own glide over the poles' skirts across its footprint (`rideFoot`), not only each lane's root. It is CPU work only while poles are near: measured in vitest, 53 riders (2⁵³'s pack of 2s) over 8 poles at 150 m/s cost 0.22 ms a frame; a pack of ten, a few hundredths of a millisecond. No allocation in the skirt sums (`skirtBox`).

### A big formation changing machines

**A big formation changing machines** (Ed, 2026-12-10: "big framerate drops in the last few jumps", a power of two ridden up the ramps on his Intel UHD laptop). On the bench (`--hitches`, `?score=65536&ramp=near`, a pack of sixteen 2s jumping to 3^16, hover bikes to light bikes; and the same with a refactor after landing, a swipe up and down) every bike of the formation was built in the frame that needed it: 16 bikes built in the jump's frame (about 0.27 s of JavaScript here), 16 in the refactor's (0.21 s), and 33 figures of light in the frame a pack of 2^32 rode into hyperspace. Now (`src/render/view.ts`, drawing only) a change of era builds each rider's new machine at its own turn in the ripple (`eraWait`, `changeEra`: ERA_RIPPLE, 0.07 s, apart, so a few a frame over about a second; the picture is as before, each rider changing at its turn), and while the formation carries a jumped number the machines of its refactored formation are built ahead, one a frame within the build budget, as for a coming era (`prebuildEra`, up to `PREBUILD_MOST` a prime).

Measured, before and after: the jump's frame 273 ms to under 80 ms (no bike built in it but the first rider's), the refactor's 209 to 117 ms (4 bikes built, not 16). A pack of 2^32 jumping to 3^32 and riding into hyperspace: 33 figures built in one frame (131 ms, at 1680 × 983) before; one a frame or so after (the worst of those frames 106 ms, at 1280 × 720). The bench's clock stands still within a frame, so work that keeps to a time budget (the sculpted rider bodies, the pause screen's riders built in the background) is held only by its step caps there and shows as long frames of its own (up to 0.3 s); in a browser the clock moves and the budgets hold.

### The mechs' whole-body patterns

**The mechs' whole-body patterns** (Ed, 2026-12-10; LOOK.md, *Patterns over the whole mech*; `src/render/camo.ts`) add no shader program, draw call or vertex attribute: the paint shader (both paint programs, compiled in the warm-up as before) reads the pattern's code from the paint's tint attribute, and patterned and plain parts share one mesh. Two textures are added, the four patterns (256 × 256 RGBA with mode-filtered mips, about 350 KB) and the colour sets (4 × 16), made once in a few milliseconds at load. The bench at 163 with `variety=often` (`--query "score=163&variety=often&warm"`, 200 frames), before and after: 556 draw calls, 276,768 triangles, 114 programs alive and 67 used, unchanged; textures 93 to 95.

### Mechs beside the road

**Mechs beside the road** (LOOK.md; `src/render/roadside.ts`) add no shader program: each is the obstacles' own merged meshes and materials (the moving paint, metal and lights, already compiled in the warm-up), its holder made at load. A mech in view costs its paint, metal, lights and graffiti draw calls, in the scene and the reflection; at most eight are drawn at once. Its model is built within the obstacles' build budget (`Obstacles.spendBuild`) while its scene is still 300 to 390 m off. The bench at 113, 2 km down the road, 300 frames, `roadside=0` against `roadside=often`: 812 to 816 draw calls and 301,659 to 303,211 triangles (medians; most scenes are far off in the haze or out of frame), programs alive 117 both, textures 102 both.

### A river's field of mechs

**A river's field of mechs** (twelve of one model in the water; LOOK.md, *Set pieces at river crossings*) is the costliest set piece: the bench at 113 with `river=near&seed=5`, 200 frames, `riverscene=none` against `riverscene=field`: 431 to 515 draw calls and 276,384 to 327,744 triangles (medians, the field in view for most of them), programs alive 117 both. About one crossing in ten has one; the roadside's pool is sixteen holders.

### Columns

**Columns** (cones, traffic jams, tank platoons; LOOK.md, *Columns*; `src/render/coneColumns.ts`) add no shader program: drawn as obstacle visuals, one each, a column lane of 32 cones cost about 240 draw calls (the bench at 30, `cones=near`, 200 frames: 752.5 without a column, 992.5 with one lane, 1,251 with two side by side). So every piece of a lane but its first is drawn in one mesh per material for each model the lane uses (one for cones; up to five for a jam, two for a platoon), the obstacles' own materials: the model's parts copied into a geometry kept for that lane and model (room grown as needed), each copy written once when its piece appears and folded away to nothing when it is smashed; only the copies given out are drawn (a first version drew every copy it had room for, folded or not: a twin jam cost 1.19 million triangles), the batch never moves its vertices otherwise (the group follows the road), and is never culled by its box. Now, two lanes in view, medians: cones 756 draw calls and 358,646 triangles, a traffic jam 810 and 398,992, a tank platoon 782 and 412,718 (no column: 752.5 and 322,759); programs alive 117 throughout. The first piece of each lane is an ordinary visual, with its number; every batched piece of a jam or platoon floats its own number too (a hologram sprite each, kept for the next): at 94 (a 47 and a 2), two lanes in view, a jam 750 draw calls and 391,516 triangles, a platoon 724 and 404,782, against 671.5 and 303,468 with no column. The smashes use the burst pool as before, with less: one small flash and two sprays a piece (eight a second at most), against three flashes and three sprays for anything else.

### Cone column numbers

Every cone of a column carries its own number (Ed, 2026-12-14), each its own sprite: one draw call a cone in view. With a two-lane column in view (`node scripts/bench.cjs --query "cones=near2" --warm 30 --frames 150`), median draw calls 820.5 against 758.5 on main (+62, about 8%, only while a column is in view: one every 3 minutes on Spread), JavaScript frame median 16.3 ms on both, triangles and programs unchanged. Not batched for that; one instanced mesh of number quads would take it back if it ever matters.

### Markets

**Markets** (LOOK.md, *Markets*; `src/render/market.ts`, batched by `src/render/coneColumns.ts`) add no shader program: the stalls in the road are drawn a batch per design per market (up to eight designs), their first row's numbers floated as sprites, and the pavements' stalls, cables and bulbs built once per market as one mesh per material. The designs are boxes with few spheres: the first version's round produce (24 spheres a stall) on some sixty pavement stalls drew 1.37 million triangles. The bench at 30 (`market=near`, 200 frames after 120, the market in view for most of them, medians): 721 draw calls and 493,167 triangles (with the cables and lights reaching 55 m to each side and the lit cables), against 714 and 296,437 with no market (`market=0`); programs alive 117 both. The lit cables' running light is one more light kind in the obstacles' lights shader (`LIGHT_KINDS.running`), the same program. Sound: four more one-off renders with the other takes (a stall going over, and the market's air), none per bar; the air plays as one looping node and its gain only while a market is near (seen in the built game: started once on the way into a market and stopped past it; one AudioContext).

### The pause screen, warmed behind the loading screen

(Ed, 2026-12-15, question 663: "I think the initial loading screen can afford to be longer, especially if it means later stutters are avoided." His laptop on the live site, a real clock: opening pause stalled 0.36 s then 0.93 s on the RTX 4060 and 1.35 s then 0.95 s on the Intel UHD; a profile showed about 1.7 s waiting on `getProgramInfoLog` in `pauseScene.render`, and 0.43 s in `makeEnvironment` at every opening.)

Three causes, each fixed in `src/render/pauseScene.ts`:

- **The riders' programs were compiled for the wrong place.** `assemble` compiled the scene aside (`compileAsync`) with the canvas as the target, but the riders are drawn into the picture's buffer, and three.js makes a different program for each (a buffer's is not tone mapped and is in the working colour space). So the compiled ones were never used, and every program the riders are drawn with was linked at their first frame, the page waiting. Now it compiles with the picture's buffer set (`compileForBuffer`).
- **The environment map's programs were linked again at every pause.** Its prefilter (three's `PMREMGenerator`), its little scene of street lights and three's conversion of the city's picture to a cube were made and disposed each time, and three gives a shader a new identity whenever its last material is disposed. They are made once and kept (`makeEnvRig`; the cube is put together as three does it, with the same shader, box, camera and size). With the warm-up off the pause screen's picture is pixel for pixel the same as before (frames 300 and 600 of `bench.cjs --pause`, 0 pixels differ).
- **Nothing was linked before the first pause.** Behind the loading screen (`PauseScene.warm`, the load's `pause screen` phase) the starting number's riders are built, the screen is opened as a pause opens it (its own context made, the blur's and the reflections' programs linked) and drawn 64 pixels square, unseen: the whole ride-in with shadows, and again without (the lighter setting `govern` falls back to). Every program the screen's context links is kept for the life of the page (`keepPrograms`: counted as used once more as it is made, so three never lets it go): about 45 for a formation.

Where it runs: wherever the full warm-up does (on iPhones too since 2026-12-19, question 701: before, they only compiled at load, for memory, and `npm run mem`, run as a phone, made one context), so not with `?nodraw`, `?plainpause` or `?nopausewarm`. The second graphics context is therefore made at load on a desktop where it was made at the first pause; its memory at load was not measured.

Measured (SwiftShader throughout; none of this was run on a real graphics chip):

| | before | after |
| --- | --- | --- |
| `bench.cjs --pause --real-budgets`, the pause's first frame, JavaScript | 120 to 136 ms | 15 to 21 ms |
| the frame the riders arrive in (scene harness, 3 riders) | 230 ms | 7 ms |
| programs linked by a pause: the game's context, the pause screen's | 3, 30 to 40 | 0, 0 (starting numbers 30, 30030 and 1,000,003, and after 12 s of the bench's rider) |
| programs linked by a second pause (real clock) | 4 to 11 | 0 |
| the load, real clock, 1280x720, `load-profile.cjs` | 12.1 s | 18.2 s: `pause screen` 4.8 s, and 1.9 s more of `hold` |

On the software renderer the frame a pause opens in is still over a second on a real clock (1.3 s before, 1.1 to 1.3 s after, at 640x360): there it is drawing (the frame copied and blurred, read back, the environment map prefiltered), not linking, and a graphics chip does that in milliseconds; only Ed's laptop can say what is left there. A formation the player reaches after the load is compiled aside when it is first shown, the headlights waiting meanwhile, as before; with the first fix that no longer holds the page.

**The first seconds after Play** (the same question; real clock, SwiftShader, 640x360, the perf notes of the first 3 s): an obstacle's model built at its first sight (4 models, 42 to 78 ms in all, and their buffers uploaded), the rider's body sculpted 2 ms at a time (50 to 86 ms over 10 to 17 frames), holograms drawn, three programs' first use ("first draw: MeshStandard in obstacles"; linked in the warm-up, not compiled here), the quality ladder stepping down, and the starting bike built in the frame of Play (17 ms, with 26 ms of formation update). At first only the last was moved: on the title card, where no bikes ride, the starting number's own bikes are built into the pool (`prebuildEra`), so that frame's "bike built" is gone. The rest followed with the rehearsal, below.

### The first seconds, rehearsed behind the loading screen

(Ed, 2026-12-15, question 663's follow-up: "If necessary, Building obstacles during the loading screen is ok I think". His Intel laptop's first 3 s after Play had frames of 0.2 to 0.4 s.)

What the first 3 s after Play did (real clock, SwiftShader, 640x360, the perf notes): four obstacle models built at first sight and their buffers uploaded, the rider's body sculpted 2 ms at a time over 10 to 17 frames, holograms drawn, and two or three shader programs compiled and linked at their first draw ("first draw: MeshStandard in obstacles": variants the warm-up's samples do not cover, so shaders were being compiled in play after all).

Now, after the pause screen's warm-up, the load's `rehearsal` phase (`rehearseStart` in `src/main.ts`, `View.rehearse`): a copy of the run (`structuredClone` of the state, `startPlay`) is ridden for 6 s with no input, and every half second of it is drawn for real, at full size, behind the loading screen, with the frame's build budgets lifted (`Obstacles.unbudgeted`). Whatever the first seconds would have built, uploaded or linked is done there. Then `View.endRehearsal` resets the view onto the real run (as a restart does); the models in their cache, the bikes in their pool and what the graphics card was sent stay. The real run's state is never touched, so a replay is as before. The frame of Play still leaps the bike in, as it did.

Which obstacles: the ones this run's own first seconds bring (the copy shares its seed and its dice), 5 to 7 models. Not the whole catalogue: the mechs, walls and big machines of later numbers are still built when first seen, within the frame's budget, as before.

Where it runs: with a loading screen and the title card after it, where the full warm-up runs. So not with `?nodraw` (iPhones' way until 2026-12-19, question 701), not on the bench or the frame scripts (their frames are as before), not in a replay or the tutorial, and not with `?norehearsal`. `battlebike.rehearsal` says what it did.

Measured (SwiftShader, a real clock; nothing on a real graphics chip), `main` with the pause screen's warm-up against this:

| | before | after |
| --- | --- | --- |
| the first 3 s after Play, worst frame (640x360, two runs each) | 733 and 933 ms | 167 and 183 ms |
| in those 3 s: obstacle models built, rider-body slices, programs first drawn | 4, 10 to 11, 2 to 3 | 0, 0, 0 |
| geometries uploaded in those 3 s | 45 to 47 | 2 to 4 |
| the load, 1280x720, `load-profile.cjs` | 21.5 s | 30.2 s: `rehearsal` 13.3 s (12 frames) |

The median frame is unchanged (100 ms: the software renderer's drawing) and the quality ladder still steps down in those seconds here. The rehearsal's 13 s is twelve full-size frames on a software renderer at about a second each; a graphics chip draws them in a fraction of that, and only Ed's laptop can say how long.

Memory, with the full warm-up forced on the memory check's phone (`mem-check.cjs --query '?warm…'`, peak over the first minute): the warm-up alone 83 MB of graphics memory, 104 MB of heap, 121 programs; with the pause screen's warm-up 110 MB, 126 MB, 164 programs over two contexts (so that warm-up is 27 MB and 22 MB, which a first pause would otherwise allocate); with the rehearsal as well 113 MB, 119 MB, 167 programs (3 MB and three programs, the ones that used to be compiled in play). Building every model at load was not tried: the catalogue's models are let go when long unused, to hold memory down.

### The load and the open pause screen on a slow chip

(The laptop's REPORT 4, issue #494, 2026-12-15, Intel UHD at 2505x1343: the load 39 to 40 s where it had been 23.9 s that afternoon, its `pause screen` phase 12.6 to 13.5 s (2.3 s on the RTX) and its `rehearsal` 3.5 to 4.8 s (0.3 s); and the open pause screen drawn at 20 frames a second, 50 ms frames with little JavaScript. Ed, question 677: the warm-up stays "In the loading screen". Question 678: "pause screen riders can be lower quality while they drive up?")

**Why the warm-up took 13 s there.** Not mostly the linking. Each step waited for the screen's next frame, and behind the loading screen that chip's frames take a third of a second: the riders were built 10 ms to a frame (35 frames and more for one rider), the ride-in was drawn ten frames to a frame, twice over (with shadows, then without), and the rehearsal drew twelve frames at full size, one to a frame. Reasoned from the report's figures; not measured on that chip.

**What changed in the load.**
- The pause screen's warm-up stays behind the loading screen and waits for fewer frames: the riders 60 ms to a frame, the ride-in forty frames to a frame, and the riders' budget is of building, not of the waiting between.
- It no longer draws the ride-in a second time without shadows, a second set of every lit program. A device that struggles with the open pause screen (`govern`) now keeps the shadows as last drawn once the riders stand, where it used to take them away: the same programs, and no shadow pass. 34 programs for three riders where it was 45.
- The rehearsal is drawn 480 pixels wide (the renderer's pixel ratio brought down for it and put back), and waits for a frame every third.

**The open pause screen.**
- Standing, its riders are drawn at `pauseRatio`: the game's pixel ratio, at least 1, but on no more than `PAUSE_PIXELS` (2.1 million, about 1920x1080) and never below `PAUSE_FLOOR` (0.75). At Ed's size that is 0.79x, 2.1 million pixels where it was 3.4 million at 1x (and 7.6 million when the game was at 1.5x); a 1280x720 window is drawn as before. A device still struggling after the shadows are frozen takes 0.75x.
- Riding in, on a slow device only (the game itself drawing below 1x, or this screen found slow by `govern`), they are drawn softer (`rideRatio`): 0.6 of the standing ratio, never below 0.5x. At Ed's size 0.5x, 0.84 million pixels; at 1280x720 0.6x. Once the last rider has stopped the ratio comes up to the standing one in four steps over half a second, so no one jump shows. A device that keeps up is drawn at the standing ratio throughout, as before.

**Measured** (SwiftShader, a real clock; nothing on a real graphics chip):

| | `main` | this |
| --- | --- | --- |
| the load, 1280x720, `load-profile.cjs`, two runs | 30.1 and 30.2 s | 26.5 and 27.0 s |
| of it, `pause screen` | 4.7 and 4.9 s | 4.6 and 4.8 s |
| of it, `rehearsal` | 13.4 and 13.1 s | 9.3 and 9.5 s (4.1 and 4.3 s when the pause screen's warm-up did not run before it: here the software renderer is still working through that when the rehearsal draws) |
| `bench.cjs --pause --real-budgets`: the pause's worst frame, programs linked | 16.6 ms, 0 | 15.8 ms, 0 |
| the open pause screen at 1280x720 with the game pinned at 0.6x, a frame riding in | 183 ms (1x) | 67 ms (0.6x) |
| the same, standing | 183 ms (1x) | 183 ms (1x) |

(The load before #500 and #501 was 12.1 s here.) On the software renderer the load's cost is compiling and drawing, which this does not cut; the Intel chip's was waiting for frames, which it does, so the saving here understates it. The software renderer's pause frames are a proxy only: it draws the standing riders at about 5 frames a second at 1280x720.

**Expected on the Intel chip** (reasoned, for the laptop to time): the load about 24 s plus a few seconds. The open pause screen riding in at 0.84 million pixels where it drew 3.4 million, a quarter, so the ride-in should be several times quicker than its 20 frames a second; standing at 2.1 million, 0.62 of what it drew, so perhaps 30 frames a second, with the shadow pass gone and then 0.75x if `govern` finds it slow. Standing is likely still short of 60; the next things there are 2x antialiasing in place of 4x, or a softer standing limit, which is Ed's to rule on.

### Programs linked in play, and the slow frames

(The laptop's REPORT 2, issue #494, 2026-12-15, Intel UHD on `main` 839d756: `getProgramInfoLog` at 0.39 ms a frame over 10 s of city riding, so whole programs were still being linked in play; and JavaScript at a median of 8.6 ms a frame but 34.7 ms at the 95th percentile. Ed: "we should keep doing optimisations until it runs well".)

**Programs.** Every program the game's renderer makes is now logged as it is made (`src/perf.ts`, `perfLinks`, `battlebike.perf.links()`): when, the material's type, three's cache key, what in the scene draws with it, and whether the game was in play (the loading over, off the title card, not paused). It is always on and costs nothing until a program is made; it also sees a program made again after three let it go, which the count of programs alive does not. Three places report it: the bench (`programsLinked`: a problem is listed for any linked after the warm frames), the perf overlay's notes ("program linked in play"), and the debug text's machine line ("N programs linked in play: …", only when there are any), so a paste from Ed's machine says which.

What the log found here (SwiftShader; the bench at 480x270 with `--bot --real-budgets`, and the real flow on a real clock with a simple rider):

| ride | programs linked in play |
| --- | --- |
| city, seeds 3, 7 and 11, 1 to 2.5 minutes, from 2 and from 30 | 0 |
| city with fights (`score=163&lanes=7&duel=often`), 2 minutes | 0 |
| quality 0 with `bloom=lite`, quality 1, quality 2, and the ladder left to itself | 0 |
| the real flow (loading screen, title, Play), 60 and 75 s, `main` and this | 0, and at most one `getProgramInfoLog` call after Play |
| into hyperspace (`score=10000000019&skip=9459&arches=1`), 2 minutes | 3, all at the entry: the sky plane's MeshBasic in its void variant, and two ShaderMaterials no longer in the scene when looked for |

So the laptop's links were not reproduced in city riding here. Two things it may have been measuring: the title warm (the warm-up's draw, done behind the title card: 8 links and 56 `getProgramInfoLog` calls in the 2 s after the loading screen goes, 210 ms on SwiftShader, none of it in play), or a path this did not take. The three at hyperspace's entry are not fixed: the sky's one is a material given `needsUpdate` at the entry while the lights differ from the load's, so its key is new. The debug text's line is there to name whatever links on Ed's machine.

**The slow frames.** With `--hitches` the bench now reports `slowFrames`: every measured frame whose JavaScript took over half as long again as the median, its notes added up by kind. Two minutes of the bench's rider from 30 (seed 11, 480x270, real budgets): median 11.8 ms, 143 slow frames. In them: an obstacle's model built (42 frames, 281 ms, the worst 30 ms; 106 models are built in those two minutes, none of them twice), a bike built (28 frames, 255 ms, worst 20: mostly the bikes built ahead for the next number, noted under "rider bodies" too, which times the block both are in), an enemy rider's bike (15 frames, worst 11), the pause screen's riders (18 frames, worst 14: a whole bike), and nothing from the collector worth a line. Each is one piece of work landing in one frame.

Done here: **an obstacle's model is built over two frames** (`stageDress` in `src/render/obstacleCatalogue.ts`): its variant's parts in the first (about three fifths of the work), their merging and edge strips in the next. An obstacle joins the road far ahead in the haze and wears only its number until its model is ready, as it already did when the frame's build budget was spent, so the frame's wait is not seen. In the rehearsal behind the loading screen models are still built whole. The bench's frames differ from `main`'s after this (the same scene, the camera a little elsewhere): a model with flames draws one number from `Math.random` when it is worn, now a frame later, so the dice the camera's moves are chosen with fall differently. With the staging off the frames are pixel for pixel `main`'s. And a frame whose formation was rebuilt counts that against the frame's build budget, so the riders' bodies, the bikes built ahead and the pause screen's riders wait for the next.

| the bench's rider, 2 minutes, seed 11 | before | after |
| --- | --- | --- |
| an obstacle model's worst frame | 30 ms | 14 ms (parts), 9 ms (merging) |
| "obstacles update", worst | 33 ms | 17 ms |
| slow frames, and their time | 143, 3,203 ms | 126, 2,802 ms |
| JavaScript 95th and 99th percentile | 18.4 and 25.8 ms | 18.1 and 24.6 ms |

| the real flow, real clock, 60 s, two runs each | `main` | this |
| --- | --- | --- |
| JavaScript median | 9.2 and 8.0 ms | 7.6 and 7.2 ms |
| 95th percentile | 19.3 and 17.6 ms | 16.7 and 15.3 ms |
| 99th percentile | 26.4 and 26.6 ms | 25.3 and 22.3 ms |
| worst frame | 42.6 and 42.0 ms | 46.8 and 82.6 ms |

The worst frame is no better, and one run's was worse (a single frame; not traced). What is left, in order: a bike built in one piece (the next number's, the formation's at a change, an enemy rider's: 10 to 20 ms here), the half of a model that is its parts (up to 14 ms), and a rider's body where a step runs past its 2 ms (5 to 10 ms). The bike is the next to split.

### A big change's bikes over several frames (question 701, 2026-12-20)

At a change of number every rider whose bike changed got its new one in that frame, built whole where the pool had none. On Ed's iPhone (`?levelcycle` on 801d14e) a change built 18 bikes in one frame (94 ms; the frame 169 ms), and another 14 (71 ms). Now a frame spends at most `FORMATION_BUILD_MS` (8 ms, `src/render/viewParts.ts`) building the formation's bikes whole. Each lane's front rider always gets its bike at once, and bikes waiting in the pool or being built ahead are always taken. The rest of a pack waits (`View.deferredBikes`): a rider keeps its old machine a few frames longer before it changes, and a new rider rides up a few frames later. Each frame takes them in order, within the same budget (`catchUpBikes`, before the formation is matched to the number). A waiting bike no longer wanted (its pack gone, or changed again) is dropped. The first bikes of a run, and the rehearsal behind the loading screen, are built at once as before. Under the bench's harness, whose clock stands still within a frame, nothing waits, so its frames and the scene harness's pictures are as before. With `--real-budgets` they wait as in play.

Measured on SwiftShader with the clock on (402x714, 131071 swiped up to 2^17, 13 bikes of 2 to build): the change's frame went from 13 bikes built in 186 ms, formation 249 ms, to 1 in 14 ms, formation 28 ms. The pack was whole 12 frames later (one bike a frame here, at 10 to 20 ms each; about two a frame on the iPhone, at about 5 ms each). Not measured: an iPhone.

### The rest of the slow frames: the model's merging in steps, the body's cut in steps

(The three left after the bike, issue #494. Two done, one tried and taken out.)

- **An obstacle's model, its second half** (`Kit.buildSteps` in `src/render/obstacleModels.ts`): the merging is a step for each kind of part and one for each set of edge strips, a step a frame, where it was one frame of up to 9 to 13 ms. In the bench's slow frames it is now "obstacle model merging", 3 ms at worst. **Its first half, the parts, is as it was** (up to 14 ms): each variant's builder is one function calling the kit a few hundred times, and splitting it means rewriting every builder in the catalogue as steps. Not attempted.
- **A rider's body** (`cutAtJoints` in `src/render/riderBody.ts`): the one step that ran past its 2 ms was the cutting of the sculpted body into a piece a bone, 4 to 12 ms whole. It is now a step for the sorting and a step a bone. The body's longest step in two minutes of the bench's rider: 5.9 ms, then 3.4 ms.
- **A change of number with no bike ready** (a swipe down): building the number one swipe down ahead, as the number one swipe up is, was tried and taken out. It doubles the bikes built in the background at every change of number, and a real-clock ride showed no gain from it (the rider here swipes up, so it was all cost). The previous number's bikes are already kept in the pool, so a swipe down after a swipe up builds nothing; what is left is a first swipe down to a number not yet ridden.

Measured, honestly: the pieces are smaller, the percentiles are not. The real flow on a real clock, 60 s, two runs each (SwiftShader), `main` then this with all three in: JavaScript 95th percentile 15.2 and 14.7 ms, then 15.6 and 16.2 ms; 99th 22.7 and 18.5 ms, then 22.9 and 23.0 ms; worst frame 35.9 and 29.3 ms, then 34.5 and 29.5 ms. That is within this machine's run-to-run noise, and no better. The slow frames that remain here are a formation's update at a change of number (up to 21 to 23 ms, of which a bike built whole is up to 13) and a model's parts (up to 14 ms).

### A program's first use, behind the title card

(The laptop's REPORT 5, issue #494, 2026-12-16, on the Intel chip: no program is made in play (`battlebike.perf.links()` agrees), but `getProgramInfoLog` took 61 ms once in play, from `renderBufferDirect → setProgram → getUniforms`: a program's first use.)

three.js compiles a program aside but waits for its link the first time it is used, when it fetches the program's uniforms. The warm-up's draw and the rehearsal use most programs before play; the ones neither happens to draw were used first in play, and waited there. Here, in the real flow on the software renderer: 48 to 55 of 117 programs unused when the loading screen goes, 4 or 5 still unused when Play is pressed 20 s later, and in a 45 s ride one of them first used in play (a MeshStandard of the obstacles, linked at frame 18, used at frame 893).

Now every program's first use is logged with the rest (`src/perf.ts`: `usedAt`, `usedFrame`, `usedInPlay` on each of `battlebike.perf.links()`), by standing in for the program's own `getUniforms` and `getAttributes` until the first call, then getting out of the way. And every program still unused is used (`perfUsePrograms`: its uniforms fetched, no draw needed) once the title warm is done, behind the title card, and again as Play is pressed; where no title card follows the loading screen, at the end of the load. Not behind the loading screen where a title card follows: the title warm's draw uses most of them anyway, and using them earlier only moved its waits into the load (4 s more of it here).

| the real flow, real clock, SwiftShader | before (`?nouseprograms`) | after |
| --- | --- | --- |
| programs unused when Play is pressed, 20 s after the title card | 4 and 5 of 127 | 0 |
| unused when Play is pressed half a second after the title card | (not run) | 52 of 124 as it is pressed, 0 as the ride begins |
| programs first used in play | 1 in a 45 s ride, 0 in a 30 s one | 0, 0 and 0 |
| the load | 27.2 s | 26.7 s |

The bench lists a problem for a program first used after its warm frames (`programsLinked.firstUsedInPlay`), and the debug text says "N programs first used in play" if any is. On the bench itself none was, before or after: with no loading screen its warm-up draws everything at once.

Not done from the same report: the canvas uploads in play (`texSubImage2D`, up to 3.9 ms, six in 10 s). They are the floating numbers' and the jackets' canvases, 256 pixels wide, sent when a number is first shown; making them smaller would soften the numbers, and they were not looked into further.

### A bike built in steps

(The next of the slow frames after an obstacle's model, issue #494: a bike built whole in one frame, 10 to 24 ms here. Ed: "we should keep doing optimisations until it runs well".)

`buildBike` (`src/render/bike.ts`) is now `buildBikeSteps`, a generator that does the same work in the same order and hands back between its parts: the materials and kit, the wheels, the bodywork, the fins, the handlebars, the stripes, the lights, the armour, the rider, the head, and the merging in four parts. About 44 steps for a striped bike; the longest was 7 ms here where the bodywork's part had been up to 35 ms. Most of that was the go-faster stripes, laid by casting rays down onto the paint (`stripes.ts`): they are now laid six pairs of rays to a step. `buildBike` runs the steps out at once, so a bike that is needed now is built as before.

Who builds in steps:
- **the bikes built ahead** for the next number and the coming era (`View.prebuildEra`): 3 ms of the build a frame, begun in the frame it is chosen. If the formation needs that very bike before it is done, the rest of it is built then, not a second bike beside it.
- **an enemy rider's bike** (`Obstacles.stepRiderBike`): 3 ms a frame from the frame the rider joins the road, far off, where it shows only its number until the bike is ready. In the rehearsal behind the loading screen, at once.

Still whole: a bike the formation needs at a change of number with none ready. The pause screen's riders' bikes were whole too, in idle time or, where the page is never idle (Safari has no idle callback), in a frame at most every half second: 32 ms a bike on Ed's iPhone (question 701, run 4). Since then they are built in steps as well (`PauseScene.step`), each step aside as the whole bike was, on one quiet sequence between them (`asideInSteps` in `src/render/colors.ts`, `test/asideInSteps.test.ts`), so the bike and its ids are those of the whole build: the pause screen at steps 30 and 90 byte-identical to main's. On the bench (`--size phone --bot --hitches --real-budgets --frames 600`, SwiftShader, one run each) the pause riders' worst frame went from 15 to 9 ms (80 and 82 frames, 336 and 326 ms in all).

| the bench's rider, 2 minutes, seed 11, `--real-budgets` | `main` | this |
| --- | --- | --- |
| a bike built ahead, in the slow frames | 30 frames, 270 ms, worst 24 ms | 28 frames, 105 ms, worst 5 ms |
| an enemy rider's bike | 15 frames, 147 ms, worst 17 ms | 20 frames, 96 ms, worst 13 ms |
| a bike built whole (a change with none ready) | (in the first row) | 8 frames, worst 14 ms |

| the real flow, real clock, 60 s, two runs each (SwiftShader) | `main` | this |
| --- | --- | --- |
| JavaScript median | 7.1 and 4.7 ms | 7.0 and 5.2 ms |
| 95th percentile | 14.7 and 12.2 ms | 13.3 and 11.6 ms |
| 99th percentile | 22.5 and 19.0 ms | 18.1 and 16.2 ms |
| worst frame | 30.1 and 26.5 ms | 26.8 and 41.5 ms |

The look: the same bikes. A bike takes the next paint as its build begins, and with builds that overlap the order they begin in can differ, so now and then a bike wears another of the paints than it would have (on the bench, frame 200 is pixel for pixel `main`'s; at frame 400 one rider's bike is a different paint).

### The pause screen's riders, built in play

(Ed's laptop report, 2026-12-15, question 657: on a real graphics chip, `--frames 600 --bot --hitches`, the biggest stutter was one frame every few seconds spending 80 to 250 ms on "N× pause rider detail" and "pause riders (background)"; the worst, frame 291, 246.5 ms with 47 steps.)

The pause screen's detailed riders are built in the background of play (`PauseScene.prebuild`, `src/render/pauseScene.ts`) so that a pause opens with them ready: in the browser's idle time, or within what is left of the frame's build budget. That time-box read `performance.now()`, which the bench holds still within a frame so that every run draws the same frames. So on the bench the time never ran out: the building did its cap of 48 steps in one frame, and each step of the sculpting, whose own 2 ms clock never came due either, ran long. In play the clock moves and the same code stopped at its budget: on a real clock here (SwiftShader, 50 s of play) the worst frame's share was 7 ms.

Now the building's clocks read the wall clock (`src/wallClock.ts`: the bench's `realNow` where the bench is, `performance.now()` everywhere else; only for work never drawn in play, so the bench's frames stay the same from run to run), and a frame of play gives the building 4 ms at most (`SLICE`). `node scripts/bench.cjs --bot --hitches --frames 600`, before and after (SwiftShader):

| | before | after |
| --- | --- | --- |
| frame 291 | 348.5 ms (47× pause rider detail 329 ms) | under 50 ms, not listed |
| the pause riders' worst frame | 337 ms | 9 ms |
| frames over 50 ms | 9 | 7 (none from the pause riders) |

What is left is a whole bike built as one piece (6 to 20 ms here): in idle time with 12 ms to spare, or, where the page is never idle, in a frame at most every half second. Opening pause is unchanged: 297 ms before and 282 ms after for `open()` here, on a page too busy to have prebuilt anything (the riders then build while the headlights come, 12 ms a frame, as before). With `--hitches` the bench now reports `pauseRiders` (frames, worst, total) and lists a problem when one frame of play gives them over 25 ms. The game's own "rider bodies" notes on the bench (40 to 116 ms) are time-boxed on the same held clock and are probably overstated the same way; they are drawn in play, so they were left on the bench's clock.

## Z-fighting

**Z-fighting** (two surfaces in the same plane fighting over the same pixels, flickering in stepped bands as the camera moves; Ed, 2026-12-07: find them systematically).

`npm run zfight` (`scripts/zfight-sweep.cjs`) sweeps for them on the bench's harness: it rides to each of a list of places (forks on levels and flat, merges, joining roads, level changes, ramps and run-ups, the decks, a broken deck and its far side, every kind of bridge and the quays, smash walls, two-lane pieces and big machines, high speed, the pause scene; on desktop and a phone held upright), and at each draws the scene again as an object-ID pass, every mesh a flat colour of its own with its depth rounded to 2 steps of a 24-bit depth buffer, once in one order and once in the reverse (the triangles inside each mesh reversed too), at the camera as drawn, 1 mm forward and a fraction of a pixel across. A pixel whose winner changes with the order is a fight.

Creases (two surfaces meeting at an angle, told apart by how their depth changes across the screen) and seams (faces in one plane that only abut, a line one pixel wide) are kept apart, as are pairs of glows that write no depth.

It writes `report.md` ranked by the area that fights, with a crop of each of the worst pairs, to `zfight-out/` (`--out`); `--only fork,bridge` picks samples, `--quick` takes one desktop shot each, `--list` lists them; `--replay CODE` sweeps a player's run, and `--query "seed=5258&skip=11640&score=31"` an address (a debug text's near-here switches, for a run with no replay), with `--quality` and `--at` the frames to shoot.

It cannot see fights only in the wet road's reflection, inside one instanced draw, or that need more than a millimetre of camera travel to show.

`test/zfight.test.ts` guards the flat surfaces at road level without a browser: every lift and polygon offset of your road's sheet, the side roads, the ground and the glows and paint on the road is in `src/render/surfaces.ts`, which the drawing reads, and the test rides long runs and fails wherever two of them lie within 5 mm of each other over a metre of road without one keeping clear (it fails on the side roads as they were before PR #117). The same test checks that your road's sheet, drawn off the road as the ground at your road's height, is drawn only while your road is within `SHEET_UP` (1 mm) of the ground: at a metre, as it was, it floated over the start of a branch staying below for the first metre of a ramp and hid it under a dark patch with a hard edge (PR #117's dark wedge; Ed's "dark patch on the left", seed 40455).

At 2 cm, and with a margin 0.6 m past the road's edge always drawn off the ground, it still lay a few millimetres over a branch alongside for the first metre or two of your ramp, where the branch's polygon offset only pulled it up to meet the sheet, and the two fought (Ed, question 527, 2026-12-08): off the ground only the road is drawn now (on a deck the fascia's top covers that strip), and `keepsClear` counts an offset as keeping a surface clear only of one it does not lie under.

The sweeps before and after this PR's fixes are in `frames/zfight/` on the `frames-store` branch.

A deck's fascia tops (the 0.6 m strip along each edge of a raised road, bare where a merge seam's barrier slopes away) stood at 3% of the slab's depth, 4.5 cm, just over the lamps' pools of light at 4 cm, and the pools flickered on them at the right-hand join (Ed, seed 77578, quality 0 on an iPhone, 2026-12-08): they now stand at a fixed 6 cm (`fasciaTop` in `surfaces.ts`), the test lays them along both edges of every raised road and lets the pools reach over them, and a glow's polygon offset no longer counts as keeping it clear of a surface it lies under (the offset only pulls it up to meet it).

The long runs it rides are nine seeds (Ed's 5258 among them), and a test checks they pass roads merging in up on level 2 on both sides of yours (Ed's flicker at a level-2 join, seed 5258, 2026-12-08, which three level-2 joins swept at quality 0 did not show).

The level-2 join flicker Ed replayed on 2026-12-10 (seed 94112) was not a fight: the road coming in stopped being drawn for its last 30 m before the merge, once the rules forgot its fork's other branch ([LOOK](LOOK.md#lighting-the-city-the-road-and-the-lens), `awayBranch`); it may have been what he saw at seed 5258 too (that run had no replay to check).

The full-width "narrow row of z-fighting" Ed saw at a fork's start on an iPhone (seed 73259, 866 m, quality 0; 2026-12-14) was not a fight either: the sweep found no pair there. It was the road's own paint, in one mesh: where the road's width jumps, the paint took its edges from the blend between the edge samples either side, so the edge lines and lane dashes slid sideways across the lanes within about 1.7 m, lines thinner than a pixel that broke into stipple. The paint now steps there ([LOOK](LOOK.md#the-paint-where-the-roads-width-jumps), `src/render/paintEdges.ts`, question 643); `test/forkPaint.test.ts` rides forks in the rules and fails where any paint line crosses the lanes over more than a scan step. The sweep cannot see this kind of flaw (one mesh's shading, not two surfaces); look for it in the frames themselves. It costs one more texture read per road pixel, and no new shader program (114 at load, as before).

## When the graphics are not healthy

(Ed's desktop, 2026-12-14: "Performance on desktop is pretty bad. Low frames and stutters.", with three.js's `Shader Error 0 - VALIDATE_STATUS false` for `PMREMGGXConvolution`, `PMREMGGXIntegration` and `MeshBasicMaterial` on screen. Not reproduced on the software renderer; the frame cost of that morning's build and of `main` was the same on `scripts/speed-check.cjs`. Those programs are the ones three.js prefilters an environment map with, and they are the first a context links: the bikes' map in `View`'s constructor, and the pause screen's in its own context.)

- **A failed environment map falls back quietly** (`src/render/graphicsHealth.ts`, `guardedEnvironment`; tested). The map is built with the renderer's `debug.onShaderError` set for the time of the build alone. The build is synchronous and draws nothing else, so a program that fails to link in that time is one of the map's: the map is thrown away, the bikes (or the pause screen's riders) go without reflections, nothing is shown on screen, and the debug text says `env map failed: fallback` (or `pause env map failed: fallback`) once. A program that fails at any other time is reported as before, on screen: a real shader bug stays visible.
- **The debug text names the renderer** and says `(hardware)` or `(software)` after it (SwiftShader, llvmpipe, Microsoft's Basic Render Driver), next to quality and px; the crash report's machine line and the perf report's device line carry the same.
- **A lost context in play** used to leave the picture frozen while the game rode on unseen, under a red report asking for a reload. Now the game holds still (no time passes, the sound pauses) under a calm note, and when the browser gives the context back three.js builds its side again and the ride carries on; the debug text says `context lost` and `context restored`. Not everything comes back: a texture whose canvas was let go once uploaded (the sign atlas, the graffiti, the city's signs: above) cannot be uploaded again, and the bikes' environment map is not rebuilt, so the note says a reload puts blank signs right. Shaders compile again in play after a restore, so the quality may step down for a while.
- **The pause screen keeps its second context** between pauses. Letting it go on resume and making it again was considered and not done: every pause would upload the posed riders' geometry and textures and link their programs again, which is the first pause's cost each time (not separable on the software renderer here, where every pause's first frame takes about 2 s), and the riders are built ahead in play for that context so that a pause opens without a hitch.

