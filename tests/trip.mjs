// A Goa trip the way people write it down, for the questions in tests/questions.mjs. Five people, one
// couple that counts as two, and a flat in another group. Now is 2 January 2027, 15:00.
import { computeOwed, fmt, foldExp, balances, simplify } from '../js/money.js';
export const NOW = new Date(2027, 0, 2, 15).getTime(), me = 'n';
const P = { n: 'Namit', h: 'Himi', d: 'Deepak', p: 'Priya', r: 'Rahul Sharma', k: 'Karan' };
export const groups = [{ id: 'goa', name: 'Goa Trip', start: new Date(2026, 11, 30).getTime(), end: new Date(2027, 0, 4).getTime(), budget: 15000000, members: ['n', 'h', 'd', 'p', 'r'], families: { h: 'n' } }, { id: 'flat', name: 'Flat 302', members: ['n', 'k'] }];
const all = ['n', 'd', 'p', 'r'], at = (d, m, h = 13) => new Date(m === 1 ? 2027 : 2026, m - 1, d, h).getTime();
let i = 0;
const e = (gid, desc, rs, payer, who, [d, m, h], category, more = {}) => {
  const amount = rs * 100, parts = Object.fromEntries(who.map((k) => [k, k === 'n' && gid === 'goa' && !more.alone ? 2 : 1])), split = { mode: 'equal', parts };
  return { id: 'e' + ++i, gid, kind: 'expense', desc, amount, paid: typeof payer === 'string' ? { [payer]: amount } : payer, owed: computeOwed(amount, split), split, date: at(d, m, h), category, createdAt: at(d, m, h) + i, ...more, alone: undefined };
};
const fly = (from, to, d, m) => ({ trip: { kind: 'flight', legs: [{ from, to, no: '6E 123', dep: at(d, m) }] } });
export const expenses = [
  e('goa', 'Delhi to Goa', 31500, 'n', all, [20, 11], 'travel', fly('DEL', 'GOX', 30, 12)),
  e('goa', 'Goa to Delhi', 27500, 'n', all, [20, 11], 'travel', fly('GOX', 'DEL', 4, 1)),
  e('goa', 'Casa Baga villa', 48000, 'd', all, [22, 11], 'travel', { trip: { kind: 'stay', in: at(30, 12), out: at(3, 1) } }),
  e('goa', 'Airport cab', 1800, 'r', all, [30, 12, 10], 'travel'),
  e('goa', 'Scooty rent 3 days', 3600, 'd', ['n', 'd'], [30, 12, 12], 'travel'),
  e('goa', 'Lunch at Fishermans', 3200, 'p', all, [30, 12, 14], 'food'),
  e('goa', 'Beer and chips', 1450, 'r', ['d', 'r'], [30, 12, 18], 'food'),
  e('goa', 'Dinner at Gunpowder', 4200, 'n', all, [30, 12, 21], 'food'),
  e('goa', 'Petrol', 800, 'd', ['n', 'd'], [31, 12, 10], 'fuel'),
  e('goa', 'Breakfast Infantaria', 1500, 'h', all, [31, 12, 11], 'food'),
  e('goa', 'Parasailing', 6000, 'r', ['n', 'd', 'r'], [31, 12, 13], 'fun'),
  e('goa', 'Jet ski', 2400, 'd', ['d', 'r'], [31, 12, 14], 'fun'),
  e('goa', 'Groceries for villa', 1350, 'p', all, [31, 12, 17], 'groceries'),
  e('goa', 'New year party entry', 12500, 'n', all, [31, 12, 22], 'fun'),
  e('goa', 'Uber to Anjuna', 640, 'p', ['p', 'r'], [31, 12, 20], 'travel'),
  e('goa', 'Cafe brunch', 2750, 'd', all, [1, 1, 12], 'food'),
  e('goa', 'Ice cream', 450, 'p', all, [1, 1, 17], 'food'),
  e('goa', 'Casino Pride', 8000, { d: 500000, r: 300000 }, ['d', 'r'], [1, 1, 21], 'fun'),
  e('goa', 'Sunset cruise', 3000, 'n', all, [1, 1, 18], 'travel'),
  e('goa', 'Crocin and bandage', 220, 'h', ['n'], [1, 1, 9], 'health'),
  e('goa', 'Cashews and souvenirs', 2600, 'p', ['n', 'p'], [2, 1, 11], 'shopping'),
  e('goa', 'Coffee', 560, 'n', ['n', 'p'], [2, 1, 12], 'food'),
  e('goa', 'Lunch thali', 1750, 'r', all, [2, 1, 14], 'food'),
  e('goa', 'Petrol for scooty', 500, 'n', ['n', 'd'], [2, 1, 10], 'fuel'),
  e('flat', 'Rent December', 42000, 'n', ['n', 'k'], [1, 12], 'home'),
  e('flat', 'Electricity bill', 3100, 'k', ['n', 'k'], [10, 12], 'home'),
  e('flat', 'Milk', 620, 'k', ['n', 'k'], [28, 12], 'groceries'),
  e('flat', 'Dinner Swiggy', 900, 'n', ['n', 'k'], [26, 12, 21], 'food'),
  { ...e('goa', 'Settlement', 2000, 'r', ['n'], [1, 1, 10], 'settle', { alone: true }), kind: 'settle' },
];
const party = (gid, id) => (gid === 'goa' && id === 'h' ? 'n' : id);
export const fold = (x) => foldExp(x, (id) => party(x.gid, id));
export const ctx = {
  me, now: NOW, gid: 'goa', groups, fold, fmt, cur: () => '₹', name: (id) => P[id].split(' ')[0],
  people: Object.entries(P).map(([id, name]) => ({ id, name, ids: [id] })),
  owes: () => groups.flatMap((g) => simplify(balances(expenses.filter((x) => x.gid === g.id).map(fold))).map((t) => ({ ...t, gid: g.id }))),
};

// The second set: a flat, an office and a wedding.
const H = ['n', 'a', 'b'], O = ['n', 'c', 'x', 'y'], W = ['n', 'a'];
export const life = [
  e('home', 'Rent', 18000, 'n', H, [1, 11], 'home'), e('home', 'Rent', 18000, 'n', H, [1, 12], 'home'), e('home', 'Maid', 2800, 'a', H, [3, 12], 'home'), e('home', 'Cook salary', 2500, 'a', H, [3, 12], 'home'), e('home', 'Wifi', 999, 'b', H, [5, 12], 'home'), e('home', 'Electricity', 2340, 'b', H, [12, 12], 'home'), e('home', 'Electricity', 1980, 'b', H, [12, 11], 'home'), e('home', 'Gas cylinder', 903, 'a', H, [15, 12], 'home'), e('home', 'Water can', 80, 'a', H, [16, 12], 'home'),
  e('home', 'Dmart groceries', 2650, 'b', H, [6, 12], 'groceries'), e('home', 'Blinkit', 740, 'n', H, [20, 11], 'groceries'), e('home', 'Milk', 660, 'a', H, [30, 11], 'groceries'), e('home', 'Vegetables', 310, 'b', H, [18, 12], 'groceries'), e('home', 'Netflix', 649, 'n', H, [8, 12], 'fun'), e('home', 'Swiggy', 560, 'a', H, [9, 12, 21], 'food'), e('home', 'Swiggy biryani', 820, 'n', H, [14, 11, 21], 'food'), e('home', 'Mobile recharge', 299, 'n', ['n', 'b'], [11, 12], 'home'), e('home', 'Doctor', 800, 'n', ['b'], [21, 12], 'health'), e('home', 'Medicines', 430, 'b', ['b'], [21, 12], 'health'), e('home', 'Movie tickets', 900, 'b', H, [13, 12, 19], 'fun'),
  e('office', 'Team lunch', 2400, 'n', O, [17, 12], 'food'), e('office', 'Chai', 160, 'n', O, [18, 12], 'food'), e('office', 'Pizza', 1800, 'c', O, [19, 12], 'food'), e('office', 'Farewell gift', 2000, 'x', O, [22, 12], 'shopping'), e('office', 'Metro card', 200, 'y', ['y', 'n'], [22, 12], 'travel'),
  e('wed', 'Venue', 250000, 'n', W, [5, 10], 'fun'), e('wed', 'Caterer', 180000, 'a', W, [20, 10], 'food'), e('wed', 'Decoration', 65000, 'n', W, [2, 11], 'general'), e('wed', 'DJ', 30000, 'n', W, [10, 11], 'fun'), e('wed', 'Photographer', 90000, 'a', W, [12, 11], 'general'), e('wed', 'Mehndi', 12000, 'a', W, [14, 11], 'general'), e('wed', 'Train to Jaipur', 5400, 'n', W, [13, 11], 'travel'), e('wed', 'Parking', 600, 'n', W, [14, 11], 'travel'), e('wed', 'Toll', 420, 'n', W, [14, 11], 'travel'),
];
const LP = { n: 'Namit', a: 'Asha', b: 'Bela', c: 'Chetan', x: 'Xavier', y: 'Yash' }, LG = [{ id: 'home', name: 'Flat 302' }, { id: 'office', name: 'Office' }, { id: 'wed', name: 'Wedding' }];
export const lifeCtx = { ...ctx, groups: LG, gid: 'home', fold: (x) => x, name: (id) => LP[id], people: Object.entries(LP).map(([id, name]) => ({ id, name, ids: [id] })), owes: () => LG.flatMap((g) => simplify(balances(life.filter((x) => x.gid === g.id))).map((t) => ({ ...t, gid: g.id }))) };
