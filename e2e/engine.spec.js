import { test, expect, loadPgn } from './helpers.js';

// After 3...Nf6?? White mates with Qxf7#.
const MATE_IN_1 = '[Event "Scholar"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 *';
const note = page => page.locator('#note');
const toEnd = async page => { await page.click('#mv span:last-child'); };

test('Stockfish evaluates the end of a line, from your side', async ({ page }) => {
  test.setTimeout(60_000);
  await loadPgn(page, MATE_IN_1);
  await page.check('#eng');
  await toEnd(page);
  await expect(note(page)).toContainText('Stockfish: #1 for you · 4.Qxf7#', { timeout: 30_000 });
  await expect(note(page)).toContainText('depth');
});

test('the same position from Black: you get mated', async ({ page }) => {
  test.setTimeout(60_000);
  await loadPgn(page, MATE_IN_1, 'b');
  await page.check('#eng');
  await toEnd(page);
  await expect(note(page)).toContainText('Stockfish: #-1 for you · 4.Qxf7#', { timeout: 30_000 });
});

test('Evaluate any position; checkmate needs no engine; nothing while practising', async ({ page }) => {
  test.setTimeout(60_000);
  await loadPgn(page, '[Event "S"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# *');
  await page.click('#mv span[data-i="2"]');                         // after 1...e5, setting off
  await expect(note(page)).toBeHidden();
  await page.click('#evgo');
  await expect(note(page)).toContainText(/Stockfish: [+−]?\d+\.\d for you · 2\./, { timeout: 30_000 });
  // with the setting off, the result offers to evaluate line ends automatically
  await expect(page.locator('#evauto')).toHaveText('Evaluate line ends automatically', { timeout: 30_000 });
  await page.click('#evauto');
  await expect(page.locator('#eng')).toBeChecked();
  await expect(page.locator('#evauto')).toHaveCount(0);
  await page.uncheck('#eng');
  await page.click('#mv span:last-child');                          // the mate itself
  await page.click('#evgo');
  await expect(note(page)).toHaveText('Checkmate');
  await page.check('#eng');
  await page.selectOption('#mode', 'practice');
  await expect(page.locator('#prm')).toHaveText('Your move.');
  await expect(note(page)).toBeHidden();
});

test('an evaluation is saved: shown at once next time, after a reload, and by Evaluate; Recalculate calculates again', async ({ page }) => {
  test.setTimeout(60_000);
  await loadPgn(page, MATE_IN_1);
  await page.check('#eng');
  await toEnd(page);
  await expect(note(page)).toContainText(/Stockfish: #1 for you .*\(depth \d+\)$/, { timeout: 30_000 });
  await expect(note(page)).not.toContainText('saved');
  await page.click('#mv span[data-i="1"]');
  await toEnd(page);
  await expect(note(page)).toContainText(/Stockfish: #1 for you .*\(depth \d+, saved\) ↻ Recalculate$/, { timeout: 1000 });
  await page.reload();
  await toEnd(page);
  await expect(note(page)).toContainText('saved', { timeout: 1000 });
  await page.click('#evgo');                                        // Evaluate shows the saved one…
  await expect(note(page)).toContainText('saved', { timeout: 1000 });
  await page.click('#evre');                                        // …and ↻ Recalculate takes a fresh look
  await expect(note(page)).toContainText(/\(depth \d+\)$/, { timeout: 30_000 });
});

test('autoplay only waits for the engine when it has to calculate', async ({ page }) => {
  test.setTimeout(60_000);
  await loadPgn(page, MATE_IN_1);
  await page.check('#eng');
  await toEnd(page);
  await expect(note(page)).toContainText(/\(depth \d+\)$/, { timeout: 30_000 });     // now saved
  await page.evaluate(() => { for (const [id, v] of [['spd', 0.1], ['pau', 0]]) { const s = document.querySelector('#' + id); s.value = v; s.dispatchEvent(new Event('input')); } });
  await page.click('#mv span[data-i="5"]');
  const t0 = Date.now();
  await page.click('#pp');
  // last move after 0.1 s, then on to the next line (back to the start: no move highlighted)
  await page.waitForFunction(() => !document.querySelector('#mv span.on'), null, { timeout: 10_000 });
  expect(Date.now() - t0, 'no 2 s wait for a saved evaluation').toBeLessThan(1500);
});
