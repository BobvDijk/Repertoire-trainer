import { test, expect, loadSample, tapMove, treeGo } from './helpers.js';

const at = page => page.locator('#mv span.on');
const piece = (page, sq) => page.locator(`#board [data-s="${sq}"] use`);

test('tap a piece, then a square, to follow the repertoire', async ({ page }) => {
  await loadSample(page);
  await page.click('#exroot');
  await tapMove(page, 'e2', 'e4');
  await expect(at(page)).toHaveText('e4');
  await tapMove(page, 'b8', 'a6');
  await expect(page.locator('#note')).toContainText('isn’t in your repertoire');
  // tapping the selected piece again deselects it
  await page.click('#board [data-s="f1"]'); await page.click('#board [data-s="f1"]');
  await expect(page.locator('#board .sq.sel')).toHaveCount(0);
});

test.describe('mouse', () => {
  test.use({ viewport: { width: 1200, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

  test('drag a piece', async ({ page }) => {
    await loadSample(page);
    await page.click('#exroot');
    const drag = async (from, to, during) => {
      const a = await page.locator(`#board [data-s="${from}"]`).boundingBox(), b = await page.locator(`#board [data-s="${to}"]`).boundingBox();
      await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
      if (during) await during();
      await page.mouse.up();
    };
    await drag('e2', 'e4', async () => {
      await expect(page.locator('svg.ghost')).toHaveCount(1);
      await expect(page.locator('#board [data-s="e2"].dragging')).toHaveCount(1);
      await expect(page.locator('#board [data-s="e4"].over')).toHaveCount(1);
    });
    await expect(page.locator('svg.ghost')).toHaveCount(0);
    await expect(piece(page, 'e4')).toHaveAttribute('href', '#wP');
    await drag('e7', 'e5'); await expect(at(page)).toHaveText('e5');
    await drag('g1', 'g4'); // illegal: snaps back, stays selected
    await expect(piece(page, 'g1')).toHaveAttribute('href', '#wN');
    await expect(page.locator('#board .sq.sel')).toHaveCount(1);
    await drag('g1', 'f3'); await expect(at(page)).toHaveText('Nf3');
  });
});

test('drag a piece with a finger', async ({ page, context }) => {
  await loadSample(page);
  await page.click('#exroot');
  const cdp = await context.newCDPSession(page);
  const c = async s => { const r = await page.locator(`#board [data-s="${s}"]`).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const [x1, y1] = await c('e2'), [x2, y2] = await c('e4');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x1, y: y1 }] });
  for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x1 + (x2 - x1) * i / 8, y: y1 + (y2 - y1) * i / 8 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(at(page)).toHaveText('e4');
});

test('jumping to a position does not restrict the next lines', async ({ page }) => {
  await loadSample(page);
  await treeGo(page, '4.c3');
  await expect(page.locator('#lsub')).toContainText('from move 4');
  await expect(at(page)).toHaveText('c3');
  await page.click('#nl');
  await expect(page.locator('#lsub')).toContainText('2/4 in queue');
  await expect(page.locator('#lsub')).not.toContainText('from move');
  await expect(page.locator('#exoff')).toBeHidden();
});

test('a board move along the current line stays on that line', async ({ page }) => {
  await loadSample(page);
  const line = (await page.locator('#lsub').textContent()).split(' · ')[0];
  await page.click('#exroot');
  await tapMove(page, 'e2', 'e4');
  await expect(page.locator('#lsub')).toContainText(line);
});

test('⚓ keeps to the lines from a position until ✕ All lines', async ({ page }) => {
  await loadSample(page);
  await page.click('#exroot');
  await tapMove(page, 'e2', 'e4'); await tapMove(page, 'c7', 'c6');
  await page.click('#exgo');
  await expect(page.locator('#expath')).toContainText('Only lines from 1.e4 c6 (2)');
  await expect(page.locator('#lsub')).toContainText('/2 in queue');
  await page.click('#nl');
  await expect(page.locator('#lsub')).toContainText('from move');
  await page.click('#exoff');
  await expect(page.locator('#lsub')).toContainText('/4 in queue');
  await expect(page.locator('#exoff')).toBeHidden();
});

test('↗ Lichess opens the position on the board in the Lichess analysis board', async ({ page }) => {
  await loadSample(page);
  const link = page.locator('#lichess');
  await expect(link).toHaveAttribute('target', '_blank');
  await page.click('#exroot');
  await expect(link).toHaveAttribute('href', 'https://lichess.org/analysis/rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR_w_KQkq_-_0_1?color=white');
  await tapMove(page, 'e2', 'e4');
  await expect(link).toHaveAttribute('href', /^https:\/\/lichess\.org\/analysis\/rnbqkbnr\/pppppppp\/8\/8\/4P3\/8\/PPPP1PPP\/RNBQKBNR_b_KQkq_-_0_1\?color=white$/);
  await page.selectOption('#mode', 'practice');                    // hidden while practising
  await expect(link).toBeHidden();
});
