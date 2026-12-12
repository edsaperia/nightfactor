import { describe, expect, it } from 'vitest';
import { MODE_SECTIONS, type Mode } from '../src/audio/harmony';
import { STAR_MELODY_NAMES, starNotes, starPhrase, starPlace } from '../src/audio/starLead';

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
});

