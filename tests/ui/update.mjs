// Updating the installed app, in real Chrome: an update that arrives whole, and one that is cut off.
//   PLAYWRIGHT_CORE=/path/to/playwright-core node tests/ui/update.mjs [folder of the older version]
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const HERE = path.resolve(import.meta.dirname, '../..'), OLD = process.argv[2] && path.resolve(process.argv[2]);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/json' };
// What the site serves right now. `next` is a pretend later release: its app.js needs a file that did not exist before.
const site = { root: HERE, version: 'one', next: false, down: false, broken: null };
const srv = http.createServer(async (q, r) => {
  let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  if (site.down) return q.socket.destroy();
  if (site.broken === p) return r.writeHead(503).end();
  try {
    let b = p === '/js/brand-new.js' && site.next ? 'export const added = 1;' : await readFile(path.join(site.root, p));
    if (p === '/sw.js') b = String(b).replace(/const VERSION = '.*?'/, `const VERSION = '${site.version}'`).replace("'js/app.js'", site.next ? "'js/app.js', 'js/brand-new.js'" : "'js/app.js'");
    if (p === '/js/app.js') b = `${site.next ? "import { added } from './brand-new.js';\n" : ''}window.__build = '${site.version}';\n${b}`;
    r.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'text/html', 'Cache-Control': 'no-cache' }).end(b);
  } catch { r.writeHead(404).end(); }
});
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${srv.address().port}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP *.workers.dev ~NOTFOUND'] });

const T0 = 1700000000000;
const saved = {
  v: 1, me: 'a', lastGroup: 'g', comments: { c1: { id: 'c1', gid: 'g', eid: 'e1', by: 'b', text: 'Paid', createdAt: T0, updatedAt: T0 } }, history: {},
  people: { a: { id: 'a', name: 'Namit', phone: '', upi: 'n@upi', createdAt: T0 }, b: { id: 'b', name: 'Deepak', phone: '', upi: '', createdAt: T0 }, z: { id: 'z', name: 'Gone', deleted: true, createdAt: T0 } },
  groups: { g: { id: 'g', name: 'Goa', members: ['a', 'b'], createdAt: T0, simplify: true, hue: 9, budget: 500000, removed: ['z'], metaAt: T0 } },
  expenses: {
    e1: { id: 'e1', gid: 'g', kind: 'expense', desc: 'Thalassa', amount: 90000, date: T0, category: 'food', paid: { a: 90000 }, owed: { a: 45000, b: 45000 }, split: { mode: 'equal', parts: { a: 1, b: 1 } }, by: 'a', createdAt: T0, updatedAt: T0 },
    e2: { id: 'e2', gid: 'g', kind: 'settle', desc: 'Payment', amount: 10000, date: T0, category: 'settle', paid: { b: 10000 }, owed: { a: 10000 }, split: { mode: 'exact', parts: { a: 10000 } }, by: 'b', createdAt: T0, updatedAt: T0 },
  },
  settings: { theme: 'dark', cur: '₹', persistAsked: true, flags: { telemetry: false } },
};
async function phone() {
  const ctx = await browser.newContext(), page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/^https:/, (r) => r.abort()); // nothing leaves the machine
  await page.addInitScript((s) => { if (location.protocol === 'http:' && !localStorage.getItem('hisaab:v1')) localStorage.setItem('hisaab:v1', JSON.stringify(s)); }, saved);
  await page.goto(base);
  await page.evaluate(async () => { await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; });
  const open = async () => { await page.goto('about:blank'); await page.goto(base + '#/g/g').catch(() => {}); await page.waitForTimeout(900); return { build: await page.evaluate(() => window.__build || null), text: await page.evaluate(() => document.querySelector('#app, main, body')?.innerText || '') }; };
  const update = () => page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update().catch(() => {}); for (let n = 0; n < 200 && (r.installing || r.waiting || r.active?.state !== 'activated'); n++) await new Promise((ok) => setTimeout(ok, 100)); });
  return { page, errors, open, update, data: () => page.evaluate(() => JSON.parse(localStorage.getItem('hisaab:v1'))), end: () => ctx.close() };
}
let failed = 0;
async function t(name, f) {
  Object.assign(site, { root: HERE, version: 'one', next: false, down: false, broken: null });
  let p; try { await f(async () => (p = await phone())); console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '\n      ', String(e.message).split('\n').slice(0, 6).join(' | ')); } finally { await p?.end(); }
}
const shows = (r, build) => { assert.equal(r.build, build); assert.match(r.text, /Thalassa/); };
const kept = async (p) => { const d = await p.data(); for (const k of ['people', 'groups', 'expenses', 'comments']) for (const id in saved[k]) assert.deepEqual(Object.fromEntries(Object.keys(saved[k][id]).map((f) => [f, d[k][id]?.[f]])), saved[k][id], k + ' ' + id); };

if (OLD) await t('from the older version: new build on the next open, nothing lost, works offline', async (phone) => {
  site.root = OLD; const p = await phone(); shows(await p.open(), 'one');
  Object.assign(site, { root: HERE, version: 'two' });
  await p.open(); await p.update(); shows(await p.open(), 'two'); await kept(p);
  site.down = true; shows(await p.open(), 'two'); await kept(p); assert.deepEqual(p.errors, []);
});
await t('a whole update: new build on the next open, then offline', async (phone) => {
  const p = await phone(); shows(await p.open(), 'one');
  Object.assign(site, { version: 'two', next: true });
  await p.open(); await p.update(); shows(await p.open(), 'two');
  site.down = true; shows(await p.open(), 'two'); await kept(p); assert.deepEqual(p.errors, []);
});
await t('an update cut off half way: the old build keeps working offline', async (phone) => {
  const p = await phone(); shows(await p.open(), 'one');
  Object.assign(site, { version: 'two', next: true, broken: '/js/icons.js' });
  await p.open(); await p.update(); site.down = true;
  shows(await p.open(), 'one'); await kept(p); assert.deepEqual(p.errors, []);
  Object.assign(site, { down: false, broken: null }); await p.update(); shows(await p.open(), 'two');
});
await browser.close(); srv.close();
console.log(`\n${failed} failed`); process.exit(failed ? 1 : 0);
