# Z-fight sweep

5 shots; depth rounded to 2 steps of a 24-bit buffer; pairs under 2 px left out; triangles inside meshes reversed too. Made by `npm run zfight` (scripts/zfight-sweep.cjs).

## Pairs, over all shots

| area (px) | pixels | shots | pair | blended | worst shot | at (m from camera) | crop |
|---:|---:|---:|---|---|---|---:|---|
| 37 | 251 | 5 | world / city / near solid ✕ world / city / near solid |  | phone-address-f120 (111 px) | 119.3 | ![](phone-address-f120-pair1.jpg) |
| 1 | 16 | 2 | world / city / mid solid ✕ world / city / mid solid |  | phone-address-f120 (14 px) | 342.1 | ![](phone-address-f120-pair2.jpg) |

## Lines only, over all shots

Pairs that fight along lines with no area: a seam (two faces in one plane that only abut, which shows as nothing) or a thin strip of real overlap seen from far off (which flickers). Judged one by one.

| pixels | shots | pair | worst shot | at (m from camera) | crop |
|---:|---:|---|---|---:|---|
| 77 | 5 | obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") | phone-address-f120 (23 px) | 91.6 | ![](phone-address-f120-pair3.jpg) |
| 15 | 4 | obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshBasicMaterial "e=>{e.uniforms.uBlinkA=this.blink.a,e.un") | phone-address-f120 (5 px) | 175.1 |  |
| 8 | 2 | world / street lamp / (unnamed BufferGeometry, SpriteMaterial "function(e){id(e,this)}|nearFade+x3|farM") ✕ world / street lamp / (unnamed BufferGeometry, MeshStandardMaterial "function(e){id(e,this)}|nearFadex3|farMi") | phone-address-f60 (6 px) | 91 | ![](phone-address-f60-pair3.jpg) |
| 8 | 3 | world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") ✕ world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") | phone-address-f60 (3 px) | 184.5 |  |
| 8 | 3 | bike / game body ✕ bike / game body | phone-address-f120 (4 px) | 5 |  |
| 7 | 3 | obstacles / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|remap") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial) | phone-address-f220 (3 px) | 12.9 |  |
| 5 | 2 | bike / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|remap") ✕ bike / game body | phone-address-f60 (3 px) | 4.9 |  |
| 3 | 1 | world / city / near towers (ribbon) ✕ world / city / near towers (fins) | phone-address-f250 (3 px) | 487.7 | ![](phone-address-f250-pair3.jpg) |
| 2 | 1 | world / city / near towers (sparse) ✕ world / city / near solid | phone-address-f60 (2 px) | 374.6 |  |
| 2 | 1 | world / city / mid towers (grid) ✕ world / city / mid solid | phone-address-f180 (2 px) | 475.3 |  |

Left out, as both are drawn blended without writing depth (they add up and never hide each other in the game): obstacles / (unnamed PlaneGeometry, MeshBasicMaterial "function(e){id(e,this)}|nearFade+") ✕ obstacles / (unnamed PlaneGeometry, MeshBasicMaterial "function(e){id(e,this)}|nearFade+") (399 px); obstacles / (unnamed PlaneGeometry, MeshBasicMaterial "function(e){id(e,this)}|nearFade+") ✕ world / lamp pool (19 px); world / edge wash left ✕ world / lamp pool (7 px).

## Shot by shot

### phone address frame 60 (at 7505 m, score 31): 1 px of area, 81 px in all, 734 px of creases left out

![](phone-address-f60.jpg)
- 1 px area, 27 px: world / city / near solid ✕ world / city / near solid (inside one mesh; triangles led by vertices 8791-8806×3, 11587-11611×2, 1254-1270×2, 8790-8806×1, 11563-11611×1), 182.1 m away, at (-39.91, -0.99, -176.5), seen at base/mm/subpx — ![](phone-address-f60-pair1.jpg)
- 0 px area, 8 px: obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform"), 135.6 m away, at (1.92, -1.2, -130.5), seen at base/mm/subpx — ![](phone-address-f60-pair2.jpg)
- 0 px area, 6 px: world / street lamp / (unnamed BufferGeometry, SpriteMaterial "function(e){id(e,this)}|nearFade+x3|farM") ✕ world / street lamp / (unnamed BufferGeometry, MeshStandardMaterial "function(e){id(e,this)}|nearFadex3|farMi") (blended), 91 m away, at (12.83, 6.5, -86.4), seen at base/mm/subpx — ![](phone-address-f60-pair3.jpg)
- 0 px area, 3 px: bike / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|remap") ✕ bike / game body (blended), 4.9 m away, at (-3.25, 1.28, 0.4), seen at mm/subpx
- 0 px area, 3 px: obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshBasicMaterial "e=>{e.uniforms.uBlinkA=this.blink.a,e.un"), 102.1 m away, at (6.73, -0.85, -97), seen at mm/subpx
- 0 px area, 3 px: world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") ✕ world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") (inside one mesh; triangles led by vertices 89-305×3), 184.5 m away, at (-7.36, 12.83, -180.2), seen at base
- 0 px area, 2 px: obstacles / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|remap") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial) (blended), 111.6 m away, at (-7.22, -0.16, -106.4), seen at subpx
- 0 px area, 2 px: world / city / near towers (sparse) ✕ world / city / near solid, 374.6 m away, at (-46.46, 9.31, -369.8), seen at mm/subpx

### phone address frame 120 (at 7548 m, score 31): 29 px of area, 172 px in all, 1206 px of creases left out

![](phone-address-f120.jpg)
- 28 px area, 111 px: world / city / near solid ✕ world / city / near solid (inside one mesh; triangles led by vertices 8790-8806×15, 8791-8807×7, 14843-14867×4, 1254-1270×4, 8791-8806×3), 119.3 m away, at (-23.01, 0.94, -113.7), seen at base/mm/subpx — ![](phone-address-f120-pair1.jpg)
- 1 px area, 14 px: world / city / mid solid ✕ world / city / mid solid (inside one mesh; triangles led by vertices 4531-4546×2, 4650-4667×2, 4531-4547×1, 4530-4546×1), 342.1 m away, at (-87.46, 186.25, -350), seen at base/mm/subpx — ![](phone-address-f120-pair2.jpg)
- 0 px area, 23 px: obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform"), 91.6 m away, at (3.75, 0.33, -86.2), seen at base/mm/subpx — ![](phone-address-f120-pair3.jpg)
- 0 px area, 5 px: obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshBasicMaterial "e=>{e.uniforms.uBlinkA=this.blink.a,e.un"), 175.1 m away, at (0.77, -3.23, -169.6), seen at mm/subpx
- 0 px area, 4 px: bike / game body ✕ bike / game body, 5 m away, at (-2.95, 1.03, 0.7), seen at mm/subpx
- 0 px area, 3 px: obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshBasicMaterial "e=>{e.uniforms.uBlinkA=this.blink.a,e.un"), 93.9 m away, at (12.16, -0.23, -88.5), seen at base/mm/subpx
- 0 px area, 2 px: world / street lamp / (unnamed BufferGeometry, SpriteMaterial "function(e){id(e,this)}|nearFade+x3|farM") ✕ world / street lamp / (unnamed BufferGeometry, MeshStandardMaterial "function(e){id(e,this)}|nearFadex3|farMi") (blended), 111.1 m away, at (13.06, 5.46, -106.3), seen at base
- 0 px area, 2 px: world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") ✕ world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") (inside one mesh), 517.3 m away, at (-24.32, 52.61, -516.7), seen at subpx

### phone address frame 180 (at 7592 m, score 31): 1 px of area, 96 px in all, 904 px of creases left out

![](phone-address-f180.jpg)
- 1 px area, 42 px: world / city / near solid ✕ world / city / near solid (inside one mesh; triangles led by vertices 463-486×9, 11562-11610×5, 1255-1271×5, 5518-5542×3, 9655-9670×2), 310.8 m away, at (-73.75, 190.4, -328.8), seen at base/mm/subpx — ![](phone-address-f180-pair1.jpg)
- 0 px area, 7 px: obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform"), 136.7 m away, at (-0.05, -0.66, -128.8), seen at subpx — ![](phone-address-f180-pair2.jpg)
- 0 px area, 5 px: obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform"), 50.4 m away, at (4.05, 1.06, -42), seen at subpx — ![](phone-address-f180-pair3.jpg)
- 0 px area, 2 px: bike / game body ✕ bike / game body, 8.3 m away, at (-2.9, 1.03, 0.7), seen at base/subpx
- 0 px area, 2 px: obstacles / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|remap") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial) (blended), 13.6 m away, at (-5.78, 1.25, -4.6), seen at base/mm
- 0 px area, 2 px: obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshBasicMaterial "e=>{e.uniforms.uBlinkA=this.blink.a,e.un"), 133.4 m away, at (2.56, -1.01, -125.4), seen at subpx
- 0 px area, 2 px: world / city / mid towers (grid) ✕ world / city / mid solid, 475.3 m away, at (-42.93, 132.71, -487.7), seen at base/subpx

### phone address frame 220 (at 7622 m, score 31): 4 px of area, 398 px in all, 854 px of creases left out

![](phone-address-f220.jpg)
- 4 px area, 22 px: world / city / near solid ✕ world / city / near solid (inside one mesh; triangles led by vertices 1254-1271×5, 1255-1271×4, 463-486×3, 1254-1270×2), 125.4 m away, at (-38.84, 98.97, -130.5), seen at base/mm/subpx — ![](phone-address-f220-pair1.jpg)
- 0 px area, 17 px: obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform"), 21.3 m away, at (3.48, 1.17, -12.4), seen at base/mm/subpx — ![](phone-address-f220-pair2.jpg)
- 0 px area, 11 px: obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform"), 107.7 m away, at (-0.03, 0.49, -99.5), seen at base/mm — ![](phone-address-f220-pair3.jpg)
- 0 px area, 3 px: obstacles / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|remap") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial) (blended), 12.9 m away, at (-5.78, 1.34, -3.6), seen at base/mm
- 0 px area, 2 px: world / city / mid solid ✕ world / city / mid solid (inside one mesh; triangles led by vertices 5730-5754×1, 5731-5754×1), 415.6 m away, at (-32.59, 90.26, -422.8), seen at base/mm
- 0 px area, 2 px: bike / game body ✕ bike / game body, 8.6 m away, at (-3.01, 1.05, 0.7), seen at mm/subpx

### phone address frame 250 (at 7645 m, score 31): 3 px of area, 98 px in all, 727 px of creases left out

![](phone-address-f250.jpg)
- 3 px area, 49 px: world / city / near solid ✕ world / city / near solid (inside one mesh; triangles led by vertices 1254-1270×5, 11563-11611×3, 1254-1271×3, 11562-11610×1), 103.6 m away, at (-39.71, 100.08, -108.5), seen at base/mm/subpx — ![](phone-address-f250-pair1.jpg)
- 0 px area, 6 px: obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform"), 85.8 m away, at (-1.41, 0.99, -77.3), seen at base/mm — ![](phone-address-f250-pair2.jpg)
- 0 px area, 3 px: world / city / near towers (ribbon) ✕ world / city / near towers (fins), 487.7 m away, at (46.24, 68.71, -496.4), seen at base/mm/subpx — ![](phone-address-f250-pair3.jpg)
- 0 px area, 3 px: world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") ✕ world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") (inside one mesh; triangles led by vertices 89-113×1), 46.3 m away, at (1.03, 17.38, -39.9), seen at base/mm/subpx
- 0 px area, 2 px: bike / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|remap") ✕ bike / game body (blended), 9 m away, at (-2.83, 1.28, 0.4), seen at base/subpx
- 0 px area, 2 px: obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshBasicMaterial "e=>{e.uniforms.uBlinkA=this.blink.a,e.un"), 92.4 m away, at (10.38, -0.09, -84.4), seen at base/mm
