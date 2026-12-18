import { describe, expect, it } from 'vitest';
import { decodeMelody, encodeMelody, gridOf, MELODY_HIGH, MELODY_LOW, mutate, notesOf, rerollEnding, rerollNotes, rerollRhythm, RHYTHMS, rng, rollMelody, rollOf, setNote, toHook, vary } from '../src/audio/melodyGen';
import { TRANCE_PROGRESSION } from '../src/audio/trance';

const A_MINOR = [9, 11, 0, 2, 4, 5, 7];
const many = (n: number) => Array.from({ length: n }, (_, i) => rollMelody(rng(1000 + i), (i % 11) / 10));

describe('the melody lab\'s generator (Ed, 2026-12-18: "We need a great, simple lead melody. Maybe you can make a generator for them that I can keep re-rolling")', () => {
  it('makes one short rhythm said again over each chord, in A minor, within the lead\'s range', () => {
    for (const m of many(300)) {
      const chords = notesOf(m);
      expect(chords).toHaveLength(TRANCE_PROGRESSION.length);
      const rhythm = JSON.stringify(chords[0].map(([s, l]) => [s, l]));
      for (const notes of chords) {
        // (the same rhythm over every chord: the hook is the rhythm)
        expect(JSON.stringify(notes.map(([s, l]) => [s, l]))).toBe(rhythm);
        let at = 0;
        for (const [s, l, n] of notes) {
          expect(s).toBeGreaterThanOrEqual(at);
          expect(s + l).toBeLessThanOrEqual(32);
          expect(l).toBeGreaterThanOrEqual(1);
          expect(l).toBeLessThanOrEqual(6);
          expect(n).toBeGreaterThanOrEqual(MELODY_LOW);
          expect(n).toBeLessThanOrEqual(MELODY_HIGH);
          expect(A_MINOR).toContain(n % 12);
          at = s + 1;
        }
      }
    }
  });

  it('starts and ends each saying on a note of its chord', () => {
    for (const m of many(200)) {
      notesOf(m).forEach((notes, c) => {
        const chord = TRANCE_PROGRESSION[c];
        const tones = chord.tones.map((t) => (chord.root + t) % 12);
        expect(tones).toContain(notes[0][2] % 12);
        expect(tones).toContain(notes[notes.length - 1][2] % 12);
      });
    }
  });

  it('is simple: a one-bar cell has at most eight notes, and a low density gives few', () => {
    for (const p of RHYTHMS) expect(p).toHaveLength(16);
    for (let i = 0; i < 100; i++) {
      const m = rollMelody(rng(i), 0, 1);
      expect(m.rhythm.length).toBeLessThanOrEqual(5);
      expect(rollMelody(rng(i), 1, 1).rhythm.length).toBeLessThanOrEqual(8);
    }
  });

  it('is the same melody again from the same seed', () => {
    expect(rollMelody(rng(7))).toEqual(rollMelody(rng(7)));
    expect(encodeMelody(rollMelody(rng(7)))).not.toBe(encodeMelody(rollMelody(rng(8))));
  });

  it('re-rolls a half and keeps the other: the notes, the rhythm, or only the ending', () => {
    for (const m of many(60)) {
      const r = rng(5);
      expect(rerollNotes(r, m).rhythm).toEqual(m.rhythm);
      const b = rerollRhythm(r, m, 0.5);
      expect(b.bars).toBe(m.bars);
      const kept = Math.min(b.shape.length, m.shape.length);
      expect(b.shape.slice(0, kept)).toEqual(m.shape.slice(0, kept));
      expect(b.shape).toHaveLength(b.rhythm.length);
      expect(b.twist).toHaveLength(b.rhythm.length);
      const e = rerollEnding(r, m);
      expect(e.rhythm).toEqual(m.rhythm);
      expect(e.shape).toEqual(m.shape);
      expect(e.anchors).toEqual(m.anchors);
    }
  });

  it('breeds six close variations ("more like this"), each different, each still a sound melody', () => {
    for (const m of many(60)) {
      const vs = vary(rng(3), m, 6);
      expect(vs).toHaveLength(6);
      const codes = vs.map(encodeMelody);
      expect(new Set(codes).size).toBe(6);
      expect(codes).not.toContain(encodeMelody(m));
      for (const v of vs) {
        expect(v.shape).toHaveLength(v.rhythm.length);
        expect(v.twist).toHaveLength(v.rhythm.length);
        expect(v.pin).toHaveLength(v.rhythm.length);
        // (close: its note count within two of the melody's)
        expect(Math.abs(v.rhythm.length - m.rhythm.length)).toBeLessThanOrEqual(2);
        for (const [, , n] of rollOf(v)) expect(n >= MELODY_LOW && n <= MELODY_HIGH).toBe(true);
      }
    }
    // (many small changes on end still leave a sound melody)
    let m = rollMelody(rng(1));
    const r = rng(2);
    for (let i = 0; i < 500; i++) {
      m = mutate(r, m);
      expect(m.rhythm.length).toBeGreaterThanOrEqual(1);
      expect(decodeMelody(encodeMelody(m))).toEqual(m);
    }
  });

  it('keeps as a short code that reads back the same, and refuses what is not one', () => {
    for (const m of many(100)) {
      const code = encodeMelody(m);
      expect(code.startsWith('nf1.')).toBe(true);
      expect(code.length).toBeLessThan(120);
      expect(decodeMelody(code)).toEqual(m);
      expect(decodeMelody(`  ${code}\n`)).toEqual(m);
    }
    for (const bad of ['', 'hello', 'nf1.3.0.0.1.0.0_0_0_0.0', 'nf1.1.05.0_1.11.0.0_0_0.0_1', 'nf1.1.50.0_1.11.0.0_0_0_0.0_1', 'nf2.1.0.0.1.0.0_0_0_0.0']) expect(decodeMelody(bad)).toBeNull();
  });

  it('nudges one note on the grid: moved, added, or taken away (never the last)', () => {
    const m = rollMelody(rng(11), 0.3, 1);
    const [s0, , d0] = gridOf(m)[1] ?? gridOf(m)[0];
    const to = d0 === 3 ? 5 : 3;
    const moved = setNote(m, s0, to);
    expect(gridOf(moved).find(([s]) => s === s0)![2]).toBe(to);
    expect(moved.rhythm.map((x) => x[0])).toEqual(m.rhythm.map((x) => x[0]));
    // (again at the same height: taken away)
    const gone = setNote(moved, s0, to);
    expect(gone.rhythm).toHaveLength(m.rhythm.length - 1);
    // (an empty sixteenth: added there)
    const free = Array.from({ length: 16 }, (_, k) => k).find((k) => !m.rhythm.some((x) => x[0] === k))!;
    const added = setNote(m, free, 6);
    expect(added.rhythm).toHaveLength(m.rhythm.length + 1);
    expect(gridOf(added).find(([s]) => s === free)![2]).toBe(6);
    expect(decodeMelody(encodeMelody(added))).toEqual(added);
    let one = m;
    while (one.rhythm.length > 1) one = setNote(one, one.rhythm[1][0], gridOf(one)[1][2]);
    expect(setNote(one, one.rhythm[0][0], gridOf(one)[0][2])).toBe(one);
    // (outside the grid: nothing)
    expect(setNote(m, 99, 3)).toBe(m);
    expect(setNote(m, 0, 40)).toBe(m);
  });

  it('plays through the trance as a hook: a two-bar motif to each chord', () => {
    const h = toHook(rollMelody(rng(4)));
    expect(h.motifs).toHaveLength(TRANCE_PROGRESSION.length);
    expect(rollOf(rollMelody(rng(4))).every(([s]) => s >= 0 && s < 128)).toBe(true);
  });
});
