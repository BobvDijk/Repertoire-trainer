import { test, expect, loadPgn } from './helpers.js';

// Chess Tempo style: the 1...e6 branch stops at 2...d5 because 1...d5 2.Bf4 e6 continues.
const PGN = '[Event "London"]\n\n1. d4 d5 (1... e6 2. Bf4 d5) 2. Bf4 e6 3. Nf3 {Develop} Nf6 4. e3 *';

test('a line that stops at a transposition plays on, marked with ↪', async ({ page }) => {
  await loadPgn(page, PGN);
  await page.click('#nl');                                           // line 2: 1.d4 e6 2.Bf4 d5
  await expect(page.locator('#lname')).toHaveText('♔ London');
  await expect(page.locator('#mv span')).toHaveText(['d4', 'e6', 'Bf4', 'd5', 'Nf3', 'Nf6', 'e3']);
  await expect(page.locator('#mv b.tpm')).toHaveCount(1);
  await expect(page.locator('#mv span.tp')).toHaveText(['Nf3', 'Nf6', 'e3']);
  for (let i = 0; i < 5; i++) await page.click('#sf');
  await expect(page.locator('#cm')).toHaveText('↪ Transposition: continues as in another line. Develop');
  await page.click('#load2');
  await expect(page.locator('#impst')).toContainText('White: 2 lines');  // still 2 lines, nothing added
});

test.describe('export', () => {
  test.use({ viewport: { width: 1100, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1, permissions: ['clipboard-read', 'clipboard-write'] });
  test('the export is the PGN as written, without the followed moves', async ({ page }) => {
    await loadPgn(page, PGN);
    await page.click('#load2'); await page.click('#pgncopy');
    expect(await page.evaluate(() => navigator.clipboard.readText()))
      .toBe('[Event "London"]\n[Result "*"]\n\n1. d4 d5 (1... e6 2. Bf4 d5) 2. Bf4 e6 3. Nf3 {Develop} 3... Nf6 4. e3 *\n');
  });
});
