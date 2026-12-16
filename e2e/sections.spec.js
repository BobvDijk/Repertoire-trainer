import { test, expect, loadSample, fakeLichess, reallyVisible, phone } from './helpers.js';

const on = page => page.locator('#secs button.on');

test('sections: Repertoire, Games, Train and Plan each show their own cards next to the board', async ({ page, context }) => {
  await fakeLichess(context, { Bob: [{ id: 'g1', t: 1000, moves: 'e4 e5 Nf3 Nc6 Bb5 a6' }] });
  await loadSample(page);
  await expect(on(page)).toHaveText('Repertoire');
  for (const s of ['#ex', '#tabs', '#mv', '#set']) await expect(page.locator(s), s).toBeVisible();
  await expect(page.locator('#rv')).toBeHidden();
  await expect(page.locator('#sectn')).toBeEmpty();                         // nothing due yet (all new)

  await page.click('#secg');
  await expect(on(page)).toHaveText(/Games/);
  for (const s of ['#ex', '#tabs', '#mv', '#set']) await expect(page.locator(s), s).toBeHidden();
  await expect(page.locator('#rvu')).toBeVisible();
  await page.fill('#rvu', 'Bob'); await page.click('#rvadd');
  await expect(page.locator('#secgn')).toHaveText('1');

  await page.click('#secp');
  await expect(page.locator('#plan')).toContainText('Today');
  await expect(page.locator('#plan .secr').first()).toContainText(/\d+ moves due/);
  await expect(page.locator('#plan .secr').nth(1)).toContainText('1 to review');
  await expect(page.locator('#board')).toBeVisible();

  await page.locator('#plan button[data-go="train"]').click();               // Practise → Train
  await expect(on(page)).toHaveText(/Train/);
  await expect(page.locator('#mode')).toHaveValue('practice');
  await expect(page.locator('#pr')).toBeVisible();
  await expect(page.locator('#train')).toContainText(/of your moves due/);

  await page.click('#secr');
  await expect(page.locator('#mode')).toHaveValue('full');
  await page.reload();
  await expect(on(page)).toHaveText('Repertoire');
});

test('choosing Practice in the mode menu opens Train; the section is remembered', async ({ page }) => {
  await loadSample(page);
  await page.selectOption('#mode', 'smart');
  await page.selectOption('#mode', 'practice');
  await expect(on(page)).toHaveText(/Train/);
  await page.reload();
  await expect(on(page)).toHaveText(/Train/);
  await page.click('#secp'); await expect(page.locator('#mode')).toHaveValue('smart'); // back to the mode before practice
});

test.describe('small phone', () => {
  test.use(phone('iPhone SE'));
  test('the section bar sits under the panel, with the board on screen', async ({ page }) => {
    await loadSample(page);
    for (const s of ['#secs', '#board', '.ctl']) expect(await reallyVisible(page, s), s).toBe(true);
    const bar = await page.locator('#secs').boundingBox(), vh = page.viewportSize().height;
    expect(bar.y + bar.height).toBeLessThanOrEqual(vh);
    expect(bar.y).toBeGreaterThan(vh / 2);
    await page.click('#secg');
    expect(await reallyVisible(page, '#rvu')).toBe(true);
  });
});
