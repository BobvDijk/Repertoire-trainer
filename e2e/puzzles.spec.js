import { test, expect, loadSample, fakeLichess, tapMove } from './helpers.js';

// 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nd4 4.Nxe5? (better Nxd4) Qg5 5.Nxf7?? Qxg2 6.Rf1 Qxe4+ 7.Be2 Nf3#
const analysis = [30, 25, 30, 30, 25, 120, -10, 80, -800, -900, -950, 'm', 'm', 'm'].map((e, i) =>
  e === 'm' ? { mate: -1 } : { eval: e, ...(i === 6 ? { best: 'f3d4', judgment: { name: 'Mistake' } } : {}) });
const game = { id: 'an1', t: 2000, moves: 'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#', winner: 'black',
  extra: { speed: 'blitz', clock: { initial: 60, increment: 0 }, opening: { name: 'Italian Game' }, analysis } };

async function setup(page, context) {
  await fakeLichess(context, { Bob: [game] });
  await loadSample(page);
  await page.click('#secg');
  await page.fill('#rvu', 'Bob'); await page.click('#rvadd');
  await expect(page.locator('#gm .gmr')).toHaveCount(2);
}

test('Train: puzzles from the mistakes in your games', async ({ page, context }) => {
  await setup(page, context);
  await expect(page.locator('#sectn')).not.toHaveText('');
  await page.click('#sect');
  const train = page.locator('#train');
  await expect(train).toContainText('Puzzles from your games1 due of 1');
  await page.click('#pzgo');
  await expect(page.locator('#pzm')).toContainText('In the game you played 4.Nxe5? here (+1.2 → −0.1). Find a better move.');
  await expect(page.locator('#pr')).toBeHidden();
  await expect(page.locator('#board [data-s="d4"] svg')).toHaveCount(1);         // the knight on d4: the position before 4.Nxe5
  await tapMove(page, 'f3', 'e5');
  await expect(page.locator('#pzm')).toContainText('That’s the move you played in the game. Try again.');
  await tapMove(page, 'f3', 'd4');
  await expect(page.locator('#pzm')).toContainText('✓ Nxd4 — that’s the engine’s move.');
  await expect(page.locator('#pzgame')).toHaveAttribute('href', 'https://lichess.org/an1/white#6');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('rp-set')).secm.puzzle)).toBeGreaterThan(0); // your pace, for the coach
  await page.click('#pznext');                                                      // nothing else due: back to practice
  await expect(page.locator('#pz.on')).toHaveCount(0);
  await expect(page.locator('#pr')).toBeVisible();
  await expect(train).toContainText('0 due of 1');
  await expect(page.locator('#pzgo')).toBeDisabled();
  // a miss counts as wrong: the card is in learning again, not right
  await expect.poll(() => page.evaluate(() => (JSON.parse(localStorage.getItem('rp-edges')) || {})['puzzle:bob:an1:6'])).toEqual([1, expect.any(Number), 1]);
});

test('Train: another move is checked with Stockfish; Show solution; leaving Train ends the puzzle', async ({ page, context }) => {
  await setup(page, context);
  await page.click('#secp');
  await page.locator('#plan button[data-go="puzzles"]').click();                   // Plan → Solve opens the puzzle in Train
  await expect(page.locator('#pzm')).toContainText('Find a better move');
  await tapMove(page, 'h2', 'h3');
  await expect(page.locator('#pzm')).toContainText(/Stockfish: /, { timeout: 15000 });
  await page.click('#pzshow');
  await expect(page.locator('#pzm')).toContainText('The better move was Nxd4');
  await expect(page.locator('#pznext')).toBeVisible();
  await page.click('#secr');
  await expect(page.locator('body')).not.toHaveClass(/puzzle/);
  await page.click('#sect');
  await expect(page.locator('#pz.on')).toHaveCount(0);
  await expect(page.locator('#pzgo')).toBeVisible();
});
