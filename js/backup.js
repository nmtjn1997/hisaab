// Account backup merge. Two phones signed in to the same account each hold a full copy; merging
// keeps every record from both, and where both have one, the newer edit wins. On a tie the content decides,
// so both phones pick the same one.
// Settings and push stay per phone. A live group's sync position is per phone too.

import { canon, setTime, mergeGone, removedFrom } from './merge.js';

const COLLECTIONS = ['people', 'groups', 'expenses', 'comments', 'history'];
const when = (r) => Math.max(r?.updatedAt || 0, r?.nameAt || 0, r?.metaAt || 0, r?.createdAt || 0);

const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
/** Is `b` the one to keep? The same answer on every phone. `live` is left out: it is each phone's own. */
function later(b, a) {
  const d = when(b) - when(a);
  if (d || same(a, b)) return d > 0;
  const text = ({ live, ...x }) => canon(x);
  return text(b) > text(a);
}

/** What gets uploaded: everything except this phone's own settings. */
export function backupPayload(state) {
  const { settings, ...rest } = state;
  return rest;
}

const SET = ['cur', 'budget', 'start', 'end', 'weights', 'families', 'files', 'setAt']; // group settings, changed together
const time = (g) => setTime({ setAt: g.setAt, at: g.metaAt });
/** One group from two phones: the newer record, but the name, the settings and the people each by their own time. */
function oneGroup(a, b) {
  const [old, now] = later(b, a) ? [a, b] : [b, a], out = { ...now, live: a.live ?? b.live };
  if (!out.live) delete out.live;
  if ((old.nameAt || 0) > (now.nameAt || 0)) Object.assign(out, { name: old.name, nameAt: old.nameAt });
  if ((old.simplifyAt || 0) > (now.simplifyAt || 0)) Object.assign(out, { simplify: old.simplify, simplifyAt: old.simplifyAt });
  if (time(old) > time(now)) for (const k of SET) { if (k in old) out[k] = old[k]; else delete out[k]; }
  if (old.metaAt || now.metaAt) { out.metaAt = Math.max(old.metaAt || 0, now.metaAt || 0); out.setAt = Math.max(time(old), time(now)); }
  out.members = [...new Set([...(now.members || []), ...(old.members || [])])];
  if (a.removed || b.removed || a.gone || b.gone) {
    // App versions before `gone` keep only the list: those people left at its last change, at the latest.
    const left = (g) => ({ ...Object.fromEntries((g.removed || []).map((id) => [id, g.gone ? 1 : g.metaAt || 1])), ...g.gone });
    out.gone = mergeGone(left(a), left(b));
    out.removed = removedFrom([], out.gone);
  }
  return out;
}
const OWN = ['phone', 'same', 'notSame', 'ownAt']; // what only this account knows about a person; `ownAt` is when it last changed
/**
 * One person from two phones: the newer record, but what is yours by its own time. A name that came in
 * from a live group makes a record newer without knowing the number you saved on the other phone.
 */
function onePerson(a, b) {
  const [old, now] = later(b, a) ? [a, b] : [b, a], out = { ...now };
  if ((old.ownAt || 0) > (now.ownAt || 0)) for (const k of OWN) { if (old[k] === undefined) delete out[k]; else out[k] = old[k]; }
  else if (!now.ownAt && !now.phone && old.phone) out.phone = old.phone;
  return out;
}
/** Both lists of changes, each entry once. The server numbers its entries. */
function bothHistories(a, b) {
  const key = (x) => (x.seq ? 's' + x.seq : JSON.stringify(x)), has = new Set(a.map(key)), more = b.filter((x) => !has.has(key(x)));
  return more.length ? [...a, ...more].sort((x, y) => (x.at || 0) - (y.at || 0)) : a;
}

export function mergeState(local, remote) {
  if (!remote) return local;
  const out = { ...local };
  for (const k of COLLECTIONS) {
    const a = local[k] || {}, b = remote[k] || {};
    const m = { ...a };
    for (const id in b) {
      if (!(id in a)) { m[id] = k === 'groups' && b[id].live ? { ...b[id], live: { key: b[id].live.key, map: b[id].live.map || {} } } : b[id]; continue; }
      if (k === 'groups') m[id] = oneGroup(a[id], b[id]);
      else if (k === 'people') m[id] = onePerson(a[id], b[id]);
      else if (k === 'history') m[id] = bothHistories(a[id], b[id]);
      else if (later(b[id], a[id])) m[id] = b[id];
    }
    out[k] = m;
  }
  // A fresh phone (nothing recorded yet) takes the account's identity instead of its own.
  const fresh = !Object.keys(local.expenses || {}).length;
  if (remote.me && (!local.me || (fresh && local.me !== remote.me))) {
    if (local.me && local.me !== remote.me && !Object.keys(remote.people || {}).includes(local.me)) {
      delete out.people[local.me];
      for (const id in out.groups) out.groups[id] = { ...out.groups[id], members: out.groups[id].members.map((m) => (m === local.me ? remote.me : m)) };
    }
    out.me = remote.me;
  }
  out.settings = local.settings;
  return out;
}


/** One group changed in two windows since `base`: each field from the window that changed it; changed by both, as between two phones. */
function groupOf(mine, base, theirs) {
  const out = oneGroup(mine, theirs);
  if (!base) return out;
  for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
    if (['members', 'removed', 'gone', 'metaAt', 'setAt', 'nameAt', 'simplifyAt', 'updatedAt'].includes(k)) continue;
    const from = same(theirs[k], base[k]) ? mine : same(mine[k], base[k]) ? theirs : null;
    if (from) { if (from[k] === undefined) delete out[k]; else out[k] = from[k]; }
  }
  for (const k of ['metaAt', 'nameAt', 'simplifyAt', 'updatedAt']) if (mine[k] || theirs[k]) out[k] = Math.max(mine[k] || 0, theirs[k] || 0);
  return out;
}
/**
 * Bring what another window stored into `mine`, in place. `base` is what both started from: a record
 * only one of them changed takes that change; changed by both, the newer edit wins (ties keep mine).
 */
export function absorb(mine, base, theirs) {
  const step = (m, b, t, pick) => {
    for (const k of new Set([...Object.keys(m), ...Object.keys(t)])) {
      if (same(m[k], t[k]) || same(t[k], b?.[k])) continue;
      if (!same(m[k], b?.[k]) && !pick(m, k, t[k])) continue;
      if (k in t) m[k] = t[k]; else delete m[k];
    }
  };
  for (const k of [...COLLECTIONS, 'settings']) {
    step((mine[k] ||= {}), base?.[k], theirs[k] || {}, (m, id, t) => {
      if (k === 'people' && t && m[id]) { m[id] = onePerson(m[id], t); return false; }
      if (k === 'groups' && t && m[id]) { m[id] = groupOf(m[id], base?.groups?.[id], t); return false; }
      if (k !== 'history' || !t || !m[id]) return k !== 'settings' && when(t) > when(m[id]);
      const has = new Set(m[id].map((x) => JSON.stringify(x)));
      m[id] = [...m[id], ...t.filter((x) => !has.has(JSON.stringify(x)))].sort((a, b) => (a.at || 0) - (b.at || 0));
      return false;
    });
  }
  const top = (o) => ({ me: o?.me, lastGroup: o?.lastGroup }), t = top(mine);
  step(t, top(base), top(theirs), () => false);
  return Object.assign(mine, t);
}
