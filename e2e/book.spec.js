import { test, expect, loadSample, tapMove } from './helpers.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const mv = (san, uci, white, draws, black) => ({ san, uci, white, draws, black });
const BOOK = {
  [START]: { opening: null, moves: [mv('e4', 'e2e4', 500, 200, 300), mv('d4', 'd2d4', 300, 150, 150), mv('c4', 'c2c4', 50, 30, 20)],
    topGames: [{ id: 'mg1', uci: 'e2e4', winner: 'white', white: { name: 'Carlsen', rating: 2850 }, black: { name: 'Nakamura', rating: 2780 }, year: 2020 }] },
  [AFTER_E4]: { opening: { eco: 'B00', name: "King's Pawn Game" }, moves: [mv('e5', 'e7e5', 200, 100, 200), mv('c5', 'c7c5', 160, 60, 180), mv('e6', 'e7e6', 50, 20, 30), mv('a6', 'a7a6', 10, 2, 8)] },
};

async function fakeExplorer(context, { needToken = false } = {}) {
  const calls = [];
  await context.route('https://explorer.lichess.ovh/**', route => {
    const u = new URL(route.request().url()), auth = route.request().headers().authorization || '';
    calls.push({ path: u.pathname, ratings: u.searchParams.get('ratings'), auth });
    const cors = { 'access-control-allow-origin': '*' };
    if (needToken && auth !== 'Bearer lip_test') return route.fulfill({ status: 401, headers: cors, body: '' });
    const data = BOOK[u.searchParams.get('fen')] || { moves: [] };
    return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(data) });
  });
  return calls;
}
const book = page => page.locator('#book');
const open = async page => { await page.click('#exroot'); await page.click('#tabb'); await expect(book(page)).toBeVisible(); };

test('the Book tab shows what Lichess players at your level and above play', async ({ page, context }) => {
  const calls = await fakeExplorer(context);
  await loadSample(page);
  await open(page);
  await expect(book(page).locator('.bkr')).toHaveCount(3);
  await expect(book(page).locator('.bkr').first()).toContainText('e4 ✓');                       // in the repertoire
  await expect(book(page).locator('.bkr').first()).toContainText('59% · 1k');                   // share, games
  await expect(book(page).locator('.bkr').first().locator('.bkp')).toHaveText('60%');          // (500 + 200/2) / 1000 for White
  expect(calls.at(-1)).toMatchObject({ path: '/lichess', ratings: '1600,1800,2000,2200,2500' });
  await page.selectOption('#bkrating', '2000');
  await expect.poll(() => calls.at(-1).ratings).toBe('2000,2200,2500');
  await page.click('#bksrc2');                                                                  // Masters
  await expect.poll(() => calls.at(-1).path).toBe('/masters');
  await expect(page.locator('#bkrating')).toHaveCount(0);
  await expect(book(page)).toContainText('Master games from here');                            // the top games
  await expect(book(page).locator('.bkg a')).toHaveAttribute('href', 'https://lichess.org/mg1');
  await expect(book(page).locator('.bkg')).toContainText('Carlsen (2850) – Nakamura (2780) 1-0 · 2020 · played e4');
});

test('tap a move to go there or add it; add the common replies at once', async ({ page, context }) => {
  await fakeExplorer(context);
  await loadSample(page);
  await open(page);
  await book(page).locator('.bkr', { hasText: 'e4' }).click();                                  // in the repertoire: go there
  await expect(page.locator('#mv span.on')).toHaveText('e4');
  await expect(book(page)).toContainText("B00 King's Pawn Game");
  await expect(page.locator('#bkcommon')).toHaveText('Add replies played in ≥ 5% of games (2)'); // c5 and e6; e5 is in, a6 too rare
  await page.click('#bkcommon');
  await expect(page.locator('#note')).toContainText('Added 2 replies to your White repertoire.');
  await expect(page.locator('#chap option').first()).toHaveText('All chapters (6 lines)');
  await expect(book(page).locator('.bkr', { hasText: 'c5' })).toContainText('c5 ✓');
  await expect(page.locator('#bkcommon')).toHaveCount(0);
  await page.click('#addundo');
  await expect(page.locator('#chap option').first()).toHaveText('All chapters (4 lines)');

  await page.click('#exroot');
  await book(page).locator('.bkr', { hasText: 'd4' }).click();                                  // not in it: add and go there
  await expect(page.locator('#note')).toContainText('Added 1.d4 to your White repertoire.');
  await expect(page.locator('#mv span.on')).toHaveText('d4');
});

test('when the explorer asks for a login, a pasted token is used', async ({ page, context }) => {
  const calls = await fakeExplorer(context, { needToken: true });
  await loadSample(page);
  await open(page);
  await expect(book(page)).toContainText('asks for a Lichess login');
  await expect(book(page).locator('a')).toHaveAttribute('href', /lichess\.org\/account\/oauth\/token\/create/);
  await page.fill('#bktok', 'lip_test'); await page.click('#bksave');
  await expect(book(page).locator('.bkr')).toHaveCount(3);
  expect(calls.at(-1).auth).toBe('Bearer lip_test');
});

test('use the rating of your linked Lichess account', async ({ page, context }) => {
  const calls = await fakeExplorer(context);
  await context.route('https://lichess.org/api/games/user/**', r => r.fulfill({ status: 200, contentType: 'application/x-ndjson', headers: { 'access-control-allow-origin': '*' }, body: '' }));
  await context.route('https://lichess.org/api/user/**', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify({ username: 'Bob', perfs: { blitz: { rating: 1850 }, rapid: { rating: 1790 } } }) }));
  await loadSample(page);
  await page.click('#secg'); await page.fill('#rvu', 'Bob'); await page.click('#rvadd');
  await expect(page.locator('#rvst')).toContainText('Linked Bob');
  await page.click('#secr');
  await open(page);
  await page.click('#bkme');
  await expect(page.locator('#bkrating')).toHaveValue('1800');
  await expect.poll(() => calls.at(-1).ratings).toBe('1800,2000,2200,2500');
});

test('the book is hidden while practising', async ({ page, context }) => {
  await fakeExplorer(context);
  await loadSample(page);
  await open(page);
  await page.selectOption('#mode', 'practice');
  await expect(book(page)).toBeHidden();
});
