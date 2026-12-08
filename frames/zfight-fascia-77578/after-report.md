# Z-fight sweep

4 shots; depth rounded to 2 steps of a 24-bit buffer; pairs under 2 px left out; triangles inside meshes reversed too. Made by `npm run zfight` (scripts/zfight-sweep.cjs).

## Pairs, over all shots

| area (px) | pixels | shots | pair | blended | worst shot | at (m from camera) | crop |
|---:|---:|---:|---|---|---|---:|---|
| 15 | 173 | 2 | world / deck structure (side) ✕ world / lamp pool | yes | phone-replay-f375 (90 px) | 18.5 | ![](phone-replay-f375-pair1.jpg) |
| 10 | 51 | 2 | world / city / mid lights ✕ world / city / mid lights |  | phone-replay-f360 (30 px) | 232.3 | ![](phone-replay-f360-pair1.jpg) |
| 6 | 238 | 3 | world / city / near solid ✕ world / city / near solid |  | phone-replay-f392 (88 px) | 80.3 | ![](phone-replay-f392-pair2.jpg) |
| 3 | 92 | 2 | world / deck structure ✕ world / deck structure |  | phone-replay-f392 (48 px) | 35.2 | ![](phone-replay-f392-pair1.jpg) |

## Lines only, over all shots

Pairs that fight along lines with no area: a seam (two faces in one plane that only abut, which shows as nothing) or a thin strip of real overlap seen from far off (which flickers). Judged one by one.

| pixels | shots | pair | worst shot | at (m from camera) | crop |
|---:|---:|---|---|---:|---|
| 4 | 2 | headlights ✕ world / deck structure (side) | phone-replay-f360 (2 px) | 15.4 |  |
| 4 | 1 | world / city / near towers (ribbon) ✕ world / city / near towers (ribbon) | phone-replay-f392 (4 px) | 236.7 | ![](phone-replay-f392-pair3.jpg) |
| 2 | 1 | world / seam end barrier ✕ world / road (side) | phone-replay-f360 (2 px) | 45.7 |  |
| 2 | 1 | bike / (unnamed BufferGeometry, MeshStandardMaterial) ✕ bike / (unnamed BufferGeometry, MeshStandardMaterial) | phone-replay-f392 (2 px) | 8.3 |  |

Left out, as both are drawn blended without writing depth (they add up and never hide each other in the game): world / edge wash right ✕ world / lamp pool (29 px); obstacles / (unnamed PlaneGeometry, MeshBasicMaterial "function(e){id(e,this)}|nearFade+") ✕ headlights (15 px); world / lamp pool ✕ world / lamp pool (15 px); headlights ✕ world / lamp pool (14 px).

## Shot by shot

### phone replay frame 360 (at 1309 m, score 4): 11 px of area, 189 px in all, 371 px of creases left out

![](phone-replay-f360.jpg)
- 8 px area, 30 px: world / city / mid lights ✕ world / city / mid lights (inside one mesh; triangles led by vertices 347-370×10, 346-370×5, 338-387×1), 232.3 m away, at (-88.45, 126.03, -243.3), seen at base/mm/subpx — ![](phone-replay-f360-pair1.jpg)
- 2 px area, 83 px: world / deck structure (side) ✕ world / lamp pool (blended), 18 m away, at (-4.73, 0.04, -9.3), seen at base/mm/subpx — ![](phone-replay-f360-pair2.jpg)
- 1 px area, 64 px: world / city / near solid ✕ world / city / near solid (inside one mesh; triangles led by vertices 4695-4743×14, 4695-4742×10), 90 m away, at (-34.84, 26.66, -85.8), seen at base/mm/subpx — ![](phone-replay-f360-pair3.jpg)
- 0 px area, 2 px: headlights ✕ world / deck structure (side) (blended), 15.4 m away, at (-4.71, 0.04, -6.6), seen at base/mm
- 0 px area, 2 px: world / seam end barrier ✕ world / road (side), 45.7 m away, at (-3.72, -0.01, -37.1), seen at subpx

### phone replay frame 375 (at 1317 m, score 4): 15 px of area, 120 px in all, 366 px of creases left out

![](phone-replay-f375.jpg)
- 13 px area, 90 px: world / deck structure (side) ✕ world / lamp pool (blended), 18.5 m away, at (-4.6, -0.06, -9.7), seen at base/mm/subpx — ![](phone-replay-f375-pair1.jpg)
- 2 px area, 21 px: world / city / mid lights ✕ world / city / mid lights (inside one mesh; triangles led by vertices 347-370×4, 346-370×3, 338-387×1, 347-371×1), 223.8 m away, at (-89.8, 126.83, -235.3), seen at base/mm/subpx — ![](phone-replay-f375-pair2.jpg)
- 0 px area, 2 px: headlights ✕ world / deck structure (side) (blended), 15.3 m away, at (-4.69, 0.06, -6.5), seen at base/mm — ![](phone-replay-f375-pair3.jpg)

### phone replay frame 392 (at 1326 m, score 4): 4 px of area, 183 px in all, 543 px of creases left out

![](phone-replay-f392.jpg)
- 3 px area, 48 px: world / deck structure ✕ world / deck structure (inside one mesh; triangles led by vertices 4899-7065×11, 3851-7041×7), 35.2 m away, at (-2.88, -1.52, -26.3), seen at base/mm/subpx — ![](phone-replay-f392-pair1.jpg)
- 1 px area, 88 px: world / city / near solid ✕ world / city / near solid (inside one mesh; triangles led by vertices 4695-4742×26, 4694-4742×13), 80.3 m away, at (-34.39, 26.4, -76.2), seen at base/mm/subpx — ![](phone-replay-f392-pair2.jpg)
- 0 px area, 4 px: world / city / near towers (ribbon) ✕ world / city / near towers (ribbon) (inside one mesh), 236.7 m away, at (-43.08, 101.51, -244.4), seen at mm — ![](phone-replay-f392-pair3.jpg)
- 0 px area, 2 px: bike / (unnamed BufferGeometry, MeshStandardMaterial) ✕ bike / (unnamed BufferGeometry, MeshStandardMaterial), 8.3 m away, at (-6.37, 1.31, 0.4), seen at mm/subpx

### phone replay frame 398 (at 1329 m, score 4): 4 px of area, 151 px in all, 657 px of creases left out

![](phone-replay-f398.jpg)
- 4 px area, 86 px: world / city / near solid ✕ world / city / near solid (inside one mesh; triangles led by vertices 4695-4742×37, 4694-4742×12), 77.2 m away, at (-37.14, 28.79, -73.5), seen at base/mm/subpx — ![](phone-replay-f398-pair1.jpg)
- 0 px area, 44 px: world / deck structure ✕ world / deck structure (inside one mesh; triangles led by vertices 5949-6801×10), 32.2 m away, at (1.86, -1.47, -23.2), seen at base/mm/subpx — ![](phone-replay-f398-pair2.jpg)
