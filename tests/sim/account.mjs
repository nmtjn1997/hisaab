// Account sessions against a local server: sign out on all phones.
//   SERVER=http://127.0.0.1:8931 SESSION_SECRET=<the local server's> node tests/sim/account.mjs
import assert from 'node:assert/strict';
import { randomBytes, createHmac } from 'node:crypto';
import { makeSession } from '../../js/auth.js';

const { SERVER, SESSION_SECRET } = process.env;
assert.ok(/^http:\/\/127\.0\.0\.1:/.test(SERVER || ''), 'local servers only');
const u = randomBytes(16).toString('hex'), other = randomBytes(16).toString('hex');
const call = async (s, path, method = 'GET', body) => { const r = await fetch(SERVER + path, { method, headers: { Authorization: 'Bearer ' + s, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return [r.status, await r.json()]; };
const save = (s, rev) => call(s, '/me/backup', 'PUT', { rev, data: { v: 1, mark: rev } });
// A session signed before sessions carried their issue time.
const body = Buffer.from(JSON.stringify({ u, exp: Date.now() + 60 * 864e5 })).toString('base64url');
const old = `${body}.${createHmac('sha256', SESSION_SECRET).update(body).digest('base64url')}`;

const mine = await makeSession(u, SESSION_SECRET), lost = await makeSession(u, SESSION_SECRET), friend = await makeSession(other, SESSION_SECRET);
assert.equal((await save(mine, 0))[0], 200);
assert.equal((await call(lost, '/me/backup'))[0], 200, 'the lost phone could read it');
assert.equal((await call(old, '/me/backup'))[0], 200, 'an older session still works');
assert.equal((await call('x.y', '/me/signout-all', 'POST'))[0], 401);
assert.equal((await call(mine, '/me/signout-all'))[0], 405);
assert.equal((await call(mine, '/me/signout-all', 'POST'))[0], 200);
for (const s of [mine, lost, old]) {
  assert.equal((await call(s, '/me/backup'))[0], 401); assert.equal((await save(s, 1))[0], 401);
  assert.equal((await call(s, '/me/signout-all', 'POST'))[0], 401, 'a dead session cannot sign out the new one');
}
await new Promise((r) => setTimeout(r, 5));
const again = await makeSession(u, SESSION_SECRET);
const [st, b] = await call(again, '/me/backup');
assert.equal(st, 200); assert.equal(b.data.mark, 0, 'the backup itself is untouched');
assert.equal((await call(friend, '/me/backup'))[0], 200, 'other accounts are not affected');
console.log('PASS');
