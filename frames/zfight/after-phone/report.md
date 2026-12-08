# Z-fight sweep

After: this PR on main at #126 (30c9559), a phone held upright (390×844 at 2×), 15 of the places, before the exo column-strip fix (the ramp shot's 1109 px of city near solid is that fight; 63 px after it).

32 shots; depth rounded to 2 steps of a 24-bit buffer; pairs under 4 px left out; triangles inside meshes reversed too. Made by `npm run zfight` (scripts/zfight-sweep.cjs).

Not reached: phone fork-93347 (forkBehind), phone two-lane (twoLane).

## Pairs, over all shots

| area (px) | pixels | shots | pair | blended | worst shot | at (m from camera) | crop |
|---:|---:|---:|---|---|---|---:|---|
| 220 | 5329 | 21 | world / city / near solid ✕ world / city / near solid |  | phone-ramp-f60 (1109 px) | 226.6 | ![](phone-ramp-f60-pair1.jpg) |
| 7 | 39 | 1 | world / road (yours) ✕ world / deck structure |  | phone-wedge-s7-f30 (39 px) | 18.2 | ![](phone-wedge-s7-f30-pair1.jpg) |
| 5 | 2498 | 17 | world / city / mid solid ✕ world / city / mid solid |  | phone-big-machines-f2094 (505 px) | 261.8 | ![](phone-big-machines-f2094-pair2.jpg) |
| 3 | 20 | 2 | world / city / mid lights ✕ world / city / mid lights |  | phone-up-high-s3-f30 (15 px) | 354.2 | ![](phone-up-high-s3-f30-pair1.jpg) |

## Lines only, over all shots

Pairs that fight along lines with no area: a seam (two faces in one plane that only abut, which shows as nothing) or a thin strip of real overlap seen from far off (which flickers). Judged one by one.

| pixels | shots | pair | worst shot | at (m from camera) | crop |
|---:|---:|---|---|---:|---|
| 391 | 3 | world / river / suspension bridge structure ✕ world / river / suspension bridge lights | phone-bridge-suspension-f520 (213 px) | 143.8 | ![](phone-bridge-suspension-f520-pair1.jpg) |
| 355 | 8 | world / river / quay walls ✕ world / river / quay lights | phone-bridge-truss-f380 (66 px) | 631.9 | ![](phone-bridge-truss-f380-pair1.jpg) |
| 91 | 8 | world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){FC(e,this)}|farMist|void") ✕ world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){FC(e,this)}|farMist|void") | phone-ramp-f150 (29 px) | 19.8 | ![](phone-ramp-f150-pair3.jpg) |
| 67 | 2 | headlight pool ✕ world / road (yours) | phone-wedge-s7-f30 (50 px) | 10.3 |  |
| 63 | 9 | obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshBasicMaterial "e=>{e.uniforms.uBlinkA=this.blink.a,e.un") | phone-up-high-s3-f120 (9 px) | 74.4 | ![](phone-up-high-s3-f120-pair3.jpg) |
| 42 | 2 | world / road (yours) ✕ glow under a bike | phone-wedge-s7-f30 (31 px) | 10.2 |  |
| 36 | 1 | world / deck structure ✕ world / road (side) | phone-drop-f480 (36 px) | 36.8 | ![](phone-drop-f480-pair3.jpg) |
| 35 | 4 | world / city / near towers (grid) ✕ world / city / near solid | phone-wedge-s7-f30 (19 px) | 379.1 |  |
| 30 | 2 | world / city / near towers (ribbon) ✕ world / city / near towers (fins) | phone-level-s5-f150 (25 px) | 460 | ![](phone-level-s5-f150-pair1.jpg) |
| 29 | 5 | world / city / near towers (sparse) ✕ world / city / near solid | phone-drop-f150 (9 px) | 403.6 |  |
| 24 | 2 | world / river / suspension bridge structure ✕ world / river / suspension bridge structure | phone-bridge-suspension-f260 (13 px) | 365.7 | ![](phone-bridge-suspension-f260-pair2.jpg) |
| 19 | 1 | world / city / near towers (fins) ✕ world / city / near solid | phone-fork-behind-s7-f30 (19 px) | 383.4 | ![](phone-fork-behind-s7-f30-pair2.jpg) |
| 19 | 2 | world / city / near towers (ribbon) ✕ world / city / near solid | phone-up-high-s3-f120 (10 px) | 321.4 | ![](phone-up-high-s3-f120-pair2.jpg) |
| 10 | 2 | obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, SpriteMaterial "function(e){FC(e,this)}|nearFade+") | phone-up-high-s3-f30 (6 px) | 232.3 |  |
| 9 | 1 | bike / (unnamed BufferGeometry, MeshBasicMaterial) ✕ bike / (unnamed BufferGeometry, MeshBasicMaterial) | phone-big-machines-f2094 (9 px) | 5.4 | ![](phone-big-machines-f2094-pair3.jpg) |
| 7 | 1 | world / city / mid towers (sparse) ✕ world / sky | phone-fork-behind-s7-f80 (7 px) | 501.7 | ![](phone-fork-behind-s7-f80-pair2.jpg) |
| 7 | 1 | world / city / far lights ✕ world / city / far lights | phone-big-machines-f2119 (7 px) | 322.2 | ![](phone-big-machines-f2119-pair3.jpg) |
| 5 | 1 | obstacles / (unnamed BufferGeometry, MeshBasicMaterial "function(e){FC(e,this)}|remap") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial) | phone-level-s5-f90 (5 px) | 90 | ![](phone-level-s5-f90-pair2.jpg) |

Left out, as both are drawn blended without writing depth (they add up and never hide each other in the game): bursts / (unnamed BufferGeometry, SpriteMaterial) ✕ bursts / (unnamed BufferGeometry, SpriteMaterial) (90598 px); zeta range ✕ sky (33106 px); world / lamp pool ✕ world / lamp pool (62703 px); glow under a bike ✕ glow under a bike (6021 px); run-ups / run-up ✕ world / lamp pool (2813 px); obstacles / (unnamed PlaneGeometry, MeshBasicMaterial "function(e){FC(e,this)}|nearFade+") ✕ obstacles / (unnamed PlaneGeometry, MeshBasicMaterial "function(e){FC(e,this)}|nearFade+") (173 px); world / edge wash left ✕ world / lamp pool (9 px); world / edge wash right ✕ world / lamp pool (7 px).


(The full report, shot by shot, is made by `npm run zfight`; only the tables and their crops are kept here.)
