/**
 * The audio check's measuring parts (Ed, 2026-12-08: "I'm not hearing any voiceover, and in fact the audio is
 * crackling"; question 520: debug with the microphone tool from Ed's game Witch). Ported from edsaperia/witch
 * src/platform/audio/outputMeter.ts (Ed's own code): the mic check's judge (MicJudge, envelopeLag), which compares the
 * game's output with what the device's microphone hears, and the audio clock's watch (ClockWatch), which tells
 * under-runs from a coarse device clock. Added here: ClickCounter, the crackle detector, run on the audio thread.
 * Pure, for the tests; the page side is src/audio/audioCheck.ts.
 */

/** Below this the output counts as silent (dBFS). */
export const SILENT_DB = -60;
/** The shortest mic episode worth logging (s). */
export const MIN_EPISODE = 0.3;
/** The device latency the mic check allows for (s). */
export const MAX_LAG = 0.3;

export const dbfs = (rms: number): number => (rms > 1e-10 ? 20 * Math.log10(rms) : -200);

/** The lag (in blocks, 0 to maxLag) at which the mic's envelope best follows the output's, and how well (Pearson r). */
export function envelopeLag(out: ArrayLike<number>, mic: ArrayLike<number>, maxLag: number): { lag: number; corr: number } {
  const n = Math.min(out.length, mic.length);
  let best = { lag: 0, corr: -1 };
  for (let L = 0; L <= maxLag; L++) {
    const m = n - L;
    if (m < 8) break;
    let sa = 0, sb = 0;
    for (let i = 0; i < m; i++) { sa += out[i]; sb += mic[i + L]; }
    const ma = sa / m, mb = sb / m;
    let ab = 0, aa = 0, bb = 0;
    for (let i = 0; i < m; i++) { const a = out[i] - ma, b = mic[i + L] - mb; ab += a * b; aa += a * a; bb += b * b; }
    const r = aa > 1e-9 && bb > 1e-9 ? ab / Math.sqrt(aa * bb) : 0;
    if (r > best.corr) best = { lag: L, corr: r };
  }
  return best;
}

export interface MicEpisode { kind: 'dropout' | 'unheard'; /** Its start (s, the tracker's clock) and length. */ start: number; dur: number; outDb: number; micDb: number; lag: number }

/** The mic check's judge: fed the output's and the mic's level (dB) block by block, finds dropouts after the game. */
export class MicJudge {
  /** The room's level: drops fast to the quietest the mic hears, creeps up slowly (dB). */
  floor = Infinity;
  /** The mic's level while the output is clearly audible (dB, eased). */
  heard = -Infinity;
  lag = 3;
  corr = 0;
  private outs: number[] = [];
  private mics: number[] = [];
  private run: { kind: MicEpisode['kind']; start: number; n: number; out: number; mic: number } | null = null;
  constructor(private block: number, private audibleDb = -40) {}
  /** The envelopes kept for the lag search (dB, oldest first). */
  get envelopes(): { out: number[]; mic: number[] } { return { out: this.outs, mic: this.mics }; }
  /** Search the lag again (every half second or so). */
  relag(): void {
    const max = Math.round(MAX_LAG / this.block), r = envelopeLag(this.outs, this.mics, max);
    this.corr = r.corr;
    if (r.corr > 0.4) this.lag = r.lag;
  }
  /** One block at time t: its output and mic levels (dB). An episode once it ends, if long enough. */
  feed(t: number, outDb: number, micDb: number): MicEpisode | null {
    const keep = Math.ceil(2.5 / this.block);
    this.outs.push(outDb); this.mics.push(micDb);
    if (this.outs.length > keep) { this.outs.shift(); this.mics.shift(); }
    if (micDb > -150) this.floor = Math.min(micDb, this.floor === Infinity ? micDb : this.floor + 0.1 * this.block); // (0.1 dB a second up; digital zero is no microphone, not a room)
    const o = this.outs.length - 1 - this.lag, outThen = o >= 0 ? this.outs[o] : outDb; // (what the mic should be hearing now)
    if (outThen > this.audibleDb) this.heard = this.heard === -Infinity ? micDb : this.heard + (micDb - this.heard) * Math.min(1, this.block / 2);
    const clear = this.heard - this.floor > 12; // (the speakers clearly above the room: otherwise we can't tell)
    const kind: MicEpisode['kind'] | null =
      clear && outThen > this.audibleDb && micDb < this.floor + 6 ? 'dropout'
      : outDb < SILENT_DB && outThen < SILENT_DB && micDb > this.floor + 15 && this.heard > -Infinity ? 'unheard' : null;
    let done: MicEpisode | null = null;
    if (this.run && this.run.kind !== kind) {
      const dur = this.run.n * this.block;
      if (dur >= MIN_EPISODE) done = { kind: this.run.kind, start: this.run.start, dur, outDb: Math.round(this.run.out / this.run.n), micDb: Math.round(this.run.mic / this.run.n), lag: this.lag * this.block };
      this.run = null;
    }
    if (kind) { this.run ??= { kind, start: t, n: 0, out: 0, mic: 0 }; this.run.n++; this.run.out += outThen; this.run.mic += micDb; }
    return done;
  }
}

/** The audio clock against the page's, to tell why the sound cut out (Ed, 2026-10-07: 'the music is still cutting out';
 *  foxtrot's write-up on #510 of the overlay's 126 'clock stalls'). Three different things look alike in a one-second
 *  ratio of the two clocks:
 *  - **under-runs**: the audio thread missed its deadlines; the device played silence and the context's clock fell
 *    behind the page's for good (its drift goes on growing negative), and Chrome's playbackStats, where it has them,
 *    count the under-runs;
 *  - **clock steps**: the device (Bluetooth, a big hardware buffer) moves the clock in coarse jumps; slow seconds are
 *    paid back by fast ones and the drift stays small; nothing is lost;
 *  - **the game stopped sending**: the clock runs true but the output went silent (the meter's silences).
 *  Fed each read with the page's time (s), the context's, its output timestamp if it has one and its playback stats if
 *  it has them; pure, for the tests. */
export interface ClockEvent { /** Page time (s) of the window's end, its ratio, and the drift then (ms; negative: audio behind). */ t: number; ratio: number; drift: number; kind: 'slow' | 'fast' }
export interface PlaybackStats { underrunEvents?: number; underrunDuration?: number; totalDuration?: number }
export class ClockWatch {
  /** One-second windows that ran slow (< 0.8) and fast (> 1.2). */
  slow = 0;
  fast = 0;
  /** The audio clock's lead on the page's since it last started running (ms; negative: behind), and its lowest so far. */
  drift = 0;
  worstDrift = 0;
  /** The same by the output timestamp (when the context has getOutputTimestamp): what the device actually played. */
  outDrift: number | null = null;
  /** Under-runs the browser counted (AudioContext.playbackStats, where it exists): events and their total (ms). */
  underruns: number | null = null;
  underrunMs: number | null = null;
  /** The last few slow and fast windows, for the log. */
  readonly events: ClockEvent[] = [];
  private start: { page: number; ctx: number; out?: { ctx: number; page: number } } | null = null;
  private win = { page: -1, ctx: 0 };
  private u0: { n: number; ms: number } | null = null;

  /** `running`: the context's state is 'running' (a suspend restarts the reckoning). */
  feed(page: number, ctx: number, running: boolean, outTs?: { contextTime: number; performanceTime: number } | null, stats?: PlaybackStats | null): void {
    if (!running) { this.start = null; this.win.page = -1; return; }
    const out = outTs && outTs.performanceTime > 0 ? { ctx: outTs.contextTime, page: outTs.performanceTime / 1000 } : undefined;
    if (!this.start) { this.start = { page, ctx, out }; this.win = { page, ctx }; }
    this.drift = Math.round(((ctx - this.start.ctx) - (page - this.start.page)) * 1000);
    if (this.drift < this.worstDrift) this.worstDrift = this.drift;
    if (out) {
      this.start.out ??= out;
      this.outDrift = Math.round(((out.ctx - this.start.out.ctx) - (out.page - this.start.out.page)) * 1000);
    }
    if (stats && typeof stats.underrunEvents === 'number') {
      this.u0 ??= { n: stats.underrunEvents, ms: (stats.underrunDuration ?? 0) * 1000 };
      this.underruns = stats.underrunEvents - this.u0.n;
      this.underrunMs = Math.round((stats.underrunDuration ?? 0) * 1000 - this.u0.ms);
    }
    if (page - this.win.page >= 1) {
      const ratio = Math.round(((ctx - this.win.ctx) / (page - this.win.page)) * 100) / 100;
      const kind = ratio < 0.8 ? 'slow' : ratio > 1.2 ? 'fast' : null;
      if (kind) { this[kind]++; this.events.push({ t: Math.round(page * 10) / 10, ratio, drift: this.drift, kind }); if (this.events.length > 40) this.events.shift(); }
      this.win = { page, ctx };
    }
  }

  /** The verdict in words: what the clock says about cut-outs so far. */
  verdict(): string {
    if (this.underruns !== null && this.underruns > 0) return `device under-ran ${this.underruns}× (${this.underrunMs} ms)`;
    const lost = -(this.outDrift ?? this.drift);
    if (lost > 150) return `audio fell behind ${lost} ms (under-runs)`;
    if (this.slow > 0 && this.fast >= this.slow * 0.5) return `clock steps (coarse device clock), nothing lost`;
    if (this.slow > 0) return `clock slow ${this.slow}×, drift ${this.drift} ms`;
    return 'clock true';
  }
}

/**
 * Crackle: a sample-to-sample jump far bigger than the signal's recent jumps (a click, a discontinuity, a buffer
 * the device played late) and over `floor`. Smooth music, however loud, moves a little each sample; a click moves a
 * lot at once. Counted per block, with clipped samples (at or past `clip`) apart. The same arithmetic runs on the
 * audio thread (CHECK_WORKLET in audioCheck.ts); this one is for the tests.
 */
export class ClickCounter {
  private prev = 0;
  /** the recent mean absolute jump (an exponential mean over about 5 ms) */
  private avg = 0;
  constructor(private ratio = 12, private floor = 0.25, private clip = 0.99) {}
  /** One block: its clicks and clipped samples. */
  feed(x: ArrayLike<number>): { clicks: number; clips: number } {
    let clicks = 0, clips = 0;
    for (let i = 0; i < x.length; i++) {
      const v = x[i], d = Math.abs(v - this.prev);
      if (d > this.floor && d > this.ratio * this.avg) clicks++;
      if (Math.abs(v) >= this.clip) clips++;
      this.avg += (d - this.avg) * 0.004;
      this.prev = v;
    }
    return { clicks, clips };
  }
}
