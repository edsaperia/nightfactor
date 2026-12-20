import { describe, expect, it } from 'vitest';
import { hitchLine } from '../src/perf';

describe('the hitch log says where the game was (REPORT 14)', () => {
  it('tags a hitch with what the game was showing', () => {
    const h = { at: 12.4, ms: 528, js: 416, what: 'render passes 337ms', where: '175 m on 2', stage: 'loading' };
    expect(hitchLine(h)).toBe('  12.4s 528ms (js 416) [loading] 175 m on 2 | render passes 337ms');
    expect(hitchLine({ ...h, stage: 'play' })).toContain('[play] 175 m');
  });
  it('leaves the tag out where the page gives no stage', () => {
    expect(hitchLine({ at: 1, ms: 60, js: 2, what: 'nothing noted', where: '3 m on 2', stage: '' })).toBe('  1.0s 60ms (js 2) 3 m on 2 | nothing noted');
  });
});
