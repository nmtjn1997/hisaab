import { readAmount } from '../js/money.js';
import { scrub } from '../js/scrub.js';
// node tests/run.mjs  (no deps)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { parseExpense, sayAgain, splitExpenses, correctName, fixSaid, sameSound } from '../js/parse.js';
import { computeOwed, balances, simplify, allocate, sumVals, fmt } from '../js/money.js';

const people = [
  { id: 'me', name: 'Namit' },
  { id: 'dee', name: 'Deepak' },
  { id: 'rah', name: 'Rahul Sharma' },
  { id: 'pri', name: 'Priya' },
];
const ctx = { people, members: ['me', 'dee', 'rah', 'pri'], me: 'me', now: new Date('2026-11-06T10:00:00').getTime() };
const P = (t, c = ctx) => {
  const d = parseExpense(t, c);
  d.owed = d.amount != null ? computeOwed(d.amount, d.split) : {};
  return d;
};
let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error('FAIL', name, '\n ', e.message); process.exitCode = 1; } };

t('even split default whole group', () => {
  const d = P('Dinner 800');
  assert.equal(d.amount, 80000); assert.equal(d.desc, 'Dinner'); assert.equal(d.category, 'food');
  assert.deepEqual(d.paid, { me: 80000 });
  assert.deepEqual(d.owed, { me: 20000, dee: 20000, rah: 20000, pri: 20000 });
});
t('several expenses in one go are cut apart, single ones never', () => {
  const singles = readFileSync(new URL('./sentences.txt', import.meta.url), 'utf8').split('\n').filter((l) => l && l[0] !== '#').map((l) => l.split('|')[0]);
  assert.deepEqual(singles.filter((x) => splitExpenses(x, ctx).length > 1), []);
  for (const x of ['lunch 500 | dinner 1200', 'breakfast 200 | lunch 500 | dinner 900', '500 lunch | 1200 dinner', 'lunch 500 paid by Rahul | dinner 1200 paid by Priya', 'Rahul ne lunch 500 diya | dinner 1200 Priya ne diya'])
    assert.equal(splitExpenses(x.replaceAll(' | ', ' '), ctx).join(' | '), x);
  for (const x of ['taxi 300 | hotel 5000', 'petrol 500 | chai 60', 'cab 300 | cab 200']) assert.equal(splitExpenses(x.replace(' | ', ' and '), ctx).join(' | '), x);
  const some = splitExpenses('dinner 1200 and Amit 300, taxi 200', ctx);
  assert.deepEqual([...some], ['dinner 1200 and Amit 300', 'taxi 200']); assert.deepEqual(some.unsure, ['Amit 300']);
  assert.deepEqual([...splitExpenses('pizza 900 and kokum 100', ctx, true)], ['pizza 900', 'kokum 100']);
  assert.equal(splitExpenses('hotel 5000 and room 204', ctx).unsure, undefined);
  for (const x of ['dinner 1200 no lunch 1200', 'dinner 1200 paid 700 by me and 500 by Rahul', 'hotel 12000 and gst 2160', 'dinner 1200, Rahul 300 and Priya 900']) assert.equal(splitExpenses(x, ctx).length, 1, x);
});
t('several expenses said in one go, mostly in Hindi, each come out right', () => {
  const id = { me: 'me', Rahul: 'rah', Priya: 'pri', Deepak: 'dee', all: 'dee+me+pri+rah' }, set = (x) => x.split('+').map((w) => id[w] || w).sort().join('+'), keys = (o) => Object.keys(o).filter((k) => o[k]).sort().join('+'), wrong = [];
  for (const l of readFileSync(new URL('./several-sentences.txt', import.meta.url), 'utf8').split('\n').filter((x) => x && x[0] !== '#')) {
    const [said, want] = l.split('|').map((x) => x.trim()), got = splitExpenses(said, ctx).map((x) => { const d = P(x); return [d.amount / 100, keys(d.paid), keys(d.split.parts)].join(':'); }).join(' ; ');
    if (got !== want.split(' ; ').map((x) => { const [a, p, w] = x.split(':'); return [a, set(p), set(w)].join(':'); }).join(' ; ')) wrong.push(`${said}: ${got}`);
  }
  assert.deepEqual(wrong, []);
  assert.deepEqual([...splitExpenses('चाय 40', ctx)], ['चाय 40']); // a single one stays as it was said
});
t('friends named in Hindi script are found, without asking', () => {
  const list = 'श्रेया Shreya|हिमांशी Himanshi|अक्षय Akshay|नमित Namit|रोहित Rohit|मोहित Mohit|अंकित Ankit|अनिकेत Aniket|ऋषभ Rishabh|ऋतिक Hrithik|कृष्णा Krishna|विवेक Vivek|विकास Vikas|वैभव Vaibhav|यश Yash|जतिन Jatin|निखिल Nikhil|सौरभ Saurabh|गौरव Gaurav|अभिषेक Abhishek|आयुष Ayush|आदित्य Aditya|अर्जुन Arjun|करण Karan|किरण Kiran|पूजा Pooja|नेहा Neha|स्नेहा Sneha|अंजलि Anjali|दिव्या Divya|काव्या Kavya|रिया Riya|सिया Siya|तान्या Tanya|ईशा Isha|निशा Nisha|मेघा Megha|शिवम Shivam|शुभम Shubham|सुमित Sumit|अमित Amit|अनुज Anuj|मनीष Manish|मनोज Manoj|पंकज Pankaj|संजय Sanjay|विजय Vijay|अजय Ajay|राजेश Rajesh|राकेश Rakesh|मुकेश Mukesh|सुरेश Suresh|रमेश Ramesh|दिनेश Dinesh|हर्ष Harsh|हर्षित Harshit|कार्तिक Kartik|तुषार Tushar|कुणाल Kunal|सिद्धार्थ Siddharth|पार्थ Parth|प्रतीक Prateek|प्रणव Pranav|ध्रुव Dhruv|इशान Ishaan|वरुण Varun|तरुण Tarun|लक्ष्य Lakshya|ज्योति Jyoti|स्वाति Swati|कीर्ति Kirti|श्वेता Shweta|सोनाली Sonali|पलक Palak|खुशी Khushi|मुस्कान Muskan|साक्षी Sakshi|जयंत Jayant|फैजान Faizan'.split('|').map((x) => x.split(' '));
  const people = [{ id: 'me', name: 'Zubin' }, ...list.map(([, e]) => ({ id: e, name: e }))], c = { people, members: people.map((p) => p.id), me: 'me' };
  assert.deepEqual(list.filter(([h, e]) => { const d = parseExpense(`${h} ने खाना 500 दिया`, c); return Object.keys(d.paid).join() !== e || !sameSound(d.heard.find((x) => x.id === e).word, e); }), []);
  for (const [a, b] of ['Karan Kiran', 'Manish Manisha', 'Ankit Ankita', 'Neha Nehal', 'Deepak Deepa', 'Riya Rima'].map((x) => x.split(' '))) assert.equal(sameSound(a, b), false, a);
});
t('an expense said in Hindi gets a clean name and its category', () => {
  const wrong = [];
  for (const l of readFileSync(new URL('./names.txt', import.meta.url), 'utf8').split('\n').filter((x) => x && x[0] !== '#')) {
    const [said, name, cat] = l.split('|').map((x) => x.trim()), d = P(said); if (d.desc !== name || d.category !== cat) wrong.push(`${said}: ${d.desc}, ${d.category}`);
  }
  assert.deepEqual(wrong, []);
});
t('money going back is told from an expense, and goes the right way', () => {
  const name = { me: 'me', rah: 'Rahul', pri: 'Priya', dee: 'Deepak' }, wrong = [];
  for (const l of readFileSync(new URL('./paybacks.txt', import.meta.url), 'utf8').split('\n').filter((x) => x && x[0] !== '#')) {
    const [said, want] = l.split('|').map((x) => x.trim()), d = P(said), who = (o) => Object.keys(o).filter((k) => o[k]).map((k) => name[k] || k).join('+');
    const got = d.kind === 'settle' ? `${who(d.paid)} > ${who(d.split.parts)} ${d.amount / 100}` : 'expense'; if (got !== want) wrong.push(`${said}: ${got}`);
  }
  assert.deepEqual(wrong, []);
});
t('an expense put right by a second sentence in Hindi', () => {
  const id = { me: 'me', Rahul: 'rah', Priya: 'pri', Deepak: 'dee', all: 'dee+me+pri+rah' }, set = (x) => x.split('+').map((w) => id[w]).sort().join('+'), keys = (o) => Object.keys(o).filter((k) => o[k]).sort().join('+'), wrong = [];
  for (const l of readFileSync(new URL('./corrections.txt', import.meta.url), 'utf8').split('\n').filter((x) => x && x[0] !== '#')) {
    const [first, then, amount, paid, who] = l.split('|').map((x) => x.trim()), text = correctName(first, then, ctx)?.text ?? sayAgain(first, then, ctx) ?? `${first}, ${then}`, d = P(text);
    if ([d.amount / 100, keys(d.paid), keys(d.split.parts)].join() !== [amount, set(paid), set(who === 'all' ? 'me+Rahul+Priya+Deepak' : who)].join() || splitExpenses(text, ctx).length > 1) wrong.push(`${first} >> ${then}: ${text}`);
  }
  assert.deepEqual(wrong, []);
});
t('everyday things said in Hindi script get their category', () => {
  const want = { food: 'मैगी वाइन शराब जूस पान नूडल्स आइसक्रीम चिकन मछली पकोड़े', travel: 'स्कूटर स्कूटी बाइक विला रिसॉर्ट बोट क्रूज रिक्शा', fun: 'मसाज क्लब कसीनो स्कूबा सफारी सिगरेट हुक्का', shopping: 'सनस्क्रीन टोपी जूते तौलिया चप्पल', fuel: 'पंचर गैस', groceries: 'फल ब्रेड अंडे किराना', health: 'दवाइयां अस्पताल' };
  for (const [cat, words] of Object.entries(want)) for (const w of words.split(' ')) { const d = P(w + ' 300'); assert.equal(d.category, cat, w); assert.equal(d.newNames.length, 0, w); }
  assert.equal(P('dinner hazaar do sau').amount, 120000); assert.equal(P('ऑटो सौ').amount, 10000);
});
t('index.html preloads every file the app starts with, and no other', () => {
  const seen = new Set(), walk = (f) => { if (seen.has(f)) return; seen.add(f); for (const m of readFileSync(new URL('../js/' + f, import.meta.url), 'utf8').matchAll(/^(?:import|export)[^;]*?from '\.\/([\w-]+\.js)'/gm)) walk(m[1]); };
  walk('app.js');
  assert.deepEqual([...readFileSync(new URL('../index.html', import.meta.url), 'utf8').matchAll(/modulepreload" href="js\/([\w-]+\.js)"/g)].map((m) => m[1]).sort(), [...seen].sort());
});
t('the published site holds no hidden or private files', () => {
  const out = mkdtempSync(join(tmpdir(), 'hisaab-site-'));
  try {
    execFileSync(new URL('../scripts/site.sh', import.meta.url).pathname, [out]);
    const files = readdirSync(out, { recursive: true }).map(String);
    assert.deepEqual(files.filter((f) => /(^|\/)\.|\.(md|sh|toml)$|^(worker|tests|scripts)/.test(f)), []);
    assert.ok(files.includes('index.html') && files.includes('js/app.js'));
  } finally { rmSync(out, { recursive: true, force: true }); }
});
t('two windows: each change is kept, and both editing one record keeps the newer', () => {
  const E = (d, u, x = {}) => ({ desc: d, updatedAt: u, ...x }), base = { me: 'a', lastGroup: 'g', expenses: { p: E('p', 1), q: E('q', 1), r: E('r', 1) }, settings: { theme: 'dark', cur: '₹', flags: { x: true } }, history: { g: [{ at: 1 }] } };
  const mine = structuredClone(base), theirs = structuredClone(base);
  Object.assign(mine.expenses, { p: E('p mine', 5), r: E('r mine', 9), n1: E('n1', 5) }); mine.settings.theme = 'light'; mine.history.g.push({ at: 3 }); mine.lastGroup = 'g2';
  Object.assign(theirs.expenses, { q: E('q', 6, { deleted: true }), r: E('r theirs', 7), n2: E('n2', 5) }); delete theirs.settings.flags; theirs.settings.cur = '$'; theirs.history.g.push({ at: 2 });
  const kept = mine.expenses, out = absorb(mine, base, theirs);
  assert.equal(out, mine); assert.equal(out.expenses, kept);
  assert.deepEqual(Object.fromEntries(Object.entries(out.expenses).map(([k, v]) => [k, v.deleted ? 'gone' : v.desc])), { p: 'p mine', q: 'gone', r: 'r mine', n1: 'n1', n2: 'n2' });
  assert.deepEqual(out.settings, { theme: 'light', cur: '$' }); assert.deepEqual(out.history.g, [{ at: 1 }, { at: 2 }, { at: 3 }]); assert.equal(out.lastGroup, 'g2');
  assert.equal(absorb({ ...structuredClone(base), expenses: { r: E('old', 2) } }, base, { ...structuredClone(base), expenses: { r: E('new', 3) } }).expenses.r.desc, 'new');
});
t('amount boxes read commas, signs and spaces', () => {
  for (const [v, want] of [['1,200', 120000], ['₹1,200.50', 120050], ['Rs. 500', 50000], ['rs 1,25,000', 12500000], [' 1 200 ', 120000], ['0.5', 50], ['', 0], ['abc', 0], [undefined, 0], [750, 75000]]) assert.equal(readAmount(v), want, String(v));
});
t('the same expense said again replaces what it names and keeps the rest', () => {
  const again = (a, b) => { const d = P(sayAgain(a, b, ctx) ?? a + ', ' + b); return [d.desc, d.amount / 100, Object.keys(d.paid).join('+'), Object.keys(d.owed).sort().join('+')].join(' | '); };
  const all = 'dee+me+pri+rah';
  for (const [a, b, want] of [
    ['dinner 1200 paid by Priya', 'dinner 1200 paid by Priya', `Dinner | 1200 | pri | ${all}`],
    ['dinner 1200 paid by Priya', 'dinner 1500', `Dinner | 1500 | pri | ${all}`],
    ['dinner 1200 paid by Priya', 'dinner 1200 paid by Rahul', `Dinner | 1200 | rah | ${all}`],
    ['dinner 1200 with Priya', 'dinner 1200 with Rahul', 'Dinner | 1200 | me | me+rah'],
    ['diner 1200', 'dinner 1200 paid by Rahul', `Dinner | 1200 | rah | ${all}`],
    ['dinner 1200 with Priya', 'dinner 1500 paid by Rahul', 'Dinner | 1500 | rah | me+pri'],
    ['dinner 1200 with Priya yesterday', 'dinner 1500 paid by Rahul', 'Dinner | 1500 | rah | me+pri'],
    ['dinner', 'dinner 1200', `Dinner | 1200 | me | ${all}`],
  ]) assert.equal(again(a, b), want, `${a} + ${b}`);
  for (const b of ['paid by Priya', 'and dinner 100', 'plus 50 tip', 'actually 1500', 'taxi 300']) assert.equal(sayAgain('dinner 1200', b, ctx), null, b);
});
t('spoken words + n ways', () => {
  const d = P('dinner eighty dollars split four ways');
  assert.equal(d.amount, 8000);
  assert.equal(Object.keys(d.owed).length, 4);
});
t('two payers, split 50-50', () => {
  const d = P('100 rs product, I paid 70 deepak paid 30, split 50-50');
  assert.deepEqual(d.paid, { me: 7000, dee: 3000 });
  assert.deepEqual(d.owed, { me: 5000, dee: 5000 });
});
t('two payers, owed only me', () => {
  const d = P('product 100, I paid 70 and deepak paid 30, only me');
  assert.deepEqual(d.paid, { me: 7000, dee: 3000 });
  assert.deepEqual(d.owed, { me: 10000 });
});
t('exact owed namit 90 deepak 10', () => {
  const d = P('groceries 100 paid by deepak, namit 90 deepak 10');
  assert.deepEqual(d.paid, { dee: 10000 });
  assert.deepEqual(d.owed, { me: 9000, dee: 1000 });
  assert.equal(d.category, 'groceries');
});
t('percent', () => {
  const d = P('cab 500 namit 90% deepak 10%');
  assert.deepEqual(d.owed, { me: 45000, dee: 5000 });
  assert.equal(d.category, 'travel');
});
t('number before name', () => {
  const d = P('petrol 1000 owns 90 namit 10 deepak');
  assert.deepEqual(d.owed, { me: 90000, dee: 10000 });
});
t('paid by + split between', () => {
  const d = P('Uber 450 paid by Rahul split between me rahul and priya');
  assert.deepEqual(d.paid, { rah: 45000 });
  assert.deepEqual(d.owed, { me: 15000, rah: 15000, pri: 15000 });
});
t('with = include payer', () => {
  const d = P('lunch 600 with deepak');
  assert.deepEqual(d.owed, { me: 30000, dee: 30000 });
});
t('for X only X owes', () => {
  const d = P('I paid 300 for deepak');
  assert.deepEqual(d.paid, { me: 30000 });
  assert.deepEqual(d.owed, { dee: 30000 });
});
t('for pizza is description', () => {
  const d = P('paid 500 for pizza');
  assert.equal(d.desc, 'Pizza'); assert.equal(d.amount, 50000);
  assert.equal(d.newNames.length, 0);
});
t('excluding', () => {
  const d = P('movie tickets 900 everyone except priya');
  assert.deepEqual(d.owed, { me: 30000, dee: 30000, rah: 30000 });
  assert.equal(d.category, 'fun');
});
t('owes me', () => {
  const d = P('Rahul owes me 500 for lunch');
  assert.deepEqual(d.paid, { me: 50000 });
  assert.deepEqual(d.owed, { rah: 50000 });
  assert.equal(d.desc, 'Lunch');
});
t('I owe', () => {
  const d = P('I owe deepak 200');
  assert.deepEqual(d.paid, { dee: 20000 });
  assert.deepEqual(d.owed, { me: 20000 });
});
t('new person by name', () => {
  const d = P('chai 120 paid by Amit split with me');
  assert.equal(d.newNames[0].name, 'Amit');
  assert.deepEqual(d.paid, { 'new:amit': 12000 });
  assert.deepEqual(d.owed, { 'new:amit': 6000, me: 6000 });
});
t('k suffix, yesterday', () => {
  const d = P('rent 25k yesterday');
  assert.equal(d.amount, 2500000);
  assert.equal(new Date(d.date).getDate(), 5);
  assert.equal(d.category, 'home');
});
t('fuzzy name', () => {
  const d = P('snacks 200 paid by deepk');
  assert.deepEqual(d.paid, { dee: 20000 });
});
t('70-30 ratio among two named', () => {
  const d = P('hotel 3000 split 70-30 between me and deepak');
  assert.deepEqual(d.owed, { me: 210000, dee: 90000 });
});
t('rupee sign and commas', () => {
  const d = P('₹1,250 flight');
  assert.equal(d.amount, 125000); assert.equal(d.desc, 'Flight');
});
t('me and deepak only', () => {
  const d = P('breakfast 300 me and deepak');
  assert.deepEqual(d.owed, { me: 15000, dee: 15000 });
});

// money
t('allocate sums exactly', () => {
  const a = allocate(10000, { a: 1, b: 1, c: 1 });
  assert.equal(sumVals(a), 10000);
});
t('simplify settles everything', () => {
  const ex = [
    { paid: { a: 900 }, owed: { a: 300, b: 300, c: 300 } },
    { paid: { b: 600 }, owed: { a: 200, b: 200, c: 200 } },
  ];
  const b = balances(ex);
  const tr = simplify(b);
  const after = { ...b };
  for (const x of tr) { after[x.from] += x.amount; after[x.to] -= x.amount; }
  assert.ok(Object.values(after).every((v) => v === 0));
  assert.ok(tr.length <= 2);
});

process.on("exit", () => console.log(`${n} passed`));

import { assignItems } from '../js/parse.js';
import { parseReceipt } from '../js/receipt.js';
t('assign items by text', () => {
  const items = [{ name: 'Paneer Pizza', amount: 40000, who: ['me', 'dee', 'rah'] }, { name: 'Beer', amount: 30000, who: ['me', 'dee', 'rah'] }, { name: 'Coke', amount: 6000, who: ['me', 'dee', 'rah'] }];
  const r = assignItems('Deepak had the pizza, beer me and rahul, rest everyone', items, ctx);
  assert.deepEqual(r[0].who, ['dee']);
  assert.deepEqual(r[1].who, ['me', 'rah']);
  assert.deepEqual(r[2].who, ['me', 'dee', 'rah', 'pri']);
});
t('receipt text', () => {
  const r = parseReceipt(`CAFE MOCHA\nGSTIN 07ABC\n1 Paneer Tikka 2 x 180 360.00\nVeg Biryani 250.00\nCold Coffee 2 @ 120 240\nSub Total 850.00\nCGST 2.5% 21.25\nSGST 2.5% 21.25\nGrand Total 892.50\nThank you visit again`);
  assert.equal(r.items.length, 3);
  assert.equal(r.items[0].amount, 36000);
  assert.equal(r.total, 89250);
  assert.equal(r.extras.length, 2);
});
console.log('receipt+items ok');

t('hinglish: maine diye', () => {
  const d = P('maine 500 diye pizza ke liye');
  assert.deepEqual(d.paid, { me: 50000 }); assert.equal(d.desc, 'Pizza');
  assert.equal(Object.keys(d.owed).length, 4);
});
t('hinglish: X ne diye', () => {
  const d = P('cab 300 Rahul ne diye');
  assert.deepEqual(d.paid, { rah: 30000 }); assert.equal(d.desc, 'Cab');
});
t('hinglish: sabme baant do', () => {
  const d = P('chai 200 Deepak ne bhara, sabme baant do');
  assert.deepEqual(d.paid, { dee: 20000 });
  assert.equal(Object.keys(d.owed).length, 4);
});
t('hinglish: mere aur Deepak ke beech', () => {
  const d = P('dinner 800 mere aur Deepak ke beech');
  assert.deepEqual(d.owed, { me: 40000, dee: 40000 });
});
t('hinglish: X ko diye is a loan', () => {
  const d = P('maine Rahul ko 200 diye');
  assert.deepEqual(d.paid, { me: 20000 });
  assert.deepEqual(d.owed, { rah: 20000 });
});
t('hinglish: mere liye', () => {
  const d = P('Deepak ne mere liye 300 diye');
  assert.deepEqual(d.paid, { dee: 30000 });
  assert.deepEqual(d.owed, { me: 30000 });
});

t('money format', () => {
  assert.equal(fmt(830250), '₹8,302.50');
  assert.equal(fmt(120000), '₹1,200');
  assert.equal(fmt(-5), '-₹0.05');
  assert.equal(fmt(10000000), '₹1,00,000');
});

t('user case: multi payer, her, eaten by, new name', () => {
  const c = { people: [{ id: 'me', name: 'Namit' }], members: ['me'], me: 'me', now: ctx.now };
  const d = parseExpense('2000 bill, splitted into two people namit and himi and paid by multiple people 1500 by me and 500 by her and will also like 800 eaten by her 1200 eaten by me, himi is name', c);
  assert.equal(d.amount, 200000);
  assert.equal(d.desc, 'Bill');
  assert.deepEqual(d.newNames, [{ id: 'new:himi', name: 'Himi' }]);
  assert.deepEqual(d.paid, { me: 150000, 'new:himi': 50000 });
  assert.deepEqual(computeOwed(d.amount, d.split), { me: 120000, 'new:himi': 80000 });
});
t('person had amount', () => {
  const d = P('pizza 900 paid by Rahul, Priya had 300, rest me and deepak');
  assert.equal(d.owed.pri, 30000);
  assert.equal(d.owed.me + d.owed.dee, 60000);
});
t('usne pronoun', () => {
  const d = P('dinner 1000 Deepak ke saath, usne 600 diye maine 400 diye');
  assert.deepEqual(d.paid, { dee: 60000, me: 40000 });
});

import { mergeGroup, cleanGroup } from '../js/merge.js';
t('merge: newer edit wins, deletes win, members union', () => {
  const a = { name: 'Trip', nameAt: 1, members: ['x', 'y'], people: {}, expenses: { e1: { id: 'e1', desc: 'old', updatedAt: 1 }, e2: { id: 'e2', desc: 'keep', updatedAt: 5 } } };
  const b = { name: 'Goa', nameAt: 2, members: ['y', 'z'], people: {}, expenses: { e1: { id: 'e1', desc: 'new', updatedAt: 3 }, e2: { id: 'e2', deleted: true, desc: 'keep', updatedAt: 4 } } };
  const m = mergeGroup(a, b);
  assert.equal(m.name, 'Goa');
  assert.deepEqual(m.members, ['x', 'y', 'z']);
  assert.equal(m.expenses.e1.desc, 'new');
  assert.equal(m.expenses.e2.deleted, undefined);
  assert.deepEqual(mergeGroup(b, a).expenses.e1.desc, 'new');
});
t('clean: drops bad ids, trims strings, ints only', () => {
  const c = cleanGroup({ name: 'x'.repeat(99), members: ['ok', 'bad id!'], people: { '<x>': { name: 'h' } }, expenses: { e1: { id: 'e1', desc: '<b>hi</b>', amount: '12.7', paid: { a: 5, 'b c': 3 }, owed: {} } } });
  assert.equal(c.name.length, 50);
  assert.deepEqual(c.members, ['ok']);
  assert.deepEqual(c.people, {});
  assert.equal(c.expenses.e1.amount, 13);
  assert.deepEqual(c.expenses.e1.paid, { a: 5 });
});

t('unknown first name in a list after split into', () => {
  const c = { people: [{ id: 'me', name: 'You' }], members: ['me'], me: 'me', now: ctx.now };
  const d = parseExpense('2000 bill, splitted into two people namit and himi', c);
  assert.equal(d.desc, 'Bill');
  assert.deepEqual(d.newNames.map((n) => n.name), ['Namit', 'Himi']);
});

import { hindiNumbers, phon } from '../js/parse.js';
t('hindi amounts', () => {
  assert.equal(P('do hazaar paanch sau ka khana').amount, 250000);
  assert.equal(P('dedh sau chai').amount, 15000);
  assert.equal(P('saade teen hazaar hotel').amount, 350000);
  assert.equal(P('2 hazaar rent').amount, 200000);
  assert.equal(P('Rahul ne 500 diye, sabme baant do').amount, 50000); // "do" alone is a verb
});
t('sound-alike names', () => {
  assert.equal(phon('Deepak'), phon('Dipak'));
  assert.equal(phon('Himi'), phon('Himmy'));
  assert.equal(phon('Himi'), phon('Hemi'));
  assert.equal(phon('Namit'), phon('Nameet'));
  assert.deepEqual(P('snacks 200 paid by Dipak').paid, { dee: 20000 });
  assert.deepEqual(P('cab 300 paid by Pria').paid, { pri: 30000 });
});
t('slots: defaults are assumed, said things are ok', () => {
  const a = P('Dinner 800');
  assert.deepEqual(a.slots, { what: 'ok', amount: 'ok', paid: 'assumed', who: 'assumed', split: 'assumed', when: null });
  const b = P('Dinner 800 paid by Rahul split equally with Priya yesterday');
  assert.deepEqual(b.slots, { what: 'ok', amount: 'ok', paid: 'ok', who: 'ok', split: 'ok', when: 'ok' });
  assert.equal(P('paid by Rahul').slots.amount, 'missing');
  assert.equal(P('dinner 1000, I paid 700').slots.paid, 'bad');
  assert.equal(P('cab 500 namit 60% deepak 10%').slots.split, 'bad');
  assert.equal(P('Rahul owes me 200').slots.paid, 'ok');
});

import { fixDigits, findDate } from '../js/receipt.js';
t('ocr digit fixes and comma decimals', () => {
  const r = parseReceipt('Masala Dosa 12O.00\nFilter Coffee 6S,00\nTotal 185.00');
  assert.deepEqual(r.items.map((i) => i.amount), [12000, 6500]);
  assert.equal(r.diff, 0);
  assert.equal(fixDigits('l2O'), '120');
});
t('receipt reconcile, merchant, date', () => {
  const r = parseReceipt('CAFE MONSOON\nBill No 12  06/11/2026\nPizza 420.00\nFries 180.00\nCGST 15.00\nGrand Total 700.00');
  assert.equal(r.merchant, 'CAFE MONSOON');
  assert.equal(new Date(r.date).getDate(), 6);
  assert.equal(r.diff, 8500); // 700 - 600 - 15: a line was missed
  assert.equal(findDate('date 31-12-2099'), null);
});

t('receipt: garbled tax line between subtotal and total still counts', () => {
  const r = parseReceipt('Paneer Pizza 420.00\nBeer Pitcher 650.00\nSub Total 1070.00\n[Gol y2e 56 47.75\nService Charge 95.50\nGrand Total 1213.25');
  assert.equal(r.items.length, 2);
  assert.equal(r.extraSum, 14325);
  assert.equal(r.diff, 0);
});

t('receipt: dropped item line becomes a placeholder, tax from totals', () => {
  const r = parseReceipt('CAFE MONSOON\nPaneer Pizza 420.00\nBeer Pitcher 650.00\nSub Total 1250.00\nCGST 2.5% A 7.75\nService Charge 95.50\nGrand Total 1400.00');
  assert.equal(r.unread, 18000);
  assert.equal(r.items.at(-1).unread, true);
  assert.equal(r.extraSum, 15000);
  assert.equal(r.items.reduce((a, i) => a + i.amount, 0) + r.extraSum, r.total);
});

t('merge: comments union, newer wins, junk dropped', () => {
  const a = cleanGroup({ comments: { c1: { eid: 'e1', by: 'x', text: 'hi', createdAt: 1, updatedAt: 1 } } });
  const b = cleanGroup({ comments: { c2: { eid: 'e1', by: 'y', text: 'yo', createdAt: 2, updatedAt: 2 }, c1: { eid: 'e1', by: 'x', text: 'hi', deleted: true, createdAt: 1, updatedAt: 3 }, 'bad id': { eid: 'e1', by: 'y', text: 'x' } } });
  const m = mergeGroup(a, b);
  assert.deepEqual(Object.keys(m.comments).sort(), ['c1', 'c2']);
  assert.equal(m.comments.c1.deleted, true);
});

t('corrections: remove / nahi / hatao', () => {
  assert.deepEqual(Object.keys(P('Dinner 800 split with everyone, remove Priya').owed), ['me', 'dee', 'rah']);
  assert.deepEqual(Object.keys(P('cab 300, Priya nahi').owed), ['me', 'dee', 'rah']);
  assert.deepEqual(Object.keys(P('cab 300 split with Rahul and Deepak, Deepak ko hatao').owed), ['rah', 'me']);
});
t('corrections: add / bhi, new names too', () => {
  const d = P('lunch 600 with Deepak, add Amit');
  assert.deepEqual(Object.keys(d.owed), ['dee', 'me', 'new:amit']);
  assert.equal(Object.keys(P('chai 100, Amit bhi').owed).length, 5);
});
t('corrections: amount and payer', () => {
  assert.equal(P('Dinner 800 paid by Rahul, actually 1200').amount, 120000);
  assert.deepEqual(P('Dinner 800 paid by Rahul, actually 1200').paid, { rah: 120000 });
  assert.deepEqual(P('Dinner 800 paid by Rahul, no, paid by Deepak').paid, { dee: 80000 });
  assert.deepEqual(P('Dinner 800 paid by Rahul, paid by Deepak instead').paid, { dee: 80000 });
  assert.equal(P('Dinner 800 make it 950').amount, 95000);
});
t('corrections: split mode and rename', () => {
  const d = P('hotel 3000 between me and Deepak 70-30, actually equally');
  assert.deepEqual(d.owed, { me: 150000, dee: 150000 });
  assert.equal(P('800 food, call it team lunch').desc, 'Team lunch');
});

t('clean: blocks prototype keys and unknown categories', () => {
  const c = cleanGroup(JSON.parse('{"members":["__proto__","ok"],"people":{"__proto__":{"name":"x"}},"expenses":{"e1":{"id":"e1","category":"<img src onerror=x>","paid":{"__proto__":1,"a":2},"split":{"mode":"<b>","parts":{}}}}}'));
  assert.deepEqual(c.members, ['ok']);
  assert.deepEqual(Object.keys(c.people), []);
  assert.equal(c.expenses.e1.category, 'general');
  assert.equal(c.expenses.e1.split.mode, 'exact');
  assert.deepEqual(c.expenses.e1.paid, { a: 2 });
  assert.equal({}.polluted, undefined);
});

import { nextDate, dueRepeats } from '../js/repeat.js';
t('repeat: month end clamps and keeps the day', () => {
  const jan31 = new Date(2026, 0, 31, 12).getTime();
  const feb = new Date(nextDate(jan31, 'month'));
  assert.equal(feb.getMonth(), 1); assert.equal(feb.getDate(), 28);
  assert.equal(new Date(nextDate(new Date(2026, 0, 5, 12).getTime(), 'week')).getDate(), 12);
});
t('repeat: due copies, deterministic ids, no duplicates', () => {
  const start = new Date(2026, 0, 31, 12).getTime();
  const ex = { r1: { id: 'r1', date: start, repeat: { every: 'month' } } };
  const due = dueRepeats(ex, new Date(2026, 3, 15).getTime());
  assert.deepEqual(due.map((d) => d.id), ['r1-20260228', 'r1-20260331']);
  ex['r1-20260228'] = { id: 'r1-20260228', repeatOf: 'r1' };
  assert.deepEqual(dueRepeats(ex, new Date(2026, 3, 15).getTime()).map((d) => d.id), ['r1-20260331']);
  ex.r1.repeat.until = new Date(2026, 2, 1).getTime();
  assert.deepEqual(dueRepeats(ex, new Date(2026, 3, 15).getTime()), []);
});
t('parser: monthly / weekly / har mahine', () => {
  assert.equal(P('rent 25000 monthly').repeat, 'month');
  assert.equal(P('maid 3000 har mahine').repeat, 'month');
  assert.equal(P('cleaning 500 every week').repeat, 'week');
  assert.equal(P('dinner 800').repeat, null);
  assert.equal(P('rent 25000 every month').desc, 'Rent');
});

import { renameInText, parseRename } from '../js/parse.js';
t('heard: each person with the word that was said', () => {
  const d = P('dinner 800 paid by Dipak with Hemi');
  assert.deepEqual(d.heard, [{ id: 'dee', word: 'dipak' }, { id: 'new:hemi', word: 'hemi' }]);
});
t('rename in text: whole words, any case', () => {
  assert.equal(renameInText('Dinner with Hemi and hemi, Hemingway', 'hemi', 'Himi'), 'Dinner with Himi and Himi, Hemingway');
  assert.deepEqual(parseRename('rename Hemi to Himi'), { from: 'Hemi', to: 'Himi' });
  assert.deepEqual(parseRename("not Hemi, it's Himi"), { from: 'Hemi', to: 'Himi' });
  assert.deepEqual(parseRename('Hemi nahi Himi hai'), { from: 'Hemi', to: 'Himi' });
  assert.equal(parseRename('not Priya, Rahul paid'), null);
});

t('user case: shared by both of us, paid by a new person', () => {
  const c = { people: [{ id: 'me', name: 'Namit' }], members: ['me'], me: 'me', now: ctx.now };
  const d = parseExpense('₹3100 Petrol related and paid by HImani And shared by both of us Himani and Namit', c);
  assert.equal(d.amount, 310000);
  assert.equal(d.category, 'fuel');
  assert.deepEqual(d.newNames, [{ id: 'new:himani', name: 'Himani' }]);
  assert.deepEqual(d.paid, { 'new:himani': 310000 });
  assert.deepEqual(computeOwed(d.amount, d.split), { 'new:himani': 155000, me: 155000 });
  assert.equal(d.slots.who, 'ok');
});
t('both of us = me and the other person mentioned', () => {
  const d = P('cab 400 paid by Rahul, shared by both of us');
  assert.deepEqual(d.paid, { rah: 40000 });
  assert.deepEqual(Object.keys(d.owed).sort(), ['me', 'rah']);
  assert.deepEqual(Object.keys(P('lunch 500 hum dono ka, Deepak ne diya').owed).sort(), ['dee', 'me']);
});
t('shared by / split by / used by are who owes, not who paid', () => {
  const d = P('wifi 1000 paid by me shared by Rahul and Priya');
  assert.deepEqual(d.paid, { me: 100000 });
  assert.deepEqual(Object.keys(d.owed), ['rah', 'pri']);
  assert.deepEqual(P('paid by us, dinner 800').paid, { me: 20000, dee: 20000, rah: 20000, pri: 20000 });
});

import { routeOf } from '../js/telemetry.js';
t('crash texts carry no names, links or keys, and still say where', () => {
  let bad; try { JSON.parse('Priya owes 500 for dinner'); } catch (e) { bad = e; }
  assert.ok(!/Priya/.test(scrub(bad.message)) && !/Priya/.test(scrub(bad.stack)));
  const key = 'k'.repeat(23) + '1';
  assert.ok(!scrub(`Failed at https://x.dev/#/join/abcd1234~${key}`).includes('abcd1234'));
  assert.ok(!scrub('bad ' + key).includes('kkk'));
  assert.equal(scrub("'Rahul Sharma 1200' is not a valid selector"), "'…' is not a valid selector");
  for (const x of ["Cannot read properties of undefined (reading 'foo')", 'TypeError: x is not a function\n    at saveDraft (https://gethisaab.pages.dev/js/app.js:1766:12)']) assert.equal(scrub(x), x);
});
t('telemetry routes never carry ids or keys', () => {
  assert.equal(routeOf('/g/abc123/balances'), '/g/:id/balances');
  assert.equal(routeOf('/join/grp1~SECRETKEY?as=x'), '/join/:id');
  assert.equal(routeOf('/add?q=dinner 500 with Priya'), '/add');
  assert.equal(routeOf('/e/xyz'), '/e/:id');
});

t('dash note style: amount - what - payer', () => {
  const c = { people: [{ id: 'me', name: 'Namit' }, { id: 'jj', name: 'Jeeju', aliases: ['deepak'] }], members: ['me', 'jj'], me: 'me', now: ctx.now };
  const a = parseExpense('3810 petrol - jeeju', c);
  assert.deepEqual(a.paid, { jj: 381000 }); assert.equal(a.desc, 'Petrol'); assert.equal(Object.keys(a.split.parts).length, 2);
  const b = parseExpense('8000 - jim corbett room - namit', c);
  assert.deepEqual(b.paid, { me: 800000 }); assert.equal(b.desc, 'Jim corbett room');
  const d = parseExpense('950 - shopping - namit personal', c);
  assert.deepEqual(computeOwed(d.amount, d.split), { me: 95000 });
  assert.equal(parseExpense('dinner 500 - rahul and priya split', c).paid.me, 50000); // not a payer tail
});

import { diffEntry, describe as describeHist, revertPatch } from '../js/history.js';
t('history: flags lowered amount and self-removal, revert restores', () => {
  const before = { id: 'e1', desc: 'Safari', amount: 600000, paid: { n: 600000 }, owed: { n: 300000, d: 300000 } };
  const after = { ...before, amount: 400000, paid: { n: 400000 }, owed: { n: 400000 }, editedBy: 'd' };
  const h = diffEntry(before, after);
  const r = describeHist(h, (x) => ({ n: 'Namit', d: 'Deepak' })[x] || x, (p) => '₹' + p / 100);
  assert.deepEqual(r.flags.sort(), ['amount_down', 'self_removed']);
  assert.match(r.text, /Deepak changed Safari: amount ₹6000 → ₹4000/);
  const p = revertPatch(h);
  assert.equal(p.amount, 600000);
  assert.deepEqual(p.owed, { n: 300000, d: 300000 });
  assert.equal(diffEntry(before, { ...before, updatedAt: 9 }), null); // no real change, no entry
});

t('history: undoing a removal is not flagged as lowering own share', () => {
  const before = { id: 'e1', desc: 'Safari', amount: 400000, paid: { n: 400000 }, owed: { n: 400000 } };
  const after = { ...before, amount: 600000, paid: { n: 600000 }, owed: { n: 300000, d: 300000 }, editedBy: 'n' };
  assert.deepEqual(describeHist(diffEntry(before, after), (x) => x, String).flags, []);
  const sneaky = { ...before, owed: { n: 100000, d: 300000 }, editedBy: 'n' };
  assert.deepEqual(describeHist(diffEntry({ ...before, owed: { n: 200000, d: 200000 } }, sneaky), (x) => x, String).flags, ['self_share_down']);
});

import { budgetStatus } from '../js/money.js';
t('budget pace: per day left and on-track', () => {
  const start = new Date(2026, 10, 1, 9).getTime(), end = new Date(2026, 10, 10, 9).getTime();
  const b = budgetStatus({ budget: 5000000, spent: 2000000, start, end, now: new Date(2026, 10, 4, 20).getTime() });
  assert.equal(b.left, 3000000); assert.equal(b.pct, 40); assert.equal(b.daysLeft, 6);
  assert.equal(b.perDayLeft, 500000); assert.equal(b.perDaySoFar, 500000); assert.equal(b.onTrack, true);
  const over = budgetStatus({ budget: 100000, spent: 150000 });
  assert.equal(over.over, true); assert.equal(over.pct, 150); assert.equal(over.daysLeft, null);
});

import { searchAll, highlight } from '../js/search.js';
t('search: words AND, people, groups, amounts, categories', () => {
  const state = {
    people: { me: { id: 'me', name: 'Namit' }, d: { id: 'd', name: 'Deepak' } },
    groups: { g1: { id: 'g1', name: 'Nainital trip' }, g2: { id: 'g2', name: 'Flat', deleted: true } },
    expenses: {
      a: { id: 'a', gid: 'g1', desc: 'Safari', amount: 600000, date: 3, category: 'fun', paid: { me: 600000 }, owed: { me: 300000, d: 300000 } },
      b: { id: 'b', gid: 'g1', desc: 'Petrol', amount: 381000, date: 2, category: 'fuel', paid: { d: 381000 }, owed: { me: 190500, d: 190500 } },
      c: { id: 'c', gid: 'g2', desc: 'Safari old', amount: 100, date: 1, paid: {}, owed: {} },
    },
  };
  assert.deepEqual(searchAll(state, 'safari').expenses.map((e) => e.id), ['a']); // deleted group hidden
  assert.deepEqual(searchAll(state, 'deepak petrol').expenses.map((e) => e.id), ['b']);
  assert.deepEqual(searchAll(state, '3810').expenses.map((e) => e.id), ['b']);
  assert.deepEqual(searchAll(state, 'diesel').expenses.map((e) => e.id), ['b']);
  assert.deepEqual(searchAll(state, 'naini').groups.map((g) => g.id), ['g1']);
  assert.deepEqual(searchAll(state, 'dee').people.map((p) => p.id), ['d']);
  assert.equal(highlight('<b>Safari</b>', 'saf', (s) => s.replace(/</g, '&lt;')), '&lt;b><mark>Saf</mark>ari&lt;/b>');
});

import { groupToCSV, splitwiseRows } from '../js/share.js';
t('CSV export round-trips through the Splitwise importer', () => {
  const members = [{ id: 'n', name: 'Namit' }, { id: 'd', name: 'Deepak, Jr' }];
  const expenses = [
    { date: new Date(2026, 9, 24).getTime(), desc: 'Petrol "full tank"', category: 'fuel', amount: 381000, paid: { d: 381000 }, owed: { n: 190500, d: 190500 } },
    { date: new Date(2026, 9, 25).getTime(), desc: '=HYPERLINK("x")', category: 'fun', amount: 600000, paid: { n: 600000 }, owed: { n: 300000, d: 300000 } },
  ];
  const csv = groupToCSV({ expenses, members, name: 'Nainital', cur: 'INR' });
  assert.ok(!csv.includes('\n=HYPERLINK'), 'formula cells are neutralised');
  const back = splitwiseRows(csv);
  assert.deepEqual(back.names, ['Namit', 'Deepak, Jr']);
  assert.equal(back.rows.length, 2); // "Total balance" row is skipped by the importer
  assert.equal(back.rows[0].amount, 381000);
  assert.deepEqual(back.rows[0].nets, [['Namit', -190500], ['Deepak, Jr', 190500]]);
  assert.match(csv.trim().split('\n').pop(), /Total balance,,,INR,1095.00,-1095.00$/);
});

t('merge: bill photo id travels with the expense, junk ids dropped', () => {
  const c = cleanGroup({ expenses: { e1: { id: 'e1', receiptId: 'abc123xyz', amount: 1 }, e2: { id: 'e2', receiptId: '../etc/passwd', amount: 1 } } });
  assert.equal(c.expenses.e1.receiptId, 'abc123xyz');
  assert.equal(c.expenses.e2.receiptId, undefined);
});

import { dueNudges } from '../js/money.js';
t('nudges: owed 7+ days and not reminded this week', () => {
  const now = new Date(2026, 10, 20).getTime(), d = (n) => now - n * 864e5;
  const ex = [
    { kind: 'expense', date: d(12), paid: { me: 1000 }, owed: { r: 500, me: 500 } },
    { kind: 'expense', date: d(2), paid: { me: 1000 }, owed: { p: 500, me: 500 } },
    { kind: 'settle', date: d(9), paid: { k: 100 }, owed: { me: 100 } },
    { kind: 'expense', date: d(10), paid: { me: 600 }, owed: { k: 300, me: 300 } },
    { kind: 'expense', date: d(3), paid: { me: 800 }, owed: { k: 400, me: 400 } },
  ];
  const r = dueNudges({ r: 500, p: 500, k: 400, x: -200 }, ex, 'me', { r: d(3) }, now);
  const by = Object.fromEntries(r.map((n) => [n.pid, n]));
  assert.equal(by.r.days, 12); assert.equal(by.r.due, false); // reminded 3 days ago
  assert.equal(by.p.due, false); // only 2 days old
  assert.equal(by.k.days, 3); // counted from after the settle-up
  assert.equal(by.x, undefined); // I owe x, not a nudge
  assert.equal(dueNudges({ r: 500 }, ex, 'me', {}, now)[0].due, true);
});

import { admit, guard, applyRoleOps, adminPids, pendingClaims } from '../js/access.js';
t('roles: creator is admin, members add and edit only their own', () => {
  let acc = admit(null, 'devA', 'namit', true);
  acc = admit(acc, 'devB', 'deepak', false);
  const A = { pid: 'namit', admin: acc.devA.admin }, B = { pid: 'deepak', admin: acc.devB.admin };
  assert.equal(A.admin, true); assert.equal(B.admin, false);
  const stored = { name: 'Trip', nameAt: 1, members: ['namit', 'deepak'], people: { namit: { name: 'Namit' }, deepak: { name: 'Deepak' } }, meta: null,
    expenses: { e1: { id: 'e1', by: 'namit', amount: 600, paid: { namit: 600 }, owed: { namit: 300, deepak: 300 }, updatedAt: 1 }, e2: { id: 'e2', by: 'deepak', amount: 100, paid: { deepak: 100 }, owed: { deepak: 100 }, updatedAt: 1 } }, comments: {} };
  const inc = { ...stored, name: 'Hacked', nameAt: 9, members: ['namit', 'deepak', 'stranger'],
    expenses: { e1: { ...stored.expenses.e1, amount: 1, updatedAt: 5 }, e2: { ...stored.expenses.e2, amount: 200, updatedAt: 5 },
      e3: { id: 'e3', by: 'deepak', amount: 50, paid: { deepak: 50 }, owed: { namit: 25, deepak: 25 }, updatedAt: 5 },
      e4: { id: 'e4', by: 'deepak', amount: 50, paid: { deepak: 50 }, owed: { ghost: 50 }, updatedAt: 5 } } };
  const r = guard(stored, inc, B);
  assert.deepEqual(r.denied.sort(), ['e1', 'e4']);          // someone else's entry, unknown person
  assert.equal(r.inc.expenses.e2.amount, 200);              // own entry ok
  assert.ok(r.inc.expenses.e3);                             // new entry ok
  assert.equal(r.inc.name, 'Trip');                         // no rename
  assert.deepEqual(r.inc.members, ['namit', 'deepak']);     // no adding people
  assert.deepEqual(guard(stored, inc, A).denied, []);       // admin can do all of it
  const acc2 = applyRoleOps(acc, { admins: { deepak: true } }, B); // member cannot promote
  assert.equal(acc2.devB.admin, false);
  const acc3 = applyRoleOps(acc, { admins: { deepak: true } }, A);
  assert.deepEqual(adminPids(acc3).sort(), ['deepak', 'namit']);
  assert.equal(applyRoleOps(acc, { admins: { namit: false } }, A).devA.admin, true); // never zero admins
  const late = admit(acc, 'devC', 'namit', false);          // new phone claiming someone else's name
  assert.equal(late.devC.admin, false);
  assert.equal(late.devC.pid, null);                        // cannot edit Namit's entries yet
  assert.equal(guard(stored, inc, { pid: late.devC.pid, admin: false }).inc.expenses.e2, undefined); // not even Deepak's
  assert.deepEqual(pendingClaims(late), [{ id: 'devC', wants: 'namit', at: late.devC.at }]);
  const ok = applyRoleOps(late, { approve: ['devC'] }, A);
  assert.equal(ok.devC.pid, 'namit');
  assert.equal(applyRoleOps(late, { approve: ['devC'] }, B).devC.pid, null); // members cannot approve
});

t('roles: promoting someone who has not joined yet sticks, and their phone becomes admin', () => {
  let acc = admit(null, 'devA', 'namit', true);
  const A = { pid: 'namit', admin: true };
  acc = applyRoleOps(acc, { admins: { jeeju: true } }, A);
  assert.deepEqual(adminPids(acc).sort(), ['jeeju', 'namit']);   // badge shows right away
  acc = admit(acc, 'devJ', 'jeeju', false);
  assert.equal(acc.devJ.admin, true);                              // their phone joins as admin
  assert.equal(acc.devJ.pid, 'jeeju');                             // the seat does not block the claim
  acc = applyRoleOps(acc, { admins: { jeeju: false } }, A);
  assert.equal(acc.devJ.admin, false);
  assert.deepEqual(adminPids(acc), ['namit']);
  assert.equal(applyRoleOps(acc, { admins: { namit: false } }, A).devA.admin, true); // never zero admin phones
});

t('roles: a removed person cannot add or change anything', () => {
  const stored = { name: 'Trip', nameAt: 1, members: ['namit', 'deepak'], people: { namit: { name: 'Namit' }, deepak: { name: 'Deepak' } }, meta: { removed: ['deepak'], at: 2 },
    expenses: { e1: { id: 'e1', by: 'deepak', amount: 100, paid: { deepak: 100 }, owed: { deepak: 100 }, updatedAt: 1 } }, comments: {} };
  const inc = { ...stored, expenses: { ...stored.expenses, e1: { ...stored.expenses.e1, amount: 1, updatedAt: 5 }, e9: { id: 'e9', by: 'deepak', amount: 5, paid: { deepak: 5 }, owed: { namit: 5 }, updatedAt: 5 } } };
  const r = guard(stored, inc, { pid: 'deepak', admin: false });
  assert.deepEqual(r.denied.sort(), ['e1', 'e9']);
  assert.deepEqual(r.inc.expenses, {});
});

import { vapidJWT, allowedEndpoint } from '../js/webpush.js';
import { readFileSync } from 'node:fs';
t('web push: VAPID JWT verifies with the public key; only real push services allowed', async () => {
  const { pub, jwk } = JSON.parse(readFileSync(new URL('../.vapid.json', import.meta.url)));
  const jwt = await vapidJWT('https://fcm.googleapis.com', jwk, 'https://gethisaab.pages.dev');
  const [h, c, s] = jwt.split('.');
  const key = await crypto.subtle.importKey('raw', Buffer.from(pub, 'base64url'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, Buffer.from(s, 'base64url'), new TextEncoder().encode(`${h}.${c}`));
  assert.ok(ok);
  const claims = JSON.parse(Buffer.from(c, 'base64url'));
  assert.equal(claims.aud, 'https://fcm.googleapis.com');
  assert.ok(allowedEndpoint('https://fcm.googleapis.com/fcm/send/abc'));
  assert.ok(allowedEndpoint('https://web.push.apple.com/QK'));
  assert.ok(!allowedEndpoint('https://evil.example.com/x'));
  assert.ok(!allowedEndpoint('http://fcm.googleapis.com/x'));
});

import { pushLines } from '../js/webpush.js';
t('push: notification text names who did what, caps long batches, uses the group currency', () => {
  const data = { name: 'Nainital', people: { a: { name: 'Deepak Kumar' } }, meta: { cur: '$' } };
  const r = pushLines([{ by: 'a', kind: 'add', desc: 'Dinner', amount: 120000 }], data);
  assert.equal(r.title, 'Nainital');
  assert.equal(r.body, 'Deepak added Dinner · $1,200');
  const many = Array.from({ length: 7 }, (_, i) => ({ by: 'zz', kind: 'delete', desc: 'x' + i, amount: 100 }));
  const m = pushLines(many, { name: 'T', people: {} });
  assert.equal(m.body.split('\n').length, 5);
  assert.match(m.body, /^Someone deleted x3 · ₹1/);
  assert.match(m.body, /and 3 more$/);
});
import { nextNudgeAt } from '../js/webpush.js';
t('push: weekly nudge lands on the next Sunday 10:00 local', () => {
  const at = (s) => new Date(nextNudgeAt(new Date(s)));
  assert.equal(at('2026-11-08T09:00:00').toString(), new Date('2026-11-08T10:00:00').toString()); // Sunday, before 10
  assert.equal(at('2026-11-08T10:00:00').toString(), new Date('2026-11-15T10:00:00').toString()); // Sunday at 10: next week
  assert.equal(at('2026-11-11T18:30:00').toString(), new Date('2026-11-15T10:00:00').toString()); // Wednesday
});

const mem = new Map();
globalThis.localStorage ||= { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.addEventListener ||= () => {};
const Store = await import('../js/store.js');
t('a link that was changed by hand is refused, and an unknown currency is dropped', async () => {
  const { packGroup, unpackGroup } = await import('../js/share.js'), P = (id) => ({ id, name: id });
  const state = (cur, owed = { a: 50, b: 50 }) => ({ me: 'a', settings: { cur: '₹' }, people: { a: P('a'), b: P('b') }, groups: { g: { id: 'g', name: 'G', members: ['a', 'b'], removed: ['b'], cur } }, expenses: { e: { id: 'e', gid: 'g', desc: 'x', amount: 100, date: 1, category: 'food', paid: { a: 100 }, owed } } });
  const ok = await unpackGroup(await packGroup(state('$'), 'g')); assert.deepEqual([ok.c, ok.r], ['$', [1]]);
  assert.equal((await unpackGroup(await packGroup(state('<img src=x>'), 'g'))).c, null);
  await assert.rejects(async () => unpackGroup(await packGroup(state('$', { a: 'lots' }), 'g')));
});
t('voice: people who share a first name', () => {
  const ask = (names, text) => { const people = names.map((n, i) => ({ id: 'p' + i, name: n })), nm = (id) => people.find((p) => p.id === id)?.name || id, r = parseExpense(text, { people, members: people.map((p) => p.id), me: 'p0' }); return [r.amount / 100, Object.keys(r.paid).map(nm).join('+'), Object.keys(r.split.parts).map(nm).sort().join('+')]; };
  const two = ['Namit', 'Rahul Jain', 'Rahul Mehta', 'Priya'], all = [...two].sort().join('+'), num = ['Namit', 'Rahul', 'Rahul 2', 'Priya'], nall = [...num].sort().join('+');
  for (const [names, text, ...want] of [
    [num, 'dinner 1200 paid by Rahul 2', 1200, 'Rahul 2', nall], [num, 'Rahul 2 paid 1200 for dinner', 1200, 'Rahul 2', nall], [num, 'Rahul paid 1200 for dinner', 1200, 'Rahul', nall],
    [num, 'cab 300 with Rahul 2', 300, 'Namit', 'Namit+Rahul 2'], [num, 'cab 300 with Rahul and Rahul 2', 300, 'Namit', 'Namit+Rahul+Rahul 2'], [num, 'Rahul paid 2 thousand for hotel', 2000, 'Rahul', nall],
    [two, 'dinner 1200 paid by Mehta', 1200, 'Rahul Mehta', all], [two, 'Mehta paid 1200 for dinner', 1200, 'Rahul Mehta', all], [two, 'cab 300 with Mehta', 300, 'Namit', 'Namit+Rahul Mehta'],
    [two, 'Mehta sweets 500', 500, 'Namit', all], [['Namit', 'Rahul Jain', 'Priya Jain'], 'cab 300 with Rahul', 300, 'Namit', 'Namit+Rahul Jain'],
    [['Rahul Jain', 'Priya', 'Rahul Mehta'], 'dinner 1200 paid by Rahul', 1200, 'Rahul Mehta', 'Priya+Rahul Jain+Rahul Mehta'],
  ]) assert.deepEqual(ask(names, text), want, text);
});
t('voice: a name or amount put right by saying it', () => {
  const names = ['Namit', 'Rahul', 'Priya', 'Deepak'], two = ['Namit', 'Rahul Jain', 'Rahul Mehta', 'Priya'];
  for (const [list, first, then, amount, payer, owed] of [
    [names,'dinner 1200 paid by Rahul','not Rahul, Priya',1200,'Priya','all'],[names,'dinner 1200 paid by Rahul','no not Rahul Priya',1200,'Priya','all'],[names,'dinner 1200 paid by Rahul','Priya not Rahul',1200,'Priya','all'],
    [names,'dinner 1200 paid by Rahul','it was Priya not Rahul',1200,'Priya','all'],[names,'dinner 1200 paid by Rahul','sorry I meant Priya not Rahul',1200,'Priya','all'],[names,'dinner 1200 paid by Rahul','Priya instead of Rahul',1200,'Priya','all'],
    [names,'dinner 1200 paid by Rahul','make it Priya instead of Rahul',1200,'Priya','all'],[names,'dinner 1200 paid by Rahul','Rahul nahi Priya',1200,'Priya','all'],[names,'dinner 1200 paid by Rahul','Rahul ki jagah Priya',1200,'Priya','all'],
    [names,'dinner 1200 paid by Rahul','replace Rahul with Priya',1200,'Priya','all'],[names,'dinner 1200 paid by Rahul','not Rahul, me',1200,'Namit','all'],[names,'dinner 1200 paid by Rahul',"not Rahul, it's Zoya",1200,'new:zoya','all+new:zoya'],
    [names,'cab 300 with Rahul','not Rahul, Priya',300,'Namit','Namit+Priya'],[names,'cab 300 with Rahul','with Priya not Rahul',300,'Namit','Namit+Priya'],[names,'cab 300 with Rahul','not with Rahul, with Priya',300,'Namit','Namit+Priya'],
    [two,'cab 300 with Rahul Jain','not Rahul Jain, Rahul Mehta',300,'Namit','Namit+Rahul Mehta'],[two,'cab 300 with Rahul',"not Rahul Jain, it's Rahul Mehta",300,'Namit','Namit+Rahul Mehta'],[two,'cab 300 with Rahul','change Rahul Jain to Rahul Mehta',300,'Namit','Namit+Rahul Mehta'],[two,'cab 300 with Rahul','not Jain, Mehta',300,'Namit','Namit+Rahul Mehta'],
    [names,'dinner 1200','not Rahul',1200,'Namit','Deepak+Namit+Priya'],[names,'dinner 1200 paid by Priya','with everyone not Rahul',1200,'Priya','Deepak+Namit+Priya'],[names,'cab 300 with Rahul','and Priya',300,'Namit','Namit+Priya+Rahul'],
    [names,'dinner 1200 paid by Rahul','change amount to 1500',1500,'Rahul','all'],[names,'dinner 1200 paid by Rahul','change 1200 to 1500',1500,'Rahul','all'],[names,'dinner 1200 paid by Rahul','not 1200, 1500',1500,'Rahul','all'],[names,'dinner 1200 paid by Rahul','1500 not 1200',1500,'Rahul','all'],
  ]) {
    const people = list.map((n, i) => ({ id: 'p' + i, name: n })), ctx = { people, members: people.map((p) => p.id), me: 'p0' }, nm = (ids) => ids.map((id) => people.find((p) => p.id === id)?.name || id).sort().join('+');
    const r = parseExpense(correctName(first, then, ctx)?.text ?? sayAgain(first, then, ctx) ?? `${first}, ${then}`, ctx);
    const want = owed.startsWith('all') ? [...list, ...owed.split('+').slice(1)].sort().join('+') : owed;
    assert.deepEqual([r.amount / 100, nm(Object.keys(r.paid)), nm(Object.keys(r.split.parts))], [amount, payer, want], `${first} >> ${then}`);
  }
  const ctx = { people: [{ id: 'a', name: 'Namit' }, { id: 'b', name: 'Priya' }], members: ['a', 'b'], me: 'a' };
  assert.deepEqual(Object.keys(parseExpense('cab 300 with everyone not Priya', ctx).split.parts), ['a']);
  const four = names.map((n, i) => ({ id: 'p' + i, name: n })), c4 = { people: four, members: four.map((p) => p.id), me: 'p0' };
  for (const [said, want] of [['dinner 1200 paid by Rahul not Rahul Priya', 'dinner 1200 paid by Priya'], ['dinner 1200 paid by Rahul, sorry I meant Priya not Rahul', 'dinner 1200 paid by Priya'], ['cab 300 with Rahul Rahul nahi Priya', 'cab 300 with Priya'], ['cab 300 with Rahul Priya instead of Rahul', 'cab 300 with Priya'],
    ...['dinner 1200 paid by Rahul with Priya not Rahul', 'dinner 1200 with everyone not Rahul Priya', 'cab 300 with Rahul not Priya', 'dinner 1200 paid by Rahul, Priya did not eat', 'change 500 paid by Rahul'].map((x) => [x, x])]) assert.equal(fixSaid(said, c4), want, said);
});
t('the app keeps to what iPhones on iOS 15.0 can run', () => {
  // Lookbehind (iOS 16.4) stops the whole app from loading; the others stop the screen that uses them.
  const tooNew = /\(\?<[!=]|\.at\(|\.findLast|\.to(?:Sorted|Reversed|Spliced)\(|structuredClone|Object\.(?:hasOwn|groupBy)|withResolvers|fromAsync|AbortSignal\.(?:any|timeout)/;
  const dir = new URL('../js/', import.meta.url), bad = readdirSync(dir).filter((f) => f.endsWith('.js')).flatMap((f) => readFileSync(new URL(f, dir), 'utf8').split('\n').flatMap((l, i) => (tooNew.test(l) ? [`${f}:${i + 1}`] : [])));
  assert.deepEqual(bad, []);
});
t('account: what two phones changed in one group before they met is all kept, whoever saves first', () => {
  const g = { id: 'g', name: 'Goa', members: ['me', 'r', 'p'], createdAt: 1, updatedAt: 10, metaAt: 10 }, base = { v: 1, me: 'me', people: Object.fromEntries(['me', 'r', 'p'].map((id) => [id, { id, name: id, createdAt: 1 }])), groups: { g }, expenses: {}, history: { g: [{ at: 1, eid: 'x' }] }, settings: {} };
  const A = structuredClone(base), B = structuredClone(base);
  // One phone renames, removes r and adds d; the other, a little later, sets a budget and adds h.
  Object.assign(A.groups.g, { name: 'Goa 2027', nameAt: 20, members: ['me', 'r', 'p', 'd'], removed: ['r'], gone: { r: 21 }, metaAt: 21, updatedAt: 22 }); A.people.d = { id: 'd', name: 'Deepak', createdAt: 22 }; A.history.g.push({ at: 23, eid: 'a' });
  Object.assign(B.groups.g, { budget: 5000, metaAt: 30, members: ['me', 'r', 'p', 'h'], updatedAt: 31 }); B.people.h = { id: 'h', name: 'Himi', createdAt: 31 }; B.history.g.push({ at: 32, eid: 'b' });
  for (const [x, y] of [[A, B], [B, A]]) {
    const m = mergeState(structuredClone(x), structuredClone(y)), r = m.groups.g;
    assert.equal(r.name, 'Goa 2027'); assert.equal(r.budget, 5000); assert.deepEqual([...r.members].sort(), ['d', 'h', 'me', 'p', 'r']); assert.deepEqual(r.removed, ['r']);
    assert.deepEqual(m.history.g.map((e) => e.at), [1, 23, 32]);
    assert.deepEqual(mergeState(structuredClone(m), structuredClone(y)).groups.g.members.length, 5);
  }
  // Added back on the phone that knew: stays back.
  const C = structuredClone(A); Object.assign(C.groups.g, { removed: [], gone: { r: -40 }, metaAt: 40, updatedAt: 40 });
  assert.deepEqual(mergeState(structuredClone(A), C).groups.g.removed, []); assert.deepEqual(mergeState(structuredClone(C), A).groups.g.removed, []);
  // Removed by the app before `gone`, which keeps only the list: it counts, unless the add-back came later.
  const L = structuredClone(base); Object.assign(L.groups.g, { removed: ['p'], metaAt: 45 }); const N = structuredClone(C); N.groups.g.updatedAt = 60;
  assert.deepEqual(mergeState(structuredClone(N), L).groups.g.removed, ['p']); assert.deepEqual(mergeState(structuredClone(L), N).groups.g.removed, ['p']);
  const E = structuredClone(base); Object.assign(E.groups.g, { removed: ['r'], metaAt: 35 }); assert.deepEqual(mergeState(structuredClone(E), C).groups.g.removed, []);
  // Deleted here, an older copy there: stays deleted.
  const D = structuredClone(A); Object.assign(D.groups.g, { deleted: true, updatedAt: 50 }); assert.equal(mergeState(structuredClone(A), D).groups.g.deleted, true); assert.equal(mergeState(D, A).groups.g.deleted, true);
});
const mergeGroupT = await import('../js/merge.js');
t('merge: a bill file taken off stays off, also after an old phone sends it back', () => {
  const e = (o) => cleanGroup({ name: 'T', nameAt: 1, members: ['a'], people: {}, expenses: { e1: { id: 'e1', amount: 100, by: 'a', createdAt: 1, updatedAt: 5, receiptId: 'photo1', ...o } } });
  const off = mergeGroupT.mergeGroup(e({}), e({ updatedAt: 6, receiptId: undefined, picOff: 'photo1' }));
  assert.deepEqual([off.expenses.e1.receiptId, off.expenses.e1.picOff], [undefined, 'photo1']);
  // The admin takes files off without a new version time: the copy that knows wins the tie, both ways round.
  const drop = e({ receiptId: undefined, picOff: 'photo1' });
  for (const [x, y] of [[e({}), drop], [drop, e({})]]) assert.equal(mergeGroupT.mergeGroup(x, y).expenses.e1.receiptId, undefined);
  // An older app edits the amount: it sends the file id and not the mark.
  const old = mergeGroupT.mergeGroup(off, mergeGroupT.carry(off, e({ updatedAt: 9, amount: 200 }))).expenses.e1;
  assert.deepEqual([old.amount, old.receiptId, old.picOff], [200, undefined, 'photo1']);
  // A new file after that is kept.
  assert.equal(mergeGroupT.mergeGroup(off, e({ updatedAt: 9, receiptId: 'photo2', picOff: 'photo1' })).expenses.e1.receiptId, 'photo2');
});
t('merge: the group setting to save bill files travels, and an older phone cannot reset it', () => {
  const g = (meta) => cleanGroup({ name: 'T', nameAt: 1, members: ['a'], people: {}, expenses: {}, meta });
  const off = g({ at: 5, files: false });
  assert.equal(off.meta.files, false);
  assert.equal('files' in g({ at: 5 }).meta, false);
  assert.equal(mergeGroupT.mergeGroup(off, g({ at: 9, budget: 100 })).meta.files, false);
  assert.equal(mergeGroupT.mergeGroup(off, g({ at: 9, files: true })).meta.files, true);
});
t('groups: a phone on the version before can remove someone who was added back, and its old list brings nobody back', () => {
  const G = (meta) => mergeGroupT.cleanGroup({ name: 'G', members: ['a', 'b', 'c'], people: {}, expenses: {}, meta }), out = (a, b) => mergeGroupT.mergeGroup(G(a), G(b)).meta.removed;
  const here = { removed: [], gone: { b: -50 }, at: 50 };
  assert.deepEqual(out(here, { removed: ['b'], at: 60 }), ['b']); assert.deepEqual(out(here, { removed: ['b'], at: 40 }), []);
  assert.deepEqual(out({ removed: ['c'], gone: { c: 50 }, at: 50 }, { removed: [], at: 60 }), ['c']);
  assert.deepEqual(out(here, { removed: [], gone: { b: -50 }, at: 60 }), []);
});
t('groups: the latest change comes first, deleted expenses do not count, and 40 groups with 5,000 expenses are quick', () => {
  const was = Store.state, over = (groups, expenses) => { Store.state.groups = groups; Store.state.expenses = expenses; }, keep = [was.groups, was.expenses];
  const G = (id, createdAt, x = {}) => ({ id, name: id, members: [], createdAt, ...x }), E = (gid, updatedAt, deleted) => ({ gid, updatedAt, deleted });
  over({ a: G('a', 1), b: G('b', 2), c: G('c', 3), d: G('d', 99, { archived: true }), e: G('e', 98, { deleted: true }) }, { 1: E('a', 50), 2: E('b', 60, true), 3: E('d', 70), 4: E('gone', 80) });
  assert.equal(Store.groupList().map((g) => g.id).join(), 'a,c,b');
  over(Object.fromEntries(Array.from({ length: 40 }, (_, i) => ['g' + i, G('g' + i, i)])), Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [i, E('g' + (i * 7) % 40, 1e6 + i)])));
  const at = performance.now(); Store.groupList(); assert.ok(performance.now() - at < 60, 'slow');
  over(...keep);
});
t('restore: a backup never brings another phone\'s push subscription', () => {
  Store.state.settings.push = 'https://fcm.googleapis.com/fcm/send/THIS-PHONE';
  Store.replaceState({ v: 1, people: {}, groups: {}, expenses: {}, settings: { theme: 'light', push: 'https://fcm.googleapis.com/fcm/send/OLD-PHONE', pushAt: 1 } });
  assert.equal(Store.state.settings.push, 'https://fcm.googleapis.com/fcm/send/THIS-PHONE');
  assert.equal(Store.state.settings.theme, 'light');
  assert.equal(Store.state.settings.pushAt, undefined);
});

const SyncM = await import('../js/sync.js');
t('push: a live group removed from this phone tells the server to stop pinging it', async () => {
  const sent = [];
  globalThis.navigator ||= { onLine: true };
  globalThis.fetch = async (url, o) => { sent.push(JSON.parse(o.body)); return { ok: true, status: 200, json: async () => ({ data: null, hist: [] }) }; };
  Store.state.settings.push = 'https://fcm.googleapis.com/fcm/send/P';
  Store.state.groups.lg = { id: 'lg', name: 'Trip', members: [], live: { key: 'k'.repeat(24), map: {} } };
  await SyncM.sync('lg', { push: false });
  Store.state.groups.lg.deleted = true;
  await SyncM.sync('lg', { push: false });
  assert.deepEqual(sent.map((b) => b.push), ['https://fcm.googleapis.com/fcm/send/P', '']);
});

import { verifyGoogleToken, makeSession, readSession } from '../js/auth.js';
import { mergeState, backupPayload, absorb } from '../js/backup.js';
{
  // A Google-style RS256 token signed with a throwaway key.
  const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const pub = { ...(await crypto.subtle.exportKey('jwk', kp.publicKey)), kid: 'k1' };
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const sign = async (claims, kid = 'k1') => { const h = enc({ alg: 'RS256', kid }), p = enc(claims); return `${h}.${p}.${Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, new TextEncoder().encode(`${h}.${p}`))).toString('base64url')}`; };
  const CID = 'abc.apps.googleusercontent.com';
  const good = { aud: CID, iss: 'https://accounts.google.com', sub: '1234', email: 'a@b.c', name: 'Asha', exp: Math.floor(Date.now() / 1000) + 600 };
  const ok = await verifyGoogleToken(await sign(good), CID, [pub]);
  const bad = async (claims, kid) => verifyGoogleToken(await sign(claims, kid), CID, [pub]).then(() => 'accepted', (e) => e.message);
  const tampered = (await sign(good)).replace(/\.[^.]+\./, '.' + enc({ ...good, sub: '999' }) + '.');
  const results = [ok.sub, await bad({ ...good, aud: 'someone-else' }), await bad({ ...good, iss: 'evil.com' }), await bad({ ...good, exp: 1 }), await bad(good, 'k9'), await verifyGoogleToken(tampered, CID, [pub]).then(() => 'accepted', (e) => e.message)];
  const s = await makeSession('0123456789abcdef0123456789abcdef', 'secret');
  const sess = [await readSession(s, 'secret'), await readSession(s, 'other'), await readSession(s.slice(0, -2) + 'xx', 'secret'), await readSession(await makeSession('0123456789abcdef0123456789abcdef', 'secret', -1), 'secret')];
  t('google sign-in: only a valid, unexpired token for our client id is accepted; sessions cannot be forged', () => {
    assert.deepEqual(results, ['1234', 'wrong audience', 'wrong issuer', 'expired', 'unknown key', 'bad signature']);
    assert.deepEqual([sess[0].u, ...sess.slice(1)], ['0123456789abcdef0123456789abcdef', null, null, null]);
    assert.ok(Math.abs(sess[0].at - Date.now()) < 5000);
  });
}
t('account backup: merging two phones keeps everything, newer edit wins, settings stay per phone', () => {
  const A = { v: 1, me: 'me1', people: { me1: { id: 'me1', name: 'Namit', createdAt: 1 } }, groups: { g1: { id: 'g1', name: 'Goa', members: ['me1'], createdAt: 1, live: { key: 'K', map: {}, sig: 'x', histSeq: 9 } } }, expenses: { e1: { id: 'e1', amount: 100, updatedAt: 5 }, e2: { id: 'e2', amount: 200, updatedAt: 9 } }, comments: {}, history: {}, settings: { theme: 'dark', push: 'P' } };
  const B = { v: 1, me: 'me1', people: { me1: { id: 'me1', name: 'Namit', createdAt: 1 } }, groups: { g1: { id: 'g1', name: 'Goa trip', nameAt: 7, members: ['me1'], createdAt: 1, live: { key: 'K', map: {}, sig: 'y', histSeq: 2 } }, g2: { id: 'g2', name: 'Flat', createdAt: 3, members: ['me1'] } }, expenses: { e1: { id: 'e1', amount: 150, updatedAt: 8 }, e2: { id: 'e2', amount: 999, updatedAt: 3 }, e3: { id: 'e3', amount: 1, updatedAt: 1 } } };
  const m = mergeState(A, B);
  assert.deepEqual(Object.keys(m.expenses).sort(), ['e1', 'e2', 'e3']);
  assert.equal(m.expenses.e1.amount, 150);       // other phone's later edit
  assert.equal(m.expenses.e2.amount, 200);       // this phone's later edit
  assert.equal(m.groups.g1.name, 'Goa trip');     // renamed elsewhere
  assert.equal(m.groups.g1.live.histSeq, 9);      // this phone keeps its own sync position
  assert.ok(m.groups.g2);
  assert.equal(m.settings.push, 'P');
  assert.equal(backupPayload(A).settings, undefined);
  // A fresh phone that typed its own name takes the account's identity.
  const fresh = { v: 1, me: 'new', people: { new: { id: 'new', name: 'Namit', createdAt: 99 } }, groups: {}, expenses: {}, settings: {} };
  const f = mergeState(fresh, B);
  assert.equal(f.me, 'me1');
  assert.equal(f.people.new, undefined);
});

import { spreadsheetBody } from '../js/sheets.js';
import { groupRows } from '../js/share.js';
t('sheets export: money stays numeric and formatted, header bold, settle-up block appended', () => {
  const members = [{ id: 'a', name: 'Asha' }, { id: 'b', name: 'Bilal' }];
  const expenses = [{ date: Date.UTC(2026, 0, 5), desc: 'Dinner, "the good one"', category: 'food', amount: 120000, paid: { a: 120000 }, owed: { a: 60000, b: 60000 } }];
  const rows = groupRows({ expenses, members, cur: 'INR' });
  assert.deepEqual(rows[1], ['2026-01-05', 'Dinner, "the good one"', 'food', 1200, 'INR', 600, -600]);
  // The CSV file keeps its old shape: quoted text, two decimals.
  const csv = groupToCSV({ expenses, members, cur: 'INR' }).split('\n')[1];
  assert.equal(csv, '2026-01-05,"Dinner, ""the good one""",food,1200.00,INR,600.00,-600.00');
  const body = spreadsheetBody({ title: 'Goa (Hisaab)', rows, transfers: [{ from: 'Bilal', to: 'Asha', amount: 60000 }], cur: 'INR' });
  const grid = body.sheets[0].data[0].rowData;
  assert.equal(body.properties.title, 'Goa (Hisaab)');
  assert.equal(body.sheets[0].properties.gridProperties.frozenRowCount, 1);
  assert.equal(grid[0].values[0].userEnteredFormat.textFormat.bold, true);
  assert.equal(grid[1].values[3].userEnteredValue.numberValue, 1200);   // a real number, so it totals
  assert.match(grid[1].values[3].userEnteredFormat.numberFormat.pattern, /INR/);
  assert.equal(grid[1].values[1].userEnteredValue.stringValue, 'Dinner, "the good one"');
  const last = grid.at(-1).values;
  assert.deepEqual([last[0].userEnteredValue.stringValue, last[2].userEnteredValue.stringValue, last[3].userEnteredValue.numberValue], ['Bilal', 'Asha', 600]);
  // No settle-up rows when everyone is square.
  assert.equal(spreadsheetBody({ title: 'T', rows, cur: 'INR' }).sheets[0].data[0].rowData.length, rows.length);
});

// ---------- voice ----------
const { joinResults, tidy, createVoice } = await import('../js/voice.js');
const R = (...l) => l.map(([a, f = true]) => Object.assign([].concat(a).map((transcript) => ({ transcript })), { isFinal: f }));
t('voice: growing finals collapse, separate phrases join, fillers go', () => {
  assert.equal(joinResults(R(['petrol'], ['petrol 100'], ['petrol 100 paid by Deepak'])).text, 'petrol 100 paid by Deepak');
  assert.equal(joinResults(R(['petrol 100'], [' paid by Deepak'], [' split eq', false])).text, 'petrol 100 paid by Deepak split eq');
  assert.equal(joinResults(R(['petrol 10'], ['100 toll'])).text, 'petrol 10 100 toll'); // "10" is not the start of "100"
  assert.equal(tidy('um dinner uh 1200, hmm paid by Umang'), 'dinner 1200, paid by Umang');
});
t('voice: an engine that dies at once is given up on, not restarted for ever', async () => {
  let starts = 0, why;
  class Bad { start() { starts++; queueMicrotask(() => this.onend?.()); } stop() {} abort() {} }
  const v = createVoice({ SR: Bad, onText() {}, onState: (s, r) => { if (s === 'done') why = r; } });
  v.start();
  for (let i = 0; i < 200 && !why; i++) await new Promise((ok) => setTimeout(ok, 50)); // the other tests share this thread
  assert.equal(why, 'stuck'); assert.equal(starts, 4);
});
t('spoken amounts: "one fifty" is 150, "two hundred fifty" stays 250', () => {
  for (const [s, a] of [['one fifty chai', 150], ['twelve fifty dinner', 1250], ['one twenty five auto', 125], ['two hundred fifty chai', 250], ['twenty five chai', 25], ['one thousand fifty chai', 1050]]) assert.equal(P(s).amount, a * 100, s);
});

// ---------- removing people in a live group ----------
t('two admins: saving trip settings on a stale phone does not bring a removed person back', () => {
  const g = (meta) => cleanGroup({ name: 'Trip', nameAt: 1, members: ['a', 'b', 'p'], people: {}, expenses: {}, meta });
  const afterRemove = mergeGroup(g({ removed: [], at: 1 }), g({ removed: ['p'], gone: { p: 10 }, at: 10 }));
  const afterStale = mergeGroup(afterRemove, g({ removed: [], budget: 5000, at: 20 }));
  assert.deepEqual(afterStale.meta.removed, ['p']); assert.equal(afterStale.meta.budget, 5000);
  const back = mergeGroup(afterStale, g({ removed: [], gone: { p: -30 }, at: 30 }));
  assert.deepEqual(back.meta.removed, []);
  assert.deepEqual(mergeGroup(back, afterRemove).meta.removed, []); // a late old copy changes nothing
});
t('two admins: both removals survive and reach both phones', () => {
  const st = Store.state; st.me = 'a';
  st.people = Object.fromEntries(['a', 'p', 'q'].map((id) => [id, { id, name: id, updatedAt: 1 }]));
  st.groups.two = { id: 'two', name: 'T', members: ['a', 'p', 'q'], createdAt: 1, live: { key: 'k', map: {}, admin: true } };
  Store.removeMember('two', 'p');
  const other = cleanGroup({ name: 'T', nameAt: 1, members: ['a', 'p', 'q'], people: {}, expenses: {}, meta: { removed: ['q'], gone: { q: 5 }, at: 5 } });
  SyncM.apply('two', mergeGroup(other, cleanGroup(SyncM.payload('two'))));
  assert.deepEqual([...st.groups.two.removed].sort(), ['p', 'q']);
});

// ---------- flights and stays ----------
const { readTravel, comingUp, nightsOf, allDates } = await import('../js/travel.js');
{
  const now = new Date('2026-12-31T10:00').getTime(), D = (t) => { const d = new Date(t); return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`; };
  t('ticket: one way, city names, PNR in a table, price without a label column', () => {
    const r = readTravel('MakeMyTrip e-Ticket\nBooked on 20 Dec 2026\nBengaluru to Goa\nSat, 16 Jan 2027\nAkasa Air QP 1391\nBLR 14:20 hrs GOI 15:40 hrs\nTraveller PNR E-Ticket\nPriya Sharma ABC1DE 1234567890\nYou Paid ₹ 5,432', now);
    assert.deepEqual([r.desc, r.trip.ref, r.total, D(r.booked), D(r.trip.legs[0].dep), new Date(r.trip.legs[0].dep).getHours()], ['Flight Bengaluru to Goa', 'ABC1DE', 543200, '20/12/2026', '16/1/2027', 14]);
  });
  t('hotel: both dates on one line, lakh commas, dotted booking number', () => {
    const r = readTravel('Booking.com\nConfirmation number: 4821.993.210\nZostel Goa Anjuna\nCheck-in Check-out\n15 January 2027 18 January 2027\n1 room, 3 nights\nTotal price ₹ 1,24,500', now);
    assert.deepEqual([r.desc, r.trip.ref, r.total, D(r.trip.in), D(r.trip.out), nightsOf(r.trip)], ['Zostel Goa Anjuna', '4821.993.210', 12450000, '15/1/2027', '18/1/2027', 3]);
  });
  t('ordinary bills are never taken for a ticket or a hotel', () => {
    for (const b of ['SPICE GARDEN\nBill No 221 Date 12/12/2026\nPaneer Tikka 320.00\nGrand Total 336.00', 'HOTEL SARAVANA BHAVAN\nTable 4\nDosa 120.00\nTotal 120.00', 'Uber\nDelhi trip\nTotal ₹340', 'Goa Fish Market, Delhi road\nPomfret 900\nTotal 900']) assert.equal(readTravel(b, now), null, b);
  });
  t('a date without a year is the next one to come', () => assert.deepEqual(allDates('Fri, Jan 15 and 28 Dec', now).map((d) => D(d.t)), ['15/1/2027', '28/12/2026']));
  t('coming up: past flights drop, a running stay remains', () => {
    const at = (d) => new Date(d).getTime();
    const up = comingUp([{ id: 'f', trip: { kind: 'flight', legs: [{ dep: at('2026-12-28T06:00') }, { dep: at('2027-01-02T21:00') }] } }, { id: 's', trip: { kind: 'stay', in: at('2026-12-29T12:00'), out: at('2027-01-02T12:00') } }, { id: 'x' }], now);
    assert.deepEqual(up.map((u) => u.e.id), ['s', 'f']);
  });
  t('booking details survive sync and are trimmed', () => {
    const e = cleanGroup({ expenses: { e1: { id: 'e1', amount: 1, trip: { kind: 'flight', ref: 'X'.repeat(99), evil: 1, legs: [{ from: 'DEL', to: 'GOX', no: '6E 1', dep: 5, html: '<b>' }] } }, e2: { id: 'e2', amount: 1, trip: { kind: 'other' } } } }).expenses;
    assert.equal(e.e1.trip.ref.length, 20); assert.deepEqual(e.e1.trip.legs, [{ from: 'DEL', to: 'GOX', no: '6E 1', dep: 5, timed: false }]); assert.equal(e.e2.trip, undefined);
  });
}

// ---------- couples and families ----------
{
  const W = { a: 2 }, people = [{ id: 'a', name: 'Amit' }, { id: 'b', name: 'Bela' }, { id: 'm', name: 'Me' }];
  t('weights: a couple pays two of four parts, and the parts add up', () => {
    const r = parseExpense('dinner 1000 split with everyone', { people, members: ['m', 'a', 'b'], me: 'm', weights: W });
    const o = computeOwed(r.amount, r.split);
    assert.deepEqual(o, { m: 25000, a: 50000, b: 25000 });
    assert.deepEqual(computeOwed(100, { mode: 'equal', parts: { a: 1, b: 1 } }), { a: 50, b: 50 });
  });
  t('weights: a split the text spells out is not changed', () => {
    const r = parseExpense('hotel 6000 split 70-30 between me and Amit', { people, members: ['m', 'a', 'b'], me: 'm', weights: W });
    assert.deepEqual(computeOwed(r.amount, r.split), { m: 420000, a: 180000 });
  });
  t('weights: sync keeps them, bounds them, and an older phone cannot wipe them', () => {
    const g = (meta) => cleanGroup({ name: 'T', nameAt: 1, members: ['a', 'b'], people: {}, expenses: {}, meta });
    const mine = g({ at: 1, weights: { a: 2, b: 1, c: 500 } });
    assert.deepEqual(mine.meta.weights, { a: 2, c: 9 });
    assert.deepEqual(mergeGroup(mine, g({ at: 5, budget: 100 })).meta.weights, { a: 2, c: 9 });
    assert.deepEqual(mergeGroup(mine, g({ at: 5, weights: {} })).meta.weights, {});
  });
}

// ---------- trip fund ----------
{
  const { fundStatus } = await import('../js/money.js');
  const T = new Date('2026-12-31T10:00').getTime(), pay = (from, amount, at) => ({ fund: 1, kind: 'settle', paid: { [from]: amount }, owed: { h: amount }, date: T, createdAt: at });
  t('fund: what the holder pays or returns comes out, older and other spending does not', () => {
    const fund = [pay('a', 500, 10), pay('h', 500, 11)];
    const buy = (paid, createdAt, extra = {}) => ({ kind: 'expense', paid, owed: { a: 1, h: 1 }, date: T, createdAt, ...extra });
    const f = fundStatus([...fund, buy({ h: 300 }, 20), buy({ h: 999 }, 5), buy({ a: 200 }, 21), buy({ h: 70 }, 22, { deleted: true }), { kind: 'settle', paid: { h: 50 }, owed: { a: 50 }, date: T, createdAt: 30 }]);
    assert.deepEqual([f.holder, f.total, f.spent, f.left], ['h', 1000, 350, 650]);
    assert.equal(fundStatus([buy({ h: 300 }, 20)]), null);
  });
  t('fund: the mark survives sync, and money in is never counted as spending', () => {
    const e = cleanGroup({ expenses: { e1: { id: 'e1', amount: 5, kind: 'settle', fund: 1 }, e2: { id: 'e2', amount: 5 } } }).expenses;
    assert.equal(e.e1.fund, 1); assert.equal(e.e2.fund, undefined);
    assert.deepEqual(balances([pay('a', 500, 1), pay('h', 500, 2)]), { a: 500, h: -500 });
  });
}

// ---------- Hindi script ----------
{
  const { fromHindi } = await import('../js/hindi.js');
  t('hindi: names are spelled the way people write them', () => {
    const want = { दीपक: 'deepak', राहुल: 'rahul', प्रिया: 'priya', नमित: 'namit', अमित: 'amit', स्नेहा: 'sneha', गौरव: 'gaurav', पूजा: 'pooja', निकिता: 'nikita', आदित्य: 'aditya', प्रवीण: 'praveen', पलाश: 'palash', मुंबई: 'mumbai', समोसा: 'samosa', पनीर: 'paneer', कमरा: 'kamra', पार्थ: 'parth', सिद्धार्थ: 'siddharth', रोहित: 'rohit', अंजलि: 'anjali' };
    assert.deepEqual(Object.fromEntries(Object.keys(want).map((k) => [k, fromHindi(k)])), want);
  });
  t('hindi: spoken sentences fill in amount, payer and split', () => {
    const run = (s) => { const d = P(s); return [d.amount, d.paid, d.owed, d.desc]; };
    assert.deepEqual(run('पिज़्ज़ा 900 दीपक ने दिए'), [90000, { dee: 90000 }, { me: 22500, dee: 22500, rah: 22500, pri: 22500 }, 'Pizza']);
    assert.deepEqual(run('डिनर ८०० मेरे और दीपक के बीच').slice(0, 3), [80000, { me: 80000 }, { me: 40000, dee: 40000 }]);
    assert.deepEqual(run('मैंने पेट्रोल के लिए दो हज़ार पाँच सौ दिए').slice(0, 2), [250000, { me: 250000 }]);
    assert.equal(P('साढ़े तीन हज़ार होटल').amount, 350000);
    assert.equal(P('डेढ़ सौ रुपये चाय राहुल ने दिए').amount, 15000);
    assert.equal(P('पचास रुपये चाय').amount, 5000);
    assert.equal(P('टैक्सी 400 राहुल ने दिए').category, 'travel');
    assert.deepEqual(P('दीपक को 200 दिए').owed, { dee: 20000 });
    assert.equal(P('पार्टी 1000 अंकित ने दिए').newNames.length, 1);
  });
  t('hindi: number words land on the right number', () => {
    assert.equal(fromHindi('निन्यानवे'), '99'); assert.equal(fromHindi('पचास'), '50'); assert.equal(fromHindi('पैंसठ'), '65'); assert.equal(fromHindi('उनहत्तर'), '69');
  });
  t('hindi: English text passes through untouched', () => assert.equal(fromHindi('Café 900 paid by Zoë'), 'Café 900 paid by Zoë'));
}

// ---------- review findings ----------
{
  t('hindi: a friend saved in Hindi script is still found, typed either way', () => {
    const c = { people: [{ id: 'm', name: 'Me' }, { id: 'd', name: 'दीपक' }], members: ['m', 'd'], me: 'm' };
    for (const s of ['चाय 200 दीपक ने दिए', 'chai 200 deepak ne diye']) { const r = parseExpense(s, c); assert.deepEqual([r.paid, r.newNames.length], [{ d: 20000 }, 0], s); }
    assert.deepEqual(assignItems('दीपक had the pizza', [{ name: 'Pizza', amount: 1, who: ['m'] }], c)[0].who, ['d']);
  });
  const { readTravel } = await import('../js/travel.js');
  const now = new Date('2026-12-31T10:00').getTime();
  const IRCTC = 'Electronic Reservation Slip (ERS)\nIRCTC\nBooked From To\nNEW DELHI (NDLS) MADGAON (MAO)\nStart Date* 15-Jan-2027 Departure* 15:00 15-Jan-2027 Arrival* 06:20 17-Jan-2027\nPNR Train No./Name Class\n2847193056 12780/GOA EXPRESS SLEEPER CLASS (SL)\nPassenger Details\n1. NAMIT 32 M CNF/S4/12\nTicket Fare 1,480.00\nIRCTC Convenience Fee 23.60\nTotal Fare (all inclusive) 1,503.60\nBooking Date 20-Dec-2026';
  t('ticket: a train ticket is a train, with its station names, PNR and time', () => {
    const r = readTravel(IRCTC, now), l = r.trip.legs[0];
    assert.deepEqual([r.desc, r.trip.by, r.trip.ref, l.from, l.to, l.no, r.total, new Date(l.dep).toString().slice(4, 21)], ['Train New Delhi to Madgaon', 'train', '2847193056', 'New Delhi', 'Madgaon', '12780', 150360, 'Jan 15 2027 15:00']);
  });
  t('ticket: a bus ticket is a bus, never a hotel or a flight', () => {
    const r = readTravel('redBus ticket\nPune to Goa\nPaulo Travels Bus\nDeparture 21:30 15 Jan 2027\nArrival 08:00 16 Jan 2027\nPNR: 77AB12\nTotal Fare Rs 1,200', now);
    assert.deepEqual([r.desc, r.trip.by, r.total, r.trip.legs[0].timed], ['Bus Pune to Goa', 'bus', 120000, true]);
    assert.equal(readTravel('City bus depot\nDeparture 21:30\nArrival 22:00\nTotal 40', now), null);
  });
}

// ---------- phones on an older version ----------
{
  const M = await import('../js/merge.js');
  const e = (x) => ({ id: 'e1', desc: 'Flight', amount: 1000, paid: { a: 1000 }, owed: { b: 1000 }, by: 'a', editedBy: 'a', createdAt: 1, updatedAt: 5, ...x });
  const g = (x) => M.cleanGroup({ name: 'Goa', members: ['a', 'b'], people: {}, expenses: { e1: e(x) } });
  const trip = { kind: 'stay', ref: 'H1', in: 5, out: 9 };
  t('old phone: the copy that knows the ticket wins a tie, in either order', () => {
    for (const x of [{ trip }, { fund: 1 }, { trip: null }]) for (const [a, b] of [[g(x), g()], [g(), g(x)]]) { const r = M.mergeGroup(a, b).expenses.e1; assert.deepEqual([r.trip, r.fund], [x.trip, x.fund]); }
  });
  t('old phone: its edit is taken and the ticket stays, but a ticket taken off stays off', () => {
    const r = M.mergeGroup(g({ trip }), M.carry(g({ trip }), g({ desc: 'New name', updatedAt: 6 }))).expenses.e1;
    assert.deepEqual([r.desc, r.trip.ref], ['New name', 'H1']);
    assert.equal(M.carry(g({ trip }), g({ trip: null, updatedAt: 6 })).expenses.e1.trip, null);
    assert.equal(M.carry(null, g()).expenses.e1.trip, undefined);
  });
}

// ---------- repeating expenses when someone leaves ----------
{
  const { repeatMoney } = await import('../js/repeat.js');
  const e = (x) => ({ amount: 10001, paid: { a: 10001 }, owed: { a: 5001, b: 2500, c: 2500 }, split: { mode: 'exact', parts: { a: 5001, b: 2500, c: 2500 } }, items: null, ...x });
  const g = { removed: ['c'], gone: { c: 100 } };
  t('repeat: the total stays, the others keep their proportions', () => {
    const r = repeatMoney(e(), 100, g); assert.equal(r.owed.a + r.owed.b, 10001); assert.equal(r.owed.c, undefined); assert.ok(Math.abs(r.owed.a - 2 * r.owed.b) < 3); assert.deepEqual(r.split.parts, r.owed);
  });
  t('repeat: a copy due before they left still charges them', () => assert.deepEqual(repeatMoney(e(), 99, g).owed, e().owed));
  t('repeat: added back means charged again', () => assert.deepEqual(repeatMoney(e(), 500, { removed: [], gone: { c: -200 } }).owed, e().owed));
  t('repeat: stops when the payer left or nobody shares it', () => { assert.equal(repeatMoney(e({ paid: { c: 10001 } }), 100, g), null); assert.equal(repeatMoney(e({ owed: { c: 10001 } }), 100, g), null); });
}

// ---------- the same name in more than one group ----------
{
  const people = [{ id: 'm', name: 'Namit' }, { id: 'r1', name: 'Rahul Verma' }, { id: 'r2', name: 'Rahul Shah' }, { id: 'd1', name: 'Dipak' }, { id: 'd2', name: 'Deepak' }];
  const run = (s, members) => parseExpense(s, { people, members, me: 'm' });
  t('names: the one in this group is meant, whoever was saved first', () => {
    for (const id of ['r1', 'r2']) assert.deepEqual(run('dinner 900 paid by Rahul', ['m', id]).paid, { [id]: 90000 });
    assert.deepEqual(run('dinner 900 with Rahul', ['m', 'r2']).split.parts, { m: 1, r2: 1 });
    for (const id of ['r1', 'r2']) assert.deepEqual(assignItems('Rahul had the pizza', [{ name: 'Pizza', amount: 1, who: ['m'] }], { people, members: ['m', id], me: 'm' })[0].who, [id]);
  });
  t('names: a sound-alike in this group comes before a sound-alike elsewhere', () => assert.deepEqual([run('chai 90 paid by Deepack', ['m', 'd1']).paid, run('chai 90 paid by Deepack', ['m', 'd2']).paid], [{ d1: 9000 }, { d2: 9000 }]));
  t('names: a full or exact name still reaches someone outside the group', () => {
    assert.deepEqual(run('dinner 900 paid by Rahul Verma', ['m', 'r2']).paid, { r1: 90000 });
    assert.deepEqual(run('dinner 900 paid by Deepak', ['m', 'd1']).paid, { d2: 90000 });
  });
}

// ---------- paying someone back ----------
{
  const people = [{ id: 'me', name: 'Namit' }, { id: 'dee', name: 'Deepak' }, { id: 'pri', name: 'Priya' }];
  const run = (s, owes = {}) => { const d = parseExpense(s, { people, members: ['me', 'dee', 'pri'], me: 'me', owes: (id) => !!owes[id] }); return [d.kind, d.amount, Object.keys(d.paid).join(), Object.keys(d.split.parts).join(), d.newNames.length]; };
  const cases = {
    'Priya paid me back 50': ['pri', 'me', 50], 'I paid Priya back 500': ['me', 'pri', 500], 'paid back Deepak 300': ['me', 'dee', 300], 'Deepak returned 200 to me': ['dee', 'me', 200], 'returned 200 to Deepak': ['me', 'dee', 200],
    'got 500 back from Priya': ['pri', 'me', 500], '500 paid back by Priya': ['pri', 'me', 500], 'Deepak settled up 300': ['dee', 'me', 300], 'Priya cleared her dues 700': ['pri', 'me', 700], 'Deepak paid Priya back 300': ['dee', 'pri', 300],
    'Priya ne 500 wapas kiye': ['pri', 'me', 500], 'Deepak ko 200 wapas diye': ['me', 'dee', 200], 'maine Priya ko 400 wapas kiye': ['me', 'pri', 400], 'Priya ne mujhe 500 wapas diye': ['pri', 'me', 500], 'प्रिया ने 500 वापस किए': ['pri', 'me', 500], 'I settled 400 with Priya': ['me', 'pri', 400],
  };
  for (const [s, [from, to, amt]] of Object.entries(cases)) t(`payback: "${s}"`, () => assert.deepEqual(run(s), ['settle', amt * 100, from, to, 0]));
  t('payback: "settled 400 with Priya" goes the way the debt does', () => { assert.deepEqual(run('settled 400 with Priya', { pri: 1 }).slice(2, 4), ['pri', 'me']); assert.deepEqual(run('settled 400 with Priya').slice(2, 4), ['me', 'pri']); });
  t('payback: a new name still works', () => { const r = run('Amit paid me back 50'); assert.deepEqual(r, ['settle', 5000, 'new:amit', 'me', 1]); });
  t('payback: ordinary expenses are left alone', () => { for (const s of ['cashback 50', 'lunch 400 paid by Priya, I will pay back later', 'return ticket 900 paid by Deepak', 'dinner 900 with Priya and Deepak', 'Priya paid 500', 'back massage 800 paid by Priya']) assert.notEqual(run(s)[0], 'settle', s); assert.equal(run('lunch 400 paid by Priya, I will pay back later')[2], 'pri'); });
}

// ---------- everyday sentences ----------
{
  const { readFileSync } = await import('node:fs');
  const people = [['me', 'Namit'], ['dee', 'Deepak'], ['pri', 'Priya'], ['rah', 'Rahul']].map(([id, name]) => ({ id, name })), all = people.map((p) => p.id);
  const set = (x) => (x === 'all' ? all : x.split(',').filter(Boolean)).slice().sort().join();
  const rows = readFileSync(new URL('./sentences.txt', import.meta.url), 'utf8').split('\n').filter((l) => l && l[0] !== '#').map((l) => l.split('|'));
  t(`sentences: ${rows.length} everyday ones are read right`, () => {
    const wrong = [];
    for (const [s, amount, paid, who, added = '', desc = '*'] of rows) {
      const d = parseExpense(s, { people, members: all, me: 'me' });
      const got = [d.amount / 100, set(Object.keys(d.paid).join()), set(Object.keys(d.split.parts).filter((k) => d.split.parts[k]).join()), set(d.newNames.map((n) => n.id.slice(4)).join()), d.desc];
      const want = [+amount, paid, who, added, desc].map((w, i) => (w === '*' ? got[i] : i && i < 4 ? set(w) : w));
      if (got.join('|') !== want.join('|')) wrong.push(`${s}: ${got.join(' | ')}`);
    }
    assert.deepEqual(wrong, []);
  });
}

{
  const { plainFixes } = await import('../js/parse.js');
  t('corrections: numbers with commas stay whole, ordinary words are left alone', () => {
    for (const s of ['Oh Calcutta dinner 900', 'take out dinner 500', 'dinner 900 not 1 but 3 people', 'Rahul 300, Priya 400', 'lunch 600, 2 people', 'cab 1,200 paid by Rahul']) assert.equal(plainFixes(s), s);
    assert.equal(plainFixes('villa 10,000, 12,500'), 'villa 10,000, actually 12,500');
    assert.equal(plainFixes('villa 10,000, 12,500 not 10,000'), 'villa 10,000, actually 12,500');
  });
}

// ---------- who had what, spoken ----------
{
  const { readFileSync } = await import('node:fs');
  const { billWords } = await import('../js/parse.js');
  const people = [['me', 'Namit'], ['dee', 'Deepak'], ['pri', 'Priya'], ['rah', 'Rahul']].map(([id, name]) => ({ id, name })), all = people.map((p) => p.id);
  const set = (x) => (x === 'all' ? all : x.split('+')).slice().sort().join('+');
  const rows = readFileSync(new URL('./bill-sentences.txt', import.meta.url), 'utf8').split('\n').filter((l) => l && l[0] !== '#').map((l) => l.split('|'));
  t('bill: "thi" is not the tea', () => {
    const r = billWords('beer Rahul ki thi', ['Tea', 'Beer'].map((name) => ({ name, amount: 100, who: [...all] })), { people, me: 'me', members: all });
    assert.deepEqual(r.items.map((i) => i.who.length), [4, 1]);
  });
  t(`bill: ${rows.length} spoken lines reach the right items and people`, () => {
    const wrong = [];
    for (const [s, ...want] of rows) {
      const items = ['Paneer Tikka', 'Dal Makhani', 'Garlic Naan', 'Beer'].map((name) => ({ name, amount: 10000, who: [...all] }));
      const r = billWords(s, items, { people, me: 'me', members: all });
      const got = [...r.items.map((i) => set(i.who.join('+'))), r.rest.toLowerCase()].join(' | ');
      if (got !== [...want.slice(0, 4).map(set), (want[4] || '').toLowerCase()].join(' | ')) wrong.push(`${s}: ${got}`);
    }
    assert.deepEqual(wrong, []);
  });
}
