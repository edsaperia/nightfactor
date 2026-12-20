/**
 * The factor beat (`?idea=beat`, a prototype for Ed, 2026-12-20, docs/IDEAS.md): you hear your number.
 *
 * Each bike plays its own prime as a rhythm and a note over the music's bar: a p-bike strikes p times a bar, evenly
 * spaced, so 6 is two against three, 30 is two against three against five, and a lone prime is a lone tuplet. The
 * pitch is the prime's place in the harmonic series read as a chord: 2 the root, 3 the fifth, 5 the third, 7 the
 * seventh, 11 the eleventh, 13 the thirteenth (all in A natural minor, the soundtrack's key, src/audio/harmony.ts), so
 * the more small primes your number has, the fuller the chord. A prime's power (its armour) doubles each strike into a
 * quick ratchet of that many notes: 8 = 2³ is two triple ratchets. Primes from 17 to 64 spread their p strikes over
 * more than one bar (never more than 16 a bar); bigger primes are too many to count, and hold a soft drone instead.
 *
 * Drawing: a row of small clocks over the bottom of the screen, one per bike in lane order, each a ring of its p
 * strikes with a hand sweeping the bar, a dot lighting as it is struck.
 *
 * Sound only through the music's own level (it fades with the ending, mutes with the Sound switch); nothing here
 * touches the rules, the replay or the picture of the game, and nothing is made without `?idea=beat`.
 */

import type { SimState } from '../sim/sim';

/** What the game's sound gives a prototype (GameAudio.ideaTap): null until sound is running. */
export interface IdeaTap {
  ctx: AudioContext;
  /** into the music's level */
  out: AudioNode;
  /** the context's clock as heard now */
  heard: number;
  /** the beats of the bars laid lately, four a bar, on the context's clock */
  beats: number[];
}

interface Voice {
  p: number;
  e: number;
  /** -1 (left) to 1 (right), by lane */
  pan: number;
}

interface Bar {
  start: number;
  end: number;
  /** a running count of bars this prototype has seen, for primes whose strikes span several */
  n: number;
}

/** strikes a bar at most before a prime spreads over more bars */
const MAX_PER_BAR = 16;
/** above this a prime drones instead of striking */
const DRONE_ABOVE = 64;
/** how far ahead of now strikes are laid (s) */
const AHEAD = 0.3;

/** A natural minor as chord tones over A: the harmonic series' primes, read as extensions (MIDI). */
const TONE: Record<number, number> = {
  2: 45, // A2, the root (2: the octave)
  3: 52, // E3, the fifth (3: the twelfth)
  5: 60, // C4, the third (5: the seventeenth; the key's own minor third)
  7: 67, // G4, the seventh (7: the harmonic seventh, a minor seventh)
  11: 74, // D5, the eleventh
  13: 77, // F5, the thirteenth
};
/** bigger primes: the pentatonic above, by the prime's size */
const HIGH = [81, 84, 86, 88, 91, 93, 96];

export const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export function noteFor(p: number): number {
  if (TONE[p] !== undefined) return TONE[p];
  if (p > DRONE_ABOVE) return 57 + [0, 3, 7, 10, 12][Math.floor(Math.log2(p)) % 5]; // a drone, A3 up, by its size
  return HIGH[Math.min(HIGH.length - 1, Math.floor(Math.log2(p / 16) * 3))];
}

/** How many bars a p-bike's strikes take (1 up to 16, then as few as keep it to 16 a bar), or 0 for a drone. */
export function barsFor(p: number): number {
  if (p > DRONE_ABOVE) return 0;
  return Math.ceil(p / MAX_PER_BAR);
}

/**
 * The strikes of a p-bike that fall in bar `b`, as fractions of the bar (0 to 1), and the index of each strike in its
 * cycle. Pure, tested.
 */
export function strikesIn(p: number, barIndex: number): { at: number; k: number }[] {
  const bars = barsFor(p);
  if (bars === 0) return [{ at: 0, k: 0 }];
  const out: { at: number; k: number }[] = [];
  const first = barIndex % bars;
  for (let k = 0; k < p; k++) {
    const pos = (k * bars) / p; // where in the cycle, in bars
    if (pos >= first && pos < first + 1) out.push({ at: pos - first, k });
  }
  return out;
}

/** The bars in a flat list of beats, four a bar (GameAudio.ideaTap), the last bar's end extrapolated. */
export function barsOf(beats: readonly number[]): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  for (let i = 0; i + 3 < beats.length; i += 4) {
    const next = i + 4 < beats.length ? beats[i + 4] : beats[i + 3] + (beats[i + 3] - beats[i + 2]);
    out.push({ start: beats[i], end: next });
  }
  return out;
}

export class FactorBeat {
  private canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private voices: Voice[] = [];
  private bus: GainNode | null = null;
  private busCtx: AudioContext | null = null;
  private laidUntil = 0;
  private bars: Bar[] = [];
  private barCount = 0;
  /** per prime, when each of its strikes was last struck (heard time), for the clocks */
  private lit = new Map<number, number[]>();
  /** the drone voices sounding now, by prime */
  private drones = new Map<number, { osc: OscillatorNode; gain: GainNode }>();
  /** a clock for the drawing when sound is not running (the scene harness, before the first tap) */
  private quietStart = performance.now() / 1000;

  constructor(parent: HTMLElement = document.body) {
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'factor-beat';
    Object.assign(this.canvas.style, {
      position: 'fixed',
      left: '50%',
      bottom: 'calc(env(safe-area-inset-bottom, 0px) + 74px)',
      transform: 'translateX(-50%)',
      pointerEvents: 'none',
      zIndex: '6',
    } satisfies Partial<CSSStyleDeclaration>);
    parent.appendChild(this.canvas);
    this.g = this.canvas.getContext('2d')!;
  }

  /** Each frame: the number now, the sound (null if not running), and whether we are in play. */
  update(state: SimState, tap: IdeaTap | null, playing: boolean): void {
    const alive = playing && state.alive !== false && state.score >= 2;
    this.voices = alive ? voicesOf(state) : [];
    if (tap) this.sound(tap);
    else this.stopDrones(null);
    this.draw(tap);
  }

  private sound(tap: IdeaTap): void {
    const { ctx } = tap;
    if (this.busCtx !== ctx) {
      this.bus = ctx.createGain();
      this.bus.gain.value = 0.5;
      this.bus.connect(tap.out);
      this.busCtx = ctx;
      this.laidUntil = ctx.currentTime;
      this.drones.clear();
    }
    // The bars the music has laid, numbered as they come.
    for (const b of barsOf(tap.beats)) {
      const last = this.bars[this.bars.length - 1];
      if (last && b.start <= last.start + 0.01) {
        if (Math.abs(b.start - last.start) < 0.01) last.end = b.end;
        continue;
      }
      this.bars.push({ ...b, n: this.barCount++ });
    }
    if (this.bars.length > 16) this.bars.splice(0, this.bars.length - 16);
    const from = Math.max(this.laidUntil, ctx.currentTime + 0.01);
    const to = ctx.currentTime + AHEAD;
    if (to <= from) return;
    const n = Math.max(1, this.voices.length);
    for (const bar of this.bars) {
      if (bar.end <= from || bar.start >= to) continue;
      const len = bar.end - bar.start;
      for (const v of this.voices) {
        if (v.p > DRONE_ABOVE) continue;
        for (const s of strikesIn(v.p, bar.n)) {
          const t = bar.start + s.at * len;
          if (t < from || t >= to) continue;
          this.strike(ctx, v, t, len / Math.max(1, v.p / barsFor(v.p)), n, s.k);
        }
      }
    }
    this.laidUntil = to;
    this.stopDrones(new Set(this.voices.filter((v) => v.p > DRONE_ABOVE).map((v) => v.p)));
    for (const v of this.voices) if (v.p > DRONE_ABOVE && !this.drones.has(v.p)) this.startDrone(ctx, v, n);
  }

  /** One strike: a soft FM bell, a ratchet of e notes for a power. */
  private strike(ctx: AudioContext, v: Voice, t: number, gap: number, n: number, k: number): void {
    const f = hz(noteFor(v.p));
    const level = (0.22 / Math.sqrt(n)) * (k === 0 ? 1.25 : 1);
    const ratchet = Math.min(v.e, 4);
    const step = Math.min(0.06, gap / (ratchet + 1));
    const decay = Math.min(0.45, Math.max(0.09, gap * 0.9));
    const pan = ctx.createStereoPanner();
    pan.pan.value = v.pan;
    pan.connect(this.bus!);
    for (let r = 0; r < ratchet; r++) {
      const at = t + r * step;
      const a = level * Math.pow(0.7, r);
      const car = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const amp = ctx.createGain();
      car.frequency.value = f;
      mod.frequency.value = f * (v.p <= 3 ? 2 : 3.5);
      modGain.gain.setValueAtTime(f * 1.6, at);
      modGain.gain.exponentialRampToValueAtTime(f * 0.05, at + decay * 0.6);
      amp.gain.setValueAtTime(0.0001, at);
      amp.gain.linearRampToValueAtTime(a, at + 0.004);
      amp.gain.exponentialRampToValueAtTime(0.0001, at + decay);
      mod.connect(modGain).connect(car.frequency);
      car.connect(amp).connect(pan);
      car.start(at);
      mod.start(at);
      car.stop(at + decay + 0.02);
      mod.stop(at + decay + 0.02);
      car.onended = () => {
        amp.disconnect();
        if (r === ratchet - 1) pan.disconnect();
      };
    }
    // (for the clocks: when it will be heard)
    this.canvas.dataset.strikes = String(Number(this.canvas.dataset.strikes ?? 0) + 1);
    const lit = this.lit.get(v.p) ?? [];
    lit[k] = t;
    this.lit.set(v.p, lit);
  }

  private startDrone(ctx: AudioContext, v: Voice, n: number): void {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = hz(noteFor(v.p));
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.05 / Math.sqrt(n), now + 0.6);
    osc.connect(gain).connect(this.bus!);
    osc.start(now);
    this.drones.set(v.p, { osc, gain });
  }

  private stopDrones(keep: Set<number> | null): void {
    for (const [p, d] of this.drones) {
      if (keep?.has(p)) continue;
      const now = d.osc.context.currentTime;
      d.gain.gain.cancelScheduledValues(now);
      d.gain.gain.setTargetAtTime(0, now, 0.08);
      d.osc.stop(now + 0.5);
      this.drones.delete(p);
    }
  }

  /** Where the bar heard now is: its start, length and number, from the music's bars or, without sound, 120 bpm. */
  private barNow(tap: IdeaTap | null): { t: number; frac: number; n: number } {
    if (tap && tap.heard >= 0) {
      for (let i = this.bars.length - 1; i >= 0; i--) {
        const b = this.bars[i];
        if (b.start <= tap.heard && tap.heard < b.end) return { t: tap.heard, frac: (tap.heard - b.start) / (b.end - b.start), n: b.n };
      }
    }
    const t = performance.now() / 1000 - this.quietStart;
    return { t: -1, frac: (t / 2) % 1, n: Math.floor(t / 2) };
  }

  private draw(tap: IdeaTap | null): void {
    const vs = this.voices;
    const R = 22;
    const cell = 2 * R + 14;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, vs.length) * cell;
    const h = cell + 4;
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.canvas.style.width = `${w}px`;
      this.canvas.style.height = `${h}px`;
    }
    const g = this.g;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    if (!vs.length) return;
    const now = this.barNow(tap);
    vs.forEach((v, i) => {
      const cx = cell * i + cell / 2;
      const cy = h / 2;
      const hue = hueOf(v.p);
      const bars = barsFor(v.p);
      // the ring
      g.lineWidth = 1.5;
      g.strokeStyle = `hsla(${hue}, 90%, 70%, 0.35)`;
      g.beginPath();
      g.arc(cx, cy, R, 0, Math.PI * 2);
      g.stroke();
      if (bars === 0) {
        // a drone: the ring breathing
        const b = 0.5 + 0.5 * Math.sin(now.frac * Math.PI * 2);
        g.lineWidth = 3;
        g.strokeStyle = `hsla(${hue}, 95%, 70%, ${0.35 + 0.5 * b})`;
        g.beginPath();
        g.arc(cx, cy, R, 0, Math.PI * 2);
        g.stroke();
      } else {
        // the hand, sweeping the prime's cycle
        const cyc = ((now.n % bars) + now.frac) / bars;
        const ang = -Math.PI / 2 + cyc * Math.PI * 2;
        g.strokeStyle = `hsla(${hue}, 90%, 80%, 0.6)`;
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(cx + Math.cos(ang) * (R - 4), cy + Math.sin(ang) * (R - 4));
        g.stroke();
        // the strikes
        const lit = this.lit.get(v.p);
        const dot = v.p > 16 ? 1.6 : v.p > 8 ? 2.4 : 3.4;
        for (let k = 0; k < v.p; k++) {
          const a = -Math.PI / 2 + (k / v.p) * Math.PI * 2;
          let glow: number;
          if (tap && now.t >= 0 && lit && lit[k] !== undefined) {
            const since = now.t - lit[k];
            glow = since >= 0 && since < 0.5 ? Math.exp(-since * 7) : 0;
          } else {
            // without sound: light by the hand's passing
            const d = (cyc - k / v.p + 1) % 1;
            glow = Math.exp(-d * v.p * 2.2 * 2);
          }
          g.fillStyle = `hsla(${hue}, 95%, ${55 + 40 * glow}%, ${0.45 + 0.55 * glow})`;
          g.beginPath();
          g.arc(cx + Math.cos(a) * R, cy + Math.sin(a) * R, dot + glow * 2.2, 0, Math.PI * 2);
          g.fill();
        }
      }
      // the prime and its power
      g.fillStyle = `hsla(${hue}, 90%, 85%, 0.95)`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const label = v.p > 9999 ? '∞' : String(v.p);
      g.font = `700 ${label.length > 3 ? 10 : 13}px system-ui, sans-serif`;
      g.fillText(label, cx, cy);
      if (v.e > 1) {
        g.font = '700 9px system-ui, sans-serif';
        g.fillText(String(v.e), cx + 3 + label.length * 4, cy - 8);
      }
    });
  }
}

/** The bikes as voices, left to right as they stand on the road. */
function voicesOf(state: SimState): Voice[] {
  const bikes = state.factors.map((b, i) => ({ p: b.p, e: b.e, lane: state.lead + i * state.facing }));
  bikes.sort((a, b) => a.lane - b.lane);
  const n = bikes.length;
  return bikes.map((b, i) => ({ p: b.p, e: b.e, pan: n === 1 ? 0 : -0.6 + (1.2 * i) / (n - 1) }));
}

function hueOf(p: number): number {
  return ({ 2: 195, 3: 140, 5: 50, 7: 320, 11: 270, 13: 20 } as Record<number, number>)[p] ?? (p * 47) % 360;
}
