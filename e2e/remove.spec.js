import { test, expect, loadPgn, tapMove, fakeLichess } from './helpers.js';

const lines = page => page.locator('#chap option').first();

test('Train: 🗑 Remove move takes the move on the board out, and practice goes on', async ({ page }) => {
  await loadPgn(page, '[Event "Italian"]\n\n1. e4 e5 2. Nf3 Nc6 (2... d6 3. d4) 3. Bc4 *');
  await expect(lines(page)).toHaveText('All chapters (2 lines)');
  await page.click('#sect');
  const rm = page.locator('#pr .rmgo');
  await rm.click();
  await expect(rm).toHaveText('Nothing to remove here');                     // the start position
  await tapMove(page, 'e2', 'e4');
  await expect(page.locator('#prm')).toContainText('Your move after 1…e5');
  await tapMove(page, 'g1', 'f3');
  await expect(page.locator('#prm')).toContainText(/Your move after 2…(Nc6|d6)/);
  const which = (await page.locator('#prm').textContent()).includes('Nc6') ? 'Nc6' : 'd6';
  await rm.click();
  await expect(rm).toHaveText('Remove 2…' + which + ' (1 line)? Tap again');
  await rm.click();
  await expect(page.locator('#prx')).toContainText('Removed 2…' + which + ' from your White repertoire.');
  await expect(lines(page)).toHaveText('All chapters (1 line)');
  const other = which === 'Nc6' ? 'd6' : 'Nc6';
  await expect(page.locator('#prm')).toContainText('Your move after 2…' + other); // practice carries on in the other line
  await page.locator('#prx .rmundo').click();
  await expect(lines(page)).toHaveText('All chapters (2 lines)');
  await expect(page.locator('#prx')).toContainText('Restored 2…' + which + '.');
});

const game = { id: 'rm1', t: 2000, moves: 'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#', winner: 'black',
  extra: { analysis: [30, 25, 30, 30, 25, 120, -10, 80, -800, -900, -950, 'm', 'm', 'm'].map((e, i) => e === 'm' ? { mate: -1 } : { eval: e, ...(i === 6 ? { best: 'f3d4' } : {}) }) } };

test('Games: remove the move on the board from the repertoire, and undo', async ({ page, context }) => {
  await fakeLichess(context, { Bob: [game] });
  await loadPgn(page, '[Event "Italian"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 (3. Bb5) *');
  await expect(lines(page)).toHaveText('All chapters (2 lines)');
  await page.click('#secg');
  await page.fill('#rvu', 'Bob'); await page.click('#rvadd');
  await page.locator('#gm .gmr').first().click();                              // after 3...Nd4
  await page.locator('#note .rmgo').click();
  await expect(page.locator('#note .rmgo')).toHaveText('3…Nd4 isn’t in your repertoire');
  await page.keyboard.press('ArrowLeft');                                      // after 3.Bc4
  await expect(page.locator('#note')).toContainText('3.Bc4');
  await page.locator('#note .rmgo').click();
  await expect(page.locator('#note .rmgo')).toHaveText('Remove 3.Bc4 (1 line)? Tap again');
  await page.locator('#note .rmgo').click();
  await expect(page.locator('#note .rmmsg')).toContainText('Removed 3.Bc4 from your White repertoire.');
  await expect(lines(page)).toHaveText('All chapters (1 line)');
  await expect(page.locator('#note')).toContainText('Open on Lichess');          // still on the game
  await page.locator('#note .rmundo').click();
  await expect(lines(page)).toHaveText('All chapters (2 lines)');
  await expect(page.locator('#note .rmmsg')).toContainText('Restored 3.Bc4.');
});
