import { describe, expect, it } from 'vitest';
import { targetSpeed } from '../src/sim/sim';
import { tuning as defaultTuning } from '../src/sim/tuning';
import {
  BarClock,
  bpmOnCurve,
  defaultBassTone,
  defaultMusicSettings,
  nextGear,
  numberOfSpeed,
  parseMusicSettings,
  planBar,
  speedOfNumber,
  stepTime,
  switchSpeedOf,
  targetBpm,
} from '../src/audio/tempo';

describe('speed and number', () => {
  it('matches the rules: 2 rides at 28, 1,000 at 65', () => {
    expect(speedOfNumber(2)).toBeCloseTo(28, 6);
    expect(speedOfNumber(1000)).toBeCloseTo(65, 6);
  });

  it('is the same law as the game\'s city (targetSpeed, up to where hyperspace\'s own speed takes over)', () => {
    for (const n of [2, 3, 30, 360, 1000, 1e6, 1e9, 9.99e9]) expect(speedOfNumber(n)).toBeCloseTo(targetSpeed(n, defaultTuning), 6);
  });

  it('turns back: number of speed of number is the number', () => {
    for (const n of [2, 7, 360, 12345, 1e6, 1e12]) expect(numberOfSpeed(speedOfNumber(n)) / n).toBeCloseTo(1, 9);
  });

  it('100 m/s is about the number 2.2 million (360,000 before rules 25 flattened the top)', () => {
    const n = numberOfSpeed(100);
    expect(n).toBeGreaterThan(2_000_000);
    expect(n).toBeLessThan(2_400_000);
  });

  it('never gives a number below 2', () => {
    expect(numberOfSpeed(10)).toBe(2);
  });
});

describe('tempo curve', () => {
  const pts = [
    { speed: 28, bpm: 108 },
    { speed: 64, bpm: 120 },
    { speed: 100, bpm: 132 },
  ];
  it('passes through its points and is linear between them', () => {
    expect(bpmOnCurve(pts, 28)).toBe(108);
    expect(bpmOnCurve(pts, 100)).toBe(132);
    expect(bpmOnCurve(pts, 46)).toBeCloseTo(114, 9);
  });
  it('is flat beyond its ends', () => {
    expect(bpmOnCurve(pts, 0)).toBe(108);
    expect(bpmOnCurve(pts, 500)).toBe(132);
  });
  it('does not care about the order of the points', () => {
    expect(bpmOnCurve([pts[2], pts[0], pts[1]], 46)).toBeCloseTo(114, 9);
  });
  it('by default the drum & bass keeps the synthwave\'s tempo: nothing jumps at the switch (Ed)', () => {
    const s = defaultMusicSettings();
    expect(s.dnbTempo).toBe('same');
    for (const v of [40, 51.29, 60, 106.25, 200]) expect(targetBpm(s, v, 'dnb')).toBe(targetBpm(s, v, 'synth'));
  });
  it('starts at today\'s 108, and with its own tempo puts drum & bass in 170 to 176', () => {
    const s = { ...defaultMusicSettings(), dnbTempo: 'own' as const };
    expect(targetBpm(s, 28, 'synth')).toBe(108);
    for (const v of [51.29, 60, 80, 130, 200]) {
      expect(targetBpm(s, v, 'dnb')).toBeGreaterThanOrEqual(170);
      expect(targetBpm(s, v, 'dnb')).toBeLessThanOrEqual(176);
    }
  });
  it('by default changes gear at the number 100 (Ed), about 51 m/s', () => {
    const s = defaultMusicSettings();
    expect(s.switchUnit).toBe('number');
    expect(switchSpeedOf(s)).toBeCloseTo(51.29, 1);
  });
  it('reads the bass tone, keeping each control in its range; "as made" is the bass as it was built', () => {
    expect(defaultBassTone()).toEqual({ bright: 1, resonance: 9, drive: 5, sub: 1, width: 16 });
    const t = parseMusicSettings(JSON.stringify({ bassTone: { bright: 2, resonance: 99, drive: 'x', sub: 0, width: 30 } })).bassTone;
    expect(t).toEqual({ ...defaultMusicSettings().bassTone, bright: 2, sub: 0, width: 30 });
  });
  it('reads part levels, keeping each within 0 to 2', () => {
    const m = parseMusicSettings(JSON.stringify({ mix: { drums: 0.5, bass: 9, lead: -1, chords: 0 } })).mix;
    expect(m).toEqual({ ...defaultMusicSettings().mix, drums: 0.5, chords: 0 });
  });
  it('by default the synth tempo only rises with speed', () => {
    const s = defaultMusicSettings();
    let last = 0;
    for (let v = 20; v <= 140; v += 2) {
      const b = targetBpm(s, v, 'synth');
      expect(b).toBeGreaterThanOrEqual(last);
      last = b;
    }
  });
});

describe('the gear switch', () => {
  it('goes up at the switch speed and comes down only below it by the hysteresis', () => {
    let g = nextGear('synth', 99.9, 100, 6);
    expect(g).toBe('synth');
    g = nextGear(g, 100, 100, 6);
    expect(g).toBe('dnb');
    g = nextGear(g, 96, 100, 6);
    expect(g).toBe('dnb');
    g = nextGear(g, 93.9, 100, 6);
    expect(g).toBe('synth');
  });
  it('does not flap when the speed wobbles round the switch', () => {
    let g: 'synth' | 'dnb' = 'synth';
    let changes = 0;
    for (let i = 0; i < 200; i++) {
      const v = 100 + 2 * Math.sin(i);
      const n = nextGear(g, v, 100, 6);
      if (n !== g) changes++;
      g = n;
    }
    expect(changes).toBe(1);
  });
  it('reads the switch point in m/s or as a number', () => {
    expect(switchSpeedOf({ ...defaultMusicSettings(), switchAt: 100, switchUnit: 'speed' })).toBe(100);
    expect(switchSpeedOf({ ...defaultMusicSettings(), switchAt: 1000, switchUnit: 'number' })).toBeCloseTo(65, 6);
  });
});

describe('tempo changes on beat boundaries', () => {
  it('a bar is four beats laid end to end, each with one tempo', () => {
    const p = planBar(10, 108, 120, 3);
    for (let b = 0; b < 3; b++) expect(p.beats[b + 1]).toBeCloseTo(p.beats[b] + 4 * p.stepLen[b], 12);
    expect(p.end).toBeCloseTo(p.beats[3] + 4 * p.stepLen[3], 12);
    expect(p.beats[0]).toBe(10);
  });
  it('moves the tempo at most the limit per beat, and lands on the target', () => {
    const p = planBar(0, 108, 120, 3);
    expect(p.bpms).toEqual([111, 114, 117, 120]);
    const q = planBar(0, 120, 119, 3);
    expect(q.bpms).toEqual([119, 119, 119, 119]);
  });
  it('can jump straight to the new tempo on the downbeat (the drop)', () => {
    const p = planBar(0, 130, 172, 3, true);
    expect(p.bpms).toEqual([172, 172, 172, 172]);
  });
  it('places sixteenths inside their beat', () => {
    const p = planBar(2, 100, 120, 5);
    expect(stepTime(p, 0)).toBe(2);
    expect(stepTime(p, 4)).toBeCloseTo(p.beats[1], 12);
    expect(stepTime(p, 6)).toBeCloseTo(p.beats[1] + 2 * p.stepLen[1], 12);
    expect(stepTime(p, 16)).toBeCloseTo(p.end, 12);
    expect(stepTime(p, 2.5)).toBeCloseTo(2 + 2.5 * p.stepLen[0], 12);
  });
  it('the clock hands out each bar once, each starting where the last ended, whatever the tempo does', () => {
    const clock = new BarClock(1, 108);
    let end = 1;
    const targets = [108, 140, 90, 172, 172, 60, 200];
    for (let i = 0; i < targets.length; i++) {
      const bar = clock.next(targets[i], 3, i === 3);
      expect(bar.index).toBe(i);
      expect(bar.beats[0]).toBeCloseTo(end, 12);
      for (let s = 1; s <= 16; s++) expect(stepTime(bar, s)).toBeGreaterThan(stepTime(bar, s - 1));
      end = bar.end;
    }
  });
  it('no step is ever shorter than the fastest tempo allows', () => {
    const clock = new BarClock(0, 108);
    for (let i = 0; i < 50; i++) {
      const bar = clock.next(i % 2 ? 300 : 20, 3);
      for (const len of bar.stepLen) expect(len).toBeGreaterThanOrEqual(60 / 240 / 4 - 1e-12);
    }
  });
});

describe('settings', () => {
  it('the defaults are Ed\'s settings from the lab, with the drum & bass at the synthwave\'s tempo (2026-12-06)', () => {
    // His third paste, with his mix and bass tone.
    const ed = {
      synth: [{ speed: 28, bpm: 108 }, { speed: 53.4, bpm: 141 }, { speed: 107.19, bpm: 167.5 }],
      dnb: [{ speed: 51.29, bpm: 170 }, { speed: 65, bpm: 172 }, { speed: 106.25, bpm: 175 }],
      dnbOn: true, dnbTempo: 'same', switchAt: 100, switchUnit: 'number', hysteresis: 0, transition: 'drop',
      crossfadeBars: 1, style: 'liquid', bpmStep: 4.5,
      mix: { drums: 1, bass: 0.7, chords: 1, lead: 0.8, fx: 1 },
      bassTone: { bright: 0.8, resonance: 6, drive: 4, sub: 1.25, width: 20 },
      note: 'switch at the number 100 (51.3 m/s); Liquid',
    };
    expect(parseMusicSettings(JSON.stringify(ed))).toEqual(defaultMusicSettings());
  });
  it('reads back what it writes', () => {
    const s = defaultMusicSettings();
    s.style = 'neuro';
    s.switchAt = 90;
    expect(parseMusicSettings(JSON.stringify(s))).toEqual(s);
  });
  it('falls back to the defaults for anything broken', () => {
    expect(parseMusicSettings('not json')).toEqual(defaultMusicSettings());
    const bad = parseMusicSettings(JSON.stringify({ style: 'polka', switchAt: -4, synth: 'x', crossfadeBars: 99 }));
    expect(bad.style).toBe(defaultMusicSettings().style);
    expect(bad.switchAt).toBe(defaultMusicSettings().switchAt);
    expect(bad.synth).toEqual(defaultMusicSettings().synth);
    expect(bad.crossfadeBars).toBeLessThanOrEqual(8);
  });
});
