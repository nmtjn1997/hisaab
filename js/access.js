// Group roles, enforced by the sync server. Pure: the Worker and the tests run this same code.
//   admin:  add/remove people, rename, trip settings, edit or delete anyone's entry, make admins
//   member: add new entries, edit or delete their own and their family's, comment
// Identity is the phone's device key (no accounts). A device claims one person when it joins;
// the group creator's device starts as admin.

/** Register a device on first contact. Returns the (possibly new) access map. */
export function admit(access, dev, pid, isCreator) {
  const a = { ...(access || {}) };
  if (!dev) return a;
  // A person already used by another phone cannot be taken over: the new phone waits for an
  // admin to confirm it is really them (new phone, or someone pretending).
  const taken = (p) => p && Object.entries(a).some(([d, v]) => d !== dev && !v.seat && v.pid === p);
  const seatAdmin = (p) => !!(p && a['pid:' + p]?.admin);
  if (!a[dev]) a[dev] = taken(pid) ? { pid: null, wants: pid, admin: false, at: Date.now() } : { pid: pid || null, admin: !!isCreator || seatAdmin(pid), at: Date.now() };
  else if (!a[dev].pid && !a[dev].wants && pid) a[dev] = taken(pid) ? { ...a[dev], wants: pid } : { ...a[dev], pid, admin: a[dev].admin || seatAdmin(pid) };
  return a;
}

/** Phones waiting for approval, as admins see them. `id` is a short handle, not the device key. */
export const pendingClaims = (access) => Object.entries(access || {}).filter(([, v]) => !v.seat && v.wants && !v.pid).map(([d, v]) => ({ id: d.slice(0, 10), wants: v.wants, at: v.at }));

export const adminPids = (access) => [...new Set(Object.values(access || {}).filter((d) => d.admin && d.pid).map((d) => d.pid))];

/** {person: since when} for everyone who opened the group on a phone of their own. The rest are only names someone typed. */
export function joinedPids(access) {
  const out = {};
  for (const v of Object.values(access || {})) if (v.pid && !v.seat) out[v.pid] = Math.min(out[v.pid] ?? Infinity, v.at || 0);
  return out;
}

const refs = (e) => [...Object.keys(e.paid || {}), ...Object.keys(e.owed || {}), ...(e.items || []).flatMap((i) => i.who || [])];
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Strip what this device may not change. `stored` is the server copy (or null for a new group),
 * `inc` the cleaned incoming group. Returns the filtered copy and the expense ids refused, so the
 * phone can put the server's version back.
 */
export function guard(stored, inc, who) {
  if (!stored || !inc || who?.admin) return { inc, denied: [] };
  const pid = who?.pid;
  // Someone an admin removed from the group can still read it with the link, but not change it.
  if (pid && (stored.meta?.removed || []).includes(pid)) {
    return { inc: { ...stored, expenses: {}, comments: {} }, denied: Object.keys(inc.expenses || {}).filter((id) => !stored.expenses?.[id] || JSON.stringify(inc.expenses[id]) !== JSON.stringify(stored.expenses[id])) };
  }
  const out = { ...inc, expenses: {}, comments: {}, people: { ...inc.people } };
  const denied = [];
  // Group-level settings are admin-only.
  out.name = stored.name; out.nameAt = stored.nameAt;
  out.meta = stored.meta || null;
  const family = (id) => stored.meta?.families?.[id] || id;
  const known = new Set([...(stored.members || []), ...Object.keys(stored.people || {})]);
  out.members = (inc.members || []).filter((m) => (stored.members || []).includes(m) || m === pid);
  // People: a member may only rename themselves.
  for (const id in out.people) if (id !== pid && stored.people?.[id] && !same(out.people[id].name, stored.people[id].name)) out.people[id] = stored.people[id];
  for (const id in inc.expenses) {
    const n = inc.expenses[id], s = stored.expenses?.[id];
    if (!s) {
      // New entry: fine, as long as it only involves people already in the group (or yourself).
      if (refs(n).every((r) => known.has(r) || r === pid)) out.expenses[id] = n;
      else denied.push(id);
    } else if (same(n, s) || (n.updatedAt || 0) <= (s.updatedAt || 0)) {
      out.expenses[id] = n; // not a change, merge keeps the stored copy
    } else if (s.by && pid && family(s.by) === family(pid)) {
      out.expenses[id] = n; // your own entry, or one of your family
    } else denied.push(id);
  }
  for (const id in inc.comments || {}) {
    const n = inc.comments[id], s = stored.comments?.[id];
    if (!s ? n.by === pid : s.by === pid || same(n, s)) out.comments[id] = n;
  }
  return { inc: out, denied };
}

/** A phone says whose family its person is in. Only a question: an admin answers it, by changing the group or with {asked: [pid]}. */
export function askFamily(access, dev, head, group) {
  const me = access[dev], there = (id) => (group?.members || []).includes(id) && !(group.meta?.removed || []).includes(id);
  if (!me?.pid || me.seat || head === me.pid || !there(head) || group.meta?.families?.[me.pid]) return access;
  return { ...access, [dev]: { ...me, with: head } };
}
/** {person: head} still waiting for an admin. Everyone gets it: until the answer, nobody counts that person as one more share. */
export const familyAsks = (access) => Object.fromEntries(Object.values(access || {}).filter((v) => v.pid && v.with && !v.seat).map((v) => [v.pid, v.with]));

/** Admin actions sent with a sync: {admins: {pid: true|false}}. Ignored unless the sender is admin. */
export function applyRoleOps(access, ops, who) {
  if (!who?.admin || (!ops?.admins && !ops?.approve && !ops?.reject && !ops?.asked)) return access;
  const a = { ...access };
  for (const id of ops.approve || []) for (const d in a) if (d.slice(0, 10) === id && a[d].wants) a[d] = { ...a[d], pid: a[d].wants, wants: undefined, admin: a[d].admin || !!a['pid:' + a[d].wants]?.admin };
  for (const id of ops.reject || []) for (const d in a) if (d.slice(0, 10) === id && a[d].wants) a[d] = { ...a[d], wants: undefined, rejected: true };
  if (Array.isArray(ops.asked)) for (const d in a) if (a[d].with && ops.asked.includes(a[d].pid)) a[d] = { ...a[d], with: undefined };
  for (const [pid, on] of Object.entries(ops.admins || {})) {
    if (!/^[\w:-]{1,40}$/.test(pid)) continue;
    for (const dev in a) if (a[dev].pid === pid) a[dev] = { ...a[dev], admin: !!on };
    a['pid:' + pid] = { pid, admin: !!on, seat: true, at: Date.now() };
  }
  // Never leave a group with no admin.
  if (!Object.values(a).some((d) => d.admin && !d.seat)) return access; // some real phone must stay admin
  return a;
}
