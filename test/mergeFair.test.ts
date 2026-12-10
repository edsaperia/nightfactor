import { describe, expect, it } from 'vitest';
import { decodeReplay, olderRules, Replayer } from '../src/replay';
import { createState, reachOf, reachableLanes, step, type Obstacle } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';

// Ed, 2026-12-10 ("Unfair lane block"): seed 14404, a 5 on a two-lane branch; the first row past its merge stood
// 7 to 15 m on, with its one open lane among the merge's new lanes, two lane changes away.
const ED = 'WMWJ24J8AB0VB08M6MY9K22CPHBZ4G7C6R15EC8P9HM1ZG4BJ9J19H6S5KGG05E513Y551K13G83JD0G8X9581XGG9X3Z54JV88GZGTJG0AGP4331MJP8BC2S0C49684X4M428K97ZTR5J';

/** Every row placed in a run (each obstacle as it first appears), with the speed the bikes had then. */
function rowsOf(seed: number, steps: number, t = tuning) {
  const s = createState(seed, t);
  const seen = new Set<number>();
  const rows = new Map<number, { obstacles: Obstacle[]; speed: number }>();
  for (let i = 0; i < steps; i++) {
    step(s, [], t);
    for (const o of s.obstacles) {
      if (seen.has(o.id) || o.wall !== undefined || o.kind === 'pole') continue;
      seen.add(o.id);
      const r = rows.get(o.row) ?? { obstacles: [], speed: s.speed };
      r.obstacles.push({ ...o });
      rows.set(o.row, r);
    }
  }
  return { s, rows: [...rows.values()] };
}

describe('a row just past a merge (tuning.mergeFair)', () => {
  it('leaves a lane open that the bikes can reach from the lanes they rode in before it', () => {
    let checked = 0;
    // (seeds 1 to 30: with rules 13 fewer of 1 to 12 ride a merge in time to be checked, and with rules 14 fewer of 1 to 20)
    for (let seed = 1; seed <= 30; seed++) {
      const { s, rows } = rowsOf(seed, 6000);
      for (const { obstacles, speed } of rows) {
        const d = Math.min(...obstacles.map((o) => o.d - reachOf(o.kind)));
        const lanes = reachableLanes(s, tuning, d, speed + 4);
        if (!lanes) continue;
        checked++;
        const open = lanes.filter((l) => !obstacles.some((o) => Math.abs(o.lane - l) < 0.6));
        expect(open.length, `seed ${seed} row at ${d.toFixed(0)} m`).toBeGreaterThan(0);
      }
    }
    expect(checked).toBeGreaterThan(5);
  });

  it('is off for codes made before rules 11, so Ed\'s run plays back as it was', () => {
    expect(olderRules(10).mergeFair).toBe(false);
    const replay = decodeReplay(ED);
    const t = { ...tuning, hyperspacePuzzle: !!replay.puzzle, startScore: replay.startScore, laneCount: replay.laneCount, ...olderRules(replay.rules!) };
    const r = new Replayer(replay, t);
    let crashAt = 0;
    while (r.done < replay.steps) {
      const { events } = r.stepOnce();
      if (!crashAt && events.some((e) => e.type === 'crash')) crashAt = r.state.dist;
    }
    expect(Math.round(crashAt)).toBe(4985);
  });
});
