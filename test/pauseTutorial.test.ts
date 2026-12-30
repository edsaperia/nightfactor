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
    expect(paused).toMatch(/<button class="learn" type="button">.*<span class="name">Tutorial<\/span><span class="state"><\/span><\/button>/);
    expect(paused).toContain('End this run and start the tutorial?');
    expect(paused).toMatch(/<button class="yes"[^>]*>Yes<\/button><button class="no"[^>]*>No<\/button>/);
  });

  it('goes through the confirm from T on the pause screen, and Esc closes the confirm rather than resuming', () => {
    expect(main).toMatch(/if \(paused && !hud\.sharing && !hud\.crediting\) hud\.pressTutorial\(\);/);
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
    expect(names).toEqual(['Resume', 'Ride in VR', 'Tutorial', 'QR code', 'Voice', 'Sound']);
    // (the way into a headset is not shown until the browser says there is one: docs/VR.md)
    expect(menu).toMatch(/<button class="vr" type="button" hidden/);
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
  it('wires Resume to the pause handler and Sound to the sound, and Esc closes the credits', () => {
    expect(hud).toMatch(/querySelector<HTMLButtonElement>\('\.resume'\)[\s\S]{0,300}onPause\(\)/);
    expect(hud).toMatch(/querySelector<HTMLButtonElement>\('\.sound'\)[\s\S]{0,300}this\.toggleSound\(\)/);
    expect(main).toMatch(/if \(hud\.sharing \|\| hud\.crediting\) \{[\s\S]{0,200}hud\.closeCredits\(\)/);
  });
});

/** Ed, 2026-12-09: four changes to the pause button, the sound button and the pause screen's tutorial button. */
describe('the gear, no sound button in play, and the tutorial button (Ed, 2026-12-09)', () => {
  const corner = page.slice(page.indexOf('<div id="hud"'), page.indexOf('<div id="paused"'));
  it('has a gear for the pause button, labelled for pause and settings, and no ♫ button in play', () => {
    expect(corner).toMatch(/<button id="pause" type="button" aria-label="Pause and settings"><svg[^>]*>[\s\S]*stroke-dasharray/);
    expect(page).not.toContain('id="mute"');
    expect(page).not.toMatch(/#mute\b/);
    expect(hud).not.toContain("el<HTMLButtonElement>('mute')");
    // The gear is alone in the bottom right, where the sound button stood.
    expect(page).toMatch(/#pause \{\s*position: absolute; right: 14px; bottom: 16px;/);
  });
  it('keeps sound on the pause screen’s Sound switch', () => {
    const paused = page.slice(page.indexOf('<div id="paused"'), page.indexOf('<div id="lesson"'));
    expect(paused).toMatch(/class="sound toggle"/);
    expect(hud).toMatch(/toggleSound\(\): void \{[\s\S]{0,120}this\.onMute\(this\.muted\)/);
  });
  it('lights the tutorial button in the tutorial, and a press there ends it; outside, asks only from a score of 12', () => {
    const press = hud.slice(hud.indexOf('  pressTutorial(): void {'), hud.indexOf('  private showTutorial('));
    expect(press).toMatch(/if \(game\.running\(\)\) game\.end\(\);\s*else if \(game\.score\(\) < TUTORIAL_CONFIRM_FROM\) game\.start\(\);\s*else this\.askTutorial\(\);/);
    expect(hud).toContain('export const TUTORIAL_CONFIRM_FROM = 12;');
    expect(hud).toMatch(/if \(on\) this\.showTutorial\(this\.tutorialGame\?\.running\(\) \?\? false\);/);
    expect(page).toMatch(/#paused \.menu \.learn\.on \{/);
    expect(main).toMatch(/score: \(\) => state\.score,/);
    // The tutorial keeps the run's high score (Ed, 2026-12-09, question 548), for the display only.
    expect(main).toMatch(/hud\.keptPeak = hud\.shownPeak\(state\);\s*state = createState\(newSeed\(\), tuning\);/);
    expect(hud).toMatch(/return Math\.max\(state\.peak, this\.keptPeak\);/);
    expect(main).toMatch(/hud\.showPaused\(true, hud\.shownPeak\(state\), posed\);/);
    expect(main).toMatch(/function endTutorial\(\): void \{[\s\S]{0,120}tutorial\.quit\(\);\s*resume\(\);/);
  });
});
