/**
 * The pause screen's debug text (Ed, 2026-12-06: "put enough debug information on the pause page such that
 * you can debug things"), copied by the pause screen's small "debug" button (Ed, 2026-12-07; not shown on
 * the screen) to paste into a message: where it was paused, what was around, how the machine was coping,
 * and a replay code that recreates the exact spot (src/replay.ts).
 *
 * What is shown, and why:
 * - the run: build, seed, distance, step, number, peak, the bikes (a jumped bike starred), speed, riding or
 *   in a wipeout, respawns: what the rules were doing;
 * - the road: its lanes and the widest it can be, its level, what changes next (a fork and where it goes,
 *   a narrowing or widening, a ramp up or down), a river or bridge: most visual bugs are about the road;
 * - the nearest things ahead: distance, lane, prime, size class and the drawn kind: so a glitch on an
 *   obstacle can be named;
 * - the camera: follow, moods and big moves, angle of view: camera bugs are the next most common;
 * - the machine: quality step, pixel ratio, screen size, graphics chip, browser, system and kind of device
 *   (touch or mouse), frame rate and the worst frame of
 *   the last few seconds: so a slow or broken phone can be told from a bug in the game;
 * - the palette and mode, and any slider or setting changed from its default (look, cinematic, tuning);
 * - the replay code, its length and whether it can recreate the run, or why not.
 */
import { footDistance, roadAt, type SimState } from './sim/sim';
import { classForLevel, hugeKind } from './sim/sizeClasses';
import { paletteBlend } from './render/colors';
import { pickVariant } from './render/obstacleCatalogue';
import { bridgeKind, type Crossing } from './render/rivers';

declare const __BUILD__: string;
export const BUILD = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';

/** Everything the debug text reads that is not in the rules' state. */
export interface DebugContext {
  mode: string;
  tutorialStage: string | null;
  /** the camera as drawn last (from the view's cameraReport) */
  camera?: { fov: number; moods: Record<string, number>; moves: Record<string, number> };
  follow: number;
  quality: number;
  pixelRatio: number;
  gpu: string;
  /** the browser, system and kind of device (src/deviceInfo.ts) */
  device?: string;
  /** frames a second over the last few seconds, and the longest frame in that time (ms) */
  fps: number;
  worstMs: number;
  crossings: readonly Crossing[];
  /** settings changed from their defaults, as "name value" */
  changed: string[];
  /** the obstacle mix's line (src/obstacleMix.ts debugLine): its named set, or custom, and its options */
  mix?: string;
  /** the cruise bot's line (?cruise; src/cruise.ts): the speed wanted and ridden, the number, what it is doing */
  cruise?: string;
  /** the replay code, or null with the reason it cannot replay */
  replay: { code: string; inputs: number } | { off: string; code?: string };
  /** an address that starts a run near here (when there is no replay) */
  near: string;
  /** after a ?replay=, whether the state it arrived at matches the one recorded */
  replayCheck?: boolean | null;
  /** the load profile's lines (src/loadProfile.ts): this load's summary, and the last load's before this page */
  load?: string[];
}

const m = (x: number) => `${Math.round(x)} m`;
const f2 = (x: number) => (Math.round(x * 100) / 100).toString();

function sup(e: number): string {
  return e === 1 ? '' : String(e).replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]);
}

/** The lines of the debug text, top to bottom. */
export function debugLines(s: SimState, c: DebugContext): string[] {
  const lines: string[] = [];
  const bikes = s.factors.map((b) => `${b.p}${sup(b.e)}${b.jumpedFrom ? '*' : ''}`).join(' ');
  const life = s.alive ? (s.leap > 0 ? 'leaping' : 'riding') : `wipeout, new 2 in ${s.respawnIn.toFixed(1)} s`;
  lines.push(
    [
      `Night Factor ${BUILD}`, `seed ${s.seed}`, m(s.dist), `t ${s.time.toFixed(1)} s`, `on ${s.score}`, `peak ${s.peak}`,
      bikes ? `bikes ${bikes}` : 'no bikes', `lead lane ${s.lead}${s.facing > 0 ? '→' : '←'}`, `${s.speed.toFixed(1)} m/s`,
      life, `respawns ${s.respawns}`,
    ].join(' · '),
  );
  lines.push(roadLine(s, c.crossings));
  lines.push(aheadLine(s));
  const cam = c.camera;
  const moods = cam ? Object.entries(cam.moods).filter(([, w]) => w > 0.05).map(([k, w]) => `${k} ${f2(w)}`) : [];
  const moves = cam ? Object.entries(cam.moves).filter(([, w]) => w > 0.05).map(([k, w]) => `${k} ${f2(w)}`) : [];
  lines.push(
    [
      `camera follow ${f2(c.follow)}`, moods.length ? `mood ${moods.join(' ')}` : 'mood none', ...(moves.length ? [`moves ${moves.join(' ')}`] : []),
      cam ? `fov ${cam.fov.toFixed(1)}` : '',
      `quality ${c.quality}`, `px ${f2(c.pixelRatio)}`, `${innerWidth}×${innerHeight}`, c.gpu, c.device ?? '',
      `${c.fps.toFixed(0)} fps, worst ${c.worstMs.toFixed(0)} ms`,
    ].filter(Boolean).join(' · '),
  );
  const blend = paletteBlend();
  const palette = blend.w > 0.001 ? `${blend.from.id}→${blend.to.id} ${blend.w.toFixed(2)}` : blend.from.id;
  lines.push(
    [`palette ${palette}`, c.tutorialStage ? `tutorial ${c.tutorialStage}` : c.mode, c.changed.length ? `changed: ${c.changed.join(', ')}` : 'settings default']
      .join(' · '),
  );
  if (c.mix) lines.push(c.mix);
  if (c.cruise) lines.push(c.cruise);
  if (!('off' in c.replay)) {
    const check = c.replayCheck === true ? ' · replayed: same state' : c.replayCheck === false ? ' · replayed: STATE DIFFERS' : '';
    lines.push(`replay (${c.replay.inputs} inputs, ${c.replay.code.replace(/\s/g, '').length} characters)${check}:`);
    lines.push(c.replay.code);
  } else {
    lines.push(`no replay (${c.replay.off}) · near here: ${c.near}`);
  }
  if (c.load) lines.push(...c.load);
  return lines;
}

/** The road: lanes, level, what changes next, a fork, a river. */
function roadLine(s: SimState, crossings: readonly Crossing[]): string {
  const here = roadAt(s, s.dist);
  const parts = [`road lanes ${here.left}–${here.right} of ${s.corridorLeft}–${s.corridorRight}`, `level ${here.level}`];
  const next = s.road.find((r) => r.d > s.dist);
  if (next) {
    const what = next.level !== here.level ? `level ${here.level}→${next.level}` : `lanes ${next.left}–${next.right}`;
    parts.push(`${what} in ${m(next.d - s.dist)}`);
  }
  if (s.fork) {
    const f = s.fork;
    parts.push(`fork in ${m(f.d - s.dist)}: left ${f.left}–${f.boundary}, right ${f.boundary + 1}–${f.right}, ${f.ramp} ramps to level ${f.rampTo}, merge ${m(f.joinD - f.d)} after`);
  } else parts.push(`next fork planned at ${m(s.nextForkD)}`);
  const c = crossings.find((x) => x.end > s.dist - 20);
  if (c) parts.push(c.start <= s.dist ? `on ${bridgeKind(c) === 'drawbridge' ? 'an open drawbridge' : `a ${bridgeKind(c)} bridge`}, ${m(c.end - s.dist)} to the far quay` : `river (${bridgeKind(c)}) in ${m(c.start - s.dist)}`);
  // A mech's foot ahead that has yet to move (tuning.mechStomp, mechLift): where, and in how far it moves.
  const foot = s.obstacles.filter((o) => o.foot && !o.foot.done && o.foot.lane === o.lane && o.d > s.dist).sort((a, b) => a.d - b.d)[0];
  if (foot) parts.push(`${foot.foot!.kind === 'stomp' ? 'a mech stomps lane' : 'a mech lifts off lane'} ${foot.lane} in ${m(Math.max(0, foot.d - s.dist - footDistance(s.speed)))}`);
  const strip = s.hyperspace.find((x) => x.to > s.dist);
  if (strip) {
    const end = strip.to === Infinity ? 'its end not placed' : `ends in ${m(strip.to - s.dist)}`;
    parts.push(strip.from <= s.dist ? `in hyperspace, ${end}` : `hyperspace in ${m(strip.from - s.dist)}`);
  }
  return parts.join(' · ');
}

/** The nearest few things ahead: distance, lane, prime, size class, drawn kind. */
function aheadLine(s: SimState): string {
  const ahead = s.obstacles
    .filter((o) => o.d > s.dist - 4 && !(o.pair !== undefined && o.pairLane !== undefined && o.pairLane < o.lane) && !(o.trio && o.trio[0] !== o.id))
    .sort((a, b) => a.d - b.d)
    .slice(0, 4)
    .map((o) => {
      const two = o.pair !== undefined;
      const three = !!o.trio;
      const machine = o.kind === 'industry' || o.kind === 'war' || o.kind === 'titan' || o.kind === 'colossus';
      const cls = o.cls ?? (machine ? o.kind : classForLevel(o.level));
      const lane = three && o.trioLanes ? `lanes ${o.trioLanes[0]}–${o.trioLanes[o.trioLanes.length - 1]}` : two ? `lanes ${o.lane}–${o.pairLane}` : `lane ${Math.round(o.lane * 10) / 10}`;
      let what: string;
      if (o.kind === 'pole') what = 'pole (hyperspace)';
      else if (o.kind === 'rider') what = `rider ${o.level}`;
      else if (o.kind === 'traffic') {
        // A running car (tuning.carTraffic): its speed, and a lane change under way (indicating, or crossing).
        const to = o.targetLane !== o.lane ? (o.signal > 0 ? ` indicating to ${o.targetLane}` : ` crossing to ${o.targetLane}`) : '';
        what = `${o.level} car running ${Math.round(o.v)} m/s${to}`;
      }
      else if (o.wall !== undefined) what = `wall #${o.wall} of ${o.level}`;
      else {
        const p = pickVariant(o.level, o.id, three ? (o.trio!.length as 3 | 4) : two ? 2 : 1, o.kind, three && !!o.arch, three || two ? o.slant : undefined, o.cls, o.stage, two && !!o.stands);
        const kind = three && o.mech ? 'mech-arch-3' : p ? p.variant.id : (cls === 'huge' || cls === 'industry') && !two && !three ? hugeKind(o.level) : o.kind;
        // (A piece across three or more lanes names each lane's prime: an arch's middle is its open passage, and a lane smashed away shows '?'.)
        const levelOf = (id: number | undefined) => (id === undefined ? '?' : s.obstacles.find((x) => x.id === id)?.level ?? '?');
        const rest = (o.trio ?? []).slice(1).map((id, i) => (i === 0 && o.arch ? 'arch' : levelOf(id)));
        what = `${three ? [o.level, ...rest].join('·') : o.level} ${cls}${kind === cls ? '' : ` ${kind}`}`;
      }
      return `${m(o.d - s.dist)} ${lane} ${what} #${o.id}`;
    });
  const ramp = s.ramps.find((r) => r.d > s.dist);
  if (ramp) ahead.push(`${ramp.ring ? 'rings' : 'ramp'} ${m(ramp.d - s.dist)} lane ${ramp.lane}`);
  return ahead.length ? `ahead: ${ahead.join(' · ')}` : 'ahead: nothing';
}

/** The settings in `now` that differ from `base`, as "prefix.key value" (nested objects one level down). */
export function changedSettings(prefix: string, base: Record<string, unknown>, now: Record<string, unknown>, skip: readonly string[] = []): string[] {
  const out: string[] = [];
  for (const key of Object.keys(base)) {
    if (skip.includes(key)) continue;
    const a = base[key];
    const b = now[key];
    if (a && typeof a === 'object' && b && typeof b === 'object') {
      out.push(...changedSettings(`${prefix}.${key}`, a as Record<string, unknown>, b as Record<string, unknown>));
    } else if (a !== b && (typeof a === 'number' || typeof a === 'boolean' || typeof a === 'string')) {
      out.push(`${prefix}.${key} ${typeof b === 'number' ? f2(b) : String(b)}`);
    }
  }
  return out;
}

/** A plain copy of the settings, numbers, flags and words only, to compare against later. */
/**
 * The rules settings that stop a run having a replay code: any changed from the build's defaults but the starting
 * number and road width (recorded in the code) and the puzzle field's switch (recorded in the code too: #287 made it
 * on for everyone, and while it counted as a change no run had a replay; the coordinator, 2026-12-09).
 */
export function replayBlockers(defaults: Record<string, unknown>, now: Record<string, unknown>): string[] {
  // (the obstacle-mix options are in the code too, from replay rules 6: src/obstacleMix.ts; bigVariety only as on or off)
  const out = changedSettings('', defaults, now, ['startScore', 'laneCount', 'hyperspacePuzzle', 'hyperspaceArches', ...MIX_KEYS]);
  if (now.bigVariety !== 0 && now.bigVariety !== 1) out.push(`.bigVariety ${String(now.bigVariety)}`);
  return out;
}

/** The tuning the obstacle-mix options set (src/obstacleMix.ts): listed on their own line, not as settings changed. */
export const MIX_KEYS = ['overLevelChance', 'spreadChance', 'overLevelReach', 'spreadTop', 'minLanes', 'maxLanes', 'bigVariety', 'stages', 'stageFrom', 'midShare', 'coneEvery', 'marketEvery'] as const;

/**
 * The build's defaults as a player gets them, taken before the page sets them: the puzzle field on for everyone, and
 * with it hyperspace's lanes at the city's width (look.ribbonWidth 1). So a default run's debug text lists nothing
 * as changed, while `?puzzle=0` or a `?ribbonwidth=` still shows.
 */
export function buildDefaults(defaults: { tuning: Record<string, unknown>; look: Record<string, unknown> }): void {
  defaults.tuning.hyperspacePuzzle = true;
  // (and hyperspace its splits and arches, from rules 23: Ed, 2026-12-13; they go with the puzzle field and the rules a
  // code was made on, so they are in the code, and `?arches=0` spoils the replay itself, main.ts)
  defaults.tuning.hyperspaceArches = true;
  defaults.look.ribbonWidth = 1;
}

export function snapshotSettings<T extends object>(o: T): Record<string, unknown> {
  return JSON.parse(JSON.stringify(o)) as Record<string, unknown>;
}
