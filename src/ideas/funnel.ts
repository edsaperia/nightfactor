/**
 * The funnel (`?idea=funnel`, a prototype encounter for Ed, 2026-12-20; docs/IDEAS.md, 3).
 *
 * Barriers close in from both kerbs, row after row, until the road is a single lane for a few rows, then it opens
 * again. Each barrier is a smash wall's piece of a prime bigger than any bike you could ride (lit in the hazard colour),
 * so a bike in a closed lane is hit as by anything too big: its prime is divided out of your number, one power at a
 * time (a prime's power is armour). The way through whole is to be one bike before the neck: a prime, or a prime's
 * power (32 rides it as one 2-bike with five armour). The banner names the nearest such numbers to the one you are on.
 *
 * Nothing changes without `?idea=funnel`: it is created only then (main.ts), it changes the rules' state between steps
 * (never inside sim.ts) and draws no random number from the run's generators. Replays do not carry it.
 */

import * as THREE from 'three';
import { factorise, isPrime } from '../sim/primes';
import { crossingReach, inHyperspace, nearHyperspace, placeObstacle, roadAt, type SimEvent, type SimState, type Wall } from '../sim/sim';
import type { Tuning } from '../sim/tuning';
import { nextPrime } from '../sim/primes';

/** seconds of riding from where it is planned to its first row */
const LEAD_S = 6.5;
/** seconds of riding between rows */
const GAP_S = 1.0;
/** rows held at one lane */
const NECK = 3;
/** seconds of riding after one ends before the next is planned */
const EVERY_S = 60;

/** Whether n rides as one bike: a prime or a prime's power. */
export function oneBike(n: number): boolean {
  return n >= 2 && factorise(n).length === 1;
}

/** The nearest numbers to n, below and above, that ride as one bike (n itself if it does). */
export function nearestOneBike(n: number): { below: number | null; above: number } {
  let below: number | null = null;
  for (let m = n; m >= 2 && n - m < 400; m--) if (oneBike(m)) { below = m; break; }
  let above = n;
  while (!oneBike(above)) above++;
  return { below, above };
}

/** The open lanes' count at each row, for a road of `lanes`: narrowing by one a row to one, held there. */
export function widths(lanes: number): number[] {
  const out: number[] = [];
  for (let w = lanes - 1; w >= 1; w--) out.push(w);
  for (let i = 1; i < NECK; i++) out.push(1);
  return out;
}

export interface Row {
  d: number;
  /** the open lanes, inclusive */
  open: [number, number];
  walls: number[];
}

export interface FunnelRun {
  from: number;
  to: number;
  rows: Row[];
  prime: number;
  /** bikes the funnel has taken (hits on its barriers) */
  hits: number;
  /** where its clear stretch ends */
  end: number;
  /** the road's lanes under it, inclusive */
  road: [number, number];
  /** the number when its first row was met */
  entered?: number;
  over: boolean;
}

export class Funnel {
  run: FunnelRun | null = null;
  private nextAt: number | null = null;
  /** `?funnel=near`: the first one planned straight away */
  constructor(private near = false) {}

  /** After each step of the rules (main.ts). */
  step(s: SimState, t: Tuning, events: SimEvent[]): void {
    if (this.nextAt === null) this.nextAt = s.dist + (this.near ? 0 : 250);
    const r = this.run;
    if (r && s.dist > r.to + 100) {
      this.run = null;
      this.nextAt = s.dist + EVERY_S * Math.max(28, s.speed);
    }
    if (!this.run && s.dist >= this.nextAt && s.alive && s.leap <= 0) this.plan(s, t);
    const run = this.run;
    if (!run) return;
    // Moving traffic placed before it, slower than you, would be caught inside: it turns off out of sight first.
    // (and anything else that finds its way into its stretch, a car changing lanes or a rider, while still far off)
    if (!run.over) s.obstacles = s.obstacles.filter((o) => o.wall !== undefined || !(o.d > s.dist + 120 && o.d > run.from - 40 && o.d < run.end));
    const ids = new Set(run.rows.flatMap((x) => x.walls));
    for (const e of events) if (e.type === 'hit' && e.obstacle.wall !== undefined && ids.has(e.obstacle.wall)) run.hits++;
    if (run.entered === undefined && s.dist >= run.rows[0].d - 5) run.entered = s.score;
    if (!run.over && s.dist > run.rows[run.rows.length - 1].d + 5) run.over = true;
  }

  private plan(s: SimState, t: Tuning): void {
    const speed = Math.max(s.speed, 28);
    const lead = Math.max(240, LEAD_S * speed);
    const gap = Math.max(45, GAP_S * speed);
    const from = s.dist + lead;
    const road = roadAt(s, from);
    const lanes = road.right - road.left + 1;
    const ws = widths(lanes);
    const to = from + gap * (ws.length - 1);
    // Only where the road runs on as it is: no fork, river, market or hyperspace near it, and the same width throughout.
    const busy =
      lanes < 3 ||
      (s.fork && s.fork.joinD > s.dist - 50) ||
      s.road.some((x) => x.d > from - 50 && x.d < to + 150) ||
      s.crossings.some((c) => {
        const [a, b] = crossingReach(c);
        return b > s.dist - 50 && a < to + 150;
      }) ||
      inHyperspace(s, s.dist) ||
      nearHyperspace(s, s.dist, to + 400) ||
      s.market !== null ||
      s.proved;
    if (busy) {
      this.nextAt = s.dist + 100;
      return;
    }
    // Its stretch kept clear of everything else (past the haze; nothing close vanishes), and of new things to its end.
    const end = to + Math.max(120, 2 * speed);
    const inside = (d: number) => d > s.dist + 150 && d < end;
    s.clearRoadTo = Math.max(s.clearRoadTo, end);
    s.obstacles = s.obstacles.filter((o) => !inside(o.d) && !(o.v && o.d > s.dist + 40));
    s.walls = s.walls.filter((w) => !inside(w.d));
    s.ramps = s.ramps.filter((x) => !inside(x.d));
    s.noRamp.push({ from: s.dist, to: end });
    s.noWall.push({ from: s.dist, to: end });
    s.nextForkD = Math.max(s.nextForkD, end + 300);
    // A prime no bike of yours can be near: bigger than twice the number, so it hurts whatever you swipe to on the way.
    const prime = nextPrime(Math.max(101, 2 * s.score + 50));
    const centre = Math.floor((road.left + road.right) / 2);
    const rows: Row[] = ws.map((w, i) => {
      const d = from + i * gap;
      const lo = Math.max(road.left, Math.min(road.right - w + 1, centre - Math.floor((w - 1) / 2)));
      const open: [number, number] = [lo, lo + w - 1];
      const walls: number[] = [];
      for (const [a, b] of [[road.left, lo - 1], [lo + w, road.right]] as const) {
        if (a > b) continue;
        const wall: Wall = { id: s.nextId++, d, prime, left: a, right: b, smashed: 0, hits: 0, done: false };
        s.walls.push(wall);
        for (let lane = a; lane <= b; lane++) {
          placeObstacle(s, lane, d, prime, t);
          s.obstacles[s.obstacles.length - 1].wall = wall.id;
        }
        walls.push(wall.id);
      }
      return { d, open, walls };
    });
    s.walls.sort((a, b) => a.d - b.d);
    this.run = { from, to, end, rows, prime, road: [road.left, road.right], hits: 0, over: false };
  }
}

const HAZARD = new THREE.Color('#ff8a1e');
const OPEN = new THREE.Color('#5ff0ff');

/** The barriers in the scene (over the rules' wall pieces), the open gap's edges, and the banner over the road. */
export class FunnelView {
  private banner: HTMLDivElement;
  private hint: HTMLDivElement;
  private group = new THREE.Group();
  private blocks: THREE.Mesh[] = [];
  private edges: THREE.Mesh[] = [];
  private box = new THREE.BoxGeometry(1, 1, 1);
  private blockMat = new THREE.MeshBasicMaterial({ color: HAZARD.clone().multiplyScalar(1.6), fog: false });
  private stripeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#1a0d05'), fog: false });
  private stripes: THREE.Mesh[] = [];
  private edgeMat = new THREE.MeshBasicMaterial({ color: OPEN.clone().multiplyScalar(2), fog: false, transparent: true, opacity: 0.85, depthWrite: false });

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    this.banner = document.createElement('div');
    this.hint = document.createElement('div');
    const base: Partial<CSSStyleDeclaration> = {
      position: 'fixed', left: '0', right: '0', textAlign: 'center', pointerEvents: 'none', zIndex: '6', display: 'none',
      color: '#fff', font: '700 15px system-ui, sans-serif', letterSpacing: '0.12em', textShadow: '0 0 8px #ff8a1e, 0 0 2px #000',
    };
    Object.assign(this.banner.style, base, { top: 'calc(env(safe-area-inset-top, 0px) + 172px)' });
    Object.assign(this.hint.style, base, { top: 'calc(env(safe-area-inset-top, 0px) + 196px)', font: '600 13px system-ui, sans-serif', letterSpacing: '0.06em' });
    document.body.append(this.banner, this.hint);
  }

  hide(): void {
    this.banner.style.display = 'none';
    this.hint.style.display = 'none';
  }

  /** Each frame before the picture: where the bikes are drawn, and the view's lanes and lift (View.laneToX, View.lift). */
  draw(f: Funnel, dist: number, laneToX: (lane: number) => number, laneWidth: number, lift: (d: number) => number): void {
    const r = f.run;
    let b = 0;
    let e = 0;
    const H = 3.2;
    if (r) {
      for (const row of r.rows) {
        if (row.d < dist - 30) continue;
        const z = -(row.d - dist);
        const y = lift(row.d);
        const road = r.road;
        for (let lane = road[0]; lane <= road[1]; lane++) {
          if (lane >= row.open[0] && lane <= row.open[1]) continue;
          const m = this.blocks[b] ?? this.add(this.blocks, this.blockMat);
          const st = this.stripes[b] ?? this.add(this.stripes, this.stripeMat);
          b++;
          m.visible = st.visible = true;
          m.scale.set(laneWidth * 0.96, H, 1.2);
          m.position.set(laneToX(lane), y + H / 2, z);
          // a dark band across it, so it reads as a barrier, not a light
          st.scale.set(laneWidth * 0.97, H * 0.22, 1.22);
          st.position.set(laneToX(lane), y + H * 0.62, z);
        }
        // the gap's two edges, a glowing line along the road to the next row
        for (const side of [-1, 1]) {
          const m = this.edges[e] ?? this.add(this.edges, this.edgeMat);
          e++;
          m.visible = true;
          const x = laneToX(side < 0 ? row.open[0] : row.open[1]) + (side * laneWidth) / 2;
          m.scale.set(0.25, 0.08, 14);
          m.position.set(x, y + 0.05, z + 7);
        }
      }
    }
    for (let i = b; i < this.blocks.length; i++) this.blocks[i].visible = this.stripes[i].visible = false;
    for (let i = e; i < this.edges.length; i++) this.edges[i].visible = false;
  }

  private add(list: THREE.Mesh[], mat: THREE.Material): THREE.Mesh {
    const m = new THREE.Mesh(this.box, mat);
    this.group.add(m);
    list.push(m);
    return m;
  }

  update(f: Funnel, s: SimState): void {
    const r = f.run;
    const on = !!r && r.from - s.dist < 520 && s.dist < r.to + 80;
    if (!on || !r) return this.hide();
    this.banner.style.display = 'block';
    this.hint.style.display = 'block';
    const bikes = s.factors.length;
    const next = r.rows.find((x) => x.d > s.dist - 2);
    if (r.entered === undefined) {
      const secs = Math.max(0, (r.from - s.dist) / Math.max(1, s.speed));
      this.banner.textContent = `THE FUNNEL IN ${secs.toFixed(0)} s · DOWN TO ONE LANE`;
    } else if (!r.over) {
      const w = next ? next.open[1] - next.open[0] + 1 : 1;
      this.banner.textContent = `THE FUNNEL · ${w} LANE${w > 1 ? 'S' : ''} OPEN · ${bikes} BIKE${bikes > 1 ? 'S' : ''}`;
    } else {
      this.banner.textContent = r.hits === 0 ? 'THROUGH THE FUNNEL WHOLE' : `THE FUNNEL TOOK ${r.hits} HIT${r.hits > 1 ? 'S' : ''}`;
    }
    if (r.over) {
      this.hint.textContent = '';
      return;
    }
    if (oneBike(s.score)) {
      const e = factorise(s.score)[0].e;
      this.hint.textContent = `${s.score} RIDES AS ONE BIKE${e > 1 ? ` · ${e} ARMOUR` : ''} ✓`;
    } else {
      const { below, above } = nearestOneBike(s.score);
      const show = (n: number) => `${n}${isPrime(n) ? '' : ` = ${factorise(n)[0].p}${sup(factorise(n)[0].e)}`}`;
      this.hint.textContent = `ONE BIKE: ${below !== null ? `${show(below)} ↓ · ` : ''}↑ ${show(above)}`;
    }
  }
}

function sup(e: number): string {
  return String(e).split('').map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(c)]).join('');
}
