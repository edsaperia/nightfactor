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
      case 'goal':
        return toward(6)();
      case 'steer':
        if (s.time - lastSteer < 0.4) return [];
        lastSteer = s.time;
        return [{ type: 'lane', dir: s.lead > s.roadLeft ? -1 : 1 }];
      case 'factors':
        return toward(30)();
      case 'thirty':
      case 'nineteen':
        return toward(19)();
      case 'luck':
        return toward(8)();
      default:
        return [];
    }
  };
  const walkTo = (stage: TutorialStage): void => until(() => tut.stage === stage, pupil, 120);
  /** A lane change away from where the formation is, the way the road has room for. */
  const away = (): Intent => {
    const width = s.factors.length - 1;
    const lo = Math.min(s.lead, s.lead + s.facing * width);
    return { type: 'lane', dir: lo > s.roadLeft ? -1 : 1 };
  };
  return { s, t, hud, tut, tick, until, ride, goTo, walkTo, pupil, away, log, isOver: () => over };
}

describe('tutorial (Ed’s script, 2026-12-08)', () => {
  it('opens with the goal, lights up the score and the dial, and moves on at 6', () => {
    const { s, tut, hud, ride, goTo } = setup();
    expect(tut.stage).toBe('goal');
    expect(hud.glow).toBe(true);
    expect(hud.card).toContain('Go as fast as you can');
    expect(hud.card).toContain('to go faster');
    ride(8);
    expect(tut.stage).toBe('goal'); // it waits for the number
    goTo(5);
    expect(tut.stage).toBe('goal');
    goTo(6);
    expect(tut.stage).toBe('steer');
    expect(s.score).toBe(6);
    expect(hud.glow).toBe(false);
    expect(hud.card).toContain('change lanes');
  });

  it('asks for 30 after two lane changes, with Ed’s card', () => {
    const { hud, walkTo } = setup();
    walkTo('factors');
    expect(hud.card).toBe('Your gang is the<br>prime factorisation<br>of your speed<br>Go up to <b>30</b>');
  });

  it('steers back to 30 when the player has gone past it', () => {
    const { s, tut, hud, walkTo, goTo, until } = setup();
    walkTo('steer');
    goTo(32); // swiping up while still learning to steer
    walkTo('factors');
    expect(s.score).toBe(32);
    expect(hud.card).toContain('to take 1 away<br>Go back to <b>30</b>');
    goTo(30);
    until(() => tut.stage === 'thirty', () => [], 0.1);
    expect(s.factors.map((b) => b.p).sort((a, b) => b - a)).toEqual([5, 3, 2]);
  });

  it('shows 30 = 5 × 3 × 2 for 6.5 s, then waits for 19', () => {
    const { tut, hud, walkTo, ride } = setup();
    walkTo('thirty');
    expect(hud.card).toBe('30 = 5 × 3 × 2<br>One prime per lane<br>Now go down to <b>19</b>');
    ride(6.4);
    expect(tut.stage).toBe('thirty');
    ride(0.2);
    expect(tut.stage).toBe('nineteen');
    expect(hud.card).toContain('Go down to <b>19</b>');
  });

  it('goes straight to the smash once 19 is reached during the 30 card’s wait', () => {
    const { s, tut, hud, walkTo, goTo, until } = setup();
    walkTo('thirty');
    goTo(19);
    expect(tut.stage).toBe('thirty');
    until(() => tut.stage === 'smash', () => [], 7);
    expect(s.score).toBe(19);
    expect(hud.card).toBe('Big numbers beat small numbers');
  });

  it('asks to go up to 19 when the player has gone below it', () => {
    const { tut, hud, walkTo, goTo, ride } = setup();
    walkTo('thirty');
    goTo(17);
    ride(7);
    expect(tut.stage).toBe('nineteen');
    expect(hud.card).toContain('Go up to <b>19</b>');
  });

  it('sends a row of 2s and 3s at 19, and moves on when one is smashed', () => {
    const { s, tut, hud, walkTo, until, log } = setup();
    walkTo('smash');
    expect(hud.card).toBe('Big numbers beat small numbers');
    const row = s.obstacles.filter((o) => o.level === 2 || o.level === 3);
    expect(row.length).toBe(s.roadRight - s.roadLeft + 1);
    until(() => tut.stage !== 'smash');
    expect(log.some((e) => e.type === 'smash')).toBe(true);
    expect(tut.stage).toBe('crash');
    expect(hud.card).toBe('Try crashing');
  });

  it('takes the row away and steers back to 19 if the player leaves a lone prime first', () => {
    const { s, tut, hud, walkTo, goTo } = setup();
    walkTo('smash');
    goTo(20);
    expect(tut.stage).toBe('nineteen');
    expect(hud.card).toContain('Go back to <b>19</b>');
    expect(s.obstacles.length).toBe(0);
    walkTo('smash');
    expect(s.obstacles.length).toBeGreaterThan(2);
  });

  it('keeps the row for another lone prime of 5 or more', () => {
    const { s, tut, walkTo, goTo } = setup();
    walkTo('smash');
    goTo(23); // 20, 21 and 22 on the way take it away
    expect(tut.stage).toBe('nineteen');
    goTo(19);
    walkTo('smash');
    const n = s.obstacles.length;
    goTo(19);
    expect(tut.stage).toBe('smash');
    expect(s.obstacles.length).toBe(n);
  });

  it('sends numbers bigger than the player’s in the formation’s lanes, and the last card once one hits', () => {
    const { s, tut, hud, walkTo, until, log } = setup();
    walkTo('crash');
    const sent = s.obstacles.filter((o) => o.level > s.score);
    expect(sent.length).toBe(s.factors.length);
    expect(sent.map((o) => o.lane)).toEqual(s.factors.map((_, i) => s.lead + s.facing * i));
    expect(sent[0].d - s.dist).toBeGreaterThan(80);
    until(() => tut.stage !== 'crash');
    expect(log.some((e) => e.type === 'hit')).toBe(true);
    expect(tut.stage).toBe('luck');
    expect(hud.card).toBe('Your speed is your score<br>Good luck!');
  });

  it('waits through the wipeout a crash on a lone 19 brings, then shows the last card on the new 2', () => {
    const { s, tut, walkTo, until, log } = setup();
    walkTo('crash');
    expect(s.score).toBe(19);
    until(() => !s.alive, () => [], 10);
    expect(tut.stage).toBe('crash');
    until(() => s.alive, () => [], 4);
    expect(tut.stage).toBe('crash'); // still in the air
    until(() => tut.stage === 'luck', () => [], 1.5);
    expect(log.some((e) => e.type === 'respawn')).toBe(true);
    // The leap is not cut short: the new 2 lands, so the wipeout shot ends.
    expect(log.some((e) => e.type === 'landed')).toBe(true);
    expect(s.score).toBe(2);
  });

  it('sends another when the player dodges', () => {
    const { s, tut, walkTo, until, tick, away } = setup();
    walkTo('crash');
    const first = s.obstacles.find((o) => o.level > s.score)!;
    until(() => first.d - s.dist < 12);
    const dodge = away();
    tick([dodge]);
    tick([dodge]);
    until(() => first.passed, () => [], 2);
    until(() => s.obstacles.some((o) => o.level > s.score && o.id !== first.id && !o.passed), () => [], 0.2);
    expect(tut.stage).toBe('crash');
    const second = s.obstacles.find((o) => o.level > s.score && !o.passed)!;
    expect(second.d - s.dist).toBeGreaterThan(80);
  });

  it('starts the run from 2 with nothing banked, and ends when the number goes above 7', () => {
    const { s, tut, hud, walkTo, goTo, isOver, ride } = setup();
    walkTo('luck');
    expect(s.score).toBe(2);
    expect(s.peak).toBe(2);
    ride(5);
    expect(tut.stage).toBe('luck'); // the card stays until the number passes 7
    goTo(7);
    expect(isOver()).toBe(false);
    goTo(8);
    expect(isOver()).toBe(true);
    expect(tut.stage).toBe('done');
    expect(hud.card).toBe('');
  });

  it('keeps the road clear of everything it did not place', () => {
    const { s, tut, walkTo, ride } = setup(7);
    walkTo('thirty');
    ride(5);
    expect(tut.stage).toBe('thirty');
    expect(s.obstacles.length).toBe(0);
  });

  it('waits through a wipeout early on and carries on from the same card once the new 2 rides in', () => {
    const { s, tut, hud, walkTo, until, isOver, log } = setup();
    walkTo('factors');
    until(() => s.cooldown <= 0, () => [], 2);
    // Something bigger than every bike, right across the road: a wipeout.
    for (let lane = s.roadLeft; lane <= s.roadRight; lane++) placeObstacle(s, lane, s.dist + 3, 7);
    until(() => !s.alive, () => [], 1);
    expect(tut.update(s, [])).toBe(false);
    until(() => s.alive, () => [], 3);
    expect(log.some((e) => e.type === 'respawn')).toBe(true);
    expect(s.score).toBe(2);
    expect(tut.stage).toBe('factors');
    until(() => hud.card.includes('<b>30</b>'), () => [], 1);
    walkTo('luck');
    until(isOver, () => (s.cooldown <= 0 && !s.queued ? [UP] : []), 10);
    expect(tut.stage).toBe('done');
  });
});
