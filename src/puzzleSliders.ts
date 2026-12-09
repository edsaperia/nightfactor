/**
 * The puzzle field's shape sliders (`?puzzle=1`; Ed, 2026-12-09: "can you just give me sliders on the screen for each of
 * these effects that I can move during gameplay?", and after they were fixed, "give back the strip effect sliders"): a small panel in the top right corner, one slider for each of the
 * ribbon's shapes in hyperspace (look.puzzleShape: 0 none, 1 as in the full hyperspace, up to 2), changed live. Folds to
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

export function attachPuzzleSliders(shape: Record<string, number>): void {
  const panel = document.createElement('div');
  panel.style.cssText =
    'position:fixed;top:calc(8px + env(safe-area-inset-top,0px));right:calc(8px + env(safe-area-inset-right,0px));z-index:50;' +
    'background:rgba(6,4,14,0.72);color:#dfe6ff;font:12px/1.3 system-ui,sans-serif;padding:6px 10px;border-radius:8px;' +
    'border:1px solid rgba(160,170,255,0.25);user-select:none;touch-action:none;min-width:190px';
  const title = document.createElement('div');
  title.textContent = 'ribbon shape ▾';
  title.style.cssText = 'cursor:pointer;font-weight:600;padding:2px 0';
  panel.append(title);
  const body = document.createElement('div');
  panel.append(body);
  for (const { key, label } of PARTS) {
    const row = document.createElement('label');
    row.style.cssText = 'display:grid;grid-template-columns:84px 1fr 32px;align-items:center;gap:6px;margin:4px 0';
    const name = document.createElement('span');
    name.textContent = label;
    const input = document.createElement('input');
    input.type = 'range';
    input.min = '0';
    input.max = '2';
    input.step = '0.05';
    input.value = String(shape[key] ?? 0);
    input.style.cssText = 'width:100%;min-width:0;accent-color:#6f8cff';
    const value = document.createElement('span');
    value.style.cssText = 'text-align:right;font-variant-numeric:tabular-nums';
    value.textContent = Number(input.value).toFixed(2);
    input.addEventListener('input', () => {
      shape[key] = Number(input.value);
      value.textContent = shape[key].toFixed(2);
    });
    row.append(name, input, value);
    body.append(row);
  }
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
