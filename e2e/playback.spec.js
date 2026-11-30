import { test, expect, loadPgn } from './helpers.js';

const PGN = `[Event "Ruy"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 (3... Nf6 4. O-O Nxe4 5. d4 Nd6) 4. Ba4 Nf6 5. O-O Be7 (5... b5 6. Bb3 Bc5) 6. Re1 b5 7. Bb3 d6 *

[Event "QG"]

1. d4 d5 2. c4 e6 (2... c6 3. Nf3 Nf6) 3. Nc3 Nf6 4. cxd5 exd5 *`;

const setSlider = (page, id, v) => page.evaluate(([id, v]) => {
  const s = document.querySelector('#' + id); s.value = v; s.dispatchEvent(new Event('input'));
}, [id, v]);

test('autoplay shows every line up to its last move, which stays up for a full move', async ({ page }) => {
  await loadPgn(page, PGN);
  await setSlider(page, 'spd', 0.1);
  await setSlider(page, 'pau', 0);       // no pause between lines: the hardest case
  // record every change as it happens (not by polling)
  await page.evaluate(() => {
    const L = window.__lines = []; let cur = null;
    const read = () => ({ line: document.querySelector('#lname').textContent + ' ' + document.querySelector('#lsub').textContent.split(' · ')[0],
      n: document.querySelectorAll('#mv span[data-i]').length, on: +(document.querySelector('#mv span.on')?.dataset.i || 0) });
    new MutationObserver(() => {
      const s = read(), now = performance.now();
      if (!cur || cur.line !== s.line) { if (cur) cur.left = now; L.push(cur = { line: s.line, n: s.n, max: 0, lastAt: null, left: null }); }
      if (s.on > cur.max) { cur.max = s.on; if (s.on === cur.n) cur.lastAt = now; }
    }).observe(document.querySelector('#player'), { subtree: true, childList: true, attributes: true, characterData: true });
  });
  await page.click('#pp');
  await page.waitForFunction(() => window.__lines.filter(l => l.left).length >= 6, null, { timeout: 25_000 });
  const done = (await page.evaluate(() => window.__lines)).filter(l => l.left && l.n);
  for (const l of done) {
    expect(l.max, l.line + ' reached its last move').toBe(l.n);
    expect(l.left - l.lastAt, l.line + ': last move shown long enough').toBeGreaterThanOrEqual(80);
  }
});

test('move time goes up to 1 s in steps of 0.05 s; the pause up to 2 s in steps of 0.1 s', async ({ page }) => {
  await loadPgn(page, PGN);
  await expect(page.locator('#spd')).toHaveAttribute('max', '1');
  await expect(page.locator('#spd')).toHaveAttribute('step', '0.05');
  await expect(page.locator('#pau')).toHaveAttribute('max', '2');
  await setSlider(page, 'spd', 0.35); await setSlider(page, 'pau', 0.7);
  await expect(page.locator('#spdv')).toHaveText('0.35s');
  await expect(page.locator('#pauv')).toHaveText('0.7s');
  // older saved settings above the new limits are brought down to them
  await page.evaluate(() => localStorage.setItem('rp-set', JSON.stringify({ spd: 2, pau: 3 })));
  await page.reload();
  await expect(page.locator('#spdv')).toHaveText('1s');
  await expect(page.locator('#pauv')).toHaveText('2s');
});
