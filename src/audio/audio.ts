/**
 * Sound for the game. Listens to the same events as the drawing does.
 * Browsers only allow sound after a tap or key press, so nothing exists until
 * `unlock()` is called from one.
 */
import type { SimEvent, SimState } from '../sim/sim';
import type { Tuning } from '../sim/tuning';
import { Music } from './music';
import { Sfx } from './sfx';

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private music: Music | null = null;
  private sfx: Sfx | null = null;
  muted = false;

  constructor() {
    try {
      this.muted = localStorage.getItem('battlebike.muted') === '1';
    } catch {
      /* no storage: start unmuted */
    }
  }

  /** Call from a tap or key press. Safe to call every time. */
  unlock(): void {
    try {
      if (!this.ctx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 1;
        this.master.connect(this.ctx.destination);
        this.music = new Music(this.ctx, this.master);
        this.sfx = new Sfx(this.ctx, this.master);
        this.music.start();
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
    } catch {
      /* sound refused: the game plays on in silence */
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.03);
    try {
      localStorage.setItem('battlebike.muted', muted ? '1' : '0');
    } catch {
      /* ignore */
    }
  }

  handle(events: readonly SimEvent[], state: SimState): void {
    const sfx = this.sfx;
    if (!sfx || this.muted) return;
    for (const e of events) {
      if (e.type === 'smash') sfx.smash(e.obstacle.size);
      else if (e.type === 'crash') {
        sfx.wipeout();
        this.music?.setMuffled(true);
      } else if (e.type === 'hit') sfx.hit(e.lostBike);
      else if (e.type === 'transform') sfx.transform(e.to > e.from, state.score);
      else if (e.type === 'blocked' || e.type === 'edgeBump') sfx.blocked();
      else if (e.type === 'laneChange') sfx.lane();
      else if (e.type === 'nearMiss') sfx.nearMiss();
    }
  }

  /** A new run has started. */
  restart(): void {
    this.music?.setMuffled(false);
  }

  update(state: SimState, t: Tuning): void {
    this.music?.setEnergy((state.speed - t.startSpeed) / (t.maxSpeed - t.startSpeed));
  }
}

/**
 * Render the first `seconds` of the soundtrack without playing it and report
 * how loud it is, second by second. Used by automated checks.
 */
export async function measureMusic(seconds: number): Promise<{ peak: number; rms: number[] }> {
  const rate = 44100;
  const ctx = new OfflineAudioContext(2, Math.floor(rate * seconds), rate);
  const music = new Music(ctx, ctx.destination);
  music.setEnergy(0.6);
  music.scheduleUntil(seconds);
  const buffer = await ctx.startRendering();
  const data = buffer.getChannelData(0);
  let peak = 0;
  const rms: number[] = [];
  for (let s = 0; s < seconds; s++) {
    let sum = 0;
    for (let i = s * rate; i < (s + 1) * rate && i < data.length; i++) {
      peak = Math.max(peak, Math.abs(data[i]));
      sum += data[i] * data[i];
    }
    rms.push(Math.round(Math.sqrt(sum / rate) * 1000) / 1000);
  }
  return { peak: Math.round(peak * 1000) / 1000, rms };
}
