/**
 * Input devices turn into intents here. The simulation never sees a key or a
 * finger, so new control schemes are new files in this folder.
 */
import type { Intent } from '../sim/sim';

export class IntentQueue {
  private queue: Intent[] = [];
  /** Called for any press or tap, whatever it means (used for "tap to restart"). */
  onAnyPress: (() => void) | null = null;

  push(intent: Intent): void {
    this.queue.push(intent);
  }

  drain(): Intent[] {
    const out = this.queue;
    this.queue = [];
    return out;
  }
}

/**
 * Arrows or WASD: left/right move a lane, up/down change the score by one.
 * Q and E: score up, lining the bikes up to the left or right.
 * Z and C: score down, lining the bikes up to the left or right.
 */
export function attachKeyboard(q: IntentQueue): void {
  const keys: Record<string, Intent> = {
    arrowleft: { type: 'lane', dir: -1 },
    a: { type: 'lane', dir: -1 },
    arrowright: { type: 'lane', dir: 1 },
    d: { type: 'lane', dir: 1 },
    arrowup: { type: 'shift', delta: 1, side: 0 },
    w: { type: 'shift', delta: 1, side: 0 },
    arrowdown: { type: 'shift', delta: -1, side: 0 },
    s: { type: 'shift', delta: -1, side: 0 },
    q: { type: 'shift', delta: 1, side: -1 },
    e: { type: 'shift', delta: 1, side: 1 },
    z: { type: 'shift', delta: -1, side: -1 },
    c: { type: 'shift', delta: -1, side: 1 },
  };
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const intent = keys[e.key.toLowerCase()];
    if (intent) {
      q.push(intent);
      e.preventDefault();
    } else if (e.key === ' ' || e.key === 'Enter') q.onAnyPress?.();
  });
}

/**
 * The swipe's bands, in degrees: `side`, how far from flat a swipe can be and still count as left/right (a lane change;
 * 40 since Ed, 2026-12-13: "I find when swiping left or right rapidly to change lanes at high speed it's easy to swipe
 * vertically by accident. Can we make the horizontal swipe angle bigger than the vertical?", his option 2; it was 25);
 * `up`, how far from upright it can be and still count as straight up/down (20); everything between is a diagonal.
 * `?swipeside=` and `?swipeup=` try others (main.ts). Input only: the rules see the intent, and replays record intents.
 */
export const swipeAngles = { side: 40, up: 20 };

/** Turn a swipe direction into an intent. dy is positive downward, as on screen. */
export function swipeToIntent(dx: number, dy: number): Intent {
  const fromFlat = (Math.atan2(Math.abs(dy), Math.abs(dx)) * 180) / Math.PI;
  const side = dx > 0 ? 1 : -1;
  if (fromFlat <= swipeAngles.side) return { type: 'lane', dir: side };
  const delta = dy < 0 ? 1 : -1;
  if (fromFlat >= 90 - swipeAngles.up) return { type: 'shift', delta, side: 0 };
  return { type: 'shift', delta, side };
}

/**
 * One swipe, one action, in eight directions:
 *   left / right        move one lane
 *   up / down           score +1 / -1
 *   diagonals           score +1 / -1, lining the bikes up on that side
 * A swipe fires once, as soon as the finger has travelled `threshold` pixels;
 * lift and swipe again for the next one.
 */
export function attachSwipe(q: IntentQueue, el: HTMLElement, threshold = 28): void {
  let active: number | null = null;
  let originX = 0;
  let originY = 0;
  let fired = false;

  el.addEventListener('pointerdown', (e) => {
    if (active !== null) return;
    active = e.pointerId;
    originX = e.clientX;
    originY = e.clientY;
    fired = false;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* not every pointer can be captured; swipes still work without it */
    }
  });

  el.addEventListener('pointermove', (e) => {
    if (e.pointerId !== active || fired) return;
    const dx = e.clientX - originX;
    const dy = e.clientY - originY;
    if (Math.hypot(dx, dy) >= threshold) {
      q.push(swipeToIntent(dx, dy));
      fired = true;
    }
  });

  const end = (e: PointerEvent) => {
    if (e.pointerId !== active) return;
    active = null;
    if (!fired) q.onAnyPress?.();
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}
