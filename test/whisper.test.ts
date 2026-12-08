import { describe, expect, it } from 'vitest';
import { gapFor, GAP_MAX, GAP_MIN, lineIds, nextStart, type WhisperEntry } from '../src/audio/whisper';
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

  it('starts a line at a dramatic moment\'s cue, or at the latest time if none comes first', () => {
    expect(nextStart(60, null)).toBe(60);
    expect(nextStart(60, 27)).toBe(27);
    expect(nextStart(50, 70)).toBe(50);
  });

  it('has the reading in order, every line with a unique id, l001 upwards', () => {
    const ids = lineIds(entries);
    expect(ids.length).toBeGreaterThan(150);
    ids.forEach((id, i) => expect(id).toBe(`l${String(i + 1).padStart(3, '0')}`));
    // It opens with Ed's line, then the paper from "All sums over j use positive integers" (Ed, 2026-12-08).
    expect(entries.find((e) => e.id === 'l001')?.text).toBe("It's a proof of the Riemann Hypothesis...");
    expect(entries.find((e) => e.id === 'l002')?.text).toBe('All sums over j use positive integers.');
    // The acknowledgements come last.
    const last = entries.filter((e) => e.id).slice(-6);
    expect(last.every((e) => e.section === 'Acknowledgements')).toBe(true);
    expect(last.at(-1)?.text).toMatch(/Olga Holtz/);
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
      expect(e.text!.split(/\s+/).length).toBeLessThanOrEqual(34);
    }
  });

  it('marks where each section starts and ends, for the cassette sounds', () => {
    const lines = entries.filter((e) => e.id);
    const sections = new Set(lines.map((e) => e.section));
    expect(lines.filter((e) => e.sectionStart).length).toBe(sections.size);
    expect(lines.filter((e) => e.sectionEnd).length).toBe(sections.size);
    expect(lines[0].sectionStart && lines.at(-1)!.sectionEnd).toBe(true);
  });

  it('reads the equations rather than skipping them', () => {
    const skips = entries.filter((e) => e.skip);
    expect(skips.every((e) => !/displayed|equation \(/i.test(e.skip!))).toBe(true);
    expect(entries.some((e) => /R d of y equal to the sum/.test(e.text ?? ''))).toBe(true);
  });

  it('has a sound file for every line, and none left over', () => {
    // Vite lists the files without loading them.
    const files = Object.keys(import.meta.glob('../public/whisper/*.m4a')).map((f) => f.split('/').pop()!.replace('.m4a', ''));
    expect(files.sort()).toEqual(lineIds(entries).sort());
  });

  it('carries the credit the licence asks for', () => {
    expect((doc as { credit: string }).credit).toBe('Text: Olga Holtz, The Riemann Hypothesis for humans, arXiv:2612.03144, CC BY 4.0');
  });
});
