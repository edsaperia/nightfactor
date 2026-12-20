/**
 * Two copies of the game kept on the same run (`?lockstep=lead` / `?lockstep=follow`; the compare page, compare.html,
 * src/compare.ts; Ed, 2026-12-20). The rules are deterministic given the seed and the inputs at the steps they reach
 * the rules on (as the replay codes rely on: src/replay.ts), so two copies stay the same run if they take the same
 * inputs at the same step numbers, whatever their frame rates.
 *
 * The lead copy runs on its own clock once the compare page lets it go (`go`), and logs each input with the step it
 * reached the rules on (`log`). The compare page hands the log to the follow copy (`feed`) and tells it how far the lead
 * has got (`horizon`): the follow copy runs no step past that, takes each step's inputs from the feed (never from its
 * own keys), and catches up if it falls behind. Both keep a check of their state every CHECK_EVERY steps (`checks`:
 * replay.ts's stateCheck and the number), which the page compares at the same step. Nothing here runs without the switch.
 */
import type { Intent, SimState } from './sim/sim';
import { stateCheck } from './replay';

/** steps between the state checks the compare page compares (half a second of play) */
export const CHECK_EVERY = 30;

export interface StepCheck {
  check: number;
  score: number;
}

export class Lockstep {
  /** lead: may it step (the compare page lets it go once both copies have loaded) */
  go = false;
  /** steps run since the run began */
  steps = 0;
  /** follow: the steps the lead has run (no step past it) */
  horizon = 0;
  /** lead: each input with the step it reached the rules on, for the compare page to take */
  log: { at: number; intents: Intent[] }[] = [];
  /** follow: the inputs for each step, from the lead's log */
  readonly feed = new Map<number, Intent[]>();
  /** a check of the state after every CHECK_EVERY steps (the compare page takes and deletes them) */
  readonly checks = new Map<number, StepCheck>();
  /** frames drawn, and their JavaScript's milliseconds summed (the page shows the rate and the mean) */
  frames = 0;
  frameMs = 0;
  /** hooks main.ts fills in: sound on or off without saving it, and the sound engine woken from the page's gesture */
  sound: (on: boolean) => void = () => {};
  unlock: () => void = () => {};

  constructor(readonly role: 'lead' | 'follow') {}

  /** Whether the next step may run. */
  may(): boolean {
    return this.role === 'lead' ? this.go : this.steps < this.horizon;
  }

  /** The inputs for the step about to run: the lead's own (logged), or the follow copy's from the feed. */
  intents(own: Intent[]): Intent[] {
    if (this.role === 'lead') {
      if (own.length) this.log.push({ at: this.steps, intents: own.slice() });
      return own;
    }
    const fed = this.feed.get(this.steps) ?? [];
    this.feed.delete(this.steps);
    return fed;
  }

  /** A step has run. */
  stepped(state: SimState): void {
    this.steps++;
    if (this.steps % CHECK_EVERY === 0) this.checks.set(this.steps, { check: stateCheck(state), score: state.score });
  }

  /**
   * The follow copy's time in hand (seconds) before its steps: far behind the lead (a slower copy, or a hitch), enough to
   * come within a step of it this frame.
   */
  catchUp(acc: number, step: number): number {
    if (this.role !== 'follow') return acc;
    const behind = this.horizon - this.steps;
    return behind > 3 ? Math.max(acc, (behind - 1) * step) : acc;
  }

  /** After the steps: time not stepped for want of the lead (or before the go) is not banked. */
  settle(acc: number, step: number): number {
    if (this.may()) return acc;
    return this.role === 'lead' ? 0 : Math.min(acc, step * 0.999);
  }
}

/** The page's side of it: hand the lead's inputs to the follow copy, then how far it may go. Returns inputs handed. */
export function relay(lead: Lockstep, follow: Lockstep): number {
  const n = lead.log.length;
  for (const { at, intents } of lead.log) follow.feed.set(at, [...(follow.feed.get(at) ?? []), ...intents]);
  lead.log = [];
  follow.horizon = lead.steps;
  return n;
}
