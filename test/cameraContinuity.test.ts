import { describe, expect, it } from 'vitest';
import { CameraDirector } from '../src/render/director';
import { createState } from '../src/sim/sim';

/**
 * The camera never jumps (Ed, 2026-12-10, "I just saw the entire screen jump"): through a fork, from its approach until
 * well after it has passed, none of the director's offsets moves more in one frame than smoothly. The jump was the
 * fork's aim toward the dividing line: it dropped from 2 m to 0 in the frame the fork passed (its gore gone), turning
 * the whole view about 4° at once (replay of seed 4753, t 536.03 s).
 */
describe('camera continuity', () => {
  it('the fork aim fades after the fork passes, never snaps', () => {
    const state = createState(4753);
    state.obstacles = [];
    const forkAt = 400;
    const dt = 1 / 60;
    const d = new CameraDirector();
    let prev: Record<string, number> | null = null;
    let worst = { key: '', step: 0 };
    let aimSeen = 0;
    for (let i = 0; i < 60 * 20; i++) {
      state.dist = i * dt * state.speed;
      const passed = state.dist > forkAt;
      (state as { fork: unknown }).fork = passed ? null : { d: forkAt };
      const out = d.update(state, {
        elevation: 0, levelHeight: 6, slope: 0, speedK: 0.3, camX: 0, dist: state.dist, alive: true,
        // the gore well off to the side, so the aim is at its limit (2 m)
        goreX: passed ? null : 8,
      }, dt);
      const now = { ...out } as unknown as Record<string, number>;
      aimSeen = Math.max(aimSeen, Math.abs(now.aimX));
      if (prev) {
        for (const k of ['x', 'y', 'z', 'aimX', 'aimY', 'aimZ', 'fov', 'roll']) {
          const step = Math.abs(now[k] - prev[k]);
          if (step > worst.step) worst = { key: k, step };
        }
      }
      prev = now;
    }
    // the fork's aim did show (the test would be empty otherwise)
    expect(aimSeen).toBeGreaterThan(1);
    // no more than 0.1 (m, or degrees for fov) in a frame at 60 fps: smooth
    expect(worst.step, `${worst.key} moved ${worst.step.toFixed(3)} in one frame`).toBeLessThan(0.1);
  });
});
