/**
 * The audio watchdog (Ed, question 532, 2026-12-08: from Ed's game Witch, `src/platform/audio/watchdog.ts` there,
 * where "the music stops after about two minutes ... it crackles a little and then goes quiet"). Once a second it
 * looks at the sound on its way to the speakers and mends what has gone wrong rather than leave the run silent:
 *
 * - the context suspended or interrupted (the browser, a phone call, a device change) while the game plays: resumed,
 *   at once on its statechange and again each second until it runs;
 * - the music's output silent for `quietFor` seconds while it should be heard (sound on, the game not paused, the
 *   ending not fading it), or anything not a number in it (a filter blown up, a limiter latched on a NaN): the music
 *   rebuilt afresh;
 * - anything not a number in the sound effects' output: the sound effects rebuilt afresh.
 *
 * Each mend is kept (`mends`) and shown in ?audiocheck and by `battlebike.musicStatus()`. Debug-free and cheap: two
 * analysers, read once a second.
 */

/** What the watchdog looks at: the context, and the music and sound effects as they are now. */
export interface WatchedAudio {
  ctx: AudioContext | null;
  /** the node whose output is the music (tapped, never altered) */
  music: AudioNode | null;
  sfx: AudioNode | null;
  /** whether the music should be heard now */
  musicExpected: boolean;
  /** whether sound should be running at all (not paused) */
  wanted: boolean;
}

export type AudioMend = 'resumed' | 'music-silent' | 'music-nonfinite' | 'sfx-nonfinite';

interface Probe {
  node: AudioNode;
  an: AnalyserNode;
  buf: Float32Array<ArrayBuffer>;
}

export class AudioWatchdog {
  private probes = new Map<'music' | 'sfx', Probe>();
  private quiet = 0;
  private hooked: AudioContext | null = null;
  /** mends so far, newest last (at most 50), `at` on the context's clock */
  readonly mends: { at: number; what: AudioMend }[] = [];

  constructor(
    private watch: () => WatchedAudio,
    private mend: (what: AudioMend) => void,
    private quietFor = 3,
  ) {}

  /** Once a second (any more often is wasted). */
  check(): void {
    const w = this.watch();
    const ctx = w.ctx;
    if (!ctx) return;
    if (this.hooked !== ctx) {
      this.hooked = ctx;
      ctx.addEventListener('statechange', () => {
        const n = this.watch();
        if (n.wanted && n.ctx === ctx && ctx.state !== 'running') this.fix('resumed', () => void ctx.resume().catch(() => {}));
      });
    }
    if (!w.wanted) {
      this.quiet = 0;
      return;
    }
    if (ctx.state !== 'running') {
      this.fix('resumed', () => void ctx.resume().catch(() => {}));
      return;
    }
    const m = this.read('music', ctx, w.music);
    const s = this.read('sfx', ctx, w.sfx);
    if (s && !s.finite) this.fix('sfx-nonfinite');
    if (m && !m.finite) {
      this.quiet = 0;
      this.fix('music-nonfinite');
      return;
    }
    this.quiet = m && w.musicExpected && m.rms < 1e-6 ? this.quiet + 1 : 0;
    if (this.quiet >= this.quietFor) {
      this.quiet = 0;
      this.fix('music-silent');
    }
  }

  private fix(what: AudioMend, then?: () => void): void {
    this.mends.push({ at: this.hooked?.currentTime ?? 0, what });
    if (this.mends.length > 50) this.mends.shift();
    then?.();
    this.mend(what);
  }

  /** The tapped output's rms over the analyser's last frame, and whether every sample is a number. */
  private read(key: 'music' | 'sfx', ctx: AudioContext, node: AudioNode | null): { rms: number; finite: boolean } | null {
    let p = this.probes.get(key);
    if (!node) {
      if (p) this.unhook(p);
      this.probes.delete(key);
      return null;
    }
    if (!p || p.node !== node) {
      if (p) this.unhook(p);
      const an = ctx.createAnalyser();
      an.fftSize = 2048;
      node.connect(an);
      p = { node, an, buf: new Float32Array(an.fftSize) };
      this.probes.set(key, p);
      return null; // (its first frame next time)
    }
    p.an.getFloatTimeDomainData(p.buf);
    let sq = 0;
    for (const x of p.buf) {
      if (!Number.isFinite(x)) return { rms: 0, finite: false };
      sq += x * x;
    }
    return { rms: Math.sqrt(sq / p.buf.length), finite: true };
  }

  private unhook(p: Probe): void {
    try {
      p.node.disconnect(p.an);
    } catch {
      /* gone */
    }
  }
}
