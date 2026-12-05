/**
 * Colour science for checking palettes, with no Three.js: CIELAB, the CIEDE2000
 * colour difference, a "warmth" measure and a simulation of deuteranopia.
 * Used by the palette tests and the garage's palette page, never per frame.
 */

export type RGB = [number, number, number];
export type Lab = [number, number, number];

/** '#rrggbb' to 0..1 sRGB. */
export function hexToRgb(hex: string): RGB {
  const n = parseInt(hex.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function rgbToHex([r, g, b]: RGB): string {
  const c = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

export function srgbToLinear(c: RGB): RGB {
  return [toLinear(c[0]), toLinear(c[1]), toLinear(c[2])];
}

export function linearToSrgb(c: RGB): RGB {
  return [toGamma(Math.max(0, c[0])), toGamma(Math.max(0, c[1])), toGamma(Math.max(0, c[2]))];
}

/** sRGB (0..1) to CIELAB, D65 white. */
export function rgbToLab(c: RGB): Lab {
  const [r, g, b] = srgbToLinear(c);
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export const hexToLab = (hex: string): Lab => rgbToLab(hexToRgb(hex));

/** CIEDE2000 colour difference (Sharma, Wu and Dalal 2005). About 1 is just noticeable; 10 is plainly different. */
export function deltaE2000(lab1: Lab, lab2: Lab): number {
  const [L1, a1, b1] = lab1;
  const [L2, a2, b2] = lab2;
  const rad = Math.PI / 180;
  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cbar = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cbar ** 7 / (Cbar ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);
  const hue = (b: number, a: number) => {
    if (b === 0 && a === 0) return 0;
    const h = Math.atan2(b, a) / rad;
    return h < 0 ? h + 360 : h;
  };
  const h1p = hue(b1, a1p);
  const h2p = hue(b2, a2p);
  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p;
    if (dhp > 180) dhp -= 360;
    else if (dhp < -180) dhp += 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * rad);
  const Lbp = (L1 + L2) / 2;
  const Cbp = (C1p + C2p) / 2;
  let hbp = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) > 180) hbp += h1p + h2p < 360 ? 360 : -360;
    hbp /= 2;
  }
  const T =
    1 - 0.17 * Math.cos((hbp - 30) * rad) + 0.24 * Math.cos(2 * hbp * rad) + 0.32 * Math.cos((3 * hbp + 6) * rad) -
    0.2 * Math.cos((4 * hbp - 63) * rad);
  const dTheta = 30 * Math.exp(-(((hbp - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cbp ** 7 / (Cbp ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lbp - 50) ** 2) / Math.sqrt(20 + (Lbp - 50) ** 2);
  const Sc = 1 + 0.045 * Cbp;
  const Sh = 1 + 0.015 * Cbp * T;
  const Rt = -Math.sin(2 * dTheta * rad) * Rc;
  return Math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh));
}

export const deltaEHex = (a: string, b: string) => deltaE2000(hexToLab(a), hexToLab(b));

/**
 * How warm a colour looks: its pull towards orange-red (CIELAB hue about 45°)
 * and away from blue. Neutral grey is 0.
 */
export function warmth(lab: Lab): number {
  const angle = (45 * Math.PI) / 180;
  return lab[1] * Math.cos(angle) + lab[2] * Math.sin(angle);
}

/**
 * Deuteranopia (no green cones), simulated with Machado, Oliveira and
 * Fernandes (2009) at full severity, applied in linear RGB.
 */
export function deuteranopia(c: RGB): RGB {
  const [r, g, b] = srgbToLinear(c);
  return linearToSrgb([
    0.367322 * r + 0.860646 * g - 0.227968 * b,
    0.280085 * r + 0.672501 * g + 0.047413 * b,
    -0.01182 * r + 0.04294 * g + 0.968881 * b,
  ]);
}

export const deuteranopiaHex = (hex: string) => rgbToHex(deuteranopia(hexToRgb(hex)));

/** CIELAB lightness, CIELAB to sRGB hex (for building ramps). */
export function labToHex([L, a, b]: Lab): string {
  const fy = (L + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - b / 200;
  const inv = (t: number) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27));
  const x = inv(fx) * 0.95047;
  const y = inv(fy);
  const z = inv(fz) * 1.08883;
  const r = 3.2404542 * x - 1.5371385 * y - 0.4985314 * z;
  const g = -0.969266 * x + 1.8760108 * y + 0.041556 * z;
  const bb = 0.0556434 * x - 0.2040259 * y + 1.0572252 * z;
  return rgbToHex(linearToSrgb([r, g, bb]));
}

/** CIELAB chroma: 0 for greys and white, over 100 for the most vivid colours. */
export function chroma(hex: string): number {
  const [, a, b] = hexToLab(hex);
  return Math.hypot(a, b);
}

/** How far apart two colours' hues are, the shorter way round the CIELAB hue circle (0 to 180 degrees). */
export function hueGap(hexA: string, hexB: string): number {
  const [, a1, b1] = hexToLab(hexA);
  const [, a2, b2] = hexToLab(hexB);
  const d = Math.abs(Math.atan2(b1, a1) - Math.atan2(b2, a2)) * (180 / Math.PI);
  return d > 180 ? 360 - d : d;
}

/**
 * OKLab (Björn Ottosson, 2020): a perceptual colour space in which a straight
 * line between two colours stays clean and keeps its colourfulness, where
 * mixing in sRGB goes grey and muddy in the middle. The palette drift blends in it.
 */
export type Oklab = [number, number, number];

/** linear sRGB (0..1) to OKLab */
export function linearToOklab([r, g, b]: RGB): Oklab {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** OKLab to linear sRGB (not clipped) */
export function oklabToLinear([L, a, b]: Oklab): RGB {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** sRGB (0..1) to OKLab */
export const rgbToOklab = (c: RGB): Oklab => linearToOklab(srgbToLinear(c));

/** OKLab to sRGB (0..1), clipped to the displayable range */
export function oklabToRgb(c: Oklab): RGB {
  const s = linearToSrgb(oklabToLinear(c));
  return [Math.min(1, s[0]), Math.min(1, s[1]), Math.min(1, s[2])];
}
