import { describe, expect, it } from 'vitest';
import { MODE_PITCHES, MODE_SECTIONS, modeExtensions, modeScale, type Mode } from '../src/audio/harmony';
import { defaultMusicSettings, parseMusicSettings } from '../src/audio/tempo';

const modes: Mode[] = ['minor', 'dorian', 'lydian'];

describe("hyperspace's modal lift", () => {
  it('every chord, with its seventh and ninth, uses only the notes of its mode', () => {
    for (const mode of modes) {
      for (const section of MODE_SECTIONS[mode]) {
        for (const c of section.chords) {
          const { seventh, ninth } = modeExtensions(c, mode);
          for (const s of [...c.tones, seventh, ninth]) expect(MODE_PITCHES[mode]).toContain((c.root + s) % 12);
        }
      }
    }
  });
  it('minor is the soundtrack\'s own sections, and each mode is on A', () => {
    expect(MODE_SECTIONS.minor[0].chords[0].root % 12).toBe(9);
    for (const mode of modes) expect(MODE_SECTIONS[mode][0].chords[0].root % 12).toBe(9);
  });
  it('a mode\'s scale has seven notes an octave', () => {
    for (const mode of modes) expect(modeScale(mode, 57, 68)).toHaveLength(7);
  });
  it('reads the mode and the direction from settings, defaulting to minor and the sequencer (Ed)', () => {
    expect(defaultMusicSettings().hyperMode).toBe('minor');
    expect(defaultMusicSettings().hyperStyle).toBe('sequencer');
    expect(parseMusicSettings(JSON.stringify({ hyperMode: 'lydian', hyperStyle: 'sequencer' }))).toMatchObject({ hyperMode: 'lydian', hyperStyle: 'sequencer' });
    expect(parseMusicSettings(JSON.stringify({ hyperMode: 'phrygian', hyperStyle: 'polka' }))).toMatchObject({ hyperMode: 'minor', hyperStyle: 'sequencer' });
  });
});
