// "Add to Hisaab" from the Share menu, through the real server code: node tests/sim/inbox.mjs
import assert from 'node:assert/strict'; import { register } from 'node:module';
const fake = 'data:text/javascript,' + encodeURIComponent('export class DurableObject{constructor(c,e){this.ctx=c;this.env=e}}');
register('data:text/javascript,' + encodeURIComponent(`export const resolve = (s, c, next) => (s === 'cloudflare:workers' ? { url: ${JSON.stringify(fake)}, shortCircuit: true } : next(s, c));`));
const W = await import('../../worker/index.js');
const boxes = new Map(), alarms = [], sql = [];
const storage = () => { const m = new Map(); return { m,
  get: async (k) => (Array.isArray(k) ? new Map(k.filter((x) => m.has(x)).map((x) => [x, structuredClone(m.get(x))])) : structuredClone(m.get(k))),
  put: async (k, v) => { for (const [a, b] of typeof k === 'object' ? Object.entries(k) : [[k, v]]) { assert.ok(!(b?.byteLength > 128 * 1024), 'one value stays under the limit'); m.set(a, structuredClone(b)); } },
  delete: async (k) => { for (const x of [].concat(k)) m.delete(x); }, setAlarm: async (t) => alarms.push(t) }; };
const env = { GROUPS: { idFromName: (x) => x, get: (x) => { if (!boxes.has(x)) { const s = storage(); boxes.set(x, Object.assign(new W.GroupDO({ storage: s }, {}), { s })); } return boxes.get(x); } },
  DB: { prepare: (q) => ({ bind: (...a) => ({ q, a, run: async () => sql.push([q, a]), all: async () => ({ results: [] }) }) }), batch: async (l) => sql.push(...l) } };
const late = [], call = (path, method = 'GET', body) => W.default.fetch(new Request('https://x.dev/in/' + path, { method, body }), env, { waitUntil: (p) => late.push(p) });
const code = 'a'.repeat(32), other = 'b'.repeat(32), jpg = (n, fill = 7) => { const b = new Uint8Array(n).fill(fill); b.set([0xff, 0xd8, 0xff]); return b; };
const text = async (r) => [(await r).status, await (await r).text()];
let n = 0; const ok = (name) => { n++; console.log('ok  ', name); };

assert.equal((await call(code, 'POST', jpg(10))).status, 404); assert.match((await text(call(code + '/done', 'POST')))[1], /does not know this code/);
assert.equal((await call('short', 'POST', jpg(10))).status, 404); ok('a code nobody made takes nothing, and the answer says what to do');
await call(code + '/on', 'POST', '{"endpoint":""}');
assert.match((await text(call(code + '/done', 'POST')))[1], /did not arrive/);
assert.equal((await call(code, 'POST', 'hello')).status, 415); assert.equal((await call(code, 'POST', jpg(6_000_001))).status, 413); ok('only pictures and PDFs, up to 6 MB');
const one = jpg(700_001, 3), two = jpg(5, 9); assert.equal((await call(code, 'POST', one)).status, 200); await call(code, 'POST', two);
assert.match((await text(call(code + '/done', 'POST')))[1], /^2 pictures are in Hisaab\. Open Hisaab/);
assert.equal((await call(other)).status, 204);
for (const want of [one, two]) { const r = await call(code), id = r.headers.get('X-File'); assert.equal(r.headers.get('Content-Type'), 'image/jpeg'); assert.deepEqual(new Uint8Array(await r.arrayBuffer()), want); assert.equal((await call(code)).headers.get('X-File'), id, 'stays until the phone has it'); await call(`${code}/${id}`, 'DELETE'); }
assert.equal((await call(code)).status, 204); ok('pictures arrive whole and in order, and are deleted once taken');
const box = [...boxes].find(([k, v]) => v.s.m.has('files'))[1]; assert.ok(![...boxes.keys()].some((k) => k.includes(code)), 'the code itself is not stored');
assert.deepEqual([...box.s.m.keys()].sort(), ['files', 'in']);
for (let i = 0; i < 10; i++) await call(code, 'POST', jpg(200_000)); assert.equal((await call(code, 'POST', jpg(9))).status, 507);
assert.ok(alarms.at(-1) - Date.now() > 86e6); await box.alarm(); assert.deepEqual([...box.s.m.keys()].sort(), ['files', 'in']); ok('ten at most, and what nobody takes is deleted after a day');
await call(code + '/on', 'POST', '{"endpoint":"https://web.push.apple.com/abc"}'); await call(code, 'POST', jpg(9)); sql.length = 0;
assert.match((await text(call(code + '/done', 'POST')))[1], /^The picture is in Hisaab\. Tap the message/); await Promise.all(late); ok('with notifications on, the answer points to the message');
console.log(`${n} passed`);
