import { test, expect, loadSample, loadPgn, tapMove, treeGo, reallyVisible, phone } from './helpers.js';

const chapters = page => page.locator('#chap option').first();
const expath = page => page.locator('#expath');

async function toItalianAfterNf3(page) {
  await loadSample(page);
  await page.click('#exroot');
  await tapMove(page, 'e2', 'e4'); await tapMove(page, 'e7', 'e5'); await tapMove(page, 'g1', 'f3');
}

test('add a new move, build the line out, and keep it after a reload', async ({ page }) => {
  await toItalianAfterNf3(page);
  await tapMove(page, 'd7', 'd6');                                     // not in the repertoire
  await expect(page.locator('#note')).toContainText('“d6” isn’t in your repertoire here.');
  await page.click('#addmv');
  await expect(page.locator('#note')).toContainText('Added 2…d6 to your White repertoire.');
  await expect(chapters(page)).toHaveText('All chapters (5 lines)');
  await expect(page.locator('#mv span.on')).toHaveText('d6');

  await tapMove(page, 'd2', 'd4');                                     // carry on: extends the same line
  await page.click('#addmv');
  await expect(page.locator('#note')).toContainText('Added 3.d4');
  await expect(chapters(page)).toHaveText('All chapters (5 lines)');  // extended, not a new line
  await expect(page.locator('#mv span')).toHaveText(['e4', 'e5', 'Nf3', 'd6', 'd4']);

  await page.reload();
  await treeGo(page, '2…d6');
  await expect(page.locator('#mv span')).toHaveText(['e4', 'e5', 'Nf3', 'd6', 'd4']);
  await page.click('#load2');
  await expect(page.locator('#pgnst')).toContainText('with 1 addition made in the app');
});

test('undo an addition', async ({ page }) => {
  await toItalianAfterNf3(page);
  await tapMove(page, 'd7', 'd6'); await page.click('#addmv');
  await expect(chapters(page)).toHaveText('All chapters (5 lines)');
  await page.click('#addundo');
  await expect(page.locator('#note')).toContainText('The added move is gone again.');
  await expect(chapters(page)).toHaveText('All chapters (4 lines)');
});

test('an added move can be removed; adding a removed move brings it back', async ({ page }) => {
  await toItalianAfterNf3(page);
  await tapMove(page, 'd7', 'd6'); await page.click('#addmv');
  await page.click('#rmmv'); await page.click('#rmmv');                // remove 2...d6 again
  await expect(chapters(page)).toHaveText('All chapters (4 lines)');
  // remove a move from the PGN, then add it back by playing it
  await treeGo(page, '3…Nf6');
  await page.click('#rmmv'); await page.click('#rmmv');
  await expect(chapters(page)).toHaveText('All chapters (3 lines)');
  await tapMove(page, 'g8', 'f6');
  await page.click('#addmv');
  await expect(chapters(page)).toHaveText('All chapters (4 lines)');
  await page.click('#load2');
  await expect(page.locator('#rmrestore')).toHaveText('Restore 1 removed move');  // only the d6 removal is left
});

test.describe('export', () => {
  test.use({ viewport: { width: 1100, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1, permissions: ['clipboard-read', 'clipboard-write'] });
  test('added moves are in the exported PGN, as a variation in their chapter', async ({ page }) => {
    await loadPgn(page, '[Event "Italian"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 *');
    await page.click('#exroot');
    await tapMove(page, 'e2', 'e4'); await tapMove(page, 'e7', 'e5'); await tapMove(page, 'g1', 'f3');
    await tapMove(page, 'd7', 'd6'); await page.click('#addmv');
    await tapMove(page, 'd2', 'd4'); await page.click('#addmv');
    await page.click('#load2'); await page.click('#pgncopy');
    expect(await page.evaluate(() => navigator.clipboard.readText()))
      .toBe('[Event "Italian"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 Nc6 (2... d6 3. d4) 3. Bc4 *\n');
  });
});

test('no adding while practising', async ({ page }) => {
  await loadPgn(page, '[Event "P"]\n\n1. e4 e5 2. Nf3 *');
  await page.selectOption('#mode', 'practice');
  await expect(page.locator('#prm')).toHaveText('Your move.');
  await tapMove(page, 'd2', 'd4');
  await expect(page.locator('#prm')).toContainText('isn’t your move here');
  await expect(page.locator('#addmv')).toHaveCount(0);
});

test.describe('small phone', () => {
  test.use(phone('iPhone SE'));
  test('the add button is on screen right after playing the move', async ({ page }) => {
    await toItalianAfterNf3(page);
    await tapMove(page, 'd7', 'd6');
    await expect(page.locator('#addmv')).toBeVisible();
    expect(await reallyVisible(page, '#addmv')).toBe(true);
  });
});
