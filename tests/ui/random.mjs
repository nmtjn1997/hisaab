// Random taps and typing through the whole app, to find faults nobody wrote a test for.
//   PLAYWRIGHT_CORE=... node tests/ui/random.mjs [runs] [taps per run] [first seed]
// The same seed gives the same taps. After each tap: no page error, no "NaN" or "undefined" on
// screen, a page that is not empty, and in every expense what was paid and owed adds up.
//   BACK=1: Priya and Deepak start as removed from the group; lists each tap that brought one back.
//   FAM=1: two couples in the group.
//   PHONES=2: two admins tap in one shared group; after the last sync both must hold the same.
//   OLD=<folder of the live version> gives the second phone that version, as in the days after a release.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { mergeGroup, cleanGroup } from '../../js/merge.js';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const ROOT = path.resolve(process.env.ROOT || path.join(import.meta.dirname, '../..')), [runs = 10, taps = 150, first = 1] = process.argv.slice(2).map(Number);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const serve = (ROOT) => http.createServer(async (q, r) => {
  const p = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!p.startsWith(ROOT)) return r.writeHead(403).end();
  try { const b = await readFile(p.endsWith('/') ? p + 'index.html' : p); r.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'text/html' }).end(b); } catch { r.writeHead(404).end(); }
});
const srvs = [ROOT, ...(process.env.OLD ? [path.resolve(process.env.OLD)] : [])].map(serve), bases = [];
for (const s of srvs) { await new Promise((ok) => s.listen(0, '127.0.0.1', ok)); bases.push(`http://127.0.0.1:${s.address().port}/`); }

const T0 = Date.now() - 5 * 864e5, names = { me1: 'Namit', dee1: 'Deepak', pri1: 'Priya', rah1: 'Rahul' };
const exp = (id, desc, amount, by, at) => ({ id, gid: 'g1', kind: 'expense', desc, amount, date: T0 + at * 864e5, category: 'food', paid: { [by]: amount }, owed: { me1: amount / 4, dee1: amount / 4, pri1: amount / 4, rah1: amount / 4 }, split: { mode: 'equal', parts: { me1: 1, dee1: 1, pri1: 1, rah1: 1 } }, by: 'me1', createdAt: T0, updatedAt: T0 });
const state = {
  v: 1, me: 'me1', lastGroup: 'g1', comments: {}, history: {}, settings: { theme: 'dark', cur: '₹', persistAsked: true, flags: { telemetry: false } },
  people: Object.fromEntries(Object.entries(names).map(([id, name]) => [id, { id, name, phone: '', upi: '', createdAt: T0, updatedAt: T0 }])),
  groups: Object.fromEntries([['g1', 'Goa'], ['g2', 'Flat']].map(([id, name]) => [id, { id, name, members: Object.keys(names), createdAt: T0, simplify: true, hue: 20 }])),
  expenses: { e1: exp('e1', 'Hotel', 1200000, 'rah1', 0), e2: exp('e2', 'Dinner', 240000, 'me1', 1), e3: exp('e3', 'Cab', 60000, 'pri1', 2) },
};

const TWO = process.env.PHONES === '2', BACK = !!process.env.BACK;
if (BACK) Object.assign(state.groups.g1, { removed: ['pri1', 'dee1'], metaAt: T0 });
if (process.env.FAM) Object.assign(state.groups.g1, { families: { pri1: 'me1', rah1: 'dee1' }, weights: { me1: 2 }, metaAt: T0, setAt: T0 });
if (TWO) state.groups.g1.live = { key: 'k'.repeat(24), map: {}, admin: true };

/** One step in the page; says what it did. */
const step = ([seed, two]) => {
  let s = seed; const rnd = (n) => { s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909); return ((s ^= s >>> 16) >>> 0) % n; };
  const top = [...document.querySelectorAll('.sheet, dialog[open], .listen')].pop() || document;
  const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.disabled && !e.closest('[inert]') && getComputedStyle(e).visibility !== 'hidden'; };
  const say = (e) => (e.dataset?.act || e.getAttribute('data-x') || e.id || e.name || '') + ' "' + (e.getAttribute('aria-label') || e.innerText || e.placeholder || '').trim().replace(/\s+/g, ' ').slice(0, 30) + '"';
  const all = [...top.querySelectorAll('button, a[href^="#"], input, textarea, select, summary, [role=button]')].filter((e) => seen(e) && e.type !== 'file');
  if (!all.length || rnd(14) === 0) { if (rnd(3) === 0 && history.state !== 'first') { history.back(); return 'back'; } location.hash = ((l) => l[rnd(l.length)])(['#/', '#/groups', '#/add', '#/people', '#/settings', '#/stats', '#/search', '#/p/pri1', '#/e/e2', ...['', '/balances', '/members', '/members', '/insights', '/history', '/report'].flatMap((x) => ['#/g/g1' + x, two ? '#/g/g1/members' : '#/g/g2' + x])]); return 'go ' + location.hash; }
  const e = all[rnd(all.length)];
  if (e.matches('input:not([type=checkbox]):not([type=radio]), textarea')) {
    const words = ['1200', '0', '', '1,250.50', '-5', '99999999999', 'dinner 1200 paid by Rahul', 'cab 300 with Zoya and Priya', 'lunch 500 dinner 900', 'Priya ko hatao', '😀 <b>x</b>', '33.33', 'abc', 'मैगी 120 राहुल ने दी'];
    const v = e.type === 'date' ? ['2026-12-30', '', '1999-01-01'][rnd(3)] : words[rnd(words.length)];
    e.focus(); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true }));
    return `type "${v}" in ${say(e)}`;
  }
  if (e.matches('select')) { e.selectedIndex = rnd(e.options.length); e.dispatchEvent(new Event('change', { bubbles: true })); return 'pick in ' + say(e); }
  e.click(); return 'tap ' + say(e);
};
const check = () => {
  const bad = [], text = document.body.innerText, odd = text.match(/.{0,30}(?:\bNaN\b|\bundefined\b|\[object |\bInfinity\b|\bnull\b).{0,20}/);
  if (odd) bad.push('on screen: ' + odd[0]);
  if (!document.querySelector('#view')?.innerText.trim() && !document.querySelector('#view input, #view svg')) bad.push('empty page');
  const st = JSON.parse(localStorage.getItem('hisaab:v1') || '{}'), sum = (o) => Object.values(o || {}).reduce((a, b) => a + b, 0);
  for (const e of Object.values(st.expenses || {})) {
    if (e.deleted) continue;
    if (!(e.amount > 0) || !Number.isInteger(e.amount)) bad.push(`amount ${e.amount} in ${e.desc}`);
    if (sum(e.paid) !== e.amount) bad.push(`paid ${sum(e.paid)} of ${e.amount} in ${e.desc}`);
    if (sum(e.owed) !== e.amount) bad.push(`owed ${sum(e.owed)} of ${e.amount} in ${e.desc}`);
    for (const id of [...Object.keys(e.paid || {}), ...Object.keys(e.owed || {})]) if (!st.people[id]) bad.push(`nobody has id ${id} in ${e.desc}`);
    if (!st.groups[e.gid]) bad.push(`no group for ${e.desc}`);
  }
  return bad;
};

/** What a phone holds of the shared group, as lines to compare. Not the names of the two owners: a
 * friend's edit never changes the name on your own phone (sync.js), so those may differ. */
const holds = () => {
  const s = JSON.parse(localStorage.getItem('hisaab:v1')), g = s.groups.g1; if (!g || g.deleted || !g.live?.key) return null;
  const o = (x) => Object.entries(x || {}).filter((e) => e[1]).sort().map((e) => e.join('=')).join(','), out = new Set(g.removed || []);
  return ['name ' + g.name, 'cur ' + (g.cur || ''), 'budget ' + (g.budget || 0), ...g.members.filter((m) => !out.has(m)).map((m) => `member ${m} ` + (['me1', 'rah1'].includes(m) ? '' : s.people[m]?.name || '?')),
    ...Object.values(s.expenses).filter((e) => e.gid === 'g1' && !e.deleted).map((e) => `${e.id} ${e.kind} ${e.desc} ${e.amount} ${e.category} ${e.date} paid ${o(e.paid)} owed ${o(e.owed)}`),
    ...Object.values(s.comments || {}).filter((c) => c.gid === 'g1' && !c.deleted).map((c) => `note ${c.id} ${c.text}`)].sort();
};
const sameOnBoth = async (phones) => {
  for (let i = 0; i < 4; i++) for (const p of phones) { await p.page.evaluate(async () => { const S = await import(new URL('js/store.js', location.href.split('#')[0]).href), Y = await import(new URL('js/sync.js', location.href.split('#')[0]).href); await Y.sync('g1'); S.flush(); }).catch(() => {}); await p.page.clock.runFor(1000).catch(() => {}); }
  const [a, b] = await Promise.all(phones.map((p) => p.page.evaluate(holds).catch(() => null)));
  if (!a || !b) return null; // one of them left the group or erased the app
  const only = [...a.filter((x) => !b.includes(x)).map((x) => 'phone 1 only: ' + x), ...b.filter((x) => !a.includes(x)).map((x) => 'phone 2 only: ' + x)];
  return only.length ? ['phones differ\n     ' + only.join('\n     ')] : [];
};

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP *.workers.dev ~NOTFOUND'] }), found = new Map(), pages = new Map(), acts = new Map(); let saved = 0, compared = 0;
for (let run = first; run < first + runs; run++) {
  const server = { data: null }, phones = [];
  for (const me of TWO ? ['me1', 'rah1'] : ['me1']) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', reducedMotion: 'reduce' }), page = await ctx.newPage(), errs = [];
    const base = bases[phones.length] || bases[0];
    await ctx.route((u) => !u.href.startsWith(base), async (r) => {
      if (!TWO || !/\/g\/g1$/.test(new URL(r.request().url()).pathname) || r.request().method() !== 'POST') return r.abort();
      const b = r.request().postDataJSON(); if (b.data) server.data = mergeGroup(server.data, cleanGroup(b.data));
      await r.fulfill({ json: { data: server.data || cleanGroup(null), hist: [], denied: [], roles: { me: { pid: me, admin: true }, admins: ['me1', 'rah1'], pending: [] } }, headers: { 'Access-Control-Allow-Origin': '*' } });
    });
    page.on('pageerror', (e) => errs.push('error: ' + e.message.slice(0, 160) + ' ' + (e.stack?.match(/js\/[\w-]+\.js:\d+/)?.[0] || '')));
    page.on('dialog', (d) => d.dismiss().catch(() => {}));
    await page.clock.install({ time: Date.now() }); await page.clock.pauseAt(Date.now() + 1000);
    await page.addInitScript(() => { // the same "random" ids and no animation, so a seed can be played again
      delete Document.prototype.startViewTransition; let r = 7; Math.random = () => ((r = Math.imul(r, 48271) >>> 0) % 1e6) / 1e6;
      Crypto.prototype.getRandomValues = (a) => { for (let i = 0; i < a.length; i++) a[i] = Math.random() * 256; return a; };
    });
    await page.addInitScript((s) => { window.open = () => null; window.print = () => {}; navigator.share = async () => {}; if (!localStorage.getItem('hisaab:v1')) localStorage.setItem('hisaab:v1', s); }, JSON.stringify({ ...state, me }));
    await page.goto(base); await page.waitForSelector('#nav a');
    await page.evaluate(() => { history.replaceState('first', ''); history.pushState(null, ''); });
    phones.push({ ctx, page, errs, did: [] });
  }
  const note = (bad, { page, did }, i) => { for (const b of bad) { const key = b.split('\n')[0].replace(/\d+/g, '#'); if (!found.has(key) || process.env.ALL) found.set(process.env.ALL ? key + run : key, `${b}\n     seed ${run}, tap ${i + 1}, at ${page.url().split('#')[1]}\n     ${did.slice(-8).join('  >  ')}`); } };
  for (let i = 0; i < taps; i++) {
    const ph = phones[i % phones.length], { page, errs, did } = ph;
    try { did.push(await page.evaluate(step, [run * 100003 + i * 7919, TWO])); await page.clock.runFor(700); } catch (e) { if (!/context was destroyed|navigat/i.test(e.message)) errs.push('stuck: ' + e.message.split('\n')[0]); await page.waitForSelector('#nav', { timeout: 5000 }).catch(() => {}); }
    const at = (page.url().split('#')[1] || '').replace(/\/(?=[\w-]*\d)[\w-]{5,}/g, '/ID').replace(/\?.*/, ''); pages.set(at, (pages.get(at) || 0) + 1);
    const what = did[did.length - 1]?.match(/^tap ([\w-]+) /)?.[1]; if (what) acts.set(what, (acts.get(what) || 0) + 1);
    let seen = await page.evaluate(check).catch(() => []);
    if (seen.includes('empty page')) { await page.waitForTimeout(1500); await page.clock.runFor(700).catch(() => {}); seen = await page.evaluate(check).catch(() => []); } // it may be reloading
    if (BACK) {
      const out = await page.evaluate(() => JSON.parse(localStorage.getItem('hisaab:v1')).groups?.g1?.removed || []).catch(() => ph.out || []);
      for (const id of (ph.out || ['pri1', 'dee1']).filter((x) => !out.includes(x))) seen.push(`${names[id] || id} is back in the group after: ${did[did.length - 1]}`);
      ph.out = out;
    }
    note([...errs.splice(0), ...seen], ph, i);
  }
  if (TWO) { const r = await sameOnBoth(phones); if (r) { compared++; note(r, phones[0], taps - 1); } }
  for (const { ctx, page } of phones) { saved += await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('hisaab:v1')).expenses).length - 3).catch(() => 0); await ctx.close(); }
}
await browser.close(); srvs.forEach((s) => s.close());
for (const f of found.values()) console.log('FAIL ' + f);
if (process.env.WHERE) console.log([...pages].sort((a, b) => b[1] - a[1]).map((x) => x.join(' ')).join(' | ') + '\n' + [...acts].sort((a, b) => b[1] - a[1]).map((x) => x.join(' ')).join(' | '));
console.log(`${runs * taps} taps, ${pages.size} pages, ${acts.size} buttons, ${saved} expenses added, ${TWO ? compared + ' of ' + runs + ' pairs compared, ' : ''}${found.size} kinds of fault`);
process.exit(found.size ? 1 : 0);
