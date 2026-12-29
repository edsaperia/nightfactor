/** The game without hyperspace's three levels, which is what everyone plays until the day src/levelsOn.ts says otherwise: nothing of theirs is loaded, made or kept. */
import { describe, expect, it } from 'vitest';
import { asksForLevels, keptAs, levels, LEVELS_ARE_THE_GAME, levelsText } from '../src/levelsOn';
import { kit } from '../src/render/levelsKit';
import { Hyperspace } from '../src/render/hyperspace';
import { decodeReplay, encodeReplay, LEVELS_RULES, Recorder, replayFlags, replayTuning, RULES, TODAYS_RULES } from '../src/replay';
import { createState } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';
import { levelsOnly } from '../vite-offline';

const FILES = import.meta.glob('../src/**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

/** every file under src/ reached from `from` by imports that are not types' and not `import()` */
function reached(from: string, seen = new Set<string>()): Set<string> {
  if (seen.has(from)) return seen;
  seen.add(from);
  for (const m of FILES[from].matchAll(/^(?:import|export)\s+(?!type\b)(?:[^'"]*?\sfrom\s+)?['"](\.[^'"]+)['"]/gm)) {
    const parts = from.split('/').slice(0, -1);
    for (const x of m[1].split('/')) if (x === '..') parts.pop(); else if (x !== '.') parts.push(x);
    const at = `${parts.join('/')}.ts`;
    if (at in FILES) reached(at, seen);
  }
  return seen;
}

describe('the levels: the game, and off with ?levels=0', () => {
  it('are on unless ?levels=0 asks otherwise (Ed, 2026-12-29: "Let\'s put the new hyperspace live")', () => {
    expect(LEVELS_ARE_THE_GAME).toBe(true);
    expect(levels.on).toBe(true);
    expect(tuning.hyperLevels).toBe(true);
    for (const v of [null, '', '1', 'index', 'true']) expect(asksForLevels(v), String(v)).toBe(true);
    expect(asksForLevels('0')).toBe(false);
    expect(kit.now).toBeNull();
  });

  it('are in none of the files the game starts with', () => {
    const files = [...reached('../src/main.ts')];
    expect(files.length).toBeGreaterThan(80);
    const theirs = files.filter((f) => /render\/(levels|level[A-Z][A-Za-z]*|levelsCamera|cave[A-Z]?\w*|cloud[A-Z]?\w*)\.ts$|\/(caves|clouds)\/|choice(s|Panel)\.ts$/.test(f));
    // (the door to them, and a small table of numbers the road's shape reads)
    expect(theirs.filter((f) => !/\/(levelsKit|levelLook)\.ts$/.test(f))).toEqual([]);
  });

  it('build none of their drawing', () => {
    const h = new Hyperspace() as unknown as Record<string, unknown>;
    for (const k of ['deck', 'ground', 'caves']) expect(h[k], k).toBeNull();
  });

  it('are left out of every shader that has a part for them', () => {
    expect(levelsText('a\n//@levels\nb\n//@else\nc\n//@end\nd', false)).toBe('a\nc\nd');
    expect(levelsText('a\n//@levels\nb\n//@else\nc\n//@end\nd', true)).toBe('a\nb\nd');
    let marked = 0;
    for (const [f, text] of Object.entries(FILES)) {
      const open = text.match(/^\s*\/\/@levels$/gm)?.length ?? 0, end = text.match(/^\s*\/\/@end$/gm)?.length ?? 0;
      expect(open, f).toBe(end);
      if (open) marked++;
    }
    expect(marked).toBeGreaterThan(3);
  });

  it('keep what a player has under the game\'s own names, and the game without them apart', () => {
    expect(keptAs('nightfactor.best')).toBe('nightfactor.best');
    levels.on = false;
    try { expect(keptAs('nightfactor.best')).toBe('nightfactor.best.nolevels'); } finally { levels.on = true; }
  });

  it('could be set aside from the offline copy, were they behind a switch again: what is reached through them alone', () => {
    const c = (fileName: string, imports: string[] = [], dynamicImports: string[] = []) => ({ type: 'chunk' as const, fileName, code: '', imports, dynamicImports });
    const files = [c('assets/main-a.js', ['assets/both-a.js'], ['assets/levels-a.js', 'assets/choices-a.js', 'assets/lazy-a.js']), c('assets/both-a.js'), c('assets/lazy-a.js'),
      c('assets/levels-a.js', ['assets/both-a.js', 'assets/theirs-a.js']), c('assets/theirs-a.js'), c('assets/choices-a.js', ['assets/main-a.js'], ['assets/choicePanel-a.js']), c('assets/choicePanel-a.js')];
    const bundle = { 'index.html': { type: 'asset' as const, fileName: 'index.html', source: '<script src="/assets/main-a.js">' }, ...Object.fromEntries(files.map((f) => [f.fileName, f])) };
    expect(levelsOnly(bundle)).toEqual(['assets/choicePanel-a.js', 'assets/choices-a.js', 'assets/levels-a.js', 'assets/theirs-a.js']);
  });

  it('are what a code of rules 31 plays on and one before it does not, whichever the page has', () => {
    const code = (rules: number) => {
      replayFlags.rules = rules;
      try { return encodeReplay(new Recorder(7, 2, 3).replay(createState(7, tuning))); } finally { replayFlags.rules = TODAYS_RULES; }
    };
    expect(TODAYS_RULES).toBe(RULES);
    const before = decodeReplay(code(LEVELS_RULES - 1)), theirs = decodeReplay(code(RULES));
    expect(before.rules).toBe(LEVELS_RULES - 1);
    expect(replayTuning(before).hyperLevels).toBe(false);
    expect(theirs.rules).toBeUndefined();
    expect(replayTuning(theirs).hyperLevels).toBe(true);
    for (const on of [true, false]) {
      levels.on = on;
      try { for (const [r, want] of [[before, false], [theirs, true]] as const) expect({ ...tuning, hyperLevels: on, ...replayTuning(r) }.hyperLevels).toBe(want); } finally { levels.on = true; }
    }
  });
});
