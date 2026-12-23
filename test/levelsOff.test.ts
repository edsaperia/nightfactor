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

describe('the levels, behind ?levels=1', () => {
  it('are off unless asked for', () => {
    expect(LEVELS_ARE_THE_GAME).toBe(false);
    expect(levels.on).toBe(false);
    expect(tuning.hyperLevels).toBe(false);
    for (const v of [null, '', '0', 'index', 'true']) expect(asksForLevels(v), String(v)).toBe(false);
    expect(asksForLevels('1')).toBe(true);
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

  it('keep nothing between visits under the game\'s own names', () => {
    expect(keptAs('nightfactor.best')).toBe('nightfactor.best');
    levels.on = true;
    try { expect(keptAs('nightfactor.best')).toBe('nightfactor.best.levels'); } finally { levels.on = false; }
  });

  it('are no part of the offline copy: only what is reached through them alone is set aside', () => {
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
    const now = decodeReplay(code(TODAYS_RULES)), theirs = decodeReplay(code(RULES));
    expect(now.rules).toBeUndefined();
    expect(replayTuning(now).hyperLevels).toBe(false);
    expect(theirs.rules).toBe(LEVELS_RULES);
    expect(replayTuning(theirs).hyperLevels).toBe(true);
    for (const on of [true, false]) {
      levels.on = on;
      try { for (const [r, want] of [[now, false], [theirs, true]] as const) expect({ ...tuning, hyperLevels: on, ...replayTuning(r) }.hyperLevels).toBe(want); } finally { levels.on = false; }
    }
  });
});
