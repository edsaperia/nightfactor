/**
 * The pause screen's QR code (Ed, 2026-12-08): it decodes to https://nightf.actor/ at every frame of its glitch, in the
 * inverted (light on dark) code and the plain one, read as greyscale as a camera does, with jsQR.
 */
import jsQR from 'jsqr';
import { describe, expect, it } from 'vitest';
import { makeQr, QR_GLITCH, QR_URL, qrCells, qrGlitch, qrPixels } from '../src/qr';

/** Mulberry32, seeded. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** As a camera's greyscale sees it (luma), back to RGBA. */
function grey(img: { data: Uint8ClampedArray; width: number; height: number }) {
  const d = new Uint8ClampedArray(img.data.length);
  for (let i = 0; i < d.length; i += 4) {
    const y = 0.299 * img.data[i] + 0.587 * img.data[i + 1] + 0.114 * img.data[i + 2];
    d[i] = d[i + 1] = d[i + 2] = y;
    d[i + 3] = 255;
  }
  return { ...img, data: d };
}

describe('the pause screen’s QR code', () => {
  const code = makeQr();

  it('is version 3 or less at error correction H, with three finders steady', () => {
    expect(code.size).toBeLessThanOrEqual(29);
    let finder = 0;
    for (let y = 0; y < code.size; y++) for (let x = 0; x < code.size; x++) if (code.kind(x, y) === 1) finder++;
    expect(finder).toBe(3 * 64);
  });

  it('uses only bright colours in the glitch', () => {
    for (const c of QR_GLITCH) {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
      expect(0.299 * r + 0.587 * g + 0.114 * b).toBeGreaterThan(140);
    }
  });

  it('decodes at 50 frames of the glitch, in colour and in greyscale, and plain', () => {
    const rand = seeded(526);
    let pass = 0;
    for (let f = 0; f < 50; f++) {
      // 6 and 10 pixels a module (about the card's size on a phone and a desktop), the data modules' corners cut
      const img = qrPixels(qrCells(code, qrGlitch(code.size, rand)), f % 2 ? 6 : 10, f % 2 ? 2 : 3);
      const a = jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
      const b = jsQR(grey(img).data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
      if (a?.data === QR_URL && b?.data === QR_URL) pass++;
    }
    expect(pass).toBe(50);
    const plain = qrPixels(qrCells(code, null, true), 8, 2);
    expect(jsQR(plain.data, plain.width, plain.height, { inversionAttempts: 'dontInvert' })?.data).toBe(QR_URL);
  });
});
