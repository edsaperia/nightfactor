import { describe, expect, it } from 'vitest';
import { defaultMusicSettings, parseMusicSettings, STAR_TRANCE_TUNES } from '../src/audio/tempo';
import { hookNotes, midiOf, PIECE_SLOW_DEFAULT, pieceAt, pieceNotes, REPEAT_PATTERN, TRANCE_HIGH, TRANCE_HOOKS, TRANCE_LOW, TRANCE_LOOP_FROM, TRANCE_PIECES, TRANCE_PROGRESSION, TRANCE_SECTIONS, tranceChord, tranceSection, tranceSectionStart, tranceTuneBars, tranceTunePiece } from '../src/audio/trance';

/** A natural minor's notes (A B C D E F G), as pitch classes. */
const A_MINOR = [9, 11, 0, 2, 4, 5, 7];

describe('the starfield trance (Ed, 2026-12-15: an uplifting trance, a written arrangement, three hooks to pick)', () => {
  it('is off in the game until Ed picks: hyperspace\'s own music and the generated lead', () => {
    expect(defaultMusicSettings().starTrance).toBe(0);
    expect(parseMusicSettings('{"starTrance": 2}').starTrance).toBe(2);
    expect(parseMusicSettings('{"starTrance": 99}').starTrance).toBe(0);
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

describe('the classical pieces (Ed, 2026-12-16: "a slow, moving piece of classical music that\'s in the public domain"; "Make all of them")', () => {
  it('are offered past the hooks, in step with the settings\' count', () => {
    expect(TRANCE_HOOKS.length + TRANCE_PIECES.length).toBe(STAR_TRANCE_TUNES);
    expect(parseMusicSettings(`{"starTrance": ${STAR_TRANCE_TUNES}}`).starTrance).toBe(STAR_TRANCE_TUNES);
    expect(new Set(TRANCE_PIECES.map((p) => p.name)).size).toBe(TRANCE_PIECES.length);
  });

  it('each fills its theme exactly, a chord to each half bar, the melody in order without overlaps, within the lead\'s range', () => {
    for (const p of TRANCE_PIECES) {
      expect(p.chords).toHaveLength(p.bars * 2);
      let at = 0;
      for (const [s, l, n] of p.melody) {
        expect(s).toBeGreaterThanOrEqual(at);
        expect(l).toBeGreaterThan(0);
        // (a semitone under at most: Ed, "feel free to push the range if you need to; probably bias towards going lower")
        expect(n).toBeGreaterThanOrEqual(TRANCE_LOW - 1);
        expect(n).toBeLessThanOrEqual(TRANCE_HIGH);
        at = s + l;
      }
      expect(at).toBeLessThanOrEqual(p.bars * 16);
      for (const c of p.chords) {
        expect(c.tones[0]).toBe(0);
        expect(c.bass).toBeLessThanOrEqual(40);
        expect((c.root - c.bass) % 12).toBe(0);
      }
    }
    expect(midiOf('A3')).toBe(57);
    expect(midiOf('C#4')).toBe(61);
    expect(midiOf('Bb3')).toBe(58);
  });

  it('start on a chord of the key they are taken to (a triad, inverted or with a note added)', () => {
    for (const p of TRANCE_PIECES) {
      const t = p.chords[0].tones;
      expect(t.includes(3) || t.includes(4)).toBe(true);
      expect(t.includes(7) || t.includes(8) || t.includes(9)).toBe(true);
    }
  });

  it('breaks a long note into repeated ones (Ed: "qq......qq......"), the pattern kept in step across a bar line', () => {
    expect(REPEAT_PATTERN).toBe('qq......');
    const chopin = TRANCE_PIECES.find((p) => p.name.startsWith('Chopin'))!;
    // its first note, E4 for a bar and a half: a pattern in bar 0, the rest of it in bar 1 from the same place
    const [a] = pieceNotes(chopin, 0);
    expect(a).toEqual([0, 16, 64, 'qq......']);
    const [b] = pieceNotes(chopin, 1);
    expect(b).toEqual([0, 8, 64, 'qq......']);
    // a short note (up to a crotchet) is struck once
    const purcell = TRANCE_PIECES.find((p) => p.name.includes('Cold Song'))!;
    expect(pieceNotes(purcell, 0).every(([, l, , how]) => l <= 4 && how === true)).toBe(true);
    // nothing in any bar is held as one long envelope
    for (const p of TRANCE_PIECES) for (let i = 0; i < p.bars; i++) for (const [, l, , how] of pieceNotes(p, i)) expect(how === true ? l <= 4 : typeof how === 'string').toBe(true);
  });

  it('plays the theme from the start of each section, each section the theme\'s length (the build eight bars)', () => {
    for (const p of TRANCE_PIECES) {
      for (let k = 0; k < TRANCE_SECTIONS.length; k++) {
        const start = tranceSectionStart(k, p.bars);
        expect(tranceSection(start, p.bars)).toEqual({ index: k, bar: 0 });
        expect(pieceNotes(p, start)).toEqual(pieceNotes(p, 0));
      }
      expect(tranceSectionStart(4, p.bars) - tranceSectionStart(3, p.bars)).toBe(8);
      // (and loops from the breakdown)
      const loop = tranceSectionStart(TRANCE_SECTIONS.length, p.bars);
      expect(tranceSection(loop, p.bars)).toEqual({ index: TRANCE_LOOP_FROM, bar: 0 });
    }
    expect(tranceTuneBars(0)).toBe(16);
    expect(tranceTuneBars(TRANCE_HOOKS.length, 1)).toBe(TRANCE_PIECES[0].bars);
  });

  it('includes the three whose scores Ed fetched: Dido\'s Lament, Handel\'s Sarabande and Nimrod', () => {
    const names = TRANCE_PIECES.map((p) => p.name);
    for (const n of ["Dido's Lament", 'Sarabande', 'Nimrod']) expect(names.some((x) => x.includes(n))).toBe(true);
    // Dido: two turns of the five-bar ground, three of our bars to each of its 3/2 bars
    expect(TRANCE_PIECES.find((p) => p.name.includes('Dido'))!.bars).toBe(30);
  });
});

describe('the pieces slower (Ed, 2026-12-16: "I think in general these should be in half-time when at starfield speed"; slower, switchable)', () => {
  it('plays them a beat of the piece to a bar of ours by default, and as first made on the switch', () => {
    expect(defaultMusicSettings().pieceSlow).toBe(2);
    expect(PIECE_SLOW_DEFAULT).toBe(2);
    expect(parseMusicSettings('{"pieceSlow": 1}').pieceSlow).toBe(1);
    expect(parseMusicSettings('{"pieceSlow": 3}').pieceSlow).toBe(2);
    for (const p of TRANCE_PIECES) {
      const s = pieceAt(p, 2);
      expect(s.bars).toBe(p.bars * 2);
      expect(s.chords).toHaveLength(s.bars * 2);
      expect(s.melody.map(([st, l, n]) => [st / 2, l / 2, n])).toEqual(p.melody.map((x) => [...x]));
      expect(pieceAt(p, 1)).toBe(p);
      expect(pieceAt(p, 2)).toBe(s);
    }
    const t = TRANCE_HOOKS.length;
    expect(tranceTuneBars(t, 2)).toBe(TRANCE_PIECES[0].bars * 2);
    expect(tranceTuneBars(t, 1)).toBe(TRANCE_PIECES[0].bars);
    expect(tranceTuneBars(t)).toBe(TRANCE_PIECES[0].bars * 2);
    expect(tranceTunePiece(0)).toBeNull();
  });

  it('adds more pieces (Ed: "Please find some more pieces to try out")', () => {
    const names = TRANCE_PIECES.map((p) => p.name).join(' | ');
    for (const n of ['Fauré', 'Satie', 'Bach', 'Nocturne']) expect(names).toContain(n);
  });
});
