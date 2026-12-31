// Bill files against the real Worker, run locally:
//   cd worker && wrangler dev --local --port 8791 --var ADMIN_TOKEN:<any>   then   API=http://127.0.0.1:8791 ADMIN=<same> node tests/sim/files.mjs
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
const { API, ADMIN } = process.env;
if (!/^http:\/\/127\.0\.0\.1:/.test(API || '')) throw new Error('only against a local Worker');
const hex = (n) => randomBytes(n).toString('hex'), hash = (g) => createHash('sha256').update('g:' + g).digest('hex').slice(0, 12);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const phone = (gid, key, me) => { const dev = hex(8); return async (data) => { const r = await fetch(`${API}/g/${gid}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Key': key, 'X-Device': dev, 'X-Me': me }, body: JSON.stringify(data ? { data } : {}) }); return r.json(); }; };
const put = (gid, key, rid, size) => fetch(`${API}/g/${gid}/photo/${rid}`, { method: 'PUT', headers: { 'X-Key': key, 'Content-Type': 'image/jpeg' }, body: randomBytes(size) }).then((r) => r.status);
const got = (gid, key, rid) => fetch(`${API}/g/${gid}/photo/${rid}`, { headers: { 'X-Key': key } }).then(async (r) => [r.status, (await r.arrayBuffer()).byteLength]);
const admin = (path, body, token = ADMIN) => fetch(API + path, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + token }, body: body && JSON.stringify(body) });
const listed = async (gid) => { await wait(400); const { files } = await (await admin('/admin/stats')).json(); const f = files.find((x) => x.gid === hash(gid)); return f ? [f.n, f.bytes] : null; };

const make = async (name) => {
  const gid = hex(8), key = hex(12), a = phone(gid, key, 'namit'), b = phone(gid, key, 'deepak');
  const e = (id, o = {}) => ({ id, kind: 'expense', desc: 'Dinner', amount: 9000, date: 1, category: 'food', paid: { namit: 9000 }, owed: { namit: 4500, deepak: 4500 }, by: 'namit', createdAt: 1, updatedAt: 5, ...o });
  const g = (list) => ({ name, nameAt: 1, members: ['namit', 'deepak'], people: { namit: { name: 'Namit' }, deepak: { name: 'Deepak' } }, expenses: Object.fromEntries(list.map((x) => [x.id, x])) });
  await a(g([e('exp1', { receiptId: 'photo1' }), e('exp2', { receiptId: 'photo2' }), e('exp3', { receiptId: 'photo3', by: 'deepak' })])); await b();
  for (const [r, n] of [['photo1', 300000], ['photo2', 1200000], ['photo3', 5000]]) assert.equal(await put(gid, key, r, n), 200);
  return { gid, key, a, b, e, g };
};
const one = await make('Made up one'), two = await make('Made up two');
assert.deepEqual(await listed(one.gid), [3, 1505000]);
assert.deepEqual(await got(one.gid, one.key, 'photo2'), [200, 1200000]);

// Taken off by the one who added it: gone from the server, and an older phone cannot bring it back.
let r = await one.a(one.g([one.e('exp1', { updatedAt: 6, picOff: 'photo1' })]));
assert.equal(r.data.expenses.exp1.receiptId, undefined);
assert.equal((await got(one.gid, one.key, 'photo1'))[0], 404);
assert.deepEqual(await listed(one.gid), [2, 1205000]);
r = await one.a(one.g([one.e('exp1', { updatedAt: 9, amount: 9100, receiptId: 'photo1' })]));
assert.deepEqual([r.data.expenses.exp1.amount, r.data.expenses.exp1.receiptId, r.data.expenses.exp1.picOff], [9100, undefined, 'photo1']);
assert.equal(await put(one.gid, one.key, 'photo1', 1000), 200); assert.equal((await got(one.gid, one.key, 'photo1'))[0], 404); // sent late: not kept
// A member cannot take the file off someone else's expense, nor name it from an expense of their own.
r = await one.b(one.g([one.e('exp2', { updatedAt: 9, picOff: 'photo2' }), one.e('exp4', { by: 'deepak', picOff: 'photo2' })]));
assert.deepEqual(r.denied, ['exp2']); assert.equal((await got(one.gid, one.key, 'photo2'))[0], 200);

// Site admin deletes the files of one group. Its expenses stay, the other group is not touched.
assert.equal((await admin('/admin/files/delete', { gid: hash(one.gid) }, 'wrong')).status, 401);
assert.equal((await admin('/admin/files/delete', { gid: 'nothere' })).status, 404);
assert.deepEqual(await (await admin('/admin/files/delete', { gid: hash(one.gid) })).json(), { n: 0, bytes: 0 });
assert.equal(await listed(one.gid), null); assert.deepEqual(await listed(two.gid), [3, 1505000]);
for (const p of ['photo2', 'photo3']) { assert.equal((await got(one.gid, one.key, p))[0], 404); assert.equal((await got(two.gid, two.key, p))[0], 200); }
r = await one.b(one.g([one.e('exp2', { receiptId: 'photo2' })])); // a phone that still has the old copy
assert.deepEqual(Object.values(r.data.expenses).map((e) => [e.amount, e.receiptId]), [[9100, undefined], [9000, undefined], [9000, undefined], [9000, undefined]]);
// A new file after that is kept again.
await one.a(one.g([one.e('exp2', { updatedAt: 20, receiptId: 'photo9', picOff: 'photo2' })])); assert.equal(await put(one.gid, one.key, 'photo9', 7000), 200);
assert.deepEqual(await listed(one.gid), [1, 7000]);
console.log('files: ok');
