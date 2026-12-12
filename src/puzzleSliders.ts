/**
 * The ribbon's effects menu (`?effects=1`, a test page's; it was the puzzle field's shape sliders, `?puzzle=1`; Ed, 2026-12-09: "can you just give me sliders on the screen for each of
 * these effects that I can move during gameplay?", and after they were fixed, "give back the strip effect sliders"): a small panel in the top right corner, a − and + for each of the
 * ribbon's shapes (Ed, 2026-12-09: "give me + and - buttons instead of a slider, and a copy settings button") in hyperspace (look.puzzleShape: 0 none, 1 as in the full hyperspace, up to 2), changed live. Folds to
 * its title. A finger on it is kept from the swipes under it. Drawing only: the rules never see it.
 */
const PARTS: { key: string; label: string }[] = [
  { key: 'sweep', label: 'sweeps' },
  { key: 'bow', label: 'bow' },
  { key: 'twist', label: 'twist' },
  { key: 'roll', label: 'barrel rolls' },
  { key: 'dive', label: 'rises & dives' },
  { key: 'bend', label: 'road curve' },
  { key: 'bendRate', label: 'curve rate' },
];

/** one row of the menu: a number read and set, stepped by − and + within its least and most */
interface Row { label: string; get: () => number; set: (v: number) => void; step: number; least: number; most: number; digits: number }

/**
 * @param shape look.puzzleShape
 * @param rules the rules' tuning, for the strip's poles with arches (their wave, sim.ts snakePoles: poles placed from then on)
 */
export function attachPuzzleSliders(shape: Record<string, number>, rules?: Record<string, unknown>): void {
  const ROWS: Row[] = PARTS.map((p) => ({ label: p.label, get: () => shape[p.key] ?? 0, set: (v: number) => (shape[p.key] = v), step: 0.05, least: 0, most: 2, digits: 2 }));
  if (rules && typeof rules.archPoleShare === 'number') {
    const pair = (key: string, i: number) => ({ get: () => (rules[key] as number[])[i], set: (v: number) => ((rules[key] as number[])[i] = v) });
    // (a drift is kept as metres of road a radian; shown as the kilometres of a whole drift there and back)
    const drift = (i: number) => ({ get: () => ((rules.archSnakeDrift as number[])[i] * 2 * Math.PI) / 1000, set: (v: number) => ((rules.archSnakeDrift as number[])[i] = (v * 1000) / (2 * Math.PI)) });
    ROWS.push(
      { label: 'pole density', get: () => rules.archPoleShare as number, set: (v) => (rules.archPoleShare = v), step: 0.05, least: 0, most: 1, digits: 2 },
      { label: 'wave: swings/s, least', ...pair('archSnakeHz', 0), step: 0.01, least: 0.02, most: 1, digits: 2 },
      { label: 'wave: swings/s, most', ...pair('archSnakeHz', 1), step: 0.01, least: 0.02, most: 1, digits: 2 },
      { label: 'wave: drift (km)', ...drift(1), step: 1, least: 1, most: 80, digits: 0 },
      { label: 'poles a swing, least', ...pair('archSnakePoles', 0), step: 0.5, least: 1, most: 20, digits: 1 },
      { label: 'poles a swing, most', ...pair('archSnakePoles', 1), step: 0.5, least: 1, most: 20, digits: 1 },
      { label: 'poles: drift (km)', ...drift(0), step: 1, least: 1, most: 80, digits: 0 },
      { label: 'narrow merges (share)', get: () => rules.archNarrowShare as number, set: (v) => (rules.archNarrowShare = v), step: 0.05, least: 0, most: 1, digits: 2 },
      { label: 'arch clear before (s)', get: () => rules.archClearBeforeSeconds as number, set: (v) => (rules.archClearBeforeSeconds = v), step: 0.1, least: 0, most: 3, digits: 1 },
      { label: 'arch clear after (s)', get: () => rules.archClearSeconds as number, set: (v) => (rules.archClearSeconds = v), step: 0.1, least: 0, most: 4, digits: 1 },
    );
  }
  const panel = document.createElement('div');
  panel.style.cssText =
    'position:fixed;top:calc(8px + env(safe-area-inset-top,0px));right:calc(8px + env(safe-area-inset-right,0px));z-index:50;' +
    'background:rgba(6,4,14,0.72);color:#dfe6ff;font:12px/1.3 system-ui,sans-serif;padding:6px 10px;border-radius:8px;' +
    'border:1px solid rgba(160,170,255,0.25);user-select:none;touch-action:pan-y;min-width:220px;max-height:calc(100vh - 24px);overflow-y:auto';
  const title = document.createElement('div');
  title.textContent = 'ribbon shape ▾';
  title.style.cssText = 'cursor:pointer;font-weight:600;padding:2px 0';
  panel.append(title);
  const body = document.createElement('div');
  panel.append(body);
  const btn = (text: string) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.style.cssText =
      'font:600 15px/1 system-ui,sans-serif;color:#dfe6ff;background:rgba(111,140,255,0.18);border:1px solid rgba(160,170,255,0.35);' +
      'border-radius:6px;width:34px;height:26px;padding:0;cursor:pointer;touch-action:manipulation';
    return b;
  };
  for (const r of ROWS) {
    const row = document.createElement('div');
    row.style.cssText = 'display:grid;grid-template-columns:128px 34px 40px 34px;align-items:center;gap:6px;margin:3px 0';
    const name = document.createElement('span');
    name.textContent = r.label;
    const value = document.createElement('span');
    value.style.cssText = 'text-align:center;font-variant-numeric:tabular-nums';
    const show = () => (value.textContent = r.get().toFixed(r.digits));
    show();
    const minus = btn('−');
    const plus = btn('+');
    const nudge = (dir: number) => {
      r.set(Math.max(r.least, Math.min(r.most, Math.round((r.get() + dir * r.step) / r.step) * r.step)));
      show();
    };
    // (a press steps once; held, it keeps stepping)
    for (const [b, dir] of [[minus, -1], [plus, 1]] as const) {
      let hold = 0;
      const stop = () => { clearTimeout(hold); clearInterval(hold); hold = 0; };
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        nudge(dir);
        stop();
        hold = window.setTimeout(() => (hold = window.setInterval(() => nudge(dir), 90)), 400);
      });
      for (const t of ['pointerup', 'pointerleave', 'pointercancel'] as const) b.addEventListener(t, stop);
    }
    row.append(name, minus, value, plus);
    body.append(row);
  }
  // Copy settings: the values as one line of text, to paste into a message
  const copy = btn('copy settings');
  copy.style.width = '100%';
  copy.style.marginTop = '6px';
  const out = document.createElement('div');
  out.style.cssText = 'margin-top:6px;font-size:11px;user-select:text;-webkit-user-select:text;word-break:break-word';
  out.hidden = true;
  copy.addEventListener('click', () => {
    const text = ROWS.map((r) => `${r.label} ${r.get().toFixed(r.digits)}`).join(', ');
    const done = (ok: boolean) => {
      copy.textContent = ok ? 'copied' : 'copy settings';
      out.textContent = ok ? text : `${text} (select and copy)`;
      out.hidden = false;
      setTimeout(() => (copy.textContent = 'copy settings'), 1500);
    };
    navigator.clipboard?.writeText(text).then(() => done(true), () => done(false)) ?? done(false);
  });
  body.append(copy, out);
  // (folded at first on a narrow screen, where it would cover the dial)
  let open = window.innerWidth > 600;
  body.hidden = !open;
  title.textContent = open ? 'ribbon shape ▾' : 'ribbon shape ▸';
  title.addEventListener('click', () => {
    open = !open;
    body.hidden = !open;
    title.textContent = open ? 'ribbon shape ▾' : 'ribbon shape ▸';
  });
  // (a finger on the panel moves the sliders, never the bikes)
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'touchstart', 'touchmove', 'keydown'] as const) {
    panel.addEventListener(type, (e) => e.stopPropagation());
  }
  document.body.append(panel);
}
