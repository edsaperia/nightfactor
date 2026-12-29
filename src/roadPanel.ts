/**
 * The road's material, with sliders (`?roadglass`; Ed, 2026-12-29: "give me a road material editor with sliders, like the tree material one"): every setting of
 * levelLook.ts roadGlass, seen on the road as you ride it with nothing to harm you. Kept on this device; Copy settings puts what was changed on the clipboard, for the
 * chat, and Copy link an address that opens with it.
 */
import type { MainContext } from './main';
import { alertBox } from './debugPanels';
import { keptAs } from './levelsOn';
import { roadGlass } from './render/levelLook';
import { look } from './render/look';
import { setPalette } from './render/colors';

const STORE = 'nightfactor.roadglass.v1';
type Glass = typeof roadGlass;
/** Only what is a setting, of the kind it is: from the address or the device. */
export function readGlass(text: string | null, into: Glass = roadGlass): void {
  let got: Record<string, unknown>;
  try { got = JSON.parse(text || '{}') as Record<string, unknown>; } catch { return; }
  if (!got || typeof got !== 'object') return;
  for (const k of Object.keys(into) as (keyof Glass)[]) {
    const v = got[k];
    if (typeof v !== typeof into[k] || (typeof v === 'number' && !Number.isFinite(v))) continue;
    if (k === 'colours' && !['trees', 'palette', 'spectral', 'neon'].includes(v as string)) continue;
    if (k === 'picked' && !/^#[0-9a-f]{6}$/i.test(v as string)) continue;
    (into as Record<string, unknown>)[k] = v;
  }
}
/** What differs from `from`, to three places. */
export function changes(from: Glass, now: Glass = roadGlass): Partial<Glass> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(now)) if (v !== (from as Record<string, unknown>)[k]) out[k] = typeof v === 'number' ? Math.round(v * 1000) / 1000 : v;
  return out as Partial<Glass>;
}

export async function openRoadPanel(m: MainContext): Promise<void> {
  const [{ default: GUI }, { PALETTES }, { groveGlass }] = await Promise.all([import('lil-gui'), import('./render/palettes'), import('./render/grove')]);
  const game: Glass = { ...roadGlass };
  const asked = m.params.get('roadglass');
  try { readGlass(asked && asked.startsWith('{') ? asked : localStorage.getItem(keptAs(STORE))); } catch { /* as the game has it */ }
  // (on a phone over the lower part alone, so the road is seen above it; it scrolls, and folds away by its title)
  const phone = window.innerWidth < 700, box = document.createElement('div');
  box.style.cssText = `position:fixed;right:0;${phone ? 'bottom:0' : 'top:0'};z-index:30;overflow-y:auto;touch-action:pan-y;max-height:${phone ? '40vh' : '100vh'};opacity:0.9`;
  document.body.append(box);
  // (a little of the road shows through; and a wholly solid panel had the browser leave its shape black, upside down, in the game's picture)
  // (a touch on it is not one on the road)
  for (const e of ['pointerdown', 'touchstart', 'mousedown', 'click', 'keydown', 'wheel'] as const) box.addEventListener(e, (x) => x.stopPropagation(), { passive: true });
  const gui = new GUI({ title: 'The road\'s crystal', width: Math.min(300, window.innerWidth - 90), container: box });
  const save = () => { try { localStorage.setItem(keptAs(STORE), JSON.stringify(roadGlass)); } catch { /* fine */ } };
  const show = () => { gui.controllersRecursive().forEach((c) => c.updateDisplay()); save(); };
  // (the road as it was first made of the crystal, all four colours across it: what the others are made from)
  const first: Glass = { ...game, colours: 'trees', start: 0, spread: 1, film: 3.2, index: 1.19, swell: 0.16, swellLength: 1, through: 0.23, reflect: 0.39, sheen: 1.2, bright: 0.34, under: 0.5, solid: 1, glow: 0 };
  const looks: Record<string, Partial<Glass>> = {
    'as the game has it': game,
    'all four colours, as at first': first,
    'as the trees are set': { ...first, film: groveGlass.film, index: groveGlass.ior, reflect: groveGlass.reflect, through: groveGlass.through, drift: groveGlass.drift, bright: groveGlass.bright },
    'one colour, the palette\'s': { ...first, one: 0.86 },
    'two colours, blue to cyan': { ...first, colours: 'spectral', start: 0.75, spread: 0.25, film: 1, swell: 0.1 },
    'still water, hardly any colour': { ...first, one: 0.5, pale: 0.35, film: 1.2, swell: 0.08, bright: 0.24 },
  };
  const start = { from: 'as the game has it' };
  gui.add(start, 'from', Object.keys(looks)).name('start from').onChange((k: string) => { Object.assign(roadGlass, looks[k]); show(); });

  const colour = gui.addFolder('Colours');
  colour.add(roadGlass, 'colours', { 'the trees\'': 'trees', 'the palette\'s': 'palette', 'spectral': 'spectral', 'neon': 'neon' }).name('which four');
  colour.add(roadGlass, 'spread', 0, 1, 0.01).name('how many of them (1: all)');
  colour.add(roadGlass, 'start', 0, 1, 0.01).name('beginning where');
  colour.add(roadGlass, 'film', 0, 5, 0.01).name('bands (film)');
  colour.add(roadGlass, 'index', 1, 2.5, 0.01).name('bands gentler (index)');
  colour.add(roadGlass, 'swell', 0, 0.6, 0.01).name('patches along the road');
  colour.add(roadGlass, 'swellLength', 0.3, 4, 0.05).name('patches: length');
  colour.add(roadGlass, 'drift', 0, 0.3, 0.005).name('colours drift');
  colour.add(roadGlass, 'one', 0, 1, 0.01).name('towards one colour');
  colour.add(roadGlass, 'pick').name('... my own, not the palette\'s');
  colour.addColor(roadGlass, 'picked').name('... this one').onChange(() => { roadGlass.pick = true; });
  colour.add(roadGlass, 'pale', 0, 1, 0.01).name('towards white');

  const light = gui.addFolder('Light');
  light.add(roadGlass, 'bright', 0, 1.5, 0.01).name('brightness');
  light.add(roadGlass, 'through', 0, 2, 0.01).name('let through (near you)');
  light.add(roadGlass, 'reflect', 0, 3, 0.01).name('reflected (further off)');
  light.add(roadGlass, 'sheen', 0, 5, 0.05).name('sheen in the distance');
  light.add(roadGlass, 'under', 0, 3, 0.05).name('the road under it');
  light.add(roadGlass, 'solid', 0, 2, 0.05).name('top road: see-through to solid');
  light.add(roadGlass, 'line', 0, 1.5, 0.01).name('line along the edges');
  light.add(roadGlass, 'glow', 0, 3, 0.05).name('glow in from the edges');

  const ride = gui.addFolder('The ride');
  const go = { level: m.params.get('level') ?? '1' };
  const link = (withGlass: boolean, level = go.level) => {
    const u = new URL(location.pathname, location.origin);
    u.searchParams.set('roadglass', withGlass ? JSON.stringify(changes(game)) : '');
    for (const k of ['score', 'palette']) if (m.params.has(k)) u.searchParams.set(k, m.params.get(k)!);
    u.searchParams.set('level', level);
    return u.toString();
  };
  ride.add(go, 'level', { ground: '0', middle: '1', top: '2' }).name('level (begins again)').onChange((v: string) => { save(); location.href = link(false, v); });
  ride.add(look, 'palette', PALETTES.map((p) => p.id)).name('palette').onChange((id: string) => { m.palettePinned = true; setPalette(id); });
  if (phone) { light.close(); ride.close(); }

  gui.onChange(save);
  const copy = (text: string) => { if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => alertBox(text, true), () => alertBox(text, false)); else alertBox(text, false); };
  gui.add({ copy: () => copy(`The road's crystal: ${JSON.stringify(changes(game))}`) }, 'copy').name('Copy settings');
  gui.add({ link: () => copy(link(true)) }, 'link').name('Copy link');
  gui.add({ reset: () => { Object.assign(roadGlass, game); start.from = 'as the game has it'; show(); } }, 'reset').name('Back to the game\'s');
}
