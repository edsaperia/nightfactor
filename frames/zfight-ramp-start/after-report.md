# Z-fight sweep

2 shots; depth rounded to 2 steps of a 24-bit buffer; pairs under 2 px left out; triangles inside meshes reversed too. Made by `npm run zfight` (scripts/zfight-sweep.cjs).

## Pairs, over all shots

| area (px) | pixels | shots | pair | blended | worst shot | at (m from camera) | crop |
|---:|---:|---:|---|---|---|---:|---|
| 2 | 120 | 2 | world / city / mid solid ✕ world / city / mid solid |  | phone-wedge-s21-f30 (73 px) | 224.5 | ![](phone-wedge-s21-f30-pair1.jpg) |

## Lines only, over all shots

Pairs that fight along lines with no area: a seam (two faces in one plane that only abut, which shows as nothing) or a thin strip of real overlap seen from far off (which flickers). Judged one by one.

| pixels | shots | pair | worst shot | at (m from camera) | crop |
|---:|---:|---|---|---:|---|
| 320 | 2 | world / city / near solid ✕ world / city / near solid | phone-wedge-s7-f30 (265 px) | 407.9 | ![](phone-wedge-s7-f30-pair1.jpg) |
| 44 | 1 | world / city / near towers (fins) ✕ world / city / near solid | phone-wedge-s7-f30 (44 px) | 381.9 | ![](phone-wedge-s7-f30-pair3.jpg) |
| 31 | 2 | world / road (yours) ✕ glow under a bike | phone-wedge-s7-f30 (24 px) | 7.3 |  |
| 27 | 2 | world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") ✕ world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") | phone-wedge-s21-f30 (19 px) | 19.8 | ![](phone-wedge-s21-f30-pair3.jpg) |
| 18 | 1 | world / road (yours) ✕ world / lamp pool | phone-wedge-s21-f30 (18 px) | 14.7 |  |
| 9 | 2 | world / city / mid towers (sparse) ✕ world / city / mid solid | phone-wedge-s21-f30 (7 px) | 359.1 |  |
| 8 | 1 | world / street lamp / (unnamed BufferGeometry, SpriteMaterial "function(e){id(e,this)}|nearFade+x3|farM") ✕ world / street lamp / (unnamed BufferGeometry, MeshStandardMaterial "function(e){id(e,this)}|nearFadex3|farMi") | phone-wedge-s7-f30 (8 px) | 82.5 |  |
| 2 | 1 | obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshBasicMaterial "e=>{e.uniforms.uBlinkA=this.blink.a,e.un") | phone-wedge-s7-f30 (2 px) | 164.5 |  |
| 2 | 1 | obstacles / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|remap") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial) | phone-wedge-s21-f30 (2 px) | 95 |  |

Left out, as both are drawn blended without writing depth (they add up and never hide each other in the game): obstacles / (unnamed BufferGeometry, SpriteMaterial "function(e){id(e,this)}|nearFade+") ✕ obstacles / (unnamed BufferGeometry, SpriteMaterial "(i,a)=>{r.call(e,i,a),i.uniforms.uRemap=") (49 px); headlights ✕ world / lamp pool (2 px).

## Shot by shot

### phone wedge-s7 frame 30 (at 748 m, score 2): 0 px of area, 449 px in all, 1119 px of creases left out

![](phone-wedge-s7-f30.jpg)
- 0 px area, 265 px: world / city / near solid ✕ world / city / near solid (inside one mesh; triangles led by vertices 799-823×21, 755-779×6, 9487-9511×5, 711-734×5, 799-822×5), 407.9 m away, at (6.79, 104.48, -404.5), seen at base/mm/subpx — ![](phone-wedge-s7-f30-pair1.jpg)
- 0 px area, 47 px: world / city / mid solid ✕ world / city / mid solid (inside one mesh; triangles led by vertices 6367-6391×28, 6367-6390×3), 352.3 m away, at (-64.92, 211.76, -350.2), seen at base/subpx — ![](phone-wedge-s7-f30-pair2.jpg)
- 0 px area, 44 px: world / city / near towers (fins) ✕ world / city / near solid, 381.9 m away, at (-11.62, 112.28, -378.4), seen at base/mm/subpx — ![](phone-wedge-s7-f30-pair3.jpg)
- 0 px area, 24 px: world / road (yours) ✕ glow under a bike (blended), 7.3 m away, at (-0.77, 0.04, -1.4), seen at base/mm/subpx
- 0 px area, 8 px: world / street lamp / (unnamed BufferGeometry, SpriteMaterial "function(e){id(e,this)}|nearFade+x3|farM") ✕ world / street lamp / (unnamed BufferGeometry, MeshStandardMaterial "function(e){id(e,this)}|nearFadex3|farMi") (blended), 82.5 m away, at (-0.75, 13.57, -76.9), seen at subpx
- 0 px area, 8 px: world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") ✕ world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") (inside one mesh; triangles led by vertices 65-257×3, 89-281×1), 144.1 m away, at (-2.54, 32.14, -138.9), seen at base/subpx
- 0 px area, 2 px: obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshBasicMaterial "e=>{e.uniforms.uBlinkA=this.blink.a,e.un"), 164.5 m away, at (10.93, 16.82, -159.2), seen at subpx
- 0 px area, 2 px: world / city / mid towers (sparse) ✕ world / city / mid solid, 497.5 m away, at (-12.42, 278.97, -497.6), seen at base/mm/subpx

### phone wedge-s21 frame 30 (at 874 m, score 2): 2 px of area, 184 px in all, 2310 px of creases left out

![](phone-wedge-s21-f30.jpg)
- 2 px area, 73 px: world / city / mid solid ✕ world / city / mid solid (inside one mesh; triangles led by vertices 7150-7167×4, 7151-7166×4, 6671-6686×3, 7151-7167×3, 6614-6646×2), 224.5 m away, at (-62.56, 103.48, -226.6), seen at base/mm/subpx — ![](phone-wedge-s21-f30-pair1.jpg)
- 0 px area, 55 px: world / city / near solid ✕ world / city / near solid (inside one mesh; triangles led by vertices 8791-8807×2, 8791-8806×2, 1083-1107×2, 1254-1271×2, 8735-8766×1), 287.7 m away, at (10.29, 130.53, -288.5), seen at base/mm/subpx — ![](phone-wedge-s21-f30-pair2.jpg)
- 0 px area, 19 px: world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") ✕ world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") (inside one mesh; triangles led by vertices 473-497×1, 641-665×1, 497-521×1, 65-89×1, 113-137×1), 19.8 m away, at (1.11, 19.81, -12.4), seen at base/mm/subpx — ![](phone-wedge-s21-f30-pair3.jpg)
- 0 px area, 18 px: world / road (yours) ✕ world / lamp pool (blended), 14.7 m away, at (-3.66, 0.23, -6.1), seen at base/mm/subpx
- 0 px area, 7 px: world / road (yours) ✕ glow under a bike (blended), 10.3 m away, at (-1.04, 0.04, -1.5), seen at base/mm/subpx
- 0 px area, 7 px: world / city / mid towers (sparse) ✕ world / city / mid solid, 359.1 m away, at (-1.41, 255.26, -369.3), seen at base/mm/subpx
- 0 px area, 2 px: obstacles / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|remap") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial) (blended), 95 m away, at (8.91, 0.47, -86.2), seen at base/mm/subpx
