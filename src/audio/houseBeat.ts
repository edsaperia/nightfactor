/**
 * House beats to try under the starfield (the reprise lab; Ed, 2026-12-14: "It would be also good to try some 4 on the
 * floor house beats during starfield, e.g. k-.-hh-hh-k-.-hh-hh-k-.-hh-hh-k-.-hh-hh"): a small synthesised kit (kick,
 * ghost kick, closed and open hats, clap; our own) and a few patterns, a bar of sixteen sixteenths at a time, at the
 * starfield music's own tempo (the lab lays one under each of hyperspace's bars as the music lays it). Lab only.
 *
 * Cost, each hit's nodes: a kick 2 (a sine and its gain), a hat 3 (noise, high-pass, gain), a clap 3 (noise, band-pass,
 * gain); HOUSE_COST gives each pattern's nodes a bar (a bar is 1.43 s at 167.5 beats a minute).
 */

/** A step's hits: k kick, g ghost kick, h closed hat, o open hat, c clap; '-' none. Bars of 16, space-separated. */
type Bar = string;

/** The patterns: a name in plain words, and the bar for each bar of four (by the bar's place in its four). */
export const HOUSE_BEATS: readonly { name: string; bars: readonly Bar[]; swing?: number }[] = [
  { name: "Off: the starfield's own drums", bars: [] },
  { name: "Ed's: a kick on every beat, a rest, two hats", bars: ['k - h h k - h h k - h h k - h h'] },
  { name: 'With an open hat on each offbeat', bars: ['k - o h k - o h k - o h k - o h'] },
  { name: 'With a clap on 2 and 4', bars: ['k - h h kc - h h k - h h kc - h h'] },
  { name: 'Shuffled hats, a ghost kick before the one', bars: ['k - h h k - h h k - h h k - h g'], swing: 0.33 },
  {
    name: 'Half-time drop, then the kick back',
    bars: ['- - h h - - h h c - h h - - h h', 'k - h h - - h h kc - h h - - h h', 'k - o h kc - o h k - o h kc - o h', 'k - o h kc - o h k - o h kc - o hc'],
  },
];

/** Each pattern's nodes a bar (the bars of its four averaged). */
export function houseCost(index: number): number {
  const beat = HOUSE_BEATS[index];
  if (!beat || !beat.bars.length) return 0;
  const per: Record<string, number> = { k: 2, g: 2, h: 3, o: 3, c: 3 };
  let sum = 0;
  for (const bar of beat.bars) for (const step of bar.split(' ')) for (const ch of step) sum += per[ch] ?? 0;
  return sum / beat.bars.length;
}

export class HouseKit {
  readonly out: GainNode;
  private noise: AudioBuffer;

  constructor(private ctx: BaseAudioContext, destination: AudioNode) {
    this.out = ctx.createGain();
    this.out.gain.value = 0.55;
    this.out.connect(destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    let x = 1;
    for (let i = 0; i < d.length; i++) {
      x = (x * 16807) % 2147483647;
      d[i] = (x / 2147483647) * 2 - 1;
    }
  }

  /** Lay pattern `index`'s bar for bar `hb` (of hyperspace) from `start` to `end` on the context's clock. */
  bar(index: number, hb: number, start: number, end: number): void {
    const beat = HOUSE_BEATS[index];
    if (!beat || !beat.bars.length) return;
    const steps = beat.bars[((hb % beat.bars.length) + beat.bars.length) % beat.bars.length].split(' ');
    const six = (end - start) / 16;
    steps.forEach((step, i) => {
      const t = start + i * six + (beat.swing && i % 2 ? beat.swing * six : 0);
      for (const ch of step) {
        if (ch === 'k') this.kick(t, 1);
        else if (ch === 'g') this.kick(t, 0.35);
        else if (ch === 'h') this.hat(t, false);
        else if (ch === 'o') this.hat(t, true);
        else if (ch === 'c') this.clap(t);
      }
    });
  }

  /** A four-on-the-floor kick: a sine dropping fast from a click to the sub, a punch, not a boom. */
  kick(t: number, level: number): void {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.09);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(level, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
    osc.connect(g);
    g.connect(this.out);
    osc.start(t);
    osc.stop(t + 0.34);
  }

  /** A hat: bright noise, closed (short) or open (ringing on to the next sixteenth or two). */
  hat(t: number, open: boolean): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = open ? 6500 : 8000;
    const g = this.ctx.createGain();
    const len = open ? 0.2 : 0.035;
    g.gain.setValueAtTime(open ? 0.22 : 0.28, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    src.connect(f);
    f.connect(g);
    g.connect(this.out);
    src.start(t, (t * 7.3) % 0.8);
    src.stop(t + len + 0.01);
  }

  /** A clap: band-passed noise in three quick slaps and a short tail. */
  clap(t: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1400;
    f.Q.value = 1.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    for (const k of [0, 0.011, 0.022]) {
      g.gain.setValueAtTime(0.45, t + k);
      g.gain.exponentialRampToValueAtTime(0.06, t + k + 0.009);
    }
    g.gain.setValueAtTime(0.32, t + 0.033);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    src.connect(f);
    f.connect(g);
    g.connect(this.out);
    src.start(t, (t * 3.1) % 0.7);
    src.stop(t + 0.2);
  }
}
