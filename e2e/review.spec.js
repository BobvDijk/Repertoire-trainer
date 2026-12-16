import { test, expect, loadSample, fakeLichess, tapMove, reallyVisible, phone } from './helpers.js';

// 25 games for "Bob" against the sample repertoire: deviations (3.Bb5 instead of 3.Bc4), the opponent
// leaving early (2...d6), reaching the end of a line (then 7.Re1), and 1.d4 (outside the White repertoire).
const MOVES = ['e4 e5 Nf3 Nc6 Bb5 a6', 'e4 e5 Nf3 d6 d4', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1', 'd4 d5 c4'];
const bobGames = () => Array.from({ length: 25 }, (_, i) => ({ id: 'g' + i, t: 1000 + i, moves: MOVES[i % 4] }));
const heads = page => page.locator('#rvout h4');

async function link(page, user) {
  await page.fill('#rvu', user); await page.click('#rvadd');
}

test('link an account, review, quiz, and only see games still to review', async ({ page, context }) => {
  const games = bobGames(), calls = await fakeLichess(context, { Bob: games });
  await loadSample(page);
  await page.click('#secg');
  await expect(page.locator('#rvu')).toBeVisible();
  await expect(page.locator('#rvfilt')).toBeHidden();
  await link(page, 'Bob');
  await expect(page.locator('#rvst')).toHaveText('Linked Bob · 20 games fetched. 2 moves from your games added to practice.');
  expect(calls[0]).toContain('max=20');
  await expect(page.locator('#rvu')).toBeHidden();                 // the username box is only for linking
  await expect(page.locator('#rvplus')).toBeVisible();
  await expect(heads(page)).toHaveText([/You left your repertoire.*\(10\)/, /Opponent left your line early \(5\)/, /You got to the end of a line \(5\)/]);
  await expect(page.locator('#rvout')).toContainText('They played d6, which your repertoire doesn’t cover');
  await expect(page.locator('#rvout')).toContainText('Line finished, then you played Re1');
  await expect(page.locator('#rvout')).not.toContainText('games checked');

  // the quiz marks its games reviewed
  await page.click('#qzgo');
  await expect(page.locator('#qzm')).toContainText('What does your repertoire play here?');
  await tapMove(page, 'f1', 'b5');
  await expect(page.locator('#qzm')).toContainText('✗ Bb5 isn’t your repertoire move here');
  await tapMove(page, 'f1', 'c4');
  await expect(page.locator('#qzm')).toContainText('✓ Correct (after 1 miss)');
  await page.click('#qznext');
  await page.click('#qzshow');
  await expect(page.locator('#qzm')).toContainText('Answer: e4');
  await page.click('#qznext');
  await expect(page.locator('#qzm')).toHaveText('Quiz finished: 1 of 2 correct.');
  await page.click('#qzexit');
  await expect(heads(page)).toHaveCount(2);
  await expect(page.locator('#rvnew')).toHaveText(' · 10 to review');

  // looking at a row marks it reviewed; Mark all clears the rest
  await page.locator('#rvout .rvr[data-t="opp"]').first().click();
  await page.click('#secr'); await page.click('#secg');
  await expect(heads(page)).toHaveText(['✓ You got to the end of a line (5)']);
  await page.click('#rvmark');
  await expect(page.locator('#rvout')).toContainText('Nothing to review — you’re all caught up.');
  await expect(page.locator('#rvout .rvr')).toHaveCount(0);          // no list of older games
  await expect(page.locator('#rvout button')).toHaveCount(0);       // and no "Show all games"

  // a game played later shows up when the app is opened again (after the 5-minute wait)
  games.push({ id: 'new1', t: 5000, moves: MOVES[0] });
  await page.evaluate(() => { const v = JSON.parse(localStorage.getItem('rp-lichess')); v.checked = 0; localStorage.setItem('rp-lichess', JSON.stringify(v)); });
  calls.length = 0;
  await page.reload();
  await expect(page.locator('#rvnew')).toHaveText(' · 1 to review');
  await expect(page.locator('#secgn')).toHaveText('1');                 // on the Games button too
  expect(calls[0]).toMatch(/max=100&since=1025$/);
});

test('several accounts: unknown and duplicate names, filter, remove', async ({ page, context }) => {
  await fakeLichess(context, { Bob: bobGames().slice(0, 4), BobAlt: [{ id: 'a1', t: 300, moves: 'd4 d5', white: true }] });
  await loadSample(page);
  await page.click('#secg');
  await link(page, 'nosuchuser');
  await expect(page.locator('#rvst')).toHaveText('Lichess has no user called “nosuchuser”.');
  await expect(page.locator('#rvaccs .acc')).toHaveCount(0);
  await link(page, 'Bob');
  await expect(page.locator('#rvst')).toContainText('Linked Bob');
  await page.click('#rvplus');
  await link(page, 'BOB');
  await expect(page.locator('#rvst')).toHaveText('BOB is already linked.');
  await link(page, 'BobAlt');
  await expect(page.locator('#rvst')).toContainText('Linked BobAlt');
  await expect(page.locator('#rvaccs .acc')).toHaveText([/Bob/, /BobAlt/]);
  await expect(page.locator('#rva')).toBeVisible();
  await page.selectOption('#rva', 'bobalt');
  await expect(page.locator('#rvout .rvr .sub')).toHaveText([/· BobAlt ·/]);
  await page.click('#rvaccs button[data-u="BobAlt"]');
  await expect(page.locator('#rvaccs button[data-u="BobAlt"]')).toHaveText('Remove?');
  await page.click('#rvaccs button[data-u="BobAlt"]');
  await expect(page.locator('#rvst')).toHaveText('Removed BobAlt and its games.');
  await expect(page.locator('#rva')).toBeHidden();
});

test('older saved review data still works', async ({ page }) => {
  await loadSample(page);
  await page.evaluate(() => localStorage.setItem('rp-lichess', JSON.stringify({ u: 'Bob', last: 1004, mark: 1002, viewed: true, view: 'new', checked: Date.now(),
    games: [{ id: 'g0', c: 'w', m: 'e4 e5 Nf3 Nc6 Bb5 a6', t: 1000, res: 'd' }, { id: 'g4', c: 'w', m: 'e4 e5 Nf3 Nc6 Bb5 a6', t: 1004, res: 'd' }] })));
  await page.reload();
  await page.click('#secg');
  await expect(page.locator('#rvaccs .acc')).toHaveText([/Bob/]);
  await expect(page.locator('#rvout .sub').first()).toContainText('1 game to review');
});

test.describe('small phone', () => {
  test.use(phone('iPhone SE'));

  test('the quiz is on screen when started from the review list', async ({ page, context }) => {
    await fakeLichess(context, { Bob: bobGames() });
    await loadSample(page);
    await page.click('#secg');
    await link(page, 'Bob');
    await expect(page.locator('#qzgo')).toBeVisible();
    await page.locator('#rvout .rvr').last().scrollIntoViewIfNeeded();
    await page.click('#qzgo');
    for (const s of ['#qzm', '#qzshow', '#board']) expect(await reallyVisible(page, s), s).toBe(true);
    await page.click('#qzshow');
    expect(await reallyVisible(page, '#qznext')).toBe(true);
    await page.click('#qzexit');
    expect(await reallyVisible(page, '#rvout')).toBe(true);
  });
});
