#!/usr/bin/env node
/**
 * The clouds' test page (clouds.html) as one HTML file, for publishing apart from the site: it opens on a phone.
 *
 *   node scripts/clouds-page.cjs [--out FILE]      (default dist-cloudslab/clouds.html)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const root = path.join(__dirname, '..');
const i = process.argv.indexOf('--out');
const made = path.join(root, 'dist-cloudslab', 'clouds.html');
const out = path.resolve(i > 0 ? process.argv[i + 1] : made);
execFileSync('npx', ['vite', 'build', '--mode', 'cloudslab'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
let html = fs.readFileSync(made, 'utf8');
html = html.replace(/<title>[^<]*<\/title>/, (t) => `${t}\n<meta name="claude:search" content="A moving 3D test page for Night Factor's sky: ride a glass road under, between, above, below and through clouds in flat layers of colour, at sunset, by moonlight, in a storm with branching lightning, or under an aurora. Buttons choose the clouds, light, ride, level and colours; sliders and a button that copies the settings.">`);
fs.writeFileSync(out, html);
console.log(out, `${(html.length / 1e6).toFixed(1)} MB`);
