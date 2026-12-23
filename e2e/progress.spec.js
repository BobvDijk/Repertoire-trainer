import { test, expect, loadPgn, tapMove, fakeLichess } from './helpers.js';

const PGN = '[Event "Italian"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 *\n\n[Event "QG"]\n\n1. d4 d5 2. c4 *';
const stats = page => page.locator('#stats');
const open = async page => { await page.click('#tabp'); await expect(stats(page)).toBeVisible(); };

test('the Progress tab counts your own moves, per chapter', async ({ page }) => {
  await loadPgn(page, PGN);
  await open(page);
  await expect(stats(page)).toContainText('Your moves: 0 known · 0 learning · 0 due · 5 new (of 5)');
  await expect(stats(page).locator('.srow')).toHaveCount(2);
  await expect(stats(page).locator('.srow').first()).toContainText('⚪ Italian0 known · 0 learning · 0 due · 3 new');
  await expect(stats(page)).toContainText('No mistakes yet');
  await page.click('#tabm');
  await expect(stats(page)).toBeHidden();
});

test('practise a chapter from the overview; mistakes show up as weakest moves', async ({ page }) => {
  await loadPgn(page, PGN);
  await open(page);
  await stats(page).locator('button[data-pc]').first().click();     // Italian
  await expect(page.locator('#mode')).toHaveValue('practice');
  await expect(page.locator('#prm')).toHaveText('Your move.');
  await expect(page.locator('#lname')).toHaveText('⚪ Italian');
  await tapMove(page, 'e2', 'e4');
  await expect(page.locator('#prm')).toHaveText('Your move after 1…e5.');
  await tapMove(page, 'b1', 'c3');                                   // wrong: 2.Nf3 is the move
  await tapMove(page, 'g1', 'f3');
  await expect(page.locator('#prm')).toHaveText('Your move after 2…Nc6.');
  await tapMove(page, 'f1', 'c4');
  await expect(page.locator('#prm')).toContainText('Line complete');

  await page.click('#secr');
  await open(page);
  // all three just practised, one of them wrong at first: none counts as known yet
  await expect(stats(page)).toContainText('Your moves: 0 known · 3 learning · 0 due · 2 new (of 5)');
  await expect(stats(page).locator('.srow', { hasText: 'wrong' })).toHaveText([/2\.Nf3 · wrong 1×.*after 1\.e4 e5/]);

  // practise the weak move: only the lines through that position, with a way back to all lines
  await stats(page).locator('button[data-wk="0"]').click();
  await expect(page.locator('#mode')).toHaveValue('practice');
  await expect(page.locator('#prm')).toHaveText('Your move after 1…e5.');
  await expect(page.locator('#prall')).toBeVisible();
  await page.click('#prall');
  await expect(page.locator('#prall')).toBeHidden();
});

test('a move you got wrong in a Lichess game is due in practice and listed as weak', async ({ page, context }) => {
  await fakeLichess(context, { Bob: [{ id: 'g1', t: 1000, moves: 'e4 e5 Nf3 Nc6 Bb5 a6' }] });
  await loadPgn(page, PGN);
  await page.click('#secg');
  await page.fill('#rvu', 'Bob'); await page.click('#rvadd');
  await expect(page.locator('#rvst')).toHaveText('Linked Bob · 1 game fetched. 1 move from your games added to practice.');
  await page.click('#secr');
  await open(page);
  await expect(stats(page)).toContainText('Your moves: 0 known · 0 learning · 1 due · 4 new (of 5)');
  await expect(stats(page).locator('.srow', { hasText: 'wrong' })).toHaveText([/3\.Bc4 · wrong 1×.*after 1\.e4 e5 2\.Nf3 Nc6/]);
  // added once: opening the review again doesn't add it again
  await page.click('#secg'); await page.click('#secr');
  await page.click('#tabm'); await open(page);
  await expect(stats(page).locator('.srow', { hasText: 'wrong' })).toHaveText([/wrong 1×/]);
  await stats(page).locator('button[data-wk="0"]').click();
  await expect(page.locator('#prm')).toHaveText('Your move after 2…Nc6.');
  await tapMove(page, 'f1', 'c4');
  await expect(page.locator('#prm')).toContainText('Line complete');
});

test('the date of the last reset is loaded when the app starts', async ({ page }) => {
  await loadPgn(page, '[Event "P"]\n\n1. e4 e5 *');
  const resetAt = () => page.evaluate(() => import('/src/ui/state.js').then(m => m.A.resetAt));
  expect(await resetAt()).toBe(0);
  await page.evaluate(() => localStorage.setItem('rp-reset-at', '1234'));
  await page.reload();
  expect(await resetAt()).toBe(1234);
});
