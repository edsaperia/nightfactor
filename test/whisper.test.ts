import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { gapFor, GAP_MAX, GAP_MIN, lineIds, loadAt, RESTART_AFTER, saveAt, type WhisperEntry } from '../src/audio/whisper';
import doc from '../src/audio/reading/lines.json';
import { DEFAULT_VOICE, parseVoiceSettings, VOICE_RANGES } from '../src/audio/whisper';
import { bufferHint, nextBuffer, BUMP_AT, MAX_BUFFER } from '../src/audio/buffer';
import { ClickCounter, envelopeLag } from '../src/audio/outputMeter';

const entries = (doc as { entries: WhisperEntry[] }).entries;

describe('the whisper', () => {
  it('waits 3 to 10 s between lines (Ed, 2026-12-08), the same for the same seed, varied from line to line', () => {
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
    expect(mean).toBeGreaterThan(6);
    expect(mean).toBeLessThan(7);
    expect(new Set(gaps.map((g) => Math.round(g * 10))).size).toBeGreaterThan(50);
  });

  it('has the reading in order, every line with a unique id, l001 upwards', () => {
    const ids = lineIds(entries);
    expect(ids.length).toBeGreaterThan(150);
    // Ids stay put when lines are cut (a gap) or split (a letter: l019b after l019; Ed's edit, 2026-12-09), so each
    // file keeps its name; they only ever increase.
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^l\d{3}[a-z]?$/);
    for (let i = 1; i < ids.length; i++) expect(ids[i] > ids[i - 1], `${ids[i - 1]} then ${ids[i]}`).toBe(true);
    expect(ids[0]).toBe('l001');
    // It opens with Ed's line, then the paper from "All sums over j use positive integers" (Ed, 2026-12-08).
    expect(entries.find((e) => e.id === 'l001')?.text).toBe("It's a proof of the Riemann Hypothesis...");
    expect(entries.find((e) => e.id === 'l002')?.text).toBe('All sums over j use positive integers.');
    // Ed's edit (2026-12-09): the acknowledgements cut, so the reading ends with section 5; ChatGPT and Claude are not
    // mentioned anywhere in the script; the critical repeats said again slowly, word by word, as lines of their own.
    const lines = entries.filter((e) => e.id);
    expect(lines.some((e) => e.section === 'Acknowledgements')).toBe(false);
    expect(lines.at(-1)?.id).toBe('l286');
    expect(JSON.stringify(doc)).not.toMatch(/chatgpt|claude/i);
    for (const gone of ['l030', 'l031', 'l275', 'l276', 'l287', 'l288', 'l289', 'l290', 'l291', 'l292']) expect(ids).not.toContain(gone);
    const text = (id: string) => entries.find((e) => e.id === id)?.text;
    expect([text('l019'), text('l019b')]).toEqual(['Then the Riemann Hypothesis holds...', 'The Riemann. Hypothesis. Holds.']);
    expect([text('l279'), text('l279b')]).toEqual(['then the Riemann Hypothesis holds...', 'then the Riemann. Hypothesis. holds.']);
    expect(ids.indexOf('l019b')).toBe(ids.indexOf('l019') + 1);
    expect(ids.indexOf('l279b')).toBe(ids.indexOf('l279') + 1);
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


describe("the whisper lab's settings", () => {
  it('reads pasted settings: unknown keys dropped, missing ones the game\'s, each held to its range', () => {
    const s = parseVoiceSettings(JSON.stringify({ whisperLab: 1, changed: {}, distance: 0.6, level: 99, bogus: 3 }));
    expect(s.distance).toBe(0.6);
    expect(s.level).toBe(VOICE_RANGES.level[1]);
    expect(s.pitch).toBe(DEFAULT_VOICE.pitch);
    expect('bogus' in s).toBe(false);
    expect(parseVoiceSettings('not json')).toEqual(DEFAULT_VOICE);
  });
  it("has every knob's default inside its range", () => {
    for (const k of Object.keys(DEFAULT_VOICE) as (keyof typeof DEFAULT_VOICE)[]) {
      expect(DEFAULT_VOICE[k]).toBeGreaterThanOrEqual(VOICE_RANGES[k][0]);
      expect(DEFAULT_VOICE[k]).toBeLessThanOrEqual(VOICE_RANGES[k][1]);
    }
  });
});

describe('the output buffer (from Witch)', () => {
  it('asks for 60 ms, or what this browser learnt, or the address says', () => {
    expect(bufferHint(0.06, null, null)).toBe(0.06);
    expect(bufferHint(0.06, null, 0.12)).toBe(0.12);
    expect(bufferHint(0.06, 'interactive', 0.12)).toBe('interactive');
    expect(bufferHint(0.06, '5', null)).toBe(MAX_BUFFER);
  });
  it('doubles the buffer for next load after enough under-runs, at most MAX_BUFFER', () => {
    expect(nextBuffer(BUMP_AT - 1, 0.06, null)).toBeNull();
    expect(nextBuffer(BUMP_AT, 0.06, null)).toBeCloseTo(0.12);
    expect(nextBuffer(BUMP_AT, 0.2, null)).toBe(MAX_BUFFER);
    expect(nextBuffer(BUMP_AT, 0.06, 0.12)).toBeNull();
    expect(nextBuffer(null, 0.06, null)).toBeNull();
  });
});

describe("the audio check's measures", () => {
  it('counts a click in smooth sound, and not the sound itself, however loud', () => {
    const c = new ClickCounter();
    const sine = Array.from({ length: 2048 }, (_, i) => 0.9 * Math.sin((2 * Math.PI * 220 * i) / 48000));
    expect(c.feed(sine).clicks).toBe(0);
    const clicked = sine.slice();
    clicked[1000] += 0.6;
    expect(c.feed(clicked).clicks).toBeGreaterThan(0);
  });
  it('counts clipped samples', () => {
    expect(new ClickCounter().feed([0, 0.5, 1, -1, 0.2]).clips).toBe(2);
  });
  it("finds the mic's lag behind the output", () => {
    const out = Array.from({ length: 120 }, (_, i) => -20 - 10 * (Math.floor(i / 6) % 2));
    const mic = out.map((_, i) => (i < 4 ? -70 : out[i - 4] - 15));
    expect(envelopeLag(out, mic, 14).lag).toBe(4);
  });
});

describe('the whisper after a break (Ed, 2026-12-14, questions 634 and 638: "Restart after a break" of "4 hours")', () => {
  const store = new Map<string, string>();
  const fake = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
  const g = globalThis as Record<string, unknown>;
  let saved: unknown;
  beforeEach(() => {
    saved = g.localStorage;
    g.localStorage = fake;
    store.clear();
  });
  afterEach(() => {
    g.localStorage = saved;
  });
  const t0 = Date.UTC(2026, 11, 14, 9);
  const hour = 60 * 60 * 1000;

  it('carries on from where it was within a sitting (a reload under four hours on)', () => {
    saveAt(57, t0);
    expect(loadAt(t0 + 1000)).toBe(57);
    expect(loadAt(t0 + 3.9 * hour)).toBe(57);
  });

  it('starts from the top after four hours or more since it last played', () => {
    saveAt(57, t0);
    expect(loadAt(t0 + RESTART_AFTER)).toBe(0);
    expect(loadAt(t0 + 30 * hour)).toBe(0);
    expect(RESTART_AFTER).toBe(4 * hour);
  });

  it('carries on from a place saved before the time was kept, and starts from the top with no storage at all', () => {
    store.set('battlebike.whisperAt', '12');
    expect(loadAt(t0)).toBe(12);
    g.localStorage = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    expect(loadAt(t0)).toBe(0);
    expect(() => saveAt(3, t0)).not.toThrow();
  });
});
