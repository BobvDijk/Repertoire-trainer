import fs from 'node:fs';
import { test, expect, loadSample, treeGo } from './helpers.js';

const chapters = page => page.locator('#chap option').first();
const remove = async page => { await page.click('#rmmv'); await expect(page.locator('#rmmv')).toContainText('Tap again'); await page.click('#rmmv'); };

test('remove a move, undo, and restore from the Repertoires screen', async ({ page }) => {
  await loadSample(page);
  await expect(page.locator('#rmmv')).toBeDisabled();             // nothing to remove at the start
  await treeGo(page, '3…Nf6');
  await remove(page);
  await expect(chapters(page)).toHaveText('All chapters (3 lines)');
  await expect(page.locator('#expath')).toContainText('Removed 3…Nf6 from your White repertoire');
  await page.click('#rmundo');
  await expect(chapters(page)).toHaveText('All chapters (4 lines)');

  // removing the only move of a line shortens the line instead of deleting it
  await treeGo(page, 'Nd7');
  await remove(page);
  await expect(chapters(page)).toHaveText('All chapters (4 lines)');
  await page.reload();
  await page.click('#tabt');
  await expect(page.locator('#tree')).not.toContainText('Nd7');
  await page.click('#load2');
  await page.selectOption('#side', 'b');
  await expect(page.locator('#rmrestore')).toHaveText('Restore 1 removed move');
  await page.click('#rmrestore');
  await expect(page.locator('#rmrestore')).toBeHidden();
  await page.click('#back'); await page.click('#tabt');
  await expect(page.locator('#tree')).toContainText('Nd7');
});

test('remove a whole repertoire', async ({ page }) => {
  await loadSample(page);
  await page.click('#load2');
  await page.click('#repdel');
  await expect(page.locator('#repdel')).toHaveText('Remove your White repertoire? Tap again');
  await page.selectOption('#side', 'b');                            // switching side cancels
  await expect(page.locator('#repdel')).toHaveText('🗑 Remove repertoire');
  await page.selectOption('#side', 'w');
  await page.click('#repdel'); await page.click('#repdel');
  await expect(page.locator('#impst')).toContainText('White: not loaded · Black: 2 lines');
  await page.reload();
  await expect(chapters(page)).toHaveText('All chapters (2 lines)');
  await page.click('#load2'); await page.selectOption('#side', 'b');
  await page.click('#repdel'); await page.click('#repdel');
  await expect(page.locator('#back')).toBeHidden();
  await page.reload();
  await expect(page.locator('#empty')).toBeVisible();
});

test.describe('export', () => {
  test.use({ viewport: { width: 1100, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });

  test('export the live PGN, copy it, and import it again', async ({ page }) => {
    await loadSample(page);
    await treeGo(page, '3…Nf6');
    await remove(page);
    await page.click('#load2');
    await expect(page.locator('#pgnst')).toContainText('Your White repertoire as it is now (1 line, without removed or skipped moves)');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#pgnexp')]);
    expect(dl.suggestedFilename()).toMatch(/^repertoire-white-\d{4}-\d\d-\d\d\.pgn$/);
    const text = fs.readFileSync(await dl.path(), 'utf8');
    expect(text).toContain('[Event "Italian Game"]');
    expect(text).toContain('[%cal Gc2c3,Gd2d4]');
    expect(text).not.toContain('3... Nf6');                         // the removed move isn't exported
    await page.click('#pgncopy');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text);
    await page.fill('#paste', text); await page.click('#go');
    await page.click('#load2'); await page.click('#rmrestore');  // nothing comes back: the move isn't in the new PGN
    await expect(page.locator('#impst')).toContainText('White: 1 line · Black: 2 lines');
  });
});
