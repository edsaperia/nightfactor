#!/usr/bin/env node
/**
 * Sample clips of the whisper to listen to (for the PR): each chosen line as rendered (dry), and as heard in the game,
 * through the live phone line and the tape at a section's start or end (src/audio/whisper.ts), and one passage in the
 * mix with the soundtrack at the whisper's level. Rendered offline in headless Chromium on the game's own code
 * (a Vite dev server), written as MP3.
 *
 *   node scripts/whisper-samples.cjs [--out DIR]     (needs public/whisper/*.m4a and ffmpeg)
 */
'use strict';
const { chromium } = require('playwright');
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const out = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : 'frames/whisper-samples';
const PORT = 5197;
const CLIPS = [
  { name: '1-opening', ids: ['l001'] },
  { name: '2-equation-one', ids: ['l007', 'l008', 'l009', 'l010', 'l011'] },
  { name: '3-repeated', ids: ['l019', 'l019b'] },
  { name: '4-contradiction', ids: ['l139', 'l140'] },
  { name: '5-section-end', ids: ['l286'] },
];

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
  const vite = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { cwd: path.join(__dirname, '..'), stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 4000));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.log('page error:', e.message));
    await page.goto(`http://127.0.0.1:${PORT}/garage.html`);
    const render = (ids, mode) => page.evaluate(async ({ ids, mode }) => {
      const { Whisper } = await import('/src/audio/whisper.ts');
      const { Music } = await import('/src/audio/music.ts');
      const doc = (await import('/src/audio/reading/lines.json')).default;
      const rate = 44100;
      const probe = new OfflineAudioContext(1, 1, rate);
      const buffers = [];
      for (const id of ids) buffers.push(await probe.decodeAudioData(await (await fetch(`/whisper/${id}.m4a`)).arrayBuffer()));
      const marks = new Map(doc.entries.filter((e) => e.id).map((e) => [e.id, e]));
      const ingame = mode !== 'dry';
      const pause = 1.2;
      const total = 1 + buffers.reduce((a, b) => a + b.duration + pause, 0) + (ingame ? 4 : 0) + 1;
      const ctx = new OfflineAudioContext(1, Math.ceil(total * rate), rate);
      const w = new Whisper(ctx, ctx.destination);
      if (!ingame) w.setPhoneStrength(0);
      // dry: the files at full level, to hear the voice itself; in game: the whisper's own level
      if (!ingame) w.setLevel(1);
      if (mode === 'mix') {
        const music = new Music(ctx, ctx.destination);
        music.tempoFollowsSpeed = false;
        music.setEnergy(0.6);
        music.scheduleUntil(total);
      }
      let t = 0.8;
      ids.forEach((id, k) => {
        const e = marks.get(id);
        if (ingame && e.sectionStart && k === 0) t += 0.25 + w.tapeIn(t + 0.25);
        const src = ctx.createBufferSource();
        src.buffer = buffers[k];
        src.connect(ingame ? w.input : w.input);
        src.start(t);
        if (ingame) w.lineNoise(t, buffers[k].duration);
        t += buffers[k].duration;
        if (ingame && e.sectionEnd && k === ids.length - 1) t += w.tapeOut(t);
        t += pause;
      });
      const res = await ctx.startRendering();
      return Array.from(res.getChannelData(0).subarray(0, Math.ceil(Math.min(total, t + 0.5) * rate)));
    }, { ids, mode });
    const files = [];
    for (const clip of CLIPS) {
      for (const mode of ['dry', 'ingame']) {
        const samples = await render(clip.ids, mode);
        const base = path.join(out, `${clip.name}-${mode === 'dry' ? 'dry' : 'phone'}`);
        fs.writeFileSync(`${base}.wav`, wav(samples, 44100));
        execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${base}.wav`, '-c:a', 'libmp3lame', '-b:a', '96k', `${base}.mp3`]);
        fs.unlinkSync(`${base}.wav`);
        files.push(`${base}.mp3`);
      }
    }
    const mixIds = ['l001', 'l002', 'l003', 'l004'];
    const samples = await render(mixIds, 'mix');
    const base = path.join(out, '6-in-the-mix');
    fs.writeFileSync(`${base}.wav`, wav(samples, 44100));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${base}.wav`, '-c:a', 'libmp3lame', '-b:a', '128k', `${base}.mp3`]);
    fs.unlinkSync(`${base}.wav`);
    files.push(`${base}.mp3`);
    console.log(files.join('\n'));
  } finally {
    await browser.close();
    vite.kill();
  }
})();
