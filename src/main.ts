/**
 * Wires the pieces together: input -> intents -> simulation -> events -> view.
 * The simulation runs on a fixed 60 Hz step; drawing runs as fast as the screen.
 */
import { setMusicVars } from './audio/musicVar';
import { LADDER_TIMING } from './render/qualityLadder';
import { beatElapsed } from './render/qualityHold';
import type { FightEvent } from './render/duels';
import { gpuMemoryText } from './render/gpuMemory';
import { FOOT_CYCLE } from './render/motion';
import { GameAudio, mechSize } from './audio/audio';
import { prepareSfxTakes, type TakeWay } from './audio/sfx';
import { defaultMusicSettings, parseMusicSettings, STAR_LEADS, type StarLeadSound } from './audio/tempo';
import { Hud } from './hud';
import { attachKeyboard, attachSwipe, IntentQueue, swipeAngles } from './input/input';
import { bikeDetail } from './render/bike';
import { cityLook } from './render/city';
import { SMEAR } from './render/lightSmear';
import { STARS } from './render/hyperspace';
import { ARCHCHEV } from './render/rowLanes';
import { RECRYSTAL } from './dial';
import { drift, forceBlend, paletteBlend, quietly, setPalette } from './render/colors';
import { PaletteChooser, paletteById } from './render/palettes';
import { View } from './render/view';
import { look } from './render/look';
import { jumpReview, LOSS } from './render/viewParts';
import { trickFromParam } from './render/jumpMotion';
import { BRIDGE_KINDS, RIVER, riverDebug, type BridgeKind } from './render/rivers';
import { joinDebug, JOIN_KINDS, type JoinKind } from './render/curveAway';
import { SKIES } from './render/skyLook';
import { cinematic, smashWeight } from './render/director';
import { BURN_FROM, burnsThrough } from './render/burnHoles';
import { withoutHeadlights } from './render/headlights';
import { belowHyperspace, createState, firstInHyperspace, forceCrossing, handOverOf, handOverState, MIXED_ROW_PRIMES, mixedRowPrimes, placeFootMech, placeGiant, placeMechArch, placeConeColumn, placeMarket0, placeMixedRow, placeRamp, placeStaged, placeTraffic, placeWall, targetSpeed, roadAt, step, STEP, type Fork, type SimState } from './sim/sim';
import { tuning } from './sim/tuning';
import { factorise, prevPrime, primeAbove, primeIndex } from './sim/primes';
import { holdRoad, Tutorial } from './tutorial';
import { titleFontLoaded } from './render/titleFont';
import { numberFontLoaded } from './render/font';
import { offlineStatus, startOffline } from './offline/register';
import { loadAgain, loadCurveGaps, loadFrameDrawn, loadHold, loadingShowing, loadReady } from './loading';
import { Ending, HANDOVER_AT, PROVED_SHOW_S, PROVED_WORD, rememberProved, SHRINK_S, VOICE_MUSIC, VoiceCue } from './ending';
import { MAX_SCORE } from './sim/primes';
import { PauseScene, type WarmReport } from './render/pauseScene';
import { graphicsNotes, rendererLabel } from './render/graphicsHealth';
import { asksForLevels, keptAs, levels } from './levelsOn';
import { kit, loadLevels } from './render/levelsKit';
import { BUILD, changedSettings, debugLines, MIX_KEYS, replayBlockers, snapshotSettings } from './debugLine';
import { deviceNow, appleWebKit, gecko, musicDrawnAhead } from './deviceInfo';
import { installProgramShare } from './render/programShare';
import { throttleCompiles } from './render/compileQueue';
import { TitleVeil, veilMode } from './render/titleVeil';
import { begin, count, doing, end, fullText, loadDone, loadReport, scriptStarted, setCurve, setSerialNote, setWarmMode, summaryLine, titleWarmBegin, titleWarmDone, watchCompiles, type LoadReport } from './loadProfile';
import { endedText, startCrashLog, type Ended } from './crashLog';
import { aheadCountsText } from './audio/ahead';
import { TextureCache } from './render/textureCache';
import { catalogueStats } from './render/obstacleCatalogue';
import { perfFrameEnd, perfFrameStart, perfLinks, perfSetUp, perfUsePrograms, perfSlow, perfStart } from './perf';
import { CRUISE_AHEAD_CAP, CRUISE_MAX, CruiseBot, parseCruise } from './cruise';
import { switches, type Switches } from './urlParams';
import { CLASSIC, DEFAULT_SET, debugLine as mixLine, mixTuning, parseOptions, type MixOptions } from './obstacleMix';
import { TunePanel } from './tunePanel';
import { attachRibbonSliders } from './ribbonSliders';
import { twistPoint } from './render/bend';
import { decodeReplay, encodeReplay, LEVELS_RULES, oldHyperspaceAt, olderRules, olderRulesText, Recorder, replayFlags, Replayer, replayTuning, RULES, TODAYS_RULES, startPlay, startRide, stateCheck, TODAYS_HYPERSPACE, type Replay, type RideStart } from './replay';
import { openGrovePanel, openLightsPanel, openPanel } from './debugPanels';
import type { Vr } from './vr/vr';
import { WAY_INTENTS } from './vr/input';
import { vrThere } from './vr/there';
import { glitch } from './render/glitch';
import { battlebikeApi } from './debugApi';
import { Lockstep } from './lockstep';
import { guarded as guardedBy, type Faults } from './faults';

// The load profile (src/loadProfile.ts): the page until now, then each phase of the load.
scriptStarted();
begin('fonts');
// (ended as they arrive, not once the first frame is drawn: a first frame of 13 s put "fonts in at 18.6 s" on Ed's iPhone,
// question 703, though they had come long before; the load line's net part says when the files themselves arrived)
void Promise.all([numberFontLoaded, titleFontLoaded]).then(() => end('fonts'));
// Let the loading screen paint before the heavy work (building the city, compiling the shaders) holds the page.
if (loadingShowing()) await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

const canvas = document.getElementById('game') as HTMLCanvasElement;

// If something goes wrong, say so on screen: a phone has no console to look in.
const problems = document.getElementById('problem')!;
let problemCount = 0;
function report(what: unknown): void {
  if (problemCount++ >= 4) return;
  const text = what instanceof Error ? `${what.name}: ${what.message}` : String(what);
  problems.textContent = `${problems.textContent ? `${problems.textContent}\n` : ''}${text}`.slice(0, 900);
  problems.style.display = 'block';
}
window.addEventListener('error', (e) => report(e.error ?? e.message));
window.addEventListener('unhandledrejection', (e) => report(e.reason));
window.addEventListener('battlebike-problem', (e) => report((e as CustomEvent).detail));
const consoleError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  consoleError(...args);
  // Shader failures arrive this way rather than as exceptions.
  const text = args.map(String).join(' ');
  if (/shader|webgl|program/i.test(text)) report(text.slice(0, 300));
};
const newSeed = () => Math.floor(Math.random() * 100000);

// Development switches: ?seed=3 fixes the barrels, ?score=30 sets the starting
// score, ?lanes=7 sets the road width, ?skip=200 starts 200 m down the road,
// ?quality=3 pins the graphics quality (0-3) and stops it adjusting itself.
// (a build may carry an address of its own, used instead of the page's: the crystal trees' trial, published as one file in a
// viewer whose own address carries a query of its own, which the game must not read as its switches)
declare const __QUERY__: string;
// (names in any case: ?cruiseloop is ?cruiseLoop; question 694, src/urlParams.ts)
const asked = typeof __QUERY__ === 'string' ? __QUERY__ : location.search;
// (?roadglass, the road's sliders, is ridden in hyperspace at three trillion, on the middle level, unless the address says otherwise: the first of a name counts)
const params = switches(/[?&]roadglass\b/i.test(asked) ? `${asked}&hyperspace=soon&score=3000000000013&level=1` : asked);
// ?levels=1: hyperspace on its three levels, a draft (src/levelsOn.ts, which decides; a replay code says for itself, below).
levels.on = asksForLevels(params.get('levels'));
// ?veil=gl|once|fade: the title card's veil blurred another way, to compare (src/render/titleVeil.ts; the laptop's REPORT
// 16: the page's backdrop blur cost Firefox 64 to 92 ms frames on the title card). The page's own blur is the default.
const veil = new TitleVeil(veilMode(typeof __QUERY__ === 'string' ? __QUERY__ : location.search, typeof navigator !== 'undefined' && gecko(navigator.userAgent)));
if (veil.mode !== 'css' && typeof document !== 'undefined') document.documentElement.classList.add(`nf-veil-${veil.drawsBlur ? 'gl' : veil.mode}`);
/** when the title card was last up (ms), so the veil is drawn through its fade at Play and not looked for after */
let titleSeenAt = -Infinity;
/** With ?veil=gl or once, the game's frame blurred under the title card by the card's opacity (titleVeil.ts). */
function drawTitleVeil(now: number): void {
  if (!veil.drawsBlur) return;
  const title = document.getElementById('title');
  if (!title) return;
  if (document.getElementById('hud')?.classList.contains('titled')) titleSeenAt = now;
  if (now - titleSeenAt > 1500) return;
  const style = getComputedStyle(title);
  const amount = style.visibility === 'hidden' ? 0 : Number(style.opacity) || 0;
  veil.draw(view.renderer, amount, canvas.clientWidth > 0 ? canvas.width / canvas.clientWidth : 1);
}
// ?noveilblur: the title card's veil darkens without blurring the game behind it (index.html, html.nf-noveilblur), to
// time: a backdrop blur over the live game is the compositor's work each frame, and the first second after Play waited on
// the graphics side in both browsers while the card faded (the laptop's REPORT 15, issue #494). Players keep the blur.
if (params.has('noveilblur') && typeof document !== 'undefined') document.documentElement.classList.add('nf-noveilblur');
// ?titlegrow=0: the title card fades at Play without its 6% grow (src/hud.ts hideTitle); ?hudfade=0: the dial, the score,
// the readouts and the pause button appear at Play at once, not faded in (index.html, html.nf-nohudfade). Both to time
// what the first half-second after Play waits on: frames of about 65 ms with a few ms of JavaScript and nothing new drawn
// in Firefox, with or without the veil's blur, and one of 105 to 119 ms in Chrome (the laptop's REPORT 16, issue #494).
if (params.get('titlegrow') === '0' && typeof document !== 'undefined') document.documentElement.classList.add('nf-nogrow');
if (params.get('hudfade') === '0' && typeof document !== 'undefined') document.documentElement.classList.add('nf-nohudfade');
// The effects' takes (smashes, walls, footfalls, fights, pole crashes) are rendered into buffers, so a smash in play plays
// one node rather than building about 150 (src/audio/sfx.ts; Ed, 2026-12-07). Behind the loading screen, from the start of
// the load, alongside the rest of it, and waited for in its 'sound' phase (Ed, 2026-12-17, after question 693: "it is
// better to have loading during the loading screen, where players expect to wait, than as stutters during play"). In a
// handful of batches, or in Firefox all at once (question 697, the laptop's REPORT 13: 87 renders in a chain, each
// needing the main thread twice, took 20 s in Firefox behind the shader links' waits). ?soundchain: the way before, one
// take at a time, 30 ms apart, from the end of the first frame; ?soundway=batches|parallel|chain picks a way (from the
// start of the load; chain still from the first frame; ?soundfrom=load|frame sets when, whatever the way). WebKit (Safari,
// every iPhone browser) renders them in parallel since question 700. Until a take is ready a smash is built live.
const soundWay: TakeWay = params.has('soundchain') ? 'chain' : ((['batches', 'parallel', 'chain'] as const).find((w) => w === params.get('soundway')) ?? 'auto');
// ?soundfrom=load|frame: when the takes start, whatever the way (to tell the way from the timing on an iPhone, question
// 700): from the start of the load, or from the end of the first frame as the chain always did.
const soundFromFrame = params.get('soundfrom') === 'frame' || (soundWay === 'chain' && params.get('soundfrom') !== 'load');
let soundsStarted: Promise<void> | null = null;
function startSounds(): Promise<void> {
  if (!soundsStarted) {
    begin('sounds');
    soundsStarted = prepareSfxTakes(soundWay).then(() => end('sounds'));
  }
  return soundsStarted;
}
if (loadingShowing() && !soundFromFrame) void startSounds();
/** The starting number as the build has it (2): a fresh run after the ending starts there, whatever the address set. */
const firstStart = tuning.startScore;
// The settings as the build has them, before the address changes any: the pause screen lists what differs.
const defaults = { tuning: snapshotSettings(tuning), look: snapshotSettings(look), cinematic: snapshotSettings(cinematic) };
// ?replay=CODE (from the pause screen's debug text, src/replay.ts) replays a run to the step it was paused on,
// and pauses there. It sets the seed, starting number and lanes itself.
let replay: Replay | null = null;
/** the number at which the run of a replay loaded here would ride into a hyperspace this build no longer has, or null */
let oldHyperspace: number | null = null;
if (params.has('replay')) {
  try {
    replay = decodeReplay(params.get('replay')!);
    // A code made on an older build's rules (src/replay.ts RULES) plays back with those rules, as it was made, and the run
    // carries on with them; its debug text says so, and a code taken from it again carries the same rules. One whose
    // hyperspace this build no longer has plays its city, and stops with a plain word where it reached it (replayStopped).
    // (Into the defaults too, so they are not listed as settings changed.)
    oldHyperspace = oldHyperspaceAt(replay);
    const { startScore, laneCount, ...rules } = replayTuning(replay);
    Object.assign(tuning, { startScore, laneCount }, rules);
    Object.assign(defaults.tuning, rules);
    replayFlags.rules = replay.rules ?? TODAYS_RULES;
    levels.on = replayFlags.rules >= LEVELS_RULES;
    replayFlags.puzzle = !!replay.puzzle;
  } catch (err) {
    report(`?replay: ${(err as Error).message}`);
  }
}
/** Whether there is a headset here to show the game in (src/vr/): asked before anything is drawn, for the shaders have the glitch behind the riders only then. ?vr=0 does without. */
const headset = params.get('vr') !== '0' && (await vrThere());
glitch.on = headset;
// (their drawing is a file of its own, fetched only now and only for them; not to be had, with no network, say, the game is played without them)
if (levels.on) {
  try { await loadLevels(); } catch {
    report(`hyperspace's levels could not be fetched: this is the game without them${replay ? ', and not the replay' : ''}`);
    levels.on = false;
    replay = null;
    replayFlags.puzzle = true;
  }
}
if (!replay) {
  tuning.hyperLevels = levels.on;
  // (the game before the levels is on its own rules, all of them, as its replay codes will be played)
  if (!levels.on) for (const to of [tuning, defaults.tuning]) Object.assign(to, olderRules(LEVELS_RULES - 1));
  // (in the defaults too: asked for, it is no setting changed, and the code says it by its rules)
  defaults.tuning.hyperLevels = levels.on;
  replayFlags.rules = levels.on ? RULES : Math.min(RULES, LEVELS_RULES - 1);
}
// ?choices (with ?levels=1): Ed's choices by riding, src/choices.ts
const choices = levels.on && params.has('choices') ? await import('./choices') : null;
// A replay sets its own start and plays with its own rules: the switches that would change them are ignored with it,
// and said so, rather than left to show as drift at the end (issue #538, finding 8).
const REPLAY_IGNORES = ['score', 'lanes', 'speed', 'topspeed', 'levels'];
if (replay) {
  const ignored = REPLAY_IGNORES.filter((k) => params.has(k) && !(k === 'levels' && asksForLevels(params.get(k)) === levels.on)).map((k) => `?${k}`);
  if (params.get('ending') === 'now') ignored.push('?ending=now');
  for (const at of ['below', 'first']) if (params.get('hyperspace') === at) ignored.push(`?hyperspace=${at}`);
  if (ignored.length) report(`?replay: ${ignored.join(', ')} ignored (a replay sets its own start)`);
}
if (!replay && Number(params.get('score')) >= 2) tuning.startScore = Number(params.get('score'));
// ?ending=now (the ending, src/ending.ts): start at the ceiling, 2^53 - 1, and once the bikes are in hyperspace the game
// swipes up once by itself; the rules refuse it at the ceiling, which (provedOn 'pushed', the default) is the trigger, so
// the whole ending plays through the rules. ?ending=exact sets provedOn 'exact' (only reaching it exactly) for play.
const endingNow = !replay && params.get('ending') === 'now';
if (endingNow) tuning.startScore = MAX_SCORE;
if (endingNow) tuning.provedOn = 'pushed';
else if (params.get('ending') === 'exact') tuning.provedOn = 'exact';
// Obstacle primes by place among the primes, as before the log scale (2026-12-07): to compare, and to replay older replay codes.
if (!replay && params.get('levels') === 'index') tuning.levelScale = 'index';
// ?hyperspace=below (the /hyperspace page, Ed 2026-12-07): start on the largest power of two below the number where
// hyperspace begins (tuning.hyperspaceEnter: 2^33 = 8,589,934,592 below ten billion), so it follows that number if it changes.
if (!replay && params.get('hyperspace') === 'below') tuning.startScore = belowHyperspace(tuning.hyperspaceEnter);
// ?hyperspace=first (Ed, 2026-12-23: "Make one that loads us at the first prime after hyperspace starts"): that prime, one bike,
// with hyperspace coming as the game brings it; with the levels, as ?hyperspace=soon does, once the loading screen has gone.
if (!replay && params.get('hyperspace') === 'first') tuning.startScore = firstInHyperspace(tuning.hyperspaceEnter);
if (!replay && Number(params.get('lanes')) >= 1) tuning.laneCount = Math.floor(Number(params.get('lanes')));
// ?runupclear=0 keeps only the old 40 m before each jump ramp, not its whole run-up (tuning.rampRunupClear), to compare.
// ?speed=150 rides at that speed whatever the number (startSpeed and fullSpeed both set to it): for looking at the
// drawing at speed with a small formation (the flock lane change at 150 m/s on a 30). Changes the run: not for play.
if (!replay && Number(params.get('speed')) > 0) {
  tuning.startSpeed = tuning.fullSpeed = Number(params.get('speed'));
  tuning.speedTopFactor = 1;
}
// ?topspeed=0.85 flattens the city's top speed by that factor instead (tuning.speedTopFactor, 0.9; 1 the curve before
// rules 25: Ed, 2026-12-13, question 626). It changes the rules, so the run keeps no replay code.
if (!replay && params.has('topspeed') && Number(params.get('topspeed')) > 0) tuning.speedTopFactor = Number(params.get('topspeed'));
if (params.has('runupclear')) tuning.rampRunupClear = Number(params.get('runupclear')) || 0;

// ?plain turns off the reflections and surface texture on the bikes; ?noenv or ?notex just one of them.
if (params.has('plain') || params.has('noenv')) bikeDetail.reflections = false;
if (params.has('plain') || params.has('notex')) bikeDetail.texture = false;

// The phone trials, on for everyone (Ed, 2026-12-13: "Merge and activate #415, #417 and #419 (not opt in)";
// docs/PHONE-PERFORMANCE.md). For comparison, the old behaviour: ?mirror=half (the wet-road target at half, not a third),
// ?streak=full (five lens reads along every streak), ?asphalt=texture (asphalt relief from three more texture reads).
// The trials' own values still work (?mirror=third, ?streak=adaptive, ?asphalt=gradient), as the defaults. Each is chosen
// before the shaders are warmed up.
if (params.get('mirror') === 'half') look.mirrorScale = 0.5;
else if (params.get('mirror') === 'third') look.mirrorScale = 1 / 3;
if (params.get('streak') === 'full') look.adaptiveStreak = false;
else if (params.get('streak') === 'adaptive') look.adaptiveStreak = true;
if (params.get('asphalt') === 'texture') look.asphaltGradient = false;
else if (params.get('asphalt') === 'gradient') look.asphaltGradient = true;

if (params.has('quality')) {
  look.quality = Number(params.get('quality'));
  look.autoQuality = false;
}
// ?scale=0.75 draws the picture at that share of the window's CSS pixels and holds it there, as the quality ladder's levels
// below 1x do (question 665), at quality 0 with the light bloom unless ?quality= or ?bloom= says otherwise; ?sharpen=0.6
// sets how hard such a picture is sharpened (0 to 1; look.upscaleSharpen).
if (Number(params.get('scale')) > 0) {
  look.renderScale = Math.min(2, Number(params.get('scale')));
  if (look.autoQuality) {
    look.quality = 0;
    look.bloomLite = true;
  }
  look.autoQuality = false;
}
if (params.has('sharpen') && Number.isFinite(Number(params.get('sharpen')))) look.upscaleSharpen = Math.max(0, Math.min(1, Number(params.get('sharpen'))));
// ?bloom=lite draws the bloom from quarter resolution (look.bloomLite, a step of the quality ladder: question 657), with
// the quality pinned as ?quality= gives it (3 if not given); ?bloom=full the bloom from half, as before.
if (params.get('bloom') === 'lite' || params.get('bloom') === 'full') {
  look.bloomLite = params.get('bloom') === 'lite';
  if (look.autoQuality) look.quality = 3;
  look.autoQuality = false;
}
// ?ladderjs=0: the quality ladder counts every frame over 20 ms as a missed refresh, as before question 705; otherwise a
// frame made late by its own JavaScript (over LADDER_TIMING.cpuFrameMs) is not held against the level.
if (params.get('ladderjs') === '0') LADDER_TIMING.cpuFrameMs = Infinity;
// On iPhones, iPads and Safari the ladder has no light-bloom steps (Ed, 2026-12-20, question 710: "Drop them now": on his
// iPhone 1.5x with light bloom measured 33 ms against 19 with full bloom); ?applebloom=lite keeps them there, as before.
look.ladderLiteBloom = !appleWebKit(navigator.userAgent, navigator.maxTouchPoints) || params.get('applebloom') === 'lite';

// The palette is always Ink and vermilion at first, and drifts slowly from one to the next for the whole
// long run; it never jumps (Ed, 2026-12-06), not even at a wipeout. ?palette=steel (or the debug panel) pins one.
let chooser = new PaletteChooser();
let palettePinned = paletteById(params.get('palette') ?? '') !== undefined;
look.palette = palettePinned ? params.get('palette')! : chooser.next();
setPalette(look.palette);
// ?blend=ink,jade,0.5 holds a blend half way from one palette into another (for looking at mid-blends).
{
  const [a, b, w] = (params.get('blend') ?? '').split(',');
  if (paletteById(a) && paletteById(b)) forceBlend(a, b, Number(w) || 0);
}

// The obstacle mix and the road's width (src/obstacleMix.ts; Ed, 2026-12-10, questions 573 and 574): the default set
// (Spread), or the address's (?set=classic, or ?mix=60,30,10&above=3&top=1000&road=6.5,9&extras=0, as "copy options"
// gives it), or a replay's own (Classic for a code from before replay rules 6). Set before the road is made. (The
// rules' own defaults stay Classic, so the tests' seeded runs are as before.)
// (A code from before the options carries no cone columns either: rules 15.)
let mixNow: MixOptions = replay ? { ...(replay.options ?? { ...CLASSIC, cones: 0 }) } : parseOptions(location.search) ?? { ...DEFAULT_SET.options };
Object.assign(tuning, mixTuning(mixNow));
if (params.get('cones') === 'often') tuning.coneEvery = 20;
if (params.get('market') === 'often') tuning.marketEvery = 40;

// ?archclear=2.5 (seconds clear after an arch), &archmax=11 (the most lanes hyperspace's road has): these keep no replay code.
// ?ca=0: no chromatic aberration on your riders as they reform in hyperspace (look.ca; Ed, 2026-12-12); ?ca=2 twice as strong
// ?hyperdrift=1: the palette drifts at the city's pace in hyperspace too (look.hyperDrift, 3 by default; Ed, 2026-12-13, question 620)
if (params.has('hyperdrift')) look.hyperDrift = Math.max(0, Number(params.get('hyperdrift')) || 0);
// ?smear=0: no light smear behind the riders of light crossing lanes (lightSmear.ts SMEAR.strength; Ed, 2026-12-13);
// &smearlen= its seconds of path (0.25), &smearca= its own colour split (0.22)
if (params.has('smear')) SMEAR.strength = Math.max(0, Number(params.get('smear')) || 0);
if (params.has('smearlen')) SMEAR.time = Math.max(0.02, Number(params.get('smearlen')) || SMEAR.time);
if (params.has('smearca')) SMEAR.ca = Math.max(0, Number(params.get('smearca')) || 0);
if (params.has('ca')) look.ca = Math.max(0, Number(params.get('ca')) || 0);
// ?stars=0.5: the starfield's stars at that stage whatever the number (0 points just after the transition, 1 long
// lines at the ceiling; hyperspace.ts STARS; Ed, 2026-12-13); &wink= seconds the stars take to come out (1);
// &starlen= a streak's length at the ceiling (0.045); &winkloop=4 the wink-in again every 4 seconds (for looking)
if (params.has('stars')) STARS.stage = Math.min(1, Math.max(0, Number(params.get('stars')) || 0));
if (params.has('wink')) STARS.wink = Math.max(0.01, Number(params.get('wink')) || STARS.wink);
if (params.has('starlen')) STARS.maxLen = Math.max(0, Number(params.get('starlen')) || 0);
const winkLoop = Number(params.get('winkloop')) || 0;
// ?splitloss=0: your riders lost at a split in hyperspace ride off whole up the other branch, as before (no split on them
// in the polygon tunnel, no coming apart at the divide; view.ts LOSS; Ed, 2026-12-14)
// ?recrystal=0.6: seconds the dial's liquid crystals take to recrystallise at each change of the number in hyperspace
// (dial.ts RECRYSTAL; Ed, 2026-12-14); 0 none
if (params.has('recrystal')) RECRYSTAL.time = Math.max(0, Number(params.get('recrystal')) || 0);
if (params.has('splitloss')) LOSS.on = params.get('splitloss') === '0' ? 0 : 1;
let winkLoopT = 0;
// ?hop=0: in hyperspace the riders of light cross lanes as the bikes do (trailing, drift, arc, lean); as it is they move
// with the rules' line and arrive with it (look.hop; Ed, 2026-12-13). ?hopsplit=0.5: how strong the reform split is on
// each lane crossed (a share of ?ca's; 0 none).
if (params.has('hop')) look.hop = Number(params.get('hop')) === 0 ? 0 : 1;
if (params.has('hopsplit')) look.hopSplit = Math.max(0, Number(params.get('hopsplit')) || 0);
// ?polys=0: no count-in of polygons before each arch in hyperspace (look.polys; as many shapes as the arch has lanes; Ed,
// 2026-12-13, on for everyone 2026-12-14). ?treedim=0.35: trees off the road at that share of their light, their points
// unlit (look.treeDim; off by default: Ed, 2026-12-14, "No tree dimming"); ?treedim alone is 0.35. Both drawing only.
// ?archchev=0: no chevrons on an arch's outer lanes (rowLanes.ts ARCHCHEV; Ed, 2026-12-15, question 666)
if (params.has('archchev')) ARCHCHEV.on = params.get('archchev') === '0' ? 0 : 1;
if (params.has('polys')) look.polys = params.get('polys') === '0' ? 0 : 1;
if (params.has('treedim')) look.treeDim = params.get('treedim') === '' ? 0.35 : Math.max(0, Math.min(1, Number(params.get('treedim')) || 0));
for (const [k, key] of [['archclear', 'archClearSeconds'], ['archmax', 'archMaxLanes']] as const) {
  if (params.has(k) && Number.isFinite(Number(params.get(k)))) tuning[key] = Number(params.get(k));
}
// (`?choices=743:1,746:1` begins with some chosen, a replay too)
choices?.readChoices(params.get('choices')!, tuning);
let state: SimState = createState(replay ? replay.seed : Number(params.get('seed')) || newSeed(), tuning);
drift.deal(state.seed);
/** The run so far, for the pause screen's replay code. */
let recorder = new Recorder(state.seed, tuning.startScore, tuning.laneCount, mixNow);
// Switches that change the road or the rules' settings cannot be replayed from the code alone.
// (`level` and `hyperspace=soon` can: the code says how the ride began, `rideStart`)
if (params.get('levels') === 'index') recorder.spoil('?levels');
for (const k of ['skip', 'ramp', 'wall', 'drop', 'river', 'trio', 'arch', 'mecharch', 'runupclear', 'join', 'walk', 'archclear', 'archmax']) if (params.has(k)) recorder.spoil(`?${k}`);
if (params.get('cones') === 'often' || params.get('cones')?.startsWith('near')) recorder.spoil('?cones');
for (const k of ['jam', 'platoon']) if (params.get(k)?.startsWith('near')) recorder.spoil(`?${k}`);
if (params.get('market') === 'near' || params.get('market') === 'often') recorder.spoil('?market');
// Switches that place things on the road, or change it on every step, without changing any setting the pause screen
// compares (issue #538, finding 6).
for (const [k, values] of [
  ['hyperspace', ['near']], ['fork', ['split', 'splitup']], ['traffic', ['near', 'brake']], ['stage', ['near']],
  ['giant', ['near']], ['stomp', ['near']], ['lift', ['near']],
] as const) if ((values as readonly string[]).includes(params.get(k) ?? '')) recorder.spoil(`?${k}=${params.get(k)}`);
if (endingNow) recorder.spoil('?ending=now');
/** A replay being played: quietly up to its last two seconds, which then play on screen before it pauses. */
let replaying: Replayer | null = null;
if (replay) {
  replaying = new Replayer(replay, tuning, state);
  recorder.title = replay.title;
  recorder.holdSteps = replay.holdSteps;
  recorder.from = replay.from;
  recorder.start = replay.start;
  // `&replaylead=8` plays the last 8 s on screen instead of 2, to watch what led up to the pause.
  const lead = Math.round(60 * (Number(params.get('replaylead')) || 2));
  const quiet = Math.min(replay.steps - 1, Math.max(replay.steps - lead, replay.title ? replay.holdSteps + 1 : 0));
  while (replaying.done < quiet && !replaying.stopped) {
    const { intents } = replaying.stepOnce();
    // (a change of options it made before that step: recorded again, and the panel shows it)
    const tuned = replaying.takeTune();
    if (tuned) recorder.tune((mixNow = tuned));
    recorder.step(intents);
  }
}
const skip = Number(params.get('skip')) || 0;
for (let i = 0; state.dist < skip && i < 100000; i++) {
  // Clear the way while skipping, so the run arrives intact.
  state.obstacles = state.obstacles.filter((o) => o.d - state.dist > 40);
  step(state, [], tuning);
}
// ?ramp=near stands a jump ramp in the lead bike's lane a little way ahead; ?ramp=often puts one every few hundred metres.
if (params.get('ramp') === 'often') {
  tuning.rampMinGap = 300;
  tuning.rampMaxGap = 500;
  state.nextRampD = Math.min(state.nextRampD, state.dist + 400);
}
if (params.get('ramp') === 'near') placeRamp(state, state.lead, state.dist + 150, tuning);
// ?trio=often: every titan that can span three lanes does (taking open lanes while its row leaves one open), for
// review with a number among the titans (?score=200); ?machines=0 switches the big machines off.
if (params.get('trio') === 'often') {
  tuning.threeLaneChance = 1;
  tuning.threeLaneOpen = 1;
}
// ?longwreck=often: every long vehicle that can lie on a diagonal does: every thing of 37 to 61 across three or four
// lanes where it can (tuning.wideVehicles 1, half the heavy ones across four), and every pair of 37 to 61 left
// (diagonalPairs 1), for review (?score=53); ?longwreck=0 none, or a share for both.
if (params.has('longwreck')) {
  const often = params.get('longwreck') === 'often';
  tuning.wideVehicles = tuning.diagonalPairs = often ? 1 : Number(params.get('longwreck')) || 0;
  if (often) tuning.wideFour = 0.5;
}
// ?arch=often (with ?trio=often): every three-lane titan is an arch over its middle lane; ?arch=0 none.
if (params.has('arch')) tuning.titanArches = params.get('arch') === 'often' ? 1 : Number(params.get('arch')) || 0;
// ?mecharch=often (with ?trio=often): every three-lane titan a mech over three lanes, an arch with its middle open
// (tuning.mechArches, rules 22; no titan arches); ?mecharch=0 none, or a share.
if (params.has('mecharch') && params.get('mecharch') !== 'near') {
  const often = params.get('mecharch') === 'often';
  tuning.mechArches = often ? 1 : Number(params.get('mecharch')) || 0;
  if (often) tuning.titanArches = 0;
}
if (params.get('machines') === '0') tuning.bigMachines = false;
// ?giant=often: every colossus that can is a giant mech (tuning.mechGiants); ?giant=0 none, or a share (?giant=near: below).
if (params.has('giant') && params.get('giant') !== 'near') tuning.mechGiants = params.get('giant') === 'often' ? 1 : Number(params.get('giant')) || 0;
// ?stomp=often / ?lift=often: every mech that can stomps a foot into the open lane beside it / lifts a foot
// (tuning.mechStomp, mechLift), for review among the mechs; ?stomp=0 / ?lift=0 none, or a share.
// ?stomp=near / ?lift=near: a two-lane titan 300 m ahead across the lead bike's lane and the next, its foot there moving,
// walking toward you (&walk=away: away; since rules 19 only a walker has a moving foot).
for (const [key, field] of [['stomp', 'mechStomp'], ['lift', 'mechLift']] as const) {
  const v = params.get(key);
  if (v !== null && v !== 'near') tuning[field] = v === 'often' ? 1 : Number(v) || 0;
}
// ?walk=often: every pair of mechs that can walks toward or away (tuning.mechWalk); ?walk=0 none, or a share.
// ?walk=toward / ?walk=away (with ?stomp=near or ?lift=near): that mech walks toward you or away.
const walkNear = params.get('walk') === 'toward' ? -1 : params.get('walk') === 'away' ? 1 : undefined;
if (params.has('walk') && !walkNear) tuning.mechWalk = params.get('walk') === 'often' ? 1 : Number(params.get('walk')) || 0;
// ?pairs=often: every lone big machine that can is given an opponent two lanes away (tuning.duelPairs 1), for review;
// ?pairs=0 none (a seeded run as before them), or a share.
if (params.has('pairs')) tuning.duelPairs = params.get('pairs') === 'often' ? 1 : Number(params.get('pairs')) || 0;
// ?variety=often: the extra big obstacles below 200 five times as often (tuning.bigVariety, 30% of rows' obstacles at 2); ?variety=0 none, or a number.
if (params.has('variety')) tuning.bigVariety = params.get('variety') === 'often' ? 5 : Number(params.get('variety')) || 0;
// ?traffic=often: every car of the car class (17, 19) drives (tuning.carTraffic 1; with ?score=19 cars are common);
// ?traffic=0 none (parked and wrecked cars only, as before 2026-12-10), or a share.
// ?traffic=near: a running 17 120 m ahead at 10 m/s in the lane beside the formation's middle bike, indicating; 1.5 s in
// it moves across into that bike's lane, settling there about 45 m ahead of it (just clear of the fairness margin at 30's
// speed), for review.
if (params.get('traffic') === 'near') {
  const road = roadAt(state, state.dist + 120);
  const middle = state.lead + state.facing * Math.floor((state.factors.length - 1) / 2);
  const beside = middle + 1 <= road.right ? middle + 1 : middle - 1;
  const car = placeTraffic(state, beside, state.dist + 120, 17, 10);
  car.targetLane = middle;
  car.signal = 1.5;
}
// ?stage=near (question 578): in every lane no bike rides in, a thing of each size tier at the number now, drawn as the
// stages draw it (tuning.stages), from 2.3 s of riding ahead, 0.7 s apart: far smaller, somewhat smaller, just above, far
// above. For review.
if (params.get('stage') === 'near') {
  const n = Math.max(2, state.score);
  const road = roadAt(state, state.dist + 100);
  const bikes = new Set(state.factors.map((_, i) => state.lead + state.facing * i));
  const levels = [prevPrime(Math.max(2, Math.pow(n, 0.35))), prevPrime(Math.max(2, n * 0.9)), primeAbove(n, 1), prevPrime(n * 300)];
  let k = 0;
  for (let lane = road.left; lane <= road.right; lane++) {
    if (bikes.has(lane)) continue;
    const v = Math.max(28, targetSpeed(n, tuning));
    levels.forEach((level, i) => placeStaged(state, tuning, lane, state.dist + v * (1.0 + i * 0.6 + (k % 2) * 0.2), level, 1000 + k * 7 + i));
    k++;
  }
}
// ?cones=near: a cone column 150 m ahead in the lead bike's lane (?cones=near2: two lanes, the lead's and the one beside
// it toward the formation), spaced for the speed of the number now, for review (tuning.coneEvery); ?jam=near (near2) a
// traffic jam, ?platoon=near (near2) a tank platoon. ?cones=often brings a column every 20 s of play, ?cones=0 none (the
// minutes between them are an option: the options panel's "columns, every").
for (const [key, of] of [['cones', 'cones'], ['jam', 'jam'], ['platoon', 'platoon']] as const) {
  if (!params.get(key)?.startsWith('near')) continue;
  const road = roadAt(state, state.dist + 150);
  const two = params.get(key) === 'near2' && road.right > road.left;
  const lead = Math.max(road.left, Math.min(road.right, state.lead));
  const other = lead + state.facing >= road.left && lead + state.facing <= road.right ? lead + state.facing : lead - state.facing;
  placeConeColumn(state, tuning, two ? [Math.min(lead, other), Math.max(lead, other)] : [lead], state.dist + 150, Math.max(state.speed, targetSpeed(state.score, tuning)), false, of);
}
// ?market=near: a market 200 m ahead across the road (tuning.marketEvery), for review; ?market=often brings one every
// 40 s of play, ?market=0 none (the minutes between them are an option: the options panel's "markets, every").
if (params.get('market') === 'near') placeMarket0(state, tuning, state.dist + 200, Math.max(state.speed, targetSpeed(state.score, tuning)));
// ?traffic=brake: a running 19 100 m ahead of the middle bike at 12 m/s dropping back to 3 m/s (its brake lights), for review.
if (params.get('traffic') === 'brake') {
  const middle = state.lead + state.facing * Math.floor((state.factors.length - 1) / 2);
  placeTraffic(state, middle, state.dist + 100, 19, 12).targetV = 3;
} else if (params.has('traffic') && params.get('traffic') !== 'brake') tuning.carTraffic = params.get('traffic') === 'often' ? 1 : Math.min(1, Number(params.get('traffic')) || 0);
// ?trick=backflip (barrel, spin, superman, nohander, heelclick) forces the trick a lone jumper does, for review;
// ?jump=0 draws the old, lower jump (look.jumpHeight).
jumpReview.trick = trickFromParam(params.get('trick'));
if (params.has('jump')) look.jumpHeight = Number(params.get('jump')) || 0;
if (params.get('bodies') === '0') look.riderBodies = false;
// ?wall=near stands a smash wall of 2s across the road 150 m ahead (?wall=near3 or near5 for 3s or 5s;
// ?wall=mixed a mixed one, round a gate; ?wall=row a mixed row, each lane its own small prime);
// ?wall=often brings one every 4 to 6 rows.
{
  const wall = params.get('wall') ?? '';
  if (wall.startsWith('near')) placeWall(state, state.dist + 150, Number(wall.slice(4)) || 2, tuning);
  // ?wall=mixed: a mixed wall of 2s 150 m ahead, big pieces round a gate two lanes wide in front of the bikes.
  if (wall === 'mixed') {
    const road = roadAt(state, state.dist + 150);
    const left = Math.max(road.left, Math.min(road.right - 1, state.lead));
    placeWall(state, state.dist + 150, 2, tuning, { left, right: left + 1, levels: [17, 37, 19, 41] });
  }
  // ?wall=row: a mixed smash row 150 m ahead, each lane its own 2, 3 or 5 (?wall=row3252 gives the lanes'
  // primes, left to right, one digit each, repeated across a wider road).
  if (wall.startsWith('row')) {
    const road = roadAt(state, state.dist + 150);
    const digits = wall.slice(3).split('').map(Number).filter((p) => p >= 2);
    const lanes = road.right - road.left + 1;
    placeMixedRow(state, state.dist + 150, digits.length ? digits : mixedRowPrimes(state.seed, 1, lanes, MIXED_ROW_PRIMES), tuning);
  }
  // ?giant=near: a giant mech 300 m ahead across the lead bike's lane and those beside it (&giantlanes=3|4|5, default 5;
  // &gait=0..8, 3 × the left foot's + the right's, 0 stays, 1 stomps, 2 lifts; default 7, the left lifting, the right stomping).
  if (params.get('giant') === 'near') {
    const road = roadAt(state, state.dist + 300);
    const n = Math.max(3, Math.min(5, road.right - road.left + 1, Number(params.get('giantlanes')) || 5)) as 3 | 4 | 5;
    const left = Math.max(road.left, Math.min(road.right - n + 1, Math.round(state.lead) - Math.floor(n / 2)));
    // (&giantlevel=167: a titan's, below 211, as from rules 24; tuning.mechGiantsLow)
    placeGiant(state, n, left, state.dist + 300, Math.max(0, Math.min(8, Number(params.get('gait') ?? 7))), Number(params.get('giantlevel')) || undefined);
  }
  // ?mecharch=near: a three-lane mech (tuning.mechArches) 300 m ahead, its open middle in the lead bike's lane.
  if (params.get('mecharch') === 'near') {
    const road = roadAt(state, state.dist + 300);
    placeMechArch(state, Math.max(road.left, Math.min(road.right - 2, Math.round(state.lead) - 1)), state.dist + 300);
  }
  for (const kind of ['stomp', 'lift'] as const) {
    if (params.get(kind) !== 'near') continue;
    const road = roadAt(state, state.dist + 300);
    const lane = Math.max(road.left, Math.min(road.right - 1, state.lead));
    // (only a walker has a moving foot since rules 19: toward you unless ?walk=away)
    placeFootMech(state, lane, lane + 1, state.dist + 300, kind, 151, walkNear ?? -1);
  }
  if (wall === 'often') {
    // (the first wall's row is read only by createState, so these two are for the runs after a restart or the tutorial's
    // hand-over; this run's first wall is brought forward by nextWallRow below, and the gaps are read at each wall:
    // checked 2026-12-19, issue #538 finding 10)
    tuning.wallFirstRow = 2;
    tuning.wallFirstSpread = 0;
    tuning.wallGapMin = 4;
    tuning.wallGapMax = 6;
    state.nextWallRow = Math.min(state.nextWallRow, state.rows + 2);
  }
}
// ?drop=near: the road ahead is up on level 1 and comes down at a fork 220 m on, the formation lined up
// for the branch that drops, with the road clear from here to past the landing so a broken deck fits.
// ?drops=0 (or any share) sets look.drops.
if (params.has('hzcalm')) look.hazardCalm = Number(params.get('hzcalm')) || 0;
// Seeing the obstacles (Ed, 2026-12-12; OBSTACLE_LIGHT): ?hzlight= the hazard highlight, ?wash= the headlight wash,
// ?rim= the neutral rim, ?fill= the fill, ?selflit= their own lights, each 0 to 2.
for (const [k, key] of [['hzlight', 'obstacleHighlight'], ['wash', 'obstacleWash'], ['rim', 'obstacleRim'], ['fill', 'obstacleFill'], ['selflit', 'obstacleSelfLit']] as const) {
  if (params.has(k)) look[key] = Math.max(0, Math.min(2, Number(params.get(k)) || 0));
}
// ?whitecap=1.2: how bright a white light on an obstacle may go before the bloom (look.obstacleWhiteCap; 0 holds nothing).
if (params.has('whitecap')) look.obstacleWhiteCap = Math.max(0, Number(params.get('whitecap')) || 0);
if (params.has('drops')) look.drops = Number(params.get('drops')) || 0;
// ?zeta=0 (or any strength) sets look.zetaRange, the mountain range in the sky.
// ?follow=0.5 sets how far the camera follows the bikes across the road; ?nearfade=0 turns the near fade off.
if (params.has('follow')) cinematic.follow = Number(params.get('follow')) || 0;
if (params.has('lanefit')) cinematic.laneFit = Number(params.get('lanefit')) || 0;
if (params.has('nearfade')) cinematic.nearFade = Number(params.get('nearfade')) || 0;
// ?sightfloor=0: no sight-line floor (the camera may sit low enough for your riders to hide the road ahead, as before
// 2026-12-15); ?sightfloor=80 sees over them to the road 80 m ahead (cinematic.sightFloor, 60; Ed, questions 654 and 656)
if (params.has('sightfloor')) cinematic.sightFloor = Math.max(0, Number(params.get('sightfloor')) || 0);
// ?cityfade=0 brings the far towers in the old way, growing up out of the ground; any other number of metres sets
// cityLook.fade, the band over which they come out of the mist.
if (params.has('cityfade')) cityLook.fade = Number(params.get('cityfade')) || 0;
// ?peel=0 rides the block peel from before the organic one (src/render/peel.ts), for comparison.
if (params.has('peel')) look.peel = Number(params.get('peel')) || 0;
if (params.has('calm')) look.laneCalm = Number(params.get('calm')) || 0;
if (params.has('dropback')) look.laneDropBack = Number(params.get('dropback')) || 0;
if (params.has('glide')) look.laneGlide = Number(params.get('glide')) || 0;
if (params.has('swing')) look.laneSwing = Number(params.get('swing')) || 0;
// ?individual=0 rides every rider the same swing, timing, reflex, lean and drop back (src/render/riderVariety.ts); a share between.
if (params.has('individual')) look.riderVariety = Number(params.get('individual')) || 0;
// ?loose=0 rides a pack on its exact grid (src/render/packLoose.ts); a share between.
if (params.has('loose')) look.packLoose = Number(params.get('loose')) || 0;
// ?flock=0 rides packs and lane changes as before the flock (src/render/flock.ts); a share between.
if (params.has('flock')) look.flock = Number(params.get('flock')) || 0;
// ?ripple=0 drops the ripple from front to back of a pack (src/render/flock.ts `RIPPLE`): the convoy's delay alone.
if (params.has('ripple')) look.ripple = Number(params.get('ripple')) || 0;
// ?shake=0 stops the camera's jolt on a mech's heavy footfall (look.footShake, 0 to 1; Ed, 2026-12-13).
// ?strain=0.5 (0 to 2, 1 as the game has it): the riders, the dial and the glass shake more and more towards the end (src/render/strain.ts; Ed, questions 763 and 764).
if (params.has('strain')) look.strain = params.get('strain') === '' ? 1 : Math.max(0, Math.min(2, Number(params.get('strain')) || 0));
if (params.has('shake')) look.footShake = Math.max(0, Math.min(1, Number(params.get('shake')) || 0));
// ?riversky=0 leaves the sky out of the river water (look.riverSky, 0 to 1; Ed, 2026-12-15).
if (params.has('riversky')) look.riverSky = Math.max(0, Math.min(1, Number(params.get('riversky')) || 0));
// ?mechfall=0 leaves every felled mech already down (look.mechFall, the share seen falling, 0 to 1); ?scenefall=0 no
// scenery mech is ever felled, 4 four times as often (look.sceneFall). Ed, 2026-12-15, question 659.
if (params.has('mechfall')) look.mechFall = Math.max(0, Math.min(1, Number(params.get('mechfall')) || 0));
if (params.has('scenefall')) look.sceneFall = Math.max(0, Math.min(4, Number(params.get('scenefall')) || 0));
// ?mechmotion=0 stands the heavy mechs still (src/render/motion.ts); a share between.
if (params.has('mechmotion')) look.mechMotion = Number(params.get('mechmotion')) || 0;
// ?roadside=0 draws no mechs beside the road (src/render/roadside.ts); ?roadside=often two and a half times as many scenes; a number scales them.
if (params.has('roadside')) look.roadside = params.get('roadside') === 'often' ? 2.5 : Number(params.get('roadside')) || 0;
// ?mechtrack=0 stops the mechs' torsos turning toward the riders, sweeping and spinning: the idle twist alone.
if (params.has('mechtrack')) look.mechTrack = Number(params.get('mechtrack')) || 0;
// ?duel=often makes every neighbouring pair of live mechs and tanks that can fight, fight (for review); ?duel=0 none;
// a number sets the share (look.duels, 0.35 by default).
if (params.has('duel')) look.duels = params.get('duel') === 'often' ? 1 : Math.max(0, Math.min(1, Number(params.get('duel')) || 0));
// ?fights= how pronounced the fights are (look.fights: flash, recoil, impact, shake; 1 by default, made big 2026-12-15;
// 0.5 the pronounced look of 2026-12-14; 0 the look before either; up to 2).
if (params.has('fights')) look.fights = Math.max(0, Math.min(2, Number(params.get('fights')) || 0));
// ?crossfire=often makes every neighbouring pair of armed machines that can trade shots do so (look.crossfire); ?crossfire=0 none.
if (params.has('crossfire')) look.crossfire = params.get('crossfire') === 'often' ? 1 : Math.max(0, Math.min(1, Number(params.get('crossfire')) || 0));
// ?fightvar=tell,scar,far,calm: the fights review's proposals (look.fightVar; docs/FIGHTS-REVIEW.md), each off by default.
if (params.has('fightvar')) look.fightVar = (params.get('fightvar') ?? '').toLowerCase();
// ?obstaclemotion=0 stands the obstacles' idle motion still (src/render/motion.ts); 0.3 to 0.4 is about the slow motions' rates before 2026-12-09.
if (params.has('obstaclemotion')) look.obstacleMotion = Number(params.get('obstaclemotion')) || 0;
if (params.has('leanmodel')) look.laneLeanModel = Number(params.get('leanmodel')) || 0;
if (params.has('zeta')) look.zetaRange = Number(params.get('zeta')) || 0;
// ?crystals: the crystal trees' panel, to place, scale and colour them in play (src/render/grove.ts; Ed, 2026-12-12); ?crystals=0
// no trees. With &autopilot&hyperspace=near&score=10000000019 it starts just short of hyperspace, nothing hitting the bikes.
const grovePanel = params.has('crystals') && params.get('crystals') !== '0';
// ?lights: the tuning page for seeing the obstacles (Ed, 2026-12-12): the five sliders, a palette and a city stage, Copy
// settings; nothing hits the bikes, and the lanes they do not ride in are lined with obstacles of every size (showcase).
const lightsPanel = params.has('lights');
// ?roadglass: the material of hyperspace's roads, with sliders (src/roadPanel.ts; Ed, 2026-12-29), on the road itself with nothing to harm you; ={...} opens with those settings.
const roadPanel = params.has('roadglass') && levels.on && !replay;
if (roadPanel) tuning.noHits = true;
if (lightsPanel) tuning.noHits = true;
if (params.get('crystals') === '0') look.crystals = false;
// ?autopilot: nothing harms the bikes, every obstacle smashed (tuning.noHits), for looking at the trees without steering.
if (params.has('autopilot')) tuning.noHits = params.get('autopilot') !== '0';
// ?cruise=1000000: the cruise bot plays the run to that number and holds it (src/cruise.ts; Ed, 2026-12-17, question 692;
// numbers, not speeds: question 694); ?cruise=40,1e6,max@60 holds each 60 s, then the last (max: one below the ceiling);
// &cruiseLoop goes round again. Real hits
// (Ed, 2026-12-17: the bot dodges, breaks walls, and loses bikes when it is hit); &autopilot as well for nothing to hit it.
// [ and ] divide and multiply the number by 10 in play ({ and } by 2), as does the debug panel's slider.
const cruisePlan = replay ? null : parseCruise(params.get('cruise'), params.has('cruiseLoop') && params.get('cruiseLoop') !== '0');
const cruise = cruisePlan ? new CruiseBot(cruisePlan, tuning) : null;
// A run with the cruise bot keeps no replay code (docs/DEVELOPING.md): it plays ahead before the first frame without
// recording it, so a code would replay a different run (the playtest bot, 2026-12-20: real hits left it a code).
if (cruise) recorder.spoil('cruise');
else if (tuning.noHits) recorder.spoil('autopilot');
// ?hyperlead=0 (or any strength) sets look.hyperLead, the lead-in to and out of hyperspace on the horizon.
if (params.has('hyperlead')) look.hyperLead = Number(params.get('hyperlead')) || 0;
// ?ribbonwidth=1 draws hyperspace's lanes at the city's width (look.ribbonWidth, src/render/ribbonWidth.ts); any other number, that many times it.
// ?hentry=90&hfinal=270&hshape=0 or 1&hease=3: hyperspace's own speed (tuning.hyperspaceSpeedEntry and the rest). They change
// the rules, so the run keeps no replay code. ?ribbon=flat: its floor with no shape and no bend.
for (const [k, key] of [['hentry', 'hyperspaceSpeedEntry'], ['hfinal', 'hyperspaceSpeedFinal'], ['hshape', 'hyperspaceSpeedShape'], ['hease', 'hyperspaceSpeedEase']] as const) {
  if (params.has(k) && Number.isFinite(Number(params.get(k)))) tuning[key] = Number(params.get(k));
}
if (params.get('ribbon') === 'flat') Object.assign(look.ribbonShape, { sweep: 0, bow: 0, twist: 0, roll: 0, dive: 0, bend: 0 });
// ?effects=1: the ribbon's effects menu, − and + for each of its shapes and the arches' clear stretches (ribbonSliders.ts; Ed, 2026-12-12)
if (params.has('effects')) attachRibbonSliders(look.ribbonShape, tuning);
if (params.has('ribbonwidth')) look.ribbonWidth = Number(params.get('ribbonwidth')) || 1;
// ?rivers=0 (or any share) sets look.rivers, the river crossings. ?river=near puts one just ahead (its near quay 250 m
// on), with the next fork moved beyond it.
if (params.has('rivers')) look.rivers = Number(params.get('rivers')) || 0;
// ?deck=0 (or any thickness in metres) sets look.deckThickness, the flyovers' decks.
if (params.has('deck')) look.deckThickness = Number(params.get('deck')) || 0;
// ?bridgeair=1.6,3.0: the air time over an open drawbridge placed at 30 m/s and at 145 m/s, seconds (tuning.bridgeAirSlow,
// bridgeAirFast; Ed, 2026-12-13); ?bridgeleap=0 the fixed 56 m bridge of before. Either keeps no replay code (the rules changed).
if (params.get('bridgeleap') === '0') tuning.bridgeLeap = false;
{
  const [a, b] = (params.get('bridgeair') ?? '').split(',').map(Number);
  if (a > 0) tuning.bridgeAirSlow = Math.min(6, a);
  if (b > 0) tuning.bridgeAirFast = Math.min(6, b);
}
const nearRiver = params.get('river') === 'near';
// ?bridge=suspension (or cableStayed, arch, causeway, truss, drawbridge) makes every crossing that kind of bridge.
// The rules are told too (tuning.bridgeKind): nothing is placed on an open drawbridge. (Crossings already planned
// keep their kind, so it is best given with ?river=near or from the start of a run.)
{
  const kind = params.get('bridge') as BridgeKind | null;
  if (kind && (BRIDGE_KINDS as readonly string[]).includes(kind)) {
    riverDebug.kind = kind;
    tuning.bridgeKind = kind;
    for (const c of state.crossings) c.kind = kind;
  }
}
// ?join=portal (or gap, crumbled) makes every joining road that can be come out of that (curveAway.ts: a raised road
// cannot hide behind a podium, so gap makes it a portal; a road on the ground cannot crumble), and brings the first fork
// to 400 m on, so its joining roads come in from the start.
{
  const kind = params.get('join') as JoinKind | null;
  if (kind && (JOIN_KINDS as readonly string[]).includes(kind)) {
    joinDebug.kind = kind;
    if (!state.fork) state.nextForkD = Math.min(state.nextForkD, state.dist + 400);
  }
}
if (nearRiver) {
  // (a drawbridge sized to the speed may be longer than RIVER.length: room for the longest, and the fork after it)
  if (state.fork) console.warn('?river=near: a fork is already coming; the crossing may run into it');
  else state.nextForkD = Math.max(state.nextForkD, state.dist + 250 + 800 + RIVER.bank + RIVER.exit + 200);
  const forced = forceCrossing(state, state.dist + 250, tuning);
  if (!state.fork) state.nextForkD = Math.max(state.nextForkD, forced.end + RIVER.bank + RIVER.exit + 200);
}
// ?sky=sunset (or night, storm, afterglow, aurora, lantern, crescent) shows that sky whatever the palette;
// ?sky=0 (or any strength) sets look.sky, how strongly the sky is drawn. &strike=2 strikes lightning 2 s in.
const skyParam = params.get('sky') ?? '';
if (skyParam && !(skyParam in SKIES)) look.sky = Number(skyParam) || 0;
const nearDrop = params.get('drop') === 'near' && setUpNearDrop(state);
function setUpNearDrop(s: SimState): boolean {
  const road = s.road[s.road.length - 1];
  const lanes = s.factors.map((_, i) => s.lead + s.facing * i);
  const lo = Math.min(...lanes);
  const hi = Math.max(...lanes);
  let ramp: 'left' | 'right' | null = null;
  let boundary = 0;
  for (let b = road.left + 1; b <= road.right - 2 && !ramp; b++) {
    if (hi <= b) [ramp, boundary] = ['left', b];
    else if (lo >= b + 1) [ramp, boundary] = ['right', b];
  }
  if (!ramp) {
    console.warn('?drop=near: the road is too narrow for a fork here');
    return false;
  }
  const d = s.dist + 220;
  s.road = [{ ...road, d: Math.min(road.d, s.dist - 50), level: 1 }];
  s.aux = [];
  const room = (left: number, right: number): Fork['joins']['left'] => {
    const l = left - s.corridorLeft;
    const r = s.corridorRight - right;
    return { side: l > r ? -1 : 1, lanes: Math.max(1, Math.min(2, Math.max(l, r))) };
  };
  s.fork = {
    d, joinD: d + 420, left: road.left, right: road.right, boundary, level: 1, ramp, rampTo: 0,
    joins: { left: room(road.left, boundary), right: room(boundary + 1, road.right) },
  };
  s.forkGap = 900;
  // Clear from here to beyond the landing, so the formation arrives whole and the drop fits.
  s.obstacles = s.obstacles.filter((o) => o.d > d + 330);
  s.ramps = s.ramps.filter((r) => r.d > d + 330);
  s.nextRowD = Math.max(s.nextRowD, d + 335);
  return true;
}
// ?fork=split: a fork 220 m ahead whose divide cuts through the formation, the lead bike alone on its side, so where the
// rest leave the larger number (at 30: 6 against 5) they take the other branch and the lead bike is lost there (Ed,
// question 604); for checking the split's drawing.
// (?fork=splitup: the same, the lead bike's branch climbing a level.)
if (params.get('fork') === 'split' || params.get('fork') === 'splitup') setUpSplitFork(state, params.get('fork') === 'splitup');
function setUpSplitFork(s: SimState, up: boolean): void {
  const road = s.road[s.road.length - 1];
  if (s.factors.length < 2) return console.warn('?fork=split: needs two bikes or more');
  // The divide just past the lead bike, on the side the formation runs.
  const boundary = s.facing > 0 ? s.lead : s.lead - 1;
  const d = s.dist + 220;
  const room = (left: number, right: number): Fork['joins']['left'] => {
    const l = left - s.corridorLeft;
    const r = s.corridorRight - right;
    return { side: l > r ? -1 : 1, lanes: Math.max(1, Math.min(2, Math.max(l, r))) };
  };
  s.fork = {
    d, joinD: d + 420, left: road.left, right: road.right, boundary, level: road.level, ramp: s.facing > 0 ? 'left' : 'right', rampTo: road.level + (up ? 1 : 0),
    joins: { left: room(road.left, boundary), right: room(boundary + 1, road.right) },
  };
  s.forkGap = 900;
  s.obstacles = s.obstacles.filter((o) => o.d > d + 200);
  s.ramps = s.ramps.filter((r) => r.d > d + 200);
  s.nextRowD = Math.max(s.nextRowD, d + 205);
}
// ?cruise: the bot plays ahead, not drawn, until it holds its first speed (at most cruiseAheadCap of riding), so a perf run
// starts at that speed; the same inputs a player would give, just faster than real time. &cruiseAhead=0 watches the climb.
// (The cycle, nightf.actor/cruise, is watched from 2: no playing ahead.)
const cruiseCycle = params.get('cruise') === 'cycle';
if (cruise && !cruiseCycle && params.get('cruiseAhead') !== '0') {
  const t0 = state.time;
  while (state.time - t0 < CRUISE_AHEAD_CAP && !(state.alive && cruise.near(state, tuning))) step(state, cruise.step(state, tuning), tuning);
  console.log(`cruise: played ${(state.time - t0).toFixed(0)} s ahead: ${cruise.status(state, tuning)}`);
}
// Unlit materials' switches that change nothing drawn are evened out before anything is drawn (src/render/programShare.ts).
installProgramShare();
const view = new View(canvas, tuning, state);
// (the veil's blur program, with ?veil=gl or once, compiled behind the loading screen: titleVeil.ts)
veil.warm(view.renderer);
if (look.crystals && grovePanel) void openGrovePanel(mainContext());
if (lightsPanel) void openLightsPanel(mainContext());
if (roadPanel) void import('./roadPanel').then((p) => p.openRoadPanel(mainContext()));
// Behind the loading screen, shader programs are compiled a few at a time (src/render/compileQueue.ts; ?compilebatch=N
// sets how many, 0 none held back). In front of the load profile's own watch, so that times what really happens.
// Where the browser cannot compile aside (Firefox), behind the loading screen the same holding back, each handful
// waited for in turn, so the page never stands still for the whole ten seconds of it. Not on iPhones, iPads and Safari,
// which are left as they were (untried there, and short of memory). There ?serialpace=full|learnt|now chooses when each
// is asked whether its link is done, and ?serialpeak=N how many are out at once (compileQueue.ts, SerialPace). `now` is
// the default (Ed, 2026-12-20, question 713: "after laptop confirms"; the laptop's REPORT 16, issue #494: 27.2 s against
// 28.2 s with `full`, winning all three pairs, its longest gaps in the curve the same); ?serialpace=full is the way before.
const serialPace = params.get('serialpace');
const compileQueue = throttleCompiles(
  view.renderer.getContext(), params.has('compilebatch') ? Number(params.get('compilebatch')) || 0 : undefined, undefined, undefined,
  loadingShowing() && !appleWebKit(navigator.userAgent, navigator.maxTouchPoints) && !params.has('noserial'), undefined,
  serialPace === 'learnt' || serialPace === 'full' ? serialPace : 'now',
  params.has('serialpeak') ? Math.max(1, Number(params.get('serialpeak')) || 1) : undefined,
);
view.compilesSettled = () => compileQueue.settled();
setSerialNote(() => `${compileQueue.pace}, peak ${compileQueue.peak} of ${compileQueue.max}`);
watchCompiles(view.renderer.getContext(), () => {
  const names = new Map<WebGLProgram, string>();
  for (const p of (view.renderer.info.programs ?? []) as unknown as { program: WebGLProgram; name: string; type: string }[]) names.set(p.program, `${p.type}${p.name ? ` ${p.name}` : ''}`);
  return names;
}, () => gpu());
// A replay's palette drift: as far on as the steps replayed quietly (a pinned palette stays put).
if (replaying) drift.advance(replaying.done * STEP, palettePinned ? 0 : look.paletteDrift, look.paletteStep);
// ?zetat=1000 starts the zeta range in the sky that far up the strip (t = 1,000, about three hours' riding at 40 m/s), drawing only.
// ?hyperspace=near: hyperspace starts 450 m down the road (with &score=10000000019 it stays; below 5e9 (tuning.hyperspaceLeave) its end is placed at once).
if (params.get('hyperspace') === 'near') state.hyperspace = [{ from: state.dist + 450, to: Infinity }];
// ?hyperspace=soon: as near, but with its own calm entry, three seconds of it, and the road widening over it.
const waitsForLoading = levels.on && ['soon', 'first'].includes(params.get('hyperspace') ?? '') && !replay;
// ?level=0, 1 or 2: the road starts on that level, the ground, the middle or the top (with hyperspace=near, to see that level's hyperspace).
if (levels.on && !replay && (waitsForLoading || params.has('level'))) {
  recorder.start = { ...(waitsForLoading ? { soon: true } : {}), ...(params.has('level') ? { level: Math.max(0, Math.min(2, Math.round(Number(params.get('level')) || 0))) } : {}) };
  startRide(state, tuning, recorder.start);
}
// ?night=storm: that night in hyperspace's sky, whatever the run's is (src/render/nights.ts), for looking.
if (params.has('night') && view.levelSky) view.levelSky.held = kit.now!.NIGHTS.find((n) => n.id === params.get('night'))?.id ?? null;
// ?jumps: the jump watcher (src/render/jumpWatch.ts): what jumps ahead in hyperspace, listed in the debug text.
if (params.has('jumps') && kit.now) view.jumps = new kit.now.JumpWatch();
// (for scripts/horizon.cjs: where the shaders carry a point on one of the levels' roads)
if (params.has('jumps')) (window as unknown as { nfTwist: typeof twistPoint }).nfTwist = twistPoint;
if (params.has('zetat')) view.zeta.startAt(Number(params.get('zetat')) || 0);
if (nearDrop) view.forceDrop();
if (skyParam in SKIES) view.sky.preset = skyParam;
if (params.has('strike')) setTimeout(() => view.sky.strike(), Number(params.get('strike')) * 1000 || 0);
// ?perf (or the debug panel's Look folder) shows the performance overlay and keeps the hitch log (src/perf.ts).
perfSetUp({
  renderer: view.renderer,
  scene: view.sceneForChecks,
  quality: () => look.quality,
  level: () => `${look.quality}${look.bloomLite ? ' light bloom' : ''}`,
  qualityReport: () => view.qualityReport(),
  where: () => `${Math.floor(state.dist)} m on ${state.score}${state.alive ? '' : ' (wipeout)'}${cruise ? ` · ${cruise.status(state, tuning)}` : ''}`,
  // (for the hitch log: its clock starts with the page, so a hitch behind the loading screen must say so; REPORT 14)
  stage: () => (loadingShowing() ? 'loading' : paused ? 'paused' : mode),
  // The pause screen's debug text: where, what was around, and a replay code for the spot.
  near: () => whereText(),
  build: BUILD,
}, params.has('perf'), () => {
  // (in play: the loading over, off the title card, not paused; asked while the page is still starting, not yet)
  try {
    return loadReadyCalled && mode !== 'title' && !paused;
  } catch {
    return false;
  }
});
const audio = new GameAudio();
// ?idea=hailstone (docs/IDEAS.md): a prototype encounter, loaded only when asked for, so the game without it is untouched.
let hailstone: { rules: import('./ideas/hailstone').Hailstone; view: import('./ideas/hailstone').HailstoneView | null } | null = null;
if (params.get('idea')?.toLowerCase() === 'hailstone') {
  void import('./ideas/hailstone').then((m) => (hailstone = { rules: new m.Hailstone(params.get('hail') === 'near'), view: new m.HailstoneView(view.scene) }));
}
// ?idea=wave (docs/IDEAS.md): another prototype encounter, the same way.
let wave: { rules: import('./ideas/wave').Wave; view: import('./ideas/wave').WaveView } | null = null;
if (params.get('idea')?.toLowerCase() === 'wave') {
  void import('./ideas/wave').then((m) => (wave = { rules: new m.Wave(params.get('wave') === 'near'), view: new m.WaveView(view.scene) }));
}
// ?idea=funnel (docs/IDEAS.md): another prototype encounter, the same way.
let funnel: { rules: import('./ideas/funnel').Funnel; view: import('./ideas/funnel').FunnelView } | null = null;
if (params.get('idea')?.toLowerCase() === 'funnel') {
  void import('./ideas/funnel').then((m) => (funnel = { rules: new m.Funnel(params.get('funnel') === 'near'), view: new m.FunnelView(view.scene) }));
}
// Each mech footfall in its walking gait (Ed, 2026-12-13; render/obstacles.ts `Footfall`): its sound, as big as the mech, as near as the foot.
// The view's event handlers, guarded: a throw in one is counted for the breadcrumb, not the end of the frame loop (#598,
// finding 5; src/faults.ts).
const handlerFaults: Faults = { count: 0, last: '' };
const guarded = <A extends unknown[]>(name: string, f: (...a: A) => void) => guardedBy(handlerFaults, name, f);
/** The faults for the breadcrumb, or undefined when there were none. */
function faultsText(): string | undefined {
  const parts: string[] = [];
  if (handlerFaults.count) parts.push(`handlers threw ${handlerFaults.count} (last ${handlerFaults.last})`);
  if (audio.unplayable.count) parts.push(`sounds given NaN ${audio.unplayable.count} (last ${audio.unplayable.last})`);
  return parts.length ? parts.join('; ') : undefined;
}
view.onFootfall = guarded('onFootfall', (f) => audio.footfall(mechSize(f.obstacle), f.distance));
// The soundtrack (Ed, 2026-12-06): the tempo follows the speed, and above the number 100 the Liquid drum &
// bass gear takes over at the same tempo (Ed: "include the liquid gear"). ?music=synth keeps to the
// synthwave alone; ?music=fixed is the old soundtrack (the synthwave at a fixed 108 beats a minute);
// &musicset= takes the music lab's copied settings (JSON). ?music=dnb, from before, is the default now.
// ?starlead=bright (or harsh, raw, off): the starfield lead's sound (src/audio/starLead.ts; Ed, 2026-12-12).
// ?musicvar=name (or a,b): the music improvement loop's proposals (src/audio/musicVar.ts, /music-lab.html; question 706).
{
  setMusicVars(params.get('musicvar'));
  const m = params.get('music');
  let settings = params.has('musicset') ? parseMusicSettings(params.get('musicset')) : undefined;
  const lead = params.get('starlead');
  if (lead && (STAR_LEADS as readonly string[]).includes(lead)) settings = { ...(settings ?? defaultMusicSettings()), starLead: lead as StarLeadSound };
  audio.musicOptions = {
    tempoFollowsSpeed: m !== 'fixed',
    dnb: m !== 'synth' && m !== 'fixed',
    settings,
    // each bar drawn ahead off the main thread and queued (src/audio/ahead.ts; question 532), but live on iPhones, iPads
    // and Safari (Ed, 2026-12-10); ?ahead=0 plays it live anywhere, ?ahead=1 draws it ahead anywhere
    ahead: musicDrawnAhead(params.get('ahead'), navigator.userAgent, navigator.maxTouchPoints),
  };
}
// The whisper (Ed, 2026-12-08): ?whisper=now reads the first line at once, then every few seconds, to hear it quickly.
if (params.get('whisper') === 'now') audio.whisperNow();
// ?audiocheck: the audio check's panel (src/audio/audioCheck.ts; Ed, 2026-12-08, question 520), with the mic test.
if (params.has('audiocheck')) void import('./audio/audioCheck').then((m) => m.startAudioCheck(audio));
// ?whisperphone=0.5 sets the phone line's strength (the debug panel's slider; 0 is the clean whisper).
if (params.has('whisperphone')) audio.setWhisperPhone(Math.max(0, Math.min(1, Number(params.get('whisperphone')) || 0)));
// ?whisperdistance=0.6 sets how far away the whisper sounds, 0 to 1 (the debug panel's slider).
if (params.has('whisperdistance')) audio.setWhisperDistance(Math.max(0, Math.min(1, Number(params.get('whisperdistance')) || 0)));
// ?whisperpitch=300 sets how much higher the whisper plays, in cents (the debug panel's slider).
if (params.has('whisperpitch')) audio.setWhisperPitch(Math.max(-1200, Math.min(1200, Number(params.get('whisperpitch')) || 0)));
view.sky.onThunder = guarded('onThunder', (level: number) => audio.thunder(level));
view.onBridgeLeap = guarded('onBridgeLeap', (phase: 'off' | 'land') => audio.bridgeLeap(phase));
// (the last few fight events, for automated checks: battlebike.fights)
const fightLog: FightEvent[] = [];
// ?fights= how strong the fights are (Ed, 2026-12-14, question 644; 0 their sound before, 1 as made, up to 1.5)
if (params.has('fights')) audio.fightStrength = Math.max(0, Math.min(1.5, Number(params.get('fights')) || 0));
view.onFight = guarded('onFight', (e: FightEvent) => {
  audio.fight(e);
  fightLog.push(e);
  if (fightLog.length > 40) fightLog.shift();
});
view.onEntry = guarded('onEntry', (phase: 'off' | 'land') => audio.entryLeap(phase));
const hud = new Hud(
  audio.muted,
  (muted) => {
    audio.unlock();
    audio.setMuted(muted);
  },
  () => togglePause(),
);
// (a ride begun past ten billion by its address sets no best score)
hud.keepsBest = params.get('hyperspace') !== 'first';
// The pause screen's whisper switch (saved).
hud.whisperSwitch(audio.whisperOn, (on) => audio.setWhisperOn(on));
// The score's flames at your peak are fed on the beat of the music heard (src/hud.ts, peakEffect).
hud.beat = audio;
// Sound can only begin from a finished tap, a click or a key press (a finger
// merely touching down does not count on iPhones), so listen for all of them.
for (const type of ['pointerup', 'touchend', 'click', 'keydown'] as const) {
  window.addEventListener(type, () => audio.unlock(), { passive: true, capture: true });
}
// (a mouse press already counts in Chrome and Firefox: the context's resume asked then, a click's length sooner)
window.addEventListener('pointerdown', (e) => audio.wake(e.pointerType), { passive: true, capture: true });

const input = new IntentQueue();
attachKeyboard(input);
// ?lockstep=lead|follow: one of the compare page's two copies, kept on the same run as the other (src/lockstep.ts,
// compare.html): the lead waits for the page's go, the follow copy takes the lead's inputs at their steps.
const lockstepRole = params.get('lockstep');
const lockstep = lockstepRole === 'lead' || lockstepRole === 'follow' ? new Lockstep(lockstepRole) : null;
if (lockstep) {
  lockstep.sound = (on) => audio.setMuted(!on, false);
  lockstep.unlock = () => audio.unlock();
}
// ?swipeside=40&swipeup=20: the swipe's bands in degrees (lane changes within `side` of flat, straight up/down within `up`
// of upright, diagonals between; input/input.ts swipeAngles), to try others.
for (const [k, key] of [['swipeside', 'side'], ['swipeup', 'up']] as const) {
  const v = Number(params.get(k));
  if (params.has(k) && Number.isFinite(v)) swipeAngles[key] = Math.max(0, Math.min(90, v));
}
if (swipeAngles.side + swipeAngles.up > 90) swipeAngles.up = 90 - swipeAngles.side;
attachSwipe(input, canvas);

// The title screen: the bikes ride an empty road under the title card until
// Play or Tutorial is chosen, then the same ride simply carries on.
// (The development switches in the address skip it.)
let mode: 'title' | 'tutorial' | 'play' =
  ['seed', 'score', 'skip', 'lanes', 'quality', 'notitle', 'slow', 'replay', 'hyperspace', 'harness', 'ending'].some((k) => params.has(k)) || cruiseCycle ? 'play' : 'title';
if (params.has('tutorial')) mode = 'title';
// No bikes on the street under the title card (Ed, 2026-12-08): the first leaps in when Play or Tutorial is chosen.
view.bikesHidden = mode === 'title';
let tutorial: Tutorial | null = null;
// Swipes on the tutorial's card, and taps on its < and >, move between its cards (src/hud.ts).
hud.onCardNav = (dir) => tutorial?.nav(dir);
/** The game proper begins here, wherever along the road the bikes have got to. */
function beginRun(): void {
  mode = 'play';
  tutorial = null;
  // The first obstacles appear out of the haze, well ahead.
  startPlay(state, tuning);
  recorder.beginPlay();
}
/**
 * The tutorial's last card has reset the run (Ed, 2026-12-08, question 536): from here it is a run like any other, and is
 * recorded, so its debug text has a replay code. The rules' state becomes a fresh run of the same seed where the rider
 * is (handOverState: what the tutorial placed goes, the random numbers start afresh), which a replay rebuilds exactly.
 */
function handOver(): void {
  const from = handOverOf(state);
  const fresh = handOverState(state.seed, tuning, from);
  // (the optional fields the tutorial set and a fresh run lacks go too, as the replay starts without them: the hyperspace
  // poles' wave, `snake` and `plantings`, from a tutorial ridden in hyperspace; #558, 'leftovers')
  for (const k of Object.keys(state)) if (!(k in fresh)) delete (state as unknown as Record<string, unknown>)[k];
  Object.assign(state, fresh);
  const spoilt = recorder.spoilt;
  recorder = new Recorder(state.seed, tuning.startScore, tuning.laneCount, mixNow);
  recorder.from = from;
  // A switch in the address that changed the road still spoils it.
  if (spoilt && spoilt !== 'tutorial') recorder.spoil(spoilt);
}
function leaveTitle(withTutorial: boolean): void {
  if (mode !== 'title') return;
  // No shader compiled in play: the title warm finished first, the button pulsing meanwhile (normally a moment).
  if (warmLater && !titleWarmed) {
    if (leavingFor !== null) return;
    leavingFor = withTutorial;
    const button = document.getElementById(withTutorial ? 'learn' : 'play');
    button?.classList.add('readying');
    view.hurryWarmUp();
    // (then two frames more: the graphics card works through the hurried draw at the next frame, which should be the
    // title card's, not the ride's first)
    const frameDone = () => new Promise((resolve) => requestAnimationFrame(resolve));
    void (warmDone ?? Promise.resolve()).then(frameDone).then(frameDone).then(() => {
      button?.classList.remove('readying');
      const t = leavingFor ?? withTutorial;
      leavingFor = null;
      titleWarmed = true;
      leaveTitle(t);
    });
    return;
  }
  // (no program is first used in play: any still unused, were Play pressed in the frame the title warm ended, is used here)
  if (!params.has('nouseprograms')) perfUsePrograms();
  input.drain();
  hud.hideTitle();
  // After the ending the high score read QED until now: from here it counts this run's peak.
  hud.setQed(false);
  view.bikesHidden = false;
  if (withTutorial) {
    recorder.spoil('tutorial');
    mode = 'tutorial';
    tutorial = new Tutorial(hud, state, tuning);
  } else beginRun();
}
/** Play or Tutorial pressed while the title warm was still going: which, until it is done. */
let leavingFor: boolean | null = null;
const stillWhileReadying = params.get('warmStill') !== '0';
for (const [id, withTutorial] of [['play', false], ['learn', true]] as const) {
  const button = document.getElementById(id)!;
  button.addEventListener('pointerdown', (e) => e.stopPropagation());
  button.addEventListener('click', () => leaveTitle(withTutorial));
}
window.addEventListener('keydown', (e) => {
  // Not while the loading screen still covers the title card.
  if (loadingShowing()) return;
  if ((e.key === 'Enter' || e.key === ' ') && mode === 'title') {
    leaveTitle(false);
    // Taken: the same Space must not also pause the ride it has just started.
    e.preventDefault();
  } else if (e.key === 't' || e.key === 'T') {
    // On the pause screen T is its tutorial button (Ed, 2026-12-08, question 526; 2026-12-09): it asks first from a score
    // of 12, and in the tutorial it ends it.
    if (paused && !hud.sharing && !hud.crediting) hud.pressTutorial();
    else leaveTitle(true);
  }
});
if (params.has('tutorial')) leaveTitle(true);

// Pause: Esc, or the pause button. While paused the simulation does not step
// at all, input is thrown away, the frame stops and the sound is suspended.
/** The game in a headset (src/vr/vr.ts): fetched where the browser has one to show it in, and its button on the pause screen shown there alone. */
let vr: Vr | null = null;
let waiting = 0;
/** The next frame: the window's, or the headset's own while the game is in one. */
function nextFrame(): void {
  if (vr?.on) vr.next(frame);
  else waiting = requestAnimationFrame(frame);
}
if (headset) void import('./vr/vr').then((m) => {
  const num = (k: string) => (params.has(k) && Number.isFinite(Number(params.get(k))) ? Number(params.get(k)) : undefined);
  const scale = num('vrscale'), quality = num('vrquality');
  vr = new m.Vr(view, {
    press: (way) => { if (mode === 'play') input.push(WAY_INTENTS[way]); },
    pause, resume,
    get paused() { return paused; },
    get dist() { return state.dist; },
    get peak() { return hud.shownPeak(state); },
    left: () => {
      nextFrame();
      // (back on the page, the pause screen as it is there)
      if (paused) resume();
      pause();
    },
  }, () => document.querySelector<HTMLCanvasElement>('#dial canvas'), {
    ...(scale ? { scale: Math.max(0.3, Math.min(1.5, scale)) } : {}), ...(quality !== undefined ? { quality: Math.max(0, Math.min(2, Math.round(quality))) } : {}),
  });
  // (the first look at the headset is of the ride standing still: ride on from there)
  hud.vrButton(() => vr!.enter().then(() => {
    pauseScene?.close();
    posedPause = false;
    cancelAnimationFrame(waiting);
    nextFrame();
  }));
});
let paused = false;
/**
 * Only a ride can be paused, not the title card. The wipeout shot can be paused too, until the new 2 lands
 * (it is one long run now: the moments after a crash are part of the ride).
 */
const canPause = () => mode !== 'title' && !ending.running;
/** The pause screen's picture: your high score's riders posed in front of the frozen, blurred game. Made at the first pause. */
let pauseScene: PauseScene | null = null;
const makePauseScene = () => quietly(() => new PauseScene(document.getElementById('posed') as HTMLCanvasElement));
function pause(): void {
  if (paused || !canPause()) return;
  paused = true;
  input.drain();
  // Draw the frame once more (no time passes) and hand it straight over, so the pause screen can copy it
  // off the screen before the browser clears it. Should that fail, the card blurs the frame itself.
  let posed = false;
  if (!params.has('plainpause') && !vr?.on) {
    try {
      view.render(state, acc / STEP, 0);
      pauseScene ??= makePauseScene();
      pauseScene.open(view.renderer, hud.shownPeak(state));
      posed = true;
    } catch (err) {
      console.warn('The pause screen could not be drawn:', err);
    }
  }
  hud.showPaused(true, hud.shownPeak(state), posed);
  hud.setWhere(whereText());
  audio.setPaused(true);
  posedPause = posed;
}
let posedPause = false;
function resume(): void {
  if (!paused) return;
  paused = false;
  // Anything pressed while paused is forgotten, and the time spent paused
  // is thrown away rather than caught up on.
  input.drain();
  last = performance.now();
  acc = 0;
  view.markFrameGap();
  hud.showPaused(false);
  audio.setPaused(false);
  pauseScene?.close();
  posedPause = false;
}
/** the choices' sheet is open (src/choicePanel.ts): no time passes, but the frame is drawn on, so a look is seen as it is chosen */
let held = false;
/** frames drawn with a little time still passing in the drawing alone, for what eases to settle after a choice */
let settling = 0;
if (choices) void import('./choicePanel').then((m) => m.choicePanel({
  hold: (on) => {
    held = on;
    input.drain();
    last = performance.now();
    view.markFrameGap();
    if (!paused) audio.setPaused(on);
  },
  choose: (id, n) => {
    choices.choose(id, n, tuning);
    settling = 30;
  },
  again: (place) => {
    if (paused) resume();
    const seed = place ? place.seed ?? newSeed() : state.seed, start = place ? { soon: true, level: place.level } : recorder.start;
    if (place) tuning.startScore = place.score;
    restart(seed, start);
    // (a place holds its palette and its night until another is gone to)
    if (place) {
      forceBlend(place.palette ?? null);
      if (view.levelSky) view.levelSky.held = place.night ?? null;
    }
    crossing = -1;
  },
  cross: () => {
    if (mode !== 'play' || !state.alive || state.proved) return;
    recorder.spoil('a fall and a crossing made by the choices panel');
    view.levelSky?.longAfter({ seconds: drift.seconds, step: look.paletteStep });
    putNumber(choices.FALL.below);
    crossing = choices.FALL.seconds;
  },
}));
/** seconds of play until the number crosses into the starfield again (the choices panel's `cross`); below 0 none */
let crossing = -1;
/** The number, and the bikes with it, put to n (the choices panel only). */
function putNumber(n: number): void {
  state.score = n;
  state.peak = Math.max(state.peak, n);
  state.factors = factorise(n);
  state.facing = 1;
  state.lead = Math.max(state.roadLeft, Math.min(state.roadRight - state.factors.length + 1, state.lead));
}
function togglePause(): void {
  if (paused) resume();
  else pause();
}
// Esc and Space (Ed, 2026-12-06) pause and resume; holding the key does not flick it on and off. Enter also resumes.
window.addEventListener('keydown', (e) => {
  // A Space the title card took to start the ride; and nothing while the loading screen covers the game.
  if (e.defaultPrevented || loadingShowing()) return;
  if (hud.sharing || hud.crediting) {
    // The QR card or the credits: Esc closes it (back to the pause screen); nothing else is taken while it is up.
    if (e.key === 'Escape') {
      hud.closeQr();
      hud.closeCredits();
      e.preventDefault();
    }
    return;
  }
  if (hud.confirming) {
    // The tutorial's confirm: Esc or N is No, Y is Yes; Enter and Space press the button with the focus (No at first).
    if (e.key === 'Escape' || e.key === 'n' || e.key === 'N') {
      hud.closeConfirm();
      e.preventDefault();
    } else if (e.key === 'y' || e.key === 'Y') {
      hud.closeConfirm();
      tutorialAgain();
      e.preventDefault();
    }
    return;
  }
  if (e.key === 'Escape' || e.key === ' ') {
    if (!e.repeat) togglePause();
    e.preventDefault();
  } else if (paused && e.key === 'Enter') {
    resume();
    e.preventDefault();
  }
});
// Leaving the tab or the window pauses, and coming back waits for the player.
// (not in a headset, whose own session says when it is looked away from)
window.addEventListener('blur', () => { if (!vr?.on) pause(); });

/**
 * The pause screen's tutorial button, after its confirm (Ed, 2026-12-08, question 526): this run ends and the tutorial
 * starts exactly as from the title card's Tutorial button (a fresh road, the first bike leaping in), and a fresh run
 * follows it as usual. The best kept in the browser's storage is untouched.
 */
function tutorialAgain(): void {
  if (!paused || ending.running) return;
  resume();
  // The run's high score is kept over the tutorial (Ed, 2026-12-09, question 548), for the display only.
  hud.keptPeak = hud.shownPeak(state);
  state = createState(newSeed(), tuning);
  recorder = new Recorder(state.seed, tuning.startScore, tuning.laneCount, mixNow);
  replaying = null;
  view.reset(state);
  slowMo = 0;
  freeze = 0;
  input.drain();
  hud.clear();
  // Hidden for a frame, so the first bike leaps in from out of sight as it does from the title card.
  view.bikesHidden = true;
  revealBikes = true;
  recorder.spoil('tutorial');
  mode = 'tutorial';
  tutorial = new Tutorial(hud, state, tuning);
}
/** the bikes come back on the next frame drawn (tutorialAgain) */
let revealBikes = false;
/**
 * The pause screen's lit Tutorial button, in the tutorial (Ed, 2026-12-09: "toggling it ends the tutorial"): the game
 * resumes and the tutorial closes as its last card does (src/tutorial.ts, quit), play going on from where the rider is.
 */
function endTutorial(): void {
  if (!paused || !tutorial) return;
  tutorial.quit();
  resume();
}
hud.tutorialButton({
  running: () => tutorial !== null && tutorial.stage !== 'done',
  // The number you are on, not the peak (Ed, 2026-12-09: "it should go from number not top score").
  score: () => state.score,
  start: () => tutorialAgain(),
  end: () => endTutorial(),
});

/**
 * A fresh run, for the debug panel only (a changed lane count or starting score, a pinned palette).
 * Players ride one long run: a wipeout sends a new 2, and reloading the page is the only reset.
 */
function restart(seed = newSeed(), start?: RideStart): void {
  // No palette jump (Ed, 2026-12-06): a pinned palette is applied, otherwise the drift carries on where it is.
  if (palettePinned) setPalette(look.palette);
  hud.keptPeak = 0;
  state = createState(seed, tuning);
  recorder = new Recorder(state.seed, tuning.startScore, tuning.laneCount, mixNow);
  if (start) startRide(state, tuning, (recorder.start = start));
  replaying = null;
  view.reset(state);
  audio.restart();
  slowMo = 0;
  freeze = 0;
  input.drain();
  mode = 'play';
  view.bikesHidden = false;
  tutorial = null;
}

/**
 * The ending (src/ending.ts): from the rules' 'proved' the run is over; the ribbon, poles, rings, riders and HUD fade,
 * the vortex brightens until the screen is white, then the loading screen takes over from the white (shrinking to the
 * dot that traces ζ(½ + it)), saying RIEMANN HYPOTHESIS: PROVED!, and behind it the game starts again as at a first load.
 */
const ending = new Ending();
const whiteout = document.getElementById('whiteout') as HTMLElement;
/** ?ending=now: when the game swipes up by itself (performance.now(), once in the void), or -1 */
let endingSwipeAt = -1;
let endingArmed = endingNow;
/** after the ending: the HUD is kept faded, the high score too, while the PROVED loading screen shows */
let endingHud = false;
/** the voice over the PROVED curve (Ed, 2026-12-09): when it speaks, and the hold on the city until its last word */
const voiceCue = new VoiceCue();
/** the real time (s) the cue last stepped, or -1 */
let voiceLast = -1;
function beginEnding(): void {
  ending.begin();
  // (the whisper stops; the voice's file is fetched and decoded now, quietly, some 10 s before it is due)
  audio.endingVoiceLoad();
  hud.setQed(true);
  hud.setEnding(true);
  input.drain();
  // This browser has proved it (kept for future use: nothing reads it yet).
  rememberProved();
}
/** The ending's frame, in screen time (a hit-stop or slow motion never holds it). */
function runEnding(dt: number): void {
  if (endingHud && !loadingShowing()) {
    endingHud = false;
    hud.setEnding(false);
  }
  if (voiceCue.running) {
    // (on real time, unclamped, as the loading screen's own clock: a slow device's long frames do not stretch it)
    const nowS = performance.now() / 1000;
    const c = voiceCue.step(voiceLast < 0 ? dt : nowS - voiceLast, audio.endingVoiceReadiness);
    voiceLast = nowS;
    if (c.speak) audio.endingVoiceSpeak();
    // (the last word and a beat of silence, or no voice to wait for: the city may fade in, the music comes back up)
    if (c.release) {
      loadHold(false);
      audio.setEnding(1, 0);
    }
  }
  if (!ending.running) return;
  // (the dots make the white in the void; in the city, where there are none, a wash does)
  const f = ending.advance(dt, view.hyperspace.here > 0.5);
  if (f.handover) startAgain();
  // (after the hand-over the game behind is the new run's: drawn and heard as usual, the white wash kept a moment)
  if (f.phase === 'handover') return finishEnding();
  view.setEnding(f.fade, f.glow, f.widen);
  audio.setEnding(f.music, f.riser);
  whiteout.style.display = f.white > 0 ? 'block' : 'none';
  whiteout.style.opacity = String(f.white);
}
function finishEnding(): void {
  // The loading screen covers it all by now (its first frames drawn): the white wash goes, the ending's clock stops.
  if (ending.t >= HANDOVER_AT + 0.4) {
    whiteout.style.display = 'none';
    ending.finish();
  }
}
/**
 * After the ending: a fresh run from 2, as at a first load (no page reload): the run, the peak, the palette from its
 * start, the title card; the whisper carries on where it was. The high score reads QED until Play or Tutorial.
 */
function startAgain(): void {
  // The voice over the curve holds the city out until its last word, unless it cannot be heard (old timing).
  const voiced = audio.endingVoiceReadiness !== 'off' && audio.endingVoiceReadiness !== 'failed';
  const shown = loadAgain(PROVED_WORD, SHRINK_S, PROVED_SHOW_S, voiced);
  tuning.startScore = firstStart;
  if (!palettePinned) {
    chooser = new PaletteChooser();
    look.palette = chooser.next();
    setPalette(look.palette);
  }
  hud.keptPeak = 0;
  state = createState(newSeed(), tuning);
  drift.deal(state.seed);
  recorder = new Recorder(state.seed, tuning.startScore, tuning.laneCount, mixNow);
  replaying = null;
  view.reset(state);
  view.setEnding(0, 1);
  audio.restart();
  // (with no voice to hear, the cue lets the hold go on its first frame: the old timing)
  if (shown) {
    voiceCue.start();
    // (from the moment the loading screen was asked back: its own clock starts here too)
    voiceLast = performance.now() / 1000;
  }
  // (the music low under the voice until the hold goes)
  if (shown && voiced) audio.setEnding(VOICE_MUSIC, 0);
  slowMo = 0;
  freeze = 0;
  input.drain();
  mode = 'title';
  view.bikesHidden = true;
  tutorial = null;
  // (the HUD stays faded, the high score too, until the loading screen has gone: endingHud)
  endingHud = shown;
  if (!shown) hud.setEnding(false);
  hud.showTitle();
  endingSwipeAt = -1;
  // The loading screen hands over to the title card as at the first load, once the city draws smoothly behind it.
  if (shown) loadReady(false);
}

// ?slow=0.1 runs everything at a tenth of the speed, for looking closely at animations.
const timeScale = Number(params.get('slow')) || 1;
let last = performance.now();
/**
 * The graphics context lost in play (src/render/view.ts): the game holds still and says so calmly, instead of riding on
 * unseen behind a frozen picture; when the browser gives the context back, three.js builds its side again and the ride
 * carries on. Textures whose canvases were let go once uploaded (src/render/freeCanvas.ts) cannot be made again, so the
 * note says a reload puts them right.
 */
let graphicsLost = false;
const notice = document.getElementById('notice');
let noticeTimer = 0;
window.addEventListener('battlebike-graphics', (e) => {
  const lost = (e as CustomEvent).detail === 'lost';
  graphicsLost = lost;
  // (the programs held back or at work belong to the context lost: forgotten, so those made when it comes back are
  // compiled aside as before, not each at its first draw; compileQueue.ts)
  if (lost) compileQueue.lost();
  clearTimeout(noticeTimer);
  if (!paused) audio.setPaused(lost);
  input.drain();
  last = performance.now();
  acc = 0;
  view.markFrameGap();
  if (!notice) return;
  notice.textContent = lost
    ? 'The graphics were interrupted. Holding your ride until they come back…'
    : 'The graphics are back. If any signs or paint look blank, reload the page.';
  notice.style.display = 'block';
  if (!lost) noticeTimer = window.setTimeout(() => (notice.style.display = 'none'), 8000);
});
// ?loseat=S: the graphics context lost S seconds after the page began, and given back 1.5 s later, to check on a phone
// what a loss in the load does (Ed's iPhone, 2026-12-21; PERFORMANCE, when the graphics are not healthy)
if (params.has('loseat')) {
  const lose = view.renderer.getContext().getExtension('WEBGL_lose_context');
  const at = Math.max(0, Number(params.get('loseat')) || 0) * 1000;
  if (lose) setTimeout(() => {
    lose.loseContext();
    setTimeout(() => lose.restoreContext(), 1500);
  }, Math.max(0, at - performance.now()));
}
let acc = 0;
/** seconds of hit-stop left: the game holds still for an instant on impact */
let freeze = 0;
/** seconds of slow motion left after a wipeout */
let slowMo = 0;
/** the slowest it gets (fraction of full speed), and how long the return to full speed takes */
let slowFloor = 0.25;
let slowRamp = 0.5;
/** when the last big-smash hit-stop began (ms): never two within half a second */
let lastBigStop = -Infinity;
/** How big a smashed obstacle is for the hit-stop: 0 for a 2, rising with its prime's place, 1 from 37 (the 12th prime). */
function smashScale(level: number): number {
  return Math.min(1, Math.max(0, primeIndex(level) / 11));
}
function slow(seconds: number, floor: number): void {
  if (seconds < slowMo) return;
  slowMo = seconds;
  slowFloor = floor;
  slowRamp = seconds * 0.7;
}
function frame(now: number): void {
  perfFrameStart();
  frameBegan = performance.now();
  hud.setPausable(canPause());
  if (graphicsLost) {
    // Nothing can be drawn: the game holds still (no time passes, as when paused) until the graphics come back.
    last = now;
    input.drain();
    perfFrameEnd();
    nextFrame();
    return;
  }
  if (paused) {
    // The pause screen: the posed riders over the frozen game (or the last picture, dimmed by the card).
    hailstone?.view?.hide();
    wave?.view.hide();
    funnel?.view.hide();
    // (Its riders have their own lighting: the game's headlights are left off them.)
    if (posedPause && pauseScene) {
      const posed = pauseScene;
      withoutHeadlights(() => posed.render(Math.min(0.1, (now - last) / 1000), hud.pausedStage()));
    }
    // (in a headset the ride stands still all round, with the panel in it)
    if (vr?.on) view.render(state, acc / STEP, 0);
    last = now;
    input.drain();
    perfFrameEnd();
    nextFrame();
    return;
  }
  if (held) {
    last = now;
    input.drain();
    view.render(state, acc / STEP, settling > 0 ? (settling--, STEP) : 0);
    perfFrameEnd();
    nextFrame();
    return;
  }
  // Never backwards: a frame's timestamp can be older than `last` (performance.now() at a resume, or before a long
  // block of work at the load: the cruise bot playing ahead, a long replay's catch-up), and a negative time flung the
  // bikes' drawn places to NaN, the view grey and, in hyperspace, the frame loop into an exception (the playtest bot,
  // 2026-12-20: -47 s at the first frame after `?cruise=max` played ahead on a slow load).
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  // (the quality ladder judges frames by this, the display's refresh, not by when the frame's work ends: question 686)
  view.frameStamp = now;
  // (a hit-stop and slow motion last their real length, however slow the frames: qualityHold.ts, question 657)
  const beat = beatElapsed(now - last);
  last = now;
  let gameDt = dt;
  if (freeze > 0) {
    freeze -= beat;
    gameDt = 0;
  } else if (slowMo > 0) {
    slowMo -= beat;
    // Deepest at the moment of impact, easing back to full speed over the last part.
    gameDt = dt * (slowFloor + (1 - slowFloor) * (1 - Math.min(1, Math.max(0, slowMo) / slowRamp)));
  }
  gameDt *= timeScale;
  // (?hyperspace=soon waits for the loading screen to go: an address that skips the title rides on behind it, and here that
  // would be most of the way into the first level)
  if (!(waitsForLoading && loadingShowing())) acc += gameDt;
  // A replay that has arrived holds still behind the loading screen until it has gone, and pauses then (below): paused,
  // no frame is drawn, and the loading screen, which lifts once frames come smoothly, would stay up for ever (the
  // playtest bot, 2026-12-20: on a slow load the last 2 s of a replay are played before the loading screen has gone).
  if (replayArrived) acc = 0;
  if (lockstep) acc = lockstep.catchUp(acc, STEP);
  let pt = perfStart();
  while (acc >= STEP && (!lockstep || lockstep.may())) {
    if (mode !== 'play') holdRoad(state, tuning);
    if (mode === 'title') input.drain();
    // A replay feeds its own inputs (the player's wait until it pauses); either way the run is recorded.
    let intents = replaying ? replaying.take() : input.drain();
    // (the compare page's copies: the lead's own, logged; the follow copy's, the lead's at this step)
    if (lockstep) intents = lockstep.intents(intents);
    // The ending: input has stopped.
    if (ending.running) intents = [];
    else if (endingArmed && endingSwipeAt >= 0 && now >= endingSwipeAt && !state.proved) {
      endingSwipeAt = -1;
      endingArmed = false;
      intents = [{ type: 'shift', delta: 1, side: 0 }];
    }
    if (replaying) input.drain();
    // The cruise bot plays through the same inputs as the keys (alongside them: a key still steers).
    if (cruise && !replaying && mode === 'play' && !ending.running && !paused) intents = [...intents, ...cruise.step(state, tuning)];
    const tuned = replaying?.takeTune();
    if (tuned) {
      recorder.tune((mixNow = tuned));
      tunePanel.refresh();
    }
    recorder.step(intents);
    // ?ending=now rides in untouched: nothing stays on the road within 40 m of the bikes until the ending is set off.
    if (endingArmed) state.obstacles = state.obstacles.filter((o) => o.d - state.dist > 40);
    const events = step(state, intents, tuning);
    replaying?.lookAhead();
    // (an older code's run ridden on from its pause: past where its own hyperspace began, today's)
    if (oldHyperspace !== null && !replaying && state.score >= oldHyperspace) toTodaysHyperspace();
    lockstep?.stepped(state);
    if (hailstone && mode === 'play') hailstone.rules.step(state, tuning, events);
    if (wave && mode === 'play') wave.rules.step(state, tuning, events, STEP);
    if (funnel && mode === 'play') funnel.rules.step(state, tuning, events);
    if (lightsPanel) showcase();
    // The tutorial's last card has already put the number back to the start, nothing banked (src/tutorial.ts).
    const over = tutorial ? tutorial.update(state, events) : false;
    if (tutorial?.takeHandOver()) handOver();
    if (over && state.alive) beginRun();
    if (events.some((e) => e.type === 'proved')) beginEnding();
    view.handle(events, state);
    hud.handle(events, state);
    audio.handle(events, state);
    for (const e of events) {
      // A market stall (Ed, 2026-12-10, question 597: "no freeze on hit as markets aren't solid and so you can plough
      // through them"): no stillness, no slow motion, no hit-stop at all.
      if (e.type === 'smash' && e.obstacle.cone?.of === 'market') continue;
      // Burnt through on a phase bike or later (Ed, 2026-12-12, question 612: "with no motion stop"; burnHoles.ts): no
      // stillness, no slow motion, no hit-stop; nor for a smash wall brought down by burning through it.
      if (e.type === 'smash' && burnsThrough(e.obstacle, state.score)) continue;
      if (e.type === 'wallCleared' && state.score >= BURN_FROM) continue;
      if (e.type === 'smash') {
        // A beat of stillness, then the wreckage flies in slow motion, scaled by the size of what was
        // smashed (Ed, 2026-12-06): almost nothing for a cone (a 2), the full beat from about 37 up.
        // A piece of a smash wall scales by its own prime like anything else, so smashing parts of a wall
        // pauses according to the largest part smashed (Ed, 2026-12-07, question 465).
        const inWall = e.obstacle.wall !== undefined;
        // (a column's pieces past the first of each lane barely pause: a jam or platoon ploughed through comes four or
        // five a second, and a full beat each would stutter)
        const k = e.obstacle.cone && e.obstacle.cone.i > 0 ? Math.min(0.1, smashScale(e.obstacle.level)) : smashScale(e.obstacle.level);
        freeze = Math.max(freeze, 0.006 + 0.124 * k ** 1.5);
        slow(0.04 + 0.6 * k, 0.3 + 0.6 * (1 - k));
        // A big smash holds still a moment longer (the camera director's hit-stop), never twice in half a second.
        // Not for a wall piece: a wall brought down whole has its own longer beat (wallCleared, below).
        const big = inWall ? 0 : smashWeight(e, state) * k;
        const amount = Math.min(1, Math.max(0, cinematic.amount));
        if (big > 0 && amount > 0 && now - lastBigStop > 500) {
          lastBigStop = now;
          freeze += amount * (cinematic.hitStopMin + (cinematic.hitStopMax - cinematic.hitStopMin) * big);
        }
      } else if (e.type === 'wallCleared') {
        // A whole smash wall down: hold still longer than any single smash, then a long slow-motion beat.
        // It comes in the same step as the bikes' own smashes, so the stillness is one beat, not two.
        // Scaled by the largest part smashed in bringing it down (Ed, 2026-12-07, question 465): a wall of 2s
        // barely pauses; a mixed wall's big pieces give the full beat.
        let kw = smashScale(e.prime);
        for (const o of events) if (o.type === 'smash' && o.obstacle.wall === e.wall.id) kw = Math.max(kw, smashScale(o.obstacle.level));
        const amount = Math.min(1, Math.max(0, cinematic.amount));
        freeze = Math.max(freeze, 0.08 * kw) + amount * cinematic.wallStop * kw;
        lastBigStop = now;
        slow(0.04 + 0.51 * kw, 0.3 + 0.6 * (1 - kw) - 0.02 * kw);
      } else if (e.type === 'hit') {
        // A hyperspace pole sears and the rider of light is obliterated without a beat of stillness (Ed, 2026-12-08:
        // "Hitting a pole shouldn't cause a freeze").
        if (e.obstacle.kind === 'pole') continue;
        freeze = Math.max(freeze, 0.12);
        slow(0.7, 0.22);
      } else if (e.type === 'crash') {
        if (e.obstacle?.kind !== 'pole') freeze = Math.max(freeze, 0.16);
        // The wipeout shot's slow motion (Ed, 2026-12-06), slower and longer as the cinematic amount rises.
        // The new 2 rides in respawnDelay of game time after the crash (2 s), about 2.6 to 2.9 s on screen
        // with this slow motion, and the side shot holds until it has landed.
        const amount = Math.min(1, Math.max(0, cinematic.amount));
        slow(1.0 + 0.4 * amount, 0.3 - 0.06 * amount);
      }
    }
    acc -= STEP;
    if (replaying?.finished) {
      // The replay has reached the step it was paused on: pause there, as it was (and play begins there if it began on it).
      replaying.arrive();
      replayCheck = replaying.stopped ? null : stateCheck(state) === replaying.replay.check;
      if (replaying.stopped) stopReplay(replaying.stopped);
      // A run handed over from the tutorial and paused before play began: the replay held the road to here, and the game
      // carries on in play, so play begins now, in the rules and in the code recorded from here (issue #538, finding 3).
      if (replaying.replay.from && !replaying.replay.title) {
        startPlay(state, tuning);
        recorder.beginPlay();
      }
      replaying = null;
      acc = 0;
      replayArrived = true;
      break;
    }
    if (freeze > 0) break;
  }
  if (lockstep) acc = lockstep.settle(acc, STEP);
  pt = perfSlow(pt, 'rules and events');
  runEnding(dt);
  // ?ending=now: a second and a half after the bikes are wholly in the void, the swipe up that sets it off.
  if (endingArmed && endingSwipeAt < 0 && !state.proved && !ending.running && mode === 'play' && view.hyperspace.here >= 0.99) endingSwipeAt = now + 1500;
  hud.voidK = view.hyperspace.here;
  hud.update(state, mode === 'play');
  if (look.strain > 0) hud.strain(view.strain);
  audio.update(state, tuning);
  if (look.strain > 0) audio.strain(mode === 'play' ? view.strain.now : 0);
  // The hyperspace music (Ed's Berlin-school sequencer, PR #113): in as the city starts to sink ahead, out on riding back
  // into the city or at a wipeout; it goes over two bars at the same tempo.
  audio.setHyperspace(view.hyperspace.musicOn(state.dist));
  // The starfield lead (Ed, 2026-12-12): over hyperspace's music while the number is at or past the starfield.
  audio.setStarfield(state.score >= tuning.starfieldAt && view.hyperspace.musicOn(state.dist));
  // ?winkloop=4: the starfield's stars wink in again every 4 seconds, for looking
  if (winkLoop > 0) {
    winkLoopT += dt;
    if (winkLoopT >= winkLoop) {
      winkLoopT = 0;
      view.hyperspace.winkAgain();
    }
  }
  // The whisper (src/audio/whisper.ts): in play only, never on the title card or in the tutorial.
  audio.setWhisper(mode === 'play' && !ending.running && !state.proved, state.seed);
  perfSlow(pt, 'HUD and sound');
  // The palette drifts with play (a pinned palette stays put), faster in hyperspace (look.hyperDrift), eased with the crossing.
  const driftPace = look.paletteDrift * (1 + (Math.max(0, look.hyperDrift) - 1) * view.hyperspace.here);
  drift.advance(gameDt, palettePinned ? 0 : driftPace, look.paletteStep);
  if (crossing > 0 && (crossing -= gameDt) <= 0 && state.alive && choices) putNumber(choices.FALL.above);
  // Behind the loading screen, draw the first frame (it compiles the shaders) and then nothing more until
  // the game is ready, so the curve has the whole machine to itself; from then on draw behind it (the
  // title-card camera), and the screen fades the city in once those frames come smoothly (src/loading.ts).
  // The quality ladder judges real frames only: none in slow motion or a hit-stop, and none until the
  // loading screen has gone and two more seconds have passed (the first draws of things are slow).
  // (nor while the title warm draws behind the title card: its frames are slow on purpose)
  // (the warm-up held apart from the beats: a beat's hold lets go if it never ends, the warm-up's does not: qualityHold.ts)
  view.qualityHold = freeze > 0 || slowMo > 0;
  if (loadReadyCalled && !judging && !loadingShowing()) {
    judging = true;
    view.startJudging(performance.now() + 2000);
  }
  if (levelCycle > 0) cycleLevels(now);
  if (!firstFrame) {
    end('build');
    begin('first frame');
  }
  // Opt-in trial. Keep the last city picture while Play or Learn pulses over the offscreen warm-up.
  // Leave the simulation running and draw the two settling frames before the ride as usual.
  const holdingTitle = stillWhileReadying && mode === 'title' && leavingFor !== null && view.warming;
  // Behind the loading screen, where the browser compiles shaders aside: the first frame's programs are compiled aside
  // before it is drawn (View.compileAhead), so drawing it holds the graphics process, and the curve, for none of them.
  // One render with nothing drawn sets the scene up; the frame is drawn once they are in (or have taken too long).
  if (!firstFrame && !ahead && compileQueue.on && loadingShowing() && !params.has('noahead')) {
    doing('scene set up');
    view.render(state, acc / STEP, gameDt, true);
    ahead = 'going';
    // (timed as 'ahead' within the first frame, and noted if it ran out of patience: the load line says which part of a
    // long first frame was the compile aside and which the draw; question 703)
    begin('ahead');
    void Promise.race([
      view.compileAhead().then(() => (params.has('nodrawahead') ? undefined : view.drawAhead())),
      new Promise<void>((resolve) =>
        setTimeout(() => {
          if (ahead === 'going') count('aheadGaveUp', 1);
          resolve();
        }, AHEAD_PATIENCE_MS),
      ),
    ]).then(() => {
      end('ahead');
      ahead = 'done';
    });
  }
  const waitingAhead = ahead === 'going';
  if (!firstFrame && !waitingAhead) doing('first frame drawn');
  wave?.view.update(wave.rules, state, view.laneToX, view.lane, now);
  if (funnel) {
    funnel.view.update(funnel.rules, state);
    funnel.view.draw(funnel.rules, state.prevDist + (state.dist - state.prevDist) * (acc / STEP), view.laneToX, view.lane, view.lift);
  }
  if (hailstone?.view) {
    const drawDist = state.prevDist + (state.dist - state.prevDist) * (acc / STEP);
    hailstone.view.update(hailstone.rules, state, drawDist, view.laneToX, view.lane, view.lift, now);
  }
  if (!waitingAhead && (!firstFrame || loadReadyCalled || !loadingShowing())) {
    view.render(state, acc / STEP, gameDt, holdingTitle);
    drawTitleVeil(now);
  }
  if (loadReadyCalled && !loadFinished && !loadingShowing()) finishLoad();
  if (revealBikes) {
    revealBikes = false;
    view.bikesHidden = false;
  }
  if (loadReadyCalled && loadingShowing()) loadFrameDrawn(performance.now());
  // The pause screen's detailed riders, built in the background with what is left of the frame's build
  // budget, so they are usually ready before a pause (src/render/pauseScene.ts). Not on the title card or in a
  // replay's quiet catch-up, and not with ?plainpause.
  if (mode !== 'title' && !params.has('plainpause') && loadReadyCalled) {
    pauseScene ??= makePauseScene();
    const pb = perfStart();
    pauseScene.prebuild(hud.shownPeak(state), view.buildRoom(), dt);
    perfSlow(pb, 'pause riders (background)', 1);
  }
  // The tutorial's equation on the factorisation cards (Ed, question 518): the "=" and the dial beside it.
  view.setEquation(tutorial?.equation ?? false);
  // No High Score in the bottom left during the tutorial (Ed, 2026-12-08), nor after the ending's whiteout until the
  // street fades back in (Ed, 2026-12-08: endingHud is set at the hand-over and cleared once the loading screen has gone).
  hud.hideScore(tutorial !== null || endingHud);
  hud.updateDial(state, view.equalsAnchor);
  view.equationRoom = hud.equationRoom;
  frames.note(now);
  if (replayArrived && !loadingShowing()) {
    replayArrived = false;
    pause();
  }
  if (!firstFrame && !waitingAhead) {
    // The first frame has compiled the shaders of what it drew; now every other shader the game can need
    // (src/render/view.ts, warmUp). Ready once the fonts are in too (or have taken too long).
    firstFrame = true;
    end('first frame');
    // (with ?soundchain the sound effects' takes from here, alongside: waited for in the 'sound' phase)
    if (loadingShowing()) void startSounds();
    // Spread over frames behind the loading screen; all at once without one (the bench, the frame scripts).
    const how = warmUpMode(params);
    setWarmMode(how);
    // Where the loading screen hands over to the title card, the warm-up's draw waits for it and is done behind it (the
    // title warm); the samples and the compiling stay in the load, mostly while it waits for the fonts anyway. Play
    // waits for whatever is left of the draw when it is pressed (leaveTitle). Ed's laptop, 2026-12-10: the draw was
    // 5.4 s of a 22 s load.
    // Since 2026-12-17 (Ed, after question 693: loading belongs behind the loading screen; the title card is nearly play)
    // the draw is behind the loading screen again: on the title card it made frames of 794 to 880 ms (the laptop's REPORT 9,
    // issue #494). ?titlewarm brings back the title warm.
    warmLater = how === 'full' && loadingShowing() && mode === 'title' && tutorial === null && params.has('titlewarm');
    let warm: Promise<unknown> = Promise.resolve();
    if (how !== 'off') {
      begin('shaders');
      let compiled!: () => void;
      const shadersIn = new Promise<void>((resolve) => (compiled = resolve));
      const all = view.warmUp(loadingShowing(), how === 'full', { gate: warmLater ? titleUp : undefined, budgetMs: warmLater ? TITLE_WARM_MS : 0, compiled });
      if (warmLater) {
        // (the load waits for the compiling only; the draw is the title warm's)
        warm = shadersIn.then(() => end('shaders'));
        warmDone = all;
      } else warm = all.then(() => end('shaders'));
      // Then the pause screen, opened once behind the loading screen, so the first pause links no shader and builds no
      // rider (Ed, 2026-12-15, question 663; src/render/pauseScene.ts, warm). Where the full warm-up runs (not with
      // ?nodraw, which only compiles), and not with ?plainpause or ?nopausewarm.
      pauseWarmWanted = how === 'full' && !params.has('plainpause') && !params.has('nopausewarm');
    }
    const fonts = Promise.all([numberFontLoaded, titleFontLoaded]);
    const patience = new Promise((resolve) => setTimeout(resolve, 4000));
    // (Never held up for long by either: a slow device starts with what it has compiled. With the warm-up's draw behind
    // the loading screen, longer: what is not drawn here is drawn in front of the player.)
    const warmPatience = how === 'full' && loadingShowing() && !warmLater ? WARM_DRAW_PATIENCE_MS : 8000;
    const warmed = Promise.race([warm, new Promise((resolve) => setTimeout(resolve, warmPatience))])
      // (then the pause screen's own warm-up, with its own patience: Ed, question 663, the loading may be longer)
      // (behind the loading screen only where no title card follows; with one, behind the title card: finishLoad)
      // (behind the loading screen, not the title card: Ed, 2026-12-15, question 677, "In the loading screen")
      .then(() => (pauseWarmWanted ? warmPause() : how === 'compile' && !params.has('plainpause') ? warmPauseMain() : undefined))
      // (then the first seconds of the ride, rehearsed: Ed, question 663)
      .then(() => (rehearsalWanted() ? rehearseStart() : undefined))
      // (then, on a first visit to this device, the level to start on, from a few frames timed: Ed, question 682)
      .then(() => (loadingShowing() ? testStart() : undefined))
      // (then the sound engine made and the effects' takes waited for: the first tap only resumes it, question 693)
      .then(() => loadSound())
      // (then every program still unused is used once: its link's wait is here, not at its first draw in play. Where a
      // title card follows, that is left to the title warm, whose draw uses most of them anyway: finishLoad)
      .then(() => (warmLater ? undefined : usePrograms()));
    // ('next frame': the wait from everything ready to the frame that says so; long when the graphics card is still busy)
    void Promise.all([warmed, Promise.race([fonts, patience])]).then(() => begin('next frame')).then(() =>
      requestAnimationFrame(() => {
        end('next frame');
        loadReady(mode !== 'title' || tutorial !== null);
        loadReadyCalled = true;
        begin('hold');
        doing('hold');
      }),
    );
  }
  view.lastFrameJs = performance.now() - frameBegan;
  if (lockstep) {
    lockstep.frames++;
    lockstep.frameMs += view.lastFrameJs;
  }
  perfFrameEnd();
  nextFrame();
}
/** when this frame's callback began (performance.now): its JavaScript's length goes to the quality ladder (question 705) */
let frameBegan = 0;
let firstFrame = false;
/** how long the load waits for the warm-up when its draw is behind the loading screen (ms): a safety net, not a budget */
const WARM_DRAW_PATIENCE_MS = 45000;
/** how long the load waits for the sound effects' takes (ms); any not ready are built live, as before */
const SOUNDS_PATIENCE_MS = 15000;
/**
 * The sound engine made behind the loading screen, on a context the browser leaves suspended (GameAudio.prepare), so
 * the first tap, usually Play, only resumes it; and the effects' takes, rendered since the start of the load (with
 * ?soundchain the first frame), waited for (Ed, 2026-12-17, after question 693; the laptop's REPORT 9: the engine built
 * in Play's gesture made its first frame 175 to 275 ms). ?nosoundload builds it in the first gesture as before.
 */
async function loadSound(): Promise<void> {
  if (params.has('nosoundload')) return;
  begin('sound');
  doing('sound');
  try {
    audio.prepare();
    if (loadingShowing()) await Promise.race([startSounds(), new Promise((resolve) => setTimeout(resolve, SOUNDS_PATIENCE_MS))]);
  } catch (err) {
    console.warn('The sound could not be made in the load:', err);
  }
  end('sound');
}
/** the first frame's programs compiled aside before it is drawn (View.compileAhead): under way, or in */
let ahead: '' | 'going' | 'done' = '';
/**
 * the first frame is drawn with whatever is compiled once this long has passed. `?aheadpatience=S` sets it in seconds, to
 * time (Firefox's ahead-compile took 11.5 to 12.2 s on the laptop and gave up every time, then drew the first frame's
 * pipelines at once: a 1.4 s gap in the curve; REPORT 14, issue #494)
 */
const AHEAD_PATIENCE_MS = params.has('aheadpatience') ? Math.max(0, Number(params.get('aheadpatience')) || 0) * 1000 || 10000 : 10000;
/** the high score's riders get this long to be built behind the loading screen (ms); the rest are built in play, as before */
const PAUSE_WARM_MS = 3000;
let pauseWarmWanted = false;
/**
 * The first seconds of the ride rehearsed behind the loading screen (src/render/view.ts, rehearse): a copy of the run,
 * play begun, ridden with no hand on it for REHEARSE_SECONDS and drawn every REHEARSE_STEP of them. What it builds and
 * sends to the graphics card is what the first seconds after Play would have. Only where a loading screen hides it and
 * the title card follows (not the bench, a replay or the tutorial), where the full warm-up runs (not with ?nodraw),
 * and not with ?norehearsal.
 */
const REHEARSE_SECONDS = 6;
const REHEARSE_STEP = 0.5;
const rehearsalWanted = () => warmUpMode(params) === 'full' && loadingShowing() && mode === 'title' && tutorial === null && replay === null && !params.has('norehearsal');
/** what the rehearsal did (for the checks: battlebike.rehearsal) */
let rehearsal: { ms: number; frames: number; models: number; rode: number } | null = null;
async function rehearseStart(): Promise<void> {
  begin('rehearsal');
  doing('rehearsal');
  const t0 = performance.now();
  let frames = 0;
  const seen = new Set<number>();
  try {
    const ghost = structuredClone(state);
    startPlay(ghost, tuning);
    const from = ghost.dist;
    for (let t = 0; t < REHEARSE_SECONDS && ghost.alive; t += REHEARSE_STEP) {
      for (let k = 0; k < Math.round(REHEARSE_STEP / STEP); k++) step(ghost, [], tuning);
      for (const o of ghost.obstacles) seen.add(o.id);
      // (aside: nothing it makes draws on the run's random numbers)
      quietly(() => view.rehearse(ghost, REHEARSE_STEP));
      frames++;
      // (a frame of the loading screen every third: on a slow chip each frame waited for is a third of a second)
      if (frames % 3 === 0) await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
    rehearsal = { ms: 0, frames, models: seen.size, rode: Math.round(ghost.dist - from) };
  } catch (err) {
    console.warn('The first seconds could not be rehearsed:', err);
  } finally {
    quietly(() => view.endRehearsal(state));
  }
  if (rehearsal) rehearsal.ms = performance.now() - t0;
  end('rehearsal');
}
/** The first visit's start level, from a quick test behind the loading screen (src/render/view.ts, testStart; question 682). */
async function testStart(): Promise<void> {
  begin('start test');
  doing('start test');
  try {
    await view.testStart(state);
  } catch (err) {
    console.warn('The start test could not run:', err);
  }
  end('start test');
}
/** what the pause screen's warm-up did (for the checks: battlebike.pauseWarm) */
let pauseWarm: WarmReport | null = null;
async function warmPause(): Promise<void> {
  begin('pause screen');
  doing('pause screen warm-up');
  try {
    pauseScene ??= makePauseScene();
    // A few frames apart, so the loading screen keeps moving and the compiling, done aside, has time to finish; without
    // a loading screen (the bench, the frame scripts) all in one go.
    pauseWarm = await pauseScene.warm(view.renderer, hud.shownPeak(state), {
      budgetMs: PAUSE_WARM_MS,
      frame: loadingShowing() ? () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())) : undefined,
      // (bounded as it is: the riders' building by its budget, the drawing by a few frames once they are compiled)
      alive: () => true,
    });
  } catch (err) {
    console.warn('The pause screen could not be warmed up:', err);
  }
  end('pause screen');
}
/**
 * Where the pause screen's whole warm-up is not run (only compiling: iPhones, iPads and Safari), its three programs on the
 * game's renderer made behind the loading screen, so the first pause links none (Ed's iPhone, question 701; PauseScene.warmMain).
 */
function warmPauseMain(): void {
  try {
    pauseScene ??= makePauseScene();
    pauseScene.warmMain(view.renderer);
  } catch (err) {
    console.warn('The pause screen could not be warmed up:', err);
  }
}
/** The load's report once the loading screen has handed over (src/loadProfile.ts), and this browser's last one before. */
let loadFinished: LoadReport | null = null;
function finishLoad(): void {
  loadFinished = loadDone(warmLater);
  void startSounds();
  if (!loadFinished) return;
  saveLoad(loadFinished);
  // (the curve's own frame gaps, from its worker, set against the phases: they come back a moment later)
  loadCurveGaps((g) => {
    const r = setCurve(g);
    if (r) saveLoad(r);
  });
  if (!warmLater) return compileQueue.stop();
  // The title warm: the rest of the warm-up, behind the title card.
  titleWarmBegin();
  openTitle();
  void (warmDone ?? Promise.resolve()).then(() => {
    titleWarmed = true;
    const r = titleWarmDone();
    if (r) saveLoad(r);
    compileQueue.stop();
    // (and whatever its draw and the rehearsal never drew: used now, behind the title card)
    void usePrograms();
  });
}
/** The load's line kept for the crash report and the next page's debug text; the whole breakdown with `?loadprofile`. */
function saveLoad(r: LoadReport): void {
  try {
    localStorage.setItem(keptAs('nightfactor.load'), JSON.stringify({ at: Date.now(), line: summaryLine(r) }));
  } catch {
    /* storage refused */
  }
  if (params.has('loadprofile')) console.info(fullText(r));
}
/** The warm-up's draw waits for the title card, and is done behind it (the title warm); `warmDone` is told when it is. */
let warmLater = false;
let warmDone: Promise<void> | null = null;
let titleWarmed = false;
let openTitle: () => void = () => {};
const titleUp = new Promise<void>((resolve) => (openTitle = resolve));
/** How long a frame of the title warm may spend drawing behind the title card (ms; at least one copy a frame). */
const TITLE_WARM_MS = 12;
/** The load line for the debug text: this load's (or so far), and the last load's before this page. */
function loadLines(): string[] {
  const out = [summaryLine(loadFinished ?? loadReport()) + (loadFinished ? '' : ' (still loading)')];
  if (lastLoad) out.push(`last load (${new Date(lastLoad.at).toLocaleString()}): ${lastLoad.line}`);
  return out;
}
const lastLoad = ((): { at: number; line: string } | null => {
  try {
    const v = JSON.parse(localStorage.getItem(keptAs('nightfactor.load')) ?? 'null');
    return v && typeof v.line === 'string' ? v : null;
  } catch {
    return null;
  }
})();
/**
 * How much warm-up (View.warmUp) to do: 'full' compiles every shader and then draws everything once, offscreen;
 * 'compile' only compiles; 'off' does neither. 'full' everywhere, iPhones, iPads and Safari included since 2026-12-19
 * (question 701). From 2026-12-07 they had 'compile' alone: the warm-up's drawing, then all in one frame, crashed the
 * live game on Ed's iPhone. Spread over frames a few pipelines at a time, `?warm` loaded and played there without a crash
 * (his run on 1e7a92c: load 6.2 s, its draw 0.3 s; longest hitch 161 ms against 364 ms with compiling alone, which
 * left Metal to finish each shader at its first draw in play). `?nowarm` turns it off, `?nodraw` keeps only the
 * compiling (the iPhones' way before), and `?warm` is the default now, kept so old addresses still say the same.
 */
function warmUpMode(p: Switches): 'off' | 'compile' | 'full' {
  if (p.has('nowarm')) return 'off';
  if (p.has('nodraw')) return 'compile';
  return 'full';
}
/** the loading screen has been told to hand over, and the quality ladder has started judging */
let loadReadyCalled = false;
let judging = false;
/** After a ?replay=: whether the state it arrived at matched the recorded one (null: no replay). */
let replayCheck: boolean | null = null;
let replayArrived = false;
/**
 * A code from before today's hyperspace whose run reached the hyperspace of its day, which this build no longer has: the
 * replay has stopped there (src/replay.ts, Replayer.stopped). Said on the page and in the pause screen's debug text. The
 * run can be ridden on, into today's hyperspace, and from here it has no code.
 */
let replayStopped: string | null = null;
function stopReplay(why: string): void {
  replayStopped = why;
  report(`?replay: ${why}`);
  toTodaysHyperspace();
}
function toTodaysHyperspace(): void {
  oldHyperspace = null;
  Object.assign(tuning, TODAYS_HYPERSPACE);
  Object.assign(defaults.tuning, TODAYS_HYPERSPACE);
  recorder.spoil('an older replay ridden on into today\'s hyperspace');
}

/** Frame times over the last few seconds of play, for the pause screen (a ring of 240; nothing allocated). A gap of
 * 5 s or more is taken for a hidden tab and left out; shorter ones count, so a freeze of a few seconds shows as the
 * worst frame (Ed, 2026-12-19: it was 1 s, and an iPhone's freezes on play and on pause left no trace). */
const frames = {
  times: new Float64Array(240),
  n: 0,
  prev: 0,
  note(now: number): void {
    if (this.prev && now - this.prev < 5000) this.times[this.n++ % this.times.length] = now - this.prev;
    this.prev = now;
  },
  /** frames a second, and the longest frame (ms), over the ring */
  read(): { fps: number; worstMs: number } {
    const count = Math.min(this.n, this.times.length);
    let sum = 0;
    let worst = 0;
    for (let i = 0; i < count; i++) {
      sum += this.times[i];
      worst = Math.max(worst, this.times[i]);
    }
    return { fps: sum > 0 ? (1000 * count) / sum : 0, worstMs: worst };
  },
};

/**
 * Every shader program not yet used, used (src/perf.ts, perfUsePrograms): a dozen to a frame where a screen is in front
 * to keep moving. A program compiled aside in the warm-up waits for its link at its first use, and one the warm-up's
 * draw and the rehearsal never drew waited in play (Ed's laptop, 2026-12-16, issue #494, REPORT 5: 61 ms, once).
 */
async function usePrograms(): Promise<void> {
  // (?nouseprograms leaves it out, to compare)
  if (params.has('nouseprograms')) return;
  const spread = loadingShowing() || mode === 'title';
  while (perfUsePrograms(spread ? 12 : Infinity) > 0 && spread) await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}

/** For the debug text: the shader programs linked in play so far (none, it is hoped: src/perf.ts), by kind of material. */
function linkedInPlay(): string[] {
  const late = perfLinks().filter((l) => l.play);
  const used = perfLinks().filter((l) => l.usedInPlay && !l.play);
  if (used.length) return [`${used.length} programs first used in play: ${[...new Set(used.map((l) => l.type.replace('Material', '')))].slice(0, 4).join('; ')}`, ...(late.length ? [`${late.length} linked in play`] : [])];
  if (!late.length) return [];
  const kinds = [...new Set(late.map((l) => `${l.type.replace('Material', '')}${l.uses ? ` (${l.uses})` : ''}`))].slice(0, 4);
  return [`${late.length} programs linked in play: ${kinds.join('; ')}`];
}

/** The graphics chip, as the browser names it (once). */
let gpuName: string | null = null;
function gpu(): string {
  if (gpuName !== null) return gpuName;
  try {
    const gl = view.renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    // (named, and said to be hardware or software, so a pasted debug text answers that by itself: graphicsHealth.ts)
    gpuName = rendererLabel(name.replace(/^ANGLE \((.*)\)$/, '$1').replace(/\s*\(0x[0-9a-f]+\)/gi, '').replace(/Direct3D11.*$/, '').replace(/^Google, /, '').slice(0, 44).replace(/[\s,]+$/, ''));
  } catch {
    gpuName = rendererLabel('?');
  }
  return gpuName;
}

/** The longest replay code the pause screen shows, in characters (longer codes are in the console). */
const REPLAY_SHOWN = 1500;
/** The replay code of the run so far, or why there is none. */
function replayCode(): { code: string; inputs: number } | { off: string; code?: string } {
  // (a choice of Ed's is one from the ride's start, and named beside the code: choicesText)
  const changed = replayBlockers(defaults.tuning, tuning as unknown as Record<string, unknown>).filter((x) => !choices || !choices.ruleKeys.some((k) => x.trim().startsWith(`.${k} `)));
  if (recorder.spoilt) return { off: recorder.spoilt };
  if (changed.length) return { off: `rules changed:${changed.join(',')}` };
  const r = recorder.replay(state);
  let code: string;
  try {
    code = encodeReplay(r, ' ');
  } catch (e) {
    // (a record the encoder refuses: said so, never a code that cannot be read; issue #538, finding 13)
    return { off: `replay code failed: ${e instanceof Error ? e.message : String(e)}` };
  }
  // Past about ten minutes of play the code is too long to read off a screenshot.
  // (a ride begun from an address is reported by copying: whole, up to an hour or so of it)
  if (code.length > REPLAY_SHOWN * (recorder.start ? 20 : 1.2)) return { off: `run too long to show: ${r.inputs.length} inputs, ${code.replace(/ /g, '').length} characters`, code };
  return { code, inputs: r.inputs.length };
}

/** The pause screen's debug text (src/debugLine.ts). */
function whereText(): string {
  const blend = paletteBlend();
  const lanes = state.corridorRight - state.corridorLeft + 1;
  const near = `?seed=${state.seed}&skip=${Math.floor(state.dist)}&score=${state.score}&lanes=${lanes}&palette=${blend.w > 0.5 ? blend.to.id : blend.from.id}`;
  let camera;
  try {
    camera = view.cameraReport(state);
  } catch {
    camera = undefined;
  }
  // A fault in the debug text must never stop the game (Ed's iPhone froze on the pause screen over one, 2026-12-08).
  try {
    return debugLinesNow(camera, near);
  } catch (e) {
    console.error(e);
    return `Night Factor ${BUILD} · seed ${state.seed} · debug text failed: ${e instanceof Error ? e.message : String(e)}`;
  }
}

function debugLinesNow(camera: ReturnType<typeof view.cameraReport> | undefined, near: string): string {
  return debugLines(state, {
    mode, tutorialStage: tutorial?.stage ?? null, camera, follow: cinematic.follow, quality: look.quality,
    pixelRatio: view.renderer.getPixelRatio(), gpu: [gpu(), ...graphicsNotes(), ...linkedInPlay()].join(' · '), device: deviceNow(), ...frames.read(), crossings: view.riverCrossings,
    changed: [
      ...changedSettings('look', defaults.look, look, ['quality', 'palette']),
      ...changedSettings('cinematic', defaults.cinematic, cinematic),
      ...changedSettings('tuning', defaults.tuning, tuning, MIX_KEYS),
      ...(olderRulesText(replayFlags.rules) ? [`replay ${olderRulesText(replayFlags.rules)}`] : []),
      ...(replayStopped ? [`REPLAY STOPPED: ${replayStopped}`] : []),
    ],
    replay: replayCode(), near, replayCheck, load: loadLines(), mix: mixLine(mixNow), cruise: cruise?.status(state, tuning),
  }).concat(choices?.choiceLine() ? [`choices ${choices.choiceLine()} (replay with &choices=${choices.choiceLine().replace(/ /g, ':').replace(/,:/g, ',')})`] : [], view.jumps?.lines() ?? [], endedText(crashes), [`offline: ${offlineStatus()}`]).join('\n');
}

document.addEventListener('visibilitychange', () => {
  if (vr?.on) return;
  if (document.hidden) pause();
  last = performance.now();
  acc = 0;
  view.markFrameGap();
});

if (mode === 'play') hud.hideTitle();
nextFrame();

// Playing offline (src/offline/register.ts): the service worker registered once the page has loaded and the loading
// screen has handed over (a slow phone's load can take half a minute; two minutes is only a net for a load that never
// hands over), so its caching never competes with the first load.
startOffline(
  new URLSearchParams(location.search),
  new Promise<void>((resolve) => {
    const started = performance.now();
    const check = () => (loadReadyCalled && !loadingShowing()) || performance.now() - started > 120000 ? resolve() : window.setTimeout(check, 500);
    if (document.readyState === 'complete') check();
    else window.addEventListener('load', check, { once: true });
  }),
);

/** The number caches and the obstacle models kept, with their memory (the crash report; `battlebike.caches`). */
function cachesNow(): string {
  const m = catalogueStats();
  return `${TextureCache.report()}, obstacle models ${m.models} (${m.mb.toFixed(0)} MB); ${view.memoryReport()}`;
}

// The crash report (src/crashLog.ts): a breadcrumb every few seconds of play, a clean exit marked when the page is
// hidden or closed, and a session that ended otherwise (iOS killing the page for memory) shown in the debug text.
let crashes: Ended[] = [];
crashes = startCrashLog(
  // (paused too: a phone killed after many pauses must leave a breadcrumb from them; issue #538, finding 2)
  () => mode !== 'title',
  () => {
    const info = view.renderer.info;
    const heap = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
    const r = replayCode();
    const held = audio.aheadHeld();
    return {
      // (the run, the road, what is ahead, and the machine's line: quality, frame rate and the worst frame of the last few
      // seconds, so a page killed in a stalled frame can be told from one killed for memory)
      lines: ((all: string[]) => [...all.slice(0, 3), ...all.filter((l) => / fps, worst /.test(l)).slice(0, 1)].join('\n'))(whereText().split('\n')),
      replay: r.code ?? (r as { off: string }).off,
      heapMb: heap ? heap.usedJSHeapSize / 1048576 : undefined,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      programs: info.programs?.length ?? 0,
      // (and the pause screen's own context, which the game's does not count)
      gpu: gpuMemoryText(view.gpuMemory) + (pauseScene?.gpuMemory ? `; pause screen ${gpuMemoryText(pauseScene.gpuMemory)}` : ''),
      caches: cachesNow(),
      faults: faultsText(),
      audio: held === null ? undefined : `bars held ${held}, ${aheadCountsText()}`,
    };
  },
);

// Handy in the browser console, and for automated checks.
(window as unknown as Record<string, unknown>).battlebike = battlebikeApi(mainContext());

/**
 * ?levelcycle=10 (with ?perf): in play, every 10 s (5 to 120) the next quality level, from the top down and round again,
 * the ladder judging nothing; the perf report's `frames by level` then holds each level's frames taken turn about in one
 * ride, through the same stretches of road and the same warmth of the phone (Ed's iPhone, question 701: the lighter levels
 * measured slower than the top one, each measured at another time of the ride). Nothing is remembered for the device.
 */
const levelCycle = params.has('levelcycle') ? Math.min(120, Math.max(5, Number(params.get('levelcycle')) || 10)) : 0;
let cycleNext = 0;
let cycleTurn = -1;
function cycleLevels(now: number): void {
  if (mode !== 'play' || paused || !judging || loadingShowing()) {
    // (time off the road does not count: the turn starts again when play does)
    if (cycleNext) cycleNext = Math.max(cycleNext, now + 1000);
    return;
  }
  if (now < cycleNext) return;
  const levels = view.ladder.levels.length;
  cycleTurn++;
  view.forceLevel(levels - 1 - (cycleTurn % levels));
  cycleNext = now + levelCycle * 1000;
}

/** the showcase's rows are numbered from here (the ordinary rows never get so far in a page's life) */
const SHOWCASE_ROW = 1_000_000;
/** where the showcase (?lights) placed its last row */
let showcaseAt = -Infinity;
/**
 * The showcase (?lights): every 0.8 s of riding, a row of obstacles 300 m ahead in each lane no bike rides in, of a
 * spread of sizes at the number now (far smaller to far bigger), drawn as the stages draw them: wrecks, cars, vans and
 * trucks in the street, machines, tanks and mechs further on.
 */
function showcase(): void {
  const n = Math.max(2, state.score);
  const v = Math.max(28, targetSpeed(n, tuning));
  const ahead = state.dist + 300;
  // Only the showcase's own: the ordinary obstacles ahead are taken away (nothing smashed in front of you, no wreckage
  // in the way of looking), and the walls, columns and ramps with them.
  if (state.obstacles.some((o) => o.row < SHOWCASE_ROW && o.d > state.dist + 40)) state.obstacles = state.obstacles.filter((o) => o.row >= SHOWCASE_ROW || o.d <= state.dist + 40);
  if (state.walls.length) state.walls = state.walls.filter((w) => w.d <= state.dist + 40);
  if (showcaseAt > ahead + 50) showcaseAt = -Infinity;
  if (ahead < showcaseAt + v * 0.8) return;
  showcaseAt = ahead;
  const road = roadAt(state, ahead);
  const bikes = new Set(state.factors.map((_, i) => Math.round(state.lead + state.facing * i)));
  const levels = [Math.pow(n, 0.35), n * 0.3, n * 0.9, n * 1.5, n * 30, n * 300];
  let k = Math.floor(ahead / 7);
  for (let lane = road.left; lane <= road.right; lane++) {
    if (bikes.has(lane)) continue;
    const level = prevPrime(Math.max(3, Math.min(Number.MAX_SAFE_INTEGER / 4, levels[k++ % levels.length])));
    placeStaged(state, tuning, lane, ahead, level, SHOWCASE_ROW + k);
  }
}

// Debug panel: add #debug to the address, or press the backquote key.
let panelOpen = false;
if (location.hash === '#debug') void openPanel(mainContext());
window.addEventListener('keydown', (e) => {
  if (e.key === '`') void openPanel(mainContext());
});

// The options panel (src/tunePanel.ts; Ed, 2026-12-10, question 574): the obstacle mix and the road's width, − and +
// while playing. ?tune opens it at the start; O opens and closes it; so does the pause screen's "options" link. A
// change goes to the rules from the next step and into the replay code (recorded before that step).
const tunePanel = new TunePanel(
  () => mixNow,
  (o) => {
    mixNow = o;
    recorder.tune(o);
    Object.assign(tuning, mixTuning(o));
  },
  () => state.score,
);
// The mechs' walking gait (Ed, 2026-12-13: "the walking gait as the new lift and stomp"; motion.ts FOOT_CYCLE), drawing
// only: its pace (2.0 as tuned; higher is slower) and the share of a stride each foot is in the air, adjustable in play.
tunePanel.addRow('mech gait: pace', () => FOOT_CYCLE.period.value.toFixed(1), (d) => {
  FOOT_CYCLE.period.value = Math.round(Math.max(0.8, Math.min(4, FOOT_CYCLE.period.value + d * 0.2)) * 10) / 10;
});
tunePanel.addRow('mech gait: in the air (share)', () => `${Math.round(FOOT_CYCLE.open.value * 100)}%`, (d) => {
  FOOT_CYCLE.open.value = Math.round(Math.max(0.2, Math.min(0.48, FOOT_CYCLE.open.value + d * 0.02)) * 100) / 100;
});
// Walking mechs (Ed, 2026-12-10: "a mech walking towards or away from you ... they walk pretty slowly"; tuning.mechWalk,
// mechWalkSpeed): the share of the two-lane mech pieces that walk, and their pace. Rules, not drawing: a change takes
// effect from the next rows (and the pace at once), and the run can no longer be replayed.
tunePanel.addRow('mechs walking (share)', () => `${Math.round(tuning.mechWalk * 100)}%`, (d) => {
  tuning.mechWalk = Math.round(Math.max(0, Math.min(1, tuning.mechWalk + d * 0.1)) * 10) / 10;
  recorder.spoil('walking mechs changed in play');
});
tunePanel.addRow('mechs walking: pace (m/s)', () => tuning.mechWalkSpeed.toFixed(1), (d) => {
  tuning.mechWalkSpeed = Math.round(Math.max(0.5, Math.min(5, tuning.mechWalkSpeed + d * 0.5)) * 10) / 10;
  recorder.spoil('walking mechs changed in play');
});
// Standing stompers and lifters (Ed, 2026-12-10: "Make the previous stomping and lifting machines much less common",
// "No, I mean just the previous machine with the spinning light on it"; tuning.mechStandFoot): of the stomping and
// lifting mechs that do not walk, the share that keep their moving foot and beacons. Rules: from the next rows, and the run can no longer be replayed.
tunePanel.addRow('mech feet standing (share)', () => `${Math.round(tuning.mechStandFoot * 100)}%`, (d) => {
  tuning.mechStandFoot = Math.round(Math.max(0, Math.min(1, tuning.mechStandFoot + d * 0.1)) * 10) / 10;
  recorder.spoil('standing mech feet changed in play');
});
// Standing two-lane mechs (Ed, 2026-12-10, question 595; tuning.mechPairs): the share of lone one-lane heavy-industry
// machines and titans that take the lane beside them too, where the rules allow. Rules: from the next rows, and the run
// can no longer be replayed.
tunePanel.addRow('mechs standing over two lanes (share)', () => `${Math.round(tuning.mechPairs * 100)}%`, (d) => {
  tuning.mechPairs = Math.round(Math.max(0, Math.min(1, tuning.mechPairs + d * 0.05)) * 100) / 100;
  recorder.spoil('standing two-lane mechs changed in play');
});
// Hyperspace's own speed (Ed, 2026-12-11), to compare in play: entry and final speeds, the shape, the easing.
// (at the top of the panel, in this order: each added above the last)
tunePanel.addRow('hyperspace speed: ease in/out (s)', () => tuning.hyperspaceSpeedEase.toFixed(1), (d) => {
  tuning.hyperspaceSpeedEase = Math.max(0.3, Math.min(10, Math.round((tuning.hyperspaceSpeedEase + d * 0.5) * 10) / 10));
  recorder.spoil('hyperspace speed changed in play');
}, true);
tunePanel.addRow('hyperspace speed: shape', () => (tuning.hyperspaceSpeedShape >= 0.5 ? 'straight in log n' : 'same % per doubling'), () => {
  tuning.hyperspaceSpeedShape = tuning.hyperspaceSpeedShape >= 0.5 ? 0 : 1;
  recorder.spoil('hyperspace speed changed in play');
}, true);
tunePanel.addRow('hyperspace speed: final (m/s)', () => tuning.hyperspaceSpeedFinal.toFixed(0), (d) => {
  tuning.hyperspaceSpeedFinal = Math.max(60, Math.min(500, tuning.hyperspaceSpeedFinal + d * 10));
  recorder.spoil('hyperspace speed changed in play');
}, true);
tunePanel.addRow('hyperspace speed: entry (m/s)', () => tuning.hyperspaceSpeedEntry.toFixed(0), (d) => {
  tuning.hyperspaceSpeedEntry = Math.max(30, Math.min(300, tuning.hyperspaceSpeedEntry + d * 10));
  recorder.spoil('hyperspace speed changed in play');
}, true);
if (params.has('tune')) tunePanel.toggle(true);
// (its stage line follows your number while it is open)
window.setInterval(() => {
  if (tunePanel.open) tunePanel.refreshStage();
}, 500);
window.addEventListener('keydown', (e) => {
  if ((e.key === 'o' || e.key === 'O') && !e.metaKey && !e.ctrlKey && !e.altKey) tunePanel.toggle();
});
// The cruise bot's line on screen (the cycle, nightf.actor/cruise; &cruiseShow with any ?cruise, &cruiseShow=0 none): the
// speed wanted and ridden, the number, what the bot is doing.
if (cruise && (cruiseCycle ? params.get('cruiseShow') !== '0' : params.has('cruiseShow') && params.get('cruiseShow') !== '0')) {
  // One line along the top, small, in the HUD's face and the palette's accent with its glow, no background (Ed, 2026-12-17).
  const line = document.createElement('div');
  line.id = 'cruiseLine';
  line.style.cssText = 'position:fixed;left:0;right:0;top:max(4px, env(safe-area-inset-top));padding:0 12px;text-align:center;'
    + 'font-size:clamp(8px, 2.3vw, 11px);line-height:1.3;letter-spacing:0.12em;text-transform:uppercase;white-space:nowrap;'
    + 'overflow:hidden;text-overflow:ellipsis;color:rgb(var(--accent-rgb, 207, 234, 255));'
    + 'text-shadow:0 0 6px rgba(var(--accent-rgb, 0, 220, 255), 0.7);pointer-events:none;z-index:20';
  (document.getElementById('hud') ?? document.body).appendChild(line);
  window.setInterval(() => {
    line.textContent = cruise.screenLine(state, tuning);
    // (a line too long for a narrow screen shrinks a little, to 7px at the least, before it is cut short)
    line.style.fontSize = 'clamp(8px, 2.3vw, 11px)';
    if (line.scrollWidth > line.clientWidth) {
      const px = parseFloat(getComputedStyle(line).fontSize);
      line.style.fontSize = `${Math.max(7, (px * line.clientWidth) / line.scrollWidth - 0.1)}px`;
    }
  }, 250);
}
// ?cruise: [ and ] divide and multiply the cruise bot's number by 10, { and } (with Shift) by 2.
if (cruise) {
  window.addEventListener('keydown', (e) => {
    const f = ({ '[': 0.1, ']': 10, '{': 0.5, '}': 2 } as Record<string, number>)[e.key];
    if (f && !e.metaKey && !e.ctrlKey && !e.altKey) cruise.setTarget(Math.max(2, Math.min(CRUISE_MAX, Math.round(cruise.target * f))));
  });
}
document.querySelector<HTMLButtonElement>('#paused .tune')?.addEventListener('click', () => tunePanel.toggle(true));

/**
 * What the panels (src/debugPanels.ts) and window.battlebike (src/debugApi.ts) read and set of the running game: main.ts's own values, read live (a run
 * started again replaces `state`, `recorder` and others), and its `let`s set back through it.
 */
function mainContext() {
  return {
    get crashes() { return crashes; },
    set crashes(x: typeof crashes) { crashes = x; },
    get freeze() { return freeze; },
    set freeze(x: typeof freeze) { freeze = x; },
    get loadFinished() { return loadFinished; },
    set loadFinished(x: typeof loadFinished) { loadFinished = x; },
    get mixNow() { return mixNow; },
    set mixNow(x: typeof mixNow) { mixNow = x; },
    get mode() { return mode; },
    set mode(x: typeof mode) { mode = x; },
    get palettePinned() { return palettePinned; },
    set palettePinned(x: typeof palettePinned) { palettePinned = x; },
    get panelOpen() { return panelOpen; },
    set panelOpen(x: typeof panelOpen) { panelOpen = x; },
    get pauseScene() { return pauseScene; },
    set pauseScene(x: typeof pauseScene) { pauseScene = x; },
    get pauseWarm() { return pauseWarm; },
    set pauseWarm(x: typeof pauseWarm) { pauseWarm = x; },
    get paused() { return paused; },
    set paused(x: typeof paused) { paused = x; },
    get recorder() { return recorder; },
    set recorder(x: typeof recorder) { recorder = x; },
    get rehearsal() { return rehearsal; },
    set rehearsal(x: typeof rehearsal) { rehearsal = x; },
    get replaying() { return replaying; },
    set replaying(x: typeof replaying) { replaying = x; },
    get showcaseAt() { return showcaseAt; },
    set showcaseAt(x: typeof showcaseAt) { showcaseAt = x; },
    get slowMo() { return slowMo; },
    set slowMo(x: typeof slowMo) { slowMo = x; },
    get state() { return state; },
    set state(x: typeof state) { state = x; },
    get titleWarmed() { return titleWarmed; },
    set titleWarmed(x: typeof titleWarmed) { titleWarmed = x; },
    get tutorial() { return tutorial; },
    set tutorial(x: typeof tutorial) { tutorial = x; },
    get warmLater() { return warmLater; },
    set warmLater(x: typeof warmLater) { warmLater = x; },
    get audio() { return audio; },
    get beginRun() { return beginRun; },
    get cachesNow() { return cachesNow; },
    get compileQueue() { return compileQueue; },
    get cruise() { return cruise; },
    get ending() { return ending; },
    get fightLog() { return fightLog; },
    get hud() { return hud; },
    get input() { return input; },
    get lockstep() { return lockstep; },
    get params() { return params; },
    get pause() { return pause; },
    get replayCode() { return replayCode; },
    get restart() { return restart; },
    get resume() { return resume; },
    get view() { return view; },
    get voiceCue() { return voiceCue; },
    get whereText() { return whereText; },
  };
}
export type MainContext = ReturnType<typeof mainContext>;
