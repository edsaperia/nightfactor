import { describe, expect, it } from 'vitest';
import {
  zeta, zetaRow, zetaHeight, HEIGHT_MIN, HEIGHT_MAX, zeroCount, tAtDistance, T_START, METRES_PER_SPIRE,
  RAMP_STOPS, rampHexes, SIGMA_MIN, SIGMA_MAX,
} from '../src/render/zeta';
import { PALETTES } from '../src/render/palettes';
import { deltaEHex } from '../src/render/colorMath';
import { hexToOklab } from '../src/render/drift';

/** The first zeros of zeta on the critical line (imaginary parts). */
const ZEROS = [
  14.134725, 21.022040, 25.010858, 30.424876, 32.935062, 37.586178, 40.918719, 43.327073, 48.005151, 49.773832,
  52.970321, 56.446248, 59.347044, 60.831779, 65.112544, 67.079811, 69.546402, 72.067158, 75.704691, 77.144840,
];

describe('zeta, by Euler-Maclaurin summation', () => {
  const z: [number, number] = [0, 0];
  it('gives zeta(1/2) = -1.4603545', () => {
    zeta(0.5, 0, z);
    expect(z[0]).toBeCloseTo(-1.4603545, 7);
    expect(z[1]).toBeCloseTo(0, 9);
  });
  it('vanishes at the first zero, t = 14.134725', () => {
    zeta(0.5, 14.134725, z);
    expect(Math.hypot(z[0], z[1])).toBeLessThan(2e-6);
  });
  it('gives zeta(0.5 + 30i) = -0.120642 - 0.583691i', () => {
    zeta(0.5, 30, z);
    expect(z[0]).toBeCloseTo(-0.120642, 6);
    expect(z[1]).toBeCloseTo(-0.583691, 6);
  });
  it('gives the known values zeta(2) = pi^2/6 and zeta(-1) = -1/12', () => {
    zeta(2, 0, z);
    expect(z[0]).toBeCloseTo(Math.PI ** 2 / 6, 10);
    zeta(-1, 0, z);
    expect(z[0]).toBeCloseTo(-1 / 12, 9);
  });
  it('vanishes at every one of the first twenty zeros, and only there on the line', () => {
    for (const t of ZEROS) {
      zeta(0.5, t, z);
      expect(Math.hypot(z[0], z[1])).toBeLessThan(1e-5);
      zeta(0.5, t + 0.4, z);
      expect(Math.hypot(z[0], z[1])).toBeGreaterThan(0.05);
    }
  });
  it('agrees with the functional equation far up the strip (t = 250, sigma = -1 against 2)', () => {
    // |zeta(s)| = |chi(s)| |zeta(1-s)|, and for large t |chi(sigma+it)| ~ (t / 2pi)^(1/2 - sigma).
    const a: [number, number] = [0, 0];
    const b: [number, number] = [0, 0];
    zeta(-1, 250, a);
    zeta(2, 250, b);
    const ratio = Math.hypot(a[0], a[1]) / Math.hypot(b[0], b[1]);
    expect(ratio / (250 / (2 * Math.PI)) ** 1.5).toBeCloseTo(1, 2);
  });
  it('stays accurate far up the line: the 100th, 200th and 1000th zeros', () => {
    // With a fixed 45 terms it drifted off above t ≈ 150 (|zeta| about 0.01 at the 100th zero, 1 near t = 300).
    for (const t of [236.524229666, 396.381854223, 1419.422480946]) {
      zeta(0.5, t, z);
      expect(Math.hypot(z[0], z[1])).toBeLessThan(1e-6);
    }
  });
});

/**
 * High-precision references (mpmath, 30 digits): zeta(sigma + it) at a few heights across the
 * strip the range draws, as [sigma, t, re, im]. t is a little off the round numbers so nothing
 * lines up by accident.
 */
const REF: [number, number, number, number][] = [
  [-1.2, 100.37, 74.48461397918177, -103.43207727950534],
  [0.0, 100.37, 4.461119451006425, -4.228981615740593],
  [0.5, 100.37, 2.1517137162002578, -1.231592663495747],
  [0.8, 100.37, 1.658743994746685, -0.6327289123902808],
  [2.0, 100.37, 1.165702430838377, -0.10780390636317766],
  [3.2, 100.37, 1.0758508922059968, -0.043179389281196044],
  [-1.2, 300.37, 666.8000460935392, 405.76809008316536],
  [0.0, 300.37, 7.437697047112147, 4.8194790670597145],
  [0.5, 300.37, 2.052651248185984, 0.3941387053561483],
  [0.8, 300.37, 1.4197135211318568, -0.13630860865955116],
  [2.0, 300.37, 1.084026600109575, -0.20165367939811193],
  [3.2, 300.37, 1.0454720157127646, -0.08617801083002002],
  [-1.2, 1000.37, 4183.882656175546, 3171.988506243952],
  [0.0, 1000.37, 12.167257954599243, 8.24603278236841],
  [0.5, 1000.37, 2.2846296656424787, 0.6265130070732765],
  [0.8, 1000.37, 1.383925863276199, 0.04421962455393999],
  [2.0, 1000.37, 0.9443156168837348, -0.11460802572063566],
  [3.2, 1000.37, 0.9560061536553974, -0.0641000062198587],
  [-1.2, 5000.37, -5466.589205760958, 70935.96790954028],
  [0.0, 5000.37, -0.8457912182123262, 15.770347012874563],
  [0.5, 5000.37, 0.25425498540172087, 0.2986354262289905],
  [0.8, 5000.37, 0.4620373940359042, 0.05516726752912858],
  [2.0, 5000.37, 0.8033261610310296, 0.07324191376662446],
  [3.2, 5000.37, 0.9174601773146331, 0.047728555989663655],
];
/** zeros above 1,000 (mpmath zetazero(650), (1000), (2000), (4000)) */
const HIGH_ZEROS = [1001.3494826377828, 1419.4224809459956, 2515.286482924713, 4506.311496728825];

/** Hardy's Z(t) = e^(i theta(t)) zeta(1/2 + it), real, changing sign at each zero on the line. */
function hardyZ(t: number, z: [number, number]): number {
  const theta = Math.PI * (zeroCount(t) - 1);
  zeta(0.5, t, z);
  return Math.cos(theta) * z[0] - Math.sin(theta) * z[1];
}
/** the sign changes of Z in (a, b], sampled every h */
function signChanges(a: number, b: number, h: number): number {
  const z: [number, number] = [0, 0];
  let n = 0;
  let last = hardyZ(a, z);
  for (let t = a + h; t <= b; t += h) {
    const v = hardyZ(t, z);
    if (v * last < 0) n++;
    last = v;
  }
  return n;
}

describe('zeta far up the strip (a long run reaches t of several hundred, and on)', () => {
  const z: [number, number] = [0, 0];
  for (const T of [100, 300, 1000, 5000]) {
    it(`matches high-precision values at t = ${T}, on and off the critical line, from sigma = -1.2 to 3.2`, () => {
      for (const [s, t, re, im] of REF) {
        if (Math.floor(t) !== T) continue;
        zeta(s, t, z);
        const err = Math.hypot(z[0] - re, z[1] - im);
        expect(err, `sigma ${s}, t ${t}`).toBeLessThan(1e-8 * Math.max(1, Math.hypot(re, im)));
      }
    });
  }
  it('vanishes at known zeros above 1,000', () => {
    for (const t of HIGH_ZEROS) {
      zeta(0.5, t, z);
      expect(Math.hypot(z[0], z[1]), `t ${t}`).toBeLessThan(1e-7);
      zeta(0.5, t + 0.1, z);
      expect(Math.hypot(z[0], z[1]), `t ${t} + 0.1`).toBeGreaterThan(1e-3);
    }
  });
  it('has as many zeros on the line up to T = 1,000 as there are (649), close to Riemann-von Mangoldt', () => {
    const counted = signChanges(10, 1000, 0.05);
    expect(counted).toBe(649);
    expect(Math.abs(counted - zeroCount(1000))).toBeLessThan(1.5);
  });
  it('has the 106 zeros between t = 4,900 and 5,000, as the Riemann-von Mangoldt count says', () => {
    const counted = signChanges(4900, 5000, 0.02);
    expect(counted).toBe(4520 - 4414);
    expect(Math.abs(counted - (zeroCount(5000) - zeroCount(4900)))).toBeLessThan(3);
  });
  it('a row far up matches zeta column by column there too', () => {
    const cols = 128;
    const row = new Float32Array(cols);
    for (const t of [500.2, 1000.37, 2400.9, 5000.37]) {
      zetaRow(t, row);
      for (let j = 0; j < cols; j += 7) {
        const sigma = SIGMA_MIN + ((SIGMA_MAX - SIGMA_MIN) * j) / (cols - 1);
        expect(row[j], `t ${t}, sigma ${sigma}`).toBeCloseTo(zetaHeight(sigma, t), 5);
      }
    }
  });
});

describe('a row of the landscape', () => {
  it('matches zeta column by column (the fast recurrence loses nothing)', () => {
    const cols = 128;
    const row = new Float32Array(cols);
    for (const t of [9, 14.134725, 30, 77.3, 280, 1419.4]) {
      zetaRow(t, row);
      for (let j = 0; j < cols; j += 9) {
        const sigma = SIGMA_MIN + ((SIGMA_MAX - SIGMA_MIN) * j) / (cols - 1);
        expect(row[j]).toBeCloseTo(zetaHeight(sigma, t), 5);
      }
    }
  });
});

describe('the height: -log |zeta|, clipped', () => {
  it('is clipped to the cap at a zero, and to the floor nowhere it should not be', () => {
    expect(HEIGHT_MIN).toBeCloseTo(-3);
    expect(HEIGHT_MAX).toBeCloseTo(3.2);
    for (const t of ZEROS) expect(zetaHeight(0.5, t)).toBe(HEIGHT_MAX);
  });
  it('stands each zero up as a spire above the land around it', () => {
    for (let i = 0; i + 1 < ZEROS.length; i++) {
      const mid = (ZEROS[i] + ZEROS[i + 1]) / 2;
      expect(zetaHeight(0.5, mid)).toBeLessThan(HEIGHT_MAX - 1.5);
      // off the line, beside the spire, the land is lower too
      expect(zetaHeight(1.6, ZEROS[i])).toBeLessThan(1);
    }
  });
  it('has a plateau beyond sigma = 1 and a valley below sigma = 0', () => {
    for (const t of [20, 35, 50, 70]) {
      const plateau = zetaHeight(2.6, t);
      expect(plateau).toBeGreaterThan(-0.8);
      expect(plateau).toBeLessThan(0.8);
      expect(zetaHeight(-1, t)).toBeLessThan(-1.5);
    }
  });
  it('stays within its clip everywhere in the window', () => {
    for (let t = 9; t < 120; t += 0.37) {
      for (let s = SIGMA_MIN; s <= SIGMA_MAX; s += 0.21) {
        const h = zetaHeight(s, t);
        expect(h).toBeGreaterThanOrEqual(HEIGHT_MIN);
        expect(h).toBeLessThanOrEqual(HEIGHT_MAX);
      }
    }
  });
});

describe('t from the distance ridden', () => {
  it('starts at T_START and only ever goes up', () => {
    expect(tAtDistance(0)).toBeCloseTo(T_START, 9);
    expect(tAtDistance(-50)).toBeCloseTo(T_START, 9);
    let last = tAtDistance(0);
    for (let d = 10; d < 60000; d += 37) {
      const t = tAtDistance(d);
      expect(t).toBeGreaterThan(last);
      last = t;
    }
  });
  it('brings up one spire (on average) every METRES_PER_SPIRE metres: a steady count, however crowded they get', () => {
    for (const d of [1000, 5000, 20000, 50000]) {
      const counted = zeroCount(tAtDistance(d)) - zeroCount(T_START);
      expect(counted).toBeCloseTo(d / METRES_PER_SPIRE, 6);
    }
  });
  it('counts the real zeros closely (the smooth count is within a spire of the true one)', () => {
    ZEROS.forEach((t, i) => {
      expect(Math.abs(zeroCount(t) - (i + 0.5))).toBeLessThan(0.75);
    });
  });
  it('brings a fresh spire every 10 s at top speed (65 m/s), about 14 s at 45 m/s, 23 s at the 28 m/s start', () => {
    // Where each real zero comes up, in metres ridden, and the mean time between them at each pace.
    const at = ZEROS.map((t) => {
      let lo = 0;
      let hi = 1e5;
      for (let k = 0; k < 60; k++) {
        const mid = (lo + hi) / 2;
        if (tAtDistance(mid) < t) lo = mid;
        else hi = mid;
      }
      return lo;
    });
    const meanGap = (at[at.length - 1] - at[0]) / (at.length - 1);
    expect(meanGap / 65).toBeGreaterThan(9);
    expect(meanGap / 65).toBeLessThan(11.5);
    expect(meanGap / 45).toBeGreaterThan(12);
    expect(meanGap / 45).toBeLessThan(17);
    expect(meanGap / 28).toBeLessThan(26);
  });
  it('crowds the spires together as t grows, as the real zeros do', () => {
    // t covered by a kilometre: less and less the further you go
    const span = (d: number) => tAtDistance(d + 1000) - tAtDistance(d);
    expect(span(20000)).toBeLessThan(span(2000));
    expect(span(2000)).toBeLessThan(span(0));
  });
});

describe('the colour ramp, from the live palette', () => {
  it('rises in lightness from the valley floor to the spire tops in every palette', () => {
    for (const p of PALETTES) {
      const hex = rampHexes(p);
      expect(hex.length).toBe(RAMP_STOPS.length);
      for (let i = 1; i < hex.length; i++) {
        expect(hexToOklab(hex[i])[0], `${p.id} stop ${i}`).toBeGreaterThan(hexToOklab(hex[i - 1])[0]);
      }
    }
  });
  it('never comes near the hazard colour (that is for obstacles only)', () => {
    for (const p of PALETTES) {
      for (const h of rampHexes(p)) expect(deltaEHex(h, p.hazard), `${p.id} ${h}`).toBeGreaterThan(20);
    }
  });
  it('spans the whole height, in order', () => {
    expect(RAMP_STOPS[0].at).toBe(0);
    expect(RAMP_STOPS[RAMP_STOPS.length - 1].at).toBe(1);
    for (let i = 1; i < RAMP_STOPS.length; i++) expect(RAMP_STOPS[i].at).toBeGreaterThan(RAMP_STOPS[i - 1].at);
  });
});
