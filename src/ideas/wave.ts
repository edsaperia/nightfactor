/**
 * The wave (`?idea=wave`, a prototype encounter for Ed, 2026-12-20; docs/IDEAS.md, 2).
 *
 * A wall of white static rises on the road behind the formation and gives chase. The wave carries a number of its
 * own, a little below yours when it rises and climbing two a second (as fast as you can swipe), and it gains on you by
 * how far its number is ahead of yours (0.35 m/s for each), or falls back by how far you are ahead of it. So the only
 * way to outrun it is to climb, swipe after swipe, while the road goes on as ever. The banner shows its number
 * (*RIDE ABOVE 52*). It is the same chase at any size of number: the speeds themselves, which follow the log of the
 * number, would hardly part above a few hundred. If it catches you it takes your lead bike's
 * prime out of your number (never below 2), as a hit does, and falls back a little to come again. It ends when it has
 * run its course: *OUTRAN THE WAVE*, or *THE WAVE CAUGHT YOU TWICE*.
 *
 * Nothing changes without `?idea=wave`: it is created only then (main.ts), it changes the rules' state between steps
 * (never inside sim.ts) and draws no random number from the run's generators. Replays do not carry it.
 */

import * as THREE from 'three';
import { factorise } from '../sim/primes';
import { nearHyperspace, inHyperspace, type SimEvent, type SimState } from '../sim/sim';
import type { Tuning } from '../sim/tuning';

/** how long a wave chases (s) */
export const LENGTH_S = 24;
/** how far behind the bikes it rises (m) */
const START_GAP = 50;
/** how far it falls back after catching you (m) */
const AFTER_CATCH = 40;
/** its number when it rises, against yours then, and how fast it climbs (a second) */
const START_DN = -6;
export const RATE = 2;
/** metres a second it gains for each number it is ahead of you */
export const CLOSE = 0.35;
/** the least number it comes at */
const FROM_N = 4;
/** seconds of riding after one ends before the next */
const EVERY_S = 60;

/** The number left when the wave catches you: the lead bike's prime taken out once (at least 2). */
export function caughtNumber(n: number): number {
  const f = factorise(n);
  if (!f.length) return 2;
  return Math.max(2, n / f[0].p);
}

export interface WaveRun {
  /** seconds since it rose */
  t: number;
  /** your number when it rose */
  n0: number;
  /** metres between it and the bikes */
  gap: number;
  caught: number;
  over: boolean;
  /** seconds since it ended (it sinks away) */
  since: number;
}

export class Wave {
  run: WaveRun | null = null;
  private nextAt: number | null = null;
  /** `?wave=near`: the first one straight away */
  constructor(private near = false) {}

  /** its number now */
  number(r: WaveRun): number {
    return Math.max(2, Math.round(r.n0 + START_DN + RATE * r.t));
  }

  /** After each step of the rules (main.ts), `dt` the step's length. */
  step(s: SimState, _t: Tuning, events: SimEvent[], dt: number): void {
    if (this.nextAt === null) this.nextAt = s.dist + (this.near ? 60 : 300);
    const r = this.run;
    if (r?.over) {
      r.since += dt;
      if (r.since > 3) {
        this.run = null;
        this.nextAt = s.dist + EVERY_S * Math.max(28, s.speed);
      }
      return;
    }
    if (!r) {
      if (s.dist < this.nextAt || !s.alive || s.leap > 0 || s.proved) return;
      if (s.score < FROM_N || inHyperspace(s, s.dist) || nearHyperspace(s, s.dist, s.dist + 1500)) {
        this.nextAt = s.dist + 100;
        return;
      }
      this.run = { t: 0, n0: s.score, gap: START_GAP, caught: 0, over: false, since: 0 };
      return;
    }
    if (!s.alive) {
      r.gap = Math.max(r.gap, AFTER_CATCH); // (a wipeout: it waits for the new 2)
      return;
    }
    r.t += dt;
    r.gap -= CLOSE * (this.number(r) - s.score) * dt;
    if (r.gap <= 0) {
      r.caught++;
      r.gap = AFTER_CATCH;
      const from = s.score;
      const to = caughtNumber(from);
      events.push({ type: 'blocked', reason: 'floor' } as SimEvent); // (the knock)
      if (to !== from) {
        s.score = to;
        s.factors = factorise(to);
        s.queued = null;
        const reach = s.facing * (s.factors.length - 1);
        s.lead = Math.max(s.roadLeft - Math.min(0, reach), Math.min(s.roadRight - Math.max(0, reach), s.lead));
        events.push({ type: 'transform', from, to });
      }
    }
    if (r.t >= LENGTH_S || nearHyperspace(s, s.dist, s.dist + 600)) r.over = true;
  }
}

// --- Drawing ------------------------------------------------------------------------------------------------------

/** The wall of static in the scene behind the bikes, the static rising from the foot of the screen, and the banner. */
export class WaveView {
  private wall: THREE.Mesh;
  private tex: THREE.CanvasTexture;
  private noise: HTMLCanvasElement;
  private screen: HTMLCanvasElement;
  private sg: CanvasRenderingContext2D;
  private banner: HTMLDivElement;
  private flashAt = -1;
  private caught = 0;
  private tick = 0;

  constructor(scene: THREE.Scene) {
    this.noise = document.createElement('canvas');
    this.noise.width = 128;
    this.noise.height = 64;
    this.tex = new THREE.CanvasTexture(this.noise);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.wall = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, fog: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }),
    );
    this.wall.visible = false;
    scene.add(this.wall);
    this.screen = document.createElement('canvas');
    Object.assign(this.screen.style, {
      position: 'fixed', left: '0', right: '0', bottom: '0', width: '100%', height: '55%', pointerEvents: 'none', zIndex: '5',
      display: 'none', mixBlendMode: 'screen',
    } satisfies Partial<CSSStyleDeclaration>);
    this.screen.width = 160;
    this.screen.height = 120;
    this.sg = this.screen.getContext('2d')!;
    this.banner = document.createElement('div');
    Object.assign(this.banner.style, {
      position: 'fixed', left: '0', right: '0', top: 'calc(env(safe-area-inset-top, 0px) + 172px)', textAlign: 'center',
      font: '700 15px system-ui, sans-serif', letterSpacing: '0.1em', color: '#fff', pointerEvents: 'none', zIndex: '6',
      textShadow: '0 0 8px #ff4fd8, 0 0 2px #000', display: 'none', whiteSpace: 'pre-line', lineHeight: '1.5',
    } satisfies Partial<CSSStyleDeclaration>);
    document.body.append(this.screen, this.banner);
  }

  hide(): void {
    this.screen.style.display = 'none';
    this.banner.style.display = 'none';
  }

  /** Each frame before the picture: `laneToX` and `roadWidth` from the view, `now` in ms. */
  update(w: Wave, s: SimState, laneToX: (lane: number) => number, laneWidth: number, now: number): void {
    const r = w.run;
    if (!r) {
      this.wall.visible = false;
      return this.hide();
    }
    // How near: 0 far off (or sinking away at its end), 1 at the bikes' backs.
    const fade = r.over ? Math.max(0, 1 - r.since / 2) : Math.min(1, r.t / 1.5);
    const near = Math.max(0, Math.min(1, 1 - r.gap / START_GAP)) * fade;
    if (r.caught > this.caught) this.flashAt = now;
    this.caught = r.caught;
    const flash = this.flashAt < 0 ? 0 : Math.max(0, 1 - (now - this.flashAt) / 500);
    // the static, made afresh every other frame
    if ((this.tick++ & 1) === 0) {
      const g = this.noise.getContext('2d')!;
      const img = g.createImageData(128, 64);
      for (let i = 0; i < 128 * 64; i++) {
        const y = Math.floor(i / 128) / 64; // 0 top, 1 foot
        const v = Math.random() ** 2 * 255;
        const a = (0.25 + 0.75 * y) * (Math.random() < 0.08 ? 1 : 0.7);
        img.data[i * 4] = v;
        img.data[i * 4 + 1] = v * 0.75;
        img.data[i * 4 + 2] = Math.min(255, v * 1.1 + 40);
        img.data[i * 4 + 3] = a * 255;
      }
      g.putImageData(img, 0, 0);
      this.tex.needsUpdate = true;
      // the screen's own static, rising from the foot as it nears
      const sg = this.sg;
      sg.clearRect(0, 0, 160, 120);
      const top = 120 * (1 - (0.15 + 0.85 * near));
      for (let y = Math.floor(top); y < 120; y += 2) {
        const k = (y - top) / Math.max(1, 120 - top);
        for (let x = 0; x < 160; x += 2) {
          if (Math.random() > 0.15 + 0.6 * k) continue;
          const v = 140 + Math.random() * 115;
          sg.fillStyle = `rgba(${v}, ${v * 0.7}, 255, ${(0.08 + 0.5 * k) * (0.3 + 0.7 * near) + 0.4 * flash})`;
          sg.fillRect(x, y, 2, 2);
        }
      }
    }
    // the wall in the scene, behind the bikes, as wide as the road and more
    const x0 = laneToX(s.roadLeft) - laneWidth * 3;
    const x1 = laneToX(s.roadRight) + laneWidth * 3;
    const H = 26;
    this.wall.visible = fade > 0;
    this.wall.scale.set(x1 - x0, H, 1);
    this.wall.position.set((x0 + x1) / 2, H / 2 - 1, Math.max(0.5, r.gap));
    (this.wall.material as THREE.MeshBasicMaterial).opacity = Math.min(1, fade * (0.5 + 0.5 * near + flash));
    this.screen.style.display = 'block';
    this.banner.style.display = 'block';
    const need = w.number(r);
    if (r.over) this.banner.textContent = r.caught ? `THE WAVE CAUGHT YOU ${r.caught === 1 ? 'ONCE' : r.caught === 2 ? 'TWICE' : `${r.caught} TIMES`}` : 'OUTRAN THE WAVE';
    else {
      const left = Math.max(0, LENGTH_S - r.t);
      const ahead = s.score >= need;
      this.banner.textContent = `THE WAVE · ${Math.max(0, r.gap).toFixed(0)} m BEHIND · ${left.toFixed(0)} s\n${ahead ? `${s.score} OUTRUNS ITS ${need}` : `RIDE ABOVE ${need}`}`;
      this.banner.style.textShadow = ahead ? '0 0 8px #3dffb0, 0 0 2px #000' : '0 0 8px #ff4fd8, 0 0 2px #000';
    }
  }
}
