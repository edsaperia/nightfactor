# Z-fight sweep

5 shots; depth rounded to 2 steps of a 24-bit buffer; pairs under 2 px left out; triangles inside meshes reversed too. Made by `npm run zfight` (scripts/zfight-sweep.cjs).

## Pairs, over all shots

| area (px) | pixels | shots | pair | blended | worst shot | at (m from camera) | crop |
|---:|---:|---:|---|---|---|---:|---|
| 112 | 378 | 5 | world / city / near solid ✕ world / city / near solid |  | phone-address-f220 (154 px) | 68.6 | ![](phone-address-f220-pair1.jpg) |
| 3 | 400 | 5 | world / city / mid solid ✕ world / city / mid solid |  | phone-address-f120 (247 px) | 311.9 | ![](phone-address-f120-pair2.jpg) |

## Lines only, over all shots

Pairs that fight along lines with no area: a seam (two faces in one plane that only abut, which shows as nothing) or a thin strip of real overlap seen from far off (which flickers). Judged one by one.

| pixels | shots | pair | worst shot | at (m from camera) | crop |
|---:|---:|---|---|---:|---|
| 21 | 2 | obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") | phone-address-f220 (16 px) | 78.5 | ![](phone-address-f220-pair3.jpg) |
| 18 | 1 | world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") ✕ world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") | phone-address-f120 (18 px) | 20.5 | ![](phone-address-f120-pair3.jpg) |
| 16 | 1 | world / deck structure (side) ✕ world / lamp pool | phone-address-f120 (16 px) | 20.9 |  |
| 16 | 2 | obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshBasicMaterial "e=>{e.uniforms.uBlinkA=this.blink.a,e.un") | phone-address-f250 (5 px) | 57.4 |  |
| 10 | 1 | world / edge wash left ✕ world / deck structure (side) | phone-address-f120 (10 px) | 43.2 |  |
| 6 | 2 | world / city / near towers (grid) ✕ world / city / near solid | phone-address-f60 (3 px) | 417.3 | ![](phone-address-f60-pair3.jpg) |
| 6 | 1 | world / city / near towers (ribbon) ✕ world / city / near solid | phone-address-f120 (6 px) | 462.7 |  |
| 3 | 1 | obstacles / (unnamed BoxGeometry, MeshBasicMaterial) ✕ obstacles / (unnamed BoxGeometry, MeshBasicMaterial) | phone-address-f180 (3 px) | 20 | ![](phone-address-f180-pair3.jpg) |
| 3 | 1 | world / city / mid solid ✕ world / city / mid lights | phone-address-f180 (3 px) | 331.3 |  |
| 2 | 1 | world / city / far solid ✕ world / city / far solid | phone-address-f60 (2 px) | 456.7 |  |
| 2 | 1 | bike / (unnamed BufferGeometry, MeshStandardMaterial) ✕ bike / (unnamed BufferGeometry, MeshStandardMaterial) | phone-address-f220 (2 px) | 9.3 |  |

Left out, as both are drawn blended without writing depth (they add up and never hide each other in the game): obstacles / (unnamed PlaneGeometry, MeshBasicMaterial "function(e){id(e,this)}|nearFade+") ✕ obstacles / (unnamed PlaneGeometry, MeshBasicMaterial "function(e){id(e,this)}|nearFade+") (2320 px); world / edge wash left ✕ world / lamp pool (3 px); world / edge wash right ✕ world / lamp pool (2 px).

## Shot by shot

### phone address frame 60 (at 11685 m, score 33): 1 px of area, 45 px in all, 631 px of creases left out

![](phone-address-f60.jpg)
- 1 px area, 22 px: world / city / near solid ✕ world / city / near solid (inside one mesh; triangles led by vertices 8790-8806×3, 14843-14867×2, 8791-8806×1, 14843-14890×1, 1255-1270×1), 185.7 m away, at (28.53, -0.94, -180.1), seen at base/mm/subpx — ![](phone-address-f60-pair1.jpg)
- 0 px area, 8 px: world / city / mid solid ✕ world / city / mid solid (inside one mesh; triangles led by vertices 8191-8239×1), 375.7 m away, at (-120.87, 151.14, -380.1), seen at base/mm/subpx — ![](phone-address-f60-pair2.jpg)
- 0 px area, 3 px: world / city / near towers (grid) ✕ world / city / near solid, 417.3 m away, at (-21.1, 7.16, -411.6), seen at base/subpx — ![](phone-address-f60-pair3.jpg)
- 0 px area, 2 px: world / city / far solid ✕ world / city / far solid (inside one mesh), 456.7 m away, at (106.06, 312.09, -489.1), seen at mm

### phone address frame 120 (at 11729 m, score 33): 18 px of area, 422 px in all, 1880 px of creases left out

![](phone-address-f120.jpg)
- 17 px area, 102 px: world / city / near solid ✕ world / city / near solid (inside one mesh; triangles led by vertices 14843-14891×6, 11562-11586×6, 1255-1270×6, 14842-14867×5, 1255-1271×5), 139 m away, at (-37.37, 0.34, -132.6), seen at base/mm/subpx — ![](phone-address-f120-pair1.jpg)
- 1 px area, 247 px: world / city / mid solid ✕ world / city / mid solid (inside one mesh; triangles led by vertices 6455-6479×104, 8191-8239×3, 8191-8238×2, 7390-7406×2, 7511-7526×2), 311.9 m away, at (-100.12, 103.59, -311.7), seen at base/mm/subpx — ![](phone-address-f120-pair2.jpg)
- 0 px area, 18 px: world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") ✕ world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") (inside one mesh; triangles led by vertices 665-689×2, 473-497×1, 305-329×1, 113-137×1, 833-857×1), 20.5 m away, at (2.26, 16.6, -16.2), seen at base/mm/subpx — ![](phone-address-f120-pair3.jpg)
- 0 px area, 16 px: world / deck structure (side) ✕ world / lamp pool (blended), 20.9 m away, at (-7.38, 0.08, -15.1), seen at base/mm/subpx
- 0 px area, 10 px: world / edge wash left ✕ world / deck structure (side) (blended), 43.2 m away, at (-7.4, 0.02, -37.5), seen at base/mm/subpx
- 0 px area, 6 px: world / city / near towers (ribbon) ✕ world / city / near solid, 462.7 m away, at (-24.35, 26.52, -459.7), seen at base/mm/subpx
- 0 px area, 3 px: world / city / near towers (grid) ✕ world / city / near solid, 375.3 m away, at (3.3, 30.78, -373.3), seen at base

### phone address frame 180 (at 11774 m, score 33): 15 px of area, 2452 px in all, 1240 px of creases left out

![](phone-address-f180.jpg)
- 14 px area, 61 px: world / city / near solid ✕ world / city / near solid (inside one mesh; triangles led by vertices 8790-8807×10, 8791-8807×8, 1254-1271×3, 8790-8806×2, 11558-11607×2), 97.7 m away, at (-26.94, 56.02, -95.9), seen at base/mm/subpx — ![](phone-address-f180-pair1.jpg)
- 1 px area, 118 px: world / city / mid solid ✕ world / city / mid solid (inside one mesh; triangles led by vertices 6411-6435×47, 8191-8239×4, 6411-6434×3, 7510-7526×3, 7215-7247×2), 281.6 m away, at (-104.34, 205.65, -298), seen at base/mm/subpx — ![](phone-address-f180-pair2.jpg)
- 0 px area, 3 px: obstacles / (unnamed BoxGeometry, MeshBasicMaterial) ✕ obstacles / (unnamed BoxGeometry, MeshBasicMaterial), 20 m away, at (2.77, 0.43, -11.4), seen at base/mm — ![](phone-address-f180-pair3.jpg)
- 0 px area, 3 px: world / city / mid solid ✕ world / city / mid lights, 331.3 m away, at (60.99, 196.19, -355.7), seen at base/subpx

### phone address frame 220 (at 11803 m, score 33): 69 px of area, 201 px in all, 1296 px of creases left out

![](phone-address-f220.jpg)
- 68 px area, 154 px: world / city / near solid ✕ world / city / near solid (inside one mesh; triangles led by vertices 8791-8807×19, 8790-8807×16, 8790-8806×8, 15039-15062×6, 15039-15063×5), 68.6 m away, at (-33.51, 2.48, -58.5), seen at base/mm/subpx — ![](phone-address-f220-pair1.jpg)
- 1 px area, 16 px: world / city / mid solid ✕ world / city / mid solid (inside one mesh; triangles led by vertices 7270-7287×2, 7271-7286×2, 7271-7287×1, 8191-8239×1, 7511-7526×1), 232.6 m away, at (-90.24, 136.06, -240.4), seen at base/mm/subpx — ![](phone-address-f220-pair2.jpg)
- 0 px area, 16 px: obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform"), 78.5 m away, at (-5.69, -0.3, -69.8), seen at base/mm/subpx — ![](phone-address-f220-pair3.jpg)
- 0 px area, 4 px: obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshBasicMaterial "e=>{e.uniforms.uBlinkA=this.blink.a,e.un"), 79.3 m away, at (8.03, -0.38, -71.4), seen at base/mm/subpx
- 0 px area, 3 px: obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshBasicMaterial "e=>{e.uniforms.uBlinkA=this.blink.a,e.un"), 170.1 m away, at (-3.26, -3.39, -162.1), seen at base/mm
- 0 px area, 2 px: bike / (unnamed BufferGeometry, MeshStandardMaterial) ✕ bike / (unnamed BufferGeometry, MeshStandardMaterial), 9.3 m away, at (-3.03, 1.69, -0.1), seen at mm/subpx
- 0 px area, 2 px: obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshBasicMaterial "e=>{e.uniforms.uBlinkA=this.blink.a,e.un"), 83.7 m away, at (2.43, -0.19, -75.5), seen at subpx

### phone address frame 250 (at 11826 m, score 33): 12 px of area, 99 px in all, 1136 px of creases left out

![](phone-address-f250.jpg)
- 12 px area, 39 px: world / city / near solid ✕ world / city / near solid (inside one mesh; triangles led by vertices 463-486×5, 1255-1271×4, 1254-1270×4, 1255-1270×2, 9654-9670×1), 122 m away, at (-42.52, 98.13, -126.5), seen at base/mm/subpx — ![](phone-address-f250-pair1.jpg)
- 0 px area, 11 px: world / city / mid solid ✕ world / city / mid solid (inside one mesh; triangles led by vertices 7391-7407×2, 7390-7406×1), 209.1 m away, at (-87.69, 137.54, -218.4), seen at base/mm — ![](phone-address-f250-pair2.jpg)
- 0 px area, 5 px: obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform"), 56.7 m away, at (-5.16, 0.07, -47.6), seen at base/mm — ![](phone-address-f250-pair3.jpg)
- 0 px area, 5 px: obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshBasicMaterial "e=>{e.uniforms.uBlinkA=this.blink.a,e.un"), 57.4 m away, at (8.42, 0.16, -49), seen at mm/subpx
- 0 px area, 2 px: obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshBasicMaterial "e=>{e.uniforms.uBlinkA=this.blink.a,e.un"), 148.3 m away, at (-1.13, -2.32, -140.2), seen at base/mm
