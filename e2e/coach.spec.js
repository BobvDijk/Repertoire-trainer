import { test, expect, loadSample, tapMove } from './helpers.js';

test('Plan: time per weekday, the split (change it, reset it), and today\'s homework', async ({ page }) => {
  await loadSample(page);
  await page.click('#secp');
  const plan = page.locator('#plan');
  await expect(plan).toContainText(/Today · (Mon|Tue|Wed|Thu|Fri|Sat|Sun) · \d+ min/);
  await expect(plan.locator('.hw').first()).toContainText(/Practise \d+ moves/);
  // set today's minutes
  const today = await page.evaluate(() => (new Date().getDay() + 6) % 7);
  await plan.locator('.ttd[data-i="' + today + '"]').fill('60'); await plan.locator('.ttd[data-i="' + today + '"]').dispatchEvent('change');
  await expect(plan.locator('h4').first()).toContainText('· 60 min');
  // the split adds up to 100; change one share and the others adjust
  const pcts = async () => (await plan.locator('.mixp').evaluateAll(xs => xs.map(x => +x.value)));
  expect((await pcts()).reduce((a, b) => a + b, 0)).toBe(100);
  await plan.locator('.mixp[data-id="endgame"]').fill('50'); await plan.locator('.mixp[data-id="endgame"]').dispatchEvent('change');
  await expect(plan.locator('.mixp[data-id="endgame"]')).toHaveValue('50');
  await expect(plan.locator('.mixr', { hasText: 'Endgames' })).toContainText('(yours)');
  expect((await pcts()).reduce((a, b) => a + b, 0)).toBe(100);
  await expect(plan.locator('.hw', { hasText: 'Endgames · 30 min' })).toContainText('Drill 7 endgames');
  await page.click('#mixreset');
  await expect(plan.locator('.mixr', { hasText: '(yours)' })).toHaveCount(0);
  // the settings stay
  await page.reload();
  await page.click('#secp');
  await expect(plan.locator('h4').first()).toContainText('· 60 min');
  // doing homework counts: practise a move
  await plan.locator('.hw', { hasText: 'Repertoire' }).locator('button').click();
  await expect(page.locator('#prm')).toContainText('Your move', { timeout: 10_000 });
  await page.click('#secp');
  await expect(plan.locator('.hw', { hasText: 'Repertoire' })).toContainText(/[1-9]\d*\/\d+/);
});

test('Plan: goals by a date, and the weekly report', async ({ page }) => {
  await loadSample(page);
  await page.click('#secp');
  const plan = page.locator('#plan');
  const goal = plan.locator('.goald').first();
  const by = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 9); return d.toISOString().slice(0, 10); });
  await goal.fill(by); await goal.dispatchEvent('change');
  await expect(plan.locator('.mixr', { hasText: 'repertoire by' }).first()).toContainText(/0 of \d+ moves known · about \d+ a day to get there \((9|10) days left\)/);
  await page.click('#week summary');
  await expect(plan.locator('#week')).toContainText(/You did 0 of \d+ homework items/);
  await expect(plan.locator('#week')).toContainText('Next week: Repertoire');
  await plan.locator('.goalx').first().click();
  await expect(plan.locator('.goalx')).toHaveCount(0);
});
