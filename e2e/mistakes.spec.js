import { test, expect, loadSample, fakeLichess, phone, reallyVisible } from './helpers.js';

// 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nd4 4.Nxe5? Qg5 5.Nxf7?? Qxg2 6.Rf1 Qxe4+ 7.Be2 Nf3#
const M = n => 100000 - n, mate = n => Math.sign(n) * M(Math.abs(n));
const analysis = [30, 25, 30, 30, 25, 120, -10, 80, -800, -900, -950, mate(-1), mate(-1), mate(-1)].map((e, i) =>
  Math.abs(e) > 50000 ? { mate: -1 } : { eval: e, ...(i === 6 ? { best: 'f3d4', judgment: { name: 'Mistake' } } : {}) });
const analysed = { id: 'an1', t: 2000, moves: 'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#', winner: 'black',
  extra: { speed: 'blitz', clock: { initial: 60, increment: 0 }, clocks: [6000, 6000, 5900, 5800, 5700, 5500, 4000, 3000, 800, 1000, 800, 600, 500, 400],
    opening: { name: 'Italian Game' }, analysis } };

test('Games: mistakes from Lichess analysis, shown on the board', async ({ page, context }) => {
  await fakeLichess(context, { Bob: [analysed, { id: 'plain', t: 1000, moves: 'd4 d5 c4' }] });
  await loadSample(page);
  await page.click('#secg');
  await page.fill('#rvu', 'Bob'); await page.click('#rvadd');
  const gm = page.locator('#gm');
  await expect(gm).toContainText('Lichess analysed 1 of your last 2 games: 1 blunder, 1 mistake, 0 inaccuracies');
  await expect(gm.locator('.gmr')).toHaveText([/4\.Nxe5\?\s*mistake · opening · better Nxd4 · \+1\.2 → −0\.1/, /5\.Nxf7\?\?\s*blunder · opening · \+0\.8 → −8\.0 · ⏱ short on time/]);
  await expect(gm).toContainText('Italian Game');
  // where you lose points: by phase, speed and opening
  await expect(page.locator('#gmlp summary')).toContainText('Where you lose points .64 a game');
  await page.click('#gmlp summary');
  await expect(page.locator('#gmlp .lprow').first()).toContainText('Opening');
  await expect(page.locator('#gmlp')).toContainText('⏱ Short on time 1 mistake.52');
  await expect(page.locator('#gmlp')).toContainText('Italian Game');

  await gm.locator('.gmr').first().click();
  await expect(page.locator('#note')).toContainText('4.Nxe5? mistake: better was Nxd4');
  await expect(page.locator('#ov line, #ov path')).not.toHaveCount(0);           // red and green arrows
  await expect(page.locator('#note a:not(.lnow)')).toHaveAttribute('href', 'https://lichess.org/an1/white#6');
  // step through the game with ▶ / ◀ and the arrow keys
  await page.click('#sf');
  await expect(page.locator('#note')).toContainText('4.Nxe5 · −0.1 for you');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#note')).toContainText('5.Nxf7?? blunder');
  await page.click('#sb'); await page.click('#sb');
  await expect(page.locator('#note')).toContainText('4.Nxe5? mistake');
  // the evaluation graph: tap near the start
  await page.locator('#gm .gmgraph').first().click({ position: { x: 2, y: 22 } });
  await expect(page.locator('#note')).toContainText('Start of the game');
  await page.click('#gmback');
  await expect(page.locator('#note')).toBeHidden();
  await page.click('#sf');
  await expect(page.locator('#mv span.on')).toHaveText('e4');                    // ▶ steps the line again

  await page.selectOption('#gmk', 'blunder');
  await expect(gm.locator('.gmr')).toHaveCount(1);
  await page.selectOption('#gmp', 'endgame');
  await expect(gm).toContainText('None for this selection');
  await page.click('#secr');
  await expect(gm).toBeHidden();
});

test('Games: endgames your games reached, by type and opening; tap one to see where it started', async ({ page, context }) => {
  const trade = 'e4 d5 exd5 Qxd5 Nc3 Qe5+ Qe2 Qxe2+ Bxe2 Nf6 d4 Bf5 Bf3 Nc6 Bxc6+ bxc6 Bf4 e6 O-O-O Bd6 Bxd6 cxd6 Nf3 O-O Nh4 Bg4 f3 Bh5 g4 Bg6 Nxg6 hxg6';
  await fakeLichess(context, { Bob: [{ id: 'eg1', t: 3000, moves: trade, winner: 'white', extra: { opening: { name: 'Scandinavian Defense: Mieses-Kotroc Variation' } } }, { id: 'eg2', t: 2000, moves: 'e4 e5' }] });
  await loadSample(page);
  await page.click('#secg');
  await page.fill('#rvu', 'Bob'); await page.click('#rvadd');
  await page.click('#gmeg summary');
  const eg = page.locator('#gmeg');
  await expect(eg).toContainText('1 of your last 2 games reached an endgame');
  await expect(eg.locator('.egt summary')).toContainText('1 game · score 100%');
  await expect(eg).toContainText('Scandinavian Defense');
  await eg.locator('.egt summary').click();
  await eg.locator('.egg').click();
  await expect(page.locator('#note')).toContainText('(◀ ▶ to step)');
  await expect(page.locator('#note a:not(.lnow)')).toHaveAttribute('href', /lichess\.org\/eg1\/white#\d+/);
});

test('games analysed on Lichess later are updated on request', async ({ page, context }) => {
  await fakeLichess(context, { Bob: [{ ...analysed, extra: { ...analysed.extra, analysis: undefined } }] });
  const posted = [];
  await context.route('https://lichess.org/api/games/export/_ids**', route => {
    posted.push(route.request().postData());
    route.fulfill({ status: 200, contentType: 'application/x-ndjson', headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ id: 'an1', variant: 'standard', moves: analysed.moves, createdAt: 2000, winner: 'black', ...analysed.extra,
        players: { white: { user: { name: 'Bob' } }, black: { user: { name: 'opponent' } } } }) });
  });
  await loadSample(page);
  await page.click('#secg');
  await page.fill('#rvu', 'Bob'); await page.click('#rvadd');
  await expect(page.locator('#gm')).toContainText('Lichess analysed 0 of your last 1 game.');
  await expect(page.locator('#gm')).toContainText('request a computer analysis on Lichess and tap Update');
  await page.click('#gmup');
  await expect(page.locator('#gm .gmr')).toHaveCount(2);
  expect(posted).toEqual(['an1']);
});

test.describe('small phone', () => {
  test.use(phone('iPhone SE'));
  test('the mistakes list is reachable and the board stays in view', async ({ page, context }) => {
    await fakeLichess(context, { Bob: [analysed] });
    await loadSample(page);
    await page.click('#secg');
    await page.fill('#rvu', 'Bob'); await page.click('#rvadd');
    const row = page.locator('#gm .gmr').first();
    await row.scrollIntoViewIfNeeded(); await row.click();
    expect(await reallyVisible(page, '#board')).toBe(true);
    expect(await reallyVisible(page, '#note')).toBe(true);
  });
});

test('games Lichess has not analysed can be analysed on this device', async ({ page, context }) => {
  test.setTimeout(90_000);
  // Bob has Black and walks into the scholar's mate: 3…Nf6?? 4.Qxf7#
  await fakeLichess(context, { Bob: [{ id: 'sm', t: 3000, moves: 'e4 e5 Qh5 Nc6 Bc4 Nf6 Qxf7#', white: false, winner: 'white' }] });
  await loadSample(page);
  await page.click('#secg');
  await page.fill('#rvu', 'Bob'); await page.click('#rvadd');
  await expect(page.locator('#gm')).toContainText('1 game without analysis.');
  await page.click('#gman');
  await expect(page.locator('#gm .gmr')).toHaveText([/3…Nf6\?\?\s*blunder · opening · better (g6|Qe7|Qf6) · .* → #−1/], { timeout: 60_000 });
  await expect(page.locator('#gm')).toContainText('1 game analysed on this device.');
  await expect(page.locator('#gman')).toHaveCount(0);
  // kept: after reopening the app it's still there, without analysing again
  await page.reload(); await page.click('#secg');
  await expect(page.locator('#gm .gmr')).toHaveCount(1);
});
