#!/usr/bin/env node
/**
 * The graffiti atlas up close (src/render/graffiti.ts): loads the game on the scene harness in each palette asked for
 * and saves the atlas as sprayed in its inks, each piece in a colouring (and a second sheet with every colouring moved on).
 *
 *   node scripts/graffiti-atlas.cjs [--palette ink,jade] [--out frames/graffiti]
 */
const fs = require('fs');
const path = require('path');
const { start } = require('./scene.cjs');

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : dflt;
};

(async () => {
  const out = arg('out', 'frames/graffiti');
  fs.mkdirSync(out, { recursive: true });
  const h = await start();
  const s = await h.open('desktop');
  for (const palette of arg('palette', 'ink').split(',')) {
    await s.load({ scene: 'custom', query: `palette=${palette}` });
    await s.step(2);
    for (const shift of [0, 5]) {
      const url = await s.page.evaluate((k) => window.battlebike.graffiti(k), shift);
      const file = path.join(out, `atlas-${palette}-${shift}.png`);
      fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
      console.log(file);
    }
  }
  await h.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
