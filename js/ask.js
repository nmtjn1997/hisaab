// Answers a question about expenses, typed the way people say it: "food in past 2 days", "one person
// flight delhi to goa", "who paid the most", "kitna kharcha hua khane pe". Pure, no DOM, no network:
// the words pick dates, people, groups, types and names, and the rest is adding up.
import { CATEGORIES, categoryOf } from './parse.js';
import { spendDays } from './money.js';
import { AIRPORTS, cityOf, nightsOf } from './travel.js';

const DAY = 864e5;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MON = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const WEEK = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const startOf = (ts) => new Date(ts).setHours(0, 0, 0, 0);
const addDays = (ts, n) => { const d = new Date(ts); d.setDate(d.getDate() + n); return d.getTime(); };
const endOf = (ts) => addDays(startOf(ts), 1) - 1;
const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
const wordRx = (list) => new RegExp(`\\b(?:${list})(?:s|es)?\\b`);

// What people call the same thing: the words, the name shown, the type it sits in when no entry carries the
// name. With a fourth part only those words mean all of them: scuba is not parasailing, but "water sports" is both.
const TERMS = {
  flight: ['flight|plane|aeroplane|airplane|airfare|air ?ticket|plane ticket|flight ticket|indigo|akasa|spicejet|air india|vistara', 'flights', 'travel'],
  train: ['train|irctc|railway|rail|vande bharat|rajdhani|shatabdi', 'trains', 'travel'],
  bus: ['bus|volvo|redbus', 'buses', 'travel'],
  hotel: ['hotel|stay|airbnb|villa|resort|hostel|homestay|oyo|room|accommodation|guest ?house|lodge|cottage', 'hotels and stays', 'travel'],
  cab: ['cab|taxi|uber|ola|rapido|auto|rickshaw|ride|blusmart|goa ?miles', 'cabs', 'travel'],
  scooty: ['scooty|scootie|scooter|scooti|bike|activa|two wheeler|motorcycle|moped', 'scooters and bikes', 'travel'],
  car: ['car|thar|self drive|zoomcar|jeep|gypsy', 'cars', 'travel'],
  ferry: ['ferry|boat|cruise|yacht', 'boats and cruises', 'travel', 'boat'],
  parking: ['parking', 'parking', 'travel'],
  toll: ['toll|fastag', 'tolls', 'travel'],
  airport: ['airport|lounge', 'airport', 'travel'],
  petrol: ['petrol|diesel|cng|fuel', 'petrol', 'fuel'],
  dinner: ['dinner|supper', 'dinners', 'food'],
  lunch: ['lunch|thali', 'lunches', 'food'],
  breakfast: ['breakfast|brunch|nashta', 'breakfasts', 'food'],
  coffee: ['coffee|cafe|starbucks|cappuccino|latte|barista|blue tokai', 'coffee and cafes', 'food'],
  tea: ['tea|chai', 'tea', 'food'],
  icecream: ['ice ?cream|gelato|dessert|kulfi', 'ice cream and desserts', 'food', 'ice ?cream|dessert'],
  snacks: ['snack|maggi|momo|chips|samosa|vada pav|bhel', 'snacks', 'food', 'snack'],
  pizza: ['pizza|domino', 'pizza', 'food'],
  alcohol: ['beer|wine|vodka|rum|whisky|whiskey|gin|cocktail|alcohol|liquor|daa?ru|sharab|booze|kingfisher|bira|tuborg|feni|drink|breezer', 'drinks', 'food', 'alcohol|liquor|daa?ru|sharab|booze|drink'],
  water: ['water bottle|mineral water|bisleri', 'water', 'food'],
  watersport: ['water ?sport|parasailing|scuba|snorkell?ing|jet ?ski|kayak(?:ing)?|banana ride|rafting|surfing|speed ?boat', 'water sports', 'fun', 'water ?sport'],
  casino: ['casino|poker', 'casino', 'fun'],
  party: ['party|club|pub|disco|nightclub|lpk|tito', 'parties and clubs', 'fun'],
  ticket: ['entry|ticket|entrance|pass', 'tickets', 'fun'],
  movie: ['movie|film|cinema|pvr|inox', 'movies', 'fun'],
  massage: ['massage|spa', 'massages', 'fun'],
  tip: ['tip', 'tips', 'general'],
  gift: ['gift|souvenir|cashew|kaju', 'gifts', 'shopping', 'gift|souvenir'],
  clothes: ['clothes|shirt|dress|shoes|slipper|chappal|hat|t ?shirt', 'clothes', 'shopping', 'clothes'],
  medicine: ['medicine|medical|tablet|pharmacy|chemist|doctor', 'medicine', 'health', 'medicine|medical'],
  rent: ['rent|kiraya', 'rent', 'home'],
  electricity: ['electricity|bijli|light bill|power bill', 'electricity', 'home'],
  wifi: ['wi ?fi|internet|broadband', 'internet', 'home'],
  maid: ['maid|cook|cleaning|bai|househelp', 'home help', 'home', 'househelp'],
  recharge: ['recharge|sim|data pack', 'recharges', 'home'],
  milk: ['milk|doodh', 'milk', 'groceries'],
  vegetables: ['vegetable|sabzi|sabji|fruit', 'vegetables and fruit', 'groceries'],
};
// Words that mean a whole type of expense. The left side is the type's key.
const KINDS = {
  food: 'food|foods|eat|eats|eating|ate|meal|meals|restaurant|restaurants|food and drinks|eating out|dining',
  travel: 'travel|travels|travelling|traveling|transport|transportation|commute|commuting',
  groceries: 'grocery|groceries|ration|kirana|supermarket',
  fun: 'fun|entertainment|activity|activities|adventure|enjoyment|masti',
  shopping: 'shopping|shop|shopped|bought',
  health: 'health|healthcare',
  home: 'home|household|utilities|house',
  general: 'general|miscellaneous|misc|others',
};
const KIND_NAMES = { general: 'general', food: 'food and drinks', groceries: 'groceries', travel: 'travel', fuel: 'petrol', home: 'home and bills', fun: 'fun', shopping: 'shopping', health: 'health' };

const HINDI = {
  kitna: 'how much', kitne: 'how much', kitni: 'how much', kharcha: 'expense', kharch: 'expense', kharche: 'expenses', kharchaa: 'expense', paisa: 'money', paise: 'money',
  khana: 'food', khane: 'food', khaana: 'food', khaane: 'food', khaya: 'food', kisne: 'who paid', kaun: 'who', kisko: 'whom', diya: 'paid', diye: 'paid', dia: 'paid', die: 'paid', bhara: 'paid', bhare: 'paid',
  kab: 'when', aaj: 'today', kal: 'yesterday', parso: 'day before yesterday', parson: 'day before yesterday', sabse: 'most', mehnga: 'expensive', mehngi: 'expensive', mehenga: 'expensive', mahanga: 'expensive', sasta: 'cheap', sasti: 'cheap',
  zyada: 'most', jyada: 'most', zyaada: 'most', kam: 'least', mera: 'my', meri: 'my', mere: 'my', maine: 'i', mene: 'i', mujhe: 'me', mujhko: 'me', main: 'i', hamara: 'our', humne: 'we', hamne: 'we',
  din: 'days', dino: 'days', dinon: 'days', pichle: 'last', pichhle: 'last', hafte: 'week', hafta: 'week', mahine: 'month', mahina: 'month', saal: 'year', baaki: 'pending', baki: 'pending', bacha: 'left', lena: 'owe', dena: 'owe', dene: 'owe', lene: 'owe', udhaar: 'owe',
  har: 'each', kul: 'total', poora: 'total', pura: 'total', bande: 'person', banda: 'person', aadmi: 'person', log: 'people', logo: 'people', kahan: 'where', kahaan: 'where', kaha: 'where', kya: 'what', dikhao: 'show', batao: 'show', ghar: 'home', safar: 'travel', ghumne: 'travel', aur: 'and', ya: 'or', ek: 'one', do: 'do', teen: '3', char: '4', paanch: '5', das: '10',
};
const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, couple: 2, few: 3 };
const NTH = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, '1st': 1, '2nd': 2, '3rd': 3, '4th': 4, '5th': 5, '6th': 6, '7th': 7 };

const STOP = new Set(`a an the of on in at for to from with by and or is are was were be been being am do does did done has have had having it its this that these those there here we us our ours they them their you your
all any some so far till until now just also only please tell show list give find get see check know want what which who whom whose where when why how much many money amount cost costs costed costing price prices priced charge charges charged rate
rupee rupees rs inr spend spends spent spending expense expenses expenditure kharcha bill bills billed entry entries record transaction transactions total totals overall altogether sum complete whole entire full pay pays paid paying payment payments gave give given
trip tour holiday vacation journey group everyone everybody anybody anyone someone per each every person people head heads one ones single individual average avg mean day days night nights week month year time times date dates daily weekly monthly
most least more less than highest lowest biggest smallest largest expensive cheap cheapest costliest costly maximum minimum max min top bottom big small high low went go goes going gone come came take took taken make made buy buying purchase purchased used use using
share shares part portion split my me mine i myself own ka ki ke ko se hai hain tha the thi ho hua hui hue pe par mein me mai tak kar karo liye wala wali wale bhi to hi na kuch sab apna apne jo ye wo woh yeh fare fares salary salaries fee fees rental sorted everything family gimme cash upi card both raha rahe gaya gaye gayi laga lagi lage liya liye kiya kiye abhi par ek can could would should will shall may might must let lets need about around approx approximately roughly
breakdown wise category categories type types kind kinds thing things stuff item items different various out up off over into during while after before since between within except excluding without including include left remaining done things place places first last latest recent newest oldest next added together anything nothing something settled settle owe owes owed didnt dont hasnt havent never nobody hey hi hello claude hisaab app bro please pls ok okay actually exactly really already yet still if then else not no yes ever same other another both either`.split(/\s+/));

const near = (a, b) => { // one letter off: changed, missing, extra, or two swapped
  if (Math.abs(a.length - b.length) > 1 || a[0] !== b[0]) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
};
const far = (a, b) => { // letters to change, for long words heard or typed badly
  let row = [...b].map((_, i) => i + 1);
  for (let i = 0; i < a.length; i++) { let diag = i, left = i + 1; row = row.map((up, j) => { const v = Math.min(up + 1, left + 1, diag + (a[i] === b[j] ? 0 : 1)); diag = up; left = v; return v; }); }
  return row[row.length - 1];
};
const close = (a, b) => near(a, b) || (a.length > 7 && a[0] === b[0] && Math.abs(a.length - b.length) < 3 && far(a, b) < 3);
const KNOWN = [...new Set([...Object.values(KINDS), ...Object.values(TERMS).map((x) => x[0])].join('|').split('|').filter((w) => /^[a-z]{5,}$/.test(w))
  .concat('yesterday', 'today', 'total', 'average', 'expensive', 'cheapest', 'highest', 'december', 'january', 'february', 'november', 'october', 'september', 'person', 'people', 'biggest', 'balance', 'category', 'spent', 'spend', 'expense', 'expenses', 'flight', 'flights', WEEK))];

/** The day a day and month mean: the last one that is not far ahead. */
function dayIn(d, m, y, now) {
  if (d < 1 || d > 31) return null;
  if (y) return new Date(y < 100 ? 2000 + y : y, m, d).getTime();
  const Y = new Date(now).getFullYear();
  for (const k of [Y + 1, Y, Y - 1]) { const t = new Date(k, m, d).getTime(); if (t <= now + 45 * DAY) return t; }
  return null;
}
const monthIn = (w) => MONTHS.indexOf(w.slice(0, 3));

/** Takes the time words out of `t`. `trip` is {start, end} for "day 2" and "before the trip". */
function readWhen(t, now, trip) {
  const today = startOf(now), out = { from: null, to: null };
  const set = (from, to) => { out.from = from; out.to = to; return ' '; };
  const day = (ts) => ` #${ts}# `;
  const num = (x) => NUM[x] || +x || 1, N = `(\\d+|${Object.keys(NUM).join('|')}|a)`;
  const dd = '(\\d{1,2})(?:st|nd|rd|th)?';
  // "30 to 31 dec" says the month once
  t = t.replace(new RegExp(`\\b${dd} ?(?:to|and|till|-|&) ?(\\d{1,2}(?:st|nd|rd|th)?) (?:of )?(${MON})\\b`, 'g'), '$1 $3 to $2 $3');
  t = t.replace(new RegExp(`\\b(${MON}) ${dd} ?(?:to|and|till|-|&) ?${dd}\\b(?! ?(?:${MON}))`, 'g'), '$2 $1 to $3 $1');
  t = t.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (_, y, m, d) => day(new Date(+y, m - 1, +d).getTime()));
  t = t.replace(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/g, (all, d, m, y) => { const x = m >= 1 && m <= 12 && dayIn(+d, m - 1, +y || 0, now); return x ? day(x) : all; });
  t = t.replace(new RegExp(`\\b${dd} (?:of )?(${MON})(?: (20\\d\\d))?\\b`, 'g'), (all, d, m, y) => { const x = dayIn(+d, monthIn(m), +y || 0, now); return x ? day(x) : all; });
  t = t.replace(new RegExp(`\\b(${MON}) ${dd}(?:,? (20\\d\\d))?\\b(?! ?rs)`, 'g'), (all, m, d, y) => { const x = dayIn(+d, monthIn(m), +y || 0, now); return x ? day(x) : all; });
  t = t.replace(/\b(?:new years? eve|31st night)\b/g, () => day(dayIn(31, 11, 0, now)));
  t = t.replace(/\bnew years? day\b/g, () => day(dayIn(1, 0, 0, now)));
  t = t.replace(/\bnew year(?:s)?\b/g, () => { const x = dayIn(31, 11, 0, now); return `${day(x)} to ${day(addDays(x, 1))}`; });
  t = t.replace(/\b(?:christmas|xmas)\b/g, () => day(dayIn(25, 11, 0, now)));
  t = t.replace(/\b(?:the )?day before yesterday\b/g, day(addDays(today, -2)));
  t = t.replace(/\b(?:yesterday(?: night| evening| morning)?|last night|last evening)\b/g, day(addDays(today, -1)));
  t = t.replace(/\b(?:today|tonight|this (?:morning|evening|afternoon))\b/g, day(today));
  t = t.replace(new RegExp(`\\b${N} days? (?:ago|back|before)\\b`, 'g'), (_, n) => day(addDays(today, -num(n))));
  // Days of the trip, counted from its first day.
  if (trip) {
    const at = (n) => addDays(startOf(trip.start), n - 1), end = startOf(Math.min(trip.end, now));
    t = t.replace(new RegExp(`\\bfirst ${N} days?\\b`), (_, n) => `${day(at(1))} to ${day(at(num(n)))}`);
    t = t.replace(/\bday (\d{1,2})\b/g, (_, n) => day(at(+n)));
    t = t.replace(new RegExp(`\\b(${Object.keys(NTH).join('|')}) day\\b`, 'g'), (_, n) => day(at(NTH[n])));
    t = t.replace(/\b(?:the )?(?:last|final) day\b(?! s)/g, day(end));
    t = t.replace(/\bbefore (?:the |our |my )?(?:trip|tour|holiday|vacation|journey)\b/g, () => set(null, at(1) - 1));
    t = t.replace(/\bduring (?:the |our |my )?(?:trip|tour|holiday|vacation|journey)\b/g, () => set(at(1), endOf(end)));
  }
  t = t.replace(/\b(?:last|past|previous) 24 hours?\b/g, () => `${day(addDays(today, -1))} to ${day(today)}`);
  t = t.replace(new RegExp(`\\b(?:in |over |for )?(?:the )?(?:last|past|previous|recent) ${N} (day|week|month|year)s?\\b`, 'g'), (_, n, u) => {
    const k = num(n), d = new Date(today);
    if (u === 'day') return set(addDays(today, 1 - k), endOf(now));
    if (u === 'week') return set(addDays(today, 1 - 7 * k), endOf(now));
    if (u === 'month') d.setMonth(d.getMonth() - k); else d.setFullYear(d.getFullYear() - k);
    return set(addDays(d.getTime(), 1), endOf(now));
  });
  t = t.replace(/\b(?:in |over |for )?(?:the )?(?:past|recent) (?:few )?(day|week|month|year)s?\b/g, (_, u) => set(addDays(today, u === 'day' ? -2 : u === 'week' ? -6 : u === 'month' ? -29 : -364), endOf(now)));
  t = t.replace(/\b(this|current|last|previous) (week|weekend|month|year)\b/g, (_, w, u) => {
    const last = w === 'last' || w === 'previous', d = new Date(today), wd = (d.getDay() + 6) % 7;
    if (u === 'week') return last ? set(addDays(today, -wd - 7), endOf(addDays(today, -wd - 1))) : set(addDays(today, -wd), endOf(now));
    if (u === 'weekend') { const sat = addDays(today, 5 - wd - (last && wd > 4 || wd < 5 ? 7 : 0)); return set(sat, endOf(addDays(sat, 1))); }
    if (u === 'month') return last ? set(new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime(), new Date(d.getFullYear(), d.getMonth(), 1).getTime() - 1) : set(new Date(d.getFullYear(), d.getMonth(), 1).getTime(), endOf(now));
    return last ? set(new Date(d.getFullYear() - 1, 0, 1).getTime(), new Date(d.getFullYear(), 0, 1).getTime() - 1) : set(new Date(d.getFullYear(), 0, 1).getTime(), endOf(now));
  });
  t = t.replace(/\b(?:on |over )?(?:the )?weekend\b/g, () => { const wd = (new Date(today).getDay() + 6) % 7, sat = addDays(today, 5 - wd - (wd < 5 ? 7 : 0)); return set(sat, endOf(addDays(sat, 1))); });
  t = t.replace(new RegExp(`\\b(?:last |this |on )?(${WEEK.join('|')})\\b`, 'g'), (_, w) => day(addDays(today, -((new Date(today).getDay() - WEEK.indexOf(w) + 7) % 7))));
  t = t.replace(new RegExp(`\\b(?:(?:in |for |of |during )(?:the month of )?(${MON})|(january|february|april|june|july|august|september|october|november|december|jan|feb|nov|dec))(?: (20\\d\\d))?\\b`, 'g'), (_, m1, m2, y) => {
    const k = monthIn(m1 || m2), d = new Date(now), Y = +y || (k > d.getMonth() ? d.getFullYear() - 1 : d.getFullYear());
    return set(new Date(Y, k, 1).getTime(), new Date(Y, k + 1, 1).getTime() - 1);
  });
  t = t.replace(/\b(?:in|for|of) (20\d\d)\b/g, (_, y) => set(new Date(+y, 0, 1).getTime(), new Date(+y + 1, 0, 1).getTime() - 1));
  t = t.replace(/\b(?:on |the )*(\d{1,2})(?:st|nd|rd|th)\b/g, (all, d) => {
    const x = new Date(now); if (+d < 1 || +d > 31) return all;
    if (+d > x.getDate()) x.setMonth(x.getMonth() - 1, 1);
    return day(new Date(x.getFullYear(), x.getMonth(), +d).getTime());
  });
  const T = '#(\\d+)#';
  t = t.replace(new RegExp(`(?:from |between )? *${T} +(?:to|and|till|until|se|-|&) +${T}`), (_, a, b) => set(Math.min(+a, +b), endOf(Math.max(+a, +b))));
  t = t.replace(new RegExp(`\\b(?:since|from|starting) +${T}(?: +(?:onwards?|on))?`), (_, a) => set(+a, null));
  t = t.replace(new RegExp(`\\bafter +${T}`), (_, a) => set(endOf(+a) + 1, null));
  t = t.replace(new RegExp(`\\b(?:before) +${T}`), (_, a) => set(null, +a - 1));
  t = t.replace(new RegExp(`\\b(?:till|until|upto|up to) +${T}`), (_, a) => set(null, endOf(+a)));
  t = t.replace(new RegExp(`(?:\\bon )? *${T}`), (_, a) => set(+a, endOf(+a)));
  return [t.replace(/#\d+#/g, ' '), out];
}

const sayDay = (ts, now) => { const d = new Date(ts); return ts >= startOf(now) && ts <= endOf(now) ? 'today' : startOf(ts) === addDays(startOf(now), -1) ? 'yesterday' : `${d.getDate()} ${MONTHS[d.getMonth()].replace(/^./, (c) => c.toUpperCase())}${d.getFullYear() === new Date(now).getFullYear() || Math.abs(ts - now) < 180 * DAY ? '' : ' ' + d.getFullYear()}`; };
export function sayWhen({ from, to }, now) {
  if (from == null && to == null) return '';
  const a = from != null && sayDay(from, now), b = to != null && sayDay(to, now);
  if (from == null) return `up to ${b}`;
  if (to == null) return `since ${a}`;
  return a === b ? a : `${a} to ${b}`;
}

/** Everything an entry is called, for finding it by a word. */
export const wordsOf = (e) => norm([e.desc, ...(e.items || []).map((i) => i.name), ...(e.trip?.legs || []).flatMap((l) => [cityOf(l.from), cityOf(l.to), l.from, l.to, l.no])].join(' ')).replace(/[^\p{L}\p{N}]+/gu, ' ');
const isTerm = (k, e) => {
  if (e.trip) { const is = e.trip.kind === 'stay' ? 'hotel' : e.trip.by || 'flight'; if (is === k) return true; if (is !== k && ['flight', 'train', 'bus', 'hotel'].includes(k)) return false; }
  const [words, , cat] = TERMS[k];
  if (!wordRx(words).test(wordsOf(e))) return false;
  return !(cat === 'travel' && (e.category === 'food' || e.category === 'groceries')) && !(cat === 'home' && e.category === 'travel'); // "Hotel dinner" is a dinner, "Scooty rent" is a ride
};
/** How many people an entry was for. A couple that counts as two is two. */
const heads = (e) => Object.fromEntries(Object.keys(e.owed || {}).map((k) => [k, e.split?.mode === 'equal' ? Math.max(1, Math.round(e.split.parts?.[k]) || 1) : 1]));

/**
 * @param {object[]} pool entries to look in, payments included
 * @param {string} text the question
 * @param {{me, now, people: {id, name, ids}[], groups: {id, name, start, end, budget}[], gid, fold, cur, fmt, name, owes}} ctx
 *   fold(e): families as one party. cur(gid): money sign. name(id): as shown, "You" for me.
 *   owes(): open debts [{from, to, amount, gid}]
 * @returns {null | {known, big, say, rows, list, sort, when, unused}} `known`: it was a question, not only words
 */
export function ask(pool, text, ctx) {
  const { me, now = Date.now(), fold = (e) => e, cur = () => '₹', fmt, name } = ctx;
  let t = ` ${norm(text).replace(/[’']s\b/g, ' ').replace(/[’']/g, '').replace(/(\d),(?=\d)/g, '$1').replace(/₹|\b(?:rs|inr)\b\.?/g, ' ').replace(/(\d)\s*k\b/g, '$1000').replace(/(\d+(?:\.\d+)?)\s*(?:lakhs?|lacs?)\b/g, (_, n) => String(Math.round(n * 1e5))).replace(/[^\p{L}\p{N}/.&\- ]+/gu, ' ').replace(/\.(?!\d)/g, ' ').replace(/\s+/g, ' ')} `;
  if (!t.trim()) return null;
  const real = pool.filter((e) => e.kind !== 'settle');
  t = t.replace(/\b(?:kal raat)\b/g, 'yesterday').replace(/\bfood (?:and|&|n) (?:drinks?|beverages?)\b/g, 'food').replace(/\bke bina\b/g, ' bina ').replace(/ ([a-z]+) bina /g, ' without $1 ');
  const nameWords = new Set(ctx.people.flatMap((p) => norm(p.name).split(/\s+/)));
  const vocab = new Set(real.flatMap((e) => wordsOf(e).split(' ')));
  if (/ (?:kitna|kitne|kitni|kharcha|kharch|kharche|ka|ki|ke|pe|hua|hai|kisne|pichle) /.test(t)) t = t.replace(/ me(?= )/g, ' '); // here "me" is "in"
  t = ` ${t.trim().split(' ').map((w) => (nameWords.has(w) ? w : HINDI[w] || w)).join(' ')} `;
  // One wrong letter in a longer word is put right, unless the word is in use as it is.
  t = ` ${t.trim().split(' ').map((w) => { if (w.length < 5 || !/^[a-z]+$/.test(w) || STOP.has(w) || nameWords.has(w) || vocab.has(w) || KNOWN.includes(w) || CATS.has(w)) return w; return [...nameWords].find((k) => k.length > 4 && near(w, k)) || KNOWN.find((k) => near(w, k)) || [...vocab, ...KNOWN].find((k) => k.length > 4 && close(w, k)) || w; }).join(' ')} `;

  let known = false;
  const has = (rx, known2 = true) => { const m = t.match(rx); if (!m) return null; if (known2) known = true; t = t.replace(rx, ' '); return m; };
  const test = (rx) => rx.test(t);

  // ---- people: names become @0, @1 and "me" becomes @m, so the patterns below can see who does what
  const who = [];
  const tag = (p) => { let i = who.indexOf(p); if (i < 0) i = who.push(p) - 1; return ` @${i} `; };
  const named = ctx.people.filter((p) => p.id !== me).map((p) => [norm(p.name).trim(), p]).filter(([n]) => n);
  const first = (n) => n.split(/\s+/)[0];
  for (const [n, p] of named.slice().sort((a, b) => b[0].length - a[0].length)) t = t.replace(new RegExp(` ${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?= )`, 'g'), () => tag(p));
  for (const [n, p] of named) { const f = first(n); if (f.length > 2 && f !== n && !STOP.has(f) && named.filter(([x]) => first(x) === f).length === 1) t = t.replace(new RegExp(` ${f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?= )`, 'g'), () => tag(p)); }
  const mine = ctx.people.find((p) => p.id === me) || { id: me, name: 'You', ids: [me] };
  const myName = norm(mine.name).trim();
  if (myName && !STOP.has(myName)) t = t.replace(new RegExp(` (?:${myName}|${first(myName)})(?= )`, 'g'), ' me ');
  t = t.replace(/ (?:i|me|my|mine|myself|ive|im|id)(?= )/g, ' @m ').replace(/\s+/g, ' ');
  const P = '(@(?:m|\\d+))', man = (x) => (x === '@m' ? mine : who[+x.slice(1)]);

  // ---- the group or trip
  let g = null;
  const common = /^(?:trip|group|the|and|with|friends|family|tour|sample|room|\d+)$/, one = (w) => ctx.groups.filter((x) => norm(x.name).split(/[^\p{L}\p{N}]+/u).includes(w)).length === 1;
  for (const x of ctx.groups) {
    const full = norm(x.name).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const words = full.split(' ').filter((w) => w.length > 2 && !common.test(w) && one(w) && !CATS.has(w) && !KNOWN.includes(w));
    const rx = new RegExp(` (?:${[full, ...words].filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?= )`);
    if (full && rx.test(t)) { x.at = rx; if (!g || x.id === ctx.gid) g = x; }
  }
  // ---- a route, before "goa" is read as the group
  let route = null;
  const city = new Set([...Object.values(AIRPORTS).map(norm), ...Object.keys(AIRPORTS).map(norm), ...real.flatMap((e) => (e.trip?.legs || []).flatMap((l) => [norm(cityOf(l.from)), norm(cityOf(l.to))]))]);
  t = t.replace(/ (?:from )?([a-z]+) (?:to|se|-) ([a-z]+)(?= )/, (all, a, b) => { if (!city.has(a) || !city.has(b)) return all; route = [a, b].map((x) => norm(cityOf(x.toUpperCase())) || x); return ' '; });
  if (g) { const was = t; t = t.replace(g.at, ' '); if (route && was === t) g = ctx.groups.length === 1 ? g : null; }
  if (!g && / (?:trip|tour|holiday|vacation) /.test(t)) g = ctx.groups.find((x) => x.id === ctx.gid) || (ctx.groups.length === 1 ? ctx.groups[0] : null);
  const inG = (e) => !g || e.gid === g.id;
  const near1 = g || ctx.groups.find((x) => x.id === ctx.gid) || ctx.groups[0], own = real.filter((e) => e.gid === near1?.id).map((e) => e.date);
  const trip = near1?.start && near1?.end ? near1 : own.length ? { start: Math.min(...own), end: Math.max(...own) } : null;

  // ---- how many: "top 5", "last 3 expenses"
  let top = null, newest = null;
  const count1 = `(\\d+|${Object.keys(NUM).join('|')})`, n1 = (x) => NUM[x] || +x;
  let m;
  if ((m = has(new RegExp(` top ${count1}(?= )`))) || (m = has(new RegExp(` ${count1} (?=(?:most|biggest|highest|largest|costliest|cheapest|lowest|smallest) )`)))) top = n1(m[1]);
  if ((m = has(new RegExp(` (?:last|latest|recent|previous) ${count1} (?:expenses?|entries|entry|bills?|transactions?|things)(?= )`)))) newest = n1(m[1]);

  // ---- when
  const t0 = t;
  let when;
  [t, when] = readWhen(t, now, trip);
  if (when.from != null || when.to != null) known = true;
  const inWhen = (e) => (when.from == null || e.date >= when.from) && (when.to == null || e.date <= when.to);

  // ---- amounts
  let min = null, max = null, m2;
  const A = '(\\d+(?:\\.\\d+)?)';
  if ((m2 = has(new RegExp(` between ${A} (?:and|to) ${A}(?= )`)))) { min = +m2[1]; max = +m2[2]; }
  if ((m2 = has(new RegExp(` (?:over|above|more than|greater than|bigger than|at least|atleast|minimum|exceeding) ${A}(?= )`)))) min = +m2[1];
  if ((m2 = has(new RegExp(` (?:under|below|less than|smaller than|upto|up to|within|at most|maximum) ${A}(?= )`)))) max = +m2[1];
  if ((m2 = has(new RegExp(` (?:around|about|approx|nearly|almost) ${A}(?= )`)))) { min = m2[1] * 0.9; max = m2[1] * 1.1; }
  if (min == null && max == null && (m2 = t.match(new RegExp(` ${A}(?= (?!people|person|days?|nights?|of us))`)))) { min = Math.floor(+m2[1]); max = min + 0.99; t = t.replace(m2[0], ' '); }
  const inAmount = (e) => (min == null || e.amount >= Math.round(min * 100)) && (max == null || e.amount <= Math.round(max * 100));

  // ---- "without flights and hotel"
  const readWhat = (s) => {
    const kinds = [], terms = [], own = [], words = [];
    s = ` ${s.trim()} `;
    for (const k in TERMS) { const rx = new RegExp(` (?:${TERMS[k][0]})(?:s|es)?(?= )`); const all = TERMS[k][3] && new RegExp(`^(?:${TERMS[k][3]})(?:s|es)?$`); for (let hit; (hit = s.match(rx)); s = s.replace(rx, ' ')) { const x = hit[0].trim(); if (all && !all.test(x)) own.push(...x.split(' ')); else if (!terms.includes(k)) terms.push(k); } }
    for (const k in KINDS) { const rx = new RegExp(` (?:${KINDS[k]})(?= )`); while (rx.test(s)) { if (!kinds.includes(k)) kinds.push(k); s = s.replace(rx, ' '); } }
    for (const w of s.trim().split(/\s+/)) if (w && !STOP.has(w) && !/^[@#&-]|^\d+$/.test(w) && w.length > 1) words.push(w);
    return { kinds, terms, own, words: [...own, ...words] };
  };
  const stem = (w) => w.replace(/(?:es|s)$/, ''), wordHit = (w, e) => wordsOf(e).split(' ').some((x) => x === w || stem(x) === stem(w) || (w.length > 4 && x.startsWith(stem(w))));
  const fits = (w, e) => w.kinds.some((k) => e.category === k || (k === 'travel' && e.category === 'fuel' && w.fuelToo)) || w.terms.some((k) => isTerm(k, e)) || w.words.some((x) => wordHit(x, e));
  let not = null;
  if ((m = t.match(/ (?:except|excluding|exclude|without|other than|apart from|besides|not counting|minus|but not|leaving out)((?: (?!in |by |for |from |since |per |on |@)[^ ]+){1,5})/))) {
    const w = readWhat(m[1]); if (w.kinds.length + w.terms.length + w.words.length) { not = w; known = true; t = t.replace(m[0], ' '); }
  }

  // ---- what is asked
  const said = t;
  const Q = {};
  const asks = (k, rx) => { if (has(rx)) Q[k] = true; return Q[k]; };
  const yes = / (?:did|is|was|were|have|has|are|do) /.test(t0.slice(0, 12)) && !/ (?:how|who|when|what|which|where) /.test(t0);
  if (test(/ (?:owes?|owed|owing|settled?|settlement|settle up|dues?|balances?|pending|unpaid|debts?|gets? back|collect|hisaab barabar|all square)(?= )/) && !new RegExp(`${P} settled? (?:up )?(?:with )?${P}`).test(t)) { known = true; Q.owe = true; }
  if (/ who (?:should|must|has to|needs to|will|needs|have to) (?:pay|give)/.test(t0)) { known = true; Q.owe = true; }
  if (test(/ budget(?= )/)) { known = true; Q.budget = true; }
  const pays = '(?:pay|pays|paid|gave|give|gives|sent|send|return|returned|transferred|settled?|paid back|gave back)';
  const back = t.match(new RegExp(` ${P} ${pays}(?: back)?(?: to)? ${P}(?= )`)) || t.match(new RegExp(` ${P} ${pays} back(?= )`));
  const payments = !back && test(/ (?:payments|paybacks?|paid back|settlements|settle ups?)(?= )/);
  asks('perHead', / (?:per|each|one|a|1|single|every|individual) (?:person|head|people|member|individual|one|guy|friend)(?: s)?(?= )| per head | individually | each(?= (?:for|of us|paid|pay|share) )| cost each | apiece | for (?:one|1) (?=$)| (?:one|1|single) (?=(?:flight |plane |air |train |bus |movie )?tickets? )/);
  asks('perNight', / (?:per|each|a|one|every) night(?= )| nightly /);
  asks('perDay', / (?:per|each|a|every) day(?= )| daily | day average | average day /);
  asks('byKind', / (?:category|type|kind|categories|types) ?-?wise | (?:by|per|each|every|which|what|top|biggest|highest) (?:category|categories|type|types|kind)(?= )| (?:category|type) breakdown | breakdown(?= )(?! (?:by|of) (?:day|person|people|date))| (?:where|what|on what|which thing)(?= (?:did|do|have|has|all|is|are|was|were|most|we|our|the|money|@m|expense)[^?]* (?:spend|spent|spending|money|went|go|expenses?)(?= ))(?=.* most | .* (?:go|went) )| where (?=.*(?:money|expense|spen))| what did (?:we|@m) (?:spend|spent) (?:the |our |@m )?(?:most|money|on) /);
  asks('byDay', / (?:day|date) ?-?wise | (?:by|per) date | (?:which|what) (?:day|date)(?= .*(?:most|highest|maximum|biggest|expensive|least|lowest|cheapest|spen)) | day by day | breakdown (?:by|of) (?:day|date)s? | most expensive day | (?:costliest|cheapest) day /);
  if (Q.perDay && test(/ (?:for|of|breakdown|list|show) ?(?= |$)/) && /(?:each|every) day/.test(t0) && !/ average| avg/.test(t0)) { Q.perDay = false; Q.byDay = true; }
  asks('byWho', / (?:person|people|member) ?-?wise | (?:by|breakdown by|breakdown of) (?:person|people|member)(?= )| (?:everyone|everybody)(?= )| each persons? share | all shares | shares? of (?:all|each) /);
  if (Q.perHead && /(?:each|every) person (?:spend|spent|paid|pay|share)|did each/.test(t0)) { Q.perHead = false; Q.byWho = true; }
  asks('byGroup', / (?:group|trip) ?-?wise | (?:by|per|each|which|what) (?:group|trip)(?= (?:cost|was|is|had|did|spen|most|)) /);
  asks('percent', / (?:percent|percentage|%|proportion|fraction|ratio)(?= )| (?:how much|what) (?:part|portion|share) of (?:the |our )?(?:total|trip|money|budget|expense|spend)/);
  asks('compare', / (?:compare|compared|comparison|vs|versus)(?= )| (?:more|less) (?:on|for) (?=.* or )| difference between | than (?=@)/);
  const count = test(/ how many(?= )| number of(?= )| count(?= )| kitni baar(?= )| how often(?= )/); if (count) known = true;
  const least = / (?:least|lowest|cheapest|cheap|smallest|minimum|min|less) /.test(said), most = / (?:most(?! recent)|highest|biggest|largest|costliest|expensive|maximum|max|priciest|top|big) /.test(said);
  if (least || most) known = true;
  const whoQ = test(/ (?:who|whom|whose)(?= )/); if (whoQ) known = true;
  const whenQ = test(/ (?:when|which (?:day|date)|what (?:day|date)|date of)(?= )/); if (whenQ) known = true;
  const avg = has(/ (?:average|avg|mean|typical|usually)(?= )/);
  const firstQ = / first (?:expense|thing|entry|bill|payment)/.test(t0), lastQ = newest || / (?:last|latest|recent|newest) (?:expenses?|thing|entry|entries|bills?|one)/.test(t0);
  if (firstQ || lastQ || avg) known = true;
  const money1 = test(/ (?:how much|total|cost|costs|spend|spent|spending|sum|amount|price|expenses?|share|paid|pay|expenditure|overall|charge|charged|worth|rate)(?= )/);
  if (money1) known = true;
  const paidBy = t.match(new RegExp(` (?:paid|covered|funded|added) by ${P}(?= )`)), paidW = test(/ (?:paid|pay|pays|gave|give|covered)(?= )/), shareW = test(/ (?:share|shares|portion|spend|spent|cost|costs|part)(?= )/);

  // ---- who it is about
  const people = [...new Set((t.match(/@(?:m|\d+)/g) || []).map(man))];
  const notMe = people.filter((p) => p !== mine), pos = people.length ? people : [];

  // ---- what it is about
  const nouns = t.replace(/@(?:m|\d+)/g, ' ').replace(/\bgoa ?miles\b/g, ' cab ');
  const what = readWhat(nouns);
  if (route && !what.terms.some((k) => ['flight', 'train', 'bus', 'cab', 'ferry', 'car'].includes(k))) what.terms.push('flight');
  if (route) what.terms = what.terms.filter((k) => k !== 'ticket');
  if (what.terms.length > 1 && what.terms.some((k) => k !== 'ticket')) what.terms = what.terms.filter((k) => k !== 'ticket'); // "flight ticket"
  const said2 = nouns.trim().split(/\s+/).filter((w) => w.length > 2 && (!STOP.has(w) || w === 'rent')), exact = said2.length > 1 ? (e) => said2.every((w) => wordHit(w, e)) : null;
  if (what.terms.some((k) => ['scooty', 'car', 'cab'].includes(k))) what.terms = what.terms.filter((k) => k !== 'rent'); // "scooty rent"
  if (Q.owe || Q.budget) what.words = [];
  let base = real.filter((e) => inG(e) && inWhen(e) && inAmount(e) && (!not || !fits(not, e)));
  // A word nobody wrote down: said after "for" or "on", or a word for a thing, it is what was asked about. Any other is left out, and the answer says so.
  const unused = what.words.filter((w) => !real.some((e) => wordHit(w, e)) && !what.own.includes(w) && !CATS.has(w) && !new RegExp(` (?:for|on|about|called|named) (?:the |a |an |@m )?${w}(?= )`).test(t0));
  what.words = what.words.filter((w) => !unused.includes(w));
  if (unused.length && !what.terms.length && !what.kinds.length && !what.words.length && !people.length && when.from == null && when.to == null && min == null && max == null && !g && !not && !route && !Q.owe && !Q.budget) return known ? { known, big: '', say: `No expense mentions ${unused.map((w) => `"${w}"`).join(' or ')}.`, rows: [], list: [], sort: 'new', when, unused, cats: [] } : null;
  let list = base, label = '', note = '';
  const about = what.kinds.length + what.terms.length + what.words.length;
  if (about) {
    const groupsOf = [...what.kinds.map((k) => (e) => e.category === k), ...what.terms.map((k) => (e) => isTerm(k, e))];
    const byWord = (e) => (what.words.length > 1 && / (?:and|or) /.test(t0) ? what.words.some((w) => wordHit(w, e)) : what.words.every((w) => wordHit(w, e)));
    const typed = (e) => !groupsOf.length || groupsOf.some((f) => f(e));
    const every = groupsOf.length > 1 && !/ (?:and|or|plus|vs|versus) |&/.test(t0) ? base.filter((e) => groupsOf.every((f) => f(e)) && byWord(e)) : []; // "airport cab" is one thing
    list = every.length ? every : base.filter((e) => typed(e) && byWord(e));
    if (!list.length && groupsOf.length && what.words.length) { list = base.filter(typed); if (!list.length) list = base.filter(byWord); }
    if (exact && list.some(exact)) list = list.filter(exact); // all its words are on an entry: "scooty rent" is not the petrol for it
    label = [...(what.words.length ? [`"${what.words.join(' ')}"`] : []), ...what.terms.map((k) => TERMS[k][1]), ...what.kinds.map((k) => KIND_NAMES[k])].join(what.words.length && !groupsOf.length ? ' ' : ' and ');
    if (!list.length && base.length) {
      const k = what.terms[0] ? TERMS[what.terms[0]][2] : what.words.map(categoryOf).find((c) => c !== 'general'), wide = k && k !== 'general' ? base.filter((e) => e.category === k) : [];
      if (wide.length) note = { k, wide };
    }
  }
  if (route) {
    const [a, b] = route, leg = (e, x, y) => (e.trip?.legs || []).some((l) => norm(cityOf(l.from)) === x && norm(cityOf(l.to)) === y) || new RegExp(`\\b${x}\\b.*\\b${y}\\b`).test(norm(e.desc));
    const on = list.filter((e) => leg(e, a, b)), cap = (x) => x.replace(/^./, (c) => c.toUpperCase());
    if (on.length) { list = on; label += ` ${cap(a)} to ${cap(b)}`; if (on.some((e) => leg(e, b, a))) note = 'Booked as a return, so both ways are in it.'; }
    else if (list.length) note = `No entry names ${cap(a)} to ${cap(b)}, so this is every one of them.`;
  }

  // ---- adding up
  const sums = (xs, val) => { const by = {}; for (const e of xs) { const v = val(e); if (v) by[cur(e.gid)] = (by[cur(e.gid)] || 0) + v; } return by; };
  const show = (by) => Object.entries(by).sort((x, y) => y[1] - x[1]).map(([c, v]) => fmt(Math.round(v), c)).join(' + ') || fmt(0, cur(g?.id || ctx.gid || pool[0]?.gid));
  const num = (by) => Object.values(by).reduce((s, v) => s + v, 0);
  const full = (e) => e.amount, tot = (xs) => show(sums(xs, full));
  // Somebody inside a family has no share of their own: the family's share is the head's.
  const paidOf = (p, e) => (p === mine ? fold(e).paid[me] || 0 : p.ids.reduce((s, id) => s + (e.paid[id] || 0), 0));
  const shareOf = (p, e) => { const o = fold(e).owed; return p === mine ? o[me] || 0 : p.ids.reduce((s, id) => s + (o[id] || 0), 0); };
  const parties = (xs) => { const ids = new Set(xs.flatMap((e) => { const f = fold(e); return [...Object.keys(f.paid), ...Object.keys(f.owed)]; })), seen = new Map(); for (const id of ids) { const p = id === me ? mine : ctx.people.find((x) => x.ids.includes(id)) || { id, ids: [id], name: '?' }; seen.set(p.id, p); } return [...seen.values()]; };
  const call = (p) => (p === mine ? 'You' : name(p.id)), callMid = (p) => (p === mine ? 'you' : name(p.id));
  const partyPaid = (p, e) => { const o = fold(e).paid; return p === mine ? o[me] || 0 : p.ids.reduce((s, id) => s + (o[id] || 0), 0); };
  const n = (xs) => `${xs.length} expense${xs.length === 1 ? '' : 's'}`;
  const where = [not ? `without ${[...not.words, ...not.terms.map((k) => TERMS[k][1]), ...not.kinds.map((k) => KIND_NAMES[k])].join(' and ')}` : '', min != null && max != null && max - min > 1 ? `${fmt(Math.round(min * 100), cur(g?.id))} to ${fmt(Math.round(max * 100), cur(g?.id))}` : min != null && max == null ? `over ${fmt(min * 100, cur(g?.id))}` : max != null && min == null ? `under ${fmt(max * 100, cur(g?.id))}` : '', g && ctx.groups.length > 1 ? `in ${g.name}` : new Set(list.map((e) => e.gid)).size > 1 ? 'in all groups' : '', sayWhen(when, now)].filter(Boolean).join(', ');
  const tail = where ? `, ${where}` : '', on = label ? ` on ${label}` : '';
  const answer = (big, say, { rows = [], xs = list, sort = 'new', c } = {}) => ({ known, big, say: say.replace(/^./, (x) => x.toUpperCase()) + (typeof note === 'string' && note ? ` ${note}` : ''), rows, list: xs, sort, when, unused, cats: c || what.kinds });
  const rank = (items) => items.filter((x) => num(x.by)).sort((a, b) => num(b.by) - num(a.by) || (b.label === 'You') - (a.label === 'You') || a.label.localeCompare(b.label));
  const names = (xs) => xs.map((x, i) => (i ? x.replace(/^You$/, 'you') : x)).reduce((s, x, i) => (i ? `${s}${i === xs.length - 1 ? ' and ' : ', '}${x}` : x), '');
  const rows = (items) => items.map((x) => ({ label: x.label, value: show(x.by), n: num(x.by), f: x.f }));

  // ---- money between people
  if (Q.owe && !back) {
    const all = (ctx.owes?.() || []).filter((d) => !g || d.gid === g.id), is = (p, id) => (p === mine ? id === me : p.ids.includes(id));
    let ds = all;
    if (people.length) ds = all.filter((d) => people.every((p) => is(p, d.from) || is(p, d.to)));
    const into = new RegExp(` owes? ${P}`).exec(t), from = new RegExp(`${P} owes?(?= )`).exec(t);
    if (from && !/ who /.test(t)) { const p = man(from[1]); const only = ds.filter((d) => is(p, d.from)); if (only.length || people.length === 1) ds = only; }
    if (into && / who | anyone | anybody | everyone /.test(t0)) { const p = man(into[1]); ds = ds.filter((d) => is(p, d.to)); }
    const by = {}; for (const d of ds) by[cur(d.gid)] = (by[cur(d.gid)] || 0) + d.amount;
    const nm = (id) => (id === me ? 'You' : name(id)), lab = (d) => `${nm(d.from)} ${d.from === me ? 'pay' : 'pays'} ${d.to === me ? 'you' : name(d.to)}${!g && ctx.groups.length > 1 ? ` · ${ctx.groups.find((x) => x.id === d.gid)?.name || ''}` : ''}`;
    known = true;
    return ds.length ? answer(ds.length === 1 || people.length ? show(by) : `${ds.length} payments`, ds.length === 1 ? `${lab(ds[0])}.` : 'Still to be paid:', { rows: ds.map((d) => ({ label: lab(d), value: fmt(d.amount, cur(d.gid)) })), xs: [] })
      : answer('All settled', people.length ? `Nothing is open ${people.length > 1 ? `between ${people.map(callMid).sort((x) => (x === 'you' ? -1 : 1)).join(' and ')}` : people[0] === mine ? 'for you' : `for ${callMid(people[0])}`}.` : 'Nobody owes anything.', { xs: [] });
  }
  if (back || payments) {
    const a = back && man(back[1]), b = back && back[2] && man(back[2]), hit = (p, o) => p.ids.some((id) => o[id]) || (p === mine && o[me]);
    const xs = pool.filter((e) => e.kind === 'settle' && inG(e) && inWhen(e) && (!a || hit(a, e.paid)) && (!b || hit(b, e.owed)) && (a || people.every((p) => hit(p, e.paid) || hit(p, e.owed))));
    known = true;
    if (xs.length || payments || b || / back /.test(t0)) return answer(tot(xs), xs.length ? `${a ? `${call(a)} paid ${b ? callMid(b) : 'back'}` : 'Payments between people'}, ${xs.length} time${xs.length === 1 ? '' : 's'}${tail}.` : `No payment ${a ? `from ${callMid(a)}${b ? ` to ${callMid(b)}` : ''} ` : ''}is recorded${tail}.`, { xs });
  }
  if (Q.budget) {
    const b = near1;
    if (!b?.budget) return answer('No budget', `${b ? b.name : 'This group'} has no budget yet. Set it in the group's options.`, { xs: [] });
    const spent = real.filter((e) => e.gid === b.id).reduce((s, e) => s + e.amount, 0), left = b.budget - spent, c = cur(b.id);
    return answer(fmt(Math.abs(left), c), `${left < 0 ? 'Over' : 'Left of'} the ${fmt(b.budget, c)} budget of ${b.name}. Spent: ${fmt(spent, c)}, ${Math.round((spent / b.budget) * 100)}%.`, { xs: [] });
  }

  // ---- nothing there
  if (!list.length) {
    if (!known && !about) return null;
    if (note && note.wide) { const { k, wide } = note; note = ''; return answer(fmt(0, cur(g?.id || ctx.gid)), `No expense is named ${label}${tail}. All ${KIND_NAMES[k]} is ${tot(wide)}, ${n(wide)}.`, { xs: wide, sort: 'high' }); }
    return answer(yes ? 'No' : fmt(0, cur(g?.id || ctx.gid)), `Nothing is written down${label ? ` for ${label}` : ''}${tail}.`, { xs: [] });
  }

  // ---- comparisons and breakdowns
  const byKind = (xs, val = full) => rank([...new Set(xs.map((e) => e.category))].map((k) => ({ label: cap1(KIND_NAMES[k] || k), by: sums(xs.filter((e) => e.category === k), val), f: { c: k } })));
  if (Q.compare || (what.kinds.length + what.terms.length > 1 && / or /.test(t0) && (most || test(/ more /)))) {
    const parts = rank([...what.kinds.map((k) => ({ label: cap1(KIND_NAMES[k]), by: sums(base.filter((e) => e.category === k), full), f: { c: k } })), ...what.terms.map((k) => ({ label: cap1(TERMS[k][1]), by: sums(base.filter((e) => isTerm(k, e)), full) })), ...people.map((p) => ({ label: call(p), by: sums(list, (e) => (paidW && !shareW ? paidOf(p, e) : shareOf(p, e))) }))]);
    if (parts.length > 1) { const [a, b] = parts, d = num(a.by) - num(b.by); return answer(a.label, d ? `${a.label} is ${show({ [Object.keys(a.by)[0]]: d })} more than ${b.label.toLowerCase() === b.label ? b.label : people.length ? b.label : b.label.toLowerCase()}${tail}.` : 'Both are the same.', { rows: rows(parts), sort: 'high' }); }
    if (parts.length === 1) return answer(show(parts[0].by), `Only ${parts[0].label} has expenses${tail}.`, { rows: rows(parts) });
  }
  if (Q.percent) {
    const all = num(sums(base.length && about ? base : real.filter((e) => inG(e) && inWhen(e)), people.length ? full : full)), part = num(sums(list, people.length === 1 ? (e) => (paidW && !shareW ? paidOf(people[0], e) : shareOf(people[0], e)) : full));
    const pc = all ? Math.round((part / all) * 100) : 0;
    return answer(`${pc}%`, `${people.length === 1 ? `${people[0] === mine ? 'Your' : `${call(people[0])}'s`} ${paidW && !shareW ? 'payments' : 'share'}${on}` : label || 'All of it'} is ${show(sums(list, people.length === 1 ? (e) => (paidW && !shareW ? paidOf(people[0], e) : shareOf(people[0], e)) : full))} of ${tot(about ? base : list)}${tail}.`, { rows: about ? [] : rows(byKind(list)), sort: 'high' });
  }
  const measure = people.length === 1 && !paidBy ? (e) => (paidW && !shareW ? paidOf(people[0], e) : shareOf(people[0], e)) : full;
  if (Q.byDay || (whenQ && (most || least) && / (?:day|date|when) /.test(t0) && !about)) {
    const days = rank([...new Set(list.map((e) => startOf(e.date)))].map((d) => ({ d, label: cap1(sayDay(d, now)), by: sums(list.filter((e) => startOf(e.date) === d), measure), f: { from: d, to: d } })));
    if (least) days.reverse();
    if (days.length) return answer(most || least ? days[0].label : show(sums(list, measure)), most || least ? `${show(days[0].by)} was spent${on} on that day, the ${least ? 'least' : 'most'} of ${days.length} day${days.length === 1 ? '' : 's'}${tail}.` : `${days.length} day${days.length === 1 ? '' : 's'} with expenses${on}${tail}.`, { rows: rows(most || least ? days.slice(0, 7) : days.slice().sort((a, b) => a.d - b.d)), xs: most || least ? list.filter((e) => startOf(e.date) === days[0].d) : list, sort: 'high' });
  }
  if (Q.byGroup && ctx.groups.length > 1) {
    const gs = rank(ctx.groups.map((x) => ({ label: x.name, by: sums(list.filter((e) => e.gid === x.id), measure), f: { g: x.id } })));
    if (least) gs.reverse();
    return answer(gs[0].label, `${show(gs[0].by)}${on}, the ${least ? 'least' : 'most'} of ${gs.length} groups${tail}.`, { rows: rows(gs), sort: 'high' });
  }
  if (whoQ && / (?:not|didnt|hasnt|havent|never|dont|yet to) /.test(t0) && paidW) {
    const ids = new Set(list.flatMap((e) => Object.keys(fold(e).paid))), ps = parties(list.length ? list : base).filter((p) => !(p === mine ? ids.has(me) : p.ids.some((id) => ids.has(id))));
    return answer(ps.length ? cap1(ps.map(callMid).join(', ')) : 'Nobody', ps.length ? `Paid nothing${on}${tail} so far.` : `Everyone paid for something${on}${tail}.`);
  }
  if (Q.byWho || (whoQ && (most || least) && !/ (?:most|least) expensive | cheapest | costliest /.test(t0))) {
    const paid = paidW && !shareW, ps = rank(parties(list).map((p) => ({ p, label: call(p), by: sums(list, (e) => (paid ? partyPaid(p, e) : shareOf(p, e))) })));
    if (least) ps.reverse();
    const same = ps.filter((x) => num(x.by) === num(ps[0].by)).map((x) => x.label).sort((a, b) => (b === 'You') - (a === 'You') || a.localeCompare(b));
    if (ps.length) return whoQ || most || least ? answer(names(same), `${names(same)} ${same.length > 1 ? 'each ' : ''}${paid ? 'paid' : 'spent'} ${show(ps[0].by)}${on}, the ${least ? 'least' : 'most'}${tail}.${paid ? '' : ' Spent is the share of each bill.'}`, { rows: rows(ps), sort: 'high' })
      : answer(tot(list), `${paid ? 'What each one paid' : 'The share of each one'}${on}${tail}.`, { rows: rows(ps), sort: 'high' });
  }
  if (whoQ && !/ whose /.test(t0) && !(most || least)) {
    const joined = !paidW && !/ (?:spent|spend|bought|booked|added) /.test(t0);
    const ps = rank(parties(list).map((p) => ({ p, label: call(p), by: sums(list, (e) => (joined ? shareOf(p, e) : partyPaid(p, e))) })));
    if (ps.length) { return answer(names(ps.map((x) => x.label)), joined ? `Shared${on || ` ${n(list)}`}${tail}, ${tot(list)} in all.` : `Paid ${tot(list)}${on}${tail}, ${n(list)}.`, { rows: rows(ps) }); }
  }
  if (whenQ && !(most || least)) {
    const ds = [...new Set(list.map((e) => startOf(e.date)))].sort((a, b) => a - b), a = ds[0], b = ds[ds.length - 1];
    return answer(ds.length === 1 ? cap1(sayDay(a, now)) : ds.length < 4 ? ds.map((d, i) => (i ? sayDay(d, now) : cap1(sayDay(d, now)))).join(', ') : `${cap1(sayDay(a, now))} to ${sayDay(b, now)}`, `${n(list)}${on}, ${tot(list)}${tail}.`);
  }
  if (Q.byKind && !about) {
    const ks = byKind(list, measure); if (least) ks.reverse();
    if (ks.length) { const all = num(sums(list, measure)), a = ks[0]; return answer(a.label, `${show(a.by)}${people.length === 1 ? ` of ${people[0] === mine ? 'your' : `${call(people[0])}'s`} ${paidW && !shareW ? 'payments' : 'share'}` : ''}, ${Math.round((num(a.by) / all) * 100)}% of ${show(sums(list, measure))}${tail}.`, { rows: rows(ks), sort: 'high' }); }
  }

  // ---- how many
  if (count) {
    if (/ how many (?:people|person|persons|friends|members|of us)(?= )/.test(t0)) { const hs = {}; for (const e of list) for (const [k, v] of Object.entries(heads(e))) hs[k] = Math.max(hs[k] || 0, v); const ps = Object.values(hs).reduce((s, v) => s + v, 0); return answer(String(ps), `${ps === 1 ? 'Person' : 'People'} in ${label || 'these expenses'}${tail}: ${Object.keys(hs).map((k) => (k === me ? 'you' : name(k))).join(', ')}.`); }
    if (/ how many nights(?= )/.test(t0)) { const k = list.reduce((s, e) => s + (e.trip?.kind === 'stay' ? nightsOf(e.trip) : 0), 0); if (k) return answer(String(k), `Night${k === 1 ? '' : 's'} booked${tail}.`, { xs: list.filter((e) => e.trip?.kind === 'stay') }); }
    if (/ how many days(?= )/.test(t0) && trip) { const k = Math.round((startOf(trip.end) - startOf(trip.start)) / DAY) + 1; return answer(String(k), `Days, from ${sayDay(trip.start, now)} to ${sayDay(trip.end, now)}${near1 ? ` in ${near1.name}` : ''}.`); }
    const byP = people.length && paidW ? list.filter((e) => people.some((p) => paidOf(p, e))) : list;
    return answer(String(byP.length), `${byP.length === 1 ? 'Expense' : 'Expenses'}${on}${people.length && paidW ? ` paid by ${people.map(callMid).join(' and ')}` : ''}${tail}, ${tot(byP)} in all.`, { xs: byP });
  }

  // ---- one of something
  const daysOf = () => (when.from != null && when.to != null ? Math.max(1, Math.round((startOf(Math.min(when.to, now)) - startOf(when.from)) / DAY) + 1) : spendDays(list.map((e) => e.date), { start: g?.start || (ctx.groups.length === 1 && near1?.start), end: g?.end || (ctx.groups.length === 1 && near1?.end), toLast: true, now }));
  if (Q.perHead) {
    const hs = {}; for (const e of list) for (const [k, v] of Object.entries(heads(e))) hs[k] = Math.max(hs[k] || 0, v);
    const k = Object.values(hs).reduce((s, v) => s + v, 0) || 1, by = sums(list, full); for (const c in by) by[c] /= k;
    if (Q.perDay) { const days = daysOf(); const one = show(by); for (const c in by) by[c] /= days; return answer(show(by), `A day for one person${on}${tail}: ${one} each over ${days} day${days === 1 ? '' : 's'}.`); }
    return answer(show(by), `For one person${on}${tail}: ${tot(list)} for ${k} ${k === 1 ? 'person' : 'people'}.`, { rows: list.length > 1 && list.length < 9 ? list.slice().sort((a, b) => b.amount - a.amount).map((e) => { const h = Object.values(heads(e)).reduce((s, v) => s + v, 0) || 1; return { label: `${e.desc}, ${h} ${h === 1 ? 'person' : 'people'}`, value: `${fmt(Math.round(e.amount / h), cur(e.gid))} each`, n: 0 }; }) : [], sort: 'high' });
  }
  if (Q.perNight) {
    const xs = list.filter((e) => e.trip?.kind === 'stay' && nightsOf(e.trip)), xs2 = xs.length ? xs : list.filter((e) => /(\d+) ?n(?:ight|ts?)/i.test(e.desc));
    const nights = xs2.reduce((s, e) => s + (e.trip ? nightsOf(e.trip) : +e.desc.match(/(\d+) ?n/i)[1]), 0);
    if (nights) { const by = sums(xs2, full); for (const c in by) by[c] /= nights; return answer(show(by), `A night: ${tot(xs2)} for ${nights} night${nights === 1 ? '' : 's'}${tail}.`, { xs: xs2 }); }
    note = 'The number of nights is not written on it, so this is the whole price.';
  }
  if (Q.perDay) {
    const days = daysOf();
    const by = sums(list, measure); const all = show(by); for (const c in by) by[c] /= days;
    return answer(show(by), `A day${on}${people.length === 1 && !paidBy ? `, ${people[0] === mine ? 'your' : `${call(people[0])}'s`} ${paidW && !shareW ? 'payments' : 'share'}` : ''}: ${all} over ${days} day${days === 1 ? '' : 's'}${tail}.`, { rows: rows(byKind(list, measure)).slice(0, 5) });
  }
  if (avg) { const by = sums(list, measure); const all = show(by); for (const c in by) by[c] /= list.length; return answer(show(by), `An average expense${on}${tail}: ${all} over ${n(list)}.`); }
  if (least || most || top) {
    const pick = people.length ? list.filter((e) => people.some((p) => (paidW ? paidOf(p, e) : shareOf(p, e)))) : list, v = (e) => (people.length === 1 && shareW && !paidW ? shareOf(people[0], e) : e.amount);
    const xs = pick.slice().sort((a, b) => (least ? v(a) - v(b) : v(b) - v(a))).slice(0, top || 5), a = xs[0];
    if (a) return answer(top > 1 ? tot(xs) : fmt(v(a), cur(a.gid)), top > 1 ? `The ${xs.length} ${least ? 'smallest' : 'biggest'}${label ? ` ${label}` : ''} together${tail}.` : `${a.desc}, ${sayDay(a.date, now)}, paid by ${Object.keys(a.paid).map((k) => (k === me ? 'you' : name(k))).join(' and ')}. The ${least ? 'cheapest' : 'biggest'} of ${n(pick)}${on}${tail}.`, { xs: top ? xs : pick, sort: least ? 'low' : 'high' });
  }
  if (firstQ || lastQ) {
    const xs = (people.length && (paidW || paidBy) ? list.filter((e) => people.some((p) => paidOf(p, e))) : list).slice().sort((a, b) => (firstQ ? a.date - b.date || a.createdAt - b.createdAt : b.date - a.date || b.createdAt - a.createdAt)).slice(0, newest || 1), a = xs[0];
    if (a) return answer(xs.length > 1 ? tot(xs) : fmt(a.amount, cur(a.gid)), xs.length > 1 ? `The last ${xs.length} expenses together${tail}.` : `${a.desc}, ${sayDay(a.date, now)}, paid by ${Object.keys(a.paid).map((k) => (k === me ? 'you' : name(k))).join(' and ')}.`, { xs, sort: firstQ ? 'old' : 'new' });
  }

  // ---- how much
  if (people.length) {
    const only = paidBy ? [man(paidBy[1])] : pos, paid = !!paidBy || (paidW && !shareW);
    const xs = list.filter((e) => only.some((p) => (paid ? paidOf(p, e) : shareOf(p, e) || paidOf(p, e))));
    const by = sums(xs, (e) => only.reduce((s, p) => s + (paid ? paidOf(p, e) : shareOf(p, e)), 0));
    const inFam = !paid && only.length === 1 && !num(by) && xs.length;
    const whoS = only.map((p) => (p === mine ? 'you' : callMid(p))).join(' and ');
    const more = only.length > 1 ? only.map((p) => ({ label: call(p), value: show(sums(xs, (e) => (paid ? paidOf(p, e) : shareOf(p, e)))) })) : [{ label: only[0] === mine ? 'You paid' : `${call(only[0])} paid`, value: show(sums(list, (e) => paidOf(only[0], e))) }, { label: only[0] === mine ? 'Your share' : `${call(only[0])}'s share`, value: show(sums(list, (e) => shareOf(only[0], e))) }, { label: 'Whole bills', value: tot(list) }];
    known = known || !!about || only.length > 0;
    if (inFam) { const q = sums(xs, (e) => paidOf(only[0], e)); return answer(show(q), `${call(only[0])} paid this${on}${tail}. Their share is counted with their family.`, { xs }); }
    return answer(show(by), paid ? `${whoS} paid this${on}${tail}, ${n(xs)}.` : `${only.length === 1 && only[0] === mine ? 'Your' : `${whoS.replace(/^you/, 'You')}'s`} share${on}${tail}, out of ${tot(xs)}.`, { rows: more, xs });
  }
  if (!known && !about && min == null) return null;
  const my = sums(list, (e) => shareOf(mine, e)), extra = [{ label: 'Your share', value: show(my) }];
  if (!about && list.length > 1) extra.push(...rows(byKind(list)).slice(0, 6));
  return answer(yes && about ? 'Yes' : tot(list), `${yes && about ? `${tot(list)}${on}` : `Spent${on}`}${tail}, ${n(list)}.`, { rows: list.length ? extra : [], sort: about ? 'high' : 'new' });
}
const cap1 = (s) => String(s).replace(/^./, (c) => c.toUpperCase());
const CATS = new Set(Object.values(CATEGORIES).flat());
