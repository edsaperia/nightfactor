# Z-fight sweep

After: this PR on main at #126 (30c9559), desktop 1280×720, before the exo column-strip fix (that one is shown in after-phone's ramp shot: 1109 px fighting before it, 63 after).

74 shots; depth rounded to 2 steps of a 24-bit buffer; pairs under 4 px left out; triangles inside meshes reversed too. Made by `npm run zfight` (scripts/zfight-sweep.cjs).

Not reached: desktop fork-93347 (forkBehind), desktop wedge-s93347 (rampLow), desktop flat-fork-s9 (flatFork), desktop two-lane (twoLane).

## Pairs, over all shots

| area (px) | pixels | shots | pair | blended | worst shot | at (m from camera) | crop |
|---:|---:|---:|---|---|---|---:|---|
| 622 | 2329 | 5 | world / city / gate solid ✕ world / city / gate solid |  | desktop-fork-behind-s42-f80 (1442 px) | 50.9 | ![](desktop-fork-behind-s42-f80-pair1.jpg) |
| 253 | 898 | 2 | world / deck structure (side) ✕ world / deck structure (side) |  | desktop-join-s42-f70 (500 px) | 32.1 | ![](desktop-join-s42-f70-pair1.jpg) |
| 92 | 3254 | 46 | world / city / near solid ✕ world / city / near solid |  | desktop-fork-ahead-s3-f30 (231 px) | 344.6 | ![](desktop-fork-ahead-s3-f30-pair1.jpg) |
| 26 | 393 | 6 | world / city / near towers (ribbon) ✕ world / city / near towers (fins) |  | desktop-fork-ahead-s7-f60 (116 px) | 318.7 | ![](desktop-fork-ahead-s7-f60-pair1.jpg) |
| 23 | 1477 | 33 | world / city / mid solid ✕ world / city / mid solid |  | desktop-fork-behind-s21-f80 (317 px) | 238.7 | ![](desktop-fork-behind-s21-f80-pair1.jpg) |
| 10 | 330 | 2 | world / deck structure (side) ✕ world / crumbled start |  | desktop-fork-behind-s3-f30 (240 px) | 55.4 | ![](desktop-fork-behind-s3-f30-pair1.jpg) |
| 6 | 45 | 2 | world / river / cableStayed bridge structure ✕ world / river / cableStayed bridge structure |  | desktop-bridge-cable-f120 (37 px) | 342.5 | ![](desktop-bridge-cable-f120-pair1.jpg) |

## Lines only, over all shots

Pairs that fight along lines with no area: a seam (two faces in one plane that only abut, which shows as nothing) or a thin strip of real overlap seen from far off (which flickers). Judged one by one.

| pixels | shots | pair | worst shot | at (m from camera) | crop |
|---:|---:|---|---|---:|---|
| 475 | 20 | world / river / quay walls ✕ world / river / quay lights | desktop-bridge-suspension-f380 (41 px) | 584.2 | ![](desktop-bridge-suspension-f380-pair1.jpg) |
| 147 | 3 | world / river / suspension bridge structure ✕ world / river / suspension bridge lights | desktop-bridge-suspension-f520 (92 px) | 143.5 | ![](desktop-bridge-suspension-f520-pair1.jpg) |
| 64 | 2 | world / river / cableStayed bridge structure ✕ world / river / cableStayed bridge lights | desktop-bridge-cable-f520 (36 px) | 211.2 | ![](desktop-bridge-cable-f520-pair1.jpg) |
| 50 | 4 | world / city / near towers (ribbon) ✕ world / city / near towers (ribbon) | desktop-join-s21-f70 (19 px) | 413 | ![](desktop-join-s21-f70-pair2.jpg) |
| 43 | 4 | headlight pool ✕ world / road (yours) | desktop-wedge-s7-f30 (15 px) | 7.6 |  |
| 42 | 2 | world / road (yours) ✕ world / lamp pool | desktop-wedge-s42-f30 (35 px) | 4.5 | ![](desktop-wedge-s42-f30-pair3.jpg) |
| 36 | 2 | world / river / arch bridge structure ✕ world / river / arch bridge lights | desktop-bridge-arch-f520 (21 px) | 203.8 | ![](desktop-bridge-arch-f520-pair3.jpg) |
| 35 | 3 | world / road (yours) ✕ world / deck structure | desktop-wedge-s7-f30 (16 px) | 15.6 | ![](desktop-wedge-s7-f30-pair3.jpg) |
| 22 | 1 | world / city / far solid ✕ world / city / far solid | desktop-join-s3-f30 (22 px) | 254 | ![](desktop-join-s3-f30-pair2.jpg) |
| 22 | 1 | world / river / arch bridge structure ✕ world / river / arch bridge structure | desktop-bridge-arch-f520 (22 px) | 151.1 | ![](desktop-bridge-arch-f520-pair2.jpg) |
| 16 | 3 | world / city / near towers (ribbon) ✕ world / city / near solid | desktop-fork-ahead-s7-f30 (8 px) | 339.4 | ![](desktop-fork-ahead-s7-f30-pair2.jpg) |
| 8 | 2 | obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshBasicMaterial "e=>{e.uniforms.uBlinkA=this.blink.a,e.un") | desktop-fork-behind-s21-f80 (4 px) | 80 |  |
| 6 | 1 | world / road (yours) ✕ glow under a bike | desktop-fork-behind-s21-f80 (6 px) | 6.6 | ![](desktop-fork-behind-s21-f80-pair3.jpg) |
| 5 | 1 | world / barrier left (side) ✕ world / footbridge / (unnamed BufferGeometry, MeshStandardMaterial "function(e){FC(e,this)}|nearFade|farMist") | desktop-level-s13-f150 (5 px) | 17 | ![](desktop-level-s13-f150-pair2.jpg) |
| 5 | 1 | world / river / suspension bridge structure ✕ world / river / suspension bridge structure | desktop-bridge-suspension-f260 (5 px) | 367.9 | ![](desktop-bridge-suspension-f260-pair3.jpg) |
| 4 | 1 | world / city / near towers (fins) ✕ world / city / near solid | desktop-wedge-s7-f30 (4 px) | 381.9 |  |
| 4 | 1 | world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){FC(e,this)}|farMist|void") ✕ world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){FC(e,this)}|farMist|void") | desktop-fork-ahead-s42-f60 (4 px) | 103.6 | ![](desktop-fork-ahead-s42-f60-pair3.jpg) |
| 4 | 1 | world / city / near towers (grid) ✕ world / city / near solid | desktop-drop-f480 (4 px) | 480.7 | ![](desktop-drop-f480-pair3.jpg) |
| 4 | 1 | obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") | desktop-wall-2-f90 (4 px) | 113.7 | ![](desktop-wall-2-f90-pair3.jpg) |

Left out, as both are drawn blended without writing depth (they add up and never hide each other in the game): bursts / (unnamed BufferGeometry, SpriteMaterial) ✕ bursts / (unnamed BufferGeometry, SpriteMaterial) (237531 px); zeta range ✕ sky (169178 px); world / lamp pool ✕ world / lamp pool (52023 px); glow under a bike ✕ glow under a bike (2607 px); obstacles / (unnamed PlaneGeometry, MeshBasicMaterial "function(e){FC(e,this)}|nearFade+") ✕ obstacles / (unnamed PlaneGeometry, MeshBasicMaterial "function(e){FC(e,this)}|nearFade+") (324 px); obstacles / (unnamed BufferGeometry, SpriteMaterial "function(e){FC(e,this)}|nearFade+") ✕ obstacles / (unnamed BufferGeometry, SpriteMaterial "(i,a)=>{r.call(e,i,a),i.uniforms.uRemap=") (13 px); obstacles / (unnamed PlaneGeometry, MeshBasicMaterial "function(e){FC(e,this)}|nearFade+") ✕ world / lamp pool (50 px); world / edge wash left ✕ world / lamp pool (16 px); obstacles / (unnamed BufferGeometry, SpriteMaterial "function(e){FC(e,this)}|nearFade+") ✕ obstacles / (unnamed BufferGeometry, SpriteMaterial "function(e){FC(e,this)}|nearFade+") (10 px); world / edge wash right ✕ world / lamp pool (6 px); obstacles / (unnamed PlaneGeometry, MeshBasicMaterial "function(e){FC(e,this)}|nearFade+") ✕ world / edge wash left (4 px).


(The full report, shot by shot, is made by `npm run zfight`; only the tables and their crops are kept here.)
