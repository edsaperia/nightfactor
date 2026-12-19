/**
 * Loudness as broadcasters measure it (ITU-R BS.1770-4, EBU R128), for the sound lab (sounds.html) and its checks:
 * K-weighting (a high shelf for the head, a high-pass below 38 Hz), mean square in 400 ms blocks (momentary), 3 s
 * windows (short-term), and the gated integrated loudness. Pure: arrays in, numbers out.
 */

/** The K-weighting filter's two biquads at a sample rate (the standard's coefficients, made for any rate). */
export function kWeighting(rate: number): { b: number[]; a: number[] }[] {
  // the shelf (+4 dB above about 1.7 kHz)
  let f0 = 1681.974450955533;
  const G = 3.999843853973347;
  let Q = 0.7071752369554196;
  let K = Math.tan((Math.PI * f0) / rate);
  const Vh = Math.pow(10, G / 20);
  const Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const shelf = {
    b: [(Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0],
    a: [1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0],
  };
  // the high-pass (RLB)
  f0 = 38.13547087602444;
  Q = 0.5003270373238773;
  K = Math.tan((Math.PI * f0) / rate);
  a0 = 1 + K / Q + K * K;
  const high = { b: [1, -2, 1], a: [1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0] };
  return [shelf, high];
}

function filter(x: Float32Array, rate: number): Float32Array {
  let y = Float32Array.from(x);
  for (const { b, a } of kWeighting(rate)) {
    const out = new Float32Array(y.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < y.length; i++) {
      const x0 = y[i];
      const v = b[0] * x0 + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2;
      out[i] = v;
      x2 = x1;
      x1 = x0;
      y2 = y1;
      y1 = v;
    }
    y = out;
  }
  return y;
}

const lufs = (power: number) => (power > 0 ? -0.691 + 10 * Math.log10(power) : -Infinity);

export interface Loudness {
  /** gated integrated loudness, LUFS (-Infinity for silence) */
  integrated: number;
  /** the loudest 400 ms, LUFS */
  momentaryMax: number;
  /** the loudest 3 s, LUFS */
  shortMax: number;
  /** the momentary loudness every 100 ms, LUFS */
  momentary: number[];
  /** the highest sample, dBFS */
  peak: number;
}

/** The loudness of a sound, its channels (one or two) at `rate`. */
export function loudness(channels: Float32Array[], rate: number): Loudness {
  const weighted = channels.map((c) => filter(c, rate));
  const n = channels[0]?.length ?? 0;
  const hop = Math.round(rate * 0.1);
  // mean square of each 100 ms step, summed over the channels
  const steps: number[] = [];
  for (let s = 0; s * hop < n; s++) {
    let sum = 0;
    for (const w of weighted) for (let i = s * hop; i < Math.min(n, (s + 1) * hop); i++) sum += w[i] * w[i];
    steps.push(sum / hop);
  }
  const windowed = (k: number) => {
    const out: number[] = [];
    for (let s = 0; s + k <= Math.max(k, steps.length); s++) {
      let sum = 0;
      for (let j = s; j < s + k; j++) sum += steps[j] ?? 0;
      out.push(sum / k);
    }
    return out;
  };
  const blocks = windowed(4);
  const shorts = windowed(30);
  const abs = blocks.filter((p) => lufs(p) > -70);
  const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const rel = lufs(mean(abs)) - 10;
  const gated = abs.filter((p) => lufs(p) > rel);
  let peak = 0;
  for (const c of channels) for (let i = 0; i < c.length; i++) peak = Math.max(peak, Math.abs(c[i]));
  return {
    integrated: lufs(mean(gated)),
    momentaryMax: lufs(Math.max(0, ...blocks)),
    shortMax: lufs(Math.max(0, ...shorts)),
    momentary: blocks.map(lufs),
    peak: peak > 0 ? 20 * Math.log10(peak) : -Infinity,
  };
}

/**
 * How far `after` lags `before` (samples, 0 to `most`): the browser's compressor looks a few ms ahead, delaying what it
 * lets through. Found where the two match best over the loudest second.
 */
export function delayOf(before: Float32Array, after: Float32Array, most: number): number {
  const n = before.length;
  const span = Math.min(n, 48000);
  let loud = 0, at = 0;
  for (let s = 0; s + span <= n; s += Math.max(1, span >> 2)) {
    let e = 0;
    for (let i = s; i < s + span; i += 8) e += before[i] * before[i];
    if (e > loud) [loud, at] = [e, s];
  }
  let best = 0, bestScore = -Infinity;
  for (let lag = 0; lag <= most; lag++) {
    let dot = 0;
    for (let i = at; i < Math.min(n - lag, at + span); i += 2) dot += before[i] * after[i + lag];
    if (dot > bestScore) [bestScore, best] = [dot, lag];
  }
  return best;
}

/**
 * How hard a limiter worked: the most its output fell below its input, dB, over 20 ms windows of the input above
 * -30 dBFS (a limiter near full scale does nothing below that), its output's delay taken out (delayOf).
 */
export function gainReduction(before: Float32Array[], after: Float32Array[], rate: number): number {
  const w = Math.max(1, Math.round(rate * 0.02));
  const lag = before.length && after.length ? delayOf(before[0], after[0], Math.round(rate * 0.012)) : 0;
  let most = 0;
  for (let c = 0; c < Math.min(before.length, after.length); c++) {
    const x = before[c];
    const y = after[c];
    for (let s = 0; s + w + lag <= x.length; s += w) {
      let px = 0, py = 0;
      for (let i = s; i < s + w; i++) {
        px += x[i] * x[i];
        py += y[i + lag] * y[i + lag];
      }
      if (px / w < 1e-3) continue;
      most = Math.max(most, 10 * Math.log10(px / Math.max(1e-12, py)));
    }
  }
  return most;
}
