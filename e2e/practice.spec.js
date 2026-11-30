import { test, expect, loadPgn, tapMove } from './helpers.js';

const msg = page => page.locator('#prm');
const practice = async page => { await page.selectOption('#mode', 'practice'); await expect(page.locator('#pr')).toBeVisible(); };

test('practise a White line: the app plays Black, you play White', async ({ page }) => {
  await loadPgn(page, '[Event "P"]\n\n1. e4 e5 2. Nf3 Nc6 (2... d6 3. d4) 3. Bb5 a6 *');
  await practice(page);
  // nothing gives the next move away, and there's no autoplay
  for (const s of ['#tabs', '#ex', '#cm', '#pp']) await expect(page.locator(s), s).toBeHidden();
  await expect(page.locator('#board .sq').first()).toHaveAttribute('data-s', 'a8');   // White at the bottom
  await expect(msg(page)).toHaveText('Your move.');
  await expect(page.locator('#mv span')).toHaveCount(0);

  await tapMove(page, 'e2', 'e4');
  await expect(msg(page)).toHaveText('Your move after 1…e5.');                       // the app answered
  await expect(page.locator('#mv span')).toHaveText(['e4', 'e5']);

  await tapMove(page, 'd2', 'd4');                                                   // wrong
  await expect(msg(page)).toHaveText('✗ d4 isn’t your move here. Try again.');
  await expect(page.locator('#prs')).toHaveText('1 right · 1 to work on');
  await page.click('#prshow');
  await expect(msg(page)).toHaveText('Play Nf3 to go on.');
  await expect(page.locator('#ov g')).toHaveCount(1);                                // arrow drawn
  await tapMove(page, 'g1', 'f3');

  await expect(msg(page)).toContainText('Your move after 2…');
  const reply = (await msg(page).textContent()).includes('Nc6') ? ['f1', 'b5'] : ['d2', 'd4'];
  await tapMove(page, ...reply);
  await expect(msg(page)).toContainText('✓ Line complete');
  await expect(page.locator('#prs')).toHaveText('2 right · 1 to work on');
  // the next line starts at its first move that's due: 1.e4 e5 2.Nf3 were just practised
  await expect(msg(page)).toHaveText(/^Your move/, { timeout: 5000 });
});

test('practise a Black line: the board turns and the app starts', async ({ page }) => {
  await loadPgn(page, '[Event "B"]\n\n1. e4 c5 2. Nf3 d6 *', 'b');
  await practice(page);
  await expect(page.locator('#board .sq').first()).toHaveAttribute('data-s', 'h1');   // Black at the bottom
  await expect(msg(page)).toHaveText('Your move after 1.e4.');
  await tapMove(page, 'c7', 'c5');
  await expect(msg(page)).toHaveText('Your move after 2.Nf3.');
  await tapMove(page, 'd7', 'd6');
  await expect(msg(page)).toContainText('✓ Line complete');
});

test('another move of your repertoire is accepted', async ({ page }) => {
  await loadPgn(page, '[Event "A"]\n\n1. e4 (1. d4 d5) e5 *');
  await practice(page);
  await expect(msg(page)).toHaveText('Your move.');
  await tapMove(page, 'd2', 'd4');                       // whichever line was chosen, d4 is in the repertoire
  await expect(msg(page)).toContainText('✓ Line complete');
  await expect(page.locator('#mv span')).toHaveText(['d4', 'd5']);
  await expect(page.locator('#prs')).toHaveText('1 right');
});

test('leaving practice brings everything back', async ({ page }) => {
  await loadPgn(page, '[Event "P"]\n\n1. e4 e5 2. Nf3 *');
  await practice(page);
  await page.selectOption('#mode', 'full');
  await expect(page.locator('#pr')).toBeHidden();
  for (const s of ['#tabs', '#ex', '#pp']) await expect(page.locator(s), s).toBeVisible();
  await expect(page.locator('#mv span')).toHaveText(['e4', 'e5', 'Nf3']);
});
