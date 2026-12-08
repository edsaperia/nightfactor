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
    expect(paused).toMatch(/<button class="learn" type="button">.*<span class="name">Tutorial<\/span><\/button>/);
    expect(paused).toContain('End this run and start the tutorial?');
    expect(paused).toMatch(/<button class="yes"[^>]*>Yes<\/button><button class="no"[^>]*>No<\/button>/);
  });

  it('goes through the confirm from T on the pause screen, and Esc closes the confirm rather than resuming', () => {
    expect(main).toMatch(/if \(paused && !hud\.sharing && !hud\.crediting\) hud\.askTutorial\(\);/);
    const handler = main.slice(main.indexOf('if (hud.confirming) {'));
    expect(handler.indexOf("e.key === 'Escape'")).toBeLessThan(handler.indexOf('togglePause()'));
    expect(handler.slice(0, handler.indexOf('return;'))).toContain('hud.closeConfirm()');
  });
});

/** Ed, 2026-12-08, question 528 (layout A): every control the pause screen had is still there, in plain words. */
describe('the pause screen’s controls (Ed, 2026-12-08, question 528)', () => {
  const paused = page.slice(page.indexOf('<div id="paused"'), page.indexOf('<div id="lesson"'));
  const menu = paused.slice(paused.indexOf('<div class="menu">'), paused.indexOf('<div class="foot">'));
  it('has Resume, Tutorial, QR code, and the Voice and Sound switches in one menu, in that order', () => {
    const names = [...menu.matchAll(/<span class="name">([^<]+)<\/span>/g)].map((m) => m[1]);
    expect(names).toEqual(['Resume', 'Tutorial', 'QR code', 'Voice', 'Sound']);
    expect(menu).toMatch(/class="whisper toggle"[^>]*aria-pressed/);
    expect(menu).toMatch(/class="sound toggle"[^>]*aria-pressed/);
  });
  it('keeps Credits, the copyright and Debug in the footer, and the licence credit one tap away', () => {
    const foot = paused.slice(paused.indexOf('<div class="foot">'), paused.indexOf('<div class="confirm"'));
    expect(foot).toContain('class="credits"');
    expect(foot).toContain('<a href="https://edsaperia.com"');
    expect(foot).toContain('class="copydebug"');
    const card = paused.slice(paused.indexOf('<div class="creditcard"'));
    expect(card).toContain('オルガ・ホルツ');
    expect(card).toContain('The Riemann Hypothesis for humans');
    expect(card).toContain('arXiv:2612.03144・CC&nbsp;BY&nbsp;4.0');
    expect(card).toContain('Kokoro（Apache-2.0）');
    expect(card).toContain('<a href="https://edsaperia.com"');
  });
  it('wires Resume to the pause handler and Sound to the sound button, and Esc closes the credits', () => {
    expect(hud).toMatch(/querySelector<HTMLButtonElement>\('\.resume'\)[\s\S]{0,300}onPause\(\)/);
    expect(hud).toMatch(/querySelector<HTMLButtonElement>\('\.sound'\)[\s\S]{0,300}this\.mute\.click\(\)/);
    expect(main).toMatch(/if \(hud\.sharing \|\| hud\.crediting\) \{[\s\S]{0,200}hud\.closeCredits\(\)/);
  });
});
