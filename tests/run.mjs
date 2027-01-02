import { readAmount } from '../js/money.js';
import { scrub } from '../js/scrub.js';
// node tests/run.mjs  (no deps)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { parseExpense, sayAgain, splitExpenses, correctName, fixSaid, sameSound, splitNames, loanDoubt, payerDoubt } from '../js/parse.js';
import { computeOwed, balances, foldExp, pairwise, simplify, allocate, sumVals, fmt } from '../js/money.js';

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
const failed = (name, e) => { console.error('FAIL', name, '\n ', e.message); process.exitCode = 1; };
// Tests that wait run one by one at the end of the file, when nothing else holds the thread.
const waiting = [];
const t = (name, fn) => {
  if (fn.constructor.name === 'AsyncFunction') return void waiting.push([name, fn]);
  try { assert.equal(fn()?.then, undefined, 'a test that returns a promise must be async'); n++; } catch (e) { failed(name, e); }
};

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
import { parseReceipt, parsePayment, isRupee, pdfLines } from '../js/receipt.js';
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

import { mergeGroup, cleanGroup, settingsText } from '../js/merge.js';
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
t('money: another currency is noticed, the group\'s own and a weight are not', async () => {
  const { otherMoney } = await import('../js/parse.js');
  for (const [text, cur, want] of [['dinner 50 dollars', '₹', 'dollars'], ['museum €20', '₹', 'euros'], ['THB 300 cab', '₹', 'baht'], ['shopping 40 pounds', '₹', 'pounds'], ['2 pounds chicken 300', '₹', null], ['dinner rs 500', '₹', null], ['dinner ₹500', '$', 'rupees'], ['dinner 50 dollars', 'S$', null], ['dinner 500 rupees', 'NPR ', null], ['papers 300, dinner 200', '$', null], ['', '₹', null]]) assert.equal(otherMoney(text, cur), want, text + ' in ' + cur);
});
t('money: another currency said in words, in Hindi, with a country or with cents', async () => {
  const { otherMoney } = await import('../js/parse.js'), ctx = { people: [{ id: 'me', name: 'Namit' }, { id: 'r', name: 'Rahul' }], members: ['me', 'r'], me: 'me' };
  for (const [text, amount, name, want] of [['dinner fifty dollars', 50, 'Dinner', 'dollars'], ['dinner do sau dirham', 200, 'Dinner', 'dirhams'], ['taxi 300 thai baht', 300, 'Taxi', 'baht'], ['hotel 2 thousand baht', 2000, 'Hotel', 'baht'], ['डिनर पचास डॉलर', 50, 'Dinner', 'dollars'], ['टैक्सी तीन सौ बाट', 300, 'Taxi', 'baht'], ['cab 12 dollars 50 cents', 12.5, 'Cab', 'dollars'], ['dinner dollar 50', 50, 'Dinner', 'dollars'], ['2 pounds chicken 300', 300, null, null], ['डिनर 500 रुपये', 500, 'Dinner', null]]) {
    const r = parseExpense(text, ctx); assert.deepEqual([r.amount, otherMoney(text, '₹')], [amount * 100, want], text); if (name) assert.equal(r.desc, name, text);
  }
});
t('a count and a price both said in words: "two kilos chicken three hundred"', () => {
  const ctx = { people: [{ id: 'me', name: 'Namit' }, { id: 'r', name: 'Rahul' }], members: ['me', 'r'], me: 'me' };
  const read = (x) => splitExpenses(x, ctx).map((p) => parseExpense(p, ctx).amount / 100);
  for (const [text, want] of [['two beers three hundred', [300]], ['two kilos chicken three hundred', [300]], ['three coffees ninety', [90]], ['five plates momos one fifty', [150]], ['two beers three hundred twenty five paid by Rahul', [325]], ['cab one fifty', [150]], ['two beers three hundred and three pizzas nine hundred', [300, 900]], ['two kilos chicken three hundred paid by Rahul and cab one hundred fifty', [300, 150]]]) assert.deepEqual(read(text), want, text);
});
t('a price in words reads the same as in digits, whatever is said around it', () => {
  const names = ['Rahul', 'Priya', 'Deepak'], people = [{ id: 'me', name: 'Namit' }, ...names.map((n) => ({ id: n[0], name: n }))], ctx = { people, members: people.map((p) => p.id), me: 'me' };
  const read = (x) => splitExpenses(x, ctx).map((p) => { const r = parseExpense(p, ctx); return [r.kind, r.amount, r.paid, r.split, r.desc]; });
  for (const [words, digits] of [['Priya and Rahul owe me four hundred each for tickets', 'Priya and Rahul owe me 400 each for tickets'], ['cab eight hundred, eight hundred fifty actually', 'cab 800, 850 actually'], ['ferry sixty rupees each paid by Rahul', 'ferry 60 rupees each paid by Rahul'], ['snacks one hundred and fifty for Rahul and two hundred for Priya', 'snacks 150 for Rahul and 200 for Priya'], ['breakfast for two five hundred me and Rahul', 'breakfast for two 500 me and Rahul'], ['lunch for four eighteen hundred', 'lunch for four 1800'], ['Deepak put two thousand three hundred for the scooty rent', 'Deepak put 2300 for the scooty rent'], ['villa one lakh twenty thousand paid by Deepak', 'villa 120000 paid by Deepak'], ['saade three lakh ka package', 'saade 3 lakh ka package']]) assert.deepEqual(read(words), read(digits), words);
  assert.deepEqual(parseExpense('dinner 900 fifty fifty with Rahul', ctx).amount, 90000);
});
t('pause sounds change nothing: "Rahul uh ko chhodke" still leaves Rahul out', () => {
  const names = ['Rahul', 'Priya', 'Deepak'], people = [{ id: 'me', name: 'Namit' }, ...names.map((n) => ({ id: n[0], name: n }))], ctx = { people, members: people.map((p) => p.id), me: 'me' };
  const read = (x, c = ctx) => splitExpenses(x, c).map((p) => { const r = parseExpense(p, c); return [r.kind, r.amount, r.paid, r.split, r.desc]; });
  for (const [said, plain] of [['Rahul uh ko chhodke dinner 1800', 'Rahul ko chhodke dinner 1800'], ['2 uh rooms 3500 each by Rahul', '2 rooms 3500 each by Rahul'], ['2, um, rooms 3500 each by Rahul', '2 rooms 3500 each by Rahul'], ['three uh hundred fifty for ice cream', '350 for ice cream'], ['dinner 1200 hmm paid by Rahul umm', 'dinner 1200 paid by Rahul'], ['cab 800 paid by Rahul, uh remove Priya', 'cab 800 paid by Rahul, remove Priya'], ['प्रिया अं के अलावा सबका टिकट 900', 'प्रिया के अलावा सबका टिकट 900'], ['nashta 260 sirf mera aur Priya ka bas', 'nashta 260 sirf mera aur Priya ka']]) assert.deepEqual(read(said), read(plain), said);
  const um = { ...ctx, people: [...people, { id: 'um', name: 'Um' }], members: [...ctx.members, 'um'] }; assert.deepEqual(parseExpense('dinner 900 paid by Um', um).payers, ['um']); // a friend's name
  assert.equal(parseExpense('bas 50', ctx).desc, 'Bas');
});
t('a stutter or a filler changes nothing, words meant twice stay', () => {
  const names = ['Rahul', 'Priya', 'Deepak', 'Amit'], people = [{ id: 'me', name: 'Namit' }, ...names.map((n) => ({ id: n[0], name: n }))], ctx = { people, members: people.map((p) => p.id), me: 'me' };
  const read = (x) => splitExpenses(x, ctx).map((p) => { const r = parseExpense(p, ctx); return [r.kind, r.amount, r.paid, r.split, r.desc]; });
  for (const [said, plain] of [['prawns 250 250 each for four paid by Deepak', 'prawns 250 each for four paid by Deepak'], ['dinner 2 thousand thousand', 'dinner 2 thousand'], ['Deepak ko ko chhod ke sabne ice cream khayi 360', 'Deepak ko chhod ke sabne ice cream khayi 360'], ['Rahul Rahul ne dinner dinner 900 diya', 'Rahul ne dinner 900 diya'], ['Rahul yaar ne petrol dalwaya 1000', 'Rahul ne petrol dalwaya 1000'], ['Deepak you know booked the cab for 1500', 'Deepak booked the cab for 1500'], ['Rahul like footed the bill for dinner 3600', 'Rahul footed the bill for dinner 3600'], ['basically cab 300 with Rahul yaar', 'cab 300 with Rahul']]) assert.deepEqual(read(said), read(plain), said);
  assert.equal(parseExpense('tuk tuk 200', ctx).desc, 'Tuk tuk');
  assert.deepEqual(Object.keys(parseExpense('dinner 900 paid by Rahul Rahul ko chhodkar', ctx).split.parts).sort(), ['A', 'D', 'P', 'me']);
  assert.equal(parseExpense('dinner 800 matlab 900', ctx).amount, 90000);
});
t('a number that belongs to a name is not the price: "chicken 65 340", "7 Eleven 340"', () => {
  const people = [{ id: 'me', name: 'Namit' }, { id: 'r', name: 'Rahul' }], ctx = { people, members: ['me', 'r'], me: 'me' };
  const read = (x) => splitExpenses(x, ctx).map((p) => { const r = parseExpense(p, ctx); return [r.desc, r.amount / 100]; });
  for (const [text, ...want] of [['chicken 65 340 paid by Rahul', ['Chicken 65', 340]], ['chicken sixty five three hundred forty', ['Chicken sixty five', 340]], ['7 eleven 340', ['7 eleven', 340]], ['Rahul paid 1250 for 100 pipers', ['100 pipers', 1250]], ['dolo 650 40', ['Dolo 650', 40]], ['chicken 65 280, beer 300', ['Chicken 65', 280], ['Beer', 300]],
    ['chicken 65', ['Chicken', 65]], ['chicken 65, beer 300', ['Chicken', 65], ['Beer', 300]], ['club 50 cab 200', ['Club', 50], ['Cab', 200]], ['3 tablets 40 each', ['Tablets', 120]]]) assert.deepEqual(read(text), want, text);
});
t('names: Das is a friend and also ten, Sham also the evening; "raat ko" is nobody', () => {
  const people = [{ id: 'me', name: 'Namit' }, { id: 'das', name: 'Das' }, { id: 'sham', name: 'Sham Rao' }, { id: 'p', name: 'Priya' }], ctx = { people, members: people.map((p) => p.id), me: 'me' };
  const read = (x, c = ctx) => splitExpenses(x, c).map((p) => { const r = parseExpense(p, c); return [r.desc, r.amount / 100, Object.keys(r.paid).join(), Object.keys(r.split.parts).sort().join(), r.newNames.length]; }), all = 'das,me,p,sham';
  for (const [text, ...want] of [['Scooty rent 800 paid by Das', ['Scooty rent', 800, 'das', all, 0]], ['hotel ka advance paanch hazaar Das ne diya', ['Hotel advance', 5000, 'das', all, 0]], ['Das ne das rupaye ki chai li', ['Chai', 10, 'das', all, 0]], ['petrol das sau Priya ne dala', ['Petrol', 1000, 'p', all, 0]], ['dinner 900 Das ko chhodke', ['Dinner', 900, 'me', 'me,p,sham', 0]],
    ['chai 40 Sham ne di aur auto 120 Das ne diya', ['Chai', 40, 'sham', all, 0], ['Auto', 120, 'das', all, 0]], ['sham ko dinner 900', ['Dinner', 900, 'me', all, 0]], ['shaam ki chai 80 Priya ne di', ['Chai', 80, 'p', all, 0]]]) assert.deepEqual(read(text), want, text);
  const two = { people: [people[0], people[3]], members: ['me', 'p'], me: 'me' };
  for (const text of ['raat ko dinner 900', 'subah ko dinner 900', 'दोपहर को dinner 900', 'dinner 900 shaam ko']) assert.deepEqual(read(text, two), [['Dinner', 900, 'me', 'me,p', 0]], text);
});
t('a tailor, an office card and the tax are not new friends, unless a friend has that name', () => {
  const people = [{ id: 'me', name: 'Namit' }, { id: 'r', name: 'Rahul' }], ctx = { people, members: ['me', 'r'], me: 'me' };
  for (const text of ['tailor ko 500 diye', 'watchman ko tip 500', 'Rahul ne sabziwala ko 500 diye', 'dinner 500 paid by hdfc card', 'dinner 500 by company', 'dinner 500 with tax', 'dinner with service charge 500']) {
    const r = parseExpense(text, ctx);
    assert.deepEqual([r.amount, r.newNames, Object.keys(r.paid).join(), Object.keys(r.split.parts).sort().join()], [50000, [], /^Rahul/.test(text) ? 'r' : 'me', 'me,r'], text);
  }
  const bai = { people: [...people, { id: 'b', name: 'Bai' }], members: ['me', 'r', 'b'], me: 'me' };
  assert.deepEqual(parseExpense('dinner 500 paid by Bai', bai).paid, { b: 50000 });
});
t('money going back: who gave it and who got it', () => {
  const people = [{ id: 'me', name: 'Namit' }, { id: 'r', name: 'Rahul' }, { id: 'p', name: 'Priya' }], ctx = { people, members: ['me', 'r', 'p'], me: 'me' };
  for (const [text, from, to] of [['Rahul ke 500 lauta diye', 'me', 'r'], ['Rahul se liye 500 wapas kar diye', 'me', 'r'], ['Rahul ka 500 chuka diya', 'me', 'r'], ['Rahul received 500 from me', 'me', 'r'], ['kal paid back Rahul 500', 'me', 'r'], ['upi 500 to Rahul for settling', 'me', 'r'], ['I owed Rahul 500 and paid it', 'me', 'r'],
    ['Rahul ne 500 chukaye', 'r', 'me'], ['Rahul ne apna udhaar 500 chuka diya', 'r', 'me'], ['took 500 back from Rahul', 'r', 'me'], ['Priya se liye 500 Rahul ne wapas kiye', 'r', 'p'], ['Priya received 500 from Rahul', 'r', 'p']]) {
    const r = parseExpense(text, ctx);
    assert.deepEqual([r.kind, r.paid, Object.keys(r.split.parts), r.newNames], ['settle', { [from]: 50000 }, [to], []], text);
  }
  const dinner = parseExpense('Rahul ka 500 ka dinner maine diya', ctx), loan = parseExpense('Rahul se 500 udhaar liye', ctx);
  assert.deepEqual([dinner.kind === 'settle', loan.paid], [false, { r: 50000 }]);
});
t('loans and "owes": who owes whom afterwards', () => {
  const people = [{ id: 'me', name: 'Namit' }, { id: 'r', name: 'Rahul' }, { id: 'p', name: 'Priya' }], ctx = { people, members: ['me', 'r', 'p'], me: 'me' };
  for (const [text, lender, owes] of [['Rahul ko 500 udhaar diye', 'me', 'r'], ['Rahul ne mujhse 500 udhaar liye', 'me', 'r'], ['Rahul borrowed 500 from me', 'me', 'r'], ['Rahul se 500 lene hain', 'me', 'r'], ['Rahul ko mujhe 500 dene hain', 'me', 'r'], ['Rahul still owes me 500', 'me', 'r'], ['Rahul ke 500 maine diye', 'me', 'r'],
    ['Rahul lent me 500', 'r', 'me'], ['Rahul ko 500 dene hain', 'r', 'me'], ['I need to pay Rahul 500', 'r', 'me'], ['took a loan of 500 from Rahul', 'r', 'me'], ['Rahul ne mera 500 diya', 'r', 'me'], ['kal mera ticket 500 Rahul ne liya', 'r', 'me'],
    ['Rahul ne Priya ko 500 udhaar diye', 'r', 'p'], ['Priya ne Rahul se 500 liye', 'r', 'p'], ['Priya needs to pay Rahul 500', 'r', 'p']]) {
    const parts = splitExpenses(text, ctx), r = parseExpense(parts[0], ctx);
    assert.deepEqual([parts.length, r.paid, computeOwed(r.amount, r.split), r.newNames], [1, { [lender]: 50000 }, { [owes]: 50000 }, []], text);
  }
});
t('an expense and a loan in one breath are two entries, a share of a dinner is not', () => {
  const people = [{ id: 'me', name: 'Namit' }, { id: 'r', name: 'Rahul' }, { id: 'p', name: 'Priya' }], ctx = { people, members: ['me', 'r', 'p'], me: 'me' };
  for (const parts of [['chai 40 maine di', 'Rahul ko 500 udhaar diye'], ['Priya paid 1200 for cab', 'Rahul lent me 700'], ['I loaned Rahul 700', 'dinner 900'], ['hotel 5000', 'Rahul ne mere liye 700 diye'], ['lunch 600', 'Rahul ke 500 lauta diye']])
    for (const join of [', ', ' and ', ' aur ']) assert.deepEqual([...splitExpenses(parts.join(join), ctx)], parts);
  for (const text of ['dinner 900 and 200 for Rahul', 'dinner 900, Rahul paid 200']) assert.deepEqual([...splitExpenses(text, ctx)], [text]);
});
t('uneven shares: percent, parts, "rest", "double", "only", and who said nothing pays nothing', () => {
  const people = [{ id: 'me', name: 'Namit' }, { id: 'r', name: 'Rahul' }, { id: 'p', name: 'Priya' }, { id: 'd', name: 'Deepak' }], ctx = { people, members: people.map((p) => p.id), me: 'me' };
  const owed = (text) => { const r = parseExpense(text, ctx), o = computeOwed(r.amount, r.split); return [r.desc, r.amount / 100, Object.keys(r.paid).join(), ...['me', 'r', 'p', 'd'].map((k) => (o[k] || 0) / 100)]; };
  for (const [tail, ...want] of [['60-40 with Rahul', 600, 400, 0, 0], ['60% mine 40% Rahul', 600, 400, 0, 0], ['Rahul 40% rest me', 600, 400, 0, 0], ['Rahul ka 400 baaki mera', 600, 400, 0, 0], ['I pay 600 rest Rahul', 600, 400, 0, 0], ['Rahul 3 shares me 1 share', 250, 750, 0, 0], ['one fourth mine rest Rahul', 250, 750, 0, 0],
    ['Rahul half rest me and Priya', 250, 500, 250, 0], ['Rahul 500 me and Priya 250 each', 250, 500, 250, 0], ['Rahul double', 200, 400, 200, 200], ['Rahul 40% rest equal', 200, 400, 200, 200], ['Rahul 400 others 200 each', 200, 400, 200, 200], ['Rahul only 100 rest equal', 300, 100, 300, 300], ['everyone equal', 250, 250, 250, 250]])
    for (const start of ['dinner 1000 ', 'dinner 1000 paid by me ']) assert.deepEqual(owed(start + tail), ['Dinner', 1000, 'me', ...want], start + tail);
  assert.deepEqual(owed('Priya paid 1000 for dinner, Rahul 40% rest equal'), ['Dinner', 1000, 'p', 200, 400, 200, 200]);
  for (const tail of ['split with everyone', 'Rahul 40% rest equal']) assert.ok(parseExpense(`tickets 1000 paid by Rohit ${tail}`, ctx).split.parts['new:rohit'], `a new payer shares too: ${tail}`);
  assert.deepEqual(owed('dinner 100 Rahul 33% rest equal').slice(3).reduce((a, b) => a + b), 100);
  for (const text of ['hotel 8000 half paid by me half by Rahul', 'dinner 1000 Rahul 700 Priya 200']) assert.notEqual(parseExpense(text, ctx).split.mode, 'percent', text);
});
t('several payers: how much each one put in, and everyone still shares', () => {
  const people = [{ id: 'me', name: 'Namit' }, { id: 'r', name: 'Rahul' }, { id: 'p', name: 'Priya' }], ctx = { people, members: ['me', 'r', 'p'], me: 'me' };
  for (const [text, paid] of [['dinner 1000 I paid 600 and Rahul 400', { me: 60000, r: 40000 }], ['dinner 1000, I paid 600 and Rahul 400 yesterday', { me: 60000, r: 40000 }], ['dinner 1000 paid 600 by me 400 by Rahul', { me: 60000, r: 40000 }], ['dinner 1000 I paid 60% Rahul paid 40%', { me: 60000, r: 40000 }], ['dinner 1000 600 cash by me 400 card by Rahul', { me: 60000, r: 40000 }],
    ['dinner 1000, 700 by Rahul, 300 by Priya', { r: 70000, p: 30000 }], ['dinner 1000 me and Rahul both paid', { me: 50000, r: 50000 }], ['dinner 1000 maine aur Rahul ne aadha aadha diya', { me: 50000, r: 50000 }], ['dinner 1000 I paid 500, Rahul 300 and Priya 200', { me: 50000, r: 30000, p: 20000 }]]) {
    const parts = splitExpenses(text, ctx), r = parseExpense(parts[0], ctx);
    assert.deepEqual([parts.length, r.desc, r.paid, Object.keys(r.split.parts).sort().join(), r.split.mode], [1, 'Dinner', paid, 'me,p,r', 'equal'], text);
  }
  const shared = parseExpense('dinner 1000 paid by me, 60% mine 40% Rahul', ctx);
  assert.deepEqual([shared.paid, shared.split.parts], [{ me: 100000 }, { me: 60, r: 40 }]);
});
t('loans, pay-backs and shares read the same with the amount in Hindi words and in Hindi script', () => {
  const people = [{ id: 'me', name: 'Namit' }, { id: 'r', name: 'Rahul' }, { id: 'p', name: 'Priya' }, { id: 'd', name: 'Deepak' }], ctx = { people, members: people.map((p) => p.id), me: 'me' };
  const all = [250, 250, 250, 250];
  for (const [text, paid, owed] of [['Rahul ko ek hazaar udhaar diye', 'me', [0, 1000, 0, 0]], ['राहुल को एक हज़ार उधार दिए', 'me', [0, 1000, 0, 0]], ['राहुल के एक हज़ार लौटा दिए', 'me', [0, 1000, 0, 0]], ['राहुल को एक हज़ार देने हैं', 'r', [1000, 0, 0, 0]], ['Rahul se ek hazaar liye', 'r', [1000, 0, 0, 0]], ['राहुल ने एक हज़ार चुकाए', 'r', [1000, 0, 0, 0]],
    ['dinner ek hazaar 60-40 with Rahul', 'me', [600, 400, 0, 0]], ['dinner ek hazaar 60 40 with Rahul', 'me', [600, 400, 0, 0]], ['dinner ek hazaar, Rahul ka chaar sau baaki mera', 'me', [600, 400, 0, 0]], ['डिनर एक हज़ार राहुल डबल', 'me', [200, 400, 200, 200]], ['dinner ek hazaar, sabka', 'me', all], ['किराना 1000 प्रिया लाई', 'p', all]]) {
    const r = parseExpense(text, ctx), o = computeOwed(r.amount, r.split);
    assert.deepEqual([r.amount, Object.keys(r.paid).join(), ['me', 'r', 'p', 'd'].map((k) => (o[k] || 0) / 100), r.newNames], [100000, paid, owed, []], text);
  }
});
t('Hindi loans and pay-backs in any word order: ne, ko, se say who is who', () => {
  const people = [{ id: 'me', name: 'Namit' }, { id: 'r', name: 'Rahul' }, { id: 'p', name: 'Priya' }], ctx = { people, members: ['me', 'r', 'p'], me: 'me' };
  for (const [from, to, ...texts] of [['me', 'r', 'Rahul ko maine 500 udhaar diye', '500 udhaar diye Rahul ko', 'Rahul mujhse 500 le gaya', 'Rahul se mujhe 500 lene hain', 'Rahul ke upar 500 baaki hain', 'Rahul ke paise wapas kar diye 500', 'maine Rahul ka udhaar chuka diya 500', 'I have to take 500 from Rahul', 'gave 500 to Rahul as a loan', 'Rahul is supposed to give me 500'],
    ['r', 'me', 'Rahul se maine 500 udhaar liye', 'Rahul ko 500 dene hai mujhe', 'mujhe Rahul ko 500 wapas dene hain', 'Rahul ke 500 dene hain mujhe', 'Rahul ne mere 500 lauta diye', '500 wapas mile Rahul se', 'Rahul gave me a loan of 500', 'I am yet to pay Rahul 500'],
    ['r', 'p', 'Priya ne Rahul se 500 udhaar liya hai', 'Rahul gave Priya a loan of 500', 'Priya has to return 500 to Rahul', 'Rahul ne Priya ka 500 lauta diya']])
    for (const text of texts) { const r = parseExpense(text, ctx); assert.deepEqual([r.paid, computeOwed(r.amount, r.split), r.newNames], [{ [from]: 50000 }, { [to]: 50000 }, []], text); }
});
t('a loan that is not clear is pointed out, a clear one and a plain expense are not', () => {
  const people = [{ id: 'me', name: 'Namit' }, { id: 'r', name: 'Rahul' }, { id: 'p', name: 'Priya' }], ctx = { people, members: ['me', 'r', 'p'], me: 'me' }, doubt = (x) => loanDoubt(x, parseExpense(x, ctx), people);
  for (const x of ['Rahul 500 udhaar', 'udhaar 500 Rahul', 'I lent 500 to Rahul and Priya', 'Rahul has given me back 500']) assert.equal(doubt(x), true, x);
  for (const x of ['Rahul ko 500 udhaar diye', 'loan from Rahul 500', 'I am owed 500 by Rahul', 'Rahul ke 500 lauta diye', 'Priya and Rahul owe me 400 each for tickets', 'car loan emi 5000', 'wapas auto 200 Rahul ne', 'dinner 900', 'dinner 1000 Rahul owes 400 rest me']) assert.equal(doubt(x), false, x);
});
t('a name said last: asked whether they paid, a list of them is read as payers, and "Rahul paid" settles it', () => {
  const people = [{ id: 'me', name: 'Namit' }, { id: 'r', name: 'Rahul' }, { id: 'p', name: 'Priya' }], ctx = { people, members: ['me', 'r', 'p'], me: 'me' }, ask = (x) => payerDoubt(x, parseExpense(x, ctx), people)?.text || '';
  for (const [x, want] of [['chai 60 Rahul', 'chai 60 paid by Rahul'], ['60 chai Rahul', '60 chai paid by Rahul'], ['चाय 60 राहुल', 'चाय 60 paid by राहुल'], ['chai 60 with Rahul', ''], ['chai 60 Rahul and Priya', ''], ['chai 60 me Rahul', ''], ['udhaar 1200 Rahul', ''], ['chai 60 by Rahul', '']]) assert.equal(ask(x), want, x);
  const read = (x) => splitExpenses(x, ctx).map((y) => { const d = parseExpense(y, ctx); return `${d.amount / 100} ${Object.keys(d.paid)} ${Object.keys(d.split.parts).length}`; }).join(' ; ');
  assert.equal(read('chai 60 Rahul and lunch 200 Priya'), '60 r 3 ; 200 p 3'); assert.equal(read('chai 60 Rahul. Rahul paid'), '60 r 3');
});
t('who paid, who shares and a new amount said one after another: every order gives the same', () => {
  const people = [{ id: 'me', name: 'Namit' }, { id: 'r', name: 'Rahul' }, { id: 'p', name: 'Priya' }, { id: 'd', name: 'Deepak' }], ctx = { people, members: ['me', 'r', 'p', 'd'], me: 'me' }, wrong = [];
  const orders = (l) => (l.length < 2 ? [l] : l.flatMap((x, i) => orders([...l.slice(0, i), ...l.slice(i + 1)]).map((o) => [x, ...o])));
  const read = (x) => { const l = splitExpenses(x, ctx), d = parseExpense(l[0], ctx); return [l.length, d.amount / 100, Object.keys(d.paid), Object.keys(d.split.parts).sort().join('+'), d.newNames.length].join(' '); };
  for (const start of ['dinner 1200', 'Rahul paid 1200 for dinner']) for (const [pay, by] of [['Rahul paid', 'r'], ['Priya ne diya', 'p'], ['paid by Priya', 'p'], ['I paid', 'me'], ['Deepak paid', 'd']]) for (const [who, to] of [['without Deepak', 'me+p+r'], ["Deepak wasn't there", 'me+p+r'], ['Deepak ko hata do', 'me+p+r'], ['only me and Rahul', 'me+r'], ['only for Priya', 'p']]) for (const now of ['make it 1500', '1500 tha']) for (const o of orders([pay, who, now])) { const x = [start, ...o].join(', '), got = read(x); if (got !== `1 1500 ${by} ${to} 0`) wrong.push(`${x} => ${got}`); }
  assert.deepEqual(wrong, []);
  assert.equal(read('Rahul paid 1200 for dinner, no Priya paid'), '1 1200 p d+me+p+r 0'); assert.equal(read('dinner 1200, Rahul paid, no Priya'), '1 1200 p d+me+p+r 0'); assert.equal(parseExpense('lunch 640, Rahul paid, sorry dinner', ctx).desc, 'Dinner'); assert.equal(read("dinner 1200, I didn't pay Rahul paid"), '1 1200 r d+me+p+r 0'); assert.equal(read('dinner 1200 paid by Rahul, not Rahul, Priya paid'), '1 1200 p d+me+p+r 0');
});
t('everyday ways to say an expense in Hindi: how many, who sold it, who ate it', () => {
  const people = [{ id: 'me', name: 'Namit' }, { id: 'r', name: 'Rahul' }, { id: 'p', name: 'Priya' }, { id: 'd', name: 'Deepak' }], ctx = { people, members: ['me', 'r', 'p', 'd'], me: 'me' };
  const read = (x) => splitExpenses(x, ctx).map((y) => { const d = parseExpense(y, ctx), to = Object.keys(d.split.parts).filter((k) => d.split.parts[k]).sort().join('+'); return `${d.amount / 100} ${Object.keys(d.paid).sort().join('+')} ${to === 'd+me+p+r' ? 'all' : to} ${d.desc}${d.newNames.length ? ' new' : ''}`; }).join(' ; ');
  for (const [x, want] of [
    ['ticket 4 logon ke 800', '800 me all Ticket'], ['samose 6 logon ke liye 120', '120 me all Samose'], ['guest house 3 raat ka 4500', '4500 me all Guest house'], ['entry ticket 4 log 50 50 rupaye', '200 me all Entry ticket'],
    ['taxi wale ne 650 liye', '650 me all Taxi'], ['humne lunch kiya 980 ka paise Rahul ne diye', '980 r all Lunch'], ['sabne mil ke dinner kiya 2600 Rahul ne pay kiya', '2600 r all Dinner'],
    ['sirf main aur Priya ne momos khaye 160 ke', '160 me me+p Momos'], ['Rahul aur Deepak ne beer pi 600 ki', '600 me d+r Beer'], ['maggi 60 ki Priya ne khayi', '60 me p Maggi'], ['sawari 400 sirf Priya ne ki', '400 me p Sawari'],
    ['hum teen log the Rahul Priya aur main cab 330', '330 me me+p+r Cab'], ['hum do log gaye the movie main aur Priya 600', '600 me me+p Movie'],
  ]) assert.equal(read(x), want, x);
});
t('"add everyone" shares between the people of the group and nobody else', () => {
  const people = [{ id: 'me', name: 'Namit' }, { id: 'r', name: 'Rahul' }, { id: 'p', name: 'Priya' }], ctx = { people, members: ['me', 'r', 'p'], me: 'me' };
  for (const x of ['dinner 900 plus everyone', 'dinner 900 for me and Rahul, add everyone', 'dinner 900 for me and Rahul, everyone also', 'dinner 900, sab bhi', 'dinner 900 paid by Rahul, plus everyone', 'dinner 900 except Priya, add everyone']) { const d = P(x, ctx); assert.deepEqual(d.owed, { me: 30000, r: 30000, p: 30000 }, x); }
});
t('"everyone owes me 200" is 200 from each of the others', () => {
  const people = [{ id: 'me', name: 'Namit' }, { id: 'r', name: 'Rahul' }, { id: 'p', name: 'Priya' }], ctx = { people, members: ['me', 'r', 'p'], me: 'me' }, E = (x) => { const d = P(x, ctx); return [d.amount / 100, d.paid, d.owed]; };
  const mine = [400, { me: 40000 }, { r: 20000, p: 20000 }], theirs = [400, { r: 20000, p: 20000 }, { me: 40000 }];
  for (const x of ['everyone owes me 200', 'I lent everyone 200', 'everyone owes me 200 for tickets']) assert.deepEqual(E(x), mine, x);
  for (const x of ['sabko 200 udhaar diya', 'sab ne mujhse 200 udhaar liya', 'mujhe sabse 200 lene hain', 'sabko mujhe 200 dene hain']) assert.deepEqual(E(x), mine, x);
  for (const x of ['I owe everyone 200', 'maine sabse 200 udhaar liya', 'mujhe sabko 200 dene hain']) assert.deepEqual(E(x), theirs, x);
  assert.deepEqual(E('everyone owes Rahul 200'), [400, { r: 40000 }, { me: 20000, p: 20000 }]);
});
t('a bill: only the dishes become items, and dishes with odd names are kept', () => {
  const rows = (r) => r.items.map((i) => `${i.name} ${i.amount / 100}`), bill = (top, foot) => `CAFE MONSOON\n${top}\nPaneer Tikka 300.00\n2 Beers 200.00\nSub Total 500.00\nGrand Total 500.00\n${foot}`;
  for (const [top, foot] of [['Covers: 4', 'Cash 500.00'], ['Steward: Raju 2', 'Change 200.00'], ['Receipt No: 881', 'Wifi: goa2026'], ['Delivered on 12 Dec 2026', 'You saved 50.00'], ['Bill Dt: 14/12/2026 19:02', 'Google Pay 500.00'], ['Room 204', 'Copy 1'], ['CHK 7712', 'Inclusive of GST 23.80']]) { const r = parseReceipt(bill(top, foot)); assert.deepEqual([rows(r), r.extras, r.total], [['Paneer Tikka 300', 'Beers 200'], [], 50000], `${top}, ${foot}`); }
  assert.deepEqual(rows(parseReceipt('Tip Top Mocktail 90.00\nTender Coconut 2 80.00\nDate Shake 120.00\nVat 69 60ml 400.00\n7 Up 1 40.00 40.00\nGobi 65 2 150.00 300.00\nTotal Veg Platter 500.00\nTotal 1530.00')), ['Tip Top Mocktail 90', 'Tender Coconut 80', 'Date Shake 120', 'Vat 69 60ml 400', '7 Up 40', 'Gobi 65 300', 'Total Veg Platter 500']);
});
t('a bill with a discount: the total after it counts, and everything adds up', () => {
  for (const foot of ['Total Amount 500.00\nDisc -50.0\nCGST 2.5% 11.25\nSGST 2.5% 11.25\nNet Amount Rs 472.50\nCard XXXX 4321 472.50', 'Total 500\nLess: Discount @10% 50\nGST 5% 22.50\nTotal 472.50', 'SUBTOTAL 500.00\nDISCOUNT 50.00-\nTAX 5% 22.50\nTo Pay 472.50', 'Gross Amt 500.00\nDiscount 50.00\nGST 22.50\nPayable Amount 472.50']) { const r = parseReceipt(`CAFE MONSOON\nPaneer Tikka 300.00\nBeer 200.00\n${foot}`); assert.deepEqual([r.items.length, r.total, r.itemSum, r.extraSum, r.diff], [2, 47250, 50000, -2750, 0], foot); }
  const free = parseReceipt('IPA Pint 3 1050.00\nNachos 380.00\nIPA Pint (BOGO) -350.00\nSubtotal 1080.00\nGST 54.00\nTotal 1134.00'); assert.deepEqual([free.itemSum, free.extraSum, free.diff], [143000, -29600, 0]);
  const stay = parseReceipt('Room Charges (2 nights) 7,000.00\nBreakfast 2,300.00\nTotal 9,300.00\nGST 12% 1,116.00\nAdvance Paid 3,000.00\nNet Payable 7,416.00'); assert.deepEqual([stay.items.length, stay.total, stay.extraSum, stay.diff], [2, 1041600, 111600, 0]);
  assert.equal(parseReceipt('Beer -50.00').total, null);
  const scan = parseReceipt('Veg Thali 45O.00\nSub Tota1 45O.00\nC6ST 2.5% 11.25\nS6ST 2.5% 11.25\nGrand Tota1 472.50'); assert.deepEqual([scan.items.length, scan.total, scan.diff], [1, 47250, 0]);
});
t('loans of several people at once, and shares said in words', () => {
  const people = [{ id: 'me', name: 'Namit' }, { id: 'r', name: 'Rahul' }, { id: 'p', name: 'Priya' }, { id: 'd', name: 'Deepak' }], ctx = { people, members: ['me', 'r', 'p', 'd'], me: 'me' };
  const E = (x) => { const d = P(x, ctx); return [d.paid, d.owed].map((o) => Object.entries(o).filter(([, v]) => v).map(([k, v]) => k + v / 100).sort().join(' ')).join(' > '); };
  for (const [want, ...said] of [
    ['me750 > d250 p250 r250', 'everyone has to give me 250', 'collect 250 from each person', 'I need 250 from everyone', 'sab mujhe 250 denge', 'everybody must pay me 250 for the pool'],
    ['me400 > p200 r200', 'Rahul and Priya owe me 400', 'Rahul and Priya owe me 200 each', 'I lent Rahul and Priya 400', 'I gave Rahul and Priya 400 for shopping', 'I lent Rahul 200 and Priya 200'],
    ['p200 r200 > me400', 'I owe Rahul and Priya 200 each', 'Rahul and Priya lent me 200 each', 'I borrowed 200 from Rahul and 200 from Priya'],
    ['me500 > p500', 'Priya will pay me 500 for the hotel', 'Priya owes me 500'], ['p300 > me300', 'mujhe Priya ko 300 wapas karne hain'],
    ['me600 > d150 me150 p150 r150', 'har ek ke 150 chai ke', 'everyone pays 150 for snacks', 'sabko 600 diye', 'I will pay 600 for dinner', 'I need 600 for petrol'], ['r600 > d150 me150 p150 r150', 'Rahul will pay 600 for dinner'],
    ['me900 > me300 p300 r300', "birthday dinner 900 Deepak won't pay", "Deepak birthday dinner 900 he won't pay", 'only boys had beer me Rahul Priya 900', 'we three went to spa 900 me Rahul Priya'],
  ]) for (const x of said) assert.equal(E(x), want, x);
});
t('one friend pays less, more or nothing, and a part of the bill only some shared', () => {
  const people = [{ id: 'me', name: 'Namit' }, { id: 'r', name: 'Rahul' }, { id: 'p', name: 'Priya' }, { id: 'd', name: 'Deepak' }], ctx = { people, members: ['me', 'r', 'p', 'd'], me: 'me' };
  const E = (x) => { const parts = splitExpenses(x, ctx); assert.equal(parts.length, 1, x); const d = P(parts[0], ctx); return [d.paid, d.owed].map((o) => Object.entries(o).filter(([, v]) => v).map(([k, v]) => k + v / 100).sort().join(' ')).join(' > '); };
  for (const [want, ...said] of [
    ['me900 > d300 me300 r300', "taxi 900 don't charge Priya", "taxi 900 Priya doesn't owe anything", 'taxi 900 skip Priya', 'taxi 900 Priya pays nothing'],
    ['me1000 > d300 me300 p300 r100', 'dinner 1000 only 100 for Rahul', 'dinner 1000 Rahul will give only 100 rest split equally', "dinner 1000 Rahul's share is 100 rest equal"],
    ['me1200 > d300 me300 p100 r500', 'dinner 1200 Rahul pays only 500 Priya pays only 100'],
    ['me800 > d150 me150 p150 r350', 'lunch 800 Rahul had extra 200', 'lunch 800 200 extra for Rahul', 'lunch 800 Rahul ate 200 more'],
    ['me1200 > d200 me400 p200 r400', 'dinner 1200 including 400 drinks for me and Rahul', 'dinner 1200 drinks 400 of that only for me and Rahul'],
    ['d200 me200 p200 r200 > d200 me200 p200 r200', 'sab ne 200 200 diye taxi ke', 'sabne 200 200 diye'],
    ['me1600 > d400 me400 p400 r400', 'dinner 1600 including 200 tip', 'dinner 1600 including tax for everyone'],
    ['me800 > p800', 'haircut for Priya 800'],
  ]) for (const x of said) assert.equal(E(x), want, x);
});
t('a list of three names, a friend outside the group, and the same in Hindi', () => {
  const people = [{ id: 'me', name: 'Namit' }, { id: 'r', name: 'Rahul' }, { id: 'p', name: 'Priya' }, { id: 'd', name: 'Deepak' }, { id: 'k', name: 'Karan' }, { id: 'z', name: 'Zoya' }], ctx = { people, members: ['me', 'r', 'p', 'd', 'k'], me: 'me' };
  const E = (x) => { const parts = splitExpenses(x, ctx); assert.equal(parts.length, 1, x); const d = P(parts[0], ctx); return [d.paid, d.owed].map((o) => Object.entries(o).filter(([, v]) => v).map(([k, v]) => k + v / 100).sort().join(' ')).join(' > '); };
  for (const [want, ...said] of [
    ['me600 > k300 me300', 'taxi 600 skip Rahul, Priya and Deepak', "taxi 600 don't charge Rahul Priya and Deepak"],
    ['me600 > d200 p200 r200', 'Rahul Priya and Deepak owe me 600', 'Rahul, Priya and Deepak owe me 200 each', 'I lent Rahul, Priya and Deepak 600'],
    ['d200 p200 r200 > me600', 'I owe Rahul Priya and Deepak 200 each'],
    ['d300 p300 r300 > d180 k180 me180 p180 r180', 'dinner 900 paid by Rahul, Priya and Deepak'],
    ['me400 > p200 r200', 'maine Rahul aur Priya ko 400 udhaar diye', 'Rahul aur Priya ko mujhe 400 dene hain', 'राहुल और प्रिया को मुझे 400 देने हैं', 'मैंने राहुल और प्रिया को 400 उधार दिए'],
    ['p200 r200 > me400', 'mujhe Rahul aur Priya ko 200 200 dene hain'], ['p250 > me250', 'मुझे प्रिया को 250 वापस करने हैं'],
    ['me1200 > d150 k150 me150 p150 r150 z450', 'lunch 1200 Zoya had extra 300', 'lunch 1200 including 300 drinks for Zoya'],
  ]) for (const x of said) assert.equal(E(x), want, x);
});
t('a long sentence with many numbers is read at once', () => {
  const people = [{ id: 'me', name: 'Namit' }, { id: 'r', name: 'Rahul' }, { id: 'p', name: 'Priya' }], ctx = { people, members: ['me', 'r', 'p'], me: 'me' };
  const row = (n) => Array.from({ length: n }, (_, i) => i + 1).join(' ');
  for (const f of [row, (n) => '1 '.repeat(n) + 'log 50 50', (n) => 'Rahul 300 Priya 200 '.repeat(n / 2) + 'dinner 900', (n) => 'dinner 900, ' + 'not Rahul, '.repeat(n) + 'Priya paid']) {
    // The time may grow with the length, never double with each number: that would be over 100 times here.
    const time = (n) => { const t0 = performance.now(); splitExpenses(f(n), ctx).forEach((x) => parseExpense(x, ctx)); return performance.now() - t0; };
    time(8); const short = Math.max(2, time(9)); assert.ok(time(18) < short * 60, f(3));
  }
});
t('everyday ways to say an expense: how many, who got it, who sat out', () => {
  const people = [{ id: 'me', name: 'Namit' }, { id: 'r', name: 'Rahul' }, { id: 'p', name: 'Priya' }], ctx = { people, members: ['me', 'r', 'p'], me: 'me' };
  const read = (x) => splitExpenses(x, ctx).map((y) => { const d = parseExpense(y, ctx); return `${d.amount / 100} ${Object.keys(d.paid).sort().join('+')} ${Object.keys(d.split.parts).filter((k) => d.split.parts[k]).sort().join('+')} ${d.desc}${d.newNames.length ? ' new' : ''}`; }).join(' ; ');
  for (const [x, want] of [
    ['samosa 4 for 80 paid by Rahul', '80 r me+p+r Samosa'], ['dinner 900 for 3', '900 me me+p+r Dinner'], ['toll was 85 rupees I had change', '85 me me+p+r Toll'],
    ['ice cream for everyone 320 my treat', '320 me me Ice cream'], ['we gave 200 tip to the waiter', '200 me me+p+r Tip waiter'], ["Rahul's medicine 240 I bought", '240 me r Medicine'],
    ['parasailing 1800 sirf Rahul aur Priya ne kiya', '1800 me p+r Parasailing'], ["fuel 1000 from Rahul's pocket", '1000 r me+p+r Fuel'], ['jet ski 1500 Rahul sat out', '1500 me me+p Jet ski'],
    ['lassi 4 glasses for 200', '200 me me+p+r Lassi'], ['night bus 1900 Priya did the booking', '1900 p me+p+r Night bus'], ['lunch 650 Priya ki jeb se', '650 p me+p+r Lunch'], ['dolphin trip 2400 Rahul was sick', '2400 me me+p Dolphin trip'],
    ['900 for movie tickets and 340 for medicine', '900 me me+p+r Movie tickets ; 340 me me+p+r Medicine'], ['Rahul paid 900 for train tickets, 340 for cab', '900 r me+p+r Train tickets ; 340 r me+p+r Cab'],
    ['Priya paid 2400 for dinner and 300 for dessert', '2400 p me+p+r Dinner ; 300 p me+p+r Dessert'],
  ]) assert.equal(read(x), want, x);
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

import { nextDate, dueRepeats, nextRepeat } from '../js/repeat.js';
t('backup: a number and the "same person" mark survive a newer name from a group', async () => {
  const { mergeState, absorb } = await import('../js/backup.js');
  const st = (b) => ({ v: 1, me: 'me', people: { b: { id: 'b', name: 'Deepak', phone: '', updatedAt: 1, ...b } }, groups: {}, expenses: {}, comments: {}, history: {}, settings: {} }), C = structuredClone;
  const both = (x, y) => { const l = [mergeState(C(st(x)), C(st(y))), mergeState(C(st(y)), C(st(x))), absorb(C(st(x)), st({}), C(st(y))), absorb(C(st(y)), st({}), C(st(x)))].map((s) => { const p = s.people.b; return [p.name, p.phone, p.same || '', (p.notSame || []).join()]; }); for (const r of l) assert.deepEqual(r, l[0]); return l[0]; };
  const renamed = { name: 'Deepak K', updatedAt: 9 };
  assert.deepEqual(both({ phone: '98', same: 'a', ownAt: 5 }, renamed), ['Deepak K', '98', 'a', '']);
  assert.deepEqual(both({ phone: '98', updatedAt: 5 }, renamed), ['Deepak K', '98', '', '']); // saved before numbers had their own time
  assert.deepEqual(both({ phone: '', notSame: ['a'], ownAt: 12 }, { ...renamed, phone: '98', same: 'a', ownAt: 7 }), ['Deepak K', '', '', 'a']); // taken off later
  assert.deepEqual(both({ phone: '11', ownAt: 3 }, { phone: '22', ownAt: 4 }), ['Deepak', '22', '', '']);
});
t('spreadsheet: text that looks like a formula, and "Total balance" in a name, come back as they were', () => {
  const members = [{ id: 'a', name: '-Dee' }, { id: 'b', name: 'Bilal' }], ex = (desc) => ({ date: 1735689600000, desc, category: 'food', amount: 10000, paid: { a: 10000 }, owed: { a: 5000, b: 5000 } });
  const descs = ['@home', '=1+1', "'tis dinner", 'total balance of the old trip'], csv = groupToCSV({ expenses: descs.map(ex), members, cur: 'INR' }), r = splitwiseRows(csv);
  assert.match(csv, /"'=1\+1"/); assert.deepEqual([r.names, r.rows.map((x) => x.desc)], [['-Dee', 'Bilal'], descs]);
});
t('category: pairs of words, fuel for a bike, and an airport drop keeps its name', () => {
  const c = { people: [{ id: 'me', name: 'Namit' }, { id: 'r', name: 'Rahul' }], members: ['me', 'r'], me: 'me' }, read = (x) => { const d = parseExpense(x, c); return [d.desc, d.category, d.amount / 100, Object.keys(d.split.parts).sort().join()]; };
  for (const [x, cat] of [['gas cylinder 900', 'home'], ['water sports 900', 'fun'], ['water bottles 900', 'food'], ['bike petrol 900', 'fuel'], ['escape room 900', 'fun'], ['hotel room 900', 'travel']]) assert.equal(read(x)[1], cat, x);
  assert.deepEqual(read('airport drop 500'), ['Airport drop', 'travel', 500, 'me,r']); assert.deepEqual(read('dinner 500 drop Rahul'), ['Dinner', 'food', 500, 'me']); assert.equal(read('cab drop Rahul 900')[3], 'me');
});
t('names typed into one box', () => {
  const three = ['Rahul', 'Priya', 'Deepak'], two = three.slice(0, 2);
  for (const x of ['Rahul, Priya, Deepak', 'rahul, priya and deepak', 'Rahul & Priya & Deepak', 'Rahul&Priya, Deepak', 'Rahul,Priya aur Deepak', 'Rahul, Priya, and Deepak.', 'Rahul; Priya; Deepak', 'Rahul / Priya / Deepak', '1. Rahul\n2. Priya\n3. Deepak', '- Rahul\n- Priya\n- Deepak', '1. Rahul 2. Priya 3. Deepak', 'Rahul + Priya + Deepak', 'me, Rahul, Priya, Deepak', 'Namit, Rahul, Priya and Deepak', 'Rahul, Priya, Deepak and myself', 'Rahul, rahul, Priya, Deepak,']) assert.deepEqual(splitNames(x, 'Namit'), three, x);
  assert.deepEqual(splitNames('Rahul और Priya'), two);
  assert.deepEqual(splitNames('Rahul Mehta, Anand, Sandy, Priyanka and Andy'), ['Rahul Mehta', 'Anand', 'Sandy', 'Priyanka', 'Andy']);
  assert.deepEqual(splitNames('amit & neha, Priya', 'Namit', ['Amit & Neha']), ['Amit & Neha', 'Priya']);
  assert.deepEqual(splitNames('DJ, McCall, प्रिया'), ['DJ', 'McCall', 'प्रिया']);
  assert.deepEqual(['', ' , ', 'me', 'Namit', 'and'].map((x) => splitNames(x, 'Namit').length), [0, 0, 0, 0, 0]);
});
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
t('repeat: a new date, a new rhythm or another time zone never adds the past again', () => {
  const at = (m, d, h = 12) => new Date(2026, m - 1, d, h).getTime(), now = at(12, 20);
  const run = (e, add = {}) => { const x = { r: { id: 'r', ...e }, ...add }; for (const d of dueRepeats(x, now)) x[d.id] = { id: d.id, repeatOf: 'r', date: d.date }; return x; };
  const days = (x, e) => dueRepeats({ ...x, r: { id: 'r', ...e } }, now).map((d) => d.id.slice(2));
  const rent = { date: at(8, 5), repeat: { every: 'month' } }, x = run(rent);
  assert.equal(Object.keys(x).length, 5); // itself, Sep, Oct, Nov, Dec
  for (const d of [1, 4, 6, 15, 19, 25]) assert.deepEqual(days(x, { ...rent, date: at(8, d) }), [], `5th to ${d}th`);
  assert.deepEqual(days(x, { ...rent, repeat: { every: 'week' } }), ['20261209', '20261216']);
  const milk = { date: at(11, 2), repeat: { every: 'week' } }, y = run(milk);
  assert.deepEqual(days(y, { ...milk, repeat: { every: 'month' } }), []);
  assert.deepEqual(days(y, { ...milk, date: at(11, 3) }), []);
  // A friend abroad named the copies a day earlier.
  const early = Object.fromEntries(Object.values(x).filter((c) => c.repeatOf).map((c) => { const id = `r-${+c.id.slice(2) - 1}`; return [id, { ...c, id }]; }));
  assert.deepEqual(days(early, rent), []);
  const first = { date: at(11, 1, 2), repeat: { every: 'month' } };
  assert.deepEqual(days({ 'r-20261130': { id: 'r-20261130', repeatOf: 'r', date: at(12, 1, 2), deleted: true } }, first), []);
  // Weekly goes on for years, and the date shown is the one that is added.
  assert.equal(days({}, { date: new Date(2021, 0, 1, 12).getTime(), repeat: { every: 'week' } }).pop(), '20261218');
  for (const [e, z] of [[rent, x], [{ ...rent, date: at(8, 25) }, x], [milk, y], [{ ...rent, date: at(12, 28) }, {}]]) {
    const all = { ...z, r: { id: 'r', ...e } }, next = nextRepeat(all.r, all, now);
    assert.ok(next > now); assert.deepEqual(dueRepeats(all, next - 1), []); assert.equal(dueRepeats(all, next)[0].date, next);
  }
});
t('search: amounts as people write them', () => {
  const s = { people: { me: { id: 'me', name: 'Namit' } }, groups: { g: { id: 'g', name: 'Goa' } }, expenses: { a: { id: 'a', gid: 'g', desc: 'Dinner', amount: 120000, date: 1, paid: { me: 120000 }, owed: { me: 120000 } }, b: { id: 'b', gid: 'g', desc: 'Hotel', amount: 1250050, date: 1, paid: { me: 1250050 }, owed: { me: 1250050 } } } };
  for (const q of ['1200', '1,200', '₹1,200', '₹ 1200', 'rs 1200', 'Rs. 1,200', '1200 rs', '1200 rupees', '1.2k', 'dinner, 1,200']) assert.deepEqual(searchAll(s, q).expenses.map((e) => e.id), ['a'], q);
  for (const q of ['12,500', '12,500.50', 'hotel']) assert.deepEqual(searchAll(s, q).expenses.map((e) => e.id), ['b'], q);
  assert.equal(highlight('Dinner 1200', plainQuery('dinner, 1,200'), (x) => x), '<mark>Dinner</mark> <mark>1200</mark>');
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

import { budgetStatus, spendDays } from '../js/money.js';
t('money: with several payers, what each one owes adds up to the balance, and paying it all leaves nothing', () => {
  let x = 7; const r = (k) => (x = (x * 48271) % 2147483647) % k, ids = ['a', 'b', 'c', 'd', 'e'];
  for (let trip = 0; trip < 300; trip++) {
    const ex = [];
    for (let i = 0; i < 12; i++) {
      const amount = (r(9000) + 1) * (r(2) ? 100 : 7), some = (n) => { const l = ids.filter(() => r(10) < n); return l.length ? l : [ids[r(5)]]; };
      ex.push({ paid: allocate(amount, Object.fromEntries(some(4).map((k) => [k, 1 + r(3)]))), owed: allocate(amount, Object.fromEntries(some(8).map((k) => [k, 1]))) });
    }
    const bal = balances(ex), nets = Object.fromEntries(ids.map((k) => [k, pairwise(ex, k)]));
    for (const a of ids) { assert.equal(sumVals(nets[a]), bal[a] || 0); for (const b of ids) assert.equal(nets[a][b] || 0, -(nets[b][a] || 0) || 0); }
    const pays = ids.flatMap((a) => Object.entries(nets[a]).filter(([, v]) => v > 0).map(([k, v]) => ({ kind: 'settle', paid: { [k]: v }, owed: { [a]: v } })));
    assert.deepEqual(balances([...ex, ...pays]), {}); for (const a of ids) assert.deepEqual(pairwise([...ex, ...pays], a), {});
  }
});
t('insights: the days behind "per day"', () => {
  const at = (m, d, h = 12) => new Date(2026, m - 1, d, h).getTime(), trip = { start: at(12, 20), end: at(12, 24), toLast: true }, booked = [at(11, 1), at(12, 20), at(12, 23)];
  assert.deepEqual([at(12, 10), at(12, 20, 1), at(12, 22, 23), at(12, 24), at(12, 31)].map((now) => spendDays(booked, { ...trip, now })), [5, 1, 3, 5, 5]);
  for (const now of [at(12, 24), at(12, 31)]) assert.equal(spendDays([at(12, 20), at(12, 23)], { toLast: true, now }), 4); // the same a week later
  assert.equal(spendDays([at(12, 30, 23)], { now: at(12, 31, 1) }), 2);
  assert.equal(spendDays([at(12, 9)], { from: at(12, 1, 0), now: at(12, 10) }), 10);
  assert.equal(spendDays([at(12, 20)], { now: at(12, 10) }), 1);
});
t('budget pace: per day left and on-track', () => {
  const start = new Date(2026, 10, 1, 9).getTime(), end = new Date(2026, 10, 10, 9).getTime();
  const b = budgetStatus({ budget: 5000000, spent: 2000000, start, end, now: new Date(2026, 10, 4, 20).getTime() });
  assert.equal(b.left, 3000000); assert.equal(b.pct, 40); assert.equal(b.daysLeft, 6);
  assert.equal(b.perDayLeft, 500000); assert.equal(b.perDaySoFar, 500000); assert.equal(b.onTrack, true);
  const on = (day, hour, o) => budgetStatus({ budget: 1000000, spent: 400000, start: new Date(2026, 11, 20, 12).getTime(), end: new Date(2026, 11, 24, 12).getTime(), now: new Date(2026, 11, day, hour).getTime(), ...o });
  const see = (x) => [x.daysLeft, x.perDaySoFar, x.onTrack, x.lastDay];
  assert.deepEqual(see(on(17, 12)), [5, null, null, false]); // only bookings so far
  for (const h of [1, 9, 13, 23]) assert.deepEqual(see(on(20, h)), [4, 400000, false, false], `first day, ${h} o'clock`);
  for (const h of [1, 13]) { assert.deepEqual(see(on(24, h)), [0, 80000, true, true]); assert.deepEqual(see(on(25, h)), [0, 80000, true, false]); }
  assert.deepEqual(see(on(20, 9, { end: new Date(2026, 11, 20, 12).getTime() })), [0, 400000, true, true]);
  const over = budgetStatus({ budget: 100000, spent: 150000 });
  assert.equal(over.over, true); assert.equal(over.pct, 150); assert.equal(over.daysLeft, null);
});

import { searchAll, highlight, plainQuery } from '../js/search.js';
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

import { waLink, upiLink } from '../js/share.js';
t('share: phone numbers as contacts have them, and a UPI note without plus signs', () => {
  for (const p of ['98765 43210', '098765 43210', '+91 98765 43210', '0091 98765 43210', '9876543210']) assert.match(waLink('hi', p), /wa\.me\/919876543210\?/, p);
  assert.match(waLink('hi', '+971 50 123 4567'), /wa\.me\/971501234567\?/); assert.match(waLink('hi'), /wa\.me\/\?/);
  const u = upiLink({ upi: 'rahul@upi', name: 'Rahul Mehta', amount: 123450, note: 'Goa + Diu trip' });
  assert.ok(!u.includes('+')); const q = new URL(u).searchParams; assert.deepEqual([q.get('pn'), q.get('am'), q.get('tn')], ['Rahul Mehta', '1234.50', 'Goa + Diu trip']);
});
import { dueNudges } from '../js/money.js';
t('nudges: owed 7+ days and not reminded this week', () => {
  const now = new Date(2026, 10, 20).getTime(), d = (n) => now - n * 864e5;
  const ex = [
    { kind: 'expense', date: d(12), paid: { me: 1000 }, owed: { r: 500, me: 500 } },
    { kind: 'expense', date: d(2), paid: { me: 1000 }, owed: { p: 500, me: 500 } },
    { kind: 'settle', date: d(9), paid: { k: 300 }, owed: { me: 300 } },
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
  // 100 back from 500 leaves the old debt old; paying the first one in full moves on to the next.
  const lent = [{ date: d(30), paid: { me: 1000 }, owed: { r: 500, me: 500 } }, { date: d(12), paid: { me: 400 }, owed: { r: 200, me: 200 } }], back = (n) => ({ kind: 'settle', date: d(1), paid: { r: n }, owed: { me: n } });
  assert.deepEqual([100, 499, 500, 600].map((n) => { const [x] = dueNudges({ r: 700 - n }, [...lent, back(n)], 'me', {}, now); return [x.days, x.due]; }), [[30, true], [30, true], [12, true], [12, true]]);
});

import { admit, guard, applyRoleOps, adminPids, pendingClaims, askFamily, familyAsks, joinedPids } from '../js/access.js';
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

t('roles: only people with a phone of their own count as joined', () => {
  let acc = admit({}, 'devA', 'namit', true);
  acc.devA.at = 50;
  acc = admit(acc, 'devB', 'deepak', false);
  acc = admit(acc, 'devV', null, false);                    // only looking, has not said who
  acc = admit(acc, 'devC', 'namit', false);                 // waits for an admin
  acc = applyRoleOps(acc, { admins: { jeeju: true } }, { pid: 'namit', admin: true }); // made admin, never opened it
  assert.deepEqual(joinedPids(acc), { namit: 50, deepak: acc.devB.at });
  acc = applyRoleOps(acc, { approve: ['devC'] }, { pid: 'namit', admin: true });
  assert.equal(joinedPids(acc).namit, 50);                  // a second phone keeps the first day
  assert.ok(!/dev/.test(JSON.stringify(joinedPids(acc))));  // never the phones' keys
  assert.deepEqual(joinedPids({ devO: { pid: 'old', admin: true } }), { old: 0 });
  assert.deepEqual(joinedPids(null), {});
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
const { analyse, findings, percent } = await import('../js/report.js'), { layout, pdfParts, pdfName, wrap } = await import('../js/pdf.js');
const rx = (o) => ({ kind: 'expense', date: new Date(2026, 11, 3, 9).getTime(), category: 'food', desc: 'Lunch', ...o, amount: sumVals(o.paid) });
t('report: totals, days and people add up, and payments are never spending', () => {
  const at = (d, h = 9) => new Date(2026, 11, d, h).getTime();
  const a = analyse([rx({ paid: { a: 6000 }, owed: { a: 3000, b: 3000 }, category: 'travel', date: at(3, 23) }), rx({ paid: { b: 3000 }, owed: { a: 1000, b: 2000 }, date: at(4, 0) }), rx({ paid: { b: 1000 }, owed: { b: 1000 }, date: at(4, 23) }), rx({ kind: 'settle', paid: { b: 500 }, owed: { a: 500 }, date: at(9) })], ['a', 'b', 'c'], 2);
  assert.deepEqual([a.total, a.count, a.perPerson, a.perDay, a.sharing], [10000, 3, 5000, 5000, 2]);
  assert.deepEqual(a.cats.map(([c, v]) => [c, v.sum, v.n]), [['travel', 6000, 1], ['food', 4000, 2]]); assert.deepEqual(a.byDay.map(([, v]) => [v.sum, v.n]), [[6000, 1], [4000, 2]]); assert.equal(a.byMonth, null);
  assert.deepEqual(a.people.map((p) => [p.id, p.paid, p.share, p.most?.[0]]), [['a', 6000, 4000, 'travel'], ['b', 4000, 6000, 'travel'], ['c', 0, 0, undefined]]); assert.equal(sumVals(a.people.map((p) => p.paid)), a.total); assert.equal(sumVals(a.people.map((p) => p.share)), a.total); assert.deepEqual(a.paybacks, { n: 1, sum: 500 });
  const say = { money: (p) => 'R' + p / 100, day: (x) => 'day ' + new Date(x).getDate(), cat: (c) => c, name: (x) => x.toUpperCase() };
  assert.deepEqual(findings(a, say), ['travel took 60% of the money, R60. Next is food with 40%.', 'The biggest day was day 3: R60 on 1 expense.', 'The biggest expense was Lunch: R60, 60% of the total.', 'A paid the most: R60, 60% of the total.', '1 payment between people, R5 in all, is not counted as spending.']);
  assert.deepEqual(findings(analyse([], ['a'], 1), say), []); assert.deepEqual(findings(analyse([rx({ paid: { a: 100 }, owed: { a: 100 } })], ['a'], 1), say), ['All of it went on food.']);
  assert.deepEqual([percent(1, 1000), percent(0, 1000), percent(5, 0), percent(46, 100)], ['under 1%', '0%', '0%', '46%']);
  const flat = analyse(Array.from({ length: 60 }, (_, i) => rx({ paid: { a: 100 }, owed: { a: 100 }, date: new Date(2026, 9, 1 + i, 12).getTime() })), ['a'], 60); assert.deepEqual(flat.byMonth.map(([, v]) => v.n), [31, 29]);
});
const rDoc = (n) => ({ title: 'Goa', sub: 's', made: 'm', facts: ['One fact'], stats: [['Total', '₹1', '']], cats: [{ label: 'Food', sum: 1, value: '₹1', note: '100%' }], spanTitle: 'Days', spans: Array.from({ length: 12 }, (_, i) => ({ label: 'd' + i, sum: i, value: '₹' + i, note: '' })), biggest: [], people: [{ name: 'A', paid: '1', share: '1', balance: '0', sign: 0, most: 'Most on Food' }], peopleNote: 'note', pays: [], rows: Array.from({ length: n }, (_, i) => ({ date: '1 Dec', what: i % 5 ? 'row' + i : 'row' + i + ' with many more words than one line of this column holds', who: 'A, B, C', by: 'A', value: '₹' + i })) });
t('pdf: every row is there once, on one page, above the page number, under a head of its own', () => {
  const width = (s, f) => s.length * +f.match(/([\d.]+)px/)[1] * 0.55;
  for (const n of [0, 1, 17, 18, 19, 20, 21, 22, 23, 24, 150]) {
    const pages = layout(rDoc(n), width), texts = pages.map((p) => p.filter((i) => i.t !== undefined));
    assert.deepEqual(texts.flat().map((i) => i.t.match(/^row\d+/)?.[0]).filter(Boolean), Array.from({ length: n }, (_, i) => 'row' + i), n + ' rows');
    texts.forEach((p, k) => {
      const foot = p.find((i) => i.t === `Page ${k + 1} of ${pages.length}`), body = p.filter((i) => i.y < foot.y); assert.ok(body.length); assert.ok(body.every((i) => i.y > 0 && i.y < foot.y - 20), 'page ' + k);
      const first = body.findIndex((i) => /^row/.test(i.t)); if (first >= 0) assert.ok(body.slice(0, first).some((i) => i.t === 'Paid by'), 'head on page ' + k);
      const title = body.find((i) => i.t === 'All expenses'); if (title) assert.ok(body.some((i) => i.y > title.y && /^row/.test(i.t)), 'a title alone at the end of page ' + k);
      assert.ok(p.every((i) => (i.right ? i.x - width(i.t, i.font) : i.x) >= 41 && (i.right ? i.x : i.x + width(i.t, i.font)) <= 554), 'inside the margins');
    });
  }
  assert.deepEqual(wrap('aa bb ccccccc', 5, (s) => s.length), ['aa bb', 'ccccc', 'cc']); assert.deepEqual(wrap('', 5, (s) => s.length), ['']);
  assert.ok(wrap('क्षत्रियक्षत्रिय', 3, (s) => s.length).every((l) => !/^\p{M}/u.test(l)), 'no Hindi sign without its letter');
});
t('pdf: the file says where each of its parts starts, and its name fits any phone', () => {
  const pics = [1, 2, 3].map((n) => ({ bytes: new Uint8Array(1000 * n).fill(200 + n), w: 10, h: 20 })), file = Buffer.concat(pdfParts(pics, 'गोवा ₹').map((p) => (typeof p === 'string' ? Buffer.from(p, 'utf8') : Buffer.from(p)))), s = file.toString('latin1');
  assert.ok(s.startsWith('%PDF-1.4\n') && s.endsWith('%%EOF\n')); assert.match(s, /\/Count 3 \/Kids \[4 0 R 7 0 R 10 0 R\]/); assert.ok(s.includes('/Title <FEFF0917094B0935093E002020B9>'));
  const xref = +s.match(/startxref\n(\d+)/)[1], rows = [...s.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => +m[1]);
  assert.equal(rows.length, 12); rows.forEach((at, i) => assert.ok(s.startsWith(`${i + 1} 0 obj\n`, at), 'object ' + (i + 1)));
  for (const m of s.matchAll(/\/Length (\d+) >>\nstream\n/g)) assert.equal(s.slice(m.index + m[0].length + +m[1]).slice(0, 10), '\nendstream');
  assert.deepEqual(['Goa', 'Goa / Dec: "26"', 'गोवा', '..', ''].map(pdfName), ['Goa report.pdf', 'Goa Dec 26 report.pdf', 'गोवा report.pdf', 'Group report.pdf', 'Group report.pdf']);
});
t('questions about expenses get the answer a plain filter gives', async () => {
  const { ask } = await import('../js/ask.js'), { QUESTIONS, LIFE } = await import('./questions.mjs'), T = await import('./trip.mjs'), wrong = [];
  for (const [set, pool, c] of [[QUESTIONS, T.expenses, T.ctx], [LIFE, T.life, T.lifeCtx]]) for (const [q, big, n] of set) { const a = ask(pool, q, c); if ((a && a.big) !== big || (n != null && a.list.length !== n)) wrong.push(`${q}: ${a && a.big}, not ${big}`); }
  assert.ok(QUESTIONS.length + LIFE.length > 450); assert.deepEqual(wrong, []);
});
t('the shortcut is offered only as a link that works for anyone', async () => {
  const { SHORTCUT, shortcutHTML } = await import('../js/shortcut.js');
  assert.match(SHORTCUT, /^(https:\/\/www\.icloud\.com\/shortcuts\/[0-9a-f]{32})?$/);
  // A file signed on a Mac opens only for the signer's contacts and holds marks of that Apple account.
  assert.deepEqual(readdirSync(new URL('../assets/', import.meta.url)).filter((f) => /\.shortcut$/.test(f)), []);
  assert.doesNotMatch(shortcutHTML({ iphone: true, link: '' }), /target="_blank"/); assert.doesNotMatch(shortcutHTML({ iphone: false }), /copyInbox/);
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

t('sync: a group\'s currency, with older app versions that send none for the usual symbol', () => {
  const lg = (o) => { Store.state.groups.cg = { id: 'cg', name: 'Trip', members: [], live: { key: 'k'.repeat(24), map: {} }, ...o }; }, from = (cur, at) => { SyncM.apply('cg', { name: 'Trip', members: [], people: {}, expenses: {}, meta: { cur, removed: [], at } }); return Store.state.groups.cg.cur; };
  lg({ cur: '₹', metaAt: 5 }); assert.equal(from('$', 9), '$'); assert.equal(from(null, 12), null); // an older phone went back to its usual one
  lg({ cur: '₹', curHere: 1 }); assert.equal(from(null, 9), '₹'); assert.equal(from('$', 12), '$'); // kept when this phone changed its own symbol
  delete Store.state.groups.cg;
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

t('payment screens: the amount and who got it, never an account or reference number', () => {
  const at = new Date(), day = `${at.getDate()} ${at.toLocaleString('en', { month: 'short' })} ${at.getFullYear()}`;
  for (const [text, total, who, sure = true] of [
    [`Paid Successfully\n₹250\nTwo Hundred Fifty Rupees Only\nTo: Chai Point\nUPI ID: chaipoint@paytm\nFrom: Namit\nUPI Ref No: 700212345678\n${day}, 12:10 PM`, 25000, 'Chai Point'],
    ['Paid Successfully\n3250\nRupees Two Hundred Fifty Only\nTo: Chai Point\nUPI Ref No: 700212345678', 25000, 'Chai Point'], // the sign read as a 3
    ['Payment Successful\n₹1,450\nPaid to Fishermans Wharf\nmerchant@okaxis\nDebited from HDFC Bank\nTransaction ID T2701021210001234567890', 145000, 'Fishermans Wharf'],
    [`To CHAI POINT\n₹250\nPay again\nCompleted\n${day}, 12:10 pm\nHDFC Bank 1234\nUPI transaction ID\n700212345678`, 25000, 'CHAI POINT'],
    ['Transaction Successful\nPaid to\nRam Kirana Store\n₹85.50\nDebited from\nXXXXXX4321\nUTR: 700212345678', 8550, 'Ram Kirana Store'],
    ['Money sent successfully\nRupees One Thousand Two Hundred Only\nTo\nSunita Tai\n+91 98765 43210\nUPI Ref No 700212345678', 120000, 'Sunita Tai'],
    ['Payment Successful\n640\nPaid to Cafe Lilliput\nUPI Ref No\n700212345678', 64000, 'Cafe Lilliput', false],
    ['Payment Successful\nPaid to Cafe Lilliput\nAccount No\n4321\nUPI Ref No\n700212345678', null, 'Cafe Lilliput', false],
  ]) { const r = parsePayment(text); assert.deepEqual([r?.total, r?.merchant, r?.totalRead], [total, who, sure], text); }
  for (const text of ['CAFE MOCHA\nPaneer Tikka 360.00\nSub Total 360.00\nGrand Total 378.00\nPaid by UPI, success', 'Received from Rahul\n₹500\nUPI Ref No 700212345678\nCompleted', 'Milk 60\nBread 45\nTotal 105']) assert.equal(parsePayment(text), null, text);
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

t('money between one person and "us" is a payment, unless it was for something', () => {
  const c = { people: [{ id: 'n', name: 'Namit', aliases: ['me'] }, { id: 'd', name: 'Deepak' }, { id: 'z', name: 'Zoya' }], members: ['n', 'd', 'z'], me: 'n' };
  const read = (text) => { const r = parseExpense(text, c); return [r.kind === 'settle' ? 'payment' : 'expense', Object.keys(r.paid).join(), r.kind === 'settle' ? Object.keys(r.split.parts).join() : '', r.amount]; };
  for (const text of ['Deepak gave us 500', 'Deepak paid us back 500', 'Deepak gave 500 to us', 'Deepak ne hume 500 diye', 'Deepak ne humko 500 wapas diye']) assert.deepEqual(read(text), ['payment', 'd', 'n', 50000], text);
  for (const text of ['we gave Deepak 500', 'humne Deepak ko 500 diye']) assert.deepEqual(read(text), ['payment', 'n', 'd', 50000], text);
  for (const text of ['Deepak gave us 500 for petrol', 'Deepak paid 500 for us all', 'Deepak bought us lunch 500']) assert.deepEqual(read(text), ['expense', 'd', '', 50000], text);
});
t('a smaller share said after the bill is that share, and the rest goes to whoever else shares', () => {
  const c = { people: [{ id: 'n', name: 'Namit', aliases: ['me'] }, { id: 'd', name: 'Deepak' }, { id: 'z', name: 'Zoya' }, { id: 'a', name: 'Amit' }], members: ['n', 'd', 'z', 'a'], me: 'n' };
  const all = { n: 30000, d: 10000, z: 30000, a: 30000 };
  for (let again = 0; again < 2; again++) for (const [text, by, owed] of [['dinner 1000 paid by Zoya, only 100 for Deepak', 'z', all], ['dinner 1000, Deepak came late so only 100 for him', 'n', all], ['dinner 1000, Deepak ke liye sirf 100', 'n', all], ['dinner 1000 only 100 for Deepak because he came late', 'n', all],
    ['Deepak paid 1000 for dinner, only 100 for me', 'd', { n: 10000, d: 30000, z: 30000, a: 30000 }], ['dinner 1000, only 100 each for Deepak and Zoya', 'n', { n: 40000, d: 10000, z: 10000, a: 40000 }],
    ['dinner 1000 except Amit, only 100 for Deepak', 'n', { n: 45000, d: 10000, z: 45000 }], ['dinner 1000 for me, Deepak and Zoya, only 100 for Zoya', 'n', { n: 45000, d: 45000, z: 10000 }], ['dinner 1000, only 100 for Deepak and 200 for Zoya', 'n', { n: 35000, d: 10000, z: 20000, a: 35000 }], ['dinner 1000, Deepak ka sirf 100 aur Zoya ka 200', 'n', { n: 35000, d: 10000, z: 20000, a: 35000 }], ['dinner 1000 paid by Zoya, only 100 for Deepak and 200 for me', 'z', { n: 20000, d: 10000, z: 35000, a: 35000 }],
    ['cab 500 only for Deepak', 'n', { d: 50000 }], ['juice only 100 for Deepak', 'n', { d: 10000 }]]) {
    const r = parseExpense(text, c), got = Object.fromEntries(Object.entries(computeOwed(r.amount, r.split)).filter(([, v]) => v));
    assert.deepEqual([Object.keys(r.paid).join(), got], [by, owed], text);
  }
});
t('a person who had nothing is left out of the bill, and nobody called "nothing" is added', () => {
  const c = { people: [{ id: 'n', name: 'Namit', aliases: ['me'] }, { id: 'd', name: 'Deepak' }, { id: 'z', name: 'Zoya' }, { id: 'a', name: 'Amit' }], members: ['n', 'd', 'z', 'a'], me: 'n' };
  for (const [text, by, owed] of [['dinner 900, nothing for Zoya', 'n', 'a30000 d30000 n30000'], ['dinner 900, Zoya ne kuch nahi khaya', 'n', 'a30000 d30000 n30000'], ['dinner 900, nothing for Zoya, Zoya paid', 'z', 'a30000 d30000 n30000'], ['dinner 900, Deepak paid, nothing for me', 'd', 'a30000 d30000 z30000'],
    ['dinner 900, I had nothing', 'n', 'a30000 d30000 z30000'], ['dinner 1000, only 100 for Deepak and nothing for Zoya', 'n', 'a45000 d10000 n45000'], ['dinner 900 for me, Deepak and Zoya, nothing for Zoya', 'n', 'd45000 n45000'], ['coke zero 60 for Zoya', 'n', 'z6000'], ['dinner 900 kuch nahi bacha', 'n', 'a22500 d22500 n22500 z22500']]) {
    const r = parseExpense(text, c), got = Object.entries(computeOwed(r.amount, r.split)).filter(([, v]) => v).map(([k, v]) => k + v).sort().join(' ');
    assert.deepEqual([Object.keys(r.paid).join(), got, r.newNames.length], [by, owed, 0], text);
  }
});
t('two who paid, with "paid" said once, are both payers when that makes the bill', () => {
  const c = { people: [{ id: 'n', name: 'Namit', aliases: ['me'] }, { id: 'd', name: 'Deepak' }, { id: 'z', name: 'Zoya' }], members: ['n', 'd', 'z'], me: 'n' };
  for (const [text, paid] of [['dinner 900, Deepak paid 600 and Zoya only 300', { d: 60000, z: 30000 }], ['dinner 900, I paid 600 and Zoya only 300', { n: 60000, z: 30000 }], ['Deepak paid 300 and Zoya 600 for dinner', { d: 30000, z: 60000 }], ['dinner 900, 600 paid by Deepak and only 300 by Zoya', { d: 60000, z: 30000 }],
    ['dinner 900, Deepak paid only 300, rest by me', { d: 30000, n: 60000 }], ['Deepak paid 900 and Zoya only 100', { d: 90000 }], ['Deepak paid 500 and Zoya 2 beers', { d: 50000 }]]) assert.deepEqual(parseExpense(text, c).paid, paid, text);
});
t('one room or two cabs is how many they took, not an amount, and "uske liye" is the one who was named', () => {
  const c = { people: [{ id: 'n', name: 'Namit', aliases: ['me'] }, { id: 'd', name: 'Deepak' }, { id: 'z', name: 'Zoya' }], members: ['n', 'd', 'z'], me: 'n' };
  for (const [text, by, owed] of [['hostel 3600 me and Zoya one room', 'n', { n: 180000, z: 180000 }], ['hotel 3600 me and Zoya 2 rooms 2 nights', 'n', { n: 180000, z: 180000 }], ['cab 640 me and Zoya one cab', 'n', { n: 32000, z: 32000 }], ['Deepak ne cab ka 640 diya sirf mere aur uske liye', 'd', { d: 32000, n: 32000 }]]) {
    assert.equal(splitExpenses(text, c).length, 1, text); const r = parseExpense(text, c);
    assert.deepEqual([Object.keys(r.paid).join(), computeOwed(r.amount, r.split), r.newNames.length], [by, owed, 0], text);
  }
  assert.equal(splitExpenses('room 1 2000, room 2 3000', c).length, 2);
});
t('one payer for a list of bills, and a treat shared by the others', () => {
  const c = { people: [{ id: 'n', name: 'Namit', aliases: ['me'] }, { id: 'd', name: 'Deepak' }, { id: 'z', name: 'Zoya' }], members: ['n', 'd', 'z'], me: 'n' };
  const payers = (text) => splitExpenses(text, c).map((x) => parseExpense(x, c)).map((r) => `${Object.keys(r.paid)}${r.amount / 100}/${Object.values(computeOwed(r.amount, r.split)).filter(Boolean).length}`).join(' ');
  for (const [text, want] of [['Deepak paid cab 300, lunch 900 and tea 60', 'd300/3 d900/3 d60/3'], ['toll 95 and parking 50, Deepak paid', 'd95/3 d50/3'], ['lunch 900, dinner 1200, Zoya paid both', 'z900/3 z1200/3'],
    ['cab 300 and Deepak paid dinner 500', 'n300/3 d500/3'], ['I paid cab 300, dinner 500 Deepak paid', 'n300/3 d500/3'], ['Zoya paid cab 300, Deepak paid dinner 500', 'z300/3 d500/3']]) assert.equal(payers(text), want, text);
  for (const [text, want] of [["cake 900 for Deepak's birthday, split by others", 'n,z'], ['gift 900 for Zoya, rest of us will share', 'd,n'], ['cake 900 Deepak ka birthday, baaki sab denge', 'n,z'], ["cake 900 for Deepak's birthday", 'd,n,z'], ['dinner 900, Zoya 200, rest split by others', 'd,n,z']]) {
    const r = parseExpense(text, c); assert.equal(Object.entries(computeOwed(r.amount, r.split)).filter(([, v]) => v).map(([k]) => k).sort().join(), want, text);
  }
});
t('a day said once goes with every bill of the list, and so does the one who paid', () => {
  const c = { people: [{ id: 'n', name: 'Namit', aliases: ['me'] }, { id: 'd', name: 'Deepak' }], members: ['n', 'd'], me: 'n' }, noon = (x) => new Date(x).setHours(12, 0, 0, 0);
  const read = (text) => splitExpenses(text, c).map((x) => parseExpense(x, c)).map((r) => `${Object.keys(r.paid)}${r.amount / 100}-${r.date ? Math.round((noon(Date.now()) - noon(r.date)) / 864e5) : 0}`).join(' ');
  for (const [text, want] of [['yesterday cab 300, dinner 500', 'n300-1 n500-1'], ['cab 300 and dinner 500 yesterday', 'n300-1 n500-1'], ['yesterday cab 300 and dinner 500, Deepak paid', 'd300-1 d500-1'], ['yesterday Deepak paid cab 300 and dinner 500', 'd300-1 d500-1'],
    ['yesterday cab 300, today dinner 500', 'n300-1 n500-0'], ['cab 300, yesterday dinner 500', 'n300-0 n500-1'], ['yesterday dinner 900. cab 300', 'n900-1 n300-0']]) assert.equal(read(text), want, text);
  assert.deepEqual(splitExpenses('12 dec cab 300, dinner 500, Deepak paid', c).map((x) => parseExpense(x, c)).map((r) => [Object.keys(r.paid).join(), new Date(r.date).getDate()]), [['d', 12], ['d', 12]]);
});
t('short forms: 50 50 without a dash, a price for each of a few things, and personal', () => {
  const c = { people: [{ id: 'n', name: 'Namit', aliases: ['me'] }, { id: 'd', name: 'Deepak' }, { id: 'z', name: 'Zoya' }], members: ['n', 'd', 'z'], me: 'n' };
  const read = (text) => splitExpenses(text, c).map((x) => parseExpense(x, c)).map((r) => `${Object.keys(r.paid)}${r.amount / 100} ${Object.entries(computeOwed(r.amount, r.split)).filter(([, v]) => v).map(([k, v]) => k + v / 100).sort().join(' ')}`).join(' | ');
  for (const [text, want] of [['dinner 1600 with Deepak 50 50', 'n1600 d800 n800'], ['50 50 dinner 1600 with Deepak', 'n1600 d800 n800'], ['two cabs 300 and 600 paid by Deepak', 'd900 d300 n300 z300'], ['three tickets 300, 400 and 500 Zoya paid', 'z1200 d400 n400 z400'],
    ['massage 2500 Zoya ka personal', 'n2500 z2500'], ['cab 300 and dinner 600', 'n300 d100 n100 z100 | n600 d200 n200 z200'], ['2 beers 300 and 2 pizzas 600', 'n300 d100 n100 z100 | n600 d200 n200 z200']]) assert.equal(read(text), want, text);
});
t('money handed over is a payment, and what one will pay is a share', () => {
  const c = { people: [{ id: 'n', name: 'Namit', aliases: ['me'] }, { id: 'd', name: 'Deepak' }, { id: 'z', name: 'Zoya' }], members: ['n', 'd', 'z'], me: 'n' };
  const read = (text) => { const r = parseExpense(text, c); return `${r.kind === 'settle' ? 'settle' : 'bill'} ${Object.keys(r.paid)}${r.amount / 100} ${Object.entries(computeOwed(r.amount, r.split)).filter(([, v]) => v).map(([k, v]) => k + v / 100).sort().join(' ')}`; };
  for (const [text, want] of [['Deepak ko 500 de diye', 'settle n500 d500'], ['paytm kiya 350 Deepak ko', 'settle n350 d350'], ['cash 800 given to Zoya', 'settle n800 z800'], ['I owe Deepak 300 and paid him', 'settle n300 d300'],
    ['Deepak gave me back the 250 he owed', 'settle d250 n250'], ["Zoya's 500 received", 'settle z500 n500'], ['Zoya ka 300 aa gaya', 'settle z300 n300'], ['Deepak ko chai ke 50 diye', 'bill n50 d50'],
    ['dinner 1200, Zoya should pay 600', 'bill n1200 d300 n300 z600'], ['dinner 1200, Deepak owes 500', 'bill n1200 d500 n350 z350'], ['dinner 1200, 600 for Zoya', 'bill n1200 d300 n300 z600'], ['dinner 1200, Deepak paid not me', 'bill d1200 d400 n400 z400'], ['dinner 1200, Zoya will pay', 'bill z1200 d400 n400 z400']]) assert.equal(read(text), want, text);
});
t('said of the whole bill after it: 100 more, double it, and who paid half', () => {
  const c = { people: [{ id: 'n', name: 'Namit', aliases: ['me'] }, { id: 'd', name: 'Deepak' }, { id: 'z', name: 'Zoya' }], members: ['n', 'd', 'z'], me: 'n' };
  const read = (text, base) => { const r = parseExpense(text, { ...c, base }); return `${r.desc} ${r.amount / 100} ${Object.entries(r.paid).map(([k, v]) => k + v / 100).sort().join(' ')}`; };
  for (const [text, want] of [['dinner 1200, 100 aur jodo', 'Dinner 1300 n1300'], ['dinner 1200, 100 add karo', 'Dinner 1300 n1300'], ['dinner 1200 paid by Zoya, 100 badha do', 'Dinner 1300 z1300'], ['dinner 1,200, double it', 'Dinner 2400 n2400'], ['dinner 1200, aadha kar do', 'Dinner 600 n600'],
    ['dinner 1200, Deepak paid half', 'Dinner 1200 d600 n600'], ['dinner 1200, half of it was paid by Deepak', 'Dinner 1200 d600 n600'], ['dinner 1200, aadha Deepak ne diya', 'Dinner 1200 d600 n600'], ['double room 1200', 'Double room 1200 n1200']]) assert.equal(read(text), want, text);
  assert.equal(parseExpense('100 add karo', { ...c, base: 1200 }).amount, 130000);
});
t('two phones with the same stamp: a removal, the budget and the name end the same on both, and nothing is redrawn twice', () => {
  const g = (more, meta) => cleanGroup({ name: 'Trip', nameAt: 1, members: ['a', 'b', 'p'], people: {}, expenses: {}, ...more, meta });
  const out = g({}, { removed: ['p'], gone: { p: 50 }, at: 50 }), back = g({}, { removed: [], gone: { p: -50 }, at: 50 });
  for (const m of [mergeGroup(out, back), mergeGroup(back, out)]) assert.deepEqual([m.meta.removed, m.meta.gone.p], [['p'], 50]);
  const phone = (budget, name) => {
    const st = Store.state; st.me = 'a'; st.people = Object.fromEntries(['a', 'b', 'p'].map((id) => [id, { id, name: id, updatedAt: 1 }]));
    st.groups.tie = { id: 'tie', name, nameAt: 50, members: ['a', 'b', 'p'], createdAt: 1, budget, metaAt: 50, live: { key: 'k', map: {}, admin: true } };
    return cleanGroup(SyncM.payload('tie'));
  };
  const server = mergeGroup(phone(700, 'Goa'), phone(900, 'Diu')), seen = [];
  for (const [b, n] of [[700, 'Goa'], [900, 'Diu']]) { phone(b, n); SyncM.apply('tie', structuredClone(server)); seen.push(`${Store.state.groups.tie.budget} ${Store.state.groups.tie.name}`); assert.equal(SyncM.apply('tie', structuredClone(server)), 0); }
  assert.equal(seen[0], seen[1]);
});

{
  const B = await import('../js/backup.js'), copy = (x) => JSON.parse(JSON.stringify(x)), exp = (amount) => ({ id: 'e', gid: 'g', desc: 'Dinner', amount, paid: { me: amount }, owed: { me: amount }, split: { mode: 'equal', parts: { me: 1 } }, createdAt: 1, updatedAt: 50 });
  const phone = (amount, name, budget, p) => ({ me: 'me', settings: {}, people: { me: { id: 'me', name: 'Me', updatedAt: 1 }, p: { id: 'p', name: p, updatedAt: 50 } }, expenses: { e: exp(amount) }, groups: { g: { id: 'g', name, nameAt: 50, budget, metaAt: 50, members: ['me', 'p'], createdAt: 1 } }, comments: {}, history: {} });
  t('account: two phones changed the same things with the same stamp, and both end with the same', () => {
    for (const [a, b] of [[phone(900, 'Goa', 7, 'Asha'), phone(400, 'Diu', 9, 'Ravi')], [phone(400, 'Goa', 9, 'Ravi'), phone(900, 'Diu', 7, 'Asha')]]) {
      const x = B.mergeState(copy(a), copy(b)), y = B.mergeState(copy(b), copy(a));
      assert.deepEqual(x.expenses, y.expenses); assert.deepEqual(x.groups, y.groups); assert.deepEqual(x.people, y.people);
    }
  });
  t('windows: a rename, a budget and a removal made in two windows at once are all kept', () => {
    const base = phone(900, 'Goa', 7, 'Asha'), one = copy(base), two = copy(base);
    Object.assign(one.groups.g, { name: 'Diu', nameAt: 60, budget: 9, metaAt: 61 }); Object.assign(two.groups.g, { removed: ['p'], gone: { p: 70 }, metaAt: 70, updatedAt: 70 });
    for (const [m, o] of [[one, two], [two, one]]) { const g = B.absorb(copy(m), copy(base), copy(o)).groups.g; assert.deepEqual([g.name, g.budget, g.removed, g.metaAt], ['Diu', 9, ['p'], 70]); }
  });
}

t('removing somebody later, without having seen it, does not undo a budget', async () => {
  const { mergeState } = await import('../js/backup.js'), meta = (m) => cleanGroup({ name: 'T', nameAt: 1, members: ['a', 'p'], people: {}, expenses: {}, meta: { removed: [], ...m } });
  const budget = meta({ budget: 900, at: 60, setAt: 60 }), gone = meta({ removed: ['p'], gone: { p: 70 }, at: 70, setAt: 5 });
  for (const m of [mergeGroup(budget, gone), mergeGroup(gone, budget)]) assert.deepEqual([m.meta.budget, m.meta.removed, m.meta.at, m.meta.setAt], [900, ['p'], 70, 60]);
  // A phone with an older app sends the same settings back, with the newest time and no `setAt`: nobody changed them.
  const both = mergeGroup(budget, gone), { setAt, ...echo } = both.meta; assert.equal(mergeGroup(both, meta(echo)).meta.setAt, 60);
  assert.equal(mergeGroup(both, meta({ ...echo, budget: 400, at: 80 })).meta.budget, 400);
  const st = Store.state; st.me = 'a'; st.people = Object.fromEntries(['a', 'p'].map((id) => [id, { id, name: id, updatedAt: 1 }]));
  st.groups.set = { id: 'set', name: 'T', members: ['a', 'p'], createdAt: 1, budget: 300, metaAt: 5, live: { key: 'k', map: {}, admin: true } };
  const before = structuredClone(st.groups.set); Store.removeMember('set', 'p'); assert.equal(st.groups.set.setAt, 5);
  SyncM.apply('set', budget); assert.deepEqual([st.groups.set.budget, st.groups.set.removed], [900, ['p']]);
  // The same between two phones of one account.
  const acct = (g) => ({ me: 'a', settings: {}, people: {}, expenses: {}, comments: {}, history: {}, groups: { set: g } }), A = { ...before, budget: 900, metaAt: 60, setAt: 60 }, B = { ...before, removed: ['p'], gone: { p: 70 }, metaAt: 70, setAt: 5 };
  for (const [x, y] of [[A, B], [B, A]]) { const g = mergeState(acct(x), acct(y)).groups.set; assert.deepEqual([g.budget, g.removed], [900, ['p']]); }
});

// ---------- flights and stays ----------
const { readTravel, comingUp, nightsOf, allDates } = await import('../js/travel.js');
t('a rupee sign in a picture is told from a digit by its shape', () => {
  const draw = (rows) => { const H = rows.length * 4, W = rows[0].length * 3, px = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) px[(y * W + x) * 4] = rows[y >> 2][x / 3 | 0] === '#' ? 40 : 235; return [px, W, H, 235]; };
  assert.equal(isRupee(...draw(['#######', '    ## ', '#######', '    ## ', '#####  ', ' ##    ', '  ##   ', '   ##  '])), true);
  for (const digit of [['#######', '     # ', '    #  ', '   #   ', '  #    ', '  #    ', '  #    ', '  #    '], [' ##### ', '#     #', '      #', '  #### ', '      #', '      #', '#     #', ' ##### '], [' ##### ', '#     #', '      #', '     # ', '   ##  ', '  #    ', ' #     ', '#######']]) assert.equal(isRupee(...draw(digit)), false);
});
t('a PDF word cut by its font is one word, and a picture\'s "Al 865" is Air India', () => {
  const at = (str, x, width) => ({ str, width, transform: [1, 0, 0, 1, x, 700] });
  assert.equal(pdfLines([at('Con', 10, 18), at('fi', 28.1, 6), at('rmation', 34.2, 40), at('code', 78, 20)]), 'Confirmation code');
  assert.equal(readTravel('PNR: 6XKQ2M\nAl 865 DEL - BOM 22 JAN 2027\nDep 10:15 Arr 12:30', new Date(2027, 0, 1).getTime()).trip.legs[0].no, 'AI 865');
  assert.deepEqual(parseReceipt('2 Kings Beer 400\n1 Veg Rice 220\n2 Soda 160\nAVAL 780').total, 78000);
});
t('a ticket shows when it leaves, not when the bag drop closes, boarding starts or the plane lands', () => {
  const now = new Date(2027, 0, 1, 10).getTime(), dep = (text) => readTravel(text, now).trip.legs.map((l) => { const d = new Date(l.dep); return `${l.from} ${d.getDate()}/${d.getMonth() + 1} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; });
  const row = (day, a, b, no, times) => `${day}\nFrom (Terminal) To (Terminal) Flight No. Check-in/Bag drop closes Departs Arrives\n${a} ${b} ${no} (A320) ${times}\n`;
  assert.deepEqual(dep('IndiGo\nPNR: WXYZ9K\n' + row('Fri, 22 Jan 27', 'Hyderabad', 'Goa', '6E 712', '09:10 hrs 10:10 hrs 11:30 hrs') + row('Mon, 25 Jan 27', 'Goa', 'Hyderabad', '6E 845', '18:40 hrs 19:40 hrs 21:00 hrs')), ['HYD 22/1 10:10', 'GOI 25/1 19:40']);
  assert.deepEqual(dep('BOARDING PASS\nBLR to GOI\nQP1391 16 JAN 2027\nGATE 12 BOARDING 13:35\nDEPARTURE 14:20\nPNR ABC1DE'), ['BLR 16/1 14:20']);
  assert.deepEqual(dep('PNR: PLM4TX\nLKO 08:10 Mon, 18 Jan 2027\nBOM 10:25\nIndiGo 6E 5213\nBOM 12:30 Mon, 18 Jan 2027\nGOI 13:45\nIndiGo 6E 344'), ['LKO 18/1 8:10', 'BOM 18/1 12:30']);
  { const l = readTravel('IntrCity\nPune - Goa\nBoarding: Wakad Bridge, 21:45, Fri 22 Jan 2027\nDropping: Mapusa 07:30\nBus ticket for 2', now).trip.legs[0]; assert.equal(new Date(l.dep).getHours(), 21); }
  assert.deepEqual(dep('PNR: 6XKQ2M\nAI 865 DEL - BOM 22 JAN 2027\nDep 10:15 Arr 12:30\nAI 628 BOM - DEL 25 JAN 2027\nDep 20:00 Arr 22:10'), ['DEL 22/1 10:15', 'BOM 25/1 20:00']);
});
t('a stay booking with its dates above the words check-in is read', () => {
  const now = new Date(2027, 0, 1, 10).getTime(), r = readTravel('OYO\nBooking ID: ABCD1234\nOYO Flagship 812 Calangute\nFri, 15 Jan - Sun, 17 Jan\n2 Nights, 1 Room\nCheck-in 12 PM Check-out 11 AM\nAmount to be paid at hotel ₹3,298', now);
  assert.deepEqual([r.desc, new Date(r.trip.in).getDate(), new Date(r.trip.out).getDate(), r.total], ['OYO Flagship 812 Calangute', 15, 17, 329800]);
  assert.equal(readTravel('Casa Anjuna\nCheck-in 15 January\nCheck-out 18 January\nPrice 1 room ₹ 12,600\nPrice (for 2 guests) ₹ 14,112', now).total, 1411200);
});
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
  t('family: one share whoever is named, and the one who paid stays the payer', () => {
    // Namit and Himi are one family, Deepak and Himani another.
    const P = [{ id: 'n', name: 'Namit' }, { id: 'h', name: 'Himi' }, { id: 'd', name: 'Deepak' }, { id: 'k', name: 'Himani' }], F = { h: 'n', k: 'd' };
    const read = (text, me = 'n') => { const r = parseExpense(text, { people: P.map((p) => (p.id === me ? { ...p, aliases: ['me'] } : p)), members: ['n', 'h', 'd', 'k'], me, unit: (id) => F[id] || id, weights: {} }); return [r.kind || 'expense', r.paid, computeOwed(r.amount, r.split)]; };
    for (const me of ['n', 'h', 'd', 'k']) {
      assert.deepEqual(read('dinner 1000 split with everyone', me), ['expense', { [me]: 100000 }, { n: 50000, d: 50000 }], me);
      assert.deepEqual(read('Himi paid 800 for lunch', me), ['expense', { h: 80000 }, { n: 40000, d: 40000 }], me);
      assert.deepEqual(read('pizza 900 paid by Himani split between Namit, Himi, Deepak and Himani', me)[2], { n: 45000, d: 45000 }, me);
      assert.deepEqual(read('lunch 1000, Himani had 300, rest everyone', me)[2], { d: 30000, n: 70000 }, me);
    }
    for (const [text, paid, owed] of [["dinner 900, my family 300, Deepak's family 600", { n: 90000 }, { n: 30000, d: 60000 }], ['dinner 900, meri family ka 300 baaki Deepak ki family ka', { n: 90000 }, { n: 30000, d: 60000 }], ["Deepak's family owes me 500", { n: 50000 }, { d: 50000 }],
      ['boat 900 both families', { n: 90000 }, { n: 45000, d: 45000 }], ["dinner 900 split between our family and Deepak's family", { n: 90000 }, { n: 45000, d: 45000 }], ['Deepak ki family ne 900 diye dinner ke', { d: 90000 }, { n: 45000, d: 45000 }], ['family pack ice cream 300 Deepak paid', { d: 30000 }, { n: 15000, d: 15000 }]]) assert.deepEqual(read(text).slice(1), [paid, owed], text);
    assert.deepEqual(read('cab 400 for me and Deepak', 'h')[2], { n: 20000, d: 20000 });
    assert.deepEqual(read('Himani gave Himi 500'), ['settle', { k: 50000 }, { h: 50000 }]);
  });
  t('family: any phones of two couples give one balance, and random histories add up to zero', () => {
    let seed = 7; const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n, all = ['n', 'h', 'd', 'k', 'z'], F = { h: 'n', k: 'd' }, f = (id) => F[id] || id;
    for (let i = 0; i < 300; i++) {
      const list = Array.from({ length: 12 }, () => { const amount = 1 + rnd(99999), parts = Object.fromEntries(all.filter(() => rnd(3)).map((id) => [id, 1 + rnd(2)])); return { paid: allocate(amount, { [all[rnd(5)]]: 1, [all[rnd(5)]]: 2 }), owed: computeOwed(amount, { mode: 'equal', parts: Object.keys(parts).length ? parts : { n: 1 } }) }; });
      const raw = balances(list), one = list.map((e) => foldExp(e, f)), b = balances(one);
      assert.equal(sumVals(raw), 0); assert.equal(sumVals(b), 0); // an older phone, which knows no families, adds up too
      for (const id of ['n', 'd', 'z']) assert.equal(b[id] || 0, all.filter((x) => f(x) === id).reduce((s, x) => s + (raw[x] || 0), 0));
      assert.ok(simplify(b).every((x) => x.from !== x.to && !(x.from in F) && !(x.to in F)));
      for (const id of ['n', 'd', 'z']) assert.equal(sumVals(pairwise(one, id)), b[id] || 0);
    }
  });
  t('family: sync keeps it, checks it, and an older phone cannot wipe it', () => {
    const g = (meta) => cleanGroup({ name: 'G', members: ['a', 'b', 'c', 'd'], people: {}, expenses: {}, meta });
    const mine = g({ at: 1, setAt: 1, families: { a: 'b', b: 'c', d: 'd', x: 'a', c: 'nobody', __proto__: 'a' } });
    assert.deepEqual(mine.meta.families, { b: 'c' }); // one level, members only
    assert.deepEqual(mergeGroup(mine, g({ at: 5, setAt: 5, budget: 100 })).meta.families, { b: 'c' });
    assert.deepEqual(mergeGroup(mine, g({ at: 5, setAt: 5, families: {} })).meta.families, {});
    assert.equal(g({ at: 1 }).meta.families, undefined);
    assert.notEqual(settingsText(mine.meta), settingsText(g({ at: 1, setAt: 1, families: {} }).meta, mine.meta));
  });
  t('family: only an admin makes one, a member may ask, and may edit the entries of their own family', () => {
    const e = (id, by, updatedAt = 1, desc = 'x') => ({ id, desc, amount: 100, date: 1, paid: { [by]: 100 }, owed: { n: 50, d: 50 }, split: { mode: 'equal', parts: { n: 1, d: 1 } }, by, createdAt: 1, updatedAt });
    const at = (families, expenses, setAt = 1) => cleanGroup({ name: 'G', members: ['n', 'h', 'd', 'k'], people: {}, expenses, meta: { at: setAt, setAt, families } });
    const stored = at({ h: 'n' }, { a: e('a', 'n'), b: e('b', 'd') }), himi = { pid: 'h', admin: false }, k = { pid: 'k', admin: false };
    const r = guard(stored, at({ h: 'n', k: 'n' }, { a: e('a', 'n', 9, 'new'), b: e('b', 'd', 9, 'new') }, 99), himi);
    assert.deepEqual(r.denied, ['b']); assert.equal(r.inc.expenses.a.desc, 'new');
    const m = mergeGroup(stored, r.inc); assert.deepEqual(m.meta.families, { h: 'n' }); assert.equal(m.expenses.b.desc, 'x');
    const forged = guard(stored, at({ h: 'n', k: 'n' }, { a: e('a', 'n', 9, 'new') }, 99), k); // the map in the message counts for nothing
    assert.deepEqual(forged.denied, ['a']); assert.deepEqual(mergeGroup(stored, forged.inc).meta.families, { h: 'n' });
    let acc = admit(admit(null, 'D1', 'n', true), 'D2', 'k', false);
    assert.deepEqual(familyAsks(askFamily(acc, 'D2', 'd', stored)), { k: 'd' });
    for (const bad of ['k', 'nobody']) assert.deepEqual(familyAsks(askFamily(acc, 'D2', bad, stored)), {});
    acc = askFamily(acc, 'D2', 'd', stored);
    assert.deepEqual(familyAsks(applyRoleOps(acc, { asked: ['k'] }, { pid: 'k', admin: false })), { k: 'd' });
    assert.deepEqual(familyAsks(applyRoleOps(acc, { asked: ['k'] }, { pid: 'n', admin: true })), {});
    assert.deepEqual(guard(stored, at({ h: 'n' }, { a: e('a', 'n', 9, 'new') }), k).denied, ['a']); // asking gives no rights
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
  t('repeat: the share of someone who left goes to their family, and only without one to the others', () => {
    const fam = { members: ['a', 'b', 'c', 'd'], families: { d: 'c' }, removed: ['c'], gone: { c: 100 } };
    assert.deepEqual(repeatMoney(e(), 100, fam).owed, { a: 5001, b: 2500, d: 2500 });
    assert.deepEqual(repeatMoney(e(), 100, { ...fam, families: { c: 'd' } }).owed, { a: 5001, b: 2500, d: 2500 });
    assert.deepEqual(repeatMoney(e(), 100, { ...fam, families: { c: 'b' } }).owed, { a: 5001, b: 5000 });
    assert.equal(repeatMoney(e(), 100, { ...fam, removed: ['c', 'd'], gone: { c: 100, d: 100 } }).owed.d, undefined);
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
  t('an amount with commas is read whole, wherever it stands', () => {
    const wrong = [];
    for (const [n, want] of [['1,800', 1800], ['12,000', 12000], ['12,500', 12500], ['1,24,500', 124500], ['1,250.50', 1250.5], ['10,00,000', 1000000]]) for (const s of [`dinner ${n}`, `dinner ₹${n}`, `dinner Rs. ${n}`, `${n} dinner`, `dinner ${n} rupees`, `dinner ${n}.`, `dinner ${n}, paid by Rahul`, `dinner ${n} with Priya`, `dinner 900, actually ${n}`, `dinner 900, no ${n}`]) {
      const got = parseExpense(s, { people, members: all, me: 'me' }).amount / 100; if (got !== want) wrong.push(`${s}: ${got}`);
    }
    assert.deepEqual(wrong, []);
  });
  // The replays below write each sentence in many ways. A run tries three of them per sentence, in turn, so all
  // ways are covered; FULL=1 tries every way on every sentence. Do that after changing js/parse.js.
  const some = (ways, i) => (process.env.FULL ? ways : [0, 1, 2].map((k) => ways[(i + k * Math.ceil(ways.length / 3)) % ways.length]).filter((w, k, a) => a.indexOf(w) === k));
  // Each sentence of the four lists again, with its amounts written the other ways phones and people write them.
  t('an amount reads the same however it is written: commas, ₹, Rs., .00, /-, rupees, k, "5 hundred"', () => {
    const read = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8').split('\n').filter((l) => l && l[0] !== '#').map((l) => l.split('|')[0].trim());
    const list = [...new Set(['sentences.txt', 'several-sentences.txt', 'paybacks.txt', 'names.txt'].flatMap(read))], c = { people, members: all, me: 'me' }, local = (n) => n.toLocaleString('en-IN');
    const num = /(^|[^\d.,:/-])(\d{3,7})(?![\d.,:/%-]|\p{L}|\s*(?:hundred|thousand|k(?!\p{L})|lakh|lac|crore|sau|hazaa?r))/gu, sorted = (o) => JSON.stringify(Object.entries(o || {}).sort());
    const forms = [local, (n) => '₹' + n, (n) => 'Rs. ' + local(n), (n) => n + '.00', (n) => local(n) + '/-', (n) => n + ' rupees', (n) => n >= 1000 && n < 1e5 && (n % 1000 === 0 || n % 1000 > 99) && `${Math.floor(n / 1000)} thousand${n % 1000 ? ' ' + (n % 1000) : ''}`, (n) => n >= 1000 && n % 100 === 0 && n < 1e5 && n / 1000 + 'k', (n) => n < 1000 && n % 100 === 0 && n / 100 + ' hundred'];
    const out = (s) => splitExpenses(s, c).map((x) => { const d = parseExpense(x, c); return [d.kind, d.amount, sorted(d.paid), sorted(d.split.parts)].join(); }).join(' ; '), wrong = [];
    for (const [i, s] of list.entries()) { const want = out(s); for (const f of some(forms, i)) { const other = s.replace(num, (m, before, n) => before + (f(+n) || n)); if (other !== s && out(other) !== want) wrong.push(other); } }
    assert.deepEqual(wrong, []);
  });
  t('a friend is the same friend as "rahul", "Rahul ji", "Rahul bhai" or "Rahul Mehta", also when saved that way', () => {
    const list = [...new Set(['sentences.txt', 'several-sentences.txt', 'paybacks.txt', 'names.txt'].flatMap((f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8').split('\n').filter((l) => l && l[0] !== '#').map((l) => l.split('|')[0].trim())))].filter((s) => /Deepak|Priya|Rahul/.test(s));
    const after = (words) => (n) => `${n} ${words[n]}`, bhai = after({ Deepak: 'bhai', Priya: 'didi', Rahul: 'bhai' }), full = after({ Deepak: 'Verma', Priya: 'Nair', Rahul: 'Mehta' }), as = (x) => x, sorted = (o) => JSON.stringify(Object.entries(o || {}).sort());
    const group = (f) => ({ people: people.map((p) => ({ ...p, name: p.id === 'me' ? p.name : f(p.name) })), members: all, me: 'me' }), wrong = [];
    const out = (s, c) => splitExpenses(s, c).map((x) => { const d = parseExpense(x, c); return [d.kind, d.amount, sorted(d.paid), sorted(d.split.parts), d.newNames.length].join(); }).join(' ; ');
    const plain = group(as), ways = [[(n) => n.toLowerCase(), as], [(n) => n + ' ji', as], [bhai, as], [as, bhai], [full, full], [as, full]].map(([said, saved]) => [said, group(saved)]);
    for (const [i, s] of list.entries()) { const want = out(s, plain); for (const [said, c] of some(ways, i)) { const other = s.replace(/\b(Deepak|Priya|Rahul)\b(?!['’]|\s+(?:ji|bhai|bhaiya|didi|Mehta|Jain)\b)/g, said); if (out(other, c) !== want) wrong.push(other); } }
    assert.deepEqual(wrong, []);
    const two = group(as); two.people[3].name = 'Rahul Mehta'; two.people.push({ id: 'jai', name: 'Rahul Jain' }); two.members = [...all, 'jai'];
    assert.deepEqual(Object.keys(parseExpense('dinner 1500 without Rahul Jain', two).split.parts).sort(), ['dee', 'me', 'pri', 'rah']);
  });
  t('talk around an expense changes nothing: "okay so ...", "add an expense of ...", "... likh do", "... thanks"', () => {
    const c = { people, members: all, me: 'me' }, sorted = (o) => JSON.stringify(Object.entries(o || {}).sort()), wrong = [];
    const list = [...new Set(['sentences.txt', 'several-sentences.txt', 'paybacks.txt', 'names.txt'].flatMap((f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8').split('\n').filter((l) => l && l[0] !== '#').map((l) => l.split('|')[0].trim())))];
    const out = (s) => splitExpenses(s, c).map((x) => { const d = parseExpense(x, c); return [d.kind, d.amount, sorted(d.paid), sorted(d.split.parts), d.newNames.length, d.desc.toLowerCase(), d.category].join(); }).join(' ; ');
    const talk = [...['okay so ', 'um ', 'hey ', 'please note ', 'likho ', 'acha ', 'arre yaar ', 'suno bhai ', 'add an expense of ', 'ek kharcha likho '].map((w) => (s) => w + s), ...[' please', ' okay', ' thank you', ' theek hai', ' likh do', " that's it"].map((w) => (s) => s + w)];
    for (const [i, s] of list.entries()) { const want = out(s); for (const f of some(talk, i)) if (out(f(s)) !== want) wrong.push(f(s)); }
    assert.deepEqual(wrong, []);
    const who = (s) => { const d = parseExpense(s, c); return [d.amount / 100, d.desc, Object.keys(d.paid).join(), d.newNames.map((n) => n.name).join()].join(' | '); };
    assert.deepEqual(['add dinner 500', 'add Amit to dinner 500', 'cab 300 paid by bhai', 'add 3 plates momo 80 each'].map(who), ['500 | Dinner | me | ', '500 | Dinner | me | Amit', '300 | Cab | new:bhai | Bhai', '240 | Plates momo | me | ']);
  });
  t('a full stop the phone adds changes nothing: at the end, or at a pause before the amount', () => {
    const c = { people, members: all, me: 'me' }, sorted = (o) => JSON.stringify(Object.entries(o || {}).sort()), wrong = [];
    const list = [...new Set(['sentences.txt', 'several-sentences.txt', 'paybacks.txt', 'names.txt'].flatMap((f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8').split('\n').filter((l) => l && l[0] !== '#').map((l) => l.split('|')[0].trim())))];
    const out = (s) => splitExpenses(s, c).map((x) => { const d = parseExpense(x, c); return [d.kind, d.amount, sorted(d.paid), sorted(d.split.parts), d.newNames.length].join(); }).join(' ; ');
    for (const s of list) if (out(s + '.') !== out(s)) wrong.push(s + '.');
    for (const [cut, plain] of [['Scooty rent 800 paid. By Rahul', 'Scooty rent 800 paid by Rahul'], ['Deepak. Booked the cab for 1500', 'Deepak booked the cab for 1500'], ['mere bina dinner 900 rahul. Ne diya', 'mere bina dinner 900 rahul ne diya'], ['Rahul. Ko chhodke dinner 1800', 'Rahul ko chhodke dinner 1800'], ['twenty. Five hundred for the boat paid by Rahul', 'twenty five hundred for the boat paid by Rahul']]) if (out(cut) !== out(plain)) wrong.push(cut);
    assert.deepEqual(wrong, []);
    // A stop between two whole expenses still parts them.
    assert.deepEqual(['Dinner 1200. Cab 300 paid by Rahul.', 'Petrol 900. And toll 85.', 'Cab 300. Rahul paid.'].map((s) => splitExpenses(s, c).length), [2, 2, 1]);
  });
  t('two sentences with a full stop between them are two expenses, and no wording can stop the reader', () => {
    const c = { people, members: all, me: 'me' };
    const got = (s) => splitExpenses(s, c).map((x) => { const d = parseExpense(x, c); return `${d.amount / 100} ${d.desc} ${Object.keys(d.paid)}`; });
    const id = (n) => people.find((p) => p.name.startsWith(n)).id;
    assert.deepEqual(got('Ola 230. The dinner was 1800 paid by Rahul'), ['230 Ola me', `1800 Dinner ${id('Rahul')}`]);
    assert.deepEqual(got('Rahul paid 500 for cab. Priya paid 900 for lunch.'), [`500 Cab ${id('Rahul')}`, `900 Lunch ${id('Priya')}`]);
    assert.deepEqual(got('Petrol 500. Deepak ne dalwaya phir toll 90 maine diya'), [`500 Petrol ${id('Deepak')}`, '90 Toll me']);
    // "for Rahul" does not make Rahul the payer of the next amount.
    assert.deepEqual(Object.keys(parseExpense('beach towel 500 Priya only, gave 200 tip to driver', c).paid), ['me']);
    const list = readFileSync(new URL('./sentences.txt', import.meta.url), 'utf8').split('\n').filter((l) => l && l[0] !== '#').map((l) => l.split('|')[0].trim()), broke = [];
    list.forEach((s, i) => { for (const [k, sep] of [[37, '. '], [211, ' '], [400, ', '], [555, ' and ']]) { const t2 = s + sep + list[(i + k) % list.length]; try { splitExpenses(t2, c); } catch { broke.push(t2); } } });
    assert.deepEqual(broke, []);
  });
  t('an amount that was heard but not used is reported, and never on a sentence that was read right', () => {
    const c = { people, members: all, me: 'me' }, un = (s) => parseExpense(s, c).unused;
    assert.deepEqual(['dinner was around 2400 I think, Rahul paid. chips 75 90', 'dinner 1200, make it 1500', 'dinner 1200, actually 1500', '3 beers 180 each', 'dinner 2000 plus 10% tip', 'cab 2000 on 28 december', 'Rahul paid 500 and Priya paid 700 for lunch', 'dinner 1200 split by 3'].map(un), [[75, 90], [], [], [], [], [], [], []]);
    const list = [...new Set(['sentences.txt', 'several-sentences.txt', 'paybacks.txt', 'names.txt'].flatMap((f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8').split('\n').filter((l) => l && l[0] !== '#').map((l) => l.split('|')[0].trim())))];
    const loud = list.filter((s) => splitExpenses(s, c).some((x) => un(x).length));
    assert.deepEqual(loud, []);
  });
  t('how many there were is not the amount: "2 tickets 900", "900 for 3 beers", "cab 5 km 300"', () => {
    const c = { people, members: all, me: 'me' }, got = (s) => splitExpenses(s, c).map((x) => { const d = parseExpense(x, c); return `${d.amount / 100} ${d.desc}`; }).join(', ');
    const wrong = [];
    for (const what of ['tickets', 'beers', 'chai', 'samose', 'plates momo', 'kg fish', 'packets chips', 'rooms', 'bottles']) for (const n of [2, 6, 'two', 'teen']) {
      for (const s of [`got ${n} ${what} 900 from Rahul`, `${n} ${what} 900`, `${n} ${what} for 900`, `Rahul paid 900 for ${n} ${what}`, `${n} ${what} liye 900 ke`, `I ordered ${n} ${what}, it was 900`, `${n} ${what} came to 900 Priya paid`]) if (!/^900 [^,]*$/.test(got(s))) wrong.push(`${s} => ${got(s)}`);
    }
    assert.deepEqual(wrong, []);
    const say = { '3 beers 540 and 2 pizzas 900': '540 Beers, 900 Pizzas', '3 beers 180 each': '540 Beers', 'cab 5 km 300': '300 Cab', 'auto 8 baje 120': '120 Auto', '2 nights 6000': '6000 Nights', '5 star hotel 6000': '6000 Star hotel',
      'tea 10 coffee 120': '10 Tea, 120 Coffee', '10 chai 20 samose': '10 Chai, 20 Samose', 'dinner 1200 split 3 ways': '1200 Dinner', 'bill 2400 for 3 pizzas and 2 beers': '2400 Pizzas beers' };
    for (const [s, want] of Object.entries(say)) assert.equal(got(s), want, s);
  });
  t('a calendar date is a date, never the amount: "12 december dinner 900", "3 days ago", "12/12"', () => {
    const now = new Date(2026, 11, 31, 20).getTime(), c = { people, members: all, me: 'me', now }, day = (d) => { const x = new Date(d); return `${x.getDate()}/${x.getMonth() + 1}/${x.getFullYear()}`; };
    const got = (s) => splitExpenses(s, c).map((x) => { const d = parseExpense(x, c); return `${d.amount / 100} ${d.desc} ${day(d.date)}`; }).join(', '), wrong = [];
    const dates = { '12 december': '12/12/2026', 'dec 12th': '12/12/2026', '12th of december': '12/12/2026', 'twelve december': '12/12/2026', '28 nov': '28/11/2026', '12/12': '12/12/2026', '28/11/2026': '28/11/2026', '12 december 2025': '12/12/2025', '12 तारीख': '12/12/2026', '3 days ago': '28/12/2026', 'do din pehle': '29/12/2026', 'a week ago': '24/12/2026', '5 january': '5/1/2027', yesterday: '30/12/2026', aaj: '31/12/2026' };
    for (const [d, want] of Object.entries(dates)) for (const s of [`${d} dinner 900`, `on ${d} dinner 900`, `${d} ko dinner 900`, `dinner 900 on ${d}`, `dinner on ${d} 900 paid by Rahul`, `${d} ka dinner 900 Rahul ne diya`]) if (got(s) !== `900 Dinner ${want}`) wrong.push(`${s} => ${got(s)}`);
    assert.deepEqual(wrong, []);
    const say = { '12 december lunch 500 and cab 300': '500 Lunch 12/12/2026, 300 Cab 12/12/2026', '12 december dinner 900 and 13 december cab 300': '900 Dinner 12/12/2026, 300 Cab 13/12/2026', 'dinner 900, 12 december nahi 13 december': '900 Dinner 13/12/2026',
      'split 50/50 dinner 900': '900 Dinner 31/12/2026', 'dinner 900 1/2 Rahul': '900 Dinner 31/12/2026', 'rent for march 12000': '12000 Rent march 31/12/2026' };
    for (const [s, want] of Object.entries(say)) assert.equal(got(s), want, s);
    assert.equal(parseExpense('12 december dinner 900', c).slots.when, 'ok');
  });
  t('a number that names a place, a time or people is not the amount: "room 28 dinner 900", "at 8:30 pm", "3 of us"', () => {
    const c = { people, members: all, me: 'me' }, got = (s) => splitExpenses(s, c).map((x) => { const d = parseExpense(x, c); return `${d.amount / 100} ${d.desc} ${Object.keys(d.split.parts).length}`; }).join(', '), wrong = [], n = all.length;
    for (const x of ['room 28', 'room no 204', 'gate 2', 'table 5', 'seat 14', 'platform 12', 'sector 62', 'at 8 pm', '8:30 pm', 'at 8.30', "8 o'clock", 'raat 9 baje', '50 km', '30 minutes', '500 ml', '2nd', 'size 9', '2 adults 1 kid'])
      for (const s of [`${x} dinner 900`, `dinner ${x} 900`, `dinner 900 ${x}`, `Rahul paid 900 for dinner ${x}`]) if (!new RegExp(`^900 [^,]*${n}$`).test(got(s))) wrong.push(`${s} => ${got(s)}`);
    assert.deepEqual(wrong, []);
    const say = { 'room 500': `500 Room ${n}`, 'room 1500 dinner 900': `1500 Room ${n}, 900 Dinner ${n}`, 'bus 40 train 90': `40 Bus ${n}, 90 Train ${n}`, '3 of us had dinner 1500': '1500 Dinner 3', '3 of us had dinner 1500 and cab 300': `1500 Dinner 3, 300 Cab ${n}`, 'Rahul paid 900 for dinner for 3': '900 Dinner 3' };
    for (const [s, want] of Object.entries(say)) assert.equal(got(s), want, s);
  });
  t('two expenses joined by "and": each keeps its amount, its tip and its people', () => {
    const c = { people, members: all, me: 'me' }, id = (n) => people.find((p) => p.name.startsWith(n)).id;
    const one = (x) => { const d = parseExpense(x, c); return `${d.amount / 100} ${d.desc} ${Object.keys(d.paid)}`; }, got = (s) => splitExpenses(s, c).map(one);
    assert.deepEqual(got('chai 80 and jet ski 1500 paid by Rahul'), ['80 Chai me', `1500 Jet ski ${id('Rahul')}`]);
    assert.deepEqual(got('room rent 9000 and lunch 600 plus 50 tip').map((x) => x.split(' ')[0]), ['9000', '650']);
    assert.deepEqual(got('Deepak booked the cab for 1500 and Rahul and Priya paid 1000 for dinner'), [`1500 Cab ${id('Deepak')}`, `1000 Dinner ${id('Rahul')},${id('Priya')}`]);
    assert.equal(got('lunch 600 and 50 tip').length, 1);
    // Any two of the everyday sentences joined: the share that comes out exactly right must not fall.
    const full = (x) => { const d = parseExpense(x, c); return JSON.stringify([d.kind, d.amount, Object.entries(d.paid).sort(), Object.entries(d.split.parts).sort()]); };
    const list = readFileSync(new URL('./sentences.txt', import.meta.url), 'utf8').split('\n').filter((l) => l && l[0] !== '#').map((l) => l.split('|')[0].trim()).filter((s) => splitExpenses(s, c).length === 1 && parseExpense(s, c).amount && !parseExpense(s, c).newNames.length && !/[.।]\s/.test(s) && !/total|sab|all of/i.test(s));
    const right = list.filter((s, i) => { const o = list[(i + 211) % list.length]; return splitExpenses(`${s} and ${o}`, c).map(full).join() === [s, o].map(full).join(); }).length;
    assert.ok(right / list.length > 0.78, `${right} of ${list.length}`);
  });
  t('a payment said together with an expense is its own payment: "dinner 1200 and Rahul returned 500 to me"', () => {
    const c = { people, members: all, me: 'me' }, full = (x) => { const d = parseExpense(x, c); return JSON.stringify([d.kind, d.amount, Object.entries(d.paid).sort(), Object.entries(d.split.parts).sort()]); };
    const list = ['sentences.txt', 'paybacks.txt'].flatMap((f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8').split('\n').filter((l) => l && l[0] !== '#').map((l) => l.split('|')[0].trim())).filter((s) => { const d = parseExpense(s, c); return d.kind === 'settle' && !d.newNames.length && splitExpenses(s, c).length === 1 && !/usne/i.test(s); });
    assert.ok(list.length > 60, String(list.length));
    const wrong = [];
    for (const p of list) for (const e of ['dinner 1200', 'cab 300 paid by Rahul', 'lunch 600 with Priya']) for (const s of [`${e} and ${p}`, `${p} aur ${e}`, `${e}, ${p}`]) if (splitExpenses(s, c).map(full).sort().join() !== [e, p].map(full).sort().join()) wrong.push(s);
    assert.deepEqual(wrong, []);
    // Money towards the same dinner stays inside it.
    assert.equal(splitExpenses('dinner 1200, Rahul gave 500', c).length, 1);
  });
  t('told as a story: "we stopped for breakfast 640 Deepak paid", "one pizza 450", "Priya\'s medicine 240"', () => {
    const c = { people, members: all, me: 'me' }, n = all.length, id = (x) => (x === 'me' ? 'me' : people.find((p) => p.name.startsWith(x)).id), wrong = [];
    const check = (s, amount, payer, shares) => { const g = splitExpenses(s, c), d = parseExpense(g[0], c), got = [g.length, d.amount / 100, Object.keys(d.paid).join(), Object.values(d.split.parts).filter(Boolean).length, d.newNames.length].join(' '), want = [1, amount, id(payer), shares, 0].join(' '); if (got !== want) wrong.push(`${s} => ${got}, not ${want}`); };
    for (const did of ['stopped for breakfast', 'had dinner', 'took a cab', 'visited the fort', 'watched a movie', 'crossed by ferry']) {
      for (const we of ['we', 'we all', 'all of us']) check(`${we} ${did} 640 Deepak paid`, 640, 'Deepak', n);
      check(`we ${did} 640`, 640, 'me', n); check(`we ${did} and Rahul paid 640`, 640, 'Rahul', n);
    }
    for (const what of ['medicine', 'phone charger', 'train ticket', 'tattoo']) { check(`Priya's ${what} 240`, 240, 'me', 1); check(`Priya ka ${what} 240`, 240, 'me', 1); check(`Priya's ${what} 240 paid by Rahul`, 240, 'Rahul', 1); }
    check("Rahul's birthday dinner 4200 paid by Priya", 4200, 'Priya', n);
    check('one pizza 450', 450, 'me', n); check('one night at the hostel 1800 Priya booked', 1800, 'Priya', n); check('cab one fifty', 150, 'me', n);
    check('we paid 900 for lunch', 900, 'me', n); check('we went diving without Priya 3000 Rahul paid', 3000, 'Rahul', n - 1);
    check("ordered from zomato 640 Deepak's phone", 640, 'Deepak', n); check("shopping 1300 Priya's personal", 1300, 'me', 1);
    assert.deepEqual(wrong, []);
  });
  t('two amounts of two people: "Priya\'s ticket 900 and mine 800" is 1700, each their own', () => {
    const c = { people, members: all, me: 'me' }, id = (x) => (x === 'me' ? 'me' : people.find((p) => p.name.startsWith(x)).id), wrong = [];
    const check = (s, amount, payer, parts) => { const g = splitExpenses(s, c), d = parseExpense(g[0], c), got = JSON.stringify([g.length, d.amount / 100, Object.keys(d.paid), Object.entries(d.split.parts).filter(([, v]) => v).map(([k, v]) => (d.split.mode === 'exact' ? [k, v / 100] : [k])).sort()]), want = JSON.stringify([1, amount, [id(payer)], (parts || all.map((k) => [k])).map(([k, ...v]) => [parts ? id(k) : k, ...v]).sort()]); if (got !== want) wrong.push(`${s} => ${got}, not ${want}`); };
    for (const x of ['ticket', 'lunch', 'room']) {
      const two = [['Priya', 900], ['me', 800]];
      for (const s of [`Priya's ${x} 900 and mine 800`, `Priya's ${x} 900, mine 800`, `Priya's ${x} 900 mine 800`, `my ${x} 800 and Priya's 900`, `Priya's ${x} was 900 and mine was 800`, `Priya ka ${x} 900 aur mera 800`]) check(s, 1700, 'me', two);
      check(`Priya's ${x} 900 and mine 800 paid by Rahul`, 1700, 'Rahul', two);
      check(`Priya's ${x} 900, Rahul's 700 and mine 800`, 2400, 'me', [...two, ['Rahul', 700]]);
      check(`one ${x} 400 each for me and Rahul`, 800, 'me', [['me'], ['Rahul']]);
    }
    // A cost of the trip that carries a friend's name is everyone's.
    check("Rahul's car petrol 1500", 1500, 'me'); check("Priya's mom's gift 900", 900, 'me'); check('Rahul lost the key, 500 fine, he paid', 500, 'Rahul');
    assert.deepEqual(wrong, []);
  });
  t('nights, bottles and gifts: "3 nights stay 1600", "3 nights hotel 1500 per night", "beer 2 bottles 640", "Rahul bought me a coffee 180"', () => {
    const c = { people, members: all, me: 'me' }, id = (x) => (x === 'me' ? 'me' : people.find((p) => p.name.startsWith(x)).id), wrong = [];
    const check = (s, amount, payer, who) => { const g = splitExpenses(s, c), d = parseExpense(g[0], c), got = [g.length, d.amount / 100, Object.keys(d.paid), Object.keys(d.split.parts).filter((k) => d.split.parts[k]).sort()].join(' '), want = [1, amount, id(payer), (who ? [id(who)] : [...all]).sort()].join(' '); if (got !== want) wrong.push(`${s} => ${got}, not ${want}`); };
    for (const x of ['3 nights stay', '2 days scooter', '3 day car rental', 'two days scooter', '4 hours boat', 'beer 2 bottles', 'cold coffee 4 pieces', 'chips two packets']) { check(`${x} 1600`, 1600, 'me'); check(`${x} 1600 paid by Rahul`, 1600, 'Rahul'); }
    for (const [u, p] of [['nights', 'night'], ['hours', 'hour']]) for (const s of [`3 ${u} boat 1500 per ${p}`, `boat 1500 per ${p} for 3 ${u}`, `boat three ${u} 1500 per ${p}`, `boat 1500 a ${p} 3 ${u}`, `boat 3 ${u} at 1500`]) check(s, 4500, 'me');
    check('hotel 1500 per night', 1500, 'me'); check('dinner at 9 1500', 1500, 'me'); check('3 nights 1600 each', 1600 * all.length, 'me');
    check('Rahul bought me a coffee 180', 180, 'Rahul', 'me'); check('I got Rahul a coffee 180', 180, 'me', 'Rahul'); check('Rahul bought Priya lunch 180', 180, 'Rahul', 'Priya'); check('Rahul got us lunch 180', 180, 'Rahul');
    check('spent 1200 on dinner Priya paid', 1200, 'Priya'); check('hotel payment 7000 I did', 7000, 'me'); check('sim recharge 299 Deepak ka', 299, 'me', 'Deepak');
    assert.deepEqual(wrong, []);
  });
  t('prices for each, flight and train numbers, money to a stranger: "3 pizza 300 each", "flight 6E 204 6200", "Rahul transferred 5000 to the hotel"', () => {
    const c = { people, members: all, me: 'me' }, id = (x) => (x === 'me' ? 'me' : people.find((p) => p.name.startsWith(x)).id), wrong = [];
    const check = (s, amount, payer = 'me', out) => { const g = splitExpenses(s, c), d = parseExpense(g[0], c), got = [g.length, d.amount / 100, Object.keys(d.paid), Object.keys(d.split.parts).filter((k) => d.split.parts[k]).sort()].join(' '), want = [1, amount, id(payer), all.filter((k) => !out || k !== id(out)).sort()].join(' '); if (got !== want) wrong.push(`${s} => ${got}, not ${want}`); };
    for (const x of ['pizza', 'thali', 'ticket']) for (const n of [2, 3, 4, 5]) { check(`${n} ${x} 300 each`, 300 * n); check(`${x} 300 x ${n}`, 300 * n); check(`${n} x ${x} 1200`, 1200); check(`${x} x ${n} 1200`, 1200); check(`${n} ${x} 300 each paid by Rahul`, 300 * n, 'Rahul'); }
    for (const s of ['flight 6E 204 6200', 'Indigo 6E 204 ticket 6200', 'flight AI 302 6200', 'train 12951 tickets 6200', 'sunscreen spf 50 6200', '7up and chips 6200', 'petrol 10 litres 6200', 'rice 5 kg 6200']) check(s, 6200);
    assert.deepEqual(splitExpenses('train 12500 and hotel 5000', c).map((x) => parseExpense(x, c).amount), [1250000, 500000]);
    for (const who of ['Rahul', 'Priya']) { check(`${who} transferred 5000 to the hotel`, 5000, who); check(`${who} sent 5000 to the driver`, 5000, who); check(`${who} tipped the waiter 200`, 200, who); }
    check('I transferred 5000 to the hotel', 5000); assert.equal(parseExpense('Rahul sent 500 to Priya', c).kind, 'settle');
    assert.equal(parseExpense('dinner 3 people 300 each', c).amount, 90000);
    check('lunch 1800 for three of us not Priya', 1800, 'me', 'Priya');
    assert.deepEqual(wrong, []);
  });
  t('Hindi numbers from 19 to 99, in both scripts, alone and after a hundred', () => {
    const c = { people, members: all, me: 'me' }, wrong = [], check = (s, n) => { const got = parseExpense(s, c).amount / 100; if (got !== n) wrong.push(`${s} => ${got}, not ${n}`); };
    'unnis bees ikkis bais teis chaubis pachchis chhabbis sattais athais untis tees ikattis battis taintis chautis paintis chhattis saintis adtis untalis chalis iktalis bayalis taintalis chauwalis paintalis chhiyalis saintalis adtalis unchas pachas ikyavan bavan tirpan chauvan pachpan chhappan sattavan atthavan unsath saath iksath basath tirsath chausath painsath chhiyasath sadsath adsath unhattar sattar ikhattar bahattar tihattar chauhattar pachattar chhihattar satattar athattar unasi assi ikyasi bayasi tirasi chaurasi pachasi chhiyasi satasi athasi navasi nabbe ikyanve banve tiranve chauranve pachanve chhiyanve sattanve atthanve ninyanve'.split(' ').forEach((w, i) => { check(`teen sau ${w} ka petrol`, 319 + i); check(`${w} rupaye ki chai`, 19 + i); });
    'उन्नीस बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चौवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उनासी अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे'.split(' ').forEach((w, i) => check(`तीन सौ ${w} का पेट्रोल`, 319 + i));
    for (const [w, n] of [['3 sau 20', 320], ['2 hazaar 500', 2500], ['5 hundred 50', 550], ['paune do sau', 175], ['paune do hazaar', 1750]]) { check(`${w} ka petrol`, n); check(`petrol ${w}`, n); }
    // "saath" is 60 after a hundred and "with" next to a name.
    assert.equal(parseExpense('dinner 900 Rahul ke saath', c).amount, 90000);
    assert.deepEqual(wrong, []);
  });
  t('who paid, said in other ways: "Rahul had already paid 1500", "Rahul is paying", "Rahul paid my entry 200"', () => {
    const c = { people, members: all, me: 'me' }, id = (x) => (x === 'me' ? 'me' : people.find((p) => p.name.startsWith(x)).id), wrong = [];
    const check = (s, amount, payer, who) => { const d = parseExpense(s, c), got = [d.amount / 100, Object.keys(d.paid), Object.keys(d.split.parts).filter((k) => d.split.parts[k]).sort(), d.newNames.length].join(' '), want = [amount, id(payer), (who || all).slice().sort(), 0].join(' '); if (got !== want) wrong.push(`${s} => ${got}, not ${want}`); };
    for (const v of ['had already paid', 'already paid', 'just paid', 'also paid', 'finally paid', 'later paid', 'is paying', 'will be paying', 'ended up paying', 'had to pay']) { check(`Rahul ${v} 1500 for the tickets`, 1500, 'Rahul'); check(`tickets 1500 Rahul ${v}`, 1500, 'Rahul'); }
    check("Rahul's turn, dinner 1900", 1900, 'Rahul');
    for (const x of ['entry', 'lunch', 'phone recharge']) { check(`Rahul paid my ${x} 200`, 200, 'Rahul', ['me']); check(`Rahul ne meri ${x} li 200`, 200, 'Rahul', ['me']); check(`I paid Rahul's ${x} 200`, 200, 'me', [id('Rahul')]); check(`paid 200 for ${x} on behalf of Rahul`, 200, 'me', [id('Rahul')]); }
    const rest = all.filter((k) => k !== id('Rahul')); check('Rahul is vegetarian so chicken 600 without him', 600, 'me', rest); check('between the three of us not counting Rahul 1800 lunch', 1800, 'me', rest);
    assert.equal(parseExpense('Rahul just paid me back 300', c).kind, 'settle');
    assert.deepEqual(wrong, []);
  });
  t('plain sentences: each way to write an amount, with each way to say who paid and who shares', () => {
    const team = [['me', 'Namit'], ['dee', 'Deepak'], ['pri', 'Priya'], ['rah', 'Rahul']].map(([id, name]) => ({ id, name })), c = { people: team, members: team.map((p) => p.id), me: 'me' }, wrong = [];
    const things = ['dinner', 'cab', 'petrol', 'hotel', 'movie tickets', 'boat ride', 'room service', 'car rental', 'medicine', 'phone recharge', 'a pizza', 'water bottles', 'birthday cake'];
    const amounts = [['900', 900], ['1,800', 1800], ['₹450', 450], ['2k', 2000], ['1.5k', 1500], ['12 hundred', 1200], ['two thousand', 2000], ['1 lakh', 100000], ['do hazaar', 2000], ['paanch sau', 500], ['teen sau pachas', 350], ['99', 99], ['450 rupees', 450], ['rs 640', 640], ['1250.50', 1250.5], ['fifteen hundred', 1500], ['five hundred and fifty', 550]];
    const paid = [['#', 'me'], ['# paid by Rahul', 'rah'], ['Rahul paid for #', 'rah'], ['Rahul ne # diya', 'rah'], ['# Priya paid', 'pri'], ['maine # diya', 'me'], ['# by Deepak', 'dee'], ['Deepak covered #', 'dee'], ['# on my card', 'me'], ['spent on #', 'me']];
    const shared = [['', 'dee,me,pri,rah'], [' split equally', 'dee,me,pri,rah'], [' for me and Rahul', 'me,rah'], [' except Deepak', 'me,pri,rah'], [' only for Priya', 'pri'], [' without Rahul', 'dee,me,pri'], [' split between me and Priya', 'me,pri'], [' for Deepak and Priya', 'dee,pri'], [' sab ke liye', 'dee,me,pri,rah'], [' Rahul ko chhodkar', 'dee,me,pri'], [' yesterday', 'dee,me,pri,rah']];
    const orders = [(x, n) => `${x} ${n}`, (x, n) => `${n} ${x}`, (x, n) => `${x} was ${n}`, (x, n) => `${n} for ${x}`];
    let n = 0;
    for (const [said, amount] of amounts) for (const [p, payer] of paid) for (const [how, who] of shared) for (const order of orders) {
      if (++n % (process.env.FULL ? 1 : 7)) continue;
      const s = p.replace('#', order(things[n % things.length], said)) + how, cut = splitExpenses(s, c), d = parseExpense(cut[0], c);
      const got = [cut.length, d.amount / 100, Object.keys(d.paid), Object.keys(d.split.parts).filter((k) => d.split.parts[k]).sort()].join('|');
      if (got !== `1|${amount}|${payer}|${who}`) wrong.push(`${s} => ${got}`);
    }
    assert.deepEqual(wrong, []);
  });
  // "Rahul paid 900 for dinner and 340 for cab": one list, one payer. After a full stop, or with anything else in between, a bare amount is mine.
  const onePayer = (l, sep) => (/\./.test(sep) || !/^Rahul paid \d+ for /.test(l[0]) || !l.slice(1).every((x) => /^\d+ for /.test(x)) ? l : [l[0], ...l.slice(1).map((x) => `Rahul paid ${x}`)]);
  t('two expenses in one breath: each way to say one, next to each way to say the other', () => {
    const team = [['me', 'Namit'], ['dee', 'Deepak'], ['pri', 'Priya'], ['rah', 'Rahul']].map(([id, name]) => ({ id, name })), c = { people: team, members: team.map((p) => p.id), me: 'me' }, wrong = [];
    const ways = ['# N', '# N paid by Rahul', '# N Priya paid', 'Rahul paid N for #', 'Rahul ne # N diya', 'maine # N diya', '# N for me and Rahul', '# N only for Rahul and Deepak', '# N except Deepak', "# N Deepak didn't eat", '# N split between me and Priya', 'N for #', '# N with Priya', '# was N and Rahul paid', 'Rahul and Priya paid N for #', '# N for everyone', 'I paid N for #', '# N Rahul ke liye', '# N each', '# N Rahul ko chhodkar'];
    const one = (x) => { const d = parseExpense(x, c); return JSON.stringify([d.kind, d.amount, Object.entries(d.paid).sort(), Object.entries(d.split.parts).filter(([, v]) => v).sort(), d.newNames.length]); };
    let n = 0;
    for (const a of ways) for (const b of ways) for (const [x, y] of [['dinner', 'cab'], ['petrol', 'lunch'], ['movie tickets', 'medicine']]) for (const s of [' and ', ', ', ' aur ', ' then ', '. ']) {
      if (++n % (process.env.FULL ? 1 : 11)) continue;
      const l = a.replace('#', x).replace('N', 900), r = b.replace('#', y).replace('N', 340), got = splitExpenses(l + s + r, c);
      if (got.map(one).join() !== onePayer([l, r], s).map(one).join()) wrong.push(`${l}${s}${r} => ${got.join(' || ')}`);
    }
    assert.deepEqual(wrong, []);
    // One expense stays one.
    for (const s of ['dinner 900 Rahul and Priya paid', 'dinner 1200, beer 300 Rahul', 'dinner. Rahul paid. 900', 'dinner 900 for me and Rahul and Priya', 'lunch 900. Rahul paid']) assert.equal(splitExpenses(s, c).length, 1, s);
  });
  t('three expenses in one breath, and a correction between two or at the end', () => {
    const team = [['me', 'Namit'], ['dee', 'Deepak'], ['pri', 'Priya'], ['rah', 'Rahul']].map(([id, name]) => ({ id, name })), c = { people: team, members: team.map((p) => p.id), me: 'me' }, wrong = [];
    const ways = ['# N', '# N paid by Rahul', '# N Priya paid', 'Rahul paid N for #', 'Rahul ne # N diya', '# N for me and Rahul', '# N except Deepak', '# N split between me and Priya', 'N for #', '# N Rahul ke liye'], put = (w, x, n) => w.replace('#', x).replace('N', n);
    const one = (x) => { const d = parseExpense(x, c); return JSON.stringify([d.kind, d.amount, Object.entries(d.paid).sort(), Object.entries(d.split.parts).filter(([, v]) => v).sort(), d.newNames.length]); };
    const check = (s, want) => { const got = splitExpenses(s, c); if (got.map(one).join() !== want.map(one).join()) wrong.push(`${s} => ${got.join(' || ')}`); };
    let n = 0;
    for (const a of ways) for (const b of ways) for (const d of ways) for (const [s1, s2] of [[', ', ' and '], [' and ', ' and '], ['. ', '. '], [' aur ', ' phir ']]) {
      if (++n % (process.env.FULL ? 1 : 13)) continue;
      const l = [put(a, 'dinner', 900), put(b, 'cab', 340), put(d, 'beer', 1250)]; check(l[0] + s1 + l[1] + s2 + l[2], onePayer(l, s1));
    }
    for (const fix of ['actually 1500', 'no 1500', 'make it 1500', 'change it to 1500', '1500 not 900', 'I mean 1500']) for (const b of ways) { const r = put(b, 'cab', 340); check(`dinner 900, ${fix} and ${r}`, ['dinner 1500', r]); check(`${r} and dinner 900 ${fix}`, [r, 'dinner 1500']); }
    for (const day of ['', 'today ', 'yesterday ']) check(`${day}hotel 6000 Rahul, dinner 1400 Priya, cab 300 me`, ['hotel 6000 paid by Rahul', 'dinner 1400 paid by Priya', 'cab 300 paid by me']);
    for (const b of ways) { const r = put(b, 'cab', 340); check(`dinner 900, no Rahul paid and ${r}`, ['dinner 900 paid by Rahul', r]); check(`dinner 900, remove Priya and ${r}`, ['dinner 900 except Priya', r]); }
    assert.deepEqual(wrong, []);
  });
  t('bill: a tip or total with a comma, or half in digits, is one amount', () => {
    for (const [said, want, payer = 'me'] of [['tip 1,200', 5200], ['service charge 1,250 and Rahul paid', 5250, 'rah'], ['beer sirf Rahul ki, tip 1,000', 5000], ['actually 4,500', 4500], ['total was 1,04,500', 104500], ['tip 1 hundred', 4100], ['Rahul paid, tip 2 hundred 50', 4250, 'rah'], ['discount 1 thousand 200', 2800]]) {
      const items = ['Paneer Tikka', 'Beer'].map((name) => ({ name, amount: 200000, who: [...all] })), d = parseExpense(billWords(said, items, { people, me: 'me', members: all }).rest, { people, me: 'me', members: all, base: 4000 });
      assert.deepEqual([d.amount / 100, Object.keys(d.paid).join() || 'me'], [want, payer], said);
    }
  });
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

for (const [name, fn] of waiting) { try { await fn(); n++; } catch (e) { failed(name, e); } }
