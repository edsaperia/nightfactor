import { describe, expect, it } from 'vitest';
import { gainReduction, loudness } from '../src/audio/loudness';

const sine = (amp: number, hz: number, seconds: number, rate: number) => {
  const x = new Float32Array(Math.round(seconds * rate));
  for (let i = 0; i < x.length; i++) x[i] = amp * Math.sin((2 * Math.PI * hz * i) / rate);
  return x;
};

describe('loudness (BS.1770)', () => {
  it('a 1 kHz sine at -23 dBFS in both channels reads -23 LUFS (EBU Tech 3341)', () => {
    for (const rate of [44100, 48000]) {
      const s = sine(Math.pow(10, -23 / 20), 1000, 5, rate);
      const l = loudness([s, s], rate);
      expect(l.integrated).toBeCloseTo(-23, 0);
      expect(l.momentaryMax).toBeCloseTo(-23, 0);
      expect(l.peak).toBeCloseTo(-23, 1);
    }
  });
  it('gates out silence, and finds the loudest moment', () => {
    const rate = 48000;
    const s = new Float32Array(rate * 6);
    s.set(sine(0.5, 1000, 1, rate), rate * 2);
    const l = loudness([s, s], rate);
    expect(l.integrated).toBeGreaterThan(-12);
    expect(l.momentaryMax).toBeGreaterThan(l.shortMax);
    expect(loudness([new Float32Array(rate)], rate).integrated).toBe(-Infinity);
  });
  it('a limiter halving the level is read as 6 dB of gain reduction', () => {
    const rate = 48000;
    const x = sine(0.9, 500, 1, rate);
    expect(gainReduction([x], [x.map((v) => v / 2)], rate)).toBeCloseTo(6.02, 1);
    expect(gainReduction([x], [x], rate)).toBeCloseTo(0, 3);
  });
});

describe('the limiter meter', () => {
  it('takes out the limiter’s delay before comparing', () => {
    const rate = 48000;
    const x = sine(0.9, 500, 1, rate).map((v, i) => v * (0.5 + 0.5 * Math.sin(i / 997)));
    const late = new Float32Array(x.length);
    late.set(x.subarray(0, x.length - 288), 288);
    expect(gainReduction([x], [late], rate)).toBeLessThan(0.2);
  });
});
