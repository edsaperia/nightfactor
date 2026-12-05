/**
 * The tutorial: a clear road and one thing to try at a time. It watches what
 * the rider does (through the simulation's events and state) and moves on
 * when each thing has been done; it never changes the rules.
 */
import type { Hud } from './hud';
import { factorise } from './sim/primes';
import { placeObstacle, roadAt, type SimEvent, type SimState } from './sim/sim';

type Stage = 'steer' | 'up' | 'down' | 'smash' | 'warn' | 'bye' | 'done';

export class Tutorial {
  private stage: Stage = 'steer';
  private count = 0;
  /** when the current stage began, in game seconds */
  private since: number;
  private wallD = -1;

  constructor(private hud: Hud, state: SimState) {
    this.since = state.time;
    this.prompt();
  }

  private prompt(): void {
    const lines: Record<Stage, [string, string]> = {
      steer: ['', 'Swipe <b>left</b> and <b>right</b><br>to change lanes'],
      up: ['', 'Swipe <b>up</b> to add 1<br>Go up to <b>6</b>'],
      down: ['', '6 = 2 &times; 3<br>One bike for each prime<br>Swipe <b>down</b> to take 1 away<br>Go to <b>5</b>'],
      smash: ['', 'A bike smashes anything<br>with a <b>smaller</b> number<br>Ride through these'],
      warn: ['', 'The same number or bigger<br>knocks a bike out and<br>divides your score by it<br>Reach 1 and you are out'],
      bye: ['Good luck!', ''],
      done: ['', ''],
    };
    this.hud.say(...lines[this.stage]);
  }

  private go(stage: Stage, state: SimState): void {
    this.stage = stage;
    this.since = state.time;
    this.count = 0;
    this.prompt();
  }

  /** Call once per simulation step. Returns true when the tutorial is over and the game should begin. */
  update(state: SimState, events: readonly SimEvent[]): boolean {
    if (!state.alive) return true;
    const waited = state.time - this.since;
    switch (this.stage) {
      case 'steer':
        this.count += events.filter((e) => e.type === 'laneChange').length;
        if (this.count >= 2 && waited > 1.2) this.go('up', state);
        break;
      case 'up':
        if (state.score >= 6) this.go('down', state);
        break;
      case 'down': {
        // Any single bike bigger than 3 will do for what comes next.
        const f = factorise(state.score);
        if (waited > 2.2 && f.length === 1 && f[0].p >= 5) this.go('smash', state);
        break;
      }
      case 'smash': {
        if (events.some((e) => e.type === 'smash')) {
          this.go('warn', state);
          break;
        }
        // A wall of small things right across the road; another if this one is missed or hit.
        if (this.wallD < state.dist - 10) {
          // Only send one at a rider who can break it.
          const f = factorise(state.score);
          if (f.length !== 1 || f[0].p < 5) {
            this.go('down', state);
            this.hud.say('', 'Go to <b>5</b> first<br>One bike, bigger than<br>what is coming');
            break;
          }
          this.wallD = state.dist + 150;
          const road = roadAt(state, this.wallD);
          for (let lane = road.left; lane <= road.right; lane++) placeObstacle(state, lane, this.wallD, lane % 2 ? 3 : 2);
        }
        break;
      }
      case 'warn':
        if (waited > 4.5) this.go('bye', state);
        break;
      case 'bye':
        if (waited > 1.8) {
          this.stage = 'done';
          this.hud.clear();
          return true;
        }
        break;
      case 'done':
        return true;
    }
    return false;
  }
}
