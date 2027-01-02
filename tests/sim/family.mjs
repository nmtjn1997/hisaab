// Couples and families on several phones, on this Mac only: the real server code with its storage in memory.
//   node tests/sim/family.mjs            OLD=<folder of the live version> also mixes old and new phones
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { register } from 'node:module';
import assert from 'node:assert/strict';

if (!isMainThread) {
  const mem = new Map(), wait = new Map(); let n = 0;
  globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  globalThis.addEventListener = globalThis.removeEventListener = () => {};
  globalThis.fetch = (url, o) => new Promise((ok) => { wait.set(++n, ok); parentPort.postMessage({ net: n, url: String(url), headers: o.headers, body: o.body }); });
  const S = await import(workerData.js + 'store.js'), Sync = await import(workerData.js + 'sync.js'), M = await import(workerData.js + 'money.js');
  const st = () => S.state; let gid;
  const id = (name) => Object.values(st().people).find((p) => p.name === name)?.id;
  const sync = async (o) => { const r = await Sync.sync(gid, o); assert.ok(r.ok, r.error); return r; };
  const ops = {
    async create({ me, others }) { const i = S.uid(); st().people[i] = { id: i, name: me, createdAt: 1 }; st().me = i; gid = S.addGroup('Beach', others.map((x) => S.addPerson(x))); st().groups[gid].live = { key: Sync.newKey(), map: {} }; await sync(); return { gid, key: st().groups[gid].live.key }; },
    async join({ gid: g, key, me, as, ask }) {
      gid = g; const d = await Sync.peek(g, key), rid = as && Object.values(d.people).find((p) => p.name === as).id, i = S.uid();
      st().people[i] = { id: i, name: me, createdAt: 1 }; st().me = i;
      st().groups[g] = { id: g, name: d.name, nameAt: d.nameAt, members: [i], createdAt: 1, live: { key, map: rid ? { [rid]: i } : {}, ...(ask ? { ask: Object.values(d.people).find((p) => p.name === ask).id } : {}) } };
      Sync.apply(g, d); await sync();
    },
    async families(o) { const g = st().groups[gid]; for (const who of Object.keys(o)) S.addMember(gid, S.addPerson(who)); g.families = Object.fromEntries(Object.entries(o).map(([a, b]) => [id(a), id(b)])); S.settingsChanged(g); await sync(); },
    async answer(who) { const g = st().groups[gid], i = id(who), head = g.live.asks[i]; assert.ok(head, 'asked'); g.families = { ...g.families, [i]: head }; S.settingsChanged(g); g.live.pendingRoles = { asked: [Sync.remoteId(gid, i)] }; await sync({ push: 'force' }); },
    async budget(n) { const g = st().groups[gid]; g.budget = n; S.settingsChanged(g); await sync(); },
    async admin(who) { st().groups[gid].live.pendingRoles = { admins: { [Sync.remoteId(gid, id(who))]: true } }; await sync({ push: 'force' }); },
    async pay({ key, by, amount, over }) { S.upsertExpense({ id: key, gid, kind: 'expense', desc: key, amount, date: 1, category: 'food', paid: { [id(by)]: amount }, owed: M.computeOwed(amount, { mode: 'equal', parts: Object.fromEntries(over.map((x) => [id(x), 1])) }), split: { mode: 'equal', parts: {} } }); await sync(); },
    async rename({ key, desc }) { S.upsertExpense({ id: key, desc }); await sync(); return st().expenses[key].desc; },
    async see() { await sync(); const b = S.groupBalances(gid), g = st().groups[gid]; return { bal: Object.fromEntries(Object.entries(b).map(([k, v]) => [st().people[S.headOf ? S.headOf(gid, k) : k].name, v]).sort()), fam: Object.fromEntries(Object.entries(g.families || {}).map(([a, c]) => [st().people[a].name, st().people[c].name]).sort()), asks: Object.keys(g.live.asks || {}).length, budget: g.budget || 0, joined: Object.keys(g.live.joined || {}).map((i) => st().people[i]?.name).sort() }; },
  };
  parentPort.on('message', async (m) => {
    if (m.net) { const r = wait.get(m.net); wait.delete(m.net); r(new Response(m.body, { status: m.status })); return; }
    try { parentPort.postMessage({ id: m.id, res: await ops[m.op](m.arg) }); } catch (e) { parentPort.postMessage({ id: m.id, err: e.stack }); }
  });
  parentPort.postMessage({ up: 1 });
} else {
  const fake = 'data:text/javascript,' + encodeURIComponent('export class DurableObject{constructor(c,e){this.ctx=c;this.env=e}}');
  register('data:text/javascript,' + encodeURIComponent(`export const resolve = (s, c, next) => (s === 'cloudflare:workers' ? { url: ${JSON.stringify(fake)}, shortCircuit: true } : next(s, c));`));
  const W = await import('../../worker/index.js'), HERE = new URL('../../js/', import.meta.url).href, OLD = process.env.OLD && new URL(`file://${process.env.OLD}/js/`).href;
  const groups = new Map(), rooms = {
    idFromName: (x) => x,
    get: (x) => { if (!groups.has(x)) { const m = new Map(), copy = (v) => (v === undefined ? v : structuredClone(v)); groups.set(x, new W.GroupDO({ storage: { get: async (k) => copy(m.get(k)), put: async (k, v) => void m.set(k, copy(v)), delete: async (k) => m.delete(k), list: async () => new Map(m) } }, {})); } return groups.get(x); },
  };
  const env = { GROUPS: rooms }, later = { waitUntil: (p) => Promise.resolve(p).catch(() => {}) }, open = [];
  const serve = (m) => W.default.fetch(new Request(m.url, { method: 'POST', headers: { ...m.headers, Origin: 'https://gethisaab.pages.dev' }, body: m.body }), env, later);
  const phone = async (js = HERE) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { js } }), wait = new Map(); let n = 0; open.push(w);
    await new Promise((ok) => w.on('message', async (m) => {
      if (m.up) return ok();
      if (m.net) { const r = await serve(m); return w.postMessage({ net: m.net, status: r.status, body: await r.text() }); }
      const f = wait.get(m.id); wait.delete(m.id); m.err ? f.no(new Error(m.err)) : f.ok(m.res);
    }));
    return new Proxy({}, { get: (_, op) => (op === 'then' ? undefined : (arg) => new Promise((ok, no) => { wait.set(++n, { ok, no }); w.postMessage({ id: n, op, arg }); })) });
  };
  const all = async (ps) => { for (const p of ps) await p.see(); return Promise.all(ps.map((p) => p.see())); };
  let done = 0; const ok = (name) => { done++; console.log('ok  ', name); };

  // The same bills, typed on however many phones there are.
  const bills = [['a', 'Namit', 100000], ['b', 'Himi', 80001], ['c', 'Deepak', 33333], ['d', 'Himani', 5000]], FAM = { Himi: 'Namit', Himani: 'Deepak' }; let want;
  for (const count of [2, 3, 4]) {
    const namit = await phone(), at = await namit.create({ me: 'Namit', others: ['Deepak'] }), ps = { Namit: namit };
    await namit.families(FAM);
    for (const who of ['Deepak', 'Himi', 'Himani'].slice(0, count - 1)) await (ps[who] = await phone()).join({ ...at, me: who, as: who });
    for (const [key, by, amount] of bills) { const p = ps[by] || namit; await p.see(); await p.pay({ key, by, amount, over: ['Namit', 'Deepak'] }); }
    const seen = await all(Object.values(ps)); want ||= seen[0].bal;
    for (const s of seen) { assert.deepEqual(s.joined, Object.keys(ps).sort()); assert.deepEqual(s.bal, want); assert.deepEqual(s.fam, { Himani: 'Deepak', Himi: 'Namit' }); assert.equal(Object.values(s.bal).reduce((a, b) => a + b, 0), 0); }
    if (ps.Himi) { assert.equal(await ps.Himi.rename({ key: 'a', desc: 'by family' }), 'by family'); assert.equal(await ps.Himi.rename({ key: 'c', desc: 'not hers' }), 'c'); }
    ok(`two couples on ${count} phones: ${JSON.stringify(want)}`);
  }
  {
    const namit = await phone(), zoya = await phone(), himi = await phone(), at = await namit.create({ me: 'Namit', others: ['Zoya'] });
    await zoya.join({ ...at, me: 'Zoya', as: 'Zoya' }); await himi.join({ ...at, me: 'Himi', ask: 'Namit' });
    await himi.pay({ key: 'a', by: 'Himi', amount: 90000, over: ['Namit', 'Zoya'] });
    for (const s of await all([namit, zoya, himi])) { assert.equal(s.asks, 1); assert.deepEqual(s.bal, { Himi: 90000, Namit: -45000, Zoya: -45000 }); }
    await namit.answer('Himi');
    for (const s of await all([namit, zoya, himi])) { assert.equal(s.asks, 0); assert.deepEqual(s.bal, { Namit: 45000, Zoya: -45000 }); }
    ok('a couple and a friend, the partner came by the plain link and an admin said yes');
  }
  if (OLD) {
    const namit = await phone(), deepak = await phone(OLD), himi = await phone(), at = await namit.create({ me: 'Namit', others: ['Deepak'] });
    await namit.families(FAM); await deepak.join({ ...at, me: 'Deepak', as: 'Deepak' }); await himi.join({ ...at, me: 'Himi', as: 'Himi' });
    await namit.admin('Deepak'); await deepak.see(); await deepak.budget(500000); await deepak.pay({ key: 'o', by: 'Himani', amount: 40001, over: ['Namit', 'Himi', 'Deepak', 'Himani'] });
    await himi.pay({ key: 'p', by: 'Himi', amount: 70000, over: ['Namit', 'Deepak'] });
    const [n, d, h] = await all([namit, deepak, himi]);
    assert.deepEqual(n.fam, { Himani: 'Deepak', Himi: 'Namit' }); assert.equal(n.budget, 500000); assert.equal(h.budget, 500000); assert.deepEqual(n.bal, h.bal);
    assert.equal(Object.values(d.bal).reduce((a, b) => a + b, 0), 0); assert.equal(d.bal.Namit + d.bal.Himi, n.bal.Namit);
    ok('an old phone among new ones: its settings do not wipe the families, its numbers add up');
  }
  console.log(`${done} passed`); for (const w of open) w.terminate(); process.exit(0);
}
