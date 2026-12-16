import { test, expect, loadPgn, tapMove, fakeLichess } from './helpers.js';

const PGN = '[Event "Italian"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 *';
const lines = page => page.locator('#chap option').first();
const lichessPage = context => context.route('https://lichess.org/analysis**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<html></html>' }));

test('Repertoire: ✚ Add line records several moves and adds them in one go', async ({ page }) => {
  await loadPgn(page, PGN);
  await expect(lines(page)).toHaveText('All chapters (1 line)');
  await page.click('#mv span[data-i="4"]');                                     // after 2...Nc6
  await page.locator('#ex .recgo').click();
  const rec = page.locator('#rec');
  await expect(rec).toContainText('to your White repertoire');
  await tapMove(page, 'f1', 'b5');                                             // both sides' moves
  await tapMove(page, 'a7', 'a6');
  await tapMove(page, 'b5', 'a4');
  await expect(page.locator('#recmv')).toHaveText('3.Bb5 a6 4.Ba4');
  await page.click('#recback');
  await expect(page.locator('#recmv')).toHaveText('3.Bb5 a6');
  await tapMove(page, 'b5', 'a4');
  await page.click('#recsave');
  await expect(rec).toContainText('Added 3 moves to your White repertoire.');
  await expect(lines(page)).toHaveText('All chapters (2 lines)');
  await expect(page.locator('#big')).toHaveText('4. Ba4');                     // the end of the new line
  await page.click('#recundo');
  await expect(lines(page)).toHaveText('All chapters (1 line)');
});

test('a move that is not in the repertoire: add a whole line from it', async ({ page }) => {
  await loadPgn(page, PGN);
  await page.click('#mv span[data-i="2"]');                                     // after 1...e5
  await tapMove(page, 'b1', 'c3');
  await page.click('#recfrom');
  await expect(page.locator('#recmv')).toHaveText('2.Nc3');
  await tapMove(page, 'g8', 'f6');
  await page.click('#recsave');
  await expect(lines(page)).toHaveText('All chapters (2 lines)');
});

test('Train: Lichess for the position, and adding a line pauses practice', async ({ page, context }) => {
  await lichessPage(context);
  await loadPgn(page, PGN);
  await page.click('#sect');
  await expect(page.locator('#prm')).toContainText('Your move');
  const [tab] = await Promise.all([page.waitForEvent('popup'), page.locator('#pr a.lnow').click()]);
  expect(tab.url()).toBe('https://lichess.org/analysis/rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR_w_KQkq_-_0_1?color=white');
  await page.locator('#pr .recgo').click();
  await expect(page.locator('#pr')).toBeHidden();
  await tapMove(page, 'd2', 'd4'); await tapMove(page, 'd7', 'd5');
  await page.click('#recsave');
  await expect(lines(page)).toHaveText('All chapters (2 lines)');
  await expect(page.locator('#pr')).toBeVisible();                              // practice goes on
});

// 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nd4 4.Nxe5? (better Nxd4) ...
const analysis = [30, 25, 30, 30, 25, 120, -10, 80, -800, -900, -950, 'm', 'm', 'm'].map((e, i) =>
  e === 'm' ? { mate: -1 } : { eval: e, ...(i === 6 ? { best: 'f3d4' } : {}) });
const game = { id: 'an1', t: 2000, moves: 'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#', winner: 'black', extra: { analysis } };

test('Games: the analysis board for a game position, and adding a line from it', async ({ page, context }) => {
  await lichessPage(context);
  await fakeLichess(context, { Bob: [game] });
  await loadPgn(page, PGN);
  await page.click('#secg');
  await page.fill('#rvu', 'Bob'); await page.click('#rvadd');
  await page.locator('#gm .gmr').first().click();                              // before 4.Nxe5?
  const [tab] = await Promise.all([page.waitForEvent('popup'), page.locator('#note a.lnow').click()]);
  expect(tab.url()).toContain('https://lichess.org/analysis/r1bqkbnr/pppp1ppp/8/4p3/2BnP3/5N2/PPPP1PPP/RNBQK2R_w_KQkq_-_');
  await page.locator('#note .recgo').click();
  await tapMove(page, 'f3', 'd4'); await tapMove(page, 'e5', 'd4');
  await expect(page.locator('#recmv')).toHaveText('4.Nxd4 exd4');
  await page.click('#recsave');
  await expect(page.locator('#rec')).toContainText('Added 2 moves to your White repertoire.');
  await expect(lines(page)).toHaveText('All chapters (1 line)');               // it carries the line on (it ended at 3.Bc4)
  await page.click('#secr');
  await expect(page.locator('#mv')).toContainText('3.Bc4Nd44.Nxd4exd4');              // the game's moves to there, then yours
});

test('Cancel leaves the repertoire as it was; changing section ends recording', async ({ page }) => {
  await loadPgn(page, PGN);
  await page.locator('#ex .recgo').click();
  await tapMove(page, 'd2', 'd4');
  await page.click('#reccancel');
  await expect(page.locator('#rec')).toBeHidden();
  await expect(page.locator('#big')).toHaveText('Start');
  await expect(lines(page)).toHaveText('All chapters (1 line)');
  await page.locator('#ex .recgo').click();
  await page.click('#secp');
  await expect(page.locator('#rec')).toBeHidden();
  await expect(page.locator('body')).not.toHaveClass(/\brec\b/);
});
