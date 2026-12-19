/**
 * The audio check (?audiocheck; Ed, 2026-12-08: "I'm not hearing any voiceover, and in fact the audio is crackling";
 * question 520: debug with the microphone tool from Ed's game Witch, so the device's own mic records what its speakers
 * actually play). A panel over the game, reporting on screen and as copyable text:
 *
 * - the AudioContext: sample rate, latencies, state and every change of it (suspended, interrupted), the browser's
 *   own under-run count where it has one (playbackStats), and the audio clock against the page's (ClockWatch);
 * - what the game sends to the speakers, measured after the master limiter: level, peak, clipped samples, clicks
 *   (sudden jumps), and how hard the limiter is working;
 * - the whisper: what it is doing, and the energy in the speech band (300 to 3,400 Hz) of the voice and of the music
 *   while a line plays;
 * - the main thread: frames over 100 and 250 ms (the music is laid 0.35 s ahead, more after a stall: src/audio/scheduler.ts),
 *   and the music's own count of bars held late, re-syncs, seconds left unlaid and the watchdog's mends;
 * - with the microphone (a button: the browser asks first): the mic's level against the output's, the device's lag,
 *   dropouts after the game (the output loud, the mic at room level), clicks the mic hears that the game didn't send
 *   (crackle made after the game: the OS, the driver, the speakers), and the speech band during lines and between them.
 *
 * Nothing is recorded or kept but levels and counts. Debug only; outside the rules.
 */
import type { GameAudio } from './audio';
import { BUFFER, learntBuffer } from './buffer';
import { ClockWatch, MicJudge, dbfs, type MicEpisode, type PlaybackStats } from './outputMeter';

/** Frames per block measured on the audio thread. */
const BLOCK = 1024;

/**
 * The audio thread's side: one input of two channels, the game's output (0) and the mic (1), both mono. Each block,
 * each channel's mean square, the output's peak and clipped samples, and each channel's clicks (ClickCounter's
 * arithmetic, in outputMeter.ts, kept the same here).
 */
const CHECK_WORKLET = `registerProcessor('nf-audio-check', class extends AudioWorkletProcessor {
  constructor(o) {
    super();
    this.size = o.processorOptions.size;
    this.n = 0;
    this.s = [0, 0, 0, 0, 0, 0];
    this.prev = [0, 0];
    this.avg = [0, 0];
    this.floor = [0.25, 0.02];
  }
  process(inputs) {
    const i = inputs[0], s = this.s;
    for (let c = 0; c < 2; c++) {
      const x = i[c];
      if (!x) continue;
      let prev = this.prev[c], avg = this.avg[c];
      const floor = this.floor[c];
      for (let k = 0; k < x.length; k++) {
        const v = x[k], d = Math.abs(v - prev), a = Math.abs(v);
        s[c] += v * v;
        if (d > floor && d > 12 * avg) s[c === 0 ? 2 : 4]++;
        if (c === 0) { if (a >= 0.99) s[3]++; if (a > s[5]) s[5] = a; }
        avg += (d - avg) * 0.004;
        prev = v;
      }
      this.prev[c] = prev; this.avg[c] = avg;
    }
    this.n += 128;
    if (this.n >= this.size) {
      this.port.postMessage([s[0] / this.n, s[1] / this.n, s[2], s[3], s[4], s[5]]);
      this.n = 0; this.s = [0, 0, 0, 0, 0, 0];
    }
    return true;
  }
});`;

type Taps = NonNullable<ReturnType<GameAudio['debugTaps']>>;

/** A band meter: a node's speech band (300 to 3,400 Hz), read as rms dB. */
class BandMeter {
  private an: AnalyserNode;
  private buf: Float32Array<ArrayBuffer>;
  constructor(ctx: AudioContext, from: AudioNode) {
    let node: AudioNode = from;
    for (const [type, f] of [['highpass', 300], ['highpass', 300], ['lowpass', 3400], ['lowpass', 3400]] as const) {
      const b = ctx.createBiquadFilter();
      b.type = type;
      b.frequency.value = f;
      node.connect(b);
      node = b;
    }
    this.an = ctx.createAnalyser();
    this.an.fftSize = 2048;
    this.buf = new Float32Array(new ArrayBuffer(this.an.fftSize * 4));
    node.connect(this.an);
  }
  read(): number {
    this.an.getFloatTimeDomainData(this.buf);
    let e = 0;
    for (const v of this.buf) e += v * v;
    return dbfs(Math.sqrt(e / this.buf.length));
  }
}

/** A running mean of dB readings (averaged as power). */
class Mean {
  private sum = 0;
  n = 0;
  add(db: number): void {
    if (db <= -150) return;
    this.sum += 10 ** (db / 10);
    this.n++;
  }
  get db(): number | null {
    return this.n ? Math.round(10 * Math.log10(this.sum / this.n) * 10) / 10 : null;
  }
}

const f1 = (v: number | null): string => (v === null ? '?' : v <= -150 ? '-inf' : v.toFixed(1));

export function startAudioCheck(audio: GameAudio): void {
  const t0 = performance.now();
  const clock = new ClockWatch();
  const log: string[] = [];
  const note = (s: string) => {
    log.push(`${((performance.now() - t0) / 1000).toFixed(1)}s ${s}`);
    if (log.length > 40) log.shift();
  };
  const st = {
    taps: null as Taps | null,
    worklet: 'waiting for sound (tap the game)',
    micStatus: 'off (press Start mic check)',
    outDb: -200,
    outPeak: -200,
    maxPeak: -200,
    clips: 0,
    outClicks: 0,
    micClicks: 0,
    micOnlyClicks: 0,
    maxReduction: 0,
    reduction: 0,
    frames: 0,
    slow100: 0,
    slow250: 0,
    worstFrame: 0,
    micEpisodes: 0,
    lastPlaying: null as string | null,
    linesHeard: 0,
  };
  const voiceBand = new Mean(), musicBandLine = new Mean(), musicBandAll = new Mean(), micBandLine = new Mean(), micBandGap = new Mean();
  let bands: { voice: BandMeter | null; music: BandMeter | null; mic: BandMeter | null } = { voice: null, music: null, mic: null };
  let merge: ChannelMergerNode | null = null;
  let judge: MicJudge | null = null;
  let micT = 0;
  let lastRelag = 0;
  const blocks: number[][] = [];
  // recent output clicks by block, for "the mic heard a click the game didn't send"
  const outClickHist: number[] = [];

  // The panel.
  const panel = document.createElement('div');
  panel.id = 'audiocheck';
  panel.style.cssText =
    'position:fixed;top:8px;right:8px;z-index:99999;width:min(460px,calc(100vw - 16px));max-height:calc(100vh - 16px);overflow:auto;' +
    'background:rgba(0,0,0,0.82);color:#cfe;font:11px/1.35 ui-monospace,Menlo,Consolas,monospace;padding:8px;border:1px solid #4a8;border-radius:6px;';
  const buttons = document.createElement('div');
  buttons.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px';
  const button = (label: string, fn: () => void) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = 'font:inherit;padding:4px 8px;background:#164;color:#fff;border:1px solid #4a8;border-radius:4px;cursor:pointer';
    b.addEventListener('click', fn);
    buttons.appendChild(b);
    return b;
  };
  const text = document.createElement('pre');
  text.style.cssText = 'margin:0;white-space:pre-wrap;user-select:text';
  panel.append(buttons, text);
  // Taps on the panel are not steering (the game listens on the window).
  for (const type of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup']) panel.addEventListener(type, (e) => e.stopPropagation());
  document.body.appendChild(panel);

  const micButton = button('Start mic check', () => void startMic());
  button('Play a whisper line now', () => {
    audio.unlock();
    audio.whisperForChecks?.hurry();
    note('whisper line asked for (hurry)');
  });
  const copyButton = button('Copy report', () => {
    const r = report();
    const done = () => (copyButton.textContent = 'Copied');
    navigator.clipboard?.writeText(r).then(done, () => fallbackCopy(r, done)) ?? fallbackCopy(r, done);
    setTimeout(() => (copyButton.textContent = 'Copy report'), 1500);
  });
  button('Hide', () => {
    text.style.display = text.style.display === 'none' ? '' : 'none';
  });

  function fallbackCopy(s: string, done: () => void): void {
    const ta = document.createElement('textarea');
    ta.value = s;
    panel.appendChild(ta);
    ta.select();
    try {
      if (document.execCommand('copy')) done();
    } catch {
      /* select the text by hand */
    }
    ta.remove();
  }

  async function attach(taps: Taps): Promise<void> {
    const ctx = taps.ctx;
    note(`sound started: ${ctx.sampleRate} Hz, state ${ctx.state}`);
    ctx.addEventListener('statechange', () => note(`context state → ${ctx.state}`));
    bands = {
      voice: taps.voice ? new BandMeter(ctx, taps.voice) : null,
      music: taps.music ? new BandMeter(ctx, taps.music) : null,
      mic: null,
    };
    merge = ctx.createChannelMerger(2);
    taps.out.connect(merge, 0, 0);
    try {
      if (!ctx.audioWorklet) throw new Error(window.isSecureContext ? 'no AudioWorklet' : 'the page is http, not https: open it as https://');
      const url = URL.createObjectURL(new Blob([CHECK_WORKLET], { type: 'text/javascript' }));
      try {
        await ctx.audioWorklet.addModule(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      const node = new AudioWorkletNode(ctx, 'nf-audio-check', {
        numberOfInputs: 1,
        numberOfOutputs: 0,
        channelCount: 2,
        channelCountMode: 'explicit',
        channelInterpretation: 'discrete',
        processorOptions: { size: BLOCK },
      });
      node.port.onmessage = (ev) => {
        blocks.push(ev.data as number[]);
        if (blocks.length > 1024) blocks.shift();
      };
      merge.connect(node);
      st.worklet = 'measuring';
    } catch (e) {
      st.worklet = `can't measure the output (${(e as Error).message})`;
    }
  }

  async function startMic(): Promise<void> {
    audio.unlock();
    const taps = audio.debugTaps();
    if (!taps || !merge) {
      st.micStatus = 'tap the game first (no sound yet), then press again';
      return;
    }
    if (judge) return;
    // The microphone (and the worklet) exist only on a secure page (Ed's first report, 2026-12-08: "no microphone (TypeError)").
    if (!window.isSecureContext || !navigator.mediaDevices) {
      st.micStatus = `the page is ${location.protocol.replace(':', '')}, not https: the browser offers no microphone. Open https://${location.host}${location.pathname}${location.search}`;
      return;
    }
    micButton.disabled = true;
    st.micStatus = 'asking for the microphone…';
    try {
      // No echo cancelling, noise suppression or gain control: the browser would cancel the game out of the mic.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const src = taps.ctx.createMediaStreamSource(stream);
      src.connect(merge, 0, 1);
      bands.mic = new BandMeter(taps.ctx, src);
      judge = new MicJudge(BLOCK / taps.ctx.sampleRate);
      st.micStatus = 'listening';
      note(`mic on: ${stream.getAudioTracks()[0]?.label || 'microphone'}`);
    } catch (e) {
      st.micStatus = `no microphone (${(e as Error).name})`;
      micButton.disabled = false;
    }
  }

  let lastFrame = performance.now();
  let lastBand = 0;
  let lastText = 0;
  let lastSecond = { at: performance.now(), frames: 0 };
  let fps = 0;

  function frame(): void {
    const now = performance.now();
    const dt = now - lastFrame;
    lastFrame = now;
    st.frames++;
    if (dt > 100) st.slow100++;
    if (dt > 250) {
      st.slow250++;
      note(`main thread stalled ${Math.round(dt)} ms (the music is laid ${Math.round(audio.musicAhead * 1000)} ms ahead)`);
    }
    st.worstFrame = Math.max(st.worstFrame, dt);
    if (now - lastSecond.at >= 1000) {
      fps = Math.round(((st.frames - lastSecond.frames) * 1000) / (now - lastSecond.at));
      lastSecond = { at: now, frames: st.frames };
    }

    if (!st.taps) {
      const taps = audio.debugTaps();
      if (taps) {
        st.taps = taps;
        void attach(taps);
      }
    }
    const taps = st.taps;
    if (taps) {
      const ctx = taps.ctx as AudioContext & { getOutputTimestamp?: () => AudioTimestamp; playbackStats?: PlaybackStats };
      let ts: AudioTimestamp | null = null;
      try {
        ts = ctx.getOutputTimestamp?.() ?? null;
      } catch {
        /* not here */
      }
      clock.feed(
        now / 1000,
        ctx.currentTime,
        ctx.state === 'running',
        ts && ts.contextTime !== undefined && ts.performanceTime !== undefined ? { contextTime: ts.contextTime, performanceTime: ts.performanceTime } : null,
        ctx.playbackStats ?? null,
      );
      const comp = taps.out as DynamicsCompressorNode;
      if (typeof comp.reduction === 'number') {
        st.reduction = comp.reduction;
        st.maxReduction = Math.min(st.maxReduction, comp.reduction);
      }
      // The blocks from the audio thread.
      let e = 0, n = 0, p = 0;
      const block = BLOCK / ctx.sampleRate;
      for (const [outMs, micMs, outClicks, clips, micClicks, peak] of blocks.splice(0)) {
        e += outMs;
        n++;
        p = Math.max(p, peak);
        st.outClicks += outClicks;
        if (clips) {
          if (st.clips === 0) note(`first clipped samples (${clips})`);
          st.clips += clips;
        }
        outClickHist.push(outClicks);
        if (outClickHist.length > 64) outClickHist.shift();
        if (judge) {
          const outDb = dbfs(Math.sqrt(outMs)), micDb = dbfs(Math.sqrt(micMs));
          st.micClicks += micClicks;
          // a click the mic hears with none in the output around the device's lag: made after the game
          const lag = judge.lag, k = outClickHist.length - 1 - lag;
          const near = outClickHist.slice(Math.max(0, k - 2), Math.max(0, k + 3)).some((c) => c > 0);
          if (micClicks > 0 && !near) st.micOnlyClicks += micClicks;
          const ep: MicEpisode | null = judge.feed(micT, outDb, micDb);
          micT += block;
          if (ep) {
            st.micEpisodes++;
            note(`mic: ${ep.kind === 'dropout' ? 'DROPOUT after the game' : 'mic loud while the game is silent'} ${ep.dur.toFixed(2)} s (out ${ep.outDb} dB, mic ${ep.micDb} dB)`);
          }
        }
      }
      if (judge && micT - lastRelag >= 0.5) {
        lastRelag = micT;
        judge.relag();
      }
      if (n) {
        st.outDb = Math.round(dbfs(Math.sqrt(e / n)) * 10) / 10;
        st.outPeak = Math.round(dbfs(p) * 10) / 10;
        st.maxPeak = Math.max(st.maxPeak, st.outPeak);
      }
      // The speech band, ten times a second.
      if (now - lastBand >= 100) {
        lastBand = now;
        const playing = audio.whisperStatus()?.playing ?? null;
        if (playing !== st.lastPlaying) {
          if (playing) {
            st.linesHeard++;
            note(`whisper line ${playing} starts`);
          }
          st.lastPlaying = playing;
        }
        const music = bands.music?.read() ?? -200;
        musicBandAll.add(music);
        if (playing) {
          voiceBand.add(bands.voice?.read() ?? -200);
          musicBandLine.add(music);
          if (bands.mic) micBandLine.add(bands.mic.read());
        } else if (bands.mic) micBandGap.add(bands.mic.read());
      }
    }
    if (now - lastText >= 250) {
      lastText = now;
      text.textContent = report();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  function report(): string {
    const taps = st.taps;
    const ctx = taps?.ctx as (AudioContext & { outputLatency?: number }) | undefined;
    const w = audio.whisperStatus();
    const m = audio.musicStatus();
    const ms = (s: number | undefined) => (s === undefined ? '?' : `${Math.round(s * 1000)} ms`);
    const lines: string[] = [];
    lines.push(`NIGHT FACTOR AUDIO CHECK  ${new Date().toISOString().slice(0, 19)}Z  (${((performance.now() - t0) / 1000).toFixed(0)} s)`);
    if (!window.isSecureContext) lines.push(`PAGE NOT SECURE (${location.protocol}): no microphone or output meter here; open https://${location.host}${location.pathname}${location.search}`);
    lines.push(`device   ${navigator.userAgent.replace(/^Mozilla\/5\.0 /, '').slice(0, 110)}  cores ${navigator.hardwareConcurrency ?? '?'}`);
    if (!ctx) lines.push('context  no sound yet: tap or click the game');
    else {
      lines.push(`context  ${ctx.state}  ${ctx.sampleRate} Hz  base latency ${ms(ctx.baseLatency)}  output latency ${ms(ctx.outputLatency)}  buffer asked ${learntBuffer() ? `${Math.round(learntBuffer()! * 1000)} ms (learnt)` : `${BUFFER * 1000} ms`}`);
      lines.push(`clock    ${clock.verdict()}  (slow ${clock.slow}, fast ${clock.fast}, drift ${clock.drift} ms${clock.outDrift !== null ? `, played ${clock.outDrift} ms` : ''}${clock.underruns !== null ? `, browser under-runs ${clock.underruns} (${clock.underrunMs} ms)` : ', no under-run count in this browser'})`);
      lines.push(`output   ${st.worklet}`);
      lines.push(`         level ${f1(st.outDb)} dBFS  peak ${f1(st.outPeak)} (max ${f1(st.maxPeak)})  clipped samples ${st.clips}  clicks ${st.outClicks}`);
      lines.push(`limiter  now ${st.reduction.toFixed(1)} dB  most ${st.maxReduction.toFixed(1)} dB`);
    }
    lines.push(`frames   ${fps} fps  over 100 ms ${st.slow100}  over 250 ms ${st.slow250}  worst ${Math.round(st.worstFrame)} ms`);
    if (m) lines.push(`music    ${m.bpm.toFixed(0)} bpm ${m.gear}  scheduling ${m.msPerSec.toFixed(1)} ms/s  ${m.sourcesPerSec.toFixed(0)} sources/s`);
    if (m) {
      lines.push(`         stalls: bars held late ${m.late}  re-syncs ${m.resyncs}  unlaid ${m.gap.toFixed(2)} s  look-ahead ${m.ahead.toFixed(2)} s  longest tick ${Math.round(m.worstTick * 1000)} ms`);
      const d = m.drawnAhead;
      lines.push(d ? `         drawn ahead: bars ${d.rendered}  redrawn ${d.dropped}  late ${d.late}  stale ${d.stale}  render ${d.rendered ? (d.renderMs / d.rendered).toFixed(0) : '?'} ms a bar off the main thread  queued ${d.queuedAhead.toFixed(2)} s` : '         played live (?ahead=0)');
      // (the live music's nodes made and let go once silent: nearly all of them should go; src/audio/noteSweeper.ts)
      if (m.notesLetGo) lines.push(`         nodes: made ${m.notesLetGo.made}  let go ${m.notesLetGo.letGo}  held ${m.notesLetGo.made - m.notesLetGo.letGo}`);
      lines.push(`         watchdog: music rebuilt ${m.rebuilds}${m.mends.length ? `  mends ${m.mends.slice(-4).join(', ')}` : '  no mends'}`);
    }
    if (!w) lines.push('whisper  not started (no sound yet)');
    else {
      lines.push(`whisper  ${w.on ? 'on' : 'OFF (pause screen switch)'}  ${w.active ? 'in play' : 'not in play (title or tutorial)'}  ${w.playing ? `PLAYING ${w.playing}` : w.nextIn !== null ? `next in ${w.nextIn.toFixed(0)} s` : 'waiting'}`);
      lines.push(`         line ${w.at + 1} of ${w.lines}  played this visit ${w.played.length}  ready ${w.ready.length}${audio.muted ? '  SOUND MUTED' : ''}`);
      lines.push(`speech   band 300-3400 Hz while lines play: voice ${f1(voiceBand.db)} dB, music ${f1(musicBandLine.db)} dB (voice ${voiceBand.db !== null && musicBandLine.db !== null ? `${(voiceBand.db - musicBandLine.db).toFixed(1)} dB over` : '?'}); music overall ${f1(musicBandAll.db)} dB`);
    }
    if (!judge) lines.push(`mic      ${st.micStatus}`);
    else {
      const env = judge.envelopes;
      const micNow = env.mic.length ? env.mic[env.mic.length - 1] : -200;
      lines.push(`mic      ${st.micStatus}  level ${f1(micNow)} dB  room ${Number.isFinite(judge.floor) ? judge.floor.toFixed(0) : '?'} dB  follows the output: corr ${judge.corr.toFixed(2)} at ${Math.round(judge.lag * (BLOCK / (ctx?.sampleRate ?? 48000)) * 1000)} ms`);
      lines.push(`         dropouts/oddities ${st.micEpisodes}  clicks heard ${st.micClicks}, of them not in the game's output ${st.micOnlyClicks}`);
      lines.push(`         speech band in the room: during lines ${f1(micBandLine.db)} dB, between lines ${f1(micBandGap.db)} dB${micBandLine.db !== null && micBandGap.db !== null ? ` (lines ${(micBandLine.db - micBandGap.db).toFixed(1)} dB louder)` : ''}`);
    }
    lines.push('events');
    for (const l of log.slice(-15)) lines.push(`  ${l}`);
    return lines.join('\n');
  }
}
