# Z-fight sweep

Before: the branch on main at #121 with this PR's fixes undone (fascia, slab cantilever, glow offsets, the sheet's 1 m rule); desktop 1280×720. Main has since gained #124–#126 (joining roads from behind buildings) and hyperspace, swept in after-desktop.

72 shots; depth rounded to 2 steps of a 24-bit buffer; pairs under 4 px left out; triangles inside meshes reversed too. Made by `npm run zfight` (scripts/zfight-sweep.cjs).

Not reached: desktop fork-93347 (forkBehind), desktop wedge-s93347 (rampLow), desktop flat-fork-s9 (flatFork), desktop big-machines (bigPiece), desktop two-lane (twoLane).

## Pairs, over all shots

| area (px) | pixels | shots | pair | blended | worst shot | at (m from camera) | crop |
|---:|---:|---:|---|---|---|---:|---|
| 915 | 2282 | 11 | world / city / near towers (ribbon) ✕ world / city / near towers (fins) |  | desktop-join-s3-f30 (529 px) | 213.1 | ![](desktop-join-s3-f30-pair1.jpg) |
| 259 | 932 | 2 | world / deck structure (side) ✕ world / deck structure (side) |  | desktop-join-s42-f70 (527 px) | 32 | ![](desktop-join-s42-f70-pair1.jpg) |
| 168 | 3115 | 44 | world / city / near solid ✕ world / city / near solid |  | desktop-fork-behind-s21-f30 (191 px) | 291.4 | ![](desktop-fork-behind-s21-f30-pair1.jpg) |
| 9 | 604 | 9 | world / barrier left ✕ world / deck structure |  | desktop-drop-f300 (148 px) | 6.2 | ![](desktop-drop-f300-pair1.jpg) |
| 7 | 536 | 22 | world / city / mid solid ✕ world / city / mid solid |  | desktop-fork-behind-s21-f80 (115 px) | 239.3 | ![](desktop-fork-behind-s21-f80-pair1.jpg) |
| 6 | 45 | 2 | world / river / cableStayed bridge structure ✕ world / river / cableStayed bridge structure |  | desktop-bridge-cable-f120 (37 px) | 342.5 | ![](desktop-bridge-cable-f120-pair1.jpg) |
| 4 | 703 | 8 | world / barrier right (side) ✕ world / deck structure (side) |  | desktop-join-s21-f70 (210 px) | 15.1 | ![](desktop-join-s21-f70-pair2.jpg) |
| 3 | 18 | 1 | (unnamed BoxGeometry, MeshBasicMaterial) ✕ (unnamed BufferGeometry, MeshStandardMaterial) |  | desktop-pause-f120 (18 px) | 3 | ![](desktop-pause-f120-pair1.jpg) |

## Lines only, over all shots

Pairs that fight along lines with no area: a seam (two faces in one plane that only abut, which shows as nothing) or a thin strip of real overlap seen from far off (which flickers). Judged one by one.

| pixels | shots | pair | worst shot | at (m from camera) | crop |
|---:|---:|---|---|---:|---|
| 475 | 20 | world / river / quay walls ✕ world / river / quay lights | desktop-bridge-suspension-f380 (41 px) | 584.2 | ![](desktop-bridge-suspension-f380-pair1.jpg) |
| 227 | 8 | world / barrier right ✕ world / deck structure | desktop-drop-f430 (56 px) | 14 | ![](desktop-drop-f430-pair2.jpg) |
| 154 | 1 | world / road (side) ✕ world / lamp pool | desktop-drop-f480 (154 px) | 18.3 | ![](desktop-drop-f480-pair2.jpg) |
| 149 | 7 | world / city / near towers (ribbon) ✕ world / city / near towers (ribbon) | desktop-fork-ahead-s21-f30 (30 px) | 239.2 |  |
| 147 | 3 | world / river / suspension bridge structure ✕ world / river / suspension bridge lights | desktop-bridge-suspension-f520 (92 px) | 143.5 | ![](desktop-bridge-suspension-f520-pair1.jpg) |
| 120 | 14 | world / road (yours) ✕ world / edge wash right | desktop-bridge-suspension-f120 (14 px) | 317 | ![](desktop-bridge-suspension-f120-pair2.jpg) |
| 60 | 2 | world / road (yours) ✕ world / lamp pool | desktop-wedge-s42-f30 (44 px) | 4.2 | ![](desktop-wedge-s42-f30-pair2.jpg) |
| 58 | 2 | world / river / cableStayed bridge structure ✕ world / river / cableStayed bridge lights | desktop-bridge-cable-f520 (30 px) | 211.3 | ![](desktop-bridge-cable-f520-pair1.jpg) |
| 55 | 5 | world / barrier left (side) ✕ world / deck structure (side) | desktop-drop-f480 (20 px) | 92.1 |  |
| 41 | 5 | world / road (yours) ✕ world / edge wash left | desktop-fork-ahead-s21-f60 (19 px) | 266.7 | ![](desktop-fork-ahead-s21-f60-pair2.jpg) |
| 29 | 2 | world / river / arch bridge structure ✕ world / river / arch bridge lights | desktop-bridge-arch-f120 (15 px) | 319 | ![](desktop-bridge-arch-f120-pair1.jpg) |
| 25 | 3 | world / road (yours) ✕ world / deck structure | desktop-ed-40455-f470 (13 px) | 15.9 | ![](desktop-ed-40455-f470-pair2.jpg) |
| 22 | 1 | world / city / far solid ✕ world / city / far solid | desktop-join-s3-f30 (22 px) | 254 | ![](desktop-join-s3-f30-pair3.jpg) |
| 17 | 1 | world / river / arch bridge structure ✕ world / river / arch bridge structure | desktop-bridge-arch-f520 (17 px) | 150.3 | ![](desktop-bridge-arch-f520-pair2.jpg) |
| 12 | 2 | world / road (yours) ✕ glow under a bike | desktop-wedge-s42-f30 (7 px) | 7.2 | ![](desktop-wedge-s42-f30-pair3.jpg) |
| 11 | 1 | world / deck structure ✕ world / road (side) | desktop-drop-f480 (11 px) | 20.7 |  |
| 8 | 2 | obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshBasicMaterial "e=>{e.uniforms.uBlinkA=this.blink.a,e.un") | desktop-fork-behind-s21-f80 (4 px) | 80 |  |
| 8 | 2 | world / city / near towers (ribbon) ✕ world / city / near solid | desktop-join-s21-f30 (4 px) | 467.1 |  |
| 5 | 1 | world / river / suspension bridge structure ✕ world / river / suspension bridge structure | desktop-bridge-suspension-f260 (5 px) | 367.9 | ![](desktop-bridge-suspension-f260-pair3.jpg) |
| 4 | 1 | world / city / near towers (fins) ✕ world / city / near solid | desktop-wedge-s7-f30 (4 px) | 381.9 |  |
| 4 | 1 | world / city / near towers (grid) ✕ world / city / near solid | desktop-drop-f480 (4 px) | 480.7 |  |
| 4 | 1 | obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") | desktop-wall-2-f90 (4 px) | 113.7 |  |

Left out, as both are drawn blended without writing depth (they add up and never hide each other in the game): bursts / (unnamed BufferGeometry, SpriteMaterial) ✕ bursts / (unnamed BufferGeometry, SpriteMaterial) (237591 px); zeta range ✕ sky (161480 px); world / lamp pool ✕ world / lamp pool (51428 px); obstacles / (unnamed BufferGeometry, SpriteMaterial "function(e){$S(e,this)}|nearFade+") ✕ obstacles / (unnamed BufferGeometry, SpriteMaterial "(i,a)=>{r.call(e,i,a),i.uniforms.uRemap=") (13 px); obstacles / (unnamed PlaneGeometry, MeshBasicMaterial "function(e){$S(e,this)}|nearFade+") ✕ obstacles / (unnamed PlaneGeometry, MeshBasicMaterial "function(e){$S(e,this)}|nearFade+") (252 px); obstacles / (unnamed PlaneGeometry, MeshBasicMaterial "function(e){$S(e,this)}|nearFade+") ✕ world / lamp pool (35 px); obstacles / (unnamed BufferGeometry, SpriteMaterial "function(e){$S(e,this)}|nearFade+") ✕ obstacles / (unnamed BufferGeometry, SpriteMaterial "function(e){$S(e,this)}|nearFade+") (12 px).


(The full report, shot by shot, is made by `npm run zfight`; only the tables and their crops are kept here.)
