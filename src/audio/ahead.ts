/**
 * The music drawn ahead (Ed, question 532, 2026-12-08; from Ed's game Witch, `src/platform/audio/musicAhead.ts` there).
 *
 * Live, every note of the soundtrack is an oscillator or a noise burst running on the audio thread, dozens at once at
 * drum & bass tempos. Drawn ahead, each bar is laid by the same code (src/audio/music.ts, `Music.layBarInto`) into an
 * OfflineAudioContext of its own, rendered there off the main thread and off the real-time audio thread, into two
 * stems: the dry mix and the reverb's send. The rendered bar is queued on the audio clock and played through the live
 * graph's tone filter (so the muffle after a wipeout is heard at once), its reverb and its limiter. The song, the gear,
 * the bar counts and the tempo stay the one Music's, exactly as if it were laid live.
 *
 * - **A short horizon** (Ed: "so tempo still follows speed"): the next bar is drawn once its downbeat is within a
 *   bar's length and half a second (more after a stall: src/audio/scheduler.ts), so one or two bars are queued.
 * - **Dropped and drawn again when what it hangs on changes**: a queued bar not yet heard (more than `REDO` seconds
 *   off) is dropped, with every bar after it, and the song taken back to just before it (`Music.snapshot`), when the
 *   speed's tempo moves by 2 beats a minute or more, the speed crosses the drum & bass switch, the energy moves by 0.15,
 *   hyperspace or the starfield comes or goes, a whisper line starts or stops, or the settings change. So a new speed is heard from the next bar more than `REDO` off,
 *   as soon as live (where a bar is laid 0.35 s ahead).
 * - **Late**: a bar that cannot be drawn in time is held (the clock moved on, as live); one whose render comes back
 *   after its downbeat (a stall while it rendered) is played from where the clock is, its start lost, and counted
 *   (`late`). A bar drawn again keeps its old version queued until the new one arrives: back in time, it takes the old
 *   one's place; back too late, the old one plays on (`stale`), a little out of date rather than cut.
 * - **Counted** (`stats`): bars rendered, dropped and redrawn, late, the render time off the main thread, the main-thread
 *   time laying them, and how far ahead the queue reaches.
 *
 * `?ahead=0` plays the music live, the old way (src/main.ts).
 */
import type { Music, MusicInputs, MusicSnapshot, Stems } from './music';

/** What rings past a bar's end (s): the echoes' feedback and the notes' releases. The reverb is the live graph's. */
export const TAIL = 2.5;
/** Bars rendering at once, at most. */
const RENDERING = 2;
/** A queued bar is drawn again only if its downbeat is further off than this (s): time to lay and render it. */
export const REDO = 0.4;
/** The least time (s) to lay and render a bar before its downbeat; a bar due sooner is held until then. */
const LEAD = 0.25;
/** How far past the next bar's length the queue reaches (s). */
const MARGIN = 0.5;

interface Bar {
  at: number;
  end: number;
  inputs: MusicInputs;
  snap: MusicSnapshot;
  state: 'rendering' | 'queued' | 'dropped';
  src?: AudioBufferSourceNode;
  asked: number;
  /** the bars dropped for this one (and the bars after it), still queued: stopped once this arrives in time */
  replaces?: Bar[];
}

/** Whether the bars to come should be drawn again: what they hang on has changed enough to hear. */
export function inputsDiffer(a: MusicInputs, b: MusicInputs): boolean {
  return (
    Math.abs(a.synthBpm - b.synthBpm) >= 2 ||
    Math.abs(a.dnbBpm - b.dnbBpm) >= 2 ||
    a.fast !== b.fast ||
    Math.abs(a.energy - b.energy) >= 0.15 ||
    a.hyper !== b.hyper ||
    a.star !== b.star ||
    a.voice !== b.voice ||
    a.flags !== b.flags ||
    (a.settings !== b.settings && JSON.stringify(a.settings) !== JSON.stringify(b.settings))
  );
}

/**
 * The bars drawn ahead since the page opened, for the crash report (src/crashLog.ts): OfflineAudioContexts made, and
 * of those still alive (not yet collected); the audio they rendered (each context's 4 channels of 32-bit samples, a
 * bar and its tail), made and still alive, in bytes. Alive is counted with a FinalizationRegistry, so it says whether
 * the browser lets the bars go (Ed's iPhone crash of 2026-12-10 at 08:07: 157 contexts in 229 s, about 2 MB of audio a
 * second; in Chromium only a few are ever alive).
 */
export const aheadCounts = { contexts: 0, contextsAlive: 0, bytes: 0, bytesAlive: 0 };
const finalizer = <T,>(f: (held: T) => void) => (typeof FinalizationRegistry === 'function' ? new FinalizationRegistry<T>(f) : null);
const gone = finalizer<number>(() => aheadCounts.contextsAlive--);
/** a rendered bar's audio, alive until the buffer itself is collected (it can outlive its context) */
const audioGone = finalizer<number>((bytes) => (aheadCounts.bytesAlive -= bytes));

/** Count a context's rendered buffer (or, if the render failed, let its bytes go at once). */
export function countRendered(buf: AudioBuffer | null, bytes: number): void {
  if (!audioGone) return;
  if (buf) audioGone.register(buf, bytes);
  else aheadCounts.bytesAlive -= bytes;
}

/** The breadcrumb's words for it: `contexts made 157 (12 alive), audio 380 MB (31 MB alive)`. */
export function aheadCountsText(): string {
  const mb = (b: number) => (b / 1048576).toFixed(0);
  const alive = (t: string) => (gone ? ` (${t} alive)` : '');
  return `contexts made ${aheadCounts.contexts}${alive(String(aheadCounts.contextsAlive))}, audio ${mb(aheadCounts.bytes)} MB${alive(`${mb(aheadCounts.bytesAlive)} MB`)}`;
}

/** An OfflineAudioContext for one bar drawn ahead (`seconds` long) and its stems: dry on channels 0-1, the reverb's send on 2-3. */
export function stemContext(sampleRate: number, seconds: number): { oc: OfflineAudioContext; stems: Stems; bytes: number } {
  const length = Math.ceil(sampleRate * seconds);
  const oc = new OfflineAudioContext(4, length, sampleRate);
  // (the context and the buffer it renders into go together: counted as one, until the context is collected)
  const bytes = 4 * 4 * length;
  aheadCounts.contexts++;
  aheadCounts.bytes += bytes;
  if (gone) {
    aheadCounts.contextsAlive++;
    gone.register(oc, bytes);
  }
  if (audioGone) aheadCounts.bytesAlive += bytes;
  const merge = oc.createChannelMerger(4);
  merge.connect(oc.destination);
  const pair = (i: number) => {
    const g = oc.createGain();
    g.channelCount = 2;
    g.channelCountMode = 'explicit';
    const split = oc.createChannelSplitter(2);
    g.connect(split);
    split.connect(merge, 0, 2 * i);
    split.connect(merge, 1, 2 * i + 1);
    return g;
  };
  return { oc, stems: { dry: pair(0), wet: pair(1) }, bytes };
}

/** A rendered bar's stems played from `at` on `ctx`'s clock (from where the clock is, if that has gone by) into `dry` and `wet`. */
export function playStems(ctx: BaseAudioContext, buf: AudioBuffer, at: number, dry: AudioNode, wet: AudioNode): AudioBufferSourceNode {
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const split = ctx.createChannelSplitter(4);
  src.connect(split);
  const nodes: AudioNode[] = [split];
  [dry, wet].forEach((to, i) => {
    const merge = ctx.createChannelMerger(2);
    split.connect(merge, 2 * i, 0);
    split.connect(merge, 2 * i + 1, 1);
    merge.connect(to);
    nodes.push(merge);
  });
  src.onended = () => {
    for (const n of nodes) n.disconnect();
  };
  const now = ctx.currentTime;
  if (at >= now) src.start(at);
  else src.start(now, now - at);
  return src;
}

export class MusicAhead {
  /** bars rendered; dropped and drawn again; late (rendered after their downbeat: started part-way, a cut); stale (drawn
   *  again but back too late, so the old version played on); render time off the main thread and laying time on it
   *  (ms in all); how far ahead the queue reaches now (s) */
  readonly stats = { rendered: 0, dropped: 0, late: 0, stale: 0, renderMs: 0, layMs: 0, queuedAhead: 0 };
  private bars: Bar[] = [];
  /** queued bars dropped for being out of date, kept playing until the bar drawn again for them arrives in time */
  private superseded: Bar[] = [];

  constructor(
    private music: Music,
    private ctx: AudioContext,
    /** where the dry stem plays: the live tone filter */
    private dry: AudioNode,
    /** where the reverb's send plays: the live reverb */
    private wet: AudioNode,
  ) {}

  /** Each tick of the scheduler: drop what changed, then draw bars until the queue reaches the horizon. */
  pump(now: number, ahead: number): void {
    const m = this.music;
    const inputs = m.inputs();
    const first = this.bars.find((b) => b.state !== 'dropped' && b.at > now + REDO && inputsDiffer(b.inputs, inputs));
    if (first) this.dropFrom(first);
    // (a bar due too soon to draw: held, as live; past 2 s, laid straight at the speed's tempo)
    const { shift, resync } = m.lookahead.lateness(m.nextStart, now + LEAD - 0.01);
    if (shift > 0) m.shiftNext(shift, resync);
    const horizon = now + m.barLength() + MARGIN + Math.max(0, ahead - 0.35);
    let rendering = this.bars.filter((b) => b.state === 'rendering').length;
    while (rendering < RENDERING && m.nextStart < horizon) {
      this.draw(inputs);
      rendering++;
    }
    this.stats.queuedAhead = Math.max(0, m.nextStart - now);
    this.bars = this.bars.filter((b) => b.state === 'rendering' || b.end + TAIL > now);
  }

  /** The next bar laid into its own OfflineAudioContext and rendered off the main thread. */
  private draw(inputs: MusicInputs): void {
    const m = this.music;
    const t0 = performance.now();
    const { oc, stems, bytes } = stemContext(this.ctx.sampleRate, m.maxNextBar() + TAIL);
    const snap = m.snapshot();
    const plan = m.layBarInto(oc, stems);
    const bar: Bar = { at: plan.beats[0], end: plan.end, inputs, snap, state: 'rendering', asked: performance.now() };
    if (this.superseded.length) {
      bar.replaces = this.superseded;
      this.superseded = [];
    }
    this.bars.push(bar);
    this.stats.layMs += performance.now() - t0;
    oc.startRendering().then(
      (buf) => {
        countRendered(buf, bytes);
        this.arrive(bar, buf);
      },
      () => {
        countRendered(null, bytes);
        bar.state = 'dropped';
      },
    );
  }

  /** A bar rendered: queued on the audio clock through the live graph, if it is still wanted. */
  private arrive(bar: Bar, buf: AudioBuffer): void {
    this.stats.renderMs += performance.now() - bar.asked;
    if (bar.state === 'dropped') return;
    this.stats.rendered++;
    const c = this.ctx;
    const now = c.currentTime;
    if (bar.replaces) {
      const old = bar.replaces;
      bar.replaces = undefined;
      if (bar.at > now + 0.005) {
        // (in time: the old version and the old bars after it never play)
        for (const o of old) this.stop(o);
      } else {
        // (too late, a stall while it rendered: the old version plays on, its tempo a little out, rather than a cut)
        this.stats.stale++;
        bar.state = 'dropped';
        for (const o of old) if (o.at > now + 0.005 && o.at > bar.at + 1e-3) this.stop(o);
        return;
      }
    }
    if (bar.end <= now) {
      bar.state = 'dropped';
      this.stats.late++;
      return;
    }
    if (bar.at < now) this.stats.late++;
    bar.src = playStems(c, buf, bar.at, this.dry, this.wet);
    bar.state = 'queued';
  }

  /**
   * `from` and every bar after it dropped, the song taken back to just before `from`, to be drawn again. The dropped
   * bars already queued keep their place until the first bar drawn again arrives (in time, it stops them).
   */
  private dropFrom(from: Bar): void {
    for (const b of this.bars) {
      if (b.at < from.at || b.state === 'dropped') continue;
      b.state = 'dropped';
      this.stats.dropped++;
      if (b.src) this.superseded.push(b);
      // (a bar drawn again and dropped again before it came back: what it was to replace still waits for a replacement)
      if (b.replaces) this.superseded.push(...b.replaces);
      b.replaces = undefined;
    }
    this.bars = this.bars.filter((b) => b.state !== 'dropped');
    this.music.restore(from.snap);
  }

  private stop(b: Bar): void {
    try {
      b.src?.stop();
    } catch {
      /* not started */
    }
  }

  /** Bars held now: rendering or queued, and dropped ones still playing until their replacement arrives. */
  get held(): number {
    return this.bars.length + this.superseded.length + this.bars.reduce((n, b) => n + (b.replaces?.length ?? 0), 0);
  }

  /** Everything queued stopped (the music stopped or rebuilt). */
  stopAll(): void {
    for (const b of [...this.bars, ...this.superseded]) {
      b.state = 'dropped';
      this.stop(b);
    }
    this.bars = [];
    this.superseded = [];
  }
}
