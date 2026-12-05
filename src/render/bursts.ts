/**
 * Short flashes for smashed barrels and lost bikes. Each one stays where it
 * happened on the road, so it falls away behind as you ride on.
 */
import * as THREE from 'three';

interface Burst {
  sprite: THREE.Sprite;
  core: THREE.Sprite;
  d: number;
  age: number;
  life: number;
  size: number;
}

export class Bursts {
  readonly group = new THREE.Group();
  private live: Burst[] = [];
  private spare: Burst[] = [];

  constructor(private glowTex: THREE.Texture) {}

  private make(): Burst {
    const mat = () =>
      new THREE.SpriteMaterial({
        map: this.glowTex,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
        fog: false,
      });
    const sprite = new THREE.Sprite(mat());
    const core = new THREE.Sprite(mat());
    this.group.add(sprite, core);
    return { sprite, core, d: 0, age: 0, life: 0.35, size: 6 };
  }

  /** @param d distance along the road where it happened */
  spawn(x: number, y: number, d: number, color: THREE.Color, size = 6, life = 0.35): void {
    const b = this.spare.pop() ?? this.make();
    b.d = d;
    b.age = 0;
    b.life = life;
    b.size = size;
    b.sprite.position.set(x, y, 0);
    b.core.position.set(x, y, 0);
    b.sprite.material.color.copy(color).multiplyScalar(1.4);
    b.core.material.color.setRGB(1.6, 1.6, 1.6);
    b.sprite.visible = b.core.visible = true;
    this.live.push(b);
  }

  update(dist: number, dt: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const b = this.live[i];
      b.age += dt;
      const k = b.age / b.life;
      if (k >= 1) {
        b.sprite.visible = b.core.visible = false;
        this.spare.push(b);
        this.live.splice(i, 1);
        continue;
      }
      const z = -(b.d - dist);
      const ease = 1 - (1 - k) * (1 - k);
      b.sprite.position.z = b.core.position.z = z;
      b.sprite.scale.setScalar(b.size * (0.3 + ease));
      b.core.scale.setScalar(b.size * 0.45 * (0.5 + ease * 0.6));
      b.sprite.material.opacity = 1 - k;
      b.core.material.opacity = Math.max(0, 1 - k * 2.2);
    }
  }
}
