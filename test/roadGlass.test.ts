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
  it('is as Ed set it on the panel (question 765)', () => {
    expect(roadGlass).toMatchObject({colours: 'spectral', start: 0.05, spread: 0.3, film: 0.15, index: 1.5, swell: 0, swellLength: 0.3, through: 0, reflect: 0, sheen: 0, bright: 0.6, under: 0.45, solid: 0.1, glow: 0.05});
    expect(roadGlass).toMatchObject({ drift: 0, one: 0, pick: false, pale: 0, line: 0 });
    expect(DECK_FRAG.match(/uFilm|uRing|uTone|uMore/g)!.length).toBeGreaterThan(10);
  });
});
