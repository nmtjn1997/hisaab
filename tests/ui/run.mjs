// Browser tests for the mic and for removing people, in real Chrome with a scripted speech
// engine. Nothing leaves the machine: the sync server is played by the same merge code.
//   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node tests/ui/run.mjs [name filter]
//   PAGES=3: pages open at once. PART=1/2: the first half. Tests named "file:" share a PDF, run them together.
import fsp from 'node:fs/promises';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { mergeGroup, cleanGroup } from '../../js/merge.js';
import * as sample from './samples.mjs';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const ROOT = path.resolve(import.meta.dirname, '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/json' };
const srv = http.createServer(async (q, r) => {
  const p = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!p.startsWith(ROOT)) return r.writeHead(403).end();
  try { const b = await readFile(p.endsWith('/') ? p + 'index.html' : p); r.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'text/html' }).end(b); } catch { r.writeHead(404).end(); }
});
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${srv.address().port}/`;

const T0 = 1700000000000;
const person = (id, name) => ({ id, name, phone: '', upi: '', createdAt: T0, updatedAt: T0 });
const named = (s, r = {}) => { for (const id in r) s.people[id].name = r[id]; return s; };
// The bill readers are downloaded once and kept, so slow internet does not decide a test. Their addresses carry the version.
const KEPT = path.join(process.env.HOME, '.cache/hisaab-tests');
async function reader(route) {
  const url = route.request().url().split('?')[0], file = path.join(KEPT, url.replace(/[^\w.-]+/g, '_'));
  let body = await readFile(file).catch(() => null);
  if (!body) {
    const r = await fetch(url); if (!r.ok) return route.abort();
    body = Buffer.from(await r.arrayBuffer());
    await fsp.mkdir(KEPT, { recursive: true }); await fsp.writeFile(file + process.pid, body); await fsp.rename(file + process.pid, file);
  }
  await route.fulfill({ body, contentType: /js$/.test(url) ? 'text/javascript' : /wasm$/.test(url) ? 'application/wasm' : 'application/octet-stream', headers: { 'Access-Control-Allow-Origin': '*' } }).catch(() => {});
}
const seed = (over = {}) => (over.newPhone ? { v: 1, me: null, people: {}, groups: {}, expenses: {}, comments: {}, history: {}, settings: { theme: 'dark', cur: '₹', persistAsked: true, flags: { telemetry: false } } } : over.bare ? { v: 1, me: 'me1', people: { me1: person('me1', over.meName || 'Namit') }, groups: {}, expenses: {}, comments: {}, history: {}, settings: { theme: 'dark', cur: '₹', persistAsked: true, flags: { telemetry: false } } } : {
  v: 1, me: over.me || 'me1', lastGroup: 'g1', comments: {}, history: {},
  people: Object.fromEntries([['me1', 'Namit'], ['dee1', 'Deepak'], ['pri1', 'Priya'], ['rah1', 'Rahul']].map(([i, n]) => [i, person(i, n)])),
  groups: { g1: { id: 'g1', name: 'Goa', members: ['me1', 'dee1', 'pri1', 'rah1'], createdAt: T0, simplify: true, hue: 20, ...over.group }, ...over.groups },
  expenses: over.expenses || {}, settings: { theme: 'dark', cur: '₹', persistAsked: true, flags: { telemetry: false }, ...over.settings },
});
const exp = (id, paid, owed) => ({ id, gid: 'g1', kind: 'expense', desc: 'Lunch', amount: Object.values(paid)[0], date: T0, category: 'food', paid, owed, split: { mode: 'exact', parts: owed }, by: 'me1', createdAt: T0, updatedAt: T0 });

// Scripted engine: the test decides when permission is granted and what is heard.
const fakeSR = (opt) => {
  window.__sr = { all: [], starts: 0, live: 0, opt };
  // An iPhone lets go of the microphone a moment after a session ends; one started before that hears nothing.
  if (opt.ios) Object.defineProperty(navigator, 'vendor', { get: () => 'Apple Computer, Inc.' }), Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X)' });
  class SR extends EventTarget {
    start() {
      const S = window.__sr;
      if (this.on) throw new DOMException('already started', 'InvalidStateError');
      this.on = true; S.starts++; S.live++; this.deaf = (opt.ios && S.live > 1) || S.starts <= (opt.deaf || 0); S.all.push(this); S.cur = this;
      if (opt.error) setTimeout(() => { this.onerror?.({ error: opt.error }); this.fin(); }, 5);
      else if (!opt.ask) setTimeout(() => this.begin(), 5);
    }
    begin() { this.onstart?.({}); this.onaudiostart?.({}); }
    fin() { if (!this.on) return; this.on = false; window.__sr.live--; this.onend?.({}); }
    stop() { window.__sr.stops = (window.__sr.stops || 0) + 1; if (opt.lateFinal) setTimeout(() => { this.say([[opt.lateFinal, true]]); this.fin(); }, 700); else setTimeout(() => this.fin(), 20); }
    abort() { if (opt.ios) setTimeout(() => this.fin(), 400); else this.fin(); }
    say(list, from = 0) {
      if (this.deaf) return;
      const results = list.map(([t, f]) => Object.assign([].concat(t).map((x) => ({ transcript: x, confidence: 0.9 })), { isFinal: f }));
      this.onresult?.({ resultIndex: from, results });
    }
  }
  if (opt.none) { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined }); Object.defineProperty(window, 'SpeechRecognition', { value: undefined }); }
  else { window.SpeechRecognition = SR; window.webkitSpeechRecognition = SR; }
};

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP *.workers.dev ~NOTFOUND'] });
const only = process.argv[2];
// Sample files, printed once by the same browser.
const DAY = 864e5, inDays = (n) => new Date(Date.now() + n * DAY), noon = (d) => new Date(d).setHours(12, 0, 0, 0);
const d1 = inDays(20), d2 = inDays(24), nice = (d) => d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
const files = {};
if (!only || /^file/.test(only)) {
  const pg = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 780, height: 900 } });
  const pdf = async (html) => { await pg.setContent(html); return pg.pdf({ width: '780px', height: '900px' }); };
  files.flight = { name: 'ticket.pdf', mimeType: 'application/pdf', buffer: await pdf(sample.flight(nice(d1), nice(d2))) };
  files.hotel = { name: 'invoice.pdf', mimeType: 'application/pdf', buffer: await pdf(sample.hotel(nice(d1), nice(d2))) };
  // A page of its own: right after printing a PDF, Chrome can still draw this page in its print layout.
  const flat = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 780, height: 900 } });
  await flat.setContent(sample.hotel(nice(d1), nice(d2)));
  const png = await flat.screenshot(); await flat.close();
  files.shot = { name: 'Screenshot.png', mimeType: 'image/png', buffer: png };
  files.scanned = { name: 'scan.pdf', mimeType: 'application/pdf', buffer: await pdf(`<body style="margin:0"><img style="width:780px" src="data:image/png;base64,${png.toString('base64')}">`) };
  files.dinner = { name: 'dinner.pdf', mimeType: 'application/pdf', buffer: await pdf(sample.dinner) };
  files.pages = { name: 'pages.pdf', mimeType: 'application/pdf', buffer: await pdf(sample.twoPages) };
  files.broken = { name: 'broken.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf') };
  await pg.close();
}
let pass = 0, fail = 0;
const jobs = [];
const t = (name, o, fn) => { if (!only || name.includes(only)) jobs.push(() => run(name, o, fn)); };
async function run(name, o, fn) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 850 }, serviceWorkers: o.sw ? 'allow' : 'block' });
  const server = { data: o.remote || null, cut: o.cut };
  await ctx.route((u) => !u.href.startsWith(base), async (route) => {
    const q = route.request();
    if (o.net && /cdn\.jsdelivr\.net|tessdata/.test(q.url())) return reader(route); // the readers themselves
    if (!/\/g\/\w+$/.test(new URL(q.url()).pathname) || !o.live || server.cut) { server.failed = (server.failed || 0) + 1; return route.abort(); }
    server.posts = (server.posts || 0) + 1;
    const b = q.postDataJSON();
    server.data = b.data ? mergeGroup(server.data, cleanGroup(b.data)) : server.data || cleanGroup(null);
    if (server.lost) { server.lost--; return route.abort(); } // saved, but the answer never arrives
    await route.fulfill({ json: { data: server.data, hist: [], denied: [], roles: { me: { pid: 'me1', admin: !o.member }, admins: [o.member || 'me1'], pending: [], ...(o.joined ? { joined: o.joined } : {}) } }, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(5000);
  const errs = [];
  page.on('pageerror', (e) => { if (!o.noise?.test(e.message)) errs.push(e.message); });
  await page.clock.install();
  // OLD=1: what an iPhone on iOS 15.0 does not have.
  if (process.env.OLD) await page.addInitScript(() => { for (const k of ['at', 'findLast', 'findLastIndex', 'toSorted', 'toReversed']) { delete Array.prototype[k]; } delete String.prototype.at; delete Object.hasOwn; for (const k of ['structuredClone', 'CompressionStream', 'DecompressionStream', 'BroadcastChannel']) delete window[k]; delete AbortSignal.timeout; delete CanvasRenderingContext2D.prototype.roundRect; delete HTMLElement.prototype.inert; });
  await page.addInitScript(fakeSR, o.sr || {});
  await page.addInitScript((s) => { if (location.protocol === 'about:' || sessionStorage.seeded) return; sessionStorage.seeded = 1; if (!localStorage.getItem('hisaab:v1')) localStorage.setItem('hisaab:v1', s); }, JSON.stringify(named(seed(o), o.rename)));
  try {
    await page.goto(base + (o.at || '#/g/g1'));
    await page.waitForSelector(o.ready || '#nav a, #smart, #join', { timeout: 5000 });
    const h = {
      page, server,
      say: (l, i) => page.evaluate(([a, b]) => window.__sr.cur.say(a, b), [l, i]),
      tick: (ms) => page.clock.runFor(ms),
      open: () => page.locator('.listen').count(),
      state: async () => { await page.clock.runFor(300); return page.evaluate(() => JSON.parse(localStorage.getItem('hisaab:v1'))); },
      mic: async () => { await page.locator('[data-mic], [data-act=speak]').first().click(); await page.clock.runFor(50); },
      names: () => page.locator('.prow .t').allInnerTexts(),
    };
    let late; await Promise.race([fn(h), new Promise((_, no) => { late = setTimeout(() => no(new Error('stuck for 3 minutes')), 180000); })]).finally(() => clearTimeout(late));
    assert.equal(errs.join(' ; '), '', 'page errors: ' + errs.join(' ; '));
    pass++; console.log('ok   ' + name);
  } catch (e) {
    fail++; console.log('FAIL ' + name + '\n       ' + String(e.message).split('\n').slice(0, 3).join(' | ').slice(0, 260));
    if (process.env.SHOT) await page.screenshot({ path: path.join(process.env.SHOT, name.replace(/\W+/g, '-') + '.png') }).catch(() => {});
  }
  await ctx.close();
}

// ---------- removing people ----------
const M = '#/g/g1/members';
const removePriya = async ({ page }) => {
  await page.getByLabel('Options for Priya').click();
  await page.locator('[data-x=rm]').click();
  await page.locator('.sheet [data-ok]').click();
};
t('people: remove from group, still gone after reload', { at: M }, async (h) => {
  await removePriya(h);
  assert.ok(!(await h.names()).some((n) => n.includes('Priya')));
  await h.state(); await h.page.reload(); await h.page.waitForSelector('.prow');
  assert.ok(!(await h.names()).some((n) => n.includes('Priya')));
});
t('people: a removed person can be added back from the chips', { at: M }, async (h) => {
  await removePriya(h);
  await h.page.waitForTimeout(300); // a second tap within 250 ms counts as a double tap
  await h.page.locator('[data-act=addMember][data-id=pri1]').click();
  assert.ok((await h.names()).some((n) => n.includes('Priya')));
});
t('people: a removed person can be added back by typing the name', { at: M }, async (h) => {
  await removePriya(h);
  await h.page.locator('#addm input').fill('Priya'); await h.page.locator('#addm button').click();
  assert.ok((await h.names()).some((n) => n.includes('Priya')));
});
t('people: removed person with a balance is still listed under Balances', { at: M, expenses: { e1: exp('e1', { me1: 10000 }, { me1: 5000, pri1: 5000 }) } }, async (h) => {
  await removePriya(h);
  await h.page.goto(base + '#/g/g1/balances');
  await h.page.waitForSelector('.seg [aria-current=page]:has-text("Balances")');
  assert.match(await h.page.locator('#view .list').first().innerText(), /Priya/);
});
t('people: deleting someone with settled expenses works', { at: '#/p/pri1', expenses: { e1: exp('e1', { me1: 10000 }, { me1: 10000, pri1: 0 }) } }, async (h) => {
  await h.page.locator('[data-act=editPerson]').first().click();
  await h.page.locator('[data-del]').click();
  await h.page.locator('.sheet [data-ok]').click({ timeout: 1500 });
  const s = await h.state();
  assert.equal(s.people.pri1.deleted, true);
});
const shared = { name: 'Goa', nameAt: T0, members: ['ana1', 'dee1', 'pri1'], people: { ana1: { name: 'Ana' }, dee1: { name: 'Deepak' }, pri1: { name: 'Priya' } }, expenses: {}, meta: { removed: ['pri1'], gone: { pri1: T0 + 5 }, at: T0 + 5 } };
for (const as of ['', 'pri1']) t(`people: the invite page does not offer someone who was removed${as ? ', and tells them so' : ''}`, { at: `#/join/gx~${'k'.repeat(24)}${as ? '?as=' + as : ''}`, live: true, remote: shared }, async (h) => {
  await h.page.waitForSelector('#who .chip');
  assert.deepEqual((await h.page.locator('#who .chip').allInnerTexts()).map((x) => x.split('\n').pop().trim()), ['Ana', 'Deepak']);
  assert.match(await h.page.locator('.hero').innerText(), /2 people/);
  assert.equal(/Priya was removed/.test(await h.page.locator('#view').innerText()), !!as);
});
t('people: a person deleted from the People page stays deleted after a live sync', { at: M, live: true, group: { live: { key: 'k'.repeat(24), map: {}, admin: true } } }, async (h) => {
  await h.tick(3000); await h.page.waitForTimeout(300); // the group is on the server first
  assert.ok(h.server.data?.people?.pri1, 'server has the group');
  await h.page.goto(base + '#/p/pri1'); await h.page.waitForSelector('[data-act=editPerson]');
  await h.page.locator('[data-act=editPerson]').first().click();
  await h.page.locator('[data-del]').click();
  const ok = h.page.locator('.sheet [data-ok]'); if (await ok.count()) await ok.click();
  for (let i = 0; i < 4; i++) { await h.tick(5000); await h.page.waitForTimeout(150); }
  const s = await h.state();
  assert.equal(s.people.pri1.deleted, true, 'person came back');
  await h.page.goto(base + M); await h.page.waitForSelector('.prow');
  assert.ok(!(await h.names()).some((n) => n.includes('Priya')), 'back in the group');
});

// ---------- mic ----------
t('mic: Android repeats every phrase as a growing final, text is written once', {}, async (h) => {
  await h.mic();
  await h.say([['petrol', true]]);
  await h.say([['petrol', true], ['petrol 100', true]]);
  await h.say([['petrol', true], ['petrol 100', true], ['petrol 100 paid by Deepak', true]]);
  assert.equal((await h.page.locator('.listen .said').innerText()).trim(), 'petrol 100 paid by Deepak');
});
t('mic: waits while the browser asks for permission', { sr: { ask: true } }, async (h) => {
  await h.mic(); await h.tick(25000);
  assert.equal(await h.open(), 1);
  assert.match(await h.page.locator('.listen').innerText(), /allow/i);
});
t('mic: says so when nothing was heard, and Try again listens', {}, async (h) => {
  await h.mic(); await h.tick(15000);
  assert.equal(await h.open(), 1);
  assert.match(await h.page.locator('.listen').innerText(), /did not hear/i);
  await h.page.getByRole('button', { name: 'Try again' }).click(); await h.tick(50);
  await h.say([['chai 50', true]]);
  assert.match(await h.page.locator('.listen .said').innerText(), /chai 50/);
});
t('mic: blocked microphone explains the fix and offers typing', { sr: { error: 'not-allowed' } }, async (h) => {
  await h.mic(); await h.tick(500);
  assert.match(await h.page.locator('.listen').innerText(), /blocked/i);
  await h.page.getByRole('button', { name: 'Type instead' }).click(); await h.tick(500);
  await h.page.waitForSelector('#smart');
  assert.equal(await h.open(), 0);
});
t('mic: no microphone does not restart forever', { sr: { error: 'audio-capture' } }, async (h) => {
  await h.mic(); await h.tick(5000);
  assert.ok((await h.page.evaluate(() => window.__sr.starts)) <= 1, 'kept restarting');
  assert.match(await h.page.locator('.listen').innerText(), /no microphone/i);
});
t('mic: the last words that arrive after Done are kept', { sr: { lateFinal: 'dinner 1200 paid by Rahul' } }, async (h) => {
  await h.mic(); await h.say([['dinner 1200', false]]);
  await h.page.getByRole('button', { name: 'Done' }).click();
  await h.tick(2000); await h.page.waitForSelector('#smart');
  assert.equal(await h.page.locator('#smart').inputValue(), 'dinner 1200 paid by Rahul');
});
t('mic: Escape closes it and releases the microphone', {}, async (h) => {
  await h.mic(); await h.page.keyboard.press('Escape'); await h.tick(200);
  assert.equal(await h.open(), 0);
  assert.equal(await h.page.evaluate(() => window.__sr.live), 0);
});
t('mic: going back closes it and releases the microphone', { at: '#/' }, async (h) => {
  await h.page.goto(base + '#/g/g1'); await h.page.waitForSelector('[data-mic]');
  await h.mic(); await h.page.goBack(); await h.tick(500);
  assert.equal(await h.open(), 0);
  assert.equal(await h.page.evaluate(() => window.__sr.live), 0);
});
t('mic: keeps the words when the engine restarts by itself', {}, async (h) => {
  await h.mic(); await h.say([['petrol', false]]);
  await h.page.evaluate(() => window.__sr.cur.fin()); await h.tick(400);
  await h.say([['100 paid by Deepak', true]]);
  assert.equal((await h.page.locator('.listen .said').innerText()).trim(), 'petrol 100 paid by Deepak');
});
const drop = (h) => h.page.evaluate(() => { const r = window.__sr.cur; r.onerror?.({ error: 'network' }); r.fin(); });
t('mic: a short network drop in the middle of a sentence keeps listening', {}, async (h) => {
  await h.mic(); await h.say([['dinner 1200', true]]); await drop(h);
  assert.equal(await h.open(), 1, 'the mic closed'); assert.match(await h.page.locator('.listen').innerText(), /dinner 1200[\s\S]*Reconnecting/i);
  await h.tick(700); await h.say([['paid by Rahul', true]]);
  assert.match(await h.page.locator('.listen .said').innerText(), /dinner 1200 paid by Rahul/i);
  assert.doesNotMatch(await h.page.locator('.listen').innerText(), /Reconnecting/);
  await h.tick(6000); await h.page.waitForSelector('#smart'); assert.match(await h.page.locator('#form').innerText(), /Rahul/);
  assert.equal(await h.page.evaluate(() => window.__sr.live), 0);
});
t('mic: when the network stays away it keeps the words and says it was cut off', {}, async (h) => {
  await h.mic(); await h.say([['dinner 1200', true]]);
  for (let i = 0; i < 8 && await h.open(); i++) { await drop(h); await h.tick(1700); }
  assert.equal(await h.open(), 0); assert.equal(await h.page.locator('#amt').inputValue(), '1200');
  assert.match(await h.page.locator('body').innerText(), /Internet dropped/);
  assert.equal(await h.page.evaluate(() => window.__sr.live), 0);
});
t('mic: a reconnect that never starts gives up and keeps the words', {}, async (h) => {
  await h.mic(); await h.say([['dinner 1200', true]]); await h.page.evaluate(() => { window.__sr.opt.ask = true; }); await drop(h);
  if (process.env.SHOT) await h.page.screenshot({ path: path.join(process.env.SHOT, 'reconnecting.png') });
  await h.tick(5000); assert.equal(await h.open(), 0); assert.equal(await h.page.locator('#amt').inputValue(), '1200');
});
t('mic: Done while reconnecting keeps the words', {}, async (h) => {
  await h.mic(); await h.say([['dinner 1200', true]]); await drop(h);
  await h.page.locator('.listen [data-d]').click(); await h.tick(50);
  assert.equal(await h.open(), 0); assert.equal(await h.page.locator('#amt').inputValue(), '1200'); await h.tick(3000);
  assert.equal(await h.page.evaluate(() => window.__sr.live), 0);
});
// The phone locks, a call comes in, or another app opens.
const away = (h, on) => h.page.evaluate((v) => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: v }); document.dispatchEvent(new Event('visibilitychange')); }, on ? 'hidden' : 'visible');
const bodyText = (h) => h.page.locator('body').innerText();
t('mic: the blocked help is still there after a visit to the phone settings, and Try again listens', { sr: { error: 'not-allowed' } }, async (h) => {
  await h.mic(); await h.tick(300);
  await away(h, true); await h.tick(20000); await away(h, false); await h.tick(100);
  assert.match(await bodyText(h), /The microphone is blocked/);
  await h.page.evaluate(() => { window.__sr.opt.error = null; });
  await h.page.locator('.listen [data-again]').click(); await h.tick(300);
  await h.say([['dinner 1200', true]]); assert.match(await h.page.locator('.listen .said').innerText(), /dinner 1200/);
});
t('mic: leaving in the middle of a sentence keeps the words, turns the mic off and says so on return', {}, async (h) => {
  await h.mic(); await h.say([['dinner 1200 paid by', false]]);
  await away(h, true); await h.tick(20000);
  assert.equal(await h.open(), 0); assert.equal(await h.page.evaluate(() => window.__sr.live), 0);
  await away(h, false); await h.tick(100);
  assert.equal(await val(h.page, '#amt'), '1200');
  assert.match(await bodyText(h), /Listening stopped when you left/);
});
t('mic: leaving before saying anything turns the mic off and says so on return', {}, async (h) => {
  await h.mic(); await away(h, true); await h.tick(20000);
  assert.equal(await h.page.evaluate(() => window.__sr.live), 0);
  await away(h, false); await h.tick(100); assert.match(await bodyText(h), /Listening stopped when you left/);
});
t('mic: leaving after Done says nothing about it', {}, async (h) => {
  await h.mic(); await h.say([['dinner 1200', true]]); await h.page.locator('.listen [data-d]').click();
  await away(h, true); await h.tick(3000); await away(h, false); await h.tick(100);
  assert.equal(await val(h.page, '#amt'), '1200'); assert.doesNotMatch(await bodyText(h), /Listening stopped/);
});
t('mic: picks the alternative that names someone in the group', {}, async (h) => {
  await h.mic(); await h.say([[['dinner 1200 paid by the park', 'dinner 1200 paid by Deepak'], true]]);
  assert.match(await h.page.locator('.listen .said').innerText(), /Deepak/);
});
t('mic: on an iPhone it hears the second and third time as well', { sr: { ios: true } }, async (h) => {
  for (const name of ['Chai', 'Lunch', 'Taxi']) {
    await h.page.evaluate(() => { location.hash = '#/g/g1'; }); await h.tick(300);
    await h.mic(); await h.page.locator('.listen [data-c]').click(); await h.mic(); // changed my mind, and straight back
    await h.tick(700); await h.say([[`${name} 300`, true]]);
    assert.match(await h.page.locator('.listen .said').innerText(), new RegExp(name, 'i'));
    await h.page.locator('.listen [data-d]').click(); await h.tick(400); assert.equal(await h.open(), 0);
  }
});
t('mic: a dead microphone on an iPhone is replaced without a tap', { sr: { ios: true, deaf: 2 } }, async (h) => {
  await h.mic(); await h.tick(1000); await h.say([['Chai 300', true]]); assert.match(await h.page.locator('.listen .said').innerText(), /Listening/);
  await h.tick(5000); await h.tick(5000); await h.tick(3500);
  assert.equal(await h.page.evaluate(() => window.__sr.starts), 3); assert.equal(await h.open(), 1);
  await h.say([['Chai 300', true]]); assert.match(await h.page.locator('.listen .said').innerText(), /Chai 300/i);
});
t('mic: silence on an iPhone ends with help that names the keyboard mic', { sr: { ios: true, deaf: 99 } }, async (h) => {
  await h.mic(); for (let i = 0; i < 20; i++) await h.tick(1000);
  assert.match(await h.page.locator('.listen').innerText(), /I did not hear anything[\s\S]*mic key on the keyboard/);
  assert.equal(await h.page.evaluate(() => window.__sr.starts), 3);
});
t('mic: elsewhere silence does not restart the engine', {}, async (h) => {
  await h.mic(); await h.tick(8000); assert.equal(await h.page.evaluate(() => window.__sr.starts), 1);
});
t('mic: without speech support it opens typing', { sr: { none: true } }, async (h) => {
  await h.mic(); await h.tick(500);
  await h.page.waitForSelector('#smart', { timeout: 2000 });
});
t('mic: finishes by itself and fills the expense', {}, async (h) => {
  await h.mic(); await h.say([['dinner 1200 paid by Rahul split equally with everyone', true]]);
  await h.tick(5000); await h.page.waitForSelector('#smart', { timeout: 3000 });
  assert.match(await h.page.locator('#smart').inputValue(), /dinner 1200/);
});

t('add: an unsaved expense survives a reload, and is gone once saved', { at: '#/add?g=g1' }, async (h) => {
  await h.page.locator('#smart').fill('dinner 1200 paid by Rahul'); await h.tick(2600);
  await h.page.reload(); await h.page.waitForSelector('#smart'); await h.tick(400);
  assert.equal(await h.page.locator('#smart').inputValue(), 'dinner 1200 paid by Rahul');
  await h.page.locator('#save').click(); await h.tick(500);
  assert.equal(await h.page.evaluate(() => localStorage.getItem('hisaab:draft')), null);
});
t('people: editing an old expense does not bring a removed person back', { at: M, expenses: { e1: exp('e1', { me1: 10000 }, { me1: 5000, pri1: 5000 }) } }, async (h) => {
  await removePriya(h);
  await h.page.goto(base + '#/e/e1/edit'); await h.page.waitForSelector('#save'); await h.page.locator('#save').click();
  assert.deepEqual((await h.state()).groups.g1.removed, ['pri1']);
});
t('people: naming someone who was removed warns before saving adds them back', { at: '#/add?g=g1', group: { removed: ['pri1'], gone: { pri1: T0 + 1 }, metaAt: T0 + 1 } }, async (h) => {
  await h.page.locator('#smart').fill('dinner 1200 paid by Rahul'); await h.tick(2600); assert.doesNotMatch(await h.page.locator('#view').innerText(), /was removed/);
  await h.page.locator('#smart').fill('dinner 1200 paid by Priya'); await h.tick(2600);
  assert.match(await h.page.locator('#view').innerText(), /Priya was removed from this group. Saving adds them back/);
  if (process.env.SHOT) await h.page.screenshot({ path: path.join(process.env.SHOT, 'back.png'), fullPage: true });
  await h.page.locator('#save').click(); assert.deepEqual((await h.state()).groups.g1.removed, []);
});
for (const [who, extra] of [['in the group', {}], ['removed from the group', { group: { removed: ['pri1'], gone: { pri1: T0 + 1 }, metaAt: T0 + 1 } }]]) t(`add: paid back by someone ${who} is a payment and settles the debt`, { at: '#/add?g=g1', expenses: { e1: exp('e1', { me1: 10000 }, { me1: 5000, pri1: 5000 }) }, ...extra }, async (h) => {
  await h.page.locator('#smart').fill('Priya paid me back 20'); await h.tick(2600);
  assert.match(await h.page.locator('#view').innerText(), /Payment[\s\S]*Paid by\s+Priya[\s\S]*Paid to\s+You/);
  await h.page.locator('#amt').fill('50'); await h.tick(300);
  if (process.env.SHOT) await h.page.screenshot({ path: path.join(process.env.SHOT, 'payback.png') });
  await h.page.locator('#save').click(); const s = await h.state(), pay = Object.values(s.expenses).find((e) => e.id !== 'e1');
  assert.deepEqual([pay.kind, pay.category, pay.paid, pay.owed, s.groups.g1.removed || [], Object.keys(s.people).length], ['settle', 'settle', { pri1: 5000 }, { me1: 5000 }, extra.group?.removed || [], 4]);
});
const MONTH = 31 * DAY;
const rent = (payer) => ({ r1: { ...exp('r1', { [payer]: 30000 }, { me1: 10000, dee1: 10000, pri1: 10000 }), desc: 'Rent', date: Date.now() - 1.5 * MONTH, split: { mode: 'equal', parts: { me1: 1, dee1: 1, pri1: 1 } }, repeat: { every: 'month' } } });
const copies = (s) => Object.values(s.expenses).filter((e) => e.repeatOf === 'r1');
const left = { removed: ['pri1'], gone: { pri1: T0 + 1 }, metaAt: T0 + 1 };
t('people: someone who left is not charged when an expense repeats', { at: '#/g/g1', expenses: rent('me1'), group: left }, async (h) => {
  const [c, ...more] = copies(await h.state()); assert.equal(more.length, 0);
  assert.deepEqual([c.amount, c.owed, c.split.parts], [30000, { me1: 15000, dee1: 15000 }, { me1: 1, dee1: 1 }]);
});
t('add: moving the date of a monthly expense does not add the past months again', { at: '#/e/r1/edit', expenses: { r1: { ...rent('me1').r1, date: Date.now() - 95 * DAY } } }, async (h) => {
  const before = copies(await h.state()).length; assert.ok(before >= 2);
  if (!(await h.page.locator('#dt').isVisible())) await h.page.locator('details.more summary').click();
  const d = new Date(Date.now() - 97 * DAY); await h.page.locator('#dt').fill(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  await h.page.locator('#save').click(); await h.page.waitForTimeout(400);
  const s = await h.state(); assert.equal(new Date(s.expenses.r1.date).toDateString(), d.toDateString()); assert.equal(copies(s).length, before);
});
t('people: a repeating expense paid by someone who left stops, and says why', { at: '#/e/r1', expenses: rent('pri1'), group: left }, async (h) => {
  assert.equal(copies(await h.state()).length, 0);
  assert.match(await h.page.locator('#view').innerText(), /Priya left/);
});
t('people: removing someone says what happens to their repeating expenses', { at: M, expenses: rent('me1') }, async (h) => {
  await h.page.getByLabel('Options for Priya').click(); await h.page.locator('[data-x=rm]').click();
  assert.match(await h.page.locator('.sheet').innerText(), /Rent/);
});

// ---------- editing by voice or text ----------
// The pills as read by the user: what the app says it understood.
const pillsIn = ({ page }, box) => page.locator(`${box} .pl`).evaluateAll((els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
for (const [first, then] of [['dinner 1200 paid by Rahul', 'remove Priya'], ['dinner 1200 with Priya', 'plus 50 tip'], ['', 'cab 300 paid by Deepak'], ['dinner 1200 paid by Rahul', 'scratch that lunch 200'], ['dinner 1200 with Amit', 'rename Amit to Neha'], ['dinner 1200', 'monthly']]) t(`mic: the live view matches the form, "${then}" after "${first}"`, { at: '#/add?g=g1' }, async (h) => {
  if (first) { await h.page.locator('#smart').fill(first); await h.tick(2600); }
  await h.mic(); await h.say([[then, true]]); const live = await pillsIn(h, '.listen');
  await h.page.getByRole('button', { name: 'Done' }).click(); await h.tick(2600);
  assert.deepEqual(live, await pillsIn(h, '#pv'));
});
{
  // Rahul paid 900 for a villa, shared with Priya: a note, a category, a date and a monthly repeat.
  const D3 = Date.now() - 3 * DAY;
  const saved = { ...exp('e1', { rah1: 90000 }, { rah1: 45000, pri1: 45000 }), split: { mode: 'equal', parts: { rah1: 1, pri1: 1 } }, repeat: { every: 'month' }, desc: 'Villa', category: 'rent', note: 'keys with guard', date: D3 };
  const same = { amount: 90000, paid: { rah1: 90000 }, owed: { rah1: 45000, pri1: 45000 }, repeat: { every: 'month' }, desc: 'Villa', category: 'rent', note: 'keys with guard', date: D3 };
  const cases = [
    ['actually 1000', '', { amount: 100000, paid: { rah1: 100000 }, owed: null }],
    ['paid by Priya', '', { paid: { pri1: 90000 } }],
    ['plus 50 tip', '', { amount: 95000, paid: { rah1: 95000 }, owed: null }],
    ['call it hotel', '', { desc: 'Hotel', category: null }],
    ['split equally with everyone', '', { owed: { me1: 22500, dee1: 22500, pri1: 22500, rah1: 22500 } }],
    ['only me and Rahul', '', { owed: { me1: 45000, rah1: 45000 } }],
    ['paid by Priya', 'villa 900 paid by Rahul', { paid: { pri1: 90000 } }],
    ['actually 1000', 'villa 800 paid by me', { amount: 100000, paid: { rah1: 100000 }, owed: null }],
    ['scratch that actually 300', 'villa 900 paid by Rahul', { amount: 30000, paid: { rah1: 30000 }, owed: null }],
    ['call it dinner', '', { desc: 'Dinner', category: 'food' }],
    ['remove Priya', '', { owed: { rah1: 90000 } }],
    ['add Deepak', '', { owed: { rah1: 30000, pri1: 30000, dee1: 30000 } }],
    ['yesterday', '', { date: null }],
  ];
  for (const how of ['spoken', 'typed']) for (const [words, text, change] of cases) {
    if (how === 'typed' && /scratch/.test(words)) continue;
    t(`edit: "${words}" ${how}${text ? ' after earlier words' : ''} changes only that`, { at: '#/e/e1/edit', expenses: { e1: { ...saved, ...(text ? { text } : {}) } } }, async (h) => {
      let live;
      const tapNamed = async (box) => { const m = (await h.page.locator(box).innerText()).match(/[Tt]ap (Add|Done|Save changes)/); if (m) assert.ok(await h.page.locator(box === '.listen' ? '.listen button' : '#save').filter({ hasText: m[1] }).count(), `the hint says ${m[0]}`); };
      if (how === 'typed') { await h.page.locator('#smart').fill([await h.page.locator('#smart').inputValue(), words].filter(Boolean).join(', ')); await h.tick(300); live = await pillsIn(h, '#pv'); await h.tick(2600); }
      else { await h.mic(); await h.say([[words, true]]); live = await pillsIn(h, '.listen'); await tapNamed('.listen'); if (process.env.SHOT) { await h.page.waitForTimeout(700); await h.page.screenshot({ path: path.join(process.env.SHOT, 'editmic.png') }); } await h.page.getByRole('button', { name: 'Done' }).click(); await h.tick(2600); await h.page.waitForTimeout(300); }
      await tapNamed('#pv');
      assert.deepEqual(live, await pillsIn(h, '#pv'), 'the live view differs from the form');
      if (await h.page.locator('#save').isDisabled()) throw new Error('Save is off: ' + (await h.page.locator('#view').innerText()).slice(-200).replace(/\n/g, ' '));
      await h.page.locator('#save').click(); await h.tick(300);
      const es = Object.values((await h.state()).expenses).filter((e) => !e.deleted), e = es.find((x) => x.id === 'e1'), want = { ...same, ...change };
      const off = Object.keys(want).filter((k) => want[k] !== null && JSON.stringify(Object.entries(Object(e[k])).sort()) + (typeof e[k] === 'object' ? '' : e[k]) !== JSON.stringify(Object.entries(Object(want[k])).sort()) + (typeof want[k] === 'object' ? '' : want[k]));
      const got = off.map((k) => `${k} ${JSON.stringify(e[k])}`);
      if (words === 'yesterday' && new Date(e.date).toDateString() !== new Date(await h.page.evaluate(() => Date.now() - 864e5)).toDateString()) got.push('date ' + new Date(e.date).toDateString());
      if (es.length !== 1) got.push(`${es.length} expenses`);
      if (Object.values(e.owed).reduce((a, b) => a + b) !== e.amount) got.push('shares do not add up');
      assert.equal(got.join('; '), '');
    });
  }
  t('edit: the clear button empties the words and keeps the saved expense', { at: '#/e/e1/edit', expenses: { e1: { ...saved, text: 'villa 900 paid by Rahul' } } }, async (h) => {
    await h.page.getByLabel('Clear', { exact: true }).click(); await h.tick(300); assert.equal(await h.page.locator('#smart').inputValue(), '');
    await h.page.locator('#save').click(); const es = (await h.state()).expenses;
    assert.deepEqual([Object.keys(es), es.e1.amount, es.e1.paid, es.e1.desc], [['e1'], 90000, { rah1: 90000 }, 'Villa']);
  });
  t('edit: changing a word in place changes that field, hand-set ones stay', { at: '#/add?g=g1' }, async (h) => {
    await h.page.locator('#smart').fill('dinner 800 paid by Rahul'); await h.tick(2600);
    await h.page.locator('#desc').fill('Thalassa'); await h.page.locator('#amt').fill('850'); await h.tick(300);
    await h.page.locator('#smart').fill('dinner 800 paid by Priya'); await h.tick(2600); await h.page.locator('#save').click();
    const [e] = Object.values((await h.state()).expenses); assert.deepEqual([e.desc, e.amount, e.paid], ['Thalassa', 85000, { pri1: 85000 }]);
  });
}

// ---------- colour contrast (WCAG AA: 4.5, large text 3) ----------
const faintText = () => {
  const cv = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  document.getAnimations().forEach((x) => { try { x.finish(); } catch { x.cancel(); } });
  const out = {};
  for (const el of document.body.querySelectorAll('*')) {
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join('').trim() || (el.matches('input,textarea') && (el.value || el.placeholder));
    if (!own || !/[\p{L}\p{N}]/u.test(own) || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.closest('.sr, :disabled, [inert], option') || !el.getClientRects().length) continue;
    const chain = []; let alpha = 1, painted = false;
    for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e); alpha *= +c.opacity; if (c.backgroundImage !== 'none') painted = true; const b = rgba(c.backgroundColor); chain.push(b); if (b[3] === 1) break; }
    if (painted) continue; // a gradient or picture behind: judged by eye
    const bg = chain.reverse().reduce((b, f) => over(f, b), [0, 0, 0, 1]), cs = getComputedStyle(el, el.matches('input,textarea') && !el.value ? '::placeholder' : null);
    const f = rgba(cs.color); f[3] *= alpha * (el.matches('input,textarea') && !el.value ? +cs.opacity : 1);
    const [x, y] = [lum(over(f, bg)), lum(bg)].sort((m, n) => n - m), ratio = (x + 0.05) / (y + 0.05);
    const px = parseFloat(cs.fontSize), need = px >= 24 || (px >= 18.66 && +cs.fontWeight >= 700) ? 3 : 4.5;
    if (ratio < need) out[`${el.tagName.toLowerCase()}.${String(el.className).split(' ').join('.')} "${String(own).slice(0, 24)}"`] = +ratio.toFixed(2);
  }
  return out;
};
{
  const es = { e1: exp('e1', { me1: 90000 }, { me1: 45000, pri1: 45000 }), e2: { ...exp('e2', { rah1: 60000 }, { me1: 20000, dee1: 20000, rah1: 20000 }), desc: 'Cab', category: 'transport' } };
  const pages = ['#/', '#/g/g1', '#/g/g1/balances', '#/g/g1/people', '#/people', '#/p/pri1', '#/e/e1', '#/e/e1/edit', '#/add?g=g1', '#/settings', 'said', 'mic'];
  for (const theme of ['dark', 'light']) t(`contrast: every text is readable, ${theme}`, { at: '#/', expenses: es, settings: { theme } }, async (h) => {
    const bad = [];
    for (const pg of pages) {
      await h.page.goto(base + (pg[0] === '#' ? pg : '#/add?g=g1')); await h.tick(500); await h.page.waitForTimeout(150);
      if (pg === 'said') { await h.page.locator('#smart').fill('dinner 1200 paid by Priya with Amit'); await h.tick(2600); }
      if (pg === 'mic') { await h.mic(); await h.say([['dinner 1200 paid by Priya', true]]); }
      if (process.env.SHOT) await h.page.screenshot({ path: path.join(process.env.SHOT, `c-${theme}-${pg.replace(/\W+/g, '_')}.png`) });
      for (const [k, v] of Object.entries(await h.page.evaluate(faintText))) bad.push(`${pg} ${k} ${v}`);
    }
    if (process.env.LIST) console.log(bad.join('\n'));
    assert.equal(bad.length, 0, `${bad.length} too faint: ${bad.slice(0, 3).join(', ')}`);
  });
}

// ---------- bills, tickets and hotel files ----------
const A = '#/add?g=g1';
const pick = async ({ page }, f) => { await page.locator('#file').setInputFiles(files[f]); };
const val = (page, sel) => page.locator(sel).inputValue();
t('file: a flight PDF fills the fare, both flights, PNR and who flew', { at: A, net: true }, async (h) => {
  await pick(h, 'flight'); await h.page.waitForSelector('#tripcard', { timeout: 20000 });
  assert.equal(await val(h.page, '#amt'), '21546');
  assert.equal(await val(h.page, '#desc'), 'Flight Delhi to Goa and back');
  assert.equal(await val(h.page, '[data-trip=ref]'), 'T7X9QZ');
  assert.equal(await val(h.page, '[data-leg="1"][data-k=no]'), '6E 6218');
  assert.match(await val(h.page, '[data-leg="0"][data-k=dep]'), /T06:10$/);
  assert.deepEqual(await h.page.locator('[data-eq]').evaluateAll((l) => l.filter((x) => x.getAttribute('aria-checked') === 'true').map((x) => x.dataset.eq).sort()), ['dee1', 'me1']);
  // Edit a field, save, and see it on the expense and on the group.
  await h.page.locator('[data-trip=ref]').fill('abc123'); await h.page.locator('[data-trip=ref]').blur();
  await h.page.locator('#save').click();
  await h.page.waitForSelector('text=Coming up');
  assert.match(await h.page.locator('#view').innerText(), /Delhi to Goa[\s\S]*Goa to Delhi/);
  await h.page.locator('[data-act=tripDates]').click();
  const s = await h.state(), e = Object.values(s.expenses)[0];
  assert.equal(e.trip.ref, 'ABC123'); assert.deepEqual(e.owed, { me1: 1077300, dee1: 1077300 });
  assert.equal(new Date(s.groups.g1.start).toDateString(), d1.toDateString());
});
const checkHotel = async (h) => {
  await h.page.waitForSelector('#tripcard', { timeout: 45000 });
  assert.equal(await val(h.page, '#amt'), '118295');
  assert.match(await val(h.page, '#desc'), /Sea Breeze Beach Resort/i);
  const iso = (d) => new Date(noon(d) - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  assert.equal(await val(h.page, '[data-trip=in]'), iso(d1)); assert.equal(await val(h.page, '[data-trip=out]'), iso(d2));
};
t('file: a hotel PDF above one lakh, then split by nights', { at: A, net: true }, async (h) => {
  await pick(h, 'hotel'); await checkHotel(h);
  assert.match(await h.page.locator('#tripcard').innerText(), /4 nights · ₹29,573.75 a night/);
  await h.page.locator('[data-act=byNights]').click();
  await h.page.locator('[data-part=pri1]').fill('2'); await h.page.locator('[data-part=pri1]').blur();
  await h.page.locator('#save').click(); await h.page.waitForSelector('text=Coming up');
  const e = Object.values((await h.state()).expenses)[0];
  assert.ok(Math.abs(e.owed.pri1 * 2 - e.owed.me1) <= 2, 'half the nights is half the share');
});
t('file: the stay dates can be typed, and the price a night follows dates and amount', { at: A, net: true }, async (h) => {
  await pick(h, 'hotel'); await checkHotel(h);
  const note = async () => (await h.page.locator('#tripcard').innerText()).match(/\d+ nights?( · ₹[\d,.]+ a night)?/)?.[0];
  const out = h.page.locator('[data-trip=out]'), day = await val(h.page, '[data-trip=in]');
  await h.page.locator('[data-trip=in]').evaluate((x) => { x.dataset.same = 1; });
  const later = new Date(new Date(day + 'T12:00:00').getTime() + 10 * DAY).toLocaleDateString('en-CA');
  await out.fill(later);
  assert.equal(await h.page.evaluate(() => [document.activeElement.dataset.trip, document.querySelector('[data-trip=in]').dataset.same].join()), 'out,1');
  await h.page.locator('#amt').fill('50000');
  assert.equal(await note(), '10 nights · ₹5,000 a night');
  await out.fill(day);
  assert.match(await h.page.locator('#tripcard').innerText(), /Check-out must be after check-in/);
});
t('file: a tip said after a scan is added to the bill, which keeps its name and lines', { at: A, net: true }, async (h) => {
  await pick(h, 'dinner'); await h.page.waitForSelector('#whohad', { timeout: 20000 });
  const name = await val(h.page, '#desc');
  await h.page.locator('#smart').fill('plus 50 tip'); await h.tick(2600); assert.equal(await val(h.page, '#amt'), '890');
  await h.page.locator('#smart').fill('plus 50 tip, 10% off'); await h.tick(2600); assert.equal(await val(h.page, '#amt'), '801');
  await h.page.locator('#smart').fill('paid by Rahul'); await h.tick(2600);
  assert.equal(await val(h.page, '#desc'), name); assert.match(name, /Spice/);
  await h.page.locator('#smart').fill(''); await h.tick(2600);
  await h.mic(); await h.say([['plus 50 tip', true]]); await h.page.getByRole('button', { name: 'Done' }).click(); await h.tick(2600);
  assert.equal(await val(h.page, '#amt'), '890');
  if (process.env.SHOT) await h.page.screenshot({ path: path.join(process.env.SHOT, 'scantip.png'), fullPage: true });
  await h.page.locator('#save').click();
  let e; for (let i = 0; i < 20 && !e; i++) { await h.page.waitForTimeout(100); [e] = Object.values((await h.state()).expenses); } // the photo is stored first
  assert.equal(e.amount, 89000); assert.equal(Object.values(e.owed).reduce((a, b) => a + b), 89000);
});
for (const [state, prep] of [['empty', null], ['after speaking', async (h) => { await h.mic(); await h.say([['dinner 1200', true]]); await h.page.getByRole('button', { name: 'Done' }).click(); await h.tick(2600); }], ['while typing', async (h) => { await h.page.locator('#smart').fill('dinner 1200'); await h.tick(2600); await h.page.locator('#smart').focus(); }]]) for (const act of ['speak', 'scan']) t(`mic: ${act} stays still while pressed, box ${state}`, { at: A }, async (h) => {
  if (prep) await prep(h);
  {
    if (state !== 'while typing') await h.page.evaluate(() => document.activeElement.blur());
    await h.page.waitForTimeout(500); // let the box settle first
    const b = h.page.locator(`[data-act=${act}]`).first(), at = () => b.evaluate((x) => { const r = x.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    const [x, y] = await at(); await h.page.mouse.move(x, y); await h.page.mouse.down(); await h.page.waitForTimeout(400);
    const [x2, y2] = await at(); await h.page.mouse.move(5, 5); await h.page.mouse.up();
    assert.ok(Math.hypot(x2 - x, y2 - y) < 3, `${act} moved ${Math.round(x2 - x)}, ${Math.round(y2 - y)} px`);
  }
});
const rowsOf = async (h) => Object.values((await h.state()).expenses).map((e) => `${e.desc} ${e.amount / 100} ${Object.keys(e.paid)}`).sort();
for (const how of ['typed', 'spoken']) t(`two at once: lunch and dinner ${how} become two expenses`, { at: A }, async (h) => {
  const words = 'lunch 500 paid by Rahul and dinner 1200 paid by Priya';
  if (how === 'typed') { await h.page.locator('#smart').fill(words); await h.tick(2600); }
  else {
    await h.mic(); await h.say([[words, true]]);
    assert.match(await h.page.locator('.listen').innerText(), /₹500[^]*Then: Dinner ₹1,200/);
    if (process.env.SHOT) await h.page.screenshot({ path: path.join(process.env.SHOT, 'two-mic.png') });
    await h.page.getByRole('button', { name: 'Done' }).click(); await h.tick(2600);
    await h.mic(); await h.say([['actually 600', true]]); await h.page.getByRole('button', { name: 'Done' }).click(); await h.tick(2600); // about the one on screen
  }
  assert.match(await h.page.locator('#pv').innerText(), /Then: Dinner ₹1,200/);
  if (process.env.SHOT) await h.page.screenshot({ path: path.join(process.env.SHOT, 'two-form.png') });
  await h.page.locator('#save').click(); await h.tick(1500);
  assert.equal(await val(h.page, '#amt'), '1200');
  if (process.env.SHOT) await h.page.screenshot({ path: path.join(process.env.SHOT, 'two-second.png') });
  await h.page.locator('#save').click(); await h.tick(1500);
  assert.deepEqual(await rowsOf(h), ['Dinner 1200 pri1', `Lunch ${how === 'typed' ? 500 : 600} rah1`]);
});
t('two at once: an amount it cannot place is shown, one tap makes it an expense', { at: A }, async (h) => {
  await h.mic(); await h.say([['pizza 900 and kokum 100', true]]);
  assert.match(await h.page.locator('.listen').innerText(), /Not counted: kokum 100/);
  await h.page.getByRole('button', { name: 'Done' }).click(); await h.tick(2600);
  if (process.env.SHOT) await h.page.screenshot({ path: path.join(process.env.SHOT, 'unsure.png') });
  await h.page.getByRole('button', { name: 'Add as its own' }).click(); await h.tick(300);
  assert.match(await h.page.locator('#pv').innerText(), /Then: Kokum ₹100/);
  await h.page.locator('#save').click(); await h.tick(1500); await h.page.locator('#save').click(); await h.tick(1500);
  assert.deepEqual(await rowsOf(h), ['Kokum 100 me1', 'Pizza 900 me1']);
});
t('an amount that was heard but not used is shown on the mic and on the form', { at: A }, async (h) => {
  await h.mic(); await h.say([['cab 800 paid by Rahul and 90 for him', true]]);
  assert.match(await h.page.locator('.listen').innerText(), /Heard ₹90 too, but it is not in this expense/);
  if (process.env.SHOT) await h.page.screenshot({ path: path.join(process.env.SHOT, 'unused-mic.png') });
  await h.page.getByRole('button', { name: 'Done' }).click(); await h.tick(2600);
  assert.match(await h.page.locator('#pv').innerText(), /Heard ₹90 too/);
  if (process.env.SHOT) await h.page.screenshot({ path: path.join(process.env.SHOT, 'unused-form.png') });
  await h.page.locator('#smart').fill('cab 800 paid by Rahul'); await h.tick(2600);
  assert.ok(!/Heard ₹/.test(await h.page.locator('#pv').innerText()));
});
t('two at once: an expense and a payment are saved as an expense and a payment', { at: A }, async (h) => {
  await h.mic(); await h.say([['dinner 1200 and Rahul returned 500 to me', true]]);
  assert.match(await h.page.locator('.listen').innerText(), /Then: Rahul paid you ₹500/);
  await h.page.getByRole('button', { name: 'Done' }).click(); await h.tick(2600);
  await h.page.locator('#save').click(); await h.tick(1500);
  assert.match(await h.page.locator('body').innerText(), /Added\. Now the payment/);
  if (process.env.SHOT) await h.page.screenshot({ path: path.join(process.env.SHOT, 'pay-second.png') });
  await h.page.locator('#save').click(); await h.tick(1500);
  const saved = Object.values((await h.state()).expenses).filter((e) => !e.deleted).map((e) => `${e.kind} ${e.amount / 100} ${Object.keys(e.paid)}>${Object.keys(e.owed).length}`).sort();
  assert.deepEqual(saved, ['expense 1200 me1>4', 'settle 500 rah1>1']);
});
t('two at once: "It is one expense" keeps it as one', { at: A }, async (h) => {
  await h.page.locator('#smart').fill('petrol 500 and snacks 60'); await h.tick(2600);
  await h.page.getByRole('button', { name: 'It is one expense' }).click(); await h.tick(300);
  assert.ok(!/Then:/.test(await h.page.locator('#pv').innerText()));
  await h.page.locator('#save').click(); await h.tick(1500);
  assert.equal((await rowsOf(h)).length, 1);
});
t('add screen: a new person who pays also shares, and joins the group', { at: A }, async (h) => {
  await h.page.locator('#smart').fill('dinner 1000 paid by Amit'); await h.tick(2600);
  assert.match(await h.page.locator('#pv').innerText(), /5 people/);
  await h.page.locator('#save').click(); await h.tick(1500);
  const s = await h.state(), [e] = Object.values(s.expenses), amit = Object.keys(e.paid)[0];
  assert.equal(s.people[amit].name, 'Amit'); assert.ok(s.groups.g1.members.includes(amit));
  assert.deepEqual([Object.keys(e.owed).length, e.owed[amit]], [5, 20000]);
});
t('add screen: names it is sure of are not repeated, new ones are asked about', { at: A }, async (h) => {
  await h.page.locator('#smart').fill('dinner 1200 paid by Rahul'); await h.tick(2600);
  assert.equal(await h.page.locator('#pv .heard').count(), 0);
  await h.page.locator('#smart').fill('dinner 1200 paid by Amit'); await h.tick(2600);
  assert.match(await h.page.locator('#pv .heard').innerText(), /Is this right\?[^]*Amit → new person/);
});
t('mic: saying the same expense again corrects it', { at: A }, async (h) => {
  await h.page.locator('#smart').fill('dinner 1200 paid by Priya'); await h.tick(2600);
  await h.mic(); await h.say([['dinner 1500', true]]);
  assert.match(await h.page.locator('.listen').innerText(), /₹1,500/);
  await h.page.getByRole('button', { name: 'Done' }).click(); await h.tick(2600);
  await h.page.locator('#save').click(); await h.tick(1500);
  const [e] = Object.values((await h.state()).expenses);
  assert.deepEqual([e.desc, e.amount, Object.keys(e.paid).join()], ['Dinner', 150000, 'pri1']);
});
t('mic: a tip said after typing the amount is added once', { at: A }, async (h) => {
  await h.page.locator('#amt').fill('600'); await h.tick(300);
  await h.mic(); await h.say([['plus 50 tip', true]]);
  assert.match(await h.page.locator('.listen').innerText(), /₹650/);
  await h.page.getByRole('button', { name: 'Done' }).click(); await h.tick(2600);
  assert.match(await h.page.locator('#view').innerText(), /Amount\s+₹650/);
  await h.mic(); await h.say([['paid by Rahul', true]]); assert.match(await h.page.locator('.listen').innerText(), /₹650/);
  await h.page.getByRole('button', { name: 'Done' }).click(); await h.tick(2600);
  assert.equal(await val(h.page, '#amt'), '650');
});
for (const [how, steps] of [['before', ['smart', 'amt']], ['after', ['amt', 'smart']]]) for (const [words, paid] of [['paid by Rahul', { rah1: 60000 }], ['Rahul and Priya paid', { rah1: 30000, pri1: 30000 }]]) t(`add: "${words}" said ${how} the amount is typed by hand`, { at: A }, async (h) => {
  for (const s of steps) { await h.page.locator('#' + s).fill(s === 'amt' ? '600' : words); await h.tick(2600); }
  await h.page.locator('#save').click();
  const [e] = Object.values((await h.state()).expenses); assert.deepEqual([e?.paid, e?.amount], [paid, 60000]);
});
t('file: speaking to an itemised bill sets who had what and who paid, without commas', { at: A, net: true }, async (h) => {
  await pick(h, 'dinner'); await h.page.waitForSelector('#whohad', { timeout: 20000 });
  const done = async () => { await h.page.getByRole('button', { name: 'Done' }).click(); await h.tick(2600); await h.page.waitForTimeout(300); };
  await h.mic(); await h.say([['paneer Deepak dal me and Rahul paid by Rahul', true]]);
  assert.match(await h.page.locator('.listen').innerText(), /Paid by\s+Rahul/);
  if (process.env.SHOT) await h.page.screenshot({ path: path.join(process.env.SHOT, 'billmic.png') });
  await done();
  await h.mic(); await h.say([['no naan for Priya', true]]); await done();
  await h.page.locator('#save').click();
  let e; for (let i = 0; i < 20 && !e; i++) { await h.page.waitForTimeout(100); [e] = Object.values((await h.state()).expenses); }
  assert.deepEqual(e.items.map((i) => i.who.slice().sort()), [['dee1'], ['me1', 'rah1'], ['dee1', 'me1', 'rah1']]);
  assert.deepEqual([e.paid, e.amount, e.split.mode], [{ rah1: 84000 }, 84000, 'items']);
});
for (const [f, card] of [['dinner', '#whohad'], ['flight', '#tripcard']]) t(`file: a ${f} file added while editing points to Save changes`, { at: '#/e/e1/edit', net: true, expenses: { e1: exp('e1', { me1: 84000 }, { me1: 42000, pri1: 42000 }) } }, async (h) => {
  await pick(h, f); await h.page.locator('#scanbox .ask').waitFor({ timeout: 20000 }); await h.tick(500);
  const box = await h.page.locator('#scanbox').innerText(); assert.doesNotMatch(box, /tap Add/i);
  await h.page.locator('#save').click(); await h.page.waitForTimeout(800);
  const es = (await h.state()).expenses; assert.deepEqual([Object.keys(es), es.e1.amount, es.e1.paid], [['e1'], 84000, { me1: 84000 }]);
});
t('file: saying split equally drops the lines and shares the whole bill', { at: A, net: true }, async (h) => {
  await pick(h, 'dinner'); await h.page.waitForSelector('#whohad', { timeout: 20000 });
  await h.mic(); await h.say([['split equally', true]]); await h.page.getByRole('button', { name: 'Done' }).click(); await h.tick(2600);
  assert.equal(await h.page.locator('#whohad').count(), 0); assert.equal(await val(h.page, '#amt'), '840');
});
t('file: an ordinary bill picked after a ticket drops the ticket details', { at: A, net: true }, async (h) => {
  await pick(h, 'flight'); await h.page.waitForSelector('#tripcard', { timeout: 20000 });
  await pick(h, 'dinner'); await h.page.waitForSelector('#whohad', { timeout: 20000 });
  assert.equal(await h.page.locator('#tripcard').count(), 0); assert.equal(await h.page.locator('#amt').inputValue(), '840');
});
t('file: a dinner bill is Food, also after a ticket and after speaking, with its own name', { at: A, net: true }, async (h) => {
  const cat = () => h.page.locator('[data-cat][aria-pressed=true]').first().getAttribute('data-cat');
  await pick(h, 'flight'); await h.page.waitForSelector('#tripcard', { timeout: 20000 }); assert.equal(await cat(), 'travel');
  await pick(h, 'dinner'); await h.page.waitForSelector('#whohad', { timeout: 20000 }); assert.equal(await cat(), 'food'); assert.doesNotMatch(await val(h.page, '#desc'), /flight/i);
  await h.page.fill('#smart', 'split equally'); await h.tick(2600); assert.equal(await cat(), 'food');
});
t('file: a hotel screenshot is read by OCR', { at: A, net: true }, async (h) => { await pick(h, 'shot'); await checkHotel(h); });
t('file: a phone screenshot, mostly empty and with rupee signs, gives the real prices', { at: A, net: true }, async (h) => {
  const b64 = await h.page.evaluate(() => { const c = document.createElement('canvas'); c.width = 840; c.height = 1600; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 840, 1600); g.fillStyle = '#222'; g.font = '30px Helvetica, Arial'; [['The Beach Shack', ''], ['Veg Thali', '₹320'], ['Butter Naan', '₹120'], ['Gulab Jamun', '₹90'], ['Item total', '₹530'], ['Platform fee', '₹6'], ['Grand total', '₹536']].forEach(([a, b], i) => { g.textAlign = 'left'; g.fillText(a, 36, 70 + i * 52); g.textAlign = 'right'; g.fillText(b, 800, 70 + i * 52); }); return c.toDataURL('image/png').split(',')[1]; });
  await h.page.locator('#file').setInputFiles({ name: 'shot.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') }); await h.page.waitForSelector('[data-iamt="2"]', { timeout: 30000 });
  assert.equal(await val(h.page, '#amt'), '536'); assert.deepEqual(await h.page.locator('[data-iamt]').evaluateAll((l) => l.map((i) => i.value)), ['320', '120', '90']);
});
t('file: a scanned PDF without text is read by OCR', { at: A, net: true }, async (h) => { await pick(h, 'scanned'); await checkHotel(h); });
// Storage on the phone is full: the browser takes the photo, then aborts the write without an error event.
const full = (h, on) => h.page.evaluate((v) => {
  const P = IDBObjectStore.prototype; window.__put ||= P.put;
  P.put = v ? function (...a) { const r = window.__put.apply(this, a), tx = this.transaction; r.addEventListener('success', () => tx.abort()); return r; } : window.__put;
}, on);
const theOne = async (h) => Object.values((await h.state()).expenses).filter((e) => !e.deleted)[0];
const billShown = (h) => h.page.locator('#rimg img').waitFor({ timeout: 4000 });
t('file: with the phone storage full the expense is saved and it says the photo was not', { at: A, net: true }, async (h) => {
  await pick(h, 'dinner'); await h.page.locator('#scanbox img').waitFor({ timeout: 30000 }); await h.page.waitForTimeout(1500);
  await full(h, true); await h.page.locator('#save').click(); await h.page.waitForTimeout(500); await h.tick(1500);
  const e = await theOne(h); assert.ok(e, 'not saved'); assert.equal(e.receiptId ?? null, null);
  assert.match(await h.page.locator('body').innerText(), /photo could not be stored/);
});
t('file: a bill photo survives an edit, a failed replacement, and delete with undo', { at: A, net: true }, async (h) => {
  await pick(h, 'dinner'); await h.page.locator('#scanbox img').waitFor({ timeout: 30000 }); await h.page.waitForTimeout(1500);
  await h.page.locator('#save').click(); await h.page.waitForTimeout(300); await h.tick(1500);
  const { id, receiptId } = await theOne(h); assert.ok(receiptId);
  const open = async (to) => { await h.page.evaluate((x) => { location.hash = x; }, to); await h.tick(500); };
  await open('#/e/' + id); await billShown(h);
  await open(`#/e/${id}/edit`); await h.page.locator('#desc').fill('Big dinner'); await h.page.locator('#save').click(); await h.page.waitForTimeout(300); await h.tick(1000);
  assert.equal((await theOne(h)).receiptId, receiptId); await billShown(h);
  await open(`#/e/${id}/edit`); await pick(h, 'dinner'); await h.page.locator('#scanbox img').waitFor({ timeout: 30000 }); await h.page.waitForTimeout(1500);
  await full(h, true); await h.page.locator('#save').click(); await h.page.waitForTimeout(500); await h.tick(1500);
  assert.match(await h.page.locator('body').innerText(), /new photo could not be stored/);
  assert.equal((await theOne(h)).receiptId, receiptId, 'the old photo is lost'); await full(h, false); await open('#/'); await open('#/e/' + id); await billShown(h);
  await h.page.locator('[data-act=delExpense]').click(); await h.tick(400); const ok = h.page.locator('[data-ok]'); if (await ok.count()) await ok.click(); await h.tick(400);
  assert.equal(await theOne(h), undefined); await h.page.getByRole('button', { name: 'Undo' }).click(); await h.tick(400);
  await open('#/'); await open('#/e/' + id); await billShown(h);
});
const goTo = async (h, to) => { await h.page.evaluate((x) => { location.hash = x; }, to); await h.tick(500); await h.page.waitForTimeout(200); };
const saved = async (h) => { await h.page.locator('#save').click(); await h.page.locator('#save').waitFor({ state: 'detached', timeout: 15000 }); await h.page.waitForTimeout(400); await h.tick(1500); return theOne(h); };
const inStore = (h) => h.page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('hisaab', 1); r.onupgradeneeded = () => r.result.createObjectStore('receipts'); r.onsuccess = () => { const q = r.result.transaction('receipts').objectStore('receipts').getAllKeys(); q.onsuccess = () => { r.result.close(); ok(q.result); }; }; }));
const scanned = async (h, which = 'dinner') => { await pick(h, which); await h.page.locator('#keepf').waitFor({ timeout: 30000 }); await h.page.waitForTimeout(1200); await h.tick(300); };
t('file: with the tick off the expense is saved without the file', { at: A, net: true }, async (h) => {
  await scanned(h); assert.equal(await h.page.locator('#keepf').isChecked(), true);
  await h.page.locator('#keepf').uncheck(); await again(h); // the choice survives a reload too
  await h.page.locator('#keepf').waitFor(); assert.equal(await h.page.locator('#keepf').isChecked(), false);
  const e = await saved(h); assert.ok(e.amount > 0); assert.equal(e.receiptId ?? null, null); assert.deepEqual(await inStore(h), []);
});
t('file: group setting off keeps no new file, and old files stay', { at: A, net: true }, async (h) => {
  await scanned(h); const e = await saved(h); assert.ok(e.receiptId);
  await goTo(h, '#/g/g1'); await h.page.locator('[data-act=groupMenu]').click(); assert.equal(await h.page.locator('#gf').isChecked(), true);
  await h.page.locator('#gf').uncheck(); await h.tick(300);
  const g = (await h.state()).groups.g1; assert.equal(g.files, false); assert.ok(g.metaAt > 0);
  await h.page.reload(); await h.page.waitForSelector('#nav a'); await goTo(h, A);
  await pick(h, 'dinner'); await h.page.getByText('This group does not save files').waitFor({ timeout: 30000 }); await h.page.waitForTimeout(1000);
  await h.page.locator('#desc').fill('Second'); await saved(h);
  const all = Object.values((await h.state()).expenses); assert.equal(all.length, 2);
  assert.deepEqual(all.map((x) => !!x.receiptId).sort(), [false, true]); assert.deepEqual(await inStore(h), [e.receiptId]);
  await goTo(h, '#/e/' + e.id); await billShown(h);
});
t('file: a stopped scan does not promise to save a file the group does not keep', { at: A, net: true, group: { files: false, metaAt: T0 + 1 } }, async (h) => {
  await readerOff(h, /tesseract\.min\.js/, 'hangs'); await pick(h, 'shot'); await h.page.locator('#scanbox img').waitFor(); await h.tick(11000);
  await h.page.getByRole('button', { name: 'Stop' }).click(); await h.tick(300);
  const said = await h.page.locator('#scanbox').innerText(); assert.match(said, /Stopped/); assert.match(said, /not kept/); assert.doesNotMatch(said, /is saved/);
  await h.page.locator('#amt').fill('450'); await h.tick(300); const e = await saved(h); assert.equal(e.amount, 45000); assert.equal(e.receiptId ?? null, null);
});
t('file: edit can take the file off, change of mind keeps it', { at: A, net: true }, async (h) => {
  await scanned(h); const { id, receiptId } = await saved(h); const btn = h.page.locator('[data-act=fileOff]');
  await goTo(h, `#/e/${id}/edit`); await btn.click(); assert.match(await h.page.locator('#kept').innerText(), /removed when you save/); await h.page.waitForTimeout(300); await btn.click();
  let e = await saved(h); assert.equal(e.receiptId, receiptId); assert.equal(e.picOff, undefined); await goTo(h, `#/e/${id}`); await billShown(h);
  await goTo(h, `#/e/${id}/edit`); await btn.click(); e = await saved(h);
  assert.deepEqual([e.receiptId ?? null, e.picOff], [null, receiptId]); assert.equal(await h.page.locator('#rimg').count(), 0); assert.deepEqual(await inStore(h), []);
  await goTo(h, `#/e/${id}/edit`); assert.equal(await btn.count(), 0);
});
t('file: a file taken off on one phone goes away on this one', { at: '#/groups', live: true, group: { live: { key: 'k'.repeat(24), map: {}, admin: true } }, expenses: { e1: { ...exp('e1', { me1: 9000 }, { me1: 4500, dee1: 4500 }), receiptId: 'photo1' } }, remote: { name: 'Goa', nameAt: T0, members: ['me1', 'dee1', 'pri1', 'rah1'], people: {}, comments: {}, meta: null, expenses: { e1: { ...exp('e1', { me1: 9000 }, { me1: 4500, dee1: 4500 }), picOff: 'photo1' } } } }, async (h) => {
  await goTo(h, '#/g/g1'); await h.page.waitForTimeout(500); await h.tick(3000);
  const e = (await h.state()).expenses.e1; assert.deepEqual([e.receiptId ?? null, e.picOff], [null, 'photo1']);
  assert.deepEqual([h.server.data.expenses.e1.receiptId ?? null, h.server.data.expenses.e1.picOff], [null, 'photo1']);
});
t('file: a friend\'s bill that cannot be loaded says why, and Try again shows it', { at: '#/groups', live: true, group: { live: { key: 'k'.repeat(24), map: {}, admin: true } }, expenses: { e1: { ...exp('e1', { me1: 9000 }, { me1: 4500, dee1: 4500 }), receiptId: 'photo1' } } }, async (h) => {
  let how = 'down'; const jpg = await readFile(path.join(ROOT, 'assets/sample-bill.jpg')), cors = { 'Access-Control-Allow-Origin': '*' };
  await h.page.context().route(/\/photo\//, (r) => (how === 'down' ? r.abort() : how === 'none' ? r.fulfill({ status: 404, json: {}, headers: cors }) : r.fulfill({ body: jpg, contentType: 'image/jpeg', headers: cors })));
  const said = () => h.page.locator('#rimg').innerText(), again = h.page.locator('#rimg button');
  await until(h, () => false, 500, 6); // the first sync is over, so the page is not drawn again
  await goTo(h, '#/e/e1'); await again.waitFor(); assert.match(await said(), /could not be loaded/i); assert.doesNotMatch(await said(), /not reached the group/);
  how = 'none'; await again.click(); await h.page.waitForTimeout(300); await h.tick(300); assert.match(await said(), /not reached the group/);
  how = 'there'; await again.click(); await billShown(h);
});
t('file: every page of a PDF is kept', { at: A, net: true }, async (h) => {
  await scanned(h, 'pages'); const e = await saved(h); await goTo(h, '#/e/' + e.id); await billShown(h);
  const [w, tall, ink] = await h.page.evaluate(async () => {
    const i = document.querySelector('#rimg img'); await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const g = c.getContext('2d'); g.drawImage(i, 0, 0);
    const dark = (from, to) => { const d = g.getImageData(0, Math.round(from * c.height), c.width, Math.round((to - from) * c.height)).data; let n = 0; for (let k = 0; k < d.length; k += 4) if (d[k] < 90) n++; return n; };
    return [c.width, c.height, [dark(0, 0.5), dark(0.5, 1)]];
  });
  assert.ok(tall > w * 2, `${w}x${tall}`); assert.ok(ink[0] > 500 && ink[1] > 200, 'ink per page ' + ink);
  if (process.env.SHOT) await h.page.screenshot({ path: path.join(process.env.SHOT, 'pages.png'), fullPage: true });
});
for (const [name, hops] of [['away and straight back', ['#/', '#/e/e1']], ['through three pages fast', ['#/people', '#/g/g1', '#/settings', '#/e/e1']]]) t(`pages: ${name} ends on the page in the address`, { at: '#/e/e1', expenses: { e1: exp('e1', { me1: 9000 }, { me1: 4500, dee1: 4500 }) } }, async (h) => {
  for (const gap of [0, 5, 20]) {
    // The next hop starts as soon as the page has seen the one before it.
    await h.page.evaluate(async (list) => { for (const to of list) { const seen = new Promise((ok) => addEventListener('hashchange', ok, { once: true })); location.hash = to; await seen; } }, hops);
    if (gap) await h.page.waitForTimeout(gap);
    await h.page.waitForTimeout(700); await h.tick(700);
    assert.ok(await h.page.locator('[data-act=delExpense]').count(), `address ${h.page.url().split('#')[1]}, screen ${(await h.page.locator('#view').innerText()).slice(0, 40)}`);
  }
});
const again = async (h) => { await h.page.reload(); await h.page.waitForSelector('#smart'); await h.page.waitForTimeout(400); await h.tick(400); };
const inSlot = (h) => h.page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('hisaab', 1); r.onupgradeneeded = () => r.transaction.abort(); r.onerror = () => ok(false); r.onsuccess = () => { const q = r.result.transaction('receipts').objectStore('receipts').getKey('draft'); q.onsuccess = () => ok(!!q.result); }; }));
t('file: an unsaved bill comes back with its photo after a reload, and the photo is saved with it', { at: A, net: true }, async (h) => {
  await pick(h, 'dinner'); await h.page.locator('#scanbox img').waitFor({ timeout: 30000 }); await h.page.waitForTimeout(1500); await h.tick(500);
  const amt = await val(h.page, '#amt'); assert.ok(+amt); await again(h);
  assert.equal(await val(h.page, '#amt'), amt); await h.page.locator('#scanbox img').waitFor({ timeout: 4000 });
  await h.page.locator('#save').click(); await h.page.waitForTimeout(400); await h.tick(1000);
  const e = await theOne(h); assert.ok(e.receiptId); assert.equal(await inSlot(h), false);
  await h.page.evaluate((id) => { location.hash = '#/e/' + id; }, e.id); await h.tick(500); await billShown(h);
});
t('file: closed while the bill was being read, the photo is back and Read it fills the bill', { at: A, net: true }, async (h) => {
  const re = /tesseract\.min\.js/; await readerOff(h, re, 'hangs'); await pick(h, 'shot'); await h.page.locator('#scanbox img').waitFor(); await h.page.waitForTimeout(400);
  await h.page.context().unroute(re); await again(h); await h.page.locator('#scanbox img').waitFor({ timeout: 4000 });
  await h.page.getByRole('button', { name: 'Read it' }).click(); await checkHotel(h);
});
t('file: a discarded bill leaves no photo behind for the next expense', { at: A, net: true }, async (h) => {
  await pick(h, 'dinner'); await h.page.locator('#scanbox img').waitFor({ timeout: 30000 }); await h.page.waitForTimeout(1500); await h.tick(500); await again(h);
  await h.page.getByRole('button', { name: 'Discard' }).click(); await h.page.waitForTimeout(300); await h.tick(500);
  assert.equal(await h.page.locator('#scanbox img').count(), 0); assert.equal(await inSlot(h), false);
  await h.page.locator('#smart').fill('cab 300'); await h.tick(2600); await again(h); assert.equal(await h.page.locator('#scanbox img').count(), 0);
});
// The readers are downloaded when first needed.
const box = (h) => h.page.locator('#scanbox').innerText();
const readerOff = (h, re, how) => h.page.context().route(re, (r) => (how === 'fails' ? r.abort() : new Promise(() => {})));
for (const [what, re, file] of [['engine', /worker\.min\.js|tesseract-core/, 'shot'], ['language', /traineddata/, 'shot'], ['PDF reader', /pdfjs-dist/, 'hotel']]) t(`file: when the ${what} cannot be downloaded it says so, and Try again reads the bill`, { at: A, net: true, noise: /importScripts|Failed to fetch/ }, async (h) => {
  await readerOff(h, re, 'fails'); await pick(h, file);
  await h.page.getByRole('button', { name: 'Try again' }).waitFor({ timeout: 40000 }); assert.match(await box(h), /Check your connection/);
  await h.page.context().unroute(re); await h.page.getByRole('button', { name: 'Try again' }).click(); await checkHotel(h);
});
t('file: a download that hangs says slow internet, Stop frees the form, Try again reads the bill', { at: A, net: true }, async (h) => {
  const re = /tesseract\.min\.js/;
  await readerOff(h, re, 'hangs'); await pick(h, 'shot'); await h.page.waitForTimeout(800);
  assert.doesNotMatch(await box(h), /Slow internet/); await h.tick(10500); assert.match(await box(h), /Slow internet/);
  await h.page.getByRole('button', { name: 'Stop' }).click(); assert.match(await box(h), /Stopped\. Type the bill below\./); await h.tick(300); // a second tap within 250 ms is ignored
  await h.page.context().unroute(re); await h.page.getByRole('button', { name: 'Try again' }).click(); await checkHotel(h);
});
t('file: a broken PDF says so and leaves the form usable', { at: A, net: true }, async (h) => {
  await pick(h, 'broken'); await h.page.waitForSelector('text=could not be opened', { timeout: 20000 });
  await h.page.locator('#amt').fill('50'); await h.page.locator('#save').click(); await h.page.waitForSelector('#nav a');
});
t('file: with Flights and stays off, a hotel PDF is an ordinary bill', { at: A, net: true, settings: { flags: { telemetry: false, bookings: false } } }, async (h) => {
  await pick(h, 'hotel'); await h.page.waitForSelector('#whohad', { timeout: 20000 });
  assert.equal(await h.page.locator('#tripcard').count(), 0); assert.equal(await val(h.page, '#amt'), '118295');
});
t('file: shared from another app, it opens on the add screen', { net: true, sw: true }, async (h) => {
  // The app registers its worker on https only; the test server is plain http.
  await h.page.evaluate(async () => { await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; });
  await h.page.reload({ waitUntil: 'domcontentloaded' }); await h.page.waitForSelector('#view *');
  assert.equal(await h.page.evaluate(() => !!navigator.serviceWorker.controller), true);
  // A form POST is a page navigation, like the one Android makes for a share.
  // It starts outside the app, because the app's own pages may not submit forms.
  await h.page.goto('about:blank');
  await h.page.evaluate(([b64, action]) => {
    const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'ticket.pdf', { type: 'application/pdf' }));
    const f = Object.assign(document.createElement('form'), { method: 'POST', action, enctype: 'multipart/form-data' }), i = Object.assign(document.createElement('input'), { type: 'file', name: 'file' });
    i.files = d.files; f.append(i); document.body.append(f); f.submit();
  }, [files.flight.buffer.toString('base64'), base + 'share']);
  await h.page.waitForSelector('#tripcard', { timeout: 20000 });
  assert.equal(await val(h.page, '#amt'), '21546');
});

// ---------- trip helpers and switches ----------
const now = Date.now();
t('trip: warns when a friend added the same amount already', { at: A, expenses: { e1: { ...exp('e1', { dee1: 120000 }, { me1: 60000, dee1: 60000 }), date: now, by: 'dee1' } } }, async (h) => {
  await h.page.locator('#amt').fill('1200');
  assert.match(await h.page.locator('#twin').innerText(), /Deepak added Lunch/);
  await h.page.locator('#amt').fill('1300'); assert.equal((await h.page.locator('#twin').innerText()).trim(), '');
});
t('trip: shows whose turn it is, and the switch hides it', { expenses: { e1: exp('e1', { me1: 120000 }, { me1: 60000, dee1: 60000 }) } }, async (h) => {
  assert.match(await h.page.locator('#view').innerText(), /Deepak's turn to pay next/);
  await h.page.goto(base + '#/settings'); await h.page.locator('[data-fg="Trips and groups"] summary').click(); await h.page.locator('[data-flag=nextPayer]').click();
  assert.equal(await h.page.locator('[data-fg="Trips and groups"]').getAttribute('open'), '', 'group stays unfolded');
  await h.page.goto(base + '#/g/g1'); await h.page.waitForSelector('[data-mic]');
  assert.doesNotMatch(await h.page.locator('#view').innerText(), /turn to pay/);
});
t('trip: Simple hides the extras, Everything brings them back', { at: '#/settings' }, async (h) => {
  await h.page.locator('[data-p=simple]').click(); await h.page.waitForSelector('[data-p=simple][aria-selected=true]'); assert.equal(await h.page.locator('#nav a').count(), 5); assert.equal(await h.page.locator('#nav a[href="#/search"]').count(), 1);
  await h.page.waitForTimeout(300); await h.page.locator('[data-p=all]').click(); await h.page.waitForSelector('[data-p=all][aria-selected=true]'); assert.equal(await h.page.locator('#nav a').count(), 5);
  assert.equal((await h.state()).settings.flags.telemetry, false, 'the stats choice is not touched');
});

const backupFile = { v: 1, me: 'x1', lastGroup: 'gx', comments: {}, history: {}, people: { x1: person('x1', 'Himi') }, groups: { gx: { id: 'gx', name: 'Kerala', members: ['x1'], createdAt: T0 } }, expenses: {}, settings: { theme: 'dark', cur: '₹' }, exportedAt: T0 };
const restore = async (h, data) => { await h.page.locator('#restore').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(typeof data === 'string' ? data : JSON.stringify(data)) }); await h.page.waitForTimeout(300); await h.tick(400); };
t('backup: a restore that does not fit says so and keeps what was on the phone', { at: '#/settings', expenses: { e1: exp('e1', { me1: 9000 }, { me1: 9000 }) } }, async (h) => {
  await h.page.evaluate(() => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'hisaab:v1' && v.includes('Kerala')) throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); }; });
  await restore(h, backupFile); await h.page.getByRole('button', { name: 'Restore', exact: true }).click(); await h.page.waitForTimeout(300); await h.tick(600);
  assert.match(await h.page.locator('body').innerText(), /does not fit on this phone/); assert.doesNotMatch(await h.page.locator('body').innerText(), /Kerala/);
  await h.page.locator('body').click(); await h.page.reload(); await h.page.waitForSelector('#nav a'); assert.ok((await h.state()).expenses.e1);
});
t('backup: a file with broken parts is refused and changes nothing', { at: '#/settings', expenses: { e1: exp('e1', { me1: 9000 }, { me1: 9000 }) } }, async (h) => {
  for (const bad of ['', '[]', 'null', '{"v":1}', JSON.stringify({ ...backupFile, groups: null }), JSON.stringify({ ...backupFile, me: null }), JSON.stringify({ ...backupFile, expenses: [] })]) {
    await restore(h, bad); assert.equal(await h.page.getByRole('button', { name: 'Restore', exact: true }).count(), 0, 'offered: ' + bad.slice(0, 60));
  }
  assert.ok((await h.state()).expenses.e1);
});
t('backup: without the photo store the file still downloads, and says photos are missing', { at: '#/settings', expenses: { e1: { ...exp('e1', { me1: 9000 }, { me1: 9000 }), receiptId: 'r1abcd' } } }, async (h) => {
  await h.page.evaluate(() => { IDBFactory.prototype.open = function () { throw new DOMException('no', 'InvalidStateError'); }; });
  const [d] = await Promise.all([h.page.waitForEvent('download', { timeout: 5000 }), h.page.locator('[data-act=export]').first().click()]);
  assert.ok(JSON.parse(readFileSync(await d.path())).expenses.e1); await h.tick(300);
  assert.match(await h.page.locator('body').innerText(), /1 bill photo could not be added/);
});
const monthly = (over = {}) => ({ e1: { ...exp('e1', { me1: 90000 }, { me1: 45000, dee1: 45000 }), desc: 'Rent', split: { mode: 'equal', parts: { me1: 1, dee1: 1 } }, repeat: { every: 'month' }, date: Date.now() - 70 * DAY, ...over } });
for (const [state, group, adds] of [['deleted', { deleted: true }, 0], ['archived', { archived: true }, 0], ['open', {}, 2]]) t(`groups: a repeating expense in ${state === 'open' ? 'an' : state === 'archived' ? 'an' : 'a'} ${state} group ${adds ? 'is added when due' : 'adds nothing and says nothing'}`, { at: '#/', group, expenses: monthly() }, async (h) => {
  await h.tick(1500); assert.equal(Object.keys((await h.state()).expenses).length, 1 + adds);
  if (!adds) assert.doesNotMatch(await h.page.locator('body').innerText(), /repeat/i);
});
t('groups: a rename on a phone with a slow clock is still the latest', { at: '#/g/g1', group: { nameAt: Date.now() + 9e8 } }, async (h) => {
  const was = (await h.state()).groups.g1.nameAt;
  await h.page.locator('[data-act=groupMenu]').click(); await h.page.fill('#rn [name=n]', 'Goa 2027'); await h.page.locator('#rn button').click(); await h.tick(300);
  const g = (await h.state()).groups.g1; assert.equal(g.name, 'Goa 2027'); assert.equal(g.nameAt, was + 1);
});
t('groups: removing the sample trip removes its people too, but not the ones you use', { at: '#/people' }, async (h) => {
  const people = async () => Object.values((await h.state()).people).filter((p) => !p.deleted).map((p) => p.name).sort().join();
  const before = await people();
  await h.page.evaluate(() => { location.hash = '#/demo'; }); await h.tick(800); const during = await people();
  await h.page.locator('[data-act=delSample]').click(); await h.tick(500); assert.equal(await people(), before, 'with the sample: ' + during);
  await h.page.getByRole('button', { name: 'Undo' }).click(); await h.tick(300); assert.equal(await people(), during, 'after Undo');
});
t('groups: someone from the sample trip who is in a real group stays', { at: '#/people', bare: true }, async (h) => {
  await h.page.evaluate(() => { location.hash = '#/demo'; }); await h.tick(800);
  await h.page.evaluate(async () => { const S = await import('/js/store.js'); S.addGroup('Flat', [Object.values(S.state.people).find((p) => p.name === 'Priya').id]); }); await h.tick(300);
  await h.page.locator('[data-act=delSample]').click(); await h.tick(500);
  assert.deepEqual(Object.values((await h.state()).people).filter((p) => !p.deleted).map((p) => p.name).sort(), ['Namit', 'Priya']);
  await h.page.getByRole('button', { name: 'Undo' }).click(); await h.tick(300); assert.equal(Object.values((await h.state()).people).filter((p) => !p.deleted).length, 4);
});
t('groups: the sample trip on a new phone leaves nobody behind', { at: '#/people', bare: true }, async (h) => {
  await h.page.evaluate(() => { location.hash = '#/demo'; }); await h.tick(800); await h.page.locator('[data-act=delSample]').click(); await h.tick(500);
  assert.equal(Object.values((await h.state()).people).filter((p) => !p.deleted).length, 1);
});
// A group packed into a link by one person, opened by another on their own phone.
const T1 = 1700000100000;
// Deepak owes ₹100 in Flat and $50 in Goa; `dollar` keeps only the $ one.
const NOON = new Date().setHours(12, 0, 0, 0), budget = (from, to) => ({ at: '#/g/g1', group: { budget: 100000, start: NOON + from * DAY, end: NOON + to * DAY }, expenses: { e1: exp('e1', { me1: 40000 }, { me1: 20000, dee1: 20000 }) } });
t('groups: on the last day the budget says last day, not trip over', budget(-3, 0), async (h) => {
  const s = await h.page.locator('.budget').innerText(); assert.match(s, /last day/); assert.doesNotMatch(s, /trip over/);
});
t('groups: before the trip the budget does not call bookings a daily spend', budget(3, 7), async (h) => {
  const s = await h.page.locator('.budget').innerText(); assert.match(s, /for 5 days/); assert.doesNotMatch(s, /so far/);
});
const ago = (id, days, paise, extra = {}) => ({ [id]: { ...exp(id, { me1: paise }, { me1: paise / 2, dee1: paise / 2 }), date: NOON - days * DAY, ...extra } });
const card = (h, name) => h.page.locator('.stat-grid .card', { hasText: name }).innerText();
t('insights: a trip that ended keeps its spend per day', { at: '#/g/g1/insights', expenses: { ...ago('a', 63, 200000), ...ago('b', 60, 200000) } }, async (h) => {
  assert.match(await card(h, 'Per day'), /₹1,000/);
});
t('insights: a trip from last year still has its chart', { at: '#/g/g1/insights', expenses: ago('a', 400, 200000) }, async (h) => {
  const s = await h.page.locator('#view').innerText(); assert.match(s, /6 months to/i); assert.match(await h.page.locator('.cols').innerText(), /2,000/); assert.match(await card(h, 'This month'), /₹0/);
});
t('insights: someone who left is still in Paid vs share', { at: '#/g/g1/insights', group: { removed: ['dee1'], members: ['me1', 'pri1'] }, expenses: ago('a', 0, 200000) }, async (h) => {
  assert.match(await h.page.locator('#view').innerText(), /Deepak[\s\S]*share ₹1,000/);
});
t('insights: "This month" still knows the month before it', { at: '#/stats?r=month', expenses: { ...ago('a', 0, 200000), ...ago('b', new Date().getDate() + 2, 400000) } }, async (h) => {
  const s = await card(h, 'This month'); assert.match(s, /₹1,000/); assert.match(s, /50% vs last/); assert.match(await h.page.locator('.cols').innerText(), /2,000/);
});
t('insights: 3 months counts from the first expense when that is later', { at: '#/stats?r=3m', expenses: { ...ago('a', 4, 200000), ...ago('b', 0, 300000) } }, async (h) => {
  assert.match(await card(h, 'Per day'), /₹500/); if (process.env.SHOT) await h.page.screenshot({ path: process.env.SHOT, fullPage: true });
});
t('insights: groups in another currency are named, not left out silently', { at: '#/stats', group: { cur: '$' }, groups: { g2: { id: 'g2', name: 'Flat', members: ['me1', 'dee1'], createdAt: T0, simplify: true, hue: 90 } }, expenses: { ...ago('a', 0, 200000), ...ago('b', 0, 600000, { gid: 'g2' }) } }, async (h) => {
  assert.match(await h.page.locator('#view').innerText(), /Groups in \$ are not in it/); assert.match(await card(h, 'Your share'), /₹3,000/);
});
const iOwe = (cur) => ({ at: '#/g/g1/balances', group: { cur }, upi: 1, expenses: { e1: exp('e1', { pri1: 10000 }, { me1: 5000, pri1: 5000 }) } });
const withUpi = async (h) => { await h.page.evaluate(() => { const s = JSON.parse(localStorage['hisaab:v1']); s.people.pri1.upi = 'priya@upi'; localStorage['hisaab:v1'] = JSON.stringify(s); }); await h.page.reload(); await h.page.waitForSelector('[data-act=settle]'); return h.page.locator('a[href^="upi:"]').count(); };
t('money: UPI is offered for a debt in rupees', iOwe('₹'), async (h) => assert.equal(await withUpi(h), 1));
t('money: UPI is not offered for a debt in dollars', iOwe('$'), async (h) => assert.equal(await withUpi(h), 0));
t('people: a reminder sent from the group counts as reminded', { at: '#/g/g1/balances', expenses: { e1: exp('e1', { me1: 10000 }, { me1: 5000, dee1: 5000 }) } }, async (h) => {
  await h.page.evaluate(() => { navigator.share = async (x) => { window.sent = x.text; }; });
  await h.page.locator('[data-act=remind]').click(); await h.tick(300);
  assert.match(await h.page.evaluate(() => window.sent), /you owe me ₹50 for/); assert.ok((await h.state()).settings.reminded.dee1 > 0);
});
t('groups: names typed for a new group become separate people, and it says who before', { at: '#/groups' }, async (h) => {
  await h.page.locator('#view [data-act=newGroup]').first().click(); await h.page.fill('#ng [name=n]', 'Diu');
  await h.page.fill('#ng [name=add]', 'Amit Sneha Karan'); await h.page.locator('#ngn', { hasText: 'one person. Put commas' }).waitFor();
  await h.page.fill('#ng [name=add]', 'me, Amit and Sneha'); await h.page.locator('#ngn', { hasText: 'Adds 2 people: Amit, Sneha' }).waitFor();
  await h.page.click('#ng [type=submit]'); await h.tick(300);
  const s = await h.state(), g = Object.values(s.groups).find((x) => x.name === 'Diu'); assert.deepEqual(g.members.map((id) => s.people[id].name), [s.people.me1.name, 'Amit', 'Sneha']);
});
t('people: "Amit & Sneha" on the People tab adds two', { at: M }, async (h) => {
  await h.page.fill('#addm [name=n]', 'Amit & Sneha'); await h.page.click('#addm [type=submit]'); await h.tick(300);
  const s = await h.state(); assert.deepEqual(s.groups.g1.members.slice(-2).map((id) => s.people[id].name), ['Amit', 'Sneha']);
});
const addSaying = async (h, text) => { await h.page.fill('#smart', text); await h.tick(2600); await h.page.click('#save'); await h.page.locator('.toast button', { hasText: 'Undo' }).click(); await h.tick(300); return h.state(); };
t('add: Undo takes back the new person too', { at: '#/add?g=g1' }, async (h) => {
  const s = await addSaying(h, 'dinner 900 with Zoya'), zoya = Object.values(s.people).find((p) => p.name === 'Zoya');
  assert.equal(Object.values(s.expenses).filter((e) => !e.deleted).length, 0);
  assert.ok(zoya.deleted, 'still in People'); assert.ok(s.groups.g1.removed.includes(zoya.id), 'still in the group');
  await h.page.evaluate(() => { location.hash = '#/add?g=g1'; }); await h.page.waitForSelector('#smart'); await h.page.fill('#smart', 'dinner 900 with Zoya'); await h.tick(2600); await h.page.click('#save'); await h.tick(300);
  const n = await h.state(), again = Object.values(n.people).find((p) => p.name === 'Zoya' && !p.deleted); assert.ok(n.groups.g1.members.includes(again.id) && !(n.groups.g1.removed || []).includes(again.id), 'added once more he is there');
});
t('add: Undo keeps people who were there before', { at: '#/add?g=g1' }, async (h) => {
  const s = await addSaying(h, 'dinner 900 with Deepak'); assert.ok(!s.people.dee1.deleted && s.groups.g1.members.includes('dee1') && !(s.groups.g1.removed || []).includes('dee1'));
});
t('add: Undo of a monthly expense takes back the months it filled in', { at: '#/add?g=g1' }, async (h) => {
  await h.page.fill('#smart', 'rent 900 every month'); await h.tick(2600);
  if (!(await h.page.locator('#dt').isVisible())) await h.page.locator('details.more summary').click();
  await h.page.locator('#dt').fill(new Date(Date.now() - 95 * DAY).toISOString().slice(0, 10));
  await h.page.click('#save'); await h.tick(600); await h.page.waitForTimeout(200);
  assert.ok(Object.values((await h.state()).expenses).length > 2);
  await h.page.locator('.toast button', { hasText: 'Undo' }).click(); await h.tick(300);
  assert.equal(Object.values((await h.state()).expenses).filter((e) => !e.deleted).length, 0);
});
t('edit: saving an expense that was deleted meanwhile brings it back and says so', { at: '#/e/e1/edit', expenses: { e1: exp('e1', { me1: 10000 }, { me1: 5000, dee1: 5000 }) } }, async (h) => {
  await h.page.waitForSelector('#save'); await h.page.evaluate(async () => { const S = await import('/js/store.js'); S.softDelete('e1'); });
  await h.page.click('#save'); await h.tick(300);
  assert.ok(!(await h.state()).expenses.e1.deleted); assert.match(await h.page.locator('.toast').innerText(), /had been deleted/);
});
// Deepak is here twice: dee1 in Goa and dee2 in Diu.
const twice = (at, more = {}) => ({ at, groups: { g2: { id: 'g2', name: 'Diu', members: ['me1', 'dee2'], createdAt: T0, simplify: true, hue: 90 } }, expenses: { a1: exp('a1', { me1: 10000 }, { me1: 5000, dee1: 5000 }), a2: { ...exp('a2', { me1: 6000 }, { me1: 3000, dee2: 3000 }), gid: 'g2' } }, ...more });
const addDee2 = async (h, o = {}, at = '') => { await h.page.evaluate((x) => { const s = JSON.parse(localStorage['hisaab:v1']); s.people.dee2 = { ...s.people.dee1, id: 'dee2', phone: '9876543210', ...x }; localStorage['hisaab:v1'] = JSON.stringify(s); }, o); if (at) await h.page.evaluate((a) => { history.replaceState(null, '', a); }, at); await h.page.reload(); await h.page.waitForSelector('.hero, #smart'); };
const heroText = (h) => h.page.locator('.hero').innerText();
t('same person: one row and one total after saying yes, and back with Undo', twice('#/p/dee1'), async (h) => {
  await addDee2(h); assert.match(await heroText(h), /₹50\b/); assert.match(await h.page.locator('#view').innerText(), /another Deepak in Diu/);
  await h.page.getByRole('button', { name: 'Yes, same' }).click(); await h.tick(300); assert.match(await heroText(h), /₹80\b/);
  const s = await h.state(); assert.deepEqual([s.expenses.a2.owed, s.groups.g2.members], [{ me1: 3000, dee2: 3000 }, ['me1', 'dee2']]); // the groups keep their ids
  await h.page.evaluate(() => { location.hash = '#/people'; }); await h.page.waitForSelector('#view .prow'); assert.equal(await h.page.locator('#view .prow', { hasText: 'Deepak' }).count(), 1);
  await h.page.locator('.toast button', { hasText: 'Undo' }).click(); await h.tick(300); assert.equal(await h.page.locator('#view .prow', { hasText: 'Deepak' }).count(), 2);
});
t('same person: settling in full pays each group to the id it knows', twice('#/p/dee1'), async (h) => {
  await addDee2(h, { same: 'dee1' }, '#/p/dee2'); await h.page.locator('[data-act=settleAll]').click(); await h.page.locator('.sheet [data-ok]').click(); await h.tick(300);
  const pays = Object.values((await h.state()).expenses).filter((e) => e.kind === 'settle').map((e) => [e.gid, Object.entries(e.paid)[0]]).sort();
  assert.deepEqual(pays, [['g1', ['dee1', 5000]], ['g2', ['dee2', 3000]]]); assert.match(await heroText(h), /All square/);
});
t('same person: a payment follows the group picked', twice('#/p/dee1'), async (h) => {
  await addDee2(h, { same: 'dee1' }); await h.page.locator('[data-act=payPerson]').click(); await h.page.selectOption('#pg', 'g2');
  await h.page.fill('#sa', '30'); await h.page.locator('#ok').click(); await h.tick(300);
  const [p] = Object.values((await h.state()).expenses).filter((e) => e.kind === 'settle'); assert.deepEqual([p.gid, p.paid, p.owed], ['g2', { dee2: 3000 }, { me1: 3000 }]);
});
t('same person: the mic hears the one in the group, without asking', twice('#/add?g=g2'), async (h) => {
  await addDee2(h, { same: 'dee1' }); await h.page.waitForSelector('#smart'); await h.page.fill('#smart', 'cab 500 paid by Deepak'); await h.tick(2600); await h.page.click('#save'); await h.tick(300);
  const s = await h.state(), c = Object.values(s.expenses).find((e) => e.amount === 50000); assert.deepEqual([c.paid, s.groups.g2.members], [{ dee2: 50000 }, ['me1', 'dee2']]);
});
t('same person: No is remembered, and two in one group are never asked about', twice('#/p/dee1'), async (h) => {
  await addDee2(h); await h.page.getByRole('button', { name: 'No', exact: true }).click(); await h.tick(300); assert.doesNotMatch(await h.page.locator('#view').innerText(), /another Deepak/);
  await h.page.evaluate(() => { const s = JSON.parse(localStorage['hisaab:v1']); delete s.people.dee1.notSame; s.groups.g1.members.push('dee2'); localStorage['hisaab:v1'] = JSON.stringify(s); }); await h.page.reload(); await h.page.waitForSelector('.hero'); assert.doesNotMatch(await h.page.locator('#view').innerText(), /another Deepak/);
});
t('same person: deleting takes both records away, and Undo brings both back', twice('#/p/dee1', { expenses: {} }), async (h) => {
  await addDee2(h, { same: 'dee1' }); await h.page.locator('[data-act=editPerson]').first().click(); await h.page.locator('[data-del]').click(); await h.page.locator('.sheet [data-ok]').click(); await h.page.waitForSelector('#view .prow, #view .empty'); await h.tick(300);
  assert.equal(await h.page.locator('#view .prow', { hasText: 'Deepak' }).count(), 0); assert.deepEqual((await h.state()).groups.g2.removed, ['dee2']);
  await h.page.locator('.toast button', { hasText: 'Undo' }).click(); await h.tick(300); assert.equal(await h.page.locator('#view .prow', { hasText: 'Deepak' }).count(), 1);
  const s = await h.state(); assert.deepEqual([s.groups.g2.removed, s.people.dee2.deleted, s.people.dee2.same], [[], false, 'dee1']);
});
t('same person: money open in the other group stops the delete', twice('#/p/dee1', { expenses: { a2: { ...exp('a2', { me1: 6000 }, { me1: 3000, dee2: 3000 }), gid: 'g2' } } }), async (h) => {
  await addDee2(h, { same: 'dee1' }); await h.page.locator('[data-act=editPerson]').first().click(); await h.page.locator('[data-del]').click();
  assert.match(await h.page.locator('.sheet').last().innerText(), /Settle up with Deepak first[\s\S]*₹30[\s\S]*Diu/);
});
t('same person: the edit page shows the number and UPI of either record, and can clear them', twice('#/p/dee1'), async (h) => {
  await addDee2(h, { same: 'dee1', upi: 'dee@okaxis' }); const edit = async () => { await h.page.locator('[data-act=editPerson]').first().click(); await h.page.waitForSelector('#pf'); }, val = (n) => h.page.inputValue(`#pf [name=${n}]`), save = async () => { await h.page.locator('#pf [type=submit]').click(); await h.tick(300); };
  await edit(); assert.deepEqual([await val('phone'), await val('upi')], ['9876543210', 'dee@okaxis']);
  const was = (await h.state()).people; await h.page.fill('#pf [name=name]', 'Deepak K'); await save(); let p = (await h.state()).people;
  assert.deepEqual([p.dee1.name, p.dee2], ['Deepak K', was.dee2]); // a new name leaves the other record alone
  await edit(); await h.page.fill('#pf [name=phone]', ''); await h.page.fill('#pf [name=upi]', 'new@okaxis'); await save(); p = (await h.state()).people;
  assert.deepEqual([p.dee1.phone, p.dee2.phone, p.dee1.upi, p.dee2.upi], ['', '', 'new@okaxis', 'new@okaxis']); assert.doesNotMatch(await heroText(h), /9876543210/);
});
t('same person: Pay via UPI in a group uses the UPI ID saved on the other record', twice('#/p/dee1', { expenses: { a1: exp('a1', { dee1: 10000 }, { me1: 5000, dee1: 5000 }) } }), async (h) => {
  await addDee2(h, { same: 'dee1', upi: 'dee@okaxis' }, '#/p/dee1'); await h.page.evaluate(() => { location.hash = '#/g/g1/balances'; });
  const link = h.page.locator('#view a[href^="upi:"]', { hasText: 'Pay via UPI' }); await link.waitFor(); assert.match(await link.getAttribute('href'), /pa=dee(@|%40)okaxis.*am=50(\.00)?\b/);
});
t('same person: Separate them brings two rows back', twice('#/p/dee1'), async (h) => {
  await addDee2(h, { same: 'dee1' }); await h.page.getByRole('button', { name: 'Separate them' }).click(); await h.tick(300); assert.match(await heroText(h), /₹50\b/);
  if (process.env.SHOT) { await h.page.evaluate(() => { const s = JSON.parse(localStorage['hisaab:v1']); delete s.people.dee1.notSame; localStorage['hisaab:v1'] = JSON.stringify(s); }); await h.page.reload(); await h.page.waitForSelector('.hero'); await h.page.waitForTimeout(900); await h.page.screenshot({ path: process.env.SHOT }); }
});
const twoCur = (dollar) => ({ group: { cur: '$' }, groups: { g2: { id: 'g2', name: 'Flat', members: ['me1', 'dee1'], createdAt: T0, simplify: true, hue: 90 } }, expenses: { e1: exp('e1', { me1: 10000 }, { me1: 5000, dee1: 5000 }), ...(dollar ? {} : { e2: { ...exp('e2', { me1: 20000 }, { me1: 10000, dee1: 10000 }), gid: 'g2' } }) } });
t('money: a person who owes in two currencies, each amount keeps its own', { at: '#/p/dee1', ...twoCur() }, async (h) => {
  const hero = await h.page.locator('.hero').innerText(); assert.match(hero, /₹100/); assert.match(hero, /\$\s?50/);
  const by = await h.page.locator('.list').first().innerText(); assert.match(by, /\$\s?50/); assert.match(by, /₹100/);
  await h.page.locator('[data-act=settleAll]').click(); const s = await h.page.locator('.sheet').innerText();
  assert.doesNotMatch(s, /₹150/); assert.match(s, /₹100 in Flat/); assert.match(s, /\$\s?50 in Goa/);
  await h.page.waitForTimeout(300); await h.page.locator('.sheet [data-ok]').click(); await h.tick(300);
  assert.deepEqual(Object.values((await h.state()).expenses).filter((e) => e.kind === 'settle').map((e) => [e.gid, e.amount]).sort(), [['g1', 5000], ['g2', 10000]]);
  assert.match(await h.page.locator('.hero').innerText(), /All square/);
});
t('money: a debt only in another currency is not "All square" or "settled up"', { at: '#/p/dee1', ...twoCur(true) }, async (h) => {
  const hero = await h.page.locator('.hero').innerText(); assert.doesNotMatch(hero, /All square/); assert.match(hero, /\$\s?50/); assert.equal(await h.page.locator('[data-act=settleAll]').count(), 1);
  await h.page.evaluate(() => { location.hash = '#/people'; }); await h.tick(500);
  const row = await h.page.locator('.prow', { hasText: 'Deepak' }).innerText(); assert.doesNotMatch(row, /settled up/i); assert.match(row, /\$\s?50/);
});
for (const [what, expenses, want] of [
  ['both currencies', {}, /you owe me ₹100 and \$\s?50\./],
  ['only the other currency', { e2: undefined }, /you owe me \$\s?50\./],
  ['what I owe back', { e2: { ...exp('e2', { dee1: 20000 }, { me1: 10000, dee1: 10000 }), gid: 'g2' } }, /you owe me \$\s?50, and I owe you ₹100\./],
]) { const o = twoCur(), all = Object.fromEntries(Object.entries({ ...o.expenses, ...expenses }).filter(([, e]) => e)); t(`money: Remind names ${what}`, { at: '#/p/dee1', ...o, expenses: all }, async (h) => {
  await h.page.evaluate(() => { navigator.share = async (x) => { window.__sent = x.text; }; });
  await h.page.locator('[data-act=remindPerson]').click(); assert.match(await h.page.evaluate(() => window.__sent), want);
}); }
const CS = globalThis.CompressionStream;
const linkOf = async (from, extra = {}, oldPhone = !!process.env.OLD) => {
  const { packGroup } = await import('../../js/share.js');
  if (oldPhone) delete globalThis.CompressionStream;
  const link = packGroup({ ...seed(from), ...extra }, 'g1'); // it looks for CompressionStream before it first waits
  globalThis.CompressionStream = CS; return link; // back at once: other tests run at the same time
};
const tripFrom = { group: { cur: '$', removed: ['dee1'], gone: { dee1: T1 } }, expenses: { e1: exp('e1', { rah1: 30000 }, { me1: 10000, rah1: 10000, pri1: 10000 }), e2: exp('e2', { dee1: 20000 }, { dee1: 10000, pri1: 10000 }) } };
const got = async (h) => { const s = await h.state(), g = Object.values(s.groups)[0], name = (id) => (id === s.me ? 'ME' : s.people[id].name); return { s, g, owes: (id) => Object.values(s.expenses).reduce((a, e) => a + (e.paid[id] || 0) - (e.owed[id] || 0), 0), name, id: (n) => Object.keys(s.people).find((k) => s.people[k].name === n) }; };
t('link: a friend must say who they are, the sender is not preselected', { at: '#/people', bare: true, meName: 'Kavya' }, async (h) => {
  await h.page.evaluate((c) => { location.hash = '#/import/' + c; }, await linkOf(tripFrom)); await h.page.waitForSelector('#imp'); await h.tick(400);
  assert.equal(await h.page.locator('#who [aria-pressed=true]').count(), 0);
  await h.page.locator('#imp').click(); await h.tick(400); assert.equal(Object.keys((await h.state()).groups).length, 0);
  await h.page.getByRole('button', { name: 'Priya' }).click(); await h.tick(300); await h.page.locator('#imp').click(); await h.tick(600);
  const { s, g, owes } = await got(h); assert.equal(owes(s.me), -20000); assert.equal(g.cur, '$', 'currency');
  assert.deepEqual(g.members.filter((id) => !(g.removed || []).includes(id)).map((id) => s.people[id].name).sort(), ['Kavya', 'Namit', 'Rahul'], 'someone removed is back');
});
t('link: two people with one name stay two people', { at: '#/people', bare: true, meName: 'Rahul' }, async (h) => {
  const from = { expenses: { e1: exp('e1', { rah1: 30000 }, { me1: 10000, rah1: 10000, pri1: 10000 }) } }, base1 = seed(from); base1.people.pri1.name = 'Rahul';
  await h.page.evaluate((c) => { location.hash = '#/import/' + c; }, await linkOf(from, { people: base1.people })); await h.page.waitForSelector('#imp'); await h.tick(400);
  await h.page.locator('#who').getByRole('button', { name: 'Rahul' }).first().click(); await h.tick(300); await h.page.locator('#imp').click(); await h.tick(600);
  const { s, g } = await got(h), e = Object.values(s.expenses)[0]; assert.equal(new Set(g.members).size, 4); assert.equal(Object.values(e.owed).reduce((a, b) => a + b, 0), 30000);
});
const trip = (names) => ({ id: 'gx', name: 'Diu', nameAt: 1, members: names.map((_, i) => 'r' + i), people: Object.fromEntries(names.map((name, i) => ['r' + i, { id: 'r' + i, name, updatedAt: 1 }])), expenses: { x1: { ...exp('x1', { r0: 9000 }, { r0: 4500, r1: 4500 }), gid: undefined, by: 'r0' } }, comments: {} });
const joins = (names, o = {}) => ({ at: `#/join/gx~${'k'.repeat(24)}`, live: true, ready: '#join', remote: trip(names), ...o });
// ---------- opening a link inside the app, reload, and back after saving ----------
const exps = async (h) => Object.values((await h.state()).expenses);
const LINK = `https://gethisaab.pages.dev/#/join/gx~${'k'.repeat(24)}`, hashOf = (h) => h.page.evaluate(() => location.hash), titleOf = (h) => h.page.locator('#top h1').innerText();
const openSheetLink = async (h, text) => { await h.page.locator('[data-act=openLink]').first().click(); await h.page.locator('#lk').fill(text); await h.page.locator('#lko').click(); };
t('link: the first page opens a pasted WhatsApp message, before any name', { newPhone: true, at: '#/welcome', ready: '.welcome', live: true, remote: trip(['Namit', 'Deepak']) }, async (h) => {
  await openSheetLink(h, `Join "Goa" on Hisaab to add and see our shared expenses:\n${LINK}\nsee you`); await h.page.waitForSelector('#join');
  await h.page.locator('#myname').fill('Himi'); await h.page.locator('#with [data-w=""]').click(); await h.page.locator('#join').click(); await h.tick(600); await h.page.waitForSelector('#nav a');
  const s = await h.state(); assert.equal(s.people[s.me].name, 'Himi'); assert.ok(s.groups.gx); assert.match(await hashOf(h), /^#\/g\/gx/);
});
t('link: text without a group link says so and opens nothing', { bare: true, at: '#/groups' }, async (h) => { await openSheetLink(h, 'https://example.com/#/settings hello'); assert.match(await h.page.locator('#lkno').innerText(), /No group link/); assert.equal(await hashOf(h), '#/groups'); });
t('link: the first page offers both ways in, and asks Google nothing by itself', { newPhone: true, at: '#/welcome', ready: '.welcome' }, async (h) => { const x = await h.page.locator('.welcome').innerText(); assert.match(x, /Continue without login/); assert.match(x, /Sign in with Google/); assert.match(x, /Open a group link/); assert.equal(await h.page.locator('script[src*=google]').count(), 0); });
t('back: an expense added from the group goes back to the group, then out of it, never to the form', { at: '#/groups' }, async (h) => {
  await h.page.locator('a[href="#/g/g1"]').first().click(); await h.tick(500); await h.page.locator('#nav a[aria-label="Add expense"]').click(); await h.page.waitForSelector('#smart'); await h.page.locator('#smart').fill('pizza 900'); await h.tick(2600);
  await h.page.locator('#save').click(); await h.tick(800); assert.equal((await exps(h)).length, 1); assert.match(await hashOf(h), /^#\/g\/g1/);
  await h.page.locator('[data-back]').click(); await h.tick(500); assert.equal(await hashOf(h), '#/groups');
});
t('back: an expense added from Home shows the group, and back is Home, also with the phone\'s own back', { at: '#/' }, async (h) => {
  const add = async () => { await h.page.locator('#nav a[aria-label="Add expense"]').click(); await h.page.waitForSelector('#smart'); await h.page.locator('#smart').fill('pizza 900'); await h.tick(2600); await h.page.locator('#save').click(); await h.tick(800); assert.match(await hashOf(h), /^#\/g\/g1/); };
  await add(); await h.page.locator('[data-back]').click(); await h.tick(500); assert.ok(['', '#/'].includes(await hashOf(h)));
  await add(); await h.page.goBack(); await h.tick(500); assert.ok(['', '#/'].includes(await hashOf(h))); assert.equal((await exps(h)).length, 2);
});
t('back: a saved edit goes back to the expense, then to the group, and forward never opens the form', { expenses: { e1: exp('e1', { me1: 9000 }, { me1: 4500, dee1: 4500 }) } }, async (h) => {
  await h.page.locator('a[href="#/e/e1"]').first().click(); await h.tick(500); await h.page.evaluate(() => { location.hash = '#/e/e1/edit'; }); await h.page.waitForSelector('#desc'); await h.page.locator('#desc').fill('Big lunch'); await h.tick(300); await h.page.locator('#save').click(); await h.tick(800);
  assert.match(await hashOf(h), /^#\/e\/e1$/); await h.page.goForward().catch(() => {}); await h.tick(500); assert.doesNotMatch(await hashOf(h), /edit/); await h.page.goBack(); await h.tick(500);
  await h.page.locator('[data-back]').click(); await h.tick(500); assert.match(await hashOf(h), /^#\/g\/g1/); assert.equal((await exps(h))[0].desc, 'Big lunch');
});
t('back: after a delete, back does not open the deleted expense', { at: '#/groups', expenses: { e1: exp('e1', { me1: 9000 }, { me1: 4500, dee1: 4500 }) } }, async (h) => {
  await h.page.locator('a[href="#/g/g1"]').first().click(); await h.tick(500); await h.page.locator('a[href="#/e/e1"]').first().click(); await h.tick(500); await h.page.locator('[data-act=delExpense]').click(); await h.tick(800); assert.match(await hashOf(h), /^#\/g\/g1/);
  await h.page.locator('[data-back]').click(); await h.tick(500); assert.equal(await hashOf(h), '#/groups');
});
const liveG = { live: { key: 'k'.repeat(24), map: {}, admin: true } };
t('reload: the button brings a friend\'s new expense and says how fresh it is', { live: true, group: liveG, remote: { name: 'Goa', members: ['me1', 'dee1'], people: {}, expenses: {} } }, async (h) => {
  await h.tick(3000); assert.match(await h.page.locator('#fresh').innerText(), /Updated \d+ s ago/);
  const { gid: _g, ...e } = exp('far', { dee1: 5000 }, { me1: 2500, dee1: 2500 }); h.server.data.expenses.far = e; await h.page.locator('[data-act=reload]').click(); await h.tick(400); await h.page.waitForSelector('a[href="#/e/far"]');
  assert.match(await h.page.locator('.toast').innerText(), /Up to date/);
});
t('people: shows who joined from their own phone and who is only a name', { at: '#/g/g1/members', live: true, joined: { me1: T0, dee1: T0 + 864e5 }, group: liveG }, async (h) => {
  const rows = () => h.page.$$eval('.prow', (l) => l.map((r) => r.textContent.replace(/\s+/g, ' ')));
  await h.page.waitForSelector('#joined');
  assert.match(await h.page.textContent('#joined'), /2 of 4 joined/);
  const by = async (n) => (await rows()).find((r) => r.includes(n));
  assert.match(await by('Deepak'), /Joined \d/);
  assert.match(await by('Priya'), /Only a name, not joined/);
  assert.ok(!/ · \s*$/.test(await h.page.textContent('.prow:nth-child(3) .s')));
  const inv = await h.page.$$eval('[data-act=invitePerson]', (l) => l.map((b) => b.dataset.id));
  assert.deepEqual(inv.sort(), ['pri1', 'rah1']);
});
t('people: with an older server, and in a group on this phone only, nothing is claimed', { at: '#/g/g1/members', live: true, group: liveG }, async (h) => {
  await h.page.waitForSelector('[data-act=invitePerson]');
  assert.equal(await h.page.$('#joined'), null);
  assert.ok(!/not joined/.test(await h.page.textContent('.list')));
  assert.equal((await h.page.$$('[data-act=invitePerson]')).length, 3);
});
t('reload: without a connection it says so, in the group and on Home', { group: { live: { ...liveG.live, syncedAt: T0 } } }, async (h) => {
  await h.page.evaluate(() => Object.defineProperty(navigator, 'onLine', { get: () => false })); await h.page.locator('[data-act=reload]').click(); await h.page.getByText('You are offline').waitFor(); assert.match(await h.page.locator('#fresh').innerText(), /^Offline, last updated .*\d\d:\d\d$/);
  await h.page.evaluate(() => { location.hash = '#/'; }); await h.tick(500); assert.match(await h.page.locator('#fresh').innerText(), /^Offline, last updated/);
});
// A phone with one expense of its own that the group has not taken yet.
const waiting = { live: true, at: '#/g/g1', group: { live: { ...liveG.live, got: {}, sig: 'old' } }, expenses: { e1: { ...exp('e1', { me1: 9000 }, { me1: 4500, dee1: 4500 }), desc: 'Chai' } }, cut: true };
const until = async (h, ok, ms = 1000, n = 40) => { for (let i = 0; i < n; i++) { if (await ok()) return true; await h.tick(ms); } return ok(); };
const sentNames = (h) => Object.values(h.server.data?.expenses || {}).map((e) => e.desc);
t('offline: an expense waits with a mark, and goes by itself once the connection works', waiting, async (h) => {
  const box = h.page.locator('#wait');
  assert.ok(await until(h, () => box.isVisible()), 'the note is shown');
  assert.match(await box.innerText(), /^1 entry is saved on this phone and not sent yet/);
  assert.equal(await h.page.locator('.wait:visible').count(), 1);
  await h.page.evaluate(() => { location.hash = '#/'; }); await h.tick(1500);
  assert.ok(await box.isVisible(), 'also on Home'); assert.equal(await h.page.locator('.wait:visible').count(), 1);
  h.server.cut = false; // no tap and no sign from the browser, on Home where no group is polled
  assert.ok(await until(h, () => sentNames(h).includes('Chai'), 5000), 'sent by itself');
  assert.ok(await until(h, async () => !(await box.isVisible())), 'the note goes away');
  assert.equal(await h.page.locator('.wait:visible').count(), 0);
});
// The server's part of the Share menu, with pictures waiting.
const shareServer = async (h, files, pic) => {
  const jpg = pic || await readFile(path.join(ROOT, 'assets/sample-bill.jpg')), cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'X-File', 'Access-Control-Allow-Methods': 'GET, POST, DELETE', 'Access-Control-Allow-Headers': 'Content-Type' }, seen = [];
  await h.page.context().route(/workers\.dev\/in\//, (r) => {
    const m = r.request().method(), id = r.request().url().split('/').pop(); if (m !== 'OPTIONS') seen.push(m);
    if (m === 'DELETE') files.splice(files.indexOf(id), 1);
    return m === 'GET' ? (files.length ? r.fulfill({ body: jpg, contentType: 'image/jpeg', headers: { ...cors, 'X-File': files[0] } }) : r.fulfill({ status: 204, headers: cors })) : r.fulfill({ json: { ok: true }, headers: cors });
  });
  return seen;
};
const INBOX = { at: '#/groups', settings: { inbox: 'c'.repeat(32), inboxPush: '' } };
t('share menu: a picture sent from another app opens the add screen and is read, one after the other', INBOX, async (h) => {
  const files = ['f1', 'f2'], seen = await shareServer(h, files);
  await h.page.evaluate(() => { location.hash = '#/'; });
  assert.ok(await until(h, async () => /^#\/add\?shared=1/.test(await h.page.evaluate(() => location.hash)))); assert.deepEqual(files, ['f2']);
  assert.ok(await until(h, () => h.page.locator('#save').isVisible())); assert.ok(seen.includes('DELETE'));
  await h.tick(3000); assert.deepEqual(files, ['f2'], 'the next one waits while this one is open');
  await h.page.evaluate(() => { location.hash = '#/'; }); assert.ok(await until(h, () => !files.length));
});
t('share menu: its message opened first finds the picture on the server', INBOX, async (h) => {
  const files = ['f1']; await shareServer(h, files);
  await h.page.evaluate(() => { location.hash = '#/add?shared=1'; });
  assert.ok(await until(h, () => !files.length)); assert.ok(await until(h, () => h.page.evaluate(() => !!document.querySelector('#scan, .scan, [id^=scan]'))));
});
// A "payment done" screen at the size of an iPhone screenshot, in the browser's own fonts.
const payScreen = async (h, dark) => {
  const p = await h.page.context().newPage(); await p.setViewportSize({ width: 1290, height: 2796 });
  await p.setContent(`<body style="margin:0;font:48px -apple-system,Helvetica;text-align:center;${dark ? 'background:#111;color:#fff' : 'background:#fff;color:#111'}"><div style="font-size:40px;text-align:left;padding:60px 90px">12:18</div><div style="margin-top:260px;font-size:64px;color:${dark ? '#6d6' : '#0a7d32'}">Paid Successfully</div><div style="font-size:170px;font-weight:700;margin:50px">₹250</div><div>Rupees Two Hundred Fifty Only</div><div style="text-align:left;padding:120px 90px;line-height:1.9"><div>To: Chai Point</div><div style="opacity:.6">UPI ID: chaipoint@paytm</div><div style="margin-top:60px">From: Namit Jain</div><div style="opacity:.6">HDFC Bank - 1234</div><div style="margin-top:60px">UPI Ref No: 700212345678</div></div></body>`);
  const b = await p.screenshot({ type: 'jpeg', quality: 80 }); await p.close(); return b;
};
for (const dark of [false, true]) t(`share menu: a payment screen becomes an expense, ${dark ? 'dark' : 'light'}`, { ...INBOX, net: true }, async (h) => {
  await shareServer(h, ['f1'], await payScreen(h, dark));
  await h.page.evaluate(() => { location.hash = '#/'; });
  assert.ok(await until(h, () => h.page.locator('#keepf').isVisible()));
  const said = h.page.getByText(/Payment of ₹250 found/); for (let i = 0; i < 60 && !(await said.isVisible()); i++) { await h.page.waitForTimeout(400); await h.tick(300); }
  if (process.env.PAYSHOT) await h.page.screenshot({ path: process.env.PAYSHOT + (dark ? 'd' : 'l') + '.png', fullPage: true });
  assert.ok(await said.isVisible(), (await h.page.locator('#app').innerText()).slice(0, 600));
  const e = await saved(h); assert.equal(e.amount, 25000); assert.match(e.desc, /chai point/i);
});
t('share menu: a form in use is left alone', { ...INBOX, at: '#/add' }, async (h) => {
  const files = ['f1']; await shareServer(h, files); await h.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await h.tick(3000); assert.deepEqual(files, ['f1']);
});
t('share menu: Settings on an iPhone opens the steps, which give the code, and nobody without one asks the server', { at: '#/settings', sr: { ios: true } }, async (h) => {
  const seen = await shareServer(h, []); await h.tick(2000); assert.deepEqual(seen, []);
  await h.page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await h.page.getByText('Add from a screenshot').click(); await h.page.waitForSelector('.sc'); const { SHORTCUT } = await import('../../js/shortcut.js'); assert.equal(await h.page.locator('.sc').last().locator('.sc-step').count(), SHORTCUT ? 4 : 6);
  if (process.env.SHOT) await h.page.screenshot({ path: process.env.SHOT + '/shortcut-nolink.png', fullPage: true });
  await h.page.getByRole('button', { name: 'Copy my address' }).click(); await h.page.locator('.toast').waitFor();
  assert.match(await h.page.locator('.toast').innerText(), /Address copied/); assert.match((await h.state()).settings.inbox, /^[0-9a-f]{32}$/);
  assert.equal(await h.page.evaluate(() => navigator.clipboard.readText()), 'https://hisaab-sync.backinstock.workers.dev/in/' + (await h.state()).settings.inbox);
  await h.page.getByText('How to remove it').click(); assert.ok(await h.page.getByText('tap Delete. Your groups').isVisible());
});
t('share menu: the steps open the download outside the app, and without one they show how to make it', { at: '#/shortcut', sr: { ios: true } }, async (h) => {
  const LINK = 'https://www.icloud.com/shortcuts/0123456789abcdef';
  const { SHORTCUT } = await import('../../js/shortcut.js');
  await h.page.route(/js\/shortcut\.js/, async (r) => r.fulfill({ contentType: 'text/javascript', body: (await readFile(path.join(ROOT, 'js/shortcut.js'), 'utf8')).replace(/export const SHORTCUT = '.*'/, `export const SHORTCUT = '${LINK}'`) }));
  if (!SHORTCUT) { assert.match(await h.page.locator('#view').innerText(), /Get Contents of URL/); assert.equal(await h.page.getByText('Get the shortcut', { exact: true }).locator('xpath=self::a').count(), 0); }
  await h.page.reload(); const a = h.page.getByRole('link', { name: 'Get the shortcut' }); await a.waitFor();
  assert.deepEqual(await a.evaluate((x) => [x.href, x.target]), [LINK, '_blank']);
  for (const theme of ['light', 'dark']) { await h.page.setViewportSize({ width: 390, height: 844 }); await h.page.evaluate((x) => { document.documentElement.dataset.theme = x; }, theme); await h.tick(900); await h.page.waitForTimeout(700); assert.ok(await h.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); if (process.env.SHOT) await h.page.screenshot({ path: `${process.env.SHOT}/shortcut-${theme}.png`, fullPage: true }); }
});
t('share menu: on another phone the steps page says it is for iPhone only, and Settings does not offer it', { at: '#/shortcut' }, async (h) => {
  assert.match(await h.page.locator('#view').innerText(), /for iPhone only/); assert.equal(await h.page.locator('.sc, [data-act=copyInbox]').count(), 0);
  await goTo(h, '#/settings'); await h.tick(300); assert.equal(await h.page.locator('a[href="#/shortcut"]').count(), 0);
});
t('offline: Retry sends at once, and a lost answer does not make it double', waiting, async (h) => {
  const box = h.page.locator('#wait');
  assert.ok(await until(h, () => box.isVisible()));
  h.server.cut = false; h.server.lost = 1;
  await box.locator('button').click(); assert.ok(await until(h, () => sentNames(h).length, 100));
  assert.ok(await until(h, async () => !(await box.isVisible())), 'settles');
  assert.deepEqual(sentNames(h), ['Chai']);
  assert.equal(Object.values((await h.state()).expenses).length, 1);
});
t('offline: an edit made while waiting is the one that goes', waiting, async (h) => {
  assert.ok(await until(h, () => h.page.locator('#wait').isVisible()));
  await h.page.evaluate(() => import('./js/store.js').then((S) => { S.upsertExpense({ id: 'e1', desc: 'Chai and toast' }); }));
  h.server.cut = false;
  assert.ok(await until(h, () => sentNames(h)[0] === 'Chai and toast', 5000)); assert.equal(sentNames(h).length, 1);
});
t('offline: the phone saying it is online again sends at once', { ...waiting, at: '#/' }, async (h) => {
  assert.ok(await until(h, () => h.page.locator('#wait').isVisible()));
  await until(h, () => false, 10000, 12); // the waits have grown by now
  h.server.cut = false; await h.page.evaluate(() => dispatchEvent(new Event('online')));
  assert.ok(await until(h, () => sentNames(h).length, 100, 20), 'within two seconds');
});
t('offline: the waits grow to a minute and never stop', { ...waiting, at: '#/' }, async (h) => {
  await until(h, () => false, 10000, 20);
  const a = h.server.failed; await until(h, () => false, 10000, 18); // three more minutes
  const n = h.server.failed - a; assert.ok(n >= 2 && n <= 4, `tries in 3 minutes: ${n}`);
});
t('reload: a phone without shared groups shows no reload button', { at: '#/' }, async (h) => { assert.equal(await h.page.locator('#fresh').count(), 0); });
const inDiu = async (h) => { const s = await h.state(); return { me: s.me, names: s.groups.gx.members.map((id) => s.people[id].name).sort(), owe: s.expenses.x1.owed[s.me] }; };
t('join: typing a name that is in the list asks if that is you, yes', joins(['Namit', 'Rahul'], { newPhone: true }), async (h) => {
  await h.page.fill('#myname', 'rahul'); await h.page.click('#join'); await h.page.locator('.sheet [data-ok]').click(); await h.page.waitForSelector('#nav a');
  const r = await inDiu(h); assert.deepEqual([r.names, r.owe], [['Namit', 'Rahul'], 4500]);
});
t('join: typing a name that is in the list asks if that is you, no', joins(['Namit', 'Rahul'], { newPhone: true }), async (h) => {
  await h.page.fill('#myname', 'Rahul'); await h.page.click('#join'); await h.page.locator('.sheet [data-x]').click(); await h.page.locator('#with [data-w=""]').click(); await h.page.locator('#join').click(); await h.page.waitForSelector('#nav a');
  const r = await inDiu(h); assert.deepEqual([r.names, r.owe], [['Namit', 'Rahul', 'Rahul'], undefined]);
});
t('join: "Namit Jain" is offered as the Namit in the list', joins(['Rahul', 'Namit'], { bare: true, meName: 'Namit Jain' }), async (h) => {
  assert.match(await h.page.locator('#who [aria-pressed=true]').innerText(), /Namit$/); await h.page.click('#join'); await h.page.waitForSelector('#nav a');
  const r = await inDiu(h); assert.deepEqual([r.names.length, r.owe], [2, 4500]);
});
t('join: two people with one name can be told apart', joins(['Rahul', 'Rahul', 'Priya'], { newPhone: true }), async (h) => {
  const s = await h.page.locator('#who').innerText(); assert.match(s, /paid ₹90/); assert.match(s, /paid nothing yet/);
});
t('link: on a new phone, and for someone who is not in the list', { at: '#/people', newPhone: true, ready: '#view' }, async (h) => {
  await h.page.evaluate((c) => { location.hash = '#/import/' + c; }, await linkOf(tripFrom)); await h.page.waitForSelector('#imp'); await h.tick(400);
  assert.equal(await h.page.locator('#who [aria-pressed=true]').count(), 0); await h.page.locator('#imp').click(); await h.tick(400); assert.equal(Object.keys((await h.state()).groups).length, 0);
  await h.page.locator('#myname').fill('Zoya'); await h.page.locator('#imp').click(); await h.tick(600);
  const { s, owes } = await got(h); assert.equal(s.people[s.me].name, 'Zoya'); assert.equal(owes(s.me), 0); assert.equal(Object.keys(s.people).length, 5);
});
for (const [btn, n, owe] of [['ok', 4, 10000], ['x', 5, 0]]) t(`link: a typed name that is in the list asks if that is you, ${btn === 'ok' ? 'yes' : 'no'}`, { at: '#/people', newPhone: true, ready: '#view' }, async (h) => {
  await h.page.evaluate((c) => { location.hash = '#/import/' + c; }, await linkOf(tripFrom)); await h.page.waitForSelector('#imp'); await h.tick(400);
  await h.page.locator('#myname').fill('rahul'); await h.page.locator('#imp').click(); await h.page.locator(`.sheet [data-${btn}]`).click(); await h.tick(900);
  const { s, owes } = await got(h); assert.equal(Object.keys(s.people).length, n); assert.equal(Math.abs(s.expenses[Object.keys(s.expenses)[0]].owed[s.me] || 0), owe);
});
t('link: someone with a name already here, not in the list', { at: '#/people', bare: true, meName: 'Kavya' }, async (h) => {
  await h.page.evaluate((c) => { location.hash = '#/import/' + c; }, await linkOf(tripFrom)); await h.page.waitForSelector('#imp'); await h.tick(400);
  await h.page.getByRole('button', { name: 'Not in the list' }).click(); await h.tick(300); await h.page.locator('#imp').click(); await h.tick(600);
  const { s, owes } = await got(h); assert.equal(owes(s.me), 0); assert.equal(Object.keys(s.people).length, 5);
});
t('settings: a new currency leaves a group with expenses in its own, and can change it too if asked', { at: '#/settings', groups: { g2: { id: 'g2', name: 'Diu', members: ['me1', 'dee1'], createdAt: T0, hue: 90 } }, expenses: { e1: exp('e1', { me1: 50000 }, { rah1: 50000 }) } }, async (h) => {
  const curs = async () => { const g = (await h.state()).groups; return [g.g1.cur, g.g2.cur]; }, look = async () => { await h.page.evaluate(() => { location.hash = '#/g/g1'; }); await h.page.waitForSelector('#view a[href="#/e/e1"]'); return h.page.locator('#view').innerText(); };
  await h.page.selectOption('#cur', '$'); await h.tick(300); assert.deepEqual(await curs(), ['₹', '$']); // Diu has no expenses yet
  assert.match(await h.page.locator('.toast').innerText(), /Goa stays in ₹/); assert.match(await look(), /₹500/);
  await h.page.locator('.toast button', { hasText: 'there too' }).click(); await h.tick(300); assert.deepEqual(await curs(), ['$', '$']); assert.match(await look(), /\$500/);
});
t('backup: the file never holds the Google sign-in, and a restore keeps this phone\'s own', { at: '#/settings', settings: { account: { session: 'mine', email: 'a@b.c', rev: 7 } }, expenses: { e1: exp('e1', { me1: 9000 }, { me1: 9000 }) } }, async (h) => {
  const [dl] = await Promise.all([h.page.waitForEvent('download'), h.page.locator('[data-act=export]').click()]), text = readFileSync(await dl.path(), 'utf8');
  assert.doesNotMatch(text, /mine|a@b\.c/);
  const old = JSON.parse(text); old.settings.account = { session: 'other', email: 'x@y.z', rev: 3 }; // a file from before this rule
  await h.page.locator('#restore').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(old)) }); await h.page.locator('.sheet [data-ok]').click(); await h.page.waitForSelector('text=Restored');
  const a = (await h.state()).settings.account; assert.deepEqual([a.session, a.rev], ['mine', 0]);
});
t('settings: sharing a group sends its currency, so a friend with another symbol sees the right one', { at: '#/g/g1', expenses: { e1: exp('e1', { me1: 50000 }, { rah1: 50000 }) } }, async (h) => {
  const sent = []; await h.page.route((u) => u.href.includes('workers.dev/g/'), (r) => { sent.push(r.request().postData() || ''); return r.fulfill({ status: 500, body: '{}' }); });
  await h.page.locator('[data-act=shareGroup]').first().click(); await h.page.locator('[data-s=live]').click(); for (let i = 0; i < 20 && !sent.some(Boolean); i++) await h.page.waitForTimeout(100);
  assert.match(sent.join(), /"cur":"₹"/);
});
t('category: one picked by hand is used for that name the next time', { at: '#/add?g=g1' }, async (h) => {
  const add = async (text, pick) => { await h.page.waitForSelector('#smart'); await h.page.fill('#smart', text); await h.tick(2600); if (pick) { await h.page.evaluate(() => { const d = document.querySelector('details.more'); if (d) d.open = true; }); await h.page.locator(`[data-cat=${pick}]`).click(); } await h.page.click('#save'); await h.tick(500); await h.page.evaluate(() => { location.hash = '#/add?g=g1'; }); };
  await add('Zumbo night 500', 'fun'); await add('zumbo night 700'); await add('Lunch 300');
  const c = Object.values((await h.state()).expenses).map((e) => `${e.amount / 100} ${e.category}`).sort(); assert.deepEqual(c.filter((x) => /^(300|500|700) /.test(x)), ['300 food', '500 fun', '700 fun']);
});
t('category: a name typed in the form gets one too, and a picked one stays', { at: '#/add?g=g1' }, async (h) => {
  const on = () => h.page.locator('[data-cat][aria-pressed=true]').first().getAttribute('data-cat');
  await h.page.waitForSelector('#desc'); await h.page.fill('#desc', 'Dinner'); assert.equal(await on(), 'food');
  await h.page.evaluate(() => { const d = document.querySelector('details.more'); if (d) d.open = true; }); await h.page.locator('[data-cat=fun]').click(); await h.page.fill('#desc', 'Petrol'); assert.equal(await on(), 'fun');
});
t('groups: the lists show each group\'s balance, in its own currency', { at: '#/groups', group: { cur: '₹' }, groups: { g2: { id: 'g2', name: 'Bali', cur: '$', members: ['me1', 'dee1'], createdAt: T0, simplify: true, hue: 90 } }, expenses: { a1: exp('a1', { me1: 9000 }, { me1: 3000, dee1: 6000 }), a2: { ...exp('a2', { dee1: 8000 }, { me1: 4000, dee1: 4000 }), gid: 'g2' }, a3: { ...exp('a3', { me1: 700 }, { dee1: 700 }), deleted: true } } }, async (h) => {
  const row = async (n) => (await h.page.locator('#view a.row', { hasText: n }).first().innerText()).replace(/\s+/g, ' ');
  for (const at of ['#/groups', '#/']) {
    await h.page.evaluate((x) => { location.hash = x; }, at); await h.page.locator('#view a.row', { hasText: 'Bali' }).first().waitFor(); await h.tick(300);
    assert.match(await row('Goa'), /get ?₹60\b/i, at); assert.match(await row('Bali'), /owe ?\$40\b/i, at);
  }
});
t('money: an amount said in dollars in a rupee group is pointed out until it is typed by hand', { at: '#/add?g=g1' }, async (h) => {
  const say = async (x) => { await h.page.fill('#smart', x); await h.tick(2600); return (await h.page.locator('#pv').innerText()).replace(/\s+/g, ' '); };
  assert.match(await say('dinner 50 dollars'), /said dollars, but this group is in ₹/); assert.equal(await h.page.locator('#desc').inputValue(), 'Dinner');
  assert.doesNotMatch(await say('dinner 50 rupees'), /this group is in/);
  assert.match(await say('dinner 50 dollars'), /this group is in ₹/); await h.page.fill('#amt', '4200'); await h.tick(300);
  await h.page.fill('#smart', 'dinner 50 dollars paid by Rahul'); await h.tick(2600); assert.doesNotMatch(await h.page.locator('#pv').innerText(), /this group is in/);
});
t('loan: an unclear one asks who owes whom, a clear one does not', { at: '#/add?g=g1' }, async (h) => {
  const say = async (x) => { await h.page.fill('#smart', x); await h.tick(2600); return (await h.page.locator('#pv').innerText()).replace(/\s+/g, ' '); };
  assert.match(await say('Rahul 500 udhaar'), /Is this a loan\? Check who gave the money and who owes it below/);
  assert.doesNotMatch(await say('Rahul ko 500 udhaar diye'), /Is this a loan/); assert.doesNotMatch(await say('dinner 500 paid by Rahul'), /Is this a loan/);
});
t('payer: a name said last asks whether they paid, and one tap makes them the payer', { at: '#/add?g=g1' }, async (h) => {
  const say = async (x) => { await h.page.fill('#smart', x); await h.tick(2600); return (await h.page.locator('#pv').innerText()).replace(/\s+/g, ' '); };
  assert.doesNotMatch(await say('chai 60 with Rahul'), /Did Rahul pay/); assert.match(await say('chai 60 Rahul'), /Did Rahul pay\?/);
  await h.page.locator('[data-act=theyPaid]').click(); await h.tick(2600);
  const now = (await h.page.locator('#pv').innerText()).replace(/\s+/g, ' '); assert.match(now, /Paid by Rahul/i); assert.doesNotMatch(now, /Did Rahul pay/); assert.equal(await h.page.locator('#smart').inputValue(), 'chai 60 paid by Rahul');
});
t('mic: a name said last asks who paid, and "Rahul paid" answers it', { at: '#/add?g=g1' }, async (h) => {
  const pills = async () => (await h.page.locator('#lvp').innerText()).replace(/\s+/g, ' ');
  await h.mic(); await h.say([['chai 60 Rahul', false]]); await h.page.waitForTimeout(100); assert.match(await pills(), /Did Rahul pay\? Say “Rahul paid”/);
  await h.say([['chai 60 Rahul Rahul paid', false]]); await h.page.waitForTimeout(100); assert.match(await pills(), /Paid by Rahul/i); assert.doesNotMatch(await pills(), /Did Rahul pay/);
});
t('mic: an unclear loan is pointed out while the mic is open', { at: '#/add?g=g1' }, async (h) => {
  await h.mic(); await h.say([['Rahul 500 udhaar', false]]); await h.page.waitForTimeout(100);
  const pills = async () => (await h.page.locator('#lvp').innerText()).replace(/\s+/g, ' '); assert.match(await pills(), /Is this a loan\?/);
  await h.say([['Rahul ko 500 udhaar diye', false]]); await h.page.waitForTimeout(100); assert.doesNotMatch(await pills(), /Is this a loan/);
});
t('money: the split-by-amount button shows the sign of the group', { at: '#/add?g=g1', group: { cur: '$' } }, async (h) => {
  await h.page.waitForSelector('#desc'); const text = await h.page.locator('#view').innerText(); assert.match(text, /Equal\s+\$\s+%/); assert.doesNotMatch(text, /₹/);
});
t('sheet: a box tapped as soon as the sheet opens keeps the focus', { at: '#/p/dee1' }, async (h) => {
  const open = (tap) => h.page.evaluate(async (n) => { document.querySelector('[data-act=editPerson]').click(); if (n) document.querySelector(`#pf [name=${n}]`).focus(); await new Promise((ok) => setTimeout(ok, 200)); return document.activeElement.name; }, tap);
  assert.equal(await open('phone'), 'phone');
  await h.page.reload(); await h.page.waitForSelector('[data-act=editPerson]'); assert.equal(await open(), 'name');
});
t('mic: dollars said in a rupee group are pointed out while the mic is open', { at: '#/add?g=g1' }, async (h) => {
  await h.mic(); await h.say([['dinner fifty dollars', false]]); await h.page.waitForTimeout(100);
  const pills = async () => (await h.page.locator('#lvp').innerText()).replace(/\s+/g, ' '); assert.match(await pills(), /said dollars, but this group is in ₹/);
  await h.say([['dinner fifty rupees', false]]); await h.page.waitForTimeout(100); assert.doesNotMatch(await pills(), /this group is in/);
});
t('settings: dirhams are saved as the app knows them', { at: '#/settings' }, async (h) => {
  await h.page.locator('#cur').selectOption({ label: 'AED' }); await h.tick(300); assert.equal((await h.state()).settings.cur, 'AED ');
});
t('settings: dirhams stored without their space still read well', { at: '#/g/g1', group: { cur: 'AED' }, expenses: { e1: exp('e1', { me1: 50000 }, { rah1: 50000 }) } }, async (h) => {
  assert.match(await h.page.locator('#view').innerText(), /AED\s500/);
});
const openLink = async (h, code, ready = '#imp, #opencopy') => { await h.page.locator(ready).waitFor({ state: 'detached' }); await h.page.evaluate((c) => { location.hash = '#/import/' + c; }, code); await h.page.waitForSelector(ready); await h.tick(400); };
const all = async (h) => { const s = await h.state(), gs = Object.values(s.groups).filter((g) => !g.deleted); return { s, gs, ex: Object.values(s.expenses).filter((e) => !e.deleted && gs.some((g) => g.id === e.gid)).map((e) => `${e.desc} ${e.amount}`).sort() }; };
const S1 = { e1: { ...exp('e1', { rah1: 30000 }, { me1: 10000, rah1: 10000, pri1: 10000 }), desc: 'Dinner' }, e2: { ...exp('e2', { rah1: 9000 }, { pri1: 9000 }), desc: 'Cab' } };
t('link: opened again it updates the copy, keeps what was added here, and Undo takes it back', { at: '#/people', bare: true, meName: 'Priya' }, async (h) => {
  await openLink(h, await linkOf({ expenses: S1 })); await h.page.locator('#imp').click(); await h.tick(600);
  const a = await all(h), g = a.gs[0]; assert.deepEqual(a.ex, ['Cab 9000', 'Dinner 30000']); const cab = Object.values(a.s.expenses).find((e) => e.desc === 'Cab').id;
  await h.page.evaluate(async (gid) => { const S = await import('/js/store.js'), me = S.state.me; S.upsertExpense({ gid, desc: 'Mine', amount: 500, date: Date.now(), category: 'food', paid: { [me]: 500 }, owed: { [me]: 500 }, split: { mode: 'exact', parts: { [me]: 500 } } }); S.state.people[g2()].name = 'Rahul K'; function g2() { return Object.values(S.state.people).find((p) => p.name === 'Rahul').id; } S.save(); }, g.id);
  await new Promise((r) => setTimeout(r, 5));
  const two = { ...S1, e1: { ...S1.e1, amount: 60000, paid: { rah1: 60000 }, owed: { me1: 20000, rah1: 20000, pri1: 20000 } }, e3: { ...exp('e3', { me1: 700 }, { pri1: 700 }), desc: 'Tea' } };
  await openLink(h, await linkOf({ expenses: two })); assert.equal(await h.page.locator('#who').count(), 0, 'asks again who you are'); await h.page.locator('#imp').click(); await h.tick(600);
  const b = await all(h); assert.equal(b.gs.length, 1); assert.equal(b.gs[0].id, g.id); assert.deepEqual(b.ex, ['Cab 9000', 'Dinner 60000', 'Mine 500', 'Tea 700']);
  assert.equal(b.s.expenses[cab].deleted, undefined, 'the unchanged one stays the same record'); assert.equal(Object.keys(b.s.people).length, 4, 'a renamed person is not added again');
  await h.page.getByRole('button', { name: 'Undo' }).click(); await h.tick(400); assert.deepEqual((await all(h)).ex, ['Cab 9000', 'Dinner 30000', 'Mine 500']);
});
t('link: the same or an older link changes nothing', { at: '#/people', bare: true, meName: 'Priya' }, async (h) => {
  const old = await linkOf({ expenses: { e1: S1.e1 } }); await new Promise((r) => setTimeout(r, 5)); const now = await linkOf({ expenses: S1 });
  await openLink(h, now); await h.page.locator('#imp').click(); await h.tick(600); const a = await all(h);
  for (const c of [now, old]) { await openLink(h, c); assert.equal(await h.page.locator('#imp').count(), 0); await h.page.waitForTimeout(600); /* as long as a person needs to see the page: a tap on the same spot before that is a repeat */ await h.page.locator('#opencopy').click(); await h.tick(500); assert.deepEqual((await all(h)).ex, a.ex); assert.equal((await all(h)).gs.length, 1); assert.match(h.page.url(), new RegExp('#/g/' + a.gs[0].id)); }
});
t('link: opened by the person who sent it, it opens their group; a deleted copy can be added again', { expenses: S1 }, async (h) => {
  const c = await linkOf({ expenses: S1 }); await openLink(h, c); await h.page.locator('#opencopy').click(); await h.tick(500); assert.match(h.page.url(), /#\/g\/g1$/); assert.equal((await all(h)).gs.length, 1);
  await h.page.evaluate(async () => { const S = await import('/js/store.js'); S.state.groups.g1.deleted = true; S.save(); }); await openLink(h, c); await h.page.locator('#imp').click(); await h.tick(600); assert.deepEqual((await all(h)).ex, ['Cab 9000', 'Dinner 30000']);
});
// What Splitwise exports: one column per person with paid minus share, and a total row per currency.
const SW = (rows, names = 'Kavya Rao,Rahul Jain,Rahul Mehta') => `Date,Description,Category,Cost,Currency,${names}\n\n${rows.join('\n')}\n\n2026-02-01,Total balance, , ,INR,0.00,0.00,0.00\n`;
const ROWS = ['2026-01-05,Dinner,Dining out,3000.00,INR,-1000.00,2000.00,-1000.00', '2026-01-06,"Cab, airport",Taxi,900.00,INR,600.00,-300.00,-300.00', '2026-01-07,Kavya R. paid Rahul J.,Payment,500.00,INR,500.00,-500.00,0.00'];
const splitwise = async (h, csv, btn = '#go') => { await h.page.evaluate(() => { location.hash = '#/settings'; }); await h.tick(500); await h.page.locator('#swcsv').setInputFiles({ name: 'goa-trip_2026-02-01_export.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) }); await h.page.waitForSelector('.sheet #go'); await h.tick(300); await h.page.locator('.sheet ' + btn).click(); await h.tick(600); };
const KAVYA = { at: '#/settings', bare: true, meName: 'Kavya' };
t('splitwise: balances, what was spent and people with one first name all come out right', KAVYA, async (h) => {
  await splitwise(h, SW(ROWS)); const { s, gs, ex } = await all(h); assert.deepEqual(ex, ['Cab, airport 90000', 'Dinner 300000', 'Kavya R. paid Rahul J. 50000']);
  const id = (n) => Object.keys(s.people).find((k) => s.people[k].name === n), bal = (p) => Object.values(s.expenses).reduce((a, e) => a + (e.paid[p] || 0) - (e.owed[p] || 0), 0);
  assert.deepEqual([bal(s.me), bal(id('Rahul Jain')), bal(id('Rahul Mehta'))], [10000, 120000, -130000]); assert.equal(gs[0].members.length, 3);
  for (const e of Object.values(s.expenses)) assert.equal(Object.values(e.owed).reduce((a, b) => a + b), e.amount, e.desc + ': shares are less than the bill');
});
t('splitwise: the same people name twice stay two', KAVYA, async (h) => {
  await splitwise(h, SW(ROWS, 'Kavya,Rahul,Rahul')); const { s, gs } = await all(h); assert.equal(gs[0].members.length, 3);
  assert.equal(Object.values(s.expenses).find((e) => e.desc === 'Dinner').amount, 300000); assert.equal(Object.keys(Object.values(s.expenses).find((e) => /^Cab/.test(e.desc)).owed).length, 3);
});
t('splitwise: another currency is kept, and gets a group of its own', KAVYA, async (h) => {
  await splitwise(h, SW([...ROWS, '2026-01-08,Ferry,Bus/train,60.00,USD,40.00,-20.00,-20.00'])); const { s, gs } = await all(h);
  assert.deepEqual(gs.map((g) => [g.cur || '₹', Object.values(s.expenses).filter((e) => e.gid === g.id).length]).sort(), [['$', 1], ['₹', 3]].sort());
});
t('splitwise: a later export updates the copy, with Undo; or it can be a new group', KAVYA, async (h) => {
  await splitwise(h, SW(ROWS)); const later = SW([ROWS[0].replace('3000.00,INR,-1000.00,2000.00', '3300.00,INR,-1100.00,2200.00').replace(/-1000\.00$/, '-1100.00'), ROWS[1], ROWS[2], '2026-01-09,Tea,Food,30.00,INR,20.00,-10.00,-10.00']);
  await splitwise(h, later); const b = await all(h); assert.equal(b.gs.length, 1); assert.deepEqual(b.ex, ['Cab, airport 90000', 'Dinner 330000', 'Kavya R. paid Rahul J. 50000', 'Tea 3000']);
  await h.page.getByRole('button', { name: 'Undo' }).click(); await h.tick(300); assert.deepEqual((await all(h)).ex, ['Cab, airport 90000', 'Dinner 300000', 'Kavya R. paid Rahul J. 50000']);
  await splitwise(h, later, '#gonew'); assert.equal((await all(h)).gs.length, 2);
});
t('splitwise: nobody is you until you say so', { ...KAVYA, meName: 'Zoya' }, async (h) => {
  await splitwise(h, SW(ROWS)); assert.equal((await all(h)).gs.length, 0); await h.page.locator('.sheet').getByRole('button', { name: 'Not in the list' }).click(); await h.tick(300); await h.page.locator('.sheet #go').click(); await h.tick(600);
  assert.equal((await all(h)).gs.length, 1);
});
t('mic: Hindi, then someone taken out and the payer changed in Hindi', { at: A }, async (h) => {
  for (const said of ['डिनर 1200 राहुल ने दिया', 'प्रिया को हटाओ', 'राहुल नहीं दीपक']) { await h.mic(); await h.say([[said, true]]); await h.tick(7000); await h.page.waitForSelector('#save'); await h.tick(300); }
  await h.page.locator('#save').click(); await h.tick(600);
  const e = Object.values((await h.state()).expenses)[0]; assert.equal(e.amount, 120000); assert.deepEqual(Object.keys(e.paid), ['dee1']); assert.ok(!('pri1' in e.owed), 'Priya still shares'); assert.ok('rah1' in e.owed, 'Rahul was dropped');
});
t('names: one name in another spelling or in Hindi is not asked about, a similar name is', { at: A, rename: { pri1: 'Shweta', dee1: 'Manish' } }, async (h) => {
  for (const [said, asked] of [['श्वेता ने टैक्सी 300 दी', 0], ['मनीष ने टैक्सी 300 दी', 0], ['taxi 300 paid by Manisha', 1]]) {
    await h.page.locator('#smart').fill(said); await h.tick(2600);
    assert.equal(await h.page.locator('[data-fixname]').count(), asked, said);
  }
});
t('names: with two Rahuls the app asks which one, and the choice sticks', { at: A, rename: { dee1: 'Rahul Jain', rah1: 'Rahul Mehta' } }, async (h) => {
  await h.page.locator('#smart').fill('cab 300 with Rahul'); await h.tick(2600);
  const chip = h.page.locator('[data-fixname]'); assert.match(await chip.innerText(), /Rahul Jain/); await chip.click(); await h.tick(300);
  await h.page.locator('.sheet').getByRole('button', { name: 'Rahul Mehta' }).click(); await h.tick(2600);
  assert.equal(await h.page.locator('#smart').inputValue(), 'cab 300 with Rahul Mehta'); assert.equal(await h.page.locator('[data-fixname]').count(), 0, 'asked again');
  await h.page.locator('#save').click(); await h.tick(600); const e = Object.values((await h.state()).expenses)[0]; assert.deepEqual(Object.keys(e.owed).sort(), ['me1', 'rah1']);
  await h.page.evaluate(() => { location.hash = '#/g/g1/report'; }); await h.page.waitForSelector('#view table'); assert.match(await h.page.locator('#view table').last().innerText(), /Rahul Mehta/);
});
for (const [how, turns] of [['in a second go', [[['dinner 1200 paid by Rahul', true]], [['not Rahul, Priya', true]]]], ['while the mic is still open', [[['dinner 1200 paid by Rahul', true], ['not Rahul Priya', true]]]]]) t(`mic: a wrong name put right by voice, ${how}`, { at: A }, async (h) => {
  for (const said of turns) { await h.mic(); await h.say(said); await h.tick(7000); await h.page.waitForSelector('#save'); await h.tick(300); }
  assert.equal(await h.page.locator('#smart').inputValue(), 'dinner 1200 paid by Priya'); await h.page.locator('#save').click(); await h.tick(600);
  assert.deepEqual(Object.values((await h.state()).expenses)[0].paid, { pri1: 120000 });
});
t('link: made on an old iPhone it opens on a new one, and an old one says why it cannot open a new link', { at: '#/people', bare: true, meName: 'Priya' }, async (h) => {
  const small = await linkOf({ expenses: S1 }, {}, false), long = await linkOf({ expenses: S1 }, {}, true);
  assert.ok(long.length > small.length); await openLink(h, long); await h.page.locator('#imp').click(); await h.tick(600); assert.deepEqual((await all(h)).ex, ['Cab 9000', 'Dinner 30000']);
  await h.page.evaluate(() => { delete window.DecompressionStream; }); await openLink(h, small, '#view .empty'); assert.match(await h.page.locator('#view').innerText(), /cannot open this link[\s\S]*invite/);
});
t('account: All debts, and a number from contacts, reach my other phone', { at: '#/g/g1/balances', group: { updatedAt: 1 } }, async (h) => {
  const { mergeState } = await import('../../js/backup.js'), old = structuredClone(await h.state()), id = Object.values(old.people).find((p) => p.name === 'Priya').id;
  await h.page.locator('[data-act=toggleSimplify]').click(); await h.tick(600);
  await h.page.evaluate(() => { Object.defineProperty(navigator, 'contacts', { configurable: true, value: { select: async () => [{ name: ['Priya'], tel: ['98765 43210'] }] } }); location.hash = '#/g/g1/members'; });
  await h.tick(600); await h.page.locator('[data-act=contactsToGroup]').click(); await h.tick(900);
  const mine = await h.state(); assert.equal(mine.groups.g1.simplify, false); assert.match(mine.people[id].phone, /43210$/);
  const there = structuredClone(old); Object.assign(there.groups.g1, { members: [...there.groups.g1.members, 'zz'], updatedAt: mine.groups.g1.updatedAt + 9e6 }); // someone was added there a little later
  for (const m of [mergeState(structuredClone(old), mine), mergeState(there, mine), mergeState(structuredClone(mine), there)]) { assert.equal(m.groups.g1.simplify, false); assert.match(m.people[id].phone, /43210$/); }
});
t('report: someone removed from the group is still in the table, so the columns add up', tripFrom, async (h) => {
  await h.page.evaluate(() => { location.hash = '#/g/g1/report'; }); await h.page.waitForSelector('#view table'); await h.tick(300);
  const text = await h.page.locator('#view table').first().innerText(); assert.match(text, /Deepak/); assert.match(text, /\$200/); assert.match(text, /\$300/);
});
t('report: real dates, my own name, and who got a payment, as friends read it later', { groups: { g1: { id: 'g1', name: 'गोवा', members: ['me1', 'dee1'], createdAt: T0, simplify: true, hue: 20 } }, expenses: { a1: exp('a1', { me1: 10000 }, { me1: 5000, dee1: 5000 }), p1: { ...exp('p1', { dee1: 2000 }, { me1: 2000 }), kind: 'settle', desc: 'Settlement' } } }, async (h) => {
  await h.page.evaluate(() => { const s = JSON.parse(localStorage['hisaab:v1']); s.expenses.a1.date = s.expenses.p1.date = Date.now(); localStorage['hisaab:v1'] = JSON.stringify(s); location.hash = '#/g/g1/report'; }); await h.page.reload(); await h.page.waitForSelector('#view table');
  const text = await h.page.locator('#view').innerText(), day = await h.page.evaluate(() => new Date().getDate() + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][new Date().getMonth()]);
  assert.doesNotMatch(text, /\b(Today|You)\b/); assert.ok(text.includes(`${day} to ${day}`)); assert.match(text, /Settlement\s+to Namit\s+Deepak/);
  await h.page.setViewportSize({ width: 375, height: 800 }); assert.ok(await h.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});
// A trip in dollars: Priya is in Namit's family, Rahul has no family, one payment back.
const day = (n) => T0 + n * DAY;
const TRIP = { at: '#/g/g1/report', ready: '.rp', group: { cur: '$', families: { pri1: 'me1' } }, rename: { rah1: 'राहुल शर्मा' }, expenses: {
  h: { ...exp('h', { me1: 60000 }, { me1: 20000, dee1: 20000, rah1: 20000 }), desc: 'Hotel', category: 'travel' },
  f: { ...exp('f', { dee1: 30000 }, { pri1: 10000, dee1: 10000, rah1: 10000 }), desc: 'Dinner', date: day(1) },
  c: { ...exp('c', { rah1: 10000 }, { dee1: 5000, rah1: 5000 }), desc: 'Cab', category: 'travel', date: day(1) },
  p: { ...exp('p', { dee1: 5000 }, { me1: 5000 }), desc: 'Settlement', kind: 'settle', date: day(2) } } };
const bigTrip = () => ({ ...TRIP, group: { ...TRIP.group, cur: '₹' }, expenses: { ...TRIP.expenses, ...Object.fromEntries(Array.from({ length: 120 }, (_, i) => ['x' + i, { ...exp('x' + i, { [['me1', 'dee1', 'rah1'][i % 3]]: 12345 + i * 700 }, { me1: 4115 + i * 700, dee1: 4115, rah1: 4115 }), desc: i % 7 ? ['Chai', 'समोसा और चाय', 'Petrol'][i % 3] + ' ' + i : 'A long description that needs more than one line in the table, number ' + i, category: ['food', 'fuel', 'shopping', 'fun'][i % 4], date: day(i % 9) }])) } });
const savedPDF = async (h) => { const [d] = await Promise.all([h.page.waitForEvent('download'), h.page.getByRole('button', { name: 'Download PDF' }).click()]); return { name: d.suggestedFilename(), file: await d.path() }; };
t('report: types, days, people and sentences, with a family as one and dollars', TRIP, async (h) => {
  const x = (await h.page.locator('#view').innerText()).replace(/[ \t\u00a0]+/g, ' ');
  for (const re of [/Total spent\s+\$1,000/, /Per family or person\s+\$333\.33\s+average for 3/, /Per day\s+\$500\s+over 2 days/, /Expenses\s+3/, /Travel took 70% of the money, \$700\. Next is Food & drinks with 30%/, /The biggest day was \d+ Nov 2023: \$600 on 1 expense\./, /biggest expense was Hotel: \$600, 60% of the total/, /Namit's family paid the most: \$600/, /1 payment between people, \$50 in all, is not counted/,
    /Namit's family\s+\$600\s+\$300\s+\+\$250\s+Most on Travel: \$200/, /Deepak\s+\$300\s+\$350\s+0/, /राहुल शर्मा\s+\$100\s+\$350\s+-\$250/, /राहुल शर्मा pays Namit's family\s+\$250/, /A family counts as one/]) assert.match(x, re);
  assert.doesNotMatch(x, /₹|Priya\s+\$/);
  for (const [theme, n] of [['light', 1], ['dark', 2]]) { await h.page.setViewportSize({ width: 390, height: 844 }); await h.page.evaluate((v) => { document.documentElement.dataset.theme = v; }, theme); await h.tick(900); await h.page.waitForTimeout(700); assert.ok(await h.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits'); if (process.env.SHOT) await h.page.screenshot({ path: `${process.env.SHOT}/report-${theme}.png`, fullPage: true }); }
});
t('report: the PDF is a real file with every page, and opens in a PDF reader', { ...bigTrip() }, async (h) => {
  const { name, file } = await savedPDF(h), b = await readFile(file), text = b.toString('latin1');
  assert.equal(name, 'Goa report.pdf'); assert.equal(text.slice(0, 5), '%PDF-');
  const n = +text.match(/\/Count (\d+)/)[1]; assert.ok(n > 4 && n < 12, n + ' pages'); assert.equal(text.match(/\/Type \/Page /g).length, n);
  assert.equal(text.slice(+text.match(/startxref\n(\d+)/)[1]).slice(0, 4), 'xref'); assert.ok(b.length < n * 500000, 'size ' + b.length);
  if (process.env.SHOT) await fsp.copyFile(file, process.env.SHOT + '/sample.pdf');
  // Another program's view of the file, where one is installed.
  let info; try { info = execFileSync('pdfinfo', [file], { encoding: 'utf8' }); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (info) { assert.match(info, new RegExp(`Pages:\\s+${n}\\b`)); assert.match(info, /A4/); assert.match(info, /Title:\s+Goa report/); }
});
t('report: Share gives the file to the phone in the tap itself, and a closed menu is no error', TRIP, async (h) => {
  await h.page.evaluate(() => { window.shared = []; navigator.canShare = (d) => !!d.files; navigator.share = async (d) => { window.shared.push([d.files[0].name, d.files[0].type, d.files[0].size > 9000, navigator.userActivation.isActive]); throw new DOMException('closed', 'AbortError'); }; });
  await until(h, async () => { await h.page.getByRole('button', { name: 'Share', exact: true }).click(); return h.page.evaluate(() => window.shared.length); }, 300);
  assert.deepEqual(await h.page.evaluate(() => window.shared[0]), ['Goa report.pdf', 'application/pdf', true, true]); assert.doesNotMatch((await h.page.locator('.toast').allInnerTexts()).join(), /wrong|Saved/);
});
t('report: a tap before the file is ready gets a second tap, and a phone that cannot share files saves it', TRIP, async (h) => {
  await h.page.evaluate(() => { window.shared = []; navigator.canShare = () => true; navigator.share = async (d) => { window.shared.push(d.files[0].name); }; const P = HTMLCanvasElement.prototype, real = P.toBlob; P.toBlob = function (ok, ...a) { window.go = () => { P.toBlob = real; real.call(this, ok, ...a); }; }; });
  await h.page.evaluate(() => import('./js/store.js').then((S) => { S.upsertExpense({ id: 'c', desc: 'Taxi' }); S.flush(); location.hash = '#/g/g1'; })); await h.tick(300); await goTo(h, '#/g/g1/report');
  await h.page.getByRole('button', { name: 'Share', exact: true }).click(); await until(h, () => h.page.evaluate(() => !!window.go)); assert.equal(await h.page.evaluate(() => window.shared.length), 0);
  await h.page.evaluate(() => window.go()); const again = h.page.locator('.toast button'); await again.waitFor(); await again.click(); assert.deepEqual(await h.page.evaluate(() => window.shared), ['Goa report.pdf']);
  await h.page.evaluate(() => { navigator.canShare = () => false; }); const [d] = await Promise.all([h.page.waitForEvent('download'), h.page.getByRole('button', { name: 'Share', exact: true }).click()]); assert.equal(d.suggestedFilename(), 'Goa report.pdf');
});
t('report: Insights leads to it, and it opens and makes its PDF without internet', { ...TRIP, at: '#/g/g1/insights', ready: '#nav a', sw: true }, async (h) => {
  await h.page.evaluate(async () => { await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; }); await h.page.reload(); assert.equal(await h.page.evaluate(() => !!navigator.serviceWorker.controller), true);
  await h.page.context().setOffline(true); await h.page.reload();
  await h.page.getByText('Full report').click(); await h.page.waitForSelector('.rp'); await h.tick(3000); assert.equal((await savedPDF(h)).name, 'Goa report.pdf');
  await goTo(h, '#/shortcut'); await h.tick(300); assert.match(await h.page.locator('#view').innerText(), /Screenshot in, expense out/);
});
t('report: a group with nothing in it says so', { at: '#/g/g1/report', ready: '#view .empty' }, async (h) => { assert.match(await h.page.locator('#view').innerText(), /Nothing to report yet/); assert.equal(await h.page.locator('[data-act=reportSave]').count(), 0); });
t('balance picture: both names of a payment, everyone, and no text over another', { at: '#/g/g1' }, async (h) => {
  const said = await h.page.evaluate(async () => {
    const out = [], P = CanvasRenderingContext2D.prototype, real = P.fillText; P.fillText = function (s, x, y) { const w = this.measureText(s).width; out.push({ s, y, l: this.textAlign === 'right' ? x - w : this.textAlign === 'center' ? x - w / 2 : x, r: this.textAlign === 'right' ? x : x + w, h: this.canvas.height }); return real.apply(this, arguments); };
    const long = 'Deepak Venkataraghavan Subramaniam', n = [long, ...Array.from({ length: 11 }, (_, i) => 'Friend ' + i)];
    await (await import('/js/card.js')).balanceCard({ title: 'Goa', subtitle: '', total: '₹1', rows: n.slice(1).map((x) => ({ from: long, to: x, amount: '₹12,34,567.10' })), people: n.map((name) => ({ name, net: '-₹12,34,567.10', sign: -1 })), footer: 'x' });
    P.fillText = real; return out;
  });
  for (let i = 0; i < 11; i++) { assert.ok(said.some((t) => t.s.includes('→') && t.s.endsWith(`Friend ${i}`)), `payment to ${i}`); assert.ok(said.some((t) => t.s === `Friend ${i}`), `balance of ${i}`); }
  for (const a of said) { assert.ok(a.y < a.h); for (const b of said) if (a !== b && Math.abs(a.y - b.y) < 20) assert.ok(a.r <= b.l || b.r <= a.l, `${a.s} over ${b.s}`); }
});
// Two windows of the app over the same storage. `store` is the app's own store module, as its screens use it.
const second = async (h, at = '#/g/g1') => { const p = await h.page.context().newPage(); p.setDefaultTimeout(5000); await p.goto(base + at); await p.waitForSelector('#nav a'); return p; };
const put = (page, id, extra = {}) => page.evaluate(async ([i, x]) => { const S = await import('/js/store.js'); S.upsertExpense({ id: i, gid: 'g1', kind: 'expense', desc: i, amount: 1000, date: 1700000000000, category: 'food', paid: { me1: 1000 }, owed: { dee1: 1000 }, split: { mode: 'exact', parts: { dee1: 1000 } }, ...x }); }, [id, extra]);
const names = async (page) => Object.values(await page.evaluate(() => JSON.parse(localStorage.getItem('hisaab:v1')).expenses)).filter((e) => !e.deleted).map((e) => e.desc).sort().join();
const wait = (h, ms = 400) => h.page.waitForTimeout(ms).then(() => h.tick(ms));
t('windows: expenses added in two windows at the same moment are both kept', { at: '#/g/g1' }, async (h) => {
  const p2 = await second(h); await Promise.all([put(h.page, 'one'), put(p2, 'two')]); await wait(h);
  await p2.waitForTimeout(400); assert.equal(await names(h.page), 'one,two');
  for (const p of [h.page, p2]) await p.locator('#view', { hasText: /one[^]*two|two[^]*one/ }).waitFor();
});
for (const first of [false, true]) t(`windows: a write that never saw my last expense does not take it away${first ? ', on the first write too' : ''}`, { at: '#/g/g1' }, async (h) => {
  if (!first) { await put(h.page, 'zero'); await wait(h); }
  // The other window read the store before "one" was in it, and writes after.
  await h.page.evaluate(() => { window.before = localStorage.getItem('hisaab:v1'); }); await put(h.page, 'one'); await wait(h);
  await h.page.evaluate(() => { const s = JSON.parse(window.before); s.expenses.two = { ...JSON.parse(localStorage.getItem('hisaab:v1')).expenses.one, id: 'two', desc: 'two' }; s.w = { id: 'other', on: s.w?.id }; const newValue = JSON.stringify(s); localStorage.setItem('hisaab:v1', newValue); dispatchEvent(new StorageEvent('storage', { key: 'hisaab:v1', newValue })); });
  await wait(h); assert.equal(await names(h.page), first ? 'one,two' : 'one,two,zero');
});
t('windows: one that slept through a change does not undo it', { at: '#/g/g1', expenses: { old: { ...exp('old', { me1: 500 }, { dee1: 500 }), desc: 'old' } } }, async (h) => {
  // A page kept in memory by the browser hears nothing.
  const p2 = await h.page.context().newPage(); await p2.addInitScript(() => addEventListener('storage', (e) => e.stopImmediatePropagation(), true));
  await p2.goto(base + '#/g/g1'); await p2.waitForSelector('#nav a');
  await put(h.page, 'one'); await h.page.evaluate(async () => { (await import('/js/store.js')).softDelete('old'); }); await wait(h);
  await p2.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide'))); assert.equal(await names(h.page), 'one', 'after closing the other');
  await put(p2, 'two'); await p2.waitForTimeout(400); assert.equal(await names(h.page), 'one,two', 'after adding in the other');
});
t('windows: Erase everything leaves nothing, with a second window open too', { at: '#/settings', expenses: { e1: exp('e1', { me1: 9000 }, { me1: 9000 }) } }, async (h) => {
  const p2 = await second(h), left = () => p2.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('hisaab:v1'))?.expenses || {}).length);
  await h.page.locator('[data-act=wipe]').click(); await h.page.locator('.sheet [data-ok]').click(); await h.page.waitForTimeout(3600); await h.tick(3500); await h.page.waitForTimeout(800);
  assert.equal(await left(), 0, 'after erasing'); await p2.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide'))); assert.equal(await left(), 0, 'after closing the other window');
});
t('windows: typing is not interrupted when the other window adds something', { at: A }, async (h) => {
  const p2 = await second(h); await h.page.locator('#smart').click(); await h.page.keyboard.type('dinner 12');
  await put(p2, 'two'); await p2.waitForTimeout(300); await h.tick(300); await h.page.keyboard.type('00 paid by Rahul');
  assert.equal(await val(h.page, '#smart'), 'dinner 1200 paid by Rahul');
  await h.tick(2600); await h.page.locator('#save').click(); await wait(h, 600);
  assert.equal((await names(h.page)).toLowerCase(), 'dinner,two');
});
// 300 expenses, 6 of them with a bill photo: a full phone, moved to an empty one through the backup file.
const many = Object.fromEntries(Array.from({ length: 300 }, (_, i) => { const id = 'x' + i, a = 10001 + i * 7; return [id, { ...exp(id, { [i % 2 ? 'dee1' : 'me1']: a }, { me1: a - 3000, pri1: 3000 }), ...(i < 6 ? { receiptId: 'ph' + i } : {}) }]; }));
const photo = (page, id) => page.evaluate((k) => new Promise((ok) => { const r = indexedDB.open('hisaab', 1); r.onupgradeneeded = () => r.result.createObjectStore('receipts'); r.onsuccess = () => { const g = r.result.transaction('receipts').objectStore('receipts').get(k); g.onsuccess = async () => { const b = g.result; r.result.close(); ok(b ? [b.type, b.size, (await b.text()).slice(-4)] : null); }; }; }), id);
t('backup: a restore on an empty phone brings back every record and bill photo', { at: '#/settings', expenses: many, group: { weights: { pri1: 2 }, budget: 5000000 } }, async (h) => {
  await h.page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('hisaab', 1); r.onupgradeneeded = () => r.result.createObjectStore('receipts'); r.onsuccess = () => { const tx = r.result.transaction('receipts', 'readwrite'); for (let i = 0; i < 6; i++) tx.objectStore('receipts').put(new Blob(['x'.repeat(200000) + 'end' + i], { type: 'image/jpeg' }), 'ph' + i); tx.oncomplete = () => { r.result.close(); ok(); }; }; }));
  const before = await h.state();
  const [dl] = await Promise.all([h.page.waitForEvent('download'), h.page.locator('[data-act=export]').click()]);
  const file = await dl.path();
  // The empty phone.
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  try {
    await ctx.route((u) => /workers\.dev|accounts\.google/.test(u.href), (r) => r.abort());
    const p2 = await ctx.newPage(); p2.setDefaultTimeout(5000);
    await p2.addInitScript(() => { if (!localStorage.getItem('hisaab:v1')) localStorage.setItem('hisaab:v1', JSON.stringify({ v: 1, me: 'new1', people: { new1: { id: 'new1', name: 'New', createdAt: 1 } }, groups: {}, expenses: {}, settings: { flags: { telemetry: false } } })); });
    await p2.goto(base + '#/settings'); await p2.waitForSelector('#restore', { state: 'attached' });
    const t0 = Date.now();
    await p2.locator('#restore').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: readFileSync(file) });
    await p2.locator('.sheet [data-ok]').click(); await p2.waitForSelector('text=Restored');
    const ms = Date.now() - t0;
    await p2.reload(); await p2.waitForSelector('#nav a');
    const after = await p2.evaluate(() => JSON.parse(localStorage.getItem('hisaab:v1')));
    for (const k of ['me', 'people', 'groups', 'expenses', 'comments']) assert.deepEqual(after[k], before[k], k + ' differ');
    assert.equal(after.photos, undefined, 'photos stay out of the main store');
    for (let i = 0; i < 6; i++) assert.deepEqual(await photo(p2, 'ph' + i), ['image/jpeg', 200004, 'end' + i], 'photo ' + i);
    if (process.env.TIMES) console.log(`     restore took ${ms} ms, file ${(readFileSync(file).length / 1e6).toFixed(1)} MB`);
  } finally { await ctx.close(); }
});
t('backup: with no room left it says so until there is, and the backup holds what was not stored', { at: A }, async (h) => {
  await h.page.evaluate(() => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'hisaab:v1' && window.__full) throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); }; window.__full = true; });
  const add = async (text) => { await h.page.locator('#smart').fill(text); await h.tick(2600); await h.page.locator('#save').click(); await h.page.waitForTimeout(300); await h.tick(1000); };
  await add('dinner 1200 paid by Rahul');
  assert.equal(Object.keys((await h.state()).expenses).length, 0); assert.match(await h.page.locator('#full').innerText(), /lost when you close the app/);
  await h.tick(20000); assert.equal(await h.page.locator('#full').count(), 1);
  if (process.env.SHOT) await h.page.screenshot({ path: path.join(process.env.SHOT, 'full.png') });
  const [d] = await Promise.all([h.page.waitForEvent('download'), h.page.locator('#full [data-act=export]').click()]);
  assert.deepEqual(Object.values(JSON.parse(readFileSync(await d.path())).expenses).map((e) => e.amount), [120000]);
  await h.page.evaluate(() => { window.__full = false; location.hash = '#/add?g=g1'; }); await h.page.waitForSelector('#smart'); await h.tick(500);
  await add('cab 300'); assert.equal(await h.page.locator('#full').count(), 0); assert.equal(Object.keys((await h.state()).expenses).length, 2);
});
t('account: a cloud copy that does not fit on this phone is never overwritten', { at: '#/settings', expenses: { e1: exp('e1', { me1: 9000 }, { me1: 9000 }) }, settings: { account: { session: 'x', email: 'a@b.c', rev: 1 } } }, async (h) => {
  // The server as it is: an upload counts only with the newest number.
  const puts = [], cloud = { rev: 7, data: { v: 1, me: 'me1', people: backupFile.people, groups: backupFile.groups, expenses: {} } };
  await h.page.addInitScript(() => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'hisaab:v1' && v.includes('Kerala')) throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); }; });
  await h.page.context().route((u) => u.pathname === '/me/backup', (r) => {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' }, m = r.request().method();
    if (m !== 'PUT') return r.fulfill({ json: { ...cloud, at: T0 }, headers: cors });
    const { rev } = r.request().postDataJSON(); puts.push(rev);
    return r.fulfill(rev === cloud.rev ? { json: { rev: rev + 1, at: T0 }, headers: cors } : { status: 409, json: {}, headers: cors });
  });
  await h.page.reload(); await h.page.waitForSelector('#nav a'); await h.page.waitForTimeout(600); await h.tick(6000); await h.page.waitForTimeout(300);
  await h.page.locator('[data-act=backupNow]').click(); await h.page.waitForTimeout(600); await h.tick(300);
  assert.ok(!puts.includes(7), 'overwrote the cloud copy, uploads: ' + puts); assert.ok(puts.length, 'nothing was tried');
  assert.match(await h.page.locator('body').innerText(), /does not fit on this phone/);
  assert.ok((await h.state()).expenses.e1);
});
t('account: sign out on all phones, and a failure keeps you signed in', { at: '#/settings', settings: { account: { session: 'x', email: 'a@b.c', rev: 1 } } }, async (h) => {
  let status = 500; const calls = [];
  if (process.env.SHOT) { await h.page.locator('[data-act=signOutAll]').scrollIntoViewIfNeeded(); await h.page.screenshot({ path: process.env.SHOT + '/account.png' }); }
  await h.page.route((u) => u.pathname.startsWith('/me/'), (r) => { calls.push(r.request().method() + new URL(r.request().url()).pathname); return r.fulfill({ status, json: {}, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' } }); });
  const press = async () => { await h.page.waitForTimeout(300); await h.page.locator('[data-act=signOutAll]').click(); await h.page.locator('.sheet [data-ok]').click(); };
  await press(); await h.page.waitForSelector('text=Could not sign out the other phones');
  assert.ok((await h.state()).settings.account);
  status = 200; await press(); await h.page.waitForSelector('text=Signed out on all phones');
  assert.equal((await h.state()).settings.account, undefined); assert.ok(calls.includes('POST/me/signout-all'));
});
for (const [on, lang] of [[true, 'hi-IN'], [false, 'en-IN']]) t(`mic: Speak in Hindi ${on ? 'on' : 'off'} listens in ${lang}`, { settings: { flags: { telemetry: false, voiceHindi: on } } }, async (h) => {
  await h.mic(); assert.equal(await h.page.evaluate(() => window.__sr.cur.lang), lang);
  await h.say([['पिज़्ज़ा 900 दीपक ने दिए', true]]);
  const text = await h.page.locator('.listen').innerText();
  assert.match(text, /pizza 900 deepak ne diye/i); assert.match(text, /Paid by\s+Deepak/);
});
t('open: a slow font server does not hold up the page, and its fonts are used once they come', {}, async (h) => {
  const ctx = h.page.context(), p = await ctx.newPage();
  await ctx.route(/fonts\.googleapis/, async (r) => { await new Promise((ok) => setTimeout(ok, 2500)); await r.fulfill({ contentType: 'text/css', body: ':root{--sheet:1}' }).catch(() => {}); });
  const at = Date.now(); await p.goto(base, { waitUntil: 'commit' }); await p.waitForSelector('#smart, #view .list', { timeout: 6000 });
  assert.ok(Date.now() - at < 1500, `usable after ${Date.now() - at} ms`);
  await p.waitForTimeout(3000); assert.equal(await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--sheet')), '1');
});
t('nav: the side menu never covers the page on a wide screen', {}, async (h) => {
  for (const at of ['#/g/g1', '#/add?g=g1', '#/people', '#/settings']) {
    await h.page.goto(base + at); await h.tick(600);
    const over = await h.page.evaluate(() => { const n = document.querySelector('#nav').getBoundingClientRect(), c = document.querySelector('#view > *').getBoundingClientRect(); return n.width ? Math.round(n.right - c.left) : 0; });
    assert.ok(over <= 0, `${at}: covered by ${over} px`);
  }
});
t('nav: tapping through pages faster than the animation shows no error', {}, async (h) => {
  for (const wait of [0, 5, 20, 60]) {
    await h.page.evaluate(async (ms) => { for (const p of ['groups', 'people', 'g/g1', 'g/g1/balances', 'stats', 'g/g1']) { location.hash = '#/' + p; await new Promise((r) => setTimeout(r, ms)); } }, wait);
    await h.page.waitForTimeout(150);
  }
  assert.equal(await h.page.getByText('Something went wrong').count(), 0);
});
t('balances: who pays whom comes first, with your own payments on top', { at: '#/g/g1/balances', expenses: { e1: exp('e1', { dee1: 90000 }, { rah1: 60000, pri1: 30000 }), e2: exp('e2', { dee1: 20000 }, { me1: 20000 }) } }, async (h) => {
  const text = await h.page.locator('#view').innerText();
  assert.ok(text.indexOf('Who pays whom') < text.indexOf('Everyone'));
  const cards = await h.page.locator('.stack > *').allInnerTexts();
  assert.equal(cards.length, 3); assert.match(cards[0], /You/);
});
{
  // You owe Priya 1,500.
  const owe = { at: '#/g/g1/balances', expenses: { e1: exp('e1', { pri1: 150000 }, { me1: 150000 }) } };
  const open = async (h) => { await h.page.locator('[data-act=settle]').first().click(); await h.page.waitForSelector('#sa'); };
  const pays = async (h) => Object.values((await h.state()).expenses).filter((e) => e.kind === 'settle' && !e.deleted).map((e) => e.amount);
  for (const [typed, want] of [['1,200', 120000], ['₹1,200.50', 120050], [' 1 200 ', 120000], ['500', 50000]]) t(`settle: "${typed}" is recorded as typed`, owe, async (h) => {
    await open(h); await h.page.locator('#sa').fill(typed); await h.page.locator('#ok').click(); await h.tick(300);
    assert.deepEqual(await pays(h), [want]);
  });
  const lakh = { at: '#/g/g1/balances', expenses: { e1: exp('e1', { me1: 20000000 }, { me1: 5000000, dee1: 5000000, pri1: 5000000, rah1: 5000000 }) } };
  t('payment: a friend gives a part now and a part later, and the debt goes down each time', lakh, async (h) => {
    const rec = h.page.getByRole('button', { name: 'Record a payment' }), left = () => h.page.locator('#left').innerText();
    const card = async () => (await h.page.locator('#view .card').filter({ hasText: 'Deepak' }).first().innerText()).match(/₹[\d,]+/)[0];
    for (const [give, says, then] of [['20000', '₹30,000 left to pay', '₹30,000'], ['10000', '₹20,000 left to pay', '₹20,000']]) {
      await rec.click(); await h.page.waitForSelector('#sa'); assert.equal(await val(h.page, '#sa'), '');
      await h.page.locator('#pf').selectOption('dee1'); assert.equal(await val(h.page, '#pt'), 'me1'); assert.match(await left(), /Deepak owes you/);
      await h.page.locator('#sa').fill(give); assert.equal(await left(), says);
      if (process.env.SHOT) await h.page.screenshot({ path: path.join(process.env.SHOT, 'pay.png') });
      await h.page.locator('#ok').click(); await h.tick(600); await h.page.waitForTimeout(300); assert.equal(await card(), then);
    }
    assert.match(await h.page.locator('#view').innerText(), /Payments\s*2/);
    if (process.env.SHOT) await h.page.screenshot({ path: path.join(process.env.SHOT, 'balances.png'), fullPage: true });
    // Change one, then delete it.
    const p = Object.values((await h.state()).expenses).find((e) => e.amount === 2000000);
    await goTo(h, `#/e/${p.id}/edit`); await h.page.locator('#amt').fill('25000'); await h.tick(300); await h.page.locator('#save').click(); await h.page.waitForTimeout(300); await h.tick(1000);
    await goTo(h, '#/g/g1/balances'); assert.equal(await card(), '₹15,000');
    await goTo(h, '#/e/' + p.id); await h.page.locator('[data-act=delExpense]').click(); await h.tick(400); const ok = h.page.locator('.sheet [data-ok]'); if (await ok.count()) await ok.click(); await h.tick(600);
    await goTo(h, '#/g/g1/balances'); assert.equal(await card(), '₹40,000');
  });
  t('payment: between two others, on an earlier date, also with nothing owed', { at: '#/g/g1/balances' }, async (h) => {
    await h.page.getByRole('button', { name: 'Record a payment' }).click(); await h.page.waitForSelector('#sa');
    await h.page.locator('#pt').selectOption('rah1'); await h.page.locator('#pf').selectOption('pri1');
    await h.page.locator('#pf').selectOption('rah1'); assert.deepEqual([await val(h.page, '#pf'), await val(h.page, '#pt')], ['rah1', 'pri1']); // same person: they swap
    await h.page.locator('#sa').fill('750'); assert.match(await h.page.locator('#left').innerText(), /₹750 more than owed. Priya will owe Rahul ₹750/);
    const day = await h.page.evaluate(() => { const d = new Date(Date.now() - 3 * 864e5); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); });
    await h.page.locator('#pd').fill(day); await h.page.locator('#ok').click(); await h.tick(400);
    const [e] = Object.values((await h.state()).expenses); assert.deepEqual([e.kind, e.amount, e.paid, e.owed], ['settle', 75000, { rah1: 75000 }, { pri1: 75000 }]);
    assert.equal(new Date(e.date).toLocaleDateString('en-CA'), day);
  });
  t('payment: from a person page it is between you and them, with a UPI link for the typed amount', { at: '#/p/dee1', expenses: { e1: exp('e1', { dee1: 100000 }, { me1: 50000, dee1: 50000 }) } }, async (h) => {
    await h.page.evaluate(() => { const s = JSON.parse(localStorage.getItem('hisaab:v1')); s.people.dee1.upi = 'dee@okaxis'; localStorage.setItem('hisaab:v1', JSON.stringify(s)); }); await h.page.reload(); await h.page.waitForSelector('[data-act=payPerson]');
    await h.page.locator('[data-act=payPerson]').click(); await h.page.waitForSelector('#sa');
    assert.deepEqual([await val(h.page, '#pf'), await val(h.page, '#pt')], ['me1', 'dee1']); assert.equal(await h.page.locator('#pu').isVisible(), false);
    await h.page.locator('#sa').fill('200'); assert.match(await h.page.locator('#pu').getAttribute('href'), /am=200(\.00)?\b/);
    await h.page.locator('#ok').click(); await h.tick(400);
    assert.deepEqual(Object.values((await h.state()).expenses).filter((e) => e.kind === 'settle').map((e) => e.paid), [{ me1: 20000 }]);
  });
  t('settle: part, too much and undo say what is left', owe, async (h) => {
    const left = () => h.page.locator('#left').innerText();
    await open(h); assert.match(await left(), /a part is fine/); assert.equal(await h.page.locator('#sa').inputValue(), '');
    await h.page.locator('#pa').click(); assert.match(await left(), /Settles it in full/);
    await h.page.locator('#sa').fill('500'); assert.match(await left(), /₹1,000 left to pay/);
    await h.page.locator('#sa').fill('1800'); assert.match(await left(), /₹300 more than owed\. Priya will owe you ₹300/);
    await h.page.locator('#sa').fill('abc'); assert.ok(await h.page.locator('#ok').isDisabled());
    await h.page.locator('#sa').fill('500'); await h.page.locator('#ok').click(); await h.tick(300);
    assert.match(await h.page.locator('.stack').innerText(), /₹1,000/);
    await h.page.getByRole('button', { name: 'Undo' }).click(); await h.tick(300);
    assert.deepEqual(await pays(h), []); assert.match(await h.page.locator('.stack').innerText(), /₹1,500/);
  });
  t('add: shares typed with commas are read in full', { at: A }, async (h) => {
    await h.page.locator('#smart').fill('villa 4000 with Priya'); await h.tick(2600);
    await h.page.locator('[data-mode=exact]').click(); await h.tick(300);
    await h.page.locator('[data-part=me1]').fill('1,500'); await h.page.locator('[data-part=pri1]').fill('2,500');
    await h.page.locator('#save').click(); await h.tick(1500);
    assert.deepEqual(Object.values((await h.state()).expenses).map((e) => [e.owed.me1, e.owed.pri1]), [[150000, 250000]]);
  });
  for (const how of ['click', 'Tab']) t(`add: moving between share boxes by ${how} keeps every number`, { at: A }, async (h) => {
    await h.page.locator('#smart').fill('villa 4000 with Priya'); await h.tick(2600);
    await h.page.locator('[data-mode=exact]').click(); await h.tick(300);
    const type = async (n) => { await h.page.keyboard.press('ControlOrMeta+a'); await h.page.keyboard.type(n); };
    await h.page.locator('[data-part=me1]').click(); await type('1500');
    if (how === 'click') await h.page.locator('[data-part=pri1]').click(); else { await h.page.keyboard.press('Tab'); await h.page.keyboard.press('Tab'); }
    assert.match(await h.page.locator('[data-live=split]').innerText(), /₹500 left/);
    await type('2500');
    assert.equal(await val(h.page, '[data-part=pri1]'), '2500');
    assert.equal(await h.page.locator('[data-live=split]').innerText(), 'Adds up');
    await h.page.locator('#save').click(); await h.tick(1500);
    assert.deepEqual(Object.values((await h.state()).expenses).map((e) => [e.owed.me1, e.owed.pri1]), [[150000, 250000]]);
  });
  t('add: moving between payer boxes keeps every number', { at: A }, async (h) => {
    await h.page.locator('#smart').fill('villa 4000 paid by me and Priya'); await h.tick(2600);
    await h.page.locator('[data-pay=me1]').click(); await h.page.keyboard.press('ControlOrMeta+a'); await h.page.keyboard.type('1500');
    await h.page.locator('[data-pay=pri1]').click(); await h.page.keyboard.press('ControlOrMeta+a'); await h.page.keyboard.type('2500');
    await h.page.locator('#save').click(); await h.tick(1500);
    assert.deepEqual(Object.values((await h.state()).expenses).map((e) => e.paid), [{ me1: 150000, pri1: 250000 }]);
  });
  t('add: an amount typed with commas is read in full', { at: A }, async (h) => {
    await h.page.locator('#amt').fill('1,25,000'); await h.page.locator('#save').click(); await h.tick(1500);
    assert.deepEqual(Object.values((await h.state()).expenses).map((e) => e.amount), [12500000]);
  });
}
t('fund: collect, spend from it, see what is left, undo', { at: '#/g/g1/balances', group: { weights: { pri1: 2 } } }, async (h) => {
  const shot = (n) => process.env.SHOT && h.page.waitForTimeout(500).then(() => h.page.screenshot({ path: `${process.env.SHOT}/fund-${n}.png` }));
  await h.page.locator('[data-act=fund]').click();
  await h.page.locator('#fd [name=amt]').fill('5,000'); await h.page.locator('#fd [name=holder]').selectOption('dee1');
  await h.page.locator('#fd [value=rah1][name=who]').uncheck(); await shot('sheet');
  await h.page.locator('#fd button').click(); await h.page.waitForSelector('#fundcard');
  assert.match(await h.page.locator('#fundcard').innerText(), /₹20,000 left[\s\S]*Not given yet: Rahul/);
  await h.page.goto(base + '#/add?g=g1'); await h.page.locator('#smart').fill('hotel 8000 paid by Deepak split with everyone');
  await h.page.waitForSelector('.split-row:has-text("Priya"):has-text("₹3,200")');
  await h.page.locator('#save').click(); await h.page.waitForSelector('[data-mic]');
  await h.page.goto(base + '#/g/g1/balances'); await h.page.waitForSelector('#fundcard');
  assert.match(await h.page.locator('#fundcard').innerText(), /₹12,000 left/); await shot('card');
  const s = await h.state(), b = {};
  for (const e of Object.values(s.expenses)) { for (const k in e.paid) b[k] = (b[k] || 0) + e.paid[k]; for (const k in e.owed) b[k] = (b[k] || 0) - e.owed[k]; }
  assert.deepEqual(b, { me1: 340000, dee1: -860000, pri1: 680000, rah1: -160000 });
  await h.page.locator('[data-act=fund]').click();
  assert.deepEqual(await h.page.locator('#fd [name=who]:checked').evaluateAll((l) => l.map((x) => x.value)), ['rah1'], 'asks the one who has not given');
  await h.page.locator('#fd [name=amt]').fill('5000'); await h.page.locator('#fd button').click();
  await h.page.waitForSelector('#fundcard:has-text("₹17,000 left")');
  await h.page.getByText('Undo').click(); await h.page.waitForSelector('#fundcard:has-text("₹12,000 left")');
});
// Me and Priya are one family, Deepak and Rahul another.
const FAM = { families: { pri1: 'me1', rah1: 'dee1' } }, lunch = exp('e1', { pri1: 80000 }, { me1: 40000, dee1: 40000 });
t('family: an admin adds a partner, sees the result first, and every split has one row per family', { at: M, expenses: { e1: exp('e1', { dee1: 100000 }, { me1: 50000, dee1: 50000 }) } }, async (h) => {
  await h.page.locator('[data-act=weights]').click(); await h.page.locator('#wn').fill('Himi'); await h.page.locator('#wa').click();
  await h.page.locator('#wt select').last().selectOption({ label: 'with you' }); await h.page.locator('#wt [name=rah1]').selectOption({ label: 'with Deepak' }); await h.page.locator('#wt [name=pri1]').selectOption({ label: 'with Deepak' });
  const note = await h.page.locator('#wp').innerText(); assert.match(note, /Your family ₹500, Deepak's family ₹500/); assert.match(note, /Your family owes ₹500, Deepak's family gets back ₹500|Deepak's family gets back ₹500, Your family owes ₹500/);
  if (process.env.SHOT) await h.page.screenshot({ path: process.env.SHOT + '/family-sheet.png' });
  await h.page.locator('#wt button.primary').click(); await h.tick(300);
  const s = await h.state(), himi = Object.values(s.people).find((p) => p.name === 'Himi').id, f = s.groups.g1.families;
  assert.deepEqual(f, { [himi]: 'me1', rah1: 'dee1', pri1: 'dee1' }); assert.ok(s.groups.g1.members.includes(himi)); assert.ok(s.groups.g1.metaAt > 0);
  assert.match(await h.page.locator('#view').innerText(), /in your family/); assert.ok(await h.page.getByText('Send the link').isVisible());
  if (process.env.SHOT) await h.page.screenshot({ path: process.env.SHOT + '/family-people.png' });
  await h.page.goto(base + '#/add?g=g1'); await h.page.locator('#smart').fill('Himi paid 800 for lunch'); await h.tick(2600);
  assert.equal(await h.page.locator('.split-row').count(), 2); assert.equal(await h.page.locator('[data-payer]').count(), 5); assert.match(await h.page.locator('#form').innerText(), /Your family/);
  if (process.env.SHOT) await h.page.screenshot({ path: process.env.SHOT + '/family-form.png', fullPage: true });
  await h.page.locator('#save').click(); await h.page.waitForSelector('[data-mic]');
  const n = Object.values((await h.state()).expenses).find((e) => e.id !== 'e1'); assert.deepEqual(n.paid, { [himi]: 80000 }); assert.deepEqual(n.owed, { me1: 40000, dee1: 40000 });
});
t('family: on the phone of the partner it is one number everywhere, and nobody owes inside a family', { at: '#/', group: FAM, expenses: { e1: exp('e1', { me1: 100000 }, { pri1: 25000, me1: 25000, dee1: 50000 }), e2: exp('e2', { dee1: 20000 }, { pri1: 10000, rah1: 10000 }) }, me: 'pri1' }, async (h) => {
  const s0 = await h.state(); const see = async (at, ...res) => { await goTo(h, at); await h.tick(400); const x = await h.page.locator('#view').innerText(); for (const re of res) assert.match(x, re, at); return x; };
  assert.equal(s0.me, 'pri1');
  await see('#/', /₹400/, /you and your family are owed/);
  const b = await see('#/g/g1/balances', /Your family gets back/, /₹400/, /Deepak's family/); assert.doesNotMatch(b, /Rahul pays|pays Rahul/); assert.equal(await h.page.locator('[data-act=remind]').count(), 1);
  if (process.env.SHOT) await h.page.screenshot({ path: process.env.SHOT + '/family-balances.png' });
  await see('#/people', /Deepak[\s\S]*₹400/, /in your family/, /in Deepak's family/); await see('#/p/rah1', /All square/, /counted there/); await see('#/g/g1/report', /Namit's family/, /\+₹400/); await see('#/g/g1/insights', /Your family/); await see('#/stats', /₹600/);
  await goTo(h, '#/g/g1/balances'); await h.page.locator('[data-act=toggleSimplify]').click(); await h.tick(300); assert.match(await h.page.locator('#view').innerText(), /₹400/); assert.doesNotMatch(await h.page.locator('.stack').innerText(), /Rahul/);
});
t('family: a payment by one partner settles it for both', { at: '#/g/g1/balances', group: FAM, expenses: { e1: lunch } }, async (h) => {
  await h.page.locator('.stack [data-act=settle]').first().click(); await h.page.locator('#pf').selectOption('rah1'); await h.page.locator('#pa').click(); assert.match(await h.page.locator('#left').innerText(), /in full/); await h.page.locator('#ok').click(); await h.tick(400);
  const pay = Object.values((await h.state()).expenses).find((e) => e.kind === 'settle'); assert.deepEqual([pay.paid, pay.amount], [{ rah1: 40000 }, 40000]); assert.match(await h.page.locator('#view').innerText(), /All settled up/);
});
t('family: the head leaves, the other one stands for the family and nothing moves', { at: M, group: { families: { rah1: 'dee1' }, weights: { dee1: 2 } }, expenses: { e1: exp('e1', { me1: 90000 }, { me1: 30000, dee1: 60000 }) } }, async (h) => {
  await h.page.locator('[data-act=managePerson][data-id=dee1]').click(); await h.page.locator('[data-x=rm]').click(); await h.page.locator('.sheet [data-ok]').click(); await h.tick(500);
  const g = (await h.state()).groups.g1; assert.deepEqual([g.families, g.weights, g.removed], [{ dee1: 'rah1' }, { rah1: 2 }, ['dee1']]);
  await goTo(h, '#/g/g1/balances'); assert.match(await h.page.locator('.stack').innerText(), /Rahul[\s\S]*₹600/);
});
t('family: removing the head says who takes over, and Undo puts the family back as it was', { at: M, group: { families: { rah1: 'dee1' }, weights: { dee1: 2 } }, expenses: { e1: { ...exp('e1', { me1: 90000 }, { me1: 30000, dee1: 60000 }), repeat: { every: 'month' } } } }, async (h) => {
  const fam = async () => { await h.tick(500); const g = (await h.state()).groups.g1; return [g.families, g.weights]; }, was = await fam();
  await h.page.locator('[data-act=managePerson][data-id=dee1]').click(); await h.page.locator('[data-x=rm]').click();
  const says = await h.page.locator('.sheet').innerText(); assert.match(says, /stays with Rahul/); assert.match(says, /Rahul takes their share/); assert.doesNotMatch(says, /still owe/);
  await h.page.locator('.sheet [data-ok]').click(); assert.deepEqual((await fam())[0], { dee1: 'rah1' });
  await h.page.getByText('Undo').click(); assert.deepEqual(await fam(), was);
});
t('family: deleting the head from People needs no payment first, the partner keeps the balance, and Undo puts the family back', { at: '#/p/dee1', group: { families: { rah1: 'dee1' }, weights: { dee1: 2 } }, expenses: { e1: exp('e1', { me1: 90000 }, { me1: 30000, dee1: 60000 }) } }, async (h) => {
  const fam = async () => { await h.tick(500); const g = (await h.state()).groups.g1; return [g.families, g.weights]; }, was = await fam();
  await h.page.locator('[data-act=editPerson]').first().click(); await h.page.locator('.sheet [data-del]').click(); await h.page.getByText('They leave all your groups').waitFor();
  await h.page.locator('.sheet [data-ok]').click(); assert.deepEqual(await fam(), [{ dee1: 'rah1' }, { rah1: 2 }]);
  await h.page.getByText('Undo').click(); assert.deepEqual(await fam(), was);
});
t('family: a new name on the plain link says who she is with, and is no extra share until an admin answers', joins(['Namit', 'Deepak'], { newPhone: true, member: 'r0' }), async (h) => {
  await h.page.fill('#myname', 'Himi'); await h.page.click('#join'); await h.tick(300); assert.match(await hashOf(h), /join/); // not said yet
  if (process.env.SHOT) await h.page.screenshot({ path: process.env.SHOT + '/family-join.png' });
  await h.page.locator('#with [data-w=r0]').click(); await h.page.click('#join'); await h.page.waitForSelector('#nav a'); await h.tick(600);
  const s = await h.state(); assert.deepEqual(s.groups.gx.live.asks, { [s.me]: 'r0' }); assert.match(await h.page.locator('#view').innerText(), /You said you are with Namit/);
  await h.page.goto(base + '#/add?g=gx'); await h.page.locator('#smart').fill('lunch 800'); await h.tick(2600); await h.page.locator('#save').click(); await h.tick(800);
  const n = (await exps(h)).find((e) => e.id !== 'x1'); assert.deepEqual([n.paid, n.owed], [{ [s.me]: 80000 }, { r0: 40000, r1: 40000 }]);
});
t('family: the admin answers with one tap', { group: { live: { ...liveG.live, asks: { rah1: 'me1' } } }, expenses: { e1: exp('e1', { rah1: 80000 }, { me1: 40000, dee1: 40000 }) } }, async (h) => {
  assert.match(await h.page.locator('#view').innerText(), /Is Rahul with you\?/); await h.page.locator('[data-act=familyYes]').click(); await h.tick(500);
  const g = (await h.state()).groups.g1; assert.deepEqual([g.families, g.live.asks], [{ rah1: 'me1' }, {}]); assert.deepEqual(g.live.pendingRoles?.asked || ['rah1'], ['rah1']); assert.match(await h.page.locator('.hero').innerText(), /Your family gets back\s*₹400/);
});
t('weights: Priya counts as 2 in new equal splits, old ones stay', { at: M, expenses: { e1: exp('e1', { me1: 120000 }, { me1: 60000, pri1: 60000 }) } }, async (h) => {
  await h.page.locator('[data-act=weights]').click();
  await h.page.locator('#wt [name=pri1]').selectOption('2');
  if (process.env.SHOT) await h.page.screenshot({ path: process.env.SHOT + '/weights-sheet.png' });
  await h.page.locator('#wt button.primary').click();
  await h.page.waitForSelector('text=counts as 2');
  if (process.env.SHOT) await h.page.screenshot({ path: process.env.SHOT + '/weights-people.png' });
  await h.page.goto(base + '#/add?g=g1'); await h.page.locator('#smart').fill('dinner 1000 split with everyone');
  await h.page.waitForSelector('text=Priya × 2');
  await h.page.waitForSelector('.split-row:has-text("Priya"):has-text("₹400")');
  if (process.env.SHOT) await h.page.screenshot({ path: process.env.SHOT + '/weights-form.png', fullPage: true });
  await h.page.locator('#save').click(); await h.page.waitForSelector('[data-mic]');
  const s = await h.state(), n = Object.values(s.expenses).find((e) => e.id !== 'e1');
  assert.deepEqual(n.owed, { me1: 20000, dee1: 20000, pri1: 40000, rah1: 20000 });
  assert.deepEqual(s.expenses.e1.owed, { me1: 60000, pri1: 60000 });
  assert.ok(s.groups.g1.metaAt > 0, 'travels with the group settings');
});

t('save: a second tap before the next page is drawn does nothing', { at: '#/add?g=g1' }, async (h) => {
  await h.page.locator('#smart').fill('dinner 1200'); await h.tick(2600);
  const hit = await h.page.evaluate(async () => {
    const b = [...document.querySelectorAll('[data-payer], [data-cat]')].find((x) => x.getClientRects().length); b.scrollIntoView({ block: 'center' });
    const r = b.getBoundingClientRect(), at = () => document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2), before = b.contains(at());
    document.querySelector('#save').click(); for (let i = 0; i < 50; i++) await null;
    const el = at(); if (b.contains(el)) b.click();
    return [before, b.contains(el)]; // held, or gone with the form
  });
  assert.deepEqual(hit, [true, false]);
  await h.page.waitForURL(/#\/g\//); await h.tick(700);
  assert.equal(Object.keys((await h.state()).expenses).length, 1);
  await h.page.evaluate(() => { location.hash = '#/add?g=g1'; }); await h.page.waitForSelector('#smart'); await h.page.locator('#smart').click(); // the next form can be used
});

// A phone with notifications on, after the push key was replaced. The push service is played here.
for (const [name, fail] of [['', false], [', also when the first try has no internet', true]]) t('notifications: a new push key is taken up by itself' + name, { at: '#/groups', settings: { push: 'https://fcm.googleapis.com/old', pushAt: T0 } }, async (h) => {
  const posts = []; let down = fail;
  await h.page.route((u) => u.pathname === '/push/sub', (r) => { posts.push(r.request().postDataJSON()); return r.fulfill({ json: {}, headers: { 'Access-Control-Allow-Origin': '*' } }); });
  await h.page.exposeFunction('isDown', () => down);
  await h.page.addInitScript(() => {
    const sub = (endpoint) => ({ endpoint, unsubscribe: async () => { sessionStorage.sub = ''; return true; } });
    sessionStorage.sub ??= 'https://fcm.googleapis.com/old';
    const pushManager = { getSubscription: async () => (sessionStorage.sub ? sub(sessionStorage.sub) : null), subscribe: async (o) => {
      if (sessionStorage.sub) throw new DOMException('another key', 'InvalidStateError'); if (await window.isDown()) throw new DOMException('no network', 'AbortError');
      sessionStorage.key = btoa(String.fromCharCode(...o.applicationServerKey)); return sub(sessionStorage.sub = 'https://fcm.googleapis.com/new'); } };
    Object.defineProperty(navigator, 'serviceWorker', { value: { ready: Promise.resolve({ pushManager }), register: async () => ({}), addEventListener() {} } });
    Object.defineProperty(window, 'PushManager', { value: class {} });
    Object.defineProperty(window, 'Notification', { value: { permission: 'granted', requestPermission: async () => 'granted' } });
  });
  const start = async () => { await h.page.reload(); await h.page.waitForSelector('#nav a'); await h.tick(4000); await h.page.waitForTimeout(200); };
  await start();
  if (fail) { assert.equal((await h.state()).settings.push, 'https://fcm.googleapis.com/old', 'tries again later'); down = false; await start(); }
  assert.equal((await h.state()).settings.push, 'https://fcm.googleapis.com/new');
  assert.deepEqual(posts.filter((p) => p.off).map((p) => p.endpoint), ['https://fcm.googleapis.com/old']);
  assert.ok(posts.some((p) => p.endpoint.endsWith('/new') && !p.off));
  const n = posts.length; await start(); assert.equal(posts.length, n, 'only once');
});

t('stats: a copy opened on this computer sends nothing', { newPhone: true, at: '#/welcome', ready: '.welcome' }, async (h) => {
  await h.page.evaluate(async () => {
    window.sent = []; navigator.sendBeacon = (u) => { sent.push(u); return true; }; const f = window.fetch; window.fetch = (u, o) => { if (/\/[te]$/.test(u)) sent.push(u); return f(u, o); };
    const T = await import(new URL('js/telemetry.js', location.href.split('#')[0]).href); T.initTelemetry(() => true); T.track('view', '/'); T.flush(); T.reportError(new Error('x'), '/');
  });
  assert.deepEqual(await h.page.evaluate(() => sent), []);
});

t('photo: a private Safari window, which refuses files, keeps it as bytes', { at: '#/groups' }, async (h) => {
  const got = await h.page.evaluate(async () => {
    const S0 = await import(new URL('js/store.js', location.href.split('#')[0]).href); await S0.putReceipt('x0', new Blob(['abcd'])); if ((await S0.getReceipt('x0')).size !== 4) throw new Error('a normal window lost it');
    const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v, k) { if (v instanceof Blob) { this.transaction.abort(); return {}; } return put.call(this, v, k); };
    const S = await import(new URL('js/store.js', location.href.split('#')[0]).href);
    await S.putReceipt('x1', new Blob(['abc'], { type: 'image/png' })); const b = await S.getReceipt('x1');
    return [b instanceof Blob, b.type, await b.text()];
  });
  assert.deepEqual(got, [true, 'image/png', 'abc']);
});

for (const typed of ['', 'pizza 900', 'form']) t(`people: someone removed after the Add page was opened is not on the next expense${typed ? `, also with ${typed === 'form' ? 'only the form' : 'a text started'}` : ''}`, { at: '#/add?g=g1' }, async (h) => {
  if (typed === 'pizza 900') { await h.page.locator('#smart').fill(typed); await h.tick(2600); }
  await h.page.evaluate(() => { location.hash = '#/g/g1/members'; }); await h.page.waitForSelector('[aria-label="Options for Priya"]'); await h.tick(500);
  await removePriya(h); await h.tick(500);
  await h.page.evaluate(() => { location.hash = '#/add?g=g1'; }); await h.page.waitForSelector('#smart'); await h.tick(500);
  if (!typed) { await h.page.locator('#smart').fill('pizza 900'); await h.tick(2600); }
  if (typed === 'form') { await h.page.locator('#amt').fill('900'); await h.tick(300); }
  assert.equal(await h.page.locator('#probs').innerText(), '');
  await h.page.locator('#save').click(); await h.page.waitForSelector('[data-mic]'); await h.tick(700);
  const s = await h.state(), e = Object.values(s.expenses)[0];
  assert.deepEqual(e.owed, { me1: 30000, dee1: 30000, rah1: 30000 });
  assert.ok(s.groups.g1.removed.includes('pri1'));
});

for (const by of ['split', 'payer']) t(`new name: nobody unknown on the expense when the ${by} was chosen by hand and the text is changed after`, { at: '#/add?g=g1' }, async (h) => {
  await h.page.locator('#smart').fill('cab 300 with Zoya and Priya'); await h.tick(2600);
  if (by === 'payer') await h.page.locator('[data-payer="new:zoya"]').click(); else await h.page.locator('[data-eq="pri1"]').click();
  await h.tick(300);
  await h.page.locator('#smart').fill('taxi 400'); await h.tick(2600);
  await h.page.locator('#save').click(); await h.page.waitForSelector('[data-mic]'); await h.tick(700);
  const s = await h.state(), e = Object.values(s.expenses)[0], ids = [...Object.keys(e.paid), ...Object.keys(e.owed)];
  assert.equal(e.amount, 40000); assert.deepEqual(ids.filter((id) => !s.people[id]), []);
  if (by === 'payer') assert.ok(ids.some((id) => s.people[id].name === 'Zoya') && s.groups.g1.members.some((id) => s.people[id]?.name === 'Zoya'));
});

// A correction spoken on a saved bill of 1200, typed by hand (no words kept) or spoken earlier.
const fixed = [['200 less', 100000, 'me1', { dee1: 25000, me1: 25000, pri1: 25000, rah1: 25000 }], ['double it', 240000, 'me1', { dee1: 60000, me1: 60000, pri1: 60000, rah1: 60000 }], ['Priya should pay 600', 120000, 'me1', { dee1: 20000, me1: 20000, pri1: 60000, rah1: 20000 }],
  ["Deepak's share is 600", 120000, 'me1', { dee1: 60000, me1: 20000, pri1: 20000, rah1: 20000 }], ['sorry 1250 not 1200', 125000, 'me1', { dee1: 31250, me1: 31250, pri1: 31250, rah1: 31250 }], ['it was Deepak who paid', 120000, 'dee1', { dee1: 30000, me1: 30000, pri1: 30000, rah1: 30000 }], ['1500', 150000, 'me1', { dee1: 37500, me1: 37500, pri1: 37500, rah1: 37500 }]];
for (const [kind, text] of [['typed by hand', ''], ['spoken', 'lunch 1200']]) t(`edit: corrections spoken on a bill ${kind}`, { at: '#/e/e1/edit', ready: '#save', expenses: { e1: { ...exp('e1', { me1: 120000 }, { me1: 30000, dee1: 30000, pri1: 30000, rah1: 30000 }), split: { mode: 'equal', parts: { me1: 1, dee1: 1, pri1: 1, rah1: 1 } }, text } } }, async (h) => {
  const first = await h.page.evaluate(() => localStorage.getItem('hisaab:v1'));
  for (const [said, amount, payer, owed] of fixed) {
    await h.page.evaluate((s) => { localStorage.setItem('hisaab:v1', s); location.hash = '#/e/e1/edit'; }, first); await h.page.reload(); await h.page.waitForSelector('#save');
    await h.mic(); await h.say([[said, true]]); await h.tick(1800); await h.page.locator('#save').click(); await h.page.locator('#save').waitFor({ state: 'detached' });
    const e = (await h.state()).expenses.e1; assert.deepEqual([e.amount, Object.keys(e.paid).join(), e.owed], [amount, payer, owed], said);
  }
});

// PART=1/2 runs every second case, PART=2/2 the others, so two halves can run at the same time.
if (process.env.PART) { const [k, n] = process.env.PART.split('/').map(Number); jobs.splice(0, jobs.length, ...jobs.filter((_, i) => i % n === k - 1)); }
// ---------- quick edit, the way back, all expenses ----------
const bills = (n = 120) => Object.fromEntries(Array.from({ length: n }, (_, i) => { const id = 'x' + String(i).padStart(3, '0'), a = 10000 + i * 100; return [id, { ...exp(id, { [i % 2 ? 'dee1' : 'me1']: a }, { me1: a / 2, dee1: a / 2 }), desc: `Bill ${i}`, category: i % 3 ? 'food' : 'travel', date: Date.now() - i * 864e5 / 3, createdAt: T0 + i, split: { mode: 'equal', parts: { me1: 1, dee1: 1 } } }]; }));
// The test clock stands still between ticks, so the pages get their frames one by one.
const frames = async (h) => { for (let i = 0; i < 8; i++) { await h.tick(90); await h.page.waitForTimeout(50); } };
const topOf = (h, id) => h.page.locator(`a.row[href="#/e/${id}"]`).evaluate((a) => Math.round(a.getBoundingClientRect().top));
const scrollToRow = async (h, id) => { for (let i = 0; i < 4; i++) { await h.page.locator(`a.row[href="#/e/${id}"]`).evaluate((a) => a.scrollIntoView({ block: 'center' })); await h.page.waitForTimeout(80); } };
// ---------- quick edit and full edit show one expense ----------
const pani = (over = {}) => ({ x1: { ...bills(1).x000, id: 'x1', text: 'Narial Pani ₹200 split with Deepak', desc: 'Narial pani', amount: 20000, paid: { me1: 20000 }, owed: { me1: 10000, dee1: 10000 }, ...over } });
const quick = async (h, amount) => { await h.page.getByLabel('Change Narial pani', { exact: true }).click(); await h.page.locator('#qe [name=amt]').fill(amount); await h.page.locator('#qe [type=submit]').click(); await h.tick(400); };
t('one expense: the full edit shows what the quick edit saved, also when it was open before', { at: '#/g/g1', expenses: pani() }, async (h) => {
  await goTo(h, '#/e/x1/edit'); assert.match(await h.page.locator('#smart').inputValue(), /Narial Pani ₹200/); assert.match(await h.page.locator('#save').innerText(), /200/);
  await goTo(h, '#/g/g1'); await quick(h, '201'); await goTo(h, '#/e/x1/edit');
  assert.match(await h.page.locator('#save').innerText(), /201/); assert.equal(await h.page.locator('#smart').inputValue(), '', 'the old sentence no longer says what it is'); assert.ok(!/₹200/.test(await h.page.locator('#view').innerText()));
  await h.page.locator('#save').click(); await h.tick(600); const e = (await h.state()).expenses.x1; assert.deepEqual([e.amount, e.paid, e.owed, e.text], [20100, { me1: 20100 }, { me1: 10050, dee1: 10050 }, 'Narial Pani ₹200 split with Deepak']);
});
t('one expense: what was typed in the full edit stays, the rest follows the quick edit', { at: '#/g/g1', expenses: pani() }, async (h) => {
  await goTo(h, '#/e/x1/edit'); await h.page.locator('#desc').fill('Coconut'); await h.tick(300); await goTo(h, '#/g/g1'); await quick(h, '250'); await goTo(h, '#/e/x1/edit');
  assert.equal(await h.page.locator('#desc').inputValue(), 'Coconut'); assert.match(await h.page.locator('#save').innerText(), /250/);
});
t('one expense: a typed change counts on the amount it has now', { at: '#/e/x1/edit', expenses: pani({ amount: 20100, paid: { me1: 20100 }, owed: { me1: 10050, dee1: 10050 } }) }, async (h) => {
  assert.equal(await h.page.locator('#smart').inputValue(), ''); await h.page.locator('#smart').fill('paid by Deepak'); await h.page.locator('#smart').blur(); await h.tick(2500); await h.page.locator('#save').click(); await h.tick(600);
  const e = (await h.state()).expenses.x1; assert.deepEqual([e.amount, e.paid, e.desc], [20100, { dee1: 20100 }, 'Narial pani']);
});
t('paste: a copied screenshot is read on the add screen, and without one it says how', { at: '#/add', sr: { ios: true } }, async (h) => {
  assert.ok(await h.page.getByText('Add from a screenshot').isVisible());
  await h.page.evaluate(() => { navigator.clipboard.read = async () => [{ types: ['text/plain'] }]; }); await h.page.getByLabel('Paste a copied screenshot').click(); await h.page.getByText('No picture is copied').waitFor(); await h.tick(600); await h.page.waitForTimeout(600); // a second tap within half a second is ignored
  await h.page.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 40; c.getContext('2d').fillRect(0, 0, 9, 9); navigator.clipboard.read = async () => [{ types: ['image/png'], getType: () => new Promise((ok) => c.toBlob(ok, 'image/png')) }]; }); await h.page.getByLabel('Paste a copied screenshot').click();
  let read = false; for (let i = 0; i < 60 && !read; i++) { await h.tick(200); await h.page.waitForTimeout(100); read = await h.page.evaluate(() => !!document.querySelector('#scanbox')?.innerHTML.trim()); } assert.ok(read, 'the picture is being read');
});
t('edit: the three dots change type, payer and amount without leaving the search', { at: '#/search?q=Bill', expenses: bills() }, async (h) => {
  await scrollToRow(h, 'x030'); const was = await topOf(h, 'x030');
  await h.page.getByLabel('Change Bill 30', { exact: true }).click(); await h.page.waitForSelector('#qe');
  await h.page.locator('#qe [data-c=fun]').click(); await h.page.locator('#qe [data-p=pri1]').click(); await h.page.locator('#qe [name=amt]').fill('1,000'); await h.page.locator('#qe [data-i=pri1]').click(); await h.page.locator('#qe [type=submit]').click(); await h.tick(400);
  const e = (await h.state()).expenses.x030;
  assert.deepEqual([e.category, e.paid, e.amount, Object.values(e.owed).reduce((a, b) => a + b), Object.keys(e.owed).length], ['fun', { pri1: 100000 }, 100000, 100000, 3]);
  assert.match(await h.page.evaluate(() => location.hash), /search\?q=Bill/); await h.page.waitForTimeout(150); assert.ok(Math.abs(await topOf(h, 'x030') - was) < 4, 'the row stayed where it was');
  await h.page.getByText('Undo').click(); await h.tick(400); const u = (await h.state()).expenses.x030; assert.deepEqual([u.category, u.paid, u.amount], ['travel', { me1: 13000 }, 13000]);
});
t('edit: a wrong amount and nobody to split with are refused, somebody else\'s expense only opens', { at: '#/g/g1', member: 'dee1', live: true, expenses: { a1: { ...bills(1).x000, id: 'a1' }, b1: { ...bills(1).x000, id: 'b1', desc: 'Theirs', by: 'dee1' } }, group: { live: { key: 'k'.repeat(32), me: { pid: 'me1', admin: false }, admins: ['dee1'] } } }, async (h) => {
  await h.page.getByLabel('Change Bill 0').click(); await h.page.locator('#qe [name=amt]').fill(''); await h.page.locator('#qe [type=submit]').click(); assert.match(await h.page.locator('#qerr').innerText(), /Type an amount/);
  await h.page.locator('#qe [name=amt]').fill('50'); for (const k of ['me1', 'dee1']) await h.page.locator(`#qe [data-i=${k}]`).click(); await h.page.locator('#qe [type=submit]').click(); assert.match(await h.page.locator('#qerr').innerText(), /at least one/);
  await h.page.keyboard.press('Escape'); await h.page.getByLabel('Change Theirs').click(); await h.page.locator('.sheet [data-open]').waitFor(); assert.equal(await h.page.locator('#qe').count(), 0);
});
for (const [where, at] of [['a group', '#/g/g1'], ['the search', '#/search?q=Bill'], ['all expenses', '#/all?s=old']]) t(`edit: after Edit everything and after Open, Back shows ${where} at the same place`, { at, expenses: bills() }, async (h) => {
  await h.page.setViewportSize({ width: 390, height: 800 }); await scrollToRow(h, 'x040'); const was = await topOf(h, 'x040');
  await h.page.getByLabel('Change Bill 40', { exact: true }).click(); await h.page.locator('.sheet [data-full]').click(); await h.page.waitForSelector('#desc'); await h.page.locator('#desc').fill('Bill 40 new'); await h.page.locator('#save').click();
  await h.page.waitForFunction((x) => location.hash.startsWith(x.split('?')[0]), at); await frames(h);
  assert.ok(Math.abs(await topOf(h, 'x040') - was) < 4, `saved: ${await topOf(h, 'x040')}, was ${was}`);
  await h.page.locator('a.row[href="#/e/x040"]').click(); await h.page.getByLabel('Edit', { exact: true }).click(); await h.page.waitForSelector('#desc'); await h.page.locator('#desc').fill('Bill 40 again'); await h.page.locator('#save').click();
  await h.page.waitForFunction(() => location.hash.startsWith('#/e/x040')); await h.tick(600); await h.page.waitForTimeout(300); await h.page.locator('[data-back]').click();
  await h.page.waitForFunction((x) => location.hash.startsWith(x.split('?')[0]), at); await frames(h);
  assert.ok(Math.abs(await topOf(h, 'x040') - was) < 4, `opened: ${await topOf(h, 'x040')}, was ${was}`); assert.match(await h.page.locator('a.row[href="#/e/x040"]').innerText(), /again/);
});
t('all: a bar in Insights opens that type, dearest first, and Back returns', { at: '#/stats', expenses: bills() }, async (h) => {
  await h.page.locator('a.bar-row', { hasText: 'Travel' }).click(); await h.page.waitForSelector('#aq'); await h.tick(300);
  assert.equal(await h.page.evaluate(() => location.hash), '#/all?c=travel&s=high'); assert.equal(await h.page.locator('#ares a.row').count(), 40);
  const v = (await h.page.locator('#ares .end .v').allInnerTexts()).map((x) => +x.replace(/[^\d.]/g, '')); assert.deepEqual(v, v.slice().sort((a, b) => b - a)); assert.equal(v[0], 217);
  await h.page.locator('[data-back]').click(); await h.page.waitForSelector('a.bar-row'); assert.match(await h.page.evaluate(() => location.hash), /stats/);
});
t('all: sort, dates, person, price and clear work together', { at: '#/all?g=g1', expenses: bills() }, async (h) => {
  const n = () => h.page.locator('#ares a.row').count(), set = async (k, v) => { await h.page.locator(`[data-f="${k}"]`).selectOption(v); await h.tick(250); };
  assert.equal(await n(), 120); await set('w', 'd2'); const d2 = await n(); assert.ok(d2 >= 3 && d2 <= 6, String(d2)); await set('who', 'p:me1'); assert.ok(await n() < d2); await set('w', ''); assert.equal(await n(), 60);
  await set('price', '500-2000'); assert.equal(await n(), 0); await set('price', '0-500'); assert.equal(await n(), 60); await set('s', 'low'); assert.match(await h.page.locator('#ares a.row').first().innerText(), /Bill 0/);
  await h.page.locator('[data-clear]').click(); await h.tick(250); assert.equal(await n(), 120); assert.equal(await h.page.evaluate(() => location.hash), '#/all');
  await set('w', 'pick'); await h.page.locator('[data-f=from]').fill(new Date(Date.now() - 864e5 * 400).toISOString().slice(0, 10)); await h.page.locator('[data-f=to]').fill(new Date(Date.now() - 864e5 * 200).toISOString().slice(0, 10)); await h.tick(250); assert.equal(await n(), 0); assert.match(await h.page.locator('#ares').innerText(), /No expenses here/);
});
t('all: a question gets its answer, other words search, and the answer leads on', { at: '#/all', expenses: bills() }, async (h) => {
  const say = async (q) => { await h.page.locator('#aq').fill(q); await h.tick(400); return h.page.locator('#ares').innerText(); };
  assert.match(await say('how much on travel'), /₹6,340[\s\S]*40 expenses/); assert.match(await say('who paid the most'), /Deepak[\s\S]*paid ₹9,600/); assert.match(await say('Bill 77'), /Bill 77/); assert.match(await say('unicorn'), /Nothing for/);
  assert.match(await say('where did the money go'), /Food and drinks/); await h.page.locator('[data-fc=food]').click(); await h.tick(250); assert.equal(await h.page.locator('#ares a.row').count(), 80); assert.equal(await h.page.locator('[data-f=c]').inputValue(), 'food');
  await goTo(h, '#/search?q=' + encodeURIComponent('how much on travel')); assert.match(await h.page.locator('#sres').innerText(), /₹6,340/); await h.page.getByText('Sort and filter these').click(); await h.page.waitForSelector('#aq'); assert.equal(await h.page.locator('#aq').inputValue(), 'how much on travel');
});

for (const insights of [true, false]) for (const width of [320, 390]) t(`bar: the plus is in the middle, Insights ${insights ? 'on' : 'off'}, ${width} px`, { flags: { insights }, settings: { flags: { insights } } }, async (h) => {
  await h.page.setViewportSize({ width, height: 800 }); await h.page.evaluate((on) => { const s = JSON.parse(localStorage.getItem('hisaab:v1')); s.settings.flags = { ...s.settings.flags, insights: on }; localStorage.setItem('hisaab:v1', JSON.stringify(s)); }, insights); await h.page.reload(); await h.page.waitForSelector('.fab');
  const x = await h.page.locator('#nav a').evaluateAll((a) => a.map((e) => { const b = e.getBoundingClientRect(); return b.x + b.width / 2; }));
  assert.equal(x.length, 5); assert.ok(Math.abs(x[2] - width / 2) < 1, `plus at ${x[2]} of ${width}`);
  await h.page.locator('#nav a').last().click(); await h.tick(400); assert.match(await h.page.evaluate(() => location.hash), insights ? /stats/ : /search/);
});

// Each case has its own browser context, so four at a time do not see each other.
await Promise.all(Array.from({ length: +process.env.PAGES || 3 }, async () => { while (jobs.length) await jobs.shift()(); }));
await browser.close(); srv.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
