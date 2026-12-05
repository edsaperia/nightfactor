// Direction A: Blade radicals.
// Each digit is assembled from separate brush strokes, the way a character is
// written stroke by stroke: verticals heavier than horizontals, every stroke
// entering heavy and leaving on a blade cut, and small gaps where the Western
// digit would be one continuous line. Three variant sets: 1 round brush,
// 2 square (口 日 ヨ construction), 3 radicals with dots and hooks.
import { line, arc, cubic, path, bent, circle, poly } from './geom.mjs';

const W = 15; // vertical / diagonal weight
const H = 12; // horizontal weight
// brush profiles: heavy entry, slight thinning, firm exit
const br = (w) => [[0, w * 1.18], [0.14, w], [0.86, w * 0.92], [1, w * 0.98]];
const sweep = (w) => [[0, w * 1.15], [0.2, w], [1, w * 0.45]]; // 撇: tapers away
const st = (pts, w, c0 = -32, c1 = 32) => ({ pts, w, cap: [c0, c1] });
// a horizontal ending in a Ming-style serif
const hz = (pts, w, c0 = -40, ur = true) => ({ pts, w, cap: [c0, 0], ur });

// the blade: one cut through every digit, same height and angle
export const A_style = { slice: { x: 63, y: 86, angle: -22, gap: 4.5 } };
// 点: a teardrop dot, heavy at the bottom right
const dian = (x, y, s = 1, ang = 0) => {
  const c = Math.cos((ang * Math.PI) / 180), sn = Math.sin((ang * Math.PI) / 180);
  const pts = [[-4, -9], [3, -6], [8, 1], [7, 7], [1, 9], [-5, 5], [-7, -2]].map(([px, py]) => [
    x + s * (px * c - py * sn), y + s * (px * sn + py * c),
  ]);
  return { raw: [poly(pts)] };
};

export const A1 = {
  0: [
    st(arc(50, 70, 33, 57, 263, 114), br(W), -30, 20),
    st(arc(50, 70, 33, 57, 279, 458), br(W), -36, 28),
  ],
  1: [
    st(line([56, 13], [56, 128]), br(W + 1), -34, 0),
    st(line([47, 18], [26, 40]), sweep(13), 30, 0),
  ],
  2: [
    st(path(cubic([19, 44], [20, 6], [84, 6], [80, 44]), cubic([80, 44], [77, 66], [42, 92], [22, 113])), br(W), -36, 22),
    hz(line([15, 124], [87, 120]), br(H)),
  ],
  3: [
    st(path(cubic([19, 30], [30, 6], [82, 4], [79, 36]), cubic([79, 36], [77, 58], [58, 64], [40, 65])), br(W), -36, 10),
    st(path(cubic([47, 67], [78, 66], [86, 84], [85, 98]), cubic([85, 98], [84, 126], [34, 134], [15, 111])), br(W), 0, 32),
  ],
  4: [
    st(line([59, 12], [16, 88]), sweep(W + 1), -30, 0),
    hz(line([12, 92], [88, 91]), br(H)),
    st(line([67, 46], [67, 128]), br(W), -34, 0),
  ],
  5: [
    hz(line([37, 16], [82, 14]), br(H)),
    st(line([29, 16], [25, 61]), br(W), -32, 0),
    st(path(cubic([33, 57], [48, 49], [86, 50], [85, 86]), cubic([85, 86], [84, 124], [38, 134], [15, 112])), br(W), -20, 32),
  ],
  6: [
    { pts: path(cubic([76, 14], [38, 22], [16, 58], [17, 92]), arc(50, 94, 33, 33, 180, -168)), w: br(W), cap: [-34, 30] },
  ],
  7: [
    { pts: [[16, 17], [84, 15], [42, 128]], w: [[0, H * 1.15], [0.36, H], [0.4, W * 1.05], [1, W * 0.9]], cap: [-40, 0] },
  ],
  8: [
    st(arc(50, 37, 27, 25, 120, 410), br(H + 1), -30, 30),
    st(arc(50, 96, 33, 32, 290, 610), br(W), -30, 30),
  ],
  9: [
    st(arc(50, 44, 31, 32, 60, 380), br(W), -30, 30),
    st(cubic([82, 40], [82, 84], [68, 112], [36, 128]), sweep(W + 1), -20, 0),
  ],
};

export const A2 = {
  // 口: left vertical, 横折, bottom horizontal
  0: [
    st(line([21, 14], [21, 128]), br(W), -32, 30),
    { pts: [[21, 15], [79, 15], [79, 127]], w: [[0, H], [0.33, H], [0.36, W], [1, W]], cap: [-38, 32] },
    st(line([23, 122], [77, 122]), H, 0, 0),
  ],
  1: [
    st(line([54, 13], [54, 120]), br(W + 1), -34, 0),
    st(line([44, 18], [24, 34]), sweep(12), 30, 0),
    hz(line([26, 124], [78, 123]), br(H)),
  ],
  2: [
    { pts: bent([[18, 16], [80, 16], [80, 50], [22, 112]], 18), w: br(W), cap: [-38, 22] },
    hz(line([15, 123], [85, 121]), br(H)),
  ],
  3: [
    { pts: [[18, 16], [80, 16], [46, 60]], w: [[0, H], [0.6, H], [0.64, W], [1, W]], cap: [-40, 0] },
    { pts: bent([[50, 62], [83, 62], [83, 124], [16, 124]], 14), w: br(W), cap: [0, 34] },
  ],
  4: [
    st(line([22, 14], [22, 84]), br(W), -32, 0),
    hz(line([13, 89], [88, 88]), br(H)),
    st(line([66, 13], [66, 128]), br(W), -34, 0),
  ],
  5: [
    hz(line([26, 15], [81, 14]), br(H)),
    { pts: bent([[24, 16], [24, 62], [82, 62], [82, 124], [16, 124]], 12), w: br(W), cap: [-32, 34] },
  ],
  6: [
    { pts: [[78, 15], [22, 15], [22, 127]], w: br(W), cap: [36, 30] },
    { pts: bent([[24, 66], [80, 66], [80, 124], [22, 124]], 10), w: br(H + 1), cap: [0, 0] },
  ],
  7: [
    { pts: [[16, 16], [84, 16], [44, 128]], w: [[0, H * 1.1], [0.38, H], [0.41, W * 1.05], [1, W * 0.88]], cap: [-40, 30] },
  ],
  8: [
    st(line([25, 14], [25, 63]), br(W), -32, 0),
    { pts: [[25, 15], [75, 15], [75, 64]], w: [[0, H], [0.5, H], [0.53, W], [1, W]], cap: [-38, 0] },
    st(line([18, 66], [18, 128]), br(W), 0, 30),
    { pts: [[20, 66], [82, 66], [82, 127]], w: [[0, H], [0.5, H], [0.53, W], [1, W]], cap: [0, 32] },
    st(line([20, 122], [80, 122]), H, 0, 0),
  ],
  9: [
    st(line([21, 14], [21, 66]), br(W), -32, 0),
    { pts: [[21, 15], [79, 15], [79, 127]], w: [[0, H], [0.31, H], [0.34, W], [1, W]], cap: [-38, 32] },
    st(line([23, 63], [77, 63]), H, 0, 0),
    st(line([18, 123], [72, 123]), br(H), -40, 0),
  ],
};

export const A3 = {
  // 〇 with a 点 at its heart (the dotted zero)
  0: [
    st(arc(50, 70, 33, 57, 300, 640), br(W), -40, 30),
    dian(50, 70, 0.85, 20),
  ],
  // 亅 with a 丶 flag
  1: [
    { pts: path(line([57, 14], [57, 116]), cubic([57, 116], [57, 126], [50, 128], [40, 120])), w: [[0, W * 1.2], [0.15, W + 1], [0.82, W], [1, W * 0.4]], cap: [-34, 0] },
    dian(36, 28, 0.9, 30),
  ],
  // 乙-hook at the end of the base
  2: [
    st(path(cubic([19, 44], [20, 6], [84, 6], [80, 44]), cubic([80, 44], [77, 66], [42, 92], [20, 116])), br(W), -36, 0),
    { pts: path(line([18, 118], [74, 120]), cubic([74, 120], [84, 120], [88, 114], [88, 104])), w: [[0, H * 1.2], [0.8, H], [1, H * 0.45]], cap: [-40, 0] },
  ],
  // 三 cue: a free top stroke, then the bowls
  3: [
    hz(line([18, 16], [76, 14]), br(H)),
    st(line([77, 25], [44, 60]), br(W), -26, 0),
    st(path(cubic([46, 62], [80, 60], [87, 82], [86, 96]), cubic([86, 96], [85, 126], [34, 134], [15, 111])), br(W), -20, 32),
  ],
  // 4 carrying a 十 with a hooked foot
  4: [
    st(line([56, 12], [14, 84]), sweep(W + 1), -30, 0),
    hz(line([10, 88], [90, 87]), br(H)),
    { pts: path(line([66, 36], [66, 116]), cubic([66, 116], [66, 127], [58, 129], [50, 122])), w: [[0, W * 1.2], [0.15, W], [0.85, W], [1, W * 0.4]], cap: [-34, 0] },
  ],
  // 5 whose bowl flicks out in a hook
  5: [
    hz(line([33, 16], [84, 13]), br(H)),
    st(line([28, 22], [25, 58]), br(W), -30, 0),
    { pts: path(cubic([31, 58], [50, 48], [86, 52], [85, 86]), cubic([85, 86], [84, 120], [50, 130], [26, 120]), line([26, 120], [16, 108])), w: [[0, W * 1.1], [0.15, W], [0.88, W * 0.9], [1, W * 0.35]], cap: [-20, 0] },
  ],
  // 六 cue: a 点 on top, a 丿 sweep, and the bowl
  6: [
    dian(66, 20, 1, 40),
    { pts: path(cubic([54, 34], [32, 50], [17, 72], [17, 94]), arc(50, 94, 33, 33, 180, 40)), w: br(W), cap: [-30, 30] },
    st(arc(50, 94, 33, 33, 20, -150), br(H + 1), -28, 30),
  ],
  // 七: bar, stem, and the crossing stroke
  7: [
    { pts: [[16, 17], [84, 15], [42, 128]], w: [[0, H * 1.15], [0.36, H], [0.4, W * 1.05], [1, W * 0.9]], cap: [-40, 0] },
    hz(line([30, 66], [80, 64]), br(H), -40, 0.8),
  ],
  // 乂 at the waist: two strokes cross, so the figure is written, not traced
  8: [
    st(path(cubic([77, 33], [76, 9], [24, 8], [24, 34]), cubic([24, 34], [24, 54], [82, 68], [83, 98]), cubic([83, 98], [84, 129], [17, 131], [17, 100])), br(W), -34, 30),
    st(cubic([22, 90], [24, 72], [75, 62], [76, 42]), br(H + 1), -30, 32),
  ],
  // 九 cue: the 丿 tail sweeps out under a bowl
  9: [
    st(arc(48, 43, 30, 31, 70, 385), br(W), -30, 30),
    { pts: path(line([81, 44], [80, 84]), cubic([80, 84], [78, 108], [62, 122], [34, 130])), w: sweep(W + 2), cap: [-20, 0] },
  ],
};

export const A_slash = [st(line([70, 10], [30, 130]), br(W - 2), -20, 20)];
