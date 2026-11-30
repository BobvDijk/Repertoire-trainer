import { test, expect, loadSample } from './helpers.js';

test('works offline after the first visit', async ({ page, context }) => {
  await loadSample(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#lname')).toHaveText('♔ Italian Game');
  await expect(page.locator('#board .sq')).toHaveCount(64);
});

test('the installable app manifest and icons are served', async ({ request }) => {
  const m = await (await request.get('/manifest.webmanifest')).json();
  expect(m.display).toBe('standalone');
  for (const i of m.icons) expect((await request.get('/' + i.src)).ok(), i.src).toBe(true);
});

test('the Repertoires screen shows which app version is running', async ({ page }) => {
  await loadSample(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.click('#load2');
  await expect(page.locator('#appver')).toHaveText(/^App version v\d+/);
});
