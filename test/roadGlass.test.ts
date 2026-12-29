/** The road's crystal and its sliders (`?roadglass`, src/roadPanel.ts; Ed, 2026-12-29). */
import './onLevels';
import { describe, expect, it } from 'vitest';
import { DECK_FRAG } from '../src/render/levelDeck';
import { roadGlass } from '../src/render/levelLook';
import { changes, readGlass } from '../src/roadPanel';

describe('the road\'s crystal by its sliders', () => {
  it('copies only what was changed, and reads it back', () => {
    const game = { ...roadGlass }, now = { ...game, one: 0.86123, colours: 'neon' as const, picked: '#12ab9F' };
    expect(changes(game, { ...game })).toEqual({});
    const said = changes(game, now), back = { ...game };
    expect(said).toEqual({ one: 0.861, colours: 'neon', picked: '#12ab9F' });
    readGlass(JSON.stringify(said), back);
    expect(back).toEqual({ ...now, one: 0.861 });
  });
  it('takes nothing that is not one of its settings', () => {
    const game = { ...roadGlass }, into = { ...game };
    for (const bad of [null, '', 'x', '[]', '7', 'null', '{"film":"3"}', '{"film":null}', '{"colours":"red"}', '{"picked":"url(x)"}', '{"other":1}', '{"pick":1}']) readGlass(bad, into);
    expect(into).toEqual(game);
  });
  it('is as it was before it had them, where nothing is changed', () => {
    expect(roadGlass).toMatchObject({ colours: 'trees', spread: 1, start: 0, one: 0, pale: 0, drift: 0, line: 0, glow: 0, solid: 1, under: 0.5 });
    expect(DECK_FRAG.match(/uFilm|uRing|uTone|uMore/g)!.length).toBeGreaterThan(10);
  });
});
