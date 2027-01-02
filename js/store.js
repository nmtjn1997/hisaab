// Local-first state: one JSON blob in localStorage, receipts as blobs in IndexedDB.
import { balances, foldExp, sumVals } from './money.js';
import { diffEntry } from './history.js';
import { absorb } from './backup.js';

const KEY = 'hisaab:v1';
const listeners = new Set();

export const uid = () => {
  const a = crypto.getRandomValues(new Uint8Array(6));
  return Date.now().toString(36).slice(-4) + [...a].map((b) => (b % 36).toString(36)).join('');
};

const empty = () => ({ v: 1, me: null, people: {}, groups: {}, expenses: {}, comments: {}, history: {}, settings: { theme: 'system', cur: '₹' }, lastGroup: null });

let seen = null; // the stored text this window last read or wrote
// Every write has an id and names the write it was built on (`w`), so a record another window never
// saw is not taken for one it deleted. `past` holds the last few texts, to find the common start.
let past = [], wid;
const know = (text, id) => { seen = text; wid = id; past = [...past.slice(-3), { id, text }]; };
const packed = (s) => { const id = uid(); return [JSON.stringify({ ...s, w: { id, on: wid } }), id]; };
function load() {
  try {
    seen = localStorage.getItem(KEY);
    const s = JSON.parse(seen);
    know(seen, s?.w?.id);
    delete s?.w;
    if (s && s.v === 1) return { ...empty(), ...s, settings: { ...empty().settings, ...s.settings } };
  } catch {}
  return empty();
}

export let state = load();
let t;
export function save() {
  clearTimeout(t);
  t = setTimeout(flush, 120);
  listeners.forEach((f) => f());
}
let full = false; // the last write did not fit
export function flush() {
  clearTimeout(t);
  t = null;
  const news = catchUp();
  try { const [text, id] = packed(state); localStorage.setItem(KEY, text); know(text, id); }
  catch { full = true; return listeners.forEach((f) => f('quota')); }
  if (full) { full = false; listeners.forEach((f) => f('fits')); }
  if (news) listeners.forEach((f) => f('external'));
}
/** Another window of the app may have stored something since: take it in, so the next write keeps both. */
function catchUp() {
  let raw, theirs;
  try { raw = localStorage.getItem(KEY); if (raw === seen || !raw) return false; theirs = JSON.parse(raw); } catch { return false; }
  const { w = {}, ...rest } = theirs, from = (id) => past.find((p) => p.id === id)?.text;
  const base = (w.id && (from(w.id) || from(w.on))) || seen, // a store never written with an id has none, on both sides
    missed = base !== seen;
  absorb(state, JSON.parse(base || 'null'), { ...empty(), ...rest });
  know(raw, w.id);
  if (missed) { clearTimeout(t); t = setTimeout(flush, 120); } // what they never saw goes back into the store
  return true;
}
/** Remove everything. Nothing in memory may be written back when the page closes. */
export function erase() { clearTimeout(t); removeEventListener('pagehide', flush); localStorage.removeItem(KEY); state = empty(); seen = null; past = []; }
export const onChange = (f) => listeners.add(f);
addEventListener('storage', (e) => { if (e.key !== KEY) return; if (!e.newValue) { clearTimeout(t); state = load(); } else if (!catchUp()) return; listeners.forEach((f) => f('external')); });
addEventListener('pagehide', flush);

// Push settings belong to this phone, never to a backup made on another one.
// False when it does not fit: then nothing changes.
export function replaceState(s) { const { push, pushAt, pushKey } = state.settings || {}, next = { ...empty(), ...s, settings: { ...empty().settings, ...(s.settings || {}), push, pushAt, pushKey } }; try { const [text, id] = packed(next); localStorage.setItem(KEY, text); know(text, id); } catch { return false; } state = next; flush(); listeners.forEach((f) => f()); return true; }

// ---------- people ----------
export function addPerson(name, extra = {}) {
  name = String(name).trim().slice(0, 40);
  const named = Object.values(state.people).filter((p) => p.name.toLowerCase() === name.toLowerCase() && !p.deleted), existing = named.find((p) => !p.same) || named[0];
  if (existing) return existing.id;
  const id = uid();
  state.people[id] = { id, name, phone: '', upi: '', createdAt: Date.now(), ...extra };
  save();
  return id;
}
/** Change what only you know about a person (number, marks). It has its own time, apart from the name a group shares. */
export const own = (id, data) => { const p = state.people[id]; Object.assign(p, data, { ownAt: Math.max(Date.now(), (p.ownAt || 0) + 1) }); };
export const person = (id) => state.people[id] || { id, name: 'Unknown', missing: true };
export const pname = (id, you = true) => (id === state.me && you ? 'You' : person(id).name);
/** First name; two words when somebody else has the same first name. */
export function firstName(id, you = true) {
  if (id === state.me && you) return 'You';
  const w = person(id).name.split(' '), f = w[0];
  const shared = w.length > 1 && Object.values(state.people).some((p) => p.id !== id && !p.deleted && p.name.startsWith(f) && (p.name.length === f.length || p.name[f.length] === ' '));
  return shared ? w.slice(0, 2).join(' ') : f;
}

// ---------- groups ----------
export function addGroup(name, memberIds = []) {
  const id = uid();
  state.groups[id] = { id, name: String(name).trim().slice(0, 50) || 'Group', members: [...new Set([state.me, ...memberIds])], createdAt: Date.now(), simplify: true, cur: state.settings.cur || '₹', hue: Math.floor(Math.random() * 360) };
  state.lastGroup = id;
  save();
  return id;
}
// Removal is a list that travels with the group settings: a live group merges members from every
// phone, so dropping an id from `members` alone would bring the person back on the next sync.
const touch = (g) => { g.updatedAt = Date.now(); };
/** Call after changing a group's currency, budget, dates, weights, families or files. */
export const settingsChanged = (g) => { g.metaAt = g.setAt = Math.max(Date.now(), (g.metaAt || 0) + 1); };
export function removeMember(gid, id) {
  const g = state.groups[gid];
  g.setAt ??= g.metaAt || 0; // this changes who is in the group, not its settings
  g.removed = [...new Set([...(g.removed || []), id])];
  g.metaAt = Math.max(Date.now(), (g.metaAt || 0) + 1);
  (g.gone ||= {})[id] = g.metaAt;
  touch(g);
  save();
}
export function addMember(gid, id) {
  const g = state.groups[gid];
  const gone = (g.removed || []).includes(id);
  if (!gone && g.members.includes(id)) return;
  if (!g.members.includes(id)) g.members.push(id);
  if (gone) { g.setAt ??= g.metaAt || 0; g.removed = g.removed.filter((x) => x !== id); g.metaAt = Math.max(Date.now(), (g.metaAt || 0) + 1); (g.gone ||= {})[id] = -g.metaAt; }
  touch(g);
  save();
}
/** Groups in use, the one with the latest change first. */
export function groupList() {
  const last = {};
  for (const g of Object.values(state.groups)) if (!g.deleted && !g.archived) last[g.id] = g.createdAt;
  for (const e of Object.values(state.expenses)) if (!e.deleted && e.updatedAt > last[e.gid]) last[e.gid] = e.updatedAt;
  return Object.keys(last).map((id) => state.groups[id]).sort((a, b) => last[b.id] - last[a.id]);
}

// ---------- expenses ----------
export const groupExpenses = (gid) => Object.values(state.expenses).filter((e) => e.gid === gid && !e.deleted).sort((a, b) => b.date - a.date || b.createdAt - a.createdAt);
export const allExpenses = () => Object.values(state.expenses).filter((e) => !e.deleted && state.groups[e.gid] && !state.groups[e.gid].deleted);
// A new version must sort after the one it replaces even if this phone's clock is behind.
const stamp = (prev) => Math.max(Date.now(), (prev?.updatedAt || 0) + 1);

// Local groups keep their own history; live groups get theirs from the server (tamper-proof).
function recordLocal(prev, next) {
  if (state.groups[next.gid]?.live?.key) return;
  const h = diffEntry(prev, next, { at: next.updatedAt, local: true });
  if (!h) return;
  const list = ((state.history ||= {})[next.gid] ||= []);
  list.push(h);
  if (list.length > 3000) list.splice(0, list.length - 3000);
}

export function upsertExpense(e) {
  const now = Date.now();
  const id = e.id || uid();
  const prev = state.expenses[id];
  state.expenses[id] = { ...prev, ...e, id, by: prev?.by || e.by || state.me, editedBy: state.me, createdAt: prev?.createdAt || now, updatedAt: stamp(prev) };
  recordLocal(prev && { ...prev }, state.expenses[id]);
  if (e.gid) state.lastGroup = e.gid;
  save();
  return id;
}
export function softDelete(id, flag = true) { const e = state.expenses[id]; if (e) { const prev = { ...e }; e.deleted = flag; e.editedBy = state.me; e.updatedAt = stamp(prev); recordLocal(prev, e); save(); } }
export const historyFor = (gid) => (state.history?.[gid] || []);

// ---------- comments ----------
export function addComment(gid, eid, text) {
  const id = uid(), now = Date.now();
  (state.comments ||= {})[id] = { id, gid, eid, by: state.me, text: String(text).trim().slice(0, 300), createdAt: now, updatedAt: now };
  save();
  return id;
}
export const commentsFor = (eid) => Object.values(state.comments || {}).filter((c) => c.eid === eid && !c.deleted).sort((a, b) => a.createdAt - b.createdAt);
export function deleteComment(id) { const c = state.comments?.[id]; if (c) { c.deleted = true; c.updatedAt = stamp(c); save(); } }

// ---------- families: several people, one party for money ----------
// Entries keep the person who really paid. What a family owes or gets back is added up when it is read.
/** Whose family this person is in: the head's id, or their own. */
export const headOf = (gid, id) => state.groups[gid]?.families?.[id] || id;
/** One id per family for what is shown: the head, or you for your own family, so "you owe" counts all of it. */
export const partyOf = (gid, id) => { const h = headOf(gid, id); return h === headOf(gid, state.me) ? state.me : h; };
/** An expense with each family as one party. */
export const folded = (e) => (state.groups[e.gid]?.families ? foldExp(e, (id) => partyOf(e.gid, id)) : e);
/** Take `id`, and whoever is in their family, into the family of `head`. Without a head: on their own. Changes the two maps. */
export function joinFamily(families, weights, id, head) {
  const to = head && (families[head] || head);
  if (!to) { delete families[id]; return; }
  if (to === id) return;
  for (const k in families) if (families[k] === id) families[k] = to;
  families[id] = to;
  delete weights[id]; // the family counts as its head does
}
/** The head leaves: the next one still here stands for the family, which keeps its share and its balance. */
export function newHead(gid, id) {
  const g = state.groups[gid], rest = g.members.filter((m) => g.families?.[m] === id && !(g.removed || []).includes(m));
  if (!rest.length) return;
  const f = { ...g.families }, w = { ...g.weights };
  for (const k in f) if (f[k] === id) f[k] = rest[0];
  delete f[rest[0]]; f[id] = rest[0];
  if (w[id]) w[rest[0]] = w[id]; else delete w[rest[0]];
  delete w[id];
  Object.assign(g, { families: f, weights: w });
  settingsChanged(g);
}

export const groupBalances = (gid) => balances(groupExpenses(gid).map(folded));
export function myTotals() {
  const b = balances(allExpenses().map(folded));
  return { net: b[state.me] || 0 };
}
export function spendOf(exps, pid) {
  // what pid consumed (their share), what they paid, excluding settlements
  let share = 0, paid = 0, total = 0;
  for (const e of exps) {
    if (e.kind === 'settle') continue;
    total += e.amount;
    share += e.owed[pid] || 0;
    paid += e.paid[pid] || 0;
  }
  return { share, paid, total };
}
export { sumVals };

// ---------- receipts (IndexedDB) ----------
let dbp;
function db() {
  return (dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open('hisaab', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('receipts');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
}
const putRow = (d, id, v) => new Promise((res, rej) => { const tx = d.transaction('receipts', 'readwrite'); tx.objectStore('receipts').put(v, id); tx.oncomplete = res; tx.onerror = tx.onabort = () => rej(tx.error); }); // full storage only aborts
// A private Safari window refuses a photo as a file, but takes its bytes.
// The form waits for this, and an iPhone's storage can leave a request without an answer, so it has 8 s.
export const putReceipt = (id, blob) => Promise.race([storeReceipt(id, blob), new Promise((_, no) => setTimeout(() => no(new Error('The phone did not store the photo')), 8000))]);
async function storeReceipt(id, blob) { const d = await db(); return putRow(d, id, blob).catch(async () => putRow(d, id, { type: blob.type, bytes: await blob.arrayBuffer() })); }
export async function dropReceipt(id) { (await db()).transaction('receipts', 'readwrite').objectStore('receipts').delete(id); }
export async function getReceipt(id) { const d = await db(); return new Promise((res) => { const r = d.transaction('receipts').objectStore('receipts').get(id); r.onsuccess = () => { const v = r.result; res(v && !(v instanceof Blob) ? new Blob([v.bytes], { type: v.type }) : v); }; r.onerror = () => res(null); }); }
