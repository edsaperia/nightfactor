# Z-fight sweep

6 shots; depth rounded to 2 steps of a 24-bit buffer; pairs under 2 px left out; triangles inside meshes reversed too. Made by `npm run zfight` (scripts/zfight-sweep.cjs).

## Pairs, over all shots

| area (px) | pixels | shots | pair | blended | worst shot | at (m from camera) | crop |
|---:|---:|---:|---|---|---|---:|---|
| 602 | 1183 | 1 | world / deck structure (side) ✕ world / lamp pool | yes | phone-replay-f375 (1183 px) | 4.5 | ![](phone-replay-f375-pair1.jpg) |
| 6 | 430 | 5 | world / city / near solid ✕ world / city / near solid |  | phone-replay-f398 (127 px) | 79.6 | ![](phone-replay-f398-pair1.jpg) |

## Lines only, over all shots

Pairs that fight along lines with no area: a seam (two faces in one plane that only abut, which shows as nothing) or a thin strip of real overlap seen from far off (which flickers). Judged one by one.

| pixels | shots | pair | worst shot | at (m from camera) | crop |
|---:|---:|---|---|---:|---|
| 190 | 5 | world / deck structure ✕ world / deck structure | phone-replay-f404 (73 px) | 28.9 | ![](phone-replay-f404-pair2.jpg) |
| 28 | 1 | world / city / mid lights ✕ world / city / mid lights | phone-replay-f375 (28 px) | 223.7 | ![](phone-replay-f375-pair2.jpg) |
| 8 | 1 | obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed PlaneGeometry, MeshBasicMaterial "function(e){id(e,this)}|nearFade+") | phone-replay-f404 (8 px) | 10.8 | ![](phone-replay-f404-pair3.jpg) |
| 5 | 2 | world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") ✕ world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") | phone-replay-f392 (3 px) | 81.6 | ![](phone-replay-f392-pair3.jpg) |
| 5 | 1 | world / edge wash right ✕ world / deck structure | phone-replay-f398 (5 px) | 22.8 | ![](phone-replay-f398-pair3.jpg) |
| 4 | 1 | world / city / near towers (ribbon) ✕ world / city / near towers (ribbon) | phone-replay-f410 (4 px) | 226.9 | ![](phone-replay-f410-pair3.jpg) |

Left out, as both are drawn blended without writing depth (they add up and never hide each other in the game): world / lamp pool ✕ world / lamp pool (27864 px); obstacles / (unnamed PlaneGeometry, MeshBasicMaterial "function(e){id(e,this)}|nearFade+") ✕ headlights (24 px); headlights ✕ world / lamp pool (15 px); world / edge wash right ✕ world / lamp pool (13 px); headlights ✕ world / edge wash right (6 px).

## Shot by shot

### phone replay frame 375 (at 1317 m, score 4): 602 px of area, 1221 px in all, 452 px of creases left out

![](phone-replay-f375.jpg)
- 602 px area, 1183 px: world / deck structure (side) ✕ world / lamp pool (blended), 4.5 m away, at (-4.7, 0.05, 4.4), seen at base/mm/subpx — ![](phone-replay-f375-pair1.jpg)
- 0 px area, 28 px: world / city / mid lights ✕ world / city / mid lights (inside one mesh; triangles led by vertices 347-370×12, 347-371×5, 346-370×2), 223.7 m away, at (-90.09, 127, -235.4), seen at base/subpx — ![](phone-replay-f375-pair2.jpg)

### phone replay frame 385 (at 1322 m, score 4): 0 px of area, 94 px in all, 504 px of creases left out

![](phone-replay-f385.jpg)
- 0 px area, 55 px: world / city / near solid ✕ world / city / near solid (inside one mesh; triangles led by vertices 4695-4742×18, 4694-4742×5, 4695-4743×4, 4702-4750×1), 82.1 m away, at (-38.84, 30.15, -78.6), seen at base/mm/subpx — ![](phone-replay-f385-pair1.jpg)
- 0 px area, 27 px: world / deck structure ✕ world / deck structure (inside one mesh; triangles led by vertices 5945-7065×11), 39 m away, at (7.08, -1.49, -30), seen at base/mm/subpx — ![](phone-replay-f385-pair2.jpg)

### phone replay frame 392 (at 1326 m, score 4): 0 px of area, 9828 px in all, 561 px of creases left out

![](phone-replay-f392.jpg)
- 0 px area, 93 px: world / city / near solid ✕ world / city / near solid (inside one mesh; triangles led by vertices 4695-4742×24, 4694-4742×8, 799-822×2, 4695-4743×2, 9399-9719×1), 80 m away, at (-12.47, 17.19, -74.2), seen at base/mm/subpx — ![](phone-replay-f392-pair1.jpg)
- 0 px area, 22 px: world / deck structure ✕ world / deck structure (inside one mesh; triangles led by vertices 3851-7041×8, 4899-7065×6, 5947-7065×6), 35.2 m away, at (-3.09, -1.44, -26.3), seen at base/mm — ![](phone-replay-f392-pair2.jpg)
- 0 px area, 3 px: world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") ✕ world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") (inside one mesh; triangles led by vertices 89-113×1, 929-953×1), 81.6 m away, at (1.91, 18.77, -75.7), seen at base/mm — ![](phone-replay-f392-pair3.jpg)

### phone replay frame 398 (at 1329 m, score 4): 6 px of area, 16971 px in all, 620 px of creases left out

![](phone-replay-f398.jpg)
- 6 px area, 127 px: world / city / near solid ✕ world / city / near solid (inside one mesh; triangles led by vertices 4695-4742×32, 799-823×22, 4694-4742×11, 9399-9423×4, 799-1179×1), 79.6 m away, at (-37.73, 29.3, -76.1), seen at base/mm/subpx — ![](phone-replay-f398-pair1.jpg)
- 0 px area, 48 px: world / deck structure ✕ world / deck structure (inside one mesh; triangles led by vertices 5949-6801×19), 32.2 m away, at (-2.58, -1.54, -23.3), seen at base/mm/subpx — ![](phone-replay-f398-pair2.jpg)
- 0 px area, 5 px: world / edge wash right ✕ world / deck structure (blended), 22.8 m away, at (-3.96, 0.04, -14), seen at mm/subpx — ![](phone-replay-f398-pair3.jpg)

### phone replay frame 404 (at 1332 m, score 4): 0 px of area, 1565 px in all, 623 px of creases left out

![](phone-replay-f404.jpg)
- 0 px area, 76 px: world / city / near solid ✕ world / city / near solid (inside one mesh; triangles led by vertices 799-823×11, 799-822×6, 4695-4742×3, 9399-9423×2, 4694-4742×2), 391.6 m away, at (-156.71, 121.39, -406.1), seen at base/mm/subpx — ![](phone-replay-f404-pair1.jpg)
- 0 px area, 73 px: world / deck structure ✕ world / deck structure (inside one mesh; triangles led by vertices 4903-6801×14), 28.9 m away, at (-2.87, -1.47, -19.9), seen at base/mm/subpx — ![](phone-replay-f404-pair2.jpg)
- 0 px area, 8 px: obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed PlaneGeometry, MeshBasicMaterial "function(e){id(e,this)}|nearFade+") (blended), 10.8 m away, at (-9.07, 0.06, -2), seen at mm/subpx — ![](phone-replay-f404-pair3.jpg)

### phone replay frame 410 (at 1335 m, score 4): 0 px of area, 109 px in all, 572 px of creases left out

![](phone-replay-f410.jpg)
- 0 px area, 79 px: world / city / near solid ✕ world / city / near solid (inside one mesh; triangles led by vertices 799-823×14, 4695-4742×7, 4694-4742×6, 823-1178×1), 405.1 m away, at (-164.04, 127.21, -420.8), seen at base/mm/subpx — ![](phone-replay-f410-pair1.jpg)
- 0 px area, 20 px: world / deck structure ✕ world / deck structure (inside one mesh; triangles led by vertices 4905-6801×5), 25.8 m away, at (2.62, -1.47, -16.7), seen at base/subpx — ![](phone-replay-f410-pair2.jpg)
- 0 px area, 4 px: world / city / near towers (ribbon) ✕ world / city / near towers (ribbon) (inside one mesh), 226.9 m away, at (-44.46, 102.02, -235), seen at mm — ![](phone-replay-f410-pair3.jpg)
- 0 px area, 2 px: world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") ✕ world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") (inside one mesh; triangles led by vertices 209-233×1), 71.4 m away, at (-2.42, 16.76, -65.3), seen at base/mm
