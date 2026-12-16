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

test('a plan on a position: written in Middlegames, shown with the moves, reviewed in Train', async ({ page }) => {
  await loadPgn(page, PGN);
  await page.click('#tabg');
  await page.locator('#mid .midg summary', { hasText: 'French' }).click();
  await page.locator('#mid .midg', { hasText: 'French' }).locator('.midr').click();
  await expect(page.locator('#big')).toHaveText('4. c3');
  await page.fill('#ntx', 'Kingside space: f4–f5. Watch the d4 pawn.');
  await page.click('#ntsave');
  await expect(page.locator('#ntst')).toHaveText('Saved.');
  await expect(page.locator('#mid .midn')).toContainText('📝 Kingside space');
  await expect(page.locator('#cm')).toContainText('📝 Kingside space: f4–f5.');
  await page.click('#sb');                                                      // another position: its own (empty) note
  await expect(page.locator('#ntx')).toHaveValue('');
  await page.click('#sf');
  await expect(page.locator('#ntx')).toHaveValue('Kingside space: f4–f5. Watch the d4 pawn.');

  await page.click('#sect');
  await expect(page.locator('#train')).toContainText('Middlegame plans1 due of 1');
  await page.click('#pngo');
  await expect(page.locator('#pn')).toContainText('you’re White. Think of your plan here');
  await expect(page.locator('#board [data-s="e5"] svg')).toHaveCount(1);         // the French chain
  await expect(page.locator('#pr')).toBeHidden();
  await page.click('#pnshow');
  await expect(page.locator('#pn .pnx')).toHaveText('Kingside space: f4–f5. Watch the d4 pawn.');
  await page.click('#pnok');
  await page.click('#pnnext');
  await expect(page.locator('#pn.on')).toHaveCount(0);
  await expect(page.locator('#train')).toContainText('0 due of 1');
  await expect.poll(() => page.evaluate(() => (JSON.parse(localStorage.getItem('rp-edges')) || {})[Object.keys(JSON.parse(localStorage.getItem('rp-notes')))[0] && 'plan:' + Object.keys(JSON.parse(localStorage.getItem('rp-notes')))[0]])).toEqual([1, expect.any(Number)]);

  // clearing the note removes its card
  await page.click('#secr'); await page.click('#tabg');
  await page.locator('#mid .midg', { hasText: 'French' }).locator('.midr').click();
  await expect(page.locator('#ntx')).toHaveValue(/Kingside/);
  await page.fill('#ntx', ''); await page.click('#ntsave');
  await expect(page.locator('#ntst')).toHaveText('Note removed.');
  await page.click('#sect');
  await expect(page.locator('#train')).toContainText('Middlegame plans: none yet');
});

test('play a position out against Stockfish, take back, stop', async ({ page }) => {
  await loadPgn(page, PGN);
  await page.click('#tabg');
  await page.locator('#mid .midg summary', { hasText: 'French' }).click();
  await page.locator('#mid .midg', { hasText: 'French' }).locator('.midr').click();   // after 4.c3, Black to move
  await page.click('#pogo');
  const n = page.locator('#note');
  await expect(n).toContainText('Playing it out vs Stockfish');
  await expect(n).toContainText('Your move · 1 move', { timeout: 20_000 });             // Stockfish played Black's 4th move
  await page.selectOption('#poelo', '1350');
  // play any legal move of yours: a knight from g1
  const tgt = await page.evaluate(() => ['f3', 'h3', 'e2'].find(s => !document.querySelector('#board [data-s="' + s + '"] svg')));
  await page.click('#board [data-s="g1"]'); await page.click('#board [data-s="' + tgt + '"]');
  await expect(n).toContainText('Your move · 2 moves', { timeout: 20_000 });
  await page.click('#poback');
  await expect(n).toContainText('Your move · 1 move');
  await expect(page.locator('#board [data-s="g1"] svg')).toHaveCount(1);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('rp-set')).poElo)).toBe(1350);
  await page.click('#postop');
  await expect(n).toBeHidden();
  await expect(page.locator('#big')).toHaveText('4. c3');
});

test('challenge a Maia bot on Lichess from the position on the board', async ({ page, context }) => {
  await context.route('https://lichess.org/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<html></html>' }));
  await loadPgn(page, PGN);
  await page.click('#tabg');
  await page.locator('#mid .midg summary', { hasText: 'French' }).click();
  await page.locator('#mid .midg', { hasText: 'French' }).locator('.midr').click();   // after 4.c3
  const [tab] = await Promise.all([page.waitForEvent('popup'), page.locator('#mid a.maia[data-bot="maia9"]').click()]);
  const u = new URL(tab.url());
  expect(u.hash).toBe('#friend');
  expect(u.searchParams.get('user')).toBe('maia9');
  expect(u.searchParams.get('color')).toBe('white');
  expect(u.searchParams.get('fen')).toBe('rnbqkbnr/pp3ppp/4p3/2ppP3/3P4/2P5/PP3PPP/RNBQKBNR b KQkq - 0 4');
});
