/**
 * The options panel (Ed, 2026-12-10, question 574: "give me a control that changes the parameters of this spawn
 * rate/proportion, and also adjusts the average and max lane size, which I can tweak while playing? make them + and -
 * buttons rather than a slider, and give me a "copy options" button"). A small overlay over play: each option of the
 * obstacle mix (src/obstacleMix.ts) with − and + buttons and its value, the named sets to switch between (the one on
 * is lit; "custom" once anything is changed), and "copy options". Open it with `?tune`, the O key, or the pause
 * screen's "options" link; close it with its ×; tap its title to fold it to one line. On a phone it sits in the lower
 * part of the screen, above the pause button, so the dial and the number stay in view. A change takes effect from the next rows and road the rules plan
 * (nothing already on the road changes), and is recorded in the run's replay code.
 */
import { copyText, NAMED_SETS, setName, stepOption, type MixKey, type MixOptions } from './obstacleMix';
import { mainStage, STAGE_NAMES, tierShares } from './sim/stages';

/** A stage boundary as a number: 1,000 for 10^3, and 10^3.5 for the half decades between. */
const decade = (x: number): string => (Number.isInteger(x) ? (10 ** x).toLocaleString('en-GB') : `10^${x}`);

const ROWS: { key: MixKey; label: string; show: (o: MixOptions) => string }[] = [
  { key: 'below', label: 'no bigger than you', show: (o) => `${o.below}%` },
  { key: 'above', label: 'just above you', show: (o) => `${o.above}%` },
  { key: 'spread', label: 'spread above', show: (o) => `${o.spread}%` },
  { key: 'reach', label: '"just above": primes', show: (o) => String(o.reach) },
  { key: 'top', label: 'spread up to', show: (o) => `×${o.top.toLocaleString('en-GB')}` },
  { key: 'lanes', label: 'road lanes, average', show: (o) => String(o.lanes) },
  { key: 'maxLanes', label: 'road lanes, most', show: (o) => String(o.maxLanes) },
  { key: 'extras', label: 'extras below 340', show: (o) => (o.extras ? 'on' : 'off') },
  // Stages and size by comparison (question 578): how the road is drawn, by stage or by the primes' values.
  { key: 'stages', label: 'classes', show: (o) => (o.stages ? 'by stage' : 'by value') },
  { key: 'industry', label: 'industry from', show: (o) => decade(o.stageFrom[0]) },
  { key: 'military', label: 'military from', show: (o) => decade(o.stageFrom[1]) },
  { key: 'warzone', label: 'war zone from', show: (o) => decade(o.stageFrom[2]) },
  { key: 'mid', label: 'mid things (of ≤ you)', show: (o) => `${o.mid}%` },
  // Columns of cones, traffic jams and tank platoons (Ed, 2026-12-10): how often one comes, minutes of play on average.
  { key: 'cones', label: 'columns, every', show: (o) => (o.cones ? `${o.cones} min` : 'off') },
  // Markets (Ed, 2026-12-10, question 597): how often one comes, minutes of play on average.
  { key: 'market', label: 'markets, due every', show: (o) => (o.market ? `${o.market} min` : 'off') },
];

const CSS = `
#tune{position:fixed;z-index:60;right:max(8px,env(safe-area-inset-right));top:max(8px,env(safe-area-inset-top));width:min(340px,calc(100vw - 16px));
 max-height:calc(100vh - 16px);overflow:auto;background:rgba(8,6,16,.88);color:#f3ecff;border:1px solid rgba(255,255,255,.22);border-radius:12px;
 font:14px/1.25 system-ui,-apple-system,sans-serif;padding:10px 10px 12px;box-shadow:0 6px 24px rgba(0,0,0,.5);touch-action:manipulation;user-select:none;-webkit-user-select:none}
#tune[hidden]{display:none}
#tune .head{display:flex;align-items:center;gap:8px;margin-bottom:8px}
#tune .head b{flex:1;font-size:15px;letter-spacing:.04em;cursor:pointer;min-height:36px;display:flex;align-items:center}
#tune .head b::after{content:' ▾';opacity:.6}
#tune.folded .head b::after{content:' ▸'}
#tune.folded > :not(.head){display:none}
#tune.folded .head{margin-bottom:0}
#tune .head .set{font-weight:600;color:#ffd36a;margin-left:.3em}
#tune button{font:inherit;color:inherit;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.25);border-radius:9px;cursor:pointer}
#tune button:active{background:rgba(255,255,255,.28)}
#tune .x{width:40px;height:40px;font-size:20px}
#tune .sets{display:flex;gap:6px;margin-bottom:8px;flex-wrap:wrap}
#tune .sets button{flex:1;min-height:40px;padding:0 10px}
#tune .sets button.on{background:#ffd36a;color:#140c00;border-color:#ffd36a}
#tune .row{display:grid;grid-template-columns:1fr 44px 74px 44px;align-items:center;gap:6px;margin:5px 0}
#tune .row .v{text-align:center;font-variant-numeric:tabular-nums;font-weight:600}
#tune .row button{height:44px;font-size:22px;line-height:1}
#tune .row button:disabled{opacity:.3}
#tune .about{font-size:12px;opacity:.75;margin:2px 0 8px}
#tune .copy{width:100%;min-height:44px;margin-top:8px;font-weight:600}
#tune .note{font-size:12px;opacity:.7;margin-top:6px}
#tune .stage{font-size:12px;margin:2px 0 6px;color:#cfe7ff}
#tune .row.off{opacity:.45}
/* On a phone (portrait): in the lower part of the screen, above the pause button, so the dial and the number stay in view. */
@media (max-width:600px) and (min-aspect-ratio:0) and (orientation:portrait){
 #tune{top:auto;bottom:calc(64px + env(safe-area-inset-bottom));padding:8px 8px 10px;max-height:min(560px,calc(100vh - 290px))}
 #tune .head{margin-bottom:6px}
 #tune .x{width:36px;height:36px}
 #tune .sets{margin-bottom:4px}
 #tune .sets button{min-height:36px}
 #tune .about,#tune .note{display:none}
 #tune .row{margin:3px 0;grid-template-columns:1fr 42px 64px 42px}
 #tune .row button{height:40px}
 #tune .copy{min-height:40px;margin-top:6px}
}
`;

export class TunePanel {
  readonly el: HTMLDivElement;
  private values = new Map<MixKey, HTMLElement>();
  private buttons = new Map<MixKey, [HTMLButtonElement, HTMLButtonElement]>();
  private setButtons: HTMLButtonElement[] = [];
  private setLabel: HTMLElement;
  private about: HTMLElement;
  private copyButton: HTMLButtonElement;
  private timer = 0;

  /**
   * @param get the options now
   * @param set apply new options (the game records them in the replay and hands them to the rules)
   */
  private stageLine: HTMLElement;
  private rowEls = new Map<MixKey, HTMLElement>();

  /** @param number the number you are on now, for the stage line */
  constructor(private get: () => MixOptions, private set: (o: MixOptions) => void, private number: () => number = () => 2) {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    const el = (this.el = document.createElement('div'));
    el.id = 'tune';
    el.hidden = true;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Obstacle mix options');
    const head = document.createElement('div');
    head.className = 'head';
    const title = document.createElement('b');
    title.textContent = 'Options: ';
    this.setLabel = document.createElement('span');
    this.setLabel.className = 'set';
    title.appendChild(this.setLabel);
    // Tap the title to fold the panel down to this one line (the road shows again), and again to open it out.
    title.addEventListener('click', () => this.el.classList.toggle('folded'));
    const close = document.createElement('button');
    close.className = 'x';
    close.type = 'button';
    close.textContent = '×';
    close.setAttribute('aria-label', 'Close the options');
    close.addEventListener('click', () => this.toggle(false));
    head.append(title, close);
    el.appendChild(head);
    const sets = document.createElement('div');
    sets.className = 'sets';
    for (const s of NAMED_SETS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = s.name;
      b.addEventListener('click', () => this.apply({ ...s.options }));
      this.setButtons.push(b);
      sets.appendChild(b);
    }
    el.appendChild(sets);
    this.about = document.createElement('div');
    this.about.className = 'about';
    el.appendChild(this.about);
    // What the road is drawn as here: the stage, and the share of each size tier (question 578).
    this.stageLine = document.createElement('div');
    this.stageLine.className = 'stage';
    el.appendChild(this.stageLine);
    for (const row of ROWS) {
      const r = document.createElement('div');
      r.className = 'row';
      const label = document.createElement('span');
      label.textContent = row.label;
      const minus = document.createElement('button');
      minus.type = 'button';
      minus.textContent = '−';
      minus.setAttribute('aria-label', `${row.label}: less`);
      const value = document.createElement('span');
      value.className = 'v';
      const plus = document.createElement('button');
      plus.type = 'button';
      plus.textContent = '+';
      plus.setAttribute('aria-label', `${row.label}: more`);
      minus.addEventListener('click', () => this.apply(stepOption(this.get(), row.key, -1)));
      plus.addEventListener('click', () => this.apply(stepOption(this.get(), row.key, 1)));
      r.append(label, minus, value, plus);
      this.values.set(row.key, value);
      this.rowEls.set(row.key, r);
      this.buttons.set(row.key, [minus, plus]);
      el.appendChild(r);
    }
    this.copyButton = document.createElement('button');
    this.copyButton.type = 'button';
    this.copyButton.className = 'copy';
    this.copyButton.textContent = 'copy options';
    this.copyButton.addEventListener('click', () => this.copy());
    el.appendChild(this.copyButton);
    const note = document.createElement('div');
    note.className = 'note';
    note.textContent = 'Changes apply to the rows and road planned from now on. O opens and closes this.';
    el.appendChild(note);
    // Taps here are the panel's, not the game's (keys too: the arrows and space still steer once focus leaves it).
    for (const type of ['pointerdown', 'pointerup', 'touchstart', 'touchend'] as const) el.addEventListener(type, (e) => e.stopPropagation());
    document.body.appendChild(el);
    this.refresh();
  }

  /** the rows added after the mix's (addRow): drawing only, not part of the options or the replay */
  private extra: { value: HTMLElement; show: () => string }[] = [];

  /**
   * A row of its own after the obstacle mix's, with − and + buttons: for settings of the drawing that are not the
   * mix's (the mechs' stomping cycle), so not copied with the options nor recorded in the replay code.
   */
  /** a row of − and + buttons; `top`: above the panel's other rows (each one so added goes above those added before it) */
  addRow(label: string, show: () => string, step: (dir: -1 | 1) => void, top = false): void {
    const r = document.createElement('div');
    r.className = 'row';
    const name = document.createElement('span');
    name.textContent = label;
    const minus = document.createElement('button');
    minus.type = 'button';
    minus.textContent = '−';
    minus.setAttribute('aria-label', `${label}: less`);
    const value = document.createElement('span');
    value.className = 'v';
    const plus = document.createElement('button');
    plus.type = 'button';
    plus.textContent = '+';
    plus.setAttribute('aria-label', `${label}: more`);
    minus.addEventListener('click', () => { step(-1); value.textContent = show(); });
    plus.addEventListener('click', () => { step(1); value.textContent = show(); });
    r.append(name, minus, value, plus);
    value.textContent = show();
    this.extra.push({ value, show });
    this.el.insertBefore(r, top ? this.el.querySelector('.row') ?? this.copyButton : this.copyButton);
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  toggle(open = !this.open): void {
    this.el.hidden = !open;
    if (open) this.refresh();
  }

  private apply(o: MixOptions): void {
    this.set(o);
    this.refresh();
  }

  /** Show the options as they are now. */
  refresh(): void {
    const o = this.get();
    const name = setName(o);
    this.setLabel.textContent = name;
    const set = NAMED_SETS.find((s) => s.name === name);
    this.about.textContent = set ? set.about : 'changed from the named sets';
    this.refreshStage(o);
    for (const k of ['industry', 'military', 'warzone', 'mid'] as const) this.rowEls.get(k)?.classList.toggle('off', !o.stages);
    this.setButtons.forEach((b, i) => b.classList.toggle('on', NAMED_SETS[i].name === name));
    for (const x of this.extra) x.value.textContent = x.show();
    for (const row of ROWS) {
      this.values.get(row.key)!.textContent = row.show(o);
      const [minus, plus] = this.buttons.get(row.key)!;
      if (row.key === 'extras') continue;
      minus.disabled = JSON.stringify(stepOption(o, row.key, -1)) === JSON.stringify(o);
      plus.disabled = JSON.stringify(stepOption(o, row.key, 1)) === JSON.stringify(o);
    }
  }

  /** The stage line: where your number is, and the share of each size tier the mix gives (or "classes by value"). */
  refreshStage(o: MixOptions = this.get()): void {
    const n = this.number();
    if (!o.stages) {
      this.stageLine.textContent = `at ${n.toLocaleString('en-GB')}: classes by the primes' values (Classic)`;
      return;
    }
    const sh = tierShares(o.below, o.above, o.spread, o.mid / 100);
    const p = (x: number) => Math.round(x * 100);
    this.stageLine.textContent = `at ${n.toLocaleString('en-GB')}: ${STAGE_NAMES[mainStage(n, { stageFrom: o.stageFrom, stageBlend: 0.5 })]} · small ${p(sh.small)} / mid ${p(sh.mid)} / heavy ${p(sh.heavy)} / giant ${p(sh.giant)}%`;
  }

  /** Copy the options as text the game reads back (an address query) with the set's name. */
  private copy(): void {
    const text = copyText(this.get());
    const done = (ok: boolean) => {
      this.copyButton.textContent = ok ? 'copied ✓' : text;
      clearTimeout(this.timer);
      this.timer = window.setTimeout(() => (this.copyButton.textContent = 'copy options'), ok ? 1600 : 8000);
    };
    try {
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(() => done(true), () => done(false));
      else done(false);
    } catch {
      done(false);
    }
  }
}
