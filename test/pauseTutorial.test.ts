/**
 * Ed, 2026-12-08: no instructions when a run starts from Play (the opening hint is gone), and a tutorial button at the
 * bottom of the pause screen that asks "End this run and start the tutorial?" first (question 526). The game has no DOM
 * under vitest, so this reads the page and the code; the flow itself (button, T, Yes, No, Esc) was checked in Chromium.
 */
import { describe, expect, it } from 'vitest';
import page from '../index.html?raw';
import hud from '../src/hud.ts?raw';
import main from '../src/main.ts?raw';

describe('the opening hint and the pause screen’s tutorial button (Ed, 2026-12-08)', () => {
  it('shows no hint when a run starts from Play', () => {
    expect(page).not.toContain('id="banner"');
    expect(hud).not.toMatch(/showStart|Swipe up \+1|Up arrow \+1/);
    expect(main).not.toContain('showStart');
  });

  it('has a tutorial button inside the pause screen, and a confirm with Yes and No', () => {
    const paused = page.slice(page.indexOf('<div id="paused"'), page.indexOf('<div id="lesson"'));
    expect(paused).toContain('<button class="learn" type="button">tutorial</button>');
    expect(paused).toContain('End this run and start the tutorial?');
    expect(paused).toMatch(/<button class="yes"[^>]*>Yes<\/button><button class="no"[^>]*>No<\/button>/);
  });

  it('goes through the confirm from T on the pause screen, and Esc closes the confirm rather than resuming', () => {
    expect(main).toMatch(/if \(paused && !hud\.sharing\) hud\.askTutorial\(\);/);
    const handler = main.slice(main.indexOf('if (hud.confirming) {'));
    expect(handler.indexOf("e.key === 'Escape'")).toBeLessThan(handler.indexOf('togglePause()'));
    expect(handler.slice(0, handler.indexOf('return;'))).toContain('hud.closeConfirm()');
  });
});
