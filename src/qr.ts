/**
 * The pause screen's QR code for nightf.actor (Ed, 2026-12-08: "Put a QR code button on the pause page that opens a
 * card that takes you to nightf.actor. Make the QR code look cool"; then: the hyperspace High Score glitch as the
 * code's own texture). Pure: the code, which modules are its fixed patterns, and one frame's colours; the drawing is
 * in src/hud.ts and test/qr.test.ts decodes many frames.
 *
 * Inverted (light modules on a near-black ground). To keep it scanning (the coordinator's brief):
 * - error correction H;
 * - the glitch (src/scoreDots.ts's blocks) uses only bright colours, which stay light in a camera's greyscale;
 * - the finder, timing and alignment patterns are solid and steady (cyan finders, white timing and alignment);
 * - a quiet zone of four modules;
 * - re-thrown about ten times a second, slower than the score's 30.
 * `plain` gives the ordinary dark-on-light code for scanners that cannot read an inverted one.
 */
import qrcode from 'qrcode-generator';
import { throwBlocks } from './scoreDots';

export const QR_URL = 'https://nightf.actor/';
/** modules of quiet zone round the code */
export const QUIET = 4;
/** the glitch's colours inside the code: only bright ones (yellow, magenta-pink, cyan, lime, white) */
export const QR_GLITCH: readonly string[] = ['#fff21a', '#ff9cf6', '#1ff5ff', '#1fff4a', '#ffffff'];
export const QR_GROUND = '#06030d';
export const QR_FINDER = '#3ff8ff';
export const QR_FIXED = '#ffffff';
/** seconds a glitch frame is held (the score's is a thirtieth) */
export const QR_STEP = 0.1;

export interface QrCode {
  /** modules across (without the quiet zone) */
  size: number;
  /** the module at (x, y) is dark in the ordinary code (drawn light in the inverted one) */
  on(x: number, y: number): boolean;
  /** 0 data, 1 a finder pattern (with its separator), 2 timing or alignment */
  kind(x: number, y: number): 0 | 1 | 2;
}

/** Alignment pattern centres for versions 1 to 10. */
const ALIGN: readonly (readonly number[])[] = [
  [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
];

export function makeQr(text = QR_URL): QrCode {
  const qr = qrcode(0, 'H');
  qr.addData(text, 'Byte');
  qr.make();
  const size = qr.getModuleCount();
  const version = (size - 17) / 4;
  const kinds = new Uint8Array(size * size);
  // Finders and their separators: the 8 × 8 corners.
  for (const [cx, cy] of [[0, 0], [size - 8, 0], [0, size - 8]])
    for (let y = cy; y < cy + 8; y++) for (let x = cx; x < cx + 8; x++) kinds[y * size + x] = 1;
  // Timing: row and column 6 between the finders.
  for (let i = 8; i < size - 8; i++) kinds[6 * size + i] = kinds[i * size + 6] = 2;
  // Alignment patterns (not over the finders).
  const at = ALIGN[version - 1] ?? [];
  for (const ay of at)
    for (const ax of at) {
      if (kinds[ay * size + ax] === 1) continue;
      for (let y = ay - 2; y <= ay + 2; y++) for (let x = ax - 2; x <= ax + 2; x++) kinds[y * size + x] = 2;
    }
  return {
    size,
    on: (x, y) => qr.isDark(y, x),
    kind: (x, y) => kinds[y * size + x] as 0 | 1 | 2,
  };
}

/** One frame of the glitch over the code's modules: each data module's colour, an index into QR_GLITCH. */
export function qrGlitch(size: number, rand: () => number): Uint8Array {
  const blocks = throwBlocks(size, size, rand).colour;
  const out = new Uint8Array(size * size);
  for (let i = 0; i < out.length; i++) out[i] = blocks[i] % QR_GLITCH.length;
  return out;
}

/** A module to draw: where (in modules, quiet zone included), its colour and what it is. */
export interface QrCell {
  x: number;
  y: number;
  colour: string;
  kind: 0 | 1 | 2;
}

/**
 * What to draw for one frame: the ground colour, and every lit module (inverted) or dark module (plain).
 * The fixed patterns are steady; the data modules take the frame's glitch colours (none when plain).
 */
export function qrCells(code: QrCode, glitch: Uint8Array | null, plain = false): { ground: string; cells: QrCell[]; span: number } {
  const cells: QrCell[] = [];
  for (let y = 0; y < code.size; y++)
    for (let x = 0; x < code.size; x++) {
      if (!code.on(x, y)) continue;
      const kind = code.kind(x, y);
      const colour = plain ? '#0a0612' : kind === 1 ? QR_FINDER : kind === 2 ? QR_FIXED : glitch ? QR_GLITCH[glitch[y * code.size + x]] : QR_FIXED;
      cells.push({ x: x + QUIET, y: y + QUIET, colour, kind });
    }
  return { ground: plain ? '#f4f1ff' : QR_GROUND, cells, span: code.size + 2 * QUIET };
}

/**
 * The frame as pixels (RGBA), `scale` pixels a module, each data module a square with its corners cut by `inset`
 * pixels (the drawing rounds them; the fixed patterns stay square): used by the tests to decode without a browser.
 */
export function qrPixels(frame: ReturnType<typeof qrCells>, scale: number, inset = 1): { data: Uint8ClampedArray; width: number; height: number } {
  const width = frame.span * scale;
  const data = new Uint8ClampedArray(width * width * 4);
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const g = rgb(frame.ground);
  for (let i = 0; i < width * width; i++) data.set([g[0], g[1], g[2], 255], i * 4);
  for (const c of frame.cells) {
    const [r, gg, b] = rgb(c.colour);
    for (let py = 0; py < scale; py++)
      for (let px = 0; px < scale; px++) {
        // cut the corners, as the drawn rounded squares do
        const ex = Math.min(px, scale - 1 - px);
        const ey = Math.min(py, scale - 1 - py);
        if (c.kind === 0 && ex + ey < inset) continue;
        data.set([r, gg, b, 255], ((c.y * scale + py) * width + c.x * scale + px) * 4);
      }
  }
  return { data, width, height: width };
}
