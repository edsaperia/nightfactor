/**
 * The sound lab (sounds.html; Ed, 2026-12-19, question 701: a full review of the sounds and music): every sound and every
 * state of the music, rendered offline through the game's own chain (the music's bus, the world's low-pass and level, the
 * master, the master limiter: GameAudio.prepare) and measured as it would leave the speakers: its peak before and after
 * the limiter, how hard the limiter worked, and its loudness (EBU R128: the loudest 400 ms, the loudest 3 s, the
 * integrated). Each can be heard alone or over the music, and the review's proposals as before and after pairs.
 * `window.soundLab.measureAll()` measures everything, for scripts/sound-review.cjs.
 */
import { APPROACH_TIME } from './approach';
import { endingAt, VOICE_MUSIC, WHITE_AT } from './ending';
import { makeRiser, setRiser } from './audio/endingRiser';
import { ENDING_VOICE, ENDING_VOICE_URL } from './audio/endingVoice';
import { gainReduction, loudness } from './audio/loudness';
import { masterLimiter } from './audio/masterLimiter';
import { Music } from './audio/music';
import { applyFightShock, FIGHT_STYLE, fightLag, fightShock, FORK_TAKE, type FightSound, prepareSfxTakes, Sfx, SFX_VARIATION, SPLIT_TAKE } from './audio/sfx';
import { defaultMusicSettings, speedOfNumber } from './audio/tempo';
import { Whisper } from './audio/whisper';
import { speedFeel } from './sim/sim';

const RATE = 48000;

/** Everything a sound is played into, as GameAudio.prepare wires it. */
interface Rig {
  ctx: OfflineAudioContext;
  master: GainNode;
  musicBus: GainNode;
  worldFilter: BiquadFilterNode;
  worldGain: GainNode;
  sfx: Sfx;
  /** run `fn` at `t` s on the render's clock */
  at(t: number, fn: () => void): void;
}

/** What plays under a sound: nothing, or a stretch of the music. */
type Bed = 'none' | 'city' | 'dnb' | 'hyper';
const BEDS: Record<Bed, string> = { none: 'nothing', city: 'the city at 50 (synthwave)', dnb: 'the city at a million (drum & bass)', hyper: 'hyperspace' };
/** the speed under each bed (m/s), and whether it is hyperspace */
const BED_SPEED: Record<Exclude<Bed, 'none'>, [number, boolean]> = { city: [speedOfNumber(50), false], dnb: [speedOfNumber(1e6), false], hyper: [161, true] };
/** where a sound starts over a bed (s): two seconds of the music alone first, to measure it against */
const OVER_AT = 3;

function rig(seconds: number): Rig {
  const ctx = new OfflineAudioContext({ numberOfChannels: 4, length: Math.ceil(seconds * RATE), sampleRate: RATE });
  ctx.destination.channelCount = 4;
  ctx.destination.channelInterpretation = 'discrete';
  const merge = ctx.createChannelMerger(4);
  merge.connect(ctx.destination);
  const stereo = (node: AudioNode) => {
    const g = ctx.createGain();
    g.channelCount = 2;
    g.channelCountMode = 'explicit';
    g.channelInterpretation = 'speakers';
    node.connect(g);
    return g;
  };
  const master = ctx.createGain();
  const limiter = masterLimiter(ctx);
  master.connect(limiter.input);
  // (channels 0 and 1: as it leaves for the speakers; 2 and 3: the master before the limiter)
  const post = ctx.createChannelSplitter(2);
  stereo(limiter.output).connect(post);
  post.connect(merge, 0, 0);
  post.connect(merge, 1, 1);
  const pre = ctx.createChannelSplitter(2);
  stereo(master).connect(pre);
  pre.connect(merge, 0, 2);
  pre.connect(merge, 1, 3);
  const musicBus = ctx.createGain();
  const worldFilter = ctx.createBiquadFilter();
  worldFilter.type = 'lowpass';
  worldFilter.frequency.value = 20000;
  worldFilter.Q.value = 0.5;
  const worldGain = ctx.createGain();
  worldFilter.connect(worldGain);
  worldGain.connect(master);
  musicBus.connect(worldFilter);
  const sfx = new Sfx(ctx, worldFilter);
  sfx.front = master;
  // (one suspension a moment, as the browser allows, each running every cue due then)
  const cues = new Map<number, (() => void)[]>();
  const at = (t: number, fn: () => void) => {
    const frame = Math.max(0, Math.round((t * RATE) / 128));
    if (frame === 0) return fn();
    if (!cues.has(frame)) {
      cues.set(frame, []);
      void ctx.suspend((frame * 128) / RATE).then(() => {
        for (const run of cues.get(frame) ?? []) run();
        void ctx.resume();
      });
    }
    cues.get(frame)!.push(fn);
  };
  return { ctx, master, musicBus, worldFilter, worldGain, sfx, at };
}

interface MusicPlan {
  /** [time, speed m/s] points, straight lines between */
  speeds: [number, number][];
  hyper?: [number, number];
  star?: [number, number];
  muffle?: [number, number];
  /** the music's level over time (the ending's fade) */
  level?: (t: number) => number;
  seed?: number;
}

/** Lay the music for the whole render, as the game tells it each frame (src/musicLab.ts render, without the lab's knobs). */
function playMusic(r: Rig, seconds: number, plan: MusicPlan): Music {
  const m = new Music(r.ctx, r.musicBus);
  m.settings = defaultMusicSettings();
  m.reseed(plan.seed ?? 20261219);
  const speedAt = (t: number) => {
    const p = plan.speeds;
    if (t <= p[0][0]) return p[0][1];
    for (let i = 1; i < p.length; i++) if (t <= p[i][0]) return p[i - 1][1] + ((t - p[i - 1][0]) / (p[i][0] - p[i - 1][0])) * (p[i][1] - p[i - 1][1]);
    return p[p.length - 1][1];
  };
  let v = speedAt(0);
  m.setSpeed(v);
  m.setEnergy(Math.min(1, speedFeel(v)));
  m.begin(0.05);
  const dt = 0.05;
  const inside = (span: [number, number] | undefined, t: number) => !!span && t >= span[0] && t < span[1];
  let muffled = false;
  for (let t = 0; t < seconds; t += dt) {
    const want = speedAt(t);
    v += (want - v) * (1 - Math.exp(-dt / (want > v ? 0.5 : 0.3)));
    m.setSpeed(v);
    m.setEnergy(Math.min(1, speedFeel(v)));
    m.setHyperspace(inside(plan.hyper, t));
    m.setStarfield(inside(plan.star, t));
    if (inside(plan.muffle, t) !== muffled) {
      muffled = !muffled;
      const on = muffled;
      r.at(t, () => m.setMuffled(on));
    }
    m.scheduleUntil(t + 0.35);
  }
  if (plan.level) {
    const g = r.musicBus.gain;
    for (let t = 0; t < seconds; t += 0.05) g.setValueAtTime(plan.level(t), t);
  }
  return m;
}

/** A fighter's size for its sounds (as audio.ts fightSize: a tank's chest about 2 m, the mechs' 8 to 21, a tank's gun never under 0.4). */
const fightSize = (chest: number, machine: 'tank' | 'mech', type: FightSound) => {
  const s = Math.max(0, Math.min(1, (chest - 2) / 18));
  return machine === 'tank' && (type === 'shell' || type === 'shellHit') ? Math.max(0.4, s) : s;
};
const IMPACT: Partial<Record<FightSound, number>> = { shell: 1, shellHit: 1, rocket: 0.8, rocketHit: 0.8, laser: 0.5, laserHit: 0.5, bolt: 0.35, boltHit: 0.35, burst: 0.35, blow: 0.9, block: 0.5, jolt: 1 };

/** A step of a fight, as GameAudio.fight plays it (with the world's drop and the ear-ring: the 2026-12-19 fix). */
function fight(r: Rig, type: FightSound, machine: 'tank' | 'mech', chest: number, distance: number): void {
  r.sfx.fight(type, fightSize(chest, machine, type), distance, machine, FIGHT_STYLE, 1, IMPACT[type] ?? 1);
  const shock = fightShock(type, distance);
  if (shock.db > 0.1) {
    applyFightShock(r.worldGain, r.worldFilter, shock, r.ctx.currentTime + fightLag(distance));
    if (shock.ring > 0.001) r.sfx.earRing(shock.ring);
  }
}

const fetched = new Map<string, Promise<ArrayBuffer>>();
function bytes(url: string): Promise<ArrayBuffer> {
  if (!fetched.has(url)) fetched.set(url, fetch(url).then((r) => r.arrayBuffer()));
  return fetched.get(url)!;
}

/** A line read by a whisper's voice at `t` (the whisper's own settings, or the ending's). */
async function line(r: Rig, url: string, t: number, ending = false, hyper = false, level?: number): Promise<void> {
  const buf = await r.ctx.decodeAudioData((await bytes(url)).slice(0));
  const w = new Whisper(r.ctx, r.master);
  if (ending) w.setVoice(level === undefined ? ENDING_VOICE : { ...ENDING_VOICE, level });
  w.setHyperspace(hyper);
  r.at(t, () => w.playNow(url, buf));
}

// --- What there is to hear ---------------------------------------------------------------------------------------------

interface Item {
  id: string;
  group: string;
  label: string;
  /** what triggers it in the game */
  when?: string;
  /** how long its render is alone (s) */
  seconds: number;
  /** the music, a whole state (it has its own bed) */
  music?: boolean;
  /** lay it on the rig, starting at `t0` */
  play(r: Rig, t0: number): void | Promise<void>;
  /** a proposal's before and after: the pair's name and which side this is */
  pair?: { name: string; side: 'before' | 'after' };
}

const n = speedOfNumber;
const items: Item[] = [];
const add = (group: string, id: string, label: string, seconds: number, play: Item['play'], when?: string) => items.push({ id, group, label, seconds, play, when });
const sfxAt = (fn: (s: Sfx) => void) => (r: Rig, t0: number) => r.at(t0, () => fn(r.sfx));

// The music, each state as the game puts it.
const M = 'Music';
const music = (id: string, label: string, seconds: number, plan: MusicPlan | ((r: Rig) => MusicPlan), when: string, extra?: (r: Rig) => void | Promise<void>) =>
  items.push({ id, group: M, label, seconds, music: true, when, play: (r) => {
    playMusic(r, seconds, typeof plan === 'function' ? plan(r) : plan);
    return extra?.(r);
  } });
music('m-2', 'The city at 2: the first ride (synthwave, 108 bpm)', 16, { speeds: [[0, n(2)]] }, 'the title card and the first seconds of play');
music('m-50', 'The city at 50 (synthwave, faster)', 16, { speeds: [[0, n(50)]] }, 'up to the number 100');
music('m-gear', 'The switch to drum & bass at 100 (a bar of riser, then Liquid)', 20, { speeds: [[0, n(60)], [10, n(160)]] }, 'climbing past 100');
music('m-1e6', 'The city at a million (Liquid drum & bass)', 16, { speeds: [[0, n(1e6)]] }, 'the city above 100');
music('m-hyper-in', 'Into hyperspace (city, then hyperspace’s two bars in)', 20, { speeds: [[0, 161]], hyper: [6, 99] }, 'riding into the strip');
music('m-hyper', 'Hyperspace', 16, { speeds: [[0, 161]], hyper: [0, 99] }, 'in the strip');
music('m-star', 'Into the starfield (the lead comes in)', 24, { speeds: [[0, 161]], hyper: [0, 99], star: [4, 99] }, 'past the starfield (1e13, with arches)');
music('m-hyper-out', 'Out of hyperspace, back to the city', 20, { speeds: [[0, 161]], hyper: [0, 8] }, 'leaving the strip');
music('m-wipe', 'A wipeout: the music muffled, the new 2 rides in', 16, { speeds: [[0, n(50)]], muffle: [4, 4 + APPROACH_TIME + 1.4] }, 'a wipeout', (r) => {
  r.at(4, () => r.sfx.wipeout());
  r.at(4 + 0.6, () => r.sfx.respawnRev(APPROACH_TIME, 0.9));
});
music('m-ending', 'The ending: the music fades as the riser climbs to white', WHITE_AT + 3, { speeds: [[0, 161]], hyper: [0, 99], level: (t) => endingAt(Math.max(0, t - 1)).music }, 'reaching 2^53 - 1', (r) => {
  const riser = makeRiser(r.ctx, r.master);
  for (let t = 0; t < WHITE_AT + 2; t += 0.05) {
    const k = endingAt(Math.max(0, t - 1)).riser;
    if (t > 1.2 && k <= 0) {
      r.at(t, () => setRiser(riser, 0, r.ctx.currentTime));
      break;
    }
    r.at(t, () => setRiser(riser, k, r.ctx.currentTime));
  }
});
music('m-voice', 'After the ending: the voice over the music at its low level', 26, { speeds: [[0, n(2)]], level: () => VOICE_MUSIC }, 'the curve after the ending', (r) => line(r, ENDING_VOICE_URL, 1, true));
music('m-whisper', 'The whisper over the city (a line)', 14, { speeds: [[0, n(50)]] }, 'all through play', (r) => line(r, 'whisper/l002.m4a', 2));
music('m-whisper-h', 'The whisper over hyperspace (a line)', 14, { speeds: [[0, 161]], hyper: [0, 99] }, 'all through play', (r) => line(r, 'whisper/l002.m4a', 2, false, true));

// The riders in the city.
const C = 'The riders, in the city';
add(C, 'lane', 'Lane change (a blip of throttle)', 0.5, sfxAt((s) => s.lane(50)), 'laneChange');
add(C, 'blocked', 'Blocked steer, or the road’s edge (a touch of brakes)', 0.5, sfxAt((s) => s.blocked(50)), 'blocked, edgeBump');
add(C, 'up', 'Speed up (the number rises)', 0.8, sfxAt((s) => s.transform(true, 50)), 'transform, up');
add(C, 'down', 'Speed down (the number falls)', 0.8, sfxAt((s) => s.transform(false, 50)), 'transform, down');
add(C, 'up-1e9', 'Speed up at a billion', 0.8, sfxAt((s) => s.transform(true, 1e9)), 'transform, up');
add(C, 'jump', 'Off a ramp (+1)', 0.8, sfxAt((s) => s.jump()), 'jump; respawn; the first leap');
add(C, 'whoosh', 'A lone rider’s trick in the air', 1.2, sfxAt((s) => s.whoosh(0.9)), 'jump, a lone bike');
add(C, 'land', 'Touchdown (the bigger jump)', 0.8, sfxAt((s) => s.land(1)), 'land');
add(C, 'land0', 'Touchdown (the new 2 landed; the first leap)', 0.8, sfxAt((s) => s.land()), 'landed');
add(C, 'near', 'A near miss', 0.6, sfxAt((s) => s.nearMiss()), 'nearMiss');
add(C, 'bridge', 'A drawbridge leap (off, then landing)', 2, (r, t0) => {
  r.at(t0, () => { r.sfx.jump(); r.sfx.whoosh(0.9); });
  r.at(t0 + 1, () => r.sfx.land(1));
}, 'View.onBridgeLeap');
add(C, 'smash-s', 'Smash, a small obstacle (a 2)', 1.2, sfxAt((s) => s.smash(0.6)), 'smash');
add(C, 'smash-m', 'Smash, a middling one', 1.4, sfxAt((s) => s.smash(1.45)), 'smash');
add(C, 'smash-l', 'Smash, the biggest', 1.6, sfxAt((s) => s.smash(2.64)), 'smash');
add(C, 'bomp', 'A cone (“bomp”)', 0.6, sfxAt((s) => s.bomp()), 'smash, a cone');
add(C, 'market', 'A market stall', 1, sfxAt((s) => s.marketSmash()), 'smash, a market’s cone');
add(C, 'burn', 'Burnt through (a phase bike or later)', 1, sfxAt((s) => s.burnThrough(1.4)), 'smash, burnt through');
add(C, 'wall1', 'A wall down (one part left)', 1.6, sfxAt((s) => s.wallDown(1)), 'wallCleared');
add(C, 'wall9', 'A wall down (nine parts)', 1.8, sfxAt((s) => s.wallDown(9)), 'wallCleared');
add(C, 'hit', 'A hit, no bike lost', 1, sfxAt((s) => s.hit(false)), 'hit');
add(C, 'hit-lost', 'A hit, a bike lost', 1.2, sfxAt((s) => s.hit(true)), 'hit, lostBike');
add(C, 'fork', 'Bikes lost at a fork (Ed’s pick: Distant)', 1.4, sfxAt((s) => s.forkLoss(-1, 2, FORK_TAKE)), 'forcedOff at a fork');
add(C, 'squeeze', 'Squeezed over by the narrowing road (new: was silent)', 0.5, sfxAt((s) => s.blocked(50)), 'squeeze');
add(C, 'offedge', 'A bike left off the edge of the narrowing road (new: was silent)', 1.2, sfxAt((s) => s.hit(true)), 'forcedOff, not at a fork');
add(C, 'wipeout', 'Wipeout', 2.4, sfxAt((s) => s.wipeout()), 'crash');
add(C, 'respawn', 'The new 2 rides in (its long rev)', APPROACH_TIME + 1.8, sfxAt((s) => s.respawnRev(APPROACH_TIME, 0.9)), 'after a wipeout');

// The riders as light, in hyperspace.
const L = 'The riders, as light (hyperspace)';
add(L, 'laneL', 'Lane change', 0.4, sfxAt((s) => s.laneLight(1)), 'laneChange');
add(L, 'blockedL', 'Blocked steer', 0.4, sfxAt((s) => s.blockedLight()), 'blocked, edgeBump');
add(L, 'upL', 'Swipe up (data burst)', 0.5, sfxAt((s) => s.transform(true, 1e10, true)), 'transform, up');
add(L, 'downL', 'Swipe down', 0.5, sfxAt((s) => s.transform(false, 1e10, true)), 'transform, down');
add(L, 'jumpL', 'Through an arch (+1, and the ring’s chime)', 1, sfxAt((s) => { s.jumpLight(); s.ringGate(); }), 'jump through a ring row');
add(L, 'landL', 'Touchdown', 0.6, sfxAt((s) => s.landLight(1)), 'land');
add(L, 'whooshL', 'A trick in the air', 0.9, sfxAt((s) => s.whooshLight(0.9)), 'jump, a lone bike');
add(L, 'nearL', 'A near miss', 0.4, sfxAt((s) => s.nearMissLight()), 'nearMiss');
add(L, 'oblit', 'Obliterating a block (a swipe)', 1.2, sfxAt((s) => s.obliterate(0.6)), 'smash');
add(L, 'pole-pack', 'Into a pole, no bike lost', 1.2, sfxAt((s) => s.poleCrash('pack')), 'hit on a pole');
add(L, 'pole-bike', 'Into a pole, a bike lost (Ed’s 7b)', 1.2, sfxAt((s) => s.poleCrash('bike')), 'hit on a pole, lostBike');
add(L, 'pole-wipe', 'Wipeout on a pole (Ed’s 7)', 2, sfxAt((s) => s.poleCrash('wipeout')), 'crash');
add(L, 'split', 'Bikes lost at a split (Ed’s pick: Low shimmer)', 1.4, sfxAt((s) => s.splitLoss(1, 2, SPLIT_TAKE)), 'forcedOff at a split');

// The world around.
const W = 'The world around';
add(W, 'foot-s', 'A walker’s footfall, near (30 m)', 1.6, sfxAt((s) => s.footfall(0.25, 30)), 'View.onFootfall');
add(W, 'foot-g', 'A giant’s footfall, near (40 m)', 2.6, sfxAt((s) => s.footfall(1, 40)), 'View.onFootfall');
add(W, 'foot-far', 'A giant’s footfall, far (300 m)', 2.6, sfxAt((s) => s.footfall(1, 300)), 'View.onFootfall');
add(W, 'lift', 'A mech’s foot lifting, near', 0.8, sfxAt((s) => s.footLift(1)), 'lift');
add(W, 'thunder-far', 'Thunder, far', 4, sfxAt((s) => s.thunder(0.3)), 'Sky.onThunder');
add(W, 'thunder', 'Thunder, near', 4, sfxAt((s) => s.thunder(1)), 'Sky.onThunder');
add(W, 'air', 'A market’s air (at its loudest)', 4, sfxAt((s) => s.quietly(0.55, () => s.marketAirNow(4))), 'riding through a market');

// The fights between machines.
const F = 'Fights between machines (Weapons of war)';
const fightItem = (id: string, label: string, seconds: number, steps: [number, FightSound, 'tank' | 'mech', number][], d: number) =>
  add(F, id, label, seconds, (r, t0) => {
    for (const [at, type, machine, chest] of steps) r.at(t0 + at, () => fight(r, type, machine, chest, d));
  }, 'Duels.onEvent');
for (const [d, where] of [[30, 'near (30 m)'], [220, 'far (220 m)']] as const) {
  fightItem(`shell-${d}`, `A tank’s shell and its hit, ${where}`, 3, [[0, 'shell', 'tank', 2], [0.05, 'shellHit', 'tank', 2]], d);
  fightItem(`rocket-${d}`, `A rocket salvo, ${where}`, 3, [0, 0.12, 0.24].flatMap((t): [number, FightSound, 'tank' | 'mech', number][] => [[t, 'rocket', 'mech', 14], [t + 0.4, 'rocketHit', 'mech', 14]]), d);
  fightItem(`laser-${d}`, `A laser and its sizzle, ${where}`, 2, [[0, 'laser', 'mech', 12], [0.02, 'laserHit', 'mech', 12]], d);
  fightItem(`bolts-${d}`, `A burst of bolts, ${where}`, 2, [[0, 'burst', 'mech', 10], ...[0, 0.06, 0.12, 0.18, 0.24, 0.3].flatMap((t): [number, FightSound, 'tank' | 'mech', number][] => [[t, 'bolt', 'mech', 10], [t + 0.03, 'boltHit', 'mech', 10]])], d);
  fightItem(`blow-${d}`, `A blow, then a block, ${where}`, 2.5, [[0, 'blow', 'mech', 16], [1, 'block', 'mech', 16]], d);
}
fightItem('aim', 'Guns turning to aim, near', 1.2, [[0, 'aim', 'mech', 12]], 30);
fightItem('jolt', 'A machine jolted by a hit, near', 1.5, [[0, 'jolt', 'mech', 12]], 30);

// --- Proposals: before and after ------------------------------------------------------------------------------------------
// (the review's changes to sounds Ed has heard and chosen: nothing in the game changes until he picks; docs/SOUND-REVIEW.md)
const P = 'Proposals: before and after';
const pair = (name: string, why: string, seconds: number, before: Item['play'], after: Item['play']) => {
  items.push({ id: `${name}-before`, group: P, label: why, seconds, play: before, pair: { name, side: 'before' }, when: 'as now' });
  items.push({ id: `${name}-after`, group: P, label: '', seconds, play: after, pair: { name, side: 'after' }, when: 'proposed' });
};
/** run `fn` with the fights' own path (GameAudio's master, in front of the world's dip) at `gain` */
const fightsAt = (gain: number, fn: (r: Rig, t0: number) => void) => (r: Rig, t0: number) => {
  if (gain !== 1) {
    const g = r.ctx.createGain();
    g.gain.value = gain;
    g.connect(r.master);
    r.sfx.front = g;
  }
  fn(r, t0);
};
const nearHeavy = (r: Rig, t0: number) => {
  for (const [at, type, machine, chest] of [[0, 'shell', 'tank', 2], [0.05, 'shellHit', 'tank', 2], [1.2, 'rocket', 'mech', 14], [1.6, 'rocketHit', 'mech', 14], [1.72, 'rocketHit', 'mech', 14], [1.84, 'rocketHit', 'mech', 14]] as [number, FightSound, 'tank' | 'mech', number][]) {
    r.at(t0 + at, () => fight(r, type, machine, chest, 30));
  }
};
pair('fights', 'A. Near shells and rockets 6 dB down (the limiter took up to 10 dB off them)', 4, fightsAt(1, nearHeavy), fightsAt(0.5, nearHeavy));
pair('near', 'B. The near miss 18 dB up in the city, 12 in hyperspace (it was 33 LU under the music)', 1.4, (r, t0) => {
  r.at(t0, () => r.sfx.nearMiss());
  r.at(t0 + 0.7, () => r.sfx.nearMissLight());
}, (r, t0) => {
  r.at(t0, () => r.sfx.quietly(8, () => r.sfx.nearMiss()));
  r.at(t0 + 0.7, () => r.sfx.quietly(4, () => r.sfx.nearMissLight()));
});
pair('lane', 'C. Lane change and blocked steer 6 dB up (0.3 of the full rev to 0.6)', 1.6, (r, t0) => {
  for (const [at, f] of [[0, (s: Sfx) => s.lane(50)], [0.4, (s: Sfx) => s.lane(50)], [0.8, (s: Sfx) => s.blocked(50)], [1.2, (s: Sfx) => s.laneLight(1)]] as const) r.at(t0 + at, () => f(r.sfx));
}, (r, t0) => {
  for (const [at, f] of [[0, (s: Sfx) => s.lane(50)], [0.4, (s: Sfx) => s.lane(50)], [0.8, (s: Sfx) => s.blocked(50)], [1.2, (s: Sfx) => s.laneLight(1)]] as const) r.at(t0 + at, () => r.sfx.quietly(2, () => f(r.sfx)));
});
/** run `fn` with each smash's take pitched up to `cents` either way */
const smashCents = (cents: number) => (r: Rig, t0: number) => {
  // (the cents are read as each smash is laid, on the render's clock: set and put back around each)
  [0, 0.35, 0.7, 1.05, 1.4, 1.75].forEach((at) => r.at(t0 + at, () => {
    SFX_VARIATION.smashCents = cents;
    try {
      r.sfx.smash(1.45);
    } finally {
      SFX_VARIATION.smashCents = 0;
    }
  }));
};
pair('smash', 'E. Six smashes of one size in a row: each take pitched up to 60 cents either way (now two takes come round in turn)', 3, smashCents(0), smashCents(60));
items.push({ id: 'voice-before', group: P, label: 'D. The ending’s voice at 0.3, not 0.5 (it drove the limiter 2 to 4 dB over the low music)', seconds: 24, music: true, pair: { name: 'voice', side: 'before' }, when: 'as now',
  play: (r) => { playMusic(r, 24, { speeds: [[0, n(2)]], level: () => VOICE_MUSIC }); return line(r, ENDING_VOICE_URL, 1, true); } });
items.push({ id: 'voice-after', group: P, label: '', seconds: 24, music: true, pair: { name: 'voice', side: 'after' }, when: 'proposed',
  play: (r) => { playMusic(r, 24, { speeds: [[0, n(2)]], level: () => VOICE_MUSIC }); return line(r, ENDING_VOICE_URL, 1, true, false, 0.3); } });

// --- Rendering, measuring, playing -------------------------------------------------------------------------------------

export interface Measure {
  id: string;
  group: string;
  label: string;
  bed: Bed;
  /** dBFS: the master before the limiter, and as it leaves */
  peakIn: number;
  peakOut: number;
  /** dB the limiter took off at most (over 50 ms) */
  limiter: number;
  /** LUFS, as it leaves: the loudest 400 ms, the loudest 3 s, integrated */
  momentary: number;
  short: number;
  integrated: number;
  /** over a bed: the sound's loudest 400 ms alone against the music's integrated loudness alone (LU): above 0 it stands over the music, below -10 it is easily lost */
  overBed?: number;
  /** samples over full scale before the limiter */
  overs: number;
}

const rendered = new Map<string, { buffer: AudioBuffer; measure: Measure }>();

/** a bed alone, as an item (to measure the music the sounds are set against) */
function bedItem(bed: Bed): Item {
  const [v, hyper] = BED_SPEED[bed as Exclude<Bed, 'none'>];
  return { id: `bed-${bed}`, group: M, label: BEDS[bed], seconds: 8, music: true, play: (r) => void playMusic(r, 8, { speeds: [[0, v]], hyper: hyper ? [0, 999] : undefined }) };
}

/** the game's rendered takes (smashes, walls, poles, footfalls, fights, the market), as play has them */
let takesReady: Promise<void> | null = null;

async function render(item: Item, bed: Bed): Promise<{ buffer: AudioBuffer; measure: Measure }> {
  await (takesReady ??= prepareSfxTakes('batches'));
  const key = `${item.id}|${item.music ? 'none' : bed}`;
  const had = rendered.get(key);
  if (had) return had;
  const over = !item.music && bed !== 'none';
  const t0 = over ? OVER_AT : 0.05;
  const seconds = over ? Math.max(OVER_AT + item.seconds + 1, 8) : item.seconds + 0.1;
  const r = rig(seconds);
  if (over) {
    const [v, hyper] = BED_SPEED[bed as Exclude<Bed, 'none'>];
    playMusic(r, seconds, { speeds: [[0, v]], hyper: hyper ? [0, 999] : undefined });
  }
  await item.play(r, t0);
  const buffer = await r.ctx.startRendering();
  const ch = (i: number) => buffer.getChannelData(i);
  const out = [ch(0), ch(1)];
  const into = [ch(2), ch(3)];
  const l = loudness(out, RATE);
  let overs = 0;
  for (const c of into) for (let i = 0; i < c.length; i++) if (Math.abs(c[i]) > 1) overs++;
  let peakIn = 0;
  for (const c of into) for (let i = 0; i < c.length; i++) peakIn = Math.max(peakIn, Math.abs(c[i]));
  const measure: Measure = {
    id: item.id, group: item.group, label: item.label, bed: item.music ? 'none' : bed,
    peakIn: 20 * Math.log10(Math.max(1e-9, peakIn)), peakOut: l.peak, limiter: gainReduction(into, out, RATE),
    momentary: l.momentaryMax, short: l.shortMax, integrated: l.integrated, overs,
  };
  if (over) {
    // (the sound alone, its loudest 400 ms, against the music alone, integrated: how far it stands over or under it)
    const alone = (await render(item, 'none')).measure.momentary;
    const music = (await render(bedItem(bed), 'none')).measure.integrated;
    measure.overBed = alone - music;
  }
  const kept = r.ctx.createBuffer(2, buffer.length, RATE);
  kept.copyToChannel(out[0], 0);
  kept.copyToChannel(out[1], 1);
  const result = { buffer: kept, measure };
  rendered.set(key, result);
  return result;
}

let live: AudioContext | null = null;
let playing: AudioBufferSourceNode | null = null;
function hear(buffer: AudioBuffer): void {
  live ??= new AudioContext();
  void live.resume();
  playing?.stop();
  const src = live.createBufferSource();
  src.buffer = buffer;
  src.connect(live.destination);
  src.start();
  playing = src;
}

// --- The page -----------------------------------------------------------------------------------------------------------

let bed: Bed = 'none';
const fmt = (x: number | undefined, d = 1) => (x === undefined || !isFinite(x) ? '–' : x.toFixed(d));

function cells(row: HTMLElement, m: Measure): void {
  const set = (k: string, v: string, warn = false) => {
    const c = row.querySelector<HTMLElement>(`[data-k=${k}]`);
    if (c) {
      c.textContent = v;
      c.classList.toggle('warn', warn);
    }
  };
  const db = (x: number) => (x > 0 ? '+' : '') + fmt(x);
  set('peak', `${db(m.peakIn)} → ${db(m.peakOut)}`, m.peakIn > 0);
  set('lim', m.limiter > 0.5 ? `−${fmt(m.limiter)}` : '·', m.limiter > 3);
  set('mom', fmt(m.momentary));
  set('short', fmt(m.short));
  set('int', fmt(m.integrated));
  set('bed', m.overBed === undefined ? '' : `${m.overBed >= 0 ? '+' : ''}${fmt(m.overBed)}`);
}

function row(item: Item): HTMLElement {
  const tr = document.createElement('tr');
  tr.innerHTML = `<td><button class=play aria-label="Play">▶</button></td><td><b></b><small></small></td><td data-k=peak></td><td data-k=lim></td><td data-k=mom></td><td data-k=short></td><td data-k=int></td><td data-k=bed></td>`;
  tr.querySelector('b')!.textContent = item.label;
  tr.querySelector('small')!.textContent = item.when ?? '';
  if (item.pair) tr.classList.add(item.pair.side);
  const button = tr.querySelector('button')!;
  button.onclick = async () => {
    button.textContent = '…';
    try {
      const { buffer, measure } = await render(item, bed);
      cells(tr, measure);
      hear(buffer);
    } finally {
      button.textContent = '▶';
    }
  };
  (tr as HTMLElement & { item?: Item }).item = item;
  return tr;
}

const HEAD = '<tr><th></th><th>Sound</th><th title="dBFS: before the limiter → as it leaves">Peak dBFS</th><th title="the most the master limiter took off, dB">Limiter</th><th title="LUFS: the loudest 400 ms">Loudest moment</th><th title="LUFS: the loudest 3 s">Loudest 3 s</th><th title="LUFS, gated">Integrated</th><th title="LU: the sound’s loudest moment alone against the music’s integrated loudness (above 0 it stands over the music; under −10 it is easily lost)">Against the music</th></tr>';

function build(): void {
  const root = document.getElementById('groups')!;
  const groups = [...new Set(items.map((i) => i.group))].sort((a, b) => (a === P ? -1 : b === P ? 1 : 0));
  for (const g of groups) {
    const sec = document.createElement('section');
    sec.className = 'card';
    sec.innerHTML = `<h2></h2><div class=scroll><table><thead>${HEAD}</thead><tbody></tbody></table></div>`;
    sec.querySelector('h2')!.textContent = g;
    const body = sec.querySelector('tbody')!;
    for (const it of items.filter((i) => i.group === g)) body.append(row(it));
    root.append(sec);
  }
  const bedRow = document.getElementById('bedRow')!;
  for (const [k, label] of Object.entries(BEDS) as [Bed, string][]) {
    const b = document.createElement('button');
    b.textContent = label;
    b.setAttribute('aria-pressed', String(k === bed));
    b.onclick = () => {
      bed = k;
      bedRow.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      for (const tr of document.querySelectorAll<HTMLElement & { item?: Item }>('tbody tr')) {
        const it = tr.item;
        if (!it || it.music) continue;
        const m = rendered.get(`${it.id}|${bed}`)?.measure;
        if (m) cells(tr, m);
        else tr.querySelectorAll('[data-k]').forEach((c) => (c.textContent = ''));
      }
    };
    bedRow.append(b);
  }
  document.getElementById('measure')!.onclick = async (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    b.disabled = true;
    const all = [...document.querySelectorAll<HTMLElement & { item?: Item }>('tbody tr')];
    let done = 0;
    for (const tr of all) {
      if (!tr.item) continue;
      cells(tr, (await render(tr.item, bed)).measure);
      b.textContent = `Measuring… ${++done} of ${all.length}`;
    }
    b.textContent = 'Measure everything again';
    b.disabled = false;
  };
}

/** For scripts/sound-review.cjs: every item measured alone, and the sounds over each bed asked for. */
async function measureAll(beds: Bed[] = ['none']): Promise<Measure[]> {
  const out: Measure[] = [];
  for (const b of beds) for (const it of items) if (b === 'none' || !it.music) out.push((await render(it, b)).measure);
  return out;
}

/** For scripts: one item's render as it leaves (stereo), to save as a file. */
async function clip(id: string, b: Bed = 'none'): Promise<{ rate: number; left: number[]; right: number[] }> {
  const it = items.find((i) => i.id === id);
  if (!it) throw new Error(`no item ${id}`);
  const { buffer } = await render(it, b);
  return { rate: RATE, left: Array.from(buffer.getChannelData(0)), right: Array.from(buffer.getChannelData(1)) };
}

(window as unknown as { soundLab: unknown }).soundLab = { measureAll, clip, items: () => items.map(({ id, group, label }) => ({ id, group, label })) };
build();
