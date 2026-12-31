// Reads flight tickets and hotel bills from plain text (a PDF's own text, or OCR of a screenshot).
// Rules only, nothing leaves the phone. Every field is a first guess the user can edit.

const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
export const AIRPORTS = {
  DEL: 'Delhi', BOM: 'Mumbai', BLR: 'Bengaluru', HYD: 'Hyderabad', MAA: 'Chennai', CCU: 'Kolkata', GOI: 'Goa', GOX: 'Goa', PNQ: 'Pune', AMD: 'Ahmedabad', JAI: 'Jaipur', LKO: 'Lucknow',
  COK: 'Kochi', TRV: 'Trivandrum', CCJ: 'Kozhikode', IXC: 'Chandigarh', ATQ: 'Amritsar', SXR: 'Srinagar', IXL: 'Leh', IXJ: 'Jammu', DED: 'Dehradun', UDR: 'Udaipur', JDH: 'Jodhpur', IDR: 'Indore', BHO: 'Bhopal',
  NAG: 'Nagpur', PAT: 'Patna', IXR: 'Ranchi', BBI: 'Bhubaneswar', GAU: 'Guwahati', IXB: 'Bagdogra', IXZ: 'Port Blair', VNS: 'Varanasi', AYJ: 'Ayodhya', VTZ: 'Vizag', IXM: 'Madurai', CJB: 'Coimbatore', DXN: 'Noida', HDO: 'Hindon', NMI: 'Navi Mumbai',
  DXB: 'Dubai', AUH: 'Abu Dhabi', DOH: 'Doha', BKK: 'Bangkok', DMK: 'Bangkok', HKT: 'Phuket', SIN: 'Singapore', KUL: 'Kuala Lumpur', DPS: 'Bali', MLE: 'Maldives', CMB: 'Colombo', KTM: 'Kathmandu', LHR: 'London', HAN: 'Hanoi', SGN: 'Ho Chi Minh City',
};
const CARRIER = '6E|AI|IX|UK|SG|QP|I5|G8|9I|S5|EK|EY|QR|SQ|TG|FD|FZ|G9|AK|MH|UL|VJ|VN|BA|LH';
const FLIGHT_NO = new RegExp(`\\b(${CARRIER})\\s?-?\\s?(\\d{3,4})(?![\\d,.:/])`, 'g');
export const cityOf = (code) => AIRPORTS[code] || code || '';

const ymd = (y, m, d) => { const t = new Date(y, m, d, 12); return t.getMonth() === m && t.getDate() === d ? t.getTime() : null; };
const year = (s, m, d, now) => {
  if (s) return +s < 100 ? 2000 + +s : +s;
  const y = new Date(now).getFullYear(); // no year printed: the next time that day comes, give or take a month
  return new Date(y, m, d).getTime() < now - 40 * 864e5 ? y + 1 : y;
};

/** Every date in the text, in reading order: [{at: index, t: noon that day}]. Day comes before month. */
export function allDates(text, now = Date.now()) {
  const M = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*', out = [];
  const add = (re, f) => { for (const m of text.matchAll(re)) { const t = f(m); if (t && Math.abs(t - now) < 800 * 864e5 && !out.some((o) => m.index < o.end && m.index + m[0].length > o.at)) out.push({ at: m.index, end: m.index + m[0].length, t }); } };
  add(/\b(20\d\d)-(\d{1,2})-(\d{1,2})\b/g, (m) => ymd(+m[1], +m[2] - 1, +m[3]));
  add(/\b(\d{1,2})[\/.-](\d{1,2})[\/.-](20\d\d|\d\d)\b/g, (m) => ymd(year(m[3]), +m[2] - 1, +m[1]));
  add(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s-]*${M}[\\s,.'’-]*(20\\d\\d|\\d\\d(?![\\d:]))?`, 'gi'), (m) => { const k = MON.indexOf(m[2].toLowerCase()); return ymd(year(m[3], k, +m[1], now), k, +m[1]); });
  add(new RegExp(`\\b${M}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?![\\d:])(?:[\\s,.'’]+(20\\d\\d))?`, 'gi'), (m) => { const k = MON.indexOf(m[1].toLowerCase()); return ymd(year(m[3], k, +m[2], now), k, +m[2]); });
  return out.sort((a, b) => a.at - b.at);
}

const AMT = /(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d{1,2})?)(?![\d%:/-])/gi;
const LABELS = [
  /grand\s*total|total\s*(?:amount\s*)?(?:paid|payable)|(?:you|amount)\s*paid|net\s*(?:payable|amount)|total\s*(?:booking\s*)?(?:amount|price|cost)|total\s*(?:air)?\s*fare|amount\s*payable|to\s*pay/i,
  /\btotal\b(?!\s*(?:tax|gst|nights?|rooms?|guests?|passengers?|discount|savings?))/i,
];
/** The amount to pay, in paise: strongest label first, then the largest under that label. */
export function findTotal(text) {
  const lines = text.split(/\n+/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  for (const re of LABELS) {
    let best = 0;
    lines.forEach((l, i) => {
      const m = l.match(re);
      if (!m || /sub\s*-?\s*total/i.test(l)) return;
      let nums = [...l.slice(m.index + m[0].length).matchAll(AMT)];
      if (!nums.length && lines[i + 1] && !/[a-z]{4}/i.test(lines[i + 1])) nums = [...lines[i + 1].matchAll(AMT)];
      for (const n of nums) { const v = Math.round(parseFloat(n[1].replace(/,/g, '')) * 100); if (v >= 10000 && v <= 1e9) best = Math.max(best, v); }
    });
    if (best) return best;
  }
  return null;
}

const NOT_REF = /^(STATUS|NUMBER|BOOKED|TICKET|FLIGHT|AIRLINE|DETAIL|DETAILS|PERSON|ADULTS?|INDIGO|TRAVEL|ONLINE|RETURN|DEPART|ARRIVE|SECTOR|BOOKING|CONFIRMED|TERMINAL)$/;
function findRef(text, label, token) {
  for (const m of text.matchAll(label)) {
    const near = text.slice(m.index + m[0].length, m.index + m[0].length + 90);
    for (const t of near.matchAll(token)) if (!NOT_REF.test(t[0])) return t[0];
  }
  return '';
}

// Train (IRCTC) and bus tickets: one leg, kept in the same shape as a flight with `by` saying which.
function readRide(text, now) {
  const by = /\birctc\b|indian\s*railways?|\btrain\s*(?:no|number|name)/i.test(text) ? 'train' : /\bbus\b/i.test(text) && /ticket|\bpnr\b|boarding\s*point/i.test(text) ? 'bus' : null;
  if (!by || (by === 'bus' && [...text.matchAll(FLIGHT_NO)].length)) return null;
  const title = (s) => s.trim().toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
  const stops = by === 'train' ? [...text.matchAll(/([A-Z][A-Za-z .]{2,24}?)\s*\(([A-Z]{2,5})\)/g)].filter((m) => !/class|sleeper|tier|chair|slip|quota|general/i.test(m[1])) : [];
  let [from, to] = [...new Map(stops.map((m) => [m[2], title(m[1])])).values()];
  if (!to) [from, to] = [...new Set(cityCodes(text).map(cityOf))];
  if (!to) return null;
  const booked = bookedOn(text, now), at = Math.max(0, text.search(/departure|date\s*of\s*journey|start\s*date|boarding/i));
  const days = allDates(text, now).filter((d) => d.t !== booked), day = (days.find((d) => d.at >= at) || days[0])?.t;
  const tm = timeNear(text, at) || timeNear(text, 0);
  const no = by === 'train' ? text.match(/\b(\d{5})\s*[/-]?\s*(?=[A-Z])/)?.[1] || '' : '';
  const ref = findRef(text, /\bPNR\b|(?:ticket|booking)\s*(?:no|number|id)/gi, by === 'train' ? /\b\d{10}\b/g : /\b(?=[A-Z0-9]*\d)[A-Z0-9]{6,12}\b/g);
  return { trip: { kind: 'flight', by, ref, legs: [{ from, to, no, dep: day ? new Date(day).setHours(tm ? tm[0] : 12, tm ? tm[1] : 0, 0, 0) : null, timed: !!tm }] }, desc: `${title(by)} ${from} to ${to}`, booked };
}

function cityCodes(text) {
  const names = Object.entries(AIRPORTS).filter(([c]) => c !== 'GOX' && c !== 'DMK');
  return [...text.matchAll(new RegExp(`\\b(${names.map(([, n]) => n).join('|')}|Bangalore)\\b`, 'gi'))].map((m) => (/bangalore/i.test(m[1]) ? 'BLR' : names.find(([, n]) => n.toLowerCase() === m[1].toLowerCase())[0]));
}
function readFlight(text, now) {
  const nos = [...new Map([...text.matchAll(FLIGHT_NO)].map((m) => [m[1] + m[2], { no: `${m[1]} ${m[2]}`, at: m.index }])).values()].slice(0, 4);
  let codes = [...text.matchAll(/\b[A-Z]{3}\b/g)].filter((m) => AIRPORTS[m[0]]).map((m) => m[0]);
  if (new Set(codes).size < 2) codes = cityCodes(text);
  codes = codes.filter((c, i) => c !== codes[i - 1]);
  if (new Set(codes).size < 2 || (!nos.length && !/\bPNR\b|boarding\s*pass|e-?ticket|air\s*fare|airlines?\b/i.test(text))) return null;
  const booked = bookedOn(text, now);
  const days = [...new Set(allDates(text, now).map((d) => d.t))].filter((t) => t !== booked);
  const times = [...text.matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)(?::\d\d)?\s*(am|pm)?/gi)].map((m) => [(+m[1] % 12) + (/pm/i.test(m[3] || '') ? 12 : m[3] ? 0 : +m[1] >= 12 ? 12 : 0), +m[2]]);
  const [a, b] = codes;
  const legs = [{ from: a, to: b }];
  // Second leg: back home, or a connection onwards.
  if (nos.length > 1) { const next = codes.slice(2).find((c) => c !== b); legs.push({ from: b, to: next || a }); }
  legs.forEach((l, i) => {
    l.no = nos[i]?.no || '';
    const near = allDates(text, now).filter((d) => d.t !== booked && nos[i]).sort((x, y) => Math.abs(x.at - nos[i].at) - Math.abs(y.at - nos[i].at))[0];
    const day = legs.length === 1 ? days[0] : near?.t ?? days[i] ?? days[0];
    const tm = nos[i] ? timeNear(text, nos[i].at, nos[i + 1]?.at) || times[i * 2] : times[0];
    l.dep = day ? new Date(day).setHours(tm ? tm[0] : 12, tm ? tm[1] : 0, 0, 0) : null;
    l.timed = !!tm;
  });
  if (legs[1] && legs[0].dep && legs[1].dep && legs[1].dep < legs[0].dep) legs.reverse();
  const home = legs[1] && legs[1].to === legs[0].from;
  const desc = legs[1] && !home ? `Flight ${cityOf(legs[0].from)} to ${cityOf(legs[1].to)}` : `Flight ${cityOf(a)} to ${cityOf(b)}${home ? ' and back' : ''}`;
  return { trip: { kind: 'flight', ref: findRef(text, /\bPNR\b|booking\s*ref(?:erence)?|confirmation\s*(?:no|number|code)/gi, /\b[A-Z0-9]{6}\b/g), legs }, desc, booked };
}
function timeNear(text, from, to = text.length) {
  const m = text.slice(from, to).match(/\b([01]?\d|2[0-3]):([0-5]\d)(?::\d\d)?\s*(am|pm)?/i);
  if (!m) return null;
  const h = +m[1];
  return [m[3] ? (h % 12) + (/pm/i.test(m[3]) ? 12 : 0) : h, +m[2]];
}

const STAY = /\b(hotels?|resorts?|inn|residency|villas?|hostel|homestay|palace|suites?|lodge|guest\s?house|cottages?|retreat|oyo|zostel|treebo|fabhotel|marriott|novotel|radisson|hyatt|lemon tree|ibis|airbnb)\b/i;
const IN_RE = /check(?:ed)?\s*-?\s*in\b/i, OUT_RE = /check(?:ed)?\s*-?\s*out\b/i;
// Hotels also print Arrival and Departure, but so do buses and trains: believed only next to a hotel word.
function readStay(text, now) {
  const loose = STAY.test(text), at = (re, alt) => { const k = text.search(re); return k >= 0 || !loose ? k : text.search(alt); };
  const i = at(IN_RE, /arrival/i), o = at(OUT_RE, /departure/i);
  const nightsSaid = +(text.match(/\b(\d{1,2})\s*(?:room\s*)?nights?\b/i)?.[1] || text.match(/\bnights?\s*[:\-]?\s*(\d{1,2})\b/i)?.[1] || 0);
  if (!((i >= 0 && o >= 0) || (STAY.test(text) && (nightsSaid || /\broom\s*(no|rent|charge|tariff|type)/i.test(text))))) return null;
  const booked = bookedOn(text, now);
  const ds = allDates(text, now);
  const from = (k) => ds.filter((d) => d.at > k);
  let inn = i >= 0 ? from(i)[0]?.t : ds.find((d) => d.t !== booked)?.t;
  let out = inn && (from(Math.max(0, o)).find((d) => d.t > inn) || ds.find((d) => d.t > inn))?.t;
  if (inn && !out && nightsSaid) out = new Date(inn).setDate(new Date(inn).getDate() + nightsSaid);
  if (out && (out - inn) / 864e5 > 60) out = null;
  const lines = text.split(/\n+/).map((l) => l.replace(/\s+/g, ' ').trim());
  const noise = /check|booking|policy|voucher|invoice|confirm|thank|guest name|address|phone|www|@|gstin|terms|night|charge|total|search|details|^(airbnb|makemytrip|goibibo|agoda|cleartrip|yatra|expedia)\W*$/i;
  const line = lines.find((l) => STAY.test(l) && !noise.test(l) && l.length < 60) || lines.find((l) => /[a-z]{3}/i.test(l) && !noise.test(l) && !/\d{3,}/.test(l)) || '';
  const name = line.replace(/^(hotel|property)\s*(name)?\s*:\s*/i, '').replace(/[^\w &'.,-]/g, '').trim().slice(0, 40);
  return {
    trip: { kind: 'stay', ref: findRef(text, /(?:booking|confirmation|reservation|invoice|bill|folio)\s*(?:id|no|number|code|ref(?:erence)?|#)\.?/gi, /\b(?=[A-Z0-9.-]*\d)[A-Z0-9][A-Z0-9.-]{3,18}[A-Z0-9]\b/g), in: inn || null, out: out || null },
    desc: name === name.toUpperCase() ? name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : name, booked,
  };
}
const bookedOn = (text, now) => { const m = text.match(/(?:booked\s*on|booking\s*date|date\s*of\s*(?:booking|issue)|issued?\s*(?:on|date)|(?:invoice|bill)\s*date)/i); const d = m && allDates(text, now).find((x) => x.at > m.index && x.at < m.index + m[0].length + 40); return d ? d.t : null; };

/** {trip, desc, total, booked} for a flight, train or bus ticket or a hotel bill, or null for an ordinary bill. */
export function readTravel(text, now = Date.now()) {
  const r = readRide(text, now) || readFlight(text, now) || readStay(text, now);
  return r && { ...r, total: findTotal(text) };
}

export const nightsOf = (t) => (t?.in && t?.out ? Math.max(1, Math.round((t.out - t.in) / 864e5)) : 0);

/** Bookings in a group that are not over yet, soonest first: [{at, end, e, leg}] */
export function comingUp(expenses, now = Date.now()) {
  const day = new Date(now).setHours(0, 0, 0, 0), out = [];
  for (const e of expenses) {
    if (e.trip?.kind === 'flight') for (const leg of e.trip.legs || []) if (leg.dep >= day) out.push({ at: leg.dep, e, leg });
    if (e.trip?.kind === 'stay' && e.trip.in && (e.trip.out || e.trip.in) >= day) out.push({ at: e.trip.in, e });
  }
  return out.sort((a, b) => a.at - b.at);
}

export const tripName = (t) => (t?.kind === 'stay' ? 'Stay' : t?.by === 'train' ? 'Train' : t?.by === 'bus' ? 'Bus' : 'Flight');
