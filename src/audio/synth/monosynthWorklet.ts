// Ported from Ed's game witch (trepkasound/witch, branch claude/synth-lab, src/platform/audio/), 2026-12-08 (Ed, questions 532/533).
// The monosynth's two oscillators (platform/audio/monosynth.ts), run on the audio thread (an AudioWorklet; its code a string,
// as the mic check's in outputMeter.ts, so it needs no file of its own to serve). Saw, square and pulse are band-limited
// (PolyBLEP: each jump smoothed over a sample either side), so high notes don't alias; the pulse has its DC taken out as its width
// moves. Params: pitch (MIDI note, fractional: glide moves it), detune (cents, both: tune, bend and the LFOs' pitch), spread
// (cents: osc 1 up by it, osc 2 down; the detune knob and the LFOs' detune), semi2 (osc 2's semitones), width1/width2 (pulse,
// 0.05-0.95), level1/level2 (0-1), wave1/wave2 (0 sine, 1 saw, 2 square, 3 pulse, 4 noise). A message on its port ends it
// (a voice taken away: no more work on the audio thread).
export const SYNTH_OSC_WORKLET = `
const blep = (t, dt) => {
  if (t < dt) { t /= dt; return t + t - t * t - 1; }
  if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; }
  return 0;
};
const shape = (wave, t, dt, w) => {
  if (wave === 0) return Math.sin(2 * Math.PI * t);
  if (wave === 1) return 2 * t - 1 - blep(t, dt);
  if (wave === 4) return Math.random() * 2 - 1;
  w = wave === 2 ? 0.5 : Math.min(0.95, Math.max(0.05, w));
  return (t < w ? 1 : -1) + blep(t, dt) - blep((t - w + 1) % 1, dt) - (2 * w - 1);
};
const at = (a, i) => a.length > 1 ? a[i] : a[0];
registerProcessor("nf-monosynth-osc", class extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: "pitch", defaultValue: 60, minValue: -24, maxValue: 160, automationRate: "a-rate" },
      { name: "detune", defaultValue: 0, minValue: -4800, maxValue: 4800, automationRate: "a-rate" },
      { name: "spread", defaultValue: 0, minValue: -2400, maxValue: 2400, automationRate: "a-rate" },
      { name: "semi2", defaultValue: 0, minValue: -48, maxValue: 48, automationRate: "k-rate" },
      { name: "width1", defaultValue: 0.5, minValue: 0, maxValue: 1, automationRate: "a-rate" },
      { name: "width2", defaultValue: 0.5, minValue: 0, maxValue: 1, automationRate: "a-rate" },
      { name: "level1", defaultValue: 1, minValue: 0, maxValue: 1, automationRate: "a-rate" },
      { name: "level2", defaultValue: 0, minValue: 0, maxValue: 1, automationRate: "a-rate" },
      { name: "wave1", defaultValue: 1, minValue: 0, maxValue: 4, automationRate: "k-rate" },
      { name: "wave2", defaultValue: 1, minValue: 0, maxValue: 4, automationRate: "k-rate" },
    ];
  }
  constructor() { super(); this.p1 = 0; this.p2 = 0; this.alive = true; this.port.onmessage = () => { this.alive = false; }; }
  process(inputs, outputs, params) {
    const out = outputs[0][0], wave1 = Math.round(params.wave1[0]), wave2 = Math.round(params.wave2[0]), semi2 = params.semi2[0];
    const { pitch, detune, spread, width1, width2, level1, level2 } = params;
    let p1 = this.p1, p2 = this.p2;
    for (let i = 0; i < out.length; i++) {
      const base = at(pitch, i) - 69 + at(detune, i) / 100, s = at(spread, i) / 100;
      const dt1 = Math.min(0.5, Math.max(0, 440 * Math.pow(2, (base + s) / 12) / sampleRate));
      const dt2 = Math.min(0.5, Math.max(0, 440 * Math.pow(2, (base - s + semi2) / 12) / sampleRate));
      const l1 = at(level1, i), l2 = at(level2, i);
      let v = 0;
      if (l1 > 0) v += l1 * shape(wave1, p1, dt1, at(width1, i));
      if (l2 > 0) v += l2 * shape(wave2, p2, dt2, at(width2, i));
      out[i] = v * 0.5;
      p1 += dt1; if (p1 >= 1) p1 -= 1;
      p2 += dt2; if (p2 >= 1) p2 -= 1;
    }
    this.p1 = p1; this.p2 = p2;
    return this.alive;
  }
});
`;
