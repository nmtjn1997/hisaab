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

/**
 * Copies that should exist by `now` and do not yet.
 * @returns {{id:string, src:string, date:number}[]}
 */
export function dueRepeats(expenses, now = Date.now()) {
  const out = [];
  for (const e of Object.values(expenses)) {
    if (!e.repeat?.every || e.deleted || e.repeatOf) continue;
    let anchorDay = new Date(e.date).getDate();
    let t = e.date;
    for (let guard = 0; guard < 120; guard++) {
      t = nextDate(t, e.repeat.every);
      if (e.repeat.every === 'month') { const d = new Date(t); const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); d.setDate(Math.min(anchorDay, last)); t = d.getTime(); }
      if (t > now) break;
      if (e.repeat.until && t > e.repeat.until) break;
      const id = `${e.id}-${ymd(t)}`;
      if (!expenses[id]) out.push({ id, src: e.id, date: t });
    }
  }
  return out;
}

/** Who on this expense had left the group by `date`. */
export const leftBy = (e, date, g) => [...new Set([...Object.keys(e.paid), ...Object.keys(e.owed)])].filter((id) => (g?.removed || []).includes(id) && date >= (g.gone?.[id] || 0));

/**
 * Money fields for a copy due on `date`. People who left by then are not charged: the others share
 * the same total in their old proportions. Null when it cannot go on, because a payer left or nobody
 * is left to share it.
 */
export function repeatMoney(e, date, g) {
  const left = leftBy(e, date, g);
  if (!left.length) return { paid: e.paid, owed: e.owed, split: e.split, items: e.items };
  if (left.some((id) => e.paid[id])) return null;
  const stay = (o) => Object.fromEntries(Object.entries(o || {}).filter(([id]) => !left.includes(id)));
  const owed = allocate(e.amount, stay(e.owed));
  if (!Object.keys(owed).length) return null;
  const parts = e.split?.mode === 'equal' || e.split?.mode === 'shares';
  return { paid: e.paid, owed, split: parts ? { mode: e.split.mode, parts: stay(e.split.parts) } : { mode: 'exact', parts: owed }, items: null };
}
