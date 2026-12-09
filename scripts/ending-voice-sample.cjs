#!/usr/bin/env node
/**
 * The ending's voice as heard (for Ed to approve): the line through the game's own phone line (src/audio/endingVoice.ts,
 * a Whisper with ENDING_VOICE), with the soundtrack under it at the ending's level (VOICE_MUSIC), 3 s of the curve's
 * quiet before it and the beat after it, rendered offline in headless Chromium on the game's code (a Vite dev server),
 * through the game's master limiter, written as MP3. Also measures the voice against the music in the speech band (300 to 3,400 Hz).
 *
 *   node scripts/ending-voice-sample.cjs [--out DIR] [--voice-wav] [--file public/ending/voice.m4a ...more files to compare]
 *   (--voice-wav also writes the voice alone, as heard, as WAV, to measure it)
 */
'use strict';
const { chromium } = require('playwright');
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const arg = (k, d) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const out = arg('--out', 'frames/ending-voice');
const files = process.argv.flatMap((a, i) => (process.argv[i - 1] === '--file' ? [a] : []));
if (!files.length) files.push('public/ending/voice.m4a');
const PORT = 5198;
const ROOT = path.join(__dirname, '..');

function wav(samples, rate) {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + samples.length * 2, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((v, i) => b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(v * 32767))), 44 + i * 2));
  return b;
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const vite = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 4000));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.log('page error:', e.message));
    await page.goto(`http://127.0.0.1:${PORT}/garage.html`);
    for (const file of files) {
      const bytes = [...fs.readFileSync(path.resolve(ROOT, file))];
      const r = await page.evaluate(async ({ bytes }) => {
        const { Whisper } = await import('/src/audio/whisper.ts');
        const { ENDING_VOICE } = await import('/src/audio/endingVoice.ts');
        const { Music } = await import('/src/audio/music.ts');
        const { VOICE_DELAY_S, VOICE_TAIL_S, VOICE_MUSIC } = await import('/src/ending.ts');
        const { masterLimiter } = await import('/src/audio/audio.ts');
        const rate = 44100;
        const probe = new OfflineAudioContext(1, 1, rate);
        const buf = await probe.decodeAudioData(new Uint8Array(bytes).buffer);
        const lead = VOICE_DELAY_S, total = lead + buf.duration + VOICE_TAIL_S + 2;
        // three renders: the mix, the voice alone and the music alone (to measure one against the other)
        const render = async (voice, music) => {
          const ctx = new OfflineAudioContext(1, Math.ceil(total * rate), rate);
          // (through the game's master limiter, the last node before the speakers)
          const lim = masterLimiter(ctx);
          lim.output.connect(ctx.destination);
          const dest = lim.input;
          if (voice) {
            const w = new Whisper(ctx, dest);
            w.setVoice(ENDING_VOICE);
            const src = ctx.createBufferSource();
            src.buffer = buf;
            src.connect(w.input);
            src.start(lead);
            w.lineNoise(lead, buf.duration);
          }
          if (music) {
            const bus = ctx.createGain();
            bus.gain.value = VOICE_MUSIC;
            bus.connect(dest);
            const m = new Music(ctx, bus);
            m.tempoFollowsSpeed = false;
            m.setEnergy(0.5);
            m.scheduleUntil(total);
          }
          return (await ctx.startRendering()).getChannelData(0);
        };
        const mix = await render(true, true), v = await render(true, false), m = await render(false, true);
        // speech band RMS over the line
        const band = async (x) => {
          const ctx = new OfflineAudioContext(1, x.length, rate);
          const b = ctx.createBuffer(1, x.length, rate);
          b.copyToChannel(x, 0);
          const s = ctx.createBufferSource();
          s.buffer = b;
          const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 300;
          const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3400;
          s.connect(hp); hp.connect(lp); lp.connect(ctx.destination); s.start();
          const y = (await ctx.startRendering()).getChannelData(0);
          let e = 0; const a = Math.floor(lead * rate), z = Math.floor((lead + buf.duration) * rate);
          for (let i = a; i < z; i++) e += y[i] * y[i];
          return Math.sqrt(e / (z - a));
        };
        let peak = 0; for (const s of mix) peak = Math.max(peak, Math.abs(s));
        const db = (x) => 20 * Math.log10(Math.max(1e-9, x));
        return { samples: Array.from(mix), voice: Array.from(v), duration: buf.duration, voiceBand: db(await band(v)), musicBand: db(await band(m)), peak: db(peak) };
      }, { bytes });
      const base = path.join(out, path.basename(file).replace(/\.\w+$/, '') + '-as-heard');
      fs.writeFileSync(`${base}.wav`, wav(r.samples, 44100));
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${base}.wav`, '-c:a', 'libmp3lame', '-b:a', '128k', `${base}.mp3`]);
      fs.unlinkSync(`${base}.wav`);
      // the voice alone, as heard (for measuring it: --voice-wav)
      if (process.argv.includes('--voice-wav')) fs.writeFileSync(`${base}-voice.wav`, wav(r.voice, 44100));
      console.log(`${base}.mp3  line ${r.duration.toFixed(2)} s; speech band: voice ${r.voiceBand.toFixed(1)} dB, music ${r.musicBand.toFixed(1)} dB (${(r.voiceBand - r.musicBand).toFixed(1)} dB apart); peak ${r.peak.toFixed(1)} dBFS`);
    }
  } finally {
    await browser.close();
    vite.kill();
  }
})();
