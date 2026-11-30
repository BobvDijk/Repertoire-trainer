import { test, expect, loadPgn } from './helpers.js';

const PGN = `[Event "Ruy Lopez"]

1. e4 e5 2. Nf3 += Nc6 3. Bb5 ± a6 4. Ba4 N Nf6 5. O-O Be7 (5... b5 6. Bb3 Bc5) 6. Re1 b5 7. Bb3 d6 8. c3 O-O *

[Event "Figurines"]

1. ♘f3 d5 2. g3 ♘f6 3. ♗g2 *

[Event "Typo"]

1. d4 d5 2. c4 e6 3. Nbd3 Nf6 *`;

test('annotations and figurines don’t cut lines short; a real typo says where the line stops', async ({ page }) => {
  await loadPgn(page, PGN);
  const seen = [];
  for (let i = 0; i < 4; i++) {
    seen.push([await page.locator('#lname').textContent(), await page.locator('#mv span').count(), await page.locator('#lsub').textContent()]);
    await page.click('#nl');
  }
  expect(seen.map(s => s[1])).toEqual([16, 12, 5, 4]);
  expect(seen[3][2]).toContain('line stops at 3.Nbd3 (not a legal move here)');
  await page.click('#load2');
  await expect(page.locator('#impst')).toContainText('1 line stops early');
  await expect(page.locator('#impst')).toContainText('3.Nbd3 in “Typo”');
});

test('autoplay plays a line to its last move', async ({ page }) => {
  await loadPgn(page, PGN);
  await page.evaluate(() => { const s = document.querySelector('#spd'); s.value = 0.1; s.dispatchEvent(new Event('input')); });
  await page.click('#pp');
  await expect(page.locator('#big')).toHaveText('8… O-O', { timeout: 8000 });
});

test('skip alternative moves for my side keeps only the main move', async ({ page }) => {
  await page.goto('/');
  await page.check('#mainonly');
  await page.fill('#paste', '[Event "R"]\n\n1. e4 (1. d4 d5) e5 (1... c5 2. Nf3 (2. c3) d6) 2. Nf3 (2. Bc4) Nc6 *');
  await page.click('#go');
  await expect(page.locator('#chap option').first()).toHaveText('All chapters (2 lines)');
  await page.click('#load2');
  await expect(page.locator('#impst')).toContainText('3 alternative moves skipped');
  await page.uncheck('#mainonly');
  await expect(page.locator('#impst')).toContainText('White: 5 lines');
});
