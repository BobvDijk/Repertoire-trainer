import { test, expect, loadPgn, phone } from './helpers.js';

const PGN = `[Event "Queen's Gambit"]

1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. cxd5 exd5 5. Bg5 c6 6. e3 (6. Qc2 Be7 7. e3) *

[Event "French"]

1. e4 e6 2. d4 d5 3. e5 c5 4. c3 *`;

test('Middlegames: where your lines end, by pawn structure or chapter; tap one to go there', async ({ page }) => {
  await loadPgn(page, PGN);
  await page.click('#tabg');
  const mid = page.locator('#mid');
  await expect(mid).toContainText('Your lines end in 3 different positions');
  await expect(mid.locator('.midg summary')).toHaveText([/Carlsbad\s*2/, /French chain\s*1/]);
  await mid.locator('.midg summary', { hasText: 'Carlsbad' }).click();
  await mid.locator('.midr').first().click();
  await expect(page.locator('#big')).toHaveText(/6\. (e3|Qc2)|7\. e3/);
  await page.selectOption('#midby', 'chapter');
  await expect(mid.locator('.midg summary')).toHaveText([/Queen's Gambit\s*2/, /French\s*1/]);
  await page.selectOption('#midside', 'b');
  await expect(mid).toContainText('Your lines end in 0 different positions');
});

test.describe('small phone', () => {
  test.use(phone('iPhone SE'));
  test('the tabs stay on one row that scrolls sideways', async ({ page }) => {
    await loadPgn(page, PGN);
    const row = await page.locator('#tabs').boundingBox(), tab = await page.locator('#tabm').boundingBox(), vw = page.viewportSize().width;
    expect(row.x + row.width).toBeLessThanOrEqual(vw);
    expect(row.height).toBeLessThan(tab.height * 1.5);
    await page.click('#tabg');
    await expect(page.locator('#mid')).toBeVisible();
  });
});
