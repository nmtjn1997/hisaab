// Questions people ask about a trip, a flat and shared money, each with the answer worked out from the
// entries by a plain filter. [question, headline] or [question, headline, number of expenses listed].
import { expenses, fold, me, life, lifeCtx } from './trip.mjs';
import { fmt } from '../js/money.js';

const real = expenses.filter((e) => e.kind !== 'settle'), goa = (e) => e.gid === 'goa', flat = (e) => e.gid === 'flat';
const D = (d, m) => new Date(m === 1 ? 2027 : 2026, m - 1, d).getTime(), on = (d, m, d2 = d, m2 = m) => (e) => e.date >= D(d, m) && e.date < D(d2, m2) + 864e5;
const cat = (...k) => (e) => k.includes(e.category), is = (rx) => (e) => rx.test(e.desc), both = (...f) => (e) => f.every((x) => x(e)), not = (f) => (e) => !f(e), any = () => true;
const rs = (v) => fmt(Math.round(v)), sum = (f, v = (e) => e.amount) => real.filter(f).reduce((s, e) => s + v(e), 0);
const T = (f = any) => rs(sum(f)), share = (id, f = any) => rs(sum(f, (e) => fold(e).owed[id] || 0)), paid = (id, f = any) => rs(sum(f, (e) => (id === me ? fold(e) : e).paid[id] || 0));
const flights = (e) => e.trip?.kind === 'flight', stay = (e) => e.trip?.kind === 'stay', cabs = is(/cab|uber/i), petrol = is(/petrol/i), scoot = is(/scooty/i), dinner = is(/dinner/i), lunch = is(/lunch/i);
const food = cat('food'), today = on(2, 1), yday = on(1, 1), two = on(1, 1, 2, 1), dec = on(1, 12, 31, 12), nye = on(31, 12), ny = on(31, 12, 1, 1);

export const QUESTIONS = [
  // how much on a type, in a time
  ['how much expense in past 2 days on food', T(both(food, two)), 4],
  ['how much did we spend on food in the last 2 days', T(both(food, two)), 4],
  ['food expense last 3 days', T(both(food, on(31, 12, 2, 1)))],
  ['food in past one week', T(both(food, on(27, 12, 2, 1)))],
  ['how much on food today', T(both(food, today)), 2],
  ['how much on food yesterday', T(both(food, yday)), 2],
  ['how much did we spend on eating out', T(food)],
  ['total food cost', T(food), real.filter(food).length],
  ['what did we spend on meals', T(food)],
  ['how much was spent on restaurants', T(food)],
  ['food bill of 30 dec', T(both(food, on(30, 12)))],
  ['how much on travel', T(cat('travel'))],
  ['travel expense in goa trip', T(both(goa, cat('travel')))],
  ['transport cost', T(cat('travel'))],
  ['how much went on fun', T(cat('fun'))],
  ['activities cost', T(cat('fun'))],
  ['entertainment total', T(cat('fun'))],
  ['how much on shopping', T(cat('shopping'))],
  ['how much did we shop for', T(cat('shopping'))],
  ['groceries cost', T(cat('groceries'))],
  ['how much on groceries in goa', T(both(goa, cat('groceries')))],
  ['how much on health', T(cat('health'))],
  ['medicine cost', rs(0)],
  // one thing by its name or another name for it
  ['how much was the hotel', T(stay), 1],
  ['hotel cost', T(stay)], ['villa price', T(stay)], ['airbnb total', T(stay)], ['stay cost in goa', T(stay)], ['accommodation cost', T(stay)], ['how much did the resort cost', T(stay)],
  ['cost of casa baga', T(stay)],
  ['cab cost', T(cabs), 2], ['how much on cabs', T(cabs)], ['taxi total', T(cabs)], ['how much on uber', T(cabs)], ['how much did we spend on cabs on 31 dec', T(both(cabs, nye)), 1],
  ['airport cab cost', rs(180000)],
  ['scooty rent', T(both(scoot, cat('travel')))], ['how much was the scooter', T(scoot)], ['bike rental cost', T(scoot)], ['how much on activa', T(scoot)],
  ['petrol cost', T(petrol), 2], ['how much fuel', T(petrol)], ['how much on petrol today', T(both(petrol, today))], ['diesel or petrol total', T(petrol)],
  ['flight cost', T(flights), 2], ['total flight cost', T(flights)], ['how much were the flights', T(flights)], ['air ticket cost', T(flights)], ['plane tickets total', T(flights)], ['how much did flight tickets cost', T(flights)],
  ['how much on dinner', T(dinner)], ['dinner cost in goa', T(both(goa, dinner))], ['lunch total', T(lunch)], ['how much on breakfast', T(is(/breakfast|brunch/i))],
  ['ice cream', T(is(/ice cream/i))], ['how much was ice cream', T(is(/ice cream/i))], ['coffee cost', T(is(/coffee|cafe/i))],
  ['how much on beer', rs(145000), 1], ['alcohol cost', rs(145000)], ['how much did we drink for', rs(145000)], ['daaru ka kharcha', rs(145000)],
  ['parasailing cost', rs(600000), 1], ['how much was parasailing', rs(600000)], ['jet ski price', rs(240000), 1], ['water sports total', rs(840000), 2], ['how much on watersports', rs(840000)],
  ['casino money', rs(800000)], ['how much did casino cost', rs(800000)], ['cruise cost', rs(300000)], ['boat cost', rs(300000)], ['party cost', rs(1250000)], ['new year party cost', rs(1250000)],
  ['souvenirs cost', rs(260000)], ['how much on cashews', rs(260000)], ['crocin', rs(22000)], ['rent amount', rs(4200000), 1], ['electricity bill', rs(310000)], ['bijli ka bill', rs(310000)], ['milk cost', rs(62000)], ['how much on swiggy', rs(90000)],
  ['how much did scuba cost', rs(0)], ['did we pay for scuba', rs(0)], ['massage cost', rs(0)], ['how much on trains', rs(0)], ['unicorn expense', ''],
  // for one person, one day, one night
  ['how much was one person flight from delhi to goa', rs(3150000 / 5), 1],
  ['one person flight delhi to goa', rs(630000)], ['delhi to goa flight per person', rs(630000)], ['flight from goa to delhi per head', rs(550000)], ['goa to delhi flight cost', rs(2750000), 1], ['delhi to goa flight cost', rs(3150000), 1], ['per person flight cost', rs(5900000 / 5), 2], ['flight price for one person', rs(1180000)], ['how much did each person pay for flights', T(flights)],
  ['ek bande ka flight kitne ka tha', rs(1180000)], ['how much per person for hotel', rs(960000)], ['villa cost per head', rs(960000)], ['hotel cost each', rs(960000)], ['parasailing per person', rs(600000 / 4)], ['party entry per person', rs(250000)], ['goa trip cost per person', rs(sum(goa) / 5)], ['casino per person', rs(400000)], ['sunset cruise per person', rs(60000)],
  ['hotel per night', rs(1200000)], ['villa cost for one night', rs(1200000)], ['how much was the stay per night', rs(1200000)], ['nightly rate of villa', rs(1200000)],
  ['goa food cost per day', rs(sum(both(goa, food)) / 4)], ['average spend per day in goa', rs(sum(goa) / 4)], ['daily expense in goa', rs(sum(goa) / 4)], ['how much per day in past 2 days', rs(sum(two) / 2)], ['average dinner cost', rs(sum(dinner) / 2)], ['average expense in goa', rs(sum(goa) / real.filter(goa).length)],
  // when it was
  ['how much did we spend today', T(today), 4], ['today total', T(today)], ['spent yesterday', T(yday), 5], ['expenses of today and yesterday', T(two)], ['expenses day before yesterday', T(nye)], ['how much 2 days ago', T(nye)],
  ['spend on 30 dec', T(on(30, 12))], ['dec 30 expenses', T(on(30, 12))], ['30th december total', T(on(30, 12))], ['expenses on 30/12', T(on(30, 12))], ['what did we spend on the 30th', T(on(30, 12))], ['expenses on 2026-12-30', T(on(30, 12))],
  ['from 30 dec to 1 jan', T(on(30, 12, 1, 1))], ['between 30 dec and 31 dec', T(on(30, 12, 31, 12))], ['30 to 31 dec', T(on(30, 12, 31, 12))], ['since 1 jan', T(two)], ['after 31 dec', T(two)], ['before 1 dec', T(on(1, 11, 30, 11))], ['till 30 nov', T(on(1, 11, 30, 11))],
  ['last week total', T(on(21, 12, 27, 12))], ['this week total', T(on(28, 12, 2, 1))], ['last month total', T(dec)], ['this month total', T(two)], ['expenses in december', T(dec)], ['november expenses', T(on(1, 11, 30, 11))], ['how much in november', T(on(1, 11, 30, 11))], ['last weekend spend', T(on(26, 12, 27, 12))], ['last 24 hours', T(two)], ['this year', T(two)], ['expenses on thursday', T(nye)], ['new year eve expenses', T(nye)], ['spend on new years', T(ny)], ['new year cost', T(ny)], ['last night', T(yday)],
  ['day 1 expenses', T(on(30, 12))], ['first day total', T(on(30, 12))], ['second day spend', T(nye)], ['day 3 cost', T(yday)], ['first 2 days expense', T(on(30, 12, 31, 12))], ['last day expenses', T(today)], ['before the trip', T(both(goa, on(1, 11, 29, 12)))], ['how much did we spend before the trip', T(both(goa, on(1, 11, 29, 12)))], ['during the trip', T(on(30, 12, 2, 1))],
  // amounts
  ['expenses over 5000', T((e) => e.amount >= 5e5)], ['above 10000', T((e) => e.amount >= 1e6)], ['more than 10k', T((e) => e.amount >= 1e6)], ['under 500', T((e) => e.amount <= 5e4)], ['less than 1000 in goa', T(both(goa, (e) => e.amount <= 1e5))], ['between 500 and 1000', T((e) => e.amount >= 5e4 && e.amount <= 1e5)], ['food above 2000', T(both(food, (e) => e.amount >= 2e5))], ['travel under 2000', T(both(cat('travel'), (e) => e.amount <= 2e5))], ['expense of 4200', rs(420000), 1], ['what was 640 for', rs(64000), 1], ['around 3000', T((e) => e.amount >= 27e4 && e.amount <= 33e4)], ['₹12,500', rs(1250000), 1],
  // the biggest and the smallest
  ['most expensive thing', rs(4800000)], ['biggest expense', rs(4800000)], ['what was the costliest thing', rs(4800000)], ['highest expense in goa', rs(4800000)], ['most expensive dinner', rs(420000)], ['cheapest food', rs(45000)], ['smallest expense', rs(22000)], ['cheapest dinner', rs(90000)], ['biggest expense yesterday', rs(800000)], ['most expensive activity', rs(1250000)], ['most expensive day', '20 Nov'], ['sabse mehnga kya tha', rs(4800000)], ['sabse sasta khana', rs(45000)], ['costliest food item', rs(420000)], ['biggest food expense in last 2 days', rs(275000)],
  ['top 3 expenses', rs(4800000 + 4200000 + 3150000), 3], ['top 5 food expenses', rs(420000 + 320000 + 275000 + 175000 + 150000), 5], ['3 biggest expenses in goa', rs(4800000 + 3150000 + 2750000), 3], ['2 cheapest expenses', rs(22000 + 45000), 2],
  ['last expense', rs(175000), 1], ['latest expense', rs(175000)], ['last 3 expenses', rs(175000 + 56000 + 260000), 3], ['first expense', rs(3150000)], ['most recent expense', rs(175000)],
  // who
  ['who paid the most', 'You'], ['who paid the most in goa', 'You'], ['who paid the least in goa', 'Priya'], ['who spent the most', 'You'], ['who spent the least in goa', 'Priya'], ['who paid most for food', 'You'], ['who spent most on fun', 'Deepak and Rahul'], ['who spent the most yesterday', 'Deepak and Rahul'], ['who paid for hotel', 'Deepak'], ['who paid for the villa', 'Deepak'], ['who booked the flights', 'You'], ['who paid for dinner', 'You'], ['who paid for parasailing', 'Rahul'], ['who paid for lunch today', 'Rahul'], ['who paid for casino', 'Deepak and Rahul'], ['who paid the rent', 'You'], ['who paid electricity', 'Karan'], ['who paid for petrol', 'Deepak and you'], ['kisne diya hotel ka', 'Deepak'], ['sabse zyada kisne diya', 'You'], ['who went parasailing', 'You, Deepak and Rahul'], ['who was in the casino', 'Deepak and Rahul'], ['who had beer', 'Deepak and Rahul'], ['who shared the jet ski', 'Deepak and Rahul'], ['who has not paid anything in goa', 'Nobody'], ['who did not pay for food yesterday', 'You, Rahul'],
  // me and the others
  ['how much did i spend', share(me)], ['how much did i spend on food', share(me, food)], ['my share', share(me)], ['my share of hotel', share(me, stay)], ['what is my share in goa trip', share(me, goa)], ['how much did i pay', paid(me)], ['how much did i pay for flights', paid(me, flights)], ['how much have i paid in goa', paid(me, goa)], ['my expenses today', share(me, today)], ['my total', share(me)], ['mera kitna hua', share(me)], ['maine kitna diya', paid(me)], ['my food cost in past 2 days', share(me, both(food, two))], ['how much did i spend yesterday', share(me, yday)],
  ['how much did deepak pay', paid('d')], ['how much did deepak spend', share('d')], ['how much did deepak spend on fun', share('d', cat('fun'))], ['how much did priya pay for food', paid('p', food)], ['rahul share of hotel', share('r', stay)], ["deepak's share in goa", share('d', goa)], ['how much did himi pay', paid('h')], ['expenses paid by himi', paid('h'), 2], ['paid by priya', paid('p'), 5], ['what did rahul pay for', paid('r'), 5], ['how much did rahul sharma pay', paid('r')], ['what did karan pay', paid('k')], ['how much did priya spend yesterday', share('p', yday)], ['deepak petrol', share('d', petrol)], ['how much did namit pay', paid(me)], ['deepak ne kitna diya', paid('d')],
  ['how much did rahul pay me', rs(200000), 1], ['did rahul pay me back', rs(200000)], ['payments in goa', rs(200000), 1], ['how much did deepak give me', rs(0)], ['all payments', rs(200000)],
  // open money
  ['how much do i owe', 'All settled'], ['who owes me', rs(ctxOwed())], ['how much do people owe me', rs(ctxOwed())], ['does karan owe me', rs(sum(flat, (e) => e.paid.n || 0) - sum(flat, (e) => e.owed.n || 0))], ['how much does karan owe me', rs(2145000 - 186000)], ['who should pay whom', '4 payments'], ['who owes whom', '4 payments'], ['what is pending', '4 payments'], ['how much do i owe deepak', 'All settled'], ['kisko dena hai', '4 payments'],
  ['budget left', rs(sum(goa) - 15000000)], ['how much of the budget is left', rs(sum(goa) - 15000000)], ['are we over budget', rs(sum(goa) - 15000000)],
  // how many, when
  ['how many expenses', String(real.length)], ['how many expenses in goa', String(real.filter(goa).length)], ['how many cabs did we take', '2'], ['how many times did we eat out', String(real.filter(food).length)], ['how many expenses today', '4'], ['how many expenses did deepak pay', String(real.filter((e) => e.paid.d).length)], ['number of flights', '2'], ['how many days was the trip', '6'], ['how many nights did we stay', '4'], ['how many people went parasailing', '4'], ['how many people in casino', '2'], ['how many people on the flight', '5'],
  ['when did we go parasailing', '31 Dec'], ['when was the casino', 'Yesterday'], ['when did we pay rent', '1 Dec'], ['when did we book the hotel', '22 Nov'], ['when was the cruise', 'Yesterday'], ['what date was the jet ski', '31 Dec'], ['kab gaye the casino', 'Yesterday'], ['when did we buy petrol', '31 Dec, today'],
  ['which day did we spend the most in past 3 days', '31 Dec'], ['which day was the cheapest in goa', 'Today'],
  // comparing and breaking down
  ['food vs travel', 'Travel'], ['did we spend more on food or fun', 'Fun'], ['compare petrol and cabs', 'Cabs'], ['deepak vs rahul', 'Deepak'], ['compare deepak and priya', 'Deepak'],
  ['what did we spend the most on', 'Travel'], ['where did the money go', 'Travel'], ['category wise', 'Travel'], ['breakdown by category', 'Travel'], ['biggest category in flat 302', 'Home and bills'], ['what did i spend most on', 'Travel'], ['category wise expense yesterday', 'Fun'],
  ['day wise expense', T()], ['expense by day in goa', T(goa)], ['person wise', T()], ['how much did each person spend', T()], ['which group cost the most', 'Goa Trip'],
  ['what percent went on food', `${Math.round((sum(food) / sum(any)) * 100)}%`], ['what percentage of goa trip was hotel', `${Math.round((sum(stay) / sum(goa)) * 100)}%`], ['percent of travel in goa', `${Math.round((sum(both(goa, cat('travel'))) / sum(goa)) * 100)}%`],
  // leaving things out, and a group by its name
  ['expenses without flights and hotel', T(not((e) => flights(e) || stay(e)))], ['goa total excluding flights', T(both(goa, not(flights)))], ['goa trip cost without hotel', T(both(goa, not(stay)))], ['food except beer', T(both(food, not(is(/beer/i))))], ['total trip cost', T(goa)], ['goa total', T(goa)], ['how much did the goa trip cost', T(goa)], ['how much did we spend in goa', T(goa)], ['trip ka total kharcha', T(goa)], ['flat expenses', T(flat), 4], ['flat 302 total', T(flat)], ['dinner in flat', rs(90000)], ['flat expenses in december', T(both(flat, dec))], ['how much on food in goa in last 2 days', T(both(goa, food, two))],
  // Hindi, and words typed wrong
  ['kitna kharcha hua', T()], ['kitna kharcha hua khane pe', T(food)], ['aaj ka kharcha', T(today)], ['kal kitna kharcha hua', T(yday)], ['pichle 3 din ka kharcha', T(on(31, 12, 2, 1))], ['parso ka kharcha', T(nye)], ['khane pe kitna gaya pichle 2 din me', T(both(food, two))], ['hotel ka kitna hua', T(stay)], ['petrol ka kharcha', T(petrol)], ['pichle hafte ka kharcha', T(on(21, 12, 27, 12))], ['kul kharcha', T()],
  ['expensve hotel', T(stay)], ['parasling cost', rs(600000)], ['yesterdy expenses', T(yday)], ['how much on petrl', T(petrol)], ['flihgt cost', T(flights)], ['decembr expenses', T(dec)], ['how much on grocries', T(cat('groceries'))], ['deepk share of hotel', share('d', stay)],
  ['how much more did i pay than deepak', 'You'], ['average per person per day in goa', rs(sum(goa) / 5 / 4)], ['one flight ticket cost', rs(1180000)], ['gimme total', T()], ['breakfast lunch dinner total', T(both(food, is(/breakfast|brunch|lunch|dinner/i)))], ['food + travel in goa', T(both(goa, cat('food', 'travel')))], ['how much did rahul and priya pay together', rs(sum(any, (e) => (e.paid.r || 0) + (e.paid.p || 0)))], ['how much was lunch today for one person', rs(35000)], ['cost of everything except flights', T(not(flights))], ['how much on uber and scooty', T((e) => cabs(e) || scoot(e))],
  // yes or no
  ['did we pay for the hotel', 'Yes'], ['is the villa added', 'Yes'], ['have we added the flights', 'Yes'], ['did we buy milk', 'Yes'],
  // nothing to do with money
  ['hello', null], ['what is the weather', null], ['', null], ['???', null],
];

// Money at home and around it: flatmates, the office, a wedding, a weekend with the family.
export const LIFE = [
  ['how much is the rent', L(is(/rent/i)), 2], ['rent for november', L(both(is(/rent/i), on(1, 11, 30, 11)))], ['rent in december', L(both(is(/rent/i), dec))], ['when did we pay the rent', '1 Nov, 1 Dec'], ['who paid the rent', 'You'], ['kiraya kitna hai', L(is(/rent/i))], ['average rent', lr(1800000)],
  ['maid salary', L(is(/maid/i)), 1], ['cook and maid', L(is(/maid|cook/i))], ['how much did we give the maid', L(is(/maid/i))], ['wifi bill', L(is(/wifi/i))], ['internet cost', L(is(/wifi/i))], ['broadband', L(is(/wifi/i))], ['light bill', L(is(/electric/i))], ['bijli bill kitna aaya', L(is(/electric/i))], ['electricity in december', L(both(is(/electric/i), dec))], ['gas cylinder cost', L(is(/cylinder/i))], ['who paid for the cylinder', 'Asha'], ['water can', L(is(/water can/i))],
  ['household expenses', L(cat('home'))], ['total bills last month', L(dec)], ['home cost', L(cat('home'))], ['home expenses last month', L(both(cat('home'), dec))], ['groceries last month', L(both(cat('groceries'), dec))], ['how much on groceries in november', L(both(cat('groceries'), on(1, 11, 30, 11)))], ['ration kitne ka aaya', L(cat('groceries'))], ['milk', L(is(/milk/i))], ['doodh ka bill', L(is(/milk/i))], ['vegetables cost', L(is(/vegetable/i))], ['sabzi', L(is(/vegetable/i))],
  ['how much did asha pay', lp('a')], ['how much did asha spend', ls('a')], ['asha share of rent', ls('a', is(/rent/i))], ['what did asha pay for', lp('a')], ['asha vs bela', 'Asha'], ['how much did bela pay for groceries', lp('b', cat('groceries'))], ['how much does asha owe me', owed('a')], ['does bela owe me', owed('b')], ['who owes the most', null],
  ['office total', L((e) => e.gid === 'office')], ['office lunch cost', L(is(/team lunch/i))], ['team lunch cost', L(is(/team lunch/i)), 1], ['team lunch per person', lr(60000)], ['who paid for team lunch', 'You'], ['how many people were in the team lunch', '4'], ['chai with office', L(is(/chai/i))], ['how much on tea', L(is(/chai/i))], ['pizza party', L(is(/pizza/i))], ['who paid for pizza', 'Chetan'], ['farewell gift cost', L(is(/gift/i))], ['gift per person', lr(50000)], ['chetan share of pizza', ls('c', is(/pizza/i))], ['how much did chetan pay', lp('c')],
  ['wedding total', L(wed)], ['how much did the wedding cost', L(wed)], ['wedding expenses by category', 'Fun'], ['what did we spend most on in the wedding', 'Fun'], ['biggest wedding expense', lr(25000000)], ['decoration cost', L(is(/decoration/i))], ['how much was the venue', L(is(/venue/i))], ['dj cost', L(is(/dj/i))], ['caterer price', L(is(/caterer/i))], ['photographer', L(is(/photographer/i))], ['who paid the photographer', 'Asha'], ['who paid for the venue', 'You'], ['mehndi cost', L(is(/mehndi/i))], ['how much on the wedding without venue', L(both(wed, not(is(/venue/i))))], ['wedding cost per person', lr(Math.round(lsum(wed) / 2))], ['when did we book the venue', '5 Oct'], ['how much on wedding in october', L(both(wed, on(1, 10, 31, 10)))], ['wedding expenses over 1 lakh', L(both(wed, (e) => e.amount >= 1e7))], ['wedding expenses under 50k', L(both(wed, (e) => e.amount <= 5e6))], ['shaadi ka total', null],
  ['movie tickets', L(is(/movie/i))], ['how much on movies', L(is(/movie/i))], ['doctor fees', L(is(/doctor/i))], ['how much on medicine', L(is(/medicine|doctor/i))], ['health expenses this year', lr(0)], ['health expenses last month', L(both(cat('health'), dec))], ['recharge', L(is(/recharge/i))], ['netflix', L(is(/netflix/i))], ['how much is netflix per person', lr(Math.round(64900 / 3))], ['swiggy orders', L(is(/swiggy/i)), 2], ['how many swiggy orders', '2'], ['zomato', lr(0)], ['how many times did we order swiggy in december', '1'], ['train tickets', L(is(/train/i))], ['train to jaipur', L(is(/train/i))], ['bus fare', lr(0)], ['metro', L(is(/metro/i))], ['parking charges', L(is(/parking/i))], ['how much on toll and parking', L(is(/parking|toll/i))],
  ['total spend', L()], ['total in december', L(dec)], ['expenses this month', lr(0)], ['expenses last month', L(dec)], ['last 2 months expense', L(on(3, 11, 2, 1))], ['past 3 months', L(on(3, 10, 2, 1))], ['how much in october', L(on(1, 10, 31, 10))], ['last year total', L()], ['which month', null], ['most expensive thing last month', lr(1800000)], ['cheapest expense last month', lr(8000)], ['top 3 expenses in flat', lr(1800000 + 1800000 + 280000), 3], ['which group cost the most', 'Wedding'], ['which group cost the least', 'Office'], ['group wise expense', 'Wedding'], ['flat vs office', null], ['how much did i spend in flat last month', ls('n', both((e) => e.gid === 'home', dec))], ['my share of electricity', ls('n', is(/electric/i))], ['how much did i pay in office', lp('n', (e) => e.gid === 'office')],
].filter((x) => x[1] !== null);
function lsum(f = any, v = (e) => e.amount) { return life.filter(f).reduce((s, e) => s + v(e), 0); }
function lr(v) { return fmt(v); }
function L(f = any) { return fmt(lsum(f)); }
function ls(id, f = any) { return fmt(lsum(f, (e) => e.owed[id] || 0)); }
function lp(id, f = any) { return fmt(lsum(f, (e) => e.paid[id] || 0)); }
function wed(e) { return e.gid === 'wed'; }
function owed(id) { const o = lifeCtx.owes().filter((d) => d.from === id && d.to === 'n').reduce((s, d) => s + d.amount, 0); return o ? fmt(o) : 'All settled'; }
function ctxOwed() { const net = (gid) => expenses.filter((e) => e.gid === gid).map(fold).reduce((s, e) => s + (e.paid.n || 0) - (e.owed.n || 0), 0); return net('goa') + net('flat'); }
