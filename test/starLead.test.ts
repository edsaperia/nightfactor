import { describe, expect, it } from 'vitest';
import { MODE_SECTIONS, type Mode } from '../src/audio/harmony';
import { doubleSpeed, fitNotes, GEN_RHYTHM, generatedPhrase, offbeatSet, OFFBEATS, SLOW_FORM, slowNotes, STAR_MELODY_NAMES, starNotes, starPhrase, starPlace } from '../src/audio/starLead';

describe('the starfield lead (src/audio/starLead.ts)', () => {
  it('follows hyperspace\'s chords: four bars a chord, each 32-bar section twice through its four', () => {
    expect(starPlace(0, false)).toEqual({ section: 0, slot: 0, pass: 0, barInChord: 0 });
    expect(starPlace(5, false)).toEqual({ section: 0, slot: 1, pass: 0, barInChord: 1 });
    expect(starPlace(19, false)).toEqual({ section: 0, slot: 0, pass: 1, barInChord: 3 });
    expect(starPlace(33, false)).toEqual({ section: 1, slot: 0, pass: 0, barInChord: 1 });
    // (the jazzier styles: 16-bar sections, the second time through on the next round)
    expect(starPlace(17, true)).toEqual({ section: 1, slot: 0, pass: 0, barInChord: 1 });
    expect(starPlace(36, true)).toEqual({ section: 0, slot: 1, pass: 1, barInChord: 0 });
  });

  it('lands each long downbeat note on the chord under it, in every mode', () => {
    for (const mode of ['minor', 'dorian', 'lydian'] as Mode[]) {
      const sections = MODE_SECTIONS[mode];
      for (let bar = 0; bar < 64; bar++) {
        const place = starPlace(bar, false);
        // (hyperspace.ts chordFor for the four-bar styles)
        const chord = sections[Math.floor(bar / 32) % 2].chords[(Math.floor(bar / 4) * 2) % 8];
        const notes = starNotes(place, chord, mode);
        for (const [step, len, midi] of notes) {
          expect(step).toBeGreaterThanOrEqual(0);
          expect(step).toBeLessThan(16);
          expect(len).toBeGreaterThan(0);
          expect(len).toBeLessThanOrEqual(16);
          expect(midi).toBeGreaterThanOrEqual(64);
          expect(midi).toBeLessThanOrEqual(90);
          if (step === 0 && len >= 8) expect(chord.tones.map((t) => (chord.root + t) % 12)).toContain(midi % 12);
        }
      }
    }
  });

  it('starts a note on the downbeat of every chord', () => {
    const sections = MODE_SECTIONS.minor;
    for (let bar = 0; bar < 64; bar += 4) {
      const chord = sections[Math.floor(bar / 32) % 2].chords[(Math.floor(bar / 4) * 2) % 8];
      expect(starNotes(starPlace(bar, false), chord, 'minor')[0][0]).toBe(0);
    }
  });

  it('leaves room (Ed: "it needs more space"): four notes at most to a chord, its last bar a rest', () => {
    const sections = MODE_SECTIONS.minor;
    for (let bar = 0; bar < 64; bar += 4) {
      const chord = sections[Math.floor(bar / 32) % 2].chords[(Math.floor(bar / 4) * 2) % 8];
      const notes = [0, 1, 2, 3].flatMap((k) => starNotes(starPlace(bar + k, false), chord, 'minor').map((n) => ({ k, n })));
      expect(notes.length).toBeLessThanOrEqual(4);
      // (nothing starts in the chord's last bar, and nothing held into it from before)
      expect(notes.filter(({ k }) => k === 3)).toEqual([]);
      for (const { k, n } of notes) expect(k * 16 + n[0] + n[1]).toBeLessThanOrEqual(48);
    }
  });

  it('every melody keeps the rhythm, and its long downbeat notes are on the chord as written', () => {
    const pcs = [9, 11, 0, 2, 4, 5, 7]; // A minor from A
    const sections = MODE_SECTIONS.minor;
    for (let m = 1; m < STAR_MELODY_NAMES.length; m++) {
      for (let sec = 0; sec < 2; sec++) {
        for (let slot = 0; slot < 4; slot++) {
          const chord = sections[sec].chords[slot * 2];
          const tones = chord.tones.map((t) => (chord.root + t) % 12);
          for (let pass = 0; pass < 2; pass++) {
            const base = starPhrase(0, sec, slot, pass);
            const alt = starPhrase(m, sec, slot, pass);
            expect(alt.map(([s, l]) => [s, l])).toEqual(base.map(([s, l]) => [s, l]));
            for (const [s, l, deg] of alt) {
              expect(deg).toBeGreaterThanOrEqual(0);
              expect(deg).toBeLessThanOrEqual(11);
              if (s % 16 === 0 && l >= 8) expect(tones, `melody ${m} section ${sec} chord ${slot} pass ${pass} step ${s}`).toContain(pcs[deg % 7]);
            }
          }
        }
      }
    }
  });

  it('fits the melody between the lowest and highest notes (Ed: "max and min notes instead of octaves")', () => {
    const sections = MODE_SECTIONS.minor;
    for (const [low, high] of [[57, 76], [60, 72], [45, 60], [69, 88], [50, 55]]) {
      for (let m = 0; m < STAR_MELODY_NAMES.length; m++) {
        for (let bar = 0; bar < 64; bar++) {
          const chord = sections[Math.floor(bar / 32) % 2].chords[(Math.floor(bar / 4) * 2) % 8];
          const written = starNotes(starPlace(bar, false), chord, 'minor', m);
          const fitted = fitNotes(written, { low, high }, 'minor');
          const top = Math.max(high, low + 11);
          for (let i = 0; i < fitted.length; i++) {
            expect(fitted[i][2]).toBeGreaterThanOrEqual(low);
            expect(fitted[i][2]).toBeLessThanOrEqual(top);
            expect((((fitted[i][2] - written[i][2]) % 12) + 12) % 12).toBe(0);
          }
        }
      }
    }
    // (a range that holds it all moves it whole: A3 to E5 is the written melody an octave down)
    expect(fitNotes([[0, 4, 69], [4, 4, 88]], { low: 57, high: 76 }, 'minor').map((n) => n[2])).toEqual([57, 76]);
    // (wider limits leave it where it is, A3 to E5; Ed: "I thought I was changing the highest and lowest allowed notes")
    expect(fitNotes([[0, 4, 69], [4, 4, 88]], { low: 40, high: 76 }, 'minor').map((n) => n[2])).toEqual([57, 76]);
    expect(fitNotes([[0, 4, 69], [4, 4, 88]], { low: 33, high: 96 }, 'minor').map((n) => n[2])).toEqual([57, 76]);
    // (limits above it lift it the least way)
    expect(fitNotes([[0, 4, 69], [4, 4, 88]], { low: 69, high: 90 }, 'minor').map((n) => n[2])).toEqual([69, 88]);
  });

  it('generates sets of four phrases of four notes, starts rising, three rising and the fourth hovering (Ed, 2026-12-12)', () => {
    const pcs = [9, 11, 0, 2, 4, 5, 7];
    let over = 0;
    let phrases = 0;
    for (let seed = 1; seed <= 300; seed++) {
      for (let set = 0; set < 4; set++) {
        const sec = set % 2 === 0 ? 0 : 1;
        const pass = Math.floor(set / 2) % 2;
        let lastStart = -Infinity;
        let lastEnd = -Infinity;
        for (let slot = 0; slot < 4; slot++) {
          const chord = MODE_SECTIONS.minor[sec].chords[slot * 2];
          const notes = generatedPhrase(seed * 7919, set, sec, slot, pass, 'minor');
          // (four notes on the one rhythm; Ed: "All phrases should have four notes")
          expect(notes.map(([s, l]) => [s, l])).toEqual(GEN_RHYTHM);
          expect(notes[0][2]).toBeGreaterThan(lastStart);
          lastStart = notes[0][2];
          // (every climb in steps of one or two scale notes: Ed, "the rising phrases have jumps that are too large")
          const climbs = slot < 3 ? 3 : 2;
          for (let i = 1; i <= climbs; i++) {
            expect(notes[i][2] - notes[i - 1][2]).toBeGreaterThanOrEqual(1);
            expect(notes[i][2] - notes[i - 1][2]).toBeLessThanOrEqual(2);
          }
          if (slot < 3) {
            // (each rising phrase ends higher than the last ended)
            expect(notes[3][2]).toBeGreaterThan(lastEnd);
            lastEnd = notes[3][2];
          } else {
            // (the fourth rises, then its last note drops onto its chord's root)
            expect(notes[3][2]).toBeLessThan(notes[2][2]);
            expect(pcs[notes[3][2] % 7]).toBe(chord.root % 12);
          }
          const tones = chord.tones.map((t) => (chord.root + t) % 12);
          for (const [s, l, d] of notes) {
            expect(d).toBeGreaterThanOrEqual(0);
            if (s % 16 === 0 && l >= 8) expect(tones).toContain(pcs[d % 7]);
          }
          phrases++;
          if (notes.some((n) => n[2] > 11)) over++;
        }
      }
      // (the same seed and set: the same notes, so a bar drawn again sounds as before)
      expect(generatedPhrase(seed, 3, 1, 2, 0, 'minor')).toEqual(generatedPhrase(seed, 3, 1, 2, 0, 'minor'));
    }
    // (always within the written range, A4 to E6, so the limits never fold a note out of its rise)
    expect(over / phrases).toBe(0);
    expect(generatedPhrase(1, 0, 0, 0, 0, 'minor')).not.toEqual(generatedPhrase(2, 0, 0, 0, 0, 'minor'));
  });

  it('plays offbeat A\'s at the start and now and then, never two groups running (Ed, 2026-12-12)', () => {
    const take = { offbeats: 0.6, offbeatStart: 1 };
    let sets = 0;
    let off = 0;
    for (let seed = 1; seed <= 400; seed++) {
      // (from the landing to the end of its set, and the next too when fewer than four bars of it were left)
      expect(offbeatSet(seed, 5, 5, 3, take)).toBe(true);
      expect(offbeatSet(seed, 6, 5, 13, take)).toBe(true);
      expect(offbeatSet(seed, 6, 5, 8, { ...take, offbeats: 0 })).toBe(false);
      expect(offbeatSet(seed, 6, 5, 3, { ...take, offbeats: 0 })).toBe(false);
      let last = false;
      for (let set = 8; set < 40; set++) {
        const now = offbeatSet(seed, set, 0, 0, take);
        expect(now && last).toBe(false);
        if (now) expect(set % 4).not.toBe(0);
        last = now;
        sets++;
        if (now) off++;
      }
    }
    // (about 0.6 of each four has one: 15% of groups)
    expect(off / sets).toBeGreaterThan(0.1);
    expect(off / sets).toBeLessThan(0.2);
    expect(offbeatSet(3, 12, 0, 0, { offbeats: 0, offbeatStart: 0 })).toBe(false);
  });

  it('gives a repeated-note group a slow melody, a a a a / a a b b / a a a a / a a b c, on c.qq.qq (Ed, 2026-12-13)', () => {
    expect(SLOW_FORM).toEqual(['aaaa', 'aabb', 'aaaa', 'aabc']);
    // (a crotchet, a quaver rest, two quavers, a quaver rest, two quavers: the stabs' lengths fill the bar)
    expect(OFFBEATS.cqq.reduce((t, v) => t + v, 0)).toBe(12);
    // (at twice the speed, each half bar: a quaver, a sixteenth's rest, two sixteenths, a sixteenth's rest, two sixteenths)
    expect(doubleSpeed(OFFBEATS.cqq)).toEqual([2, 0, 0, 1, 1, 0, 1, 1, 2, 0, 0, 1, 1, 0, 1, 1]);
    const pcs = [9, 11, 0, 2, 4, 5, 7];
    for (let seed = 1; seed <= 200; seed++) {
      for (const sec of [0, 1]) {
        const { a, b, c } = slowNotes(seed, seed % 7, sec, 'minor');
        const second = MODE_SECTIONS.minor[sec].chords[2];
        const last = MODE_SECTIONS.minor[sec].chords[6];
        expect(pcs[a % 7]).toBe(9);
        expect(b).not.toBe(a);
        expect(c).not.toBe(b);
        // (b over both the second chord and the last: a note of the last, never a semitone from a note of the second)
        expect(last.tones.map((t) => (last.root + t) % 12)).toContain(pcs[b % 7]);
        const sec2 = second.tones.map((t) => (second.root + t) % 12);
        if (!sec2.includes(pcs[b % 7])) for (const q of sec2) expect([1, 11]).not.toContain(Math.abs(pcs[b % 7] - q) % 12);
        expect(last.tones.map((t) => (last.root + t) % 12)).toContain(pcs[c % 7]);
        expect(Math.abs(b - a)).toBeLessThanOrEqual(3);
      }
    }
  });
});

