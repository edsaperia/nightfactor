import { describe, expect, it } from 'vitest';
import { gapFor, GAP_MAX, GAP_MIN, lineIds, type WhisperEntry } from '../src/audio/whisper';
import doc from '../src/audio/reading/lines.json';

const entries = (doc as { entries: WhisperEntry[] }).entries;

describe('the whisper', () => {
  it('waits 20 to 60 s between lines, the same for the same seed, varied from line to line', () => {
    const gaps: number[] = [];
    for (const seed of [1, 3, 12345, 2 ** 31 - 1]) {
      for (let i = 0; i < 200; i++) {
        const g = gapFor(seed, i);
        expect(g).toBeGreaterThanOrEqual(GAP_MIN);
        expect(g).toBeLessThan(GAP_MAX);
        expect(gapFor(seed, i)).toBe(g);
        gaps.push(g);
      }
    }
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    expect(mean).toBeGreaterThan(35);
    expect(mean).toBeLessThan(45);
    expect(new Set(gaps.map((g) => Math.round(g))).size).toBeGreaterThan(30);
  });

  it('has the reading in order, every line with a unique id, l001 upwards', () => {
    const ids = lineIds(entries);
    expect(ids.length).toBeGreaterThan(150);
    ids.forEach((id, i) => expect(id).toBe(`l${String(i + 1).padStart(3, '0')}`));
    expect(entries.find((e) => e.id === 'l001')?.text).toMatch(/Riemann Hypothesis for humans/);
  });

  it('says every line in words: no LaTeX, no symbols left to read aloud', () => {
    for (const e of entries) {
      if (!e.id) {
        expect(e.skip, 'an entry is a line or a note of what was skipped').toBeTruthy();
        continue;
      }
      expect(e.text!.trim().length).toBeGreaterThan(0);
      expect(e.text).not.toMatch(/[\\^_{}=<>≤≥∑∫]/);
      // short enough to be one breath or two
      expect(e.text!.split(/\s+/).length).toBeLessThanOrEqual(30);
    }
  });

  it('carries the credit the licence asks for', () => {
    expect((doc as { credit: string }).credit).toBe('Text: Olga Holtz, The Riemann Hypothesis for humans, arXiv:2612.03144, CC BY 4.0');
  });
});
