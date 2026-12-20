/**
 * The hailstone (`?idea=hailstone`, a prototype encounter for Ed, 2026-12-20; docs/IDEAS.md).
 *
 * A run of eight gates across the whole road, each a step of the Collatz map: an odd number becomes 3n + 1, an even
 * one is halved. Your number rides the hailstone: it soars and falls, the bikes re-forming at every gate, the speed
 * kicking up and dropping back, and the highest it reaches is your score like any other number. Which way it goes is
 * yours to choose before you enter: the road empties as the gates come into view, and the gates show the hailstone of
 * the number you are on now, live, so you swipe up and down until you like what you see (27 soars to 142 in eight
 * gates; 28 only wanders up to 52; a number one below a power of two, 2^k - 1, climbs by half at every other gate). Once in, a
 * swipe gets you off: the hailstone breaks, the gates left go dark, and you ride on with the number you swiped to.
 *
 * Nothing here changes the game without `?idea=hailstone`: it is created only then (main.ts), it changes the rules'
 * state between steps (never inside sim.ts), and it draws no random number from the run's generators, so the rest of
 * a run is laid out as it would be, apart from the stretch it clears. Replays do not carry it.
 */

import * as THREE from 'three';
import { factorise } from '../sim/primes';
import { inHyperspace, nearHyperspace, roadAt, roadLaneCount, type SimEvent, type SimState } from '../sim/sim';
import type { Tuning } from '../sim/tuning';
import { crossingReach } from '../sim/sim';

/** the largest number the game holds (sim.ts) */
const MAX = Number.MAX_SAFE_INTEGER;
/** gates in a hailstone */
export const GATES = 8;
/** seconds of riding between gates, at the speed when it is planned */
const GAP_S = 1.7;
/** seconds of riding from where it is planned to its first gate (the empty road to choose your number on) */
const LEAD_S = 7.5;
/** seconds of riding after one ends before the next is planned */
const EVERY_S = 70;

/** One step of the Collatz map. */
export const collatz = (n: number): number => (n % 2 === 0 ? n / 2 : 3 * n + 1);

/** The numbers after each of `k` gates from `n` (n itself not included). */
export function hail(n: number, k = GATES): number[] {
  const out: number[] = [];
  for (let i = 0; i < k; i++) out.push((n = collatz(n)));
  return out;
}

interface Gate {
  d: number;
  /** the number after it, once the hailstone is entered */
  to?: number;
  passed: boolean;
}

interface Run {
  /** where its first gate stands */
  from: number;
  /** a little past its last */
  to: number;
  gates: Gate[];
  /** the number it was entered on (set at the first gate) */
  entered?: number;
  /** what the number should be now, inside: anything else means you swiped off */
  expect?: number;
  /** how it ended: ridden through, swiped off, too wide for the road, a wipeout */
  over?: 'through' | 'off' | 'wide' | 'wipeout';
  peak: number;
}

/** The rules' half of it: plans each hailstone, keeps its road clear and applies each gate. */
export class Hailstone {
  run: Run | null = null;
  private nextAt: number | null = null;
  /** `?hail=near`: the first one planned straight away */
  constructor(private near = false) {}

  /** After each step of the rules (main.ts): may change the number, and adds the events it makes. */
  step(s: SimState, t: Tuning, events: SimEvent[]): void {
    if (this.nextAt === null) this.nextAt = s.dist + (this.near ? 0 : 250);
    const r = this.run;
    if (r && s.dist > r.to + 150) {
      this.run = null;
      this.nextAt = s.dist + EVERY_S * Math.max(28, s.speed);
    }
    if (!this.run && s.dist >= this.nextAt && s.alive && s.leap <= 0) this.plan(s);
    if (this.run) {
      // Moving traffic placed before it, slower than you, would be caught inside: it turns off before you reach it, out
      // of the haze or round a bend, as far as the eye can tell (anything already close is left).
      const run = this.run;
      if (run.entered === undefined) s.obstacles = s.obstacles.filter((o) => !(o.v && o.d > s.dist + 200 && o.d < run.to + 40));
      this.ride(run, s, t, events);
    }
  }

  private plan(s: SimState): void {
    const speed = Math.max(s.speed, 28);
    const lead = Math.max(260, LEAD_S * speed);
    const gap = Math.max(60, GAP_S * speed);
    const from = s.dist + lead;
    // (and a clear run-out past the last gate: about three seconds at the speed it may leave you at)
    const to = from + gap * (GATES - 1) + Math.max(150, 3 * speed * 1.4);
    // Not where the road changes under it: a fork, a river, hyperspace (it waits and looks again).
    const busy =
      (s.fork && s.fork.joinD > s.dist - 50) ||
      s.crossings.some((c) => {
        const [a, b] = crossingReach(c);
        return b > s.dist - 50 && a < to + 100;
      }) ||
      inHyperspace(s, s.dist) ||
      nearHyperspace(s, s.dist, to + 400) ||
      s.market !== null ||
      s.proved;
    if (busy) {
      this.nextAt = s.dist + 100;
      return;
    }
    // Keep it clear: nothing new placed before its end, nothing already placed past the haze left in it, no fork, ramp or
    // wall planned into it.
    const keepFrom = s.dist + 150;
    const inside = (d: number) => d > keepFrom && d < to + 40;
    s.clearRoadTo = Math.max(s.clearRoadTo, to + 40);
    s.obstacles = s.obstacles.filter((o) => !inside(o.d) && !(o.v && o.d > s.dist + 40));
    s.walls = s.walls.filter((w) => !inside(w.d));
    s.ramps = s.ramps.filter((x) => !inside(x.d));
    s.noRamp.push({ from: s.dist, to: to + 40 });
    s.noWall.push({ from: s.dist, to: to + 40 });
    s.nextForkD = Math.max(s.nextForkD, to + 300);
    const gates: Gate[] = [];
    for (let i = 0; i < GATES; i++) gates.push({ d: from + i * gap, passed: false });
    this.run = { from, to, gates, peak: s.score };
  }

  private ride(r: Run, s: SimState, t: Tuning, events: SimEvent[]): void {
    if (r.over) return;
    if (!s.alive) {
      if (r.entered !== undefined) r.over = 'wipeout';
      return;
    }
    if (r.expect !== undefined && s.score !== r.expect) {
      r.over = 'off';
      events.push({ type: 'blocked', reason: 'floor' } as SimEvent); // (the knock: you came off it)
      return;
    }
    for (let i = 0; i < r.gates.length; i++) {
      const g = r.gates[i];
      if (g.passed || s.dist < g.d) continue;
      g.passed = true;
      if (i === 0 && r.entered === undefined) {
        r.entered = s.score;
        const path = hail(s.score);
        r.gates.forEach((x, j) => (x.to = path[j]));
      }
      const next = g.to!;
      if (next > MAX) {
        r.over = 'wide';
        return;
      }
      const factors = factorise(next);
      if (factors.length > roadLaneCount(s)) {
        r.over = 'wide';
        events.push({ type: 'blocked', reason: 'tooWide' } as SimEvent);
        return;
      }
      const from = s.score;
      s.score = next;
      s.peak = Math.max(s.peak, next);
      r.peak = Math.max(r.peak, next);
      s.factors = factors;
      s.queued = null;
      // (as sim.ts's fitToRoad: the formation kept on the road)
      const reach = s.facing * (s.factors.length - 1);
      s.lead = Math.max(s.roadLeft - Math.min(0, reach), Math.min(s.roadRight - Math.max(0, reach), s.lead));
      r.expect = next;
      events.push({ type: 'transform', from, to: next });
      if (i === r.gates.length - 1) r.over = 'through';
    }
    void t;
  }

  /** The numbers the gates show now: the hailstone of the number you are on, or, once entered, the one you entered. */
  shown(s: SimState): number[] {
    const r = this.run;
    if (!r) return [];
    if (r.entered !== undefined) return r.gates.map((g) => g.to!);
    return hail(Math.max(2, s.score));
  }
}

// --- Drawing ------------------------------------------------------------------------------------------------------

const UP = new THREE.Color('#ff3d8b'); // 3n + 1: the hailstone thrown up
const DOWN = new THREE.Color('#38d8ff'); // n / 2: falling
const DARK = new THREE.Color('#3a3550');

interface GateMesh {
  group: THREE.Group;
  posts: THREE.Mesh[];
  beam: THREE.Mesh;
  line: THREE.Mesh;
  label: THREE.Mesh;
  canvas: HTMLCanvasElement;
  tex: THREE.CanvasTexture;
  text: string;
  mat: THREE.MeshBasicMaterial;
  lineMat: THREE.MeshBasicMaterial;
}

/** The gates in the scene, and the hailstone's chart on the screen. */
export class HailstoneView {
  private group = new THREE.Group();
  private gates: GateMesh[] = [];
  private chart: HTMLCanvasElement;
  private cg: CanvasRenderingContext2D;
  private banner: HTMLDivElement;
  private flash: HTMLDivElement;
  private passed = 0;
  private flashAt = -1;

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    this.chart = document.createElement('canvas');
    Object.assign(this.chart.style, {
      position: 'fixed', left: '50%', top: 'calc(env(safe-area-inset-top, 0px) + 196px)', transform: 'translateX(-50%)',
      pointerEvents: 'none', zIndex: '6', display: 'none',
    } satisfies Partial<CSSStyleDeclaration>);
    this.cg = this.chart.getContext('2d')!;
    this.banner = document.createElement('div');
    Object.assign(this.banner.style, {
      position: 'fixed', left: '0', right: '0', top: 'calc(env(safe-area-inset-top, 0px) + 172px)', textAlign: 'center',
      font: '700 15px system-ui, sans-serif', letterSpacing: '0.12em', color: '#fff', pointerEvents: 'none', zIndex: '6',
      textShadow: '0 0 8px #ff3d8b, 0 0 2px #000', display: 'none',
    } satisfies Partial<CSSStyleDeclaration>);
    this.flash = document.createElement('div');
    Object.assign(this.flash.style, {
      position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '5', opacity: '0', mixBlendMode: 'screen',
    } satisfies Partial<CSSStyleDeclaration>);
    document.body.append(this.chart, this.banner, this.flash);
  }

  private make(): GateMesh {
    const mat = new THREE.MeshBasicMaterial({ color: UP.clone(), fog: false });
    const lineMat = new THREE.MeshBasicMaterial({ color: UP.clone(), transparent: true, opacity: 0.8, fog: false, depthWrite: false });
    const box = new THREE.BoxGeometry(1, 1, 1);
    const posts = [new THREE.Mesh(box, mat), new THREE.Mesh(box, mat)];
    const beam = new THREE.Mesh(box, mat);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), lineMat);
    line.rotation.x = -Math.PI / 2;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, fog: false, depthWrite: false }));
    const group = new THREE.Group();
    group.add(...posts, beam, line, label);
    this.group.add(group);
    return { group, posts, beam, line, label, canvas, tex, text: '', mat, lineMat };
  }

  /**
   * Each frame, before the picture is drawn: `dist` where the bikes are drawn, `laneToX` and `lift` the view's own
   * (View.laneToX, View.lift).
   */
  update(h: Hailstone, s: SimState, dist: number, laneToX: (lane: number) => number, laneWidth: number, lift: (d: number) => number, now: number): void {
    const r = h.run;
    const shown = h.shown(s);
    // the gates
    const n = r ? r.gates.length : 0;
    while (this.gates.length < n) this.gates.push(this.make());
    this.gates.forEach((m, i) => {
      const g = r?.gates[i];
      if (!r || !g || g.d < dist - 40) {
        m.group.visible = false;
        return;
      }
      m.group.visible = true;
      const road = roadAt(s, g.d);
      const x0 = laneToX(road.left) - laneWidth / 2;
      const x1 = laneToX(road.right) + laneWidth / 2;
      const w = x1 - x0;
      const H = 7.5;
      m.group.position.set((x0 + x1) / 2, lift(g.d), -(g.d - dist));
      m.posts[0].scale.set(0.5, H, 0.5);
      m.posts[0].position.set(-w / 2, H / 2, 0);
      m.posts[1].scale.set(0.5, H, 0.5);
      m.posts[1].position.set(w / 2, H / 2, 0);
      m.beam.scale.set(w + 0.5, 0.45, 0.45);
      m.beam.position.set(0, H, 0);
      m.line.scale.set(w, 0.7, 1);
      m.line.position.set(0, 0.04, 0);
      m.label.scale.set(Math.min(w * 0.8, 11), Math.min(w * 0.8, 11) / 4, 1);
      m.label.position.set(0, H + 1.9, 0);
      const from = i === 0 ? (r.entered ?? s.score) : shown[i - 1];
      const to = shown[i];
      const dark = r.over !== undefined && !g.passed;
      const up = from % 2 === 1;
      const c = dark ? DARK : up ? UP : DOWN;
      const k = g.passed ? 0.5 : 2.2; // (bright enough to bloom until passed)
      m.mat.color.copy(c).multiplyScalar(k);
      m.lineMat.color.copy(c).multiplyScalar(k);
      const text = dark ? '·' : `${up ? '×3+1' : '÷2'}  ${fmt(to)}`;
      if (text !== m.text) {
        m.text = text;
        const g2 = m.canvas.getContext('2d')!;
        g2.clearRect(0, 0, 512, 128);
        g2.font = '800 78px system-ui, sans-serif';
        g2.textAlign = 'center';
        g2.textBaseline = 'middle';
        g2.shadowColor = `#${c.getHexString()}`;
        g2.shadowBlur = 18;
        g2.fillStyle = '#ffffff';
        g2.fillText(text, 256, 66);
        m.tex.needsUpdate = true;
      }
    });
    // the flash at each gate passed
    const passed = r ? r.gates.filter((g) => g.passed && !(r.over && r.over !== 'through' && g.to === undefined)).length : 0;
    if (r && passed > this.passed && r.entered !== undefined) {
      const g = r.gates[passed - 1];
      const from = passed === 1 ? r.entered : r.gates[passed - 2].to!;
      this.flash.style.background = `radial-gradient(ellipse at 50% 70%, #${(from % 2 ? UP : DOWN).getHexString()}aa, transparent 70%)`;
      this.flashAt = now;
      void g;
    }
    this.passed = r ? passed : 0;
    const f = this.flashAt < 0 ? 0 : Math.max(0, 1 - (now - this.flashAt) / 260);
    this.flash.style.opacity = f.toFixed(3);
    this.drawChart(h, s, shown, dist);
  }

  /** While the game is paused: nothing of it over the pause screen. */
  hide(): void {
    this.chart.style.display = 'none';
    this.banner.style.display = 'none';
    this.flash.style.opacity = '0';
  }

  private drawChart(h: Hailstone, s: SimState, shown: number[], dist: number): void {
    const r = h.run;
    const on = r && (r.over === undefined || dist < r.to + 60) && r.from - dist < 700;
    this.chart.style.display = on ? 'block' : 'none';
    this.banner.style.display = on ? 'block' : 'none';
    if (!on || !r) return;
    const start = r.entered ?? s.score;
    const pts = [start, ...shown];
    const peak = Math.max(...pts);
    if (r.entered === undefined) {
      const secs = Math.max(0, (r.from - dist) / Math.max(1, s.speed));
      this.banner.textContent = `HAILSTONE IN ${secs.toFixed(0)} s · ${fmt(start)} PEAKS AT ${fmt(peak)}`;
    } else if (r.over === 'off') this.banner.textContent = `OFF THE HAILSTONE AT ${fmt(s.score)}`;
    else if (r.over === 'wide') this.banner.textContent = 'TOO WIDE FOR THE ROAD: THE HAILSTONE ENDS';
    else if (r.over === 'through') this.banner.textContent = `THROUGH · PEAK ${fmt(r.peak)}`;
    else this.banner.textContent = `HAILSTONE · SWIPE TO GET OFF`;
    const W = 330, H = 74, dpr = Math.min(2, window.devicePixelRatio || 1);
    if (this.chart.width !== W * dpr) {
      this.chart.width = W * dpr;
      this.chart.height = H * dpr;
      this.chart.style.width = `${W}px`;
      this.chart.style.height = `${H}px`;
    }
    const g = this.cg;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(10, 6, 24, 0.55)';
    g.beginPath();
    g.roundRect(0, 0, W, H, 10);
    g.fill();
    const lo = Math.log(Math.min(...pts)), hi = Math.log(peak);
    const X = (i: number) => 16 + (i * (W - 32)) / (pts.length - 1);
    const Y = (v: number) => H - 16 - (hi > lo ? ((Math.log(v) - lo) / (hi - lo)) * (H - 34) : (H - 34) / 2);
    const at = r.entered === undefined ? -1 : r.gates.filter((x) => x.passed).length;
    for (let i = 1; i < pts.length; i++) {
      const up = pts[i] > pts[i - 1];
      const dark = r.over !== undefined && r.over !== 'through' && i > at;
      g.strokeStyle = dark ? '#3a3550' : up ? '#ff3d8b' : '#38d8ff';
      g.lineWidth = i <= at ? 3.5 : 2;
      g.beginPath();
      g.moveTo(X(i - 1), Y(pts[i - 1]));
      g.lineTo(X(i), Y(pts[i]));
      g.stroke();
    }
    g.font = '700 10px system-ui, sans-serif';
    g.textAlign = 'center';
    pts.forEach((v, i) => {
      const here = i === Math.max(0, at);
      g.fillStyle = here ? '#fff' : 'rgba(255,255,255,0.7)';
      g.beginPath();
      g.arc(X(i), Y(v), here ? 4 : 2.5, 0, Math.PI * 2);
      g.fill();
      if (v === peak || i === 0 || here) g.fillText(fmt(v), X(i), Math.max(10, Y(v) - 8));
    });
  }
}

function fmt(n: number): string {
  return n < 1e6 ? n.toLocaleString('en-GB') : n.toExponential(2).replace('e+', 'e');
}
