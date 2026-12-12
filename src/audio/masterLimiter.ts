// (its own module so the music lab can use it without the game's renderer)
/**
 * The master limiter: everything passes through it on its way to the speakers. A fast compressor just under
 * full scale, so ordinary play is untouched and only the summed peaks (a smash over a loud bar) are held down.
 * A trim in front of it pays back the make-up gain the browser's compressor adds (about +1 dB at these settings),
 * so the mix is as loud as before.
 */
export function masterLimiter(ctx: BaseAudioContext): { input: AudioNode; output: AudioNode } {
  const trim = ctx.createGain();
  trim.gain.value = 0.89;
  const c = ctx.createDynamicsCompressor();
  c.threshold.value = -3;
  c.knee.value = 2;
  c.ratio.value = 20;
  c.attack.value = 0.001;
  c.release.value = 0.12;
  trim.connect(c);
  return { input: trim, output: c };
}
