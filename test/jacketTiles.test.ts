import { describe, expect, it } from 'vitest';
import { jacketFrameAt, jacketPages, PAGE_DIGITS, PAGE_TIME, STEP_GLITCH } from '../src/render/jacket';

describe('jacket numbers tiled (Ed, 2026-12-08, question 514)', () => {
  it('prints 1 to 3 digits on one line, as large as will fit, as always', () => {
    for (const t of ['2', '97', '997', ' ']) expect(jacketPages(t)).toEqual([{ rows: [t], cols: 0 }]);
  });

  it('tiles 4 digits 2×2, read left to right, top to bottom, like the keycap', () => {
    expect(jacketPages('1009')).toEqual([{ rows: ['10', '09'], cols: 2 }]);
  });

  it('tiles 5 to 9 digits 3×3, rows filled from the top (the last row short, drawn centred)', () => {
    expect(jacketPages('99991')).toEqual([{ rows: ['999', '91'], cols: 3 }]);
    expect(jacketPages('1000003')).toEqual([{ rows: ['100', '000', '3'], cols: 3 }]);
    expect(jacketPages('999999937')).toEqual([{ rows: ['999', '999', '937'], cols: 3 }]);
  });

  it('overloads from 10 digits: pages of nine, in order, every digit shown once', () => {
    for (const t of ['1000000007', '100000000003', '9007199254740881']) {
      const pages = jacketPages(t);
      expect(pages.length).toBe(Math.ceil(t.length / PAGE_DIGITS));
      expect(pages.length).toBeGreaterThan(1);
      for (const p of pages) {
        expect(p.cols).toBe(3);
        expect(p.rows.length).toBeLessThanOrEqual(3);
        for (const r of p.rows) expect(r.length).toBeLessThanOrEqual(3);
      }
      expect(pages.map((p) => p.rows.join('')).join('')).toBe(t);
    }
    // The ceiling's sixteen digits: a full page of nine, then seven.
    expect(jacketPages('9007199254740881').map((p) => p.rows)).toEqual([['900', '719', '925'], ['474', '088', '1']]);
  });

  it('steps slowly enough to read, the glitch a short part of each page', () => {
    expect(PAGE_TIME).toBeGreaterThanOrEqual(1.5);
    expect(STEP_GLITCH).toBeLessThan(PAGE_TIME / 3);
  });

  it('glitches as it steps on to the next page, settles on it, and shows every page in turn', () => {
    const pages = 2;
    const seen = new Set<number>();
    let glitched = 0;
    let blips = 0;
    let quiet = 0;
    for (let t = 0; t < PAGE_TIME * 6; t += 1 / 60) {
      const f = jacketFrameAt(t, pages, 4711);
      const step = Math.floor(t / PAGE_TIME);
      const into = t - step * PAGE_TIME;
      if (step > 0 && into < STEP_GLITCH) {
        if (f.frame !== 0 || f.opacity < 1 || f.jitter !== 0 || f.page !== step % pages) glitched++;
      } else {
        // Settled on its page between steps, plain but for a rare blip.
        expect(f.page).toBe(step % pages);
        seen.add(f.page);
        if (f.frame !== 0) blips++;
        else quiet++;
      }
    }
    expect(seen.size).toBe(pages);
    expect(glitched).toBeGreaterThan(10);
    expect(blips).toBeLessThan(quiet * 0.08);
    // At the very start nothing glitches: it opens on its first page.
    expect(jacketFrameAt(0.1, pages, 4711).page).toBe(0);
  });
});

describe('an overloaded jacket whatever its clock', () => {
  it('always shows one of its pages, even with the clock below zero (a page of -1 stopped the game: "reading \'cols\'")', async () => {
    const { jacketFrameAt } = await import('../src/render/jacket');
    for (const t of [-5, -0.01, 0, 1, 7.3, NaN]) {
      const f = jacketFrameAt(t, 3, 11);
      expect(f.page).toBeGreaterThanOrEqual(0);
      expect(f.page).toBeLessThan(3);
    }
  });
});
