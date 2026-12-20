import { describe, expect, it } from 'vitest';
import { LADDER_TIMING as T, ladderFor, QualityLadder, startLevel } from '../src/render/qualityLadder';
import { forgetFailedClimbs, qualityKey, readFailedClimbs, readRemembered, remember, rememberedStart, rememberFailedClimb } from '../src/render/qualityMemory';

// After the laptop's report 4 (issue #494, 2026-12-15): on Intel graphics every visit started at the top of the ladder and
// took about 27 s and 7 steps to reach 0.6x. A device starts at the level it last held, keyed by its renderer and screen.
const memoryStore = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

describe('the quality level a device last held, remembered', () => {
  const levels = ladderFor(1.5);
  const usual = startLevel(levels, 1.5, 3);

  it('starts there when it is below the usual start; never above the usual start; the usual start when none', () => {
    expect(levels[usual]).toEqual({ ratio: 1.5, quality: 3 });
    expect(rememberedStart(levels, { ratio: 0.6, quality: 0, liteBloom: true }, usual)).toBe(0);
    expect(rememberedStart(levels, { ratio: 1, quality: 0, liteBloom: true }, usual)).toBe(3);
    // (a remembered level above where this device would start does not raise it: a phone stays at 1.5x)
    expect(rememberedStart(ladderFor(3), { ratio: 2, quality: 3 }, startLevel(ladderFor(3), 1.5, 3))).toBe(startLevel(ladderFor(3), 1.5, 3));
    expect(rememberedStart(levels, null, usual)).toBe(usual);
    // (a level not on this ladder, from an older build: the usual start)
    expect(rememberedStart(levels, { ratio: 0.5, quality: 0, liteBloom: true }, usual)).toBe(usual);
  });

  it('maps a light-bloom level remembered on an iPhone to the same level with the full bloom (question 710)', () => {
    const apple = ladderFor(3, 402 * 874, false);
    const start = startLevel(apple, 1.5, 3);
    expect(apple[start]).toEqual({ ratio: 1.5, quality: 3 });
    const at = (l: { ratio: number; quality: number; liteBloom?: boolean }) => apple[rememberedStart(apple, l, start)];
    expect(at({ ratio: 1.5, quality: 3, liteBloom: true })).toEqual({ ratio: 1.5, quality: 3 });
    expect(at({ ratio: 1.5, quality: 2, liteBloom: true })).toEqual({ ratio: 1.5, quality: 2 });
    expect(at({ ratio: 1.5, quality: 1, liteBloom: true })).toEqual({ ratio: 1.5, quality: 1 });
    expect(at({ ratio: 1, quality: 0, liteBloom: true })).toEqual({ ratio: 1, quality: 0 });
    // (a full-bloom level as before; and elsewhere a light-bloom level is still its own)
    expect(at({ ratio: 1.5, quality: 2 })).toEqual({ ratio: 1.5, quality: 2 });
    expect(levels[rememberedStart(levels, { ratio: 1.5, quality: 3, liteBloom: true }, usual)]).toEqual({ ratio: 1.5, quality: 3, liteBloom: true });
  });

  it('keys it by the renderer and the screen, so another GPU or monitor starts afresh', () => {
    const intel = qualityKey('ANGLE (Intel, Intel(R) UHD Graphics)', 2560, 1440, 1.5);
    expect(qualityKey('ANGLE (Intel, Intel(R) UHD Graphics)', 2560, 1440, 1.5)).toBe(intel);
    expect(qualityKey('ANGLE (NVIDIA, GeForce RTX 4060 Laptop GPU)', 2560, 1440, 1.5)).not.toBe(intel);
    expect(qualityKey('ANGLE (Intel, Intel(R) UHD Graphics)', 2880, 1800, 2)).not.toBe(intel);
  });

  it('reads back what was written, and anything unreadable or refused as none', () => {
    const s = memoryStore();
    remember('k', { ratio: 0.6, quality: 0, liteBloom: true }, s);
    expect(readRemembered('k', s)).toEqual({ ratio: 0.6, quality: 0, liteBloom: true });
    remember('k', { ratio: 1.5, quality: 3 }, s);
    expect(readRemembered('k', s)).toEqual({ ratio: 1.5, quality: 3 });
    expect(readRemembered('none', s)).toBeNull();
    s.m.set('bad', '{not json');
    expect(readRemembered('bad', s)).toBeNull();
    s.m.set('odd', '{"ratio":"x"}');
    expect(readRemembered('odd', s)).toBeNull();
    const refusing = { getItem: () => { throw new Error('SecurityError'); }, setItem: () => { throw new Error('QuotaExceededError'); } };
    expect(() => remember('k', { ratio: 1, quality: 0 }, refusing)).not.toThrow();
    expect(readRemembered('k', refusing)).toBeNull();
    expect(readRemembered('k', null)).toBeNull();
  });

  it('a level counts as held after heldFor of judged frames there, and not before; a change starts it again', () => {
    const l = new QualityLadder(levels, 0);
    let now = 0;
    // (50 frames a second: neither slow enough to step down nor smooth enough to step up, so it stays and is held)
    while (now < T.heldFor - 100) { now += 20; l.sample(now, 20); }
    expect(l.heldNow).toBe(false);
    while (now < T.heldFor + 200) { now += 20; l.sample(now, 20); }
    expect(l.level).toBe(0);
    expect(l.heldNow).toBe(true);
    // (faster now, it steps up after its smooth stretch: the new level is not held yet)
    while (l.level === 0 && now < 60000) { now += 16; l.sample(now, 16); }
    expect(l.level).toBe(1);
    expect(l.heldNow).toBe(false);
  });

  it('from the remembered 0.6x, a device that is now fast climbs back as before', () => {
    const l = new QualityLadder(levels, rememberedStart(levels, { ratio: 0.6, quality: 0, liteBloom: true }, usual));
    let now = 0;
    const ups: number[] = [];
    while (now < 60000) { now += 16; const c = l.sample(now, 16); if (c) ups.push(c.to); }
    expect(ups.slice(0, 3)).toEqual([1, 2, 3]);
  });
});

describe('failed climbs, remembered per level per device (question 682)', () => {
  const levels = ladderFor(2);
  const key = qualityKey('Intel UHD', 1440, 900, 2);

  it('counts each failed climb under the same key, forgets a level once it is held, and ignores what it cannot read', () => {
    const s = memoryStore();
    expect(readFailedClimbs(key, levels, s)).toEqual(levels.map(() => 0));
    rememberFailedClimb(key, levels[4], s);
    rememberFailedClimb(key, levels[4], s);
    rememberFailedClimb(key, levels[5], s);
    const fails = readFailedClimbs(key, levels, s);
    expect(fails[4]).toBe(2);
    expect(fails[5]).toBe(1);
    // (kept beside the level held, which still reads as before)
    remember(key, levels[3], s);
    expect(readRemembered(key, s)).toEqual(levels[3]);
    forgetFailedClimbs(key, levels[4], s);
    expect(readFailedClimbs(key, levels, s)[4]).toBe(0);
    // another screen starts afresh
    expect(readFailedClimbs(qualityKey('Intel UHD', 2560, 1440, 1), levels, s)).toEqual(levels.map(() => 0));
    s.setItem(`${key}|climbs`, 'not json');
    expect(readFailedClimbs(key, levels, s)).toEqual(levels.map(() => 0));
    expect(readFailedClimbs(key, levels, null)).toEqual(levels.map(() => 0));
  });

  it('holds back the next visit\'s first try at that level', () => {
    const s = memoryStore();
    rememberFailedClimb(key, levels[4], s);
    rememberFailedClimb(key, levels[4], s);
    const l = new QualityLadder(levels, 3, T, readFailedClimbs(key, levels, s));
    expect(l.retryTime(4)).toBe(T.backOffMs * 2);
    expect(l.retryTime(5)).toBe(-Infinity);
  });
});
