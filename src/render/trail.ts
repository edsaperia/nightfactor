/**
 * The tail-light streak: a soft-edged ribbon of light that follows the path a
 * bike has taken, curving through lane changes and fading out behind it.
 */
import * as THREE from 'three';

const SEGMENTS = 40;
const trailFade = (i: number) => Math.pow(1 - i / SEGMENTS, 1.9) * 0.85;

let softEdge: THREE.Texture | null = null;
/** Bright in the middle, fading to nothing at both edges. */
function softEdgeTexture(): THREE.Texture {
  if (softEdge) return softEdge;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 4;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 64, 0);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.5, 'rgba(255,255,255,1)');
  grad.addColorStop(0.65, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 4);
  softEdge = new THREE.CanvasTexture(c);
  softEdge.colorSpace = THREE.SRGBColorSpace;
  return softEdge;
}

const tmpColor = new THREE.Color();

export class Trail {
  readonly mesh: THREE.Mesh;
  private positions: Float32Array;
  private history: { dist: number; x: number }[] = [];
  private geo = new THREE.BufferGeometry();

  constructor(color: number) {
    const verts = (SEGMENTS + 1) * 2;
    this.positions = new Float32Array(verts * 3);
    const colors = new Float32Array(verts * 3);
    const uvs = new Float32Array(verts * 2);
    const index: number[] = [];
    for (let i = 0; i <= SEGMENTS; i++) {
      uvs.set([0, 0.5, 1, 0.5], i * 4);
      if (i < SEGMENTS) {
        const a = i * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    this.geo.setIndex(index);
    this.mesh = new THREE.Mesh(
      this.geo,
      new THREE.MeshBasicMaterial({
        map: softEdgeTexture(),
        vertexColors: true,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.setColor(color);
  }

  setColor(color: number): void {
    const c = tmpColor.setHex(color);
    const colors = this.geo.getAttribute('color') as THREE.BufferAttribute;
    for (let i = 0; i <= SEGMENTS; i++) {
      const fade = trailFade(i);
      for (let s = 0; s < 2; s++) colors.setXYZ(i * 2 + s, c.r * fade, c.g * fade, c.b * fade);
    }
    colors.needsUpdate = true;
  }

  reset(): void {
    this.history.length = 0;
  }

  /**
   * @param dist   distance travelled
   * @param x,y,z  where the tail light is now
   * @param width  width of the streak at the bike
   * @param length how long the streak is, in metres
   */
  update(dist: number, x: number, y: number, z: number, width: number, length: number): void {
    // A frame that has not moved on (a hit-stop's stillness, a frame between two of the rules' steps) takes the place of
    // the last sample rather than adding a second at the same distance, which the front would take instead of this one:
    // the streak stayed where the light had been a frame before while the bike slid across (Ed, 2026-12-20).
    const last = this.history[this.history.length - 1];
    if (last && dist <= last.dist) last.x = x;
    else this.history.push({ dist, x });
    while (this.history.length > 2 && this.history[1].dist < dist - length - 2) this.history.shift();

    const half = width / 2;
    let h = this.history.length - 1;
    for (let i = 0; i <= SEGMENTS; i++) {
      const back = (i / SEGMENTS) * length;
      const target = dist - back;
      while (h > 0 && this.history[h - 1].dist >= target) h--;
      // Interpolate between the two samples either side of the target distance.
      const a = this.history[Math.max(0, h - 1)];
      const b = this.history[h];
      const span = b.dist - a.dist;
      const k = span > 1e-6 ? THREE.MathUtils.clamp((target - a.dist) / span, 0, 1) : 1;
      const px = a.x + (b.x - a.x) * k;
      const taper = 1 - (i / SEGMENTS) * 0.5;
      const o = i * 6;
      this.positions[o] = px - half * taper;
      this.positions[o + 1] = y;
      this.positions[o + 2] = z + back;
      this.positions[o + 3] = px + half * taper;
      this.positions[o + 4] = y;
      this.positions[o + 5] = z + back;
    }
    this.geo.getAttribute('position').needsUpdate = true;
  }
}
