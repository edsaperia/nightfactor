/**
 * The jump watcher (Ed, 2026-12-22: "I still see some paths/scenery jump; can I report it using debug?"): what stands ahead in
 * hyperspace, frame by frame, and whatever of it moved, came, went or changed colour in one frame by more than its own
 * smooth motion. Off in play unless asked for (`?jumps`, and the levels' page); the last ten seconds' are in the pause
 * screen's debug text, and `npm run jumps` (scripts/jumps.cjs) rides many minutes with it.
 *
 * Two things are meant to change, and are told apart by what is looked at: a bolt by its mark on the lane, which stays, and never by
 * its strikes; a night by its own number, so that one coming as the last has gone is another thing, not the same one jumped.
 *
 * It looks at the edges of every road at fixed places along it, the rock and every opening in it (levelCaves.ts), every tree, crystal, bolt and arch (and an arch's polygons
 * and the near end of its chevrons), and the horizon; and at the colours of every material it is all drawn with. Each is put on the screen as the shaders put it (bend.ts twistPoint)
 * and its speed there compared with the frame before; what everything far off did alike is the camera's own turn and is
 * taken away. What is left, past what its own approach allows, is a jump. Drawing only; it changes nothing.
 */
import * as THREE from 'three';
import { twistPoint } from './bend';
import { nightNow } from './cloudLight';
import { live } from './colors';
import type { View } from './view';

interface Spot { x: number; y: number; w: [number, number, number]; ahead: number; alpha: number; kind: string; size: number; near: number; off?: number; colour?: [number, number, number]; /** out of the picture, to a side or over or under it */ beside?: boolean }
export interface Jump { t: number; dist: number; what: 'moved' | 'came' | 'went' | 'faded' | 'colour' | 'kind' | 'size' | 'hitch'; thing: string; ahead: number; by: number }

/** the screen it goes by, this many pixels tall; and how far out from its middle is still looked at */
const TALL = 844;
const wide = TALL * 0.75;
/** how far a thing may be off its smooth motion in one frame */
const MOVED = 2.5;
/** the most a thing's opacity may change in one frame, and the least it is seen at */
const FADED = 0.16;
const SEEN = 0.12;
/** the most any part of a material's colour may change in one frame, as the eye takes it (its square root); and the uniforms that are a light of a moment, not the palette's */
const TINTED = 0.08;
const OWN_LIGHT = /hazard|flash|punch/i;
/** nearer than this many metres things rush past: not judged */
const NEAR = 45;
/** a frame longer than this many seconds is a hitch: said so, and nothing compared over it */
const HITCH = 0.1;
/** metres along the road between the places its edges are watched at */
const EVERY = 50;
/** seconds of jumps kept for the debug text */
const KEEP = 10;

export class JumpWatch {
  /** the last KEEP seconds' (all of them with `all`) */
  jumps: Jump[] = [];
  all = false;
  frames = 0;
  /** milliseconds it has taken in all */
  ms = 0;
  private prev: Map<string, Spot> | null = null;
  private before: Map<string, Spot> | null = null;
  private dt0 = 1 / 60;
  private t = 0;
  private at = 0;
  private readonly v = new THREE.Vector3();

  /** Called by the View once a frame, the camera and the twist set (view.ts). */
  frame(view: View, dt: number): void {
    const s = view.stateNow;
    if (!s || !(dt > 0)) return;
    this.t += dt;
    const on = s.dist - this.at;
    this.at = s.dist;
    if (!s.hyperspace.length || !view.rings.levels) {
      // (hyperspace forgotten: whatever of it was still seen has gone at once; not when the game begins again elsewhere)
      if (this.prev && on >= 0 && on < 30) this.gone(this.prev, null, s.dist);
      this.prev = this.before = null;
      this.cams = [];
      return;
    }
    const t0 = performance.now();
    const now = this.look(view, s.dist);
    this.frames++;
    const a = this.before, b = this.prev;
    if (dt > HITCH) this.jumps.push({ t: this.t, dist: s.dist, what: 'hitch', thing: 'the page', ahead: 0, by: dt });
    if (a && b && dt <= HITCH && this.dt0 <= HITCH) this.compare(a, b, now, dt, s.dist, view.camera);
    if (dt <= HITCH) this.colours(view, dt, s.dist);
    if (dt <= HITCH && this.dt0 <= HITCH) this.camera(view, dt, s.dist);
    else this.cams = [];
    this.before = b;
    this.prev = now;
    this.dt0 = dt;
    if (!this.all) while (this.jumps.length && (this.jumps[0].t < this.t - KEEP || this.jumps.length > 400)) this.jumps.shift();
    this.ms += performance.now() - t0;
  }

  /** the colours each material of hyperspace's scenery had in the last frame it was drawn in */
  private tints = new Map<string, { frame: number; c: number[] }>();
  /**
   * The colours themselves, of every material hyperspace is drawn with: all of them drift with the palette, a little each frame, so one that
   * changes at once has been set from the wrong palette (the crystals on the caves' roofs did, half way between two).
   */
  private colours(view: View, dt: number, dist: number): void {
    const seen = new Set<THREE.Material>();
    const look = (m: THREE.Material, name: string): void => {
      if (seen.has(m)) return;
      seen.add(m);
      const c: number[] = [], add = (v: unknown): void => { if (v instanceof THREE.Color) c.push(v.r, v.g, v.b); else if (Array.isArray(v) && v[0] instanceof THREE.Color) v.forEach(add); };
      const u = (m as THREE.ShaderMaterial).uniforms as Record<string, { value: unknown }> | undefined;
      if (u) for (const [k, x] of Object.entries(u)) if (!OWN_LIGHT.test(k)) add(x.value);
      add((m as THREE.MeshBasicMaterial).color);
      if (!c.length) return;
      const was = this.tints.get(m.uuid);
      if (was && was.frame === this.frames - 1 && was.c.length === c.length) {
        let by = 0;
        for (let i = 0; i < c.length; i++) { const a = Math.sqrt(Math.max(0, c[i])), b = Math.sqrt(Math.max(0, was.c[i])); by = Math.max(by, Math.abs(a - b)); }
        if (by > TINTED * Math.max(1, dt * 60)) this.jumps.push({ t: this.t, dist, what: 'colour', thing: `material ${name}`, ahead: 0, by });
      }
      this.tints.set(m.uuid, { frame: this.frames, c });
    };
    const roots = [view.hyperspace.group, view.hyperspace.skyGroup, view.levelSky!.back, view.levelSky!.moved, view.grove?.group, view.zeta.mesh];
    for (const r of roots) r?.traverseVisible((o: THREE.Object3D) => { const m = (o as THREE.Mesh).material; if (m) for (const x of [m].flat()) look(x, o.name || o.parent?.name || o.type); });
    if (this.tints.size > 400) for (const [k, x] of this.tints) if (x.frame < this.frames - 60) this.tints.delete(k);
  }

  /** a point of the world on a screen TALL pixels high, from its middle; null behind the camera */
  private onScreen(w: readonly number[], cam: THREE.PerspectiveCamera): [number, number] | null {
    const v = this.p.set(w[0] + this.slide, w[1], w[2]).applyMatrix4(cam.matrixWorldInverse);
    if (-v.z < 1) return null;
    const f = TALL / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    return [(f * v.x) / -v.z, (f * v.y) / -v.z];
  }
  private readonly p = new THREE.Vector3();
  private slide = 0;
  /** the camera, and where the horizon was centred, the last two frames */
  private cams: { x: number; y: number; z: number; yaw: number; pitch: number; roll: number; hx: number; hy: number }[] = [];

  /** The camera itself, and the horizon (the mountains and the stars), which are pinned to it. */
  private camera(view: View, dt: number, dist: number): void {
    const c = view.camera, e = this.e.setFromQuaternion(c.quaternion, 'YXZ');
    const aim = view.horizonAim;
    const now = { x: c.position.x - this.slide, y: c.position.y, z: c.position.z, yaw: e.y, pitch: e.x, roll: e.z + (view.unrolled ? 0 : view.camRoll), hx: aim ? Math.atan2(aim.x, -aim.z) : 0, hy: aim ? Math.atan2(aim.y, -aim.z) : 0 };
    const [q, p] = this.cams;
    if (q && p) {
      const k = dt / this.dt0;
      const off = (key: keyof typeof now) => now[key] - p[key] - (p[key] - q[key]) * k;
      const px = TALL * 0.7;
      const turn = px * Math.hypot(off('yaw'), off('pitch')) + px * 0.3 * Math.abs(off('roll'));
      const say = (thing: string, by: number) => this.jumps.push({ t: this.t, dist, what: 'moved', thing, ahead: 0, by });
      const most = MOVED * Math.max(1, dt * 60) ** 2;
      if (turn > most) say('camera turning', turn);
      const slide = Math.hypot(off('x'), off('y'), off('z')) * 10;
      if (slide > most) say('camera sliding (px at 60 m)', slide);
      // (the horizon against the screen: how it was centred in the camera's frame)
      const far = px * Math.hypot(off('hx'), off('hy'));
      if (aim && far > most) say('horizon', far);
    }
    this.cams = p ? [p, now] : [now];
  }
  private readonly e = new THREE.Euler();

  private look(view: View, dist: number): Map<string, Spot> {
    const out = new Map<string, Spot>();
    const cam = view.camera, D = view.bendDist, v = this.v;
    const slide = (this.slide = view.laneToX(0));
    const add = (key: string, kind: string, x: number, row: number, ahead: number, alpha: number, size = 1, colour?: [number, number, number]) => {
      if (ahead < 5) return;
      v.set(x, 0, -ahead);
      twistPoint(v, cam, row);
      put(key, kind, ahead, alpha, size, colour);
    };
    /** what is at `v` in the view's own space */
    const put = (key: string, kind: string, ahead: number, alpha: number, size = 1, colour?: [number, number, number], inPicture = false) => {
      // (across from where the lanes lie: they, the bikes and the camera slide together after a split)
      const w: [number, number, number] = [v.x - slide, v.y, v.z];
      const at = this.onScreen(w, cam);
      if (!at) return;
      out.set(key, { x: at[0], y: at[1], w, ahead, alpha: Math.max(0, Math.min(1, alpha)), kind, size, near: Math.max(Math.abs(v.x), Math.abs(v.y)), colour, beside: inPicture && (Math.abs(at[0]) > (TALL / 2) * cam.aspect * 1.15 || Math.abs(at[1]) > (TALL / 2) * 1.15) });
    };
    const fade = (d: number) => view.hyperspace.roadVoid(d);
    const c = live.roadEdge.color, edge: [number, number, number] = [c.r, c.g, c.b];
    for (const r of view.levelRoads!.strands) {
      for (let d = Math.ceil((D + 20) / EVERY) * EVERY; d < D + 900; d += EVERY) {
        if (d < r.from || d > r.to) continue;
        const e = r.edges(d), row = r.row;
        const alpha = r.alpha(d) * fade(d) * (1 - THREE.MathUtils.smoothstep(d - D, 500, 960));
        add(`${r.key}@${d}:L`, 'road', view.laneToX(e.left - 0.5), row, d - D, alpha, 1, edge);
        add(`${r.key}@${d}:R`, 'road', view.laneToX(e.right + 0.5), row, d - D, alpha, 1, edge);
      }
    }
    for (const [id, m] of view.grove?.drawn() ?? []) {
      if (!m.mesh.visible) continue;
      const p = m.mesh.position;
      add(`tree:${id}`, view.plantKind(id), p.x, (m.mesh.userData.row as number | undefined) ?? 0, -p.z, m.fade * Math.min(1, m.grow * 8), m.grow);
    }
    for (const p of view.rings.spots) add(`arch:${p.id}:${p.k}`, p.k ? 'polygon' : 'arch', p.x, p.row, p.ahead, p.fade);
    for (const p of view.rowLanes.chevEnds) add(`chevrons:${p.id}:${p.side}`, 'chevrons', p.x, p.row, p.ahead, p.fade * Math.max(0, Math.min(1, (620 - p.ahead) / 140)));
    // (the rock, a tile at a time, and the openings of the caves and hollows: as bright as it is lit that far off)
    const caves = view.hyperspace.caves!;
    if (caves.up && view.hyperspace.ground!.mesh.visible) {
      const at = (key: string, kind: string, x: number, y: number, z: number) => {
        caves.toView(v.set(x, y, z));
        const far = v.distanceTo(cam.position), ahead = -v.z;
        // (judged only where the picture goes, or nearly: none is built much past that)
        if (ahead > 5) put(key, kind, ahead, Math.max(0, 1 - far / 900) ** 1.3 * fade(D + ahead) * caves.lit, 1, undefined, true);
      };
      for (const [key, x, z] of caves.caves.drawn()) at(`tile:${key}`, 'rock', x, 0, z);
      for (const [id, o] of caves.caves.openings) for (let i = 0; i < o.length; i += 3) at(`opening:${id}:${i}`, 'rim', o[i] + o[i + 2], 0, o[i + 1]);
    }
    const sky = view.levelSky!;
    // (a bolt's spot by the mark on its lane, which stays: its strikes are meant to come and go)
    for (const b of sky.bolts) { sky.toView(v.set(b.x, b.y, b.z)); if (-v.z > 5) put(`bolt:${b.id}`, 'bolt', -v.z, b.fade); }
    // (the clouds, a tile at a time, as far as each has faded into the sky; and what the night has in it, wherever that goes as it sets)
    if (sky.moved.visible) for (const [key, x, z] of sky.clouds.drawn()) {
      sky.toView(v.set(x, 170, z));
      const ahead = -v.z, { from, to, fade: f } = sky.clouds.ends;
      if (ahead > 5) put(`cloud:${key}`, 'cloud', ahead, f * (1 - THREE.MathUtils.smoothstep(v.distanceTo(cam.position), sky.clouds.far * 0.5, sky.clouds.far)) * THREE.MathUtils.smoothstep(-z - from, 60, 460) * THREE.MathUtils.smoothstep(to + z, -40, 260), 1, undefined, true);
    }
    if (sky.back.visible && nightNow.size > 0) {
      v.set(Math.sin(nightNow.azimuth - sky.back.rotation.y) * Math.cos(nightNow.high), Math.sin(nightNow.high), -Math.cos(nightNow.azimuth - sky.back.rotation.y) * Math.cos(nightNow.high)).multiplyScalar(5000).add(cam.position);
      put(`night:${sky.night.n}`, 'night', 5000, Math.min(1, nightNow.up * 4) * nightNow.fade * sky.shown);
    }
    void dist;
    return out;
  }

  private compare(a: Map<string, Spot>, b: Map<string, Spot>, now: Map<string, Spot>, dt: number, dist: number, cam: THREE.PerspectiveCamera): void {
    // How far each is, on the screen now, from where going on as it went would have put it (so the camera's own moves are none
    // of it: `camera`).
    const k = dt / this.dt0;
    // (and a twelfth of its own speed across the screen: what rushes past at a hundred pixels a frame is not seen to be four off)
    const rush = (key: string, n: Spot) => { const p = b.get(key); return p ? Math.hypot(n.x - p.x, n.y - p.y) / 12 : 0; };
    const off = (key: string, n: Spot): number => {
      const p = b.get(key), q = a.get(key);
      if (!p || !q) return 0;
      const at = this.onScreen(p.w.map((x, i) => x + (x - q.w[i]) * k), cam);
      return at ? Math.hypot(n.x - at[0], n.y - at[1]) : 0;
    };
    const say = (what: Jump['what'], key: string, s: Spot, by: number) => this.say(what, key, s, by, dist);
    // (a longer frame than a sixtieth of a second has further to go: what fades or swings over time does more of it)
    const long = Math.max(1, dt * 60), swing = long * long;
    const v = this.speedOf(a, b);
    for (const [key, n] of now) {
      // (and what passes far below, twice as far off, is as quick; and cloud close overhead, as the road rolls)
      if (n.ahead < NEAR * (n.kind === 'tree below' ? 1.7 : n.kind === 'cloud' ? 2.2 : 1) || Math.abs(n.x) > wide) continue;
      const p = b.get(key);
      if (!p) {
        if (n.alpha > SEEN && !n.beside && n.ahead < 890) say('came', key, n, n.alpha);
        continue;
      }
      if (Math.max(n.alpha, p.alpha) < SEEN) continue;
      if (n.kind !== p.kind) say('kind', key, n, 1);
      if (Math.abs(n.alpha - p.alpha) > FADED * long) say('faded', key, n, n.alpha - p.alpha);
      if (Math.abs(n.size - p.size) > 0.08 * long) say('size', key, n, n.size - p.size);
      if (n.colour && p.colour) { const c = Math.max(...n.colour.map((x, i) => Math.abs(x - p.colour![i]))); if (c > 0.12 * long) say('colour', key, n, c); }
      // (a road that curves turns what rides along it: its speed squared over the distance, a little)
      const by = off(key, n);
      n.off = by;
      // (a jump is one frame's: what swings hard for many frames together, a tree far below as the road rolls, is not)
      if (by > MOVED * swing + (30 * v) / n.ahead + rush(key, n) && by > 1 + 2 * (p.off ?? 0)) say('moved', key, n, by);
    }
    this.gone(b, now, dist);
  }
  private say(what: Jump['what'], key: string, s: Spot, by: number, dist: number): void { this.jumps.push({ t: this.t, dist, what, thing: `${s.kind} ${key}`, ahead: s.ahead, by }); }

  /** What was seen in the last frame and is not there in this one (null: nothing is). */
  private gone(b: Map<string, Spot>, now: Map<string, Spot> | null, dist: number): void {
    for (const [key, p] of b) if (!now?.has(key) && !p.beside && p.alpha > SEEN && p.ahead > NEAR && Math.abs(p.x) < wide) this.say('went', key, p, p.alpha, dist);
  }

  /** metres the bikes rode in the last frame */
  private speedOf(a: Map<string, Spot>, b: Map<string, Spot>): number {
    for (const [key, p] of b) { const q = a.get(key); if (q && key !== 'horizon' && !key.startsWith('arch') && !key.startsWith('chev')) return Math.abs(q.ahead - p.ahead); }
    return 4;
  }

  /** For the debug text: the last ten seconds', the worst of each kind of thing first, a line each. */
  lines(): string[] {
    const by = new Map<string, Jump & { n: number }>();
    for (const j of this.jumps) {
      const key = `${j.what} ${j.thing.split(' ')[0]} ${Math.round(j.t * 4)}`;
      const was = by.get(key);
      if (!was) by.set(key, { ...j, n: 1 });
      else { was.n++; if (Math.abs(j.by) > Math.abs(was.by)) Object.assign(was, j); }
    }
    const all = [...by.values()].sort((p, q) => q.t - p.t);
    const line = (j: Jump & { n: number }) => `${(this.t - j.t).toFixed(1)} s ago at ${Math.round(j.dist)} m: ${j.thing} ${j.what === 'hitch' ? '' : `${j.what} `}${j.what === 'moved' ? `${j.by.toFixed(1)} px` : j.what === 'hitch' ? `stood still ${j.by.toFixed(2)} s` : j.by.toFixed(2)}, ${Math.round(j.ahead)} m ahead${j.n > 1 ? ` (and ${j.n - 1} more)` : ''}`;
    return [`jumps in the last ${KEEP} s: ${this.jumps.length} (watched in ${(this.ms / Math.max(1, this.frames)).toFixed(2)} ms a frame)`, ...all.slice(0, 12).map(line)];
  }
}
