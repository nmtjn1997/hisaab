// All amounts are integer paise. Rupees only exist at the UI edge.
export const toPaise = (r) => Math.round(Number(r) * 100);
// What people type in an amount box, in paise: "1,200", "₹1,200.50", "Rs. 500". Nothing readable is 0.
export const readAmount = (v) => toPaise(parseFloat(String(v ?? '').replace(/rs\.?|[^\d.]/gi, '')) || 0);
export const toRupees = (p) => p / 100;

const nf0 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Whole rupees print without decimals; anything with paise always shows two digits.
export const fmt = (p, cur = '₹') => (p < 0 ? '-' : '') + cur + (Math.abs(p) % 100 ? nf2 : nf0).format(Math.abs(p) / 100);

/**
 * Trip budget pace. Amounts in paise, times in ms. start/end optional (whole days, inclusive).
 * daysLeft counts the days after today. Before the trip there is no pace yet: what is paid by then is bookings.
 * @returns {{spent, budget, left, pct, over, daysLeft, perDayLeft, perDaySoFar, onTrack, lastDay}}
 */
export function budgetStatus({ budget, spent, start, end, now = Date.now() }) {
  const day = 864e5, d0 = (t) => { const x = new Date(t); x.setHours(0, 0, 0, 0); return x.getTime(); };
  const left = budget - spent;
  const pct = budget ? Math.min(999, Math.round((spent / budget) * 100)) : 0;
  let lastDay = false, daysLeft = null, perDayLeft = null, perDaySoFar = null, onTrack = null;
  if (start) {
    const before = d0(now) < d0(start);
    const elapsed = Math.max(1, Math.floor((d0(Math.min(now, end || now)) - d0(start)) / day) + 1);
    if (!before) perDaySoFar = Math.round(spent / elapsed / 100) * 100; // whole rupees read better
    if (end) {
      const total = Math.max(1, Math.floor((d0(end) - d0(start)) / day) + 1);
      daysLeft = before ? total : Math.max(0, total - elapsed);
      lastDay = d0(now) === d0(end);
      perDayLeft = daysLeft ? Math.floor(Math.max(0, left) / daysLeft / 100) * 100 : 0;
      if (!before) onTrack = spent <= Math.round((budget * Math.min(total, elapsed)) / total);
    }
  }
  return { spent, budget, left, pct, over: left < 0, daysLeft, perDayLeft, perDaySoFar, onTrack, lastDay };
}

/**
 * Over how many days "per day" is counted, both ends included. A trip with dates counts its own days, so
 * tickets bought earlier do not stretch it; other groups run to their last expense, so the number stands
 * still when the trip is over. Your own spending runs to today.
 */
export function spendDays(dates, { start, end, from, toLast, now = Date.now() } = {}) {
  const day = (t) => Math.round(new Date(t).setHours(12, 0, 0, 0) / 864e5), today = day(now);
  if (start && end) return Math.max(1, (today < day(start) || today > day(end) ? day(end) : today) - day(start) + 1);
  const first = from ? day(from) : Math.min(...dates.map(day)), last = Math.max(...dates.map(day));
  return Math.max(1, (toLast ? last : Math.max(today, first)) - first + 1);
}

// Split `total` across keys by integer weights; remainder paise go to the
// largest fractional parts so the parts always sum exactly to total.
export function allocate(total, weights) {
  const keys = Object.keys(weights).filter((k) => weights[k] > 0);
  const sum = keys.reduce((s, k) => s + weights[k], 0);
  const out = {};
  if (!keys.length || !sum) return out;
  let used = 0;
  const fr = keys.map((k) => {
    const exact = (total * weights[k]) / sum;
    out[k] = Math.floor(exact);
    used += out[k];
    return [k, exact - out[k]];
  });
  fr.sort((a, b) => b[1] - a[1]);
  for (let i = 0; used < total; i++, used++) out[fr[i % fr.length][0]]++;
  return out;
}

// split = { mode: 'equal'|'exact'|'percent'|'shares', parts: {pid: number} }
// equal: parts value = how many people this one counts as (1, or more for a couple or family). exact: paise. percent: 0-100. shares: weight.
export function computeOwed(total, split) {
  const p = split.parts || {};
  if (split.mode === 'exact') {
    const o = {};
    for (const k in p) if (p[k] > 0) o[k] = Math.round(p[k]);
    return o;
  }
  if (split.mode === 'percent' || split.mode === 'shares') {
    const w = {};
    for (const k in p) if (p[k] > 0) w[k] = Math.round(p[k] * 1000);
    return allocate(total, w);
  }
  const w = {};
  for (const k in p) if (p[k]) w[k] = Math.max(1, Math.round(+p[k]) || 1);
  return allocate(total, w);
}

export const sumVals = (o) => Object.values(o || {}).reduce((s, v) => s + v, 0);

/** The same expense with every id replaced by `f(id)`, amounts of ids that become one added up. */
export function foldExp(e, f) {
  const sum = (o) => { const out = {}; for (const k in o) { const r = f(k); out[r] = (out[r] || 0) + o[k]; } return out; };
  return { ...e, paid: sum(e.paid), owed: sum(e.owed) };
}

// Net per person: positive = should receive, negative = should pay.
export function balances(expenses) {
  const b = {};
  for (const e of expenses) {
    for (const k in e.paid) b[k] = (b[k] || 0) + e.paid[k];
    for (const k in e.owed) b[k] = (b[k] || 0) - e.owed[k];
  }
  for (const k in b) if (b[k] === 0) delete b[k];
  return b;
}

// Greedy min-transfers: biggest debtor pays biggest creditor. At most n-1 transfers.
// Trip fund: people hand money to one holder, stored as payments marked `fund`. What the holder pays
// or hands back after that comes out of it. Null when there is no fund.
export function fundStatus(expenses) {
  const live = expenses.filter((e) => !e.deleted), ins = live.filter((e) => e.fund).sort((a, b) => a.createdAt - b.createdAt);
  if (!ins.length) return null;
  const holder = Object.keys(ins[ins.length - 1].owed)[0];
  const mine = ins.filter((e) => holder in e.owed), first = mine[0], day = new Date(first.date).setHours(0, 0, 0, 0);
  const got = {};
  for (const e of mine) for (const k in e.paid) got[k] = (got[k] || 0) + e.paid[k];
  const spent = live.filter((e) => !e.fund && e.paid[holder] > 0 && e.date >= day && e.createdAt >= first.createdAt).reduce((s, e) => s + e.paid[holder], 0);
  const total = Object.values(got).reduce((s, v) => s + v, 0);
  return { holder, got, total, spent, left: total - spent };
}

export function simplify(bal) {
  const cr = [], dr = [];
  for (const k in bal) {
    if (bal[k] > 0) cr.push([k, bal[k]]);
    else if (bal[k] < 0) dr.push([k, -bal[k]]);
  }
  const out = [];
  while (cr.length && dr.length) {
    cr.sort((a, b) => b[1] - a[1]);
    dr.sort((a, b) => b[1] - a[1]);
    const amt = Math.min(cr[0][1], dr[0][1]);
    out.push({ from: dr[0][0], to: cr[0][0], amount: amt });
    cr[0][1] -= amt;
    dr[0][1] -= amt;
    if (!cr[0][1]) cr.shift();
    if (!dr[0][1]) dr.shift();
  }
  return out;
}

// Pairwise debts between `me` and everyone (not simplified), across expenses.
export function pairwise(expenses, me) {
  const r = {};
  for (const e of expenses) {
    const tot = sumVals(e.paid);
    if (!tot) continue;
    // Each debtor's share is cut over the payers in proportion. Rounding the running totals, not each
    // piece, makes the pieces add up exactly to what each one owed and paid.
    const cut = (o, p) => Math.round((o * p) / tot);
    let o0 = 0;
    for (const debtor in e.owed) {
      const o1 = o0 + e.owed[debtor];
      let p0 = 0;
      for (const payer in e.paid) {
        const p1 = p0 + e.paid[payer], amt = cut(o1, p1) - cut(o0, p1) - cut(o1, p0) + cut(o0, p0);
        p0 = p1;
        if (debtor === payer) continue;
        if (payer === me) r[debtor] = (r[debtor] || 0) + amt;
        else if (debtor === me) r[payer] = (r[payer] || 0) - amt;
      }
      o0 = o1;
    }
  }
  for (const k in r) if (!r[k]) delete r[k];
  return r;
}

/**
 * Who to nudge: people who owe me, how long their oldest unpaid share has been open,
 * and whether a reminder is due (owed for 7+ days and not reminded in the last 7 days).
 * @param nets {pid: paise} from pairwise(), positive = they owe me
 * @param expenses all live expenses (to date the debt)
 * @param reminded {pid: ts} last reminder sent
 */
export function dueNudges(nets, expenses, me, reminded = {}, now = Date.now()) {
  const week = 7 * 864e5;
  const out = [];
  // What they paid back clears the oldest first, so a part payment does not start the count again.
  const lines = {};
  for (const e of [...expenses].sort((a, b) => a.date - b.date)) {
    if (!(me in e.paid) && !(me in e.owed)) continue;
    for (const [pid, n] of Object.entries(pairwise([e], me))) {
      const l = (lines[pid] ||= { open: [], back: 0 });
      if (n > 0) l.open.push([e.date, n]); else l.back -= n;
    }
  }
  for (const [pid, amount] of Object.entries(nets)) {
    if (amount <= 0) continue;
    const { open, back: paid } = lines[pid] || { open: [], back: 0 };
    let back = paid;
    while (open.length && back >= open[0][1]) back -= open.shift()[1];
    const since = open.length ? open[0][0] : now;
    const days = Math.floor((now - since) / 864e5);
    const last = reminded[pid] || 0;
    out.push({ pid, amount, days, lastReminded: last || null, due: now - since >= week && now - last >= week });
  }
  return out.sort((a, b) => b.due - a.due || b.amount - a.amount);
}
