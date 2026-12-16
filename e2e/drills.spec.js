import { test, expect, loadSample, tapMove } from './helpers.js';

const KQK = '8/8/8/4k3/8/8/8/3QK3 w - - 0 1';
const AFTER_QD4 = '8/8/8/4k3/3Q4/8/8/4K3 b - - 1 1';
const AFTER_KE6 = '8/8/4k3/8/3Q4/8/8/4K3 w - - 2 2';
const TB = {
  [KQK]: { category: 'win', moves: [{ uci: 'd1d4', san: 'Qd4+', category: 'loss' }, { uci: 'd1a4', san: 'Qa4', category: 'draw' }] },
  [AFTER_QD4]: { category: 'loss', moves: [{ uci: 'e5e6', san: 'Ke6', category: 'win' }] },
  [AFTER_KE6]: { category: 'win', moves: [{ uci: 'e1e2', san: 'Ke2', category: 'loss' }] },
};

test('Train: endgame drills against the tablebase', async ({ page, context }) => {
  const asked = [];
  await context.route('https://tablebase.lichess.ovh/**', route => {
    const fen = new URL(route.request().url()).searchParams.get('fen'); asked.push(fen);
    route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(TB[fen] || { category: 'draw', moves: [] }) });
  });
  await loadSample(page);
  await page.click('#sect');
  await expect(page.locator('#dr')).toContainText('Endgame drills7 due of 7');
  await page.click('#drgo');
  await expect(page.locator('#dr')).toContainText('Mate with king and queen');
  await expect(page.locator('#drm')).toContainText('You’re White: win this against perfect defence.');
  await tapMove(page, 'd1', 'a4');                                                // throws the win away
  await expect(page.locator('#drm')).toContainText('✗ Qa4 lets the win go (a draw now). Try another move.');
  await expect(page.locator('#board [data-s="d1"] svg')).toHaveCount(1);         // not played
  await tapMove(page, 'd1', 'd4');
  await expect(page.locator('#drm')).toContainText('Your move after Ke6 · win this.');
  await expect(page.locator('#board [data-s="e6"] svg')).toHaveCount(1);
  await page.click('#drhint');
  await expect(page.locator('#drm')).toContainText('Try Ke2.');
  expect(asked).toEqual([KQK, AFTER_QD4, AFTER_KE6]);
  await page.click('#drstop');
  await expect(page.locator('#dr.on')).toHaveCount(0);
  await expect(page.locator('#pr')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (JSON.parse(localStorage.getItem('rp-edges')) || {})['endgame:kqk'])).toEqual([1, expect.any(Number), 1]);
  await expect(page.locator('#dr')).toContainText('6 due of 7');
});
