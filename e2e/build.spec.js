import { test, expect, loadSample } from './helpers.js';
import { Chess } from '../vendor/chess.mjs';

const fen = sans => { const c = new Chess(); sans.forEach(s => c.move(s)); return c.fen(); };
const m = (san, n) => ({ san, uci: '', white: n, draws: 0, black: 0 });
// explorer answers for the sample's Italian (White): 1.e4 e5 2.Nf3 Nc6 3.Bc4 ...
const BOOK = {
  [fen([])]: [m('e4', 500), m('d4', 300), m('c4', 200)],
  [fen(['e4'])]: [m('e5', 500), m('c5', 400), m('a6', 2), m('e6', 98)],
  [fen(['e4', 'e5', 'Nf3'])]: [m('Nc6', 800), m('d6', 150), m('f6', 4), m('Nf6', 46)],
  [fen(['e4', 'c5'])]: [m('Nf3', 700), m('Nc3', 300)],
};
async function fakeExplorer(context) {
  const calls = [];
  await context.route('https://explorer.lichess.ovh/**', route => {
    const f = new URL(route.request().url()).searchParams.get('fen'); calls.push(f);
    route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ moves: BOOK[f] || [] }) });
  });
  return calls;
}
const build = page => page.locator('#bkbuild');

test('Build from here covers the replies you will meet and lists where your move is needed', async ({ page, context }) => {
  await fakeExplorer(context);
  await loadSample(page);
  await page.click('#exroot'); await page.click('#tabb');
  await expect(build(page)).toContainText('Build from here');
  await expect(page.locator('#bkcover')).toHaveValue('200');
  await page.click('#bkrun');
  // 1...c5 (40%), 1...e6 (9.8%), 2...d6 (7.5%) and 2...Nf6 (2.3%) come up often enough; 1...a6 and 2...f6 don't
  await expect(build(page)).toContainText('Added 4 replies. 4 positions need your move.');
  await expect(page.locator('#note')).toContainText('Added 4 replies to your White repertoire.');
  await expect(build(page).locator('.bkt')).toHaveText([/1\.e4 c5\s*1 in 3 games/, /1\.e4 e6\s*1 in 10 games/, /1\.e4 e5 2\.Nf3 d6\s*1 in 13 games/, /1\.e4 e5 2\.Nf3 Nf6\s*1 in 43 games/]);

  // go to the most likely one and pick your move there in the book: it drops off the list
  await build(page).locator('button[data-go="0"]').click();
  await expect(page.locator('#mv span.on')).toHaveText('c5');
  await page.locator('#book .bkr', { hasText: 'Nf3' }).click();
  await expect(page.locator('#note')).toContainText('Added 2.Nf3');
  await expect(build(page).locator('.bkt')).toHaveText([/1\.e4 e6/, /2\.Nf3 d6/, /2\.Nf3 Nf6/]);
});

test('a wider threshold covers rarer replies; Undo takes a whole build back', async ({ page, context }) => {
  await fakeExplorer(context);
  await loadSample(page);
  await page.click('#exroot'); await page.click('#tabb');
  const before = await page.locator('#chap option').first().textContent();
  await page.selectOption('#bkcover', '1000');
  await page.click('#bkrun');
  await expect(build(page)).toContainText('Added 6 replies.');                 // now 1...a6 and 2...f6 (1 in 500) too
  await expect(page.locator('#chap option').first()).not.toHaveText(before);
  await page.click('#addundo');
  await expect(page.locator('#chap option').first()).toHaveText(before);
  await page.reload(); await page.click('#tabb');
  await expect(page.locator('#bkcover')).toHaveValue('1000');                 // remembered
  await expect(page.locator('#chap option').first()).toHaveText(before);
});
