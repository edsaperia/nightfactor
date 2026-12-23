/**
 * The panel for Ed's choices (src/choices.ts), on the ride page and with `?choices` only: a small button over the game opens a
 * sheet along the bottom, the ride holding still above it. A look chosen shrinks the sheet to a strip with that question alone, so
 * the road is seen as it is flicked between its options in one place. A choice
 * that is one of the rules, or changes how the roads are laid, begins the ride again when the sheet is closed.
 */
import { beginsAgain, CHOICES, choiceLine, chosen, PLACES, type Place } from './choices';

export interface PanelGame {
  /** the ride holds still (the sheet is open), or goes on */
  hold(on: boolean): void;
  /** choose a question's option; `drawn` afterwards */
  choose(id: number, n: number): void;
  /** begin the ride again: from a place, or as it began */
  again(place?: Place): void;
  /** the number falls below the starfield, as if a minute ago, and crosses again a moment later */
  cross(): void;
}

const CSS = `
#choices{position:fixed;z-index:8;right:max(12px,env(safe-area-inset-right));top:max(12px,env(safe-area-inset-top));min-width:44px;height:44px;padding:0 14px;border:1px solid #ffffff55;border-radius:22px;background:#0b0820cc;color:#fff;font:600 15px system-ui,sans-serif;cursor:pointer;pointer-events:auto;touch-action:manipulation}
#choicesheet{position:fixed;z-index:20;left:0;right:0;bottom:0;max-height:58vh;overflow-y:auto;overscroll-behavior:contain;padding:14px 14px max(16px,env(safe-area-inset-bottom));background:#0b0820f2;color:#efe9ff;font:16px/1.35 system-ui,sans-serif;border-top:1px solid #ffffff33;pointer-events:auto;touch-action:pan-y;user-select:text;-webkit-user-select:text}
#choicesheet>div{max-width:560px;margin:0 auto}
#choicesheet button{min-height:44px;padding:8px 12px;border:1px solid #ffffff33;border-radius:8px;background:#1d1640;color:inherit;font:inherit;text-align:left;cursor:pointer;touch-action:manipulation}
#choicesheet button[aria-pressed=true]{background:#ffd76a;border-color:#ffd76a;color:#1a1206;font-weight:600}
#choicesheet button:focus-visible,#choices:focus-visible{outline:3px solid #7fd6ff;outline-offset:2px}
#choicesheet h2{margin:16px 0 6px;font-size:16px;font-weight:600}#choicesheet h2 small{font-weight:400;color:#b9aede}
#choicesheet .options{display:grid;gap:6px}#choicesheet .places{display:flex;flex-wrap:wrap;gap:6px}
#choicesheet .top{position:sticky;top:-14px;z-index:1;display:flex;justify-content:space-between;align-items:center;gap:8px;margin:-14px 0 0;padding:10px 0;background:#0b0820}
#choicesheet .strip{display:flex;gap:6px;align-items:center;flex-wrap:wrap}#choicesheet .strip button{min-width:48px;text-align:center}#choicesheet .strip .to{margin-left:auto}
#choicesheet p{margin:0 0 8px}
#choicesheet .note{margin:0;color:#ffd76a;font-size:15px}
#choicesheet .copy{display:flex;gap:6px}#choicesheet input{flex:1;min-width:0;padding:8px 10px;border:1px solid #ffffff33;border-radius:8px;background:#05030d;color:inherit;font:16px ui-monospace,monospace}
`;

export function choicePanel(game: PanelGame): void {
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', props: Partial<HTMLElementTagNameMap[K]> = {}): HTMLElementTagNameMap[K] => Object.assign(document.createElement(tag), { textContent: text }, props);
  document.head.append(el('style', CSS));
  const button = el('button', 'Choices', { id: 'choices', type: 'button' });
  const sheet = el('section', '', { id: 'choicesheet', hidden: true });
  sheet.setAttribute('aria-label', 'Choices');
  document.body.append(button, sheet);
  // (no touch or key of the panel's reaches the game under it)
  for (const x of [button, sheet]) for (const t of ['pointerdown', 'pointermove', 'pointerup', 'touchstart', 'touchmove', 'touchend', 'wheel'] as const) x.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
  /** the rules in force, and how the roads are laid, as the sheet was opened: the ride begins again only if one has changed when it is closed */
  let rules = '';
  const rulesNow = () => CHOICES.filter(beginsAgain).map((c) => chosen.get(c.id) ?? 0).join();

  const close = (place?: Place): void => {
    sheet.hidden = true;
    button.hidden = false;
    game.hold(false);
    if (place || rulesNow() !== rules) game.again(place);
    button.blur();
  };
  /** the one look being flicked through, the rest of the sheet put away; null: all of it */
  let one: number | null = null;
  const pick = (c: (typeof CHOICES)[number], n: number): void => {
    game.choose(c.id, n);
    one = beginsAgain(c) ? null : c.id;
    draw();
    sheet.querySelector<HTMLElement>(`[data-at="${c.id}:${n}"]`)?.focus();
  };
  const option = (c: (typeof CHOICES)[number], n: number, words: string): HTMLButtonElement => {
    const b = el('button', words, { type: 'button', onclick: () => pick(c, n) });
    b.dataset.at = `${c.id}:${n}`;
    b.setAttribute('aria-pressed', String((chosen.get(c.id) ?? 0) === n));
    return b;
  };
  const named = (c: (typeof CHOICES)[number], n: number) => `${n}. ${n ? c.options[n] : `As now: ${c.options[0]}`}`;
  const drawOne = (c: (typeof CHOICES)[number]): void => {
    const box = el('div'), strip = el('div', '', { className: 'strip' });
    c.options.forEach((_, n) => {
      const b = option(c, n, String(n));
      b.setAttribute('aria-label', named(c, n));
      strip.append(b);
    });
    strip.append(el('button', 'All', { type: 'button', className: 'to', onclick: () => { one = null; draw(); } }), el('button', 'Ride on', { type: 'button', onclick: () => close() }));
    box.append(el('p', `${c.id}. ${c.what}: ${named(c, chosen.get(c.id) ?? 0)}`), strip);
    sheet.replaceChildren(box);
  };
  const draw = (): void => {
    const alone = CHOICES.find((c) => c.id === one);
    if (alone) { drawOne(alone); return; }
    const box = el('div'), top = el('div', '', { className: 'top' });
    top.append(el('p', rulesNow() !== rules ? 'The ride starts again when you go on.' : 'The ride is holding still.', { className: 'note' }), el('button', 'Ride on', { type: 'button', onclick: () => close() }));
    box.append(top);
    for (const c of CHOICES) {
      const head = el('h2', `${c.id}. ${c.what} `), options = el('div', '', { className: 'options' });
      head.append(el('small', beginsAgain(c) ? '(starts the ride again)' : '(changes at once)'));
      c.options.forEach((_, n) => options.append(option(c, n, named(c, n))));
      box.append(head, options);
    }
    const places = el('div', '', { className: 'places' });
    for (const p of PLACES) places.append(el('button', p.name, { type: 'button', onclick: () => close(p) }));
    places.append(el('button', 'Here: fall below ten trillion and cross again', { type: 'button', onclick: () => { close(); game.cross(); } }));
    box.append(el('h2', 'Go to'), places, el('h2', 'What you chose, to paste back'));
    const copy = el('div', '', { className: 'copy' }), line = el('input', '', { readOnly: true, value: choiceLine() || 'nothing chosen yet' });
    line.setAttribute('aria-label', 'What you chose');
    const press = el('button', 'Copy', { type: 'button' });
    press.onclick = () => {
      const picked = () => { line.focus(); line.select(); press.textContent = 'Selected: copy it'; };
      // (where the page may not use the clipboard the line is selected instead)
      try { navigator.clipboard.writeText(line.value).then(() => { press.textContent = 'Copied'; }, picked); } catch { picked(); }
    };
    copy.append(line, press);
    box.append(copy);
    const at = sheet.scrollTop;
    sheet.replaceChildren(box);
    sheet.scrollTop = at;
  };
  button.onclick = () => {
    rules = rulesNow();
    one = null;
    game.hold(true);
    button.hidden = true;
    sheet.hidden = false;
    draw();
    sheet.scrollTop = 0;
  };
  // (keys are the panel's while it is open: Escape goes on)
  window.addEventListener('keydown', (e) => {
    if (sheet.hidden) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') { e.preventDefault(); close(); }
  }, { capture: true });
}
