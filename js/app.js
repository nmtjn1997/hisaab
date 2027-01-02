import * as S from './store.js';
import { fundStatus, dueNudges, budgetStatus, spendDays, fmt, computeOwed, allocate, sumVals, simplify, pairwise, balances, foldExp, readAmount } from './money.js';
import { parseExpense, loanDoubt, payerDoubt, otherMoney, categoryOf, billCategory, plainFixes, findPeople, billWords, CATEGORIES, renameInText, correctName, fixSaid, phon, sayAgain, splitExpenses, sameSound, splitNames } from './parse.js';
import { icon, catIcon } from './icons.js';
import * as Sync from './sync.js';
import * as Push from './push.js';
import * as Inbox from './inbox.js';
import { shortcutHTML, shortcutRow } from './shortcut.js';
import { analyse, findings, percent, reportHTML, reportButtons } from './report.js';
import { reportPDF } from './pdf.js';
import * as Acc from './account.js';
import * as FX from './fx.js';
import { initSwipe, onHold, swiping } from './swipe.js';
import { createVoice } from './voice.js';
import { searchAll, highlight, plainQuery } from './search.js';
import { ask } from './ask.js';
import { describe as describeHist, revertPatch, FLAG_TEXT } from './history.js';
import { initTelemetry, track, reportError } from './telemetry.js';
import { dueRepeats, nextRepeat, repeatMoney, leftBy, familyLeft } from './repeat.js';
import { FLAGS, FLAG_GROUPS, EXTRAS, loadFlagDefaults, flagDefault } from './flags.js';
import { readTravel, comingUp, nightsOf, cityOf, tripName } from './travel.js';
import { CURS } from './merge.js';
import { waLink, upiLink, packGroup, unpackGroup, groupSummaryText, splitwiseRows, groupToCSV, groupRows } from './share.js';

// ---------- tiny helpers ----------
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const st = () => S.state;
// Letter currencies carry a space ("AED 500"); one stored without it reads the same.
const asCur = (c) => (CURS.has(c + ' ') ? c + ' ' : c);
const cur = () => asCur(st().settings.cur) || '₹';
// Each group can have its own currency. Screens inside a group format money in it.
const gcur = (gid) => asCur(st().groups[gid]?.cur) || cur();
const clone = (x) => JSON.parse(JSON.stringify(x));
let viewCur = null;
const money = (p) => fmt(p, viewCur || cur());
const inCur = (gid, fn) => { const prev = viewCur; viewCur = gcur(gid); try { return fn(); } finally { viewCur = prev; } };
const sameCur = (e) => gcur(e.gid) === cur();
const flag = (k) => S.state.settings.flags?.[k] ?? flagDefault(k);
const buzz = () => flag('haptics') && navigator.vibrate?.(8);
const hue = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
const initials = (n) => String(n).trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
const av = (id, cls = '') => { const p = S.person(id); return `<span class="av ${cls}" style="--h:${hue(p.name)}" aria-hidden="true">${esc(initials(p.name))}</span>`; };
const avName = (name, cls = '') => `<span class="av ${cls}" style="--h:${hue(name)}" aria-hidden="true">${esc(initials(name))}</span>`;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayKey = (ts) => new Date(ts).toDateString();
/** For what is sent or saved: "Today" would be wrong when it is read tomorrow. */
const dateOnly = (ts) => { const d = new Date(ts); return `${d.getDate()} ${MON[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}`; };
const fmtDate = (ts) => { const d = new Date(ts), t = new Date(); if (dayKey(ts) === dayKey(t)) return 'Today'; t.setDate(t.getDate() - 1); if (dayKey(ts) === dayKey(t)) return 'Yesterday'; return dateOnly(ts); };
const isoDate = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const go = (h) => { if (location.hash === '#' + h) render(); else location.hash = h; };
const CAT_NAMES = { general: 'General', food: 'Food & drinks', groceries: 'Groceries', travel: 'Travel', fuel: 'Fuel', home: 'Home & bills', fun: 'Fun', shopping: 'Shopping', health: 'Health', settle: 'Settlement' };
const EXAMPLES = ['Dinner 1200 split with everyone', 'Uber 340 paid by Rahul', 'Petrol 2k, I paid 1500 Deepak paid 500, split 50-50', 'Groceries 900 only me and Priya', 'Rahul owes me 250 for chai', 'Maine 800 diye pizza, sabme baant do', 'Hotel 6000 split 70-30 between me and Deepak'];

// ---------- taps ----------
// On a slow phone people tap again before they see that the first tap worked, and the second tap lands on whatever has
// opened under the finger. So a part that has just opened ignores a tap made before it was there, one more on the same
// spot within 0.5 s, and the quick taps that follow on that one.
const shown = (...els) => { const set = () => { const at = new Event('shown').timeStamp; for (const el of els) el.shownAt = at; }; set(); requestAnimationFrame(set); };
const NO_TAP = { x: -99, y: -99, at: 0 };
let lastTap = NO_TAP;
document.addEventListener('input', () => { lastTap = NO_TAP; }, true); // typed since: the next tap is meant
document.addEventListener('click', (e) => {
  if (!e.detail) return; // a key, or a click the app made
  const was = lastTap, same = Math.hypot(e.clientX - was.x, e.clientY - was.y) < 30, at = e.target.closest?.('#view, #top, #nav, .scrim, .sheet, .listen, .toast')?.shownAt;
  const late = at !== undefined && (e.timeStamp < at + (same ? 500 : 0) || (same && was.late && e.timeStamp - was.at < 500));
  lastTap = { x: e.clientX, y: e.clientY, at: e.timeStamp, late };
  if (late) { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);
// An iPhone opens only what was already there when the finger came down. So a redraw for news that came by itself
// waits until the finger is up and its tap is done.
let finger = false, stale = false;
const redraw = () => { if (finger) stale = true; else if (!closeSheet && !swiping() && !FORM_PAGE.test(parseHash().path)) render(); };
const lifted = (e) => { if (e.touches.length) return; finger = false; setTimeout(() => { if (!finger && stale) { stale = false; redraw(); } }, 350); };
document.addEventListener('touchstart', (e) => {
  finger = true;
  for (const k of ['touchend', 'touchcancel']) e.target.addEventListener(k, lifted); // on the element itself: once it has left the page, nothing above it hears of the finger
}, { passive: true, capture: true });

// ---------- toast / sheet / busy ----------
let toastT;
function toast(msg, opts = {}) {
  $('.toast')?.remove();
  clearTimeout(toastT);
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.innerHTML = `<span>${esc(msg)}</span>${opts.action ? `<button type="button">${esc(opts.action)}</button>` : ''}`;
  if (opts.action) el.querySelector('button').onclick = () => { el.remove(); opts.onAction(); };
  document.body.appendChild(el); shown(el);
  toastT = setTimeout(() => el.remove(), opts.ms || 4000);
}
let closeSheet = null;
function sheet(html, mount) {
  closeSheet?.();
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  const el = document.createElement('div');
  el.className = 'sheet';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.innerHTML = html;
  const prevFocus = document.activeElement;
  const close = () => { scrim.remove(); el.remove(); closeSheet = null; removeEventListener('keydown', onKey); prevFocus?.focus?.(); };
  const onKey = (e) => e.key === 'Escape' && close();
  scrim.onclick = close;
  addEventListener('keydown', onKey);
  document.body.append(scrim, el);
  closeSheet = close; shown(scrim, el);
  mount?.(el, close);
  setTimeout(() => { if (!el.contains(document.activeElement)) (el.querySelector('[autofocus]') || el.querySelector('button, input'))?.focus(); }, 60);
  return close;
}
const busy = async (btn, fn) => {
  if (!btn || btn.classList.contains('busy')) return;
  btn.classList.add('busy');
  try { await fn(); } catch (e) { console.error(e); toast(e.message || 'Something went wrong'); } finally { btn.classList.remove('busy'); }
};
function confirmSheet(title, body, okLabel, onOk, danger = true, no = 'Cancel', onNo) {
  sheet(`<h3>${esc(title)}</h3><p class="muted">${esc(body)}</p><div class="btns" style="margin-top:18px"><button class="btn" data-x>${esc(no)}</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(okLabel)}</button></div>`, (el, close) => {
    el.querySelector('[data-x]').onclick = () => { close(); onNo?.(); };
    el.querySelector('[data-ok]').onclick = () => { close(); onOk(); };
  });
}

// ---------- domain helpers ----------
const memberList = (gid) => (st().groups[gid]?.members || []).filter((id) => st().people[id] && !st().people[id].deleted && !(st().groups[gid]?.removed || []).includes(id));
// Roles (live groups): admins manage people and settings and can change any entry; members add
// entries and change only their own. The server enforces this; the UI just hides what will be refused.
// Until the server confirms a role, a live group shows the member view (never more than allowed).
const isAdmin = (gid) => { const l = st().groups[gid]?.live; return !l?.key || l.admin === true; };
// For yourself, the badge follows this phone's real role (another phone using your name may be admin).
const isAdminPid = (gid, pid) => { const l = st().groups[gid]?.live; return !!l?.key && (pid === st().me ? l.admin === true : (l.admins || []).includes(pid)); };
// A phone still waiting for an admin to confirm who it is can only add new entries.
const canEditExp = (e) => !!e && (isAdmin(e.gid) || (!st().groups[e.gid]?.live?.wants && !st().groups[e.gid]?.live?.rejected && (!e.by || S.headOf(e.gid, e.by) === S.headOf(e.gid, st().me))));
// Take someone out of a group; in a live group their admin rights go too.
/** Takes someone out of a group. Returns what puts them back, with the family as it was. */
function dropMember(gid, id) {
  const g = st().groups[gid], l = g.live, was = familyLeft(g, id) && { families: g.families, weights: g.weights };
  if (l?.admins?.includes(id)) l.pendingRoles = { admins: { [Sync.remoteId(gid, id)]: false } };
  S.newHead(gid, id);
  S.removeMember(gid, id);
  return () => { S.addMember(gid, id); if (was) { Object.assign(g, was); S.settingsChanged(g); } };
}
// ---------- families ----------
/** Who a person's share goes to. Somebody still waiting to be confirmed already counts with the family they named, so nobody pays for one more. */
const unitOf = (gid, id) => { const g = st().groups[gid], ask = g?.live?.asks?.[id]; return S.headOf(gid, g?.families?.[id] || !ask || !memberList(gid).includes(ask) ? id : ask); };
/** One id per family, in the order of the list. */
const unitsOf = (gid, ids = memberList(gid)) => [...new Set(ids.map((id) => unitOf(gid, id)))];
const partiesOf = (gid, ids = memberList(gid)) => [...new Set(ids.map((id) => S.partyOf(gid, id)))];
/** The others of a family, `by` tells who belongs together. */
const familyOf = (gid, id, by = S.headOf) => memberList(gid).filter((x) => by(gid, x) === by(gid, id));
/** "Deepak's family", "Your family", or just the name of somebody on their own. */
function partyName(gid, id, you = true, by = S.headOf) {
  const all = familyOf(gid, id, by);
  return all.length < 2 ? S.pname(id, you) : you && all.includes(st().me) ? 'Your family' : `${S.firstName(by(gid, id), false)}'s family`;
}
const namesOf = (ids) => ids.map((id) => S.firstName(id)).join(' and ');
const myFamily = (gid) => familyOf(gid, st().me).length > 1;
/** When this person opened the group on a phone of their own: a time, 0 for an unknown day, null for only a name. Undefined: not known (not live, or not synced yet). */
const joinedAt = (gid, id) => { const l = st().groups[gid]?.live; return l?.key && l.joined ? l.joined[id] ?? null : undefined; };
const ADMIN_ONLY = 'Only group admins can do this';
const owesIn = (gid) => (id) => !!st().groups[gid] && (S.groupBalances(gid)[S.partyOf(gid, id)] || 0) < 0;
const peopleArr = () => Object.values(st().people).filter((p) => !p.deleted).map((p) => (p.id === st().me ? { ...p, aliases: ['me'] } : p));
function myGroupNet(gid) { return S.groupBalances(gid)[st().me] || 0; }
/** The same for every group, in one walk over the expenses: a list of 60 groups must not walk them 60 times. */
function myNets() {
  const me = st().me, out = {};
  for (const x of Object.values(st().expenses)) if (!x.deleted) { const e = S.folded(x); out[e.gid] = (out[e.gid] || 0) + (e.paid[me] || 0) - (e.owed[me] || 0); }
  return out;
}
// The same friend can be here twice: once from your own group and once from a live group they or others
// made. `same` on the second record points to the first. It is a note on this phone: the groups keep their own ids.
const rootOf = (id) => { const p = st().people[id], r = p?.same && st().people[p.same]; return r && !r.deleted ? r.id : id; };
const idsOf = (id) => { const r = rootOf(id); return [r, ...Object.values(st().people).filter((p) => p.same && p.id !== r && !p.deleted && rootOf(p.id) === r).map((p) => p.id)]; };
/** Which record of this friend a group knows. */
const idIn = (gid, id) => { const p = payers(gid); return p.includes(id) ? id : idsOf(id).find((k) => p.includes(k)) || id; };
/** Name as asked for, with a number and UPI ID from any record of this friend, their own first. */
const contactOf = (id) => { const all = [id, ...idsOf(id).filter((k) => k !== id)].map((k) => S.person(k)); return { ...all[0], phone: all.map((p) => p.phone).find(Boolean) || '', upi: all.map((p) => p.upi).find(Boolean) || '' }; };
/** Expenses with every friend under one id, for sums across groups. */
function asOne(list) {
  if (!Object.values(st().people).some((p) => p.same)) return list;
  const f = (o) => { const out = {}; for (const k in o) { const r = rootOf(k); out[r] = (out[r] || 0) + o[k]; } return out; };
  return list.map((e) => ({ ...e, paid: f(e.paid), owed: f(e.owed) }));
}
const homeExpenses = () => asOne(S.allExpenses().filter(sameCur).map(S.folded));
/** Another record that may be this friend: a matching name, and never both in one group. */
function maybeSame(id) {
  const p = st().people[id], mine = idsOf(id), inOne = (a, b) => Object.values(st().groups).some((g) => !g.deleted && g.members.includes(a) && g.members.includes(b));
  return peopleArr().find((q) => q.id !== st().me && rootOf(q.id) === q.id && !mine.includes(q.id) && !(p.notSame || []).includes(q.id) && !(q.notSame || []).includes(id)
    && sameName(p.name, [q]) && !mine.some((a) => idsOf(q.id).some((b) => inOne(a, b))));
}
// People to offer or to hear outside `members`: not the second record of a friend who is offered already.
const peopleFor = (members = []) => {
  const here = new Set(members), roots = new Set(members.map(rootOf));
  return peopleArr().filter((p) => here.has(p.id) || p.id === st().me || (rootOf(p.id) === p.id && !roots.has(p.id)));
};
function personNets() { return pairwise(homeExpenses(), st().me); }
// Balances in groups that use another currency, kept apart: {"$": {pid: net}}
function otherNets() {
  const by = {};
  for (const e of S.allExpenses()) if (!sameCur(e)) (by[gcur(e.gid)] ||= []).push(S.folded(e));
  return Object.fromEntries(Object.entries(by).map(([c, ex]) => [c, pairwise(asOne(ex), st().me)]));
}
// What someone owes me (or I owe them), one amount per currency: [["₹", 10000], ["$", -500]]. Mine first.
const netsWith = (id, home = personNets(), other = otherNets(), r = rootOf(id)) => [[cur(), home[r] || 0], ...Object.entries(other).map(([c, n]) => [c, n[r] || 0])].filter(([, n]) => n);
function pairwiseInGroup(gid, other) { return pairwise(S.groupExpenses(gid).map(S.folded), st().me)[idIn(gid, other)] || 0; }
function transfersFor(gid) {
  const g = st().groups[gid];
  const b = S.groupBalances(gid);
  if (g.simplify !== false) return simplify(b);
  // unsimplified: every pairwise debt, from each person's perspective
  const out = [];
  const ids = Object.keys(b).length ? partiesOf(gid) : [];
  const exps = S.groupExpenses(gid).map(S.folded);
  for (const a of ids) {
    const pw = pairwise(exps, a);
    for (const k in pw) if (pw[k] > 0) out.push({ from: k, to: a, amount: pw[k] });
  }
  return out;
}
function impactLine(e) {
  const me = st().me;
  if (e.kind === 'settle') {
    const from = Object.keys(e.paid)[0], to = Object.keys(e.owed)[0];
    return { k: '', v: money(e.amount), cls: 'faint', s: from === to ? `${S.firstName(from)} put money in` : `${S.firstName(from)} ${e.fund ? 'gave' : 'paid'} ${S.firstName(to)}` };
  }
  const f = S.folded(e), net = (f.paid[me] || 0) - (f.owed[me] || 0);
  const payers = Object.keys(e.paid);
  const s = `${payers.length > 1 ? payers.length + ' people' : S.firstName(payers[0])} paid ${money(e.amount)}`;
  if (!(me in f.paid) && !(me in f.owed)) return { k: 'not involved', v: '', cls: 'faint', s };
  if (net > 0) return { k: 'you lent', v: money(net), cls: 'pos', s };
  if (net < 0) return { k: 'you borrowed', v: money(-net), cls: 'neg', s };
  return { k: 'no balance', v: '', cls: 'faint', s };
}
/** `price`: the whole bill at the end of the row, and your share under the name. */
function expenseRow(e, showGroup = false, price = false) { return inCur(e.gid, () => expenseRowIn(e, showGroup, price)); }
function expenseRowIn(e, showGroup, price) {
  const d = new Date(e.date);
  const im = impactLine(e);
  const g = st().groups[e.gid];
  return `<div class="prow" ${flag('swipe') && !e.deleted && canEditExp(e) ? `data-swipe="exp ${e.id}"` : ''}><a class="row" href="#/e/${e.id}">
    <div class="datebox"><b>${d.getDate()}</b><span>${MON[d.getMonth()]}</span></div>
    <span class="cat ${e.kind === 'settle' ? 'settle' : ''}">${e.kind === 'settle' ? icon('swap') : expIcon(e)}</span>
    <div class="main"><div class="t">${esc(e.desc)}${e.repeat && !e.repeat.until || e.repeatOf ? ` <span class="faint" title="Repeats">${icon('repeat', 'sm')}</span>` : ''}</div><div class="s">${g?.live?.key ? `<span class="wait" data-wait="${e.id}" title="Not sent yet" ${unsentNow(e.gid).has(e.id) ? '' : 'hidden'}>${icon('clock', 'sm')} Waiting · </span>` : ''}${price && e.kind !== 'settle' ? `${esc(Object.keys(e.paid).map((k) => S.firstName(k)).join(', '))} paid · ${S.folded(e).owed[st().me] ? `you ${money(S.folded(e).owed[st().me])}` : 'not yours'}` : esc(im.s)}${showGroup && g ? ' · ' + esc(g.name) : ''}</div></div>
    ${price ? `<div class="end"><div class="v">${money(e.amount)}</div></div>` : `<div class="end ${im.cls}"><div class="k">${im.k}</div><div class="v">${im.v}</div></div>`}</a>${e.deleted ? '' : `<button class="icon-btn" data-act="expMenu" data-id="${e.id}" aria-label="Change ${esc(e.desc)}">${icon('more', 'sm')}</button>`}</div>`;
}
function netLabel(n, settled = 'settled up', c = viewCur || cur()) {
  const money = (v) => esc(fmt(v, c));
  if (n > 0) return `<div class="end pos"><div class="k">you get</div><div class="v">${money(n)}</div></div>`;
  if (n < 0) return `<div class="end neg"><div class="k">you owe</div><div class="v">${money(-n)}</div></div>`;
  return `<div class="end faint"><div class="k">${settled}</div><div class="v"></div></div>`;
}
// A realistic 3-day trip so a first-time visitor sees balances, insights and settle up at once.
function seedSample() {
  const me = st().me;
  const known = new Set(Object.keys(st().people));
  const [r, p, d] = ['Rahul', 'Priya', 'Deepak'].map((n) => S.addPerson(n));
  const gid = S.addGroup('Goa trip (sample)', [r, p, d]);
  st().groups[gid].sample = true;
  st().groups[gid].extras = [r, p, d].filter((id) => !known.has(id)); // made only for the sample
  const day = (k, h = 13) => { const t = new Date(); t.setDate(t.getDate() - k); t.setHours(h, 0, 0, 0); return t.getTime(); };
  const all = [me, r, p, d];
  const eq = (ids) => ({ mode: 'equal', parts: Object.fromEntries(ids.map((i) => [i, 1])) });
  const add = (desc, rupees, payer, split, when, category, extra = {}) => {
    const amount = rupees * 100;
    const paid = typeof payer === 'string' ? { [payer]: amount } : payer;
    S.upsertExpense({ gid, desc, amount, date: when, category, paid, owed: computeOwed(amount, split), split, ...extra });
  };
  add('Flights to Goa', 18400, me, eq(all), day(4, 9), 'travel', { text: 'Flights 18400 split with everyone' });
  add('Villa, 2 nights', 12000, { [r]: 8000 * 100, [p]: 4000 * 100 }, eq(all), day(3, 15), 'travel', { text: 'Villa 12000, Rahul paid 8000 Priya paid 4000, split equally' });
  add('Beach shack dinner', 3240, p, eq(all), day(3, 21), 'food');
  add('Scooter rental', 1600, d, eq([me, d]), day(2, 10), 'travel', { text: 'Scooter 1600 paid by Deepak, mere aur Deepak ke beech' });
  add('Parasailing', 4500, r, eq([me, r, p]), day(2, 12), 'fun', { text: 'Parasailing 4500 paid by Rahul, everyone except Deepak' });
  add('Petrol', 800, me, { mode: 'percent', parts: { [me]: 50, [d]: 50 } }, day(2, 18), 'fuel');
  add('Groceries for villa', 1450, d, eq(all), day(2, 19), 'groceries');
  add('Cafe brunch', 2100, me, eq(all), day(1, 11), 'food', { items: [{ name: 'Pancakes', amount: 52000, who: [me, p] }, { name: 'Shakshuka', amount: 64000, who: [r, d] }, { name: 'Coffees', amount: 76000, who: all }] });
  S.upsertExpense({ gid, kind: 'settle', desc: 'Settlement', amount: 100000, date: day(1, 16), category: 'settle', paid: { [d]: 100000 }, owed: { [me]: 100000 }, split: { mode: 'exact', parts: { [me]: 100000 } } });
  return gid;
}
/** Delete a group, and the people who exist only because of the sample trip. Returns the undo. */
function deleteGroup(g) {
  const used = new Set();
  for (const x of Object.values(st().groups)) if (x !== g && !x.deleted) x.members.forEach((id) => used.add(id));
  for (const e of Object.values(st().expenses)) if (e.gid !== g.id && !e.deleted) [...Object.keys(e.paid), ...Object.keys(e.owed)].forEach((id) => used.add(id));
  const all = [g, ...(g.extras || []).filter((id) => !used.has(id)).map((id) => st().people[id]).filter((p) => p && !p.deleted)];
  const set = (v) => { all.forEach((x) => { x.deleted = v; x.updatedAt = Date.now(); }); S.save(); };
  set(true);
  return () => { set(false); render(); };
}
function needsBackup() {
  const n = Object.keys(st().expenses).length;
  const live = Object.values(st().groups).some((g) => g.live?.key && !g.deleted);
  return n >= 15 && !live && Date.now() - (st().settings.lastBackup || 0) > 30 * 864e5;
}
function repeatNext(e, g) {
  const at = nextRepeat(e, st().expenses), left = leftBy(e, at, g).map((id) => esc(S.firstName(id))).join(' and ');
  if (!repeatMoney(e, at, g)) return `${left} left the group, so no more are added. Add it once more with whoever pays now.`;
  return `Next one added on ${fmtDate(at)}${left ? `, without ${left}, who left the group` : ''}.`;
}
// What removing someone does to the group's repeating expenses, in one line.
function repeatNote(gid, id) {
  const on = S.groupExpenses(gid).filter((e) => e.repeat && !e.repeat.until && !e.repeatOf && !e.deleted && (e.owed[id] || e.paid[id])), kin = familyLeft(st().groups[gid], id);
  const names = (l) => l.map((e) => e.desc).slice(0, 3).join(', '), stop = on.filter((e) => e.paid[id]), go = on.filter((e) => !e.paid[id]);
  return [go.length ? `${names(go)}: from now on ${kin ? `${S.pname(kin)} takes their share` : 'split between the others'}.` : '', stop.length ? `${names(stop)}: stops repeating, because they pay it.` : ''].filter(Boolean).join(' ');
}
// Add any repeating expenses that came due while the app was closed.
function runRepeats(quiet) {
  const open = Object.fromEntries(Object.entries(st().expenses).filter(([, e]) => { const g = st().groups[e.gid]; return g && !g.deleted && !g.archived; }));
  const due = dueRepeats(open).map((d) => ({ ...d, money: repeatMoney(st().expenses[d.src], d.date, st().groups[st().expenses[d.src].gid]) })).filter((d) => d.money);
  if (!due.length) return;
  for (const d of due) {
    const src = st().expenses[d.src];
    const { id: _i, repeat: _r, receiptId: _rc, picOff: _po, text: _t, trip: _tr, createdAt: _c, updatedAt: _u, editedBy: _e, ...copy } = src;
    S.upsertExpense({ ...copy, ...d.money, id: d.id, date: d.date, repeatOf: d.src, by: src.by });
  }
  if (quiet) return due.length;
  toast(due.length === 1 ? `Added ${st().expenses[due[0].id].desc} (repeats)` : `Added ${due.length} repeating expenses`);
  render();
}
function budgetHTML(g, total) {
  if (!g.budget) return '';
  const b = budgetStatus({ budget: g.budget, spent: total, start: g.start, end: g.end });
  const color = b.over ? 'var(--neg)' : b.onTrack === false || b.pct >= 85 ? 'var(--warn)' : 'var(--pos)';
  const line = b.over ? `${money(-b.left)} over budget` : b.daysLeft != null ? `${money(b.left)} left · ${b.daysLeft ? `${money(b.perDayLeft)} a day for ${b.daysLeft} day${b.daysLeft === 1 ? '' : 's'}` : b.lastDay ? 'last day' : 'trip over'}` : `${money(b.left)} left`;
  return `<div class="budget" style="margin-top:14px">
    <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:600;gap:8px"><span>Budget ${money(g.budget)}</span><span style="color:${color}">${b.pct}%</span></div>
    <div class="track" style="margin-top:6px;height:8px"><i style="width:${Math.min(100, b.pct)}%;background:${color}"></i></div>
    <div class="small" style="margin-top:6px;color:${color};font-weight:600">${line}${b.perDaySoFar != null ? ` <span class="faint" style="font-weight:500">· spending ${money(b.perDaySoFar)} a day so far</span>` : ''}</div></div>`;
}
/** One line for the weekly push: who owes the most, and how many others. Null when nobody owes me. */
function nudgeText() {
  const owe = dueNudges(personNets(), homeExpenses(), st().me, st().settings.reminded || {}).sort((a, b) => b.amount - a.amount);
  if (!owe.length) return null;
  return `${S.firstName(owe[0].pid)} owes you ${money(owe[0].amount)}${owe.length > 1 ? ` and ${owe.length - 1} more ${owe.length === 2 ? 'person owes' : 'people owe'} you` : ''}. Tap to remind.`;
}
const IPHONE = /iPhone|iPad|iPod/.test(navigator.userAgent);
const PUSH_NOTE = { on: 'On. You get a ping when someone adds or changes an entry in a live group, and a weekly reminder on Sunday morning if friends owe you.', off: 'Get a ping when friends add entries to a live group, and a weekly reminder of who owes you.', blocked: 'Notifications are blocked for this site. Allow them in your browser settings, then switch this on.', install: 'On iPhone, add Hisaab to your home screen first (Share → Add to Home Screen), then open it from there.', unsupported: 'This browser cannot show notifications.' };

// "Time to nudge": people who have owed me for a week or more and were not reminded this week.
function nudgeCard() {
  if (!flag('whatsapp')) return '';
  const all = dueNudges(personNets(), homeExpenses(), st().me, st().settings.reminded || {});
  const due = all.filter((n) => n.due);
  if (!due.length) return '';
  const shown = due.slice(0, 3);
  return `<section class="card nudge" style="margin-top:14px;padding:14px">
    <div style="display:flex;align-items:center;gap:8px"><b style="font:700 16px var(--display);flex:1">${icon('bell', 'sm')} Time to nudge</b><span class="faint small">${due.length} ${due.length === 1 ? 'person' : 'people'}</span></div>
    ${shown.map((n) => `<div class="row" style="cursor:default;padding:10px 0;min-height:52px">${av(n.pid, 'sm')}<div class="main"><div class="t">${esc(S.pname(n.pid))}</div><div class="s">owes you ${money(n.amount)} · ${n.days} days${n.lastReminded ? ` · reminded ${ago(n.lastReminded)}` : ''}</div></div><button class="btn sm primary" data-act="remindPerson" data-id="${n.pid}">${icon('whatsapp', 'sm')} Remind</button></div>`).join('')}
    ${due.length > shown.length ? `<a class="link small" href="#/people">and ${due.length - shown.length} more</a>` : ''}
  </section>`;
}

function ensureEveryday() {
  let g = S.groupList().find((x) => x.name === 'Everyday');
  return g ? g.id : S.addGroup('Everyday');
}

// ---------- speech ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const VOICE_HELP = {
  silent: ['I did not hear anything', 'Speak after the circle starts to move, a little closer to the phone.'],
  blocked: ['The microphone is blocked', 'Tap the icon next to the web address, allow the microphone for this site, then try again.'],
  nomic: ['No microphone found', 'Connect one, or type the expense.'],
  offline: ['Voice needs internet', 'Typing works offline.'],
  unsupported: ['Voice is not available on this device', 'Type it, or use the mic key on your keyboard.'],
  stuck: ['The microphone did not start', 'Another app or tab may be using it. Close it and try again.'],
};
// An iPhone's microphone can come up dead. Asking for it directly and giving it back wakes it.
const APPLE = /apple/i.test(navigator.vendor || '');
const wakeMic = () => Promise.race([navigator.mediaDevices?.getUserMedia({ audio: true }).then((s) => s.getTracks().forEach((t) => t.stop())), new Promise((ok) => setTimeout(ok, 3000))]);
if (APPLE) VOICE_HELP.silent[1] = 'Speak after the circle starts to move. If it happens again, tap Type instead and use the mic key on the keyboard.';
let closeVoice = null;
// Voice: listens through pauses. Stops soon after the last word once everything is said, waits
// longer while the amount is missing, and always on Done. The clock runs only while the mic is on.
function listen(onText, gid, opts = {}) {
  if (closeVoice) return;
  const g = gid || st().lastGroup;
  const typeInstead = () => {
    const box = (opts.items && $('#whohad')) || $('#smart');
    if (box) box.focus(); else go(`/add?${new URLSearchParams({ g: g || '', type: 1 })}`);
  };
  if (!SR) { toast('This browser cannot listen. Type it, or use the mic key on your keyboard.', { ms: 6000 }); typeInstead(); return; }
  const members = g && st().groups[g] ? memberList(g) : [st().me];
  const ctx = () => ({ people: peopleFor(members), members, me: st().me, ...familyCtx(g), owes: owesIn(g) });
  const parse = (t) => { try { return parseExpense(t, ctx()); } catch { return null; } };
  const check = (t) => { const all = splitExpenses(t.replace(RESET_RE, ''), ctx()), [first, ...next] = all, d = parse(first); next.unsure = all.unsure; return d && { ...d, next }; };
  // Between the engine's guesses, prefer one with an amount and people we know over new names.
  const score = (t) => { const d = parse(t); return d ? (d.amount ? 2 : 0) + findPeople(t, peopleFor(members), st().me, members).length - d.newNames.length : 0; };
  const prevFocus = document.activeElement;
  const ov = document.createElement('div');
  ov.className = 'listen';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', 'Speak an expense');
  document.body.appendChild(ov); shown(ov);
  $('#app').inert = true;
  let voice = null, timer = null, ending = false;
  track('voice_start');

  const close = () => {
    if (closeVoice !== close) return;
    closeVoice = null;
    clearTimeout(timer);
    voice?.cancel();
    removeEventListener('keydown', onKey);
    removeEventListener('hashchange', cancel);
    document.removeEventListener('visibilitychange', onHide);
    ov.remove();
    $('#app').inert = false;
    if (prevFocus?.isConnected) prevFocus.focus({ preventScroll: true });
  };
  const cancel = () => { track('voice_cancel'); close(); };
  const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); cancel(); } };
  // Never keep the mic open behind another app: keep what was said, or just close. Say so on return, when it can be read.
  // The help for a blocked mic stays: the way to fix it leads through the phone's settings.
  const onHide = () => {
    if (document.visibilityState !== 'hidden' || !voice || ending) return;
    const said = !!voice.text();
    document.addEventListener('visibilitychange', () => toast(`Listening stopped when you left. ${said ? 'Check what was heard, or tap the mic to add more.' : 'Tap the mic to start again.'}`, { ms: 6000 }), { once: true });
    said ? voice.stop() : cancel();
  };
  closeVoice = close;
  addEventListener('keydown', onKey);
  addEventListener('hashchange', cancel);
  document.addEventListener('visibilitychange', onHide);

  const problem = (why) => {
    clearTimeout(timer);
    const v = voice; voice = null; v?.cancel();
    track('voice_' + why);
    const [title, help] = VOICE_HELP[why] || VOICE_HELP.stuck;
    ov.classList.add('off');
    ov.innerHTML = `<div class="orb-wrap"><div class="orb">${icon('mic', 'lg')}</div></div><div role="alert"><div class="said">${esc(title)}</div><p class="muted" style="max-width:360px;margin:0 auto">${esc(help)}</p></div><div class="btns" style="margin-top:20px;width:100%;max-width:320px"><button class="btn" data-type>Type instead</button><button class="btn primary" data-again>Try again</button></div><button class="btn ghost sm" style="margin-top:12px" data-c>Close</button>`;
    ov.querySelector('[data-type]').onclick = () => { close(); typeInstead(); };
    ov.querySelector('[data-again]').onclick = begin;
    ov.querySelector('[data-c]').onclick = close;
    ov.querySelector('[data-again]').focus();
  };
  const finishIn = (ms) => {
    clearTimeout(timer);
    const done = ov.querySelector('[data-d]'), said = !!voice.text();
    timer = setTimeout(() => (said ? voice.stop() : problem('silent')), ms);
    // The Done button fills up, so an automatic stop is never a surprise.
    done.classList.remove('count');
    if (said) { done.style.setProperty('--wait', ms + 'ms'); void done.offsetWidth; done.classList.add('count'); }
  };
  const update = () => {
    const said = voice.text();
    const hint = ov.querySelector('#lvh'), pills = ov.querySelector('#lvp');
    if (said) ov.querySelector('.said').textContent = said;
    if (opts.items) {
      // Bill mode: "pizza Deepak, beer me and Rahul, rest everyone"
      const before = opts.items.map((i) => i.who.join());
      const { items: res, rest } = said ? billWords(said, opts.items, billCtx()) : { items: opts.items, rest: '' };
      const read = (x) => parseExpense(x, { ...parseCtx(), base: draftAmount() / 100 });
      let about = rest ? read(rest) : null;
      if (about && about.amount == null) about = { ...about, paid: read(`${draftAmount() / 100}, ${rest}`).paid };
      const done = res.map((it, i) => it.who.join() !== before[i]);
      const all = done.every(Boolean);
      pills.innerHTML = `<div class="pills">${res.map((it, i) => `<span class="pl ${done[i] ? 'ok' : 'as'}"><span>${esc(it.name)}</span> <b>${done[i] ? esc(it.who.map((w) => S.firstName(w)).join(', ')) : 'everyone?'}</b></span>`).join('')}${about?.slots.paid === 'ok' ? `<span class="pl ok"><span>Paid by</span> <b>${esc(Object.keys(about.paid).map((w) => about.newNames.find((n) => n.id === w)?.name || S.firstName(w)).join(', '))}</b></span>` : ''}${about?.slots.amount === 'ok' ? `<span class="pl ok"><span>Amount</span> <b>${money(about.amount)}</b></span>` : ''}</div>`;
      const left = res.filter((_, i) => !done[i]).map((it) => it.name);
      hint.innerHTML = all ? askHTML({}, 'Done') : `<div class="ask">${icon('sparkle', 'sm')}<span>${left.length === res.length ? 'Say who had what: “pizza Deepak, beer me and Rahul, rest everyone”.' : `Still open: ${esc(left.slice(0, 3).join(', '))}${left.length > 3 ? '…' : ''}. Say who had them, or “rest everyone”.`}</span></div>`;
      return finishIn(!said ? (APPLE ? 15000 : 9000) : all ? 1800 : 4500);
    }
    let extra = false;
    const d = said && !opts.live ? check(said) : null;
    const nameOf = (id) => (id.startsWith('new:') ? d?.newNames.find((n) => n.id === id)?.name || id.slice(4) : S.pname(id));
    const c = d ? checklist({ kind: d.kind, slots: d.slots, amount: d.amount, desc: d.desc, paid: d.paid, owedIds: d.amount != null ? Object.keys(computeOwed(d.amount, d.split)) : Object.keys(d.split.parts), split: d.split, date: d.date, newNames: d.newNames, nameOf, gid: g }) : opts.live && (said || draft.text || draftAmount()) ? opts.live(said) : null;
    if (c) {
      const unused = d ? unusedIn(d, d.next, d.next.unsure, ctx()) : c.unused || [];
      extra = unused.length > 0;
      pills.innerHTML = c.html + nextHTML(d ? d.next : c.next, ctx()) + unsureHTML(d ? d.next.unsure : c.unsure) + moneyHTML(said || '', g, ' on the next screen') + (d?.next.length || c.next?.length ? '' : loanHTML(said, d || c.parsed, ctx().people, ' on the next screen') + payerHTML(said, d || c.parsed, ctx().people)) + unusedHTML(unused);
      popPills(ov, 'mic');
      if (said) hint.innerHTML = askHTML(c, 'Done') + `<p class="faint small" style="text-align:center;margin:10px 0 0">Wrong? Say “remove Priya”, “add Amit”, “actually 1500”, “paid by Deepak instead” or “scratch that”.</p>`;
    } else {
      pills.innerHTML = checklist({ slots: { what: 'assumed', amount: 'missing', paid: 'assumed', who: 'assumed', split: 'assumed' }, paid: { [st().me]: 0 }, owedIds: g ? unitsOf(g, members) : members, split: { mode: 'equal', parts: {} }, desc: '', nameOf: S.pname, gid: g }).html;
    }
    // Everything said: stop quickly. Amount known: normal pause. Amount missing: give time to say it.
    finishIn(!said ? (APPLE ? 15000 : 9000) : c?.allGreen && !extra && !draft?.id ? 1800 : c?.ready ? (flag('voiceQuickStop') ? 2500 : 3500) : 6500);
  };
  const begin = () => {
    clearTimeout(timer); ending = false;
    ov.classList.remove('off');
    ov.classList.add('asking');
    ov.innerHTML = `<div class="orb-wrap"><span class="ring"></span><span class="ring"></span><span class="ring"></span><div class="orb">${icon('mic', 'lg')}</div></div><div class="wave" aria-hidden="true">${'<i></i>'.repeat(9)}</div><div class="said">Starting…</div><div class="preview" id="lvp" style="justify-content:center;max-width:420px"></div><div id="lvh" style="max-width:420px;width:100%"><p class="muted small" style="text-align:center">Say what, how much, who paid and who shares. Pills turn green as you say them.</p></div><div class="btns" style="margin-top:20px;width:100%;max-width:320px"><button class="btn" data-c>Cancel</button><button class="btn primary" data-d>Done</button></div>`;
    ov.querySelector('[data-c]').onclick = cancel;
    ov.querySelector('[data-d]').onclick = () => (voice?.text() ? voice.stop() : cancel());
    ov.querySelector('[data-d]').focus();
    const v = createVoice({
      SR, score, ...(APPLE ? { deaf: 4000, wake: wakeMic } : {}), lang: flag('voiceHindi') ? 'hi-IN' : 'en-IN',
      onText: () => { if (voice === v) update(); },
      onState: (s, why) => {
        if (voice !== v) return;
        if (s === 'listening') { ov.classList.remove('asking'); ov.querySelector('.said').textContent = 'Listening…'; buzz(); update(); }
        else if (s === 'reconnecting') { clearTimeout(timer); ov.classList.add('asking'); ov.querySelector('[data-d]').classList.remove('count'); ov.querySelector('.said').textContent = v.text(); ov.querySelector('#lvh').innerHTML = `<div class="ask" role="status">${icon('sparkle', 'sm')}<span>Internet dropped. Reconnecting…</span></div>`; }
        else if (s === 'stopping') { ending = true; clearTimeout(timer); ov.classList.add('off'); }
        else if (s === 'done' && why !== 'cancel') {
          const said = v.text();
          if (!said) return problem(why === 'ok' ? 'silent' : why);
          track('voice_done');
          close();
          onText(said);
          if (why !== 'ok') toast(`${why === 'offline' ? 'Internet dropped' : 'The mic stopped early'}. Check what was heard, or tap the mic to add more.`, { ms: 6000 });
        }
      },
    });
    voice = v;
    v.start();
    timer = setTimeout(() => { if (voice === v && ov.classList.contains('asking')) ov.querySelector('.said').textContent = 'Allow the microphone to start'; }, 700);
  };
  begin();
}

// Paste or drop a screenshot or PDF on the add screen.
const onAdd = () => /^\/(add|e\/\w+\/edit)$/.test(parseHash().path) && flag('scan') && draft;
document.addEventListener('paste', (e) => { const f = [...(e.clipboardData?.files || [])].find(isBillFile); if (f && onAdd()) { e.preventDefault(); scanFile(f); } });
document.addEventListener('dragover', (e) => { if (onAdd()) e.preventDefault(); });
document.addEventListener('drop', (e) => { const f = e.dataTransfer?.files[0]; if (f && onAdd()) { e.preventDefault(); scanFile(f); } });
// A file another app shared with Hisaab waits in a cache until this screen picks it up.
async function takeShared() {
  const c = await caches.open('hisaab-shared');
  if (!(await c.match('file'))) await Inbox.collect(); // opened by its message: the picture is still on the server
  const r = await c.match('file');
  if (!r) return;
  await c.delete('file');
  const b = await r.blob();
  scanFile(new File([b], decodeURIComponent(r.headers.get('X-Name') || 'shared'), { type: r.headers.get('Content-Type') || b.type }));
}

// A picture sent from the Share menu opens the add screen, unless something is being typed or read.
async function pickUp() {
  const calm = () => document.visibilityState === 'visible' && !closeSheet && !closeVoice && /^\/($|groups$|people$|stats$|all$|g\/|p\/)/.test(parseHash().path);
  if (calm() && await Inbox.collect()) { if (calm()) go('/add?shared=1'); else toast('A shared picture is waiting.', { ms: 8000, action: 'Open', onAction: () => go('/add?shared=1') }); }
}
document.addEventListener('visibilitychange', pickUp);
addEventListener('hashchange', () => { if (parseHash().path === '/') pickUp(); });
setTimeout(pickUp, 800);

// ---------- router ----------
const routes = [
  [/^\/welcome$/, viewWelcome],
  [/^\/demo$/, () => {
    if (!st().me) { const id = S.uid(); st().people[id] = { id, name: 'You', phone: '', upi: '', createdAt: Date.now() }; st().me = id; }
    const g = Object.values(st().groups).find((x) => x.sample && !x.deleted);
    const gid = g ? g.id : seedSample();
    S.flush();
    history.replaceState(history.state, '', '#/g/' + gid);
    return viewGroup(gid);
  }],
  [/^\/$/, viewHome],
  [/^\/groups$/, viewGroups],
  [/^\/g\/(\w+)\/report$/, viewReport],
  [/^\/g\/(\w+)(?:\/(expenses|balances|insights|members|history))?$/, viewGroup],
  [/^\/add$/, viewAdd],
  [/^\/e\/(\w+)\/edit$/, (id) => viewAdd(id)],
  [/^\/e\/(\w+)$/, viewExpense],
  [/^\/people$/, viewPeople],
  [/^\/p\/(\w+)$/, viewPerson],
  [/^\/stats$/, viewStats],
  [/^\/search$/, viewSearch],
  [/^\/all$/, viewAll],
  [/^\/shortcut$/, viewShortcut],
  [/^\/settings$/, viewSettings],
  [/^\/import\/([\w-]+)$/, viewImport],
  [/^\/join\/([\w-]+)~([\w-]+)$/, viewJoin],
];
let current = '';
function parseHash() {
  const h = location.hash.slice(1) || '/';
  const [path, qs] = h.split('?');
  return { path, q: new URLSearchParams(qs || '') };
}
let Q = new URLSearchParams();
let turn = 0;
async function render() {
  const mine = ++turn;
  closeSheet?.();
  const { path, q } = parseHash();
  Q = q;
  { const gm = path.match(/^\/g\/(\w+)/), em = path.match(/^\/e\/(\w+)/); viewCur = gm ? gcur(gm[1]) : em && st().expenses[em[1]] ? gcur(st().expenses[em[1]].gid) : null; }
  if (!st().me && !/^\/(welcome|demo|import\/|join\/)/.test(path)) { sessionStorage.setItem('after-welcome', location.hash); return go('/welcome'); }
  let v = null;
  for (const [re, fn] of routes) {
    const m = path.match(re);
    if (m) { v = await fn(...m.slice(1)); break; }
  }
  if (!v) return go('/');
  const top = $('#top'), view = $('#view'), nav = $('#nav');
  const changed = path !== current, bar = nav.hidden ? [nav] : []; // the bar stays from page to page, so it is new only where it was not there
  if (mine !== turn) return; // its data came late: a newer page is already there
  document.title = v.title && v.title !== 'Hisaab' ? `${v.title} · Hisaab` : 'Hisaab: split bills by just saying it';
  top.hidden = !!v.bare;
  nav.hidden = !!v.bare || v.nav === false;
  document.body.classList.toggle('no-nav', nav.hidden);
  top.innerHTML = v.back
    ? `<a class="icon-btn" href="#${v.back}" aria-label="Back" data-back>${icon('back')}</a><h1>${esc(v.title)}</h1>${reloadBtn(path)}${v.actions || ''}`
    : `<div class="brand" style="flex:1"><span class="logo">h</span><h1>${esc(v.title || 'Hisaab')}</h1></div>${reloadBtn(path)}${v.actions || ''}`;
  const tab = v.tab || '';
  nav.innerHTML = [
    ['home', '/', 'home', 'Home'], ['groups', '/groups', 'users', 'Groups'], ['add', '/add', 'plus', 'Add'], ['people', '/people', 'user', 'People'], flag('insights') ? ['stats', '/stats', 'chart', 'Insights'] : ['search', '/search', 'search', 'Search'], // always five, so the plus stays in the middle
  ].map(([k, h, ic, l]) => k === 'add'
    ? `<a href="#/add${st().lastGroup ? '?g=' + st().lastGroup : ''}" aria-label="Add expense"><span class="fab">${icon(ic)}</span></a>`
    : `<a href="#${h}" ${tab === k ? 'aria-current="page"' : ''}>${tab === k ? '<i class="ind"></i>' : ''}${icon(ic)}<span>${l}</span></a>`).join('');
  const place = changed ? null : scrollY > 0 && placeNow();
  view.innerHTML = v.html; hold(false);
  if (changed) {
    // No view transition here: while one runs, the browser gives every tap to the page root.
    view.classList.remove('view-enter'); void view.offsetWidth; view.classList.add('view-enter');
    scrollTo(0, 0); shown(view, top, ...bar);
  }
  if (path !== current) track('view', path);
  current = path;
  v.mount?.(view);
  const cameBack = changed && comeBack;
  if (place || cameBack) goToPlace(place || cameBack);
  comeBack = null;
  if (changed) { if (!cameBack) FX.stagger(view); if (document.activeElement === document.body || !view.contains(document.activeElement)) view.focus({ preventScroll: true }); }
  FX.countUp(view, money);
}
// The pages behind this one, so Back and a finished form know where the person came from. Each history entry holds its place in the list.
const trail = (() => { try { return JSON.parse(sessionStorage.getItem('trail')) || []; } catch { return []; } })();
let here = -1;
function notePage() {
  const i = history.state?.i;
  if (Number.isInteger(i) && i <= trail.length) here = i;
  else { here++; trail.length = here; history.replaceState({ i: here }, ''); }
  trail[here] = location.hash || '#/';
  try { sessionStorage.setItem('trail', JSON.stringify(trail)); } catch {}
}
notePage();
// Back shows a page where it was left. The rows on screen are kept with the scroll, because rows far
// down a long list get their real height only when they are drawn.
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
const places = [];
let comeBack = null;
function placeNow() {
  const rows = [];
  for (const a of document.querySelectorAll('#view a.row[href^="#/e/"]')) { const y = a.getBoundingClientRect().top; if (y > innerHeight || rows.length > 3) break; if (y > 50) rows.push([a.getAttribute('href'), y]); }
  return { y: scrollY, rows };
}
function goToPlace({ y, rows }) {
  const all = new Map([...document.querySelectorAll('#view a.row[href^="#/e/"]')].map((a) => [a.getAttribute('href'), a]));
  const fit = () => {
    const [href, was] = rows.find(([h]) => all.has(h)) || [], off = href && all.get(href).isConnected ? all.get(href).getBoundingClientRect().top - was : 0;
    if (Math.abs(off) > 1) scrollBy({ top: off, behavior: 'instant' });
  };
  scrollTo({ top: y, behavior: 'instant' }); fit();
  requestAnimationFrame(() => { fit(); requestAnimationFrame(fit); });
}
addEventListener('hashchange', () => {
  const left = here, now = placeNow();
  notePage();
  const opened = pageOf(location.hash);
  places[left] = { y: now.y, rows: now.rows.filter(([h]) => pageOf(h) !== opened).concat(now.rows.filter(([h]) => pageOf(h) === opened)) };
  comeBack = here < left ? places[here] : null;
  render();
});
const pageOf = (h) => String(h || '').replace(/^#/, '').split('?')[0];
/**
 * Leave a form or a page that is finished, so Back never opens it again. Goes back to where it was
 * opened when `isHome` says that page will do, else `to` takes its place.
 */
function leave(to, isHome = (p) => p === to) {
  const back = here > 0 && isHome(pageOf(trail[here - 1]));
  trail[here] = '#' + to + (back ? '?done' : ''); // another address than the page behind, so the browser reports the step back
  history.replaceState({ i: here }, '', trail[here]);
  if (back) history.back(); else render();
}

// Back buttons use history when we came from inside the app, so scroll/state is kept.
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-back]');
  if (b && here > 0) { e.preventDefault(); history.back(); }
});

// Push local edits of live groups shortly after they happen.
const liveSig = (gid) => Sync.sig(gid);
let pushT;
function schedulePush() {
  clearTimeout(pushT);
  pushT = setTimeout(() => {
    for (const g of Object.values(st().groups)) {
      if (!g.live?.key || g.deleted) continue;
      const sig = liveSig(g.id);
      if (sig !== g.live.sig) Sync.sync(g.id).then((r) => { if (r.changed) refreshIfShowing(g.id); });
    }
  }, 1200);
}
// What could not be sent is tried again by itself: soon at first, then once a minute, for as long as the
// app is open. Coming back online, opening the app or a tap on Retry starts again from the short waits.
// Sending twice is safe: every entry has its own id and version, so the server keeps one.
const WAITS = [3, 5, 10, 20, 40, 60];
const shared = () => Object.values(st().groups).filter((g) => g.live?.key && !g.deleted && g.live.error !== Sync.REPLACED);
const owing = () => shared().filter((g) => g.live.error || Sync.hasUnsent(g.id));
let retryT = null, tries = 0;
async function sendNow() {
  clearTimeout(retryT); retryT = null;
  const list = owing();
  flushPhotos();
  const done = await Promise.all(list.map((g) => Sync.sync(g.id, { push: Sync.hasUnsent(g.id) })));
  done.forEach((r, i) => { if (r.changed) refreshIfShowing(list[i].id); });
  showFresh();
}
function retryLater() {
  if (retryT || document.visibilityState !== 'visible') return;
  retryT = setTimeout(sendNow, WAITS[Math.min(tries++, WAITS.length - 1)] * 1000);
}
function retryFresh() { tries = fileTries = 0; sendNow(); }
Sync.watch((gid, ok) => {
  delete sentAt[gid];
  if (!ok) { if (st().groups[gid]?.live?.error !== Sync.REPLACED) retryLater(); }
  else if (!owing().length) { tries = 0; clearTimeout(retryT); retryT = null; }
  showFresh();
});
function refreshIfShowing(gid) {
  const l = st().groups[gid]?.live;
  if (l?.denied && Date.now() - l.denied.at < 10000) { toast(`${ADMIN_ONLY}: only admins can change other people's entries or the group. Your change was undone.`, { ms: 6000 }); delete l.denied; }
  const { path } = parseHash();
  if (closeSheet || swiping() || /^\/(add|e\/\w+\/edit)/.test(path)) return;
  if (path === '/' || path.startsWith('/g/' + gid) || path.startsWith('/e/') || path === '/people' || path.startsWith('/p/')) redraw();
}
let pollT;
function pollLive(gid) {
  clearInterval(pollT);
  if (!st().groups[gid]?.live?.key) return;
  const tick = () => { if (document.visibilityState === 'visible') Sync.sync(gid, { push: liveSig(gid) !== st().groups[gid].live.sig }).then((r) => { if (r.changed) refreshIfShowing(gid); showFresh(); }); };
  tick();
  pollT = setInterval(() => { if (!location.hash.startsWith('#/g/' + gid)) return clearInterval(pollT); tick(); }, 8000);
}
const liveGroups = () => S.groupList().filter((g) => g.live?.key);
const clock = (ts) => (dayKey(ts) === dayKey(Date.now()) ? '' : dateOnly(ts) + ' ') + new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const secsAgo = (ts) => { const n = Math.max(0, Math.round((Date.now() - ts) / 1000)); return n < 60 ? `${n} s ago` : n < 3600 ? `${Math.floor(n / 60)} min ago` : `at ${clock(ts)}`; };
let loading = false;
/** How fresh one group is, or all of them: the oldest copy counts. */
function freshText(gid) {
  const list = gid ? [st().groups[gid]] : liveGroups(), bad = list.find((g) => g.live.error), at = Math.min(...list.map((g) => g.live.syncedAt || 0));
  if (loading) return 'Updating…';
  if (bad) { const why = bad.live.error === 'Could not sync' ? 'Could not update' : bad.live.error, last = bad.live.syncedAt; return `${why}${!gid && list.length > 1 && why !== 'Offline' ? ' ' + bad.name : ''}${last ? ', last updated ' + clock(last) : ''}`; }
  return at ? `Updated ${secsAgo(at)}` : 'Not updated yet';
}
const freshHTML = (gid) => `<button class="tag fresh" data-act="reload" data-g="${gid || ''}" aria-label="Reload">${icon('reload', 'sm')}<span id="fresh" data-g="${gid || ''}"></span></button>`;
/** "2 entries are on this phone only…" with Retry, once sending has failed. Under the head of Home and of a group. */
const waitHTML = (gid) => `<div id="wait" class="note warn" data-g="${gid || ''}" role="status" style="margin-top:14px;align-items:center" hidden>${icon('clock', 'sm')}<span style="flex:1"></span><button class="btn sm" data-act="retrySend">Retry</button></div>`;
function showWaiting() {
  for (const el of document.querySelectorAll('[data-wait]')) { const e = st().expenses[el.dataset.wait]; el.hidden = !e || !unsentNow(e.gid).has(e.id); }
  const box = $('#wait');
  if (!box) return;
  const list = shared().filter((g) => (!box.dataset.g || g.id === box.dataset.g) && g.live.error && (unsentNow(g.id).size || Sync.hasUnsent(g.id)));
  const n = list.reduce((s, g) => s + unsentNow(g.id).size, 0);
  box.hidden = !list.length;
  if (!list.length) return;
  const text = `${n === 1 ? '1 entry is' : n ? `${n} entries are` : 'Your change is'} saved on this phone and not sent yet. ${n > 1 ? 'They go' : 'It goes'} by itself when the internet is back.`.replace('They go by itself', 'They go by themselves');
  if (box.children[1].textContent !== text) box.children[1].textContent = text;
  box.lastChild.disabled = loading;
}
let sentAt = {};
/** The unsent ids of a group, counted at most once a second however many rows ask. */
function unsentNow(gid) { const c = sentAt[gid]; return c && Date.now() - c.at < 1000 && Date.now() >= c.at ? c.ids : (sentAt[gid] = { at: Date.now(), ids: new Set(Sync.unsent(gid)) }).ids; }
function showFresh() {
  showWaiting();
  $('#reloadtop')?.classList.toggle('on', loading);
  const el = $('#fresh');
  if (!el || (el.dataset.g && !st().groups[el.dataset.g]?.live)) return;
  const text = freshText(el.dataset.g);
  if (el.textContent !== text) el.textContent = text;
  el.parentElement.classList.toggle('w', !loading && !text.startsWith('Updated'));
  el.parentElement.classList.toggle('on', loading);
}
setInterval(showFresh, 2000);
const FORM_PAGE = /^\/(add|e\/\w+\/edit)$/;
/** Pages of one group ask for that group, all others for every group. null: before joining there is nothing to reload. */
function reloadScope() {
  const { path } = parseHash();
  if (!st().me || /^\/(welcome|demo|import|join)/.test(path)) return null;
  return path.match(/^\/g\/(\w+)/)?.[1] || st().expenses[path.match(/^\/e\/(\w+)/)?.[1]]?.gid || '';
}
/** The button in the page head, where the "Updated 5 s ago" tag is not on the page. */
const reloadBtn = (path) => (path === '/' || /^\/g\/\w+(?!.*\/report)/.test(path) || FORM_PAGE.test(path) || reloadScope() === null || !(reloadScope() ? st().groups[reloadScope()]?.live?.key : liveGroups().length) ? '' : `<button class="icon-btn" id="reloadtop" data-act="reload" data-g="${reloadScope()}" aria-label="Reload">${icon('reload')}</button>`);
/** Ask the server now, for one group or for all. */
async function reload(gid) {
  const list = gid ? [st().groups[gid]].filter((g) => g?.live?.key) : liveGroups();
  if (loading) return;
  if (!list.length) return toast(gid ? 'This group is only on this phone, so there is nothing newer to load' : 'Your groups are only on this phone, so there is nothing newer to load');
  tries = 0;
  loading = true; showFresh();
  const done = await Promise.all(list.map((g) => Sync.sync(g.id, { push: liveSig(g.id) !== g.live.sig })));
  loading = false; sentAt = {};
  // Asked for by hand, so any page draws its new numbers. A form or a field in use keeps what is typed; it reads the new records when it saves.
  if (done.some((r) => r.changed) && !closeSheet && !swiping() && !FORM_PAGE.test(parseHash().path) && !document.activeElement?.matches('input, textarea, select')) render();
  const failed = list.filter((g, i) => !done[i].ok);
  toast(!failed.length ? 'Up to date' : failed[0].live.error === 'Offline' ? 'You are offline. Showing what this phone has.' : `Could not update ${failed.map((g) => g.name).join(', ')}. Try again.`);
  showFresh();
}
// Pulling down from the top of any page reloads, as in other apps.
{
  const FAR = 90;
  let pull = null, tag = null;
  const end = (run) => { const p = pull; pull = null; if (!tag) return; if (run && p?.far) reload(p.gid); tag.remove(); tag = null; };
  addEventListener('touchstart', (e) => {
    const gid = reloadScope();
    if (e.touches.length !== 1 || scrollY > 0 || closeSheet || closeVoice || gid === null || e.target.closest?.('input, textarea, select, #nav')) return end();
    for (let el = e.target; el && el !== document.body; el = el.parentElement) if (el.scrollTop > 0) return end(); // a list of its own, scrolled down
    pull = { x: e.touches[0].clientX, y: e.touches[0].clientY, gid };
  }, { passive: true });
  addEventListener('touchmove', (e) => {
    if (!pull) return;
    const dx = Math.abs(e.touches[0].clientX - pull.x), dy = e.touches[0].clientY - pull.y;
    if (e.touches.length !== 1 || scrollY > 0 || dy < -8 || (!tag && dx > 10 && dx > dy)) return end();
    if (!tag && dy > 12) { tag = document.createElement('div'); tag.className = 'pull'; tag.setAttribute('aria-hidden', 'true'); tag.innerHTML = icon('reload', 'sm') + '<span></span>'; document.body.append(tag); }
    if (!tag) return;
    const far = dy > FAR;
    if (far && !pull.far) buzz();
    pull.far = far;
    tag.style.transform = `translate(-50%, ${Math.min(dy * 0.5, 64)}px)`;
    tag.lastChild.textContent = far ? 'Let go to reload' : 'Pull to reload';
  }, { passive: true });
  addEventListener('touchend', () => end(true)); addEventListener('touchcancel', () => end());
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { tries = 0; clearTimeout(retryT); retryT = null; flushPhotos(); } });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') Object.values(st().groups).filter((g) => g.live?.key && !g.deleted).forEach((g) => Sync.sync(g.id, { push: liveSig(g.id) !== g.live.sig }).then((r) => { if (r.changed) refreshIfShowing(g.id); showFresh(); })); });
addEventListener('online', () => { retryFresh(); Acc.schedulePush(); });
addEventListener('offline', () => { for (const g of shared()) g.live.error = 'Offline'; showFresh(); });

S.onChange((why) => {
  if (!why) schedulePush();
  // From another window. A form in use is left alone: it reads the new records when it saves.
  if (why === 'external' && !closeSheet && !$('#save') && !document.activeElement?.matches('input, textarea, select')) redraw();
  // Stays until a write fits again: what is added meanwhile lives only as long as the app is open.
  if (why === 'fits') $('#full')?.remove();
  if (why === 'quota' && !$('#full')) $('#app').insertAdjacentHTML('afterbegin', `<div id="full" class="note warn" role="alert"><span style="flex:1"><b>This phone has no room left for Hisaab.</b> What you add now is lost when you close the app, unless you save a backup.</span><button class="btn sm" data-act="export">Save a backup</button></div>`);
});

// ---------- views ----------
/** The group in a pasted link, or in a whole message around it: the page to open, or null. */
const linkIn = (text) => { const m = String(text || '').match(/#\/(?:join\/\w+~[\w-]+(?:\?as=\w+)?|import\/[\w~.+/=-]+)/); return m ? m[0].slice(1).replace(/\.+$/, '') : null; };
function linkSheet() {
  sheet(`<h3>Open a group link</h3><p class="muted small" style="margin-top:-6px">Paste the link a friend sent you. The whole WhatsApp message is fine.</p>
    <textarea class="input" id="lk" rows="3" aria-label="Group link" placeholder="https://gethisaab.pages.dev/#/join/…" autocapitalize="off" autocorrect="off" spellcheck="false"></textarea>
    <p class="small neg" id="lkno" aria-live="polite" style="min-height:20px;margin:6px 2px"></p>
    ${navigator.clipboard?.readText ? `<button class="btn block" id="lkp" type="button">${icon('link', 'sm')} Paste</button>` : ''}
    <button class="btn primary block" style="margin-top:8px" id="lko" type="button">Open group</button>`, (el, close) => {
    const box = $('#lk', el), open = (loud) => { const to = linkIn(box.value); if (to) { close(); go(to); } else if (loud) $('#lkno', el).textContent = box.value.trim() ? 'No group link in this text. It looks like …/#/join/…' : 'Paste the link first'; };
    $('#lko', el).onclick = () => open(true);
    box.oninput = (e) => { $('#lkno', el).textContent = ''; if (e.inputType === 'insertFromPaste') open(); };
    const p = $('#lkp', el); if (p) p.onclick = async () => { try { box.value = await navigator.clipboard.readText(); open(true); } catch { box.focus(); $('#lkno', el).textContent = 'Hold your finger on the box and choose Paste'; } };
  });
}
const openLinkBtn = (cls = 'btn block') => `<button class="${cls}" type="button" data-act="openLink">${icon('link', 'sm')} Open a group link</button>`;
// On an iPhone the app on the Home Screen keeps its own data, apart from Safari's.
const standalone = () => !!navigator.standalone || matchMedia('(display-mode: standalone)').matches;
const iPhoneTab = () => (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) && !navigator.standalone && !matchMedia('(display-mode: standalone)').matches;
function viewWelcome() {
  return {
    bare: true,
    html: `<div class="welcome">
      <span class="logo" style="width:52px;height:52px;border-radius:16px;font-size:28px">h</span>
      <h1>Split bills by <em>just saying it.</em></h1>
      <p class="muted" style="font-size:17px;margin:0 0 18px">“Dinner 1200, Rahul paid, split with me and Priya.” Done. No forms, no sign-up, works offline.</p>
      <div class="feat"><span class="cat">${icon('mic')}</span><div><b>Talk or type</b><div class="muted small">Who paid, how much, who shares. Uneven splits too.</div></div></div>
      <div class="feat"><span class="cat">${icon('camera')}</span><div><b>Scan the bill</b><div class="muted small">Items read from the photo, then say who had what.</div></div></div>
      <div class="feat"><span class="cat">${icon('wallet')}</span><div><b>Settle with UPI, nudge on WhatsApp</b><div class="muted small">Fewest payments, one tap reminders and PDF summaries.</div></div></div>
      <form id="wf" style="margin-top:16px">
        <label class="field"><span>Your name</span><input class="input" name="n" required maxlength="40" autocomplete="given-name" placeholder="e.g. Namit" autofocus></label>
        <button class="btn primary block" type="submit">Continue without login ${icon('right', 'sm')}</button>
        <div id="gbtn" style="display:flex;justify-content:center;margin-top:10px"><button class="btn block" type="button" id="gin">Sign in with Google</button></div>
        <div style="margin-top:10px">${openLinkBtn()}</div>
        <button class="btn ghost block" type="button" id="demo" ${flag('sampleData') ? '' : 'hidden'} style="margin-top:8px">${icon('sparkle', 'sm')} Look around with a sample trip</button>
      </form>
      <p class="faint small" style="text-align:center;margin-top:14px">Your data stays on this phone. Signing in keeps a copy in your account, and brings back the groups you had.</p>
    </div>`,
    mount(v) {
      // Google's script loads only after this tap.
      $('#gin', v).onclick = (e) => busy(e.currentTarget, async () => {
        const typed = $('#wf', v).n.value.trim(), box = $('#gbtn', v), slot = document.createElement('div');
        box.after(slot);
        try {
          await Acc.renderButton(slot, (err) => {
            if (err) return toast('Could not sign in. Try again.');
            if (!st().me) { const id = S.uid(); st().people[id] = { id, name: (typed || Acc.account()?.name || 'Me').slice(0, 40), phone: '', upi: '', createdAt: Date.now() }; st().me = id; S.save(); }
            S.flush(); Acc.schedulePush(0); track('signin');
            const next = sessionStorage.getItem('after-welcome'); sessionStorage.removeItem('after-welcome');
            leave(next && next !== '#/welcome' ? next.slice(1) : '/', () => false); toast('Signed in');
          });
          slot.style.cssText = 'display:flex;justify-content:center;margin-top:10px'; box.remove();
        } catch { slot.remove(); toast('Google sign-in could not load. You can continue without it.'); }
      });
      $('#demo', v).onclick = () => {
        const n = $('#wf', v).n.value.trim() || 'You';
        const id = S.uid();
        st().people[id] = { id, name: n, phone: '', upi: '', createdAt: Date.now() };
        st().me = id;
        const gid = seedSample();
        S.flush();
        location.hash = '#/g/' + gid;
      };
      $('#wf', v).onsubmit = (e) => {
        e.preventDefault();
        const n = e.target.n.value.trim();
        if (!n) return;
        const id = S.uid();
        st().people[id] = { id, name: n, phone: '', upi: '', createdAt: Date.now() };
        st().me = id;
        S.save(); S.flush();
        const next = sessionStorage.getItem('after-welcome');
        sessionStorage.removeItem('after-welcome');
        leave(next && next !== '#/welcome' ? next.slice(1) : '/', () => false);
      };
    },
  };
}

function quickBar(gid) {
  return `<form class="quick" data-quick="${gid || ''}" role="search">
    <input name="q" placeholder="${esc(EXAMPLES[Math.floor(Date.now() / 60000) % EXAMPLES.length])}" aria-label="Describe an expense" enterkeyhint="go" autocomplete="off">
    <button type="button" class="mic ghost" ${flag('scan') ? '' : 'hidden'} data-scan="${gid || ''}" aria-label="Add a bill, hotel or ticket">${icon('camera')}</button>
    <button type="button" class="mic" ${flag('voice') ? '' : 'hidden'} data-mic="${gid || ''}" aria-label="Speak an expense">${icon('mic')}</button>
  </form>`;
}
function bindQuick(root) {
  $$('[data-quick]', root).forEach((f) => {
    const gid = f.dataset.quick || st().lastGroup || '';
    f.onsubmit = (e) => { e.preventDefault(); const t = f.q.value.trim(); go(`/add?${new URLSearchParams({ g: gid, q: t })}`); };
    f.querySelector('[data-mic]').onclick = () => listen((t) => go(`/add?${new URLSearchParams({ g: gid, q: t })}`), gid);
    f.querySelector('[data-scan]').onclick = () => go(`/add?${new URLSearchParams({ g: gid, scan: 1 })}`);
  });
  $$('[data-hint]', root).forEach((b) => (b.onclick = () => { const i = $('[data-quick] input', root); i.value = b.dataset.hint; i.focus(); }));
}

function viewHome() {
  const me = st().me;
  const nets = personNets();
  let get = 0, pay = 0;
  for (const k in nets) nets[k] > 0 ? (get += nets[k]) : (pay -= nets[k]);
  const net = get - pay;
  const groups = S.groupList(), byGroup = myNets();
  const recent = S.allExpenses().sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8);
  const name = S.person(me).name.split(' ')[0];
  const hr = new Date().getHours();
  const greet = hr < 5 ? 'Up late' : hr < 12 ? 'Morning' : hr < 17 ? 'Afternoon' : 'Evening';
  return {
    tab: 'home', title: 'Hisaab',
    actions: `<a class="icon-btn" href="#/search" aria-label="Search">${icon('search')}</a><a class="icon-btn" href="#/settings" aria-label="Settings">${icon('settings')}</a>`,
    html: `
    <section class="hero">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><span class="muted small" style="font-weight:600">${greet}, ${esc(name)}</span>${liveGroups().length ? freshHTML('') : ''}</div>
      <div class="big ${net > 0 ? 'pos' : net < 0 ? 'neg' : ''}" style="margin-top:6px">${net === 0 ? 'All square' : `<span data-count="${Math.abs(net)}">${money(Math.abs(net))}</span>`}</div>
      <div class="muted small">${groups.some((g) => byGroup[g.id] && myFamily(g.id)) ? (net > 0 ? 'overall, you and your family are owed' : net < 0 ? 'overall, you and your family owe' : 'nobody owes anybody') : net > 0 ? 'overall, you are owed' : net < 0 ? 'overall, you owe' : 'nobody owes anybody'}</div>
      ${Object.entries(otherNets()).map(([c, n]) => { const v = Object.values(n).reduce((x, y) => x + y, 0); return v ? `<div class="small muted" style="margin-top:6px">Plus ${v > 0 ? 'you get' : 'you owe'} <b class="${v > 0 ? 'pos' : 'neg'}">${esc(fmt(Math.abs(v), c))}</b> in ${esc(c.trim())} groups</div>` : ''; }).join('')}
      <div class="row2"><div class="pill"><span>You get</span><b class="pos" data-count="${get}">${money(get)}</b></div><div class="pill"><span>You pay</span><b class="neg" data-count="${pay}">${money(pay)}</b></div></div>
    </section>
    ${liveGroups().length ? waitHTML('') : ''}
    ${needsBackup() ? `<div class="note warn" style="margin-top:14px;align-items:center">${icon('download', 'sm')}<span style="flex:1">Your data lives only on this phone. Save a backup now and then.</span><button class="btn sm" data-act="export">Back up</button></div>` : ''}
    ${nudgeCard()}
    ${quickBar('')}
    <div class="hints" ${flag('hints') ? '' : 'hidden'}>${EXAMPLES.map((x) => `<button class="hint" data-hint="${esc(x)}">${esc(x)}</button>`).join('')}</div>
    <h2 class="h2">Groups <a href="#/groups">See all</a></h2>
    ${groups.length ? `<div class="list">${groups.slice(0, 5).map((g) => `<a class="row" href="#/g/${g.id}"><span class="av" style="--h:${g.hue}">${esc(initials(g.name))}</span><div class="main"><div class="t">${esc(g.name)}</div><div class="s">${memberList(g.id).length} people</div></div>${netLabel(byGroup[g.id] || 0, 'settled up', gcur(g.id))}</a>`).join('')}</div>`
      : `<div class="card empty"><div class="art">${icon('users', 'lg')}</div><h3>No groups yet</h3><p>A trip, a flat, office lunch. Add names only, nobody needs to sign up.</p><button class="btn primary" data-act="newGroup">${icon('plus', 'sm')} New group</button><div style="margin-top:10px">${openLinkBtn('btn ghost')}</div></div>`}
    ${recent.length ? `<h2 class="h2">Recent</h2><div class="list">${recent.map((e) => expenseRow(e, true)).join('')}</div>` : ''}
    `,
    mount(v) {
      bindQuick(v); showFresh();
      // A group nobody asked about for half a minute is asked about now.
      for (const g of liveGroups()) if (!(Date.now() - (g.live.syncedAt || 0) < 30000) && !g.live.error) Sync.sync(g.id, { push: liveSig(g.id) !== g.live.sig }).then((r) => { if (r.changed) refreshIfShowing(g.id); showFresh(); });
    },
  };
}

function viewGroups() {
  const groups = S.groupList(), byGroup = myNets();
  const archived = Object.values(st().groups).filter((g) => g.archived && !g.deleted);
  return {
    tab: 'groups', title: 'Groups',
    actions: `<a class="icon-btn" href="#/search" aria-label="Search">${icon('search')}</a><button class="icon-btn" data-act="newGroup" aria-label="New group">${icon('plus')}</button>`,
    html: groups.length ? `<div class="list" style="margin-top:8px">${groups.map((g) => `<a class="row" href="#/g/${g.id}"><span class="av" style="--h:${g.hue}">${esc(initials(g.name))}</span><div class="main"><div class="t">${esc(g.name)}</div><div class="s">${memberList(g.id).map((id) => esc(S.firstName(id))).join(', ')}</div></div>${netLabel(byGroup[g.id] || 0, 'settled up', gcur(g.id))}</a>`).join('')}</div>
      <button class="btn block" style="margin-top:14px" data-act="newGroup">${icon('plus', 'sm')} New group</button>
      <div style="margin-top:8px">${openLinkBtn()}</div>
      ${archived.length ? `<h2 class="h2">Archived</h2><div class="list">${archived.map((g) => `<a class="row" href="#/g/${g.id}"><span class="av" style="--h:${g.hue};opacity:.5">${esc(initials(g.name))}</span><div class="main"><div class="t">${esc(g.name)}</div></div>${netLabel(byGroup[g.id] || 0, 'settled up', gcur(g.id))}</a>`).join('')}</div>` : ''}`
      : `<div class="card empty" style="margin-top:8px"><div class="art">${icon('users', 'lg')}</div><h3>Start a group</h3><p>Goa trip, flatmates, office chai fund…</p><button class="btn primary" data-act="newGroup">${icon('plus', 'sm')} New group</button><div style="margin-top:10px">${openLinkBtn('btn ghost')}</div></div>`,
  };
}

const typedNames = (v) => splitNames(v, S.person(st().me).name, peopleArr().map((p) => p.name));

function newGroupSheet(onDone) {
  const others = peopleFor().filter((p) => p.id !== st().me);
  const picked = new Set();
  sheet(`<h3>New group</h3>
    <form id="ng">
      <label class="field"><span>Name</span><input class="input" name="n" required maxlength="50" placeholder="Goa trip, Flat 302, Office lunch" autofocus></label>
      <div class="field"><span>People</span>
        <div class="chips" id="ngc">${others.map((p) => `<button type="button" class="chip" aria-pressed="false" data-id="${p.id}">${av(p.id)}${esc(p.name)}</button>`).join('')}</div>
        <input class="input" name="add" style="margin-top:10px" placeholder="Add names: Rahul, Priya, Deepak" autocomplete="off">
        <div class="faint small" id="ngn" style="margin:6px 2px 0" aria-live="polite">Just names. Add phone numbers later for WhatsApp reminders.</div>
      </div>
      <button class="btn primary block" type="submit">Create group</button>
    </form>`, (el, close) => {
    $$('#ngc .chip', el).forEach((c) => (c.onclick = () => { const on = c.getAttribute('aria-pressed') !== 'true'; c.setAttribute('aria-pressed', on); on ? picked.add(c.dataset.id) : picked.delete(c.dataset.id); }));
    const note = $('#ngn', el), plain = note.textContent;
    $('#ng', el).add.oninput = (e) => {
      const l = typedNames(e.target.value), one = l.find((n) => n.split(' ').length > 2);
      note.textContent = one ? `“${one}” is one person. Put commas between names.` : l.length ? `Adds ${l.length === 1 ? '1 person' : `${l.length} people`}: ${l.join(', ')}` : plain;
    };
    $('#ng', el).onsubmit = (e) => {
      e.preventDefault();
      const f = e.target;
      const ids = [...picked, ...typedNames(f.add.value).map((n) => S.addPerson(n))];
      const gid = S.addGroup(f.n.value, ids);
      close();
      buzz();
      if (onDone) return onDone(gid);
      go('/g/' + gid);
      if (flag('liveGroups') && ids.length) setTimeout(() => inviteSheet(gid), 450);
    };
  });
}

function viewGroup(gid, tab = 'expenses') {
  const g = st().groups[gid];
  if (!g || g.deleted) return null;
  const exps = S.groupExpenses(gid);
  const me = st().me;
  const myNet = myGroupNet(gid);
  const total = exps.filter((e) => e.kind !== 'settle').reduce((s, e) => s + e.amount, 0);
  const tabs = [['expenses', 'Expenses'], ['balances', 'Balances'], ['insights', 'Insights'], ['members', 'People']].filter(([k]) => k !== 'insights' || flag('insights'));
  let body = '';
  if (tab === 'expenses') {
    const qtxt = (Q.get('s') || '').toLowerCase();
    const list = qtxt ? exps.filter((e) => e.desc.toLowerCase().includes(qtxt) || CAT_NAMES[e.category]?.toLowerCase().includes(qtxt)) : exps;
    let lastM = '';
    const news = whatsNew(gid);
    const L = st().groups[gid].live || {};
    const claimNote = L.key && (st().groups[gid].removed || []).includes(me) ? `<div class="note warn" style="margin-top:14px">${icon('user', 'sm')} An admin removed you from this group. You can still see it, but new expenses and edits will not be saved.</div>`
      : L.wants ? `<div class="note warn" style="margin-top:14px">${icon('user', 'sm')} Waiting for an admin to confirm this phone is ${esc(S.firstName(L.wants))}. Until then you can add new expenses but not change existing ones.</div>`
      : L.rejected ? `<div class="note warn" style="margin-top:14px">${icon('user', 'sm')} An admin did not confirm this phone. You can add new expenses. Ask an admin, or rejoin from the link as yourself.</div>` : '';
    const approvals = isAdmin(gid) && L.pending?.length ? `<div class="card" style="margin-top:14px;padding:12px 14px"><b class="small" style="font-weight:700">${icon('user', 'sm')} New phones asking to join as</b>${L.pending.map((p) => `<div class="row" style="cursor:default;min-height:52px;padding:8px 0">${av(p.wants, 'sm')}<div class="main"><div class="t">${esc(S.pname(p.wants, false))}</div><div class="s">${ago(p.at)} · only approve if it is really them</div></div><button class="btn sm primary" data-act="approveClaim" data-g="${gid}" data-id="${esc(p.id)}">Approve</button><button class="btn sm ghost" data-act="rejectClaim" data-g="${gid}" data-id="${esc(p.id)}">Reject</button></div>`).join('')}</div>` : '';
    const asks = Object.entries(L.asks || {}).filter(([id, h]) => memberList(gid).includes(id) && memberList(gid).includes(h) && S.headOf(gid, id) !== S.headOf(gid, h));
    const askCard = isAdmin(gid) ? asks.map(([id, h]) => `<div class="card" style="margin-top:14px;padding:12px 14px"><b class="small" style="font-weight:700">${icon('users', 'sm')} Is ${esc(S.firstName(id))} with ${h === me ? 'you' : esc(S.firstName(h))}?</b><p class="small muted" style="margin:6px 0 10px">${esc(S.firstName(id))} joined and said so. Yes: one share and one balance for both. No: ${esc(S.firstName(id))} pays a share of their own.</p><div class="btns"><button class="btn sm primary" data-act="familyYes" data-g="${gid}" data-id="${id}" data-head="${h}">Yes, one family</button><button class="btn sm ghost" data-act="familyNo" data-g="${gid}" data-id="${id}">No</button></div></div>`).join('')
      : asks.filter(([id]) => id === me).map(([, h]) => `<div class="note" style="margin-top:14px">${icon('users', 'sm')} You said you are with ${esc(S.firstName(h))}. An admin confirms it with one tap. You can add expenses already.</div>`).join('');
    body = `${claimNote}${approvals}${askCard}${news.length ? `<div class="card" style="margin-top:14px;padding:12px 14px"><div style="display:flex;align-items:center;justify-content:space-between;gap:8px"><b class="small" style="font-weight:700">${icon('bell', 'sm')} What's new</b><button class="btn sm ghost" data-act="seenGroup" data-g="${gid}">Mark seen</button></div>${news.map((n) => `<a class="row" style="min-height:48px;padding:8px 0" href="${n.href}">${av(n.who, 'sm')}<div class="main"><div class="s" style="white-space:normal"><b style="color:var(--text)">${esc(S.firstName(n.who))}</b> ${esc(n.text)}</div></div><span class="faint small">${ago(n.at)}</span></a>`).join('')}</div>` : ''}
      ${quickBar(gid)}
      ${turnHTML(gid)}${comingHTML(gid)}
      ${exps.length > 6 ? `<div class="quick" style="margin-top:10px">${icon('search', 'sm')}<input id="gs" placeholder="Search expenses" value="${esc(Q.get('s') || '')}" aria-label="Search expenses"><a class="icon-btn" href="#/all?g=${gid}" aria-label="Sort, filter and ask">${icon('filter', 'sm')}</a></div>` : ''}
      ${list.length ? list.map((e) => { const d = new Date(e.date); const m = `${MON[d.getMonth()]} ${d.getFullYear()}`; const head = m !== lastM ? `${lastM ? '</div>' : ''}<div class="month">${m}</div><div class="list">` : ''; lastM = m; return head + expenseRow(e); }).join('') + '</div>' + (flag('swipe') && !st().settings.swiped && matchMedia('(pointer: coarse)').matches ? '<p class="faint small" id="swhint" style="text-align:center;margin:10px 0 0">Swipe a row left to delete, right to edit</p>' : '')
        : `<div class="empty"><div class="art">${icon('receipt', 'lg')}</div><h3>${qtxt ? 'No matches' : 'No expenses yet'}</h3><p>${qtxt ? 'Try another word.' : 'Type or say the first one above, or add a bill, hotel or ticket.'}</p></div>`}
      ${S.historyFor(gid).length ? `<p style="text-align:center;margin:16px 0 0"><a class="link small" href="#/g/${gid}/history">See all changes</a></p>` : ''}`;
  } else if (tab === 'balances') {
    const b = S.groupBalances(gid);
    const mine = (t) => (t.from === me || t.to === me ? 0 : 1), tr = transfersFor(gid).slice().sort((x, y) => mine(x) - mine(y)); // yours first
    const here = partiesOf(gid);
    const ids = [...here, ...Object.keys(b).filter((id) => b[id] && !here.includes(id))]; // someone removed can still owe
    body = `<h2 class="h2">Who pays whom <button class="btn sm ghost" data-act="toggleSimplify" data-g="${gid}">${g.simplify !== false ? 'Simplified' : 'All debts'} ${icon('swap', 'sm')}</button></h2>
      ${tr.length ? `<div class="stack">${tr.map((t) => transferCard(t, gid)).join('')}</div>` : `<div class="card empty"><div class="art">${icon('check', 'lg')}</div><h3>All settled up</h3><p>Nobody owes anything in this group.</p></div>`}
      ${ids.length > 1 ? `<button class="btn block" style="margin-top:14px" data-act="settle" data-g="${gid}">${icon('plus', 'sm')} Record a payment</button>` : ''}
      ${tr.length ? `<button class="btn block" style="margin-top:10px" data-act="shareGroup" data-g="${gid}">${icon('whatsapp', 'sm')} Send summary on WhatsApp</button>` : ''}
      <h2 class="h2">Everyone</h2>
      <div class="list">${ids.map((id) => { const n = b[id] || 0; return `<div class="prow" ${swipePerson(gid, id)}><a class="row" href="#/p/${id}">${av(id)}<div class="main"><div class="t">${esc(partyName(gid, id))}</div><div class="s">${familyOf(gid, id).length > 1 ? `${esc(namesOf(familyOf(gid, id)))} · ` : ''}${n > 0 ? (id === me && !myFamily(gid) ? 'get back' : 'gets back') : n < 0 ? (id === me && !myFamily(gid) ? 'owe' : 'owes') : 'settled up'}${here.includes(id) ? '' : ' · removed from group'}</div></div><div class="end ${n > 0 ? 'pos' : n < 0 ? 'neg' : 'faint'}"><div class="v">${n ? money(Math.abs(n)) : ''}</div></div></a>${personDots(gid, id)}</div>`; }).join('')}</div>
      ${(() => { const ps = exps.filter((e) => e.kind === 'settle' && !e.fund); return ps.length ? `<h2 class="h2">Payments <span class="faint small">${ps.length}</span></h2><div class="list">${ps.map((e) => expenseRow(e)).join('')}</div>` : ''; })()}
      ${fundHTML(gid)}`;
  } else if (tab === 'history') {
    const f = Q.get('f') || 'all';
    const all = histEntries(gid);
    const list = all.filter((h) => f === 'all' || (f === 'flag' ? h.d.flags.length : h.kind !== 'add'));
    const flagged = all.filter((h) => h.d.flags.length).length;
    body = `<nav class="seg" style="margin-top:14px">${[['all', 'Everything'], ['changes', 'Edits & deletes'], ['flag', `Flagged${flagged ? ' · ' + flagged : ''}`]].map(([k, l]) => `<a href="#/g/${gid}/history?f=${k}" ${f === k ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
      <p class="faint small" style="margin:10px 4px">${st().groups[gid].live?.key ? 'Written by the server when it accepts a change, so nobody can edit or hide it from their phone.' : 'Kept on this phone. Make the group live to share it with everyone.'}</p>
      ${list.length ? `<div class="list">${list.map(histRow).join('')}</div>` : `<div class="empty"><div class="art">${icon('check', 'lg')}</div><h3>${f === 'flag' ? 'Nothing suspicious' : 'No history yet'}</h3><p>${f === 'flag' ? 'No lowered amounts, removals or deletes.' : 'Every add, edit and delete shows up here.'}</p></div>`}`;
  } else if (tab === 'insights') {
    body = (exps.length ? `<a class="row card" style="margin-top:14px" href="#/g/${gid}/report">${icon('file')}<div class="main"><div class="t">Full report</div><div class="s">Every number of this group, as a PDF to keep or share</div></div>${icon('right', 'sm')}</a>` : '') + insightsHTML(exps.filter((e) => e.kind !== 'settle'), { gid });
  } else {
    const ids = partiesOf(gid).flatMap((p) => memberList(gid).filter((id) => S.partyOf(gid, id) === p).sort((x, y) => (x === p ? -1 : y === p ? 1 : 0)));
    const b = S.groupBalances(gid);
    const joinedText = (at) => (at === undefined ? '' : at === null ? '<span style="color:var(--warn)">Only a name, not joined</span>' : at ? `Joined ${fmtDate(at).replace(/^(Today|Yesterday)$/, (d) => d.toLowerCase())}` : 'Joined');
    const inN = ids.filter((id) => joinedAt(gid, id) != null).length;
    const toInvite = ids.filter((id) => id !== me && joinedAt(gid, id) == null);
    body = `${ids.length && joinedAt(gid, me) !== undefined ? `<p class="small muted" id="joined" style="margin:14px 4px 0"><b style="color:var(--text)">${inN} of ${ids.length} joined</b> from their own phone${inN < ids.length ? '. The others are names someone added.' : '.'}</p>` : ''}<div class="list" style="margin-top:14px">${ids.map((id) => { const p = contactOf(id); return `<div class="prow" ${swipePerson(gid, id)}><a class="row" href="#/p/${id}">${av(id)}<div class="main"><div class="t">${esc(S.pname(id))}${id === me ? ' <span class="faint small">(you)</span>' : ''}${isAdminPid(gid, id) ? ' <span class="tag a" style="font-size:11px;padding:2px 8px">Admin</span>' : ''}</div><div class="s">${`${joinedAt(gid, id) === undefined ? '' : joinedText(joinedAt(gid, id)) + ' · '}${S.headOf(gid, id) !== id ? `in ${S.headOf(gid, id) === me ? 'your' : `${esc(S.firstName(S.headOf(gid, id)))}'s`} family · ` : unitOf(gid, id) !== id ? `waiting for an admin to confirm the family · ` : ''}${unitOf(gid, id) === id && countsAs(gid, id) > 1 ? `counts as ${countsAs(gid, id)} · ` : ''}${[p.phone ? esc(p.phone) : joinedAt(gid, id) === undefined ? 'no number' : '', p.upi ? 'UPI ✓' : ''].filter(Boolean).join(' · ')}`.replace(/ · $/, '')}</div></div><div class="end ${b[id] > 0 ? 'pos' : b[id] < 0 ? 'neg' : 'faint'}"><div class="v">${b[id] ? money(Math.abs(b[id])) : ''}</div></div></a>${personDots(gid, id)}</div>`; }).join('')}</div>
      ${flag('weights') && isAdmin(gid) && ids.length > 1 ? `<button class="btn block" style="margin-top:12px" data-act="weights" data-g="${gid}">${icon('users', 'sm')} Couples and families</button>` : ''}
      ${isAdmin(gid) ? `<form class="quick" id="addm" style="margin-top:14px"><input name="n" placeholder="Add people: Amit, Sneha" autocomplete="off" aria-label="Add people"><button class="mic" type="submit" aria-label="Add">${icon('plus')}</button></form>
      <div class="chips" style="margin-top:10px">${peopleFor(ids).filter((p) => !ids.includes(p.id)).slice(0, 12).map((p) => `<button class="chip new" data-act="addMember" data-g="${gid}" data-id="${p.id}">${av(p.id)}${esc(p.name)}</button>`).join('')}</div>
      ${hasContacts() ? `<button class="btn block" style="margin-top:10px" data-act="contactsToGroup" data-g="${gid}">${icon('phone', 'sm')} Add from contacts</button>` : ''}
      ${flag('liveGroups') && toInvite.length ? `<h2 class="h2">Invite to join</h2><p class="faint small" style="margin:-4px 4px 10px">They open the link, see every expense and can add their own. No sign-up.</p>
      <div class="chips">${toInvite.map((id) => `<button class="chip" data-act="invitePerson" data-g="${gid}" data-id="${id}">${av(id)}${esc(S.firstName(id))} ${icon(contactOf(id).phone ? 'whatsapp' : 'share', 'sm')}</button>`).join('')}</div>` : ''}
      <button class="btn block" style="margin-top:16px" data-act="inviteGroup" data-g="${gid}">${icon('link', 'sm')} ${flag('liveGroups') ? 'Share the group link' : 'Share a copy of this group'}</button>
      <p class="faint small" style="margin:8px 4px">People do not need to join. Add names, track everything yourself, and share a summary or link when you want.</p>` : `<div class="note" style="margin-top:14px">${icon('user', 'sm')} You are a member. You can add expenses and edit your own. Admins (${(st().groups[gid].live?.admins || []).filter((p) => p !== st().me).map((p) => esc(S.firstName(p))).join(', ') || 'the creator'}) add or remove people and change older entries.</div>`}`;
  }
  return {
    tab: 'groups', title: g.name, back: '/groups',
    actions: `<button class="icon-btn" data-act="shareGroup" data-g="${gid}" aria-label="Share">${icon('share')}</button><button class="icon-btn" data-act="groupMenu" data-g="${gid}" aria-label="Group options">${icon('more')}</button>`,
    html: `${g.sample ? `<div class="note" style="margin:4px 0 12px;align-items:center">${icon('sparkle', 'sm')}<span style="flex:1">Sample trip to look around. Delete it when you are ready.</span><button class="btn sm" data-act="delSample" data-g="${gid}">Delete</button></div>` : ''}<section class="hero" style="padding:16px 18px">
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><span class="av lg" style="--h:${g.hue}">${esc(initials(g.name))}</span><div style="flex:1;min-width:140px"><div class="small muted" style="font-weight:600">${myFamily(gid) ? (myNet > 0 ? 'Your family gets back' : myNet < 0 ? 'Your family owes' : 'Your family is') : myNet > 0 ? 'You get back' : myNet < 0 ? 'You owe' : 'You are'}</div><div style="font:800 28px var(--display);letter-spacing:-.02em" class="${myNet > 0 ? 'pos' : myNet < 0 ? 'neg' : ''} num">${myNet ? `<span data-count="${Math.abs(myNet)}">${money(Math.abs(myNet))}</span>` : 'settled up'}</div></div><div style="text-align:right;margin-left:auto"><div class="small muted" style="font-weight:600;white-space:nowrap">Total spend</div><div style="font:700 17px var(--display)" class="num">${money(total)}</div></div></div>
        ${budgetHTML(g, total)}
        ${g.live?.key ? `<div style="margin-top:12px;display:flex;gap:8px;align-items:center">${freshHTML(gid)}<span class="faint small">Everyone with the link sees changes</span></div>` : ''}
      </section>
      ${g.live?.key ? waitHTML(gid) : ''}
      <nav class="seg" style="margin-top:14px" aria-label="Group sections">${tabs.map(([k, l]) => `<a href="#/g/${gid}${k === 'expenses' ? '' : '/' + k}" ${tab === k ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
      ${body}`,
    mount(v) {
      bindQuick(v);
      showFresh(); pollLive(gid);
      const gs = $('#gs', v);
      if (gs) { let t; gs.oninput = () => { clearTimeout(t); t = setTimeout(() => { history.replaceState(history.state, '', `#/g/${gid}${gs.value ? '?s=' + encodeURIComponent(gs.value) : ''}`); const pos = gs.selectionStart; render().then(() => { const n = $('#gs'); n?.focus(); n?.setSelectionRange(pos, pos); }); }, 200); }; }
      const am = $('#addm', v);
      if (am) am.onsubmit = (e) => { e.preventDefault(); const typed = am.n.value.trim(), names = typedNames(typed); names.forEach((n) => { S.addMember(gid, S.addPerson(n)); }); S.save(); render(); if (names.length) toast(`Added ${names.join(', ')}`); else if (typed) toast('You are already in this group'); };
    },
  };
}

// Three dots at the end of a person's row, and what a swipe on it does. No group: the People page.
const personDots = (gid, id) => (id === st().me ? '' : `<button class="icon-btn" data-act="managePerson" data-g="${gid}" data-id="${id}" aria-label="Options for ${esc(S.firstName(id))}">${icon('more')}</button>`);
const swipePerson = (gid, id) => (id !== st().me && flag('swipe') ? `data-swipe="person ${id} ${gid}"` : '');

function transferCard(t, gid) {
  const me = st().me;
  const to = contactOf(t.to);
  const canUpi = flag('upi') && t.from === me && to.upi && gcur(gid) === '₹';
  return `<div class="card" style="padding:14px">
    <div style="display:flex;align-items:center;gap:10px">${av(t.from, 'sm')}<span class="small"><b>${esc(t.from === me ? 'You' : partyName(gid, t.from))}</b> ${t.from === me ? 'pay' : 'pays'} <b>${esc(t.to === me ? 'You' : partyName(gid, t.to))}</b></span><span style="flex:1"></span><b class="num" style="font:700 17px var(--display)">${money(t.amount)}</b></div>
    <div class="btns" style="margin-top:12px">
      ${canUpi ? `<a class="btn sm primary" href="${esc(upiLink({ upi: to.upi, name: to.name, amount: t.amount, note: st().groups[gid]?.name }))}">${icon('wallet', 'sm')} Pay via UPI</a>` : ''}
      ${t.from !== me && flag('whatsapp') ? `<button class="btn sm" data-act="remind" data-from="${t.from}" data-to="${t.to}" data-amt="${t.amount}" data-g="${gid}">${icon('bell', 'sm')} Remind</button>` : ''}
      <button class="btn sm ${canUpi ? '' : 'primary'}" data-act="settle" data-from="${t.from}" data-to="${t.to}" data-amt="${t.amount}" data-g="${gid}">${icon('plus', 'sm')} Record payment</button>
    </div>
  </div>`;
}

// `all` is the same list without the chosen range, for the months next to it.
function insightsHTML(exps, { gid, mine, all = exps, from, range } = {}) {
  const me = st().me;
  if (!exps.length) return `<div class="empty"><div class="art">${icon('chart', 'lg')}</div><h3>Nothing to analyse yet</h3><p>Add a few expenses and the patterns show up here.</p></div>`;
  const val = (e) => (mine ? S.folded(e).owed[me] || 0 : e.amount);
  const total = exps.reduce((s, e) => s + val(e), 0);
  const toAll = (more) => '#/all?' + new URLSearchParams({ ...(gid ? { g: gid } : {}), ...(range === 'month' ? { w: 'month' } : range === '3m' ? { w: 'm3' } : {}), ...more });
  const byCat = {};
  exps.forEach((e) => (byCat[e.category] = (byCat[e.category] || 0) + val(e)));
  const cats = Object.entries(byCat).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const months = [];
  const mk = (t) => { const d = new Date(t); return d.getFullYear() * 12 + d.getMonth(); }, newest = Math.max(...all.map((e) => e.date));
  const old = mk(newest) < mk(Date.now()) - 5, now = new Date(old ? newest : Date.now());
  for (let i = 5; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); months.push([d.getFullYear() * 12 + d.getMonth(), MON[d.getMonth()], 0]); }
  all.forEach((e) => { const k = mk(e.date); const m = months.find((x) => x[0] === k); if (m) m[2] += val(e); });
  const maxM = Math.max(...months.map((m) => m[2]), 1);
  const monthLink = (k) => '#/all?' + new URLSearchParams({ ...(gid ? { g: gid } : {}), w: 'pick', from: isoDate(new Date(Math.floor(k / 12), k % 12, 1)), to: isoDate(new Date(Math.floor(k / 12), (k % 12) + 1, 0)), s: 'high' });
  const thisM = old ? 0 : months[5][2], lastM = old ? 0 : months[4][2];
  const top = exps.filter((e) => val(e) > 0).sort((a, b) => val(b) - val(a)).slice(0, 3);
  let people = '';
  if (gid) {
    const sums = exps.map(S.folded), ids = [...new Set([...partiesOf(gid), ...sums.flatMap((e) => [...Object.keys(e.paid), ...Object.keys(e.owed)])])]; // people who left too, so it adds up
    const rows = ids.map((id) => ({ id, ...S.spendOf(sums, id) })).sort((a, b) => b.paid - a.paid);
    const maxP = Math.max(...rows.map((r) => Math.max(r.paid, r.share)), 1);
    people = `<h2 class="h2">Paid vs share</h2><div class="card bars">${rows.map((r) => `<div class="bar-row"><div class="lbl"><span>${esc(partyName(gid, r.id))}</span><span class="muted num small">paid ${money(r.paid)} · share ${money(r.share)}</span></div><div class="track"><i style="width:${(r.paid / maxP) * 100}%"></i></div><div class="track" style="margin-top:4px;height:6px"><i style="width:${(r.share / maxP) * 100}%;background:var(--info)"></i></div></div>`).join('')}<div class="faint small">Green: paid. Blue: their share.</div></div>`;
  }
  const g = st().groups[gid], avgDay = Math.round(total / spendDays(exps.map((e) => e.date), { start: g?.start, end: g?.end, from, toLast: !!gid }));
  return `<div class="stat-grid" style="margin-top:14px">
      <div class="card"><div class="muted small">${mine ? 'Your share' : 'Total'}</div><div style="font:800 22px var(--display)" class="num">${money(total)}</div></div>
      <div class="card"><div class="muted small">This month</div><div style="font:800 22px var(--display)" class="num">${money(thisM)}</div><div class="small ${!lastM ? 'faint' : thisM > lastM ? 'neg' : 'pos'}">${lastM ? (thisM >= lastM ? '▲ ' : '▼ ') + Math.abs(Math.round(((thisM - lastM) / lastM) * 100)) + '% vs last' : all.some((e) => mk(e.date) < mk(Date.now())) ? 'none last month' : 'first month'}</div></div>
      <div class="card"><div class="muted small">Per day</div><div style="font:800 22px var(--display)" class="num">${money(avgDay)}</div></div>
      <a class="card" href="${toAll({})}"><div class="muted small">Expenses</div><div style="font:800 22px var(--display)" class="num">${exps.length}</div></a>
    </div>
    <a class="btn block" style="margin-top:12px" href="${toAll({})}">${icon('search', 'sm')} See, sort and ask about all expenses</a>
    <h2 class="h2">${old ? `6 months to ${MON[now.getMonth()]} ${now.getFullYear()}` : 'Last 6 months'}</h2>
    <div class="card"><div class="cols">${months.map((m) => `<a class="c" href="${monthLink(m[0])}" title="${money(m[2])}"><span class="num" style="font-size:10px">${m[2] ? fmt(m[2], '').replace(/\.\d+$/, '') : ''}</span><i style="height:${(m[2] / maxM) * 100}%"></i>${m[1]}</a>`).join('')}</div></div>
    <h2 class="h2">By category</h2>
    <div class="card bars">${cats.map(([c, v]) => `<a class="bar-row" href="${toAll({ c, s: 'high' })}"><div class="lbl"><span style="display:flex;gap:8px;align-items:center">${catIcon(c)} ${esc(CAT_NAMES[c] || c)}</span><span class="num">${money(v)} <span class="faint">${Math.round((v / total) * 100)}%</span> ${icon('right', 'sm')}</span></div><div class="track"><i style="width:${(v / cats[0][1]) * 100}%"></i></div></a>`).join('')}</div>
    ${people}
    <h2 class="h2">Biggest</h2><div class="list">${top.map((e) => expenseRow(e, !gid)).join('')}</div>`;
}

// ---------- every expense: sort, filter, and ask ----------
const SORTS = { new: 'Newest first', old: 'Oldest first', high: 'Price: high to low', low: 'Price: low to high', share: 'My share: high to low', name: 'Name: A to Z' };
const WHENS = { today: 'Today', yday: 'Yesterday', d2: 'Last 2 days', d7: 'Last 7 days', month: 'This month', last: 'Last month', m3: 'Last 3 months' };
const PRICES = { '0-500': 'Under 500', '500-2000': '500 to 2,000', '2000-10000': '2,000 to 10,000', '10000-': 'Over 10,000' };
function whenOf(k) {
  const d = new Date(), day = (n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime(), mon = (n) => new Date(d.getFullYear(), d.getMonth() + n, 1).getTime();
  return { today: [day(0), day(1)], yday: [day(-1), day(0)], d2: [day(-1), day(1)], d7: [day(-6), day(1)], month: [mon(0), mon(1)], last: [mon(-1), mon(0)], m3: [Date.now() - 92 * 864e5, Infinity] }[k] || null;
}
/** What the question reader has to know about the people and groups on this phone. */
function askCtx(gid) {
  const groups = Object.values(st().groups).filter((g) => !g.deleted);
  return {
    me: st().me, gid: gid || st().lastGroup, groups, fold: S.folded, cur: gcur, fmt, name: (id) => S.firstName(id),
    people: Object.values(st().people).filter((p) => !p.deleted && rootOf(p.id) === p.id).map((p) => ({ id: p.id, name: p.name, ids: idsOf(p.id) })),
    owes: () => groups.flatMap((g) => transfersFor(g.id).map((t) => ({ ...t, gid: g.id }))),
  };
}
const answerHTML = (a) => { const top = Math.max(1, ...a.rows.map((x) => x.n || 0)); return `<section class="card ans" aria-live="polite">${a.big ? `<div class="big">${esc(a.big)}</div>` : ''}<p>${esc(a.say)}</p>${a.rows.length ? `<div class="bars">${a.rows.map((x) => { const inner = `<div class="lbl"><span>${esc(x.label)}</span><span class="num">${esc(x.value)}</span></div>${x.n ? `<div class="track"><i style="width:${(x.n / top) * 100}%"></i></div>` : ''}`; return x.f?.c ? `<button class="bar-row" data-fc="${x.f.c}">${inner}</button>` : `<div class="bar-row">${inner}</div>`; }).join('')}</div>` : ''}${a.unused.length && a.big ? `<p class="faint small">Not used: ${a.unused.map(esc).join(', ')}</p>` : ''}</section>`; };
const sumText = (exps, val) => { const by = {}; for (const e of exps) { const v = val(e); if (v) by[gcur(e.gid)] = (by[gcur(e.gid)] || 0) + v; } return Object.entries(by).map(([c, v]) => fmt(v, c)).join(' + ') || fmt(0, viewCur || cur()); };

function viewAll() {
  const gid = st().groups[Q.get('g')] && !st().groups[Q.get('g')].deleted ? Q.get('g') : null;
  const groups = Object.values(st().groups).filter((g) => !g.deleted && S.groupExpenses(g.id).length);
  const people = peopleFor().filter((p) => p.id !== st().me), me = st().me;
  const f = Object.fromEntries(['g', 'c', 'w', 'from', 'to', 'who', 'price', 's', 'q', 'all'].map((k) => [k, Q.get(k) || '']));
  const opt = (v, l, on) => `<option value="${esc(v)}" ${v === on ? 'selected' : ''}>${esc(l)}</option>`;
  const pick = (k, label, first, list) => `<select class="pick" data-f="${k}" aria-label="${label}">${opt('', first, f[k])}${list}</select>`;
  const who = (k, l) => `<optgroup label="${l}">${[{ id: me, name: 'You' }, ...people].map((p) => opt(k + p.id, `${l} ${p.id === me ? 'you' : p.name}`, f.who)).join('')}</optgroup>`;
  return {
    tab: 'stats', title: gid ? `${st().groups[gid].name} expenses` : 'All expenses', back: gid ? `/g/${gid}` : '/stats',
    html: `<div class="quick" style="margin-top:4px">${icon('search', 'sm')}<input id="aq" type="search" enterkeyhint="search" placeholder="Ask: food in past 2 days" value="${esc(f.q)}" aria-label="Ask or search" autocomplete="off"></div>
      <div class="hints" id="picks">${pick('s', 'Sort', 'Sort', Object.entries(SORTS).map(([k, l]) => opt(k, l, f.s)).join(''))}${pick('c', 'Type', 'All types', Object.keys(CATEGORIES).concat('general', 'settle').map((k) => opt(k, k === 'settle' ? 'Payments' : CAT_NAMES[k], f.c)).join(''))}${pick('w', 'Dates', 'Any date', Object.entries(WHENS).map(([k, l]) => opt(k, l, f.w)).join('') + opt('pick', 'Pick dates', f.w))}${pick('who', 'Person', 'Anyone', who('p:', 'Paid by') + who('s:', 'Shared by'))}${pick('price', 'Price', 'Any price', Object.entries(PRICES).map(([k, l]) => opt(k, l, f.price)).join(''))}${groups.length > 1 || gid ? pick('g', 'Group', 'All groups', groups.map((g) => opt(g.id, g.name, f.g)).join('')) : ''}</div>
      <div class="qe-2" id="span" ${f.w === 'pick' ? '' : 'hidden'} style="margin-top:10px"><label class="field"><span>From</span><input class="input" type="date" data-f="from" value="${esc(f.from)}"></label><label class="field"><span>To</span><input class="input" type="date" data-f="to" value="${esc(f.to)}"></label></div>
      <div id="ares"></div>`,
    mount(v) {
      const input = $('#aq', v), box = $('#ares', v);
      const recent = () => st().settings.recentSearches || [];
      const show = () => {
        const qs = new URLSearchParams(Object.entries(f).filter(([, x]) => x)).toString();
        history.replaceState(history.state, '', '#/all' + (qs ? '?' + qs : ''));
        $$('.pick', v).forEach((x) => x.classList.toggle('on', !!f[x.dataset.f]));
        $('#span', v).hidden = f.w !== 'pick';
        const day = (x, n) => { const [y, m, d] = x.split('-'); return new Date(+y, m - 1, +d + n).getTime(); };
        const span = f.w === 'pick' ? [f.from ? day(f.from, 0) : -Infinity, f.to ? day(f.to, 1) : Infinity] : whenOf(f.w), [lo, hi] = f.price ? f.price.split('-').map((x) => +x * 100) : [];
        const [role, pid] = [f.who.slice(0, 1), f.who.slice(2)], ids = pid && idsOf(pid);
        const mine = (e) => S.folded(e).owed[me] || 0, hit = (e) => { const o = pid === me ? S.folded(e) : e; return (pid === me ? [me] : ids).some((id) => (role === 'p' ? o.paid : o.owed)[id]); };
        const pool = S.allExpenses().filter((e) => (!f.g || e.gid === f.g) && (!span || (e.date >= span[0] && e.date < span[1])) && (!f.price || (e.amount >= lo && (!hi || e.amount <= hi))) && (!pid || hit(e)) && (!f.c || e.category === f.c || (f.c === 'settle' && e.kind === 'settle')));
        const q = f.q.trim();
        let a = null, list = pool.filter((e) => f.c === 'settle' || e.kind !== 'settle');
        if (q) {
          a = ask(pool, q, askCtx(f.g));
          if (!a || !a.big) { const ok = new Set(searchAll(st(), q, { limit: 1e5 }).expenses.map((e) => e.id)), found = pool.filter((e) => ok.has(e.id)); if (found.length || !a) a = null; list = found; } else list = a.list;
        }
        const sort = f.s || a?.sort || 'new';
        const by = { new: (x, y) => y.date - x.date || y.createdAt - x.createdAt, old: (x, y) => x.date - y.date || x.createdAt - y.createdAt, high: (x, y) => y.amount - x.amount, low: (x, y) => x.amount - y.amount, share: (x, y) => mine(y) - mine(x), name: (x, y) => x.desc.localeCompare(y.desc) };
        list = list.slice().sort((x, y) => by[sort](x, y) || y.date - x.date);
        const few = f.all ? list : list.slice(0, 150), dated = sort === 'new' || sort === 'old', many = !f.g && groups.length > 1, clear = Object.keys(f).some((k) => f[k] && k !== 'all' && k !== 's');
        let last = '', html = '';
        for (const e of few) {
          const k = dated ? dayKey(e.date) : 'all';
          if (k !== last) { html += `${last ? '</div>' : ''}${dated ? `<div class="month">${fmtDate(e.date)}<span class="num">${esc(sumText(list.filter((x) => dayKey(x.date) === k && x.kind !== 'settle'), (x) => x.amount))}</span></div>` : ''}<div class="list" ${dated ? '' : 'style="margin-top:10px"'}>`; last = k; }
          html += expenseRow(e, many, true);
        }
        const tips = [...new Set([...recent().filter((x) => x.includes(' ')).slice(0, 3), 'Food in past 2 days', 'Who paid the most', 'Flight cost per person', 'Most expensive', 'Spend per day', 'Where did the money go'])].slice(0, 7);
        box.innerHTML = `${q ? '' : `<div class="hints" aria-label="Try asking">${tips.map((x) => `<button class="chip plain" data-tip="${esc(x)}" style="flex:none">${esc(x)}</button>`).join('')}</div>`}${a ? answerHTML(a) : ''}
          ${list.length ? `<div class="sum"><span><b>${list.length}</b> ${f.c === 'settle' ? 'payment' : 'expense'}${list.length === 1 ? '' : 's'}</span><span>Total <b class="num">${esc(sumText(list, (e) => e.amount))}</b></span>${f.c === 'settle' ? '' : `<span>Your share <b class="num">${esc(sumText(list, mine))}</b></span>`}</div>${html}</div>${few.length < list.length ? `<button class="btn block" style="margin-top:12px" data-more>Show all ${list.length}</button>` : ''}`
            : a?.big ? '' : `<div class="empty"><div class="art">${icon('search', 'lg')}</div><h3>${q ? `Nothing for “${esc(q)}”` : 'No expenses here'}</h3><p>${q ? 'Try a name, a type like food, a date, or fewer filters.' : 'Change or clear the filters.'}</p></div>`}
          ${clear ? '<button class="btn block" style="margin-top:12px" data-clear>Clear all filters</button>' : ''}`;
      };
      $$('[data-f]', v).forEach((x) => (x.onchange = () => { f[x.dataset.f] = x.value; f.all = ''; show(); }));
      box.onclick = (ev) => {
        const b = ev.target.closest('[data-tip], [data-fc], [data-more], [data-clear]');
        if (!b) return;
        if (b.dataset.tip) { input.value = f.q = b.dataset.tip; }
        else if (b.dataset.fc) { f.c = b.dataset.fc; $('[data-f="c"]', v).value = f.c; if (!f.s) { f.s = 'high'; $('[data-f="s"]', v).value = 'high'; } input.value = f.q = ''; scrollTo(0, 0); }
        else if ('more' in b.dataset) f.all = '1';
        else { for (const k in f) f[k] = ''; input.value = ''; $$('[data-f]', v).forEach((x) => (x.value = '')); }
        show();
      };
      let t;
      input.oninput = () => { clearTimeout(t); t = setTimeout(() => { f.q = input.value; f.all = ''; show(); }, 180); };
      input.onkeydown = (e) => {
        if (e.key !== 'Enter') return;
        clearTimeout(t); f.q = input.value; show(); input.blur();
        const q = f.q.trim(); if (q) { st().settings.recentSearches = [q, ...recent().filter((x) => x !== q)].slice(0, 8); S.save(); }
      };
      show();
    },
  };
}

function viewSearch() {
  const q = Q.get('q') || '';
  const recent = st().settings.recentSearches || [];
  return {
    title: 'Search', tab: 'search', back: '/',
    html: `<div class="quick" style="margin-top:4px">${icon('search', 'sm')}<input id="sq" type="search" enterkeyhint="search" placeholder="Safari, Deepak, 500, petrol…" value="${esc(q)}" aria-label="Search all groups" autocomplete="off"></div>
      <div id="sres" aria-live="polite"></div>`,
    mount(v) {
      const input = $('#sq', v), box = $('#sres', v);
      const show = () => {
        const term = input.value.trim();
        history.replaceState(history.state, '', '#/search' + (term ? '?q=' + encodeURIComponent(term) : ''));
        if (!term) {
          box.innerHTML = recent.length ? `<h2 class="h2">Recent <button class="btn sm ghost" data-act="clearSearches">Clear</button></h2><div class="chips">${recent.map((r) => `<button class="chip plain" data-rs="${esc(r)}">${icon('search', 'sm')} ${esc(r)}</button>`).join('')}</div>`
            : `<div class="empty"><div class="art">${icon('search', 'lg')}</div><h3>Search everything</h3><p>Try a name, an amount like 500, or a word like petrol. Or ask: “food in past 2 days”, “who paid the most”.</p></div>`;
          box.querySelectorAll('[data-rs]').forEach((b) => (b.onclick = () => { input.value = b.dataset.rs; show(); }));
          return;
        }
        const r = searchAll(st(), term);
        r.people = [...new Set(r.people.map((p) => rootOf(p.id)))].map((id) => S.person(id));
        const hl = (t) => highlight(t, plainQuery(term), esc);
        const a = ask(S.allExpenses(), term, askCtx()), said = a?.known && a.big ? a : null;
        const none = !said && !r.people.length && !r.groups.length && !r.expenses.length;
        box.innerHTML = none ? `<div class="empty"><div class="art">${icon('search', 'lg')}</div><h3>Nothing for “${esc(term)}”</h3><p>Try fewer words, a person's name, or an amount.</p></div>` : `${said ? answerHTML(said) : ''}${said || r.expenses.length ? `<a class="btn block" style="margin-top:12px" href="#/all?q=${encodeURIComponent(term)}">${icon('chart', 'sm')} Sort and filter these</a>` : ''}
          ${r.groups.length ? `<h2 class="h2">Groups</h2><div class="list">${r.groups.map((g) => `<a class="row" href="#/g/${g.id}"><span class="av" style="--h:${g.hue}">${esc(initials(g.name))}</span><div class="main"><div class="t">${hl(g.name)}</div><div class="s">${memberList(g.id).length} people</div></div>${netLabel(myGroupNet(g.id), 'settled up', gcur(g.id))}</a>`).join('')}</div>` : ''}
          ${r.people.length ? `<h2 class="h2">People</h2><div class="list">${r.people.map((p) => `<a class="row" href="#/p/${p.id}">${av(p.id)}<div class="main"><div class="t">${hl(p.name)}${p.id === st().me ? ' <span class="faint small">(you)</span>' : ''}</div></div></a>`).join('')}</div>` : ''}
          ${r.expenses.length ? `<h2 class="h2">Expenses <span class="faint small">${r.total > r.expenses.length ? `${r.expenses.length} of ${r.total}` : r.total}</span></h2><div class="list">${r.expenses.map((e) => expenseRow(e, true).replace(`<div class="t">${esc(e.desc)}`, `<div class="t">${hl(e.desc)}`)).join('')}</div>` : ''}`;
      };
      let t;
      input.oninput = () => { clearTimeout(t); t = setTimeout(show, 120); };
      input.onkeydown = (e) => {
        if (e.key !== 'Enter') return;
        const term = input.value.trim();
        if (term) { st().settings.recentSearches = [term, ...recent.filter((r) => r !== term)].slice(0, 8); S.save(); }
        input.blur();
      };
      show();
      if (!q) setTimeout(() => input.focus(), 60);
    },
  };
}

function viewStats() {
  const range = Q.get('r') || 'all';
  const since = range === 'month' ? new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime() : range === '3m' ? Date.now() - 92 * 864e5 : 0;
  const me = st().me;
  const mine = S.allExpenses().filter((e) => e.kind !== 'settle' && (me in S.folded(e).owed || me in e.paid)), all = mine.filter(sameCur), exps = all.filter((e) => e.date >= since);
  const apart = [...new Set(mine.filter((e) => !sameCur(e)).map((e) => gcur(e.gid).trim()))];
  const byGroup = {};
  exps.forEach((e) => (byGroup[e.gid] = (byGroup[e.gid] || 0) + (S.folded(e).owed[me] || 0)));
  const gs = Object.entries(byGroup).sort((a, b) => b[1] - a[1]);
  return {
    tab: 'stats', title: 'Insights',
    html: `<nav class="seg" aria-label="Range">${[['month', 'This month'], ['3m', '3 months'], ['all', 'All time']].map(([k, l]) => `<a href="#/stats?r=${k}" ${range === k ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
      <p class="faint small" style="margin:10px 4px 0">Counts only your share of each bill${S.groupList().some((g) => myFamily(g.id)) ? ' (the whole share of your family, where you are in one)' : ''}, so a ₹3000 dinner split 3 ways is ₹1000 here.${apart.length ? ` Groups in ${esc(apart.join(', '))} are not in it; each has its own Insights tab.` : ''}</p>
      ${insightsHTML(exps, { mine: true, all, range, from: Math.max(since, Math.min(...all.map((e) => e.date))) })}
      ${gs.length ? `<h2 class="h2">By group</h2><div class="card bars">${gs.map(([g, v]) => `<a class="bar-row" href="#/all?${new URLSearchParams({ g, s: 'high', ...(range === 'month' ? { w: 'month' } : range === '3m' ? { w: 'm3' } : {}) })}"><div class="lbl"><span>${esc(st().groups[g]?.name)}</span><span class="num">${money(v)} ${icon('right', 'sm')}</span></div><div class="track"><i style="width:${(v / gs[0][1]) * 100}%"></i></div></a>`).join('')}</div>` : ''}`,
  };
}

function viewPeople() {
  const nets = personNets(), others = otherNets();
  const ps = peopleFor().filter((p) => p.id !== st().me).sort((a, b) => Math.abs(nets[b.id] || 0) - Math.abs(nets[a.id] || 0) || a.name.localeCompare(b.name));
  return {
    tab: 'people', title: 'People',
    actions: `<button class="icon-btn" data-act="newPerson" aria-label="Add person">${icon('plus')}</button>`,
    html: ps.length ? `<div class="list" style="margin-top:8px">${ps.map((p) => { const [[c, n], ...more] = [...netsWith(p.id, nets, others), [cur(), 0]]; return `<div class="prow" ${swipePerson('', p.id)}><a class="row" href="#/p/${p.id}">${av(p.id)}<div class="main"><div class="t">${esc(p.name)}</div><div class="s">${n > 0 ? 'owes you' : n < 0 ? 'you owe' : esc(inFamily(p.id)) || 'settled up'}${more.slice(0, -1).map(([k, v]) => `, ${v > 0 ? 'owes you' : 'you owe'} ${esc(fmt(Math.abs(v), k))}`).join('')}</div></div>${netLabel(n, 'settled up', c)}</a>${personDots('', p.id)}</div>`; }).join('')}</div>`
      : `<div class="card empty" style="margin-top:8px"><div class="art">${icon('user', 'lg')}</div><h3>No people yet</h3><p>Add names when you create a group or an expense. Nobody has to sign up.</p><button class="btn primary" data-act="newPerson">${icon('plus', 'sm')} Add person</button></div>`,
  };
}

/** "In Deepak's family" for somebody whose money is counted with another person. */
const inFamily = (id) => { const g = S.groupList().find((x) => idsOf(id).some((k) => S.partyOf(x.id, k) !== k && memberList(x.id).includes(k))), k = g && idsOf(id).find((x) => S.partyOf(g.id, x) !== x && g.members.includes(x)); return !g ? '' : S.partyOf(g.id, k) === st().me ? 'in your family' : `in ${S.firstName(S.headOf(g.id, k))}'s family`; };

function viewPerson(any) {
  if (!st().people[any]) return null;
  const id = rootOf(any), all = idsOf(id), p = contactOf(id), twin = id === st().me ? null : maybeSame(id);
  const where = (k) => S.groupList().filter((g) => g.members.includes(k)).map((g) => g.name).slice(0, 2).join(', ');
  const me = st().me;
  const isMe = id === me;
  const net = personNets()[id] || 0, nets = netsWith(id);
  const groups = S.groupList().filter((g) => all.some((k) => g.members.includes(k)));
  const shared = isMe ? [] : groups.filter((g) => g.members.includes(me)).map((g) => ({ g, n: pairwiseInGroup(g.id, id) })).filter((x) => x.n);
  const exps = S.allExpenses().filter((e) => all.some((k) => k in e.paid || k in e.owed)).sort((a, b) => b.date - a.date).slice(0, 20);
  return {
    tab: 'people', title: p.name, back: '/people',
    actions: `<button class="icon-btn" data-act="editPerson" data-id="${id}" aria-label="Edit">${icon('edit')}</button>`,
    html: `<section class="hero" style="text-align:center">
        <div style="display:flex;justify-content:center">${av(id, 'lg')}</div>
        <div style="font:700 20px var(--display);margin-top:8px">${esc(p.name)}${isMe ? ' (you)' : ''}</div>
        <div class="muted small">${[p.phone, p.upi].filter(Boolean).map(esc).join(' · ') || (isMe ? 'Add your UPI ID so friends can pay you' : 'Add a phone number for WhatsApp reminders')}</div>
        ${isMe ? '' : (nets.length ? nets : [[cur(), 0]]).map(([c, n]) => `<div class="big ${n > 0 ? 'pos' : n < 0 ? 'neg' : ''}" style="margin-top:12px;font-size:34px">${n ? esc(fmt(Math.abs(n), c)) : 'All square'}</div><div class="muted small">${n > 0 ? `${esc(p.name.split(' ')[0])} owes you` : n < 0 ? `you owe ${esc(p.name.split(' ')[0])}` : ''}</div>`).join('')}
        ${!isMe && nets.length ? `<div class="btns" style="margin-top:14px">
          ${net < 0 && p.upi && flag('upi') && cur() === '₹' ? `<a class="btn primary" href="${esc(upiLink({ upi: p.upi, name: p.name, amount: -net }))}">${icon('wallet', 'sm')} Pay UPI</a>` : ''}
          ${nets.some(([, n]) => n > 0) && flag('whatsapp') ? `<button class="btn" data-act="remindPerson" data-id="${id}">${icon('bell', 'sm')} Remind</button>` : ''}
          <button class="btn ${net < 0 && p.upi ? '' : 'primary'}" data-act="settleAll" data-id="${id}">${icon('check', 'sm')} Settle in full</button></div>` : ''}
        ${!isMe && groups.some((g) => g.members.includes(me)) ? `<button class="btn block" style="margin-top:10px" data-act="payPerson" data-id="${id}">${icon('plus', 'sm')} Record a payment</button>` : ''}
        ${isMe ? `<button class="btn" style="margin-top:12px" data-act="editPerson" data-id="${id}">${icon('edit', 'sm')} Edit profile & UPI</button>` : ''}
      </section>
      ${twin ? `<div class="note" style="margin-top:12px;align-items:center;flex-wrap:wrap"><span style="flex:1;min-width:180px">There is another ${esc(twin.name)}${where(twin.id) ? ` in ${esc(where(twin.id))}` : ''}. Is that the same person?</span><button class="btn sm" data-act="notSame" data-id="${id}" data-b="${twin.id}">No</button><button class="btn sm primary" data-act="samePerson" data-id="${id}" data-b="${twin.id}">Yes, same</button></div>` : ''}
      ${all.length > 1 ? `<p class="faint small" style="margin:10px 4px 0">Counted together with ${all.slice(1).map((k) => `${esc(S.person(k).name)}${where(k) ? ` in ${esc(where(k))}` : ''}`).join(' and ')}. <button class="link small" style="background:none;border:0;padding:8px 0;font:inherit;color:inherit;text-decoration:underline;cursor:pointer" data-act="splitPerson" data-id="${id}">Separate them</button></p>` : ''}
      ${!isMe && inFamily(id) ? `<p class="note" style="margin-top:12px">${esc(p.name.split(' ')[0])} is ${esc(inFamily(id))}, so what is owed is counted there.</p>` : ''}
      ${shared.length ? `<h2 class="h2">By group</h2><div class="list">${shared.map(({ g, n }) => `<a class="row" href="#/g/${g.id}/balances"><span class="av" style="--h:${g.hue}">${esc(initials(g.name))}</span><div class="main"><div class="t">${esc(g.name)}</div></div>${netLabel(n, 'settled up', gcur(g.id))}</a>`).join('')}</div>` : ''}
      ${exps.length ? `<h2 class="h2">Activity</h2><div class="list">${exps.map((e) => expenseRow(e, true)).join('')}</div>` : ''}`,
  };
}

function personSheet(id, onDone) {
  const { phone, upi: upiWas } = id ? contactOf(id) : { phone: '', upi: '' }, p = { name: id ? st().people[id].name : '', phone, upi: upiWas };
  sheet(`<h3>${id ? 'Edit ' + esc(p.name) : 'Add person'}</h3>
    <form id="pf">
      <label class="field"><span>Name</span><input class="input" name="name" required maxlength="40" value="${esc(p.name)}" autofocus></label>
      <label class="field"><span>WhatsApp number (optional)</span><input class="input" name="phone" type="tel" inputmode="tel" maxlength="16" placeholder="98765 43210" value="${esc(p.phone)}"></label>
      <label class="field"><span>UPI ID (optional)</span><input class="input" name="upi" maxlength="60" placeholder="name@okhdfcbank" autocapitalize="off" spellcheck="false" value="${esc(p.upi)}"></label>
      <div class="btns">${id && id !== st().me ? `<button type="button" class="btn danger" data-del>${icon('trash', 'sm')}</button>` : ''}<button class="btn primary" type="submit">Save</button></div>
    </form>`, (el, close) => {
    $('#pf', el).onsubmit = (e) => {
      e.preventDefault();
      const f = e.target;
      const upi = f.upi.value.trim();
      if (upi && !/^[\w.\-]{2,}@[a-z][a-z0-9.]{1,}$/i.test(upi)) { toast('That UPI ID looks wrong (like name@bank)'); return; }
      const data = { name: f.name.value.trim().slice(0, 40), phone: f.phone.value.replace(/[^\d+]/g, '').slice(0, 15), upi };
      let pid = id;
      if (id) {
        const now = Date.now();
        Object.assign(st().people[id], { name: data.name, updatedAt: now });
        // Both records of a friend get what changed, else an old number or UPI ID would still show.
        for (const k of idsOf(id)) { if (upi !== p.upi) Object.assign(st().people[k], { upi, updatedAt: now }); if (data.phone !== p.phone) S.own(k, { phone: data.phone }); }
      } else { pid = S.addPerson(data.name, data); if (data.phone) S.own(pid, { phone: data.phone }); }
      S.save();
      close();
      onDone ? onDone(pid) : render();
    };
    el.querySelector('[data-del]')?.addEventListener('click', () => {
      const name = S.firstName(id), all = idsOf(id), knows = (gid, k) => memberList(gid).includes(k);
      const mine = Object.values(st().groups).filter((g) => !g.deleted && all.some((k) => g.members.includes(k)));
      const due = (g) => { const b = S.groupBalances(g.id); return all.filter((k) => { const kin = familyLeft(g, k); return !kin || all.includes(kin); }).map((k) => b[k]).find(Boolean); }, open = mine.find(due);
      if (open) {
        const n = due(open);
        confirmSheet(`Settle up with ${name} first`, `${name} still ${n > 0 ? 'gets back' : 'owes'} ${fmt(Math.abs(n), gcur(open.id))} in ${open.name}. Record the payment there, then delete.`, 'Open balances', () => go(`/g/${open.id}/balances`), false);
        return;
      }
      const locked = mine.find((g) => !isAdmin(g.id) && all.some((k) => knows(g.id, k)));
      if (locked) { toast(`Only an admin of ${locked.name} can remove ${name}`); return; }
      confirmSheet(`Delete ${S.pname(id)}?`, 'They leave all your groups. Old expenses keep their name.', 'Delete', () => {
        const from = mine.flatMap((g) => all.filter((k) => knows(g.id, k)).map((k) => [g.id, k]));
        const mark = (deleted) => { for (const k of all) Object.assign(st().people[k], { deleted, updatedAt: Date.now() }); };
        const back = from.map(([gid, k]) => dropMember(gid, k));
        mark(true);
        S.save();
        go('/people');
        toast(`${name} deleted`, { action: 'Undo', onAction: () => { mark(false); back.reverse().forEach((f) => f()); S.save(); render(); } });
      });
    });
  });
}

function viewExpense(id) {
  const e = st().expenses[id];
  if (!e) return null;
  const g = st().groups[e.gid];
  const me = st().me;
  const settle = e.kind === 'settle';
  const im = impactLine(e);
  return {
    tab: 'groups', title: settle ? 'Payment' : 'Expense', back: g ? '/g/' + g.id : '/',
    actions: e.deleted || !canEditExp(e) ? '' : `<a class="icon-btn" href="#/e/${id}/edit" aria-label="Edit">${icon('edit')}</a>`,
    html: `${e.deleted ? `<div class="note warn" style="margin-top:8px">This expense was deleted. <button class="btn sm" data-act="restore" data-id="${id}">Restore</button></div>` : ''}
      <section class="hero" style="margin-top:8px">
        <div style="display:flex;gap:12px;align-items:center"><span class="cat ${settle ? 'settle' : ''}" style="width:52px;height:52px">${settle ? icon('swap') : expIcon(e)}</span><div style="min-width:0"><div style="font:700 20px var(--display)">${esc(e.desc)}</div><div class="muted small">${fmtDate(e.date)} · ${esc(g?.name || '')} · ${CAT_NAMES[e.category] || ''}</div></div></div>
        <div class="big" style="margin-top:14px">${money(e.amount)}</div>
        ${im.v ? `<div class="small ${im.cls}" style="font-weight:600">${im.k} ${im.v}</div>` : ''}
      </section>
      <h2 class="h2">Paid by</h2>
      <div class="list">${Object.entries(e.paid).map(([pid, a]) => `<a class="row" href="#/p/${pid}">${av(pid, 'sm')}<div class="main"><div class="t">${esc(S.pname(pid))}</div></div><div class="end"><div class="v">${money(a)}</div></div></a>`).join('')}</div>
      <h2 class="h2">${settle ? 'Paid to' : 'Split'} <span class="faint small" style="font-weight:600">${settle ? '' : esc(splitLabel(e.split))}</span></h2>
      <div class="list">${Object.entries(e.owed).map(([pid, a]) => `<a class="row" href="#/p/${pid}">${av(pid, 'sm')}<div class="main"><div class="t">${esc(!settle && S.headOf(e.gid, pid) === pid && !Object.keys(e.owed).some((k) => k !== pid && S.headOf(e.gid, k) === pid) ? partyName(e.gid, pid) : S.pname(pid))}</div>${!settle && e.paid[pid] ? `<div class="s">paid ${money(e.paid[pid])}, share ${money(a)}</div>` : ''}</div><div class="end"><div class="v">${money(a)}</div></div></a>`).join('')}</div>
      ${e.items?.length ? `<h2 class="h2">Items</h2><div class="list">${e.items.map((it) => `<div class="row" style="cursor:default"><div class="main"><div class="t">${esc(it.name)}</div><div class="s">${it.who.map((w) => esc(S.firstName(w))).join(', ')}</div></div><div class="end"><div class="v">${money(it.amount)}</div></div></div>`).join('')}</div>` : ''}
      ${e.repeat && !e.repeat.until ? `<div class="note" style="margin-top:12px;align-items:center">${icon('repeat', 'sm')}<span style="flex:1">Repeats ${e.repeat.every === 'month' ? 'every month' : 'every week'}. ${repeatNext(e, g)}</span><button class="btn sm" data-act="stopRepeat" data-id="${id}">Stop</button></div>` : ''}
      ${e.repeatOf && st().expenses[e.repeatOf] ? `<a class="note" style="margin-top:12px" href="#/e/${e.repeatOf}">${icon('repeat', 'sm')} Added automatically from a repeating expense. Open the original to change or stop it.</a>` : ''}
      ${e.trip && flag('bookings') ? `<h2 class="h2">${tripName(e.trip)}</h2><div class="list">${(e.trip.kind === 'stay' ? [[e.desc, stayWhen(e.trip)]] : (e.trip.legs || []).map((l) => [legName(l), [legWhen(l), l.no].filter(Boolean).join(' · ')])).map(([t, d]) => `<div class="row" style="cursor:default"><div class="main"><div class="t">${esc(t)}</div><div class="s">${esc(d)}</div></div></div>`).join('')}${e.trip.ref ? `<button class="row" style="width:100%;border:0;background:none;text-align:left;font:inherit;color:inherit" data-act="copyRef" data-ref="${esc(e.trip.ref)}"><div class="main"><div class="t">${esc(e.trip.ref)}</div><div class="s">${e.trip.kind === 'stay' ? 'Booking number' : 'PNR'}, tap to copy</div></div></button>` : ''}</div>` : ''}
      ${e.note ? `<h2 class="h2">Note</h2><div class="card">${esc(e.note)}</div>` : ''}
      ${(() => { const hs = histEntries(e.gid).filter((h) => h.eid === id); return hs.length ? `<h2 class="h2">History <span class="faint small">${hs.length}</span></h2><div class="list">${hs.map((h) => histRow(h, true)).join('')}</div>` : ''; })()}
      ${commentsHTML(id)}
      ${e.receiptId ? `<h2 class="h2">Bill</h2><div id="rimg"><div class="sk" style="height:220px;border-radius:14px"></div></div>` : ''}
      ${e.text ? `<p class="faint small" style="margin:14px 4px">Added from: “${esc(e.text)}”</p>` : ''}
      ${e.deleted ? '' : `<div class="btns" style="margin-top:18px">
        ${settle || !flag('whatsapp') ? '' : `<button class="btn" data-act="notifyBill" data-id="${id}">${icon('whatsapp', 'sm')} Share bill</button>`}
        ${canEditExp(e) ? `<button class="btn danger" data-act="delExpense" data-id="${id}">${icon('trash', 'sm')} Delete</button>` : ''}</div>
      ${canEditExp(e) ? '' : `<p class="faint small" style="margin:10px 4px">${icon('user', 'sm')} Added by ${esc(S.pname(e.by))}. Only they, their family or a group admin can edit or delete it.</p>`}`}
      <p class="faint small" style="margin:14px 4px">Added ${new Date(e.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}${e.updatedAt - e.createdAt > 2000 ? ' · edited ' + new Date(e.updatedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : ''}${e.imported ? ' · imported' : ''}</p>`,
    async mount(v) {
      const cf = $('#cmt', v);
      if (cf) cf.onsubmit = (ev) => { ev.preventDefault(); const t = cf.t.value.trim(); if (!t) return; S.addComment(e.gid, id, t); buzz(); render(); };
      const showBill = async () => {
        const live = st().groups[e.gid]?.live?.key;
        let b = await S.getReceipt(e.receiptId).catch(() => null);
        if (!b && live) { b = await Sync.downloadPhoto(e.gid, e.receiptId); if (b) S.putReceipt(e.receiptId, b).catch(() => {}); }
        const box = $('#rimg', v);
        if (!box) return;
        if (!b) {
          box.innerHTML = `<div class="note" style="align-items:center"><span style="flex:1">${!live ? 'The bill picture is on the phone that added it.' : b === null ? 'The bill picture has not reached the group yet. It uploads when the phone that added it is online.' : 'The bill picture could not be loaded. Check your connection.'}</span>${live ? '<button class="btn sm">Try again</button>' : ''}</div>`;
          const btn = $('button', box);
          if (btn) btn.onclick = () => busy(btn, showBill);
          return;
        }
        const url = URL.createObjectURL(b);
        box.innerHTML = `<a href="${url}" target="_blank" rel="noopener"><img class="receipt-img" src="${url}" alt="Scanned bill"></a>`;
      };
      if (e.receiptId) await showBill();
    },
  };
}
// Live checklist: one pill per thing an expense needs. Green = you said it, yellow = assumed
// default, red = missing or does not add up. Returns the pills and the single next question.
function checklist(m) {
  const S_ = m.slots;
  const nm = (id) => esc(m.nameOf(id).split(' ')[0]);
  const fam = m.gid && m.kind !== 'settle' && unitsOf(m.gid).length < memberList(m.gid).length, share = (id) => (fam && familyOf(m.gid, id, unitOf).length > 1 ? esc(partyName(m.gid, id, true, unitOf)) : nm(id)); // with families, shares are not people
  const list = (ids, max = 3, nm = share) => ids.slice(0, max).map(nm).join(', ') + (ids.length > max ? ` +${ids.length - max}` : '');
  const payers = Object.keys(m.paid || {});
  const owedIds = m.owedIds || [];
  const sp = m.split || { mode: 'equal', parts: {} };
  const splitText = sp.mode === 'items' ? 'by items'
    : sp.mode === 'equal' ? (owedIds.length === 1 ? `only ${list(owedIds)}` : ['equally', ...owedIds.filter((id) => sp.parts[id] > 1).map((id) => `${share(id)} × ${sp.parts[id]}`)].join(', '))
    : sp.mode === 'percent' || sp.mode === 'shares' ? owedIds.map((id) => +(+sp.parts[id] || 0).toFixed(2)).join(':')
    : 'by amount';
  const JUMP = { For: 'desc', Amount: 'amt', 'Paid by': 'paidhead', 'Shared by': 'splithead', Split: 'splithead', When: 'dt' };
  const pill = (state, label, value) => `<span class="pl ${state}" data-k="${label}" ${m.jump && JUMP[label] ? `role="button" tabindex="0" data-jump="${JUMP[label]}"` : ''}><span>${label}</span>${value ? ` <b>${value}</b>` : ''}</span>`;
  const out = [];
  if (m.kind === 'settle') out.push(pill('ok', 'Payment', ''));
  else out.push(pill(S_.what === 'ok' ? 'ok' : 'as', 'For', esc(m.desc || 'Expense') + (S_.what === 'ok' ? '' : '?')));
  out.push(S_.amount === 'ok' ? pill('ok', 'Amount', money(m.amount)) : pill('bad', 'Amount', 'missing'));
  const paidSum = Object.values(m.paid || {}).reduce((a, b) => a + b, 0);
  const paidVal = (payers.length > 1 ? payers.map((id) => `${nm(id)} ${money(m.paid[id])}`).join(', ') : list(payers, 3, nm)) + (S_.paid === 'bad' && m.amount ? ` · ${money(paidSum)} of ${money(m.amount)}` : '');
  out.push(pill(S_.paid === 'ok' ? 'ok' : S_.paid === 'bad' ? 'bad' : 'as', 'Paid by', paidVal + (S_.paid === 'assumed' ? '?' : '')));
  if (m.kind === 'settle') out.push(pill('ok', 'Paid to', list(owedIds)));
  else out.push(pill(S_.who === 'ok' ? 'ok' : 'as', 'Shared by', (S_.who === 'ok' ? '' : 'everyone · ') + `${owedIds.length} ${fam ? (owedIds.length === 1 ? 'share' : 'shares') : owedIds.length === 1 ? 'person' : 'people'}` + (owedIds.length <= 3 ? ` (${list(owedIds)})` : '') + (S_.who === 'ok' ? '' : '?')));
  if (m.kind !== 'settle') out.push(pill(S_.split === 'ok' ? 'ok' : S_.split === 'bad' ? 'bad' : 'as', 'Split', splitText + (S_.split === 'assumed' ? '?' : '')));
  if (S_.when) out.push(pill('ok', 'When', fmtDate(m.date)));
  if (m.repeat) out.push(pill('ok', 'Repeats', m.repeat === 'month' ? 'monthly' : 'weekly'));
  (m.newNames || []).forEach((n) => out.push(`<span class="pl new">+ ${esc(n.name)} <b>new person</b></span>`));
  const ask = S_.amount !== 'ok' ? 'How much was it? Say “1200” or “dedh hazaar”.'
    : S_.paid === 'bad' ? `Paid adds to ${money(Object.values(m.paid).reduce((a, b) => a + b, 0))} of ${money(m.amount)}. Who paid the rest?`
    : S_.split === 'bad' ? 'The split does not add up. Say amounts or percentages for everyone, or “split equally”.'
    : S_.what !== 'ok' ? 'What was it for? Say “dinner”, “cab”, “groceries”…'
    : S_.paid !== 'ok' ? 'Who paid? Say “paid by Rahul”, or leave it as you.'
    : S_.who !== 'ok' ? 'Who shared it? Say “with Priya and Deepak”, or leave it as everyone.'
    : S_.split !== 'ok' ? 'How to split? Say “equally”, “70-30”, or “Priya had 300”.'
    : null;
  const ready = S_.amount === 'ok' && S_.paid !== 'bad' && S_.split !== 'bad';
  const allGreen = ['what', 'amount', 'paid', 'who', 'split'].every((k) => S_[k] === 'ok');
  return { html: `<div class="pills">${out.join('')}</div>`, ask, ready, allGreen };
}
const saveName = () => (draft?.id ? 'Save changes' : 'Add');
const askHTML = (c, button = saveName()) => c.ask
  ? `<div class="ask ${c.ready ? '' : 'need'}">${icon('sparkle', 'sm')}<span>${esc(c.ask)}</span></div>`
  : `<div class="ask done">${icon('check', 'sm')}<span>All set. Tap ${button}, or say “actually 1500” or “remove Priya”.</span></div>`;

const pillMemo = {};
// A pill that just turned green gets a little pop so you notice what was understood.
function popPills(root, scope) {
  const memo = (pillMemo[scope] ||= {});
  for (const el of root.querySelectorAll('.pl[data-k]')) {
    const k = el.dataset.k, s = el.classList.contains('ok') ? 'ok' : el.classList.contains('bad') ? 'bad' : 'as';
    if (memo[k]) el.classList.add('stay'); // already on screen: no entrance replay on every keystroke
    if (memo[k] && memo[k] !== s) el.classList.add(s === 'ok' ? 'pop' : 'shake');
    memo[k] = s;
  }
}
function draftSlots() {
  const p = draft.parsed?.slots || { what: 'assumed', amount: 'missing', paid: 'assumed', who: 'assumed', split: 'assumed', when: null };
  const total = draftAmount();
  const paidSum = sumVals(draftPaid());
  const owedSum = sumVals(draftOwed());
  const pctBad = draft.split.mode === 'percent' && Math.abs(Object.values(draft.split.parts).reduce((a, b) => a + (+b || 0), 0) - 100) > 0.01;
  const t = draft.touched;
  return {
    what: draft.desc && (t.desc || p.what === 'ok' || draft.scan) ? 'ok' : 'assumed',
    amount: total ? 'ok' : 'missing',
    paid: total && paidSum !== total ? 'bad' : t.paid || p.paid !== 'assumed' ? 'ok' : 'assumed',
    who: t.split || p.who === 'ok' || draft.split.mode === 'items' ? 'ok' : 'assumed',
    split: (total && owedSum !== total) || pctBad ? 'bad' : t.split || p.split !== 'assumed' || draft.split.mode === 'items' ? 'ok' : 'assumed',
    when: t.date || p.when ? 'ok' : null,
  };
}

function splitLabel(sp) {
  if (!sp) return '';
  return { equal: 'equally', exact: 'by amount', percent: 'by %', shares: 'by shares', items: 'by items' }[sp.mode] || '';
}

// ---------- comments & what's new ----------
const ago = (ts) => { const s = (Date.now() - ts) / 1000; return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : fmtDate(ts); };
function commentsHTML(eid) {
  const cs = S.commentsFor(eid);
  return `<h2 class="h2">Comments ${cs.length ? `<span class="faint small">${cs.length}</span>` : ''}</h2>
    ${cs.length ? `<div class="list">${cs.map((c) => `<div class="row" style="cursor:default;align-items:flex-start">${av(c.by, 'sm')}<div class="main"><div class="s"><b style="color:var(--text)">${esc(S.pname(c.by))}</b> · ${ago(c.createdAt)}</div><div style="white-space:pre-wrap;word-break:break-word">${esc(c.text)}</div></div>${c.by === st().me ? `<button class="icon-btn" data-act="delComment" data-id="${c.id}" aria-label="Delete comment">${icon('x', 'sm')}</button>` : ''}</div>`).join('')}</div>` : ''}
    <form class="quick" id="cmt" style="margin-top:10px"><input name="t" maxlength="300" placeholder="Add a comment: “I paid the tip too”" aria-label="Add a comment" autocomplete="off"><button class="mic" type="submit" aria-label="Post comment">${icon('check')}</button></form>`;
}
// Changes by other people in a live group since you last opened it.
function histEntries(gid) {
  const nameOf = (id) => (id ? S.pname(id) : 'Someone');
  return [...S.historyFor(gid)].reverse().map((h) => ({ ...h, d: describeHist(h, nameOf, money) }));
}
function histRow(h, onExpense) {
  const mine = h.by === st().me;
  const canUndo = !mine && h.kind !== 'add' && st().expenses[h.eid] && canEditExp(st().expenses[h.eid]);
  return `<div class="row hist ${h.d.flags.length ? 'flagged' : ''}" style="cursor:default;align-items:flex-start">${h.by ? av(h.by, 'sm') : `<span class="av sm">?</span>`}
    <div class="main"><div class="s" style="white-space:normal;color:var(--text)">${onExpense ? esc(h.d.text.replace(/^(\S+) changed [^:]+:/, '$1 changed')) : `<a href="#/e/${esc(h.eid)}">${esc(h.d.text)}</a>`}</div>
      <div class="s">${h.at ? ago(h.at) : ''}${h.dev ? ` · device ${esc(h.dev)}` : ''}${h.local ? ' · this phone' : ''}</div>
      ${h.d.flags.length ? `<div class="chips" style="margin-top:6px">${h.d.flags.map((f) => `<span class="pl bad"><span>${esc(FLAG_TEXT[f] || f)}</span></span>`).join('')}</div>` : ''}</div>
    ${canUndo ? `<button class="btn sm" data-act="undoHist" data-g="${esc(h.gid || '')}" data-eid="${esc(h.eid)}" data-seq="${esc(String(h.seq ?? h.at))}">Undo</button>` : ''}</div>`;
}

function whatsNew(gid) {
  const g = st().groups[gid], me = st().me, seen = g.seenAt || 0;
  if (!g.live?.key) return [];
  const ex = Object.values(st().expenses).filter((e) => e.gid === gid && e.updatedAt > seen && (e.editedBy || e.by) && (e.editedBy || e.by) !== me)
    .map((e) => ({ at: e.updatedAt, who: e.editedBy || e.by, href: '#/e/' + e.id, text: e.deleted ? `deleted ${e.desc}` : e.createdAt === e.updatedAt || e.updatedAt - e.createdAt < 2000 ? `added ${e.desc} · ${money(e.amount)}` : `edited ${e.desc}` }));
  const cm = Object.values(st().comments || {}).filter((c) => c.gid === gid && !c.deleted && c.updatedAt > seen && c.by !== me)
    .map((c) => ({ at: c.updatedAt, who: c.by, href: '#/e/' + c.eid, text: `commented on ${st().expenses[c.eid]?.desc || 'an expense'}: “${c.text.slice(0, 60)}”` }));
  return [...ex, ...cm].sort((a, b) => b.at - a.at).slice(0, 8);
}

// ---------- add / edit ----------
let draft = null;
function newDraft(gid) {
  // Only a group you can see: a deleted or archived one would hide the expense.
  const ok = (id) => id && st().groups[id] && !st().groups[id].deleted && !st().groups[id].archived;
  const g = ok(gid) ? gid : ok(st().lastGroup) ? st().lastGroup : S.groupList()[0]?.id || null;
  const members = g ? memberList(g) : [st().me];
  return { gid: g, had: members, text: '', desc: '', amount: '', date: Date.now(), category: 'general', paid: { [st().me]: 0 }, multiPay: false, split: { mode: 'equal', parts: equalParts(g, members) }, items: null, newPeople: [], touched: {}, note: '', receiptBlob: null, receiptId: null };
}
/** Whoever left the group since this expense was started is taken off it, unless its text names them. */
function dropGone() {
  const now = draft.gid ? memberList(draft.gid) : [st().me], gone = (draft.had || []).filter((id) => !now.includes(id));
  draft.had = now;
  if (!gone.length) return;
  const without = (o) => Object.fromEntries(Object.entries(o).filter(([id]) => !gone.includes(id)));
  draft.paid = without(draft.paid); if (!Object.keys(draft.paid).length) draft.paid = { [st().me]: 0 };
  draft.split = { ...draft.split, parts: without(draft.split.parts) }; if (!Object.keys(draft.split.parts).length && draft.split.mode !== 'items') draft.split = { mode: 'equal', parts: equalParts(draft.gid, now) };
  draft.items?.forEach((i) => { i.who = i.who.filter((id) => !gone.includes(id)); });
  if (draft.text.trim()) applyParse();
}
const draftMembers = () => {
  const base = draft.gid ? memberList(draft.gid) : [st().me];
  const extra = [...Object.keys(draft.paid), ...Object.keys(draft.split.parts), ...(draft.items || []).flatMap((i) => i.who)].filter((id) => !base.includes(id));
  return [...new Set([...base, ...extra])];
};
const dname = (id) => (id.startsWith('new:') ? draft.newPeople.find((n) => n.id === id)?.name || id.slice(4) : S.pname(id));
const davatar = (id, cls = '') => (id.startsWith('new:') ? avName(dname(id), cls) : av(id, cls));
const draftAmount = () => readAmount(draft.amount);

// How many people one name stands for in this group: a couple is 2. Set by an admin under People.
const countsAs = (gid, id) => st().groups[gid]?.weights?.[unitOf(gid, id)] || 1;
const equalParts = (gid, ids) => Object.fromEntries(unitsOf(gid, ids).map((id) => [id, countsAs(gid, id)]));
/** What the reader of spoken and typed text has to know about couples and families. */
const familyCtx = (gid) => { const g = st().groups[gid]; return g ? { unit: (id) => unitOf(gid, id), weights: Object.fromEntries(memberList(gid).map((id) => [id, countsAs(gid, id)])) } : {}; };
/** The rows of a split: one for each family, and whoever else has a part in this expense. */
const draftUnits = () => [...new Set([...draftMembers().map((id) => unitOf(draft.gid, id)), ...Object.keys(draft.split.parts)])];
const uname = (id) => (draft.gid && !id.startsWith('new:') ? partyName(draft.gid, id, true, unitOf) : dname(id));
function draftOwed() {
  const total = draftAmount();
  if (draft.kind === 'settle') return total ? Object.fromEntries(Object.keys(draft.split.parts).slice(0, 1).map((id) => [id, total])) : {};
  if (draft.split.mode === 'items' && draft.items) {
    const w = {};
    const all = draftMembers();
    for (const it of draft.items) {
      const who = it.who.length ? it.who : all;
      const al = allocate(Math.max(0, it.amount), equalParts(draft.gid, who));
      for (const k in al) w[k] = (w[k] || 0) + al[k];
    }
    return allocate(total, w); // tax, service and discounts spread in proportion
  }
  return computeOwed(total, draft.split);
}
function draftPaid() {
  const total = draftAmount();
  if (!draft.multiPay) { const id = Object.keys(draft.paid)[0] || st().me; return { [id]: total }; }
  const o = {};
  for (const k in draft.paid) if (draft.paid[k] > 0) o[k] = draft.paid[k];
  return o;
}
function draftProblems() {
  const total = draftAmount();
  const p = [];
  if (!draft.gid) p.push('Pick a group');
  if (!total) p.push('Enter an amount');
  const paid = sumVals(draftPaid());
  if (total && paid !== total) p.push(`Paid adds to ${money(paid)}, not ${money(total)}`);
  const owed = draftOwed();
  const os = sumVals(owed);
  if (total && !Object.keys(owed).length) p.push('Pick who shares this');
  else if (total && os !== total) p.push(`Split adds to ${money(os)}, ${os < total ? money(total - os) + ' left' : money(os - total) + ' over'}`);
  if (draft.split.mode === 'percent') { const s = Object.values(draft.split.parts).reduce((a, b) => a + (+b || 0), 0); if (Math.abs(s - 100) > 0.01) p.push(`Percentages add to ${+s.toFixed(2)}%`); }
  return p;
}

const RESET_RE = /\b(scratch that|start over|start again|clear (it|all|everything)|sab hatao|phir se|reset)\b/i;
// Append what was just said. Words that name a field win over manual edits of that field,
// so "actually 1500" or "remove Priya" fixes things even after tapping around.
// The words so far, with an amount typed by hand written in, so "plus 50 tip" adds to it.
const saidSoFar = () => { const t = draft.text.trim(); return draft.touched.amount && draftAmount() ? (t ? t + ', actually ' : '') + draftAmount() / 100 : t; };
// Words win over what was set by hand, but only for the fields they name.
function release(t) {
  const heard = parseExpense(t, { ...parseCtx(), base: draft.touched.amount ? draftAmount() / 100 : draft.base }), s = heard.slots, tt = draft.touched;
  if (s.amount === 'ok') delete tt.amount;
  if (s.paid === 'ok') delete tt.paid;
  if (s.who === 'ok' || s.split === 'ok') {
    // "remove Priya", "add Deepak" on a split already chosen: change that split, not the whole group's.
    if (tt.split && draft.split.mode === 'equal' && /\b(remove|drop|hatao|nikalo|except|without|not|nahi|add|include|also|too|bhi)\b/i.test(plainFixes(t)) && !/\b(only|just|sirf|split|between|with|everyone|all|sab)\b/i.test(t)) draft.split = parseExpense(t, { ...parseCtx(), members: Object.keys(draftOwed()) }).split;
    else delete tt.split;
  }
  if (s.when === 'ok') delete tt.date;
  if (heard.repeat) delete tt.repeat;
  if (/\b(call|rename|naam)\b/i.test(plainFixes(t))) { delete tt.desc; if (heard.category !== 'general') delete tt.category; }
  return heard;
}
// The same for typing: words added at the end name their fields; a word changed in place frees what it changed.
function releaseTyped() {
  const was = draft.seen || '', now = draft.text, more = now.slice(was.trimEnd().length);
  const before = was.trim() ? pieces(was) : [], after = before.length ? pieces(now) : [];
  if (before.length && before[0] === after[0] && after.length + before.length > 2) return; // only a waiting expense changed
  if (now.startsWith(was.trimEnd()) && (!was.trim() || /^[\s,.;]/.test(more))) {
    if (!more.trim()) return;
    const amount = draft.touched.amount, said = more.replace(/^[\s,.;]+/, '');
    draft.text = was; const soFar = saidSoFar(); draft.text = now;
    if (release(said).onTop && amount) draft.text = soFar + ', ' + said;
    return;
  }
  const a = parseExpense(was, parseCtx()), b = parseExpense(now, parseCtx()), tt = draft.touched, differ = (f) => JSON.stringify(f(a)) !== JSON.stringify(f(b));
  if (b.amount != null && differ((r) => r.amount)) delete tt.amount;
  if (b.payers.length && differ((r) => r.payers)) delete tt.paid;
  if (differ((r) => r.split)) delete tt.split;
  if (b.slots.what === 'ok' && differ((r) => r.desc)) delete tt.desc;
  if (b.slots.when === 'ok' && differ((r) => new Date(r.date).toDateString())) delete tt.date;
  if (differ((r) => r.repeat)) delete tt.repeat;
}
// Puts what was said into the draft. Touches nothing on screen, so the live view can try it on a copy.
function hear(t) {
  const [first, ...later] = pieces();
  if (later.length) { // what is said now is about the expense on screen
    draft.text = first; draft.one = true; hear(t); draft.one = false;
    if (!RESET_RE.test(t)) draft.text = [draft.text, ...later].join(', ');
    if (draft.text.trim()) applyParse();
    return;
  }
  const m = t.match(RESET_RE);
  const rn = draft.text && correctName(draft.text, t, parseCtx());
  if (rn) {
    draft.text = rn.text;
    delete draft.touched.paid; delete draft.touched.split;
  } else if (m) {
    const rest = t.slice(m.index + m[0].length).replace(/^[\s,.]+/, '');
    const saved = draft.id && st().expenses[draft.id];
    // Starting over on a saved expense goes back to what was saved; it must not become a second expense.
    draft = { ...(saved ? openEdit(saved) : newDraft(draft.gid)), key: draft.key };
    if (saved) { if (rest) hear(rest); return; }
    draft.text = rest;
  } else {
    t = fixSaid(t, parseCtx());
    const soFar = saidSoFar();
    const own = draft.text.trim() || !soFar ? null : parseExpense(t, parseCtx());
    // Nothing said yet about a bill typed by hand: "200 less" and "Deepak owes 600" need its amount. A new amount, alone or with a name, does not.
    if (release(t).onTop || (own && !/^[\s₹\d.,]+$/u.test(t) && (/^\s*₹?\s*[\d,.]+\s*(?:rupees|rs\.?)?\s*(?:less|more|extra|kam|zyada|jyada|aur)\b/iu.test(t) || !(own.slots.what === 'ok' && own.slots.amount === 'ok')))) draft.text = soFar;
    draft.text = sayAgain(draft.text, t, parseCtx()) ?? (draft.text.trim() ? draft.text.trim() + ', ' + t : t);
  }
  if (draft.text.trim()) applyParse();
}
function addSpoken(t) {
  const rn = draft.text && correctName(draft.text, t, parseCtx());
  hear(t);
  if (rn) toast(`“${cap(rn.from)}” is now ${rn.to === 'me' ? 'you' : cap(rn.to)}`);
  const ta = $('#smart');
  if (ta) ta.value = draft.text;
  render();
}
// The pills for the expense as it stands, or as it would stand after `change`.
const draftList = (o) => checklist({ kind: draft.kind, repeat: draft.repeat, slots: draftSlots(), amount: draftAmount(), desc: draft.desc, paid: draftPaid(), owedIds: Object.keys(draftOwed()), split: draft.split, date: draft.date, newNames: draft.parsed?.newNames || [], nameOf: dname, gid: draft.gid, ...o });
function tryOut(change) {
  const real = draft;
  draft = { ...real, touched: { ...real.touched } };
  try { change(); return { ...draftList(), heard: draft.parsed?.heard, parsed: draft.parsed, next: draft.next, unsure: draft.unsure, unused: draft.touched.amount || draft.items ? [] : unusedIn(draft.parsed, draft.next, draft.unsure, parseCtx()) }; } finally { draft = real; }
}

const billCtx = () => ({ people: peopleFor(draftMembers()), me: st().me, members: draftMembers().filter((x) => !x.startsWith('new:')) });
// Said or typed about an itemised bill: who had what goes to the lines, the rest to the expense.
function tellBill(t) {
  const r = billWords(t, draft.items, billCtx());
  if (r.items.some((it, i) => it.who.join() !== draft.items[i].who.join())) draft.touched.split = 1;
  draft.items = r.items.map((it) => ({ ...it, who: draft.gid ? unitsOf(draft.gid, it.who) : it.who }));
  if (!r.rest) { renderPreview(); renderForm(); return; }
  if (parseExpense(r.rest, parseCtx()).slots.split === 'ok') { draft.split = { mode: 'equal', parts: equalParts(draft.gid, draftMembers()) }; delete draft.touched.split; }
  addSpoken(r.rest);
}

// Several expenses in one go: the form shows the first, the others wait in draft.next until it is added.
const pieces = (t = draft.text) => (draft.id || draft.items || draft.one || !t.trim() ? [t.trim()] : splitExpenses(t.trim(), parseCtx(), draft.any));
const paidWith = (r, t) => (draftAmount() ? parseExpense(`${draftAmount() / 100}, ${t}`, parseCtx()).paid : Object.fromEntries(r.payers.map((id) => [id, 0])));
function applyParse() {
  const all = pieces(), [t, ...next] = all;
  if (!t) return;
  draft.next = next; draft.unsure = all.unsure || [];
  const members = draft.gid ? memberList(draft.gid) : [st().me];
  const r = parseExpense(t, { people: peopleFor(members), members, me: st().me, ...familyCtx(draft.gid), owes: owesIn(draft.gid), base: draft.base });
  // "paid by Rahul" about an amount that was scanned or typed by hand, or is still to come.
  if (r.amount == null && r.payers.length) r.paid = paidWith(r, t);
  draft.parsed = r; draft.seen = draft.text;
  const known = draft.newPeople;
  draft.newPeople = r.newNames;
  if (!draft.id && !draft.touched.paid && !draft.touched.split && !draft.items) draft.kind = r.kind;
  if (!draft.touched.amount && r.amount != null) draft.amount = String(r.amount / 100);
  if (!draft.touched.desc && (r.slots.what === 'ok' || !draft.desc || draft.scan?.stage !== 'done')) draft.desc = r.desc; // the bill's own name stays until another is said
  if (!draft.touched.category) draft.category = myCat(draft.desc) || (draft.touched.desc ? categoryOf(draft.desc) : r.category === 'general' ? draft.fileCat || r.category : r.category);
  if (!draft.touched.date) draft.date = r.date;
  if (!draft.touched.repeat) draft.repeat = r.repeat;
  if (!draft.touched.paid) { draft.paid = { ...r.paid }; draft.multiPay = Object.keys(r.paid).length > 1 || (r.amount != null && sumVals(r.paid) !== r.amount); if (!Object.keys(draft.paid).length) draft.paid = { [st().me]: 0 }; }
  if (!draft.touched.split && !(draft.items && draft.split.mode === 'items')) {
    draft.split = r.split.mode === 'exact' ? { mode: 'exact', parts: { ...r.split.parts } } : { mode: r.split.mode, parts: { ...r.split.parts } };
  }
  // A new person chosen by hand stays known when the text no longer names them.
  const on = new Set([...Object.keys(draft.paid), ...Object.keys(draft.split.parts), ...(draft.items || []).flatMap((i) => i.who)]);
  draft.newPeople = [...r.newNames, ...known.filter((n) => on.has(n.id) && !r.newNames.some((x) => x.id === n.id))];
}

// The category you picked by hand for a name is used for that name from then on. Kept on this phone.
const catKey = (desc) => (desc || '').trim().toLowerCase();
const myCat = (desc) => new Map(st().settings.cats || []).get(catKey(desc));
function keepCat(desc, category) {
  const k = catKey(desc); if (!k) return;
  st().settings.cats = [...(st().settings.cats || []).filter(([x]) => x !== k), [k, category]].slice(-200);
}
// The sentence an expense was added with is shown for editing only while it still says what the expense is now.
function stillSays(e) {
  if (!e.text) return false;
  try {
    const mem = memberList(e.gid), r = parseExpense(e.text, { people: peopleFor(mem), members: mem, me: st().me, ...familyCtx(e.gid), owes: owesIn(e.gid) });
    const same = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => Math.abs((a[k] || 0) - (b[k] || 0)) < 2);
    return r.amount === e.amount && catKey(r.desc) === catKey(e.desc) && same(r.paid, e.paid)
      && (!/split|share|between|equal|every|except|with|only|sab|beech|%|\d\s*[-:/]\s*\d/i.test(e.text) || same(computeOwed(r.amount, r.split), e.owed)); // silent on the split: nothing to disagree with
  } catch { return false; }
}
// An open edit follows the expense: what was changed elsewhere meanwhile (quick edit, a friend's phone) comes in, and what was changed here stays.
const EDIT_PARTS = [['amount', 'paid', 'multiPay', 'split', 'items', 'newPeople', 'gid'], ['desc', 'category'], ['date'], ['note'], ['receiptId'], ['repeat'], ['trip'], ['text', 'seen']];
const partsOf = (d) => EDIT_PARTS.map((keys) => JSON.stringify(keys.map((k) => d[k] ?? null)));
function openEdit(editing, old) {
  const fresh = draftOf(editing);
  Object.assign(fresh, { key: editing.id, at: editing.updatedAt, was: partsOf(fresh) });
  if (old) partsOf(old).forEach((now, i) => { if (now !== old.was[i]) for (const k of EDIT_PARTS[i]) fresh[k] = old[k]; });
  return fresh;
}
const draftOf = (editing) => ({ ...newDraft(editing.gid), trip: editing.trip ? clone(editing.trip) : null, repeat: editing.repeat && !editing.repeat.until ? editing.repeat.every : null, repeatOf: editing.repeatOf, id: editing.id, kind: editing.kind, text: stillSays(editing) ? editing.text : '', desc: editing.desc, amount: String(editing.amount / 100), date: editing.date, category: editing.category, paid: { ...editing.paid }, multiPay: Object.keys(editing.paid).length > 1, split: editing.split ? JSON.parse(JSON.stringify(editing.split)) : { mode: 'exact', parts: { ...editing.owed } }, items: editing.items ? JSON.parse(JSON.stringify(editing.items)) : null, note: editing.note || '', receiptId: editing.receiptId || null, touched: { amount: 1, desc: 1, category: 1, date: 1, paid: 1, split: 1, repeat: 1 }, seen: stillSays(editing) ? editing.text : '' });
function viewAdd(editId) {
  const editing = editId ? st().expenses[editId] : null;
  if (editId && !editing) return null;
  if (editing && !canEditExp(editing)) { setTimeout(() => toast(ADMIN_ONLY), 50); history.replaceState(history.state, '', '#/e/' + editId); return viewExpense(editId); }
  const key = editId || 'new:' + (Q.get('g') || '') + (Q.get('q') || '') + (Q.get('scan') || '') + (Q.get('shared') ? 'shared' : '');
  if (!draft || draft.key !== key || (editing && draft.at !== editing.updatedAt)) {
    if (editing) {
      draft = openEdit(editing, draft?.key === key && draft.was ? draft : null);
    } else {
      draft = newDraft(Q.get('g'));
      if (Q.get('q')) { draft.text = Q.get('q'); applyParse(); }
      else if (!Q.get('scan') && !Q.get('shared')) restoreDraft();
    }
    draft.key = key;
  }
  if (!editing) dropGone();
  const groups = S.groupList();
  return {
    tab: 'add', title: editing ? (editing.kind === 'settle' ? 'Edit payment' : 'Edit expense') : 'Add expense', back: editing ? '/e/' + editId : draft.gid ? '/g/' + draft.gid : '/', nav: false,
    html: `
    ${editing?.kind === 'settle' ? '' : `<div class="smart">
      <textarea id="smart" rows="2" placeholder="${editing ? 'Say or type a change: “actually 1500”, “paid by Deepak”' : 'Say or type it: “Pizza 900 paid by Deepak, split with me and Rahul”'}" aria-label="Describe the expense">${esc(draft.text)}</textarea>
      <div class="bar">
        <button class="btn sm" data-act="scan" ${flag('scan') ? '' : 'hidden'}>${icon('camera', 'sm')} Bill or ticket</button>
        ${flag('scan') && navigator.clipboard?.read ? `<button class="btn sm" data-act="pastePic" aria-label="Paste a copied screenshot">${icon('paste', 'sm')} Paste</button>` : ''}
        <span class="sp"><span id="applyst"></span></span>
        ${draft.text ? `<button class="icon-btn" data-act="clearSmart" aria-label="Clear">${icon('x', 'sm')}</button>` : ''}
        <button class="mic" data-act="speak" aria-label="Speak" ${flag('voice') ? '' : 'hidden'}>${icon('mic')}</button>
      </div>
      <div class="preview" id="pv"></div>
    </div>
    ${IPHONE && flag('scan') && !editing && !draft.text && !draft.scan && !st().settings.inboxOk ? `<a class="row card sc-tip" href="#/shortcut">${icon('share')}<div class="main"><div class="t">Add from a screenshot</div><div class="s" style="white-space:normal">Share it from Photos, Paytm or any app</div></div>${icon('right', 'sm')}</a>` : ''}
    <input type="file" id="file" accept="image/*,application/pdf,.pdf" hidden>
    <div id="scanbox"></div>
    <div id="kept"></div>
    ${draft.text || draft.scan || editing || !flag('scan') ? '' : `<p class="faint small" id="samplehint" style="margin:8px 4px 0">Photo, screenshot or PDF of a bill, hotel or ticket. <button class="link" style="background:none;border:0;padding:0;text-decoration:underline;cursor:pointer" data-act="sampleBill">Try a sample bill</button></p>`}`}
    <div id="form"></div>
    <div class="sticky-cta"><button class="btn primary block" id="save" style="min-height:54px;font-size:17px"></button><div id="probs" class="small neg" style="text-align:center;margin-top:6px;min-height:20px" aria-live="polite"></div><div id="twin" class="small" style="text-align:center;color:var(--warn)" aria-live="polite"></div></div>
    `,
    mount(v) {
      const ta = $('#smart', v);
      if (ta && Q.get('type')) setTimeout(() => ta.focus(), 60);
      if (ta) {
        let t;
        const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 220) + 'px'; };
        ta.addEventListener('input', grow); ta.addEventListener('focus', () => requestAnimationFrame(grow)); requestAnimationFrame(grow);
        ta.oninput = () => {
          draft.text = ta.value;
          draft.pending = true;
          clearTimeout(t);
          t = setTimeout(() => { previewTyping(); }, 120);
          clearTimeout(commitT);
          commitT = setTimeout(commitText, 2000);
          renderSave();
        };
        ta.onblur = () => setTimeout(commitText, 180); // let a tap on a chip land before the preview re-renders
        ta.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commitText(); ta.blur(); } };
        if (!draft.text && !editing && !Q.get('scan') && matchMedia('(hover:hover)').matches) ta.focus();
      }
      $('#file', v)?.addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) scanFile(f); });
      if (Q.get('shared') && !draft.scanned) { draft.scanned = 1; takeShared(); }
      if (Q.get('scan') && !draft.scanned) { draft.scanned = 1; setTimeout(() => (Q.get('scan') === 'demo' ? ACT.sampleBill() : $('#file')?.click()), 50); }
      $('#save', v).onclick = (e) => saveDraft(e.currentTarget);
      if (!draft.gid) { draft.gid = groups[0]?.id || ensureEveryday(); draft.split = { mode: 'equal', parts: equalParts(draft.gid, memberList(draft.gid)) }; if (draft.text.trim()) applyParse(); }
      renderPreview(); renderForm(); renderScan(); renderKept();
    },
  };
}

let commitT;
const parseCtx = () => ({ people: peopleFor(draft.gid ? memberList(draft.gid) : []), members: draft.gid ? memberList(draft.gid) : [st().me], me: st().me, ...familyCtx(draft.gid), owes: owesIn(draft.gid), base: draft.base });
// While typing: pills follow every keystroke, the form waits until you pause.
function previewTyping() {
  if (!draft.pending) return;
  draft.preview = draft.text.trim() ? tryOut(takeTyped) : null;
  renderPreview();
}
const takeTyped = () => { releaseTyped(); if (draft.text.trim()) applyParse(); else draft.seen = ''; };
function commitText() {
  clearTimeout(commitT);
  if (!draft?.pending) return;
  draft.pending = false;
  draft.preview = null;
  takeTyped();
  const ta = $('#smart');
  if (ta && ta.value !== draft.text) ta.value = draft.text;
  renderPreview();
  renderForm();
  const st_ = $('#applyst');
  if (st_) { st_.innerHTML = `${icon('check', 'sm')} Applied`; st_.className = 'applied'; setTimeout(() => { if (st_.isConnected) st_.innerHTML = ''; }, 1600); }
}
function bindFixNames(root) {
  $$('[data-fixname]', root).forEach((b) => (b.onclick = () => fixNameSheet(b.dataset.fixname)));
}
// "You said Hemi. Who is it?" Pick a person or type the right name; the sentence is fixed at the source.
function fixNameSheet(word) {
  const key = phon(word);
  const lev = (a, b) => { const m = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { let p = m[0]; m[0] = i; for (let j = 1; j <= b.length; j++) { const t = m[j]; m[j] = Math.min(m[j] + 1, m[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; } } return m[b.length]; };
  const ppl = peopleArr().map((p) => ({ p, d: phon(p.name.split(' ')[0]) === key ? -1 : lev(word.toLowerCase(), p.name.split(' ')[0].toLowerCase()) })).sort((a, b) => a.d - b.d).slice(0, 10);
  sheet(`<h3>You said “${esc(cap(word))}”</h3><p class="muted small" style="margin-top:-6px">Who did you mean?</p>
    <div class="chips">${ppl.map(({ p }) => `<button class="chip" data-pick="${esc(p.id === st().me ? 'me' : S.firstName(p.id))}">${av(p.id)}${esc(p.id === st().me ? 'Me' : p.name)}</button>`).join('')}</div>
    <form id="fx" style="margin-top:14px"><label class="field"><span>Or type the right name</span><input class="input" name="n" maxlength="40" value="${esc(cap(word))}" autocomplete="off"></label><button class="btn primary block">Use this name</button></form>`, (el, close) => {
    const use = (to) => {
      to = String(to).trim();
      if (!to || to.toLowerCase() === word.toLowerCase()) { close(); return; }
      draft.text = renameInText(draft.text, word, to);
      delete draft.touched.paid; delete draft.touched.split;
      const ta = $('#smart'); if (ta) ta.value = draft.text;
      draft.pending = true;
      close();
      commitText();
      toast(`“${cap(word)}” is now ${to === 'me' ? 'you' : cap(to)}`);
    };
    $$('[data-pick]', el).forEach((b) => (b.onclick = () => use(b.dataset.pick)));
    $('#fx', el).onsubmit = (e) => { e.preventDefault(); use(e.target.n.value); };
  });
}
// Only names to check: somebody new, a word matched to a name that is spelled differently, or a first name two people have.
function heardChips(heard) {
  const words = (id) => S.pname(id, false).toLowerCase().split(' ');
  // "Rahul" in a group with two of them is a guess, unless one is called just that.
  const guess = (h) => { const w = h.word.toLowerCase(), same = memberList(draft.gid).filter((id) => id !== st().me && sameSound(words(id)[0], w)); return same.length > 1 && !same.some((id) => words(id).length === 1); };
  const sure = (h) => !h.id.startsWith('new:') && h.word.split(' ').every((w) => words(h.id).some((x) => sameSound(w, x))) && !guess(h);
  heard = (heard || []).filter((h) => !sure(h));
  if (!heard.length) return '';
  return `<div class="heard"><span class="faint small">Is this right?</span>${heard.map((h) => {
    const isNew = h.id.startsWith('new:');
    const name = isNew ? null : S.pname(h.id, false);
    return `<button class="chip ${isNew ? 'new' : ''}" data-fixname="${esc(h.word)}">${avName(isNew ? h.word : name)}<span>${esc(cap(h.word))} <span class="faint">→ ${isNew ? 'new person' : esc(S.firstName(h.id))}</span></span>${icon('edit', 'sm')}</button>`;
  }).join('')}</div>`;
}
const cap = (w) => String(w).replace(/\b\p{L}/gu, (c) => c.toUpperCase());

const nextHTML = (next, ctx = parseCtx(), button = false) => (next?.length ? `<div class="ask next"><span style="flex:1">Then: ${next.map((t) => { const r = parseExpense(t, ctx), who = (o) => { const id = Object.keys(o)[0]; return id === st().me ? 'You' : r.newNames.find((n) => n.id === id)?.name || S.firstName(id); }; return r.kind === 'settle' ? esc(`${who(r.paid)} paid ${who(r.split.parts).replace('You', 'you')} ${money(r.amount)}`) : `${esc(r.desc)} ${money(r.amount)}`; }).join(', ')}</span>${button ? '<button class="btn sm" data-act="oneExpense">It is one expense</button>' : ''}</div>` : '');
// An amount next to a word the app does not know: a thing, or somebody new. Never dropped without saying so.
const unsureHTML = (list, button) => (list?.length ? `<div class="ask next"><span style="flex:1">Not counted: ${list.map(esc).join(', ')}</span>${button ? '<button class="btn sm" data-act="countToo">Add as its own</button>' : ''}</div>` : '');
// An amount that was heard but explains nothing in what will be saved.
const moneyHTML = (said, gid, where = ' below') => { const c = gcur(gid), other = otherMoney(said, c); return other ? `<div class="ask next"><span style="flex:1">You said ${other}, but this group is in ${esc(c.trim())}. Type the amount in ${esc(c.trim())}${where}.</span></div>` : ''; };
const loanHTML = (said, r, people, where = ' below') => (loanDoubt(said, r, people) ? `<div class="ask next"><span style="flex:1">Is this a loan? Check who gave the money and who owes it${where}.</span></div>` : '');
const payerHTML = (said, r, people, button) => { const p = payerDoubt(said, r, people), who = p && esc(cap(p.name)); return p ? `<div class="ask next"><span style="flex:1">Did ${who} pay?${button ? '' : ` Say “${who} paid”.`}</span>${button ? `<button class="btn sm" data-act="theyPaid">${who} paid</button>` : ''}</div>` : ''; };
const unusedIn = (r, next, unsure, ctx) => (r ? [...(r.unused || []), ...(next || []).flatMap((t) => parseExpense(t, ctx).unused)].filter((v) => !(unsure || []).some((t) => t.includes(String(v)))) : []);
const unusedHTML = (list) => (list.length ? `<div class="ask next"><span style="flex:1">Heard ${list.map((v) => money(Math.round(v * 100))).join(' and ')} too, but it is not in this expense. Add it separately.</span></div>` : '');
function renderPreview() {
  if (draft) viewCur = gcur(draft.gid);
  const pv = $('#pv');
  if (!pv) return;
  if (draft.pending && draft.preview) {
    const c = draft.preview;
    queueMicrotask(() => popPills(pv, 'draft'));
    pv.innerHTML = c.html + nextHTML(c.next) + heardChips(c.heard) + `<div class="ask"><span class="countdown"></span><span style="flex:1">Updating the form when you pause…</span><button class="btn sm" data-act="applyNow">Apply now</button></div>`;
    bindFixNames(pv);
    return;
  }
  if (!draft.text.trim() && !draft.scan && !draft.touched.amount) { pv.innerHTML = `<span class="faint small">Also works: “70-30”, “except Priya”, “Priya had 300”, “Rahul owes me 200”, “maine 500 diye”.</span>`; return; }
  const c = draftList({ jump: true });
  pv.innerHTML = c.html + nextHTML(draft.next, parseCtx(), true) + unsureHTML(draft.unsure, true) + (draft.touched.paid || draft.touched.split || draft.next?.length ? '' : loanHTML(draft.text, draft.parsed, parseCtx().people) + payerHTML(draft.text, draft.parsed, parseCtx().people, true)) + (draft.touched.amount || draft.items ? '' : moneyHTML(draft.text, draft.gid) + unusedHTML(unusedIn(draft.parsed, draft.next, draft.unsure, parseCtx()))) + heardChips(draft.parsed?.heard) + askHTML(c);
  bindFixNames(pv);
  popPills(pv, 'draft');
  $$('[data-jump]', pv).forEach((el) => (el.onclick = el.onkeydown = (e) => {
    if (e.type === 'keydown' && e.key !== 'Enter') return;
    const t = document.getElementById(el.dataset.jump);
    if (!t) return;
    t.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (t.matches('input, select')) setTimeout(() => t.focus({ preventScroll: true }), 300);
  }));
}

function renderForm() {
  if (draft) viewCur = gcur(draft.gid);
  const f = $('#form');
  if (!f) return;
  if (draft.scan?.stage === 'done') renderScan();
  const members = draftMembers();
  const total = draftAmount();
  const owed = draftOwed();
  const paid = draftPaid();
  const groups = S.groupList();
  const payer = Object.keys(draft.paid)[0];
  const sm = draft.split.mode;
  const modes = [['equal', 'Equal'], ['exact', esc(gcur(draft.gid).trim())], ['percent', '%'], ['shares', draft.trip?.kind === 'stay' ? 'Nights' : 'Shares']].concat(draft.items ? [['items', 'Items']] : []);
  const isSettle = draft.kind === 'settle';
  f.innerHTML = `
    <div class="card" style="margin-top:14px">
      <div class="amount-in"><span class="faint">${esc(gcur(draft.gid))}</span><input id="amt" inputmode="decimal" placeholder="0" value="${esc(draft.amount)}" aria-label="Amount" autocomplete="off"></div>
      ${isSettle ? '' : `<input class="input" id="desc" style="margin-top:10px" placeholder="What was it for?" value="${esc(draft.desc)}" maxlength="80" aria-label="Description">`}
      <div style="display:flex;gap:8px;margin-top:10px">
        <select class="input" id="grp" style="flex:1.4" aria-label="Group">${draft.gid ? '' : '<option value="">Pick a group</option>'}${groups.map((g) => `<option value="${g.id}" ${g.id === draft.gid ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}<option value="__new">+ New group</option></select>
        <input class="input" type="date" id="dt" style="flex:1" value="${isoDate(draft.date)}" max="${isoDate(Date.now() + 864e5 * 365)}" aria-label="Date">
      </div>
    </div>
    ${isSettle ? '' : tripHTML()}

    <h2 class="h2" id="paidhead">Paid by ${isSettle ? '' : `<button class="btn sm ghost" data-act="multiPay">${draft.multiPay ? 'One person' : 'Multiple people'}</button>`}</h2>
    ${draft.multiPay
      ? `<div class="card">${members.map((id) => `<div class="split-row">${davatar(id, 'sm')}<span class="name">${esc(dname(id))}</span><input class="input" data-pay="${id}" inputmode="decimal" placeholder="0" value="${draft.paid[id] ? draft.paid[id] / 100 : ''}" aria-label="${esc(dname(id))} paid"></div>`).join('')}
         <div data-live="paid">${LIVE.paid()}</div></div>`
      : `<div class="chips">${members.map((id) => `<button class="chip" data-payer="${id}" aria-pressed="${id === payer}">${davatar(id)}${esc(dname(id).split(' ')[0])}</button>`).join('')}<button class="chip new" data-act="addPersonDraft">${icon('plus', 'sm')} Person</button></div>`}

    ${isSettle ? `<h2 class="h2">Paid to</h2><div class="chips">${members.map((id) => `<button class="chip" data-settleto="${id}" aria-pressed="${id in draft.split.parts}">${davatar(id)}${esc(dname(id).split(' ')[0])}</button>`).join('')}</div>` : `
    <h2 class="h2" id="splithead">Split</h2>
    <div class="seg" role="tablist">${modes.map(([k, l]) => `<button role="tab" data-mode="${k}" aria-selected="${sm === k}">${l}</button>`).join('')}</div>
    <div class="card" style="margin-top:10px">
      ${sm === 'items' ? itemsHTML([...new Set([...draftUnits(), ...(draft.items || []).flatMap((i) => i.who)])]) : draftUnits().map((id) => {
        const v = draft.split.parts[id];
        const share = owed[id] || 0;
        if (sm === 'equal') return `<div class="split-row"><button class="check" role="checkbox" data-eq="${id}" aria-checked="${!!v}" aria-label="${esc(uname(id))}">${icon('check')}</button>${davatar(id, 'sm')}<span class="name">${esc(uname(id))}${v > 1 ? ` <span class="tag">× ${v}</span>` : ''}</span><span class="calc">${v ? money(share) : ''}</span></div>`;
        const shown = sm === 'exact' ? (v ? v / 100 : '') : v ?? '';
        return `<div class="split-row">${davatar(id, 'sm')}<span class="name">${esc(uname(id))}</span>${sm !== 'exact' ? `<span class="calc">${share ? money(share) : ''}</span>` : ''}<input class="input" data-part="${id}" inputmode="decimal" placeholder="0" value="${shown}" aria-label="${esc(uname(id))} ${sm}"></div>`;
      }).join('')}
      ${sm === 'equal' ? `<div class="btns" style="margin-top:6px"><button class="btn sm ghost" data-act="eqAll">Everyone</button><button class="btn sm ghost" data-act="eqNone">Nobody</button><button class="btn sm ghost" data-act="addPersonDraft">${icon('plus', 'sm')} Person</button></div>` : ''}
      ${sm === 'exact' || sm === 'percent' ? `<div data-live="split">${LIVE.split()}</div>` : ''}
    </div>
    <details class="more" ${draft.more ?? !flag('shortForm') ? 'open' : ''}><summary>More <span class="faint">${esc([CAT_NAMES[draft.category], draft.repeat ? (draft.repeat === 'month' ? 'monthly' : 'weekly') : '', draft.note ? 'note' : ''].filter(Boolean).join(' · '))}</span></summary>
      <div class="hints" style="padding-top:12px">${[draft.category, ...Object.keys(CATEGORIES).concat('general').filter((c) => c !== draft.category)].map((c) => `<button class="chip plain" data-cat="${c}" aria-pressed="${draft.category === c}" style="flex:none">${catIcon(c)} ${CAT_NAMES[c]}</button>`).join('')}</div>
      ${draft.repeatOf ? '' : `<div class="seg" style="margin-top:10px" role="tablist" aria-label="Repeat">${[[null, 'Once'], ['week', 'Weekly'], ['month', 'Monthly']].map(([k, l]) => `<button role="tab" data-rep="${k || ''}" aria-selected="${(draft.repeat || null) === k}">${k ? icon('repeat', 'sm') + ' ' : ''}${l}</button>`).join('')}</div>`}
      <label class="field" style="margin-top:14px"><span>Note</span><input class="input" id="note" maxlength="200" value="${esc(draft.note)}" placeholder="Anything to remember"></label></details>`}`;
  bindForm(f);
  if (draft.trip) bindTrip(f);
  const more = $('details.more', f);
  if (more) more.ontoggle = () => { if (draft) draft.more = more.open; };
  renderSave();
}

// The lines that follow what is typed. They change in place: drawing the form again would throw away the box being tapped next.
const LIVE = {
  stay: () => {
    const t = draft.trip, n = nightsOf(t);
    if (t.in && t.out && t.out <= t.in) return '<p class="small neg" style="margin:8px 2px 0">Check-out must be after check-in.</p>';
    return n > 0 && t.out > t.in ? `<div class="note" style="margin-top:10px;align-items:center"><span style="flex:1">${n} night${n === 1 ? '' : 's'}${draftAmount() ? ` · ${money(Math.round(draftAmount() / n))} a night` : ''}</span>${n > 1 && draft.split.mode !== 'shares' ? '<button class="btn sm" data-act="byNights">Someone stayed less?</button>' : ''}</div>` : '';
  },
  paid: () => {
    const left = draftAmount() - sumVals(draftPaid());
    return `<div class="note ${left ? 'warn' : 'ok'}" style="margin-top:8px">${left ? `${money(Math.abs(left))} ${left > 0 ? 'left' : 'over'}` : 'Adds up'}</div>`;
  },
  split: () => {
    if (draft.split.mode === 'percent') {
      const s = Object.values(draft.split.parts).reduce((a, b) => a + (+b || 0), 0);
      return `<div class="note ${Math.abs(s - 100) < 0.01 ? 'ok' : 'warn'}" style="margin-top:8px">${+s.toFixed(2)}% of 100%</div>`;
    }
    if (!draftAmount()) return '';
    const left = draftAmount() - sumVals(draftOwed());
    return `<div class="note ${left === 0 ? 'ok' : 'warn'}" style="margin-top:8px">${left === 0 ? 'Adds up' : left > 0 ? `${money(left)} left <button class="btn sm" data-act="fillRest" style="margin-left:auto">Split rest equally</button>` : `${money(-left)} over`}</div>`;
  },
  items: () => {
    const extras = draftAmount() - draft.items.reduce((s, i) => s + i.amount, 0);
    return `${extras ? `<div class="note" style="margin-top:8px">${extras > 0 ? 'Tax, service & extras' : 'Discount'} ${money(Math.abs(extras))} is shared in proportion to what each person had.</div>` : ''}
    <div style="margin-top:10px">${Object.entries(draftOwed()).map(([id, a]) => `<div class="split-row" style="padding:4px 0">${davatar(id, 'sm')}<span class="name">${esc(uname(id))}</span><b class="num">${money(a)}</b></div>`).join('')}</div>`;
  },
};
function itemsHTML(members) {
  return `<input class="input" id="whohad" placeholder="Who had what? “pizza Deepak, beer me and Rahul, rest everyone”" style="margin-bottom:8px" autocomplete="off">
    ${draft.items.map((it, i) => `<div class="item-row${it.unread ? ' unread' : ''}"><div class="top2"><input class="input" data-iname="${i}" value="${esc(it.name)}" aria-label="Item name"><input class="input amt" data-iamt="${i}" inputmode="decimal" value="${it.amount / 100}" aria-label="Item price"><button class="icon-btn" data-idel="${i}" aria-label="Remove item">${icon('x', 'sm')}</button></div>
      <div class="chips">${members.map((id) => `<button class="chip" data-iwho="${i}" data-id="${id}" aria-pressed="${it.who.includes(id)}">${davatar(id)}${esc(uname(id) === dname(id) ? dname(id).split(' ')[0] : uname(id))}</button>`).join('')}</div></div>`).join('')}
    <button class="btn sm ghost" data-act="addItem" style="margin-top:8px">${icon('plus', 'sm')} Item</button>
    <div data-live="items">${LIVE.items()}</div>`;
}

function bindForm(f) {
  const rerender = () => { renderPreview(); renderForm(); };
  const amt = $('#amt', f);
  amt.oninput = () => {
    draft.amount = amt.value.replace(/[^\d.]/g, ''); draft.touched.amount = 1;
    const r = draft.parsed; // "Rahul and Priya paid", then the amount typed by hand: shared between them
    if (r && r.amount == null && r.payers?.length > 1 && !draft.touched.paid) {
      draft.paid = paidWith(r, draft.text);
      $$('[data-pay]', f).forEach((i) => { i.value = draft.paid[i.dataset.pay] ? draft.paid[i.dataset.pay] / 100 : ''; });
    }
    softUpdate();
  };
  const desc = $('#desc', f);
  if (desc) desc.oninput = () => {
    draft.desc = desc.value; draft.touched.desc = 1;
    if (!draft.touched.category) { draft.category = myCat(draft.desc) || categoryOf(draft.desc); $$('[data-cat]', f).forEach((x) => x.setAttribute('aria-pressed', x.dataset.cat === draft.category)); }
    renderSave();
  };
  $('#note', f)?.addEventListener('input', (e) => (draft.note = e.target.value));
  $('#dt', f).onchange = (e) => { if (e.target.value) { draft.date = new Date(e.target.value + 'T12:00:00').getTime(); draft.touched.date = 1; renderPreview(); } };
  $('#grp', f).onchange = (e) => {
    if (e.target.value === '__new') { e.target.value = draft.gid || ''; newGroupSheet((gid) => { switchGroup(gid); }); return; }
    switchGroup(e.target.value);
  };
  $$('[data-rep]', f).forEach((b) => (b.onclick = () => { draft.repeat = b.dataset.rep || null; draft.touched.repeat = 1; renderForm(); renderPreview(); }));
  $$('[data-cat]', f).forEach((b) => (b.onclick = () => { draft.category = b.dataset.cat; draft.touched.category = 1; draft.pickedCat = 1; $$('[data-cat]', f).forEach((x) => x.setAttribute('aria-pressed', x === b)); }));
  $$('[data-payer]', f).forEach((b) => (b.onclick = () => { draft.paid = { [b.dataset.payer]: 0 }; draft.touched.paid = 1; buzz(); rerender(); }));
  $$('[data-pay]', f).forEach((i) => (i.oninput = () => { draft.paid[i.dataset.pay] = readAmount(i.value); draft.touched.paid = 1; softUpdate(); }));
  $$('[data-settleto]', f).forEach((b) => (b.onclick = () => { draft.split = { mode: 'exact', parts: { [b.dataset.settleto]: draftAmount() } }; rerender(); }));
  $$('[data-mode]', f).forEach((b) => (b.onclick = () => {
    const m = b.dataset.mode;
    if (m === draft.split.mode) return;
    const owedNow = draftOwed();
    const ids = Object.keys(owedNow).length ? Object.keys(owedNow) : draftUnits();
    const total = draftAmount();
    if (m === 'equal') draft.split = { mode: 'equal', parts: equalParts(draft.gid, ids) };
    else if (m === 'exact') draft.split = { mode: 'exact', parts: { ...owedNow } };
    else if (m === 'percent') draft.split = { mode: 'percent', parts: Object.fromEntries(ids.map((id) => [id, total ? +((owedNow[id] / total) * 100).toFixed(2) : +(100 / ids.length).toFixed(2)])) };
    else if (m === 'shares') draft.split = { mode: 'shares', parts: Object.fromEntries(ids.map((id) => [id, (nightsOf(draft.trip) || 1) * countsAs(draft.gid, id)])) };
    else if (m === 'items') draft.split = { mode: 'items', parts: {} };
    draft.touched.split = 1;
    rerender();
  }));
  $$('[data-eq]', f).forEach((b) => (b.onclick = () => { const id = b.dataset.eq; draft.split.parts[id] = draft.split.parts[id] ? 0 : countsAs(draft.gid, id); draft.touched.split = 1; buzz(); rerender(); }));
  $$('[data-part]', f).forEach((i) => {
    i.oninput = () => { draft.split.parts[i.dataset.part] = draft.split.mode === 'exact' ? readAmount(i.value) : parseFloat(i.value) || 0; draft.touched.split = 1; softUpdate(); };
  });
  // items
  const wh = $('#whohad', f);
  if (wh) wh.onchange = () => tellBill(wh.value);
  $$('[data-iname]', f).forEach((i) => (i.oninput = () => (draft.items[+i.dataset.iname].name = i.value)));
  $$('[data-iamt]', f).forEach((i) => { i.oninput = () => { draft.items[+i.dataset.iamt].amount = readAmount(i.value); softUpdate(); }; });
  $$('[data-idel]', f).forEach((b) => (b.onclick = () => { draft.items.splice(+b.dataset.idel, 1); rerender(); }));
  $$('[data-iwho]', f).forEach((b) => (b.onclick = () => { const it = draft.items[+b.dataset.iwho]; const id = b.dataset.id; it.who = it.who.includes(id) ? it.who.filter((x) => x !== id) : [...it.who, id]; it.set = true; buzz(); rerender(); }));
}
function softUpdate() {
  // update computed bits without stealing focus from the input being typed in
  const owed = draftOwed();
  $$('.split-row').forEach((r) => {
    const id = r.querySelector('[data-eq],[data-part]')?.dataset.eq || r.querySelector('[data-part]')?.dataset.part;
    const c = r.querySelector('.calc');
    if (id && c) c.textContent = owed[id] ? money(owed[id]) : '';
  });
  $$('[data-live]').forEach((x) => { x.innerHTML = LIVE[x.dataset.live](); });
  renderPreview();
  renderSave();
}
function switchGroup(gid) {
  draft.gid = gid;
  st().lastGroup = gid;
  const ms = draft.had = memberList(gid);
  if (!draft.touched.split) draft.split = { mode: 'equal', parts: equalParts(draft.gid, ms) };
  if (draft.text.trim()) applyParse();
  if (draft.items) draft.items.forEach((it) => (it.who = it.who.length ? it.who : ms));
  renderPreview(); renderForm(); renderScan();
}
// An unsaved new expense survives a reload or the phone closing the app (a day at most).
// `pic` says its bill photo is stored, under the receipt id 'draft'.
const DRAFT = 'hisaab:draft';
function keepDraft() {
  if (!draft || draft.id) return;
  const { scan, receiptBlob, pending, ...rest } = draft;
  try { if (draft.pic || draft.text.trim() || draftAmount() || draft.desc.trim()) localStorage.setItem(DRAFT, JSON.stringify({ at: Date.now(), d: rest })); else localStorage.removeItem(DRAFT); } catch {}
}
const dropDraft = () => { try { localStorage.removeItem(DRAFT); } catch {} S.dropReceipt('draft').catch(() => {}); };
function restoreDraft() {
  let k; try { k = JSON.parse(localStorage.getItem(DRAFT)); } catch {}
  const g = k && st().groups[k.d?.gid];
  if (!g || g.deleted || g.archived || Date.now() - k.at > 864e5 || (Q.get('g') && Q.get('g') !== k.d.gid)) return;
  draft = { ...draft, ...k.d };
  const mine = draft;
  if (mine.pic) S.getReceipt('draft').then((b) => {
    if (!b || draft !== mine || mine.receiptBlob) return;
    mine.receiptBlob = b;
    mine.scan = { url: URL.createObjectURL(b), file: b, ...(draftAmount() ? { stage: 'kept' } : { stage: 'error', again: 'Read it', err: 'The bill was not read yet.' }) };
    renderScan();
  }).catch(() => {});
  setTimeout(() => toast('Your unsaved expense is back', { action: 'Discard', onAction: () => ACT.clearSmart() }), 300);
}
// Naming someone who was removed brings them back into the group, so say it before saving.
const canAddBack = (gid) => !st().groups[gid]?.live?.key || isAdmin(gid);
function backHTML() {
  const g = st().groups[draft.gid], was = draft.id ? st().expenses[draft.id] : null;
  const ids = [...new Set([...Object.keys(draftPaid()), ...Object.keys(draftOwed())])].filter((id) => (g?.removed || []).includes(id) && !(was && (id in was.paid || id in was.owed)));
  if (!ids.length || draft.kind === 'settle') return '';
  const names = ids.map((id) => esc(S.firstName(id))).join(' and '), one = ids.length === 1;
  return `<div>${names} ${one ? 'was' : 'were'} removed from this group. ${canAddBack(draft.gid) ? 'Saving adds them back.' : 'They stay removed; only an admin can add them back.'}</div>`;
}
function renderSave() {
  if (draft) viewCur = gcur(draft.gid);
  if ($('#save')) keepDraft();
  if ($('#twin')) { const e = twin(); $('#twin').innerHTML = e ? `Already added? ${esc(S.firstName(e.by || st().me))} added <a class="link" href="#/e/${e.id}">${esc(e.desc)}</a> for the same amount.` : ''; }
  if ($('#twin')) $('#twin').insertAdjacentHTML('beforeend', backHTML());
  const b = $('#save');
  if (!b) return;
  if (draft.pending) { b.innerHTML = `${icon('check', 'sm')} Apply changes`; b.disabled = false; $('#probs').textContent = ''; return; }
  const p = draftProblems();
  const total = draftAmount();
  b.innerHTML = `${icon('check', 'sm')} ${draft.id ? 'Save changes' : 'Add'} ${total ? money(total) : ''}`;
  b.disabled = p.length > 0;
  $('#probs').textContent = p[0] || '';
}

function renderScan() {
  if (draft) viewCur = gcur(draft.gid);
  const box = $('#scanbox');
  if (!box || !draft.scan) { if (box) box.innerHTML = ''; return; }
  const s = draft.scan;
  box.innerHTML = `<div class="card" style="margin-top:12px">
    ${s.url ? `<img class="receipt-img${s.travel ? ' small' : ''}" src="${s.url}" alt="Bill photo">` : ''}
    ${draft.receiptBlob ? (keepsFiles(draft.gid) ? `<label class="split-row" style="border:0;padding-bottom:0"><input type="checkbox" id="keepf" ${draft.keepFile === false ? '' : 'checked'} style="width:20px;height:20px;accent-color:var(--accent)"><span class="name">Keep this file with the expense${s.pages > s.keep ? ` <span class="faint small">(first ${s.keep} pages)</span>` : ''}</span></label>` : '<p class="faint small" style="margin:10px 4px 0">This group does not save files, so this one is not kept.</p>') : ''}
    ${s.stage === 'reading' ? `<div style="margin-top:12px"><div class="small muted" style="display:flex;justify-content:space-between"><span>${s.p < 0.05 ? 'Loading the reader (first time takes a few seconds)…' : 'Reading…'}</span><span class="num">${Math.round(s.p * 100)}%</span></div><div class="progress" style="margin-top:6px"><i style="width:${Math.max(4, s.p * 100)}%"></i></div><div class="sk" style="height:14px;margin-top:12px;width:70%"></div><div class="sk" style="height:14px;margin-top:8px;width:50%"></div></div>` : ''}
    ${s.stage === 'done' ? scanPills(s) : ''}
    ${s.stage === 'reading' && s.slow ? `<div class="note warn" style="margin-top:10px"><span style="flex:1">Slow internet. Wait, or stop and type the bill.</span><button class="btn sm" data-act="scanStop">Stop</button></div>` : ''}
    ${s.stage === 'error' ? `<div class="note warn" style="margin-top:10px"><span style="flex:1">${esc(s.err)}</span>${s.again ? `<button class="btn sm" data-act="scanAgain">${s.again === true ? 'Try again' : s.again}</button>` : ''}</div>` : ''}
  </div>`;
  const keep = $('#keepf', box);
  if (keep) keep.onchange = () => { draft.keepFile = keep.checked; keepDraft(); };
}
// Group setting: keep the photo or file an expense was added from. On unless an admin turned it off; files already kept stay.
const keepsFiles = (gid) => st().groups[gid]?.files !== false;
/** On the edit page: the file this expense has, and a way to take it off. */
function renderKept() {
  const box = $('#kept');
  if (!box) return;
  box.innerHTML = !draft?.receiptId ? '' : `<div class="note" style="margin-top:12px;align-items:center">${icon('camera', 'sm')}<span style="flex:1">${draft.fileOff ? 'The bill file is removed when you save.' : 'A bill file is kept with this expense.'}</span><button class="btn sm" data-act="fileOff">${draft.fileOff ? 'Keep it' : 'Remove file'}</button></div>`;
}
// What the scanner got, as the same green / yellow / red pills the voice checklist uses.
function scanPills(s) {
  if (s.travel) {
    const need = !draftAmount() ? 'The price was not found. Type the amount.' : `Check the details below, then tap ${saveName()}.`;
    return `<div class="ask ${draftAmount() ? 'done' : ''}">${icon(draftAmount() ? 'check' : 'sparkle', 'sm')}<span>${draft.trip?.kind === 'stay' ? 'Hotel' : tripName(draft.trip)} found. ${s.names ? `Split between the ${s.names === 1 ? 'person' : `${s.names} people`} named on the ticket. ` : ''}${need}</span></div>`;
  }
  if (s.payment) return `<div class="ask ${s.totalRead ? 'done' : ''}">${icon(s.totalRead ? 'check' : 'sparkle', 'sm')}<span>${s.totalRead ? `Payment of ${money(s.total)} found. Check who shares it, then tap ${saveName()}.` : s.total ? `Payment found. Is ${money(s.total)} right? Check the amount.` : 'Payment found, but not the amount. Type it.'}</span></div>`;
  const items = draft.items || [];
  const setN = items.filter((i) => i.set).length;
  const off = Math.abs(s.diff || 0);
  const pl = (st_, label, v) => `<span class="pl ${st_}"><span>${label}</span>${v ? ` <b>${v}</b>` : ''}</span>`;
  const pills = [
    pl(s.count ? 'ok' : 'bad', 'Items', s.count ? String(s.count) : 'none read'),
    pl(s.totalRead ? 'ok' : 'as', 'Bill total', s.total ? money(s.total) + (s.totalRead ? '' : '?') : 'not found'),
    s.unread ? pl('as', 'Unreadable line', money(s.unread)) : s.totalRead ? pl(off <= 100 ? 'ok' : 'as', 'Adds up', off <= 100 ? 'yes' : `${money(off)} ${s.diff > 0 ? 'missing' : 'extra'}`) : '',
    s.extras ? pl('ok', 'Tax & extras', money(s.extras)) : '',
    pl(s.date ? 'ok' : 'as', 'Date', s.date ? fmtDate(s.date) : 'today?'),
    items.length ? pl(setN === items.length ? 'ok' : 'as', 'Who had what', `${setN}/${items.length}`) : '',
  ].join('');
  const ask = !s.count ? 'Could not read items. Type the total above and split normally.'
    : s.unread ? `One line could not be read (${money(s.unread)}). It is added as “Unreadable item”: rename it from the bill and pick who had it.`
    : off > 100 && s.totalRead ? `Items and tax come to ${money(s.total - s.diff)}, the bill says ${money(s.total)}. Check a price below; the gap is shared like tax if left.`
    : setN < items.length ? 'Tap names on each item, or tap the mic and say “pizza Deepak, beer me and Rahul, rest everyone”.'
    : null;
  return `<div class="pills" style="margin-top:12px">${pills}</div>${ask ? `<div class="ask">${icon('sparkle', 'sm')}<span>${esc(ask)}</span></div>` : `<div class="ask done">${icon('check', 'sm')}<span>Bill is ready. Tap ${saveName()}.</span></div>`}`;
}
const isBillFile = (f) => /^image\//.test(f.type) || f.type === 'application/pdf' || /\.pdf$/i.test(f.name || '');
const titleCase = (t) => t.replace(/\b\w+/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase());
async function scanFile(file) {
  if (!isBillFile(file)) { toast('Pick a photo, screenshot or PDF'); return; }
  const mine = draft; // the screen may move on to another expense while this one is read
  const { readFile, parseReceipt, parsePayment, KEEP_PAGES } = await import('./receipt.js');
  const run = (mine.scanRun = {}), current = () => draft === mine && mine.scanRun === run; // Stop and Try again leave older runs behind
  const show = (blob) => {
    mine.receiptBlob = blob; mine.scan.url = URL.createObjectURL(blob);
    if (mine.id) return;
    mine.pic = false;
    S.putReceipt('draft', blob).then(() => { if (draft === mine && mine.receiptBlob === blob) { mine.pic = true; keepDraft(); } }).catch(() => {});
  };
  $('#samplehint')?.remove();
  mine.scan = { stage: 'reading', p: 0, file };
  renderScan();
  const slow = setTimeout(() => { if (current() && mine.scan.p < 0.05) { mine.scan.slow = true; renderScan(); } }, 10000);
  let last = 0;
  try {
    const { text, image, pages } = await readFile(file, (p) => { if (mine.scanRun !== run) return; mine.scan.p = p; if (p >= 0.05) mine.scan.slow = false; if (draft === mine && Date.now() - last > 150) { last = Date.now(); renderScan(); } }, (b) => { if (mine.scanRun !== run) return; show(b); if (draft === mine) renderScan(); });
    if (!current()) return;
    if (!mine.scan.url) show(image);
    Object.assign(mine.scan, { pages, keep: KEEP_PAGES });
    const travel = flag('bookings') ? readTravel(text) : null;
    if (travel) fillTravel(travel, text, parseReceipt(text)); else fillBill(parsePayment(text) || parseReceipt(text));
  } catch (e) {
    if (mine.scanRun !== run) return;
    mine.scan = { ...mine.scan, stage: 'error', err: e.message || 'Scan failed. Enter the amount by hand.', again: !!e.retry };
  } finally { clearTimeout(slow); }
  if (current()) { renderScan(); renderPreview(); renderForm(); }
}
function fillBill(r) {
  if (!draft.id) draft.trip = null; // a ticket picked before this bill no longer counts
  // What an earlier file filled in goes with it.
  if (draft.fileDesc && draft.desc === draft.fileDesc && !draft.touched.desc) draft.desc = '';
  if (draft.fileCat && draft.category === draft.fileCat && !draft.pickedCat) { draft.category = 'general'; delete draft.touched.category; }
  const ms = draftUnits();
  draft.items = r.items.map((it) => ({ ...it, who: [...ms] }));
  if (r.total && !draft.touched.amount) { draft.amount = String(r.total / 100); draft.base = r.total / 100; }
  if (!draft.touched.desc) draft.desc = draft.desc || (r.merchant ? titleCase(r.merchant) : r.payment ? 'Payment' : 'Bill');
  draft.fileDesc = draft.desc;
  draft.fileCat = myCat(draft.desc) || billCategory(draft.desc, r.items.map((i) => i.name));
  if (!draft.touched.category && draft.category === 'general') draft.category = draft.fileCat;
  if (r.date && !draft.touched.date) { draft.date = r.date; draft.touched.date = 1; }
  draft.split = r.items.length ? { mode: 'items', parts: {} } : draft.split;
  track(r.items.length ? 'scan_ok' : 'scan_empty');
  draft.scan = { ...draft.scan, stage: 'done', count: r.items.filter((i) => !i.unread).length, total: r.total, totalRead: r.totalRead, diff: r.diff, date: r.date, extras: r.extraSum, unread: r.unread, payment: r.payment };
  if (!r.items.length && !r.payment) draft.scan = { ...draft.scan, stage: 'error', err: 'Could not read items. Enter the total above and split normally.' };
}
function fillTravel(t, text, bill) {
  draft.trip = t.trip;
  if (t.total && !draft.touched.amount) { draft.amount = String(t.total / 100); draft.base = t.total / 100; }
  if (!draft.touched.desc) draft.desc = t.desc || (t.trip.kind === 'stay' ? 'Hotel' : 'Flight');
  draft.fileDesc = draft.desc;
  if (!draft.touched.category) { draft.category = draft.fileCat = 'travel'; draft.touched.category = 1; }
  // The expense is dated when it was paid; the travel dates live in the details.
  if (t.booked && t.booked <= Date.now() && !draft.touched.date) { draft.date = t.booked; draft.touched.date = 1; }
  // Names on a ticket say who flew.
  const onIt = t.trip.kind === 'flight' && !draft.touched.split ? draftMembers().filter((id) => { const n = S.pname(id, false).split(' ')[0]; return n.length > 2 && new RegExp(`(^|[^a-z])${n.replace(/[^\w]/g, '.')}([^a-z]|$)`, 'i').test(text); }) : [];
  if (onIt.length) { draft.split = { mode: 'equal', parts: equalParts(draft.gid, onIt) }; draft.touched.split = 1; }
  // A hotel bill that adds up can also be split by its lines.
  if (t.trip.kind === 'stay' && bill.items.length > 1 && Math.abs(bill.diff) <= 100) draft.items = bill.items.map((it) => ({ ...it, who: draftUnits() }));
  draft.scan = { ...draft.scan, stage: 'done', travel: true, names: onIt.length };
  track('scan_' + t.trip.kind);
}
const tripIcon = (t) => icon(t.kind === 'stay' ? 'bed' : t.by ? 'train' : 'plane');
const expIcon = (e) => (e.trip ? tripIcon(e.trip) : catIcon(e.category));
// The flight or stay behind an expense: every guess is an ordinary field.
const isoTime = (ts) => { const d = new Date(ts); return `${isoDate(ts)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
function tripHTML() {
  const t = draft.trip;
  if (!t || !flag('bookings')) return '';
  const f = (label, input, flex = 1) => `<label class="field" style="flex:${flex};min-width:0;margin:0"><span>${label}</span>${input}</label>`;
  const row = (x) => `<div style="display:flex;gap:8px;margin-top:10px">${x}</div>`;
  return `<div class="card" id="tripcard" style="margin-top:12px"><div style="display:flex;align-items:center;gap:8px"><b style="flex:1">${tripName(t)} details</b><button class="btn sm ghost" data-act="dropTrip">Remove</button></div>
    ${t.kind === 'stay'
      ? row(f('Check-in', `<input class="input" type="date" data-trip="in" value="${t.in ? isoDate(t.in) : ''}">`) + f('Check-out', `<input class="input" type="date" data-trip="out" value="${t.out ? isoDate(t.out) : ''}">`))
        + `<div data-live="stay">${LIVE.stay()}</div>`
      : t.legs.map((l, i) => row(f('From', `<input class="input" data-leg="${i}" data-k="from" maxlength="24" value="${esc(cityOf(l.from))}">`) + f('To', `<input class="input" data-leg="${i}" data-k="to" maxlength="24" value="${esc(cityOf(l.to))}">`))
        + row(f(t.by ? 'Number' : 'Flight', `<input class="input" data-leg="${i}" data-k="no" maxlength="10" value="${esc(l.no)}">`) + f('Leaves', `<input class="input" type="datetime-local" data-leg="${i}" data-k="dep" value="${l.dep ? isoTime(l.dep) : ''}">`, 2))).join('<hr class="thin">')}
    ${row(f(t.kind === 'stay' ? 'Booking number' : 'PNR', `<input class="input" data-trip="ref" maxlength="20" autocapitalize="characters" spellcheck="false" value="${esc(t.ref)}">`))}
    ${st().groups[draft.gid]?.live?.key ? `<p class="faint small" style="margin:8px 2px 0">Everyone in this live group can see these details and the picture.</p>` : ''}</div>`;
}
function bindTrip(f) {
  const t = draft.trip;
  const noon = (v) => (v ? new Date(v + 'T12:00:00').getTime() : null);
  $$('[data-trip]', f).forEach((i) => (i.onchange = () => { const k = i.dataset.trip; t[k] = k === 'ref' ? i.value.trim().toUpperCase() : noon(i.value); softUpdate(); }));
  $$('[data-leg]', f).forEach((i) => (i.onchange = () => { const l = t.legs[+i.dataset.leg], k = i.dataset.k; if (k === 'dep') { l.dep = i.value ? new Date(i.value).getTime() : null; l.timed = !!i.value; } else l[k] = i.value.trim(); renderSave(); }));
}
const span = (a, b) => { const x = new Date(a), y = new Date(b); return x.getMonth() === y.getMonth() ? `${x.getDate()} to ${y.getDate()} ${MON[y.getMonth()]}` : `${x.getDate()} ${MON[x.getMonth()]} to ${y.getDate()} ${MON[y.getMonth()]}`; };
const legWhen = (l) => (l.dep ? new Date(l.dep).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', ...(l.timed ? { hour: 'numeric', minute: '2-digit' } : {}) }) : 'date not set');
const stayWhen = (t) => (t.in && t.out ? `${span(t.in, t.out)} · ${nightsOf(t)} night${nightsOf(t) === 1 ? '' : 's'}` : t.in ? `from ${fmtDate(t.in)}` : 'dates not set');
const legName = (l) => `${cityOf(l.from)} to ${cityOf(l.to)}`;
// Flights and stays still ahead, on top of the group.
function comingHTML(gid) {
  if (!flag('bookings')) return '';
  const g = st().groups[gid], up = comingUp(S.groupExpenses(gid));
  if (!up.length) return '';
  const from = up[0].at, to = Math.max(...up.map((u) => u.e.trip.out || u.at));
  const offer = !g.start && isAdmin(gid) && to - from >= 864e5;
  return `<div class="card" style="margin-top:14px;padding:12px 14px"><b class="small" style="font-weight:700">Coming up</b>
    ${up.slice(0, 3).map((u) => `<a class="row" style="min-height:52px;padding:8px 0" href="#/e/${u.e.id}"><span class="cat">${tripIcon(u.e.trip)}</span><div class="main"><div class="t">${esc(u.leg ? legName(u.leg) : u.e.desc)}</div><div class="s">${esc(u.leg ? [legWhen(u.leg), u.leg.no].filter(Boolean).join(' · ') : stayWhen(u.e.trip))}</div></div></a>`).join('')}
    ${up.length > 3 ? `<p class="faint small" style="margin:4px 0 0">and ${up.length - 3} more later</p>` : ''}
    ${offer ? `<button class="btn sm" style="margin-top:8px" data-act="tripDates" data-g="${gid}" data-from="${from}" data-to="${to}">Use ${span(from, to)} as trip dates</button>` : ''}</div>`;
}
// The trip fund on the Balances tab. A fund that exists always shows; the switch only hides starting one.
function fundHTML(gid) {
  const f = fundStatus(S.groupExpenses(gid).map(S.folded));
  const start = (label) => `<button class="${f ? 'btn sm' : 'btn block'}" style="margin-top:12px" data-act="fund" data-g="${gid}">${label}</button>`;
  if (!f) return flag('fund') && memberList(gid).length > 1 ? start('Start a trip fund') : '';
  if (!Object.values(S.groupBalances(gid)).some(Boolean) && f.spent) return flag('fund') ? start('Collect again') : ''; // spent and settled: finished
  const who = f.holder === st().me ? 'you' : S.firstName(f.holder);
  const none = partiesOf(gid).filter((id) => !f.got[id]);
  return `<h2 class="h2">Trip fund</h2><div class="card" id="fundcard"><div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline"><b>${f.left >= 0 ? `${money(f.left)} left` : `<span class="neg">${money(-f.left)} over</span>`}</b><span class="muted small">with ${esc(who)}</span></div>
    <div class="progress" style="margin-top:8px"><i style="width:${Math.min(100, Math.max(0, (f.spent / f.total) * 100))}%"></i></div>
    <p class="muted small" style="margin:8px 0 0">${money(f.total)} collected, ${money(f.spent)} used. Whatever ${esc(who)} ${who === 'you' ? 'pay' : 'pays'} comes out of it. The payments below return the rest.</p>
    ${none.length ? `<p class="small" style="margin:8px 0 0;color:var(--warn)">Not given yet: ${none.map((id) => esc(S.firstName(id))).join(', ')}</p>` : ''}
    ${flag('fund') ? start('Collect more') : ''}</div>`;
}
// One quiet line: the person furthest behind pays next.
function turnHTML(gid) {
  if (!flag('nextPayer')) return '';
  const b = S.groupBalances(gid), here = partiesOf(gid);
  const low = here.filter((id) => (b[id] || 0) < 0).sort((x, y) => b[x] - b[y])[0];
  return low && here.length > 1 ? `<p class="faint small" style="margin:8px 4px 0">${low === st().me ? 'Your turn to pay next' : `${esc(S.firstName(low))}'s turn to pay next`}, ${money(-b[low])} behind.</p>` : '';
}
// Same group, same amount, within a day: two friends often add one dinner twice.
function twin() {
  if (!flag('dupCheck') || !draft || draft.id || !draft.gid || draft.kind === 'settle') return null;
  const total = draftAmount();
  return total ? S.groupExpenses(draft.gid).find((e) => e.kind !== 'settle' && !e.repeatOf && e.amount === total && Math.abs(e.date - draft.date) < 36 * 36e5) : null;
}

// Undo of an expense just added: also the copies it filled in, and the people who came with it unless something else uses them.
function undoAdd(id, gid, joined, knew) {
  for (const e of Object.values(st().expenses)) if ((e.id === id || e.repeatOf === id) && !e.deleted) S.softDelete(e.id);
  const inForm = draft ? [...Object.keys(draft.paid), ...Object.keys(draft.split.parts)] : [];
  for (const p of joined) {
    if (inForm.includes(p) || !isAdmin(gid) || S.groupExpenses(gid).some((e) => p in e.paid || p in e.owed)) continue;
    dropMember(gid, p);
    if (!knew.has(p)) Object.assign(st().people[p], { deleted: true, updatedAt: Date.now() });
  }
  S.save();
}

// While an expense is saved, and until the next page is drawn, the form takes no taps.
const hold = (on) => { const v = $('#view'); v.inert = on; v.style.pointerEvents = on ? 'none' : ''; };
async function saveDraft(btn) {
  if (draft.pending) { commitText(); return; }
  if (draftProblems().length || btn.classList.contains('busy')) return;
  hold(true);
  await busy(btn, async () => {
    const total = draftAmount();
    // create new people the parser found, and add everyone involved to the group
    const map = {}, knew = new Set(Object.keys(st().people)), before = memberList(draft.gid);
    for (const n of draft.newPeople) map[n.id] = S.addPerson(n.name);
    const fix = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [map[k] || k, v]));
    const paid = fix(draftPaid());
    const owed = fix(draftOwed());
    const g = st().groups[draft.gid];
    // Someone removed from the group stays removed when an old expense of theirs is edited.
    const was = draft.id ? st().expenses[draft.id] : null;
    for (const id of new Set([...Object.keys(paid), ...Object.keys(owed)])) if ((!was || !(id in was.paid || id in was.owed)) && ((canAddBack(g.id) && draft.kind !== 'settle') || !(g.removed || []).includes(id))) S.addMember(g.id, id);
    const had = draft.receiptId || null;
    let receiptId = draft.fileOff ? null : had, noPhoto = '', sent;
    if (draft.receiptBlob && draft.keepFile !== false && keepsFiles(draft.gid)) {
      const rid = S.uid();
      try { await S.putReceipt(rid, draft.receiptBlob); receiptId = sent = rid; }
      catch { noPhoto = `. The ${receiptId ? 'new ' : ''}photo could not be stored, the phone may be full`; }
    }
    const split = draft.kind === 'settle' ? { mode: 'exact', parts: owed } : draft.split.mode === 'items' ? { mode: 'items', parts: {} } : { mode: draft.split.mode, parts: fix(draft.split.parts) };
    const items = draft.split.mode === 'items' && draft.items ? draft.items.map((it) => ({ ...it, who: it.who.map((w) => map[w] || w) })) : null;
    const old = st().expenses[draft.id]; // what it was added with stays its first sentence
    const id = S.upsertExpense({ id: draft.id, gid: draft.gid, kind: draft.kind || 'expense', text: (old?.text && !stillSays(old) ? old.text : pieces()[0] || old?.text) || undefined, desc: (draft.desc || CAT_NAMES[draft.category] || 'Expense').trim().slice(0, 80), amount: total, date: draft.date, category: draft.kind === 'settle' ? 'settle' : draft.category, paid, owed, split, items, note: draft.note.trim(), trip: draft.trip || (st().expenses[draft.id]?.trip === undefined ? undefined : null), receiptId, ...(had && had !== receiptId ? { picOff: had } : {}), ...(was?.deleted ? { deleted: false } : {}), ...(draft.repeatOf ? {} : { repeat: draft.repeat ? { every: draft.repeat } : null }) });
    if (draft.pickedCat && draft.kind !== 'settle') { keepCat(draft.desc, draft.category); S.save(); }
    if (sent) queuePhoto(draft.gid, sent);
    if (had && had !== receiptId) S.dropReceipt(had).catch(() => {});
    const filled = draft.repeat ? runRepeats(true) : 0;
    S.flush();
    buzz();
    const wasEdit = !!draft.id;
    if (!wasEdit) { track('expense_add'); track(draft.kind === 'settle' ? 'settle' : draft.items ? 'add_by_scan' : draft.text.trim() ? 'add_by_text' : 'add_by_form'); if (draft.repeat) track('repeat_set'); }
    if (!wasEdit) { const r = btn.getBoundingClientRect(); FX.burst(r.left + r.width / 2, r.top); }
    const gid = draft.gid, next = wasEdit ? [] : draft.next || [], key = draft.key, any = draft.any;
    if (!wasEdit) dropDraft();
    draft = null;
    if (next.length) { draft = { ...newDraft(gid), key, any, text: next.join(', ') }; applyParse(); render(); scrollTo(0, 0); }
    else if (wasEdit) leave('/e/' + id, () => true);
    else leave('/g/' + gid);
    const joined = memberList(gid).filter((x) => !before.includes(x));
    toast((wasEdit ? was.deleted ? 'Saved. It had been deleted, so it is back' : 'Saved' : next.length ? `Added. Now ${draft.kind === 'settle' ? 'the payment' : draft.desc}` : 'Added') + (filled ? `, and ${filled} earlier one${filled === 1 ? '' : 's'} up to today` : '') + noPhoto, { ms: noPhoto ? 8000 : 4000, action: wasEdit ? null : 'Undo', onAction: () => { undoAdd(id, gid, joined, knew); render(); } });
  }).finally(() => { if (draft) hold(false); });
}

// ---------- report ----------
/** Everything the report says, as text in the group's own currency. The page and the PDF are both made from it. */
function reportOf(gid) {
  const g = st().groups[gid], exps = S.groupExpenses(gid).slice().reverse(), real = exps.filter((e) => e.kind !== 'settle');
  // Someone removed still paid or ate, so without them the columns would not add up to the total.
  const all = [...new Set([...memberList(gid), ...exps.flatMap((e) => [...Object.keys(e.paid), ...Object.keys(e.owed)])])], ids = partiesOf(gid, all);
  const b = S.groupBalances(gid), name = (id) => partyName(gid, id, false), cat = (c) => CAT_NAMES[c] || c, family = ids.some((id) => familyOf(gid, id).length > 1);
  const a = analyse(exps.map(S.folded), ids, real.length ? spendDays(real.map((e) => e.date), { start: g.start, end: g.end, toLast: true }) : 1);
  const names = (o) => Object.keys(o).map((id) => S.pname(id, false)).join(', '), n = (x, one) => `${x} ${one}${x === 1 ? '' : 's'}`;
  const spans = a.byMonth || a.byDay, monthName = (ts) => { const d = new Date(ts); return `${MON[d.getMonth()]} ${d.getFullYear()}`; };
  return {
    title: g.name,
    sub: [exps.length ? `${dateOnly(exps[0].date)} to ${dateOnly(exps[exps.length - 1].date)}` : '', n(a.count, 'expense'), `${all.length} ${all.length === 1 ? 'person' : 'people'}`].filter(Boolean).join(' · '),
    stats: [['Total spent', money(a.total), ''], [family ? 'Per family or person' : 'Per person', money(a.perPerson), `average for ${a.sharing}`], ['Per day', money(a.perDay), `over ${n(a.days, 'day')}`], ['Expenses', String(a.count), a.count ? `average ${money(Math.round(a.total / a.count))}` : '']],
    facts: findings(a, { money, day: dateOnly, cat, name }),
    cats: a.cats.map(([c, v]) => ({ cat: c, label: cat(c), sum: v.sum, value: money(v.sum), note: percent(v.sum, a.total) })),
    spanTitle: a.byMonth ? 'Spending by month' : 'Spending by day',
    spans: spans.map(([at, v]) => ({ label: a.byMonth ? monthName(at) : dateOnly(at), sum: v.sum, value: money(v.sum), note: percent(v.sum, a.total) })),
    biggest: a.biggest.map((e) => ({ id: e.id, what: e.desc, sub: `${dateOnly(e.date)} · paid by ${names(st().expenses[e.id].paid)}`, value: money(e.amount), note: percent(e.amount, a.total) })),
    people: a.people.map((p) => ({ name: name(p.id), paid: money(p.paid), share: money(p.share), sign: Math.sign(b[p.id] || 0), balance: b[p.id] ? (b[p.id] > 0 ? '+' : '') + money(b[p.id]) : '0', most: p.most ? `Most on ${cat(p.most[0])}: ${money(p.most[1].sum)}` : '' })),
    peopleNote: `Plus means they get money back, minus means they owe.${a.paybacks.n ? ' Payments between people are already in the balance.' : ''}${family ? ' A family counts as one.' : ''}`,
    pays: transfersFor(gid).map((t) => ({ from: name(t.from), to: name(t.to), value: money(t.amount), upi: gcur(gid) === '₹' ? contactOf(t.to).upi || '' : '' })),
    rows: exps.map((e) => ({ date: dateOnly(e.date), what: e.desc, who: (e.kind === 'settle' ? 'to ' : '') + Object.keys(e.owed).map((w) => S.firstName(w, false)).join(', '), by: names(e.paid), value: money(e.amount) })),
    made: `Made with Hisaab · ${new Date().toLocaleDateString('en-IN', { dateStyle: 'medium' })}`,
  };
}
// The PDF of the report on screen. Sharing must start in the tap itself on an iPhone, so the file is made before it.
let pdf = { key: '', file: null, making: null };
function makePDF(r) {
  const key = JSON.stringify(r);
  if (pdf.key === key && (pdf.file || pdf.making)) return pdf.making || Promise.resolve(pdf.file);
  const mine = pdf = { key, file: null, making: null };
  mine.making = reportPDF(r, () => pdf !== mine).then((f) => (mine.file = f)).finally(() => { mine.making = null; });
  return mine.making;
}
function viewReport(gid) {
  const g = st().groups[gid];
  if (!g || g.deleted) return null;
  const r = S.groupExpenses(gid).length ? reportOf(gid) : null;
  return {
    title: g.name + ' report', back: '/g/' + gid, nav: false,
    html: r ? reportButtons(gid) + reportHTML(r, esc) : `<div class="empty"><div class="art">${icon('file', 'lg')}</div><h3>Nothing to report yet</h3><p>Add an expense and the report shows up here.</p></div>`,
    mount() { if (r) makePDF(r).catch(() => {}); }, // a tap tries again and says what went wrong
  };
}
/** The file when it is ready in this tap; else null, and a message with a new tap once it is. */
function pdfNow(b, then, again) {
  const r = inCur(b.dataset.g, () => reportOf(b.dataset.g));
  if (pdf.file && pdf.key === JSON.stringify(r)) return pdf.file;
  busy(b, async () => { const f = await makePDF(r); if (f && /\/report$/.test(parseHash().path)) { if (again) toast('The PDF is ready.', { ms: 10000, action: again, onAction: () => then(f) }); else then(f); } });
  return null;
}
function savePDF(f) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(f); a.download = f.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast(`Saved ${f.name}`);
}
function sharePDF(f) {
  if (!navigator.canShare?.({ files: [f] })) return savePDF(f);
  navigator.share({ files: [f], title: f.name.replace(/\.pdf$/, '') }).catch((x) => {
    if (x.name === 'AbortError') return;
    if (x.name === 'NotAllowedError') toast('The PDF is ready.', { ms: 10000, action: 'Share', onAction: () => sharePDF(f) }); else savePDF(f);
  });
}
// A Home Screen app on an iPhone has no downloads of its own: there the Share menu keeps the file, with Save to Files.
const keepPDF = (f) => (IPHONE && !iPhoneTab() && navigator.canShare?.({ files: [f] }) ? (toast('Choose Save to Files to keep it.'), sharePDF(f)) : savePDF(f));

// ---------- copies: a shared link or a Splitwise file ----------
/** One key per person in a list of names, so the same name twice is two keys. */
const nameKeys = (names) => names.map((n, i) => `${n}#${names.slice(0, i).filter((m) => m === n).length}`);
/** Ids on this phone for a list of [name, upi]. `known` is what an earlier copy used, `mine` is my place in the list. */
function mapPeople(list, keys, known, mine) {
  // Two people with one name must stay two people, or their shares would overwrite each other.
  const used = new Set([st().me]); // the second Rahul is "Rahul B": a number would be heard as an amount
  return list.map(([n, upi], i) => {
    if (i === mine) return st().me;
    const before = st().people[known[keys[i]]];
    let id = before && !before.deleted ? before.id : S.addPerson(n, upi ? { upi } : {});
    for (let k = 66; used.has(id); k++) id = S.addPerson(`${n.trim().slice(0, 36)} ${String.fromCharCode(k)}`, upi ? { upi } : {});
    used.add(id);
    return id;
  });
}
/** Make the copied expenses of a group equal to `rows`. What was added by hand stays. Returns the undo. */
function putCopy(gid, was, rows) {
  // An expense that did not change stays the same record, with its comments and photo.
  const sig = (e) => JSON.stringify([e.desc, e.amount, e.date, e.category, Object.entries(e.paid).sort(), Object.entries(e.owed).sort(), e.kind]);
  const here = new Map(), added = [];
  for (const e of S.groupExpenses(gid)) if (e.imported) here.set(sig(e), [...(here.get(sig(e)) || []), e.id]);
  for (const e of rows) if (!here.get(sig(e))?.shift()) added.push(S.upsertExpense({ ...e, gid, imported: 1 }));
  const gone = [...here.values()].flat();
  gone.forEach((id) => S.softDelete(id));
  return () => { added.forEach((id) => S.softDelete(id)); gone.forEach((id) => S.softDelete(id, false)); st().groups[gid] = { ...was, updatedAt: Date.now() }; S.save(); render(); };
}
// ---------- import shared link ----------
async function viewImport(code) {
  let d;
  try { d = await unpackGroup(code); } catch (e) { const old = e.message === 'Old phone'; return { title: 'Shared group', back: '/', html: `<div class="empty"><div class="art">${icon('link', 'lg')}</div><h3>${old ? 'This phone cannot open this link' : 'This link is broken'}</h3><p>${old ? 'Update the phone, or ask for an invite to the live group: that works here.' : 'Ask for the link again. WhatsApp sometimes cuts long links.'}</p></div>` }; }
  const total = d.e.filter((x) => !x[6]).reduce((s, x) => s + x[1], 0);
  viewCur = d.c;
  const NOBODY = -1, listed = d.p.map(([name], i) => ({ name, i }));
  let pick = st().me ? sameName(S.person(st().me).name, listed)?.i ?? null : null, stranger = false;
  // The group this link was made from, or the copy an earlier link of it left here.
  const own = d.id && st().groups[d.id] && !st().groups[d.id].deleted ? st().groups[d.id] : null;
  const had = own || (d.id && Object.values(st().groups).find((g) => g.from?.id === d.id && !g.deleted)) || null;
  const keys = nameKeys(d.p.map(([n]) => n)), known = had?.from?.people || {};
  if (had && !own) { const i = keys.findIndex((k) => known[k] === st().me); pick = i >= 0 ? i : NOBODY; }
  const nothingNew = had && (own || had.live?.key || d.t <= had.from.t);
  return {
    title: 'Shared group', back: '/', nav: false,
    html: `<section class="hero" style="margin-top:8px"><div class="muted small" style="font-weight:600">Someone shared a group with you</div><div style="font:800 28px var(--display);margin-top:4px">${esc(d.n)}</div><div class="muted small">${d.e.length} entries · ${d.p.length} people · ${money(total)} spent</div></section>
      ${had ? '' : `<h2 class="h2">Which one is you?</h2>
      <div class="chips" id="who">${d.p.map(([n], i) => `<button class="chip" data-i="${i}" aria-pressed="${i === pick}">${avName(n)}${esc(n)}</button>`).join('')}${st().me ? `<button class="chip" data-i="${NOBODY}" aria-pressed="false">Not in the list</button>` : ''}</div>
      ${st().me ? '' : `<label class="field" style="margin-top:14px"><span>Not in the list? Your name</span><input class="input" id="myname" maxlength="40" placeholder="Your name"></label>`}`}
      ${nothingNew ? `<a class="btn primary block" style="margin-top:18px" id="opencopy" href="#/g/${had.id}">Open ${esc(had.name)}</a>
      <p class="faint small" style="margin:10px 4px">${own ? 'This is your own group.' : had.live?.key ? 'Your copy is a live group now, it updates by itself.' : 'You already have this, or something newer.'}</p>`
    : `<button class="btn primary block" style="margin-top:18px" id="imp">${icon('download', 'sm')} ${had ? 'Update my copy' : 'Add to my Hisaab'}</button>
      <p class="faint small" style="margin:10px 4px">${had ? 'What you added yourself stays. Your changes to their expenses are replaced.' : 'This saves a copy on your phone. To get later changes, ask for a new link and open it.'}</p>`}`,
    mount(v) {
      $$('#who .chip', v).forEach((c) => (c.onclick = () => { pick = +c.dataset.i; $$('#who .chip', v).forEach((x) => x.setAttribute('aria-pressed', x === c)); }));
      if (nothingNew) return;
      $('#imp', v).onclick = (e) => busy(e.currentTarget, async () => {
        const typed = $('#myname', v)?.value.trim();
        if (st().me && pick == null) { toast('Tap your name first'); return; }
        if (!st().me) {
          const name = typed || (pick != null ? d.p[pick][0] : '');
          if (!name) { toast('Pick yourself or type your name'); return; }
          const twin = typed && !stranger && sameName(typed, listed);
          if (twin) { askSame(twin.name, () => { pick = twin.i; $('#myname', v).value = ''; $('#imp', v)?.click(); }, () => { stranger = true; $('#imp', v)?.click(); }); return; }
          const id = S.uid();
          st().people[id] = { id, name, phone: '', upi: pick != null && !typed ? d.p[pick][1] || '' : '', createdAt: Date.now() };
          st().me = id;
          if (typed) pick = null;
        }
        const map = mapPeople(d.p, keys, known, pick);
        const gid = had ? had.id : S.addGroup(d.n, d.m.map((i) => map[i])), g = st().groups[gid], was = clone(g);
        if (had) {
          if (g.name === g.from.name) g.name = d.n.trim().slice(0, 50);
          d.m.filter((i) => !d.r.includes(i)).forEach((i) => S.addMember(gid, map[i]));
        }
        g.from = { id: d.id, t: d.t, name: g.name, people: Object.fromEntries(keys.map((k, i) => [k, map[i]])) };
        if (d.c && gcur(gid) !== asCur(d.c)) { g.cur = d.c; S.settingsChanged(g); }
        if (d.f.length || g.families) { g.families = Object.fromEntries(d.f.map(([i, h]) => [map[i], map[h]])); g.weights = { ...g.weights, ...Object.fromEntries(d.w.map(([i, n]) => [map[i], n])) }; S.settingsChanged(g); }
        d.r.filter((i) => map[i] !== st().me).forEach((i) => S.removeMember(gid, map[i]));
        const parts = (v) => Object.fromEntries(v.map(([i, n]) => [map[i], n]));
        const undo = putCopy(gid, was, d.e.map(([desc, amount, date, category, paid, owed, settle]) => ({ desc: String(desc).slice(0, 80), amount, date, category: CAT_NAMES[category] ? category : 'general', paid: parts(paid), owed: parts(owed), kind: settle ? 'settle' : 'expense', split: { mode: 'exact', parts: parts(owed) } })));
        g.updatedAt = Date.now();
        S.flush();
        go('/g/' + gid);
        if (!had) toast(`Imported ${d.n}`);
        else toast(`Updated ${g.name}`, { action: 'Undo', onAction: undo });
      });
    },
  };
}

// ---------- join a live group ----------
/** The one person in the list who may be `name`: the same name, or a first name with and without the rest. Null when none or several. */
function sameName(name, list) {
  const n = name.trim().toLowerCase(), first = n.split(/\s+/)[0], low = (p) => p.name.trim().toLowerCase();
  const exact = list.filter((p) => low(p) === n), near = exact.length ? exact : list.filter((p) => low(p) === first || (n === first && low(p).split(/\s+/)[0] === n));
  return n && near.length === 1 ? near[0] : null;
}
const askSame = (name, yes, no) => confirmSheet(`Are you the ${name} in the list?`, 'Then their share of the bills is yours.', 'Yes, that is me', () => setTimeout(yes), false, 'No, add me', () => setTimeout(no));
async function viewJoin(gid, key) {
  const local = st().groups[gid];
  if (local && !local.deleted && local.live?.key === key) { history.replaceState(history.state, '', '#/g/' + gid); return viewGroup(gid); }
  let d;
  try { d = await Sync.peek(gid, key); } catch (e) { return { title: 'Join group', back: '/', html: `<div class="empty"><div class="art">${icon('link', 'lg')}</div><h3>Could not open this group</h3><p>${esc(e.message)}</p></div>` }; }
  const left = d.meta?.removed || [], here = d.members.filter((id) => !left.includes(id)); // people who were removed are not offered
  const ppl = here.map((id) => ({ id, name: d.people[id]?.name || '?' }));
  const total = Object.values(d.expenses).filter((x) => !x.deleted && x.kind !== 'settle').reduce((s, x) => s + x.amount, 0);
  let pick = [Q.get('as'), st().me].find((id) => id && here.includes(id)) || (st().me && sameName(S.person(st().me).name, ppl)?.id) || null, stranger = false;
  const tied = d.meta?.families || {}, heads = ppl.filter((p) => !tied[p.id]); let withWho = null; // null: not said yet, '': nobody
  const paid = (id) => S.spendOf(Object.values(d.expenses).filter((e) => !e.deleted), id).paid;
  const label = (p) => (ppl.some((q) => q !== p && q.name.toLowerCase() === p.name.toLowerCase()) ? `${p.name} · paid ${paid(p.id) ? money(paid(p.id)) : 'nothing yet'}` : p.name);
  return {
    title: 'Join group', back: '/', nav: false,
    html: `<section class="hero" style="margin-top:8px"><div class="muted small" style="font-weight:600">You are invited to a live group</div><div style="font:800 28px var(--display);margin-top:4px">${esc(d.name)}</div><div class="muted small">${ppl.length} people · ${money(total)} spent</div></section>
      ${left.includes(Q.get('as')) ? `<div class="note">${esc(d.people[Q.get('as')]?.name || 'You')} was removed from this group. Ask an admin to add them back before joining.</div>` : ''}
      <h2 class="h2">Which one is you?</h2>
      <div class="chips" id="who">${ppl.map((p) => `<button class="chip" data-id="${esc(p.id)}" aria-pressed="${p.id === pick}">${avName(p.name)}${esc(label(p))}</button>`).join('')}</div>
      <label class="field" style="margin-top:14px"><span>Not listed? Your name</span><input class="input" id="myname" maxlength="40" placeholder="Your name" value="${st().me && !pick ? esc(S.person(st().me).name) : ''}"></label>
      <div id="withbox" ${pick || !st().me ? 'hidden' : ''}><p class="small" style="margin:12px 4px 8px;font-weight:600">I share costs with</p><div class="chips" id="with"><button class="chip" data-w="" aria-pressed="false">Nobody, just me</button>${heads.map((p) => `<button class="chip" data-w="${esc(p.id)}" aria-pressed="false">${avName(p.name)}${esc(p.name)}</button>`).join('')}</div>
      <p class="faint small" style="margin:8px 4px 0">A couple or family pays one share together. You keep your own name.</p></div>
      <button class="btn primary block" style="margin-top:12px" id="join">${icon('check', 'sm')} Join group</button>
      <p class="faint small" style="margin:10px 4px">Anyone with this link can see and add expenses in this group. Your other groups stay private on your phone.</p>
      ${iPhoneTab() ? `<div class="note" style="margin-top:14px;align-items:center">${icon('phone', 'sm')}<span style="flex:1"><b>Is Hisaab on your Home Screen?</b> That app keeps its own groups. Copy this link, open Hisaab there and tap Open a group link.</span><button class="btn sm" data-act="copyJoin">Copy link</button></div>` : ''}`,
    mount(v) {
      const box = $('#withbox', v), ask = () => { box.hidden = !$('#myname', v).value.trim(); };
      $('#myname', v).oninput = ask;
      $$('#with .chip', v).forEach((c) => (c.onclick = () => { withWho = c.dataset.w; $$('#with .chip', v).forEach((x) => x.setAttribute('aria-pressed', x === c)); }));
      $$('#who .chip', v).forEach((c) => (c.onclick = () => { pick = c.dataset.id; $('#myname', v).value = ''; ask(); $$('#who .chip', v).forEach((x) => x.setAttribute('aria-pressed', x === c)); }));
      $('#join', v).onclick = (e) => busy(e.currentTarget, async () => {
        const typed = $('#myname', v).value.trim();
        if (!pick && !typed) { toast('Pick yourself or type your name'); return; }
        const twin = typed && !stranger && sameName(typed, ppl);
        if (twin) { askSame(twin.name, () => { pick = twin.id; $('#myname', v).value = ''; $('#join', v)?.click(); }, () => { stranger = true; $('#join', v)?.click(); }); return; }
        if (typed && withWho == null) { ask(); toast('Say who you share costs with, or tap Nobody'); box.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
        let remoteMe = typed ? null : pick;
        if (!st().me) {
          const id = remoteMe || S.uid();
          st().people[id] = { id, name: remoteMe ? d.people[remoteMe]?.name || typed : typed, phone: '', upi: '', createdAt: Date.now() };
          st().me = id;
        }
        if (!remoteMe) remoteMe = st().me; // new member: they appear under their own id
        const map = remoteMe !== st().me ? { [remoteMe]: st().me } : {};
        st().groups[gid] = { id: gid, name: d.name, nameAt: d.nameAt, members: [st().me], createdAt: Date.now(), simplify: true, hue: hue(d.name), seenAt: Date.now(), live: { key, map } };
        Sync.apply(gid, d);
        if (typed && withWho) { const l = st().groups[gid].live; l.ask = withWho; l.asks = { [st().me]: withWho }; }
        const r = await Sync.sync(gid);
        S.flush();
        leave('/g/' + gid);
        toast(`Joined ${d.name}`);
        track('join');
      });
    },
  };
}

// ---------- the iPhone shortcut ----------
function viewShortcut() {
  return { title: 'Add from a screenshot', back: '/settings', html: shortcutHTML({ iphone: IPHONE, tab: iPhoneTab(), push: Push.status() === 'on', ok: st().settings.inboxOk, paste: !!navigator.clipboard?.read && flag('scan') }) };
}

// ---------- settings ----------
let installEvt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });
const openFlags = new Set(); // which switch groups are unfolded, while the app is open
function viewSettings() {
  const me = S.person(st().me);
  const s = st().settings;
  const bytes = (localStorage.getItem('hisaab:v1') || '').length;
  return {
    title: 'Settings', back: '/', tab: '',
    html: `<a class="row card" href="#/p/${st().me}" style="margin-top:8px">${av(st().me)}<div class="main"><div class="t">${esc(me.name)}</div><div class="s">${me.upi ? 'UPI ' + esc(me.upi) : 'Add your UPI ID so friends can pay you in one tap'}</div></div>${icon('right', 'sm')}</a>
      ${installEvt ? `<button class="btn primary block" style="margin-top:12px" data-act="install">${icon('download', 'sm')} Install app on this phone</button>` : standalone() ? '' : `<div class="note" style="margin-top:12px">${icon('download', 'sm')}<span><b>Put Hisaab on your Home Screen.</b> ${IPHONE ? 'In Safari tap Share, then Add to Home Screen.' : 'In the browser menu tap Add to Home screen.'}</span></div>`}
      ${IPHONE ? `<h2 class="h2">Screenshots and bills</h2>${shortcutRow(s.inboxOk ? ago(s.inboxOk) : '')}` : ''}
      <h2 class="h2">Notifications</h2>
      ${(() => { const ps = Push.status(); return `<div class="list"><div class="row" style="cursor:default"><div class="main"><div class="t">Reminders and live updates</div><div class="s" style="white-space:normal">${esc(PUSH_NOTE[ps])}</div></div>${ps === 'on' || ps === 'off' ? `<button class="check" role="switch" id="pushsw" aria-checked="${ps === 'on'}" aria-label="Notifications">${icon('check')}</button>` : ''}</div></div>`; })()}
      <h2 class="h2">Your data</h2>
      ${Acc.signedIn()
        ? `<div class="list"><div class="row" style="cursor:default"><div class="main"><div class="t">Backed up to Google</div><div class="s" style="white-space:normal">${esc(s.account.email || s.account.name || 'Signed in')} · ${s.account.at ? 'saved ' + ago(s.account.at) : 'saving'}. Sign in on another phone to see the same groups.</div></div></div></div>
           <div class="btns" style="margin-top:10px"><button class="btn" data-act="backupNow">${icon('upload', 'sm')} Back up now</button><button class="btn ghost" data-act="signOut">Sign out</button></div>
           <button class="btn sm ghost block" style="margin:10px 0" data-act="signOutAll">Lost a phone? Sign out on all phones</button>`
        : `<div class="note" style="margin-bottom:10px">Everything stays on this device (${(bytes / 1024).toFixed(0)} KB). Sign in to keep a copy in your Google account, or export a file instead. Both are optional.</div>
           <div id="gbtn" style="display:flex;justify-content:center;margin-bottom:12px"></div>
           <p class="faint small" style="text-align:center;margin:-4px 4px 12px">Only your name and email. Hisaab works the same signed out.</p>`}
      <div class="btns"><button class="btn" data-act="export">${icon('download', 'sm')} Export backup</button><label class="btn">${icon('upload', 'sm')} Restore<input type="file" accept="application/json,.json" id="restore" hidden></label></div>
      <label class="btn block" style="margin-top:10px" ${flag('splitwiseImport') ? '' : 'hidden'}>${icon('upload', 'sm')} Import from Splitwise (CSV)<input type="file" accept=".csv,text/csv" id="swcsv" hidden></label>
      <p class="faint small" style="margin:6px 4px" ${flag('splitwiseImport') ? '' : 'hidden'}>In Splitwise: open a group → settings → Export as spreadsheet.</p>
      <button class="btn ghost block" style="margin-top:10px" data-act="loadSample" ${flag('sampleData') ? '' : 'hidden'}>${icon('sparkle', 'sm')} Add a sample trip to explore</button>
      <h2 class="h2">Look</h2>
      <nav class="seg">${[['system', 'System'], ['dark', 'Dark'], ['light', 'Light']].map(([k, l]) => `<button data-theme-set="${k}" aria-selected="${s.theme === k}">${l}</button>`).join('')}</nav>
      <label class="field" style="margin-top:12px"><span>Currency symbol</span><select class="input" id="cur">${['₹', '$', '€', '£', 'AED ', 'S$'].map((c) => `<option value="${c}" ${c === cur() ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      <h2 class="h2">Features</h2>
      <p class="faint small" style="margin:-4px 4px 10px">Switch parts of the app on or off on this phone. Defaults come from the app.</p>
      <nav class="seg" aria-label="Preset">${[['simple', 'Simple'], ['all', 'Everything']].map(([k, l]) => `<button data-act="preset" data-p="${k}" aria-selected="${EXTRAS.every((x) => flag(x) === (k === 'all'))}">${l}</button>`).join('')}</nav>
      ${FLAG_GROUPS.map(([name, keys]) => `<details class="more" data-fg="${name}" ${openFlags.has(name) ? 'open' : ''}><summary>${name} <span class="faint">${keys.filter(flag).length} of ${keys.length} on</span></summary><div class="list">${keys.map((k) => `<div class="row" style="cursor:default"><div class="main"><div class="t">${esc(FLAGS[k][0])}</div><div class="s" style="white-space:normal">${esc(FLAGS[k][1])}</div></div><button class="check" role="switch" data-flag="${k}" aria-checked="${flag(k)}" aria-label="${esc(FLAGS[k][0])}">${icon('check')}</button></div>`).join('')}</div></details>`).join('')}
      ${s.flags && Object.keys(s.flags).length ? `<button class="btn sm ghost" style="margin-top:8px" data-act="resetFlags">Reset to app defaults</button>` : ''}
      <h2 class="h2">Danger zone</h2>
      <button class="btn danger block" data-act="wipe">${icon('trash', 'sm')} Erase everything on this phone</button>
      <p class="faint small" style="text-align:center;margin-top:24px">Hisaab · free, open source, no ads · <a class="link" href="https://github.com/nmtjn1997/hisaab" target="_blank" rel="noopener">GitHub</a></p>`,
    mount(v) {
      $$('[data-fg]', v).forEach((d) => (d.ontoggle = () => openFlags[d.open ? 'add' : 'delete'](d.dataset.fg)));
      $$('[data-flag]', v).forEach((b) => (b.onclick = () => { s.flags = { ...(s.flags || {}), [b.dataset.flag]: !flag(b.dataset.flag) }; S.save(); buzz(); render(); }));
      $$('[data-theme-set]', v).forEach((b) => (b.onclick = (e) => { const r = b.getBoundingClientRect(); document.documentElement.style.setProperty('--tx', `${e.clientX || r.left + r.width / 2}px`); document.documentElement.style.setProperty('--ty', `${e.clientY || r.top}px`); s.theme = b.dataset.themeSet; S.save(); FX.transition(() => { applyTheme(); render(); }, 'theme'); }));
      $('#cur', v).onchange = (e) => {
        // The symbol is for new groups: 500 rupees must not turn into 500 dollars.
        const was = cur(), now = e.target.value, old = [];
        const use = (g, c) => { g.cur = c; if (isAdmin(g.id)) S.settingsChanged(g); };
        for (const g of Object.values(st().groups)) if (!g.deleted) {
          if (!g.cur) { g.cur = was; g.curHere = 1; } // the group itself does not say, so what syncs in must not clear it
          if (gcur(g.id) !== was || !isAdmin(g.id)) continue;
          if (S.groupExpenses(g.id).length) old.push(g); else use(g, now);
        }
        s.cur = now; S.save(); render();
        if (old.length) toast(`${old.length === 1 ? `${old[0].name} stays` : `${old.length} groups stay`} in ${was.trim()}. New groups use ${now.trim()}.`, { ms: 10000, action: `Use ${now.trim()} there too`, onAction: () => { old.forEach((g) => use(g, now)); S.save(); render(); } });
      };
      const gb = $('#gbtn', v);
      if (gb) Acc.renderButton(gb, (err) => { if (err) { toast('Could not sign in. Try again.'); return; } toast('Signed in. Your groups are backed up.'); track('signin'); render(); })
        .catch(() => { gb.outerHTML = '<p class="faint small" style="text-align:center">Google sign-in could not load. Export a backup file instead.</p>'; });
      const psw = $('#pushsw', v);
      if (psw) psw.onclick = async () => {
        psw.disabled = true;
        try {
          if (Push.status() === 'on') { await Push.disable(); toast('Notifications off'); }
          else if (await Push.enable(nudgeText())) { toast('Notifications on'); track('push_on'); }
          else toast('Notifications were not allowed');
          for (const g of S.groupList()) if (g.live?.key) Sync.sync(g.id, { push: false });
        } catch { toast('Could not turn on notifications. Try again.'); }
        render();
      };
      $('#restore', v).onchange = async (e) => {
        const f = e.target.files[0]; if (!f) return;
        try {
          const data = JSON.parse(await f.text());
          e.target.value = ''; // the same file can be picked again
          const map = (x) => x && typeof x === 'object' && !Array.isArray(x);
          if (data?.v !== 1 || !map(data.people) || !map(data.groups) || !map(data.expenses) || !data.people[data.me]) throw new Error();
          confirmSheet('Restore backup?', `This replaces everything on this phone with the backup from ${new Date(data.exportedAt || Date.now()).toLocaleDateString('en-IN')}.`, 'Restore', async () => {
            const { exportedAt: _at, photos, ...rest } = data;
            // The sign-in belongs to this phone, never to the file. rev 0: the account copy is merged in, not replaced.
            rest.settings = { ...rest.settings, account: Acc.account() ? { ...Acc.account(), rev: 0 } : undefined };
            if (!S.replaceState(rest)) return toast('This backup does not fit on this phone. Nothing was changed.', { ms: 8000 });
            applyTheme(); go('/');
            let lost = 0;
            for (const [id, url] of Object.entries(photos || {})) {
              try {
                const [, type, b64] = /^data:(image\/[\w.+-]+);base64,(.+)$/.exec(url);
                await S.putReceipt(id, new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type }));
              } catch { lost++; }
            }
            toast(lost ? `Restored, but ${lost} bill photo${lost === 1 ? '' : 's'} did not fit` : 'Restored');
          });
        } catch { toast('That is not a Hisaab backup file'); }
      };
      $('#swcsv', v).onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importSplitwise(await f.text(), f.name); };
    },
  };
}
function importSplitwise(text, fname) {
  let r;
  try { r = splitwiseRows(text); } catch (e) { toast(e.message); return; }
  if (!r.rows.length) { toast('This file has no expenses'); return; }
  const NOBODY = -1, myName = S.person(st().me).name.toLowerCase(), names = r.names.map((n) => n.toLowerCase());
  // My full name, else my first name when only one person has it.
  const first = names.flatMap((n, i) => (n.split(' ')[0] === myName.split(' ')[0] ? [i] : []));
  let meCol = names.filter((n) => n === myName).length === 1 ? names.indexOf(myName) : first.length === 1 ? first[0] : null;
  const symbol = (code) => Object.keys(ISO).find((c) => ISO[c] === code || c.trim() === code);
  const codes = [...new Set(r.rows.map((x) => x.cur))].sort((a, b) => r.rows.filter((x) => x.cur === b).length - r.rows.filter((x) => x.cur === a).length);
  const unknown = codes.filter((c) => c && !symbol(c));
  // One group per currency: amounts in two currencies cannot be added up. `had` is the copy an earlier file left here.
  const key = (e) => `${e.desc.slice(0, 80)}|${new Date(e.date).toDateString()}`;
  const sets = codes.map((code) => {
    const rows = r.rows.filter((x) => x.cur === code), c = symbol(code) || cur(), seen = new Set(rows.map(key));
    const had = S.groupList().find((g) => { const e = S.groupExpenses(g.id).filter((x) => x.imported); return gcur(g.id) === c && !g.from?.id && e.length && e.filter((x) => seen.has(key(x))).length * 2 >= e.length; });
    return { code, rows, c, had };
  });
  const had = sets.some((x) => x.had);
  sheet(`<h3>Import from Splitwise</h3><p class="muted small">${r.rows.length} entries, ${r.names.length} people.${codes.length > 1 ? ` ${codes.map(esc).join(' and ')} go in separate groups.` : ''}${unknown.length ? ` ${unknown.map(esc).join(', ')} is not known here, its amounts will show ${esc(cur().trim())}.` : ''}</p>
    ${had ? '' : `<label class="field"><span>Group name</span><input class="input" id="gn" value="${esc(fname.replace(/\.csv$/i, '').replace(/[_-]+/g, ' ').replace(/\s*\d{4}.*$/, '') || 'Imported')}"></label>`}
    <div class="field"><span>Which one is you?</span><div class="chips" id="mc">${r.names.map((n, i) => `<button class="chip" data-i="${i}" aria-pressed="${i === meCol}">${avName(n)}${esc(n)}</button>`).join('')}<button class="chip" data-i="${NOBODY}" aria-pressed="false">Not in the list</button></div></div>
    <button class="btn primary block" id="go">${had ? `Update ${esc(sets.find((x) => x.had).had.name)}` : 'Import'}</button>
    ${had ? '<p class="faint small" style="margin:10px 4px">You imported this before. What you added yourself stays.</p><button class="btn ghost block" id="gonew">Add as a new group</button>' : ''}`, (el, close) => {
    $$('#mc .chip', el).forEach((c) => (c.onclick = () => { meCol = +c.dataset.i; $$('#mc .chip', el).forEach((x) => x.setAttribute('aria-pressed', x === c)); }));
    const catMap = (c) => (/food|dining|restaurant|liquor/.test(c) ? 'food' : /grocer/.test(c) ? 'groceries' : /taxi|bus|train|plane|car|parking|hotel|travel/.test(c) ? 'travel' : /gas|fuel/.test(c) ? 'fuel' : /rent|electric|water|utilities|household|tv|internet|mortgage|maintenance|cleaning/.test(c) ? 'home' : /movie|game|music|sports|entertain/.test(c) ? 'fun' : /cloth|gift|electronics|shopping/.test(c) ? 'shopping' : /medical|health/.test(c) ? 'health' : 'general');
    // The file has only paid minus share. With one payer that is enough to know both; several payers share the rest equally.
    const toExpense = (row, map) => {
      const payers = row.parts.filter(([, v]) => v > 0), got = payers.reduce((a, [, v]) => a + v, 0), amount = Math.max(got, row.amount), paid = {}, owed = {};
      const rest = allocate(amount - got, Object.fromEntries(payers.map(([i]) => [map[i], 1])));
      for (const [i, v] of row.parts) { const id = map[i], own = v > 0 ? rest[id] || 0 : -v; if (v > 0) paid[id] = v + own; if (own) owed[id] = own; }
      return { desc: row.desc.slice(0, 80), amount, date: row.date, category: row.settle ? 'settle' : catMap(row.category), paid, owed, kind: row.settle ? 'settle' : 'expense', split: { mode: 'exact', parts: { ...owed } }, note: row.settle || payers.length < 2 ? '' : 'Imported from Splitwise. Shows net amounts per person.' };
    };
    const run = (fresh) => {
      if (meCol == null) { toast('Tap your name first'); return; }
      const name = $('#gn', el)?.value || had && sets.find((x) => x.had).had.name || 'Imported', keys = nameKeys(r.names), undos = [];
      let n = 0, top;
      sets.forEach(({ rows, code, c, had: h }, k) => {
        if (fresh) h = null;
        const map = mapPeople(r.names.map((x) => [x]), keys, h?.from?.people || {}, meCol);
        const gid = h ? h.id : S.addGroup(k ? `${name} (${code})` : name, map), g = st().groups[gid], was = clone(g);
        if (h) map.forEach((id) => S.addMember(gid, id));
        g.from = { people: Object.fromEntries(keys.map((x, i) => [x, map[i]])) };
        if (c !== cur() && g.cur !== c) { g.cur = c; S.settingsChanged(g); }
        const list = rows.filter((x) => x.parts.some(([, v]) => v > 0)).map((x) => toExpense(x, map));
        const undo = putCopy(gid, was, list);
        undos.push(h ? undo : deleteGroup.bind(null, g));
        n += list.length; top ||= gid;
      });
      S.flush();
      close();
      go('/g/' + top);
      if (had && !fresh) toast(`Updated ${st().groups[top].name}`, { action: 'Undo', onAction: () => { undos.forEach((u) => u()); render(); } });
      else toast(`Imported ${n} entries${n < r.rows.length ? `. ${r.rows.length - n} had nothing to share` : ''}`);
    };
    $('#go', el).onclick = () => run(false);
    if (had) $('#gonew', el).onclick = () => run(true);
  });
}
function applyTheme() {
  let t = st().settings.theme;
  if (t === 'system') t = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name=theme-color]').content = t === 'light' ? '#f5f5f0' : '#0a0b0f';
}
matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', applyTheme);

// "Invite friends now?" right after a group is made: one tap to a shareable link.
function inviteSheet(gid) {
  const g = st().groups[gid];
  sheet(`<h3>Invite your friends?</h3><p class="muted small" style="margin-top:-6px">Share one link. Everyone who opens it can add expenses, edit and see balances live. No sign-up. Every change is kept in History.</p>
    <button class="btn primary block" id="inv">${icon('whatsapp', 'sm')} Share invite link</button>
    <button class="btn ghost block" style="margin-top:8px" data-x>Later</button>`, (el, close) => {
    el.querySelector('[data-x]').onclick = close;
    $('#inv', el).onclick = (e) => busy(e.currentTarget, async () => {
      await goLive(gid);
      close(); render();
      const url = Sync.liveLink(gid);
      const text = `Join "${g.name}" on Hisaab so we can all add expenses:`;
      if (navigator.share) { try { await navigator.share({ title: g.name, text, url }); return; } catch (x) { if (x.name === 'AbortError') return; } }
      open(waLink(text + '\n' + url), '_blank', 'noopener');
    });
  });
}

// Bill photos of live groups go up in the background; failures stay queued and retry.
function queuePhoto(gid, rid) {
  if (!st().groups[gid]?.live?.key) return;
  (st().settings.photoQueue ||= []).push({ gid, rid });
  S.save();
  setTimeout(flushPhotos, 1500);
}
let flushing = false, fileTries = 0;
async function flushPhotos() {
  const q = st().settings.photoQueue || [];
  if (flushing || !q.length) return;
  flushing = true;
  try {
    for (const item of [...q]) {
      const blob = Object.values(st().expenses).some((e) => e.receiptId === item.rid) && await S.getReceipt(item.rid).catch(() => null); // taken off meanwhile: nothing to send
      const ok = !blob || (await Sync.uploadPhoto(item.gid, item.rid, blob));
      if (ok) st().settings.photoQueue = (st().settings.photoQueue || []).filter((x) => x.rid !== item.rid);
    }
    S.save();
    if (!st().settings.photoQueue?.length) fileTries = 0;
    else if (fileTries++ < 5) setTimeout(flushPhotos, 60000); // then again when the app is opened or back online
  } finally { flushing = false; }
}

/** An admin has said whose family these people are in, so their question is over. */
function answered(gid, ids = Object.keys(st().groups[gid].live?.asks || {})) {
  const l = st().groups[gid].live;
  if (!l?.key || !ids.length) return;
  l.pendingRoles = { ...(l.pendingRoles || {}), asked: [...(l.pendingRoles?.asked || []), ...ids.map((id) => Sync.remoteId(gid, id))] };
  l.asks = Object.fromEntries(Object.entries(l.asks || {}).filter(([id]) => !ids.includes(id)));
  Sync.sync(gid, { push: 'force' }).then(() => refreshIfShowing(gid));
}
async function claimOp(b, kind) {
  const { g: gid, id } = b.dataset;
  const g = st().groups[gid];
  await busy(b, async () => {
    g.live.pendingRoles = { ...(g.live.pendingRoles || {}), [kind]: [id] };
    const r = await Sync.sync(gid, { push: 'force' });
    toast(r.ok ? (kind === 'approve' ? 'Approved' : 'Rejected') : 'Could not reach the group. Try again.');
    render();
  });
}

// ---------- live groups ----------
async function goLive(gid) {
  const g = st().groups[gid];
  if (g.live?.key) return;
  setTimeout(() => { for (const e of S.groupExpenses(gid)) if (e.receiptId) queuePhoto(gid, e.receiptId); }, 2500);
  g.live = { key: Sync.newKey(), map: {} };
  g.cur ||= cur(); g.metaAt ||= Date.now(); g.setAt ||= g.metaAt; // the settings travel only with a time, and a friend's phone may use another symbol
  const r = await Sync.sync(gid);
  if (!r.ok) { delete g.live; S.save(); throw new Error('Could not go live. Check your connection.'); }
  S.save();
}
const hasContacts = () => 'contacts' in navigator && 'select' in (navigator.contacts || {});
async function pickContacts() {
  const list = await navigator.contacts.select(['name', 'tel'], { multiple: true });
  return list.map((c) => ({ name: String(c.name?.[0] || '').trim().slice(0, 40), phone: String(c.tel?.[0] || '').replace(/[^\d+]/g, '').slice(-13) })).filter((c) => c.name);
}

const ISO = { '₹': 'INR', '$': 'USD', '€': 'EUR', '£': 'GBP', 'AED ': 'AED', 'S$': 'SGD', '฿': 'THB', '¥': 'JPY', 'Rp ': 'IDR', 'RM ': 'MYR', 'A$': 'AUD', 'C$': 'CAD', 'NPR ': 'NPR', 'LKR ': 'LKR' };
async function exportCSV(gid) {
  track('share_csv');
  const g = st().groups[gid];
  const exps = S.groupExpenses(gid).map(S.folded);
  const ids = [...new Set([...partiesOf(gid), ...exps.flatMap((e) => [...Object.keys(e.paid), ...Object.keys(e.owed)])])];
  const csv = groupToCSV({ expenses: exps, members: ids.map((id) => ({ id, name: S.pname(id, false) })), cur: ISO[gcur(gid)] || gcur(gid).trim(), category: (c) => CAT_NAMES[c] || c });
  const file = new File(['﻿' + csv], `${fileName(g.name)}.csv`, { type: 'text/csv' });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: g.name }); return; } catch (x) { if (x.name === 'AbortError') return; } }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  toast('Spreadsheet saved');
}

/** A group's name as a file name, in any script. */
const fileName = (name) => name.replace(/\uFE0F/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').slice(0, 40).replace(/^-+|-+$/g, '') || 'hisaab';
/** Group to a new Google Sheet in the person's own Drive. No Hisaab account needed. */
async function exportSheet(gid) {
  const g = st().groups[gid];
  const cur = ISO[gcur(gid)] || gcur(gid).trim();
  try {
    track('sheets_start');
    const { loadGis, authorize, createSheet, spreadsheetBody } = await import('./sheets.js');
    await loadGis();
    const tok = await authorize();          // the Google permission window
    toast('Making your sheet');
    const exps = S.groupExpenses(gid).map(S.folded);
    const ids = [...new Set([...partiesOf(gid), ...exps.flatMap((e) => [...Object.keys(e.paid), ...Object.keys(e.owed)])])];
    const rows = groupRows({ expenses: exps, members: ids.map((id) => ({ id, name: S.pname(id, false) })), cur, category: (c) => CAT_NAMES[c] || c });
    const transfers = transfersFor(gid).map((t) => ({ ...t, from: partyName(gid, t.from, false), to: partyName(gid, t.to, false) }));
    const url = await createSheet(spreadsheetBody({ title: `${g.name} (Hisaab)`, rows, transfers, cur }), tok);
    track('share_sheets');
    const w = open(url, '_blank', 'noopener');
    if (!w) toast('Sheet created', { action: 'Open', onAction: () => open(url, '_blank', 'noopener'), ms: 15000 });
  } catch (e) {
    const why = /popup_failed/i.test(e.message) ? 'sheets_popup' : /cancelled|popup_closed|access_denied/i.test(e.message) ? 'sheets_cancel' : e.message === 'permission' ? 'sheets_denied' : 'sheets_failed';
    track(why);
    if (why === 'sheets_cancel') return;
    if (why === 'sheets_popup') return toast('Your browser blocked the Google window. Allow pop-ups for Hisaab, then try again.');
    toast(why === 'sheets_denied' ? 'Google did not allow that. Try again.' : 'Could not make the sheet. The CSV export always works.');
  }
}

// Balance card PNG: native share sheet with the image where supported, otherwise a download.
async function shareCard(gid) {
  const { balanceCard } = await import('./card.js');
  const g = st().groups[gid];
  const real = S.groupExpenses(gid).filter((e) => e.kind !== 'settle');
  const b = S.groupBalances(gid);
  const dates = real.map((e) => e.date);
  track('share_card');
  const blob = await balanceCard({
    title: g.name,
    subtitle: `${real.length} expense${real.length === 1 ? '' : 's'} · ${memberList(gid).length} people${dates.length ? ` · ${dateOnly(Math.min(...dates))} to ${dateOnly(Math.max(...dates))}` : ''}`,
    total: money(real.reduce((a, e) => a + e.amount, 0)),
    rows: transfersFor(gid).map((t) => ({ from: partyName(gid, t.from, false), to: partyName(gid, t.to, false), amount: money(t.amount), upi: gcur(gid) === '₹' ? contactOf(t.to).upi : '' })),
    people: [...new Set([...partiesOf(gid), ...Object.keys(b).filter((id) => b[id])])].map((id) => ({ name: partyName(gid, id, false), net: b[id] ? (b[id] > 0 ? '+' : '-') + money(Math.abs(b[id])) : 'settled', sign: Math.sign(b[id] || 0) })),
    footer: `Made with Hisaab · ${location.host}`,
  });
  const file = new File([blob], `${fileName(g.name)}-balances.png`, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: g.name, text: `${g.name} balances` }); return; } catch (x) { if (x.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  toast('Image saved. Send it from your gallery.');
}

// ---------- actions ----------
async function shareText(text, url) {
  if (navigator.share) { try { await navigator.share({ text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  open(waLink(url ? text + '\n' + url : text), '_blank', 'noopener');
}
async function groupLink(gid) {
  const code = await packGroup(st(), gid);
  return `${location.origin}${location.pathname}#/import/${code}`;
}
function recordSettle(gid, from, to, amount, date = Date.now()) {
  track('settle');
  return S.upsertExpense({ gid, kind: 'settle', desc: 'Settlement', amount, date, category: 'settle', paid: { [from]: amount }, owed: { [to]: amount }, split: { mode: 'exact', parts: { [to]: amount } } });
}

// Everyone who can pay or be paid: the members, and people who left but still owe or are owed.
const payers = (gid) => { const here = memberList(gid), b = S.groupBalances(gid); return [...here, ...Object.keys(b).filter((id) => b[id] && !here.includes(id))]; };
/** What `from` still has to give `to`. */
function dueTo(gid, from, to) {
  from = S.partyOf(gid, from); to = S.partyOf(gid, to);
  if (from === to) return 0;
  const t = transfersFor(gid).find((x) => x.from === from && x.to === to);
  if (t || st().groups[gid].simplify === false) return t?.amount || 0;
  const b = S.groupBalances(gid);
  return Math.max(0, Math.min(-(b[from] || 0), b[to] || 0));
}
/** Record money given by one person to another: any two people, any amount. What is owed is a suggestion only. */
function paySheet({ gid, from, to, gids = [gid] }) {
  const day = (d) => new Date(d - new Date(d).getTimezoneOffset() * 6e4).toISOString().slice(0, 10), today = day(Date.now());
  const pick = (id, label) => `<select class="input" id="${id}" aria-label="${label}" style="flex:1;min-width:0"></select>`;
  sheet(`<h3>Record a payment</h3>
    ${gids.length > 1 ? `<label class="field"><span>Group</span><select class="input" id="pg">${gids.map((g) => `<option value="${g}">${esc(st().groups[g].name)}</option>`).join('')}</select></label>` : ''}
    <div style="display:flex;align-items:center;gap:10px;margin:6px 0 14px">${pick('pf', 'Who paid')}<span class="muted small">paid</span>${pick('pt', 'Who got the money')}</div>
    <div class="amount-in card"><span class="faint" id="pc"></span><input id="sa" inputmode="decimal" placeholder="0" aria-label="Amount" autofocus></div>
    <div style="text-align:center"><button class="chip" id="pa" style="margin-top:10px" hidden></button></div>
    <p class="muted small" style="text-align:center;margin:10px 0 0" id="left" aria-live="polite"></p>
    <label class="field" style="margin-top:12px"><span>Date</span><input class="input" type="date" id="pd" value="${today}" max="${today}"></label>
    <a class="btn block" id="pu" hidden>${icon('wallet', 'sm')} Pay by UPI first</a>
    <button class="btn primary block" style="margin-top:10px" id="ok"></button>`, (el, close) => {
    const box = $('#sa', el), F = $('#pf', el), T = $('#pt', el), me = st().me;
    const is = (id) => (id === me ? 'You' : S.firstName(id)), amount = (n) => fmt(n, gcur(gid));
    const fill = () => {
      const opts = payers(gid).map((id) => `<option value="${id}">${esc(id === me ? 'You' : S.pname(id))}</option>`).join('');
      F.innerHTML = T.innerHTML = opts; F.value = from; T.value = to;
      $('#pc', el).textContent = gcur(gid);
    };
    const tell = () => {
      const a = readAmount(box.value), due = dueTo(gid, from, to), over = a - due;
      $('#ok', el).disabled = !a;
      $('#ok', el).innerHTML = `${icon('check', 'sm')} Record ${a ? esc(amount(a)) : 'payment'}`;
      $('#pa', el).hidden = !due || a === due; $('#pa', el).textContent = `Full ${amount(due)}`;
      $('#left', el).textContent = S.partyOf(gid, from) === S.partyOf(gid, to) ? 'They are one family here, so this changes no balance.' : !a ? (due ? `${is(from)} ${from === me ? 'owe' : 'owes'} ${to === me ? 'you' : is(to)} ${amount(due)}. Type what was paid, a part is fine.` : 'Type the amount')
        : !over ? 'Settles it in full' : over < 0 ? `${amount(-over)} left to pay` : `${amount(over)} more than owed. ${is(to)} will owe ${from === me ? 'you' : is(from)} ${amount(over)}`;
      const p = contactOf(to), u = $('#pu', el);
      u.hidden = !(a && from === me && p.upi && flag('upi') && gcur(gid) === '₹'); // UPI pays in rupees only
      if (!u.hidden) u.href = upiLink({ upi: p.upi, name: p.name, amount: a, note: st().groups[gid].name });
    };
    // Picking the same person on both sides swaps them.
    F.onchange = () => { if (F.value === to) to = from; from = F.value; T.value = to; tell(); };
    T.onchange = () => { if (T.value === from) from = to; to = T.value; F.value = from; tell(); };
    const pg = $('#pg', el);
    if (pg) pg.onchange = () => {
      gid = pg.value;
      const ids = payers(gid);
      from = idIn(gid, from); to = idIn(gid, to);
      if (!ids.includes(from)) from = ids.find((id) => id !== to);
      if (!ids.includes(to)) to = ids.find((id) => id !== from);
      fill(); tell();
    };
    fill();
    $('#pa', el).onclick = () => { box.value = dueTo(gid, from, to) / 100; tell(); };
    box.oninput = tell; tell();
    $('#ok', el).onclick = () => {
      const a = readAmount(box.value), d = $('#pd', el).value;
      if (!a) return;
      const id = recordSettle(gid, from, to, a, d && d !== today ? new Date(d + 'T12:00:00').getTime() : Date.now());
      const r = $('#ok', el).getBoundingClientRect(); FX.burst(r.left + r.width / 2, r.top, 26);
      close(); buzz(); render();
      toast('Payment recorded', { action: 'Undo', onAction: () => { S.softDelete(id); render(); } });
    };
  });
}

const payGroups = (id) => S.groupList().filter((g) => { const p = payers(g.id); return p.length > 1 && (!id || idsOf(id).some((k) => p.includes(k))); });
/** Record a payment with this person: in `gid`, or in any group you share. */
function payWith(who, gid) {
  const me = st().me, owed = (g) => Math.abs(pairwiseInGroup(g.id, who)), all = payGroups(who);
  const gs = gid ? all.filter((g) => g.id === gid) : all.sort((a, c) => owed(c) - owed(a));
  if (!gs.length) return;
  const g = gs[0].id, id = idIn(g, who), ids = payers(g), one = S.partyOf(g, id), t = transfersFor(g).filter((x) => x.from === one || x.to === one).sort((x) => (x.from === me || x.to === me ? -1 : 1))[0];
  paySheet({ gid: g, from: !t ? id : t.from === one ? id : t.from, to: t ? (t.to === one ? id : t.to) : (ids.includes(me) ? me : ids.find((x) => x !== id)), gids: gs.map((x) => x.id) });
}
/** Take someone out of the group, after asking. */
function askRemove(gid, id) {
  const g = st().groups[gid], adm = isAdminPid(gid, id), bal = S.groupBalances(gid)[id] || 0, kin = familyLeft(g, id);
  confirmSheet(`Remove ${S.pname(id)}?`, `${kin ? `What the family owes or gets back stays with ${S.pname(kin)}.` : bal ? `They still ${bal > 0 ? 'get back' : 'owe'} ${money(Math.abs(bal))} in this group.` : 'They will no longer show in this group.'} ${repeatNote(gid, id)}`.trim(), 'Remove', () => {
    const back = dropMember(gid, id);
    render();
    toast(`${S.firstName(id)} removed`, { action: 'Undo', onAction: () => { back(); if (adm) g.live.pendingRoles = { admins: { [Sync.remoteId(gid, id)]: true } }; S.save(); render(); } });
  });
}
/** Holding the plus button: the ways to add something. */
function plusMenu() {
  const { path } = parseHash(), all = payGroups(), here = st().groups[(path.match(/^\/g\/([\w-]+)/) || [])[1] || st().lastGroup], first = all.find((g) => g.id === here?.id) || all[0];
  const to = '/add' + (here && !here.deleted ? '?g=' + here.id : ''), more = to.includes('?') ? '&' : '?';
  const line = (x, ic, name, sub) => `<button class="row" data-x="${x}">${icon(ic)}<div class="main"><div class="t">${name}</div><div class="s">${sub}</div></div></button>`;
  buzz();
  sheet(`<h3>Add</h3><div class="list">${line('add', 'plus', 'Expense', 'Something was bought')}${first ? line('pay', 'swap', 'Record a payment', 'Someone gave money back, all or a part') : ''}${flag('scan') ? line('scan', 'camera', 'Bill or ticket', 'Photo, screenshot or PDF') : ''}</div>`, (el, close) => {
    const on = (x, fn) => { const b = el.querySelector(`[data-x=${x}]`); if (b) b.onclick = () => { close(); fn(); }; };
    on('add', () => go(to));
    on('scan', () => go(to + more + 'scan=1'));
    on('pay', () => {
      const t = transfersFor(first.id)[0], ids = payers(first.id), me = st().me;
      paySheet({ gid: first.id, from: t?.from || ids.find((x) => x !== me), to: t?.to || (ids.includes(me) ? me : ids[1]), gids: [first.id, ...all.map((g) => g.id).filter((x) => x !== first.id)] });
    });
  });
}
/** What a swipe on a row does, by its data-swipe. */
function swipeActions(what) {
  const [kind, id, gid] = what.split(' ');
  if (kind === 'exp') {
    if (!canEditExp(st().expenses[id])) return null;
    return {
      left: { label: 'Delete', icon: icon('trash'), cls: 'bad', gone: true, run: () => { S.softDelete(id); render(); toast('Deleted', { action: 'Undo', onAction: () => { S.softDelete(id, false); render(); } }); } },
      right: { label: 'Edit', icon: icon('edit'), run: () => go(`/e/${id}/edit`) },
    };
  }
  return {
    left: gid && isAdmin(gid) && memberList(gid).includes(id) ? { label: 'Remove', icon: icon('trash'), cls: 'bad', run: () => askRemove(gid, id) } : null,
    right: payGroups(id).length ? { label: 'Payment', icon: icon('swap'), run: () => payWith(id, gid) } : null,
  };
}

const ACT = {
  scanStop: async () => {
    draft.scanRun = null;
    draft.scan = { ...draft.scan, stage: 'error', again: true, err: 'Stopped. Type the bill below.' };
    renderScan();
    (await import('./receipt.js')).forgetReaders();
  },
  scanAgain: () => scanFile(draft.scan.file),
  fileOff: () => { draft.fileOff = !draft.fileOff; renderKept(); },
  newGroup: () => newGroupSheet(),
  newPerson: () => personSheet(null, (id) => go('/p/' + id)),
  editPerson: (b) => personSheet(b.dataset.id),
  toggleSimplify: (b) => { const g = st().groups[b.dataset.g]; g.simplify = g.simplify === false; g.simplifyAt = g.updatedAt = Date.now(); S.save(); render(); },
  addMember: (b) => { S.addMember(b.dataset.g, b.dataset.id); render(); },
  dropTrip: () => { draft.trip = null; if (draft.scan?.travel) draft.scan = null; renderScan(); renderForm(); },
  byNights: () => { const n = nightsOf(draft.trip), ids = Object.keys(draftOwed()); draft.split = { mode: 'shares', parts: Object.fromEntries((ids.length ? ids : draftUnits()).map((id) => [id, n * countsAs(draft.gid, id)])) }; draft.touched.split = 1; renderForm(); renderPreview(); toast('Set how many nights each person stayed'); },
  tripDates: (b) => { const g = st().groups[b.dataset.g]; Object.assign(g, { start: +b.dataset.from, end: +b.dataset.to }); S.settingsChanged(g); S.save(); render(); toast('Trip dates saved'); },
  copyInbox: async (b) => {
    try {
      // Safari allows the copy only in the tap itself, so the text may follow as a promise.
      const t = Inbox.code().then((c) => Inbox.BASE + c);
      await (window.ClipboardItem ? navigator.clipboard.write([new ClipboardItem({ 'text/plain': t.then((c) => new Blob([c], { type: 'text/plain' })) })]) : navigator.clipboard.writeText(await t));
      toast('Address copied. Paste it in the shortcut.', { ms: 6000 });
    } catch { toast('Could not copy. Check your connection and try again.'); }
  },
  pastePic: async () => {
    try {
      for (const it of await navigator.clipboard.read()) {
        const type = it.types.find((t) => t.startsWith('image/'));
        if (type) { const b = await it.getType(type); return scanFile(new File([b], 'pasted', { type: b.type || type })); }
      }
      toast('No picture is copied. In Photos tap Share, then Copy Photo.', { ms: 7000 });
    } catch { toast('Nothing was pasted. Copy a screenshot, tap Paste here, then tap the small Paste bubble.', { ms: 7000 }); }
  },
  copyRef: async (b) => { try { await navigator.clipboard.writeText(b.dataset.ref); toast(`Copied ${b.dataset.ref}`); } catch { toast(b.dataset.ref); } },
  preset: (b) => { const f = { ...(st().settings.flags || {}) }; EXTRAS.forEach((k) => (f[k] = b.dataset.p === 'all')); st().settings.flags = f; S.save(); buzz(); render(); },
  speak: () => draft?.items && draft.split.mode === 'items' && !Q.get('q')
    ? listen(tellBill, draft.gid, { items: draft.items })
    : listen((t) => addSpoken(t), draft?.gid, { live: (said) => tryOut(() => said && hear(said)) }),
  scan: () => $('#file')?.click(),
  sampleBill: async () => { const r = await fetch('assets/sample-bill.jpg'); const b = await r.blob(); scanFile(new File([b], 'sample-bill.jpg', { type: 'image/jpeg' })); },
  countToo: () => { draft.any = true; applyParse(); render(); },
  theyPaid: () => { const p = payerDoubt(draft.text, draft.parsed, parseCtx().people); if (!p) return; draft.text = p.text; applyParse(); render(); },
  oneExpense: () => { draft.one = true; applyParse(); render(); },
  clearSmart: () => { if (draft.id) { draft.text = draft.seen = ''; draft.parsed = null; render(); return; } dropDraft(); const g = draft.gid; draft = { ...newDraft(g), key: draft.key }; render(); },
  multiPay: () => { draft.multiPay = !draft.multiPay; draft.touched.paid = 1; if (draft.multiPay) { const t = draftAmount(); const id = Object.keys(draft.paid)[0] || st().me; draft.paid = { [id]: t }; } else { draft.paid = { [Object.keys(draft.paid).find((k) => draft.paid[k] > 0) || st().me]: 0 }; } renderForm(); renderPreview(); },
  eqAll: () => { draft.split.parts = equalParts(draft.gid, draftMembers()); draft.touched.split = 1; renderForm(); renderPreview(); },
  eqNone: () => { draft.split.parts = {}; draft.touched.split = 1; renderForm(); renderPreview(); },
  fillRest: () => {
    const total = draftAmount();
    const ids = draftUnits().filter((id) => !(draft.split.parts[id] > 0));
    if (!ids.length) return;
    Object.assign(draft.split.parts, allocate(total - sumVals(draftOwed()), equalParts(draft.gid, ids)));
    renderForm();
  },
  addItem: () => { draft.items.push({ name: 'Item', amount: 0, who: draftUnits() }); renderForm(); },
  addPersonDraft: () => {
    sheet(`<h3>Add person</h3><form id="ap"><input class="input" name="n" required maxlength="40" placeholder="Name" autofocus><button class="btn primary block" style="margin-top:12px">Add</button></form>`, (el, close) => {
      $('#ap', el).onsubmit = (e) => {
        e.preventDefault();
        const id = S.addPerson(e.target.n.value);
        const g = st().groups[draft.gid];
        if (g) S.addMember(g.id, id);
        if (draft.split.mode === 'equal') draft.split.parts[id] = countsAs(draft.gid, id);
        close(); renderForm(); renderPreview();
      };
    });
  },
  settle: (b) => {
    const { g, from, to } = b.dataset;
    if (from) return paySheet({ gid: g, from, to });
    const t = transfersFor(g)[0], ids = payers(g);
    paySheet({ gid: g, from: t?.from || ids.find((id) => id !== st().me), to: t?.to || (ids.includes(st().me) ? st().me : ids[1]) });
  },
  payPerson: (b) => payWith(b.dataset.id),
  samePerson: (b) => {
    const { id, b: twin } = b.dataset, all = idsOf(twin);
    const set = (to) => { for (const k of all) S.own(k, { same: to || (k === twin ? undefined : twin) }); S.save(); render(); };
    set(id);
    toast(`Counted as one ${S.person(id).name}`, { action: 'Undo', onAction: () => set(null) });
  },
  notSame: (b) => { const { id, b: twin } = b.dataset; S.own(id, { notSame: [...(S.person(id).notSame || []), twin] }); S.save(); render(); },
  splitPerson: (b) => { const { id } = b.dataset, all = idsOf(id).slice(1); for (const k of all) S.own(k, { same: undefined }); S.own(id, { notSame: [...(S.person(id).notSame || []), ...all] }); S.save(); render(); },
  settleAll: (b) => {
    const id = b.dataset.id, me = st().me;
    const rows = S.groupList().filter((g) => idsOf(id).some((k) => g.members.includes(k)) && g.members.includes(me)).map((g) => ({ g, n: pairwiseInGroup(g.id, id) })).filter((x) => x.n);
    if (!rows.length) return;
    const name = S.person(id).name;
    confirmSheet(`Settle in full with ${name}?`, `This records: ${rows.map(({ g, n }) => `${n > 0 ? `${name} paid you` : `you paid ${name}`} ${fmt(Math.abs(n), gcur(g.id))} in ${g.name}`).join(', ')}. For a part, use Record a payment.`, 'Record in full', () => {
      const made = rows.map(({ g, n }) => (n > 0 ? recordSettle(g.id, idIn(g.id, id), me, n) : recordSettle(g.id, me, idIn(g.id, id), -n)));
      render();
      toast('Settled', { action: 'Undo', onAction: () => { made.forEach((x) => S.softDelete(x)); render(); } });
    }, false);
  },
  remind: (b) => {
    const { from, to, g } = b.dataset;
    const amt = +b.dataset.amt;
    const p = contactOf(from), r = contactOf(to);
    const c = g ? gcur(g) : cur(), upi = r.upi && c === '₹' ? `\nPay by UPI: ${r.upi}` : '';
    const text = `Hi ${p.name.split(' ')[0]}, quick reminder from Hisaab: you owe ${to === st().me ? 'me' : r.name} ${fmt(amt, c)} for ${st().groups[g]?.name || 'our expenses'}.${upi}`;
    if (p.phone) open(waLink(text, p.phone), '_blank', 'noopener'); else shareText(text);
    if (to === st().me) { (st().settings.reminded ||= {})[rootOf(from)] = Date.now(); S.save(); }
  },
  remindPerson: (b) => {
    const p = contactOf(b.dataset.id);
    const say = (sign) => netsWith(p.id).filter(([, n]) => n * sign > 0).map(([c, n]) => fmt(Math.abs(n), c)).join(' and '), back = say(-1);
    const me = S.person(st().me);
    const text = `Hi ${p.name.split(' ')[0]}, quick reminder from Hisaab: you owe me ${say(1)}${back ? `, and I owe you ${back}` : ''}.${me.upi && netsWith(p.id).some(([c, n]) => c === '₹' && n > 0) ? `\nPay by UPI: ${me.upi}` : ''}`;
    if (p.phone) open(waLink(text, p.phone), '_blank', 'noopener'); else shareText(text);
    (st().settings.reminded ||= {})[p.id] = Date.now();
    S.save();
    track('remind');
    setTimeout(render, 800);
  },
  copyJoin: async () => { try { await navigator.clipboard.writeText(location.href); toast('Link copied. Open Hisaab from your Home Screen and tap Open a group link.', { ms: 8000 }); } catch { toast('Could not copy. Copy the address at the bottom of Safari.'); } },
  reload: (b) => reload(b.dataset.g),
  retrySend: () => { flushPhotos(); reload($('#wait')?.dataset.g); },
  openLink: () => linkSheet(),
  notifyBill: (b) => {
    const e = st().expenses[b.dataset.id];
    const payer = Object.keys(e.paid).map((k) => S.pname(k, false)).join(' & ');
    const lines = Object.entries(e.owed).map(([k, v]) => `• ${S.pname(k, false)}: ${money(v)}`);
    const me = S.person(st().me);
    const text = `*${e.desc}* · ${money(e.amount)} · ${dateOnly(e.date)}\nPaid by ${payer}\n${lines.join('\n')}${e.paid[st().me] && me.upi && gcur(e.gid) === '₹' ? `\n\nPay me by UPI: ${me.upi}` : ''}`;
    shareText(text);
  },
  // The three dots of an expense: the edits people make most, without leaving the page they are on.
  expMenu: (b) => {
    const id = b.dataset.id, e = st().expenses[id];
    if (!e) return;
    const gid = e.gid, settle = e.kind === 'settle', may = canEditExp(e), c = gcur(gid);
    const payers = Object.keys(e.paid), even = !settle && !e.items?.length && e.split?.mode === 'equal';
    const d = { cat: e.category, payer: payers.length === 1 ? payers[0] : null, in: even ? Object.keys(e.split.parts).filter((k) => e.split.parts[k]) : [] };
    const people = [...new Set([...memberList(gid), ...payers])], units = even ? [...new Set([...unitsOf(gid), ...d.in])] : [];
    const chip = (k, attr, on, label) => `<button type="button" class="chip" ${attr}="${k}" aria-pressed="${on}">${label}</button>`;
    const scales = settle || even || ['percent', 'shares'].includes(e.split?.mode);
    sheet(`<h3 class="qe-h"><span class="cat ${settle ? 'settle' : ''}">${settle ? icon('swap') : expIcon(e)}</span><span>${esc(e.desc)}<small>${esc(fmt(e.amount, c))} · ${fmtDate(e.date)} · ${esc(st().groups[gid]?.name)}</small></span></h3>
      ${!may ? `<p class="muted small">Added by ${esc(S.pname(e.by))}. Only they, their family or a group admin can change it.</p><div class="btns"><button class="btn primary" data-open>Open</button></div>` : `<form id="qe">
      ${settle ? '' : `<div class="qe-l">Type</div><div class="chips" id="qcat">${Object.keys(CATEGORIES).concat('general').map((k) => `<button type="button" class="chip plain" data-c="${k}" aria-pressed="${k === d.cat}">${catIcon(k)} ${CAT_NAMES[k]}</button>`).join('')}</div>
      <div class="qe-l">Paid by${d.payer ? '' : ` <span class="faint">${payers.map((k) => `${esc(S.firstName(k))} ${esc(fmt(e.paid[k], c))}`).join(', ')}</span>`}</div><div class="chips" id="qpay">${people.map((k) => chip(k, 'data-p', k === d.payer, av(k) + esc(S.firstName(k)))).join('')}</div>
      ${even ? `<div class="qe-l">Split equally between</div><div class="chips" id="qin">${units.map((k) => chip(k, 'data-i', d.in.includes(k), av(k) + esc(partyName(gid, k, true, unitOf)))).join('')}</div>` : ''}
      <label class="field" style="margin-top:14px"><span>Name</span><input class="input" name="desc" maxlength="80" value="${esc(e.desc)}"></label>`}
      <div class="qe-2"><label class="field"><span>Amount</span><input class="input" name="amt" inputmode="decimal" value="${e.amount / 100}" ${scales && !settle ? '' : 'disabled'}></label>
      <label class="field"><span>Date</span><input class="input" name="date" type="date" value="${isoDate(e.date)}"></label></div>
      <p class="small neg" id="qerr" role="alert" hidden></p>
      <div class="qe-save"><button class="btn primary block" type="submit">Save</button></div></form>
      <div class="btns" style="margin-top:10px"><button class="btn" data-open>Open</button><button class="btn" data-full>${icon('edit', 'sm')} Edit everything</button><button class="btn danger" data-del aria-label="Delete">${icon('trash', 'sm')}</button></div>`}`, (el, close) => {
      const on = (sel, f) => el.querySelector(sel)?.addEventListener('click', f);
      const press = (box, attr, is) => $$(`#${box} [${attr}]`, el).forEach((x) => x.setAttribute('aria-pressed', is(x.getAttribute(attr))));
      on('[data-open]', () => { close(); go('/e/' + id); });
      on('[data-full]', () => { close(); go(`/e/${id}/edit`); });
      on('[data-del]', () => { close(); S.softDelete(id); render(); toast('Deleted', { action: 'Undo', onAction: () => { S.softDelete(id, false); render(); } }); });
      on('#qcat', (ev) => { const k = ev.target.closest('[data-c]')?.dataset.c; if (k) { d.cat = k; press('qcat', 'data-c', (x) => x === k); } });
      on('#qpay', (ev) => { const k = ev.target.closest('[data-p]')?.dataset.p; if (k) { d.payer = k; press('qpay', 'data-p', (x) => x === k); } });
      on('#qin', (ev) => { const k = ev.target.closest('[data-i]')?.dataset.i; if (k) { d.in = d.in.includes(k) ? d.in.filter((x) => x !== k) : [...d.in, k]; press('qin', 'data-i', (x) => d.in.includes(x)); } });
      const f = el.querySelector('#qe');
      if (f) f.onsubmit = (ev) => {
        ev.preventDefault();
        const now = st().expenses[id], was = clone(now), ch = {};
        const say = (t) => { const q = el.querySelector('#qerr'); q.textContent = t; q.hidden = false; };
        const amount = f.amt.disabled ? now.amount : readAmount(f.amt.value), desc = settle ? now.desc : f.desc.value.trim();
        if (!amount) return say('Type an amount.');
        if (!desc) return say('Type a name.');
        if (even && !d.in.length) return say('Pick at least one person to split with.');
        if (amount !== now.amount && !d.payer) return say('Several people paid. Pick one, or use Edit everything.');
        if (f.date.value && f.date.value !== isoDate(now.date)) { const [y, m, day] = f.date.value.split('-'), t = new Date(now.date); t.setFullYear(+y, m - 1, +day); ch.date = t.getTime(); }
        if (!settle) {
          if (desc !== now.desc) ch.desc = desc;
          if (d.cat !== now.category) { ch.category = d.cat; keepCat(desc, d.cat); }
          const same = even && d.in.length === Object.keys(now.split.parts).filter((k) => now.split.parts[k]).length && d.in.every((k) => now.split.parts[k]);
          if (amount !== now.amount) ch.amount = amount;
          if (even && !same) ch.split = { mode: 'equal', parts: equalParts(gid, d.in) };
          if (ch.amount || ch.split) ch.owed = computeOwed(amount, ch.split || now.split);
          if (d.payer && (ch.amount || Object.keys(now.paid).length !== 1 || !(d.payer in now.paid))) ch.paid = { [d.payer]: amount };
        }
        close();
        if (!Object.keys(ch).length) return;
        S.upsertExpense({ id, ...ch }); S.flush(); buzz(); render();
        toast('Saved', { action: 'Undo', onAction: () => { S.upsertExpense({ id, ...Object.fromEntries(Object.keys(ch).map((k) => [k, was[k]])) }); render(); } });
      };
    });
  },
  delExpense: (b) => {
    const id = b.dataset.id;
    const gid = st().expenses[id].gid;
    S.softDelete(id);
    leave('/g/' + gid, (p) => !p.startsWith('/e/') && p !== '/add');
    toast('Deleted', { action: 'Undo', onAction: () => { S.softDelete(id, false); render(); } });
  },
  restore: (b) => { S.softDelete(b.dataset.id, false); render(); },
  shareGroup: (b) => {
    const gid = b.dataset.g;
    sheet(`<h3>Share ${esc(st().groups[gid].name)}</h3>
      <div class="list">
        ${flag('liveGroups') ? '' : '<template>'}<button class="row" data-s="live">${icon('users')}<div class="main"><div class="t">${st().groups[gid].live?.key ? 'Send the live link' : 'Make it live and share'}</div><div class="s">Friends open it, add expenses, everyone stays in sync</div></div></button>
        ${flag('liveGroups') ? '' : '</template>'}${flag('whatsapp') ? '' : '<template>'}<button class="row" data-s="wa">${icon('whatsapp')}<div class="main"><div class="t">WhatsApp summary</div><div class="s">Who pays whom, as a message</div></div></button>
        ${flag('whatsapp') ? '' : '</template>'}<button class="row" data-s="link">${icon('link')}<div class="main"><div class="t">Share a copy of this group</div><div class="s">Others open the link and get every expense</div></div></button>
        <button class="row" data-s="img">${icon('share')}<div class="main"><div class="t">Balance card image</div><div class="s">A picture of who pays whom, best for WhatsApp</div></div></button>
        ${flag('sheetsExport') ? '' : '<template>'}<button class="row" data-s="gs">${icon('file')}<div class="main"><div class="t">Google Sheets</div><div class="s">Makes a new sheet in your Google Drive</div></div></button>
        ${flag('sheetsExport') ? '' : '</template>'}<button class="row" data-s="csv">${icon('download')}<div class="main"><div class="t">Spreadsheet (CSV)</div><div class="s">Opens in Excel or Google Sheets, imports into Splitwise</div></div></button>
        <button class="row" data-s="pdf">${icon('file')}<div class="main"><div class="t">PDF report</div><div class="s">Balances, per person totals, all expenses</div></div></button>
      </div>`, (el, close) => {
      (el.querySelector('[data-s=live]') || {}).onclick = (e) => busy(e.currentTarget, async () => {
        const g = st().groups[gid];
        const wasLive = !!st().groups[gid].live?.key;
        await goLive(gid);
        if (!wasLive) track('live_create');
        close();
        render();
        const url = Sync.liveLink(gid);
        const text = `Join "${g.name}" on Hisaab to add and see our shared expenses:`;
        if (navigator.share) { try { await navigator.share({ title: g.name, text, url }); return; } catch (x) { if (x.name === 'AbortError') return; } }
        open(waLink(text + '\n' + url), '_blank', 'noopener');
      });
      el.querySelector('[data-s=img]').onclick = (e) => busy(e.currentTarget, async () => { await shareCard(gid); close(); });
      (el.querySelector('[data-s=wa]') || {}).onclick = () => { close(); const real = S.groupExpenses(gid).filter((e) => e.kind !== 'settle'); shareText(groupSummaryText({ group: st().groups[gid], transfers: transfersFor(gid), totals: { total: real.reduce((s, e) => s + e.amount, 0) }, name: (id) => partyName(gid, id, false), cur: gcur(gid) })); };
      el.querySelector('[data-s=link]').onclick = (e) => busy(e.currentTarget, async () => {
        const url = await groupLink(gid);
        close();
        if (url.length > 7000) toast('Big group: the link is long, WhatsApp may cut it. Prefer PDF.');
        if (navigator.share) { try { await navigator.share({ title: st().groups[gid].name, text: `${st().groups[gid].name} on Hisaab`, url }); return; } catch (x) { if (x.name === 'AbortError') return; } }
        try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { prompt('Copy this link', url); }
      });
      const gs = el.querySelector('[data-s=gs]');
      if (gs) gs.onclick = (e) => { const b = e.currentTarget; b.disabled = true; exportSheet(gid).finally(() => { b.disabled = false; close(); }); };
      el.querySelector('[data-s=csv]').onclick = (e) => busy(e.currentTarget, async () => { await exportCSV(gid); close(); });
      el.querySelector('[data-s=pdf]').onclick = () => { track('share_pdf'); close(); go(`/g/${gid}/report`); };
    });
  },
  inviteGroup: (b) => ACT.shareGroup(b),
  invitePerson: (b) => busy(b, async () => {
    const { g: gid, id } = b.dataset;
    await goLive(gid);
    const g = st().groups[gid], p = contactOf(id);
    const url = Sync.liveLink(gid) + '?as=' + encodeURIComponent(Sync.remoteId(gid, id));
    const text = `Hi ${p.name.split(' ')[0]}, I added you to "${g.name}" on Hisaab. Open this to see our expenses and add yours:`;
    if (p.phone) open(waLink(text + '\n' + url, p.phone), '_blank', 'noopener'); else await shareText(text, url);
    render();
  }),
  contactsToGroup: (b) => busy(b, async () => {
    const g = st().groups[b.dataset.g];
    const picked = await pickContacts();
    for (const c of picked) { const id = S.addPerson(c.name, c.phone ? { phone: c.phone } : {}); if (c.phone && !S.person(id).phone) S.own(id, { phone: c.phone }); S.addMember(g.id, id); }
    S.save(); render();
    if (picked.length) toast(`Added ${picked.map((c) => c.name.split(' ')[0]).join(', ')}`);
  }),
  groupMenu: (b) => {
    const g = st().groups[b.dataset.g];
    if (!isAdmin(g.id)) {
      sheet(`<h3>${esc(g.name)}</h3><p class="muted small">${ADMIN_ONLY}: rename, trip settings, people and the invite link. Ask ${(g.live?.admins || []).filter((p) => p !== st().me).map((p) => esc(S.firstName(p))).join(' or ') || 'the creator'}.</p>
        <div class="btns" style="margin-top:12px"><button class="btn" data-x="arch">${g.archived ? 'Unarchive' : 'Archive'}</button><button class="btn danger" data-x="del">${icon('trash', 'sm')} Remove from this phone</button></div>`, (el, close) => {
        el.querySelector('[data-x=arch]').onclick = () => { g.archived = !g.archived; g.updatedAt = Date.now(); S.save(); close(); go('/groups'); };
        el.querySelector('[data-x=del]').onclick = () => { close(); confirmSheet(`Remove ${g.name} from this phone?`, 'The group stays for everyone else. You can rejoin with the link.', 'Remove', () => { g.deleted = true; g.updatedAt = Date.now(); S.save(); if (g.live?.key) Sync.sync(g.id, { push: false }); go('/groups'); }); };
      });
      return;
    }
    sheet(`<h3>${esc(g.name)}</h3>
      <form id="rn"><label class="field"><span>Name</span><input class="input" name="n" value="${esc(g.name)}" maxlength="50"></label><button class="btn block">Rename</button></form>
      <form id="trip" style="margin-top:16px"><h3 style="font-size:16px;margin:0 0 10px">Trip settings</h3>
        <div style="display:flex;gap:8px"><label class="field" style="flex:1"><span>Currency</span><select class="input" name="cur">${['₹', '$', '€', '£', 'AED ', 'S$', '฿', '¥', 'Rp ', 'RM ', 'A$', 'C$', 'NPR ', 'LKR '].map((c) => `<option value="${c}" ${c === gcur(g.id) ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
        <label class="field" style="flex:1.4"><span>Budget (optional)</span><input class="input" name="budget" inputmode="decimal" placeholder="50000" value="${g.budget ? g.budget / 100 : ''}"></label></div>
        <div style="display:flex;gap:8px"><label class="field" style="flex:1"><span>From</span><input class="input" type="date" name="start" value="${g.start ? isoDate(g.start) : ''}"></label><label class="field" style="flex:1"><span>To</span><input class="input" type="date" name="end" value="${g.end ? isoDate(g.end) : ''}"></label></div>
        <button class="btn block">Save trip settings</button>
        <p class="faint small" style="margin:6px 4px 0">With dates, the group shows how much you can spend each day to stay on budget.</p></form>
      <label class="split-row" style="margin-top:12px"><input type="checkbox" id="gf" ${keepsFiles(g.id) ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--accent)"><span class="name">Save bill photos and files<br><span class="faint small">Turning this off does not delete files already saved.</span></span></label>
      ${g.live?.key ? `<button class="btn block" style="margin-top:12px" data-x="rotate">${icon('link', 'sm')} Make a new live link</button><p class="faint small" style="margin:6px 4px 0">The old link stops working. Use it if the link reached the wrong person.</p>` : ''}
      <div class="btns" style="margin-top:12px"><button class="btn" data-x="arch">${g.archived ? 'Unarchive' : 'Archive'}</button><button class="btn danger" data-x="del">${icon('trash', 'sm')} Delete</button></div>`, (el, close) => {
      $('#rn', el).onsubmit = (e) => { e.preventDefault(); g.name = e.target.n.value.trim().slice(0, 50) || g.name; g.nameAt = Math.max(Date.now(), (g.nameAt || 0) + 1); S.save(); close(); render(); };
      $('#gf', el).onchange = (e) => { g.files = e.target.checked; S.settingsChanged(g); S.save(); toast(g.files ? 'New bill files are saved' : 'New bill files are not saved. Old ones stay.'); };
      $('#trip', el).onsubmit = (e) => {
        e.preventDefault();
        const f = e.target, at = (v) => (v ? new Date(v + 'T12:00:00').getTime() : null);
        const start = at(f.start.value), end = at(f.end.value);
        if (start && end && end < start) { toast('The end date is before the start date'); return; }
        Object.assign(g, { cur: f.cur.value, budget: readAmount(f.budget.value) || null, start, end }); S.settingsChanged(g);
        S.save(); close(); render(); toast('Trip settings saved');
      };
      el.querySelector('[data-x=rotate]')?.addEventListener('click', (e) => busy(e.currentTarget, async () => { await Sync.rotate(g.id); close(); toast('New link ready. Share it again with your group.'); render(); }));
      el.querySelector('[data-x=arch]').onclick = () => { g.archived = !g.archived; g.updatedAt = Date.now(); S.save(); close(); go('/groups'); };
      el.querySelector('[data-x=del]').onclick = () => { close(); confirmSheet(`Delete ${g.name}?`, 'The group and its expenses disappear from your lists. You can undo right after.', 'Delete', () => { const undo = deleteGroup(g); go('/groups'); toast('Group deleted', { action: 'Undo', onAction: undo }); }); };
    });
  },
  reportSave: (b) => { const f = pdfNow(b, keepPDF, IPHONE && 'Save'); if (f) keepPDF(f); },
  reportShare: (b) => { const f = pdfNow(b, sharePDF, 'Share'); if (f) sharePDF(f); },
  approveClaim: (b) => claimOp(b, 'approve'),
  rejectClaim: (b) => claimOp(b, 'reject'),
  fund: (b) => {
    const gid = b.dataset.g, f = fundStatus(S.groupExpenses(gid)), ids = memberList(gid), units = partiesOf(gid), holder = f?.holder && ids.includes(f.holder) ? f.holder : st().me;
    const given = fundStatus(S.groupExpenses(gid).map(S.folded)), none = given ? units.filter((id) => !given.got[id]) : [], on = none.length ? none : units;
    inCur(gid, () => sheet(`<h3>Trip fund</h3><p class="muted small" style="margin:-4px 0 12px">Everyone gives money to one person, who then pays for the group. Tick who has given.</p>
      <form id="fd"><div style="display:flex;gap:8px"><label class="field" style="flex:1"><span>Each gives</span><input class="input" name="amt" inputmode="decimal" placeholder="5000" required></label>
      <label class="field" style="flex:1"><span>Kept by</span><select class="input" name="holder">${ids.map((id) => `<option value="${id}" ${id === holder ? 'selected' : ''}>${esc(S.pname(id))}</option>`).join('')}</select></label></div>
      ${units.map((id) => `<label class="split-row"><input type="checkbox" name="who" value="${id}" ${on.includes(id) ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--accent)">${av(id, 'sm')}<span class="name">${esc(partyName(gid, id))}${countsAs(gid, id) > 1 ? ` <span class="tag">× ${countsAs(gid, id)}</span>` : ''}</span></label>`).join('')}
      <button class="btn primary block" style="margin-top:12px">Save</button></form>`, (el, close) => {
      $('#fd', el).onsubmit = (e) => {
        e.preventDefault();
        const d = new FormData(e.target), each = readAmount(d.get('amt')), to = d.get('holder'), who = d.getAll('who');
        if (each <= 0) { toast('Type how much each person gives'); return; }
        if (!who.length) { toast('Tick who has given'); return; }
        const made = who.map((id) => { const amount = each * countsAs(gid, id); return S.upsertExpense({ gid, kind: 'settle', fund: 1, desc: 'Trip fund', amount, date: Date.now(), category: 'settle', paid: { [id]: amount }, owed: { [to]: amount }, split: { mode: 'exact', parts: { [to]: amount } } }); });
        close(); render(); toast('Added to the trip fund', { action: 'Undo', onAction: () => { made.forEach((id) => S.softDelete(id)); render(); } });
      };
    }));
  },
  weights: (b) => {
    const gid = b.dataset.g, g = st().groups[gid], added = [];
    // What the sheet says now: for each person a count, or the person whose family they are in.
    let weights = { ...g.weights }, families = { ...g.families };
    for (const [id, head] of Object.entries(g.live?.asks || {})) if (memberList(gid).includes(id) && memberList(gid).includes(head)) S.joinFamily(families, weights, id, head);
    if (b.dataset.id) S.joinFamily(families, weights, b.dataset.id, b.dataset.head);
    const ids = () => [...memberList(gid), ...added.map((p) => p.id)], nm = (id) => added.find((p) => p.id === id)?.name || S.firstName(id), full = (id) => added.find((p) => p.id === id)?.name || S.pname(id);
    const label = (h) => (ids().some((x) => families[x] === h) ? (h === st().me ? 'Your family' : `${nm(h)}'s family`) : nm(h));
    sheet(`<h3>Couples and families</h3><p class="muted small" style="margin:-4px 0 12px">A family pays one share and has one balance. Everyone in it keeps their own name and phone. Older expenses stay as they are.</p>
      <form id="wt"><div id="wr"></div>
      <div class="quick" style="margin-top:12px"><input id="wn" placeholder="Add a partner: Himi" maxlength="40" autocomplete="off" aria-label="Name of a new person"><button class="mic" type="button" id="wa" aria-label="Add this person">${icon('plus')}</button></div>
      <div class="note" id="wp" style="margin-top:12px;display:block" aria-live="polite"></div>
      <button class="btn primary block" style="margin-top:12px">Save</button></form>`, (el, close) => {
      const draw = () => {
        const all = ids(), heads = all.filter((id) => !families[id]);
        $('#wr', el).innerHTML = all.map((id) => `<label class="split-row">${added.some((p) => p.id === id) ? avName(full(id), 'sm') : av(id, 'sm')}<span class="name">${esc(full(id))}</span><select class="input" name="${id}" style="width:150px">${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}" ${!families[id] && (weights[id] || 1) === n ? 'selected' : ''}>${n} ${n === 1 ? 'share' : 'shares'}</option>`).join('')}${heads.filter((h) => h !== id).map((h) => `<option value="f:${h}" ${families[id] === h ? 'selected' : ''}>with ${esc(nm(h) === 'You' ? 'you' : nm(h))}</option>`).join('')}</select></label>`).join('');
        // What it means, before anything is saved.
        const c = gcur(gid), one = allocate(100000, Object.fromEntries(heads.map((h) => [h, weights[h] || 1])));
        const net = balances(S.groupExpenses(gid).map((e) => foldExp(e, (id) => families[id] || id))), due = Object.entries(net).map(([h, n]) => `${esc(label(h))} ${n > 0 ? (h === st().me && label(h) === 'You' ? 'get back' : 'gets back') : h === st().me && label(h) === 'You' ? 'owe' : 'owes'} ${esc(fmt(Math.abs(n), c))}`);
        $('#wp', el).innerHTML = `<b>Dinner ${esc(fmt(100000, c))}:</b> ${heads.map((h) => `${esc(label(h))} ${esc(fmt(one[h], c))}`).join(', ')}${S.groupExpenses(gid).length ? `<br><b>Balances after saving:</b> ${due.join(', ') || 'all settled up'}` : ''}`;
      };
      $('#wr', el).onchange = ({ target: { name: id, value: v } }) => {
        if (v.startsWith('f:')) S.joinFamily(families, weights, id, v.slice(2));
        else { S.joinFamily(families, weights, id, null); if (+v > 1) weights[id] = +v; else delete weights[id]; }
        draw();
      };
      const add = () => {
        const name = $('#wn', el).value.trim(); if (!name) return;
        if (sameName(name, ids().map((id) => ({ id, name: full(id) })))) { toast(`${name} is in this group already`); return; }
        added.push({ id: 'new:' + S.uid(), name }); $('#wn', el).value = ''; draw();
      };
      $('#wa', el).onclick = add;
      $('#wn', el).onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
      draw();
      $('#wt', el).onsubmit = (e) => {
        e.preventDefault(); add();
        if ($('#wn', el).value.trim()) return;
        const real = Object.fromEntries(added.map((p) => [p.id, S.addPerson(p.name)])), f = (id) => real[id] || id;
        for (const id of Object.values(real)) S.addMember(gid, id);
        g.weights = Object.fromEntries(Object.entries(weights).filter(([, n]) => n > 1).map(([id, n]) => [f(id), n]));
        g.families = Object.fromEntries(Object.entries(families).map(([id, h]) => [f(id), f(h)]));
        S.settingsChanged(g);
        answered(gid);
        S.save(); close(); render();
        const who = Object.values(real)[0];
        toast(who ? `${S.firstName(who)} is in the group` : 'Saved', who && flag('liveGroups') ? { action: 'Send the link', ms: 10000, onAction: () => ACT.invitePerson({ dataset: { g: gid, id: who }, classList: { add() {}, remove() {} } }) } : undefined);
      };
    });
  },
  familyYes: (b) => {
    const { g: gid, id, head } = b.dataset, g = st().groups[gid], families = { ...g.families }, weights = { ...g.weights };
    S.joinFamily(families, weights, id, head);
    Object.assign(g, { families, weights });
    S.settingsChanged(g);
    answered(gid, [id]);
    S.save(); render(); toast(`${S.firstName(id)} is in ${unitOf(gid, id) === st().me ? 'your' : `${S.firstName(unitOf(gid, id), false)}'s`} family`);
  },
  familyNo: (b) => { answered(b.dataset.g, [b.dataset.id]); S.save(); render(); toast(`${S.firstName(b.dataset.id)} counts as one more share`); },
  managePerson: (b) => {
    const { g: gid, id } = b.dataset;
    const g = st().groups[gid], here = !!g && memberList(gid).includes(id);
    const adm = isAdminPid(gid, id), manage = here && isAdmin(gid); // local groups: you manage everyone; live groups: admins only
    const bal = g ? S.groupBalances(gid)[id] || 0 : 0, owesMe = g ? dueTo(gid, id, st().me) : 0;
    const line = (x, ic, name) => `<button class="row" data-x="${x}">${icon(ic)}<div class="main"><div class="t">${name}</div></div></button>`;
    sheet(`<h3>${esc(S.pname(id))}</h3>
      <div class="list" style="margin-bottom:12px">${payGroups(id).length ? line('pay', 'swap', 'Record a payment') : ''}${owesMe && flag('whatsapp') ? line('remind', 'bell', `Remind about ${esc(fmt(owesMe, gcur(gid)))}`) : ''}${line('see', 'user', 'See expenses and balance')}${!g ? line('edit', 'edit', 'Edit name, phone, UPI') : ''}</div>
      ${!manage ? '' : g.live?.key ? `<button class="btn block" data-x="role">${icon('user', 'sm')} ${adm ? 'Remove admin rights' : 'Make group admin'}</button>
      <p class="faint small" style="margin:6px 4px 12px">${adm ? 'They keep adding and editing their own entries.' : 'Admins can add or remove people, change settings and edit anyone\'s entries.'}</p>` : `<a class="btn block" href="#/p/${id}" style="margin-bottom:12px">${icon('edit', 'sm')} Edit name, phone, UPI</a>`}
      ${!manage ? '' : `<button class="btn danger block" data-x="rm">${icon('trash', 'sm')} Remove from group</button>
      <p class="faint small" style="margin:6px 4px 0">${bal ? `They still ${bal > 0 ? 'get back' : 'owe'} ${money(Math.abs(bal))}. Settle first, or their past entries stay in the totals.` : 'Their past entries stay in history.'}</p>`}`, (el, close) => {
      const on = (x, fn) => el.querySelector(`[data-x=${x}]`)?.addEventListener('click', () => { close(); fn(); });
      on('pay', () => payWith(id, gid));
      on('remind', () => ACT.remind({ dataset: { from: id, to: st().me, amt: owesMe, g: gid } }));
      on('see', () => go('/p/' + id));
      on('edit', () => personSheet(id));
      on('rm', () => askRemove(gid, id));
      el.querySelector('[data-x=role]')?.addEventListener('click', (e) => busy(e.currentTarget, async () => {
        g.live.pendingRoles = { admins: { [Sync.remoteId(gid, id)]: !adm } };
        const r = await Sync.sync(gid, { push: 'force' });
        close(); render();
        const now = isAdminPid(gid, id);
        toast(!r.ok ? 'Could not reach the group. Try again.' : now === !adm ? (adm ? 'Admin rights removed' : `${S.firstName(id)} is now an admin`) : 'The group did not accept that change. Try again.');
      }));
    });
  },
  clearSearches: () => { st().settings.recentSearches = []; S.save(); render(); },
  undoHist: (b) => {
    const e = st().expenses[b.dataset.eid];
    if (!e) return;
    const h = S.historyFor(e.gid).find((x) => x.eid === e.id && String(x.seq ?? x.at) === b.dataset.seq);
    if (!h) return;
    confirmSheet('Undo this change?', `${describeHist(h, (id) => (id ? S.pname(id) : 'Someone'), money).text}. Puts back what it was before. This undo is recorded in history too.`, 'Undo change', () => {
      S.upsertExpense({ id: e.id, ...revertPatch(h) });
      buzz(); render(); toast('Change undone');
    }, false);
  },
  applyNow: () => commitText(),
  stopRepeat: (b) => { const e = st().expenses[b.dataset.id]; S.upsertExpense({ id: e.id, repeat: { ...e.repeat, until: Date.now() } }); toast('Stopped repeating'); render(); },
  delComment: (b) => { S.deleteComment(b.dataset.id); render(); },
  seenGroup: (b) => { st().groups[b.dataset.g].seenAt = Date.now(); S.save(); render(); },
  resetFlags: () => { delete st().settings.flags; S.save(); render(); },
  delSample: (b) => { const undo = deleteGroup(st().groups[b.dataset.g]); go('/'); toast('Sample removed', { action: 'Undo', onAction: undo }); },
  loadSample: () => go('/g/' + seedSample()),
  install: async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; render(); },
  export: (b) => busy(b, async () => {
    // Bill photos live outside the main store, so the file carries them separately.
    const photos = {};
    let lost = 0; // the photo store can be shut, the rest must still be saved
    for (const e of Object.values(st().expenses)) {
      const p = e.receiptId && !e.deleted && await S.getReceipt(e.receiptId).catch(() => { lost++; });
      if (p) photos[e.receiptId] = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ok(undefined); r.readAsDataURL(p); });
    }
    const blob = new Blob([JSON.stringify({ ...st(), settings: { ...st().settings, push: undefined, pushAt: undefined, pushKey: undefined, account: undefined }, photos, exportedAt: Date.now() })], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `hisaab-backup-${isoDate(Date.now())}.json`;
    st().settings.lastBackup = Date.now(); S.save();
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    if (lost) toast(`Backup saved, but ${lost} bill photo${lost === 1 ? '' : 's'} could not be added`, { ms: 8000 });
  }),
  backupNow: async (b) => {
    b.disabled = true;
    const r = await Acc.push();
    toast(r.ok ? 'Backed up' : r.signedOut ? 'Signed out. Sign in again to back up.' : r.error || 'Could not back up. Try again.');
    render();
  },
  signOutAll: (b) => confirmSheet('Sign out on all phones?', 'No phone can open or change your Google backup until it signs in again, this one too. Groups already on a phone stay on it, and live group links keep working: make a new link for those from the group menu.', 'Sign out all', () => busy(b, async () => { await Acc.signOutAll(); toast('Signed out on all phones'); render(); })),
  signOut: () => confirmSheet('Sign out?', 'Your groups stay on this phone. The copy in your Google account is kept until you sign in again and remove it.', 'Sign out', () => { Acc.signOut(); toast('Signed out'); render(); }),
  wipe: () => confirmSheet('Erase everything?', `All groups, people and expenses on this phone will be deleted. ${Acc.signedIn() ? 'The copy in your Google account stays.' : 'Export a backup first if unsure.'}`, 'Erase', async () => { await Promise.race([Push.disable().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]); S.erase(); indexedDB.deleteDatabase('hisaab'); location.hash = '#/welcome'; location.reload(); }),
};

let lastClick = 0;
initSwipe(swipeActions, () => { if (!st().settings.swiped) { st().settings.swiped = 1; S.save(); $('#swhint')?.remove(); } }, buzz);
onHold($('#nav'), '[aria-label="Add expense"]', plusMenu);
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  const now = Date.now();
  if (now - lastClick < 250 && b.dataset.act !== 'eqAll') return; // swallow double taps
  lastClick = now;
  e.preventDefault();
  ACT[b.dataset.act]?.(b, e);
});

// ---------- boot ----------
$('#skip')?.addEventListener('click', () => $('#view').focus());
applyTheme();
FX.initRipple();
setTimeout(flushPhotos, 4000);
setTimeout(() => { if (st().me && owing().length) retryFresh(); }, 1500);
initTelemetry(() => flag('telemetry'));
track('open');
loadFlagDefaults().then(() => { render(); if (st().me) runRepeats(); });
// Keep the weekly nudge line current: at most once a day, when the app is opened.
S.onChange((kind) => { if (kind !== 'external') Acc.schedulePush(); });
if (Acc.signedIn()) Acc.pull().then((r) => { if (r.ok) { if (!document.activeElement?.matches('input, textarea, select')) redraw(); Acc.push(); } }).catch(() => {});
setTimeout(() => { if (Push.status() === 'on') Push.keepUp(nudgeText()).catch(() => {}); }, 3000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && st().me) runRepeats(); });
// Ask the browser not to evict local data under storage pressure (local-first means this is the only copy).
S.onChange(() => { if (!st().settings.persistAsked && navigator.storage?.persist) { st().settings.persistAsked = true; navigator.storage.persist().catch(() => {}); } });
let errShown = 0;
const onErr = (e) => { console.error(e); reportError(e, current); if (Date.now() - errShown > 10000) { errShown = Date.now(); toast('Something went wrong. Your data is safe; try again.'); } };
addEventListener('error', (e) => onErr(e.error || e.message));
addEventListener('unhandledrejection', (e) => onErr(e.reason));
{ const f = $('#fonts'), on = () => { f.media = 'all'; }; if (f) f.sheet ? on() : f.addEventListener('load', on, { once: true }); }
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').then((reg) => {
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) toast('New version ready', { action: 'Reload', onAction: () => location.reload(), ms: 15000 }); });
    });
  }).catch(() => {});
}
