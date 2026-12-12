/**
 * The ending's voice (Ed, 2026-12-09): over the looping curve after the whiteout, a man's voice, spoken slowly and with
 * gravitas, through the same phone line as the whisper: "It is natural to feel that this is an end, in my case a loss of
 * a principal guiding light, but what I saw during the course of progress so amazed me that I believe it is one dawn
 * across science of something far greater." When it speaks, and what waits for it, is src/ending.ts (VoiceCue).
 *
 * The sound is one file, public/ending/voice.m4a (AAC; rendered offline by scripts/ending-voice-render.py, Kokoro's
 * bm_george, Ed's pick of four, 2026-12-09; slow), never on the loading path: fetched and decoded when the ending begins, some 10 s before it is due.
 * It plays through a Whisper of its own (src/audio/whisper.ts: the band-limit, nasal bump, waveshaper and bit-crush,
 * the odd dropout, Ed's lab settings; no hiss), not detuned (a man's voice, kept low), louder than the whisper,
 * on the game's AudioContext into the master: the Sound switch mutes it. The Voice switch (the whisper's) does not
 * (Ed, 2026-12-09: "I think it's okay to have this ignore the whisper off switch").
 */
import type { VoiceReadiness } from '../ending';
import { DEFAULT_VOICE, Whisper, type VoiceSettings } from './whisper';

/** where the file is, relative to the page */
export const ENDING_VOICE_URL = 'ending/voice.m4a';

/**
 * The voice's sound: the whisper's lab settings (the same filters), not detuned, at a level that reads over the music,
 * without the line's background hiss (Ed, 2026-12-09: "Remove the background hiss").
 */
export const ENDING_VOICE: VoiceSettings = { ...DEFAULT_VOICE, pitch: 0, level: 0.5, hyperBoost: 1, hiss: 0 };

export class EndingVoice {
  /** where the file is fetched from (checks point it at a missing file to try the fallback) */
  url = ENDING_VOICE_URL;
  private line: Whisper | null = null;
  private buffer: AudioBuffer | null = null;
  private state: 'idle' | 'loading' | 'ready' | 'playing' | 'heard' | 'failed' = 'idle';
  private muted = false;

  constructor(
    private ctx: BaseAudioContext,
    private destination: AudioNode,
  ) {}

  // Build the filters, delay lines and noise buffers when the ending starts, well before the cue.
  private prepareLine(): Whisper {
    if (!this.line) {
      const line = new Whisper(this.ctx, this.destination);
      line.setVoice(ENDING_VOICE);
      this.line = line;
    }
    return this.line;
  }

  /** Fetch and decode the file (once; again after a failure). Quiet: nothing is heard. */
  load(): void {
    if (this.state === 'loading' || this.buffer) {
      if (this.buffer && this.state !== 'playing') this.state = 'ready';
      return;
    }
    try {
      this.prepareLine();
    } catch {
      this.state = 'failed';
      return;
    }
    this.state = 'loading';
    fetch(this.url)
      .then((r) => {
        if (!r.ok) throw new Error(`${r.status}`);
        return r.arrayBuffer();
      })
      .then((bytes) => this.ctx.decodeAudioData(bytes))
      .then((buffer) => {
        this.buffer = buffer;
        if (this.state === 'loading') this.state = 'ready';
      })
      .catch(() => {
        this.state = 'failed';
      });
  }

  /** Speak the line now (from the start). False if it is not ready. */
  speak(): boolean {
    if (!this.buffer || this.muted) return false;
    this.state = 'playing';
    this.prepareLine().playNow('ending', this.buffer, () => {
      if (this.state === 'playing') this.state = 'heard';
    });
    return true;
  }

  /** The Sound switch: off stops the line at once (the ending then carries on without it). */
  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.line?.hush();
      if (this.state === 'playing') this.state = this.buffer ? 'ready' : 'idle';
    }
  }

  /** Stop and forget the line's progress (a new ending starts it again). */
  reset(): void {
    this.line?.hush();
    if (this.state === 'playing' || this.state === 'heard') this.state = 'ready';
  }

  /** What it can do now, for the cue (src/ending.ts). */
  get readiness(): VoiceReadiness {
    if (this.muted) return 'off';
    if (this.state === 'idle') return 'loading';
    return this.state;
  }

  /** The line's length, seconds, once decoded. */
  get duration(): number | null {
    return this.buffer?.duration ?? null;
  }

  /** The voice's output, for meters. */
  get out(): AudioNode {
    return this.prepareLine().voiceOut;
  }

  private meter: AnalyserNode | null = null;

  /** For checks: the voice's output level now (RMS, after its filters and level; 0 when silent). */
  rms(): number {
    if (!this.meter) {
      this.meter = this.ctx.createAnalyser();
      this.meter.fftSize = 2048;
      this.out.connect(this.meter);
    }
    const d = new Float32Array(this.meter.fftSize);
    this.meter.getFloatTimeDomainData(d);
    let e = 0;
    for (const x of d) e += x * x;
    return Math.sqrt(e / d.length);
  }
}
