import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('the offline cache lists every script of the app', () => {
  const sw = fs.readFileSync('sw.js', 'utf8');
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  // sync-firebase.js is only loaded when you sign in (it pulls in Firebase from vendor/)
  const missing = walk('src').filter(f => f.endsWith('.js') && f !== path.join('src', 'sync-firebase.js') && !sw.includes("'" + f + "'"));
  assert.deepEqual(missing, []);
});
