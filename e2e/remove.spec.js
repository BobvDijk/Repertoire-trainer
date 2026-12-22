import { test, expect, loadPgn, tapMove, fakeLichess, treeGo } from './helpers.js';

const lines = page => page.locator('#chap option').first();
const tapTwice = async b => { await b.click(); await expect(b).toContainText('Tap again'); await b.click(); };
const PGN = '[Event "Italian"]\n\n1. e4 e5 2. Nf3 Nc6 (2... d6 3. d4) 3. Bc4 (3. Bb5 a6) Nd4 *';

test('Repertoire: remove a line, undo, restore', async ({ page }) => {
  await loadPgn(page, PGN);
  await treeGo(page, 'a6');
  await page.click('#rmln');
  await expect(page.locator('#rmln')).toHaveText('Remove line from 3.Bb5? Tap again');
  await page.click('#sb');                                                      // another position: asks again
  await expect(page.locator('#rmln')).toHaveText('🗑 Remove line');
  await tapTwice(page.locator('#rmln'));
  await expect(lines(page)).toHaveText('All chapters (2 lines)');
  await expect(page.locator('#expath')).toContainText('Removed the line from 3.Bb5 from your White repertoire.');
  await expect(page.locator('#big')).toHaveText('2… Nc6');                      // where it branched off
  await page.click('#rmundo');
  await expect(lines(page)).toHaveText('All chapters (3 lines)');
  await treeGo(page, 'a6');
  await tapTwice(page.locator('#rmln'));
  await page.reload();
  await expect(lines(page)).toHaveText('All chapters (2 lines)');
  await page.click('#load2');
  await expect(page.locator('#rmrestore')).toHaveText('Restore 1 removed line');
  await page.click('#rmrestore');
  await expect(page.locator('#impst')).toContainText('White: 3 lines');
});

test('a removed move can be added again as part of a longer line', async ({ page }) => {
  await loadPgn(page, '[Event "I"]\n\n1. e4 e5 2. Nf3 Nc6 *');
  await page.click('#mv span[data-i="3"]');
  await tapTwice(page.locator('#rmmv'));
  await page.locator('#ex .recgo').click();
  await tapMove(page, 'g1', 'f3'); await tapMove(page, 'd7', 'd6');
  await page.click('#recsave');
  await expect(page.locator('#mv')).toContainText('2.Nf3d6');
});

test('an added line that transposes: remove it, and Restore brings it back', async ({ page }) => {
  await loadPgn(page, '[Event "D"]\n\n1. d4 d5 2. Bf4 e6 3. e3 *');
  await page.click('#mv span[data-i="1"]');
  await page.locator('#ex .recgo').click();
  await tapMove(page, 'e7', 'e6'); await tapMove(page, 'c1', 'f4'); await tapMove(page, 'd7', 'd5');
  await page.click('#recsave');
  await expect(lines(page)).toHaveText('All chapters (2 lines)');
  await expect(page.locator('#mv')).toContainText('e3');                        // goes on as in the other line
  await tapTwice(page.locator('#rmln'));
  await expect(lines(page)).toHaveText('All chapters (1 line)');
  await page.click('#load2'); await page.click('#rmrestore');
  await expect(page.locator('#impst')).toContainText('White: 2 lines');
});

test('Train: remove the move on the board, and the line you practise', async ({ page }) => {
  await loadPgn(page, '[Event "P"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 *\n\n[Event "Q"]\n\n1. d4 d5 *');
  await page.click('#sect');
  await expect(page.locator('#prm')).toHaveText('Your move.');
  const move = page.locator('#prrm'), line = page.locator('#pr .rmline');
  await expect(move).toBeHidden();                                              // nothing played yet
  await line.click();
  await expect(line).toHaveText('Remove line? Tap again');                      // doesn't give the move away
  await tapMove(page, 'e2', 'e4');
  await expect(page.locator('#prm')).toHaveText('Your move after 1…e5.');
  await move.click();
  await expect(move).toHaveText('Remove 1…e5 (1 line)? Tap again');
  await move.click();
  await expect(page.locator('#rec')).toContainText('Removed 1…e5 from your White repertoire.');
  await page.click('#rmundo2');
  await expect(page.locator('#rec')).toBeHidden();
  await expect(page.locator('#prm')).toHaveText('Your move after 1…e5.');       // practice goes on there
  await tapTwice(line);
  await expect(page.locator('#rec')).toContainText('Removed the line from 1.e4 from your White repertoire.');
  await expect(lines(page)).toHaveText('All chapters (1 line)');
  await expect(page.locator('#prm')).toHaveText('Your move.');
});

const analysis = [30, 25, 30, 30, 25, 120, -10, 80, -800, -900, -950, 'm', 'm', 'm'].map((e, i) =>
  e === 'm' ? { mate: -1 } : { eval: e, ...(i === 6 ? { best: 'f3d4' } : {}) });
const game = { id: 'an1', t: 2000, moves: 'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#', winner: 'black', extra: { analysis } };

test('Games and puzzles: remove the move on the board when your repertoire has it', async ({ page, context }) => {
  await fakeLichess(context, { Bob: [game] });
  await loadPgn(page, PGN);
  await page.click('#secg');
  await page.fill('#rvu', 'Bob'); await page.click('#rvadd');
  await page.locator('#gm .gmr').first().click();                               // before 4.Nxe5?, after 3...Nd4
  const b = page.locator('#note .rmgo');
  await expect(b).toBeVisible();
  await page.click('#sf');                                                      // 4.Nxe5 isn't in the repertoire
  await expect(page.locator('#note')).toContainText('4.Nxe5');
  await expect(b).toHaveCount(0);
  await page.click('#sb');
  await b.click();
  await expect(b).toHaveText('Remove 3…Nd4 (1 line)? Tap again');
  await b.click();
  await expect(page.locator('#rec')).toContainText('Removed 3…Nd4 from your White repertoire.');
  await expect(page.locator('#note .recgo')).toBeVisible();                     // still at the game
  await expect(b).toHaveCount(0);
  await page.click('#rmundo2');
  await expect(b).toBeVisible();

  await page.click('#sect'); await page.click('#pzgo');                         // the same position as a puzzle
  await tapTwice(page.locator('#pz .rmgo'));
  await expect(page.locator('#rec')).toContainText('Removed 3…Nd4');
  await expect(page.locator('#pzm')).toContainText('Find a better move');       // the puzzle goes on
  await expect(page.locator('#pz .rmgo')).toHaveCount(0);
  await tapMove(page, 'f3', 'd4');
  await expect(page.locator('#pzm')).toContainText('that’s the engine’s move');
});
