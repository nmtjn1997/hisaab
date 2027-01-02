// The report of one group: what the money went on, when, and who paid. The numbers are made here once,
// and the page and the PDF (pdf.js) show the same ones.
import { icon, catIcon } from './icons.js';

const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
const dayOf = (ts) => new Date(ts).setHours(12, 0, 0, 0);
const monthOf = (ts) => { const d = new Date(ts); return new Date(d.getFullYear(), d.getMonth(), 1, 12).getTime(); };
/** More days than this are shown as months: a flat has hundreds. */
const MAX_DAYS = 21;

/** A list added up by `key`: [[key, {sum, n}]]. */
function addUp(list, key, val) {
  const by = new Map();
  for (const e of list) { const k = key(e), r = by.get(k) || { sum: 0, n: 0 }; r.sum += val(e); r.n++; by.set(k, r); }
  return [...by];
}
/** "46%", or "under 1%" for what is there but rounds to nothing. */
export const percent = (part, total) => { const p = total ? Math.round((part / total) * 100) : 0; return p || !part || !total ? p + '%' : 'under 1%'; };

/**
 * @param exps every entry of the group, with each family as one party (S.folded)
 * @param ids the parties to list: families and people on their own
 * @param days over how many days "per day" is counted
 */
export function analyse(exps, ids, days) {
  const real = exps.filter((e) => e.kind !== 'settle'), paybacks = exps.filter((e) => e.kind === 'settle');
  const amount = (e) => e.amount, total = sum(real, amount);
  const most = (a, b) => b[1].sum - a[1].sum;
  const byDay = addUp(real, (e) => dayOf(e.date), amount).sort((a, b) => a[0] - b[0]);
  const people = ids.map((id) => {
    const mine = real.filter((e) => e.owed[id] > 0);
    return { id, paid: sum(real, (e) => e.paid[id] || 0), share: sum(mine, (e) => e.owed[id]), most: addUp(mine, (e) => e.category, (e) => e.owed[id]).sort(most)[0] || null };
  }).sort((a, b) => b.paid - a.paid || b.share - a.share);
  const sharing = people.filter((p) => p.share > 0).length;
  return {
    total, count: real.length, days, sharing, people, byDay,
    perPerson: Math.round(total / Math.max(1, sharing)), perDay: Math.round(total / Math.max(1, days)),
    cats: addUp(real, (e) => e.category, amount).sort(most),
    byMonth: byDay.length > MAX_DAYS ? addUp(real, (e) => monthOf(e.date), amount).sort((a, b) => a[0] - b[0]) : null,
    topDay: byDay.slice().sort(most)[0] || null,
    biggest: real.slice().sort((a, b) => b.amount - a.amount).slice(0, 5),
    paybacks: { n: paybacks.length, sum: sum(paybacks, amount) },
  };
}

const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
/**
 * What stands out, in short sentences.
 * @param say how to write things: money(paise), day(ts), cat(category), name(id)
 */
export function findings(a, { money, day, cat, name }) {
  const out = [];
  if (!a.count) return out;
  const [c, second] = a.cats;
  if (c[1].sum > 0) out.push(second ? `${cat(c[0])} took ${percent(c[1].sum, a.total)} of the money, ${money(c[1].sum)}. Next is ${cat(second[0])} with ${percent(second[1].sum, a.total)}.` : `All of it went on ${cat(c[0])}.`);
  if (a.byDay.length > 1) out.push(`The biggest day was ${day(a.topDay[0])}: ${money(a.topDay[1].sum)} on ${many(a.topDay[1].n, 'expense')}.`);
  if (a.count > 1) out.push(`The biggest expense was ${a.biggest[0].desc}: ${money(a.biggest[0].amount)}, ${percent(a.biggest[0].amount, a.total)} of the total.`);
  const [p, q] = a.people;
  if (p && q && p.paid > q.paid) out.push(`${name(p.id)} paid the most: ${money(p.paid)}, ${percent(p.paid, a.total)} of the total.`);
  if (a.paybacks.n) out.push(`${many(a.paybacks.n, 'payment')} between people, ${money(a.paybacks.sum)} in all, ${a.paybacks.n === 1 ? 'is' : 'are'} not counted as spending.`);
  return out;
}

const bar = (r, max, ic = '') => `<div class="bar-row"><div class="lbl"><span class="rp-l">${ic}${r.label}</span><span class="num">${r.value} <span class="faint">${r.note}</span></span></div><div class="track"><i style="width:${max > 0 ? (Math.max(0, r.sum) / max) * 100 : 0}%"></i></div></div>`;
const top = (rows) => Math.max(...rows.map((r) => r.sum), 0);

/** The report as a page. `r` is the same object the PDF is drawn from; `esc` makes text safe. */
export function reportHTML(r, esc) {
  const e = (row) => ({ ...row, label: esc(row.label), value: esc(row.value), note: esc(row.note) });
  const th = (t, n) => `<th${n ? ' class="num"' : ''}>${t}</th>`;
  return `<div class="rp">
    <section class="hero"><div class="rp-name">${esc(r.title)}</div><div class="muted small">${esc(r.sub)}</div></section>
    <div class="stat-grid" style="margin-top:10px">${r.stats.map(([k, v, s]) => `<div class="card"><div class="muted small">${esc(k)}</div><div class="rp-v num">${esc(v)}</div><div class="faint small">${esc(s)}</div></div>`).join('')}</div>
    ${r.facts.length ? `<h2 class="h2">In short</h2><ul class="card rp-facts">${r.facts.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
    ${r.cats.length ? `<h2 class="h2">Spending by type</h2><div class="card bars">${r.cats.map((c) => bar(e(c), top(r.cats), catIcon(c.cat))).join('')}</div>` : ''}
    ${r.spans.length ? `<h2 class="h2">${esc(r.spanTitle)}</h2><div class="card bars">${r.spans.map((s) => bar(e(s), top(r.spans))).join('')}</div>` : ''}
    ${r.biggest.length ? `<h2 class="h2">Biggest expenses</h2><div class="list">${r.biggest.map((b) => `<a class="row" href="#/e/${b.id}"><div class="main"><div class="t">${esc(b.what)}</div><div class="s">${esc(b.sub)}</div></div><div class="end"><div class="v">${esc(b.value)}</div><div class="faint small">${esc(b.note)}</div></div></a>`).join('')}</div>` : ''}
    <h2 class="h2">Per person</h2>
    <div class="card"><div class="rep"><table><thead><tr>${th('Name')}${th('Paid', 1)}${th('Share', 1)}${th('Balance', 1)}</tr></thead><tbody>
      ${r.people.map((p) => `<tr${p.most ? ' class="rp-main"' : ''}><td><b>${esc(p.name)}</b></td><td class="num">${esc(p.paid)}</td><td class="num">${esc(p.share)}</td><td class="num ${p.sign > 0 ? 'pos' : p.sign < 0 ? 'neg' : ''}">${esc(p.balance)}</td></tr>${p.most ? `<tr class="rp-sub"><td colspan="4">${esc(p.most)}</td></tr>` : ''}`).join('')}</tbody></table></div>
      <p class="faint small" style="margin:10px 0 0">${esc(r.peopleNote)}</p></div>
    <h2 class="h2">Who pays whom</h2>
    <div class="card">${r.pays.length ? r.pays.map((p) => `<div class="rp-pay"><span><b>${esc(p.from)}</b> pays <b>${esc(p.to)}</b>${p.upi ? ` <span class="faint small">UPI ${esc(p.upi)}</span>` : ''}</span><b class="num">${esc(p.value)}</b></div>`).join('') : '<span class="muted">All settled up.</span>'}</div>
    <h2 class="h2">All expenses</h2>
    <div class="card"><div class="rep"><table><thead><tr>${th('Date')}${th('What')}${th('Paid by')}${th('Amount', 1)}</tr></thead><tbody>
      ${r.rows.map((x) => `<tr><td class="rp-d">${esc(x.date)}</td><td>${esc(x.what)}<div class="faint small">${esc(x.who)}</div></td><td>${esc(x.by)}</td><td class="num">${esc(x.value)}</td></tr>`).join('')}</tbody></table></div></div>
    <p class="faint small" style="margin:16px 4px 0">${esc(r.made)}</p></div>`;
}
/** The buttons above it. The file is made when the page opens, so a tap can share it at once. */
export const reportButtons = (gid) => `<div class="no-print btns" style="margin:4px 0 12px"><button class="btn primary" data-act="reportSave" data-g="${gid}">${icon('download', 'sm')} Download PDF</button><button class="btn" data-act="reportShare" data-g="${gid}">${icon('share', 'sm')} Share</button><button class="btn" data-act="shareGroup" data-g="${gid}">${icon('whatsapp', 'sm')} WhatsApp</button></div>`;
