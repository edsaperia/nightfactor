/** The title card's way out (src/titleExit.ts): the grow the page sets each frame is the one the CSS transition drew. */
import { describe, expect, it } from 'vitest';
import { easeOut, titleExitScale, TITLE_EXIT_GROW, TITLE_EXIT_S } from '../src/titleExit';
import html from '../index.html?raw';

describe("the title card's way out", () => {
  it("eases as CSS's ease-out does", () => {
    expect(easeOut(0)).toBe(0);
    expect(easeOut(1)).toBe(1);
    // cubic-bezier(0, 0, 0.58, 1) at a quarter, a half and three quarters of the time
    expect(easeOut(0.25)).toBeCloseTo(0.3781, 3);
    expect(easeOut(0.5)).toBeCloseTo(0.6846, 3);
    expect(easeOut(0.75)).toBeCloseTo(0.9065, 3);
    for (let x = 0; x < 1; x += 0.01) expect(easeOut(x + 0.01)).toBeGreaterThan(easeOut(x));
  });

  it('grows from its own size to 6% bigger over the fade, and stays there', () => {
    expect(titleExitScale(0)).toBe(1);
    expect(titleExitScale(TITLE_EXIT_S * 1000)).toBe(1 + TITLE_EXIT_GROW);
    expect(titleExitScale(5000)).toBe(1 + TITLE_EXIT_GROW);
  });

  it("matches the page's own figures, and the page leaves the grow to it", () => {
    const rule = /#title \{[^}]*\}/.exec(html)![0];
    expect(rule).toContain(`transition: opacity ${TITLE_EXIT_S}s ease-out, visibility 0s ${TITLE_EXIT_S}s;`);
    expect(rule).toContain(`transform: scale(${1 + TITLE_EXIT_GROW});`);
    // (a transition on transform draws the whole card again as it starts)
    expect(rule).not.toMatch(/transition:[^;]*transform/);
  });
});
