/**
 * The drum & bass gear (Ed, 2026-12-06): four styles, all synthesised, in the soundtrack's key and on
 * its chords (src/audio/harmony.ts), so changing up sounds like the same piece shifting gear.
 *
 * - liquid: a rolling two-step with ghost snares and shuffled hats under the synthwave's own bassline,
 *   Rhodes-like chords and the soundtrack's own hook on top, in half time.
 * - neuro: a tight two-step, a growling reese bass (two detuned saws, driven and swept), dark stabs.
 * - jumpup: a bouncy two-step and a wobble bass (a filter swept in time), a hoover-like stab.
 * - amen: a chopped breakbeat in the manner of the classic jungle breaks (played by the drum synths,
 *   no samples), a ride, a deep sub, a wide pad and bell arpeggios.
 *
 * Every note is laid on a bar plan (src/audio/tempo.ts), so the tempo can change from beat to beat.
 */
import { type Chord, hz, seventh, SCALE } from './harmony';
import { newSoundOf, SLOT } from './newSound';
import { type BarPlan, type DnbStyle, type MusicMix, stepTime } from './tempo';

export interface Kit {
  ctx: BaseAudioContext;
  /** the gear's bus for drums (not ducked) */
  drums: AudioNode;
  /** the gear's bus that ducks on each kick */
  pumped: GainNode;
  reverb: AudioNode;
  delay: AudioNode;
  noise: AudioBuffer;
  /** each part's level now */
  mix: () => MusicMix;
  /** count sources made, for the cost readout */
  made: (n: number) => void;
  /** the soundtrack's hook for this bar, played into `out`; with `half`, in half time (this bar is that half of the hook's bar) */
  lead: (bar: number, chord: Chord, out: AudioNode, level: number, half?: 0 | 1) => void;
  /** the synthwave's own growling bass, playing these notes in this bar (the last one sliding down if `slide`) */
  bass: (chord: Chord, notes: [number, number, number][], slide: boolean) => void;
}

/**
 * Liquid's bassline is the synthwave's own (Ed, 2026-12-06: "keep the synthwave bassline for liquid"):
 * the same growling bass playing the same figure on each chord's root, long, a stab, long, a stab, so the
 * bass carries straight through the gear change while the drums and keys change around it.
 */
const SYNTHWAVE_BASSLINE: [number, number, number][] = [[0, 6, 0], [6, 2, 0], [8, 5, 0], [14, 2, 0]];

interface Groove {
  kick: number[];
  snare: number[];
  ghost: number[];
  /** [step, level, open] */
  hats: [number, number, boolean][];
  ride?: number[];
}

const two = (s: number[], level: number, open: number[] = []): [number, number, boolean][] =>
  s.map((x) => [x, level, open.includes(x)]);

function groove(style: DnbStyle, bar: number): Groove {
  const v = bar % 4;
  const last = bar % 8 === 7;
  switch (style) {
    case 'liquid':
      return {
        kick: v === 3 ? [0, 10, 11] : [0, 10],
        snare: last ? [4, 12, 14, 15] : [4, 12],
        ghost: [7, 9, 15].filter((s) => !(last && s === 15)),
        hats: [...two([2, 6, 10, 14], 0.9, v === 1 ? [14] : []), ...two([0, 4, 8, 12, 1, 3, 5, 7, 9, 11, 13, 15], 0.32)],
      };
    case 'neuro':
      return {
        kick: v % 2 === 1 ? [0, 10, 11] : [0, 10],
        snare: last ? [4, 12, 13, 14, 15] : [4, 12],
        ghost: [14],
        hats: two([2, 6, 10, 14], 0.8).concat(two([0, 8], 0.35)),
      };
    case 'jumpup':
      return {
        kick: v === 3 ? [0, 3, 10] : [0, 10],
        snare: last ? [4, 12, 14] : [4, 12],
        ghost: [7],
        hats: two([2, 6, 10, 14], 1, [6, 14]),
      };
    case 'amen':
      // A chopped break: the kick pairs and the snare's stutters move round over four bars.
      return {
        kick: v === 2 ? [0, 2, 10] : v === 3 ? [0, 2, 11] : [0, 2, 10, 11],
        snare: v === 3 ? [4, 7, 9, 12, 14] : v === 2 ? [4, 7, 9, 14] : [4, 7, 9, 12, 15],
        ghost: v === 3 ? [13, 15] : [6, 13],
        hats: [],
        ride: [0, 2, 4, 6, 8, 10, 12, 14],
      };
  }
}

export class DnbGear {
  private drive: WaveShaperNode;
  private driveIn: GainNode;
  private driveOut: GainNode;
  /** the part levels for what is being laid now */
  private m: MusicMix = { drums: 1, bass: 1, chords: 1, lead: 1, fx: 1 };

  constructor(private k: Kit) {
    const ctx = k.ctx;
    // The reese's overdrive.
    this.drive = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * 3.2) * 0.85;
    }
    this.drive.curve = curve;
    this.drive.oversample = '2x';
    this.driveIn = ctx.createGain();
    this.driveIn.connect(this.drive);
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 3200;
    const level = ctx.createGain();
    level.gain.value = 0.38;
    this.driveOut = level;
    this.drive.connect(tone);
    tone.connect(level);
    level.connect(k.pumped);
  }

  /** One bar of the style. `bar` counts bars since the gear came in. */
  bar(p: BarPlan, bar: number, chord: Chord, style: DnbStyle, energy: number, withDrums = true): void {
    const at = (s: number) => stepTime(p, s);
    this.m = this.k.mix();
    this.driveOut.gain.setValueAtTime(0.38 * this.m.bass, at(0));
    if (withDrums) this.drums(p, bar, style, energy);

    switch (style) {
      case 'liquid':
        // The synthwave's slide down on every other bar, as it plays it.
        this.k.bass(chord, SYNTHWAVE_BASSLINE, bar % 2 === 1);
        this.keys(chord, p, bar);
        this.pad(chord, at(0), p.end - at(0), 0.028, 900);
        // The hook in half time, in the second half of every 32 bars.
        if (bar % 32 >= 16) this.k.lead(Math.floor(bar / 2), chord, this.k.pumped, 0.8, (bar % 2) as 0 | 1);
        break;
      case 'neuro':
        this.reese(chord, p, [[0, 4, 0], [4, 2, 0], [7, 3, 12], [10, 2, 0], [12, 4, -2]], energy);
        if (bar % 2 === 1) this.stab(chord, at(6), at(7) - at(6));
        if (bar % 4 === 3) this.stab(chord, at(14), at(15) - at(14));
        this.pad(chord, at(0), p.end - at(0), 0.018, 500);
        break;
      case 'jumpup':
        this.wobble(chord, p, bar, energy);
        if (bar % 2 === 0) for (const s of [0, 3, 6]) this.hoover(chord, at(s), at(s + 2) - at(s));
        break;
      case 'amen':
        this.sub(chord, p, [[0, 8, 0], [8, 6, 0], [14, 2, 7]], 0.55);
        this.pad(chord, at(0), p.end - at(0), 0.04, 1200);
        this.bells(chord, p, bar);
        if (bar % 16 >= 8) this.k.lead(bar, chord, this.k.pumped, 0.6);
        break;
    }
  }

  /**
   * One bar of the style's drums alone: its kit, its pattern and its roll at the end of each eight bars.
   * The gear plays them under its own bars; hyperspace's Sequencer plays Liquid's (Ed, 2026-12-08).
   */
  drums(p: BarPlan, bar: number, style: DnbStyle, energy: number): void {
    const at = (s: number) => stepTime(p, s);
    this.m = this.k.mix();
    const g = groove(style, bar);
    for (const s of g.kick) this.kick(at(s), at(s + 2.5));
    for (const s of g.snare) this.snare(at(s), style === 'amen' && s !== 4 && s !== 12 ? 0.7 : 1);
    for (const s of g.ghost) this.ghost(at(s));
    const hatLevel = 0.75 + 0.25 * energy;
    for (const [s, level, open] of g.hats) this.hat(at(s), level * hatLevel, open);
    if (g.ride) for (const s of g.ride) this.ride(at(s), s % 4 === 2 ? 1 : 0.6);
    if (bar % 8 === 7 && style !== 'amen') this.roll(p);
  }

  // --- The rise into the gear, the hit on its first downbeat, and the power-down out of it ----------

  /** A rising noise sweep and an accelerating snare roll through one bar, into the drop. */
  riser(p: BarPlan, to: AudioNode): void {
    const ctx = this.k.ctx;
    const fx = this.k.mix().fx;
    const t0 = p.beats[0];
    const t1 = p.end;
    const src = this.noiseSrc(t0, t1 - t0 + 0.05);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.6;
    bp.frequency.setValueAtTime(300, t0);
    bp.frequency.exponentialRampToValueAtTime(9000, t1);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.32 * fx), t1 - 0.02);
    gain.gain.linearRampToValueAtTime(0.0001, t1);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(to);
    gain.connect(this.k.reverb);
    const at = (s: number) => stepTime(p, s);
    const steps = [0, 2, 4, 6, 8, 9, 10, 11, 12, 12.5, 13, 13.5, 14, 14.5, 15, 15.5];
    if (fx > 0) steps.forEach((s, i) => this.snareTo(at(s), (0.2 + 0.6 * (i / steps.length)) * fx, to));
  }

  /** The first downbeat of the gear: a crash and a falling sub boom. */
  impact(t: number): void {
    const ctx = this.k.ctx;
    const fx = this.k.mix().fx;
    if (fx <= 0) return;
    const crash = this.noiseHit(t, 1.6, 5200, 'highpass', 0.22 * fx, this.k.drums);
    crash.connect(this.k.reverb);
    const osc = ctx.createOscillator();
    this.k.made(1);
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(70, t);
    osc.frequency.exponentialRampToValueAtTime(30, t + 1.2);
    gain.gain.setValueAtTime(0.7 * fx, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 1.3);
    osc.connect(gain);
    gain.connect(this.k.drums);
    osc.start(t);
    osc.stop(t + 1.35);
  }

  /** A falling swoop through the last bar of the gear, on the way back down. */
  powerDown(p: BarPlan): void {
    const ctx = this.k.ctx;
    const fx = this.k.mix().fx;
    if (fx <= 0) return;
    const t0 = p.beats[2];
    const t1 = p.end;
    const osc = ctx.createOscillator();
    this.k.made(1);
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(880, t0);
    osc.frequency.exponentialRampToValueAtTime(45, t1);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3000, t0);
    lp.frequency.exponentialRampToValueAtTime(200, t1);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(0.12 * fx, t0 + 0.05);
    gain.gain.linearRampToValueAtTime(0.0001, t1);
    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this.k.drums);
    osc.start(t0);
    osc.stop(t1 + 0.02);
  }

  // --- Drums ------------------------------------------------------------------------------------

  private kick(t: number, duckEnd: number): void {
    const ctx = this.k.ctx;
    const ns = newSoundOf(ctx);
    if (ns?.kit) {
      ns.drum(SLOT.kick, t, this.m.drums, this.k.drums);
      this.duckFrom(t, duckEnd);
      return;
    }
    const osc = ctx.createOscillator();
    this.k.made(1);
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(190, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.07);
    gain.gain.setValueAtTime(Math.max(0.002, this.m.drums), t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(gain);
    gain.connect(this.k.drums);
    osc.start(t);
    osc.stop(t + 0.3);
    this.noiseHit(t, 0.01, 3500, 'highpass', 0.3 * this.m.drums, this.k.drums);
    const g = this.k.pumped.gain;
    g.setValueAtTime(0.35, t);
    g.linearRampToValueAtTime(1, duckEnd);
  }

  /**
   * Hyperspace's kit (Ed, 2026-12-08: "a bigger kick and a bit more IDM-y and funky, but maybe with a
   * steady sub-kick"): Liquid's snare, ghosts and hats played as a broken, funky pattern, with a bigger
   * kick and a soft sub-kick on all four beats underneath to keep the pulse steady.
   * - kicks: syncopated, a new placement every two bars (on the "e" and "a" as often as the beat);
   * - snares on two and four, ghost snares around them, chosen afresh each bar;
   * - sixteenth hats with a swing and uneven accents, an open hat now and then, the odd one dropped;
   * - now and then a ratchet (a snare roll in thirty-seconds) into the next bar, or a kick stutter.
   * Every choice comes from the bar's number, so it is the same each time round but keeps changing.
   */
  idmDrums(p: BarPlan, bar: number, energy: number): void {
    this.m = this.k.mix();
    const d = this.m.drums;
    if (d <= 0) return;
    const at = (s: number) => stepTime(p, s);
    // A small hash of the bar and a salt, 0 to 1: the pattern's choices, fixed per bar.
    const h = (salt: number) => {
      let x = (bar * 374761393 + salt * 668265263) >>> 0;
      x = Math.imul(x ^ (x >>> 13), 1274126177);
      return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
    };
    // The steady sub-kick: every beat, felt more than heard.
    for (const s of [0, 4, 8, 12]) this.subKick(at(s), 0.55 * d);
    // The big kick, syncopated.
    const kicks = [[0, 6, 10], [0, 3, 10, 13], [0, 7, 10], [0, 2, 11, 14], [0, 6, 9, 11], [0, 3, 8, 14]][Math.floor(bar / 2) % 6];
    const stutter = bar % 8 === 5;
    const hits = stutter ? [...kicks.filter((s) => s < 8), 8, 8.5, 9, ...kicks.filter((s) => s > 9)] : kicks;
    hits.forEach((s, i) => this.bigKick(at(s), hits[i + 1] !== undefined ? at(Math.min(hits[i + 1], s + 3)) : at(s + 3), s % 1 ? 0.6 : 1));
    // The backbone on two and four, ghosts around it.
    for (const s of [4, 12]) this.snare(at(s), 1);
    const ns = newSoundOf(this.k.ctx);
    const kit = ns?.kit ? ns : null;
    for (const [s, salt] of [[1, 1], [7, 2], [9, 3], [11, 4], [15, 5]] as const) {
      if (h(salt) < 0.45 && kit) kit.drum(SLOT.snare2, at(s), (0.18 + 0.14 * h(salt + 10)) * d, this.k.drums, 1.06);
      else if (h(salt) < 0.45) this.noiseHit(at(s), 0.06, 2200, 'bandpass', (0.1 + 0.08 * h(salt + 10)) * d, this.k.drums, 0.9);
    }
    // A ratchet into the next bar now and then: a snare roll in thirty-seconds, rising.
    if (bar % 4 === 3 && h(20) < 0.7) {
      for (let i = 0; i < 6; i++) if (kit) kit.drum(SLOT.snare, at(13 + i * 0.5), (0.2 + i * 0.08) * d, this.k.drums, 1 + i * 0.03);
      else this.noiseHit(at(13 + i * 0.5), 0.05, 1900 + i * 150, 'bandpass', (0.12 + i * 0.05) * d, this.k.drums, 0.8);
    }
    // Swung, unevenly accented sixteenth hats.
    const swing = 0.18;
    const hatLevel = (0.75 + 0.25 * energy) * d;
    for (let s = 0; s < 16; s++) {
      if (h(30 + s) < 0.08) continue; // the odd one dropped
      const t = at(s + (s % 2 ? swing : 0));
      const accent = s % 4 === 2 ? 1 : s % 2 ? 0.35 + 0.3 * h(50 + s) : 0.5;
      const open = (s === 6 || s === 14) && h(70 + s) < 0.35;
      if (kit) kit.drum(open ? SLOT.hatOpen : s % 4 === 2 ? SLOT.hatMid : SLOT.hat, t, accent * hatLevel, this.k.drums);
      else this.noiseHit(t, open ? 0.13 : 0.026, 9000, 'highpass', accent * 0.12 * hatLevel, this.k.drums);
    }
  }

  /** A big kick: a deeper, longer body, a knock and a click; ducks the gear's bus like the usual kick. */
  private bigKick(t: number, duckEnd: number, level: number): void {
    const ctx = this.k.ctx;
    const l = level * this.m.drums;
    const ns = newSoundOf(ctx);
    if (ns?.kit) {
      ns.drum(SLOT.kick, t, 1.3 * l, this.k.drums, 0.94);
      this.duckFrom(t, duckEnd);
      return;
    }
    const body = ctx.createOscillator();
    const knock = ctx.createOscillator();
    knock.type = 'triangle';
    this.k.made(2);
    body.frequency.setValueAtTime(220, t);
    body.frequency.exponentialRampToValueAtTime(44, t + 0.09);
    knock.frequency.setValueAtTime(160, t);
    knock.frequency.exponentialRampToValueAtTime(90, t + 0.04);
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.002, 1.15 * l), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
    const kg = ctx.createGain();
    kg.gain.setValueAtTime(Math.max(0.002, 0.45 * l), t);
    kg.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    body.connect(g);
    knock.connect(kg);
    g.connect(this.k.drums);
    kg.connect(this.k.drums);
    body.start(t);
    body.stop(t + 0.44);
    knock.start(t);
    knock.stop(t + 0.07);
    this.noiseHit(t, 0.012, 3200, 'highpass', 0.35 * l, this.k.drums);
    this.duckFrom(t, duckEnd);
  }

  /** The gear's pumped bus ducked on a kick at `t`, back up by `duckEnd`. */
  private duckFrom(t: number, duckEnd: number): void {
    const pg = this.k.pumped.gain;
    pg.setValueAtTime(0.35, t);
    pg.linearRampToValueAtTime(1, duckEnd);
  }

  /** The sub-kick: a soft, low sine thump with no click, under the beat. It does not duck anything. */
  private subKick(t: number, level: number): void {
    const ctx = this.k.ctx;
    const osc = ctx.createOscillator();
    this.k.made(1);
    osc.frequency.setValueAtTime(62, t);
    osc.frequency.exponentialRampToValueAtTime(44, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(level, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    osc.connect(g);
    g.connect(this.k.drums);
    osc.start(t);
    osc.stop(t + 0.28);
  }

  private snare(t: number, level = 1): void {
    this.snareTo(t, level * this.m.drums, this.k.drums);
  }

  private snareTo(t: number, level: number, to: AudioNode): void {
    const ctx = this.k.ctx;
    const ns = newSoundOf(ctx);
    if (ns?.kit) {
      const g = ns.drum(SLOT.snare, t, level, to);
      if (g && level > 0.5) g.connect(this.k.reverb);
      return;
    }
    const osc = ctx.createOscillator();
    this.k.made(1);
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, t);
    osc.frequency.exponentialRampToValueAtTime(170, t + 0.08);
    gain.gain.setValueAtTime(Math.max(0.002, 0.42 * level), t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(gain);
    gain.connect(to);
    osc.start(t);
    osc.stop(t + 0.14);
    const crack = this.noiseHit(t, 0.17, 1800, 'bandpass', 0.6 * level, to, 0.8);
    if (level > 0.5) crack.connect(this.k.reverb);
  }

  private ghost(t: number): void {
    const ns = newSoundOf(this.k.ctx);
    if (ns?.kit) {
      ns.drum(SLOT.snare2, t, 0.22 * this.m.drums, this.k.drums, 1.06);
      return;
    }
    this.noiseHit(t, 0.06, 2200, 'bandpass', 0.13 * this.m.drums, this.k.drums, 0.9);
  }

  private hat(t: number, level: number, open: boolean): void {
    const ns = newSoundOf(this.k.ctx);
    if (ns?.kit) {
      ns.drum(open ? SLOT.hatOpen : SLOT.hat, t, level * this.m.drums, this.k.drums);
      return;
    }
    this.noiseHit(t, open ? 0.14 : 0.028, 9000, 'highpass', level * 0.13 * this.m.drums, this.k.drums);
  }

  private ride(t: number, level: number): void {
    const ns = newSoundOf(this.k.ctx);
    if (ns?.kit) {
      ns.drum(SLOT.ride, t, level * this.m.drums, this.k.drums);
      return;
    }
    this.noiseHit(t, 0.32, 6500, 'bandpass', level * 0.07 * this.m.drums, this.k.drums, 2.5);
  }

  /** A snare roll through the last beat of a phrase. */
  private roll(p: BarPlan): void {
    const ns = newSoundOf(this.k.ctx);
    if (ns?.kit) {
      for (const s of [13, 13.5, 14, 14.5, 15, 15.5]) ns.drum(SLOT.snare, stepTime(p, s), (0.25 + (s - 13) * 0.1) * this.m.drums, this.k.drums);
      return;
    }
    for (const s of [13, 13.5, 14, 14.5, 15, 15.5]) this.noiseHit(stepTime(p, s), 0.08, 1900, 'bandpass', (0.16 + (s - 13) * 0.06) * this.m.drums, this.k.drums, 0.8);
  }

  // --- Bass -------------------------------------------------------------------------------------

  /** A round sub: a sine with a quiet triangle an octave up (so a phone speaker hears it). */
  private sub(chord: Chord, p: BarPlan, notes: [number, number, number][], level: number): void {
    const ctx = this.k.ctx;
    level = Math.max(0.0002, level * this.m.bass);
    for (const [s, len, off] of notes) {
      const t = stepTime(p, s);
      const dur = (stepTime(p, s + len) - t) * 0.95;
      const f = hz(chord.root + off);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(level, t + 0.012);
      gain.gain.setValueAtTime(level, t + dur - 0.03);
      gain.gain.linearRampToValueAtTime(0.0001, t + dur);
      gain.connect(this.k.pumped);
      for (const [type, mult, l] of [['sine', 1, 1], ['triangle', 2, 0.18]] as const) {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = f * mult;
        const m = ctx.createGain();
        m.gain.value = l;
        osc.connect(m);
        m.connect(gain);
        osc.start(t);
        osc.stop(t + dur + 0.02);
      }
      this.k.made(2);
    }
  }

  /** The reese: two detuned saws and a sub, driven, with the filter swept through each note. */
  private reese(chord: Chord, p: BarPlan, notes: [number, number, number][], energy: number): void {
    const ctx = this.k.ctx;
    const ns = newSoundOf(ctx);
    for (const [s, len, off] of notes) {
      const t = stepTime(p, s);
      const dur = (stepTime(p, s + len) - t) * 0.96;
      const f = hz(chord.root + off);
      if (ns?.synth) {
        ns.inst('reese', [this.k.pumped]).note(chord.root + off, t, dur, this.m.bass, { bright: 0.8 + 0.6 * energy });
        this.subTone(hz(chord.root), t, dur, 0.4 * this.m.bass);
        continue;
      }
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 5;
      const open = 900 + 900 * energy;
      lp.frequency.setValueAtTime(220, t);
      lp.frequency.exponentialRampToValueAtTime(open, t + dur * 0.45);
      lp.frequency.exponentialRampToValueAtTime(260, t + dur);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.55, t + 0.01);
      gain.gain.setValueAtTime(0.55, t + dur - 0.02);
      gain.gain.linearRampToValueAtTime(0.0001, t + dur);
      for (const detune of [-24, 24]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = f * 2;
        osc.detune.value = detune;
        osc.connect(lp);
        osc.start(t);
        osc.stop(t + dur + 0.02);
      }
      lp.connect(gain);
      gain.connect(this.driveIn);
      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.frequency.value = hz(chord.root);
      sg.gain.setValueAtTime(0.0001, t);
      sg.gain.linearRampToValueAtTime(0.4 * this.m.bass, t + 0.012);
      sg.gain.setValueAtTime(0.4 * this.m.bass, t + dur - 0.02);
      sg.gain.linearRampToValueAtTime(0.0001, t + dur);
      sub.connect(sg);
      sg.connect(this.k.pumped);
      sub.start(t);
      sub.stop(t + dur + 0.02);
      this.k.made(3);
    }
  }

  /** The wobble: a square and a saw through a resonant filter swept by an oscillator in time with the beat. */
  private wobble(chord: Chord, p: BarPlan, bar: number, energy: number): void {
    const ctx = this.k.ctx;
    // How fast it wobbles, in wobbles a beat, changes from bar to bar.
    const rates = [[2, 2], [1, 4], [2, 3], [4, 4]][bar % 4];
    const notes: [number, number, number, number][] = [[0, 6, 0, rates[0]], [6, 2, 12, 4], [8, 6, 0, rates[1]], [14, 2, 7, 4]];
    for (const [s, len, off, rate] of notes) {
      const t = stepTime(p, s);
      const dur = (stepTime(p, s + len) - t) * 0.95;
      const beat = p.stepLen[Math.min(3, Math.floor(s / 4))] * 4;
      const f = hz(chord.root + off);
      const ns = newSoundOf(ctx);
      if (ns?.synth) {
        const w = ns.inst('wobble', [this.k.pumped]);
        w.synth.lfoRateAt(rate / beat, t);
        w.note(chord.root + off, t, dur, this.m.bass, { bright: 0.8 + 0.5 * energy });
        this.subTone(f, t, dur, 0.36 * this.m.bass);
        continue;
      }
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 11;
      lp.frequency.value = 520 + 200 * energy;
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = rate / beat;
      const depth = ctx.createGain();
      depth.gain.value = 420 + 300 * energy;
      lfo.connect(depth);
      depth.connect(lp.frequency);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.32, t + 0.01);
      gain.gain.setValueAtTime(0.32, t + dur - 0.02);
      gain.gain.linearRampToValueAtTime(0.0001, t + dur);
      for (const [type, mult] of [['square', 2], ['sawtooth', 2.003]] as const) {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = f * mult;
        osc.connect(lp);
        osc.start(t);
        osc.stop(t + dur + 0.02);
      }
      lp.connect(gain);
      gain.connect(this.driveIn);
      lfo.start(t);
      lfo.stop(t + dur + 0.02);
      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.frequency.value = f;
      sg.gain.setValueAtTime(0.0001, t);
      sg.gain.linearRampToValueAtTime(0.36 * this.m.bass, t + 0.012);
      sg.gain.setValueAtTime(0.36 * this.m.bass, t + dur - 0.02);
      sg.gain.linearRampToValueAtTime(0.0001, t + dur);
      sub.connect(sg);
      sg.connect(this.k.pumped);
      sub.start(t);
      sub.stop(t + dur + 0.02);
      this.k.made(4);
    }
  }

  /** A clean sine sub under the new sound's reese and wobble (as under today's). */
  private subTone(f: number, t: number, dur: number, level: number): void {
    const ctx = this.k.ctx;
    const sub = ctx.createOscillator();
    this.k.made(1);
    const sg = ctx.createGain();
    sub.frequency.value = f;
    sg.gain.setValueAtTime(0.0001, t);
    sg.gain.linearRampToValueAtTime(level, t + 0.012);
    sg.gain.setValueAtTime(level, t + dur - 0.02);
    sg.gain.linearRampToValueAtTime(0.0001, t + dur);
    sub.connect(sg);
    sg.connect(this.k.pumped);
    sub.start(t);
    sub.stop(t + dur + 0.02);
  }

  // --- Above the bass ---------------------------------------------------------------------------

  /** Rhodes-like chords: sine and a soft octave, struck and fading, on the one and the "and" of three. */
  private keys(chord: Chord, p: BarPlan, bar: number): void {
    const ctx = this.k.ctx;
    const notes = [chord.tones[1], chord.tones[2], seventh(chord), 12 + chord.tones[1]].map((x) => chord.root + 36 + x);
    for (const [s, len, base] of [[0, 6, 0.05], [10, 4, 0.035]] as const) {
      if (s === 10 && bar % 2 === 1) continue;
      const level = Math.max(0.0002, base * this.m.chords);
      const t = stepTime(p, s);
      const dur = stepTime(p, s + len) - t;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(level, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(level * 0.3, t + dur);
      gain.gain.linearRampToValueAtTime(0.0001, t + dur + 0.15);
      gain.connect(this.k.pumped);
      gain.connect(this.k.reverb);
      for (const m of notes) {
        for (const [type, mult, l] of [['sine', 1, 1], ['triangle', 2, 0.15]] as const) {
          const osc = ctx.createOscillator();
          osc.type = type;
          osc.frequency.value = hz(m) * mult;
          const mg = ctx.createGain();
          mg.gain.value = l / notes.length;
          osc.connect(mg);
          mg.connect(gain);
          osc.start(t);
          osc.stop(t + dur + 0.2);
        }
      }
      this.k.made(notes.length * 2);
    }
  }

  /** A slow, wide chord. */
  private pad(chord: Chord, t: number, length: number, level: number, bright: number): void {
    const ctx = this.k.ctx;
    level = Math.max(0.0002, level * this.m.chords);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(bright * 0.6, t);
    lp.frequency.linearRampToValueAtTime(bright, t + length * 0.6);
    lp.frequency.linearRampToValueAtTime(bright * 0.7, t + length);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(level, t + 0.3);
    gain.gain.setValueAtTime(level, t + length - 0.1);
    gain.gain.linearRampToValueAtTime(0.0001, t + length + 0.25);
    lp.connect(gain);
    gain.connect(this.k.pumped);
    gain.connect(this.k.reverb);
    for (const tone of chord.tones) {
      for (const detune of [-10, 9]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = hz(chord.root + 24 + tone);
        osc.detune.value = detune;
        osc.connect(lp);
        osc.start(t);
        osc.stop(t + length + 0.3);
      }
    }
    this.k.made(6);
  }

  /** A dark, short minor stab. */
  private stab(chord: Chord, t: number, len: number): void {
    const ctx = this.k.ctx;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(2200, t);
    bp.frequency.exponentialRampToValueAtTime(700, t + len);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.11 * this.m.chords, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, t + len + 0.1);
    bp.connect(gain);
    gain.connect(this.k.pumped);
    gain.connect(this.k.delay);
    for (const x of [0, chord.tones[1], 6]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = hz(chord.root + 36 + x);
      osc.connect(bp);
      osc.start(t);
      osc.stop(t + len + 0.12);
    }
    this.k.made(3);
  }

  /** A hoover-like stab: detuned saws bending down into the note. */
  private hoover(chord: Chord, t: number, len: number): void {
    const ctx = this.k.ctx;
    const ns = newSoundOf(ctx);
    if (ns?.synth) {
      ns.inst('hoover', [this.k.pumped, this.k.delay]).note(chord.root + 36, t, len, this.m.lead, { bendIn: 2, bendFor: 0.08 });
      return;
    }
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 2;
    lp.frequency.setValueAtTime(3600, t);
    lp.frequency.exponentialRampToValueAtTime(900, t + len);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.085 * this.m.lead, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t + len + 0.05);
    lp.connect(gain);
    gain.connect(this.k.pumped);
    gain.connect(this.k.delay);
    const f = hz(chord.root + 36);
    for (const detune of [-30, 0, 30]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.detune.value = detune;
      osc.frequency.setValueAtTime(f * 1.12, t);
      osc.frequency.exponentialRampToValueAtTime(f, t + 0.08);
      osc.connect(lp);
      osc.start(t);
      osc.stop(t + len + 0.08);
    }
    this.k.made(3);
  }

  /** Bell arpeggios up the pentatonic in eighths, every other bar, into the echo. */
  private bells(chord: Chord, p: BarPlan, bar: number): void {
    if (bar % 2 === 1) return;
    const ctx = this.k.ctx;
    const home = SCALE.findIndex((m) => m % 12 === (chord.root + chord.tones[0]) % 12 && m >= 64);
    const start = home < 0 ? 4 : home;
    [0, 1, 2, 4, 3, 2].forEach((d, i) => {
      const t = stepTime(p, i * 2);
      const midi = SCALE[Math.min(SCALE.length - 1, start + d)];
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = hz(midi + 12);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.05 * this.m.lead, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      osc.connect(gain);
      gain.connect(this.k.pumped);
      gain.connect(this.k.delay);
      osc.start(t);
      osc.stop(t + 0.52);
      this.k.made(1);
    });
  }

  // --- Plumbing ---------------------------------------------------------------------------------

  private noiseSrc(t: number, dur: number): AudioBufferSourceNode {
    const src = this.k.ctx.createBufferSource();
    src.buffer = this.k.noise;
    src.loop = true;
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur);
    this.k.made(1);
    return src;
  }

  private noiseHit(t: number, decay: number, freq: number, type: BiquadFilterType, level: number, to: AudioNode, q = 0.7): AudioNode {
    const ctx = this.k.ctx;
    const src = this.noiseSrc(t, decay + 0.02);
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + decay);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(to);
    return gain;
  }
}
