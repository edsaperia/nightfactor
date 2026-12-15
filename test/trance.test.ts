import { describe, expect, it } from 'vitest';
import { defaultMusicSettings, parseMusicSettings } from '../src/audio/tempo';
import { hookNotes, TRANCE_HIGH, TRANCE_HOOKS, TRANCE_LOW, TRANCE_LOOP_FROM, TRANCE_PROGRESSION, TRANCE_SECTIONS, tranceChord, tranceSection, tranceSectionStart } from '../src/audio/trance';

/** A natural minor's notes (A B C D E F G), as pitch classes. */
const A_MINOR = [9, 11, 0, 2, 4, 5, 7];

describe('the starfield trance (Ed, 2026-12-15: an uplifting trance, a written arrangement, three hooks to pick)', () => {
  it('is off in the game until Ed picks: hyperspace\'s own music and the generated lead', () => {
    expect(defaultMusicSettings().starTrance).toBe(0);
    expect(parseMusicSettings('{"starTrance": 2}').starTrance).toBe(2);
    expect(parseMusicSettings('{"starTrance": 9}').starTrance).toBe(0);
  });

  it('runs its sections in order from the drop, then loops from the breakdown however long the starfield lasts', () => {
    expect(TRANCE_SECTIONS[0].kind).toBe('drop');
    expect(TRANCE_SECTIONS[TRANCE_LOOP_FROM].kind).toBe('breakdown');
    const kinds: string[] = [];
    for (let i = 0; i < 400; i++) {
      const { index, bar } = tranceSection(i);
      if (bar === 0) kinds.push(TRANCE_SECTIONS[index].kind);
    }
    expect(kinds.slice(0, 6)).toEqual(['drop', 'main', 'breakdown', 'build', 'drop2', 'peak']);
    expect(kinds.slice(6, 10)).toEqual(['breakdown', 'build', 'drop2', 'peak']);
    for (let k = 0; k < TRANCE_SECTIONS.length; k++) expect(tranceSection(tranceSectionStart(k))).toEqual({ index: k, bar: 0 });
  });

  it('changes chord every two bars, A minor, F, D minor, E minor ("more minor"), from the start of each section', () => {
    expect([0, 2, 4, 6, 8].map((i) => tranceChord(i).name)).toEqual(['Am', 'F', 'Dm', 'Em', 'Am']);
    expect(tranceChord(tranceSectionStart(2)).name).toBe('Am');
  });

  it('has three hooks of its own, each a motif over every chord, in A minor, within Ed\'s range for the lead (A3 to E5)', () => {
    expect(TRANCE_HOOKS).toHaveLength(3);
    expect(new Set(TRANCE_HOOKS.map((h) => JSON.stringify(h.motifs))).size).toBe(3);
    for (const h of TRANCE_HOOKS) {
      expect(h.motifs).toHaveLength(TRANCE_PROGRESSION.length);
      for (const m of h.motifs) {
        for (const [s, l, n] of m) {
          expect(s).toBeGreaterThanOrEqual(0);
          expect(s + l).toBeLessThanOrEqual(32);
          expect(A_MINOR).toContain(n % 12);
          // (Ed's range for the lead, A3 to E5: "please move it down an octave")
          expect(n).toBeGreaterThanOrEqual(TRANCE_LOW);
          expect(n).toBeLessThanOrEqual(TRANCE_HIGH);
        }
      }
    }
  });

  it('plays each hook fast in a drop (as written, gated) and slow in a breakdown (its notes held across the chord)', () => {
    const drop = tranceSectionStart(0);
    const down = tranceSectionStart(2);
    for (const h of TRANCE_HOOKS) {
      const fast = [...hookNotes(h, drop, false), ...hookNotes(h, drop + 1, false)];
      expect(fast).toHaveLength(h.motifs[0].length);
      expect(fast.every(([, , , held]) => !held)).toBe(true);
      const slow = [...hookNotes(h, down, true), ...hookNotes(h, down + 1, true)];
      expect(slow).toHaveLength(h.motifs[0].length);
      expect(slow.every(([, , , held]) => held)).toBe(true);
      expect(slow.map(([, , n]) => n)).toEqual(h.motifs[0].map((x) => x[2]));
      // (held long: each at least a bar)
      expect(slow.every(([, l]) => l >= 14)).toBe(true);
    }
  });
});

describe('with restraint (Ed, 2026-12-15: "these melodies are too busy; start again with more restraint")', () => {
  it('has at most two notes to a two-bar chord ("more sparse"), each at least a quarter long, with room after them', () => {
    for (const h of TRANCE_HOOKS) for (const m of h.motifs) {
      expect(m.length).toBeLessThanOrEqual(2);
      for (const [, l] of m) expect(l).toBeGreaterThanOrEqual(4);
      const sounding = m.reduce((a, [, l]) => a + l, 0);
      expect(sounding).toBeLessThanOrEqual(28);
    }
  });
});

describe('more minor (Ed, 2026-12-15: "more sparse, more minor")', () => {
  it('has three minor chords of four', () => {
    expect(TRANCE_PROGRESSION.filter((c) => c.tones[1] === 3).map((c) => c.name)).toEqual(['Am', 'Dm', 'Em']);
  });
});
