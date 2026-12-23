/**
 * The ending (Ed, 2026-12-08: "If you hit the speed limit the ribbon should fade out entirely, the game ends, you
 * just see the Dirichlet spiral get brighter and brighter until the screen is fully white, and the whiteness shrinks
 * to a dot, and the dot starts tracing out the loading screen curve again... and it's the loading screen, and the game
 * starts again"; question 521: the loading screen then says RIEMANN HYPOTHESIS: PROVED! and the high score reads QED).
 *
 * The rules send 'proved' (src/sim/sim.ts) when the number reaches the ceiling; from then on this clock runs the
 * sequence, and main.ts, the view, the HUD and the sound read it each frame. Pure: no DOM, no WebGL, so it is tested
 * (test/ending.test.ts).
 *
 * - **fade** (0 to FADE_S): the ribbon, poles, rings, riders and HUD fade out entirely, leaving the void and the
 *   vortex (the Dirichlet spiral); input has stopped.
 * - **build** (from GLOW_FROM to WHITE_AT): the dots themselves make the white (Ed, 2026-12-08: "make the screen white
 *   by making the dots themselves brighter and brighter until the screen is white"): the vortex fills in where it is
 *   kept thin for the strip, and its streaks brighten, whiten and widen until their light overlaps and fills the screen.
 *   A white wash comes up only over the last WASH_S before WHITE_AT, a safety net so the screen is pure white for the
 *   hand-over whatever the device's glow makes of it (in the city, where there is no vortex, the wash rises from
 *   CITY_WASH_FROM instead). The music fades as a riser climbs.
 * - **white** (WHITE_AT to HANDOVER_AT): held fully white for a moment.
 * - at HANDOVER_AT the loading screen takes over, itself fully white at first: the white shrinks to a single dot at
 *   the centre (index.html, its `intro`), the dot starts tracing ζ(½ + it) and it is the loading screen, saying
 *   RIEMANN HYPOTHESIS: PROVED! where it says LOADING; behind it the game is reset as at a first load, and the usual
 *   hand-over (the city fades in behind the curve, the curve fades, the title card) follows.
 */
import { keptAs } from './levelsOn';

/** seconds over which the ribbon, poles, rings, riders and HUD fade out */
export const FADE_S = 1.6;
/** when the vortex starts to brighten, and how bright it gets (times its usual glow) by WHITE_AT */
export const GLOW_FROM = 0.3;
export const GLOW_MAX = 5;
/** how wide the streaks get (times their usual) by WHITE_AT, overlapping into a field of light */
export const WIDEN_MAX = 8;
/** the white wash: over the last WASH_S seconds before full white over the vortex; from CITY_WASH_FROM in the city */
export const WASH_S = 0.35;
export const CITY_WASH_FROM = 2.2;
export const WHITE_AT = 6.4;
/** when the loading screen takes over (held fully white until then) */
export const HANDOVER_AT = 6.8;
/** seconds the loading screen's white takes to shrink to the dot (index.html, `intro`) */
export const SHRINK_S = 1.8;
/** seconds the PROVED loading screen draws at the least before the city fades in behind it (LOADING's is 1.8) */
export const PROVED_SHOW_S = 7.5;
/** what the loading screen says instead of LOADING */
export const PROVED_WORD = 'RIEMANN HYPOTHESIS: PROVED!';
/** what the high score reads instead of a number, from the ending until the next run begins */
export const QED = 'QED';

export type EndingPhase = 'fade' | 'build' | 'white' | 'handover';

/** What everything shows at one moment of the ending. */
export interface EndingFrame {
  phase: EndingPhase;
  /** how far the ribbon, poles, rings, riders and HUD have faded out (0 to 1; 1 gone) */
  fade: number;
  /** the vortex's streaks' width, times their usual (1 to WIDEN_MAX) */
  widen: number;
  /** the vortex's glow, times its usual (1 to GLOW_MAX) */
  glow: number;
  /** the white wash over the screen (0 to 1; 1 fully white) */
  white: number;
  /** the music's level (1 to 0) and the riser's (0 to 1, cut at full white) */
  music: number;
  riser: number;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const p = clamp01(x);
  return p * p * (3 - 2 * p);
};

/** The ending `t` seconds after the rules sent 'proved'; `vortex` false in the city (no dots to make the white). */
export function endingAt(t: number, vortex = true): EndingFrame {
  const fade = smooth(t / FADE_S);
  // A steady build: the glow climbs faster and faster (as the square of the time), so it never seems to level off.
  const g = clamp01((t - GLOW_FROM) / (WHITE_AT - GLOW_FROM));
  // (rising ever faster, as the cube: a long glow building, then the light pouring in)
  const glow = 1 + (GLOW_MAX - 1) * g * g * g;
  const widen = 1 + (WIDEN_MAX - 1) * g * g * g;
  const washFrom = vortex ? WHITE_AT - WASH_S : CITY_WASH_FROM;
  const w = clamp01((t - washFrom) / (WHITE_AT - washFrom));
  const white = vortex ? smooth(w) : Math.pow(w, 2.6);
  const music = 1 - smooth((t - 0.5) / (WHITE_AT - 1.5));
  const riser = t >= WHITE_AT ? 0 : smooth((t - GLOW_FROM) / (WHITE_AT - GLOW_FROM));
  const phase: EndingPhase = t < FADE_S ? 'fade' : t < WHITE_AT ? 'build' : t < HANDOVER_AT ? 'white' : 'handover';
  return { phase, fade, widen, glow, white, music, riser };
}

/**
 * The ending's clock, run by main.ts in real (screen) time, not game time: a hit-stop or slow motion does not hold
 * it. `begin` on 'proved'; `advance` each frame returns the frame, and `handover` is true on the one frame the
 * loading screen should take over (and the game be reset behind it).
 */
export class Ending {
  /** seconds since 'proved', or -1 when there is no ending under way */
  t = -1;
  private handed = false;

  get running(): boolean {
    return this.t >= 0;
  }

  begin(): void {
    if (this.running) return;
    this.t = 0;
    this.handed = false;
  }

  advance(dt: number, vortex = true): EndingFrame & { handover: boolean } {
    if (!this.running) return { ...endingAt(0), fade: 0, widen: 1, glow: 1, white: 0, music: 1, riser: 0, handover: false };
    this.t += Math.max(0, dt);
    const f = endingAt(this.t, vortex);
    const handover = !this.handed && this.t >= HANDOVER_AT;
    if (handover) this.handed = true;
    return { ...f, handover };
  }

  /** The new run is under way (after the hand-over): the ending is over. */
  finish(): void {
    this.t = -1;
    this.handed = false;
  }
}

/**
 * The voice over the curve (Ed, 2026-12-09: "During the end, Over the looping curve, after a few seconds, a male voice
 * (with the same filters) should say 'It is natural to feel that this is an end, ...'. Spoken slowly and with gravitas.
 * The fade back to the city only starts when the statement ends."). Its sound is src/audio/endingVoice.ts; this is when.
 *
 * Timed from the hand-over: the white shrinks to the dot over SHRINK_S, the dot traces the curve, and VOICE_DELAY_S into
 * the tracing the voice speaks. The loading screen is held (no city) until VOICE_TAIL_S after the line's last word; the
 * loading screen's own least, PROVED_SHOW_S of tracing, still holds too, so it is never earlier than without the voice.
 * Where the voice cannot be heard (the Sound switch off (the Voice switch, the whisper's, does not silence it), sound never started, the file failed to load or
 * decode, or not ready VOICE_WAIT_S after it was due) the hold is let go at once: the ending's old timing, never a hang.
 */
/** seconds into the tracing (after the white has shrunk to the dot) before the voice speaks */
export const VOICE_DELAY_S = 3;
/** seconds after the hand-over the voice is due */
export const VOICE_AT = SHRINK_S + VOICE_DELAY_S;
/** the beat of silence after the last word before the city may fade in */
export const VOICE_TAIL_S = 1;
/** if the voice is still loading when due, how much longer it is waited for before the old timing takes over */
export const VOICE_WAIT_S = 4;
/** the longest the line may take before the hold is let go regardless (it is about 21 s; a stuck audio clock) */
export const VOICE_MAX_S = 45;
/** the music's level under the voice, from the hand-over until the hold is let go (1 is its usual) */
export const VOICE_MUSIC = 0.2;

/** What the voice's sound can do now (src/audio/endingVoice.ts). */
export type VoiceReadiness = 'loading' | 'ready' | 'playing' | 'heard' | 'failed' | 'off';

/**
 * When the voice speaks and when the loading screen may let the city in, run by main.ts in screen time from the
 * hand-over. `step` says `speak` on the one frame the line should start and `release` on the one frame the hold goes.
 */
export class VoiceCue {
  /** seconds since the hand-over, or -1 when idle */
  t = -1;
  /** when the line started (t), or -1 */
  spokeAt = -1;
  /** when the line was heard to its end (t), or -1 */
  heardAt = -1;
  /** when the hold was let go (t), or -1; and why */
  releasedAt = -1;
  why: 'heard' | 'off' | 'failed' | 'late' | 'stuck' | '' = '';

  get running(): boolean {
    return this.t >= 0 && this.releasedAt < 0;
  }

  start(): void {
    this.t = 0;
    this.spokeAt = this.heardAt = this.releasedAt = -1;
    this.why = '';
  }

  step(dt: number, voice: VoiceReadiness): { speak: boolean; release: boolean } {
    const none = { speak: false, release: false };
    if (!this.running) return none;
    this.t += Math.max(0, dt);
    const go = (why: VoiceCue['why']) => {
      this.releasedAt = this.t;
      this.why = why;
      return { speak: false, release: true };
    };
    if (this.spokeAt < 0) {
      if (voice === 'off' || voice === 'failed') return go(voice);
      if (this.t < VOICE_AT) return none;
      if (voice === 'ready') {
        this.spokeAt = this.t;
        return { speak: true, release: false };
      }
      return this.t >= VOICE_AT + VOICE_WAIT_S ? go('late') : none;
    }
    if (this.heardAt < 0) {
      if (voice === 'heard') this.heardAt = this.t;
      // (switched off, or the line stopped, mid-line: the old timing from here)
      else if (voice === 'off' || voice === 'failed') return go(voice);
      else if (this.t - this.spokeAt >= VOICE_MAX_S) return go('stuck');
      return none;
    }
    return this.t >= this.heardAt + VOICE_TAIL_S ? go('heard') : none;
  }

  stop(): void {
    this.t = -1;
  }
}

/** The key this browser keeps the proof under (localStorage): {count, first, last}, first and last as ISO dates. */
export const PROVED_KEY = 'nightfactor.proved';

export interface ProvedRecord {
  /** how many times this browser has proved it */
  count: number;
  /** when it first and last did (ISO 8601) */
  first: string;
  last: string;
}

/** The record after one more proof at `when`, from what was stored (null or unreadable: none). */
export function nextProved(stored: string | null, when: Date): ProvedRecord {
  let was: Partial<ProvedRecord> = {};
  try {
    was = stored ? (JSON.parse(stored) as Partial<ProvedRecord>) : {};
  } catch {
    was = {};
  }
  const iso = when.toISOString();
  const count = typeof was.count === 'number' && was.count > 0 ? Math.floor(was.count) : 0;
  return { count: count + 1, first: typeof was.first === 'string' ? was.first : iso, last: iso };
}

/** Remember in this browser that it has proved the Riemann hypothesis (quietly nothing where storage is refused). */
export function rememberProved(when = new Date()): ProvedRecord | null {
  try {
    const record = nextProved(localStorage.getItem(keptAs(PROVED_KEY)), when);
    localStorage.setItem(keptAs(PROVED_KEY), JSON.stringify(record));
    return record;
  } catch {
    return null;
  }
}

/** What this browser has stored of its proofs, or null (never proved, or no storage). */
export function provedRecord(): ProvedRecord | null {
  try {
    const stored = localStorage.getItem(keptAs(PROVED_KEY));
    return stored ? nextProvedRead(stored) : null;
  } catch {
    return null;
  }
}

function nextProvedRead(stored: string): ProvedRecord | null {
  try {
    const r = JSON.parse(stored) as Partial<ProvedRecord>;
    return typeof r.count === 'number' && typeof r.first === 'string' && typeof r.last === 'string' ? (r as ProvedRecord) : null;
  } catch {
    return null;
  }
}
