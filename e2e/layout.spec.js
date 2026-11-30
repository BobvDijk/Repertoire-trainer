import { test, expect, loadSample, phone } from './helpers.js';

// The phone layout: board and controls stay on screen, nothing scrolls sideways.
for (const name of ['iPhone SE', 'iPhone 13', 'Pixel 7', 'iPhone 13 landscape']) {
  test.describe(name, () => {
    test.use(phone(name));

    test('import screen has no sideways scrolling', async ({ page }) => {
      await page.goto('/');
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    });

    test('board and controls fit on screen', async ({ page }) => {
      await loadSample(page);
      for (let i = 0; i < 3; i++) await page.click('#sf');
      const m = await page.evaluate(() => {
        const r = s => document.querySelector(s).getBoundingClientRect(), b = r('#board'), c = r('.ctl');
        return { vw: innerWidth, vh: innerHeight, b: [b.left, b.right, b.bottom], c: [c.top, c.bottom],
          hScroll: document.documentElement.scrollWidth > innerWidth, pageScroll: document.documentElement.scrollHeight > innerHeight + 1 };
      });
      expect(m.hScroll, 'sideways scrolling').toBe(false);
      expect(m.pageScroll, 'page scrolls instead of the panel').toBe(false);
      expect(m.b[0]).toBeGreaterThanOrEqual(0); expect(m.b[1]).toBeLessThanOrEqual(m.vw); expect(m.b[2]).toBeLessThanOrEqual(m.vh);
      expect(m.c[0]).toBeGreaterThanOrEqual(0); expect(m.c[1]).toBeLessThanOrEqual(m.vh);
    });
  });
}
