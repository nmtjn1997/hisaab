// Account backup merge. Two phones signed in to the same account each hold a full copy; merging
// keeps every record from both, and where both have one, the newer edit wins (ties keep this phone's).
// Settings and push stay per phone. A live group's sync position is per phone too.

import { mergeGone, removedFrom } from './merge.js';

const COLLECTIONS = ['people', 'groups', 'expenses', 'comments', 'history'];
const when = (r) => Math.max(r?.updatedAt || 0, r?.nameAt || 0, r?.metaAt || 0, r?.createdAt || 0);

/** What gets uploaded: everything except this phone's own settings. */
export function backupPayload(state) {
  const { settings, ...rest } = state;
  return rest;
}

const SET = ['cur', 'budget', 'start', 'end', 'weights', 'files', 'metaAt']; // group settings, changed together
/** One group from two phones: the newer record, but the name, the settings and the people each by their own time. */
function oneGroup(a, b) {
  const [old, now] = when(b) > when(a) ? [a, b] : [b, a], out = { ...now, live: a.live ?? b.live };
  if (!out.live) delete out.live;
  if ((old.nameAt || 0) > (now.nameAt || 0)) Object.assign(out, { name: old.name, nameAt: old.nameAt });
  if ((old.simplifyAt || 0) > (now.simplifyAt || 0)) Object.assign(out, { simplify: old.simplify, simplifyAt: old.simplifyAt });
  if ((old.metaAt || 0) > (now.metaAt || 0)) for (const k of SET) { if (k in old) out[k] = old[k]; else delete out[k]; }
  out.members = [...new Set([...(now.members || []), ...(old.members || [])])];
  if (a.removed || b.removed || a.gone || b.gone) {
    // App versions before `gone` keep only the list: those people left at its last change, at the latest.
    const left = (g) => ({ ...Object.fromEntries((g.removed || []).map((id) => [id, g.gone ? 1 : g.metaAt || 1])), ...g.gone });
    out.gone = mergeGone(left(a), left(b));
    out.removed = removedFrom([], out.gone);
  }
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
      else if (k === 'history') m[id] = bothHistories(a[id], b[id]);
      else if (when(b[id]) > when(a[id])) m[id] = b[id];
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


const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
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
