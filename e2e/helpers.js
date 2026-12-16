import { test as base, expect, devices } from '@playwright/test';

// Every test fails if the page throws an uncaught error.
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await use(page);
    expect(errors, 'uncaught errors in the page').toEqual([]);
  },
});
export { expect };

export async function loadSample(page) {
  await page.goto('/');
  await page.click('#sample');
  await expect(page.locator('#player')).toBeVisible();
}

export async function loadPgn(page, pgn, side = 'w') {
  await page.goto('/');
  await page.selectOption('#side', side);
  await page.fill('#paste', pgn);
  await page.click('#go');
  await expect(page.locator('#player')).toBeVisible();
}

/** Tap a piece, then a square. */
export async function tapMove(page, from, to) {
  await page.click(`#board [data-s="${from}"]`);
  await page.click(`#board [data-s="${to}"]`);
}

/** Open a tree entry by its label, e.g. "3…Nf6", then go back to the move list. */
export async function treeGo(page, label) {
  await page.click('#tabt');
  await page.locator('#tree .tm', { hasText: label }).first().click();
  await page.click('#tabm');
}

export const fen = page => page.evaluate(() =>
  [...document.querySelectorAll('#board .sq')].map(s => (s.querySelector('use') || { getAttribute: () => '' }).getAttribute('href') || '.').join(''));

/** Is the element actually drawn on screen (not clipped by a scrolling panel)? */
export const reallyVisible = (page, sel) => page.evaluate(s => {
  const e = document.querySelector(s); if (!e || !e.offsetParent) return false;
  const r = e.getBoundingClientRect(), x = r.left + Math.min(r.width / 2, 20), y = r.top + Math.min(r.height / 2, 10);
  const t = document.elementFromPoint(x, y); return !!t && (e.contains(t) || t.contains(e));
}, sel);

/**
 * A fake Lichess games API for `user`. games: [{id, t, moves, white?: bool, winner?}]. It honours
 * `max` and `since` like the real one. Returns the list of requested URLs (search part only).
 */
export async function fakeLichess(context, players) {
  const calls = [];
  await context.route('https://lichess.org/api/**', route => {
    const u = new URL(route.request().url());
    const user = decodeURIComponent(u.pathname.split('/user/')[1] || '').toLowerCase();
    calls.push(user + ' ' + u.search);
    const p = Object.entries(players).find(([k]) => k.toLowerCase() === user);
    if (!p) return route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '' });
    const [name, games] = p, max = +u.searchParams.get('max') || 1e9, since = +(u.searchParams.get('since') || 0);
    const body = games.filter(g => g.t >= since).sort((a, b) => b.t - a.t).slice(0, max).map(g => JSON.stringify({
      id: g.id, variant: 'standard', moves: g.moves, createdAt: g.t, ...(g.winner ? { winner: g.winner } : {}), ...(g.extra || {}),
      players: g.white === false
        ? { white: { user: { name: 'opponent' } }, black: { user: { name } } }
        : { white: { user: { name } }, black: { user: { name: 'opponent' } } },
    })).join('\n');
    return route.fulfill({ status: 200, contentType: 'application/x-ndjson', headers: { 'access-control-allow-origin': '*' }, body });
  });
  return calls;
}

/** A Playwright device preset for test.use() inside a group (browser stays Chromium, from the config). */
export function phone(name) {
  const { defaultBrowserType, ...d } = devices[name];
  return d;
}
