// Sharing without a server: WhatsApp text, UPI deep links, and whole groups packed into a URL.
import { fmt } from './money.js';
import { CURS, ID } from './merge.js';

// Contacts are saved as 98765 43210, 098765 43210, +91 98765 43210 or 0091 98765 43210; WhatsApp wants 919876543210.
export const waLink = (text, phone = '') => `https://wa.me/${String(phone).replace(/\D/g, '').replace(/^00/, '').replace(/^0?(\d{10})$/, '91$1')}?text=${encodeURIComponent(text)}`;

export function upiLink({ upi, name, amount, note }) {
  const p = new URLSearchParams({ pa: upi, pn: name || '', am: (amount / 100).toFixed(2), cu: 'INR', tn: (note || 'Hisaab settle up').slice(0, 50) });
  return 'upi://pay?' + p.toString().replace(/\+/g, '%20'); // payment apps show a plus as a plus
}

async function deflate(str) {
  // Phones before iOS 16.4 cannot compress: their link is longer, and every phone can read it.
  const buf = globalThis.CompressionStream ? new Uint8Array(await new Response(new Blob([str]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()) : new TextEncoder().encode(str);
  let bin = '';
  for (const b of buf) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function inflate(b64) {
  const bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
  const buf = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  if (bin.startsWith('{"')) return new TextDecoder().decode(buf);
  if (!globalThis.DecompressionStream) throw new Error('Old phone');
  const ds = new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(ds).text();
}

// Compact pack: people by index, expenses as arrays. Receipts are never included.
export async function packGroup(state, gid) {
  const g = state.groups[gid];
  const ids = [...new Set([...g.members, ...Object.values(state.expenses).filter((e) => e.gid === gid && !e.deleted).flatMap((e) => [...Object.keys(e.paid), ...Object.keys(e.owed)])])];
  const ix = Object.fromEntries(ids.map((id, i) => [id, i]));
  const mapObj = (o) => Object.entries(o).map(([k, v]) => [ix[k], v]);
  const ex = Object.values(state.expenses).filter((e) => e.gid === gid && !e.deleted).map((e) => [e.desc, e.amount, e.date, e.category, mapObj(e.paid), mapObj(e.owed), e.kind === 'settle' ? 1 : 0]);
  const data = { id: gid, t: Date.now(), n: g.name, p: ids.map((id) => [state.people[id]?.name || '?', state.people[id]?.upi || '']), m: g.members.map((id) => ix[id]), e: ex, by: ix[state.me], c: g.cur || state.settings?.cur || '₹', r: (g.removed || []).filter((id) => id in ix).map((id) => ix[id]),
    f: Object.entries(g.families || {}).filter(([id, h]) => id in ix && h in ix).map(([id, h]) => [ix[id], ix[h]]), w: Object.entries(g.weights || {}).filter(([id]) => id in ix).map(([id, n]) => [ix[id], n]) };
  return deflate(JSON.stringify(data));
}
export async function unpackGroup(code) {
  const d = JSON.parse(await inflate(code));
  const list = (v, ok) => Array.isArray(v) && v.every(ok), who = (i) => Number.isInteger(i) && i >= 0 && i < d.p.length;
  const parts = (v) => list(v, (x) => Array.isArray(x) && who(x[0]) && Number.isFinite(x[1]));
  if (!d || !list(d.p, (x) => Array.isArray(x) && typeof x[0] === 'string') || !list(d.m, who) || !list(d.r || [], who)
    || !list(d.e, (x) => Array.isArray(x) && Number.isFinite(x[1]) && Number.isFinite(x[2]) && parts(x[4]) && parts(x[5]))) throw new Error('Bad link');
  // The currency goes into the page as it is, so only a known one is taken. Links made before it was sent have none.
  // Group id and time made: they tell a newer link for a group already here from the same one again.
  return { ...d, id: typeof d.id === 'string' && ID.test(d.id) ? d.id : null, t: Number.isFinite(d.t) ? d.t : 0, n: String(d.n || 'Group'), c: [d.c, d.c + ' '].find((c) => CURS.has(c)) || null, r: d.r || [], f: list(d.f, (x) => Array.isArray(x) && who(x[0]) && who(x[1])) ? d.f : [], w: parts(d.w) ? d.w : [] };
}

export function groupSummaryText({ group, transfers, totals, name, cur, url }) {
  const lines = [`*${group.name}* on Hisaab`, `Total spent: ${fmt(totals.total, cur)}`, ''];
  if (!transfers.length) lines.push('All settled up.');
  else {
    lines.push('*Who pays whom*');
    for (const t of transfers) lines.push(`• ${name(t.from)} → ${name(t.to)}: ${fmt(t.amount, cur)}`);
  }
  if (url) lines.push('', url);
  return lines.join('\n');
}

// Splitwise "Export as spreadsheet" CSV: Date,Description,Category,Cost,Currency,<person>...
// Person columns are net per expense (+ owed to them, - they owe), which is all we need for balances.
export function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}
export function splitwiseRows(text) {
  const rows = parseCSV(text);
  const h = rows[0]?.map((s) => s.trim());
  if (!h || h[0] !== 'Date' || h[3] !== 'Cost') throw new Error('Not a Splitwise export (expected Date, Description, Category, Cost, Currency, …)');
  const text1 = (s) => s.replace(/^'(?=[=+\-@])/, ''); // the quote csvCell puts before text that looks like a formula
  const names = h.slice(5).map(text1);
  const out = [];
  for (const r of rows.slice(1)) {
    const at = new Date(`${r[0].trim().slice(0, 10)}T12:00`).getTime() || Date.parse(r[0]); // noon here: the day is right in every time zone
    if (!r[0] || /^\s*total balance\s*$/i.test(r[1] || '') || isNaN(at)) continue;
    const num = (v) => Math.round(parseFloat(String(v || '0').replace(/,/g, '')) * 100) || 0;
    const parts = names.map((_, i) => [i, num(r[5 + i])]).filter(([, v]) => v), nets = parts.map(([i, v]) => [names[i], v]);
    const cost = num(r[3]);
    out.push({ cur: (r[4] || '').trim(), parts, date: at, desc: text1(r[1] || '') || 'Expense', category: (r[2] || '').toLowerCase(), amount: cost, nets, settle: /^payment$/i.test(r[2] || '') });
  }
  return { names, rows: out };
}

// Export a group in Splitwise's spreadsheet layout, so it opens in Excel or Google Sheets and
// imports back into Splitwise or Hisaab: Date, Description, Category, Cost, Currency, one column
// per person with their net for that row (+ is owed to them), and a closing "Total balance" row.
// Text that starts like a formula (=, +, -, @) gets a leading quote so spreadsheets show it as text.
const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@]/.test(s) && isNaN(+s)) s = "'" + s;
  return /[",\n\r]/.test(s) || s.startsWith("'") ? `"${s.replace(/"/g, '""')}"` : s;
};
export function groupToCSV(opts) {
  return groupRows(opts).map((r) => r.map((c) => (typeof c === 'number' ? c.toFixed(2) : csvCell(c))).join(',')).join('\n') + '\n';
}

export function groupRows({ expenses, members, cur = 'INR', category = (c) => c }) {
  const ids = members.map((m) => m.id);
  const head = ['Date', 'Description', 'Category', 'Cost', 'Currency', ...members.map((m) => m.name)];
  const rows = [head];
  const total = Object.fromEntries(ids.map((id) => [id, 0]));
  const iso = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  for (const e of [...expenses].sort((a, b) => a.date - b.date)) {
    const nets = ids.map((id) => (e.paid[id] || 0) - (e.owed[id] || 0));
    nets.forEach((n, i) => (total[ids[i]] += n));
    rows.push([iso(e.date), e.desc, e.kind === 'settle' ? 'Payment' : category(e.category), e.amount / 100, cur, ...nets.map((n) => n / 100)]);
  }
  rows.push([iso(Date.now()), 'Total balance', '', '', cur, ...ids.map((id) => total[id] / 100)]);
  return rows;
}
