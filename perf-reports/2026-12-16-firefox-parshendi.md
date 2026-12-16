# Night Factor performance report: firefox 162.0

Made using the same measurement logic as `scripts/outside-perf.cjs` (driven via `puppeteer-core` WebDriver BiDi against the locally installed Mozilla-signed Firefox with a fresh temporary profile, because Windows Smart App Control blocked Playwright's unsigned Firefox build) on 2026-12-16T14:50:38.147Z, https://nightf.actor/?perf&autopilot, 180 s ridden on autopilot (nothing harms the bikes).

## The machine
- OS: Windows_NT 10.0.26300 (x64); CPU: 13th Gen Intel(R) Core(TM) i7-13650HX (20 threads); memory 24 GB
- Graphics, as the browser names it: ANGLE (Intel, Intel(R) HD Graphics Direct3D11 vs_5_0 ps_5_0), or similar
- Browser: Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0) Gecko/20100101 Firefox/162.0
- Screen: 1280x800 CSS at a pixel ratio of 2; window 1280x667
- Refresh rate, graphics card and anything the browser hides: 2560x1600 display at 165 Hz (200% Windows scaling → 1280x800 CSS at DPR 2). Dual-GPU laptop (plugged in on AC power, 100% battery): integrated Intel(R) UHD Graphics (driver 32.0.101.7076, driving the internal display and used by Firefox via ANGLE D3D11—Firefox masks the model string as "Intel(R) HD Graphics..., or similar") and discrete NVIDIA GeForce RTX 5070 Laptop GPU (driver 32.0.15.9215, not used by Firefox by default).

## Loading
- First visit (fresh profile): title card at 8.4 s by the script's clock
```
load 23.7 s = script 0.5 + build 1.3 + first frame 3.6 + shaders 10.0 (samples 0.7, compile 9.3, 117 programs, 12.8 s waiting on them, slowest ShaderMaterial unspecified 9.1 s, not parallel) + pause screen 2.3 + rehearsal 0.7 + start test 0.5 + next frame 0.0 + hold 2.3; alongside: fonts in at 8.3 s; title warm 4.2 s (draw 4.2 (149 copies), 10 programs, 3.9 s waiting on them), done at 27.9 s; curve worst 4.2 s in first frame (worst by phase: first frame 4.2 s, start test 46 ms; over 100 ms: first frame 1; over 33 ms: 2; longest: 4.2 s first frame; 1490 frames, in a worker)
```
- Reload (same profile): title card at 4.2 s
```
load 18.6 s = script 0.1 + build 0.7 + first frame 3.3 + shaders 9.6 (samples 0.5, compile 9.1, 113 programs, 12.2 s waiting on them, slowest ShaderMaterial unspecified 8.9 s, not parallel) + pause screen 2.1 + rehearsal 0.5 + start test 0.0 + next frame 0.1 + hold 2.3; alongside: fonts in at 4.1 s; title warm 2.3 s (draw 2.3 (147 copies), 8 programs, 2.1 s waiting on them), done at 21.0 s; curve worst 213 ms in build (worst by phase: build 213 ms, shaders 58 ms; over 100 ms: build 1; over 33 ms: 2; longest: 213 ms build; 1699 frames, in a worker)
```

## The ride, in 15 s windows
| Window | fps | 1% low fps | median gap ms | frames > 20 ms | frames > 50 ms | worst |
| --- | --- | --- | --- | --- | --- | --- |
| 0–15 s | 69.4 | 18.3 | 12.1 | 4% | 12 | 103 ms at 0.3 s |
| 15–30 s | 53.9 | 20.6 | 18.2 | 16% | 8 | 73 ms at 15.0 s |
| 30–45 s | 62.6 | 20.6 | 12.1 | 8% | 7 | 73 ms at 36.5 s |
| 45–60 s | 69.2 | 18.3 | 12.1 | 4% | 14 | 79 ms at 55.0 s |
| 60–75 s | 69.6 | 20.6 | 12.1 | 6% | 9 | 61 ms at 65.6 s |
| 75–90 s | 62.3 | 18.3 | 12.1 | 9% | 20 | 121 ms at 84.4 s |
| 90–105 s | 61.6 | 18.3 | 12.1 | 10% | 20 | 73 ms at 94.4 s |
| 105–120 s | 48.0 | 13.8 | 18.2 | 19% | 36 | 139 ms at 115.4 s |
| 120–135 s | 49.8 | 15.0 | 18.2 | 19% | 29 | 121 ms at 125.8 s |
| 135–150 s | 47.9 | 13.8 | 18.2 | 29% | 27 | 97 ms at 141.1 s |
| 150–165 s | 63.2 | 15.0 | 12.1 | 14% | 26 | 91 ms at 157.5 s |
| 165–180 s | 75.4 | 18.3 | 12.1 | 5% | 14 | 73 ms at 170.0 s |

Shader programs made during play: 0 (should be 0).
Page errors: none.

## The game's own perf report
```
Night Factor perf report 6017f48 at 204 s
device: ANGLE (Intel, Intel(R) HD Graphics Direct3D11 vs_5_0 ps_5_0), or similar (hardware) | Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0) Gecko/20100101 Firefox/162.0
screen 1280x800 dpr 2 canvas 768x400 ratio 0.6 quality 0
fps 85.2 | median 12.0 ms (3 s) | worst 74 ms (10 s) | over 33 ms 27/740, over 50 ms 11/740 (10 s)
draw calls 449 | triangles 201514 | programs 127 | geometries 549 | textures 134 | heap n/a
where: 5147 m on 2
quality ladder: 0.6x no lens or reflection, light bloom < 0.75x no lens or reflection, light bloom < 0.85x no lens or reflection, light bloom < 1x no lens or reflection, light bloom < 1.5x no lens or reflection, light bloom < 1.5x no lens, light bloom < 1.5x everything, light bloom < 1.5x everything < 2x everything; now 0.6x no lens or reflection, light bloom; highest held 0.85x no lens or reflection, light bloom; next level up backed off for Infinitys
quality changes:
  38.0s up 0.6x no lens or reflection, light bloom -> 0.75x no lens or reflection, light bloom: smooth for 10 s (mean 13.6 ms, p95 19.0 ms; next frame 18 ms)
  49.3s up 0.75x no lens or reflection, light bloom -> 0.85x no lens or reflection, light bloom: smooth for 10 s (mean 16.4 ms, p95 20.0 ms; next frame 28 ms)
  52.7s down 0.85x no lens or reflection, light bloom -> 0.75x no lens or reflection, light bloom: 23% of frames over 20 ms (mean 19.5 ms, p95 25.0 ms; next frame 48 ms)
  60.7s down 0.75x no lens or reflection, light bloom -> 0.6x no lens or reflection, light bloom: 32% of frames over 20 ms (mean 20.5 ms, p95 29.0 ms; next frame 37 ms)
  121.4s up 0.6x no lens or reflection, light bloom -> 0.75x no lens or reflection, light bloom: smooth for 10 s (mean 15.1 ms, p95 25.0 ms; next frame 27 ms)
  133.6s up 0.75x no lens or reflection, light bloom -> 0.85x no lens or reflection, light bloom: smooth for 10 s (mean 16.8 ms, p95 32.0 ms; next frame 18 ms)
  165.6s down 0.85x no lens or reflection, light bloom -> 0.75x no lens or reflection, light bloom: 20% of frames over 20 ms (mean 19.7 ms, p95 40.0 ms; next frame 41 ms)
  171.0s down 0.75x no lens or reflection, light bloom -> 0.6x no lens or reflection, light bloom: too slow (mean 26.5 ms, p95 67.0 ms; next frame 68 ms)
debug text:
Night Factor 6017f48 · seed 79821 · 5147 m · t 183.8 s · on 2 · peak 2 · bikes 2 · lead lane 2→ · 28.0 m/s · riding · respawns 0
road lanes -1–5 of -1–7 · level 1 · fork in 595 m: left -1–0, right 1–5, right ramps to level 0, merge 393 m after · river (cableStayed) in 1399 m
ahead: 8 m lane 1 3 van ambulance #314 · 9 m lane -1 2 cone #313 · 57 m lane 1 rider 2 #315 · 62 m lane 3 2 tyres cones3 #316
camera follow 1 · mood raised 0.75 · moves clear 1 · fov 71.7 · quality 0 · px 0.6 · 1280×667 · ANGLE (Intel, Intel(R) HD Graphics (hardware) · Firefox 162 · Windows · desktop · mouse · 85 fps, worst 18 ms
palette dusk · play · changed: look.bloomLite true, look.puzzleShape.sweep 0.5, look.puzzleShape.bow 0, look.puzzleShape.roll 0, look.puzzleShape.dive 0.1, look.puzzleShape.bend 0, tuning.noHits true
obstacle mix Spread: 60/30/10 (above 3, top ×1000), lanes 6.5 avg, 9 max, by stage from 10^3/10^5/10^7, mid 25%, columns every 3 min, markets every 3 min
no replay (autopilot) · near here: ?seed=79821&skip=5147&score=2&lanes=9&palette=dusk
load 23.7 s = script 0.5 + build 1.3 + first frame 3.6 + shaders 10.0 (samples 0.7, compile 9.3, 117 programs, 12.8 s waiting on them, slowest ShaderMaterial unspecified 9.1 s, not parallel) + pause screen 2.3 + rehearsal 0.7 + start test 0.5 + next frame 0.0 + hold 2.3; alongside: fonts in at 8.3 s; title warm 4.2 s (draw 4.2 (149 copies), 10 programs, 3.9 s waiting on them), done at 27.9 s; curve worst 4.2 s in first frame (worst by phase: first frame 4.2 s, start test 46 ms; over 100 ms: first frame 1; over 33 ms: 2; longest: 4.2 s first frame; 1490 frames, in a worker)
hitches (last 20, frames over 50 ms and twice the usual): 
  185.5s 69ms (js 6) 4635 m on 2 | nothing noted
  185.5s 52ms (js 8) 4638 m on 2 | nothing noted
  185.6s 53ms (js 5) 4640 m on 2 | nothing noted
  185.7s 62ms (js 4) 4641 m on 2 | nothing noted
  186.2s 60ms (js 4) 4657 m on 2 | nothing noted
  187.8s 59ms (js 5) 4703 m on 2 | nothing noted
  189.7s 61ms (js 5) 4754 m on 2 | nothing noted
  191.9s 67ms (js 3) 4817 m on 2 | nothing noted
  193.8s 59ms (js 5) 4869 m on 2 | nothing noted
  193.9s 74ms (js 5) 4871 m on 2 | nothing noted
  194.1s 52ms (js 6) 4877 m on 2 | nothing noted
  195.0s 57ms (js 4) 4903 m on 2 | nothing noted
  195.4s 60ms (js 6) 4912 m on 2 | nothing noted
  195.5s 70ms (js 6) 4913 m on 2 | nothing noted
  195.6s 65ms (js 6) 4916 m on 2 | nothing noted
  195.7s 72ms (js 6) 4920 m on 2 | nothing noted
  196.1s 68ms (js 6) 4928 m on 2 | nothing noted
  196.2s 70ms (js 7) 4931 m on 2 | nothing noted
  200.2s 60ms (js 4) 5044 m on 2 | nothing noted
  200.3s 71ms (js 5) 5046 m on 2 | nothing noted
```

## What was seen
In normal play, you pump the Up button to increase the number of bikers, and it feels like that interaction—growing the pack / running with more bikers—is what makes the flow of the game lag. During the autopilot run above, the bike count stayed flat (`on 2 · peak 2 · bikes 2` for the whole 180 s), so that main gameplay lag scenario wasn't exercised by `outside-perf.cjs`. (Even in that flat autopilot baseline, Firefox stayed mostly pinned at the lowest quality setting `0.6x` with frequent >50 ms hitches and 1% lows of 13.8–20.6 fps, plus a ~24 s initial load with 9.3 s of non-parallel shader compilation.)

Because autopilot didn't reproduce the pumping-Up lag, we also recorded a 90 s interactive play session below (`https://nightf.actor/?perf`, no autopilot, same fresh-profile Firefox setup) pumping Up normally (reaching `peak 26`). That reproduced the severe lag immediately: fps dropped to 16.5–39.7 fps with 1% lows of 2.0–3.3 fps, 39–54 hitches >50 ms per 15 s window, and worst-frame freezes of 406–782 ms (including 136–380 ms JS stalls on `palette step` / `zeta` / `bike ahead` as well as 230–375 ms non-JS stalls). A full replay string is included in the interactive perf report below.

## Follow-up: interactive play (pumping Up / growing the pack)

Recorded on 2026-12-16T15:09:26.932Z, https://nightf.actor/?perf (normal interactive play, no autopilot), 90 s measured after pressing Play. Screen: 1280x800 CSS at a pixel ratio of 2; window 1280x667.

| Window | fps | 1% low fps | median gap ms | frames > 20 ms | frames > 50 ms | worst |
| --- | --- | --- | --- | --- | --- | --- |
| 0–15 s | 27.5 | 3.3 | 12.1 | 17% | 53 | 448 ms at 2.2 s |
| 15–30 s | 34.9 | 3.2 | 12.1 | 10% | 39 | 406 ms at 24.5 s |
| 30–45 s | 30.6 | 3.1 | 12.1 | 15% | 41 | 782 ms at 35.3 s |
| 45–60 s | 39.7 | 3.1 | 12.1 | 10% | 39 | 557 ms at 47.9 s |
| 60–75 s | 16.5 | 2.0 | 12.1 | 32% | 54 | 739 ms at 69.7 s |
| 75–90 s | 22.4 | 2.4 | 12.1 | 25% | 54 | 509 ms at 77.3 s |

Shader programs made during interactive play: 0 (should be 0).
Page errors: none.

### The game's own perf report (interactive run)
```
Night Factor perf report 6017f48 at 139 s
device: ANGLE (Intel, Intel(R) HD Graphics Direct3D11 vs_5_0 ps_5_0), or similar (hardware) | Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0) Gecko/20100101 Firefox/162.0
screen 1280x800 dpr 2 canvas 768x400 ratio 0.6 quality 0
fps 21.6 | median 13.0 ms (3 s) | worst 513 ms (10 s) | over 33 ms 43/163, over 50 ms 41/163 (10 s)
draw calls 543 | triangles 230010 | programs 125 | geometries 791 | textures 127 | heap n/a
where: 3085 m on 9
quality ladder: 0.6x no lens or reflection, light bloom < 0.75x no lens or reflection, light bloom < 0.85x no lens or reflection, light bloom < 1x no lens or reflection, light bloom < 1.5x no lens or reflection, light bloom < 1.5x no lens, light bloom < 1.5x everything, light bloom < 1.5x everything < 2x everything; now 0.6x no lens or reflection, light bloom; highest held 0.75x no lens or reflection, light bloom; next level up backed off for Infinitys
quality changes:
  34.0s up 0.6x no lens or reflection, light bloom -> 0.75x no lens or reflection, light bloom: smooth for 10 s (mean 12.5 ms, p95 31.0 ms; next frame 14 ms)
  45.0s up 0.75x no lens or reflection, light bloom -> 0.85x no lens or reflection, light bloom: smooth for 10 s (mean 14.9 ms, p95 36.0 ms; next frame 22 ms)
  50.4s down 0.85x no lens or reflection, light bloom -> 0.75x no lens or reflection, light bloom: 21% of frames over 20 ms (mean 20.9 ms, p95 58.0 ms; next frame 29 ms)
  58.6s down 0.75x no lens or reflection, light bloom -> 0.6x no lens or reflection, light bloom: far too slow (mean 89.9 ms, p95 270.0 ms; next frame 19 ms)
  130.2s up 0.6x no lens or reflection, light bloom -> 0.75x no lens or reflection, light bloom: smooth for 10 s (mean 41.1 ms, p95 260.0 ms; next frame 23 ms)
  138.1s down 0.75x no lens or reflection, light bloom -> 0.6x no lens or reflection, light bloom: far too slow (mean 81.9 ms, p95 275.0 ms; next frame 40 ms)
debug text:
Night Factor 6017f48 · seed 93005 · 3085 m · t 90.4 s · on 9 · peak 26 · bikes 3² · lead lane 1→ · 36.7 m/s · riding · respawns 0
road lanes -1–5 of -1–7 · level 1 · fork in 248 m: left -1–3, right 4–5, right ramps to level 2, merge 475 m after
ahead: 41 m lane 4 3 cone #69 · 42 m lane 3 11 van minibus #70 · 42 m lane 5 13 car running 6 m/s #65 · 43 m lane 1 11 van #68
camera follow 1 · mood raised 0.75 speed 0.23 · moves clear 1 · fov 76.2 · quality 0 · px 0.6 · 1280×667 · ANGLE (Intel, Intel(R) HD Graphics (hardware) · Firefox 162 · Windows · desktop · mouse · 22 fps, worst 509 ms
palette ink→dusk 0.16 · play · changed: look.bloomLite true, look.puzzleShape.sweep 0.5, look.puzzleShape.bow 0, look.puzzleShape.roll 0, look.puzzleShape.dive 0.1, look.puzzleShape.bend 0
obstacle mix Spread: 60/30/10 (above 3, top ×1000), lanes 6.5 avg, 9 max, by stage from 10^3/10^5/10^7, mid 25%, columns every 3 min, markets every 3 min
replay (179 inputs, 361 characters):
WF71F D6S48 TD564 C68HM K86MD MVZJ1 VXJ7V XJYS6 2SHYW KP834 HJDSV GV6AW 4FQFB 994YP HW97M B9PKD MVXPC CRX1Y S8GJY 93507 746AJ 7TB1T J4RAR ZCGPT JGHAQ 4SK7S 5CC63 XVY7Q 96KD0 TSN38 YGDFT NN381 G366C F786G D0TXM Z8YKD 1T1NK 9PJX0 TDMV8 6KDAT 9M39P GD6SZ D2T1M 3B6MD 8TDM3 9PGD6 T1M3A YKD0T 1M386 KD0T1 NQAPH D0TDM V86KC RP8Q9 6GDBT J54AG NHZTB M3B64 MV5MV AEHD0 T1NQA PMD0T DM386 KD0TD NK86K D6TDN V86KD 0TDNZ 8PKXA TNMQ4 VKCT3 QM7G7 D
load 20.7 s = script 0.5 + build 1.0 + first frame 3.7 + shaders 9.5 (samples 0.8, compile 8.7, 117 programs, 12.0 s waiting on them, slowest ShaderMaterial unspecified 8.4 s, not parallel) + pause screen 2.5 + rehearsal 0.6 + start test 0.4 + next frame 0.0 + hold 2.4; alongside: fonts in at 5.6 s; title warm 3.2 s (draw 3.2 (144 copies), 8 programs, 2.4 s waiting on them), done at 23.9 s; curve worst 105 ms in shaders (worst by phase: build 38 ms, shaders 105 ms, pause screen 46 ms; over 100 ms: shaders 1; over 33 ms: 6; longest: 105 ms warm-up samples; 976 frames, in a worker)
hitches (last 20, frames over 50 ms and twice the usual): 
  134.6s 130ms (js 8) 2985 m on 13 | palette step
  134.7s 64ms (js 7) 2989 m on 13 | nothing noted
  134.7s 80ms (js 77) 2992 m on 13 | palette step
  135.0s 231ms (js 6) 2995 m on 14 | nothing noted
  135.2s 248ms (js 7) 2999 m on 14 | 2× zeta rows, +1 geometries
  135.4s 138ms (js 136) 3003 m on 14 | palette step
  135.4s 63ms (js 5) 3008 m on 14 | nothing noted
  135.9s 276ms (js 11) 3016 m on 15 | bike ahead 4ms, rider bodies 5ms
  136.3s 382ms (js 380) 3020 m on 15 | palette step, 2× zeta rows, zeta texture sent, bike ahead 3ms, +1 geometries
  136.4s 92ms (js 10) 3025 m on 15 | bike ahead 4ms
  136.5s 63ms (js 10) 3031 m on 15 | obstacle model merging 1ms, bike ahead 4ms
  136.8s 274ms (js 6) 3036 m on 16 | obstacle model merging
  137.2s 326ms (js 17) 3039 m on 8 | 2× zeta rows, obstacle model built, formation update 7ms, +16 geometries
  137.4s 247ms (js 13) 3040 m on 8 | bike ahead 3ms, +1 geometries
  137.8s 375ms (js 13) 3041 m on 8 | bike ahead 3ms
  137.9s 66ms (js 7) 3045 m on 8 | nothing noted
  138.5s 59ms (js 5) 3068 m on 8 | nothing noted
  138.8s 274ms (js 272) 3073 m on 9 | palette step, bike ahead 3ms
  139.0s 103ms (js 8) 3078 m on 9 | bike ahead 3ms
  139.1s 116ms (js 8) 3081 m on 9 | palette step
```
