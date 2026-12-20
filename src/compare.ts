/**
 * The compare page (compare.html; Ed, 2026-12-20: "Can I play the game side-by-side with and without [a change] on
 * desktop, two narrow screens next to each other using the same inputs?"). Two copies of the game in iframes, A (the
 * default, or the candidate's `left`) and B (the change), on the same seed. A leads (`?lockstep=lead`): this page sends
 * it every key and swipe, and hands its inputs, each with the step it reached the rules on, to B (`?lockstep=follow`),
 * which runs no step past A and takes each step's inputs from A's (src/lockstep.ts). Both keep a state check every 30
 * steps, compared here at the same step: the badge goes red if they ever differ.
 *
 * `?candidate=<name>` opens one of src/compareCandidates.ts's candidates; `?left=`, `?right=`, `?start=`, `?seed=` set
 * them by hand (the Advanced fold), and `?perf` puts the perf overlay on both. The copies are same-origin iframes, so this
 * page reads and drives each one's `window.battlebike` directly.
 */
import { attachSwipe, IntentQueue, KEY_INTENTS } from './input/input';
import { relay, type Lockstep } from './lockstep';
import { COMPARE_CANDIDATES, compareCandidate, verdictCode } from './compareCandidates';

interface Copy {
  lockstep: Lockstep | null;
  input: IntentQueue;
  state: { score: number; alive: boolean; respawns: number };
  paused: boolean;
  pause(): void;
  resume(): void;
  load: { done: boolean };
}
type SideKey = 'A' | 'B';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const page = new URLSearchParams(location.search);
const cand = compareCandidate(page.get('candidate'));
/** strip a leading ? and stray &s from a switch string */
const clean = (s: string | null | undefined) => (s ?? '').trim().replace(/^\?/, '').replace(/^&+|&+$/g, '');
const setup = {
  left: clean(page.get('left') ?? cand?.left),
  right: clean(page.get('right') ?? cand?.right),
  start: clean(page.get('start') ?? cand?.start),
  seed: Number(page.get('seed')) || cand?.seed || 1 + Math.floor(Math.random() * 2 ** 31),
  perf: page.has('perf'),
};
const name = cand?.name ?? (page.get('candidate') || 'free');

// What it compares, and what to look for.
$('title').textContent = cand ? cand.title : page.get('candidate') ? `No candidate "${page.get('candidate')}": set the switches under Advanced` : 'Compare: A against B';
$('look').textContent = cand ? cand.look : 'Set the switches for each side under Advanced (B has the change), then press Start again.';
if (!cand) ($('advanced') as HTMLDetailsElement).open = true;
document.title = `Compare: ${name}`;

function src(role: 'lead' | 'follow', own: string): string {
  const parts = [`seed=${setup.seed}`, `lockstep=${role}`, 'notitle', setup.start, own, setup.perf ? 'perf' : ''].filter(Boolean);
  return `./?${parts.join('&')}`;
}
const frames: Record<SideKey, HTMLIFrameElement> = { A: $('frameA'), B: $('frameB') };
frames.A.src = src('lead', setup.left);
frames.B.src = src('follow', setup.right);
$('labelA').innerHTML = `<b>A</b> ${setup.left ? `?${escapeHtml(setup.left)}` : 'the default'}`;
$('labelB').innerHTML = `<b>B</b> ${setup.right ? `?${escapeHtml(setup.right)}` : 'the default'}`;
$('labelA').title = frames.A.src;
$('labelB').title = frames.B.src;
function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

const copy = (k: SideKey): Copy | null => {
  try {
    return ((frames[k].contentWindow as unknown as { battlebike?: Copy }) ?? {}).battlebike ?? null;
  } catch {
    return null;
  }
};

// Inputs: every key and swipe goes to A, which logs it at its step; B gets it from A's log at the same step.
const q = new IntentQueue();
q.push = (intent) => copy('A')?.input.push(intent);
attachSwipe(q, $('touch'));
const typing = (e: Event) => e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;
window.addEventListener('keydown', (e) => {
  if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
  const key = e.key.toLowerCase();
  if (started && !e.repeat && KEY_INTENTS[key]) {
    q.push(KEY_INTENTS[key]);
    e.preventDefault();
  } else if (key === ' ' || key === 'escape') {
    if (!e.repeat && started) togglePause();
    e.preventDefault();
  } else if (key === 'enter') {
    if (!started) startRun();
    else if (anyPaused()) togglePause();
    e.preventDefault();
  } else if (key === 'f') flip();
  else if (key === 'b') toggleBlink();
  else if (key === 'm') setSound(sound === 'A' ? 'B' : 'A');
});

// Loading, then the start.
let started = false;
const loadedAt: Partial<Record<SideKey, number>> = {};
const playButton = $<HTMLButtonElement>('play');
playButton.addEventListener('click', startRun);
function startRun(): void {
  const a = copy('A');
  if (started || !a?.lockstep || !copy('B')?.lockstep) return;
  started = true;
  $('start').hidden = true;
  for (const k of ['A', 'B'] as const) copy(k)?.lockstep?.unlock();
  setSound(sound);
  a.lockstep.go = true;
  window.focus();
}

// Pause: either pauses both.
const anyPaused = () => !!(copy('A')?.paused || copy('B')?.paused);
function togglePause(): void {
  const p = anyPaused();
  for (const k of ['A', 'B'] as const) {
    const c = copy(k);
    if (p) c?.resume();
    else c?.pause();
  }
  // (a copy that could not pause, the ending's, is put back as the other)
  if (!p && !(copy('A')?.paused && copy('B')?.paused)) for (const k of ['A', 'B'] as const) copy(k)?.resume();
}
$('pause').addEventListener('click', () => started && togglePause());

// Sound from one side only.
let sound: SideKey | 'off' = (page.get('sound') as SideKey | 'off') ?? 'B';
if (!['A', 'B', 'off'].includes(sound)) sound = 'B';
function setSound(s: SideKey | 'off'): void {
  sound = s;
  for (const k of ['A', 'B'] as const) copy(k)?.lockstep?.sound(s === k);
  for (const [id, v] of [['soundA', 'A'], ['soundB', 'B'], ['soundOff', 'off']] as const) $(id).classList.toggle('on', s === v);
}
$('soundA').addEventListener('click', () => setSound('A'));
$('soundB').addEventListener('click', () => setSound('B'));
$('soundOff').addEventListener('click', () => setSound('off'));
setSound(sound);

// Flip: B on the left, A on the right (the same run carries on).
let flipped = false;
function flip(): void {
  flipped = !flipped;
  $('slotA').style.order = flipped ? '2' : '0';
  $('slotB').style.order = '1';
  $('flip').classList.toggle('on', flipped);
}
$('flip').addEventListener('click', flip);

// Blink: one view, A and B in turn every second.
let blink = 0;
let blinkShow: SideKey = 'A';
function toggleBlink(): void {
  if (blink) {
    clearInterval(blink);
    blink = 0;
    document.body.classList.remove('blink');
    $('slotA').classList.remove('hide');
    $('slotB').classList.remove('hide');
  } else {
    document.body.classList.add('blink');
    const show = () => {
      $('slotA').classList.toggle('hide', blinkShow !== 'A');
      $('slotB').classList.toggle('hide', blinkShow !== 'B');
      blinkShow = blinkShow === 'A' ? 'B' : 'A';
    };
    show();
    blink = window.setInterval(show, 1000);
  }
  $('blink').classList.toggle('on', !!blink);
}
$('blink').addEventListener('click', toggleBlink);

// OK / NO, and the code to paste.
let verdict: boolean | null = null;
const codeBox = $<HTMLInputElement>('code');
function showCode(): void {
  if (verdict === null) return;
  codeBox.value = verdictCode(name, verdict, $<HTMLInputElement>('note').value);
  $<HTMLButtonElement>('copy').disabled = false;
  $('ok').classList.toggle('on', verdict);
  $('no').classList.toggle('on', !verdict);
}
$('ok').addEventListener('click', () => ((verdict = true), showCode()));
$('no').addEventListener('click', () => ((verdict = false), showCode()));
$('note').addEventListener('input', showCode);
$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(codeBox.value);
    $('copied').textContent = 'Copied. Paste it to the coordinator.';
  } catch {
    codeBox.focus();
    codeBox.select();
    $('copied').textContent = 'The clipboard was refused: the code is selected, press Cmd+C (or Ctrl+C).';
  }
});

// Advanced: the switches by hand, and presets.
$<HTMLInputElement>('swA').value = setup.left;
$<HTMLInputElement>('swB').value = setup.right;
$<HTMLInputElement>('swStart').value = setup.start;
$<HTMLInputElement>('swSeed').value = page.get('seed') ?? (cand?.seed ? String(cand.seed) : '');
$<HTMLInputElement>('perf').checked = setup.perf;
const preset = $<HTMLSelectElement>('preset');
preset.innerHTML = `<option value="">(by hand)</option>${COMPARE_CANDIDATES.map((c) => `<option value="${c.name}"${c.name === cand?.name ? ' selected' : ''}>${escapeHtml(c.name)}: ${escapeHtml(c.title)}</option>`).join('')}`;
preset.addEventListener('change', () => {
  const c = compareCandidate(preset.value);
  if (!c) return;
  $<HTMLInputElement>('swA').value = c.left ?? '';
  $<HTMLInputElement>('swB').value = c.right;
  $<HTMLInputElement>('swStart').value = c.start ?? '';
  $<HTMLInputElement>('swSeed').value = c.seed ? String(c.seed) : '';
});
$('apply').addEventListener('click', () => {
  const c = compareCandidate(preset.value);
  const u = new URLSearchParams();
  const a = clean($<HTMLInputElement>('swA').value);
  const b = clean($<HTMLInputElement>('swB').value);
  const st = clean($<HTMLInputElement>('swStart').value);
  if (c) u.set('candidate', c.name);
  // (a candidate's own values are left to it; anything changed by hand goes in the address)
  if (!c || a !== (c.left ?? '')) u.set('left', a);
  if (!c || b !== c.right) u.set('right', b);
  if (!c || st !== (c.start ?? '')) u.set('start', st);
  const seed = $<HTMLInputElement>('swSeed').value.trim();
  if (seed) u.set('seed', seed);
  if ($<HTMLInputElement>('perf').checked) u.set('perf', '');
  if (sound !== 'B') u.set('sound', sound);
  location.search = u.toString().replace(/=(&|$)/g, '$1');
});

// The page's tick: hand A's inputs to B, compare their checks, keep the pause together, show the numbers.
const badge = $('badge');
let compared = 0;
let diverged: string | null = null;
let lastStats = performance.now();
const lastFrames: Record<SideKey, { frames: number; ms: number }> = { A: { frames: 0, ms: 0 }, B: { frames: 0, ms: 0 } };
/** what the checks found, for scripts/compare-check.cjs */
const status = { compared: 0, diverged: null as string | null, steps: { A: 0, B: 0 }, scores: { A: 0, B: 0 }, started: false, fps: { A: 0, B: 0 }, ms: { A: 0, B: 0 }, inputs: 0 };
(window as unknown as { compare: unknown }).compare = { status, setup, copy, startRun, togglePause, flip, toggleBlink };
function tick(): void {
  requestAnimationFrame(tick);
  const a = copy('A');
  const b = copy('B');
  const la = a?.lockstep;
  const lb = b?.lockstep;
  if (!la || !lb) return;
  if (!started) {
    for (const k of ['A', 'B'] as const) if (copy(k)?.load.done && !loadedAt[k]) loadedAt[k] = performance.now();
    const ready = loadedAt.A && loadedAt.B;
    playButton.disabled = !ready;
    playButton.textContent = ready ? 'Play' : 'Loading…';
    $('startWhy').textContent = ready ? 'Press Play or Enter, then ride: both copies take every input.' : `Loading: A ${loadedAt.A ? 'ready' : '…'} · B ${loadedAt.B ? 'ready' : '…'}`;
    if (page.has('autostart') && ready) startRun();
    return;
  }
  status.started = true;
  status.inputs += relay(la, lb);
  // Pause one, pause both (a copy pausing itself: the tab hidden, the graphics lost).
  if (a.paused !== b.paused) {
    if (!a.paused) a.pause();
    if (!b.paused) b.pause();
  }
  for (const [step, ca] of la.checks) {
    const cb = lb.checks.get(step);
    if (!cb) continue;
    compared++;
    if ((ca.check !== cb.check || ca.score !== cb.score) && !diverged) {
      diverged = `DIVERGED at step ${step}: A ${ca.score.toLocaleString()} (check ${ca.check}), B ${cb.score.toLocaleString()} (check ${cb.check})`;
      console.error(diverged);
    }
    la.checks.delete(step);
    lb.checks.delete(step);
  }
  // (checks B has not reached yet wait; any A left far behind are dropped)
  for (const step of la.checks.keys()) if (step < lb.steps - 600) la.checks.delete(step);
  status.compared = compared;
  status.diverged = diverged;
  status.steps = { A: la.steps, B: lb.steps };
  status.scores = { A: a.state.score, B: b.state.score };
  badge.className = diverged ? 'diverged' : 'same';
  badge.textContent = diverged ?? `same run ✓ · step ${la.steps.toLocaleString()} · ${compared} checks agree · B ${la.steps - lb.steps} steps behind`;
  const now = performance.now();
  if (now - lastStats >= 1000) {
    const secs = (now - lastStats) / 1000;
    lastStats = now;
    for (const [k, l, c] of [['A', la, a], ['B', lb, b]] as const) {
      const df = l.frames - lastFrames[k].frames;
      const dms = l.frameMs - lastFrames[k].ms;
      lastFrames[k] = { frames: l.frames, ms: l.frameMs };
      status.fps[k] = Math.round(df / secs);
      status.ms[k] = df ? dms / df : 0;
      $(`stats${k}`).textContent = `${status.fps[k]} fps · js ${status.ms[k].toFixed(1)} ms/frame · ${c.state.score.toLocaleString()}${c.paused ? ' · paused' : ''}`;
    }
  }
}
requestAnimationFrame(tick);
