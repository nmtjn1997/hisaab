// Recurring expenses. The original expense is the template; each run is a copy with a
// deterministic id (template id + date), so two phones in a live group never double-add.

import { allocate } from './money.js';

export function nextDate(ts, every) {
  const d = new Date(ts);
  if (every === 'week') { d.setDate(d.getDate() + 7); return d.getTime(); }
  // Same day next month, clamped: 31 Jan -> 28/29 Feb -> 31 Mar keeps the original day.
  const day = new Date(ts).getDate();
  const n = new Date(d.getFullYear(), d.getMonth() + 1, 1, d.getHours(), d.getMinutes());
  n.setDate(Math.min(day, new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate()));
  return n.getTime();
}

const ymd = (ts) => { const d = new Date(ts); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; };

/** The day a copy was added for. It is in the id, because the date of a copy can be edited. */
function dayOf(c, src) {
  const m = c.id.startsWith(`${src}-`) && c.id.slice(src.length + 1).match(/^(\d{4})(\d\d)(\d\d)$/);
  return m ? new Date(+m[1], m[2] - 1, +m[3], 12).getTime() : c.date;
}
const month = (ts) => { const d = new Date(ts); return d.getFullYear() * 12 + d.getMonth(); };
const noon = (ts) => new Date(ts).setHours(12, 0, 0, 0);

/**
 * The days a repeating expense falls on after its last copy, up to and including the first one past `now`.
 * Moving its date or changing weekly to monthly must not add the past again, and a phone in another
 * time zone may see the same copy a day earlier or later. So a copy (deleted ones count too) covers its
 * month, or the 3 days around it.
 */
function daysAfterLast(e, copies, now) {
  const last = Math.max(-Infinity, ...copies.map((c) => dayOf(c, e.id))), day = new Date(e.date).getDate(), out = [];
  for (let t = e.date, i = 0; i < 1500 && t <= now; i++) {
    t = nextDate(t, e.repeat.every);
    if (e.repeat.every === 'month') { const d = new Date(t); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); t = d.getTime(); }
    if (noon(t) - last > 3.5 * 864e5 && (e.repeat.every !== 'month' || month(t) !== month(last))) out.push(t);
  }
  return out;
}

/** When the next copy is added. */
export function nextRepeat(e, expenses, now = Date.now()) {
  const copies = Object.values(expenses).filter((c) => c.repeatOf === e.id);
  for (let at = Math.max(now, e.date), i = 0; i < 3; i++) {
    const t = daysAfterLast(e, copies, at).pop();
    if (t > now) return t;
    at = nextDate(at, e.repeat.every);
  }
  return nextDate(now, e.repeat.every);
}

/**
 * Copies that should exist by `now` and do not yet.
 * @returns {{id:string, src:string, date:number}[]}
 */
export function dueRepeats(expenses, now = Date.now()) {
  const out = [], copies = {};
  for (const c of Object.values(expenses)) if (c.repeatOf) (copies[c.repeatOf] ||= []).push(c);
  for (const e of Object.values(expenses)) {
    if (!e.repeat?.every || e.deleted || e.repeatOf) continue;
    for (const t of daysAfterLast(e, copies[e.id] || [], now)) {
      if (t > now || (e.repeat.until && t > e.repeat.until)) break;
      const id = `${e.id}-${ymd(t)}`;
      if (!expenses[id]) out.push({ id, src: e.id, date: t });
    }
  }
  return out;
}

/** Who on this expense had left the group by `date`. */
export const leftBy = (e, date, g) => [...new Set([...Object.keys(e.paid), ...Object.keys(e.owed)])].filter((id) => (g?.removed || []).includes(id) && date >= (g.gone?.[id] || 0));

/** Who of the same family is still in the group, and takes over the share of someone who left. */
export const familyLeft = (g, id) => {
  const head = g?.families?.[id] || id, here = (m) => m !== id && g.members.includes(m) && !(g.removed || []).includes(m);
  return here(head) ? head : Object.keys(g?.families || {}).find((m) => g.families[m] === head && here(m));
};

/**
 * Money fields for a copy due on `date`. People who left by then are not charged: their family
 * takes over the share, and without one the others share the same total in their old proportions. Null when it cannot go on, because a payer left or nobody
 * is left to share it.
 */
export function repeatMoney(e, date, g) {
  const left = leftBy(e, date, g);
  if (!left.length) return { paid: e.paid, owed: e.owed, split: e.split, items: e.items };
  if (left.some((id) => e.paid[id])) return null;
  const stay = (o) => {
    const out = {};
    for (const [id, v] of Object.entries(o || {})) { const to = left.includes(id) ? familyLeft(g, id) : id; if (to) out[to] = (out[to] || 0) + v; }
    return out;
  };
  const owed = allocate(e.amount, stay(e.owed));
  if (!Object.keys(owed).length) return null;
  const parts = e.split?.mode === 'equal' || e.split?.mode === 'shares';
  return { paid: e.paid, owed, split: parts ? { mode: e.split.mode, parts: stay(e.split.parts) } : { mode: 'exact', parts: owed }, items: null };
}
