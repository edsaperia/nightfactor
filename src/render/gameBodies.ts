/**
 * The new bodies in the game itself (Ed, 2026-12-08, question 487: "bring the new bodies into the game itself,
 * as rigid pieces"). Drawing only.
 *
 * The riders nearest the camera (up to three) get the pause screen's sculpted body, coarser (a 36 mm grid,
 * about 4,800 triangles) and cut at the joints into one rigid piece per joint, in the rider's own materials,
 * so no new shaders are compiled (src/render/riderBody.ts, `sculptGameBody`). Their gloves are their own,
 * with plain boots on the end of the legs. The rest ride as they were.
 *
 * A body is sculpted once per prime and era (a prime's bike in an era is always the same), in steps of a couple of
 * milliseconds within what the frame's build budget has left, and kept for the primes most recently wanted.
 * It goes onto a bike only where the rider cannot be seen: while the bike is still flying together as it
 * changes machine (the rider comes together last), or while the bike waits in the pool off the road. So a
 * rider never changes in view; one already riding gets its body at its next change of machine.
 */
import type { Bike } from './bike';
import { aside } from './colors';
import { applyGameBody, remergeGameBody, sculptGameBody, type GameBody } from './riderBody';
import { Clock } from './sdfBody';

/** how many riders, nearest the camera, get a body */
export const BODY_RIDERS = 3;
/** the body's grid (metres) */
const BODY_CELL = 0.036;
/** how many primes' bodies are kept */
const KEEP = 8;

export interface BodyCandidate {
  bike: Bike;
  /** which bike it is: its prime and era (a prime's bike in an era is always the same) */
  key: string;
  /** distance from the camera (metres) */
  dist: number;
}

/** The rider's part of a bike (the rig): hidden while it has still to fly in. */
function riderHidden(bike: Bike): boolean {
  if (!bike.group.parent) return true;
  let rig: { visible: boolean } | null = null;
  bike.group.traverse((o) => {
    if (!rig && o.userData.body) rig = o;
  });
  return !!rig && !(rig as { visible: boolean }).visible;
}

export class GameBodies {
  /** off with ?bodies=0 */
  enabled = true;
  private cache = new Map<string, GameBody>();
  private job: { key: string; run: Generator<void, GameBody | null> } | null = null;
  /** primes whose bike has no rider to sculpt */
  private none = new Set<string>();
  /** bikes with a body whose merged meshes are still to be merged again */
  private remerge: Bike[] = [];
  /** time spent this frame (ms), and in all, for the checks */
  spent = 0;
  readonly stats = { built: 0, applied: 0, buildMs: 0, worstStep: 0, steps: 0, tris: 0, bytes: 0, worstApply: 0, worstRemerge: 0 };

  /**
   * Once a frame, before the riders are posed: work towards bodies for the nearest riders, within `room` ms.
   * `spare` gives the bikes of a prime waiting in the pool (they can take a body unseen).
   */
  update(riders: BodyCandidate[], spare: (key: string) => readonly Bike[], room: number): void {
    this.spent = 0;
    if (!this.enabled) return;
    const t0 = performance.now();
    const nearest = [...riders].sort((a, b) => a.dist - b.dist).slice(0, BODY_RIDERS);
    aside(() => {
      // Sculpting the next one wanted.
      if (!this.job) {
        const want = nearest.find((c) => !this.cache.has(c.key) && !this.none.has(c.key) && !c.bike.group.userData.gameBody);
        if (want) this.job = { key: want.key, run: sculptGameBody(want.bike, { cell: BODY_CELL, clock: new Clock(2) }) };
      }
      let guard = 0;
      while (this.job && room - (performance.now() - t0) > 1 && guard++ < 400) {
        const s0 = performance.now();
        const r = this.job.run.next();
        const ms = performance.now() - s0;
        this.stats.buildMs += ms;
        this.stats.steps++;
        this.stats.worstStep = Math.max(this.stats.worstStep, ms);
        if (r.done) {
          if (r.value) {
            this.cache.set(this.job.key, r.value);
            this.stats.built++;
            this.stats.tris = r.value.tris;
            this.stats.bytes = r.value.bytes;
            if (this.cache.size > KEEP) {
              const old = this.cache.keys().next().value!;
              for (const p of this.cache.get(old)!.pieces) p.geometry.dispose();
              this.cache.delete(old);
            }
          } else this.none.add(this.job.key);
          this.job = null;
        }
      }
      // Bodies ready: onto the nearest riders that cannot be seen just now, and onto their primes' spare bikes.
      for (const c of nearest) {
        const body = this.cache.get(c.key);
        if (!body) continue;
        this.cache.delete(c.key);
        this.cache.set(c.key, body);
        const targets = [c.bike, ...spare(c.key)];
        for (const bike of targets) {
          // (a bike not drawn yet, new on the road this frame, has never been seen either)
          if (bike.group.userData.gameBody || !(riderHidden(bike) || !this.seen.has(bike))) continue;
          const a0 = performance.now();
          if (applyGameBody(bike, body)) {
            this.stats.applied++;
            this.remerge.push(bike);
          }
          this.stats.worstApply = Math.max(this.stats.worstApply, performance.now() - a0);
        }
      }
      // Merging again what a body left as parts (the same picture, fewer draws): one a frame.
      while (this.remerge.length && performance.now() - t0 < room) {
        const m0 = performance.now();
        if (!remergeGameBody(this.remerge[0])) this.remerge.shift();
        this.stats.worstRemerge = Math.max(this.stats.worstRemerge, performance.now() - m0);
        break;
      }
    });
    for (const c of riders) this.seen.add(c.bike);
    this.spent = performance.now() - t0;
  }
  /** the bikes drawn so far */
  private seen = new WeakSet<Bike>();
}
