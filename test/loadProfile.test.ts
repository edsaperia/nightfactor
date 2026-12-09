import { describe, expect, it } from 'vitest';
import { CRITICAL, durations, fullText, summaryLine, type LoadReport } from '../src/loadProfile';

const report = (over: Partial<LoadReport> = {}): LoadReport => ({
  total: 31200,
  phases: [
    { name: 'html', start: 0, end: 300 },
    { name: 'script', start: 300, end: 1400 },
    { name: 'build', start: 1400, end: 4200 },
    { name: 'first frame', start: 4200, end: 9000 },
    { name: 'shaders', start: 9000, end: 26000 },
    { name: 'sounds', start: 2000, end: 5900 },
    { name: 'fonts', start: 1400, end: 2000 },
    { name: 'hold', start: 26000, end: 31200 },
  ],
  programs: 131,
  compileMs: 21000,
  slowest: [{ name: 'MeshStandardMaterial', ms: 900 }, { name: 'ShaderMaterial', ms: 700 }],
  parallel: true,
  gpu: 'Intel UHD',
  warm: 'full',
  ...over,
});

describe('the load profile', () => {
  it('sums each phase, an unfinished one counted up to now', () => {
    const d = durations([{ name: 'a', start: 100, end: 300 }, { name: 'b', start: 200, end: Infinity }], 1000);
    expect(d).toEqual({ a: 200, b: 800 });
  });

  it('writes the one-line summary in seconds, with the slowest program', () => {
    expect(summaryLine(report())).toBe(
      'load 31.2 s = script 1.1 + build 2.8 + first frame 4.8 + shaders 17.0 (131 programs, 21.0 s waiting on them, slowest MeshStandardMaterial 0.9 s, parallel) + hold 5.2; alongside: fonts in at 2.0 s, sounds in at 5.9 s',
    );
  });

  it('takes the critical path to be the phases that follow one another to the hand-over', () => {
    const r = report();
    const d = durations(r.phases, r.total);
    const path = CRITICAL.reduce((n, name) => n + (d[name] ?? 0), 0);
    expect(path + d.html).toBe(r.total);
  });

  it('leaves out what has not begun', () => {
    const line = summaryLine(report({ phases: [{ name: 'script', start: 0, end: 1000 }], slowest: [], parallel: false }));
    expect(line).toBe('load 31.2 s = script 1.0');
  });

  it('writes the full breakdown a line a phase', () => {
    const t = fullText(report());
    expect(t).toContain('gpu Intel UHD · warm-up full · parallel shader compile yes');
    expect(t).toContain('shaders      9.0 s → 26.0 s  (17.0 s)');
    expect(t).toContain('0.90 s  MeshStandardMaterial');
  });
});
