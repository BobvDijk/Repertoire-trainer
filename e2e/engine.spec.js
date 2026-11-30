import { test, expect, loadPgn } from './helpers.js';

// After 3...Nf6?? White mates with Qxf7#.
const MATE_IN_1 = '[Event "Scholar"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 *';
const note = page => page.locator('#note');
const toEnd = async page => { await page.click('#mv span:last-child'); };

test('Stockfish evaluates the end of a line, from your side', async ({ page }) => {
  test.setTimeout(60_000);
  await loadPgn(page, MATE_IN_1);
  await page.check('#eng');
  await toEnd(page);
  await expect(note(page)).toContainText('Stockfish: #1 for you · 4.Qxf7#', { timeout: 30_000 });
  await expect(note(page)).toContainText('depth');
});

test('the same position from Black: you get mated', async ({ page }) => {
  test.setTimeout(60_000);
  await loadPgn(page, MATE_IN_1, 'b');
  await page.check('#eng');
  await toEnd(page);
  await expect(note(page)).toContainText('Stockfish: #-1 for you · 4.Qxf7#', { timeout: 30_000 });
});

test('Evaluate any position; checkmate needs no engine; nothing while practising', async ({ page }) => {
  test.setTimeout(60_000);
  await loadPgn(page, '[Event "S"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# *');
  await page.click('#mv span[data-i="2"]');                         // after 1...e5, setting off
  await expect(note(page)).toBeHidden();
  await page.click('#evgo');
  await expect(note(page)).toContainText(/Stockfish: [+−]?\d+\.\d for you · 2\./, { timeout: 30_000 });
  await page.click('#mv span:last-child');                          // the mate itself
  await page.click('#evgo');
  await expect(note(page)).toHaveText('Checkmate');
  await page.check('#eng');
  await page.selectOption('#mode', 'practice');
  await expect(page.locator('#prm')).toHaveText('Your move.');
  await expect(note(page)).toBeHidden();
});
