import { describe, expect, it } from 'vitest';
import { AHEAD_EASE, BASE_AHEAD, Lookahead, MAX_AHEAD } from '../src/audio/scheduler';
import { AudioWatchdog, type WatchedAudio } from '../src/audio/watchdog';
import { BarClock } from '../src/audio/tempo';

describe('the music look-ahead (src/audio/scheduler.ts)', () => {
  it('stays at 0.35 s while the ticks come every 60 ms', () => {
    const l = new Lookahead();
    for (let i = 0; i < 100; i++) expect(l.tick(i * 0.06)).toBeCloseTo(BASE_AHEAD);
  });

  it('grows to 1.5 times a long tick, at most 2 s, and eases back at 0.1 s a second', () => {
    const l = new Lookahead();
    l.tick(0);
    expect(l.tick(0.8)).toBeCloseTo(1.2);
    expect(l.tick(2.3)).toBeCloseTo(MAX_AHEAD); // (a 1.5 s stall: 2.25, held to 2)
    let t = 2.3;
    for (let i = 0; i < 50; i++) l.tick((t += 0.1));
    expect(l.stats.ahead).toBeCloseTo(MAX_AHEAD - 5 * AHEAD_EASE, 5);
    for (let i = 0; i < 400; i++) l.tick((t += 0.1));
    expect(l.stats.ahead).toBeCloseTo(BASE_AHEAD);
    expect(l.stats.worstTick).toBeCloseTo(1.5);
  });

  it('keeps to 0.35 s when growing is switched off', () => {
    const l = new Lookahead();
    l.grows = false;
    l.tick(0);
    expect(l.tick(1.5)).toBeCloseTo(BASE_AHEAD);
  });

  it('does not count the time paused as a stall', () => {
    const l = new Lookahead();
    l.tick(0);
    l.rest();
    expect(l.tick(30)).toBeCloseTo(BASE_AHEAD);
  });

  it('holds a late bar (moved on, counted, the gap kept) and re-syncs only past 2 s', () => {
    const l = new Lookahead();
    expect(l.lateness(10.5, 10)).toEqual({ shift: 0, resync: false });
    const held = l.lateness(10, 10.4);
    expect(held.resync).toBe(false);
    expect(held.shift).toBeCloseTo(0.41);
    const jump = l.lateness(10, 15);
    expect(jump.resync).toBe(true);
    expect(l.stats.late).toBe(1);
    expect(l.stats.resyncs).toBe(1);
    expect(l.stats.gap).toBeCloseTo(0.41 + 5.01);
  });

  it('a held bar keeps its whole length: the bar clock just moves on', () => {
    const clock = new BarClock(0, 120);
    const first = clock.next(120, 4);
    expect(first.end).toBeCloseTo(2);
    clock.shift(0.5);
    const second = clock.next(120, 4);
    expect(second.beats[0]).toBeCloseTo(2.5);
    expect(second.end - second.beats[0]).toBeCloseTo(2);
  });
});

/** A context and output that stand in for Web Audio: `level` and `nan` set what the analyser reads. */
function fakeAudio() {
  const probe = { level: 0.1, nan: false };
  const listeners: (() => void)[] = [];
  let resumes = 0;
  const ctx = {
    state: 'running' as string,
    currentTime: 0,
    addEventListener: (_: string, f: () => void) => listeners.push(f),
    resume: () => {
      resumes++;
      return Promise.resolve();
    },
    createAnalyser: () => ({
      fftSize: 2048,
      getFloatTimeDomainData: (buf: Float32Array) => buf.fill(probe.nan ? NaN : probe.level),
    }),
  };
  const node = () => ({ connect: () => {}, disconnect: () => {} });
  return { probe, ctx, node, listeners, resumes: () => resumes };
}

describe('the audio watchdog (src/audio/watchdog.ts)', () => {
  const setup = () => {
    const a = fakeAudio();
    const watched = { ctx: a.ctx, music: a.node(), sfx: a.node(), musicExpected: true, wanted: true };
    const mends: string[] = [];
    const dog = new AudioWatchdog(
      () => watched as unknown as WatchedAudio,
      (m) => mends.push(m),
    );
    return { a, watched, mends, dog };
  };

  it('leaves playing music alone', () => {
    const { dog, mends } = setup();
    for (let i = 0; i < 10; i++) dog.check();
    expect(mends).toEqual([]);
  });

  it('rebuilds music silent for 3 s while it should be heard, but not while it should not', () => {
    const { a, dog, mends, watched } = setup();
    dog.check(); // (hooks its probes)
    a.probe.level = 0;
    watched.musicExpected = false;
    for (let i = 0; i < 5; i++) dog.check();
    expect(mends).toEqual([]);
    watched.musicExpected = true;
    dog.check();
    dog.check();
    expect(mends).toEqual([]);
    dog.check();
    expect(mends).toEqual(['music-silent']);
  });

  it('rebuilds music with anything not a number in it at once', () => {
    const { a, dog, mends } = setup();
    dog.check();
    a.probe.nan = true;
    dog.check();
    expect(mends).toContain('music-nonfinite');
    expect(mends).toContain('sfx-nonfinite');
  });

  it('resumes a context the browser suspended, unless the game is paused', () => {
    const { a, dog, mends, watched } = setup();
    a.ctx.state = 'suspended';
    watched.wanted = false;
    dog.check();
    expect(a.resumes()).toBe(0);
    watched.wanted = true;
    dog.check();
    expect(a.resumes()).toBe(1);
    a.listeners.forEach((f) => f());
    expect(a.resumes()).toBe(2);
    expect(mends).toEqual(['resumed', 'resumed']);
  });
});

describe('the music drawn ahead (src/audio/ahead.ts)', async () => {
  const { inputsDiffer } = await import('../src/audio/ahead');
  const { defaultMusicSettings } = await import('../src/audio/tempo');
  const settings = defaultMusicSettings();
  const base = { synthBpm: 120, dnbBpm: 160, fast: false, energy: 0.5, hyper: false, star: false, voice: '', settings, flags: 'truetrue' };

  it('keeps a queued bar while what it hangs on is about the same', () => {
    expect(inputsDiffer(base, { ...base, synthBpm: 121.5, energy: 0.6 })).toBe(false);
    expect(inputsDiffer(base, { ...base, settings: JSON.parse(JSON.stringify(settings)) })).toBe(false);
  });

  it('draws it again for a new tempo, the switch, the energy, hyperspace, the starfield, a whisper line or new settings', () => {
    expect(inputsDiffer(base, { ...base, synthBpm: 122 })).toBe(true);
    expect(inputsDiffer(base, { ...base, dnbBpm: 157 })).toBe(true);
    expect(inputsDiffer(base, { ...base, fast: true })).toBe(true);
    expect(inputsDiffer(base, { ...base, energy: 0.7 })).toBe(true);
    expect(inputsDiffer(base, { ...base, hyper: true })).toBe(true);
    expect(inputsDiffer(base, { ...base, star: true })).toBe(true);
    expect(inputsDiffer(base, { ...base, voice: '12.30-17.80' })).toBe(true);
    expect(inputsDiffer(base, { ...base, settings: { ...settings, style: 'neuro' } })).toBe(true);
  });

  it('a bar clock taken back to where it was lays the same bars again', () => {
    const clock = new BarClock(1, 120);
    clock.next(130, 4);
    const saved = clock.save();
    const a = clock.next(140, 4);
    clock.restore(saved);
    const b = clock.next(140, 4);
    expect(b).toEqual(a);
  });
});
