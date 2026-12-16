import { test, expect, loadSample } from './helpers.js';

const chap = page => page.locator('#chap');
const chapName = page => chap(page).locator('option:checked');

test('view mode picks up at the same chapter, line and move after reopening', async ({ page }) => {
  await loadSample(page);
  const opts = await chap(page).locator('option').allTextContents();
  const second = opts.findIndex((t, i) => i > 1);                    // a chapter other than the first
  await chap(page).selectOption({ index: second });
  const name = await chapName(page).textContent();
  await page.click('#mv span[data-i="3"]');
  const line = await page.locator('#lname').textContent(), mv = await page.locator('#mv span.on').textContent();
  await page.waitForTimeout(400);                                    // saved shortly after each step
  await page.reload();
  await expect(chapName(page)).toHaveText(name);
  await expect(page.locator('#lname')).toHaveText(line);
  await expect(page.locator('#mv span.on')).toHaveText(mv);
  await expect(page.locator('#mv span.on')).toHaveAttribute('data-i', '3');
});

test('practice remembers the chapter (Black chapters marked ⚫) and starts at what is due', async ({ page }) => {
  await loadSample(page);
  const black = chap(page).locator('option', { hasText: '⚫' }).first();
  await expect(chap(page).locator('option', { hasText: '⚪' }).first()).toBeAttached();
  const v = await black.getAttribute('value'), name = await black.textContent();
  await chap(page).selectOption(v);
  await page.selectOption('#mode', 'practice');
  await expect(page.locator('#prm')).toContainText('Your move');
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.locator('#mode')).toHaveValue('practice');
  await expect(chapName(page)).toHaveText(name);
  await expect(page.locator('#prm')).toContainText('Your move');
});

test('a fresh import starts at the beginning', async ({ page }) => {
  await loadSample(page);
  await page.click('#mv span[data-i="3"]');
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.locator('#mv span.on')).toHaveAttribute('data-i', '3');
  await page.click('#load2'); await page.fill('#paste', '[Event "N"]\n\n1. d4 d5 2. c4 *'); await page.click('#go');
  await expect(chap(page)).toHaveValue('-1');
  await expect(page.locator('#mv span.on')).toHaveCount(0);           // at the start position
});
