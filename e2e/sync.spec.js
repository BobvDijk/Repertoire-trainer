// Sync between two "devices" (two browser contexts) against the local Firebase emulators.
// Run with: npm run test:sync   (starts the emulators, then runs this file)
import { test, expect } from './helpers.js';

const URL = '/?emulator';
let emulator = false;
test.beforeAll(async ({ request }) => {
  emulator = await request.get('http://127.0.0.1:9099/').then(r => r.status() < 500, () => false);
});
test.beforeEach(() => test.skip(!emulator, 'Firebase emulators not running (npm run test:sync)'));

async function device(browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(URL);
  return { context, page, errors };
}
const status = page => page.locator('#systat');

test('two devices stay in step', async ({ browser }) => {
  test.setTimeout(90_000);
  const email = 'e2e' + Date.now() + '@example.com';
  const A = await device(browser);
  await expect(A.page.locator('#syform')).toBeVisible();
  await A.page.fill('#syemail', email); await A.page.fill('#sypw', '123'); await A.page.click('#syup');
  await expect(status(A.page)).toHaveText('Choose a password of at least 6 characters.');
  await A.page.fill('#sypw', 'secret123'); await A.page.click('#syup');
  await expect(status(A.page)).toContainText('Synced');
  await A.page.click('#sample');
  await A.page.waitForTimeout(3000); // repertoires upload 2 s after a change

  const B = await device(browser);
  await B.page.fill('#syemail', email); await B.page.fill('#sypw', 'wrong-pass'); await B.page.click('#syin');
  await expect(status(B.page)).toHaveText('Wrong email or password.');
  await B.page.fill('#sypw', 'secret123'); await B.page.press('#sypw', 'Enter');
  await expect(B.page.locator('#player')).toBeVisible({ timeout: 15_000 });
  await expect(B.page.locator('#chap option').first()).toHaveText('All chapters (4 lines)');

  // a setting and a removed move on B show up on A while it's open
  await B.page.selectOption('#mode', 'smart');
  await B.page.click('#tabt'); await B.page.locator('#tree .tm', { hasText: '3…Nf6' }).click(); await B.page.click('#tabm');
  await B.page.click('#rmmv'); await B.page.click('#rmmv');
  await expect(A.page.locator('#chap option').first()).toHaveText('All chapters (3 lines)', { timeout: 15_000 });
  await expect(A.page.locator('#mode')).toHaveValue('smart');

  // progress made on A reaches B
  await A.page.selectOption('#mode', 'full');
  for (let i = 0; i < 12; i++) await A.page.click('#sf');
  await A.page.click('#load2'); await A.page.click('#synow'); await expect(status(A.page)).toContainText(/Synced \d/);
  await B.page.click('#load2'); await B.page.click('#synow'); await expect(status(B.page)).toContainText(/Synced \d/);
  const seen = p => p.evaluate(() => JSON.parse(localStorage.getItem('rp-seen') || '[]').length);
  expect(await seen(B.page)).toBe(await seen(A.page));
  expect(await seen(B.page)).toBeGreaterThan(0);

  // removing a repertoire on B reaches A
  await B.page.selectOption('#side', 'b'); await B.page.click('#repdel'); await B.page.click('#repdel');
  await expect(A.page.locator('#impst')).toContainText('Black: not loaded', { timeout: 15_000 });

  // a move added on A reaches B
  await A.page.click('#back'); await A.page.click('#exroot');
  for (const [f, t] of [['e2', 'e4'], ['e7', 'e5'], ['g1', 'f3'], ['d7', 'd6']]) { await A.page.click(`#board [data-s="${f}"]`); await A.page.click(`#board [data-s="${t}"]`); }
  await A.page.click('#addmv');
  await expect(A.page.locator('#chap option').first()).toHaveText('All chapters (2 lines)');
  await B.page.click('#back');
  await expect(B.page.locator('#chap option').first()).toHaveText('All chapters (2 lines)', { timeout: 15_000 });

  // still signed in after a reload (no sign-in form flash); signing out keeps the data
  await A.page.reload();
  await expect(A.page.locator('#sywho')).toHaveText(email);
  await expect(A.page.locator('#syform')).toBeHidden();
  await B.page.click('#load2');
  await B.page.click('#syoff');
  await expect(status(B.page)).toHaveText('Signed out. This device keeps its data.');
  await expect(B.page.locator('#impst')).toContainText('White: 2 lines');

  expect(A.errors).toEqual([]); expect(B.errors).toEqual([]);
  await A.context.close(); await B.context.close();
});

test('security rules: users only reach their own data', async ({ request }) => {
  const signUp = email => request.post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',
    { data: { email, password: 'secret123', returnSecureToken: true } }).then(r => r.json());
  const one = await signUp('one' + Date.now() + '@example.com'), two = await signUp('two' + Date.now() + '@example.com');
  const doc = k => `http://127.0.0.1:8080/v1/projects/demo-repertoire/databases/(default)/documents/users/${one.localId}/data/${k}`;
  const body = (extra = {}) => ({ fields: { t: { integerValue: '1' }, by: { stringValue: 'x' }, json: { stringValue: '"1. e4 *"' }, ...extra } });
  const as = t => ({ headers: t ? { Authorization: 'Bearer ' + t } : {} });
  expect((await request.patch(doc('pgn-w'), { ...as(one.idToken), data: body() })).status()).toBe(200);
  expect((await request.get(doc('pgn-w'), as(one.idToken))).status()).toBe(200);
  expect((await request.get(doc('pgn-w'), as(two.idToken))).status()).toBe(403);
  expect((await request.patch(doc('pgn-w'), { ...as(two.idToken), data: body() })).status()).toBe(403);
  expect((await request.get(doc('pgn-w'), as(null))).status()).toBe(403);
  expect((await request.patch(doc('other'), { ...as(one.idToken), data: body() })).status()).toBe(403);
  for (const k of ['evals', 'games-2026-12', 'notes']) expect((await request.patch(doc(k), { ...as(one.idToken), data: body() })).status(), k).toBe(200);
  expect((await request.patch(doc('games-' + 'x'.repeat(40)), { ...as(one.idToken), data: body() })).status()).toBe(403);
  expect((await request.patch(doc('state'), { ...as(one.idToken), data: body({ evil: { stringValue: 'x' } }) })).status()).toBe(403);
});

test('another device opens where you left off', async ({ browser }) => {
  test.setTimeout(90_000);
  const email = 'e2eat' + Date.now() + '@example.com';
  const A = await device(browser);
  await A.page.fill('#syemail', email); await A.page.fill('#sypw', 'secret123'); await A.page.click('#syup');
  await expect(status(A.page)).toContainText('Synced');
  await A.page.click('#sample');
  const opt = A.page.locator('#chap option', { hasText: '⚫' }).first(), name = await opt.textContent();
  await A.page.selectOption('#chap', await opt.getAttribute('value'));
  await A.page.click('#mv span[data-i="2"]');
  const line = await A.page.locator('#lname').textContent(), mv = await A.page.locator('#mv span.on').textContent();
  await A.page.waitForTimeout(500);
  await A.page.click('#load2'); await A.page.click('#synow'); await expect(status(A.page)).toContainText(/Synced \d/);

  const B = await device(browser);
  await B.page.fill('#syemail', email); await B.page.fill('#sypw', 'secret123'); await B.page.press('#sypw', 'Enter');
  await expect(B.page.locator('#player')).toBeVisible({ timeout: 15_000 });
  await expect(B.page.locator('#chap option:checked')).toHaveText(name);
  await expect(B.page.locator('#lname')).toHaveText(line);
  await expect(B.page.locator('#mv span.on')).toHaveText(mv);
  expect(A.errors).toEqual([]); expect(B.errors).toEqual([]);
});

test('saved engine evaluations sync in their own document', async ({ browser }) => {
  test.setTimeout(90_000);
  const email = 'e2eev' + Date.now() + '@example.com';
  const A = await device(browser);
  await A.page.fill('#syemail', email); await A.page.fill('#sypw', 'secret123'); await A.page.click('#syup');
  await expect(status(A.page)).toContainText('Synced');
  await A.page.click('#sample');
  await A.page.click('#sf');
  await A.page.click('#evgo');
  await expect(A.page.locator('#evauto')).toBeVisible({ timeout: 30_000 });              // the evaluation is done (and saved)
  await A.page.click('#load2'); await A.page.click('#synow'); await expect(status(A.page)).toContainText(/Synced \d/);
  expect(await A.page.evaluate(() => localStorage.getItem('rp-evals-split'))).toBe('true');
  await expect(status(A.page)).not.toContainText('Firestore rules');

  const B = await device(browser);
  await B.page.fill('#syemail', email); await B.page.fill('#sypw', 'secret123'); await B.page.press('#sypw', 'Enter');
  await expect(B.page.locator('#player')).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => B.page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('rp-evals') || '{}')).length)).toBe(1);
  await B.page.click('#exroot'); await B.page.click('#sf'); await B.page.click('#evgo');      // after 1.e4, as on A
  await expect(B.page.locator('#note')).toContainText('saved');                       // no need to calculate again
  expect(A.errors).toEqual([]); expect(B.errors).toEqual([]);
});

test('notes and plans sync', async ({ browser }) => {
  test.setTimeout(90_000);
  const email = 'e2ent' + Date.now() + '@example.com';
  const A = await device(browser);
  await A.page.fill('#syemail', email); await A.page.fill('#sypw', 'secret123'); await A.page.click('#syup');
  await expect(status(A.page)).toContainText('Synced');
  await A.page.click('#sample');
  await A.page.click('#sf');
  await A.page.click('#tabg');
  await A.page.fill('#ntx', 'Develop fast, castle short.'); await A.page.click('#ntsave');
  await A.page.click('#load2'); await A.page.click('#synow'); await expect(status(A.page)).toContainText(/Synced \d/);

  const B = await device(browser);
  await B.page.fill('#syemail', email); await B.page.fill('#sypw', 'secret123'); await B.page.press('#sypw', 'Enter');
  await expect(B.page.locator('#player')).toBeVisible({ timeout: 15_000 });
  await B.page.click('#exroot'); await B.page.click('#sf');
  await expect(B.page.locator('#cm')).toContainText('📝 Develop fast, castle short.');
  expect(A.errors).toEqual([]); expect(B.errors).toEqual([]);
});

test('progress from before you signed up is kept', async ({ browser }) => {
  const { context, page, errors } = await device(browser);
  await page.click('#sample');
  for (let i = 0; i < 12; i++) await page.click('#sf');
  const count = () => page.evaluate(() => JSON.parse(localStorage.getItem('rp-pos') || '[]').length);
  const before = await count();
  expect(before).toBeGreaterThan(5);
  await page.click('#load2');
  await page.fill('#syemail', 'keep' + Date.now() + '@example.com'); await page.fill('#sypw', 'secret123'); await page.click('#syup');
  await expect(status(page)).toContainText(/Synced \d/);
  expect(await count()).toBeGreaterThanOrEqual(before);
  expect(errors).toEqual([]);
  await context.close();
});
