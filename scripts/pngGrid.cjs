/**
 * A small PNG reader for the playtest bot (scripts/playtest.cjs): decodes a Chromium screenshot (8-bit RGB or RGBA,
 * not interlaced) with Node's own zlib, and boils it down to what the bot's checks want: a coarse grid of colours and
 * a few whole-frame figures. Nothing beyond Node is needed.
 */
'use strict';
const zlib = require('zlib');

/** The pixels of a PNG: { width, height, channels, data } (rows unfiltered, `channels` bytes a pixel). */
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let p = 8;
  let width = 0, height = 0, depth = 0, colour = 0, interlace = 0;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString('latin1', p + 4, p + 8);
    const body = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      depth = body[8];
      colour = body[9];
      interlace = body[12];
    } else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (depth !== 8 || interlace !== 0 || (colour !== 2 && colour !== 6)) throw new Error(`PNG not read: depth ${depth}, colour type ${colour}, interlace ${interlace}`);
  const channels = colour === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const data = Buffer.alloc(stride * height);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const out = data.subarray(y * stride, (y + 1) * stride);
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? out[i - channels] : 0;
      const b = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;
      let v = row[i];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[i] = v & 255;
    }
    prev = out;
  }
  return { width, height, channels, data };
}

/**
 * A frame's figures: a `cols` x `rows` grid of mean luminance (0-255), the share of the frame taken by its commonest
 * colour (quantised to 4 bits a channel), the share exactly black, the luminance's spread, and how many distinct
 * (quantised) colours there are. `region` (fractions of the frame: x0, y0, x1, y1) limits it, to leave the HUD out.
 */
function frameStats(png, { cols = 32, rows = 18, region = [0, 0, 1, 1] } = {}) {
  const { width, height, channels, data } = png;
  const x0 = Math.floor(region[0] * width), y0 = Math.floor(region[1] * height);
  const x1 = Math.ceil(region[2] * width), y1 = Math.ceil(region[3] * height);
  const grid = new Float64Array(cols * rows);
  const counts = new Float64Array(cols * rows);
  const hist = new Map();
  let n = 0, black = 0, sum = 0, sum2 = 0;
  // (every other pixel each way: plenty for these figures, and four times quicker)
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const i = (y * width + x) * channels;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const gx = Math.min(cols - 1, Math.floor(((x - x0) / (x1 - x0)) * cols));
      const gy = Math.min(rows - 1, Math.floor(((y - y0) / (y1 - y0)) * rows));
      grid[gy * cols + gx] += l;
      counts[gy * cols + gx]++;
      const q = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      hist.set(q, (hist.get(q) || 0) + 1);
      if (r === 0 && g === 0 && b === 0) black++;
      sum += l;
      sum2 += l * l;
      n++;
    }
  }
  for (let k = 0; k < grid.length; k++) grid[k] = counts[k] ? grid[k] / counts[k] : 0;
  let top = 0;
  for (const v of hist.values()) top = Math.max(top, v);
  const mean = sum / n;
  return {
    grid: Array.from(grid, (v) => Math.round(v)),
    cols, rows,
    commonest: top / n,
    black: black / n,
    mean: +mean.toFixed(1),
    spread: +Math.sqrt(Math.max(0, sum2 / n - mean * mean)).toFixed(1),
    colours: hist.size,
  };
}

/** The mean difference (0-255) between two grids of the same size. */
function gridDiff(a, b) {
  if (!a || !b || a.length !== b.length) return Infinity;
  let d = 0;
  for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]);
  return d / a.length;
}

module.exports = { decodePng, frameStats, gridDiff };
