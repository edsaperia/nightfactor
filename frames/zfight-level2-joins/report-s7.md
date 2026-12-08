# Z-fight sweep

5 shots; depth rounded to 2 steps of a 24-bit buffer; pairs under 2 px left out; triangles inside meshes reversed too. Made by `npm run zfight` (scripts/zfight-sweep.cjs).

## Pairs, over all shots

| area (px) | pixels | shots | pair | blended | worst shot | at (m from camera) | crop |
|---:|---:|---:|---|---|---|---:|---|
| 163 | 783 | 4 | world / city / near towers (ribbon) ✕ world / city / near towers (fins) |  | phone-address-f250 (530 px) | 367.9 | ![](phone-address-f250-pair1.jpg) |
| 15 | 112 | 3 | world / city / near solid ✕ world / city / near solid |  | phone-address-f60 (56 px) | 123.3 | ![](phone-address-f60-pair1.jpg) |

## Lines only, over all shots

Pairs that fight along lines with no area: a seam (two faces in one plane that only abut, which shows as nothing) or a thin strip of real overlap seen from far off (which flickers). Judged one by one.

| pixels | shots | pair | worst shot | at (m from camera) | crop |
|---:|---:|---|---|---:|---|
| 515 | 5 | world / city / mid solid ✕ world / city / mid solid | phone-address-f220 (199 px) | 283.6 | ![](phone-address-f220-pair1.jpg) |
| 133 | 3 | world / city / near towers (ribbon) ✕ world / city / near towers (ribbon) | phone-address-f250 (98 px) | 397 | ![](phone-address-f250-pair2.jpg) |
| 28 | 3 | world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") ✕ world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") | phone-address-f250 (21 px) | 17.9 | ![](phone-address-f250-pair3.jpg) |
| 22 | 3 | obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") | phone-address-f180 (9 px) | 173.3 | ![](phone-address-f180-pair3.jpg) |
| 12 | 1 | world / edge wash right ✕ world / deck structure (side) | phone-address-f120 (12 px) | 32.7 | ![](phone-address-f120-pair3.jpg) |
| 10 | 2 | world / city / far lights ✕ world / city / far lights | phone-address-f120 (6 px) | 389.6 |  |
| 6 | 1 | world / seam end barrier ✕ world / road (side) | phone-address-f180 (6 px) | 24.7 |  |
| 5 | 1 | obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshBasicMaterial "e=>{e.uniforms.uBlinkA=this.blink.a,e.un") | phone-address-f60 (5 px) | 85.1 | ![](phone-address-f60-pair3.jpg) |
| 5 | 2 | obstacles / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|remap") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial) | phone-address-f60 (3 px) | 128.7 |  |
| 5 | 2 | world / city / mid towers (sparse) ✕ world / city / mid solid | phone-address-f250 (3 px) | 401.2 |  |
| 4 | 1 | world / city / near towers (ribbon) ✕ world / city / near solid | phone-address-f220 (4 px) | 396.6 |  |
| 2 | 1 | bike / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|remap") ✕ bike / game body | phone-address-f250 (2 px) | 8.9 |  |

Left out, as both are drawn blended without writing depth (they add up and never hide each other in the game): obstacles / (unnamed BufferGeometry, SpriteMaterial "(i,a)=>{r.call(e,i,a),i.uniforms.uRemap=") ✕ obstacles / (unnamed BufferGeometry, SpriteMaterial "(i,a)=>{r.call(e,i,a),i.uniforms.uRemap=") (570 px); zeta range ✕ sky (89 px); obstacles / (unnamed BufferGeometry, SpriteMaterial "function(e){id(e,this)}|nearFade+") ✕ obstacles / (unnamed BufferGeometry, SpriteMaterial "function(e){id(e,this)}|nearFade+") (39 px); obstacles / (unnamed PlaneGeometry, MeshBasicMaterial "function(e){id(e,this)}|nearFade+") ✕ obstacles / (unnamed PlaneGeometry, MeshBasicMaterial "function(e){id(e,this)}|nearFade+") (14 px); obstacles / (unnamed BufferGeometry, SpriteMaterial "function(e){id(e,this)}|nearFade+") ✕ obstacles / (unnamed BufferGeometry, ShaderMaterial) (3 px).

## Shot by shot

### phone address frame 60 (at 5825 m, score 32): 4 px of area, 149 px in all, 1515 px of creases left out

![](phone-address-f60.jpg)
- 4 px area, 56 px: world / city / near solid ✕ world / city / near solid (inside one mesh; triangles led by vertices 15039-15063×9, 1254-1270×8, 15039-15062×6, 1255-1271×5, 1255-1270×4), 123.3 m away, at (-35.67, 99.58, -127.9), seen at base/mm/subpx — ![](phone-address-f60-pair1.jpg)
- 0 px area, 82 px: world / city / mid solid ✕ world / city / mid solid (inside one mesh; triangles led by vertices 6455-6479×16, 5731-5754×5, 7271-7287×1, 6367-6390×1, 7391-7406×1), 407.5 m away, at (2.11, 70.32, -409.1), seen at base/mm/subpx — ![](phone-address-f60-pair2.jpg)
- 0 px area, 5 px: obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshBasicMaterial "e=>{e.uniforms.uBlinkA=this.blink.a,e.un"), 85.1 m away, at (-5.84, 0.15, -77.6), seen at base/mm/subpx — ![](phone-address-f60-pair3.jpg)
- 0 px area, 3 px: obstacles / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|remap") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial) (blended), 128.7 m away, at (3.32, 0.13, -121.1), seen at base/subpx
- 0 px area, 2 px: world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") ✕ world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") (inside one mesh), 278.7 m away, at (3.43, 28.77, -275), seen at subpx

### phone address frame 120 (at 5869 m, score 32): 11 px of area, 251 px in all, 1459 px of creases left out

![](phone-address-f120.jpg)
- 11 px area, 53 px: world / city / near solid ✕ world / city / near solid (inside one mesh; triangles led by vertices 1015-1030×8, 1014-1031×6, 1015-1031×4, 1014-1030×2, 4695-4742×1), 86.6 m away, at (-39.62, 27.96, -83.7), seen at base/mm/subpx — ![](phone-address-f120-pair1.jpg)
- 0 px area, 152 px: world / city / mid solid ✕ world / city / mid solid (inside one mesh; triangles led by vertices 6455-6479×19, 6411-6435×16, 6367-6391×13, 6367-6390×11, 5731-5754×4), 363.6 m away, at (-15.5, 182.37, -380.2), seen at base/mm/subpx — ![](phone-address-f120-pair2.jpg)
- 0 px area, 12 px: world / edge wash right ✕ world / deck structure (side) (blended), 32.7 m away, at (-1.54, 0.02, -24.3), seen at base/mm/subpx — ![](phone-address-f120-pair3.jpg)
- 0 px area, 7 px: obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform"), 217.4 m away, at (29.28, -1, -209), seen at base/mm/subpx
- 0 px area, 7 px: world / city / near towers (ribbon) ✕ world / city / near towers (fins), 464.5 m away, at (75.16, 88.49, -466.6), seen at base/mm/subpx
- 0 px area, 6 px: world / city / far lights ✕ world / city / far lights (inside one mesh; triangles led by vertices 74-122×5), 389.6 m away, at (-72.64, 299.72, -423), seen at base/mm/subpx
- 0 px area, 2 px: obstacles / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|remap") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial) (blended), 158.9 m away, at (6.48, 0.24, -151.2), seen at base/subpx

### phone address frame 180 (at 5913 m, score 32): 0 px of area, 189 px in all, 1176 px of creases left out

![](phone-address-f180.jpg)
- 0 px area, 86 px: world / city / near towers (ribbon) ✕ world / city / near towers (fins), 419.2 m away, at (37.44, 88.71, -424.6), seen at base/mm/subpx — ![](phone-address-f180-pair1.jpg)
- 0 px area, 67 px: world / city / mid solid ✕ world / city / mid solid (inside one mesh; triangles led by vertices 6411-6435×24, 7030-7046×1, 7031-7046×1, 7150-7167×1, 7150-7166×1), 326.2 m away, at (-33.68, 203.06, -348.8), seen at base/mm/subpx — ![](phone-address-f180-pair2.jpg)
- 0 px area, 9 px: obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform"), 173.3 m away, at (18.07, 0.92, -165.2), seen at base/mm/subpx — ![](phone-address-f180-pair3.jpg)
- 0 px area, 9 px: world / city / near towers (ribbon) ✕ world / city / near towers (ribbon) (inside one mesh; triangles led by vertices 123-139×7), 448.1 m away, at (29.65, 93.34, -454.7), seen at base/mm/subpx
- 0 px area, 6 px: world / seam end barrier ✕ world / road (side), 24.7 m away, at (-1.25, 0.03, -15.8), seen at base/mm
- 0 px area, 4 px: world / city / far lights ✕ world / city / far lights (inside one mesh; triangles led by vertices 75-123×4), 338.3 m away, at (-102.29, 309.18, -378.1), seen at base/mm
- 0 px area, 2 px: world / city / mid towers (sparse) ✕ world / city / mid solid, 457.9 m away, at (9.47, 218.58, -482.2), seen at base/mm

### phone address frame 220 (at 5943 m, score 32): 0 px of area, 416 px in all, 1346 px of creases left out

![](phone-address-f220.jpg)
- 0 px area, 199 px: world / city / mid solid ✕ world / city / mid solid (inside one mesh; triangles led by vertices 6367-6391×33, 6367-6390×19, 7150-7167×2, 6366-6390×1), 283.6 m away, at (-69.45, 193.7, -307.1), seen at base/mm/subpx — ![](phone-address-f220-pair1.jpg)
- 0 px area, 160 px: world / city / near towers (ribbon) ✕ world / city / near towers (fins), 389.4 m away, at (18.19, 98.27, -397.6), seen at base/mm/subpx — ![](phone-address-f220-pair2.jpg)
- 0 px area, 26 px: world / city / near towers (ribbon) ✕ world / city / near towers (ribbon) (inside one mesh; triangles led by vertices 123-139×6, 123-138×4), 418.1 m away, at (10.31, 93.15, -426.1), seen at base/mm/subpx — ![](phone-address-f220-pair3.jpg)
- 0 px area, 6 px: obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform") ✕ obstacles / (unnamed BufferGeometry, MeshStandardMaterial "r=>{r.uniforms.uRust={value:e},r.uniform"), 144 m away, at (14.39, 1.28, -135.9), seen at base/mm
- 0 px area, 5 px: world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") ✕ world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") (inside one mesh; triangles led by vertices 665-689×1, 425-449×1, 401-425×1), 40 m away, at (-2.61, 21.48, -34.2), seen at base/mm/subpx
- 0 px area, 4 px: world / city / near towers (ribbon) ✕ world / city / near solid, 396.6 m away, at (22.1, 61.59, -399.5), seen at base/mm
- 0 px area, 3 px: world / city / near solid ✕ world / city / near solid (inside one mesh; triangles led by vertices 11558-11606×3), 165.2 m away, at (45.88, 66.17, -165.5), seen at base/mm

### phone address frame 250 (at 5966 m, score 32): 163 px of area, 1370 px in all, 898 px of creases left out

![](phone-address-f250.jpg)
- 163 px area, 530 px: world / city / near towers (ribbon) ✕ world / city / near towers (fins), 367.9 m away, at (-1.79, 100.57, -377.3), seen at base/mm/subpx — ![](phone-address-f250-pair1.jpg)
- 0 px area, 98 px: world / city / near towers (ribbon) ✕ world / city / near towers (ribbon) (inside one mesh; triangles led by vertices 123-139×36, 123-138×18), 397 m away, at (-6.72, 104.12, -407.3), seen at base/mm/subpx — ![](phone-address-f250-pair2.jpg)
- 0 px area, 21 px: world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") ✕ world / footbridge / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|farMist|void") (inside one mesh; triangles led by vertices 497-521×1, 449-473×1, 305-329×1, 617-641×1, 425-449×1), 17.9 m away, at (2.11, 18.58, -11.4), seen at base/mm/subpx — ![](phone-address-f250-pair3.jpg)
- 0 px area, 15 px: world / city / mid solid ✕ world / city / mid solid (inside one mesh; triangles led by vertices 7151-7166×2, 7510-7526×2, 7511-7526×2, 7511-7527×1), 265.3 m away, at (-67.16, 173.23, -284.5), seen at base/mm/subpx
- 0 px area, 3 px: world / city / mid towers (sparse) ✕ world / city / mid solid, 401.2 m away, at (-26.77, 221.06, -428.9), seen at base/subpx
- 0 px area, 2 px: bike / (unnamed BufferGeometry, MeshBasicMaterial "function(e){id(e,this)}|remap") ✕ bike / game body (blended), 8.9 m away, at (-2.67, 1.28, 0.4), seen at base/mm
