// The report as a PDF, made on the phone: each page is drawn on a canvas and kept as a JPEG, and a small
// PDF file is written around the pictures. The phone's own fonts draw the text, so ₹ and Hindi names show.
// Sizes are in points: an A4 page is 595 by 842.
const W = 595, H = 842, M = 42, FOOT = 34, BOTTOM = H - M - FOOT;
const SCALE = 2.5; // 180 dots per inch: sharp on paper, and far below the largest canvas an iPhone allows
const C = { text: '#121317', muted: '#555c6b', line: '#dcdcd4', soft: '#f3f3ee', bar: '#8db92a', lime: '#c8f560', pos: '#076b43', neg: '#b52b2b' };
const T = 'Inter, system-ui, -apple-system, sans-serif', D = `"Bricolage Grotesque", ${T}`;
const font = (size, weight = 400, family = T) => `${weight} ${size}px ${family}`;

// ---------- layout: what goes where, without drawing ----------
/** What is seen as one letter: a Hindi syllable or an emoji is never cut in two. */
const letters = (s) => (globalThis.Intl?.Segmenter ? [...new Intl.Segmenter().segment(s)].map((x) => x.segment) : Array.from(s));
/** `s` cut into lines of at most `max` points, at spaces where there are any. */
export function wrap(s, max, width) {
  const out = []; let line = '';
  for (const word of String(s).split(/\s+/).filter(Boolean)) {
    const next = line ? line + ' ' + word : word;
    if (width(next) <= max) { line = next; continue; }
    if (line) out.push(line);
    line = '';
    if (width(word) <= max) { line = word; continue; }
    for (const ch of letters(word)) { if (line && width(line + ch) > max) { out.push(line); line = ''; } line += ch; }
  }
  return line || !out.length ? [...out, line] : out;
}

/**
 * The report `r` (made in app.js) as pages of things to draw: {t: text} or {w, h: box}, each with x and y.
 * A row moves to the next page as a whole, and a title never stays behind without its first row.
 * @param measure (text, font) => width in points
 */
export function layout(r, measure) {
  const pages = [[]]; let y = M;
  const fresh = () => { pages.push([]); y = M; };
  const text = (t, x, dy, size, { weight, color = C.text, right, family } = {}) => ({ t, x, y: dy, font: font(size, weight, family), color, right });
  const box = (x, dy, w, h, color) => ({ x, y: dy, w, h, color });
  /** Puts one block: `h` high, and `more` points that have to fit under it on the same page. */
  const put = (h, items, more = 0) => { if (y + h + more > BOTTOM && y > M) { fresh(); } for (const i of items) pages[pages.length - 1].push({ ...i, y: i.y + y }); y += h; };
  const lines = (s, max, size, o = {}) => wrap(s, max, (x) => measure(x, font(size, o.weight, o.family)));
  const title = (s, more = 40) => { if (y > M) y += 16; put(24, [text(s, M, 14, 14, { weight: 700, family: D })], more); };
  const IN = W - M * 2;

  const name = lines(r.title, IN - 50, 26, { weight: 800, family: D }).slice(0, 3);
  put(name.length * 30 + 26, [box(W - M - 30, 0, 30, 30, C.lime), text('h', W - M - 15 - measure('h', font(19, 800, D)) / 2, 22, 19, { weight: 800, family: D }), ...name.map((l, i) => text(l, M, 23 + i * 30, 26, { weight: 800, family: D })), text(r.sub, M, name.length * 30 + 12, 10.5, { color: C.muted })]);
  const cell = (IN - 24) / 4;
  put(64, r.stats.flatMap(([k, v, s], i) => { const x = M + i * (cell + 8); let size = 17; while (size > 8 && measure(v, font(size, 800, D)) > cell - 18) size--; return [box(x, 0, cell, 60, C.soft), text(k, x + 9, 16, 9, { color: C.muted }), text(v, x + 9, 36, size, { weight: 800, family: D }), text(s, x + 9, 51, 8.5, { color: C.muted })]; }));

  if (r.facts.length) {
    title('In short');
    for (const f of r.facts) { const l = lines(f, IN - 14, 11); put(l.length * 15 + 4, [box(M + 1, 6, 4, 4, C.bar), ...l.map((s, i) => text(s, M + 14, 12 + i * 15, 11))]); }
  }
  const bars = (head, rows) => {
    if (!rows.length) return;
    const max = Math.max(...rows.map((x) => x.sum), 1), at = M + 130, room = IN - 130 - 150;
    title(head);
    for (const x of rows) put(20, [text(lines(x.label, 122, 10.5, { weight: 600 })[0], M, 12, 10.5, { weight: 600 }), box(at, 4, room, 9, C.soft), box(at, 4, Math.max(x.sum > 0 ? 2 : 0, (room * x.sum) / max), 9, C.bar), text(x.value, W - M - 62, 12, 10.5, { right: true, weight: 600 }), text(x.note, W - M, 12, 9, { right: true, color: C.muted })]);
  };
  bars('Spending by type', r.cats);
  bars(r.spanTitle, r.spans);

  /**
   * Rows under a head that comes again on each page. A cell is {s: text, sub: smaller text under it, color}; the
   * amount columns (`right`) are one line, the others wrap.
   */
  const table = (head, cols, rows) => {
    const inner = (c) => c.w - 10, heads = () => put(20, [...cols.map((c) => text(c.name, c.right ? c.x + c.w : c.x, 12, 9, { weight: 600, color: C.muted, right: c.right })), box(M, 18, IN, 0.8, C.line)]);
    const made = rows.map((row) => {
      const parts = row.map((c, i) => (cols[i].right ? { l: [c.s], sub: [] } : { l: lines(c.s, inner(cols[i]), 10.5, { weight: c.weight }).slice(0, 6), sub: c.sub ? lines(c.sub, inner(cols[i]), 8.5).slice(0, 8) : [] }));
      const h = Math.max(...parts.map((p) => p.l.length * 14 + p.sub.length * 11)) + 8;
      return { h, items: [...parts.flatMap((p, i) => { const c = cols[i], x = c.right ? c.x + c.w : c.x, o = { weight: row[i].weight, color: row[i].color, right: c.right }; return [...p.l.map((s, n) => text(s, x, 14 + n * 14, 10.5, o)), ...p.sub.map((s, n) => text(s, x, 12 + p.l.length * 14 + n * 11, 8.5, { color: C.muted }))]; }), box(M, h - 0.5, IN, 0.5, C.line)] };
    });
    if (!made.length) return;
    title(head, 20 + made[0].h); heads();
    for (const m of made) { if (y + m.h > BOTTOM) { fresh(); heads(); } put(m.h, m.items); }
  };
  const columns = (...list) => { let x = M; return list.map(([n, w, right]) => { const c = { name: n, x, w, right }; x += w; return c; }); };

  table('Biggest expenses', columns(['What', IN - 190], ['Of total', 80, true], ['Amount', 110, true]), r.biggest.map((b) => [{ s: b.what, sub: b.sub, weight: 600 }, { s: b.note, color: C.muted }, { s: b.value, weight: 600 }]));
  table('Per person', columns(['Name', IN - 290], ['Paid', 96, true], ['Share', 96, true], ['Balance', 98, true]), r.people.map((p) => [{ s: p.name, sub: p.most, weight: 600 }, { s: p.paid }, { s: p.share }, { s: p.balance, weight: 600, color: p.sign > 0 ? C.pos : p.sign < 0 ? C.neg : C.text }]));
  for (const l of lines(r.peopleNote, IN, 9)) put(13, [text(l, M, 13, 9, { color: C.muted })]);
  if (r.pays.length) table('Who pays whom', columns(['From', 190], ['To', IN - 300], ['Amount', 110, true]), r.pays.map((p) => [{ s: p.from, weight: 600 }, { s: p.to, sub: p.upi ? `UPI ${p.upi}` : '', weight: 600 }, { s: p.value, weight: 600 }]));
  else { title('Who pays whom'); put(18, [text('All settled up.', M, 12, 11, { color: C.muted })]); }
  table('All expenses', columns(['Date', 84], ['What', IN - 84 - 114 - 96], ['Paid by', 114], ['Amount', 96, true]), r.rows.map((x) => [{ s: x.date, color: C.muted }, { s: x.what, sub: x.who }, { s: x.by }, { s: x.value, weight: 600 }]));

  pages.forEach((p, i) => p.push(box(M, H - M - 14, IN, 0.5, C.line), text(r.made, M, H - M, 8.5, { color: C.muted }), text(`Page ${i + 1} of ${pages.length}`, W - M, H - M, 8.5, { color: C.muted, right: true })));
  return pages;
}

// ---------- the file ----------
/** Text inside the file, in any script: UTF-16 as hex digits. */
const hex = (s) => '<FEFF' + Array.from({ length: s.length }, (_, i) => s.charCodeAt(i).toString(16).padStart(4, '0')).join('').toUpperCase() + '>';
/**
 * A PDF with one picture on each page.
 * @param {{bytes: Uint8Array, w: number, h: number}[]} pics JPEG files and their size in pixels
 * @returns {(string|Uint8Array)[]} the parts of the file in order; the strings are plain ASCII
 */
export function pdfParts(pics, title = '') {
  const parts = [], at = []; let size = 0;
  const add = (...list) => { for (const x of list) { parts.push(x); size += x.length; } };
  const obj = (n, ...body) => { at[n] = size; add(`${n} 0 obj\n`, ...body, '\nendobj\n'); };
  // Four bytes above 127 in a comment tell mail and file programs that this is not a text file.
  add('%PDF-1.4\n', new Uint8Array([37, 226, 227, 207, 211, 10]));
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${pics.length} /Kids [${pics.map((_, i) => `${4 + i * 3} 0 R`).join(' ')}] >>`);
  obj(3, `<< /Title ${hex(title)} /Producer (Hisaab) >>`);
  pics.forEach((p, i) => {
    const n = 4 + i * 3, draw = `q ${W} 0 0 ${H} 0 0 cm /P Do Q`;
    obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents ${n + 1} 0 R /Resources << /XObject << /P ${n + 2} 0 R >> >> >>`);
    obj(n + 1, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
    obj(n + 2, `<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.bytes.length} >>\nstream\n`, p.bytes, '\nendstream');
  });
  const start = size;
  add(`xref\n0 ${at.length}\n0000000000 65535 f \n${at.slice(1).map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${at.length} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return parts;
}
/** "Goa report.pdf": the name as it is, without what a file name cannot hold. */
export const pdfName = (name) => `${String(name).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 60).trim() || 'Group'} report.pdf`;

/** Draws the report and returns the file, or null when `stop()` says nobody waits for it any more. */
export async function reportPDF(r, stop = () => false) {
  // Asked for with the letters in use, because the web fonts come in parts. Without internet the phone's own font draws.
  const fonts = Promise.all([font(12), font(12, 600), font(12, 700), font(26, 800, '"Bricolage Grotesque"')].map((f) => document.fonts?.load(f, 'Aa₹').catch(() => {})));
  await Promise.race([fonts, new Promise((ok) => setTimeout(ok, 2500))]);
  const cv = document.createElement('canvas'), g = cv.getContext('2d');
  // One canvas for all pages: an iPhone gives a web app little memory for them, and is slow to take it back.
  cv.width = Math.round(W * SCALE); cv.height = Math.round(H * SCALE);
  try {
    const pages = layout(r, (s, f) => { g.font = f; return g.measureText(s).width; }), pics = [];
    for (const items of pages) {
      if (stop()) return null;
      g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.setTransform(SCALE, 0, 0, SCALE, 0, 0);
      for (const i of items) {
        g.fillStyle = i.color;
        if (i.t === undefined) { g.fillRect(i.x, i.y, i.w, i.h); continue; }
        g.font = i.font; g.textAlign = i.right ? 'right' : 'left'; g.fillText(i.t, i.x, i.y);
      }
      const b = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.85));
      if (!b) throw new Error('Could not draw the PDF. Close other apps and try again.');
      pics.push({ bytes: new Uint8Array(await b.arrayBuffer()), w: cv.width, h: cv.height });
    }
    return new File(pdfParts(pics, `${r.title} report`), pdfName(r.title), { type: 'application/pdf' });
  } finally { cv.width = cv.height = 0; }
}
