# Z-fight sweep

2 shots; depth rounded to 2 steps of a 24-bit buffer; pairs under 2 px left out; triangles inside meshes reversed too. Made by `npm run zfight` (scripts/zfight-sweep.cjs).

## Pairs, over all shots

| area (px) | pixels | shots | pair | blended | worst shot | at (m from camera) | crop |
|---:|---:|---:|---|---|---|---:|---|
| 2 | 188 | 2 | world / city / mid solid ✕ world / city / mid solid |  | phone-wedge-s7-f30 (115 px) | 345.3 | ![](phone-wedge-s7-f30-pair2.jpg) |

## Lines only, over all shots

Pairs that fight along lines with no area: a seam (two faces in one plane that only abut, which shows as nothing) or a thin strip of real overlap seen from far off (which flickers). Judged one by one.

| pixels | shots | pair | worst shot | at (m from camera) | crop |
|---:|---:|---|---|---:|---|
| 211 | 2 | world / city / near solid ✕ world / city / near solid | phone-wedge-s7-f30 (156 px) | 404 | ![](phone-wedge-s7-f30-pair1.jpg) |
| 23 | 2 | world / road (yours) ✕ glow under a bike | phone-wedge-s7-f30 (16 px) | 10.2 | ![](phone-wedge-s7-f30-pair3.jpg) |
| 21 | 2 | world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") ✕ world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") | phone-wedge-s21-f30 (19 px) | 19.8 | ![](phone-wedge-s21-f30-pair3.jpg) |
| 21 | 1 | world / road (yours) ✕ world / lamp pool | phone-wedge-s21-f30 (18 px) | 14.7 |  |
| 9 | 1 | world / city / near towers (grid) ✕ world / city / near solid | phone-wedge-s7-f30 (9 px) | 378.9 |  |
| 7 | 1 | world / city / mid towers (sparse) ✕ world / city / mid solid | phone-wedge-s21-f30 (7 px) | 359.1 |  |
| 2 | 1 | obstacles / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|remap") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial) | phone-wedge-s21-f30 (2 px) | 95 |  |

## Shot by shot

### phone wedge-s7 frame 30 (at 748 m, score 2): 0 px of area, 301 px in all, 1074 px of creases left out

![](phone-wedge-s7-f30.jpg)
- 0 px area, 156 px: world / city / near solid ✕ world / city / near solid (inside one mesh; triangles led by vertices 711-735×48, 9486-9510×16, 9487-9511×9, 711-734×8, 9486-9511×5), 404 m away, at (-13.9, 158.23, -406.7), seen at base/mm/subpx — ![](phone-wedge-s7-f30-pair1.jpg)
- 0 px area, 115 px: world / city / mid solid ✕ world / city / mid solid (inside one mesh; triangles led by vertices 6455-6479×14), 345.3 m away, at (-65.53, 215.98, -350.5), seen at base/mm — ![](phone-wedge-s7-f30-pair2.jpg)
- 0 px area, 16 px: world / road (yours) ✕ glow under a bike (blended), 10.2 m away, at (-0.96, 0.05, -1.5), seen at base/mm/subpx — ![](phone-wedge-s7-f30-pair3.jpg)
- 0 px area, 9 px: world / city / near towers (grid) ✕ world / city / near solid, 378.9 m away, at (-14.65, 106.25, -378), seen at subpx
- 0 px area, 2 px: world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") ✕ world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") (inside one mesh; triangles led by vertices 89-305×1, 65-257×1), 145.2 m away, at (-5.31, 32.87, -139), seen at base

### phone wedge-s21 frame 30 (at 874 m, score 2): 2 px of area, 184 px in all, 2310 px of creases left out

![](phone-wedge-s21-f30.jpg)
- 2 px area, 73 px: world / city / mid solid ✕ world / city / mid solid (inside one mesh; triangles led by vertices 7150-7167×4, 7151-7166×4, 6671-6686×3, 7151-7167×3, 6614-6646×2), 224.5 m away, at (-62.56, 103.48, -226.6), seen at base/mm/subpx — ![](phone-wedge-s21-f30-pair1.jpg)
- 0 px area, 55 px: world / city / near solid ✕ world / city / near solid (inside one mesh; triangles led by vertices 8791-8807×2, 8791-8806×2, 1083-1107×2, 1254-1271×2, 8735-8766×1), 287.7 m away, at (10.29, 130.53, -288.5), seen at base/mm/subpx — ![](phone-wedge-s21-f30-pair2.jpg)
- 0 px area, 19 px: world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") ✕ world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") (inside one mesh; triangles led by vertices 473-497×1, 641-665×1, 497-521×1, 65-89×1, 113-137×1), 19.8 m away, at (1.11, 19.81, -12.4), seen at base/mm/subpx — ![](phone-wedge-s21-f30-pair3.jpg)
- 0 px area, 18 px: world / road (yours) ✕ world / lamp pool (blended), 14.7 m away, at (-3.66, 0.23, -6.1), seen at base/mm/subpx
- 0 px area, 7 px: world / road (yours) ✕ glow under a bike (blended), 10.3 m away, at (-1.04, 0.04, -1.5), seen at base/mm/subpx
- 0 px area, 7 px: world / city / mid towers (sparse) ✕ world / city / mid solid, 359.1 m away, at (-1.41, 255.26, -369.3), seen at base/mm/subpx
- 0 px area, 3 px: world / road (yours) ✕ world / lamp pool (blended), 14.9 m away, at (1.54, 0.23, -6.1), seen at base/mm/subpx
- 0 px area, 2 px: obstacles / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|remap") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial) (blended), 95 m away, at (8.91, 0.47, -86.2), seen at base/mm/subpx
