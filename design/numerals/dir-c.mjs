// Direction C: Kanji blend (漢数字).
// Each digit is built from the Chinese numeral for the same number where the
// two shapes can share strokes: 2 is 二 joined by a diagonal, 3 is 三 with a
// spine, 5 is 五, 7 is 七, 0 is 〇, and the round tens borrow 十. Drawn as a
// heavy gothic (黑体) with every corner cut at 45 degrees, so it reads as
// machine-made signage rather than brushwork.
import { line, arc, cubic, path, chamfer, poly } from './geom.mjs';

const W = 15, H = 14;
const sq = (pts, w = W) => ({ pts, w, cap: ['flat', 'flat'] });
const ch = (pts, c = 10, w = W) => ({ pts: chamfer(pts, c), w, cap: ['flat', 'flat'] });
// a 点 as a cut parallelogram
const dot = (x, y, s = 1) => ({ raw: [poly([[x - 6 * s, y - 9 * s], [x + 3 * s, y - 9 * s], [x + 8 * s, y + 8 * s], [x - 2 * s, y + 8 * s]])] });

export const C1 = {
  // 〇: the ideographic zero, a near-round ring, entered at the top right
  0: [{ pts: arc(50, 72, 34, 54, -62, 278), w: W, cap: ['flat', 'flat'] }],
  // 丨 under a 丿 flag, standing on 一
  1: [
    sq(line([55, 14], [55, 118])),
    sq(line([48, 18], [26, 38]), 12),
    sq(line([24, 122], [84, 122]), H),
  ],
  // 二 joined by a stroke: the short top line turns down into the long base
  2: [
    ch([[22, 17], [78, 17], [78, 50], [22, 106]], 16),
    sq(line([12, 122], [88, 122]), H),
  ],
  // 三 with a spine: three lines, the middle one short, closed on the right
  3: [
    sq(line([18, 17], [72, 17]), H),
    sq(line([36, 68], [70, 68]), H),
    sq(line([16, 122], [72, 122]), H),
    ch([[66, 17], [80, 17], [80, 68], [66, 68]], 12),
    ch([[66, 68], [84, 68], [84, 122], [66, 122]], 14),
  ],
  // 丿 then 十: the cross is what makes 4 a four
  4: [
    sq(line([56, 12], [18, 82])),
    sq(line([10, 88], [92, 88]), H),
    sq(line([66, 40], [66, 128])),
  ],
  // 五: top line, a leaning stroke, the 𠃌 bowl, and the base under all of it
  5: [
    sq(line([18, 17], [84, 17]), H),
    sq(line([34, 17], [30, 66])),
    ch([[30, 64], [80, 64], [80, 122]], 14),
    sq(line([12, 122], [88, 122]), H),
  ],
  // 六 cue: a 点 on top, the 丿 sweep and a cut bowl
  6: [
    dot(60, 18),
    ch([[48, 32], [20, 64], [20, 122], [80, 122], [80, 68], [20, 68]], 14),
  ],
  // 七: the bar, the stem, and the crossing line of 七
  7: [
    ch([[16, 17], [84, 17], [44, 128]], 6),
    sq(line([28, 72], [84, 66]), H),
  ],
  // 乂 at the waist, open at the top like the two heads of 八
  8: [
    { pts: chamfer([[64, 14], [24, 40], [76, 82], [80, 96], [80, 114], [70, 124], [30, 124], [20, 114], [20, 98]], 8), w: W, cap: ['flat', 'flat'] },
    { pts: chamfer([[36, 14], [76, 40], [24, 82]], 8), w: W, cap: ['flat', 'flat'] },
  ],
  // 九 cue: the 𠃌 turn (横折) carries the whole figure
  9: [
    ch([[20, 17], [80, 17], [80, 128]], 12),
    sq(line([20, 17], [20, 70])),
    sq(line([20, 66], [80, 66]), H),
  ],
};

export const C_ten = [sq(line([10, 70], [90, 70]), H), sq(line([50, 14], [50, 128]))];
export const C_slash = [sq(line([70, 12], [30, 128]), W - 2)];
