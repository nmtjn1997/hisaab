// Finger gestures at phone size: swiping rows, holding the plus button, menus.
//   PLAYWRIGHT_CORE=... node tests/ui/touch.mjs [chromium|webkit]
// Chromium gets real touch input, so scrolling and swiping compete as on a phone. WebKit's driver
// can only tap, so there the finger's moves are pointer events; tests marked `real` are skipped.
import http from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const engine = process.argv[2] || 'chromium', real = engine === 'chromium', SHOT = process.env.SHOT;
const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const ROOT = path.resolve(import.meta.dirname, '../..'), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const srv = http.createServer(async (q, r) => { const p = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!p.startsWith(ROOT)) return r.writeHead(403).end(); try { const b = await readFile(p.endsWith('/') ? p + 'index.html' : p); r.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'text/html' }).end(b); } catch { r.writeHead(404).end(); } });
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${srv.address().port}/`;
const browser = await pw[engine].launch(real ? { channel: 'chrome', args: ['--host-resolver-rules=MAP *.workers.dev ~NOTFOUND'] } : {});
const T = Date.now() - 864e5;
const exp = (id, o = {}) => ({ id, gid: 'g1', kind: 'expense', desc: 'Lunch ' + id, amount: 40000, date: T, category: 'food', paid: { me1: 40000 }, owed: { me1: 10000, dee1: 10000, pri1: 10000, rah1: 10000 }, split: { mode: 'exact', parts: {} }, by: 'me1', createdAt: T, updatedAt: T, ...o });
const pay = exp('p1', { kind: 'settle', desc: 'Settlement', amount: 2000, category: 'settle', paid: { dee1: 2000 }, owed: { me1: 2000 } });
const seed = (list, group = {}, flags = {}) => ({ v: 1, me: 'me1', lastGroup: 'g1', comments: {}, history: {}, people: Object.fromEntries([['me1', 'Namit'], ['dee1', 'Deepak'], ['pri1', 'Priya'], ['rah1', 'Rahul']].map(([id, name]) => [id, { id, name, phone: '', upi: '', createdAt: T, updatedAt: T }])), groups: { g1: { id: 'g1', name: 'Goa', members: ['me1', 'dee1', 'pri1', 'rah1'], createdAt: T, simplify: true, hue: 20, ...group } }, expenses: Object.fromEntries(list.map((e) => [e.id, e])), settings: { theme: 'dark', cur: '₹', persistAsked: true, flags: { telemetry: false, ...flags } } });
const jobs = [];
const ONLY = process.argv[3] || '';
const t = (name, at, state, fn, only = '') => { if (name.includes(ONLY) && (only !== 'real' || real)) jobs.push([name, at, state, fn]); };
let pass = 0, fail = 0;
async function run([name, at, state, fn]) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  await ctx.route((u) => !u.href.startsWith(base), (r) => r.abort());
  const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.setDefaultTimeout(8000);
  await page.addInitScript((s) => { if (!localStorage.getItem('hisaab:v1')) localStorage.setItem('hisaab:v1', s); }, JSON.stringify(state));
  const cdp = real ? await ctx.newCDPSession(page) : null;
  const send = (type, x, y) => (real ? cdp.send('Input.dispatchTouchEvent', { type: { down: 'touchStart', move: 'touchMove', up: 'touchEnd' }[type], touchPoints: type === 'up' ? [] : [{ x, y }] })
    : page.evaluate(([k, x, y]) => { if (k === 'down') window.__on = document.elementFromPoint(x, y); window.__on.dispatchEvent(new PointerEvent('pointer' + k, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y })); }, [type, x, y]));
  const h = {
    page,
    row: (sel) => page.locator(sel).first(),
    finger: async (loc, dx, dy = 0, { from, hold = 0, keep } = {}) => {
      await loc.scrollIntoViewIfNeeded(); await page.waitForTimeout(250); const b = await loc.boundingBox(), x = from ?? b.x + b.width / 2 - dx / 3, y = b.y + b.height / 2;
      await send('down', x, y); if (hold) await page.waitForTimeout(hold);
      for (let i = 1; i <= 8 && (dx || dy); i++) { await send('move', x + (dx * i) / 8, y + (dy * i) / 8); await page.waitForTimeout(16); }
      if (!keep) { await send('up', x + dx, y + dy); await page.waitForTimeout(350); }
      return () => send('up', x + dx, y + dy);
    },
    state: async () => { await page.waitForTimeout(250); return page.evaluate(() => JSON.parse(localStorage.getItem('hisaab:v1'))); },
    hash: () => page.evaluate(() => location.hash),
    shot: (n) => SHOT && page.screenshot({ path: `${SHOT}/${engine}-${n}.png` }),
  };
  try { await page.goto(base + at); await page.waitForSelector(state.me ? '#top h1' : '.welcome'); await page.waitForTimeout(500); await fn(h); assert.deepEqual(errs, []); pass++; console.log('ok   ' + name); }
  catch (e) { fail++; console.log('FAIL ' + name + '\n       ' + String(e.message).split('\n').slice(0, 8).join(' | ').slice(0, 400)); await h.shot('FAIL-' + name.replace(/\W+/g, '-'))?.catch(() => {}); }
  await ctx.close();
}
const G = '#/g/g1', B = '#/g/g1/balances', M = '#/g/g1/members', three = seed([exp('a1'), exp('a2'), exp('a3')]), E = (id) => `[data-swipe="exp ${id}"]`;
const at0 = async (h, sel) => (await h.page.locator(sel).evaluate((e) => getComputedStyle(e).transform)) === 'none';

t('a short swipe left shows Delete, tapping it deletes, Undo brings it back', G, three, async (h) => {
  await h.finger(h.row(E('a2')), -110); const del = h.page.locator('.sw-panel .left'); assert.equal(await del.isVisible(), true); assert.equal(await h.hash(), G); await h.shot('swipe-left');
  assert.equal((await h.state()).expenses.a2.deleted, undefined); await del.tap({ position: { x: (await del.boundingBox()).width - 40, y: 20 } }); await h.page.waitForTimeout(400);
  assert.equal((await h.state()).expenses.a2.deleted, true); assert.equal(await h.page.locator(E('a2')).count(), 0); assert.equal(await h.page.locator('.sw-panel').count(), 0);
  await h.page.getByRole('button', { name: 'Undo' }).tap(); assert.equal((await h.state()).expenses.a2.deleted, false); assert.equal(await h.page.locator(E('a2')).count(), 1);
});
t('a long swipe left deletes at once, with Undo', G, three, async (h) => { await h.finger(h.row(E('a1')), -300); await h.page.waitForTimeout(300); assert.equal((await h.state()).expenses.a1.deleted, true); assert.equal(await h.page.getByRole('button', { name: 'Undo' }).count(), 1); });
t('a long swipe right opens Edit, a short one shows the button', G, three, async (h) => {
  await h.finger(h.row(E('a1')), 110); const ed = h.page.locator('.sw-panel .right'); assert.equal(await ed.isVisible(), true); await h.shot('swipe-right');
  await h.finger(h.row(E('a3')), 300); assert.equal(await h.hash(), '#/e/a3/edit'); assert.ok((await h.page.locator('#save').innerText()).includes('Save'));
});
t('a small slip does nothing, a tap still opens the expense', G, three, async (h) => {
  await h.finger(h.row(E('a1')), -30); await h.page.waitForTimeout(250); assert.equal(await h.hash(), G); assert.ok(await at0(h, E('a1'))); assert.equal(await h.page.locator('.sw-panel').count(), 0);
  await h.page.waitForTimeout(450); await h.page.locator(E('a1')).tap(); await h.page.waitForTimeout(300); assert.equal(await h.hash(), '#/e/a1');
});
t('an open row closes on a tap on it, or elsewhere, and only one is open', G, three, async (h) => {
  await h.finger(h.row(E('a1')), -110); await h.finger(h.row(E('a2')), -110); await h.page.waitForTimeout(300); assert.equal(await h.page.locator('.sw-panel').count(), 1); assert.ok(await at0(h, E('a1')));
  await h.page.waitForTimeout(400); await h.page.locator(E('a2')).tap({ position: { x: 200, y: 20 } }); await h.page.waitForTimeout(400); assert.equal(await h.hash(), G); assert.equal(await h.page.locator('.sw-panel').count(), 0);
  assert.deepEqual(Object.values((await h.state()).expenses).map((e) => !!e.deleted), [false, false, false]);
});
t('a swipe from either screen edge belongs to the browser', G, three, async (h) => { for (const [dx, from] of [[200, 8], [-200, 382]]) { await h.finger(h.row(E('a1')), dx, 0, { from }); assert.equal(await h.page.locator('.sw-panel').count(), 0); } assert.equal((await h.state()).expenses.a1.deleted, undefined); });
const long = seed(Array.from({ length: 40 }, (_, i) => exp('x' + i)));
t('moving up scrolls the page and never swipes, also when a little slanted', G, long, async (h) => {
  for (const dx of [0, 60, -60]) { await h.row(E('x20')).scrollIntoViewIfNeeded(); await h.page.waitForTimeout(400); const y0 = await h.page.evaluate(() => scrollY); await h.finger(h.row(E('x20')), dx, -260); const y1 = await h.page.evaluate(() => scrollY); assert.ok(y1 - y0 > 100, `scrolled ${y1 - y0} with dx ${dx}`); assert.equal(await h.page.locator('.sw-panel').count(), 0); }
  assert.ok(Object.values((await h.state()).expenses).every((e) => !e.deleted));
}, 'real');
t('a sideways swipe does not scroll the page', G, long, async (h) => { const row = h.row(E('x20')); await row.scrollIntoViewIfNeeded(); await h.page.waitForTimeout(300); const y0 = await h.page.evaluate(() => scrollY); await h.finger(row, -120, 25); assert.equal(await h.page.evaluate(() => scrollY), y0); assert.equal(await h.page.locator('.sw-panel').count(), 1); }, 'real');
t('payments swipe too: delete raises the debt again', B, seed([exp('a1'), pay]), async (h) => {
  assert.match(await h.page.locator('#view').innerText(), /₹80/); await h.finger(h.row(E('p1')), -300); await h.page.waitForTimeout(300);
  assert.equal((await h.state()).expenses.p1.deleted, true); assert.doesNotMatch(await h.page.locator('#view').innerText(), /₹80\b/);
});
t('a person: swipe right records a payment, left asks before removing', M, seed([exp('a1')]), async (h) => {
  await h.finger(h.row('[data-swipe^="person dee1"]'), 280); await h.page.waitForSelector('#sa'); assert.deepEqual([await h.page.locator('#pf').inputValue(), await h.page.locator('#pt').inputValue()], ['dee1', 'me1']);
  await h.page.keyboard.press('Escape'); await h.page.waitForTimeout(500);
  await h.finger(h.row('[data-swipe^="person pri1"]'), -280); await h.page.waitForSelector('.sheet [data-ok]'); assert.equal((await h.state()).groups.g1.removed, undefined); assert.match(await h.page.locator('.sheet').innerText(), /Remove Priya/);
  await h.page.locator('.sheet [data-ok]').tap(); assert.deepEqual((await h.state()).groups.g1.removed, ['pri1']);
});
t('three dots on a person: record a part payment', B, seed([exp('a1')]), async (h) => {
  await h.page.getByLabel('Options for Rahul').tap(); await h.page.waitForSelector('[data-x=pay]'); await h.page.waitForTimeout(200); await h.shot('person-menu'); await h.page.locator('[data-x=pay]').tap(); await h.page.waitForSelector('#sa');
  assert.equal(await h.page.locator('#sa').inputValue(), ''); assert.equal(await h.page.locator('#ok').innerText(), 'Record payment'); assert.equal(await h.page.locator('#ok').isDisabled(), true);
  await h.page.locator('#sa').fill('40'); await h.page.waitForTimeout(350); await h.shot('pay-sheet'); assert.match(await h.page.locator('#ok').innerText(), /Record ₹40/); assert.match(await h.page.locator('#left').innerText(), /₹60 left/);
  await h.page.locator('#pa').tap(); assert.match(await h.page.locator('#left').innerText(), /in full/); await h.page.locator('#sa').fill('40'); await h.page.locator('#ok').tap();
  assert.deepEqual(Object.values((await h.state()).expenses).filter((e) => e.kind === 'settle').map((e) => [e.amount, e.paid]), [[4000, { rah1: 4000 }]]);
});
t('three dots on the People page work without a group', '#/people', seed([exp('a1')]), async (h) => { await h.page.getByLabel('Options for Deepak').tap(); await h.page.locator('[data-x=pay]').tap(); await h.page.waitForSelector('#sa'); assert.equal(await h.page.locator('#pf').inputValue(), 'dee1'); });
t('no button says Mark paid', B, seed([exp('a1')]), async (h) => { const s = await h.page.locator('#view').innerText(); assert.doesNotMatch(s, /mark(ed)? (as )?paid/i); assert.match(s, /Record payment/); await h.shot('balances'); });
const plus = '#nav a[aria-label="Add expense"]';
t('holding plus offers a payment, a tap still adds an expense', G, seed([exp('a1')]), async (h) => {
  const up = await h.finger(h.row(plus), 0, 0, { hold: 600, keep: true }); await up(); await h.page.waitForTimeout(400); assert.equal(await h.hash(), G); await h.page.waitForSelector('.sheet [data-x=pay]'); await h.shot('plus-menu');
  await h.page.locator('.sheet [data-x=pay]').tap(); await h.page.waitForSelector('#sa'); await h.page.keyboard.press('Escape'); await h.page.waitForTimeout(800);
  await h.page.locator(plus).tap(); await h.page.waitForSelector('#save'); assert.match(await h.hash(), /^#\/add/);
});
t('a member cannot swipe what someone else added', G, seed([exp('a1', { by: 'dee1' }), exp('a2')], { live: { key: 'k'.repeat(24), map: {}, admin: false, admins: ['dee1'] } }), async (h) => { assert.equal(await h.page.locator(E('a1')).count(), 0); assert.equal(await h.page.locator(E('a2')).count(), 1); });
t('with Swipe rows off nothing moves', G, seed([exp('a1')], {}, { swipe: false }), async (h) => { assert.equal(await h.page.locator('[data-swipe]').count(), 0); assert.equal(await h.page.locator('#swhint').count(), 0); });
t('the hint goes after the first swipe and stays away', G, three, async (h) => { assert.equal(await h.page.locator('#swhint').count(), 1); await h.finger(h.row(E('a1')), -110); assert.equal(await h.page.locator('#swhint').count(), 0); assert.equal((await h.state()).settings.swiped, 1); });
t('a pasted link on a new phone: join by a new name, with a family', '#/welcome', { v: 1, me: null, people: {}, groups: {}, expenses: {}, comments: {}, history: {}, settings: { theme: 'dark', cur: '₹', persistAsked: true, flags: { telemetry: false } } }, async (h) => {
  let asked; const data = { name: 'Diu', nameAt: 1, members: ['r0', 'r1'], people: { r0: { id: 'r0', name: 'Namit', updatedAt: 1 }, r1: { id: 'r1', name: 'Deepak', updatedAt: 1 } }, expenses: {}, comments: {}, meta: null };
  await h.page.route(/workers\.dev\/g\/gx$/, (r) => { if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' } }); asked = JSON.parse(r.request().postData() || '{}').ask || asked; return r.fulfill({ json: { data, hist: [], denied: [], roles: { me: { pid: 'x', admin: false }, admins: ['r0'], pending: [] } }, headers: { 'Access-Control-Allow-Origin': '*' } }); });
  await h.page.getByText('Open a group link').click(); await h.page.locator('#lk').fill(`Join "Diu" on Hisaab:\nhttps://gethisaab.pages.dev/#/join/gx~${'k'.repeat(24)}`); await h.page.locator('#lko').click(); await h.page.waitForSelector('#join');
  await h.page.locator('#myname').fill('Himi'); await h.page.locator('#with [data-w=r0]').click(); await h.shot('join'); await h.page.locator('#join').click(); await h.page.waitForSelector('#nav a');
  assert.match(await h.hash(), /^#\/g\/gx/); assert.equal(asked, 'r0'); assert.match(await h.page.locator('#view').innerText(), /You said you are with Namit/);
});
const shared1 = () => { const s = seed([exp('a1')]); s.groups.g1.live = { key: 'k'.repeat(24), map: {}, admin: true, syncedAt: T }; return s; };
t('pulling down from the top reloads, a short pull does not', G, shared1(), async (h) => {
  let asked = 0; await h.page.route(/workers\.dev\/g\/g1$/, (r) => { asked++; return r.fulfill({ json: { data: { name: 'Goa', members: ['me1', 'dee1'], people: {}, expenses: {} }, hist: [], denied: [], roles: { me: { pid: 'me1', admin: true }, admins: ['me1'], pending: [] } }, headers: { 'Access-Control-Allow-Origin': '*' } }); });
  const top = h.page.locator('.hero'); await h.finger(top, 0, 50); assert.equal(await h.page.getByText('Up to date').count(), 0);
  await h.finger(top, 0, 260); await h.page.getByText('Up to date').waitFor(); assert.ok(asked > 0); assert.match(await h.page.locator('#fresh').innerText(), /Updated \d+ s ago/); assert.equal(await h.page.locator('.pull').count(), 0); await h.shot('reload');
}, 'real');
const answers = async (h, state = {}) => { await h.page.route(/workers\.dev\/g\/g1$/, (r) => { state.asked = (state.asked || 0) + 1; return r.fulfill({ json: { data: { name: 'Goa', members: ['me1', 'dee1'], people: {}, expenses: {} }, hist: [], denied: [], roles: { me: { pid: 'me1', admin: true }, admins: ['me1'], pending: [] } }, headers: { 'Access-Control-Allow-Origin': '*' } }); }); return state; };
for (const at of ['#/', '#/groups', '#/people', '#/p/dee1', '#/stats', '#/search?q=lunch', '#/settings', '#/e/a1', '#/g/g1/balances', '#/g/g1/members', '#/g/g1/report', '#/add?g=g1', '#/e/a1/edit']) t(`pulling down reloads on ${at}`, at, shared1(), async (h) => {
  await answers(h); await h.page.waitForTimeout(300); const before = await h.page.evaluate(() => JSON.parse(localStorage.getItem('hisaab:v1')).groups.g1.live.syncedAt);
  const typed = /add|edit/.test(at); if (typed) { await h.page.locator('#smart').fill('Dinner 777'); await h.page.evaluate(() => { document.activeElement.blur(); scrollTo(0, 0); }); }
  await h.finger(h.page.locator('#top h1'), 0, 300); await h.page.getByText('Up to date').waitFor();
  assert.ok((await h.state()).groups.g1.live.syncedAt > before); assert.equal(await h.hash(), at); assert.equal(await h.page.locator('.pull').count(), 0);
  if (typed) assert.equal(await h.page.locator('#smart').inputValue(), 'Dinner 777');
}, 'real');
t('the Reload button is in the head of pages without the "Updated" tag', '#/groups', shared1(), async (h) => {
  for (const [p, n] of [['#/groups', 1], ['#/people', 1], ['#/p/dee1', 1], ['#/stats', 1], ['#/search', 1], ['#/settings', 1], ['#/e/a1', 1], ['#/g/g1/report', 1], ['#/', 0], ['#/g/g1', 0], ['#/add', 0]]) {
    await h.page.evaluate((x) => { location.hash = x; }, p); await h.page.waitForTimeout(500); assert.equal(await h.page.locator('#reloadtop').count(), n, p);
    assert.ok(await h.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), p + ' fits');
  }
  await answers(h); await h.page.evaluate(() => { location.hash = '#/people'; }); await h.page.waitForTimeout(500); await h.shot('reload-top'); await h.page.locator('#reloadtop').tap(); await h.page.getByText('Up to date').waitFor();
});
// Taps that come fast, and pages that wait for a slow network.
const spot = async (loc) => { const b = await loc.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
const taps = async (h, at, n, gap) => { for (let i = 0; i < n; i++) { await h.page.touchscreen.tap(...at); await h.page.waitForTimeout(gap); } };
const visits = (h) => h.page.evaluate(() => { window.went = []; addEventListener('hashchange', () => went.push(location.hash)); });
t('a tap right after a page change counts', '#/groups', three, async (h) => {
  await visits(h); const home = await spot(h.page.locator('#nav a[href="#/"]')), people = await spot(h.page.locator('#nav a[href="#/people"]'));
  await h.page.touchscreen.tap(...home); await h.page.waitForTimeout(60); await h.page.touchscreen.tap(...people); await h.page.waitForTimeout(500);
  assert.deepEqual(await h.page.evaluate(() => went), ['#/', '#/people']);
});
for (const gap of [60, 200]) t(`four taps on one expense, ${gap} ms apart, open that expense and nothing else`, '#/e/x5', long, async (h) => {
  const at = await spot(h.page.locator('#view a[href^="#/p/"]').first()); // where the next page has a link of its own
  await h.page.evaluate(() => { location.hash = '#/g/g1'; }); await h.page.waitForTimeout(700); await h.page.evaluate(() => scrollTo(0, 500)); await h.page.waitForTimeout(400);
  assert.ok(await h.page.evaluate(([x, y]) => !!document.elementFromPoint(x, y).closest('a[href^="#/e/"]'), at)); await visits(h);
  await taps(h, at, 4, gap); await h.page.waitForTimeout(400);
  assert.equal((await h.page.evaluate(() => went)).length, 1); assert.match(await h.hash(), /^#\/e\/x\d+$/);
  await h.page.waitForTimeout(500); await h.page.locator('[data-back]').tap(); await h.page.waitForTimeout(300); assert.equal(await h.hash(), G);
});
for (const act of ['groupMenu', 'shareGroup']) t(`${act}: one more tap on the button leaves the menu open, a tap beside it closes it`, G, three, async (h) => {
  const at = await spot(h.page.locator(`[data-act=${act}]`)); await taps(h, at, 2, 120); await h.page.waitForTimeout(600); assert.equal(await h.page.locator('.sheet').count(), 1);
  await h.page.touchscreen.tap(...at); await h.page.waitForTimeout(200); assert.equal(await h.page.locator('.sheet').count(), 0);
});
t('one more tap on Save does not hit Undo', '#/add?g=g1', three, async (h) => {
  await h.page.locator('#smart').fill('Cake 777'); await h.page.waitForTimeout(600); const save = h.page.locator('#save'); await save.scrollIntoViewIfNeeded(); await h.page.waitForTimeout(300);
  await taps(h, await spot(save), 3, 120); await h.page.waitForTimeout(600); assert.equal(await h.hash(), G);
  assert.deepEqual(Object.values((await h.state()).expenses).filter((e) => e.amount === 77700).map((e) => !!e.deleted), [false]);
});
const elsewhere = (page) => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('hisaab:v1')); Object.assign(s.expenses.a1, { desc: 'Dinner from the other window', updatedAt: Date.now() }); s.w = { id: 'other', on: s.w?.id }; const newValue = JSON.stringify(s); localStorage.setItem('hisaab:v1', newValue); dispatchEvent(new StorageEvent('storage', { key: 'hisaab:v1', newValue })); });
t('news from elsewhere is drawn when the finger is up, not under it', G, three, async (h) => {
  await h.state(); const news = h.page.getByText('Dinner from the other window'), x = [200, 300], on = await h.page.evaluateHandle(([a, b]) => document.elementFromPoint(a, b), x);
  const touch = (k) => on.evaluate((el, k) => el.dispatchEvent(Object.assign(new Event(k, { bubbles: true }), { touches: k === 'touchstart' ? [1] : [] , clientX: 200 })), k);
  await touch('touchstart'); await elsewhere(h.page); await h.page.waitForTimeout(500); assert.equal(await news.count(), 0); assert.equal(await on.evaluate((el) => el.isConnected), true);
  await touch('touchend'); await h.page.waitForTimeout(600); assert.equal(await news.count(), 1);
});
t('an account copy that comes late does not close the menu', G, { ...three, settings: { ...three.settings, account: { session: 'made-up', email: 'a@b.c', rev: 1 } } }, async (h) => {
  let answer; const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
  await h.page.route(/\/me\/backup$/, async (r) => { const m = r.request().method(); if (m === 'GET') await new Promise((ok) => { answer = ok; }); await r.fulfill(m === 'OPTIONS' ? { status: 204, headers: cors } : { json: { rev: 2, data: null }, headers: cors }).catch(() => {}); });
  await h.page.reload(); await h.page.locator('[data-act=groupMenu]').tap(); await h.page.waitForSelector('.sheet'); while (!answer) await h.page.waitForTimeout(50);
  answer(); await h.page.waitForTimeout(800); assert.equal((await h.state()).settings.account.rev, 2); assert.equal(await h.page.locator('.sheet').count(), 1);
});
t('the first page does not wait for a server that hangs', G, three, async (h) => { await h.page.route(/flags\.json/, () => {}); const t0 = Date.now(); await h.page.reload({ waitUntil: 'commit' }); await h.page.waitForSelector('#nav a'); assert.ok(Date.now() - t0 < 5000); });
t('a group link says so when the server hangs', G, three, async (h) => { await h.page.route(/workers\.dev\/g\//, () => {}); await h.page.evaluate((k) => { location.hash = '#/join/gx~' + k; }, 'k'.repeat(24)); await h.page.getByText('Could not open this group').waitFor({ timeout: 20000 }); });
t('a photo the phone never stores does not lock the form', '#/add?g=g1', three, async (h) => {
  await h.page.evaluate(() => { IDBFactory.prototype.open = () => ({}); });
  const r = await h.page.evaluate(async () => { const S = await import('./js/store.js'); return S.putReceipt('r1', new Blob(['x'])).then(() => 'stored', (e) => e.message); });
  assert.match(r, /did not store/);
});
await Promise.all(Array.from({ length: 4 }, async () => { for (let j; (j = jobs.shift());) await run(j); }));
console.log(`\n${engine}: ${pass} passed, ${fail} failed`);
await browser.close(); srv.close(); process.exit(fail ? 1 : 0);
