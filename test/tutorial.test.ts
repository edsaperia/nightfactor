import { describe, expect, it } from 'vitest';
import { createState, placeObstacle, step, STEP, type Intent, type SimEvent, type SimState } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';
import { CARDS, holdRoad, Tutorial, type CardView, type TutorialHud, type TutorialStage } from '../src/tutorial';

const UP: Intent = { type: 'shift', delta: 1, side: 0 };
const DOWN: Intent = { type: 'shift', delta: -1, side: 0 };

/** Records what the tutorial puts on screen. */
class FakeHud implements TutorialHud {
  views: (CardView | null)[] = [];
  glow = false;
  /** the last clear() slid the card away (closed) rather than fading it */
  closed = false;
  card(view: CardView): void {
    this.views.push(view);
  }
  clear(closed = false): void {
    this.closed = closed;
    this.views.push(null);
  }
  highlightScore(on: boolean): void {
    this.glow = on;
  }
  /** the card on screen now */
  get view(): CardView | null {
    return this.views[this.views.length - 1] ?? null;
  }
  /** its words ('' once cleared) */
  get shown(): string {
    return this.view?.html ?? '';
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
    throw new Error(`timed out in stage ${tut.stage} at score ${s.score}: ${hud.shown}`);
  };
  const ride = (seconds: number, act: () => Intent[] = () => []): void => {
    for (let i = 0; i < seconds / STEP; i++) tick(act());
  };
  /** One swipe toward n whenever a swipe would be taken at once. */
  const toward = (n: number) => (): Intent[] => (s.cooldown <= 0 && !s.queued && s.score !== n ? [s.score < n ? UP : DOWN] : []);
  const goTo = (n: number): void => until(() => s.score === n, toward(n));
  let lastSteer = -1;
  let peaked = false;
  let goalFrom = -1;
  /** What a good pupil does in each stage. */
  const pupil = (): Intent[] => {
    if (tut.ready) tut.nav(1); // swipes the ticked card on
    switch (tut.stage) {
      case 'goal':
        // up a couple, then back down: the card wants both
        if (goalFrom < 0) goalFrom = s.score;
        if (s.score >= goalFrom + 2) peaked = true;
        return peaked ? toward(goalFrom + 1)() : toward(goalFrom + 2)();
      case 'steer':
        if (s.time - lastSteer < 0.4) return [];
        lastSteer = s.time;
        return [{ type: 'lane', dir: s.lead > s.roadLeft ? -1 : 1 }];
      case 'factors':
        return toward(30)();
      case 'thirty':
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
  it('opens with the lane changes, then asks to go faster and slower, lighting up the score and the dial (Ed, 2026-12-09)', () => {
    const { s, tut, hud, ride, goTo, until } = setup();
    expect(tut.stage).toBe('steer');
    expect(hud.shown).toBe(CARDS.steer);
    expect(hud.view).toMatchObject({ index: 0, count: 9, done: false, back: false, forward: false });
    expect(hud.glow).toBe(false);
    tut.nav(1); // too soon: nothing to move on to
    ride(8);
    expect(tut.stage).toBe('steer'); // it waits for two lane changes
    let n = 0;
    until(() => tut.ready, () => (n++ % 30 === 0 ? [{ type: 'lane', dir: s.lead > s.roadLeft ? -1 : 1 }] : []), 30);
    expect(hud.view).toMatchObject({ index: 0, done: true, forward: true });
    tut.nav(1);
    ride(0.05);
    expect(tut.stage).toBe('goal');
    expect(hud.glow).toBe(true);
    expect(hud.shown).toBe(CARDS.goal);
    expect(hud.shown).toContain('<b>up</b> to go faster');
    expect(hud.shown).toContain('<b>down</b> to go slower');
    goTo(5);
    expect(tut.ready).toBe(false); // up only: it wants down as well
    goTo(4);
    expect(tut.ready).toBe(true);
    expect(hud.view).toMatchObject({ index: 1, done: true, forward: true });
    tut.nav(1);
    ride(0.05);
    expect(tut.stage).toBe('factors');
    expect(hud.glow).toBe(false);
  });

  it('asks for 30 after two lane changes, with Ed’s card', () => {
    const { hud, walkTo } = setup();
    walkTo('factors');
    expect(hud.shown).toBe('Your gang is the<br>prime factorisation<br>of your speed<br>Go up to <b>30</b>');
  });

  it('steers back to 30 when the player has gone past it, and ticks the card at 30', () => {
    const { s, tut, hud, walkTo, goTo } = setup();
    walkTo('goal');
    goTo(32); // swiping up a long way on the speed card
    walkTo('factors');
    expect(s.score).toBeGreaterThan(30);
    expect(hud.shown).toContain('to take 1 away<br>Go back to <b>30</b>');
    goTo(30);
    expect(tut.ready).toBe(true);
    expect(hud.shown).toBe(CARDS.factors); // back to Ed's words, ticked
    expect(s.factors.map((b) => b.p).sort((a, b) => b - a)).toEqual([5, 3, 2]);
  });

  it('keeps 30 = 5 × 3 × 2 up with no time limit, ticks it at 19 and waits for a swipe', () => {
    const { tut, hud, walkTo, ride, goTo } = setup();
    walkTo('thirty');
    expect(hud.shown).toBe('30 = 5 × 3 × 2<br>One prime per lane<br>Now go down to <b>19</b>');
    ride(20);
    expect(tut.stage).toBe('thirty');
    expect(hud.shown).toBe(CARDS.thirty);
    goTo(19);
    expect(tut.ready).toBe(true);
    ride(5);
    expect(tut.stage).toBe('thirty');
    expect(hud.view).toMatchObject({ done: true, forward: true });
  });

  it('asks to go up to 19 when the player is below it (after a wipeout on the 30 card)', () => {
    const { s, tut, hud, walkTo, until } = setup();
    walkTo('thirty');
    until(() => s.cooldown <= 0, () => [], 2);
    for (let lane = s.roadLeft; lane <= s.roadRight; lane++) placeObstacle(s, lane, s.dist + 3, 37);
    until(() => !s.alive, () => [], 1);
    until(() => s.alive && s.leap <= 0, () => [], 5);
    tut.update(s, []);
    expect(s.score).toBeLessThan(19);
    expect(tut.stage).toBe('thirty');
    expect(tut.ready).toBe(false);
    expect(hud.shown).toContain('Go up to <b>19</b>');
  });

  it('places nothing of the next card until the player moves on to it', () => {
    const { s, tut, walkTo, goTo, ride, until } = setup();
    walkTo('thirty');
    goTo(19);
    ride(8);
    expect(s.obstacles.length).toBe(0); // no row yet
    tut.nav(1);
    ride(0.05);
    expect(tut.stage).toBe('smash');
    expect(s.obstacles.length).toBe(s.roadRight - s.roadLeft + 1);
    until(() => tut.ready);
    const before = s.obstacles.filter((o) => o.level > s.score && !o.passed).length;
    ride(8);
    expect(tut.stage).toBe('smash');
    expect(s.obstacles.filter((o) => o.level > s.score && !o.passed).length).toBe(before); // no crash numbers
    tut.nav(1);
    ride(0.05);
    expect(tut.stage).toBe('crash');
    expect(s.obstacles.filter((o) => o.level > s.score && !o.passed).length).toBe(s.factors.length);
  });

  it('sends a row of 2s and 3s at 19, and ticks the card when one is smashed', () => {
    const { s, tut, hud, walkTo, until, log } = setup();
    walkTo('smash');
    expect(hud.shown).toBe('Big numbers beat small numbers');
    const row = s.obstacles.filter((o) => o.level === 2 || o.level === 3);
    expect(row.length).toBe(s.roadRight - s.roadLeft + 1);
    until(() => tut.ready);
    expect(log.some((e) => e.type === 'smash')).toBe(true);
    expect(tut.stage).toBe('smash');
    expect(hud.shown).toBe('Big numbers beat small numbers');
    tut.nav(1);
    until(() => tut.stage === 'crash', () => [], 0.1);
    expect(hud.shown).toBe('Try crashing');
  });

  it('takes the row away and steers back to 19 if the player leaves a lone prime first', () => {
    const { s, tut, hud, walkTo, goTo, until } = setup();
    walkTo('smash');
    goTo(20);
    expect(tut.stage).toBe('smash');
    expect(hud.shown).toContain('Go back to <b>19</b>');
    expect(s.obstacles.length).toBe(0);
    goTo(19);
    until(() => s.obstacles.length > 2, () => [], 0.1);
    expect(hud.shown).toBe(CARDS.smash);
  });

  it('keeps the row for another lone prime of 5 or more', () => {
    const { s, tut, hud, walkTo, goTo } = setup();
    walkTo('smash');
    goTo(23); // 20, 21 and 22 on the way take it away
    expect(hud.shown).toContain('Go back to <b>19</b>');
    goTo(19);
    const n = s.obstacles.length;
    expect(n).toBeGreaterThan(2);
    expect(tut.stage).toBe('smash');
  });

  it('sends numbers bigger than the player’s in the formation’s lanes, and ticks the card once one hits', () => {
    const { s, tut, hud, walkTo, until, log } = setup();
    walkTo('crash');
    const sent = s.obstacles.filter((o) => o.level > s.score);
    expect(sent.length).toBe(s.factors.length);
    expect(sent.map((o) => o.lane)).toEqual(s.factors.map((_, i) => s.lead + s.facing * i));
    expect(sent[0].d - s.dist).toBeGreaterThan(80);
    until(() => tut.ready);
    expect(log.some((e) => e.type === 'hit')).toBe(true);
    expect(tut.stage).toBe('crash');
    tut.nav(1);
    until(() => tut.stage === 'score', () => [], 0.1);
    expect(hud.shown).toBe('Your speed is your score<br>Find ways to go faster');
    expect(hud.view).toMatchObject({ index: 6, forward: true });
    tut.nav(1);
    until(() => tut.stage === 'proof', () => [], 0.1);
    expect(hud.view).toMatchObject({ index: 7, forward: true, html: 'The proof lies at<br>the end of the road' });
    tut.nav(1);
    until(() => tut.stage === 'luck', () => [], 0.1);
    expect(hud.shown).toBe('Good luck!');
  });

  it('waits through the wipeout a crash on a lone 19 brings, and ticks the card on the new 2', () => {
    const { s, tut, hud, walkTo, until, log } = setup();
    walkTo('crash');
    expect(s.score).toBe(19);
    until(() => !s.alive, () => [], 10);
    expect(tut.ready).toBe(false);
    tut.nav(1); // swiped during the wipeout: not taken
    until(() => s.alive, () => [], 4);
    expect(tut.ready).toBe(false); // still in the air
    expect(hud.view?.forward).toBe(false);
    until(() => tut.ready, () => [], 1.5);
    expect(tut.stage).toBe('crash');
    // The leap is not cut short: the new 2 lands, so the wipeout shot ends.
    expect(log.some((e) => e.type === 'respawn')).toBe(true);
    expect(log.some((e) => e.type === 'landed')).toBe(true);
    tut.nav(1);
    until(() => tut.stage === 'score', () => [], 0.1);
    expect(s.score).toBe(2);
  });

  it('leaves the crash card’s numbers where they were placed, whatever the player does (Ed, 2026-12-08)', () => {
    const { s, tut, walkTo, tick, until, ride } = setup();
    walkTo('crash');
    const sent = s.obstacles.filter((o) => o.level > s.score);
    const placed = sent.map((o) => ({ id: o.id, lane: o.lane, target: o.targetLane, d: o.d, level: o.level }));
    expect(sent[0].d - s.dist).toBeGreaterThan(80);
    // Steer away while they are far off, and change the number (more bikes, more lanes): they stay put.
    const away = s.lead > s.roadLeft ? -1 : 1;
    tick([{ type: 'lane', dir: away }]);
    ride(0.5);
    expect(s.lead).not.toBe(placed[0].lane);
    tick([UP]);
    ride(0.3);
    expect(s.factors.length).toBe(2); // 19 to 20 = 2² × 5: two lanes now
    until(() => sent[0].d - s.dist < 40, () => [], 10);
    expect(tut.stage).toBe('crash');
    const now = s.obstacles.filter((o) => placed.some((p) => p.id === o.id));
    expect(now.map((o) => ({ id: o.id, lane: o.lane, target: o.targetLane, d: o.d, level: o.level }))).toEqual(placed);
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

  it('swipes back to earlier cards and forward again up to the furthest; the smash row goes while it is not shown (Ed)', () => {
    const { s, tut, hud, walkTo, ride, goTo } = setup();
    walkTo('smash');
    const ahead = () => s.obstacles.filter((o) => o.d > s.dist).length;
    expect(ahead()).toBe(s.roadRight - s.roadLeft + 1);
    for (let i = 0; i < 3; i++) tut.nav(-1);
    ride(0.05);
    expect(tut.viewing).toBe('goal');
    expect(tut.stage).toBe('smash'); // still the furthest card
    expect(hud.view).toMatchObject({ html: CARDS.goal, index: 1, reached: 4, done: true, back: true, forward: true });
    expect(ahead()).toBe(0); // the row ahead is taken away while another card is read
    ride(8);
    expect(ahead()).toBe(0); // and none is sent
    tut.nav(-1);
    tut.nav(-1); // nothing before the first
    ride(0.05);
    expect(hud.view).toMatchObject({ html: CARDS.steer, index: 0, back: false, forward: true });
    expect(hud.glow).toBe(false); // looking back does not light the score again
    for (let i = 0; i < 4; i++) tut.nav(1);
    ride(0.05);
    expect(tut.viewing).toBe('smash');
    expect(ahead()).toBe(s.roadRight - s.roadLeft + 1); // back on it: a fresh row
    tut.nav(1); // the smash is not done: no further
    ride(0.05);
    expect(tut.viewing).toBe('smash');
    expect(hud.view).toMatchObject({ index: 4, done: false, forward: false });
    // Off the lone prime while reading back: back on the smash card it steers to 19 and sends nothing.
    tut.nav(-1);
    goTo(20);
    expect(tut.viewing).toBe('thirty');
    expect(ahead()).toBe(0);
    tut.nav(1);
    ride(0.05);
    expect(hud.shown).toContain('Go back to <b>19</b>');
    expect(ahead()).toBe(0);
  });

  it('takes the crash card’s numbers away when it is left, back or on, and sends again on return (Ed)', () => {
    const { s, tut, walkTo, ride, until } = setup();
    walkTo('crash');
    const bigger = () => s.obstacles.filter((o) => o.level > s.score && o.d > s.dist).length;
    expect(bigger()).toBe(s.factors.length);
    tut.nav(-1);
    ride(0.05);
    expect(bigger()).toBe(0);
    ride(5);
    expect(bigger()).toBe(0);
    tut.nav(1);
    ride(0.05);
    expect(bigger()).toBe(s.factors.length);
    until(() => tut.ready, () => [], 20);
    tut.nav(1);
    until(() => tut.stage === 'score', () => [], 0.2);
    expect(bigger()).toBe(0);
  });

  it('ticks the furthest card while an earlier one is shown, and lights the > on the way back to it', () => {
    const { tut, hud, walkTo, goTo, ride } = setup();
    walkTo('factors');
    tut.nav(-1);
    ride(0.05);
    goTo(30);
    expect(tut.viewing).toBe('goal');
    expect(tut.ready).toBe(true);
    tut.nav(1);
    ride(0.05);
    expect(hud.view).toMatchObject({ html: CARDS.factors, index: 2, done: true, forward: true });
    tut.nav(1);
    ride(0.05);
    expect(tut.stage).toBe('thirty');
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
    expect(hud.shown).toBe('');
  });

  it('closes at once when the last card is swiped on (question 516), and fades as before if the player just rides', () => {
    const { s, tut, hud, walkTo, isOver, ride, until } = setup();
    walkTo('luck');
    until(() => s.score === 2 && s.peak === 2, () => [], 2); // the run reset to 2
    expect(hud.view).toMatchObject({ index: 8, done: false, forward: true });
    ride(1);
    expect(isOver()).toBe(false);
    tut.nav(1);
    ride(0.05);
    expect(isOver()).toBe(true);
    expect(tut.stage).toBe('done');
    expect(hud.shown).toBe('');
    expect(hud.closed).toBe(true); // slid away, not faded
    expect(s.score).toBe(2);
    const other = setup();
    other.walkTo('luck');
    other.goTo(8);
    expect(other.isOver()).toBe(true);
    expect(other.hud.closed).toBe(false); // faded once the number passed 7
  });

  it('shows the equation on the two factorisation cards only, by the card shown (question 518)', () => {
    const { tut, walkTo, ride, until, isOver, s } = setup();
    expect(tut.equation).toBe(false); // steer
    walkTo('goal');
    expect(tut.equation).toBe(false);
    walkTo('factors');
    expect(tut.equation).toBe(true);
    walkTo('thirty');
    expect(tut.equation).toBe(true);
    walkTo('smash');
    expect(tut.equation).toBe(false);
    tut.nav(-1); // back to 30 = 5 × 3 × 2
    ride(0.05);
    expect(tut.viewing).toBe('thirty');
    expect(tut.equation).toBe(true);
    tut.nav(-1);
    tut.nav(-1); // back past the factorisation card to the speed card
    ride(0.05);
    expect(tut.viewing).toBe('goal');
    expect(tut.equation).toBe(false);
    for (let i = 0; i < 3; i++) tut.nav(1);
    ride(0.05);
    expect(tut.viewing).toBe('smash');
    expect(tut.equation).toBe(false);
    walkTo('luck');
    until(() => s.peak === 2, () => [], 2);
    tut.nav(1); // closed
    ride(0.05);
    expect(isOver()).toBe(true);
    expect(tut.equation).toBe(false);
  });

  it('keeps sending rows of 2s and 3s while the smash card is up, after the first is smashed (Ed)', () => {
    const { s, tut, walkTo, until, ride, log } = setup();
    walkTo('smash');
    until(() => tut.ready);
    const smashed = () => log.filter((e) => e.type === 'smash').length;
    const ahead = () => s.obstacles.filter((o) => (o.level === 2 || o.level === 3) && o.d > s.dist).length;
    ride(0.05);
    expect(ahead()).toBe(s.roadRight - s.roadLeft + 1); // another row at once
    const first = smashed();
    ride(15);
    expect(tut.stage).toBe('smash'); // still waiting to be swiped on
    expect(smashed()).toBeGreaterThan(first + 1); // more rows came, and were smashed
    expect(ahead()).toBeGreaterThan(0); // and another is on its way
  });

  it('keeps sending bigger numbers while the crash card is up, and takes them away for the last card (Ed)', () => {
    const { s, tut, walkTo, until, ride, log } = setup();
    walkTo('crash');
    until(() => tut.ready, () => [], 20);
    const hits = () => log.filter((e) => e.type === 'hit').length;
    const before = hits();
    const bigger = () => s.obstacles.filter((o) => o.level > s.score && !o.passed && o.d > s.dist).length;
    ride(0.05);
    expect(bigger()).toBe(s.factors.length); // another set at once
    until(() => hits() > before, () => [], 20); // and they hit
    expect(tut.stage).toBe('crash');
    until(() => s.alive && s.leap <= 0, () => [], 6);
    ride(0.5);
    expect(bigger()).toBe(s.factors.length); // still sending
    tut.nav(1);
    until(() => tut.stage === 'score', () => [], 0.2);
    expect(bigger()).toBe(0);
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
    until(() => hud.shown.includes('<b>30</b>'), () => [], 1);
    walkTo('luck');
    until(isOver, () => (s.cooldown <= 0 && !s.queued ? [UP] : []), 10);
    expect(tut.stage).toBe('done');
  });
});

/** Ed, 2026-12-09: the pause screen's lit Tutorial button ends the tutorial, as its last card's close does. */
describe('ending the tutorial from the pause screen (quit)', () => {
  it('on the first card: the number back to the start, the run handed over, the card slid away and the glow gone', () => {
    const { s, t, hud, tut, tick, goTo, isOver } = setup(3);
    goTo(5);
    expect(tut.stage).toBe('steer');
    tut.quit();
    for (let i = 0; i < 120 && !isOver(); i++) tick();
    expect(isOver()).toBe(true);
    expect(tut.stage).toBe('done');
    expect(tut.takeHandOver()).toBe(true);
    expect(s.score).toBe(Math.floor(t.startScore));
    expect(s.peak).toBe(s.score);
    expect(hud.closed).toBe(true);
    expect(hud.view).toBeNull();
    expect(hud.glow).toBe(false);
  });

  it('on the last card after its reset: closes at once without resetting again', () => {
    const { s, tut, tick, walkTo, until, isOver } = setup(5);
    walkTo('luck');
    until(() => s.score > 2 && tut.takeHandOver() === false, () => (s.cooldown <= 0 && !s.queued && s.score < 4 ? [UP] : []), 10);
    const n = s.score;
    tut.quit();
    tick();
    expect(isOver()).toBe(true);
    expect(tut.takeHandOver()).toBe(false);
    expect(s.score).toBe(n);
  });
});
