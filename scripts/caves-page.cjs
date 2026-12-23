#!/usr/bin/env node
/**
 * The caves' test page (caves.html) as one HTML file, for publishing apart from the site: it opens on a phone.
 *
 *   node scripts/caves-page.cjs [--out FILE]      (default dist-caveslab/caves.html)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const root = path.join(__dirname, '..');
const i = process.argv.indexOf('--out');
const made = path.join(root, 'dist-caveslab', 'caves.html');
const out = path.resolve(i > 0 ? process.argv[i + 1] : made);
execFileSync('npx', ['vite', 'build', '--mode', 'caveslab'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
let html = fs.readFileSync(made, 'utf8');
html = html.replace(/<title>[^<]*<\/title>/, (t) => `${t}\n<meta name="claude:search" content="A moving 3D test page for Night Factor's ground-level caves: ride through a ravine, a cave of rock arches and a cavern, their splits and merges, climbs and dives, with sliders for the rock's shape and a button that copies the settings.">`);
fs.writeFileSync(out, html);
console.log(out, `${(html.length / 1e6).toFixed(1)} MB`);
