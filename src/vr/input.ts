/**
 * The game's four directions from a headset's controllers, or any gamepad (Ed, 2026-12-30: "We only have up down left right controls, so we can have all four of
 * Right stick / left stick / d pad / xyab do these"). Pure: what is held is read each frame, and a press or a flick counts once.
 *
 * **Which button is which.** A gamepad the browser knows ('standard') has its places by the web's own standard. A headset's controller ('xr-standard') has only its
 * trigger, grip and stick fixed; the rest are by the maker, and a Steam Frame may give itself out as a Quest's Touch, with two buttons a hand and no D-pad. So: two
 * buttons, the lower is down and the upper is up; four or more, the four round a cross as A, B, X, Y are laid out. `last` is the last one pressed, to be read out on the
 * pause panel, for whoever finds one wrong.
 */
import type { Intent } from '../sim/sim';

export type Way = 'up' | 'down' | 'left' | 'right';
export const WAY_INTENTS: Record<Way, Intent> = {
  up: { type: 'shift', delta: 1, side: 0 }, down: { type: 'shift', delta: -1, side: 0 }, left: { type: 'lane', dir: -1 }, right: { type: 'lane', dir: 1 },
};
export interface Pad { mapping: string; axes: readonly number[]; buttons: readonly { pressed: boolean }[] }
export interface Held { hand: string; pad: Pad }

/** a stick counts from FLICK over, and again only once it is back within REST */
export const FLICK = 0.6, REST = 0.35;
const STANDARD: Record<number, Way> = { 0: 'down', 1: 'right', 2: 'left', 3: 'up', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
const TWO: Record<number, Way> = { 4: 'down', 5: 'up' };
const FOUR: Record<number, Way> = { 4: 'down', 5: 'right', 6: 'left', 7: 'up' };
const CROSS: Record<number, Way> = { 4: 'up', 5: 'down', 6: 'left', 7: 'right' };
/** What a button does on this pad: a way, or 'pause' for a trigger or grip (a standard pad's Start). */
export function meaning(hand: string, pad: Pad, i: number): Way | 'pause' | null {
  if (pad.mapping === 'standard') return STANDARD[i] ?? (i === 9 ? 'pause' : null);
  if (i < 2) return 'pause';
  return (pad.buttons.length < 8 ? TWO : hand === 'left' ? CROSS : FOUR)[i] ?? null;
}
/** The sticks of a pad, each its two axes: a headset's is the second pair, the first being a touchpad's. */
const sticks = (pad: Pad): [number, number][] => (pad.mapping === 'standard' ? [[0, 1], [2, 3]] : pad.axes.length >= 4 ? [[2, 3]] : [[0, 1]]);

export class Presses {
  /** the last button pressed, as "left 5" */
  last = '';
  private readonly down = new Set<string>();
  clear(): void { this.down.clear(); this.last = ''; }
  /** Each frame: what has just been pressed or flicked. (The first look at a pad presses nothing: what is held then is held already.) */
  step(all: readonly Held[]): { ways: Way[]; pause: boolean } {
    const ways: Way[] = [];
    let pause = false;
    all.forEach(({ hand, pad }, n) => {
      const id = `${n} ${hand}`, met = this.down.has(id);
      this.down.add(id);
      pad.buttons.forEach((b, i) => {
        const key = `${id} b${i}`, was = this.down.has(key);
        if (!b.pressed) { this.down.delete(key); return; }
        this.down.add(key);
        if (was || !met) return;
        this.last = `${hand || 'pad'} ${i}`;
        const m = meaning(hand, pad, i);
        if (m === 'pause') pause = true;
        else if (m) ways.push(m);
      });
      for (const [x, y] of sticks(pad)) {
        const key = `${id} s${x}`, was = this.down.has(key), dx = pad.axes[x] ?? 0, dy = pad.axes[y] ?? 0, far = Math.max(Math.abs(dx), Math.abs(dy));
        if (far < REST) { this.down.delete(key); continue; }
        if (was || far < FLICK) continue;
        this.down.add(key);
        if (met) ways.push(Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
      }
    });
    return { ways, pause };
  }
}
