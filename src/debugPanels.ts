/**
 * The game's tuning panels, opened from main.ts: the debug panel (#debug or the backquote key), the crystal trees'
 * panel (?crystals) and the page for seeing the obstacles (?lights). Each reads and sets the running game through
 * main.ts's context (`m`: mainContext).
 */
import { POLE_SOUND_CHOICES } from './audio/audio';
import { cityLook } from './render/city';
import { SMEAR } from './render/lightSmear';
import { STARS } from './render/hyperspace';
import { ARCHCHEV } from './render/rowLanes';
import { RECRYSTAL } from './dial';
import { setPalette } from './render/colors';
import { PALETTES, paletteById } from './render/palettes';
import { look } from './render/look';
import { LOSS } from './render/viewParts';
import { SKIES } from './render/skyLook';
import { cinematic, type RigSettings } from './render/director';
import { createState } from './sim/sim';
import { tuning } from './sim/tuning';
import { factorise, nextPrime } from './sim/primes';
import { perf, setPerf } from './perf';
import { CRUISE_MAX } from './cruise';
import { Recorder } from './replay';
import type { MainContext } from './main';

/** The tuning page for seeing the obstacles (?lights; Ed, 2026-12-12): five sliders, palette, city stage, Copy settings. */
export async function openLightsPanel(m: MainContext): Promise<void> {
  const { PALETTES } = await import('./render/palettes');
  const { default: GUI } = await import('lil-gui');
  const STORE = 'nightfactor.lights.v1';
  const KEYS = [['obstacleHighlight', 'hzlight', 'hazard highlight'], ['obstacleWash', 'wash', 'headlight wash'], ['obstacleRim', 'rim', 'neutral rim'], ['obstacleFill', 'fill', 'fill'], ['obstacleSelfLit', 'selflit', 'self-lit detail']] as const;
  const STAGES: Record<string, number> = { 'street (1,000)': 1001, 'industry (30,000)': 30031, 'military (3,000,000)': 3000017, 'war zone (300,000,000)': 300000007 };
  const knobs = { stage: 'street (1,000)', settings: '' };
  const defaults = Object.fromEntries(KEYS.map(([k]) => [k, look[k]]));
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || '{}');
    for (const [k] of KEYS) if (typeof saved[k] === 'number' && !m.params.has(KEYS.find((x) => x[0] === k)![1])) look[k] = saved[k];
    if (typeof saved.palette === 'string' && paletteById(saved.palette) && !m.params.has('palette')) {
      look.palette = saved.palette;
      m.palettePinned = true;
      setPalette(saved.palette);
    }
    if (typeof saved.stage === 'string' && saved.stage in STAGES) knobs.stage = saved.stage;
  } catch {
    /* the defaults */
  }
  const text = () => `${KEYS.map(([k, q]) => `${q}=${+look[k].toFixed(2)}`).join(' ')} palette=${look.palette}`;
  const gui = new GUI({ title: 'Seeing the obstacles' });
  gui.domElement.style.zIndex = '30';
  // (no max-height: at the default 100% a tall phone screen showed a dark box under the panel in the screenshots)
  Object.assign(gui.domElement.style, { maxWidth: 'calc(100vw - 16px)', maxHeight: 'none' });
  const save = () => {
    knobs.settings = text();
    settings.updateDisplay();
    try {
      localStorage.setItem(STORE, JSON.stringify({ ...Object.fromEntries(KEYS.map(([k]) => [k, look[k]])), palette: look.palette, stage: knobs.stage }));
    } catch {
      /* fine */
    }
  };
  const restartAt = (n: number) => {
    tuning.startScore = n;
    m.state = createState(m.state.seed, tuning);
    m.recorder = new Recorder(m.state.seed, tuning.startScore, tuning.laneCount, m.mixNow);
    m.recorder.spoil('autopilot');
    m.replaying = null;
    m.view.reset(m.state);
    m.slowMo = 0;
    m.freeze = 0;
    m.hud.clear();
    m.showcaseAt = -Infinity;
    m.beginRun();
  };
  gui.add(knobs, 'stage', Object.keys(STAGES)).name('city stage').onChange((v: string) => {
    restartAt(STAGES[v]);
    save();
  });
  gui.add(look, 'palette', PALETTES.map((p) => p.id)).name('palette').onChange((id: string) => {
    m.palettePinned = true;
    setPalette(id);
    save();
  });
  const sliders = KEYS.map(([k, , name]) => gui.add(look, k, 0, 2, 0.01).name(name).onChange(save));
  const settings = gui.add(knobs, 'settings').name('settings');
  gui.add({
    copy: () => {
      save();
      const t = text();
      navigator.clipboard?.writeText(t).then(() => (copyBtn.name('Copied ✓'), setTimeout(() => copyBtn.name('Copy settings'), 1500)), () => window.prompt('Copy these settings:', t));
    },
  }, 'copy').name('Copy settings');
  const copyBtn = gui.controllers[gui.controllers.length - 1];
  gui.add({
    reset: () => {
      for (const [k] of KEYS) look[k] = defaults[k];
      sliders.forEach((c) => c.updateDisplay());
      save();
    },
  }, 'reset').name('Back to the game\'s defaults');
  if (window.innerWidth < 600) gui.domElement.style.width = 'min(300px, calc(100vw - 16px))';
  if (knobs.stage !== 'street (1,000)' || !m.params.has('score')) restartAt(STAGES[knobs.stage]);
  save();
}

/** The crystal trees' panel (?crystals): where they stand and how big, the planting, and Copy settings. */
export async function openGrovePanel(m: MainContext): Promise<void> {
  const grove = m.view.grove;
  if (!grove) return;
  const { groveKnobs, groveGlass } = await import('./render/grove');
  const { COLOUR_RINGS } = await import('./render/crystals');
  const { ribbonCool } = await import('./render/hyperspace');
  const ribbonDefaults = JSON.parse(JSON.stringify(ribbonCool)) as typeof ribbonCool;
  const { PALETTES } = await import('./render/palettes');
  const { default: GUI } = await import('lil-gui');
  const STORE = 'nightfactor.grove.v3'; // (v1 held scale 0.6, since folded into each tree's size; v2 the old placement)
  const defaults = { ...groveKnobs };
  const rulesDefaults = { starfieldAt: tuning.starfieldAt, swing: [...tuning.archTreeSwing] as [number, number], swingEnd: tuning.archTreeSwingEnd, hzEnd: tuning.archTreeHzEnd };
  const glassDefaults = { ...groveGlass };
  try {
    Object.assign(groveKnobs, JSON.parse(localStorage.getItem(STORE) || '{}'));
    Object.assign(groveGlass, JSON.parse(localStorage.getItem(`${STORE}.glass`) || '{}'));
    // (the ribbon's stored knobs; the fixed blue and purple of before question 625 are left behind)
    const rib = JSON.parse(localStorage.getItem(`${STORE}.ribbon`) || '{}') as Partial<typeof ribbonCool>;
    for (const k of ['amount', 'peak', 'spread'] as const) if (typeof rib[k] === 'number') ribbonCool[k] = rib[k];
    if (Array.isArray(rib.hue)) ribbonCool.hue.splice(0, 2, ...rib.hue.slice(0, 2));
    if (Array.isArray(rib.lum)) ribbonCool.lum.splice(0, 2, ...rib.lum.slice(0, 2));
    const r = JSON.parse(localStorage.getItem(`${STORE}.rules`) || '{}') as { starfieldAt?: number; archTreeSwing?: [number, number]; archTreeBeats?: number; archTreeBpm?: number; archTreeTrunk?: [number, number]; archTreeEdge?: number; archTreeHz?: [number, number]; archTreeSwingEnd?: number; archTreeHzEnd?: number };
    if (r.starfieldAt || r.archTreeSwing) m.recorder.spoil('the transition moved');
    if (r.starfieldAt) tuning.starfieldAt = r.starfieldAt;
    if (r.archTreeSwing) [tuning.archTreeSwing[0], tuning.archTreeSwing[1]] = r.archTreeSwing;
    if (r.archTreeBeats) tuning.archTreeBeats = r.archTreeBeats;
    if (r.archTreeBpm) tuning.archTreeBpm = r.archTreeBpm;
    if (r.archTreeTrunk) [tuning.archTreeTrunk[0], tuning.archTreeTrunk[1]] = r.archTreeTrunk;
    if (r.archTreeEdge) tuning.archTreeEdge = r.archTreeEdge;
    if (r.archTreeHz) [tuning.archTreeHz[0], tuning.archTreeHz[1]] = r.archTreeHz;
    if (r.archTreeSwingEnd) tuning.archTreeSwingEnd = r.archTreeSwingEnd;
    if (r.archTreeHzEnd) tuning.archTreeHzEnd = r.archTreeHzEnd;
  } catch {
    /* the defaults */
  }
  grove.applyGlass();
  // (any knob from the address too, for frames: &grove.heightTo=100)
  for (const key of Object.keys(groveKnobs)) {
    const v = m.params.get(`grove.${key}`);
    if (v === null) continue;
    const cur = (groveKnobs as Record<string, unknown>)[key];
    (groveKnobs as Record<string, unknown>)[key] = typeof cur === 'number' ? Number(v) : typeof cur === 'boolean' ? v !== '0' : v;
  }
  const gui = new GUI({ title: 'Crystal trees' });
  gui.domElement.style.zIndex = '30';
  // (taller than a phone's screen with every folder open: it scrolls)
  Object.assign(gui.domElement.style, { maxHeight: 'calc(100dvh - 16px)', overflowY: 'auto', touchAction: 'pan-y' });
  const save = () => {
    try {
      localStorage.setItem(STORE, JSON.stringify(groveKnobs));
      localStorage.setItem(`${STORE}.glass`, JSON.stringify(groveGlass));
      localStorage.setItem(`${STORE}.ribbon`, JSON.stringify(ribbonCool));
      localStorage.setItem(`${STORE}.rules`, JSON.stringify({ starfieldAt: tuning.starfieldAt, archTreeSwing: tuning.archTreeSwing, archTreeBeats: tuning.archTreeBeats, archTreeBpm: tuning.archTreeBpm, archTreeTrunk: tuning.archTreeTrunk, archTreeEdge: tuning.archTreeEdge, archTreeHz: tuning.archTreeHz, archTreeSwingEnd: tuning.archTreeSwingEnd, archTreeHzEnd: tuning.archTreeHzEnd }));
    } catch {
      /* fine */
    }
  };
  const replant = () => {
    save();
    grove.clear();
  };
  // (back to the start: the page loaded again, the knobs kept as they are saved on the device)
  gui.add({ restart: () => { save(); location.reload(); } }, 'restart').name('Restart the trial');
  gui.add(tuning, 'noHits').name('autopilot (nothing hits you)').onChange(() => m.recorder.spoil('autopilot'));
  // The transition and the wave are the rules' (tuning): moving them spoils the replay code.
  const rulesMoved = (what: string) => () => {
    m.recorder.spoil(what);
    save();
  };
  const trans = gui.addFolder('The transition');
  const sf = { exponent: Math.log10(tuning.starfieldAt) };
  trans.add(sf, 'exponent', 10, 15.95, 0.05).name('at 10^ (now 10^13)').onChange((v: number) => {
    tuning.starfieldAt = 10 ** v;
  }).onFinishChange(rulesMoved('the transition moved'));
  trans.add(tuning.archTreeSwing, '0', 1, 60, 0.1).name('wave width at entry (× road)').onFinishChange(rulesMoved('the trees\' wave changed'));
  trans.add(tuning.archTreeSwing, '1', 0.3, 40, 0.05).name('wave width at transition (× road)').onFinishChange(rulesMoved('the trees\' wave changed'));
  trans.add(tuning.archTreeHz, '0', 0.005, 1, 0.005).name('wave turns a second, at entry').onFinishChange(rulesMoved('the trees\' wave changed'));
  trans.add(tuning.archTreeHz, '1', 0.005, 1, 0.005).name('wave turns a second, at transition').onFinishChange(rulesMoved('the trees\' wave changed'));
  trans.add(tuning, 'archTreeSwingEnd', 0.3, 40, 0.05).name('wave width at the end (× road)').onFinishChange(rulesMoved('the trees\' wave changed'));
  trans.add(tuning, 'archTreeHzEnd', 0.005, 2, 0.005).name('wave turns a second, at the end').onFinishChange(rulesMoved('the trees\' wave changed'));
  trans.add(tuning.archTreeTrunk, '0', 1, 12, 0.1).name('trunk width: lanes at entry').onFinishChange(rulesMoved('the trees\' trunks changed'));
  trans.add(tuning.archTreeTrunk, '1', 0.5, 6, 0.1).name('trunk width: lanes at transition').onFinishChange(rulesMoved('the trees\' trunks changed'));
  trans.add(tuning, 'archTreeEdge', 1, 6, 1).name('trunks cover at most n outer lanes, at entry').onFinishChange(rulesMoved('the trees\' trunks changed'));
  trans.add(tuning, 'archTreeBeats', [1, 2, 4, 8]).name('a tree every n beats').onChange(rulesMoved('the trees\' beat changed'));
  trans.add(tuning, 'archTreeBpm', 60, 240, 0.5).name('beats a minute').onFinishChange(rulesMoved('the trees\' beat changed'));
  // The transition viewer (Ed, 2026-12-12: "see how trees look from mountain to the starfield transition ... a speed
  // slider of this range. At the bottom trees look as they did. At the top we have poles"; riding at the slider's speed,
  // with a sweep): the number set to the prime at that point on the way, 0 hyperspace's entry, 1 the transition, so the
  // ride runs at its speed and the trees are planted as at it; one bike, so no fork parts it.
  const viewerFolder = gui.addFolder('Transition viewer');
  const viewer = { way: 0, sweep: false, seconds: 120, now: '' };
  const numberAt = (u: number): number => {
    const a = Math.log10(tuning.hyperspaceEnter);
    const b = Math.log10(tuning.starfieldAt);
    // (past 1, on from the transition to just short of the ceiling, 2^53)
    const e = u <= 1 ? a + (b - a) * u : b + (Math.log10(2 ** 53 * 0.999) - b) * Math.min(1, u - 1);
    return Math.min(2 ** 53 * 0.999, nextPrime(Math.round(10 ** e)));
  };
  let spoiled = false;
  const rideAt = (u: number) => {
    const n = numberAt(u);
    if (n === m.state.score) return;
    m.state.score = n;
    m.state.factors = factorise(n);
    m.state.peak = Math.max(m.state.peak, n);
    if (!spoiled) m.recorder.spoil('the number set by the transition viewer');
    spoiled = true;
  };
  const way = viewerFolder.add(viewer, 'way', 0, 2, 0.005).name('speed: entry 0 → transition 1 → end 2').onChange((u: number) => {
    viewer.sweep = false;
    sweepBox.updateDisplay();
    rideAt(u);
  });
  const sweepBox = viewerFolder.add(viewer, 'sweep').name('Sweep (bottom to top and back)');
  viewerFolder.add(viewer, 'seconds', 20, 900, 5).name('sweep takes (s, there and back)');
  viewerFolder.add(viewer, 'now').name('number · speed').listen().disable();
  let phase = 0;
  setInterval(() => {
    const towards = Math.log10(Math.max(1, m.state.score));
    viewer.now = `10^${towards.toFixed(2)} · ${Math.round(m.state.speed)} m/s`;
    if (!viewer.sweep) {
      phase = viewer.way / 4;
      return;
    }
    phase = (phase + 0.25 / viewer.seconds) % 1;
    viewer.way = 2 * (1 - Math.abs(1 - 2 * phase));
    way.updateDisplay();
    rideAt(viewer.way);
  }, 250);
  const info2 = { now: '' };
  trans.add(info2, 'now').name('number / transition').listen().disable();
  setInterval(() => (info2.now = `10^${Math.log10(Math.max(1, m.state.score)).toFixed(2)} / 10^${Math.log10(tuning.starfieldAt).toFixed(2)}`), 500);
  const shape = gui.addFolder('Trees as you go faster');
  const pair = (from: keyof typeof groveKnobs, to: keyof typeof groveKnobs, lo: number, hi: number, step: number, name: string, end = true) => {
    shape.add(groveKnobs, from, lo, hi, step).name(`${name}: at entry`).onFinishChange(replant);
    shape.add(groveKnobs, to, lo, hi, step).name(`${name}: at transition`).onFinishChange(replant);
    // (and at the end, the ceiling: Ed, 2026-12-13, "Keep changing: add end knobs")
    if (end) shape.add(groveKnobs, to.replace(/To$/, 'End') as keyof typeof groveKnobs, lo, hi, step).name(`${name}: at the end`).onFinishChange(replant);
  };
  pair('heightFrom', 'heightTo', 5, 400, 1, 'height (m, × size)');
  pair('levelsFrom', 'levelsTo', 1, 7, 1, 'levels');
  pair('bushyFrom', 'bushyTo', 0, 1, 0.01, 'three-way forks');
  pair('thinFrom', 'thinTo', 0.3, 0.95, 0.01, 'branch thickness each level');
  pair('liftFrom', 'liftTo', 0, 1, 0.01, 'branches turn up');
  pair('spreadFrom', 'spreadTo', 0.05, 1.5, 0.01, 'fork angle (rad)');
  pair('widthFrom', 'widthTo', 0.1, 4, 0.05, 'how wide branches grow');
  shape.add(groveKnobs, 'trunkFill', 0.1, 1, 0.01).name('trunk on the ribbon (× its lanes)').onFinishChange(replant);
  shape.add(groveKnobs, 'grownAt', 0, 600, 5).name('grown at (m ahead)').onFinishChange(save);
  shape.add(groveKnobs, 'fogNear', 100, 2000, 10).name('fade from (m)').onFinishChange(save);
  shape.add(groveKnobs, 'fogFar', 100, 3000, 10).name('gone at (m)').onFinishChange(save);
  // (the ribbon cooled, black to purple: Ed, 2026-12-13)
  const ribbon = gui.addFolder('The ribbon');
  ribbon.add(ribbonCool, 'amount', 0, 1, 0.01).name('cooled (0 the palette\'s old ramp, 1 its blues and purples)').onChange(save);
  ribbon.add(ribbonCool.hue, '0', 0, 1, 0.01).name('its blue: hue taken from the palette').onChange(save);
  ribbon.add(ribbonCool.hue, '1', 0, 1, 0.01).name('its purple: hue taken from the palette').onChange(save);
  ribbon.add(ribbonCool.lum, '0', 0.01, 0.5, 0.01).name('its blue: brightness').onChange(save);
  ribbon.add(ribbonCool.lum, '1', 0.01, 0.5, 0.01).name('its purple: brightness').onChange(save);
  ribbon.add(ribbonCool, 'spread', 0.02, 0.3, 0.01).name('how near in hue counts').onChange(save);
  ribbon.add(ribbonCool, 'peak', 0.5, 3, 0.05).name('brightest, at the zeros (× purple)').onChange(save);
  const glass = gui.addFolder('Glass and colours');
  const looks = () => {
    grove.applyGlass();
    save();
  };
  glass.add(groveGlass, 'ring', COLOUR_RINGS).name('colours').onChange(looks);
  // (the whole game's palette, pinned as ?palette= pins it)
  glass.add(look, 'palette', PALETTES.map((p) => p.id)).name('palette (the whole game)').onChange((id: string) => {
    m.palettePinned = true;
    setPalette(id);
    grove.setPalette(paletteById(id)!);
  });
  const filmMin = glass.add(groveGlass, 'film', 0, 5, 0.01).name('film: min (colour cycles)');
  const filmMax = glass.add(groveGlass, 'filmMax', 0, 5, 0.01).name('film: max (each tree between)');
  filmMin.onChange(() => {
    if (groveGlass.filmMax < groveGlass.film) (groveGlass.filmMax = groveGlass.film), filmMax.updateDisplay();
    grove.applyGlass();
  }).onFinishChange(replant);
  filmMax.onChange(() => {
    if (groveGlass.filmMax < groveGlass.film) (groveGlass.film = groveGlass.filmMax), filmMin.updateDisplay();
  }).onFinishChange(replant);
  glass.add(groveGlass, 'ior', 1, 2.5, 0.01).name('film index').onChange(looks);
  glass.add(groveGlass, 'facetShift', 0, 1, 0.01).name('facet shift').onChange(looks);
  glass.add(groveGlass, 'reflect', 0, 3, 0.01).name('reflected').onChange(looks);
  glass.add(groveGlass, 'through', 0, 2, 0.01).name('let through (mountains)').onChange(looks);
  // (Ed, 2026-12-13: "In starfield, change {"through":1.6}, and make obstacle trees bloom when they light up. Make this a
  // transition moment when you go from mountains to starfield where the trees flash")
  glass.add(groveGlass, 'throughStarfield', 0, 3, 0.01).name('let through (starfield)').onChange(looks);
  glass.add(groveGlass, 'hazardBloom', 0, 4, 0.05).name('lit tree bloom').onChange(looks);
  glass.add(groveGlass, 'flash', 0, 5, 0.05).name('transition flash: peak').onChange(looks);
  glass.add(groveGlass, 'flashTime', 0.15, 1.5, 0.05).name('transition flash: seconds').onChange(looks);
  glass.add(groveGlass, 'flashRipple', 50, 2000, 10).name('transition flash: runs out (m/s)').onChange(looks);
  glass.add({ flash: () => grove.flashNow() }, 'flash').name('Preview the transition flash');
  glass.add(groveGlass, 'edge', 0, 4, 0.01).name('edges').onChange(looks);
  glass.add(groveGlass, 'edgeWidth', 0.3, 4, 0.05).name('edge width (px)').onChange(looks);
  glass.add(groveGlass, 'body', 0, 1, 0.01).name('body (darkens behind)').onChange(looks);
  glass.add(groveGlass, 'tipGlow', 0, 6, 0.05).name('tip glow').onChange(looks);
  glass.add(groveGlass, 'growGlow', 0, 4, 0.05).name('growing glow').onChange(looks);
  glass.add(groveGlass, 'drift', 0, 0.3, 0.005).name('colour drift').onChange(looks);
  glass.add(groveGlass, 'bright', 0, 3, 0.01).name('brightness').onChange(looks);
  glass.close();
  const info = { planted: '' };
  gui.add(info, 'planted').name('in view, last build').listen().disable();
  setInterval(() => (info.planted = `${grove.planted}, ${grove.lastBuildMs.toFixed(1)} ms`), 500);
  gui.add({
    copy: () => {
      const changed: Record<string, unknown> = {};
      for (const [key, v] of Object.entries(groveKnobs)) if (v !== (defaults as Record<string, unknown>)[key]) changed[key] = v;
      for (const [key, v] of Object.entries(groveGlass)) if (v !== (glassDefaults as Record<string, unknown>)[key]) changed[`glass.${key}`] = typeof v === 'number' ? Math.round(v * 1000) / 1000 : v;
      changed.starfieldAt = `10^${Math.log10(tuning.starfieldAt).toFixed(2)}`;
      changed.archTreeSwing = tuning.archTreeSwing.map((v) => Math.round(v * 100) / 100);
      changed.archTreeBeats = tuning.archTreeBeats;
      changed.archTreeBpm = tuning.archTreeBpm;
      changed.archTreeTrunk = [...tuning.archTreeTrunk];
      changed.archTreeEdge = tuning.archTreeEdge;
      changed.archTreeHz = [...tuning.archTreeHz];
      changed.archTreeSwingEnd = tuning.archTreeSwingEnd;
      changed.archTreeHzEnd = tuning.archTreeHzEnd;
      for (const [key, v] of Object.entries(ribbonCool)) if (JSON.stringify(v) !== JSON.stringify((ribbonDefaults as Record<string, unknown>)[key])) changed[`ribbon.${key}`] = v;
      const text = `Crystal trees in hyperspace: ${JSON.stringify(changed)}`;
      navigator.clipboard?.writeText(text).then(() => alertBox(text, true), () => alertBox(text, false));
      if (!navigator.clipboard) alertBox(text, false);
    },
  }, 'copy').name('Copy settings');
  gui.add({ reset: () => { Object.assign(groveKnobs, defaults); tuning.starfieldAt = rulesDefaults.starfieldAt; [tuning.archTreeSwing[0], tuning.archTreeSwing[1]] = rulesDefaults.swing; tuning.archTreeSwingEnd = rulesDefaults.swingEnd; tuning.archTreeHzEnd = rulesDefaults.hzEnd; sf.exponent = Math.log10(tuning.starfieldAt); Object.assign(groveGlass, glassDefaults); ribbonCool.amount = ribbonDefaults.amount; ribbonCool.peak = ribbonDefaults.peak; ribbonCool.spread = ribbonDefaults.spread; ribbonCool.hue.splice(0, 2, ...ribbonDefaults.hue); ribbonCool.lum.splice(0, 2, ...ribbonDefaults.lum); grove.applyGlass(); gui.controllersRecursive().forEach((c) => c.updateDisplay()); replant(); } }, 'reset').name('Reset');
  if (window.innerWidth < 700) gui.close();
}

/** The copied settings shown, to copy by hand where the clipboard is refused. */
export function alertBox(text: string, copied: boolean): void {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(420px,calc(100vw - 32px));background:rgba(20,14,26,.96);border:1px solid #3a2f40;border-radius:12px;padding:14px;z-index:40;color:#f3e9e2;font:13px system-ui,sans-serif';
  const p = document.createElement('p');
  p.textContent = copied ? 'Copied. Paste it into the chat.' : 'Select this and copy it, then paste it into the chat.';
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.readOnly = true;
  ta.style.cssText = 'width:100%;height:140px;box-sizing:border-box;font:12px ui-monospace,monospace;color:#f3e9e2;background:#0d0912;border:1px solid #3a2f40;border-radius:6px;user-select:text;-webkit-user-select:text';
  const close = document.createElement('button');
  close.textContent = 'Close';
  close.style.cssText = 'margin-top:8px;min-height:36px;padding:0 14px;border-radius:18px;color:#f3e9e2;background:#2a2032;border:1px solid #3a2f40';
  close.onclick = () => box.remove();
  box.append(p, ta, close);
  document.body.append(box);
}

export async function openPanel(m: MainContext): Promise<void> {
  if (m.panelOpen) return;
  m.panelOpen = true;
  const { default: GUI } = await import('lil-gui');
  const gui = new GUI({ title: 'Battlebike' });
  if (m.cruise) {
    // The cruise bot's number (?cruise), as a power of ten: moving it sets a number held for ever, the schedule set aside.
    const c = gui.addFolder('Cruise');
    const exp = () => Math.round(Math.log10(m.cruise!.target) * 100) / 100;
    const knob = { power: exp() };
    c.add(knob, 'power', 0.3, Math.log10(CRUISE_MAX), 0.01).name('cruise number (10^x)').onFinishChange((v: number) => m.cruise!.setTarget(Math.round(10 ** v)));
    window.setInterval(() => {
      if (knob.power !== exp()) {
        knob.power = exp();
        c.controllersRecursive().forEach((k) => k.updateDisplay());
      }
    }, 500);
  }
  const rules = gui.addFolder('Rules');
  rules.add(tuning, 'laneCount', 1, 12, 1).name('laneCount (restart)');
  rules.add(tuning, 'startScore', 2, 500, 1).name('startScore (restart)');
  rules.add(tuning, 'transformTime', 0, 1.5, 0.05);
  rules.add(tuning, 'levelScale', ['log', 'index']).name('level scale (log: each size band its share)');
  rules.add(tuning, 'levelBias', 0.2, 6, 0.1);
  rules.add(tuning, 'startSpeed', 5, 60, 1).name('startSpeed (on 2)');
  rules.add(tuning, 'fullSpeed', 20, 200, 1).name('fullSpeed (on fullSpeedAt)');
  rules.add(tuning, 'fullSpeedAt', 10, 100000, 10);
  rules.add(tuning, 'speedTopFactor', 0.5, 1.2, 0.01).name('speedTopFactor (top speed ×)');
  rules.add(tuning, 'speedEaseFrom', 100, 1e6, 100);
  rules.add(tuning, 'speedEaseWidth', 0.5, 12, 0.1).name('speedEaseWidth (e-folds)');
  rules.add(tuning, 'speedRiseTime', 0, 3, 0.05);
  rules.add(tuning, 'speedFallTime', 0, 3, 0.05);
  rules.add(tuning, 'respawnDelay', 0.2, 4, 0.05);
  rules.add(tuning, 'leapTime', 0.3, 2, 0.05);
  rules.add(tuning, 'respawnClear', 0, 10, 0.5);
  rules.add(tuning, 'laneChangeTime', 0.03, 0.4, 0.01);
  rules.add(tuning, 'bridgeAirSlow', 0.8, 4, 0.1).name('drawbridge air time at 30 m/s (s)');
  rules.add(tuning, 'bridgeAirFast', 0.8, 6, 0.1).name('drawbridge air time at 145 m/s (s)');
  rules.add(tuning, 'rowGapSeconds', 0.4, 2.5, 0.05);
  rules.add(tuning, 'rowJitter', 0, 12, 0.5);
  rules.add(tuning, 'riderChance', 0, 1, 0.05);
  rules.add(tuning, 'ramps').name('jump ramps');
  rules.add(tuning, 'smashWalls').name('smash walls');
  rules.add(tuning, 'sizeClasses').name('size classes');
  rules.add(tuning, 'twoLane').name('two-lane obstacles');
  rules.add(tuning, 'twoLaneChance', 0, 1, 0.05).name('two-lane chance (index scale)');
  rules.add(tuning, 'mixedWalls').name('mixed walls');
  rules.add(tuning, 'mixedWallShare', 0, 1, 0.05).name('mixed wall share');
  rules.add(tuning, 'wallGapMin', 2, 100, 1);
  rules.add(tuning, 'wallGapMax', 2, 100, 1);
  rules.add(tuning, 'rampMinGap', 100, 4000, 50);
  rules.add(tuning, 'rampMaxGap', 100, 6000, 50);
  rules.add(tuning, 'rampAirTime', 0.3, 2, 0.05);
  rules.add(tuning, 'rampLandingClear', 0, 1.5, 0.05).name('ramp lane clear past landing (s)');
  rules.add(tuning, 'rampRunupClear', 0, 1, 1).name('ramp run-up kept clear (0 = old 40 m)');
  // Any of these moved in play spoils the replay code, even if set back before the pause: the steps between ran with
  // the other value (issue #538, finding 7). A restart starts a new record.
  for (const c of rules.controllers) c.onChange(() => m.recorder.spoil(`rules setting ${c.property} changed in play`));
  rules.add({ restart: m.restart }, 'restart');
  const looks = gui.addFolder('Look');
  looks.add(look, 'bloomStrength', 0, 2, 0.05);
  // The whisper's lo-fi phone line (Ed, 2026-12-08): 0 is the clean whisper, 1 the full phone line.
  looks.add(m.audio, 'whisperPhone', 0, 1, 0.05).name('whisper phone line').onChange((v: number) => m.audio.setWhisperPhone(v));
  looks.add(m.audio, 'whisperLevel', 0, 1.5, 0.01).name('whisper level').onChange((v: number) => m.audio.setWhisperLevel(v));
  looks.add(m.audio, 'whisperDistance', 0, 1, 0.05).name('whisper distance').onChange((v: number) => m.audio.setWhisperDistance(v));
  looks.add(m.audio, 'whisperPitch', -600, 1200, 50).name('whisper pitch (cents)').onChange((v: number) => m.audio.setWhisperPitch(v));
  // The pole-crash takes Ed chose from (Ed, 2026-12-09), to hear any of them in play.
  looks.add(m.audio, 'poleSound', POLE_SOUND_CHOICES).name('pole crash sound');
  looks.add({ hits: () => m.audio.demoPoleHits('bike') }, 'hits').name('play 6 random pole hits (lost bike)');
  looks.add({ hits: () => m.audio.demoPoleHits('wipeout') }, 'hits').name('play 6 random pole hits (wipeout)');
  looks.add(look, 'bloomRadius', 0, 1, 0.05);
  looks.add(look, 'bloomThreshold', 0, 1.5, 0.05);
  looks.add(look, 'obstacleWhiteCap', 0, 3, 0.05).name('white light cap (obstacles)');
  looks.add(look, 'exposure', 0.3, 2.5, 0.05);
  looks.add(look, 'trailLength', 0, 30, 0.5);
  looks.add(look, 'shake', 0, 3, 0.1);
  looks.add(look, 'footShake', 0, 1, 0.05).name('mech footfall jolt');
  looks.add(look, 'bend', 0, 3, 0.1);
  looks.add(cityLook, 'blur', 0, 2, 0.05).name('city blur (near faces)');
  looks.add(cityLook, 'detail', 0, 1, 0.05).name('city detail (near faces)');
  looks.add(cityLook, 'fade', 0, 360, 10).name('city out of the mist (m; 0 = grow)');
  looks.add(look, 'drift', 0, 0.3, 0.01);
  looks.add(look, 'driftSpeed', 0, 4, 0.1);
  looks.add(look, 'staggerSpread', 0, 0.6, 0.005).name('stagger spread (s)');
  looks.add(look, 'staggerEase', 5, 80, 1).name('stagger ease (spring)');
  looks.add(look, 'peelTighten', 0, 1, 0.05).name('peel danger tighten');
  looks.add(look, 'peel', 0, 1, 1).name('organic peel (0 = block)');
  looks.add(look, 'peelSpreadMax', 0, 1.2, 0.01).name('organic spread max (s)');
  looks.add(look, 'peelReflex', 0, 0.15, 0.005).name('peel reflexes (s)');
  looks.add(look, 'peelEager', 0, 0.5, 0.01).name('peel eagerness ±');
  looks.add(look, 'peelFollow', 0, 0.9, 0.05).name('peel follow the rider ahead');
  looks.add(look, 'peelLines', 0, 0.1, 0.005).name('peel lines ± (lanes)');
  looks.add(look, 'laneSweep', 0, 1, 0.05).name('lane sweep');
  looks.add(look, 'laneCalm', 0, 1, 0.05).name('calm lane changes (0 = always quick)');
  looks.add(look, 'laneCalmTime', 0.2, 2, 0.05).name('calm change time per lane (s)');
  looks.add(look, 'laneCalmAhead', 0.5, 4, 0.05).name('calm only if clear ahead (s)');
  looks.add(look, 'laneOvershoot', 0, 1, 0.05).name('lane overshoot');
  looks.add(look, 'laneLean', 0, 1, 0.05).name('lane lean spring');
  looks.add(look, 'riderLag', 0, 1, 0.05).name('rider lag');
  looks.add(look, 'laneLeanModel', 0, 1, 0.05).name('lane lean real shape');
  looks.add(look, 'laneDropBack', 0, 2, 0.05).name('lane drop back');
  looks.add(look, 'laneGlide', 0, 0.5, 0.01).name('lane glide into centre (s)');
  looks.add(look, 'laneSwing', 0, 0.75, 0.01).name('lane swing past centre (m)');
  looks.add(look, 'riderVariety', 0, 1, 0.05).name('riders clearly individual (0 = in sync)');
  looks.add(look, 'packLoose', 0, 1, 0.05).name('packs loose (0 = exact grid)');
  looks.add(look, 'flock', 0, 1, 0.05).name('flock (0 = before: tidier packs, stiff lane change)');
  looks.add(look, 'ripple', 0, 1, 0.05).name('ripple front to back (0 = the convoy alone)');
  looks.add(look, 'mechMotion', 0, 1.5, 0.05).name('mechs moving (0 = still)');
  looks.add(look, 'mechTrack', 0, 1.5, 0.05).name('mech torsos turn to you, sweep, spin (0 = idle twist)');
  looks.add(look, 'duels', 0, 1, 0.05).name('mechs and tanks fighting (share of pairs; 0 = none)');
  looks.add(look, 'fights', 0, 2, 0.05).name('fights: 1 big, 0.5 pronounced (12-14), 0 before');
  looks.add(look, 'obstacleMotion', 0, 2, 0.05).name('obstacles moving, rate (0 = still)');
  looks.add(look, 'jumpHeight', 0, 1.5, 0.05).name('jump height (0 = old)');
  looks.add(look, 'jumpTricks', 0, 1, 1).name('jump tricks (lone rider)');
  looks.add(look, 'timesPerRider', 0, 1, 1).name('times signs: 1 every rider, 0 lanes only');
  looks.add(look, 'timesSize', 0.1, 1, 0.02).name('times sign size (m)');
  looks.add(look, 'timesGlow', 0, 3, 0.05).name('times sign glow');
  looks.add(look, 'uneven', 0, 1.5, 0.05);
  looks.add(look, 'hazard', 0, 1, 0.05).name('hazard (obstacles stand out)');
  looks.add(look, 'hazardCalm', 0, 1, 0.05).name('hazard calm (0 = full look)');
  looks.add(look, 'obstacleHighlight', 0, 2, 0.05).name('obstacles: hazard highlight');
  looks.add(look, 'obstacleWash', 0, 2, 0.05).name('obstacles: headlight wash');
  looks.add(look, 'obstacleRim', 0, 2, 0.05).name('obstacles: neutral rim');
  looks.add(look, 'obstacleFill', 0, 2, 0.05).name('obstacles: fill');
  looks.add(look, 'obstacleSelfLit', 0, 2, 0.05).name('obstacles: self-lit detail');
  looks.add(look, 'rampRunup', 0, 1, 0.05).name('ramp run-up (chevrons)');
  looks.add(look, 'drops', 0, 1, 0.05).name('drops (broken decks)');
  looks.add(look, 'zetaRange', 0, 1, 0.05).name('zeta range (sky)');
  looks.add(look, 'rivers', 0, 1, 0.05).name('rivers (bridge crossings)');
  looks.add(look, 'riverSky', 0, 1, 0.05).name('rivers: sky in the water');
  looks.add(look, 'mechFall', 0, 1, 0.05).name('felled mechs seen falling');
  looks.add(look, 'sceneFall', 0, 4, 0.1).name('scenery mechs felled (how often)');
  looks.add(look, 'deckThickness', 0, 3, 0.05).name('deck thickness (flyovers, m)');
  looks.add(look, 'sky', 0, 1, 0.05).name('sky (sun, moon, stars, storm)');
  looks.add(look, 'hyperLead', 0, 1, 0.05).name('hyperspace lead-in (horizon)');
  looks.add(look, 'critLine', { 'pixel trace + zero bursts': 1, 'thin silvery line (before)': 0 }).name('critical line');
  looks.add(look, 'ribbonEdge', 0, 1, 0.05).name('ribbon edges: studs + curtain (0 = rails)');
  looks.add(look, 'ribbonDots', { pixel: 0, beads: 1, "cat's eyes": 2, motes: 3 }).name('critical line + edges style');
  looks.add(look, 'ribbonWidth', 1, 2, 0.05).name('hyperspace lane width (x city, 1 = off)');
  looks.add(m.view.sky, 'preset', ['', ...Object.keys(SKIES)]).name('sky: palette\'s own, or');
  looks.add({ strike: () => m.view.sky.strike() }, 'strike').name('lightning strike');
  looks.add(look, 'wet', 0, 2, 0.05);
  looks.add(look, 'rush', 0, 3, 0.1);
  looks.add(look, 'fringe', 0, 4, 0.1);
  looks.add(look, 'ca', 0, 4, 0.1).name('reform split (hyperspace riders, 0 = off)');
  looks.add(look, 'hop', 0, 1, 1).name('light riders cross with the rules (0 = as the bikes)');
  looks.add(look, 'hopSplit', 0, 2, 0.05).name('split on each lane crossed (share of reform split)');
  looks.add(look, 'polys', 0, 1, 1).name('polygon count-in before arches');
  looks.add(ARCHCHEV, 'on', 0, 1, 1).name('arch chevrons on the outer lanes (?archchev)');
  looks.add(ARCHCHEV, 'dim', 0, 3, 0.05).name('arch chevrons: dim level (x the +1 grey)');
  looks.add(look, 'treeDim', 0, 1, 0.05).name('trees off the road: light (1 = as they are)');
  looks.add(look, 'vignette', 0, 2, 0.05);
  looks.add(look, 'grain', 0, 3, 0.1);
  looks.add(look, 'dof', 0, 3, 0.05).name('depth of field');
  looks.add(look, 'dofClear', 20, 300, 5).name('sharp out to (m)');
  looks.add(look, 'focusPull', 0, 1, 0.05).name('focus pulls');
  looks.add(look, 'flare', 0, 3, 0.05).name('flares');
  looks.add(look, 'quality', 0, 3, 1).listen();
  looks.add({ get on() { return perf.on; }, set on(v: boolean) { setPerf(v); } }, 'on').name('perf overlay (?perf)');
  looks.add(look, 'paletteDrift', 0, 1, 0.05).name('paletteDrift (0 = never during a run)');
  looks.add(look, 'paletteStep', 15, 600, 5).name('palette step (s): hold a third, blend the rest');
  looks.add(SMEAR, 'strength', 0, 3, 0.05).name('light smear (riders of light crossing lanes)');
  looks.add(SMEAR, 'time', 0.05, 1, 0.01).name('light smear: seconds of path');
  looks.add(SMEAR, 'ca', 0, 0.5, 0.01).name('light smear: its own colour split');
  looks.add(RECRYSTAL, 'time', 0, 2, 0.05).name('dial crystals: seconds to recrystallise (0 none)');
  looks.add(LOSS, 'on', 0, 1, 1).name('split loss: warn and disintegrate (?splitloss)');
  looks.add(LOSS, 'warn', 0, 2, 0.05).name('split loss: warning split at the divide (riders)');
  looks.add(LOSS, 'peak', 0, 8, 0.1).name('split loss: split as they come apart (riders)');
  looks.add(LOSS, 'time', 0.1, 2, 0.05).name('split loss: seconds to come apart');
  looks.add(STARS, 'wink', 0.1, 4, 0.05).name('starfield: seconds for the stars to wink in');
  looks.add(STARS, 'maxLen', 0, 0.15, 0.005).name('starfield: streak length at the ceiling');
  looks.add(STARS, 'stage', -1, 1, 0.01).name('starfield: stage (-1 = the number\'s)');
  looks.add({ wink: () => m.view.hyperspace.winkAgain() }, 'wink').name('starfield: wink the stars in again');
  looks.add(look, 'hyperDrift', 0, 10, 0.5).name('palette drift in hyperspace (x the city\'s pace)');
  // Choosing a palette pins it (as ?palette= does) and starts a fresh run in it.
  looks
    .add(look, 'palette', Object.fromEntries(PALETTES.map((p) => [p.name, p.id])))
    .name('palette (restarts)')
    .listen()
    .onChange(() => {
      m.palettePinned = true;
      m.restart();
    });
  // The camera director (src/render/director.ts): 0 is the plain camera.
  const cam = gui.addFolder('Camera');
  cam.add(cinematic, 'amount', 0, 1, 0.05).name('cinematic');
  cam.add(cinematic, 'follow', 0, 1, 0.05).name('follow the bikes');
  cam.add(cinematic, 'nearFade', 0, 6, 0.1).name('near fade (m)');
  cam.add(cinematic, 'hyperLift', 0, 4, 0.1).name('hyperspace camera lift (m)');
  cam.add(cinematic, 'sightFloor', 0, 150, 5).name('sight-line floor: road seen over the riders (m ahead, 0 off)');
  cam.add(cinematic, 'sightMargin', 0, 1, 0.05).name('sight-line floor: clearance over the riders (m)');
  cam.add(cinematic, 'handheld', 0, 3, 0.05);
  cam.add(cinematic, 'bridgeGrand', 0, 1, 0.05).name('bridge grand (mood over a river)');
  cam.add(cinematic, 'wanderMetres', 0, 0.2, 0.005);
  cam.add(cinematic, 'wanderDegrees', 0, 2, 0.05);
  cam.add(cinematic, 'vibrationMetres', 0, 0.06, 0.002);
  cam.add(cinematic, 'blendTime', 0.2, 8, 0.1);
  cam.add(cinematic, 'holdSeconds', 0, 3, 0.05);
  cam.add(cinematic, 'safeSeconds', 0, 3, 0.05);
  cam.add(cinematic, 'forceMood', ['', 'raised', 'narrow', 'speed', 'grand', 'all']);
  const rigs: [string, RigSettings][] = [
    ...Object.entries(cinematic.moods).map(([name, r]): [string, RigSettings] => [`mood: ${name}`, r]),
    ['fork pull-back', cinematic.fork], ['crane-up', cinematic.crane], ['punch-in', cinematic.punch],
  ];
  for (const [name, target] of rigs) {
    const f = cam.addFolder(name);
    f.add(target, 'height', -4, 8, 0.05);
    f.add(target, 'back', -4, 8, 0.05);
    f.add(target, 'side', -3, 3, 0.05);
    f.add(target, 'lookY', -3, 3, 0.05);
    f.add(target, 'lookAhead', -20, 40, 0.5);
    f.add(target, 'fov', -15, 15, 0.5);
    f.add(target, 'tilt', -8, 8, 0.1);
    f.close();
  }
  cam.add(cinematic, 'forkBank', 0, 10, 0.1);
  cam.add(cinematic, 'craneTime', 0.5, 5, 0.1);
  cam.add(cinematic, 'bigSmash', 0, 1, 0.05);
  cam.add(cinematic, 'hitStopMin', 0, 0.2, 0.005);
  cam.add(cinematic, 'hitStopMax', 0, 0.2, 0.005);
  cam.add(cinematic, 'wallPunch', 0, 1, 0.05).name('wall punch-in');
  cam.add(cinematic, 'wallStop', 0, 0.3, 0.005).name('wall hit-stop');
  cam.add(cinematic, 'orbitSpeed', 0, 1, 0.01);
  cam.add(cinematic, 'letterbox', 0, 0.25, 0.01);
  cam.add(cinematic, 'sideIn', 0.2, 6, 0.1);
  cam.add(cinematic, 'sideAngle', 0.3, 1.6, 0.05);
  cam.add(cinematic, 'sideOut', 0.2, 2, 0.05);
}
