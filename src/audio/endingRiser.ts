/**
 * The ending's riser (src/ending.ts, GameAudio.setEnding): a major chord with an added ninth, sawtooths and triangles a
 * little detuned, over swelling noise, through a low-pass that opens as it climbs an octave. On its own so the sound
 * lab (sounds.html) renders the very same sound offline.
 */
const RATIOS = [1, 1.25, 1.5, 2, 2.25, 3];

export interface Riser {
  gain: GainNode;
  oscs: OscillatorNode[];
  noise: AudioBufferSourceNode;
  filter: BiquadFilterNode;
}

/** Make the riser, silent, into `dest`. */
export function makeRiser(ctx: BaseAudioContext, dest: AudioNode): Riser {
  const gain = ctx.createGain();
  gain.gain.value = 0;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 300;
  filter.Q.value = 2;
  filter.connect(gain);
  gain.connect(dest);
  const oscs = RATIOS.map((r, i) => {
    const o = ctx.createOscillator();
    o.type = i % 2 ? 'sawtooth' : 'triangle';
    o.frequency.value = 110 * r;
    o.detune.value = (i - 2.5) * 4;
    o.connect(filter);
    o.start();
    return o;
  });
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  noise.loop = true;
  noise.connect(filter);
  noise.start();
  return { gain, oscs, noise, filter };
}

/**
 * Set the riser to `k` (0 to 1) at `now`: up an octave and open, louder as it climbs (0.1 at the top, or `peak`); at 0
 * it is cut quickly and stopped (returns false: it is spent).
 */
export function setRiser(r: Riser, k: number, now: number, muted = false, peak = 0.1): boolean {
  const u = Math.max(0, Math.min(1, k));
  r.oscs.forEach((o, i) => o.frequency.setTargetAtTime(110 * RATIOS[i] * Math.pow(2, u), now, 0.05));
  r.filter.frequency.setTargetAtTime(300 + 7000 * u * u, now, 0.05);
  r.gain.gain.setTargetAtTime(muted ? 0 : peak * u * u, now, u > 0 ? 0.05 : 0.02);
  if (u > 0) return true;
  const stopAt = now + 0.3;
  for (const o of r.oscs) o.stop(stopAt);
  r.noise.stop(stopAt);
  return false;
}
