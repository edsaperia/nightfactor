import { describe, expect, it } from 'vitest';
import { CRITICAL, curveGaps, curveLine, durations, fullText, summaryLine, type LoadReport } from '../src/loadProfile';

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

  it('puts the programs on the first frame when the warm-up waits for the title card, and the title warm after the load', () => {
    const line = summaryLine(
      report({
        total: 13000,
        phases: [
          { name: 'html', start: 0, end: 300 },
          { name: 'script', start: 300, end: 600 },
          { name: 'build', start: 600, end: 1900 },
          { name: 'first frame', start: 1900, end: 7500 },
          { name: 'shaders', start: 7500, end: 11300 },
          { name: 'samples', start: 7500, end: 8500 },
          { name: 'compile', start: 8500, end: 11300 },
          { name: 'hold', start: 11300, end: 13000 },
        ],
        programs: 108,
        compileMs: 3800,
        slowest: [],
        counts: { draws: 124 },
        title: { start: 13000, end: 20500, phases: [{ name: 'draw', start: 13000, end: 20500 }], programs: 1, compileMs: 100, draws: 124 },
      }),
    );
    expect(line).toBe(
      'load 13.0 s = script 0.3 + build 1.3 + first frame 5.6 + shaders 3.8 (samples 1.0, compile 2.8, 108 programs, 3.8 s waiting on them, parallel) + hold 1.7; title warm 7.5 s (draw 7.5 (124 copies), 1 programs, 0.1 s waiting on them), done at 20.5 s',
    );
  });

  it('says when the title warm is still going', () => {
    const line = summaryLine(report({ phases: [{ name: 'first frame', start: 0, end: 1000 }], slowest: [], title: { start: 1000, end: Infinity, phases: [], programs: 0, compileMs: 0 } }));
    expect(line).toBe('load 31.2 s = first frame 1.0 (131 programs, 21.0 s waiting on them, parallel); title warm still going');
  });
});

describe("the loading screen's curve: its frame gaps by phase", () => {
  const phases = [
    { name: 'script', start: 0, end: 1000 },
    { name: 'shaders', start: 1000, end: 6000 },
    { name: 'fonts', start: 0, end: 20000 },
    { name: 'rehearsal', start: 6000, end: 15000 },
    { name: 'hold', start: 15000, end: 20000 },
  ];

  it('gives a gap to the critical phase it overlaps most, and counts those over 100 and 33 ms', () => {
    // (ended at, ms): one inside the shaders; one begun in the shaders' last half second and run 7.5 s into the
    // rehearsal; two short ones in the hold; one not over 33 ms, ignored
    const c = curveGaps([3000, 1200, 13000, 7500, 16000, 50, 17000, 350, 18000, 20], phases, true, 900);
    expect(c.phases).toEqual({
      shaders: { worst: 1200, over100: 1, over33: 1 },
      rehearsal: { worst: 7500, over100: 1, over33: 1 },
      hold: { worst: 350, over100: 1, over33: 2 },
    });
    expect(curveLine(c)).toBe(
      'curve worst 7.5 s in rehearsal (worst by phase: shaders 1.2 s, rehearsal 7.5 s, hold 350 ms; over 100 ms: shaders 1, rehearsal 1, hold 1; over 33 ms: 4; longest: 7.5 s rehearsal, 1.2 s shaders, 350 ms hold; 900 frames, in a worker)',
    );
  });

  it('says so when the curve never missed, and where it was drawn', () => {
    expect(curveLine(curveGaps([], phases, false, 1200))).toBe('curve smooth (1200 frames, on the page)');
  });

  it('goes at the end of the load line, and by phase in the whole text', () => {
    const r: LoadReport = { total: 20000, phases, programs: 0, compileMs: 0, slowest: [], parallel: false, curve: curveGaps([13000, 7500], phases, true, 900) };
    expect(summaryLine(r)).toMatch(/; curve worst 7\.5 s in rehearsal \(/);
    expect(fullText(r)).toMatch(/rehearsal\s+worst 7\.5 s, 1 over 100 ms, 1 over 33 ms/);
  });
});

describe("the curve's long gaps are named by what the load had begun", () => {
  const phases = [
    { name: 'first frame', start: 1000, end: 4000 },
    { name: 'shaders', start: 4000, end: 8000 },
  ];
  const doings = [[1000, 'compile ahead'], [2500, 'draw ahead'], [3900, 'first frame drawn'], [4100, 'warm-up samples'], [5000, 'warm-up compile']] as const;

  it('lists the longest over 100 ms, longest first, each with the last thing begun by its start', () => {
    // (ended at, ms): 150 ms begun at 2600 (draw ahead); 278 ms begun at 3895, a moment before its work was noted;
    // 242 ms begun at 5200; 60 ms, not listed
    const c = curveGaps([2750, 150, 4173, 278, 5442, 242, 6000, 60], phases, true, 900, doings);
    expect(c.long).toEqual([
      { ms: 278, phase: 'shaders', doing: 'first frame drawn' },
      { ms: 242, phase: 'shaders', doing: 'warm-up compile' },
      { ms: 150, phase: 'first frame', doing: 'draw ahead' },
    ]);
    expect(curveLine(c)).toContain('; longest: 278 ms first frame drawn, 242 ms warm-up compile, 150 ms draw ahead; 900 frames, in a worker)');
  });

  it('says nothing of them when none is over 100 ms', () => {
    const c = curveGaps([2750, 90], phases, true, 900, doings);
    expect(c.long).toBeUndefined();
    expect(curveLine(c)).not.toContain('longest');
  });
});
