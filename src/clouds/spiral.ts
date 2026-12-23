/**
 * The Spiral's night on the clouds' page: the game's own vortex (src/render/hyperspaceVortex.ts, its shader and all), standing in the
 * sky, behind mountains, cloud and rock. Only the state the game's hyperspace keeps for it is held here.
 */
import * as THREE from 'three';
import { drawVortex, makeVortex, pinVortex, placeVortex, starStage, type VortexState } from '../render/hyperspaceVortex';
import { METRES_PER_T, T0 } from '../render/hyperspaceParts';
import { tuning } from '../sim/tuning';

export class Spiral {
  /** the number ridden: its streaks grow with it, from points at the starfield's start */
  score = tuning.starfieldAt;
  readonly state: VortexState;
  private readonly all: number;
  constructor() {
    const { mesh, material } = makeVortex(true);
    this.all = (mesh.geometry as THREE.InstancedBufferGeometry).instanceCount;
    this.state = {
      vortex: mesh, vortexMat: material, vortexGlow: 0.75, winkT: 0, starStage: 0, starDim: 1, endGlow: 1, endWiden: 1, horizon: 1, speed: 0, zeros: [], current: { from: 0 },
      tAt: (d) => T0 + d / METRES_PER_T, placeVortex(dist, score, dt) { placeVortex(this, dist, score, dt); },
      pinRoll: new THREE.Quaternion(), aimQ: new THREE.Quaternion(), zAxis: new THREE.Vector3(0, 0, 1), forward: new THREE.Vector3(0, 0, -1), white: new THREE.Color(1, 1, 1),
    };
  }
  /** Each frame, the camera placed: how much of it there is, how far the camera is rolled, and the way the road goes, in its own frame. */
  update(share: number, dist: number, speed: number, dt: number, camera: THREE.Camera, roll: number, width: number, height: number, aim: THREE.Vector3): void {
    const v = this.state;
    drawVortex(v, { vortexShare: share, starStage: starStage(this.score, tuning.starfieldAt), speed, score: this.score, dist, dt });
    pinVortex(v, camera, roll, width, height, aim);
    // (with none of it it draws nothing, but is not hidden: its program is made at load with the rest)
    (v.vortex.geometry as THREE.InstancedBufferGeometry).instanceCount = v.vortex.visible ? this.all : 0;
    v.vortex.visible = true;
  }
}
