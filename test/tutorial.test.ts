import { describe, expect, it } from 'vitest';
import { createState, placeObstacle, step, STEP, type Intent, type SimEvent, type SimState } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';
import { holdRoad, Tutorial, type TutorialHud, type TutorialStage } from '../src/tutorial';

const UP: Intent = { type: 'shift', delta: 1, side: 0 };
const DOWN: Intent = { type: 'shift', delta: -1, side: 0 };

/** Records what the tutorial puts on screen. */
class FakeHud implements TutorialHud {
  cards: string[] = [];
  glow = false;
  say(title: string, html: string): void {
    this.cards.push(`${title} ${html}`.trim());
  }
  clear(): void {
    this.cards.push('');
  }
  highlightScore(on: boolean): void {
    this.glow = on;
  }
  get card(): string {
    return this.cards[this.cards.length - 1] ?? '';
  }
}

/** A tutorial on a real simulation, stepped as main.ts steps it (the road held clear). */
function setup(seed = 1) {
  const t = { ...tuning };
  const s: SimState = createState(seed, t);
  const hud = new FakeHud();
  const tut = new Tutorial(hud, s, t);
  let over = false;
  const log: SimEvent[] = [];
  const tick = (intents: Intent[] = []): SimEvent[] => {
    holdRoad(s, t);
    const events = step(s, intents, t);
    log.push(...events);
    if (tut.update(s, events)) over = true;
    return events;
  };
  /** Step until `done` holds, doing `act` each step; fail after `seconds`. */
  const until = (done: () => boolean, act: () => Intent[] = () => [], seconds = 40): void => {
    for (let i = 0; i < seconds / STEP; i++) {
      if (done()) return;
      tick(act());
    }
    throw new Error(`timed out in stage ${tut.stage} at score ${s.score}: ${hud.card}`);
  };
  const ride = (seconds: number, act: () => Intent[] = () => []): void => {
    for (let i = 0; i < seconds / STEP; i++) tick(act());
  };
  /** One swipe toward n whenever a swipe would be taken at once. */
  const toward = (n: number) => (): Intent[] => (s.cooldown <= 0 && !s.queued && s.score !== n ? [s.score < n ? UP : DOWN] : []);
  const goTo = (n: number): void => until(() => s.score === n, toward(n));
  let lastSteer = -1;
  /** What a good pupil does in each stage. */
  const pupil = (): Intent[] => {
    switch (tut.stage) {
      case 'steer':
        if (s.time - lastSteer < 0.4) return [];
        lastSteer = s.time;
        return [{ type: 'lane', dir: s.lead > s.roadLeft ? -1 : 1 }];
      case 'up':
        return toward(4)();
      case 'lanes':
        return toward(6)();
      case 'both':
        return toward(12)();
      case 'down':
        return toward(5)();
      case 'reform':
        return s.cooldown <= 0 && !s.queued ? [UP] : [];
      default:
        return [];
    }
  };
  const walkTo = (stage: TutorialStage): void => until(() => tut.stage === stage, pupil, 120);
  /** Lane of the bike carrying p (its target lane). */
  const laneOf = (p: number): number => s.lead + s.facing * s.factors.findIndex((b) => b.p === p);
  /** A lane change away from `lane`, the way the road has room for. */
  const away = (): Intent => {
    const width = s.factors.length - 1;
    const lo = Math.min(s.lead, s.lead + s.facing * width);
    return { type: 'lane', dir: lo > s.roadLeft ? -1 : 1 };
  };
  return { s, t, hud, tut, tick, until, ride, goTo, walkTo, pupil, laneOf, away, log, isOver: () => over };
}

describe('tutorial', () => {
  it('opens with the goal and lights up the score', () => {
    const { tut, hud } = setup();
    expect(tut.stage).toBe('goal');
    expect(hud.glow).toBe(true);
    expect(hud.card).toContain('You ride the number in the <b>dial</b>');
    expect(hud.card).toContain('bottom left');
    expect(hud.card).toContain('score');
  });

  it('holds the goal card long enough to read, then asks for steering and stops the glow', () => {
    const { tut, hud, ride } = setup();
    ride(3);
    expect(tut.stage).toBe('goal');
    ride(3);
    expect(tut.stage).toBe('steer');
    expect(hud.glow).toBe(false);
    expect(hud.card).toContain('change lanes');
  });

  it('lets a player move on from the goal early by steering', () => {
    const { tut, ride, tick } = setup();
    ride(1.6);
    tick([{ type: 'lane', dir: 1 }]);
    expect(tut.stage).toBe('steer');
  });

  it('asks for 4 after two lane changes', () => {
    const { hud, walkTo } = setup();
    walkTo('up');
    expect(hud.card).toContain('Go up to <b>4</b>');
  });

  it('shows 4 as two riders on 2, then asks for 6', () => {
    const { s, tut, hud, walkTo, ride } = setup();
    walkTo('powers');
    expect(s.score).toBe(4);
    expect(s.factors).toEqual([{ p: 2, e: 2 }]);
    expect(hud.card).toContain('2²');
    expect(hud.card).toContain('power');
    ride(2);
    expect(tut.stage).toBe('powers'); // still reading
    ride(5);
    expect(tut.stage).toBe('lanes');
    expect(hud.card).toContain('Go up to <b>6</b>');
    expect(hud.card).toContain('own lane');
  });

  it('moves on from the powers card early when the player swipes up', () => {
    const { s, tut, walkTo, ride, until } = setup();
    walkTo('powers');
    ride(2);
    until(() => tut.stage === 'lanes', () => (s.cooldown <= 0 && !s.queued ? [UP] : []), 1);
  });

  it('steers back to 4 when the player has gone past it', () => {
    const { s, tut, hud, walkTo, until, goTo } = setup();
    walkTo('steer');
    goTo(5); // swiping up while still learning to steer
    walkTo('up');
    expect(s.score).toBe(5);
    expect(hud.card).toContain('back');
    expect(hud.card).toContain('<b>4</b>');
    goTo(4);
    until(() => tut.stage === 'powers', () => [], 0.1);
  });

  it('holds on 6 in two lanes, then asks for 12', () => {
    const { s, hud, walkTo } = setup();
    walkTo('lanes');
    walkTo('both');
    expect(s.score).toBe(6);
    expect(s.factors.length).toBe(2);
    expect(hud.card).toContain('Go up to <b>12</b>');
    expect(hud.card).toContain('2² × 3');
  });

  it('sends a single 2 at the 2s and explains the hit', () => {
    const { s, tut, hud, walkTo, laneOf, until, log } = setup();
    walkTo('hit');
    expect(s.score).toBe(12);
    expect(hud.card).toContain('Ride into the <b>2</b>');
    const twos = s.obstacles.filter((o) => o.level === 2);
    expect(twos.length).toBe(1);
    expect(twos[0].lane).toBe(laneOf(2));
    expect(twos[0].d - s.dist).toBeGreaterThan(80);
    until(() => tut.stage !== 'hit');
    expect(log.some((e) => e.type === 'hit' && e.prime === 2)).toBe(true);
    expect(tut.stage).toBe('hitShown');
    expect(s.score).toBe(6);
    expect(hud.card).toContain('Hit!');
    expect(hud.card).toContain('12 ÷ 2 = 6');
    expect(hud.card).toContain('from 2 to 1');
  });

  it('moves the 2 with the pack while it is still far off', () => {
    const { s, walkTo, tick, ride, laneOf, away } = setup();
    walkTo('hit');
    tick([away()]);
    ride(0.5);
    const two = s.obstacles.find((o) => o.level === 2)!;
    expect(two.lane).toBe(laneOf(2));
  });

  it('sends another 2 when the first is missed', () => {
    const { s, tut, hud, walkTo, until, tick, away } = setup();
    walkTo('hit');
    const first = s.obstacles.find((o) => o.level === 2)!;
    // Wait until it is too close to follow, then steer off (dodged by the 2s, or smashed by the 3: missed either way).
    until(() => first.d - s.dist < 12);
    const dodge = away();
    tick([dodge]);
    tick([dodge]);
    until(() => hud.card.includes('Missed'), () => [], 3);
    expect(tut.stage).toBe('hit');
    const second = s.obstacles.find((o) => o.level === 2 && o.id !== first.id)!;
    expect(second).toBeDefined();
    expect(second.d - s.dist).toBeGreaterThan(80);
  });

  it('steers back to 12 when the player leaves it before the hit, and takes the 2 away meanwhile', () => {
    const { s, tut, hud, walkTo, goTo, until } = setup();
    walkTo('hit');
    goTo(13);
    expect(tut.stage).toBe('hit');
    expect(hud.card).toContain('back to <b>12</b>');
    expect(s.obstacles.filter((o) => o.level === 2).length).toBe(0);
    goTo(12);
    until(() => s.obstacles.some((o) => o.level === 2), () => [], 0.2);
    expect(hud.card).toContain('Ride into the <b>2</b>');
  });

  it('after the hit asks for 5, then sends a row to smash', () => {
    const { s, tut, hud, walkTo, until, log } = setup();
    walkTo('down');
    expect(hud.card).toContain('down');
    expect(hud.card).toContain('<b>5</b>');
    walkTo('smash');
    expect(s.score).toBe(5);
    expect(hud.card).toContain('smaller');
    expect(s.obstacles.length).toBeGreaterThan(2);
    until(() => tut.stage !== 'smash');
    expect(log.some((e) => e.type === 'smash')).toBe(true);
    expect(tut.stage).toBe('ramp');
  });

  it('sends the player back to 5 if they wander off it before the row', () => {
    const { s, tut, hud, walkTo, goTo, ride } = setup();
    walkTo('smash');
    goTo(6);
    expect(tut.stage).toBe('down');
    expect(hud.card).toContain('Go to <b>5</b> first');
    expect(s.obstacles.length).toBe(0);
    ride(2);
    expect(hud.card).toContain('Go to <b>5</b> first'); // the card stays until the player is there
    walkTo('smash');
    expect(s.obstacles.length).toBeGreaterThan(2);
  });

  it('stands a ramp in the lead lane, and shows the new number when it is jumped', () => {
    const { s, tut, hud, walkTo, until, log } = setup();
    walkTo('ramp');
    expect(hud.card).toContain('Ramps add 1');
    const ramp = s.ramps.find((r) => !r.passed)!;
    expect(ramp.lane).toBe(s.lead);
    until(() => tut.stage !== 'ramp');
    expect(log.some((e) => e.type === 'jump')).toBe(true);
    expect(tut.stage).toBe('reform');
    expect(s.score).toBe(6);
    expect(s.factors[0].jumpedFrom).toBe(5);
    expect(hud.card).toContain('<b>5</b>');
    expect(hud.card).toContain('<b>6</b>');
    expect(hud.card).toContain('re-form');
  });

  it('stands another ramp when the first is missed', () => {
    const { s, tut, hud, walkTo, until, tick, away } = setup();
    walkTo('ramp');
    const first = s.ramps.find((r) => !r.passed)!;
    until(() => first.d - s.dist < 10);
    tick([away()]);
    until(() => first.passed, () => [], 2);
    until(() => hud.card.includes('Missed'), () => [], 0.2);
    expect(tut.stage).toBe('ramp');
    const second = s.ramps.find((r) => !r.passed)!;
    expect(second.id).not.toBe(first.id);
    expect(second.lane).toBe(s.lead);
  });

  it('waits for a swipe after the jump, then warns, wishes luck and hands over', () => {
    const { s, tut, hud, walkTo, ride, until, isOver } = setup();
    walkTo('reform');
    ride(4);
    expect(tut.stage).toBe('reform'); // it waits for the swipe
    walkTo('warn');
    expect(s.factors.every((b) => b.jumpedFrom === undefined)).toBe(true);
    expect(hud.card).toContain('bigger');
    // One long run (Ed, 2026-12-06): reaching 1 no longer puts you out.
    expect(hud.card).toContain('Reach <b>1</b> and you start again from <b>2</b>');
    expect(hud.card).not.toContain('you are out');
    walkTo('bye');
    expect(hud.card).toContain('Good luck!');
    until(isOver, () => [], 5);
    expect(tut.stage).toBe('done');
    expect(hud.card).toBe('');
  });

  it('keeps the road clear of everything it did not place', () => {
    const { s, walkTo } = setup(7);
    walkTo('hit');
    expect(s.obstacles.every((o) => o.level === 2)).toBe(true);
    expect(s.obstacles.length).toBe(1);
  });

  it('waits through a wipeout, carries on from the same card once the new 2 rides in, and still hands over', () => {
    // Was: the tutorial ended when the ride did. A wipeout no longer ends anything (Ed, 2026-12-06).
    const { s, tut, hud, walkTo, until, isOver, log } = setup();
    walkTo('both');
    until(() => s.score === 6 && s.cooldown <= 0, () => [], 2);
    // Something bigger than both bikes, right across the road: a wipeout.
    for (let lane = s.roadLeft; lane <= s.roadRight; lane++) placeObstacle(s, lane, s.dist + 3, 7);
    until(() => !s.alive, () => [], 1);
    expect(tut.update(s, [])).toBe(false);
    until(() => s.alive, () => [], 3);
    expect(log.some((e) => e.type === 'respawn')).toBe(true);
    expect(s.score).toBe(2);
    expect(tut.stage).toBe('both');
    until(() => hud.card.includes('<b>12</b>'), () => [], 1);
    walkTo('bye');
    until(isOver, () => [], 5);
    expect(tut.stage).toBe('done');
  });
});
