// Receipt OCR (Tesseract.js, loaded on demand) and a plain-text bill parser.
const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';

import { wordsToNumbers } from './parse.js';
const lost = (what) => Object.assign(new Error(`Could not load the ${what}. Check your connection.`), { retry: true });
/** Drop downloads that hang. The next try needs a new address: the browser joins a request that is still open for the same one. */
let tries = 0;
const fresh = (u) => (tries ? `${u}?try=${tries}` : u);
export const forgetReaders = () => { loading = null; pdfLib = null; tries++; };

let loading;
function loadTesseract() {
  return (loading ||= new Promise((res, rej) => {
    if (window.Tesseract) return res(window.Tesseract);
    const s = document.createElement('script');
    s.src = fresh(TESS);
    s.crossOrigin = 'anonymous';
    s.integrity = 'sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F'; // changes with the version in TESS
    s.onload = () => res(window.Tesseract);
    s.onerror = () => { loading = null; rej(lost('scanner')); };
    document.head.appendChild(s);
  }));
}

// Downscale before OCR and storage: phone photos are 12MP, receipts need ~1600px.
export async function shrink(file, max = 1600, q = 0.75) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d');
  g.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob(r, 'image/jpeg', q));
}

// Phone photos of bills are grey, shadowed and low contrast. Greyscale plus a percentile
// contrast stretch, and upscaling small text, lifts Tesseract accuracy a lot for free.
export async function cleanForOcr(blob) {
  const bmp = await createImageBitmap(blob);
  const k = bmp.width < 1100 ? 1400 / bmp.width : 1;
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, c.width, c.height);
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data, hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) { const y = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0; d[i] = y; hist[y]++; }
  const n = d.length / 4;
  const dark = (part) => { let v = 0, acc = 0; while (v < 255 && (acc += hist[v]) < n * part) v++; return v; }, light = (part) => { let v = 255, acc = 0; while (v > 0 && (acc += hist[v]) < n * part) v--; return v; };
  let lo = dark(0.02), hi = light(0.02);
  // A screenshot is mostly empty: under 2% of it is ink, and that share would take the paper itself for the ink.
  if (hi - lo < 60) { lo = dark(0.001); hi = light(0.001); }
  const span = Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) { const v = Math.max(0, Math.min(255, ((d[i] - lo) * 255) / span)); d[i] = d[i + 1] = d[i + 2] = v; }
  g.putImageData(img, 0, 0);
  return c;
}

/** The reader does not know the rupee sign and makes it a 3, 2, % or T, so ₹320 became 3,320. Its shape tells: two flat bars on top and one thin leg. */
export function isRupee(px, W, H, paper) {
  let ink = 0; for (let i = 0; i < W * H * 4; i += 4) ink = Math.max(ink, Math.abs(px[i] - paper));
  const wide = (from, to) => { let most = 0; for (let y = Math.floor(from * H); y < Math.ceil(to * H) && y < H; y++) for (let x = 0, n = 0; x < W; x++) { n = Math.abs(px[(y * W + x) * 4] - paper) > ink * 0.45 ? n + 1 : 0; most = Math.max(most, n); } return most / W; };
  return ink > 50 && W > 5 && H > 10 && W < H && W > H * 0.5 && wide(0, 0.16) >= 0.86 && wide(0.2, 0.42) >= 0.86 && wide(0.9, 1) <= 0.55;
}
function withRupees(data, img) {
  const g = img.getContext?.('2d'); if (!g || !data.lines?.length) return data.text;
  let seen = false;
  const lines = data.lines.map((l) => l.words.map((w) => {
    const at = /^[-+(]/.test(w.text) ? 1 : 0, s = w.symbols?.[at]; if (!s || !/^[-+(]?[32%¥€£XRTIZF?&]\d/.test(w.text)) return w.text; // a 7 has the same flat top, and is never what the sign is read as
    const { x0, y0, x1, y1 } = s.bbox; if (x1 <= x0 || y1 <= y0) return w.text;
    const paper = g.getImageData(Math.max(0, x0 - 6), Math.max(0, y0 - 6), 1, 1).data[0];
    if (!isRupee(g.getImageData(x0, y0, x1 - x0, y1 - y0).data, x1 - x0, y1 - y0, paper)) return w.text;
    seen = true; return w.text.slice(0, at) + '₹' + w.text.slice(at + 1);
  }));
  // Once a picture is known to use the sign, a stray letter in front of an amount is the sign too.
  return lines.map((ws) => ws.map((t) => (seen ? t.replace(/^([-+]?)[%¥XRTIZ](?=\d[\d,]*(?:\.\d+)?$)/, '$1₹') : t)).join(' ')).join('\n');
}

export async function ocr(blob, onProgress) {
  const T = await loadTesseract();
  const img = await cleanForOcr(blob).catch(() => blob);
  // When a download fails, createWorker never settles by itself: only errorHandler hears of it.
  const w = await new Promise((ok, no) => {
    T.createWorker('eng', 1, { logger: (m) => m.status === 'recognizing text' && onProgress?.(m.progress), errorHandler: () => no(lost('scanner')) }).then(ok, () => no(lost('scanner')));
  });
  try {
    // PSM 6: one block of text, so the prices on the right stay on the line of their dish.
    await w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
    const { data } = await w.recognize(img);
    return withRupees(data, img);
  } finally { w.terminate(); }
}

// PDF reader, fetched only when a PDF is picked and checked against a fixed hash.
const PDF = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/';
const PDF_HASH = { 'pdf.min.mjs': 'sha384-z/XbAtvhBXJoK+yvYimnFuTCF6/2wTCDSIFD09/HtIfwFtvDKOMdAe5Z3wOChkmW', 'pdf.worker.min.mjs': 'sha384-vbNBYP03jHFPlgtK4qSXtazEmGfmpTWlSsfq9OiU20MroW/Q9TbaEXiM7PpeWg+6' };
let pdfLib;
function loadPdf() {
  const get = async (f) => URL.createObjectURL(new Blob([await (await fetch(fresh(PDF + f), { integrity: PDF_HASH[f], credentials: 'omit' })).text()], { type: 'text/javascript' }));
  return (pdfLib ||= (async () => {
    const [main, worker] = await Promise.all([get('pdf.min.mjs'), get('pdf.worker.min.mjs')]);
    const lib = await import(main);
    lib.GlobalWorkerOptions.workerSrc = worker;
    return lib;
  })().catch(() => { pdfLib = null; throw lost('PDF reader'); }));
}
/** Rebuild lines from positioned words: same height on the page is the same line. */
export function pdfLines(items) {
  const rows = [];
  for (const it of items) {
    if (!it.str?.trim()) continue;
    const x = it.transform[4], y = it.transform[5];
    const row = rows.find((r) => Math.abs(r.y - y) < 4);
    row ? row.w.push([x, it.str, it.width]) : rows.push({ y, w: [[x, it.str, it.width]] });
  }
  // "con" + "fi" + "rmed" touch each other: one word, cut by the font.
  const words = (w) => w.sort((a, b) => a[0] - b[0]).reduce((t, [x, str, width], i, all) => { const p = all[i - 1], touch = p && p[2] > 0 && x - (p[0] + p[2]) < 0.6 && /\p{L}$/u.test(p[1]) && /^\p{L}/u.test(str); return t + (i && !touch ? ' ' : '') + str.trim(); }, '');
  return rows.sort((a, b) => b.y - a.y).map((r) => words(r.w)).join('\n');
}
export const isPdf = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name || '');
export const KEEP_PAGES = 10;
/** All pages under each other in one picture, small enough to share with the group. */
async function allPages(doc, first) {
  const pages = [];
  for (let i = 1; i <= Math.min(KEEP_PAGES, doc.numPages); i++) pages.push(await doc.getPage(i));
  const w = (p) => p.getViewport({ scale: 1 }).width, h = (p) => p.getViewport({ scale: 1 }).height;
  const wide = Math.max(...pages.map(w)), tall = pages.reduce((s, p) => s + (h(p) * wide) / w(p), 0);
  const k = Math.min(1130 / wide, 8000 / tall, Math.sqrt(8e6 / (wide * tall)));
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = Math.round(wide * k); c.height = Math.round(tall * k);
  let y = 0;
  for (const p of pages) {
    const viewport = p.getViewport({ scale: (wide * k) / w(p), offsetY: y });
    g.fillStyle = '#fff'; g.fillRect(0, y, c.width, viewport.height);
    await p.render({ canvasContext: g, viewport, background: 'transparent' }).promise;
    y += viewport.height;
  }
  for (const q of [0.8, 0.6, 0.4]) { const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', q)); if (b && b.size < 1.4e6) return b; }
  return first;
}
/** First pages of a PDF as text, plus its pages as one picture. A scanned PDF has no text: read the picture of page 1. */
async function readPdf(file, onProgress) {
  const lib = await loadPdf();
  onProgress?.(0.2);
  let doc;
  try { doc = await lib.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise; }
  catch (e) { throw new Error(e?.name === 'PasswordException' ? 'This PDF has a password. Open it and add a screenshot instead.' : 'This PDF could not be opened. Try a screenshot of it.'); }
  try {
    const page = await doc.getPage(1);
    const k = Math.min(3, 1600 / Math.max(page.view[2] - page.view[0], page.view[3] - page.view[1]));
    const viewport = page.getViewport({ scale: k });
    const c = document.createElement('canvas');
    c.width = Math.round(viewport.width); c.height = Math.round(viewport.height);
    await page.render({ canvasContext: c.getContext('2d'), viewport }).promise;
    const image = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8));
    onProgress?.(0.5);
    let text = '';
    for (let i = 1; i <= Math.min(4, doc.numPages); i++) text += pdfLines((await (await doc.getPage(i)).getTextContent()).items) + '\n';
    if (text.replace(/\s/g, '').length < 40) text = await ocr(image, onProgress);
    return { text, image: doc.numPages > 1 ? await allPages(doc, image) : image, pages: doc.numPages };
  } finally { doc.destroy(); }
}
/** Any bill file to {text, image}: photo, screenshot or PDF. onImage gets the picture before reading starts. */
export async function readFile(file, onProgress, onImage) {
  if (isPdf(file)) return readPdf(file, onProgress);
  let image;
  try { image = await shrink(file); } catch { throw new Error('This picture type cannot be opened here. Try a JPG, PNG or a screenshot.'); }
  onImage?.(image);
  return { text: await ocr(image, onProgress), image };
}

// What a line says before its price. "Total Veg Platter", "Tip Top Mocktail", "Tender Coconut" and "Date Shake" are dishes.
const FINAL_RE = /\b(?:grand\s*total|net\s*(?:amount|amt|payable|total)|(?:total\s*)?(?:amount|amt)\s*(?:payable|due)|total\s*(?:payable|due|to\s*pay)|to\s*pay|bill\s*(?:amount|amt|total)|balance\s*due|payable\s*(?:amount|amt))\b|^\s*(?:due|net|payable)\s*[:=]?\s*$/i;
const TOTAL_RE = /\btotal\b(?!\s*(?:no\b|nos\b|qty|quantity|items?|pcs|covers|sav|tax|gst|disc|points|persons?|pax|guests?|people))(?!\s+(?!(?:amount|amt|bill|value|price|cost|charges?|invoice|fare|rent|order|paid|inr|rs|incl|including|with|after|for|of|rupees)\b)[a-z]{3,})/i;
const COUNT_RE = /\btotal\s*(?:no\b|nos\b|qty|quantity|items?|pcs|covers|sav\w*|tax(?:es)?|gst|disc\w*|points|persons?|pax|guests?|people)|^\s*(?:food|liquor|bar|beverages?|drinks?|kitchen)\s*total\b|^\s*mrp\b|\btaxable\b|\byou(?:r|'ve)?\s*(?:total\s*)?sav|\bpoints\s*(?:earned|balance)/i;
const SUB_RE = /sub\s*-?\s*total|\bnet\s*sales?\b|\bgross\s*(?:amt|amount|total)\b/i;
const LESS_RE = /\b(?:disc(?:ount)?|savings?|less|coupon|promo(?:code)?)\b/i;
const EXTRA_RE = /\b(?:[csi]?gst|(?:state|central|service|luxury|sales)\s*tax|tax(?:es)?|cess|service\s*(?:ch\w*|fee)|s\.\s?c\.?|packing|packaging|delivery\s*(?:ch\w*|fee|partner\s*fee)?|round(?:ing|ed)?(?:\s*[-.]?\s*off)?(?=\s*[-+:.]*\s*$)|convenience|platform\s*fee|handling|donation)\b|\bvat\b(?!\s*69)|^\s*(?:tips?|s\.?c|delivery|gratuity)\b(?!\s+[a-z]{3})/i;
const ADVANCE_RE = /\b(?:advance|prepaid|deposit\s*(?:paid|received)|already\s*paid)\b/i;
const SKIP_RE = /\b(?:advance|prepaid|deposit\s*(?:paid|received)|already\s*paid|subtotal|tendered|invoice|bill\s*(?:no|date|time)|gstin|fssai|phone|cashier|order\s*(?:no|id)|kot|token|thank|visit\s*(?:us|again)|wi-?fi|password|google\s*pay|g-?pay|phone\s*pe|paytm|upi|settlement|hsn|amount\s*received|amount\s*paid|paid\s*(?:by|via|amount|in)|ref(?:erence)?\s*(?:no|id)?[.:]*\s*$|(?:qty|rate|amount)\s*$|copy\s*$|page\s*\d)|^\s*(?:cash|change|card|online|paid|tel|ph|mob(?:ile)?|date|time|table|tender|balance|received|reg|pos|state\s*code|pin|txn|auth)\b(?!\s+[a-z]{3,})|^\s*(?:cash|change|card|balance|debit|credit)\s*(?:paid|received|returned|back|due|card|x+\b)/i;
// A number that names the paper, not a price: "Receipt No: 881", "Trip ID 88213", "12 Dec 2026", "Rate/ltr 96.72".
const PAPER_RE = /(?:\b(?:no|nos|id|dt|number|date|on|txn|tbl)\b\s*[.:]*|#)\s*$|^\s*(?:bill|receipt|rcpt|check|chk|invoice|order|ord|trip|booking)\b[^a-z]*$|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,'-]*$/i, METER_RE = /^\s*(?:rate\s*\/|volume|density|vehicle|nozzle|odometer|km\b)/i;
// A count or a number at the top of a bill, never a price: "Covers: 4", "Steward: Raju 2", "Room 204".
const HEAD_RE = /^\s*(?:covers?|pax|guests?|persons?|steward|waiter|captain|server|counter|floor|room|shop|plot|house|customer|cust|member|station|dine\s*in|take\s*away|section|user|session|terminal|reg|state)\s*(?:(?:no|id|code|name)\b\.?)?\s*(?:[:#.-].*)?$/i;
/** "Grand Tota1" and "C6ST" as they were printed, to tell what the line is. */
const printed = (l) => l.replace(/[a-z]*\d+[a-z\d]*/gi, (w) => (!/[a-z]{2}/i.test(w) ? w : /^[csi]?[6g][s5]t$/i.test(w) ? 'GST' : w.replace(/1/g, 'l').replace(/0/g, 'o')));
/** Name of a dish from a line, without its serial number, tax code, count and rate. */
function dishName(label, amt) {
  let t = label.replace(/^\s*\d{1,3}\s*[.)]\s*/, '').replace(/^\s*\d{1,3}\s*(?:x\s+|[-.)]\s*|\s)(?!up\b)/i, '').split(' ').filter(Boolean);
  const number = (w) => (/^(?:₹|rs\.?)?\d[\d,]*(?:\.\d+)?$/i.test(w || '') ? parseFloat(w.replace(/[^\d.]/g, '')) : null), mark = (w) => /^(?:x|@|nos?\.?|pcs?\.?|rs\.?|₹)$/i.test(w || '');
  const pop = () => { while (mark(t[t.length - 1])) t.pop(); return number(t[t.length - 1]); };
  if (/^\d{4,8}$/.test(t[0]) && t.length > 1) t.shift();
  const last = pop();
  if (last != null && t.length > 1) {
    const kept = [...t]; t.pop();
    const before = pop();
    if (before != null && Math.abs(before * last - amt / 100) < 0.02 && t.length > 1) { t.pop(); pop(); if (/^\d{4,8}$/.test(t[t.length - 1]) && t.length > 1) t.pop(); } else if (before == null) t = t.length ? t : kept;
  }
  return t.join(' ').replace(/[\s:.,=-]+$/, '').trim();
}

// OCR confuses letters and digits inside prices: O/o->0, l/I/|->1, S->5, B->8. "420,00" is 420.00.
export const fixDigits = (t) => t.replace(/[oO]/g, '0').replace(/[lI|]/g, '1').replace(/S/g, '5').replace(/B/g, '8');
const num = (s) => parseFloat(fixDigits(s).replace(/,(\d{2})$/, '.$1').replace(/[,\s]/g, ''));
const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
export function findDate(text, now = Date.now()) {
  let m = text.match(/\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})\b/);
  let d = null;
  if (m) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; d = new Date(y, +m[2] - 1, +m[1], 12); }
  else if ((m = text.match(/\b(\d{1,2})\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,'-]*(\d{2,4})\b/i))) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; d = new Date(y, MON[m[2].toLowerCase()], +m[1], 12); }
  if (!d || isNaN(d) || d.getTime() > now + 864e5 || d.getTime() < now - 400 * 864e5) return null;
  return d.getTime();
}

/**
 * The "payment done" screen of Paytm, Google Pay, PhonePe and bank apps: one amount and who got it.
 * @returns null when it is not one: a bill, or money that came in. total is null when no amount can be told apart from the ids.
 */
export function parsePayment(text) {
  if (/\b(?:sub\s?total|grand total|gstin|cgst|sgst|qty|invoice|kot|check.?in|pnr)\b/i.test(text)) return null;
  if (!/\b(?:upi|utr|(?:bank )?ref(?:erence)?\.? (?:no|id|number)|transaction id|txn id|wallet txn)\b/i.test(text) || !/\b(?:paid|sent|successful|successfully|success|completed|transferred|debited)\b/i.test(text)) return null;
  if (/\b(?:received from|credited to|money received|payment received)\b/i.test(text)) return null;
  const lines = text.split(/\n+/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  let total = null, sure = false;
  // "Two Hundred Fifty Rupees Only": words are never misread as another amount.
  const words = text.replace(/\s+/g, ' ').match(/(?:rupees\s+)?((?:(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|lakh|lac|and)[\s-]+)+)(?:rupees\s+)?(?:and [a-z\s-]+ paise\s+)?only\b/i);
  const said = words && Number(wordsToNumbers(words[1].trim().toLowerCase()).trim());
  const shown = [];
  lines.forEach((l, i) => {
    const m = l.match(/^(?:(?:amount|paid|you paid|sent|total)\s*:?\s*)?(₹|rs\.?|inr)?\s?(\d[\d,]*(?:\.\d{1,2})?)(?:\s*\/-)?$/i);
    if (!m || (!m[1] && (/^\d{5,}$/.test(m[2]) || /\b(?:id|no|number|ref|a\/c|account|utr|bank)\b\.?:?$/i.test(lines[i - 1] || '')))) return;
    const n = Math.round(parseFloat(m[2].replace(/,/g, '')) * 100);
    if (n > 0 && n < 1e9) shown.push({ n, sign: !!m[1] });
  });
  const best = shown.find((x) => x.sign) || shown[0];
  if (said) { total = shown.find((x) => Math.floor(x.n / 100) === said)?.n ?? said * 100; sure = true; }
  else if (best) { total = best.n; sure = best.sign; }
  let who = '';
  for (let i = 0; i < lines.length && !who; i++) {
    const m = lines[i].match(/^(?:(?:money |payment )?(?:paid|sent|transferred)(?: successfully)? to|to|banking name)\b\s*:?\s*(.*)$/i);
    if (m) who = m[1] || lines[i + 1] || '';
  }
  who = who.replace(/\S+@\S+|[+\d][\d\s-]{7,}/g, '').replace(/[^\p{L}\p{M}\d &'.-]/gu, '').replace(/^[\s.-]+|[\s.-]+$/g, '').slice(0, 40);
  return { payment: true, items: [], extras: [], total, totalRead: sure, merchant: /\p{L}{2}/u.test(who) ? who : '', date: findDate(text), diff: 0, itemSum: 0, extraSum: 0, unread: 0 };
}

/** @returns {{items:{name,amount}[], extras:{name,amount}[], total:number|null}} amounts in paise */
export function parseReceipt(text) {
  const items = [], extras = [], rows = [];
  for (const raw of text.split(/\n+/)) {
    const line = raw.replace(/[|_~*`"“”]/g, ' ').replace(/^\s*[‘’']\s*/, '').replace(/(\d)\. (?=\d\d\s*$)/, '$1.').replace(/\s+/g, ' ').trim();
    if (line.length < 3) continue;
    // last money-looking number on the line
    const m = line.match(/(?:^|\s|₹|\b(?:rs|inr)|\.(?=\s?\d)|:|-(?=\s))([-+]?\s?[\dOoSB][\dOoSBlI|,]*(?:[.,][\dOo]{1,2})?)(\s*(?:\/-|rs|inr|₹)|-)?\s*$/i);
    if (!m || !/\d/.test(m[1])) continue;
    if (/\d$/.test(line.slice(0, m.index)) && line[m.index] === ':') continue; // a time
    const amt = Math.round(num(m[1].replace(/[+\s]/g, '')) * 100) * (m[2] === '-' ? -1 : 1), plain = !/[.,]/.test(m[1]);
    if (!isFinite(amt) || amt === 0 || Math.abs(amt) > (plain ? 1e7 : 1e9)) continue; // a bare 7-digit number is an id, not a price
    rows.push({ line, amt, plain, label: line.slice(0, m.index).replace(/(?:₹|\b(?:rs\.?|inr))\s*$/i, '').trim() });
  }
  const kindOf = ({ label: read, plain, amt }) => {
    const label = printed(read);
    if (SUB_RE.test(label)) return 'sub';
    if (/^\s*(?:कुल|जोड़|टोटल)/u.test(label)) return 'total';
    if (/^\s*(?:total\s*)?items?\s*[:.]?\s*\d+\s*(?:total\s*)?qty\b/i.test(label)) return plain ? 'skip' : 'total'; // "Items: 4 Qty: 8 485.00"
    if (COUNT_RE.test(label) || METER_RE.test(label) || (plain && PAPER_RE.test(label))) return 'skip';
    if (FINAL_RE.test(label)) return 'final';
    if (TOTAL_RE.test(label) || /^\s*(?:amount|amt)\s*[:=]?\s*$/i.test(label)) return 'total';
    if (SKIP_RE.test(label) || (plain && HEAD_RE.test(label))) return 'skip';
    return LESS_RE.test(label) || (amt < 0 && !EXTRA_RE.test(label)) ? 'less' : EXTRA_RE.test(label) ? 'extra' : 'dish';
  };
  rows.forEach((r) => { r.kind = kindOf(r); });
  // A bill can print a total before the discount and another after it: the later, smaller one counts when a discount stands between them.
  let at = -1;
  rows.forEach((r, i) => {
    if (r.kind !== 'final' && r.kind !== 'total') return;
    const less = at >= 0 && rows.slice(at + 1, i).some((x) => x.kind === 'less' || (x.kind === 'extra' && x.amt < 0));
    if (at < 0 || r.amt >= rows[at].amt || less) at = i;
  });
  // "Total 9,300, GST 1,116, Advance paid 3,000, Net payable 7,416": the stay cost 10,416, the last number is only what was left to pay.
  const adv = at >= 0 ? rows.findIndex((r, i) => i > at && r.kind === 'skip' && ADVANCE_RE.test(r.label)) : -1, left = adv > 0 ? rows.slice(adv + 1).find((r) => r.kind === 'final' || r.kind === 'total') : null;
  const more = left ? rows.slice(at + 1, adv).reduce((a, r) => a + (r.kind === 'extra' ? r.amt : 0), 0) : 0;
  if (more && Math.abs(rows[at].amt + more - Math.abs(rows[adv].amt) - left.amt) <= 100) { rows[at].kind = 'sub'; rows.splice(adv, 0, { label: '', amt: rows[at].amt + more, kind: 'final' }); at = adv; }
  // The word Total itself can be misread: the last price that is the sum of all the others is the total.
  if (at < 0) { const d = rows.filter((r) => r.kind !== 'skip'), end0 = d[d.length - 1]; if (d.length > 2 && end0.kind === 'dish' && d.slice(0, -1).reduce((a, r) => a + r.amt, 0) === end0.amt) { end0.kind = 'total'; at = rows.indexOf(end0); } }
  const total0 = at >= 0 ? rows[at].amt : null, isDish = (r) => r.kind === 'dish' && /\p{L}{2}/u.test(dishName(r.label, r.amt));
  let sub = null, subAt = -1;
  rows.forEach((r, i) => { if (r.kind === 'sub' && (at < 0 || i < at)) { sub = r.amt; subAt = i; } });
  if (sub == null) { const first = rows.findIndex((r, i) => i < at && (r.kind === 'total' || r.kind === 'final')); if (first > 0 && rows.slice(first + 1, at).some((r) => r.kind === 'less' || r.kind === 'extra')) { sub = rows[first].amt; subAt = first; } }
  // What is printed under the total is how it was paid, unless the dishes are down there.
  const end = at >= 0 && rows.slice(0, at).some(isDish) ? at : rows.length;
  rows.slice(0, end).forEach((r, i) => {
    if (['sub', 'skip', 'final', 'total'].includes(r.kind)) return;
    // Between "Sub Total" and "Grand Total" every priced line is a tax or charge, even when OCR mangles its label.
    if (r.kind !== 'dish' || (subAt >= 0 && i > subAt && end === at)) { extras.push({ name: /[a-z]{3}/i.test(r.label) ? r.label.replace(/[\s:+-]+$/, '') : 'Tax / charges', amount: r.kind === 'less' ? -Math.abs(r.amt) : r.amt }); return; }
    const name = dishName(r.label, r.amt);
    if (r.amt > 0 && /\p{L}{2}|\p{L}\p{M}/u.test(name)) items.push({ name: name.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 40), amount: r.amt });
  });
  // A free dish is taken off above the sub total, unless the dishes are printed at their lower price.
  if (sub != null && Math.abs(items.reduce((a, x) => a + x.amount, 0) - sub) > 100) sub += rows.slice(0, subAt).reduce((a, x) => a + (x.kind === 'less' ? Math.abs(x.amt) : 0), 0);
  let total = total0;
  let itemSum = items.reduce((s, i) => s + i.amount, 0);
  // Printed Sub Total is the truth for items: a shortfall means OCR dropped a line. Keep the
  // split exact with a placeholder the user can rename, instead of silently losing money.
  let unread = 0;
  if (sub != null && sub - itemSum > 100 && sub - itemSum < sub) {
    unread = sub - itemSum;
    items.push({ name: 'Unreadable item (check bill)', amount: unread, unread: true });
    itemSum = sub;
  }
  // Tax lines are the most mangled part of a bill; when both totals are printed, trust them.
  let extraSum = extras.reduce((s, e) => s + e.amount, 0);
  if (sub != null && total != null && total >= sub) extraSum = total - sub;
  if (total != null && total <= 0) total = null;
  const totalRead = total != null;
  if (total == null) total = Math.max(0, (sub || itemSum) + extraSum) || null;
  const merchant = (text.split(/\n+/).map((l) => l.trim()).find((l) => /[a-z]{3}/i.test(l) && !SKIP_RE.test(l) && !/\d{3,}/.test(l)) || '').replace(/[^\w &'.-]/g, '').trim().slice(0, 40);
  // diff > 0: the bill says more than the items we read (a line was missed or misread)
  const diff = total != null ? total - itemSum - extraSum : 0;
  return { items, extras, total, totalRead, merchant, date: findDate(text), diff, itemSum, extraSum, unread };
}
