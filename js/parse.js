// Rule-based parser for "Dinner 800 paid by Deepak split with me and Rahul".
// No AI: a tokenizer plus a small state machine. Every guess is shown back to the
// user as an editable preview, so the parser only has to be right most of the time.
import { allocate, computeOwed } from './money.js';
import { fromHindi } from './hindi.js';

const ONES = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const MULT = { hundred: 100, thousand: 1000, k: 1000, lakh: 100000, lac: 100000, lakhs: 100000 };

export function wordsToNumbers(s) {
  return s.replace(/\b(?:(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|lakhs?|lac|and|a)\b[\s-]*)+/g, (m) => {
    const words = m.trim().split(/[\s-]+/).filter((w) => w !== 'and');
    if (!words.some((w) => w in ONES || w in TENS)) return m; // lone "a"/"hundred"
    // "a hundred" -> 100, but keep a leading article that is not followed by a multiplier.
    let lead = '';
    if (words[0] === 'a' && !(words[1] in MULT)) { words.shift(); lead = 'a '; }
    let total = 0, cur = 0, prev = '';
    for (const w of words) {
      if (w === 'a') cur = 1;
      else if (w in ONES) cur += ONES[w];
      else if (w in TENS) cur = prev in ONES && cur > 0 && cur < 20 ? cur * 100 + TENS[w] : cur + TENS[w]; // "one fifty" is 150
      else if (w === 'hundred') cur = (cur || 1) * 100;
      else if (w in MULT) { total += (cur || 1) * MULT[w]; cur = 0; }
      prev = w;
    }
    return lead + (total + cur) + ' ';
  });
}

const ME = new Set(['i', 'me', 'my', 'myself', 'mine', 'main', 'mai', 'maine', 'mera', 'mere', 'meri', 'mujhe', 'mujh', 'self']);
const ALL = new Set(['everyone', 'everybody', 'all', 'us', 'we', 'group', 'sab', 'sabka', 'sabhi', 'everyones', 'sabme', 'sabmein', 'sabke', 'sabko', 'sabne', 'hum', 'humne', 'humsab', 'saare', 'sare']);
const PAY = new Set(['paid', 'pay', 'pays', 'payed', 'gave', 'spent', 'covered', 'bought', 'diya', 'diye', 'kiya', 'kiye', 'chukaya', 'chukaye', 'bhara', 'bhare', 'bhari', 'bharaa', 'bharya', 'kharcha', 'kharche']);
const SPLIT = new Set(['split', 'splitted', 'between', 'among', 'amongst', 'divide', 'divided', 'share', 'shared', 'sharing', 'owns', 'own', 'owned', 'bata', 'baant', 'baanto', 'baato', 'beech', 'bich', 'bichme']);
const WITH = new Set(['with', 'saath', 'along']);
const FOR = new Set(['for', 'on', 'behalf']);
const EXCEPT = new Set(['except', 'excluding', 'exclude', 'without', 'minus', 'not', 'but', 'chhodke', 'chodke']);
// Corrections, so a wrong guess can be fixed by just saying more:
// "remove Priya", "Priya nahi", "add Amit", "Amit bhi", "actually 1500", "paid by Deepak instead", "call it dinner".
const REMOVE = new Set(['remove', 'removed', 'drop', 'delete', 'kick', 'hatao', 'hata', 'hatado', 'nikalo', 'nikal', 'nikaal']);
const ADD = new Set(['add', 'include', 'plus', 'join', 'jodo']);
const OVERRIDE = new Set(['actually', 'instead', 'sorry', 'correction', 'galti', 'matlab', 'change', 'make', 'update', 'nahi', 'no']);
const RENAME = new Set(['call', 'rename', 'title', 'naam']);
const ONLY = new Set(['only', 'just', 'alone', 'solo', 'sirf', 'akela']);
const EQUAL = new Set(['equally', 'evenly', 'equal', 'even', 'barabar']);
const WAYS = new Set(['ways', 'way', 'people', 'persons', 'person', 'log', 'logo', 'members', 'heads', 'pax']);
const STOP = new Set(['a', 'an', 'the', 'of', 'at', 'in', 'to', 'and', 'or', 'is', 'was', 'it', 'this', 'that', 'by', 'rs', 'inr', 'rupees', 'rupee', 'bucks', 'total', 'amount', 'bill', 'cost', 'costs', 'costing', 'worth', 'today', 'yesterday', 'tomorrow', 'day', 'before', 'last', 'on', 'so', 'then', 'also', 'each', 'per', 'please', 'add', 'expense', 'ka', 'ki', 'ke', 'ko', 'ne', 'se', 'hai', 'tha', 'aur', 'friends', 'friend', 'family', 'them', 'they', 'he', 'she', 'his', 'her', 'their', 'our', 'you', 'your', 'got', 'had', 'have', 'has', 'from', 'did', 'do', 'will', 'should', 'would', 'owe', 'owes', 'lent', 'borrowed', 'remaining', 'rest', 'other', 'others', 'half', 'full', 'whole', 'monthly', 'weekly', 'every', 'month', 'week', 'har', 'mahine', 'mahina', 'hafte', 'liye', 'do', '__both', 'someone', 'somebody', 'anyone', 'nobody', 'related', 'multiple', 'into', 'like', 'name', 'named', 'called', 'is', 'are', 'am', 'just', 'also', 'will', 'rupaye', 'rupay', 'wala', 'wali', 'thi', 'tha', 'ka', 'mein']);
// "800 eaten by her", "Priya had 300": consumption verbs mark what someone owes.
const CONSUME = new Set(['eaten', 'ate', 'eat', 'had', 'consumed', 'used', 'ordered', 'took', 'khaya', 'khaaya', 'khayi', 'piya', 'liya', 'li']);
// Pronouns point at the last other person named: "500 by her", "usne 300 diye".
// How it was paid is not who paid: "paid by gpay", "using card".
const MEANS = new Set(['cash', 'card', 'cards', 'gpay', 'phonepe', 'paytm', 'upi', 'online', 'netbanking', 'wallet', 'googlepay', 'cheque']);
const MEANS_PRE = new Set(['by', 'via', 'using', 'through', 'thru', 'with', 'in', 'on', 'from', 'my']);
const GOT = new Set(['booked', 'ordered', 'arranged', 'purchased', 'filled', 'got', 'brought', 'took', 'sponsored', 'treated', 'organised', 'organized', 'hired', 'rented', 'swiped', 'recharged', 'picked']);
const OCCASION = new Set(['birthday', 'bday', 'anniversary', 'farewell', 'wedding', 'shaadi']);
// Before "booked" or "got" these say when or how, not who.
const SOON = new Set(['just', 'finally', 'already', 'today', 'yesterday', 'online', 'later', 'recently', 'again', 'also', 'then', 'now', 'someone', 'somebody', 'who', 'pre', 'self', 'newly', 'kal', 'aaj', 'abhi', 'quickly', 'morning', 'evening', 'tonight', 'have', 'has', 'had', 'were', 'was', 'been', 'being', 'they', 'he', 'she', 'you']);
const NOT_NAME = new Set(['transferred', 'transfer', 'sent', 'send', 'there', 'here', 'present', 'included', 'coming', 'involved', 'who', 'karo', 'kar', 'karna', 'bola', 'come', 'came', 'joined', 'too', 'think', 'mera', 'meri', 'mere', 'my', 'driver', 'waiter', 'guard', 'guide', 'cook', 'maid', 'owner', 'landlord', 'dukandar', 'bhaiya', 'shopkeeper', 'cleaner']);
const HINDI_PAY = new Set(['diya', 'diye', 'kiya', 'kiye', 'chukaya', 'chukaye', 'bhara', 'bhare', 'bhari']);
const REST = new Set(['rest', 'remaining', 'baaki', 'baki', 'others']);
const OWN_FORM = { khane: 'khana', nashte: 'nashta', kamre: 'kamra', kiraye: 'kiraya' };
// "800 lage", "kharch hue", "sabzi lene me", "doodh ke paise": how it was spent, not on what.
const SPENT = new Set(['lag', 'lage', 'lagi', 'laga', 'lagaye', 'kharch', 'kharcha', 'hue', 'hua', 'hui', 'gaya', 'gaye', 'gayi', 'lene', 'kharidne', 'paise', 'paisa', 'chadhaye', 'chadhaya', 'bhara', 'bhari', 'dopahar', 'rat', 'pe', 'wale', 'wala']);
const VERB_END = new Set(['dala', 'dali', 'dale', 'dalwaya', 'dalwayi', 'bharwaya', 'pilaya', 'pilayi', 'pilai', 'khilaya', 'khilayi', 'khilai', 'karaya', 'karayi', 'karwaya', 'karwayi', 'mangaya', 'mangayi', 'mangwaya', 'mangwayi', 'mangwaye', 'dalvaya', 'dalvayi', 'di', 'milke', 'milkar', 'kaat', 'banaya', 'banayi', 'subah', 'shaam', 'raat', 'aaj', 'the', 'tha', 'kharida', 'kharidi', 'kharide', 'chaaro', 'chaaron', 'charo', 'charon', 'teeno', 'teenon', 'too', 'joined', 'think', 'mistake', 'karo', 'bola', 'there', 'come', 'came']);
// Paying someone back: "Priya paid me back 50", "Deepak ko 200 wapas diye", "settled 400 with Priya".
const BACK = new Set(['back', 'wapas', 'vapas', 'wapis', 'vaapas', 'waapas', 'returned', 'return', 'repaid', 'settled', 'settle', 'cleared', 'lauta', 'lautaya', 'lautaye', 'lautae']);
// These say money changed hands, but only when both sides are named: "Deepak se 700 mil gaye", "Priya ne mujhe gpay kiya 650".
const MOVED = new Set(['transfer', 'transferred', 'sent', 'send', 'bheja', 'bheje', 'chuka', 'chukaya', 'chukaye', 'udhaar', 'udhar', 'hisaab', 'hisab', 'mil', 'mila', 'mile', 'received', 'got', 'gpay', 'upi', 'phonepe', 'paytm', 'cash']);
const MOVED_FILL = new Set(['part', 'partial', 'payment', 'advance', 'de', 'di', 'kar', 'gaye', 'gaya', 'gayi', 'gae', 'clear', 'tha', 'the', 'hai', 'hain', 'se', 'ne', 'ko', 'k', 'mein', 'liye']);
const BACK_FILL = new Set(['up', 'due', 'dues', 'money', 'paisa', 'paise', 'udhaar', 'cash', 'upi', 'gpay', 'phonepe', 'paytm', 'via', 'received', 'mila', 'mile', 'just', 'now', 'today', 'kal', 'settlement', 'debt', 'rupaye', 'rupay']);
const PRON = new Set(['her', 'him', 'she', 'he', 'usne', 'uska', 'uski', 'use', 'usko', 'unhone', 'unka', 'unki', 'unko']);
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

export const CATEGORIES = {
  food: ['dinner', 'lunch', 'breakfast', 'food', 'pizza', 'burger', 'biryani', 'swiggy', 'zomato', 'restaurant', 'cafe', 'coffee', 'chai', 'tea', 'snacks', 'drinks', 'beer', 'party', 'dominos', 'kfc', 'mcdonalds', 'momos', 'maggi', 'dessert', 'icecream', 'cake', 'meal', 'brunch', 'khana', 'thali', 'dhaba', 'coke', 'pepsi', 'juice', 'lassi', 'nimbu', 'paan', 'wine', 'whisky', 'vodka', 'rum', 'daaru', 'chips', 'samosa', 'dosa', 'paratha', 'noodles', 'pasta', 'sandwich', 'ice', 'icecreams', 'starters', 'buffet', 'nashta', 'nashte', 'khane', 'samose', 'samosas', 'biscuit', 'biscuits', 'popcorn', 'sandwiches', 'paani', 'pani', 'chicken', 'fish', 'mutton', 'prawns', 'pakode', 'pakoda', 'vada', 'sharab', 'namkeen', 'mithai'],
  groceries: ['grocery', 'groceries', 'vegetables', 'sabzi', 'fruits', 'milk', 'blinkit', 'zepto', 'instamart', 'bigbasket', 'dmart', 'ration', 'eggs', 'bread', 'atta', 'rice', 'doodh', 'dahi', 'phal', 'sabziyan'],
  travel: ['uber', 'ola', 'cab', 'taxi', 'auto', 'rapido', 'metro', 'bus', 'train', 'flight', 'flights', 'ticket', 'tickets', 'irctc', 'toll', 'parking', 'trip', 'travel', 'hotel', 'stay', 'airbnb', 'hostel', 'oyo', 'villa', 'resort', 'homestay', 'scooter', 'scooty', 'bike', 'ferry', 'boat', 'cruise', 'locker', 'rickshaw', 'visa', 'kamra', 'kamre', 'naav'],
  fuel: ['petrol', 'diesel', 'fuel', 'gas', 'cng', 'ev', 'charging', 'puncture'],
  home: ['rent', 'bijli', 'maid', 'cook', 'electricity', 'water', 'wifi', 'internet', 'broadband', 'maintenance', 'society', 'cylinder', 'lpg', 'repair', 'plumber', 'furniture', 'cleaning'],
  fun: ['movie', 'movies', 'netflix', 'prime', 'hotstar', 'spotify', 'concert', 'game', 'games', 'bowling', 'club', 'pub', 'show', 'pvr', 'inox', 'subscription', 'ott', 'casino', 'parasailing', 'scuba', 'snorkelling', 'snorkeling', 'jetski', 'kayaking', 'rafting', 'trekking', 'safari', 'paragliding', 'spa', 'massage', 'museum', 'fort', 'hookah', 'sheesha', 'cigarettes', 'cigarette', 'sutta', 'dj', 'film', 'filmein', 'filmon'],
  shopping: ['shopping', 'clothes', 'shoes', 'amazon', 'flipkart', 'myntra', 'gift', 'gifts', 'decor', 'electronics', 'meesho', 'ajio', 'sunscreen', 'towel', 'towels', 'hat', 'chappal', 'slippers', 'souvenir', 'souvenirs', 'balloons', 'flowers', 'helmet', 'kapde', 'kapdon', 'joote', 'jooton', 'khilone', 'khilona'],
  health: ['medicine', 'medicines', 'doctor', 'hospital', 'pharmacy', 'gym', 'chemist', 'test', 'lab', 'dawai', 'dawa', 'dawaiyan', 'dawaiyon'],
};
const CAT_OF = Object.fromEntries(Object.entries(CATEGORIES).flatMap(([c, ws]) => ws.map((w) => [w, c])));

function lev1(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, d = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++d > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return d + (a.length - i) + (b.length - j) <= 1;
}

// Building a pattern costs more than using it, and every key typed is a parse: each is built once.
const kept = (make, most) => { const all = new Map(); return (...k) => { const id = k.length > 1 ? k.join('\n') : k[0]; let v = all.get(id); if (v === undefined) { if (all.size > most) all.clear(); all.set(id, (v = make(...k))); } return v; }; };
const built = kept((src, flags) => new RegExp(src, flags), 1500);
const patternsFor = kept((P, N) => kept((x) => new RegExp(x.replace(/#P/g, P).replace(/#N/g, N), 'giu'), 300), 20); // one set per group of names
const rx = (src, flags) => { const r = built(src, flags); r.lastIndex = 0; return r; };

// Hindi amounts as people say them: "do hazaar paanch sau", "dedh sau", "saade teen hazaar".
const HN = { ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, che: 6, chah: 6, saat: 7, sat: 7, aath: 8, ath: 8, nau: 9, das: 10, gyarah: 11, barah: 12, baarah: 12, terah: 13, chaudah: 14, pandrah: 15, solah: 16, satrah: 17, atharah: 18, unnees: 19, bees: 20, pachees: 25, tees: 30, chalees: 40, chalis: 40, paintees: 35, paintalis: 45, pachaas: 50, pachas: 50, pachpan: 55, sattar: 70, pachhattar: 75, assi: 80, nabbe: 90 };
const HMULT = { sau: 100, so: 100, hazaar: 1000, hazar: 1000, hajar: 1000, hajaar: 1000, lakh: 100000 };
export function hindiNumbers(s) {
  const w = s.split(/(\s+)/);
  const out = [];
  for (let i = 0; i < w.length; ) {
    let total = 0, j = i, used = false;
    if (w[i] !== 'so' && w[i] in HMULT) { total = HMULT[w[i]]; used = true; j = i + 2; } // "dinner hazaar", "auto sau"
    for (;;) {
      let k = j, frac = 0, base = null;
      if (w[k] === 'saade' || w[k] === 'sade') { frac = 0.5; k += 2; }
      if (w[k] === 'sava' || w[k] === 'sawa') { if (w[k + 2] === 'sau' || w[k + 2] === 'lakh') base = 1.25; else { frac = 0.25; k += 2; } }
      if (base != null) ;
      else if (w[k] === 'dedh' || w[k] === 'dedth') base = 1.5;
      else if (w[k] === 'dhai' || w[k] === 'dhaai' || w[k] === 'adhai') base = 2.5;
      else if (w[k] in HN) base = HN[w[k]] + frac;
      else if (/^\d+(\.\d+)?$/.test(w[k] || '')) base = parseFloat(w[k]) + frac;
      if (base == null || !(w[k + 2] in HMULT)) break;
      total += base * HMULT[w[k + 2]];
      used = true;
      j = k + 4; // skip number, space, multiplier, space
    }
    // "teen sau pachaas" is 350; "pachaas ki chai" is 50. Small words like "do" also mean "give", so only ten and up.
    const tail = w[j] in HN ? HN[w[j]] : used && /^\d\d$/.test(w[j] || '') ? +w[j] : 0;
    if (tail >= 10 && !(w[j + 2] in HMULT) && !WAYS.has(w[j + 2])) { total += tail; used = true; j += 2; }
    if (used) { out.push(String(Math.round(total)) + ' '); i = j; }
    else { out.push(w[i]); i++; }
  }
  return out.join('');
}

function normalize(text) {
  let s = ' ' + text.toLowerCase().replace(/[₹]/g, ' ').replace(/\b(rs|inr)\.?(?=\s*\d)/g, ' ') + ' ';
  s = s.replace(/\bfifty[\s-]fifty\b|\bhalf[\s-](and[\s-])?half\b/g, ' 50-50 ');
  s = hindiNumbers(s);
  s = wordsToNumbers(s);
  s = s.replace(/(\d),(\d{2,3})/g, '$1$2').replace(/(\d),(\d{3})/g, '$1$2');
  s = s.replace(/(\d+(?:\.\d+)?)\s*(k|thousand)\b/g, (_, n) => String(Math.round(parseFloat(n) * 1000)));
  s = s.replace(/(\d+(?:\.\d+)?)\s*(lakhs?|lac)\b/g, (_, n) => String(Math.round(parseFloat(n) * 100000)));
  s = s.replace(/(\d)\s*percent\b/g, '$1%');
  s = s.replace(/\bday before yesterday\b/g, ' __dby ');
  return s;
}

function tokenize(norm, orig) {
  const re = /(\d+(?:\.\d+)?(?:\s*[-:/]\s*\d+(?:\.\d+)?)+)|(\d+(?:\.\d+)?)(\s*%)?|(__dby)|([a-zऀ-ॿ][a-zऀ-ॿ']*)|([,;&+.]|\bthen\b)/g;
  const out = [];
  let m;
  while ((m = re.exec(norm))) {
    if (m[1]) {
      const parts = m[1].split(/\s*[-:/]\s*/).map(Number);
      if (parts.every((p) => p > 0 && p <= 100)) out.push({ t: 'ratio', v: parts });
      else parts.forEach((p) => out.push({ t: 'num', v: p }));
    } else if (m[2]) out.push({ t: m[3] ? 'pct' : 'num', v: parseFloat(m[2]) });
    else if (m[4]) out.push({ t: 'date', v: 2 });
    else if (m[5]) {
      const w = m[5].replace(/'s$/, '').replace(/'/g, '');
      const cap = new RegExp('\\b' + w[0].toUpperCase() + w.slice(1) + '\\b').test(orig);
      out.push({ t: 'w', v: w, cap });
    } else out.push({ t: 'sep', v: m[6] });
  }
  return out;
}

// Sound-alike key for Indian names so speech output still matches: Dipak/Deepak, Himmy/Himi/Hemi, Nameet/Namit.
export const phon = kept((x) => {
  return String(x).toLowerCase().replace(/[^a-z]/g, '')
    .replace(/^hr/, 'r').replace(/ph/g, 'f').replace(/sh/g, 's').replace(/([kgtdbcj])h/g, '$1').replace(/ck/g, 'k').replace(/q/g, 'k').replace(/w/g, 'v').replace(/z/g, 'j')
    .replace(/ee|ea|ie|ey|y/g, 'i').replace(/oo|ou/g, 'u').replace(/aa/g, 'a').replace(/e/g, 'i')
    .replace(/(.)\1+/g, '$1').replace(/h$/, '').replace(/(.{3,})a$/, '$1');
}, 3000);

/** One name spelled two ways: Pooja and Puja. Manish and Manisha are two names. */
export const sameSound = (a, b) => a.toLowerCase() === b.toLowerCase() || phon(fromHindi(a) + 'x') === phon(fromHindi(b) + 'x');

// Two groups can each have a Rahul: people in this group are tried first at every step.
function makeResolver(people, meId, members = [], onlyNames = false) {
  // I say "me" for myself, so a first name I share means the other person.
  const idx = [], here = new Set([meId, ...members]), rank = (x) => (x.id === meId ? 1 : here.has(x.id) ? 0 : 2);
  const lasts = people.map((p) => fromHindi(p.name).toLowerCase().trim().split(/\s+/)), last = new Map();
  lasts.forEach((w, i) => { const l = w[w.length - 1]; if (w.length > 1 && l.length > 2 && lasts.filter((x) => x.includes(l)).length === 1) last.set(l, people[i].id); });
  for (const p of [...people].sort((a, b) => rank(a) - rank(b))) {
    const full = fromHindi(p.name).toLowerCase().trim();
    const parts = full.split(/\s+/);
    idx.push({ key: parts, id: p.id });
    if (parts.length > 1) idx.push({ key: [parts[0]], id: p.id });
    for (const a of p.aliases || []) idx.push({ key: a.toLowerCase().split(/\s+/), id: p.id });
  }
  idx.sort((a, b) => b.key.length - a.key.length);
  // returns [id, tokensConsumed] or null
  return (toks, i) => {
    const w = toks[i];
    if (!w || w.t !== 'w') return null;
    if (ME.has(w.v)) return [meId, 1];
    if (ALL.has(w.v)) return ['*', 1];
    for (const { key, id } of idx) {
      if (key.every((k, j) => { const t = toks[i + j]; return t?.t === 'w' ? t.v === k : j > 0 && t?.t === 'num' && t.v === +k; })) return [id, key.length];
    }
    // A last name alone only where a person must stand: "Mehta sweets 500" is a shop.
    if (last.has(w.v) && (onlyNames || /^(by|with|and|for)$/.test(toks[i - 1]?.v) || PAY.has(toks[i + 1]?.v))) return [last.get(w.v), 1];
    if (w.v.length >= 3 && !BACK.has(w.v) && !STOP.has(w.v) && !CAT_OF[w.v] && !PRON.has(w.v) && !PAY.has(w.v) && !SPLIT.has(w.v) && !CONSUME.has(w.v)) {
      const ph = phon(w.v);
      for (const list of [idx.filter((x) => here.has(x.id)), idx.filter((x) => !here.has(x.id))]) {
        // The same sound before one letter off: "Ishan" is Ishaan, not Isha.
        if (ph.length >= 3) for (const { key, id } of list) if (key.length === 1 && sameSound(w.v, key[0])) return [id, 1];
        if (w.v.length >= 4) for (const { key, id } of list) if (key.length === 1 && key[0].length >= 4 && key[0][0] === w.v[0] && lev1(w.v, key[0])) return [id, 1];
        if (ph.length >= 3) for (const { key, id } of list) if (key.length === 1 && phon(key[0]) === ph) return [id, 1];
      }
    }
    return null;
  };
}

function parseDate(toks, now) {
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.t === 'date') { d.setDate(d.getDate() - 2); return d; }
    if (t.t !== 'w') continue;
    if (t.v === 'yesterday' || t.v === 'kal') { d.setDate(d.getDate() - 1); return d; }
    const di = DAYS.indexOf(t.v);
    if (di >= 0) {
      let back = (d.getDay() - di + 7) % 7;
      if (back === 0 && toks[i - 1]?.v === 'last') back = 7;
      d.setDate(d.getDate() - back);
      return d;
    }
  }
  return d;
}

const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const nameCase = (s) => s.split(/\s+/).map(cap1).join(' ');

/**
 * @param {string} text
 * @param {{people:{id:string,name:string}[], members:string[], me:string, now?:number}} ctx
 * @returns parsed draft: {desc, amount(paise)|null, paid:{pid:paise}, split:{mode,parts}, newNames, warnings, category, date, kind}
 */
// Note style people jot in chats: "3810 petrol - jeeju", "8000 - jim corbett room - namit",
// "950 - shopping - namit personal". The last dash part is who paid; "personal" means only them.
export function dashStyle(text) {
  const parts = String(text || '').split(/\s+[-–]\s+/);
  if (parts.length < 2) return text;
  const last = parts[parts.length - 1].trim().toLowerCase();
  const m = last.match(/^(\p{L}+(?:\s(?!personal$|only$|khud$)\p{L}+)?)(\s+(personal|only|khud))?$/u);
  if (!m || CAT_OF[m[1]] || STOP.has(m[1]) || /\d/.test(last)) return text;
  const rest = parts.slice(0, -1).join(' ').replace(/[()]/g, ' ');
  return `${rest} paid by ${m[1]}${m[2] ? ` only ${m[1]}` : ''}`;
}

// Money on top of the bill or off it: "plus 50 tip", "10% off", "minus 100 discount".
const ON_TOP = new Set(['tip', 'tips', 'gst', 'tax', 'taxes', 'vat', 'service', 'charge', 'charges', 'surcharge', 'delivery', 'packing', 'more', 'extra', 'zyada']);
const OFF_IT = new Set(['off', 'discount', 'cashback', 'coupon', 'less', 'kam']);
const LOOSE = new Set(['more', 'extra', 'zyada', 'less', 'kam']); // only after a pause or a joiner: "pizza 600 extra cheese"
const IN_IT = new Set(['including', 'included', 'includes', 'incl', 'inclusive']);
// Folds those amounts into the bill's own number, in place. `base` is the amount already on the form.
function foldExtras(T, base) {
  const w = (i) => (T[i]?.t === 'w' ? T[i].v : ''), money = (i) => T[i]?.t === 'num' || T[i]?.t === 'pct', word = (i) => ON_TOP.has(w(i)) || OFF_IT.has(w(i));
  if (T.some((t) => t.v === 'each' || t.v === 'per' || t.t === 'ratio')) return false;
  const found = [];
  let seen = base != null;
  for (let i = 0; i < T.length; i++) {
    if (!money(i)) continue;
    const joined = ['plus', 'add', 'minus'].includes(w(i - 1)) || T[i - 1]?.v === '+' || T[i - 1]?.v === '&';
    const after = word(i + 1) && !(LOOSE.has(w(i + 1)) && !joined && T[i - 1]?.t !== 'sep') && !(money(i + 2) && !seen) && !WAYS.has(w(i + 2)) && !CONSUME.has(w(i + 2));
    const before = !LOOSE.has(w(i - 1)) && (word(i - 1) || (word(i - 2) && ['of', 'is', 'was', 'ka', 'ki'].includes(w(i - 1))));
    const sum = seen && (w(i - 1) === 'plus' || w(i - 1) === 'minus' || T[i - 1]?.v === '+') && T[i + 1]?.t !== 'p' && !WAYS.has(w(i + 1)) && !SPLIT.has(w(i + 1));
    if (!((after || before || sum) && !PAY.has(w(i - 1)) && T[i - 1]?.t !== 'p')) { if (T[i].t === 'num') seen = true; continue; }
    let a = i, b = i;
    if (after) while (word(b + 1)) b++;
    else if (before) { a = word(i - 1) ? i - 1 : i - 2; while (word(a - 1)) a--; }
    const off = w(a - 1) === 'minus' || T.slice(a, b + 1).some((t) => t.t === 'w' && OFF_IT.has(t.v));
    let inside = IN_IT.has(w(b + 1));
    if (inside) b++;
    while (a > 0 && (['plus', 'add', 'minus', 'and', 'aur', 'with', 'a', 'of'].includes(w(a - 1)) || T[a - 1].v === '+' || T[a - 1].v === '&' || IN_IT.has(w(a - 1)))) { a--; if (IN_IT.has(w(a))) inside = true; }
    found.push({ a, b, amt: T[i].v, pct: T[i].t === 'pct', off, inside });
    i = b;
  }
  if (!found.length) return false;
  const mine = (i) => found.some((f) => i >= f.a && i <= f.b);
  const bills = T.map((t, i) => i).filter((i) => T[i].t === 'num' && !mine(i) && T[i - 1]?.t !== 'p' && !CONSUME.has(w(i - 1)) && !WAYS.has(w(i + 1)));
  // The last corrected amount is the bill; a tip said before it was already on screen.
  const fixed = bills.filter((i) => OVERRIDE.has(w(i - 1))).pop();
  const at = fixed ?? (bills.length === 1 ? bills[0] : -1);
  if (at < 0 && (bills.length || base == null)) return false;
  let v = Math.round((at < 0 ? base : T[at].v) * 100);
  const first = v;
  for (const f of found) if (!f.inside && f.a > (fixed ?? -1)) v += (f.off ? -1 : 1) * Math.round(f.pct ? (v * f.amt) / 100 : f.amt * 100);
  if (v <= 0) return false;
  const bill = { t: 'num', v: v / 100 };
  if (at >= 0) T[at] = bill;
  const kept = T.filter((t, i) => !mine(i));
  T.splice(0, T.length, ...(at < 0 ? [bill] : []), ...kept);
  return v !== first;
}

// Hinglish turns of phrase, brought down to the ones the state machine knows.
function plainHinglish(text) {
  return text
    .replace(/\bmaine\b/giu, 'main ne')
    .replace(/\bs(?:a|aa)r?dh?e\b(?=\s+(?:\d|ek|do|teen|ch|p[a]|s[a]|aa|n[ao]|das))/giu, 'saade')
    .replace(/\ba+dh[aie]\b/giu, 'half')
    .replace(/\b(?:pay|paid|payment)\s+(?:kar\s+)?(kiya|kiye|diya|diye)\b/giu, 'diya')
    .replace(/\b(\p{L}+(?:\s+(?:aur|and)\s+\p{L}+)?)\s+(?:k[oe]\s+(?:bina|alawa|siway?)|(?:ko\s+)?chh?od\s*(?:kar|ke|k))\b(?:\s+(?:sab\p{L}*|baa?ki)(?:\s+(?:log|sab))?(?:\s+k[aei])?)?/giu, (m, a) => (CAT_OF[a.toLowerCase()] ? m : `except ${a},`))
    .replace(/\b(?:mere|hamare)\s+(?:bina|alawa)\b/giu, 'except me,')
    .replace(/\bse\s+([\d,.]+)\s+li(?:ye|ya|e)\b/giu, 'se $1 udhaar liye')
    .replace(/\b(do|teen|cha+r|paanch|chhe|saat|aath)\s+(?=logo?n?\b)/giu, (m, n) => `${HN[n.toLowerCase()]} `)
    .replace(/\bbook\s+(?:kiya|kiye|ki|kar\p{L}*)\b(?:\s+(?:diya|di))?/giu, 'diya')
    .replace(/\bparson?\b/giu, 'day before yesterday')
    .replace(/((?:^|\d|[,.])\s*)(\p{L}+)\s+la(?:ya|yi|ye)\b/giu, (m, a, w) => (CAT_OF[w.toLowerCase()] ? m : `${a}${w} ne diya`))
    .replace(/\bhum\s+(?:teeno|charo|chaaro)n?\s+(?:k[aei]|ne)\b/giu, '')
    .replace(/\b(?:aur\s+)?(?:woh?|yeh?)\s+bhi\b/giu, '')
    .replace(/\bne\s+pe\s+(?=ki(?:ya|ye)\b)/giu, 'ne ');
}

// How people tell it out loud: "um so we had dinner", "Priya and I had coffee", "two and a half thousand".
const COUNT = '(\\d+|one|two|three|four|five|six|seven|eight|nine|ten)', BIG = '(hundred|thousand|k|lakhs?|lac)\\b';
const worth = (n) => (n in ONES ? ONES[n] : +n), size = (w) => MULT[w.toLowerCase()];
export function plainSpeech(text) {
  return String(text)
    .replace(/(^|[\s,.])(?:u+m+|u+h+|hm+|okay|ok)(?=[\s,.])[\s,]*/giu, '$1')
    .replace(rx(`\\bhalf\\s+an?\\s+${BIG}`, 'giu'), (m, b) => String(size(b) / 2))
    .replace(rx(`\\b${COUNT}\\s+and\\s+(?:a\\s+)?half\\s+${BIG}`, 'giu'), (m, n, b) => String((worth(n.toLowerCase()) + 0.5) * size(b)))
    .replace(rx(`\\b${COUNT}\\s+point\\s+${COUNT}\\s+${BIG}`, 'giu'), (m, n, d, b) => String(Math.round(+`${worth(n.toLowerCase())}.${worth(d.toLowerCase())}` * size(b))))
    .replace(/\blast\s+night\b/giu, 'yesterday')
    .replace(/\bcosts?\s+us\b/giu, 'cost')
    .replace(/\bput\s+(?=₹?\s*\d)/giu, '')
    .replace(/\b(?:does|do)(?:n[’']?t| not)\s+(?:drink|eat|smoke|have (?:it|any))\b/giu, 'did not eat')
    .replace(/\bmy\s+treat\b/giu, 'only me')
    .replace(/\b(by\s+\p{L}+(?:\s+(?:and|aur)\s+\p{L}+)?)\s+(?:only|just|sirf)\s+(?=(?:for\s+)?(?!split|with|and|aur|today|yesterday|for\b)\p{L})/giu, '$1, only ')
    .replace(/[\s,]*\b(?:but\s+|and\s+)?not\s+for\s+(?=(\p{L}+))/giu, (m, w) => (CAT_OF[w.toLowerCase()] ? m : ', except '))
    .replace(/\bfor\s+(?:\d+|one|two|three|four|five|six|seven)\s+(?:nights?|days?|hours?)\b/giu, '')
    .replace(/\bwe\s+(?:split|shared)\s+(\p{L}[^\d,]*?)\s+(\p{L}+\s+(?:and|aur)\s+(?:i|me)|(?:i|me)\s+(?:and|aur)\s+\p{L}+)\b/giu, '$1 split between $2, ')
    .replace(/^\s*(\p{L}+\s+(?:and|aur)\s+\p{L}+)\s+shared\s+(\p{L}[^]*)$/iu, '$2, only $1')
    .replace(/\bwere\s+(?=₹?\s*\d)/giu, '')
    .replace(/^(.*?)\b(\p{L}+\s+(?:and|aur)\s+(?:i|me)|(?:i|me)\s+(?:and|aur)\s+\p{L}+)\s+(?:had|took|shared|ate|drank|went(?:\s+(?:for|to))?)\s+(?=\p{L})/iu, '$1split between $2, ')
    .replace(/\bfor\s+(?:\d+|two|three|four|five|six)\s+of\s+us[\s,:]+(?=\p{L}+(?:\s*,\s*|\s+)(?:(?:and|aur)\s+)?\p{L}+)(?!paid|split|yesterday|today)/giu, 'split between ')
    .replace(/\bwe\s+(?=(?:rented|booked|hired|bought|got|took|ordered|had|ate|went)\b[^]*(?:\bpaid\b|\bne\b))/giu, '');
}

// The same in Hindi, after plainHinglish: "main ne" is me.
function hindiPeople(text, names, re) {
  const who = `(main|${re('#P').source.replace('(', '(?:')})`, me = (w) => (/^main$/iu.test(w) ? 'me' : w), known = new Set(names.map((n) => n.toLowerCase()));
  text = text
    .replace(/\b(\p{L}+)\s+[wv]a+l[aei]\s+(?:bha(?:iya|i)\s+)?ko(?![\p{L}])/giu, '$1')
    .replace(re('#P\\s+(bha(?:iya|i)|didi|ji|bhabhi|uncle|aunty|sir)(?![\\p{L}])'), (m, a, w) => (known.has(w.toLowerCase()) ? m : a))
    // Put right afterwards: "Rahul aur Priya ko hata do", "Deepak ko bhi jodo", "amount 1500 kar do".
    .replace(re('#P(?:\\s+(?:aur|and)\\s+#P)?\\s+(?:ko|ka\\s+na+m)\\s+(?:hata+|nika+l)(?:o|na|do|de)?(?:\\s+(?:do|dena|de|dijiye))?(?![\\p{L}])'), (m, a, b) => `remove ${b ? `${a} and ${b}` : a}`)
    .replace(re('#P(?:\\s+(?:aur|and)\\s+#P)?\\s+ko(?:\\s+bhi)?\\s+(?:jod(?:o|na)?|add|sha+mil|include)(?:\\s+(?:kar(?:o|na)?|do|dena|de))*(?![\\p{L}])'), (m, a, b) => `add ${b ? `${a} and ${b}` : a}`)
    .replace(re('#P\\s+ka\\s+hisaa?b\\s+(?:clear|barabar|chukta)(?:\\s+ki?ya)?[\\s,]*'), '$1 settled ')
    .replace(re('([,;]\\s*)pais[ae]\\s+(?=(?:main|#P)\\s+ne(?![\\p{L}]))'), '$1')
    .replace(/([,;]\s*)([^,;]*\b(?:sau|hazaa?r)\b[^,;]*)$/iu, (m, sep, last) => sep + hindiNumbers(last.toLowerCase()))
    .replace(re('(\\d[^]*[,;]\\s*)(?:(?:amount|galat|total|bill)\\s+)?(?:ko\\s+)?#N(?:\\s+(?:kar(?:o|na)?|do|dena|de|tha|the|hai|thi))*\\s*$'), '$1actually $2')
    // "bees wali teen li total 60": the last one is the amount.
    .replace(/^(.*?)\s+\p{N}*(?:\p{L}+\s+)?(?:rupaye\s+)?[wv]a+li?[aei]?\s[^\d]*\btotal\s+(₹?\s*\d[\d,.]*)\s*$/iu, (m, what, n) => `${what.replace(/\s+li$|\s+\d+$/giu, '').replace(/^(\p{L}+|\d+)\s+/u, (x, w) => (HN[w.toLowerCase()] || +w ? '' : x))} ${n}`)
    .replace(/\bne\s+di(?![\p{L}])/giu, 'ne diya')
    .replace(re('#P\\s+ne\\s+nahin?\\s+di(?:ya|ye|e)?(?![\\p{L}])[\\s,]*(?=(?:main|#P)\\s+ne\\s)'), '') // who did not pay still shares
    .replace(re('#P\\s+(?:ne\\s+)?nahin?\\s+(?:ga(?:ya|yi|ye)|aa?(?:ya|yi|ye)|th[aei]|kh?a+(?:ya|yi|ye)|p(?:iya|i)|ki(?:ya|ye)?|ka(?:ri|ra))(?![\\p{L}])'), ', except $1,')
    .replace(re('#P\\s+ke\\s+(?:phone|account|upi|gpay|phonepe|paytm)\\s+se(?:\\s+(?:payment|pay))?(?![\\p{L}])'), 'paid by $1');
  // "mandir me prasad": here "me" is "in".
  text = text.replace(/\b(mandir|market|ba+za+r|hotel|goa|beach|ra+ste|dhab[ae]|room|bus|train|airport|ghar|office|mall|club|flight|cab|taxi)\s+me(?:in)?\s+(?!(?:aur|and)\b)(?=\p{L})/giu, (m, w, at, all) => (rx(`^${re('#P').source}`, 'iu').test(all.slice(at + m.length)) ? m : `${w} `))
    .replace(re('(\\d\\s+(?:[^,\\d]*\\s)?(?:mer[aei]|#P))\\s+(?=#P\\s+ne(?![\\p{L}]))'), '$1, ');
  // "Rahul aur Priya ne boat ride ki 1200, maine diye": two had it, someone else paid.
  text = text.replace(rx(`^(.*?)${who}\\s+(?:ne\\s+)?(?:aur|and)\\s+${who}\\s+ne\\s+(.*?)[\\s,]+${who}\\s+ne\\s+([^,]*)$`, 'iu'), (m, pre, a, b, what, c, end) => `${pre}${what} split between ${me(a)} and ${me(b)}, ${c} ne ${end}`);
  const own = text.match(rx(`${who}\\s+ne(?![\\p{L}]).*?(?<self>\\s(?:sirf\\s+)?(?:apne|khud\\s+ke)\\s+liye)(?![\\p{L}])`, 'iu'));
  if (own) return `${text.replace(own.groups.self, '')}, only ${me(own[1])}`;
  // "Rahul ke hisse ka 700 maine diya". With two amounts it is his part of the bill.
  const part = text.match(re('#P\\s+k[aei]\\s+hiss[ae](?:\\s+k[aei])?(?![\\p{L}])'));
  if (part && (text.match(/\d[\d,.]*/g) || []).length === 1 && rx(`${who}\\s+ne(?![\\p{L}])`, 'iu').test(text)) return `${text.replace(part[0], '')}, only ${part[0].match(rx(re('#P').source, 'iu'))[1]}`;
  // "maine aur Rahul ne lunch kiya 400": they had it, that is not who paid. Also "cab li", "beer pi".
  text = text.replace(rx(`^\\s*${who}\\s+(?:ne\\s+)?(?:aur|and)\\s+${who}\\s+ne\\s+(\\p{L}+(?:\\s+\\p{L}+)?)\\s+(?:kiya|khaya|khayi|piya|pi|liya|li)\\s+(₹?\\s*\\d[\\d,.]*)\\s*$`, 'iu'), (m, a, b, what, n) => `${what} ${n} split between ${me(a)} and ${me(b)}`);
  // "Deepak ka recharge 299 maine kiya": bought for him.
  const his = text.match(re('^\\s*#P\\s+k[aei]\\s+(?!birthday|bday|party|sha+di|farewell|hiss|ghar|card|taraf|sa+th|li[ey]e|pa+s)(\\p{L}[^\\d,]*\\d[\\d,.]*\\s+main\\s+ne\\s+(?:diy|kiy|kharid|liy|bhar|le)\\p{L}*(?:\\s+(?:diya|diye|tha|hai))?)\\s*$'));
  if (his) { const [, a, rest] = rx(re('^\\s*#P\\s+k[aei]\\s+(.*)$').source, 'iu').exec(text); if (!re('(?:aur|and)\\s').test(rest)) return `${rest}, only ${a}`; }
  return text;
}

// Ways to say who paid or stayed out that need the names of the people, so no other word is taken for one.
function plainPeople(text, people) {
  const names = people.flatMap((p) => { const n = fromHindi(p.name).trim(); return [n, n.split(/\s+/)[0]]; }).filter((n) => n.length > 1).sort((a, b) => b.length - a.length);
  const P = `(${[...new Set(names)].map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') || '(?!)'})(?![\\p{L}\\p{N}])`, N = '(?:₹|rs\\.?)?\\s*(\\d[\\d,]*(?:\\.\\d+)?)', mine = patternsFor(P, N), re = (x) => { const r = mine(x); r.lastIndex = 0; return r; };
  const num = (n) => +n.replace(/,/g, ''), fund = /\b(?:fund|kitty|pool|pot)\b/iu.test(text), taken = /\b(?:got|get|received|took|collected|borrowed|cash|mila|liy[ae]|back)\b/iu.test(text);
  let treat = null;
  text = hindiPeople(text, names, re);
  text = text
    .replace(/([,.;]\s*)?\bi\s+(?:think|guess)\b/giu, (m, p) => (p ? m : ''))
    .replace(/\b(?:around|about|roughly|approx(?:imately)?|nearly|almost|maybe|probably)\s+(?=₹?\s*\d)/giu, '')
    .replace(re('#N\\s*(?:rupees|rs\\.?|bucks)\\s+(?=each\\b|per\\b)'), ' $1 ')
    .replace(rx(`\\b${COUNT}\\s+of\\s+us\\s+(?=₹?\\s*\\d{2})`, 'giu'), '')
    .replace(re('#N\\s+for\\s+#P\\s*(?:,|and|aur)\\s*#N\\s+for\\s+#P'), ' $2 had $1, $4 had $3')
    // "3 plates momo 80 each" is 240. "5 people 200 each" is not a count of things.
    .replace(re(`\\b${COUNT}\\s+(?!people|persons?|friends|guys|log|of\\b|nights?|days?|hours?)(\\p{L}+s(?:\\s+\\p{L}+){0,3})\\s+(?:at\\s+|for\\s+)?#N\\s+each\\b`), (m, n, what, each) => `${what} ${worth(n.toLowerCase()) * num(each)}`)
    .replace(rx(`\\bfor\\s+${COUNT}\\s+(?=₹?\\s*\\d{2})`, 'giu'), '')
    .replace(re('#P[’\']?s?\\s+share\\s+(?:is|was)\\s+#N\\s+(?:out\\s+)?of\\s+#N(.*)$'), '$4 $3, $1 had $2')
    .replace(re('\\b(?:from|on)\\s+my\\s+side\\b'), 'paid by me')
    .replace(re('(?:\\bpaid\\s+)?\\b(?:charged\\s+to|with|using|on|from|by)\\s+#P[’\']?s?\\s+(?:(?:credit|debit)\\s+)?(?:card|side|account|phone)\\b'), 'paid by $1')
    .replace(re('#P\\s+(?:skipped(?:\\s+(?:it|this|that))?|missed(?:\\s+(?:it|this|that))|(?:did\\s*n[o’\']?t|didnt|did\\s+not)\\s+(?:come|join)|(?:was\\s*n[’\']?t|was\\s+not)\\s+(?:there|with\\s+us|hungry))\\b'), ', except $1,')
    .replace(re('#P[’\']s\\s+treat\\b'), (m, a) => { treat = a; return ''; })
    .replace(re('#P\\s+treated\\s+(?:us|everyone|everybody|all)(?:\\s+(?:to|with|for))?\\b'), (m, a) => { treat = a; return ''; });
  text = text.replace(/\bhanded(?:\s+over)?\b/gi, 'gave').replace(/\s+for\s+now\b|\s+as\s+(?:a\s+|an\s+)?(?:part(?:ial)?|advance)\s+payment\b|\s+towards?\s+(?:what\s+\S+\s+owes?|(?:his|her|my|the|their)\s+(?:share|dues?|debt))\b/gi, '')
    .replace(re('\\b(?:part\\s+|partial\\s+)?payment\\s+(?:of\\s+)?#N\\s+from\\s+#P'), 'received $1 from $2');
  text = text.replace(re('\\bhalf\\s+(?:of\\s+)?(?:the\\s+)?#N\\s+(.*?)\\s+(?:is|was)\\s+on\\s+#P'), (m, n, what, p) => `${what} ${num(n)}, ${p} had ${num(n) / 2}`);
  if (!/\b(?:spent|spend|bought|put|kharch\p{L}*)\b/iu.test(text)) text = text.replace(re('\\bon\\s+#P(?=\\s*(?:₹?\\d|$))'), (m, a) => { treat = a; return ''; });
  const I = '(?:i|me)', people1 = [...new Set([...text.matchAll(re('#P'))].map((m) => m[1].toLowerCase()))];
  text = text
    .replace(re('#P\\s+(?:footed|picked\\s+up|got)\\s+the\\s+(?:bill|tab|check)(?:\\s+(?:for|of))?\\b'), '$1 paid for ')
    .replace(re('#P\\s+used\\s+(?:his|her|their)\\s+(?:card|phone|account)(?:\\s+for)?\\b'), '$1 paid for ')
    .replace(re('#P\\s+left\\s+early(?:\\s*,?\\s*(?:so\\s+)?(?:exclude|remove|not|without|skip)\\s+(?:him|her|them))?\\b'), ', except $1,')
    .replace(/\s+(?:my\s+(?:bad|mistake))\s*,?\s+(?=₹?\s*\d)/giu, ', actually ')
    .replace(re(`(${I}|${P})\\s+paid\\s+#N\\s+(?:out\\s+)?of\\s+(?:the\\s+)?#N\\s+(.*?)\\s+and\\s+(${I}|${P})\\s+(?:paid\\s+)?(?:the\\s+)?rest\\b`), '$4 $5, $1 paid $3 and $6 paid the rest')
    // A payer named last must not join the list before it: "without Priya and Deepak, Rahul paid".
    .replace(re('[,.]\\s*#P\\s+paid\\s*$'), ', paid by $1')
    .replace(/\b(?:he|she)\s+paid\b/giu, (m) => (people1.length === 1 ? `, paid by ${people1[0]}` : m))
    .replace(re('^\\s*(?:i\\s+)?(?:got|received|collected)\\s+#N\\s+(?:back\\s+)?from\\s+#P\\s*$'), '$2 returned $1 to me')
    .replace(re('#P\\s+(?:settled|handled|covered|cleared|sorted|took\\s+care\\s+of)\\s+(?=the\\b|it\\b|that\\b|bill\\b)'), '$1 paid for ')
    .replace(re('#P\\s+will\\s+(?:pay|return|give|settle|transfer)\\b(?=[^,.;]*\\b(?:back|later|me)\\b)[^,.;]*'), '') // a promise
    .replace(/\bmere\s+(?:paise|paison|card)\s+se\b/giu, 'paid by me ')
    .replace(re('#P\\s+ke\\s+(?:paise|paison|card)\\s+se\\b'), 'paid by $1 ')
    .replace(/(\d.*?)\s+from\s+me\s*$/iu, '$1 paid by me');
  text = text
    .replace(re('#P\\s+(?:fronted|shelled\\s+out|forked\\s+out|coughed\\s+up|advanced)\\s+(?=₹?\\s*\\d)'), '$1 paid ')
    .replace(/^(.*\d.*?)[\s,.]+i\s+paid\s*$/iu, (m, a) => (/(?:\b(?:and|aur)|&)$/iu.test(a) ? m : `${a}, paid by me`))
    .replace(re('^\\s*#P[’\']s\\s+(?!birthday|party|wedding|farewell|share|card)(\\p{L}+)\\s+(?:was|is|cost)\\s+#N'), '$2 $3 only for $1')
    .replace(re('^\\s*#P\\s+(?:and|aur)\\s+#P\\s+owe\\s+me\\s+#N\\s+each(?:\\s+for\\s+(.*))?$'), (m, a, b, n, what) => `${what || ''} ${2 * num(n)} paid by me, only ${a} and ${b}`)
    .replace(/\bmeri\s+taraf\s+se\b/giu, 'paid by me').replace(re('#P\\s+ki\\s+taraf\\s+se\\b'), 'paid by $1')
    .replace(/\b(room|gate|seat|floor|table|platform)\s+\d{1,2}(?=\s+\p{L}.*\d)/giu, '$1')
    .replace(re('^\\s*(?:mujhe\\s+#P\\s+ko\\s+#N\\s+den[ae]\\b.*|#P\\s+ko\\s+#N\\s+den[ae]\\s+(?:hain?\\s+)?mujhe.*)$'), (m, a, n, b, k) => `i owe ${a || b} ${n || k}`)
    .replace(re('^\\s*(?:main?|me)\\s+aur\\s+#P\\s+ne\\s+#N\\s+k[aei]\\s+(lunch|dinner|breakfast|nashta|khana)\\s+kiya'), '$3 $2 split between me and $1');
  if (!fund) text = text.replace(re('#P\\s+put(?:\\s+in)?\\s+(?=₹?\\s*\\d)'), '$1 paid ');
  if (!taken) text = text.replace(re('(\\d.*?)\\s+from\\s+#P\\s*$'), '$1 paid by $2');
  return treat ? `${text}, paid by ${treat}, only ${treat}` : text;
}

// The many ways people correct themselves, brought down to the few the state machine knows:
// "actually 1500", "remove Priya", "actually Deepak paid", "call it lunch".
export function plainFixes(text) {
  const N = '\\b(\\d+(?:,\\d+)*(?:\\.\\d+)?)(?![,.]?\\d)', W = '(\\p{L}+)', re = (s) => rx(s, 'giu'), thing = (w) => !!CAT_OF[w.toLowerCase()];
  return String(text)
    .replace(/([,.;]\s*)(?:oh\s+no|no\s+wait|oh|wait|arre|ruko|achh?a|i think|my mistake|my bad)\b[\s,]*/giu, '$1actually ')
    .replace(/\b(?:don[’']?t|do not)\s+(?:include|add|count)\b/giu, 'remove')
    .replace(re(`^([^\\d]*)${N}([^\\d]*[,;]\\s*)${N}(?=\\s*(?:tha|hai|tha na)?\\s*(?:[,;.]|$))`), '$1$2$3actually $4') // a bare amount said later
    .replace(/\bname it\b/giu, 'call it')
    .replace(re(`\\b(${W}(?:\\s+(?:and|aur)\\s+${W})?)\\s+were\\s*(?:not|n't)\\s+(?:there|with us|in)\\b`), 'remove $1')
    .replace(re(`\\bit was\\s+${W}\\s+who\\s+paid\\b`), 'actually $1 paid')
    .replace(re(`\\b${W}\\s+(?:was|is)\\s+also\\s+(?:there|with us|in)\\b`), 'add $1')
    .replace(re(`\\bnot\\s+${N}(?:\\s*,\\s*|\\s+)(?:but\\s+|it'?s\\s+|it was\\s+)?${N}(?!\\s*(?:people|persons?|log|ways|pax))`), 'actually $2')
    .replace(re(`(\\D[,.;]\\s*|[,.;]\\s+)${N}\\s+actually(?=\\s*(?:[,.;]|$))`), '$1actually $2')
    .replace(re(`(\\D[,.;]\\s*|[,.;]\\s+)${N}\\s*,?\\s*not\\s+${N}`), '$1actually $2')
    .replace(re(`\\b(?:it was|it is|it's|its|(?:the\\s+)?amount\\s+(?:is|was)|i mean|i meant|(?:it )?should be)\\s+(?=${N})`), 'actually ')
    .replace(re(`\\b(?:change|make|set)\\s+(?:the\\s+)?payer\\s+(?:to\\s+|as\\s+)?`), 'actually paid by ')
    .replace(re(`\\bpayer\\s+(?:is|was)\\s+`), 'actually paid by ')
    .replace(re(`\\b(?:take|leave|keep)\\s+(${W}(?:\\s+(?:and|aur)\\s+${W})?)\\s+out\\b`), 'remove $1')
    .replace(re('\\bleave\\s+out\\b'), 'remove')
    .replace(re(`\\bnot\\s+(?:by\\s+)?${W}\\s*,?\\s*(?:but\\s+)?(?=${W}\\s+(?:paid|ne)\\b|(?:paid\\s+)?by\\b)`), 'actually ')
    .replace(re(`\\b${W}\\s+(?:ne\\s+)?nahi\\s*,?\\s*(?=${W}\\s+ne\\b)`), 'actually ')
    .replace(re(`\\bnot\\s+(?:a\\s+)?${W}\\s*,?\\s*(?:but\\s+)?(?:it was\\s+|it's\\s+|its\\s+)?(?:a\\s+)?${W}`), (m, a, b) => (thing(a) && thing(b) ? `call it ${b}` : m))
    .replace(re(`\\bchange\\s+${W}\\s+to\\s+${W}`), (m, a, b) => (thing(a) ? `call it ${b}` : m))
    .replace(re(`(\\b(?:actually|no|nahi|sorry)\\s*,?|[,.;])\\s*(?:it was|it's|its)\\s+(?:a\\s+|for\\s+)?${W}`), (m, p, a) => (thing(a) ? `${/[,.;]$/.test(p) ? p : ''} call it ${a}` : m));
}

export function parseExpense(text, ctx) {
  const { people, me } = ctx;
  const members = ctx.members?.length ? ctx.members : [me];
  // A promise is not a payment: "I will pay back later".
  text = dashStyle(fromHindi(text)).replace(/[,.;]?\s*(?:\b(?:i|we|he|she|they)\s+will|\b(?:i|we)[’']ll)\s+(?:pay|return|give|settle|clear|transfer)\b[^,.;]*/gi, '');
  text = plainFixes(plainSpeech(plainPeople(plainHinglish(text), people)));
  const norm = normalize(text || '');
  const toks = tokenize(norm, text || '');
  const resolve = makeResolver(people, me, members), toksSaid = toks.map((t) => String(t.v));
  const newNames = new Map(); // lower -> display
  const warnings = [];

  // "both of us", "both of them", "hum dono", "dono", "both" -> one marker, never a person name.
  for (let i = 0; i < toks.length; i++) {
    const v = toks[i].v, n1 = toks[i + 1]?.v, n2 = toks[i + 2]?.v;
    if (v === 'both' && n1 === 'of' && (n2 === 'us' || n2 === 'them' || n2 === 'you')) toks.splice(i, 3, { t: 'w', v: '__both' });
    else if ((v === 'hum' || v === 'ham' || v === 'we') && (n1 === 'dono' || n1 === 'donon' || n1 === 'both')) toks.splice(i, 2, { t: 'w', v: '__both' });
    else if (v === 'both' || v === 'dono' || v === 'donon') toks[i] = { t: 'w', v: '__both' };
  }
  for (let i = 0; i < toks.length; i++) {
    if (toks[i].t !== 'w' || !MEANS.has(toks[i].v)) continue;
    let a = i;
    if (['credit', 'debit', 'google'].includes(toks[a - 1]?.v)) a--;
    const pre = a;
    while (toks[a - 1]?.t === 'w' && MEANS_PRE.has(toks[a - 1].v)) a--;
    if (a < pre || PAY.has(toks[a - 1]?.v)) { toks.splice(a, i - a + 1); i = a - 1; }
  }
  // Pass 1: collapse person spans into single tokens.
  const T = [];
  for (let i = 0; i < toks.length; ) {
    const r = resolve(toks, i);
    if (r) { T.push({ t: 'p', v: r[0], cap: toks[i].cap, src: toks.slice(i, i + r[1]).map((x) => x.v).join(' ') }); i += r[1]; }
    else T.push(toks[i++]);
  }
  const onTop = foldExtras(T, ctx.base);
  // "Rahul booked the hotel", "Priya ordered pizza 900": they paid. "Priya ordered 300" is her share.
  const gotIsPaid = () => T.forEach((t, i) => { if (t.t === 'w' && GOT.has(t.v) && T[i - 1]?.t === 'p' && T[i + 1]?.t !== 'num') t.v = 'paid'; });
  gotIsPaid();

  // Unknown words become new people only in name slots, so "for pizza" stays a description.
  const isNameSlotWord = (i) => {
    const w = T[i];
    if (w?.t !== 'w' || NOT_NAME.has(w.v) || GOT.has(w.v) || (T[i - 1]?.t === 'p' && NOT_NAME.has(T[i - 1].src)) || BACK.has(w.v) || STOP.has(w.v) || CAT_OF[w.v] || PAY.has(w.v) || SPLIT.has(w.v) || WITH.has(w.v) || FOR.has(w.v) || EXCEPT.has(w.v) || ONLY.has(w.v) || EQUAL.has(w.v) || WAYS.has(w.v) || CONSUME.has(w.v) || PRON.has(w.v) || ADD.has(w.v) || REMOVE.has(w.v) || OVERRIDE.has(w.v) || RENAME.has(w.v) || w.v.length < 2 || DAYS.includes(w.v)) return false;
    const prev = T[i - 1], next = T[i + 1];
    const prevV = prev?.v;
    if (prev?.t === 'w' && (prevV === 'by' || prevV === 'between' || prevV === 'among' || prevV === 'amongst' || WITH.has(prevV) || EXCEPT.has(prevV) || ONLY.has(prevV) || ADD.has(prevV) || REMOVE.has(prevV))) return true;
    if (next?.t === 'w' && (next.v === 'bhi' || REMOVE.has(next.v)) && !CAT_OF[w.v]) return true;
    if ((prevV === 'and' || prevV === 'aur' || prevV === ',' || prevV === '&') && T[i - 2]?.t === 'p') return true;
    if (next?.t === 'w' && (next.v === 'ne' || next.v === 'ko') && !CAT_OF[w.v]) return true;
    if (next?.t === 'w' && HINDI_PAY.has(next.v) && i > 0) return false; // "hotel book kiya", "kiraya diya": a payer would carry "ne"
    if (next?.t === 'w' && (PAY.has(next.v) || next.v === 'owes' || next.v === 'owe') && T[i + 2]?.v !== 'by') return w.cap || !CAT_OF[w.v];
    if ((!prev || prevV === ',') && next?.t === 'w' && (GOT.has(next.v) || next.v === 'bought') && T[i + 2]?.t === 'w' && T[i + 2].v !== 'by') return !SOON.has(w.v); // "Amit booked the hotel"
    if (next?.t === 'num' && prev?.t === 'p') return true; // "namit 90 deepak 10"
    if (next?.t === 'num' && (prevV === 'and' || prevV === ',') && T[i - 2]?.t === 'num' && T[i - 3]?.t === 'p') return true;
    if (next?.t === 'pct') return true;
    if (next?.t === 'w' && (next.v === 'and' || next.v === 'aur') && prev?.t === 'w' && (WAYS.has(prevV) || SPLIT.has(prevV) || prevV === 'between' || prevV === 'among')) return true; // "split into 2 people namit and himi"
    if (w.cap && prev && prev.t === 'num' && T[i - 2]?.t === 'p') return true;
    return false;
  };
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < T.length; i++) {
    if (isNameSlotWord(i)) {
      const disp = nameCase(T[i].v);
      newNames.set(T[i].v, disp);
      T[i] = { t: 'p', v: 'new:' + T[i].v, cap: true, src: T[i].v };
    }
  }
  gotIsPaid();
  // A new name found once counts everywhere ("namit and himi ... himi is the name").
  for (let i = 0; i < T.length; i++) if (T[i].t === 'w' && newNames.has(T[i].v)) T[i] = { t: 'p', v: 'new:' + T[i].v, cap: true, src: T[i].v };
  // Pronouns -> the nearest other person mentioned before (or else after) them.
  for (let i = 0; i < T.length; i++) {
    if (T[i].t !== 'w' || !PRON.has(T[i].v)) continue;
    let ref = null;
    for (let j = i - 1; j >= 0 && !ref; j--) if (T[j].t === 'p' && T[j].v !== me && T[j].v !== '*') ref = T[j].v;
    for (let j = i + 1; j < T.length && !ref; j++) if (T[j].t === 'p' && T[j].v !== me && T[j].v !== '*') ref = T[j].v;
    if (ref) T[i] = { t: 'p', v: ref };
  }

  // Debt phrasing: "Rahul owes me 500", "I owe Rahul 200", "lent Rahul 300", "borrowed 300 from Rahul".
  const owIdx = T.findIndex((t) => t.t === 'w' && (t.v === 'owes' || t.v === 'owe'));
  if (owIdx > 0 && T[owIdx - 1].t === 'p' && T[owIdx + 1]?.t === 'p') {
    const debtor = T[owIdx - 1].v, creditor = T[owIdx + 1].v;
    const n = T.slice(owIdx + 2).find((t) => t.t === 'num') || T.slice(0, owIdx).find((t) => t.t === 'num');
    if (n && debtor !== creditor) {
      const amt = Math.round(n.v * 100);
      const desc = descFrom(T.filter((t, i) => i > owIdx + 1));
      return finish({ desc: desc || 'Owed', amount: amt, paid: { [creditor]: amt }, split: { mode: 'exact', parts: { [debtor]: amt } } });
    }
  }
  const lentIdx = T.findIndex((t) => t.t === 'w' && (t.v === 'lent' || t.v === 'borrowed' || t.v === 'udhaar' && !toksSaid.some((v) => /^(chuk\p{L}*|clear|wapas|laut\p{L}*)$/u.test(v)))); // "udhaar chuka diya" ends a loan
  if (lentIdx >= 0) {
    const ps = T.filter((t) => t.t === 'p' && t.v !== me);
    const n = T.find((t) => t.t === 'num');
    const subj = T[lentIdx - 1]?.t === 'p' ? T[lentIdx - 1].v : me;
    if (ps.length && n) {
      const amt = Math.round(n.v * 100);
      const other = ps.find((p) => p.v !== subj)?.v || ps[0].v;
      const lender = T[lentIdx].v === 'lent' ? subj : other;
      const borrower = lender === subj ? other : subj;
      return finish({ desc: descFrom(T.slice(lentIdx + 1)) || 'Loan', amount: amt, paid: { [lender]: amt }, split: { mode: 'exact', parts: { [borrower]: amt } } });
    }
  }

  const back = payback();
  if (back) return finish(back);

  // Pass 2: state machine.
  // "for me and Priya 300", "for Rahul, Deepak and Priya 900": a number after a list is the whole bill.
  const listFor = (j) => { let n = 0; while (T[j]?.t === 'p') { n++; j--; if (T[j]?.v === 'and' || T[j]?.v === 'aur' || T[j]?.v === ',' || T[j]?.v === '&') j--; } return n > 1 && T[j]?.t === 'w' && (FOR.has(T[j].v) || T[j].v === 'between'); };
  let total = null, ways = null, ratio = null, only = false, equal = false, withFlag = false, payNext = null;
  let overrideAt = -9, descOverride = null, both = false, each = false, neSaid = false, ate = false;
  const rest = T.some((t) => t.t === 'w' && REST.has(t.v)), nums = T.filter((t) => t.t === 'num').length;
  // A later "Deepak paid" after a full answer replaces the first payer; "Rahul paid 600, Priya paid 400" adds up.
  const saidAgain = (i) => { if (total != null && payers.length && payers.every((p) => p.amt == null || p.amt === total) && T.slice(Math.max(0, i - 3), i + 1).some((t) => t.t === 'sep')) payers.length = 0; };
  // "Priya ne ..." did something. Eating is her share, anything else is paying.
  const nePays = (i) => {
    let ate = false;
    for (let j = i + 2; j < T.length && T[j].t !== 'sep' && T[j + 1]?.v !== 'ne'; j++) {
      if (T[j].t !== 'w') continue;
      if (PAY.has(T[j].v)) return true;
      if (/^(kha+y[ai]|piya|pi|ate|had|nahi|not)$/.test(T[j].v)) ate = true;
    }
    return !ate;
  };
  const added = [];
  let mode = 'n';
  const payers = []; // {id, amt|null}
  const owed = [];   // {id, amt|null, pct|null}
  const pending = [];
  const excluded = new Set();
  const descToks = [];
  let lastP = null; // {id, role}
  const findPayer = (id) => payers.find((x) => x.id === id);
  const findOwed = (id) => owed.find((x) => x.id === id);
  const addPayer = (id) => { if (!findPayer(id)) payers.push({ id, amt: null }); return findPayer(id); };
  const addOwed = (id) => { if (!findOwed(id)) owed.push({ id, amt: null, pct: null }); return findOwed(id); };

  for (let i = 0; i < T.length; i++) {
    const t = T[i], prev = T[i - 1], next = T[i + 1];
    if (t.t === 'p') {
      const n1 = next?.t === 'w' ? next.v : '', n2 = T[i + 2]?.t === 'w' ? T[i + 2].v : '';
      if (CONSUME.has(n1) && T[i + 2]?.t === 'num') {
        // "Priya had 300", "himi ate 800"
        const o = addOwed(t.v); o.amt = Math.round(T[i + 2].v * 100); ate = total != null && !withFlag && !only; lastP = null; i += 2; continue;
      }
      const notNext = n1 === 'not' && T[/^(for|with)$/.test(T[i + 2]?.v) ? i + 3 : i + 2]?.t === 'p'; // "everyone not Rahul" is about Rahul
      if (REMOVE.has(n1) || n1 === 'nahi' || (n1 === 'not' && !notNext) || n1 === 'mat' || (n1 === 'ko' && REMOVE.has(n2))) {
        excluded.add(t.v); const k = pending.indexOf(t.v); if (k >= 0) pending.splice(k, 1);
        const o = owed.findIndex((x) => x.id === t.v); if (o >= 0) owed.splice(o, 1);
        lastP = null; i += n1 === 'ko' ? 2 : 1; continue;
      }
      if (OCCASION.has(n1) || (['ka', 'ki', 'ke'].includes(n1) && OCCASION.has(n2))) { lastP = null; continue; } // "Deepak's birthday cake" names the reason, not who shares it
      if (['ka', 'ki'].includes(n1) && CAT_OF[n2] && t.v !== '*') { pending.splice(0).forEach(addOwed); addOwed(t.v); lastP = null; i++; continue; } // "Deepak aur Rahul ka khana"
      if (n1 === 'ko' && (EXCEPT.has(n2) || n2 === 'mat' || n2 === 'nahi')) { excluded.add(t.v); lastP = null; i += 2; if (T[i + 1]?.t === 'w' && (ADD.has(T[i + 1].v) || PAY.has(T[i + 1].v))) i++; continue; }
      if ((n1 === 'ne' && n2 === 'nahi') || ((n1 === 'was' || n1 === 'is') && n2 === 'not') || n1 === 'wasnt' || n1 === 'isnt' || (n1 === 'did' && n2 === 'not') || n1 === 'didnt') {
        // "Priya did not eat", "Priya ne nahi khaya"
        excluded.add(t.v); lastP = null; mode = 'n'; i += n1.endsWith('nt') ? 1 : 2; if (T[i + 1]?.t === 'w' && !PAY.has(T[i + 1].v)) i++; continue;
      }
      if (n1 === 'ne' && t.v !== '*' && nePays(i)) {
        if (i - overrideAt <= 4) payers.length = 0;
        if (T[i + 2]?.t !== 'num') saidAgain(i);
        // "Rahul aur Deepak ne diye": both paid
        for (let k = i; ['aur', 'and', '&'].includes(T[k - 1]?.v) && T[k - 2]?.t === 'p' && pending.includes(T[k - 2].v); k -= 2) { addPayer(T[k - 2].v); pending.splice(pending.indexOf(T[k - 2].v), 1); }
        const p = addPayer(t.v); neSaid = true; mode = 'n'; lastP = { id: t.v, role: 'pay' }; i++;
        if (T[i + 1]?.t === 'num' && nums > 1) { p.amt = Math.round(T[i + 1].v * 100); i++; }
        continue;
      }
      if (n1 === 'bhi' || n1 === 'also') { added.push(t.v); lastP = null; i++; continue; }
      if (n1 === 'ko' || n1 === 'liye' || (n1 === 'ke' && n2 === 'liye')) {
        addOwed(t.v); only = true; lastP = null; i += n1 === 'ke' ? 2 : 1; continue;
      }
      if (mode === 'pay') { const p = addPayer(t.v); if (payNext != null) { p.amt = payNext; payNext = null; } lastP = { id: t.v, role: 'pay' }; }
      else if (mode === 'ex') { excluded.add(t.v); const o = owed.findIndex((x) => x.id === t.v); if (o >= 0) owed.splice(o, 1); lastP = null; }
      else if (mode === 'add') { added.push(t.v); excluded.delete(t.v); lastP = null; }
      else if (mode === 'owe') { addOwed(t.v); lastP = { id: t.v, role: 'owe' }; }
      else { pending.push(t.v); lastP = { id: t.v, role: 'n' }; }
      continue;
    }
    if (t.t === 'num') {
      const n = Math.round(t.v * 100);
      if (next?.t === 'w' && WAYS.has(next.v)) { ways = t.v; i++; continue; }
      if (total != null && overrideAt >= 0 && i === overrideAt + 1) { for (const p of payers) if (p.amt === total) p.amt = null; total = n; continue; } // "actually 1500 paid by Rahul"
      if (nums === 1 && (next?.v === 'each' || next?.v === 'apiece' || (next?.v === 'per' && ['person', 'head'].includes(T[i + 2]?.v)))) { each = true; total = n; i += next.v === 'per' ? 2 : 1; continue; }
      if (nums === 1 && (withFlag || listFor(i - 1)) && prev?.t === 'p' && lastP?.role === 'owe') { total = n; lastP = null; mode = 'n'; continue; } // "dinner with Priya 900"
      {
        // "1500 by me", "800 eaten by her": amount, optional verb, "by", person
        let j = i + 1, consume = false;
        if (T[j]?.t === 'w' && CONSUME.has(T[j].v)) { consume = true; j++; }
        if (total != null && T[j]?.t === 'w' && T[j].v === 'by' && T[j + 1]?.t === 'p') {
          const id = T[j + 1].v;
          if (consume || mode !== 'pay') { const o = addOwed(id); o.amt = n; const k = pending.indexOf(id); if (k >= 0) pending.splice(k, 1); }
          else addPayer(id).amt = n;
          i = j + 1; continue;
        }
      }
      if (prev?.t === 'p' && lastP && next?.t === 'w' && PAY.has(next.v)) {
        // "maine 500 diye", "Rahul 300 paid": the amount is what they paid
        const k = pending.indexOf(lastP.id); if (k >= 0) pending.splice(k, 1);
        addPayer(lastP.id).amt = n; lastP = { id: lastP.id, role: 'pay' }; i++; continue;
      }
      if (prev?.t === 'p' && lastP) {
        if (lastP.role === 'pay') { findPayer(lastP.id).amt = n; if (!(mode === 'pay' && ['and', 'aur'].includes(next?.v) && T[i + 2]?.t === 'p' && T[i + 3]?.t === 'num')) mode = 'n'; }
        else { const o = addOwed(lastP.id); o.amt = n; const k = pending.indexOf(lastP.id); if (k >= 0) pending.splice(k, 1); }
        continue;
      }
      if (next?.t === 'w' && PAY.has(next.v) && total != null) { payNext = n; continue; }
      if (next?.t === 'p' && total != null) {
        // "90 namit 10 deepak": number belongs to the following person.
        const id = next.v;
        if (mode === 'pay') { addPayer(id).amt = n; } else { addOwed(id).amt = n; }
        lastP = null; i++; continue;
      }
      if (total != null && i - overrideAt <= 4 && !(next?.t === 'w' && (next.v === 'by' || PAY.has(next.v)))) {
        for (const p of payers) if (p.amt === total) p.amt = null;
        total = n; overrideAt = -9; continue;
      }
      if (total == null) { total = n; continue; }
      if (payNext == null && mode === 'pay') { payNext = n; continue; }
      warnings.push('Ignored extra number ' + t.v);
      continue;
    }
    if (t.t === 'pct') {
      let id = prev?.t === 'p' ? prev.v : next?.t === 'p' ? next.v : null;
      if (id) { const o = addOwed(id); o.pct = t.v; const k = pending.indexOf(id); if (k >= 0) pending.splice(k, 1); if (next?.t === 'p' && prev?.t !== 'p') i++; }
      continue;
    }
    if (t.t === 'ratio') { ratio = t.v; equal = false; continue; }
    if (t.t === 'date' || t.t === 'sep') { if (t.t === 'sep' && (mode === 'pay' || (t.v !== ',' && t.v !== '&' && t.v !== '+'))) mode = 'n'; continue; }
    const w = t.v;
    if (PAY.has(w)) {
      if (HINDI_PAY.has(w) && !pending.length && next?.t === 'p' && T[i + 2]?.v === 'ne') continue; // "50 diye Rahul ne": the payer comes after
      if (neSaid && HINDI_PAY.has(w)) { neSaid = false; mode = 'n'; continue; }
      const group = pending.length > 1; // "Rahul and Priya paid 1000": together
      if (i - overrideAt <= 4) payers.length = 0; // "no, Deepak paid", "actually paid by Rahul"
      if (next?.t !== 'num' && T[i + 2]?.t !== 'num' && T[i + 3]?.t !== 'num') saidAgain(i);
      if (next?.t === 'w' && next.v === 'by') { mode = 'pay'; i++; continue; }
      if (pending.length) { pending.splice(0).forEach((id) => { addPayer(id); lastP = { id, role: 'pay' }; }); }
      else if (prev?.t === 'p' && lastP) { addPayer(lastP.id); }
      else addPayer(me);
      // "X paid 300" -> amount follows
      if (next?.t === 'num' && lastP && !group) { lastP = { id: lastP.id, role: 'pay' }; findPayer(lastP.id).amt = Math.round(next.v * 100); i++; if (total == null && payers.length === 1) {/* total derived later */} }
      mode = 'n';
      continue;
    }
    if (w === '__both') { both = true; if (mode !== 'pay') mode = 'owe'; continue; }
    if (w === 'by' && (next?.t === 'p' || next?.v === '__both')) {
      // "shared by", "split by", "eaten by", "used by" name who owes; plain "by Rahul" names the payer.
      const pv = prev?.t === 'w' ? prev.v : '';
      if (i - overrideAt <= 4) payers.length = 0;
      if (SPLIT.has(pv) || CONSUME.has(pv) || WITH.has(pv) || pv === 'used') mode = 'owe';
      else mode = 'pay';
      continue;
    }
    if (SPLIT.has(w)) { mode = 'owe'; if (pending.length) { /* "me and rahul split", "mere aur Deepak ke beech" */ pending.splice(0).forEach(addOwed); } continue; }
    if (WITH.has(w)) { mode = 'owe'; withFlag = true; continue; }
    if (FOR.has(w)) { if (next?.t === 'p') mode = 'owe'; else descToks.push(t); continue; }
    if (EXCEPT.has(w) || REMOVE.has(w)) { mode = 'ex'; continue; }
    if (ADD.has(w)) { mode = 'add'; continue; }
    if (w === 'instead' && lastP?.role === 'pay') { const keep = lastP.id; payers.splice(0, payers.length, ...payers.filter((p) => p.id === keep)); continue; }
    if (OVERRIDE.has(w)) { overrideAt = i; continue; }
    if (RENAME.has(w)) {
      // "call it dinner", "rename to team lunch"
      let j = i + 1;
      while (T[j]?.t === 'w' && (T[j].v === 'it' || T[j].v === 'to' || T[j].v === 'as' || T[j].v === 'this')) j++;
      const words = [];
      while (T[j]?.t === 'w' && !PAY.has(T[j].v) && !SPLIT.has(T[j].v) && !WITH.has(T[j].v)) words.push(T[j++].v);
      if (words.length) { descOverride = words.join(' '); i = j - 1; }
      continue;
    }
    if (ONLY.has(w)) {
      only = true;
      if (prev?.t === 'p') { const k = pending.indexOf(prev.v); if (k >= 0) pending.splice(k, 1); addOwed(prev.v); }
      else mode = 'owe';
      continue;
    }
    if (EQUAL.has(w) && rest) continue; // "Rahul 300, rest equally"
    if (EQUAL.has(w)) { equal = true; ratio = null; continue; }
    if (w === 'and' || w === 'aur') continue;
    descToks.push(t);
  }

  // Payers
  const payerExplicit = payers.length > 0;
  if (!payers.length) {
    // "Deepak 500 dinner": a lone pending person before a number reads naturally as the payer only
    // when they said "paid"; otherwise default payer is me.
    addPayer(ctx.defaultPayer || me);
  }
  const star = payers.findIndex((p) => p.id === '*');
  if (star >= 0) payers.splice(star, 1, ...members.filter((m) => !findPayer(m)).map((id) => ({ id, amt: null })));
  const knownPaid = payers.reduce((s, p) => s + (p.amt || 0), 0);
  if (total == null) {
    total = knownPaid || owed.reduce((s, o) => s + (o.amt || 0), 0) || null;
  }
  if (total != null) {
    const noAmt = payers.filter((p) => p.amt == null);
    if (noAmt.length) {
      const rest = Math.max(0, total - knownPaid);
      const al = allocate(rest, Object.fromEntries(noAmt.map((p) => [p.id, 1])));
      noAmt.forEach((p) => (p.amt = al[p.id] || 0));
    }
  }
  const paid = {};
  payers.forEach((p) => { if (p.amt) paid[p.id] = (paid[p.id] || 0) + p.amt; });
  if (total != null) {
    const ps = Object.values(paid).reduce((s, v) => s + v, 0);
    if (ps !== total) warnings.push(`Paid adds up to ${ps / 100}, total is ${total / 100}`);
  }

  // Participants. Whoever was said to have paid is part of "everyone", also when they are new to the group.
  const group = [...members, ...(payerExplicit ? payers.map((p) => p.id).filter((id) => !members.includes(id)) : [])];
  pending.forEach(addOwed);
  const expand = (ids) => ids.flatMap((id) => (id === '*' ? group : [id]));
  if (owed.some((o) => o.id === '*')) {
    const star = owed.findIndex((o) => o.id === '*');
    owed.splice(star, 1, ...group.filter((m) => !findOwed(m)).map((id) => ({ id, amt: null, pct: null })));
  }
  for (const id of expand([...excluded])) excluded.add(id);
  const hasOwedInfo = owed.length > 0;
  if ((withFlag || (pending.length && !only && !owed.some((o) => o.amt != null || o.pct != null))) && !only) payers.forEach((p) => { if (!findOwed(p.id)) owed.push({ id: p.id, amt: null, pct: null }); });
  // "Lunch with Rahul, paid by Rahul": the one speaking was there too.
  if (withFlag && !only && !findOwed(me) && T.some((t, i) => t.t === 'w' && WITH.has(t.v) && T[i + 1]?.t === 'p' && findPayer(T[i + 1].v))) owed.push({ id: me, amt: null, pct: null });
  let partIds = owed.map((o) => o.id).filter((id) => !excluded.has(id));

  const peopleExplicit = hasOwedInfo || !!ways || excluded.size > 0 || !!ratio || added.length > 0 || both;
  if (!hasOwedInfo) {
    if (ways) {
      if (members.length === ways) partIds = members.slice();
      else if (group.length === ways) partIds = group.slice();
      else if (ratio && payers.length === ratio.length) partIds = payers.map((p) => p.id);
      else {
        partIds = members.slice(0, ways);
        warnings.push(`Split ${ways} ways but group has ${members.length}: pick who`);
      }
    } else if (ratio && payers.length === ratio.length && payers.length > 1) partIds = payers.map((p) => p.id);
    else partIds = group.filter((m) => !excluded.has(m));
  }
  if (both) {
    const named = owed.map((o) => o.id).filter((id) => id !== '*');
    if (named.length >= 2) partIds = named;
    else {
      const other = [...named, ...payers.map((p) => p.id), ...T.filter((t) => t.t === 'p').map((t) => t.v)].find((id) => id !== me && id !== '*');
      partIds = other ? [me, other] : [me];
    }
  }
  for (const id of added) if (!partIds.includes(id) && !excluded.has(id)) partIds.push(id);
  partIds = partIds.filter((id) => !excluded.has(id));
  if (!partIds.length) partIds = [me];
  if ((rest || ate) && owed.some((o) => o.amt != null) && owed.every((o) => o.amt != null) && total > owed.reduce((s, o) => s + o.amt, 0)) partIds = [...new Set([...partIds, ...group.filter((m) => !excluded.has(m))])];
  if (each && total) {
    const k = payers.length > 1 ? payers.length : partIds.length;
    total *= k;
    for (const id in paid) paid[id] *= k;
  }

  let split;
  const exacts = owed.filter((o) => o.amt != null && partIds.includes(o.id));
  const pcts = owed.filter((o) => o.pct != null && partIds.includes(o.id));
  if (ratio && ratio.length === partIds.length) {
    split = { mode: ratio.reduce((a, b) => a + b, 0) === 100 ? 'percent' : 'shares', parts: Object.fromEntries(partIds.map((id, k) => [id, ratio[k]])) };
  } else if (pcts.length) {
    const used = pcts.reduce((s, o) => s + o.pct, 0);
    const others = partIds.filter((id) => !pcts.find((o) => o.id === id));
    const parts = Object.fromEntries(pcts.map((o) => [o.id, o.pct]));
    others.forEach((id) => (parts[id] = Math.max(0, 100 - used) / others.length));
    split = { mode: 'percent', parts };
    if (Math.abs(Object.values(parts).reduce((a, b) => a + b, 0) - 100) > 0.01) warnings.push('Percentages do not add up to 100');
  } else if (exacts.length && !equal && exacts.length === partIds.length && total != null && total !== 10000 && exacts.reduce((s, o) => s + o.amt, 0) === 10000) {
    // "90 namit 10 deepak" on a ₹1000 bill: the numbers add to 100, so they are percentages.
    split = { mode: 'percent', parts: Object.fromEntries(exacts.map((o) => [o.id, o.amt / 100])) };
  } else if (exacts.length && !equal) {
    const used = exacts.reduce((s, o) => s + o.amt, 0);
    const others = partIds.filter((id) => !exacts.find((o) => o.id === id));
    const parts = Object.fromEntries(exacts.map((o) => [o.id, o.amt]));
    if (total != null && others.length) Object.assign(parts, allocate(Math.max(0, total - used), Object.fromEntries(others.map((id) => [id, ctx.weights?.[id] || 1]))));
    split = { mode: 'exact', parts };
    if (total != null && Object.values(parts).reduce((a, b) => a + b, 0) !== total) warnings.push('Split shares do not add up to the total');
  } else {
    split = { mode: 'equal', parts: Object.fromEntries(partIds.map((id) => [id, ctx.weights?.[id] || 1])) };
  }
  if (ratio && split.mode !== 'percent' && split.mode !== 'shares') warnings.push(`Ratio ${ratio.join(':')} needs ${ratio.length} people`);

  const splitExplicit = !!(equal || ratio || pcts.length || exacts.length || ways || only);
  return finish({ desc: descOverride ? cap1(descOverride) : descFrom(descToks.some((t) => CAT_OF[t.v]) ? descToks.filter((t) => !GOT.has(t.v)) : descToks), amount: total, paid, split, meta: { payers: [...new Set(payers.map((p) => p.id))].filter((id) => id !== '*'), payer: payerExplicit, people: peopleExplicit, split: splitExplicit } });

  // Who gave and who got it are both said: "Priya paid Deepak 2500", "Deepak gave 500 to me", "maine Deepak ko 3000 diye".
  function handed() {
    const w = (i, ...v) => T[i]?.t === 'w' && v.includes(T[i].v), is = (i) => T[i]?.t === 'p' && T[i].v !== '*';
    const last = T.length - 1, gives = T.findIndex((t, i) => i && is(i - 1) && w(i, 'gave', 'paid'));
    if (gives > 0) return (is(gives + 1) && T[gives + 1].v !== T[gives - 1].v) || (T[gives + 1]?.t === 'num' && w(gives + 2, 'to') && is(gives + 3));
    return w(last, 'diye', 'diya', 'di') && T.some((t, i) => is(i) && w(i + 1, 'ko')) && T.some((t, i) => is(i) && (w(i + 1, 'ne') || t.src === 'maine'));
  }
  // One amount, two people and nothing else said: money going back, not something bought.
  function payback() {
    const back = T.some((t) => t.t === 'w' && BACK.has(t.v)), moved = !back && (toksSaid.some((v) => MOVED.has(v)) || /\bgave\s+me\b|\bmujhe\b.*\bdiy[ae]\b/.test(toksSaid.join(' ')));
    if (!(back || moved || handed()) || T.filter((t) => t.t === 'num').length !== 1 || T.some((t) => t.t === 'pct' || t.t === 'ratio')) return null;
    const words = T.filter((t) => t.t === 'w');
    if (words.some((t) => !BACK.has(t.v) && !BACK_FILL.has(t.v) && !STOP.has(t.v) && !PAY.has(t.v) && !WITH.has(t.v) && !DAYS.includes(t.v) && !MOVED.has(t.v) && !MOVED_FILL.has(t.v) && !PRON.has(t.v))) return null;
    const at = T.map((t, i) => ({ ...t, i })).filter((t) => t.t === 'p'), others = [...new Set(at.map((t) => t.v))].filter((id) => id !== me);
    if (others.includes('*') || !others.length || others.length > 2 || (others.length === 2 && at.some((t) => t.v === me))) return null;
    const [a, b] = others.length === 2 ? others : [me, others[0]], other = (id) => (id === a ? b : a);
    const near = (t, k) => (T[t.i + k]?.t === 'w' ? T[t.i + k].v : '');
    if (moved && others.length < 2 && !at.some((t) => t.v === me || ['from', 'to', 'sent', 'send', 'transferred'].includes(near(t, -1)) || ['se', 'ko', 'k'].includes(near(t, 1)))) return null;
    let from = null;
    for (const t of at) { // "from Priya", "by Priya", "Priya ne", "Priya se" / "to Priya", "Priya ko"
      if (['from', 'by'].includes(near(t, -1)) || ['ne', 'se'].includes(near(t, 1))) from ??= t.v;
      else if (near(t, -1) === 'to' || near(t, 1) === 'ko') from ??= other(t.v);
    }
    for (const t of at) if (t.v === me) from ??= ['i', 'maine', 'main'].includes(t.src) ? me : ['me', 'mujhe', 'mujh'].includes(t.src) ? other(me) : null;
    const verb = T.findIndex((t) => t.t === 'w' && (BACK.has(t.v) || PAY.has(t.v)));
    if (at[0].i < verb) from ??= at[0].v;
    // "settled 400 with Priya" does not say who paid: it was whoever owed.
    from ??= a === me && ['settled', 'settle', 'cleared'].includes(T[verb]?.v) && ctx.owes?.(b) ? b : a;
    const amt = Math.round(T.find((t) => t.t === 'num').v * 100);
    return { kind: 'settle', desc: 'Settlement', amount: amt, paid: { [from]: amt }, split: { mode: 'exact', parts: { [other(from)]: amt } } };
  }
  // Hindi words change their ending before ka, ke and pe; as a name they read better in their own form.
  function descFrom(ts) {
    const words = ts.filter((t) => t.t === 'w' && !STOP.has(t.v) && !VERB_END.has(t.v) && !OVERRIDE.has(t.v) && !ADD.has(t.v) && !REMOVE.has(t.v) && t.v !== 'bhi' && !RENAME.has(t.v) && !WAYS.has(t.v) && !CONSUME.has(t.v) && !PRON.has(t.v) && !PAY.has(t.v) && !SPLIT.has(t.v) && !WITH.has(t.v) && !FOR.has(t.v) && !EQUAL.has(t.v) && !DAYS.includes(t.v) && t.v !== 'kal').map((t) => OWN_FORM[t.v] || t.v), named = words.filter((w) => !SPENT.has(w));
    if (named.length) words.splice(0, words.length, ...named);
    return words.length ? cap1(words.join(' ')) : '';
  }
  // Each person exactly as the words were heard, so a misheard name can be fixed at the source.
  function heardList() {
    const seen = new Set(), out = [];
    for (const t of T) {
      if (t.t !== 'p' || !t.src || t.v === '*' || ME.has(t.src) || ALL.has(t.src) || PRON.has(t.src)) continue;
      const k = t.v + '|' + t.src;
      if (!seen.has(k)) { seen.add(k); out.push({ id: t.v, word: t.src }); }
    }
    return out;
  }
  function finish(d) {
    const descWords = (d.desc || '').toLowerCase().split(/\s+/);
    const category = descWords.map((w) => CAT_OF[w] || CAT_OF[w.replace(/s$/, '')]).find(Boolean) || 'general';
    if (d.amount == null) warnings.push('How much? Add an amount');
    // Only surface new names that ended up used.
    const used = new Set([...Object.keys(d.paid), ...Object.keys(d.split.parts)]);
    const nn = [...newNames.entries()].filter(([k]) => used.has('new:' + k)).map(([k, v]) => ({ id: 'new:' + k, name: v }));
    const fallback = toks.some((t) => t.v === 'bill') ? 'Bill' : category !== 'general' ? cap1(category) : 'Expense';
    // Per-field state for the live checklist: ok = said, assumed = default, missing / bad = needs attention.
    const m = d.meta || { payer: true, people: true, split: true };
    const sum = (o) => Object.values(o || {}).reduce((a, b) => a + (+b || 0), 0);
    const owedSum = d.amount != null ? sum(computeOwed(d.amount, d.split)) : 0;
    const pctBad = d.split.mode === 'percent' && Math.abs(sum(d.split.parts) - 100) > 0.01;
    const slots = {
      what: d.desc ? 'ok' : 'assumed',
      amount: d.amount != null ? 'ok' : 'missing',
      paid: d.amount != null && sum(d.paid) !== d.amount ? 'bad' : m.payer ? 'ok' : 'assumed',
      who: m.people ? 'ok' : 'assumed',
      split: (d.amount != null && owedSum !== d.amount) || pctBad ? 'bad' : m.split ? 'ok' : 'assumed',
      when: toks.some((t) => t.t === 'date' || t.v === 'yesterday' || t.v === 'kal' || DAYS.includes(t.v)) ? 'ok' : null,
    };
    // "monthly", "every month", "har mahine", "weekly", "har hafte"
    const low = ' ' + (text || '').toLowerCase() + ' ';
    const repeat = /\b(monthly|every month|each month|per month|har mahin[ae]|mahine ka|har month)\b/.test(low) ? 'month' : /\b(weekly|every week|each week|har hafte|har week)\b/.test(low) ? 'week' : null;
    const { meta, ...rest } = d;
    return { ...rest, desc: d.desc || fallback, category, date: parseDate(toks, ctx.now || Date.now()).getTime(), newNames: nn, warnings, slots, repeat, onTop, payers: m.payers || [], heard: heardList() };
  }
}

/** People mentioned anywhere in text (ids; "everyone" expands to members). */
export function findPeople(text, people, me, members = []) {
  text = fromHindi(text);
  const toks = tokenize(normalize(text), text);
  const resolve = makeResolver(people, me, members);
  const out = [];
  for (let i = 0; i < toks.length; ) {
    const r = resolve(toks, i);
    if (r) { r[0] === '*' ? out.push(...members) : out.push(r[0]); i += r[1]; } else i++;
  }
  return [...new Set(out)];
}

const BILL_PAY = new Set(['paid', 'pay', 'pays', 'payed', 'gave', 'diya', 'diye', 'chukaya', 'chukaye', 'bhara', 'bhare']);
const BILL_REST = new Set(['rest', 'remaining', 'baaki', 'baki', 'else', 'others', 'everything']);
const BILL_NOT = new Set(['not', 'no', 'nahi', 'nahin', 'didnt', 'dont', 'doesnt', 'without', 'except', 'excluding', 'exclude', 'minus', 'remove', 'hatao', 'chhodke', 'chodke']);
const BILL_FILL = new Set(['had', 'ate', 'took', 'got', 'drank', 'ordered', 'item', 'items', 'plus', 'tip', 'bill']);

/**
 * What was said about an itemised bill: "pizza Deepak beer me and Rahul rest everyone", "no beer for Priya".
 * Speech has no commas, so people and items are paired by the order they come in.
 * Returns the items (those nobody mentions keep their `who`) and `rest`, the words meant for the
 * expense itself: "paid by Rahul", "plus 50 tip".
 */
export function billWords(text, items, ctx) {
  const out = items.map((it) => ({ ...it, who: [...it.who] })), assigned = new Set(), rest = [];
  const resolve = makeResolver(ctx.people, ctx.me, ctx.members), names = out.map((it) => it.name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));
  const find = (ok) => names.flatMap((ws, i) => (ws.some(ok) ? [i] : []));
  const put = (i, who) => { const w = [...new Set(who)]; if (w.length) { out[i].who = w; out[i].set = true; } };
  const drop = (i, ids) => put(i, out[i].who.filter((x) => !ids.includes(x)));
  // "beer Priya ko chhod ke sabne pi": everyone except Priya.
  const said = fromHindi(text).replace(/\b(?:(\p{L}+(?:\s+(?:aur|and)\s+\p{L}+)?)\s+(?:k[oe]\s+(?:bina|alawa|siway?)|ko\s+chh?od\s*(?:kar|ke|k))|(?:mere|hamare)\s+(?:bina|alawa|siway?))\b(?:\s+(?:sab\p{L}*|baa?ki)(?:\s+log\p{L}*)?)?/giu, (m, a) => `everyone except ${a || 'me'}`)
    .replace(/\b(?:na|neither)\s+(\p{L}[^,;]*?)\s+(?:na|nor)\s+(?=\p{L})/giu, 'nahi $1 ') // "na paneer khaya na beer pi"
    .replace(/\bhum\s+(?:dono|teeno)n?\s+(?:k[aei]|ne)\s+(?=(?:mer[aei]|main?)\b)/giu, '');
  for (const clause of said.split(/[,;\n]+/).map((c) => c.trim()).filter(Boolean)) {
    const toks = tokenize(normalize(clause), clause), seq = [];
    for (let i = 0; i < toks.length; ) {
      const { t, v } = toks[i], plain = t === 'w' && v.length > 2 && !STOP.has(v) && !BILL_FILL.has(v) && !BILL_PAY.has(v) && !BILL_NOT.has(v) && !BILL_REST.has(v) && !ALL.has(v) && !ME.has(v) && !ONLY.has(v);
      const exact = plain ? find((w) => w === v) : [], who = exact.length ? null : resolve(toks, i);
      const near = exact.length || who || !plain ? exact : find((w) => w.startsWith(v) || phon(w) === phon(v) || (v.length > 3 && (w.includes(v) || (w.length > 3 && (w.startsWith(v.slice(0, 4)) || v.startsWith(w.slice(0, 4)))))));
      if (who) { seq.push({ k: 'P', ids: who[0] === '*' ? ctx.members : [who[0]], v: toks.slice(i, i + who[1]).map((x) => x.v).join(' ') }); i += who[1]; continue; }
      seq.push({ k: near.length ? 'I' : t === 'num' ? 'num' : t !== 'w' ? 'sep' : BILL_REST.has(v) ? 'R' : BILL_NOT.has(v) ? 'N' : BILL_PAY.has(v) ? 'PAY' : ONLY.has(v) ? 'ONLY' : 'w', at: near, v: String(v) });
      i++;
    }
    const has = (k) => seq.some((x) => x.k === k), all = seq.filter((x) => x.k === 'P').flatMap((x) => x.ids);
    if (!has('I') && !has('R')) {
      if (!all.length || has('PAY') || has('num') || !(has('N') || has('ONLY'))) rest.push(clause);
      else out.forEach((_, i) => (has('N') ? drop(i, all) : put(i, all)));
      continue;
    }
    // Who paid goes to the expense: "beer me and Rahul paid by Rahul", "Deepak paid paneer Priya".
    const link = (x) => x && (x.k === 'sep' || ['and', 'aur', 'ne'].includes(x.v));
    for (let i; (i = seq.findIndex((x) => x.k === 'PAY')) >= 0; ) {
      let a = i, z = i;
      if (seq[i + 1]?.v === 'by') { z++; while (seq[z + 1]?.k === 'P' || (link(seq[z + 1]) && seq[z + 2]?.k === 'P')) z++; }
      else while (seq[a - 1]?.k === 'P' || (link(seq[a - 1]) && seq[a - 2]?.k === 'P')) a--;
      rest.push(seq.splice(a, z - a + 1).map((x) => x.v).join(' '));
    }
    // One part per pairing. Whichever comes first, a person or an item, starts each part.
    const isItem = (x) => x.k === 'I' || x.k === 'R', core = seq.filter((x) => isItem(x) || x.k === 'P' || x.k === 'N' || x.k === 'ONLY');
    const lead = core.find((x) => isItem(x) || x.k === 'P'), parts = [[]];
    for (const [i, x] of core.entries()) {
      const cur = parts[parts.length - 1], full = cur.some(isItem) && cur.some((y) => y.k === 'P');
      const starts = (y) => y && (isItem(lead) ? isItem(y) : y.k === 'P');
      const listed = x.k === 'P' && cur[cur.length - 1]?.k === 'N'; // "beer everyone except Priya"
      if (full && !listed && (starts(x) || (x.k === 'R' && core[i + 1]?.k === 'P') || (['no', 'only', 'sirf'].includes(x.v) && starts(core[i + 1])))) parts.push([x]);
      else cur.push(x);
    }
    for (const part of parts) {
      const n = part.findIndex((x) => x.k === 'N'), firstItem = part.findIndex(isItem), lastP = part.map((x) => x.k).lastIndexOf('P'), only = part.findIndex((x) => x.k === 'ONLY');
      const ids = (xs) => xs.filter((x) => x.k === 'P').flatMap((x) => x.ids), who = ids(part);
      if (!who.length || firstItem < 0) continue;
      const named = [...new Set(part.flatMap((x) => (x.k === 'I' ? x.at : x.k === 'R' ? out.map((_, i) => i).filter((i) => !assigned.has(i)) : [])))];
      const before = n < 0 ? who : ids(part.slice(0, n)), after = n < 0 ? [] : ids(part.slice(n));
      if (n < 0 && only > lastP && only < firstItem) { // "Priya only had naan"
        out.forEach((_, i) => (named.includes(i) ? put(i, [...out[i].who, ...who]) : drop(i, who)));
      } else for (const i of named) {
        if (n < 0) put(i, who);
        else if (before.length && after.length) put(i, before.filter((x) => !after.includes(x)));
        else drop(i, who);
      }
      named.forEach((i) => assigned.add(i));
    }
  }
  return { items: out, rest: rest.join(', ') };
}
export const assignItems = (text, items, ctx) => billWords(text, items, ctx).items;

/** Replace a whole word (any case) in the user's sentence. */
export function renameInText(text, from, to) {
  const esc = from.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  return String(text).replace(new RegExp(`(^|[^\\p{L}\\p{N}_])${esc}(?=$|[^\\p{L}\\p{N}_])`, 'giu'), (_, pre) => pre + to);
}

/** "rename Hemi to Himi", "change Dipak to Deepak", "not Hemi, it's Himi" -> {from, to} */
export function parseRename(t) {
  let m = String(t).match(/\b(?:rename|change|replace|correct)\s+(\p{L}+)\s+(?:to|as|with|into)\s+(\p{L}+(?:\s+\p{L}+)?)/iu);
  if (m) return { from: m[1], to: m[2] };
  m = String(t).match(/\bnot\s+(\p{L}+)\s*,?\s*(?:it'?s|it is|its|name is|naam)\s+(\p{L}+)/iu);
  if (m) return { from: m[1], to: m[2] };
  m = String(t).match(/\b(\p{L}+)\s+nahi\s*,?\s*(\p{L}+)\s+(?:hai|bolo|likho)\b/iu);
  if (m) return { from: m[1], to: m[2] };
  return null;
}

const SAID = '(?:(?:no|sorry|actually|wait|oops|arey|i|mean|meant|said|it|its|is|was|make|should|be|by|with|for|paid|name|naam) )*', END = '(?: (?:hai|tha|bolo|likho|please))?$';
// #1 is the wrong person, #2 the right one.
const SWAPS = [
  [`^${SAID}(?:not|nahin?) ${SAID}#1 ${SAID}#2${END}`],
  [`^${SAID}#1 (?:nahin?|not) ${SAID}#2${END}`, /\bnahin?\b/i], // "Rahul nahi Priya"; in English the wrong one comes last
  [`^${SAID}#2 ${SAID}(?:not|nahin?|instead of|rather than) ${SAID}#1${END}`],
  [`^${SAID}#1 (?:ki jagah|ke badle|ke bajay) ${SAID}#2${END}`],
  [`^${SAID}(?:change|rename|replace|correct) #1 (?:to|with|by|as|into) #2${END}`],
];
/**
 * A name put right by voice: "not Rahul, Priya", "Priya instead of Rahul", "Rahul nahi Priya".
 * Only when the wrong one is in `old` and nothing else is said. Returns { text, from, to } or null.
 */
export function correctName(old, t, ctx) {
  t = fromHindi(t);
  const resolve = makeResolver(ctx.people, ctx.me, ctx.members, true), toks = tokenize(normalize(t), t).filter((x) => x.t !== 'sep'), ids = [], line = [];
  for (let i = 0; i < toks.length; ) {
    const r = resolve(toks, i);
    // "I meant Priya": this I is only the speaker.
    if (r && r[0] !== '*' && !(toks[i].v === 'i')) { line.push('@' + (ids.push(r[0]) - 1)); i += r[1]; } else line.push(String(toks[i++].v));
  }
  const heard = parseExpense(old, ctx).heard, said = line.join(' ');
  if (ids.length === 2 && ids[0] !== ids[1]) {
    for (const [re, only] of SWAPS) {
      if (only && !only.test(t)) continue;
      const m = said.match(new RegExp(re.replace('#1', '@(?<bad>\\d)').replace('#2', '@(?<good>\\d)')));
      if (!m) continue;
      const bad = heard.find((h) => h.id === ids[m.groups.bad]), good = ids[m.groups.good];
      if (!bad || heard.some((h) => h.id === good)) continue;
      const w = (ctx.people.find((p) => p.id === good)?.name || '').split(' '), shared = ctx.people.some((p) => p.id !== good && p.name.split(' ')[0].toLowerCase() === w[0].toLowerCase());
      const to = good === ctx.me ? 'me' : shared ? w.slice(0, 2).join(' ') : w[0], from = renameInText(old, bad.word, to) === old ? fromHindi(old) : old, text = renameInText(from, bad.word, to);
      if (text !== from) return { text, from: bad.word, to };
    }
  }
  const rn = parseRename(t), text = rn && renameInText(old, rn.from, rn.to);
  return rn && text !== old ? { ...rn, text } : null;
}

/** The same inside one sentence, said while the mic is still open: "dinner 1200 paid by Rahul, not Rahul, Priya". */
export function fixSaid(t, ctx) {
  const cue = /(?:^|[\s,.])(?=(?:no|not|sorry|actually|oops|wait|change|replace|rename|i mean|i meant|it was|it'?s)\s)|(?:^|[\s,.])(?=\S+(?:\s\S+)?\s(?:instead of|ki jagah|nahin?)\s)/giu;
  for (const m of t.matchAll(cue)) {
    const at = m.index + m[0].length, head = t.slice(0, at).replace(/[\s,.]+$/, '');
    // "with everyone, not Rahul, Priya" leaves two people out.
    if (!head || /\b(?:everyone|everybody|all|sab|sabhi)$/iu.test(head)) continue;
    const r = correctName(head, t.slice(at), ctx);
    if (r) return r.text;
  }
  return t;
}

// The same expense said once more ("dinner 1200 with Priya", then "dinner 1500"): what is named again
// replaces the old words, the rest is kept. Null when it is not a repeat, so the words are simply added.
const near = (a, b) => {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 4) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const r = [i]; for (let j = 1; j <= b.length; j++) r[j] = Math.min(row[j] + 1, r[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1])); row = r; }
  return row[b.length] <= 1;
};
export function sayAgain(old, t, ctx) {
  if (!old.trim() || /^\s*(and|aur|also|plus|another|one more|ek aur)\b/i.test(t)) return null;
  const c = { ...ctx, base: null }, a = parseExpense(old, c), b = parseExpense(t, c);
  if (a.slots.what !== 'ok' || b.slots.what !== 'ok' || b.slots.amount !== 'ok' || b.onTop || a.kind !== b.kind) return null;
  if (!near(a.desc.toLowerCase(), b.desc.toLowerCase())) return null;
  const said = (r, f) => r.slots[f] === 'ok', shares = (r) => said(r, 'who') || said(r, 'split');
  const more = said(b, 'paid') || shares(b) || said(b, 'when') || b.repeat;
  if (!more && a.desc === b.desc) return a.amount === b.amount ? old : `${old}, actually ${b.amount / 100}`;
  const all = [...ctx.people, ...a.newNames], name = (id) => (id === ctx.me ? 'me' : all.find((x) => x.id === id)?.name || '');
  const keepPaid = said(a, 'paid') && !said(b, 'paid'), keepShares = shares(a) && !shares(b);
  let out = t;
  if (keepPaid) out += `, paid by ${Object.keys(a.paid).map(name).join(' and ')}`;
  const sharers = keepShares && a.split.mode === 'equal' ? `, only ${Object.keys(a.split.parts).map(name).join(' and ')}` : '';
  out += sharers;
  const r = parseExpense(out, c), same = (x, y) => Object.keys(x).sort().join() === Object.keys(y).sort().join();
  const lost = (keepPaid && (Object.keys(a.paid).length > 1 || !same(a.paid, r.paid))) || (keepShares && (a.split.mode !== 'equal' || !same(a.split.parts, r.split.parts)))
    || (said(a, 'when') && !said(b, 'when')) || (a.repeat && !b.repeat);
  const i = t.toLowerCase().indexOf(b.desc.toLowerCase()), rest = i < 0 ? t : (t.slice(0, i) + t.slice(i + b.desc.length)).trim(); // the name is there already
  return lost ? `${old}, ${rest}${sharers}, actually ${b.amount / 100}` : out;
}

// "lunch 500 dinner 1200" is two expenses. Cuts only where both sides name a thing and an amount of
// their own; "Priya had 300", "paid 700 by me and 500 by Rahul", tips and corrections stay in one piece.
const JOINS = /\s*(?:[,;\n]+|\b(?:and|aur|then|phir|also)\b)\s*/giu;
// A number that is a place or a count, not money.
const LABEL = /\b(?:room|gate|seat|floor|table|platform|flat|people|log|persons?|bags?|nights?|days?|hours?)\b/iu;
const FIXES = /\b(?:no|not|nahin?|actually|sorry|wait|instead|matlab|i mean)\b/iu;
// With `any`, unknown things ("kokum 100") are cut too; without it they are listed in `unsure`, as they may be a new friend's name.
export function splitExpenses(said, ctx, any) {
  let text = fromHindi(said).replace(/\b(?:subah|dopa?har|sha+m|ra+t)\s+(?:k[aeio]\s+)?(?=\p{L})/giu, '').replace(/\b(?:uske|iske)\s+ba+d\b/giu, 'phir')
    .replace(/\b(\p{L}+)\s+ne\b((?:(?!\sne\b)[^])*?)\b(?:usi\s+ne|usne)\b/giu, '$1 ne$2$1 ne'), whole = '';
  // "cab 250 aur dinner 1800 dono Rahul ne diye": all of them.
  text = text.replace(/\s+(?:dono|teeno|cha+ro|sab|sa+re)n?\s+(maine|\p{L}+\s+ne)\s+(?:diy[ae]|di|bhar[ae]|kiy[ae]|pay\s+kiy[ae])\s*$/iu, (m, by) => { whole = /^maine$/iu.test(by) ? ' ' : ` ${by} diya`; return ''; });
  text = text.replace(/\s+(?:both|all)\s+(?:were\s+|was\s+)?(?:paid\s+)?by\s+(\p{L}+)\s*$/iu, (m, by) => { whole = ` paid by ${by}`; return ''; });
  // "hotel 6000 Rahul, dinner 1400 Priya, cab 300 me": each time a thing, its amount and who paid.
  const named = new Set(['me', 'main', 'maine', ...ctx.people.map((p) => fromHindi(p.name).toLowerCase().split(/\s+/)[0])]), rows = text.split(/\s*[,;\n]+\s*(?:(?:and|aur)\s+)?/u).map((x) => x.match(/^(\D*\p{L}\s+₹?\s*\d[\d.]*)\s+(?:by\s+)?(\p{L}+)$/u));
  if (rows.length > 1 && rows.every((r) => r && CAT_OF[r[1].match(/\p{L}+/u)[0].toLowerCase()] && named.has(r[2].toLowerCase()))) return rows.map((r) => `${r[1]} paid by ${/^main/iu.test(r[2]) ? 'me' : r[2]}`);
  const c = { ...ctx, base: null }, cuts = new Map(), read = kept((x) => parseExpense(x, c), 200);
  for (const m of text.matchAll(JOINS)) cuts.set(m.index + m[0].length, { end: m.index, join: true });
  for (const m of text.matchAll(/\p{L}+/gu)) if (CAT_OF[m[0].toLowerCase()] && !cuts.has(m.index)) cuts.set(m.index, { end: m.index });
  for (const m of text.matchAll(/\d+(?:[.,]\d+)*\s+(?:for\s+|ka\s+|ki\s+)?(\p{L}+)/gu)) if (CAT_OF[m[1].toLowerCase()] && !cuts.has(m.index)) cuts.set(m.index, { end: m.index }); // "500 lunch 1200 dinner"
  const out = [], uneven = (r) => r.split.mode !== 'equal' || Object.keys(r.paid).length > 1;
  const own = (r) => r.kind !== 'settle' && r.slots.what === 'ok' && r.slots.amount === 'ok' && !r.onTop;
  let from = 0;
  const order = [...cuts].sort((a, b) => a[0] - b[0]);
  // The words up to the next joining word: "Amit 300, taxi 200" is not known just because a taxi follows.
  const alone = (at) => { const e = order.find(([x, y]) => x > at && y.join)?.[1].end, r = e && read(text.slice(at, e)); return r && own(r) ? r : null; };
  for (const [at, { end, join }] of order) {
    if (end <= from) continue;
    const left = text.slice(from, end).trim(), right = text.slice(at).trim();
    // No amount before the next joining word: "sirf mere aur | Rahul ke liye".
    const next = order.find(([x, y]) => x > at && y.join)?.[1].end;
    if (join && next && read(text.slice(at, next)).slots.amount !== 'ok') continue;
    if (new RegExp(`^(?:${JOINS.source}|\\s)*${FIXES.source}`, 'iu').test(right) || new RegExp(`${FIXES.source}[\\s,]*$`, 'iu').test(left)) continue;
    // "scooty 800 Rahul ne | petrol 300 maine": the right side names its own payer.
    const payer = /\d[^\d]*\s\p{L}+\s+ne$/iu.test(left) && /^[^\d]*\d[\d,.]*\s+(?:maine|\p{L}+\s+ne)(?![\p{L}])/iu.test(right);
    if (!join && !payer && !/\b(?:book|pay)\s+k[ie]$/iu.test(left) && /\b(?:for|on|of|the|a|an|my|our|k[aeio]|ne|paid|spent|bought|booked|at|from|in|with)$/iu.test(left)) continue;
    const a = read(left), b = read(right);
    if (!own(a) || !own(b) || (!join && near(a.desc.toLowerCase(), b.desc.toLowerCase()))) continue;
    // "chai 60, dinner 1500 Deepak ne diya": a thing, its amount and its payer stand by themselves.
    const complete = b.slots.paid === 'ok' && a.category !== 'general' && CAT_OF[right.match(/^\p{L}+/u)?.[0].toLowerCase()];
    if (!complete && !uneven(a) && !uneven(b) && !(a.slots.paid === 'ok' && b.slots.paid === 'ok') && uneven(read(`${left}, ${right}`))) continue;
    if ((alone(at) || b).category === 'general' && !any) {
      const both = read(`${left}, ${right}`);
      if (join && !LABEL.test(right) && both.amount === a.amount && !uneven(both)) (out.unsure ||= []).push(text.slice(at, order.find(([x, y]) => x > at && y.join)?.[1].end).trim());
      continue;
    }
    out.push(left.replace(/(\d.*?)(?:\s+(?:and|aur|phir|then))?\s+(?:ek|do|teen|cha+r|pa+nch|one|two|three|four|five|\d)$/iu, '$1')); from = at; // "aur teen | sandwich 270"
  }
  if (!out.length) { const one = [said.trim()]; if (out.unsure) one.unsure = out.unsure; return one; }
  out.push(text.slice(from).trim());
  return Object.assign(out.map((x) => (x + whole).trim()), out.unsure && { unsure: out.unsure });
}
