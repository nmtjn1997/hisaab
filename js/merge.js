// Shared-group merge, used by the browser and the sync Worker alike.
// Every record carries updatedAt; the newer copy wins. Deletes are soft (deleted: true)
// so a delete on one phone beats an older edit on another.

// Ids become object keys and HTML attributes: word chars only, never a prototype key.
export const ID = /^(?!__proto__$|constructor$|prototype$)[\w:-]{1,40}$/;
const CATS = new Set(['general', 'food', 'groceries', 'travel', 'fuel', 'home', 'fun', 'shopping', 'health', 'settle']);
const MODES = new Set(['equal', 'exact', 'percent', 'shares', 'items']);
const str = (s, n) => String(s ?? '').slice(0, n);
const int = (n) => (Number.isFinite(+n) ? Math.round(+n) : 0);
const idMap = (o, num = int) => {
  const out = {};
  if (o && typeof o === 'object') for (const k in o) if (ID.test(k)) out[k] = num(o[k]);
  return out;
};

// Ticket or stay details on an expense. null: taken off on purpose. undefined: never had any, or the
// phone runs a version that does not know them (see `carry`).
function cleanTrip(t) {
  if (t === null) return null;
  if (t?.kind === 'stay') return { kind: 'stay', ref: str(t.ref, 20), in: int(t.in) || null, out: int(t.out) || null };
  if (t?.kind !== 'flight') return undefined;
  return { kind: 'flight', by: t.by === 'train' || t.by === 'bus' ? t.by : undefined, ref: str(t.ref, 20), legs: (Array.isArray(t.legs) ? t.legs : []).slice(0, 4).map((l) => ({ from: str(l?.from, 24), to: str(l?.to, 24), no: str(l?.no, 10), dep: int(l?.dep) || null, timed: !!l?.timed })) };
}

function cleanExpense(e) {
  if (!e || !ID.test(e.id)) return null;
  return {
    id: e.id,
    kind: e.kind === 'settle' ? 'settle' : 'expense',
    desc: str(e.desc, 80),
    amount: int(e.amount),
    date: int(e.date),
    category: CATS.has(e.category) ? e.category : 'general',
    paid: idMap(e.paid),
    owed: idMap(e.owed),
    split: e.split && typeof e.split === 'object' ? { mode: MODES.has(e.split.mode) ? e.split.mode : 'exact', parts: idMap(e.split.parts, (v) => (Number.isFinite(+v) ? +v : 0)) } : { mode: 'exact', parts: {} },
    items: Array.isArray(e.items) ? e.items.slice(0, 100).map((i) => ({ name: str(i.name, 40), amount: int(i.amount), who: (Array.isArray(i.who) ? i.who : []).filter((w) => ID.test(w)).slice(0, 50) })) : null,
    note: str(e.note, 200),
    trip: cleanTrip(e.trip),
    fund: e.fund ? 1 : undefined,
    text: e.text ? str(e.text, 300) : undefined,
    deleted: !!e.deleted,
    repeat: e.repeat && (e.repeat.every === 'month' || e.repeat.every === 'week') ? { every: e.repeat.every, until: e.repeat.until ? int(e.repeat.until) : undefined } : null,
    repeatOf: ID.test(e.repeatOf || '') ? e.repeatOf : undefined,
    receiptId: ID.test(e.receiptId || '') && e.receiptId !== e.picOff ? e.receiptId : undefined,
    picOff: ID.test(e.picOff || '') ? e.picOff : undefined, // the bill file taken off on purpose, so a phone that still has it cannot bring it back
    by: ID.test(e.by || '') ? e.by : undefined,
    editedBy: ID.test(e.editedBy || '') ? e.editedBy : undefined,
    createdAt: int(e.createdAt),
    updatedAt: int(e.updatedAt),
  };
}

/**
 * Who belongs to whose family: {person: head}. One level: a head is never in another family, so an entry whose
 * head is listed itself is dropped. Everyone in it must be in `members`.
 */
export function cleanFamilies(o, members) {
  const f = {}, here = new Set(members);
  for (const id in o) if (ID.test(id) && ID.test(o[id] || '') && o[id] !== id && here.has(id) && here.has(o[id])) f[id] = o[id];
  return Object.fromEntries(Object.entries(f).filter(([, head]) => !f[head]).slice(0, 200));
}

export const CURS = new Set(['₹', '$', '€', '£', 'AED ', 'S$', '฿', '¥', 'Rp ', 'RM ', 'A$', 'C$', 'NPR ', 'LKR ']);
/** Validate and trim untrusted group data. */
export function cleanGroup(g) {
  if (!g || typeof g !== 'object') return { name: '', nameAt: 0, members: [], people: {}, expenses: {}, comments: {} };
  const people = {};
  for (const id in g.people || {}) {
    if (!ID.test(id) || Object.keys(people).length >= 200) continue;
    const p = g.people[id];
    people[id] = { id, name: str(p?.name, 40) || '?', upi: str(p?.upi, 60), updatedAt: int(p?.updatedAt) };
  }
  const expenses = {};
  for (const id in g.expenses || {}) {
    if (Object.keys(expenses).length >= 5000) break;
    const e = cleanExpense(g.expenses[id]);
    if (e && e.id === id) expenses[id] = e;
  }
  const comments = {};
  for (const id in g.comments || {}) {
    const c = g.comments[id];
    if (!ID.test(id) || !c || !ID.test(c.eid || '') || !ID.test(c.by || '') || Object.keys(comments).length >= 5000) continue;
    comments[id] = { id, eid: c.eid, by: c.by, text: str(c.text, 300), deleted: !!c.deleted, createdAt: int(c.createdAt), updatedAt: int(c.updatedAt) };
  }
  const m = g.meta && typeof g.meta === 'object' ? g.meta : null;
  // Absent weights mean a phone that does not know them, which is different from {} (nobody counts extra).
  const weights = m?.weights && typeof m.weights === 'object' ? { weights: Object.fromEntries(Object.entries(idMap(m.weights)).filter(([, n]) => n > 1).map(([k, n]) => [k, Math.min(9, n)]).slice(0, 200)) } : {};
  const members = (Array.isArray(g.members) ? g.members : []).filter((m) => ID.test(m)).slice(0, 200);
  // Absent families mean the same as absent weights.
  const families = m?.families && typeof m.families === 'object' ? { families: cleanFamilies(m.families, members) } : {};
  const meta = m ? { ...weights, ...families, ...(typeof m.files === 'boolean' ? { files: m.files } : {}), removed: (Array.isArray(m.removed) ? m.removed : []).filter((x) => ID.test(x)).slice(0, 200), ...(m.gone ? { gone: Object.fromEntries(Object.entries(idMap(m.gone)).slice(0, 400)) } : {}), cur: [m.cur, m.cur + ' '].find((c) => CURS.has(c)) || null, budget: m.budget ? Math.max(0, int(m.budget)) : null, start: m.start ? int(m.start) : null, end: m.end ? int(m.end) : null, at: int(m.at), ...(m.setAt === undefined ? {} : { setAt: int(m.setAt) }) } : null;
  return {
    meta,
    comments,
    name: str(g.name, 50),
    nameAt: int(g.nameAt),
    members,
    people,
    expenses,
  };
}

const LATER = ['trip', 'fund', 'picOff']; // expense fields that older versions of the app drop without knowing
const knows = (e) => LATER.filter((k) => e[k] !== undefined).length;
/** Put back what an older phone dropped, so its sync or edit cannot wipe it for the whole group. Changes `inc`. */
export function carry(stored, inc) {
  for (const id in inc?.expenses || {}) {
    const n = inc.expenses[id], s = stored?.expenses?.[id];
    if (n && s) for (const k of LATER) if (n[k] === undefined && s[k] !== undefined) n[k] = s[k];
    if (n?.picOff && n.receiptId === n.picOff) n.receiptId = undefined;
  }
  return inc;
}

// Total order on versions so every phone and the server pick the same winner: later time wins;
// on an exact tie (two slow clocks), the editor id then the content decide. Never "first arrived".
export function isNewer(y, x) {
  if (!x) return true;
  if (!y) return false;
  const a = y.updatedAt || 0, b = x.updatedAt || 0;
  if (a !== b) return a > b;
  const ka = knows(y), kb = knows(x); // same version, but one copy went through a phone that drops newer fields
  if (ka !== kb) return ka > kb;
  const ea = y.editedBy || y.by || '', eb = x.editedBy || x.by || '';
  if (ea !== eb) return ea > eb;
  return canon(y) > canon(x);
}

// Same bytes on every phone and the server for the same expense, whatever the key order.
const stable = (v) => (v && typeof v === 'object' ? (Array.isArray(v) ? `[${v.map(stable).join(',')}]` : `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',')}}`) : JSON.stringify(v ?? null));
export const canon = (e) => stable(e && e.amount !== undefined ? cleanExpense(e) : e);
const newer = (x, y) => (isNewer(y, x) ? y : x);

// Who left and when: {pid: time}, negative when they were added back. Merged per person, apart
// from the other settings, so an admin saving a budget cannot undo another admin's removal.
export function mergeGone(a, b) {
  const out = { ...(a || {}) };
  // Removed on one phone and added back on another with the same stamp: removed, whichever copy is read first, so all phones agree.
  for (const id in b || {}) if (Math.abs(b[id]) > Math.abs(out[id] || 0) || b[id] === -out[id] && b[id] > 0) out[id] = b[id];
  return out;
}
export const removedFrom = (list, gone) => [...new Set([...(list || []), ...Object.keys(gone)])].filter((id) => !(gone[id] < 0)).sort();

/** When the trip settings (currency, budget, dates, weights, families, files) last changed. Removing somebody moves only `at`; older apps send no `setAt`. */
export const setTime = (m) => m?.setAt ?? m?.at ?? 0;
/** The trip settings as one text, to see if two copies differ. What `like` does not hold is left out. */
export const settingsText = (m, like = m) => canon({ cur: like.cur ? m.cur : null, budget: m.budget || null, start: m.start || null, end: m.end || null, weights: like.weights ? m.weights : null, families: (like.families && m.families) || null, files: like.files === undefined ? null : m.files });

export function mergeGroup(a, b) {
  if (!a) return b;
  if (!b) return a;
  const expenses = { ...a.expenses };
  for (const id in b.expenses) expenses[id] = newer(expenses[id], b.expenses[id]);
  const people = { ...a.people };
  for (const id in b.people) people[id] = newer(people[id], b.people[id]);
  const comments = { ...(a.comments || {}) };
  for (const id in b.comments || {}) comments[id] = newer(comments[id], b.comments[id]);
  const named = (b.nameAt || 0) > (a.nameAt || 0) ? b : a;
  const top = (b.meta?.at || 0) > (a.meta?.at || 0) ? b.meta : a.meta || b.meta || null;
  // App versions before `gone` send only the list. A newer list from one of them removes who is on it, also someone added back before.
  const listed = (m, other) => m?.gone || (m && m.at > (other?.at || 0) ? Object.fromEntries(m.removed.filter((id) => !(other?.gone?.[id] > 0)).map((id) => [id, m.at])) : {});
  const gone = mergeGone(listed(a.meta, b.meta), listed(b.meta, a.meta));
  // The settings by their own time. From an older app, which has none, the same settings again are no change.
  const alike = a.meta && b.meta && settingsText(a.meta, b.meta) === settingsText(b.meta, a.meta), set = !alike && setTime(b.meta) > setTime(a.meta) ? b.meta : a.meta || b.meta || null;
  const times = [a.meta, b.meta].filter((m) => m?.setAt !== undefined).map((m) => m.setAt), setAt = alike && times.length ? Math.max(...times) : setTime(set);
  const weights = set?.weights || a.meta?.weights || b.meta?.weights;
  const families = set?.families || a.meta?.families || b.meta?.families;
  const files = [set, a.meta, b.meta].map((m) => m?.files).find((v) => v !== undefined); // absent means a phone that does not know it
  const meta = top && { ...top, cur: set.cur, budget: set.budget, start: set.start, end: set.end, setAt, ...(weights ? { weights } : {}), ...(families ? { families } : {}), ...(files === undefined ? {} : { files }), gone, removed: removedFrom(top.removed, gone) };
  return { name: named.name || a.name || b.name, nameAt: named.nameAt || 0, members: [...new Set([...(a.members || []), ...(b.members || [])])], people, expenses, comments, meta };
}
