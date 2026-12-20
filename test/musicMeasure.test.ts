// The music lab's measures (src/audio/musicMeasure.ts; Ed, 2026-12-20, question 706) and its switches
// (src/audio/musicVar.ts): pure, so checked here on made-up signals and traces.
import { describe, expect, it } from 'vitest';
import { bandBalance, barPrints, clashes, harshOver, levelSteps, loudnessRange, melodicVariety, repetition } from '../src/audio/musicMeasure';
import { MUSIC_VAR, MUSIC_VARIATIONS, musicVar, setMusicVars, type MusicTraceLog } from '../src/audio/musicVar';

const RATE = 8000;
const tone = (hz: number, seconds: number, level = 0.5) => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => level * Math.sin((2 * Math.PI * hz * i) / RATE));

describe('the music lab: band balance', () => {
  it('puts a tone in its band', () => {
    const b = bandBalance(tone(100, 1), RATE, 1024);
    expect(b[1]).toBeGreaterThan(-0.5); // bass, 60 to 250 Hz: nearly all of it
    expect(b[3]).toBeLessThan(-30);
    const hi = bandBalance(tone(3000, 1), RATE, 1024);
    expect(hi[3]).toBeGreaterThan(-0.5);
  });
});

describe('the music lab: repetition', () => {
  it('finds a loop: two different bars, then the same two again', () => {
    const bar = 0.5;
    const a = tone(220, bar), b = tone(330, bar);
    const x = new Float32Array(a.length * 6);
    [a, b, a, b, a, b].forEach((s, i) => x.set(s, i * a.length));
    const bars = [0, 1, 2, 3, 4, 5].map((i): [number, number] => [i * bar, (i + 1) * bar]);
    const r = repetition(barPrints(x, RATE, bars, 256), bars, 0.06);
    expect(r.repeated).toBeCloseTo(4 / 6);
    expect(r.loop).toBe(2);
    expect(r.longestNothingNew).toBeCloseTo(2);
  });
  it('calls different bars new', () => {
    const bar = 0.5;
    const hzs = [220, 247, 262, 294, 330, 349];
    const x = new Float32Array(Math.round(bar * RATE) * hzs.length);
    hzs.forEach((h, i) => x.set(tone(h, bar), i * Math.round(bar * RATE)));
    const bars = hzs.map((_, i): [number, number] => [i * bar, (i + 1) * bar]);
    expect(repetition(barPrints(x, RATE, bars, 256), bars, 0.06).repeated).toBe(0);
  });
});

describe('the music lab: clashes', () => {
  const Em = [4, 7, 11];
  const G = [7, 11, 2];
  const F = [5, 9, 0];
  it('a melody note a semitone above a chord note clashes (C over Em, C over G), a seventh below does not (E over F)', () => {
    expect(harshOver(0, Em)).toBe(true);
    expect(harshOver(0, G)).toBe(true);
    expect(harshOver(4, F)).toBe(false);
    expect(harshOver(9, F)).toBe(false);
  });
  it('counts the seconds of clashing melody, and layers on different chords', () => {
    const log: MusicTraceLog = {
      bars: [
        { t: 0, end: 2, bpm: 120, gear: 'synth', hyper: 'off', ground: Em, hyperChord: null },
        { t: 2, end: 4, bpm: 120, gear: 'synth', hyper: 'in1', ground: Em, hyperChord: [9, 0, 4] },
        { t: 4, end: 6, bpm: 120, gear: 'synth', hyper: 'in2', ground: F, hyperChord: [9, 0, 4] },
      ],
      notes: [
        { t: 0.5, dur: 0.5, midi: 72, part: 'hook' }, // C over Em: clashes
        { t: 1, dur: 0.5, midi: 71, part: 'hook' }, // B over Em: fine
        { t: 4.5, dur: 1, midi: 64, part: 'hook' }, // E over F: fine
      ],
    };
    const c = clashes(log, 1);
    expect(c.notes).toBe(3);
    expect(c.harshPerMin).toBeCloseTo(0.5);
    expect(c.worst[0][0]).toBe('C over Em');
    // Em under Am shares one note (E): a crossing on different chords; F under Am shares two (A, C): relatives
    expect(c.layerClashPerMin).toBeCloseTo(2);
  });
  it('counts distinct bars of melody', () => {
    const log: MusicTraceLog = {
      bars: [0, 1, 2].map((i) => ({ t: i, end: i + 1, bpm: 240, gear: 'synth' as const, hyper: 'off', ground: [9, 0, 4], hyperChord: null })),
      notes: [{ t: 0, dur: 0.2, midi: 69, part: 'hook' }, { t: 1, dur: 0.2, midi: 69, part: 'hook' }, { t: 2.5, dur: 0.2, midi: 72, part: 'hook' }],
    };
    expect(melodicVariety(log, 1)).toEqual({ barsWithMelody: 3, distinct: 2, distinctPerMin: 2 });
  });
});

describe('the music lab: level', () => {
  it('finds the largest step from one second to the next, and the range', () => {
    const m = [...Array(30).fill(-20), ...Array(30).fill(-14)];
    expect(levelSteps(m)).toBeCloseTo(6);
    expect(loudnessRange(Array(100).fill(-15))).toBeCloseTo(0);
  });
});

describe('the music’s variations (?musicvar=)', () => {
  it('are all off unless asked for, and only known names turn on', () => {
    expect(MUSIC_VAR.on.size).toBe(0);
    expect(MUSIC_VARIATIONS.length).toBeGreaterThan(0);
    const name = MUSIC_VARIATIONS[0].name;
    expect(musicVar(name)).toBe(false);
    expect(setMusicVars(`${name.toUpperCase()},nonsense`)).toEqual([name]);
    expect(musicVar(name)).toBe(true);
    setMusicVars(null);
    expect(musicVar(name)).toBe(false);
  });
});

describe('?musicvar=starfit: the starfield lead’s climbs off the minor ninths, within Ed’s rules', () => {
  it('keeps every phrase’s rhythm and first note, its steps of one or two, its last on the chord and higher than the last phrase’s (the fourth resolving down onto the root), and holds clashing notes no longer', async () => {
    const { generatedPhrase } = await import('../src/audio/starLead');
    const { MODE_PITCHES, MODE_SECTIONS } = await import('../src/audio/harmony');
    const pcs = MODE_PITCHES.minor;
    const clash = (section: number, slot: number, notes: [number, number, number][]) => {
      const c = MODE_SECTIONS.minor[section].chords[slot * 2];
      return notes.reduce((a, [, l, d], i) => a + (i > 0 && i < 3 && c.tones.some((t) => (((pcs[((d % 7) + 7) % 7] - (c.root + t)) % 12) + 12) % 12 === 1) ? l : 0), 0);
    };
    let before = 0, after = 0;
    for (let seed = 1; seed <= 60; seed++) for (const section of [0, 1]) for (let slot = 0; slot < 4; slot++) {
      setMusicVars(null);
      const a = generatedPhrase(seed, seed % 7, section, slot, 0, 'minor') as [number, number, number][];
      setMusicVars('starfit');
      const b = generatedPhrase(seed, seed % 7, section, slot, 0, 'minor') as [number, number, number][];
      setMusicVars(null);
      expect(b.map((n) => n[0])).toEqual(a.map((n) => n[0]));
      expect(b[0][2]).toBe(a[0][2]);
      const c = MODE_SECTIONS.minor[section].chords[slot * 2];
      expect(c.tones.map((t) => (c.root + t) % 12)).toContain(pcs[((b[3][2] % 7) + 7) % 7]);
      if (slot === 3) {
        expect(pcs[((b[3][2] % 7) + 7) % 7]).toBe(c.root % 12);
        expect(b[3][2]).toBeLessThan(b[2][2]);
      }
      if (slot > 0 && slot < 3) {
        setMusicVars('starfit');
        const prev = generatedPhrase(seed, seed % 7, section, slot - 1, 0, 'minor') as [number, number, number][];
        setMusicVars(null);
        expect(b[3][2]).toBeGreaterThan(prev[3][2]);
      }
      for (let i = 1; i < (slot === 3 ? 3 : 4); i++) expect([1, 2]).toContain(b[i][2] - b[i - 1][2]);
      const ca = clash(section, slot, a), cb = clash(section, slot, b);
      expect(cb).toBeLessThanOrEqual(ca);
      before += ca;
      after += cb;
    }
    expect(after).toBeLessThan(before);
  });
});
