// Rule-based parser for "Dinner 800 paid by Deepak split with me and Rahul".
// No AI: a tokenizer plus a small state machine. Every guess is shown back to the
// user as an editable preview, so the parser only has to be right most of the time.
import { allocate, computeOwed } from './money.js';
import { fromHindi } from './hindi.js';

const ONES = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const MULT = { hundred: 100, thousand: 1000, k: 1000, lakh: 100000, lac: 100000, lakhs: 100000 };

// "a" is one only in "a hundred": "fifteen hundred a pizza" is 1500.
export function wordsToNumbers(s) {
  return s.replace(/\b(?:(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|lakhs?|lac|and|a(?=\s+(?:hundred|thousand|lakhs?|lac)\b))\b[\s-]*)+/g, (m) => {
    const words = m.trim().split(/[\s-]+/).filter((w) => w !== 'and');
    if (!words.some((w) => w in ONES || w in TENS)) return m; // lone "a"/"hundred"
    let total = 0, cur = 0, prev = '';
    for (const w of words) {
      if (w === 'a') cur = 1;
      else if (w in ONES) cur += ONES[w];
      else if (w in TENS) cur = prev in ONES && cur > 0 && cur < 20 ? cur * 100 + TENS[w] : cur + TENS[w]; // "one fifty" is 150
      else if (w === 'hundred') cur = (cur || 1) * 100;
      else if (w in MULT) { total += (cur || 1) * MULT[w]; cur = 0; }
      prev = w;
    }
    return (total + cur) + ' ';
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
const NOT_NAME = new Set(['haircut', 'skip', 'dont', 'doesnt', 'didnt', 'need', 'needed', 'transferred', 'transfer', 'sent', 'send', 'there', 'here', 'present', 'included', 'coming', 'involved', 'who', 'karo', 'kar', 'karna', 'bola', 'come', 'came', 'joined', 'too', 'think', 'mera', 'meri', 'mere', 'my', 'chowkidar', 'maali', 'naukar', 'driver', 'waiter', 'guard', 'guide', 'cook', 'maid', 'owner', 'landlord', 'dukandar', 'bhaiya', 'shopkeeper', 'cleaner',
  'dukaan', 'dukan', 'bai', 'milkman', 'photographer', 'watchman', 'security', 'tailor', 'barber', 'school', 'airtel', 'jio', 'beggar', 'pandit', 'dealer', 'agent', 'broker', 'boatman', 'instructor', 'trainer', 'porter', 'coolie', 'reception', 'receptionist', 'manager', 'autowala', 'autowale', 'chaiwala', 'chaiwale', 'sabziwala', 'sabziwale', 'doodhwala', 'doodhwale', 'cabwala', 'cabwale', 'police', 'vendor', 'mechanic', 'carpenter', 'painter',
  'birthday', 'bday', 'anniversary', 'farewell', 'hdfc', 'icici', 'sbi', 'axis', 'kotak', 'bank', 'net', 'scanner', 'company', 'office', 'tax', 'tip', 'gst', 'extra', 'ac', 'insurance', 'service', 'charge', 'charges']);
const HINDI_PAY = new Set(['diya', 'diye', 'kiya', 'kiye', 'chukaya', 'chukaye', 'bhara', 'bhare', 'bhari']);
const REST = new Set(['rest', 'remaining', 'baaki', 'baki', 'others']);
const OWN_FORM = { dropoff: 'drop', khane: 'khana', nashte: 'nashta', kamre: 'kamra', kiraye: 'kiraya' };
// "800 lage", "kharch hue", "sabzi lene me", "doodh ke paise": how it was spent, not on what.
const SPENT = new Set(['lag', 'lage', 'lagi', 'laga', 'lagaye', 'kharch', 'kharcha', 'hue', 'hua', 'hui', 'gaya', 'gaye', 'gayi', 'lene', 'kharidne', 'paise', 'paisa', 'chadhaye', 'chadhaya', 'bhara', 'bhari', 'dopahar', 'rat', 'pe', 'wale', 'wala']);
const VERB_END = new Set(['dala', 'dali', 'dale', 'dalwaya', 'dalwayi', 'bharwaya', 'pilaya', 'pilayi', 'pilai', 'khilaya', 'khilayi', 'khilai', 'karaya', 'karayi', 'karwaya', 'karwayi', 'mangaya', 'mangayi', 'mangwaya', 'mangwayi', 'mangwaye', 'dalvaya', 'dalvayi', 'di', 'milke', 'milkar', 'kaat', 'banaya', 'banayi', 'subah', 'shaam', 'raat', 'aaj', 'the', 'tha', 'kharida', 'kharidi', 'kharide', 'chaaro', 'chaaron', 'charo', 'charon', 'teeno', 'teenon', 'too', 'joined', 'think', 'mistake', 'karo', 'bola', 'there', 'come', 'came']);
// Paying someone back: "Priya paid me back 50", "Deepak ko 200 wapas diye", "settled 400 with Priya".
const BACK = new Set(['back', 'wapas', 'vapas', 'wapis', 'vaapas', 'waapas', 'returned', 'return', 'repaid', 'settled', 'settle', 'cleared', 'lauta', 'lautaya', 'lautaye', 'lautae']);
// These say money changed hands, but only when both sides are named: "Deepak se 700 mil gaye", "Priya ne mujhe gpay kiya 650".
const MOVED = new Set(['transfer', 'transferred', 'sent', 'send', 'bheja', 'bheje', 'chuka', 'chukaya', 'chukaye', 'udhaar', 'udhar', 'hisaab', 'hisab', 'mil', 'mila', 'mile', 'received', 'got', 'gpay', 'upi', 'phonepe', 'paytm', 'cash']);
const MOVED_FILL = new Set(['part', 'partial', 'payment', 'advance', 'de', 'di', 'kar', 'gaye', 'gaya', 'gayi', 'gae', 'clear', 'tha', 'the', 'hai', 'hain', 'se', 'ne', 'ko', 'k', 'mein', 'liye']);
const BACK_FILL = new Set(['up', 'due', 'dues', 'money', 'paisa', 'paise', 'udhaar', 'cash', 'upi', 'gpay', 'phonepe', 'paytm', 'via', 'received', 'mila', 'mile', 'just', 'now', 'today', 'kal', 'settlement', 'debt', 'rupaye', 'rupay']);
const PRON = new Set(['her', 'him', 'she', 'he', 'usne', 'uska', 'uski', 'use', 'usko', 'uske', 'unhone', 'unka', 'unki', 'unko', 'unke']);
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

export const CATEGORIES = {
  food: ['dinner', 'lunch', 'breakfast', 'food', 'pizza', 'burger', 'biryani', 'swiggy', 'zomato', 'restaurant', 'cafe', 'coffee', 'chai', 'tea', 'snacks', 'drinks', 'beer', 'party', 'dominos', 'kfc', 'mcdonalds', 'momos', 'maggi', 'dessert', 'icecream', 'cake', 'meal', 'brunch', 'khana', 'thali', 'dhaba', 'coke', 'pepsi', 'juice', 'lassi', 'nimbu', 'paan', 'wine', 'whisky', 'vodka', 'rum', 'daaru', 'chips', 'samosa', 'dosa', 'paratha', 'noodles', 'pasta', 'sandwich', 'ice', 'icecreams', 'starters', 'buffet', 'nashta', 'nashte', 'khane', 'samose', 'samosas', 'biscuit', 'biscuits', 'popcorn', 'sandwiches', 'paani', 'pani', 'chicken', 'fish', 'mutton', 'prawns', 'pakode', 'pakoda', 'vada', 'sharab', 'namkeen', 'mithai', 'supper', 'tiffin', 'roti', 'naan', 'paneer', 'dal', 'daal', 'pulao', 'rajma', 'chole', 'chhole', 'bhature', 'kulche', 'kulcha', 'puri', 'poori', 'pav', 'bhaji', 'bhel', 'panipuri', 'golgappe', 'idli', 'uttapam', 'poha', 'upma', 'kebab', 'kebabs', 'tikka', 'tandoori', 'shawarma', 'roll', 'rolls', 'wrap', 'wraps', 'fries', 'nachos', 'taco', 'tacos', 'burrito', 'sushi', 'ramen', 'soup', 'salad', 'steak', 'steaks', 'lobster', 'crab', 'squid', 'seafood', 'omelette', 'toast', 'croissant', 'waffle', 'waffles', 'pancake', 'pancakes', 'donut', 'donuts', 'brownie', 'pastry', 'pastries', 'muffin', 'cookies', 'chocolate', 'chocolates', 'kulfi', 'falooda', 'jalebi', 'laddu', 'barfi', 'halwa', 'gulab', 'rasgulla', 'shake', 'milkshake', 'smoothie', 'mocktail', 'mocktails', 'cocktail', 'cocktails', 'champagne', 'gin', 'tequila', 'breezer', 'feni', 'whiskey', 'scotch', 'brandy', 'cider', 'soda', 'sprite', 'fanta', 'redbull', 'nariyal', 'coconut', 'sharbat', 'chaas', 'buttermilk', 'kadha', 'chaat', 'tapri', 'canteen', 'shack', 'bakery', 'barbeque', 'barbecue', 'bbq', 'subway', 'starbucks'],
  groceries: ['grocery', 'groceries', 'vegetables', 'sabzi', 'fruits', 'milk', 'blinkit', 'zepto', 'instamart', 'bigbasket', 'dmart', 'ration', 'eggs', 'bread', 'atta', 'rice', 'doodh', 'dahi', 'phal', 'sabziyan', 'supermarket', 'kirana', 'sabji', 'anda', 'ande', 'maida', 'cheeni', 'masala', 'oil', 'ghee', 'butter', 'cheese', 'fruit', 'vegetable', 'saman', 'saamaan'],
  travel: ['uber', 'ola', 'cab', 'taxi', 'auto', 'rapido', 'metro', 'bus', 'train', 'flight', 'flights', 'ticket', 'tickets', 'irctc', 'toll', 'parking', 'trip', 'travel', 'hotel', 'stay', 'airbnb', 'hostel', 'oyo', 'villa', 'resort', 'homestay', 'scooter', 'scooty', 'bike', 'ferry', 'boat', 'cruise', 'locker', 'rickshaw', 'visa', 'kamra', 'kamre', 'naav', 'jeep', 'tempo', 'shuttle', 'bullet', 'activa', 'luggage', 'porter', 'guide', 'sightseeing', 'entry', 'room', 'rooms', 'hotels', 'guesthouse', 'dorm', 'checkout', 'fastag', 'blablacar', 'redbus', 'tram'],
  fuel: ['petrol', 'diesel', 'fuel', 'gas', 'cng', 'ev', 'charging', 'puncture'],
  home: ['rent', 'bijli', 'maid', 'cook', 'electricity', 'water', 'wifi', 'internet', 'broadband', 'maintenance', 'society', 'cylinder', 'lpg', 'repair', 'plumber', 'furniture', 'cleaning', 'laundry', 'dhobi', 'recharge', 'sim', 'detergent', 'soap', 'electrician', 'carpenter', 'mattress', 'bulb', 'kiraya', 'jhadu'],
  fun: ['movie', 'movies', 'netflix', 'prime', 'hotstar', 'spotify', 'concert', 'game', 'games', 'bowling', 'club', 'pub', 'show', 'pvr', 'inox', 'subscription', 'ott', 'casino', 'parasailing', 'scuba', 'snorkelling', 'snorkeling', 'jetski', 'kayaking', 'rafting', 'trekking', 'safari', 'paragliding', 'spa', 'massage', 'museum', 'fort', 'hookah', 'sheesha', 'cigarettes', 'cigarette', 'sutta', 'dj', 'film', 'filmein', 'filmon', 'jet', 'ski', 'skiing', 'surfing', 'diving', 'bungee', 'ziplining', 'zipline', 'banana', 'karaoke', 'disco', 'nightclub', 'waterpark', 'aquarium', 'zoo', 'arcade', 'billiards', 'pool', 'cricket', 'football', 'badminton', 'turf', 'camping', 'bonfire', 'fireworks', 'crackers', 'patakhe', 'tattoo', 'tatoo', 'dolphin', 'sunburn', 'trek'],
  shopping: ['shopping', 'clothes', 'shoes', 'amazon', 'flipkart', 'myntra', 'gift', 'gifts', 'decor', 'electronics', 'meesho', 'ajio', 'sunscreen', 'towel', 'towels', 'hat', 'chappal', 'slippers', 'souvenir', 'souvenirs', 'balloons', 'flowers', 'helmet', 'kapde', 'kapdon', 'joote', 'jooton', 'khilone', 'khilona', 'tshirt', 'tshirts', 'shirt', 'shirts', 'jeans', 'dress', 'shorts', 'sunglasses', 'goggles', 'cap', 'caps', 'bag', 'bags', 'jacket', 'sweater', 'saree', 'kurta', 'earrings', 'necklace', 'bracelet', 'watch', 'charger', 'earphones', 'headphones', 'powerbank', 'perfume', 'toys', 'shampoo', 'sandals', 'umbrella', 'raincoat'],
  health: ['medicine', 'medicines', 'doctor', 'hospital', 'pharmacy', 'gym', 'chemist', 'test', 'lab', 'dawai', 'dawa', 'dawaiyan', 'dawaiyon', 'bandage', 'ors', 'sanitizer', 'mask', 'masks', 'xray', 'vaccine', 'physio', 'dentist', 'paracetamol'],
};
const CAT_OF = Object.fromEntries(Object.entries(CATEGORIES).flatMap(([c, ws]) => ws.map((w) => [w, c])));
// Words and pairs that only pick the category. They are not in CATEGORIES, because those words also decide
// where a sentence is cut and what cannot be a person: Zara and Sugar can be friends.
const LABELS = {
  food: 'piper|water bottle|mineral|old monk|kingfisher|bira|liquor|alcohol|whiskey|cold drink|curry|appetizer|appetiser|haldiram|barista|eating out|room service|peanut|bhutta|sweets|sweet corn|corn|red bull|bacardi|rasmalai|parotta|appam|bhurji|gelato|tuborg|butter chicken|hot chocolate',
  groceries: '7 eleven|seven eleven|onion|tomato|tomatoe|potato|potatoe|jiomart|reliance fresh|sugar|salt|namak|aloo|pyaz|tamatar|dairy|spices|dry fruits|curd|banana',
  travel: 'airport|station|drop|pickup|transfer|driver|makemytrip|goibibo|ixigo|cleartrip|booking.com|agoda|vistara|indigo flight|air india|spicejet|akasa|gypsy|lounge|baggage|zoomcar|yatri|car|thar|rental|guest house|speed boat|ropeway|shikara|houseboat',
  fuel: 'petrol|diesel|cng|fuel|gas station|gas pump|tel|full tank',
  home: 'gas cylinder|gas refill|airtel|jio|vi|bsnl|cable tv|dth|painting|paint|pest control|fan|geyser|tanker|washing machine|purifier',
  fun: 'water sport|water park|theme park|amusement park|adventure park|wonderla|imagica|disneyland|imax|bookmyshow|gaming|go karting|karting|paintball|escape room|laser tag|air balloon|camp fire|campfire|adventure|comedy|dance|bar entry|pub entry|club entry|cruise party|sunset cruise|boat party|live music|fish spa|ferris wheel|horse ride|atv ride|circus',
  shopping: 'jewellery|jewelry|cover|swimsuit|bikini|beach wear|power bank|flip flop|magnet|handicraft|zara|makeup|cosmetic|dupatta|cashew packet|scarf|shawl|key chain|keychain|backpack|muffler',
  health: 'medical|first aid|checkup|clinic|tablet|ambulance|physiotherapy|crepe|consultation|crocin|digene|injection|netmed|1mg|surgery|dental|pain killer|painkiller|syrup|glucose',
};
const LABEL_OF = Object.fromEntries(Object.entries(LABELS).flatMap(([c, ws]) => ws.split('|').map((w) => [w, c])));
/** Category of an expense name: a pair of words says more than one ("gas cylinder"), and fuel for a bike is fuel. */
export function categoryOf(desc) {
  const one = (w) => w.replace(/s$/, ''), ws = desc.toLowerCase().split(/\s+/), of = (w) => CAT_OF[w] || CAT_OF[one(w)] || LABEL_OF[w] || LABEL_OF[one(w)];
  const pair = ws.map((w, i) => i && (LABEL_OF[`${ws[i - 1]} ${w}`] || LABEL_OF[`${ws[i - 1]} ${one(w)}`])).find(Boolean);
  return pair || (ws.some((w) => LABEL_OF[w] === 'fuel') ? 'fuel' : ws.map(of).find(Boolean)) || 'general';
}
/** Category of a bill. Its lines say more than the shop's name; the name settles a draw. */
export function billCategory(shop, lines) {
  const votes = {}, name = categoryOf(shop);
  for (const l of lines) { const c = categoryOf(l); if (c !== 'general') votes[c] = (votes[c] || 0) + 1; }
  const top = Math.max(0, ...Object.values(votes)), first = Object.keys(votes).filter((c) => votes[c] === top);
  return !top || first.includes(name) ? name : first[0];
}
// Before "drop" these make it a ride ("airport drop"), not "leave this person out".
const RIDE = /^(?:airport|station|railway|bus|metro|office|school|college|home|ghar|hotel|city|outstation|beach|cab|taxi|auto|uber|ola)$/;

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
const patternsFor = kept((P, N) => kept((x) => new RegExp(x.replace(/#L/g, `(${P.replace('(', '(?:')}(?:(?:\\s*,\\s*|\\s+)(?:(?:and|aur|or)\\s+)?${P.replace('(', '(?:')}){0,7})`).replace(/#P/g, P).replace(/#N/g, N), 'giu'), 300), 20); // one set per group of names; #L is one name or a list of them
const rx = (src, flags) => { const r = built(src, flags); r.lastIndex = 0; return r; };

// Hindi amounts as people say them: "do hazaar paanch sau", "dedh sau", "saade teen hazaar".
const HN = { ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, che: 6, chah: 6, saat: 7, sat: 7, aath: 8, ath: 8, nau: 9, das: 10, gyarah: 11, barah: 12, baarah: 12, terah: 13, chaudah: 14, pandrah: 15, solah: 16, satrah: 17, atharah: 18, unnees: 19, bees: 20, pachees: 25, tees: 30, chalees: 40, chalis: 40, paintees: 35, paintalis: 45, pachaas: 50, pachas: 50, pachpan: 55, sattar: 70, pachhattar: 75, assi: 80, nabbe: 90 };
// 19 to 99, as phones and people spell them. "saath" is also "with", so it is a number only where hindiNumbers says.
('unnis,bees bis,ikkis ikkees,bais baees baais,teis teyees,chaubis chaubees,pachchis pachis pachchees,chhabbis chabbis chhabbees,sattais sattaees,athais atthais athaees,untis unatis untees,tees tis,ikattis ikatis iktis ikattees,battis batis battees,taintis tentis taintees,chautis chauntis chautees,paintis paintees,chhattis chattis chhattees,saintis saintees,adtis artis adhtis adtees,untalis unchalis untalees,chalis,iktalis iktalees,bayalis bayalees,taintalis tentalis taintalees,chauwalis chavalis chauvalis chauwalees,paintalis paintalees,chhiyalis chiyalis chhiyalees,saintalis saintalees,adtalis artalis adhtalis adtalees,unchas unanchas,pachas,ikyavan ikyawan ikkyavan,bavan bawan baavan,tirpan tirepan,chauvan chauwan chavvan,pachpan,chhappan chappan,sattavan sattawan,atthavan athavan atthawan athawan,unsath unsaath,,iksath iksaath,basath baasath,tirsath tiresath,chausath chaunsath,painsath,chhiyasath chiyasath,sadsath sarsath,adsath arsath,unhattar unahattar,sattar,ikhattar ikahattar,bahattar,tihattar tehattar,chauhattar,pachattar pachhattar pichhattar pichattar,chhihattar chihattar chhiyattar,satattar satahattar,athattar athahattar,unasi unnasi unyasi,assi,ikyasi,bayasi,tirasi terasi,chaurasi,pachasi pichasi,chhiyasi chiyasi,satasi sattasi,athasi atthasi,navasi nawasi,nabbe,ikyanve ikyanave ikyaanve,banve banave baanve,tiranve tiranave,chauranve chauranave,pachanve pachanave panchanve pichyanve,chhiyanve chiyanve chhiyanave,sattanve sattanave satanve,atthanve atthanave athanve,ninyanve ninyanave ninyaanve').split(',').forEach((ways, i) => { for (const w of ways.split(' ')) if (w) HN[w] ??= 19 + i; });
const HMULT = { sau: 100, so: 100, hazaar: 1000, hazar: 1000, hajar: 1000, hajaar: 1000, lakh: 100000 };
export function hindiNumbers(s) {
  const w = s.split(/(\s+)/);
  const out = [];
  for (let i = 0; i < w.length; ) {
    let total = 0, j = i, used = false, last = 100;
    if (w[i] !== 'so' && w[i] in HMULT) { total = HMULT[w[i]]; used = true; j = i + 2; } // "dinner hazaar", "auto sau"
    for (;;) {
      let k = j, frac = 0, base = null;
      if (w[k] === 'saade' || w[k] === 'sade') { frac = 0.5; k += 2; }
      if (w[k] === 'sava' || w[k] === 'sawa') { if (w[k + 2] === 'sau' || w[k + 2] === 'lakh') base = 1.25; else { frac = 0.25; k += 2; } }
      if (w[k] === 'paune' || w[k] === 'pone') { if (w[k + 2] === 'sau' || w[k + 2] === 'lakh') base = 0.75; else { frac = -0.25; k += 2; } }
      if (base != null) ;
      else if (w[k] === 'dedh' || w[k] === 'dedth') base = 1.5;
      else if (w[k] === 'dhai' || w[k] === 'dhaai' || w[k] === 'adhai') base = 2.5;
      else if (w[k] in HN) base = HN[w[k]] + frac;
      else if (/^\d+(\.\d+)?$/.test(w[k] || '')) base = parseFloat(w[k]) + frac;
      if (base == null || !(w[k + 2] in HMULT)) break;
      total += base * HMULT[w[k + 2]]; last = HMULT[w[k + 2]];
      used = true;
      j = k + 4; // skip number, space, multiplier, space
    }
    // "teen sau pachaas" is 350; "pachaas ki chai" is 50. Small words like "do" also mean "give", so only ten and up.
    const sixty = /^saa?th$/.test(w[j] || '') && ((used && !/^(?:me|mein)$/.test(w[j + 2] || '')) || /^r(?:s|upa[iy]e|upees?|upay)$/.test(w[j + 2] || ''));
    const tail = sixty ? 60 : w[j] in HN ? HN[w[j]] : used && /^\d{2,3}$/.test(w[j] || '') && +w[j] < last && !/^(?:\d|%)/.test(w[j + 2] || '') ? +w[j] : 0; // "ek hazaar 60 40" is 1000, shared 60 to 40
    if (tail >= 10 && !(w[j + 2] in HMULT) && !WAYS.has(w[j + 2])) { total += tail; used = true; j += 2; }
    if (used) { out.push(String(Math.round(total)) + ' '); i = j; }
    else { out.push(w[i]); i++; }
  }
  return out.join('');
}

// Phones often write a spoken amount half in digits: "5 hundred", "12 thousand 500", "1 lakh 20,000".
const TIMES = { hundred: 100, thousand: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, crore: 1e7, crores: 1e7 };
const BIGS = Object.keys(TIMES).join('|'), DIGITS = '\\d[\\d,]*(?:\\.\\d+)?';
// What a last number can count instead of adding to the amount: "2 thousand 12 people", "on 2 thousand 28 december".
const COUNTED = 'people|persons?|log|logo|ways|heads|pax|friends|members|guys|of\\s+us|plates?|pieces?|nights?|days?|tickets?|rooms?|beers?|am|pm|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december';
const MIXED = new RegExp(`(${DIGITS}\\s?(?:${BIGS})(?:\\s+(?:and\\s+)?${DIGITS}\\s?(?:${BIGS}))*)(?![\\p{L}])(?:\\s+(?:and\\s+)?(\\d[\\d,]*\\d)(?![\\p{L}%]|[.,:]?\\d|\\s*(?:%|(?:${COUNTED})(?!\\p{L}))))?`, 'giu');
function mixedNumbers(text) {
  return text.replace(MIXED, (m, big, tail, at) => {
    // Hindi number words around it ("saade 3 lakh", "1 lakh bees hazaar") are read by hindiNumbers.
    const next = text.slice(at + m.length).trim().split(/\s+/)[0].toLowerCase();
    if (next in HN || next in HMULT || /\b(?:saade|sade|sava|sawa)\s+$/i.test(text.slice(0, at))) return m;
    let sum = 0, last = Infinity;
    for (const [, n, x] of big.matchAll(new RegExp(`(${DIGITS})\\s?(${BIGS})`, 'giu'))) {
      const by = TIMES[x.toLowerCase()];
      if (by >= last) return m;
      sum += +n.replace(/,/g, '') * by; last = by;
    }
    if (!tail) return String(Math.round(sum));
    const t = +tail.replace(/,/g, '');
    return t < last ? String(Math.round(sum + t)) : `${Math.round(sum)} ${tail}`;
  });
}

// Phones put a full stop at the end of what was said, and at a pause in the middle of it: "paid. By Rahul", "Rahul. Ne diya".
const GOES_ON = 'by|n[ae]|ko|k[aeio]|se|with|without|from|for|to|of|and|aur|or|except|but|only|paid|owes?|each|per|split|hundred|thousand|lakhs?|sau|hazaa?r|rupees?|hai|tha|thi|di|diy[ae]|kiy[ae]|bhar[ae]';
const NOT_DONE = 'by|with|without|from|for|to|of|and|aur|or|except|but|only|a|an|the|my|mer[aei]|at|in|on|k[aeio]|n[ae]|paid|i|we|between|both|not|is|was|plus|minus';
const stopBefore = new RegExp(`(\\p{L}|\\d)\\s*[.।]\\s+(?=(?:${GOES_ON})(?![\\p{L}\\d]))`, 'giu'), stopAfter = new RegExp(`((?:^|[^\\p{L}])(?:${NOT_DONE}))\\s*[.।]\\s+(?=[\\p{L}\\d₹])`, 'giu');
// Before any amount is said, nothing is finished: "Deepak. Booked the cab for 1500".
const NO_AMOUNT_YET = /^([^\d.।]*\p{L})\s*[.।]\s+(?=[\p{L}\d₹])/u;
// "dinner 900 Priya paid. Cab 340" are two, "paid. In cash" and "Rahul paid 600 and Priya paid. 400 for dinner" go on.
const paidGoesOn = (before, after) => /^(?:online|cash|in\s+(?:cash|advance)|via|using)(?!\p{L})/iu.test(after) || (/^[\d₹]/u.test(after) && /\spaid\s.*(?:\sand|\saur|,)\s+\p{L}+$/iu.test(before));
const unstop = (text) => text.replace(/[\s.,!?;।]+$/u, '').replace(stopBefore, '$1 ').replace(stopAfter, (m, word, at, all) => (/paid$/iu.test(word) && /\d{2}/.test(all.slice(0, at)) && !paidGoesOn(all.slice(0, at), all.slice(at + m.length)) ? m : `${word} `))
  .replace(NO_AMOUNT_YET, '$1 ');

// Other money, said after an amount or before it: "fifty dollars", "300 thai baht", "dollar 50".
const MONEY = [['dollars', '$', 'dollars?|usd'], ['euros', '€', 'euros?|eur'], ['pounds', '£', 'gbp'], ['dirhams', 'AED ', 'dirhams?|aed'], ['baht', '฿', 'bahts?|thb'], ['ringgit', 'RM ', 'ringgits?|myr'], ['yen', '¥', 'yen|jpy'], ['rupiah', 'Rp ', 'rupiahs?|idr'], ['rupees', '₹', 'rupees?|rupa[iy]e|rs|inr']];
const A_NUMBER = `(?:\\d\\s?k?|(?:^|[^\\p{L}])(?:${[...Object.keys(ONES), ...Object.keys(TENS), ...Object.keys(MULT), ...Object.keys(HN), ...Object.keys(HMULT).filter((w) => w !== 'so')].join('|')}))`;
const FROM = '(?:(?:us|american|singapore|australian|canadian|thai|uae|dubai|malaysian|indonesian|japanese|british)\\s+)?';
const moneyAfter = (w) => new RegExp(`(${A_NUMBER})\\s*${FROM}(?:${w})(?![\\p{L}\\d])\\.?`, 'giu'), moneyBefore = (w) => new RegExp(`(^|[^\\p{L}\\d])(?:${w})\\.?\\s*(?=\\d)`, 'giu');
const MONEY_SAID = MONEY.map(([name, sign, w]) => [name, sign, moneyAfter(w), moneyBefore(w)]);
const NOT_RUPEES = MONEY.slice(0, -1).map((m) => m[2]).join('|'), OTHER_AFTER = moneyAfter(NOT_RUPEES), OTHER_BEFORE = moneyBefore(NOT_RUPEES), POUNDS = moneyAfter('pounds?');
// "Pounds" may be a weight, so it is money only beside the one number said.
const lonePounds = (text) => text.search(POUNDS) >= 0 && (wordsToNumbers(hindiNumbers(text.toLowerCase())).match(/\d[\d,.]*/g) || []).length === 1;
/** Every rule knows "50 rupees", so other money is read as that; the form says which one it heard. */
const asRupees = (text) => {
  text = text.replace(/(\d)\s*(dollars?|euros?)\s*(?:and\s+)?(\d{1,2})\s*cents?(?!\p{L})/giu, (m, d, w, c) => `${d}.${c.padStart(2, '0')} ${w}`)
    .replace(OTHER_AFTER, '$1 rupees').replace(OTHER_BEFORE, '$1rs ');
  return lonePounds(text) ? text.replace(POUNDS, '$1 rupees') : text;
};
/** The currency said, when it is not the group's: "dollars" for "dinner 50 dollars" in a rupee group. */
export function otherMoney(text, cur) {
  text = fromHindi(text || '');
  const same = (sign) => sign === cur || (sign === '$' && cur.endsWith('$')) || (sign === '₹' && /^(NPR|LKR) $/.test(cur));
  for (const [name, sign, after, before] of MONEY_SAID) if (!same(sign) && (text.search(after) >= 0 || text.search(before) >= 0 || (/^[₹$€£฿¥]$/.test(sign) && text.includes(sign)) || (sign === '£' && lonePounds(text)))) return name;
  return null;
}

// Every amount as bare digits before any rule reads the text: "₹1,20,000/-", "Rs. 500.00", "1.5k", "850 rupees".
// Otherwise each rule would have to know every way to write one, and a comma could end a part.
const wholeNumbers = (text) => mixedNumbers(unstop(asRupees(text))
  .replace(/(\d)\.0{1,2}(?!\d)/g, '$1')
  .replace(/(\d)\s?\/-/g, '$1')
  .replace(/(?:₹|(^|[^\p{L}])(?:rs|inr)\b\.?)\s*(?=\d)/giu, (m, before) => (before || ' ')))
  .replace(/(\d),(?=\d{2,3}(?!\d))/g, '$1')
  .replace(/(\d+(?:\.\d+)?)\s?k(?![\p{L}\d])/giu, (m, n) => String(Math.round(n * 1000)))
  .replace(/(\d)\s*(?:rupees?|rupa[iy]e|rs|inr|bucks)(?![\p{L}\d])\.?/giu, '$1');

function normalize(text) {
  let s = ' ' + text.toLowerCase().replace(/[₹]/g, ' ').replace(/\b(rs|inr)\.?(?=\s*\d)/g, ' ') + ' ';
  s = s.replace(/\bfifty[\s-]fifty\b|\bhalf[\s-](and[\s-])?half\b/g, ' 50-50 ');
  s = hindiNumbers(s.replace(/\b(sau|hazaa?r|hajaa?r|lakh)(?=[,;.])/gu, '$1 '));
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

// Calendar dates, anywhere in the sentence: one rule per way of saying it. Each gives [year or null, month from 0, day], or a number of days ago.
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAY_WORDS = { a: 1, ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, che: 6, saat: 7, das: 10 };
const dayNo = (d) => DAY_WORDS[d.toLowerCase()] || ONES[d.toLowerCase()] || +d, monthNo = (m) => MONTHS.indexOf(m.slice(0, 3).toLowerCase());
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)', TH = '(?:\\s?(?:st|nd|rd|th))?', YEAR = '(?:,?\\s+(20\\d\\d))?';
const DAY = `(0?[1-9]|[12]\\d|3[01]|${Object.keys(ONES).filter((w) => w !== 'zero').join('|')})`, SMALL = `(\\d{1,2}|${Object.keys(DAY_WORDS).join('|')}|one|two|three|four|five|six|seven)`;
const DATES = [
  [`${DAY}${TH}\\s+(?:of\\s+)?${MONTH}${YEAR}`, (d, m, y) => [y, monthNo(m), dayNo(d)]],
  [`${MONTH}\\s+${DAY}${TH}${YEAR}`, (m, d, y) => [y, monthNo(m), dayNo(d)]],
  ['(\\d{1,2})[/.-](\\d{1,2})[/.-](20\\d\\d)', (d, m, y) => [y, m - 1, +d]],
  ['(20\\d\\d)-(\\d{1,2})-(\\d{1,2})', (y, m, d) => [y, m - 1, +d]],
  ['(?!1/[234]|2/3|3/4)(\\d{1,2})/(\\d{1,2})', (d, m) => [null, m - 1, +d]],
  [`${DAY}\\s+(?:tarikh|tareekh|tareek)`, (d) => [null, null, dayNo(d)]],
  ['on\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)', (d) => [null, null, +d]],
  [`${SMALL}\\s+(?:days?|din)\\s+(?:ago|before|back|pehle|pahle)`, (n) => dayNo(n)],
  [`${SMALL}\\s+(?:weeks?|hafte|hafta)\\s+(?:ago|before|back|pehle|pahle)`, (n) => 7 * dayNo(n)],
].map(([re, read]) => [new RegExp(`(^|[\\s,;(])(?:(?:on|dated?)\\s+(?:the\\s+)?)?${re}(?:\\s+(?:ko|ka|ke|ki|wala|wale|wali))?(?=[\\s,;.)]|$)`, 'iu'), read]);
// Without a year: the last time that day was, or the next one when that is near ("flight on 5 january", said in december).
function dayFrom([y, mo, d], now) {
  const t = new Date(now), at = (yy, mm) => { const x = new Date(yy, mm, d, 12); return x.getDate() === d ? x.getTime() : null; };
  if (mo != null && (mo < 0 || mo > 11)) return null;
  if (y) return at(+y, mo);
  const near = mo == null ? [-2, -1, 0].map((k) => at(t.getFullYear(), t.getMonth() + k)) : [-1, 0, 1].map((k) => at(t.getFullYear() + k, mo));
  return near.filter((x) => x && x - now < (mo == null ? 1 : 45) * 864e5).pop() || null;
}
/** The first calendar date in the text: { time, said, text without it }, or null. */
function takeDate(text, now = Date.now()) {
  if (!/\d|tar|ago|back|before|p[ae]hle|uary|march|april|june|july|august|ember|october/iu.test(text) || (/\b(?:split|ratio)\b/iu.test(text) && !/\p{L}{3}/u.test(text))) return null;
  for (const [re, read] of DATES) {
    const m = text.match(re), v = m && read(...m.slice(2));
    if (v == null) continue;
    const time = typeof v === 'number' ? new Date(now).setHours(12, 0, 0, 0) - v * 864e5 : dayFrom(v, now);
    if (time) return { time, at: m.index, said: m[0].slice(m[1].length), text: `${text.slice(0, m.index)}${m[1]}${text.slice(m.index + m[0].length)}`.replace(/^[\s,;]+|[\s,;]+$/gu, '') };
  }
  return null;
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
    .replace(/\bse\s+(?:\p{L}+\s+)+?li(?:ye|ya|e)\b/giu, (m) => hindiDigits(m))
    .replace(/\bse\s+([\d,.]+)\s+li(?:ye|ya|e)\b/giu, 'se $1 udhaar liye')
    .replace(/\b(do|teen|cha+r|paanch|chhe|saat|aath)\s+(?=logo?n?\b)/giu, (m, n) => `${HN[n.toLowerCase()]} `)
    .replace(/\bbook\s+(?:kiya|kiye|ki|kar\p{L}*)\b(?:\s+(?:diya|di))?/giu, 'diya')
    .replace(/\bparson?\b/giu, 'day before yesterday')
    .replace(/((?:^|\d|[,.])\s*)(\p{L}+)\s+la(?:ya|yi|ye|i)\b/giu, (m, a, w) => (CAT_OF[w.toLowerCase()] ? m : `${a}${w} ne diya`))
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
// "paanch sau", "ek hazaar" as digits, the other words as they were.
const HINDI_WORD = `(?:\\d+|sa+d?dh?e|sava|sawa|paune|pone|dedh|dha+i|adhai|${Object.keys(HN).sort((a, b) => b.length - a.length).join('|')})`, HINDI_AMOUNT = new RegExp(`(^|[^\\p{L}\\p{N}])((?:${HINDI_WORD}\\s+)+(?:sau|hazaa?r|hajaa?r|lakh)(?!\\p{L})(?:\\s+(?:${HINDI_WORD}|sau|hazaa?r|hajaa?r)(?![\\p{L}\\p{N}]|\\s*%|-\\d))*)`, 'giu');
const hindiDigits = (text) => text.replace(HINDI_AMOUNT, (m, before, said, at, all) => (/^\s+saa?th(?!\p{L})/iu.test(all.slice(at + m.length)) ? m : before + hindiNumbers(said.toLowerCase()).trim())); // "teen sau saath" is 360 or "300 with"
// Money going back, said so that the giver is easy to mix up: "Rahul ke 500 lauta diye" is mine to Rahul, "Rahul received 500 from me" too.
function plainPayBack(text, re, hasKal) {
  const day = '^(\\s*(?:(?:kal|aaj|today|yesterday)[\\s,]+)?)', end = '(?=\\s*(?:$|[.,;]|today|yesterday|kal|aaj))', gone = '(?:lauta|wapas|chuka|bhej)\\s*(?:kar\\s+)?(?:diy[ae]|di|kiy[ae]|ki)|lauta(?:y[ae]|e)|chuka(?:y[ae]|e)|bhej[ae]|wapas';
  const lent = '(?:(?:ka|ke|k)(?:\\s+(?:udhaa?r|paise|paisa))?|se\\s+(?:udhaa?r\\s+)?li(?:y[ae]|e)(?:\\s+(?:hu[ae]|the))?)', me = '(?:i|main\\s+ne|maine|main|humne)\\s+', d = (a) => a.replace(/kal/iu, 'yesterday');
  return text
    .replace(/^\s*kal\s+(?=(?:paid|gave|returned|sent|settled|repaid|cleared|bought|lent|borrowed|took)\s+(?:up|back|my|₹?\d|an?\s|\p{L}+\s+(?:back\s+|k[aei]\s+|a\s+)?₹?(?:\d|loan)))/iu, (m) => (hasKal ? m : 'yesterday I '))
    .replace(re(`${day}#P\\s+${lent}\\s+#N\\s+#P\\s+ne\\s+(?:${gone})${end}`), (m, a, x, n, y) => `${d(a)}${y} paid back ${x} ${n}`)
    .replace(re(`${day}#P\\s+ne\\s+#P\\s+${lent}\\s+#N\\s+(?:${gone})${end}`), (m, a, y, x, n) => `${d(a)}${y} paid back ${x} ${n}`)
    .replace(re(`${day}(?:${me})?#P\\s+${lent}\\s+#N\\s+(?:${me})?(?:${gone})${end}`), (m, a, x, n) => `${d(a)}I paid back ${x} ${n}`)
    .replace(re(`${day}(?:${me})?#P\\s+ko\\s+#N\\s+(?:bhej\\s+diy[ae]|mil\\s+gay[ae]\\s+(?:mujhse|mujh\\s+se))${end}`), (m, a, x, n) => `${d(a)}I paid back ${x} ${n}`)
    .replace(re(`${day}#P\\s+ne\\s+(?:apna\\s+(?:udhaa?r\\s+)?#N\\s+chuka(?:\\s+diy[ae]|y[ae])|#N\\s+chuka(?:y[ae]|\\s+diy[ae]))${end}`), (m, a, x, n, k) => `${d(a)}${x} paid me back ${n || k}`)
    .replace(re(`${day}#P\\s+(?:has\\s+)?received\\s+#N\\s+from\\s+(?:me|#P)${end}`), (m, a, x, n, y) => `${d(a)}${y || 'I'} paid back ${x} ${n}`)
    .replace(re(`${day}(?:i\\s+)?(?:have\\s+)?(?:upi|gpay|paid|sent|gave|transferred)\\s+(?:#N\\s+to\\s+#P|#P\\s+#N)\\s+(?:for|as|in)\\s+(?:the\\s+)?settl(?:ing|ement)(?:\\s+up)?${end}`), (m, a, n, x, y, k) => `${d(a)}I paid back ${x || y} ${n || k}`)
    .replace(re(`${day}i\\s+owed\\s+#P\\s+#N\\s+and\\s+(?:have\\s+)?(?:paid|sent|gave|returned)\\s+(?:it|that|him|her|them)(?:\\s+back)?${end}`), (m, a, x, n) => `${d(a)}I paid back ${x} ${n}`)
    .replace(re(`${day}(?:i\\s+)?took\\s+(?:back\\s+#N|#N\\s+back)\\s+from\\s+#P${end}`), (m, a, n, k, x) => `${d(a)}${x} paid me back ${n || k}`);
}
// "chai 60 Amit": paid by Amit, or shared with him? Gives the name as said and the sentence with him as the payer; null when the words already say it.
export function payerDoubt(said, r, people) {
  if (!r?.amount || r.kind === 'settle' || r.slots?.paid !== 'assumed') return null;
  const t = (said || '').trim().replace(/[.,।!?\s]+$/u, ''), m = t.match(/^(.*?([\p{L}\p{M}\d.]+))[\s,]+([\p{L}\p{M}]+)$/u), key = (x) => fromHindi(x).toLowerCase().trim().split(/\s+/)[0];
  if (!m || !/\d/.test(m[1]) || !(/\d$|^(?:rs|rupees?|rupay?e|rupaye)$/iu.test(key(m[2])) || CAT_OF[key(m[2])])) return null;
  const known = people.filter((p) => key(p.name) === key(m[3]));
  if (known.length !== 1 || known[0].id === 'me' || Object.keys(r.paid).includes(known[0].id) || people.some((p) => p !== known[0] && m[1].toLowerCase().split(/[\s,]+/).some((w) => key(w) === key(p.name)))) return null;
  return Object.keys(r.split?.parts || {}).some((k) => k === known[0].id) ? { name: m[3], text: `${m[1]} paid by ${m[3]}` } : null;
}
// The words speak of a loan or a pay-back, but what was understood is not one person's money for one other: worth a look before saving.
export function loanDoubt(said, r, people) {
  const t = fromHindi(said || '').toLowerCase(), loan = /\b(?:udhaa?r\p{L}*|loan|lent|lend|borrow(?:ed)?|ow(?:e|es|ed)|debt|karz\p{L}*|len[ae]\s+ha(?:i|in)|den[ae]\s+ha(?:i|in)|miln[ae]|mileng[ae]|mileg[ai])(?!\p{L})/u.test(t), back = /\b(?:wapas|lauta\p{L}*|returned|repaid|(?:paid|give[ns]?|gave|sent)\s+(?:me\s+)?back)(?!\p{L})/u.test(t);
  if (!r?.amount || r.kind === 'settle' || !(loan || back) || /\b(?:emi|(?:car|home|bike|education|personal|bank)\s+loan)\b/u.test(t) || (r.category === 'travel' && /\bwapas\b/u.test(t))) return false;
  const by = Object.keys(r.paid || {}), to = Object.keys(r.split?.parts || {}).filter((k) => r.split.parts[k]);
  if (r.split?.mode !== 'equal' && to.length > 1) return false;
  if (by.length !== 1 || !to.length || to.includes(by[0])) return true;
  // Two people, but the words are in no order that says for certain who gave: "Amit 1200 udhaar".
  const names = people.flatMap((p) => { const n = fromHindi(p.name).trim(); return [n, n.split(/\s+/)[0]]; }).filter((n) => n.length > 1).sort((a, b) => b.length - a.length);
  const P = `(${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') || '(?!)'})(?![\\p{L}\\p{N}])`, re = (x) => new RegExp(x.replace(/#P/g, P), 'giu'), N = '(?:₹|rs\\.?)?\\s*\\d[\\d,.]*(?:\\s*(?:rupees|rupay?e|rs))?', more = '(?!\\s*(?:,|and\\s|aur\\s)\\s*#P)';
  const text = hindiDigits(fromHindi(heardText(said, people))), plain = hindiOwing(text, names) || plainLoans(plainPayBack(text, (x) => re(x.replace(/#N/g, '(?:₹|rs\\.?)?\\s*(\\d[\\d,]*(?:\\.\\d+)?)')), false), re);
  return !(by.length === 1 && to.length > 1) && !re(`(?:^|\\s|,)(?:(?:i\\s+|#P\\s+)?lent\\s+(?:(?:me|#P)\\s+${N}|${N}\\s+to\\s+(?:me|#P))|(?:i|#P)\\s+owes?\\s+(?:me|#P)|(?:i\\s+|#P\\s+)?borrowed\\s+${N}\\s+from\\s+(?:me|#P)|paid\\s+.*\\bfor\\s+(?:me|#P))${more}`).test(plain);
}
// Loans and pay-backs in Hindi, in any word order, by the small word after each name: ne gives or takes, ko gets, se is taken from.
const OWING_FILL = new Set(['rupaye', 'rupay', 'rupees', 'rs', 'paise', 'paisa', 'hai', 'hain', 'the', 'tha', 'thi', 'kar', 'uske', 'uska', 'unke', 'apna', 'apne', 'ka', 'ke', 'ki', 'hi', 'de', 'hue', 'hua', 'abhi', 'gaye', 'gaya', 'gayi', 'bhi']);
const OWING = [['loan', /^(?:udhaa?r|loan|karz\p{L}*)$/u], ['give', /^(?:diy[ae]|di|kiy[ae]|dey)$/u], ['take', /^(?:liy[ae]|lie|li|le)$/u], ['mustGive', /^den[aei]$/u], ['mustTake', /^(?:len[aei]|miln[aei]|mileng[ae]|mileg[ai])$/u], ['back', /^(?:wapas|vapas|wapis|lauta|lautay[ae]|lautaye|chuka|chukay[ae]|chukaye)$/u], ['got', /^mil[aei]?$/u], ['due', /^ba+ki$/u]];
function hindiOwing(text, names) {
  const day = text.match(/^\s*(kal|aaj|today|yesterday)[\s,]+|[\s,]+(kal|aaj|today|yesterday)(?=[\s,.]|$)/iu), toks = (day ? text.replace(day[0], ' ') : text).match(new RegExp(`(?:${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') || '(?!)'})(?!\\p{L})|\\d[\\d,.]*|\\p{L}+`, 'giu')) || [];
  const isName = new Set(names.map((n) => n.toLowerCase())), who = { ne: [], ko: [], se: [], ka: [], par: [] }, has = {}; let amount = null;
  for (let i = 0; i < toks.length; i++) {
    const w = toks[i].toLowerCase(), next = (toks[i + 1] || '').toLowerCase(), mine = /^(?:maine|mujhe|mujhko|mujhse|mer[aei])$/u.test(w) ? { maine: 'ne', mujhe: 'ko', mujhko: 'ko', mujhse: 'se' }[w] || 'ka' : null;
    if (mine === 'ka' && /^(?:upar|paas)$/u.test(next)) { who.par.push('me'); i++; } else if (mine === 'ko' && has.mustGive) who.ko.unshift('me'); // "Deepak ko 400 dene hai mujhe": I give
    else if (mine) who[mine].push('me');
    else if (isName.has(w) || ((w === 'main' || w === 'mujh') && /^(?:ne|se|ko|par|pe)$/u.test(next))) {
      const role = /^k[ae]$/u.test(next) && /^(?:upar|paas)$/iu.test(toks[i + 2] || '') ? 'par' : /^k[aei]$/u.test(next) ? 'ka' : /^(?:par|pe)$/u.test(next) ? 'par' : /^(?:ne|ko|se)$/u.test(next) ? next : next === 'mujhse' ? 'ne' : null;
      if (!role) return null;
      who[role].push(isName.has(w) ? toks[i] : 'me'); i += next === 'mujhse' ? 0 : role === 'par' && /^k/u.test(next) ? 2 : 1;
    } else if (/^\d/u.test(w)) { if (amount) return null; amount = w; } else { const kind = OWING.find(([, re]) => re.test(w)); if (kind) has[kind[0]] = true; else if (!OWING_FILL.has(w)) return null; }
  }
  const { ne, ko, se, ka, par } = who, all = [...ne, ...ko, ...se, ...ka, ...par], others = new Set(all.filter((x) => x !== 'me')), other = (x, y) => (x === 'me' ? y : 'me');
  if (!amount || !others.size || others.size > 2 || Object.values(who).some((l) => l.length > 2) || (ko.length > 1 && !has.mustGive)) return null;
  let from, to, how;
  if (has.mustGive) { how = 'owes'; from = ko.length > 1 || (ko.length && ka.length) ? ko[0] : ka.length || ko[0] !== 'me' ? 'me' : null; to = ko[1] || ka[0] || (ko[0] === 'me' ? null : ko[0]); } else if (has.mustTake) { how = 'owes'; from = se[0]; to = ko[0] || 'me'; } else if (has.due) { how = 'owes'; from = par[0]; to = ka[0] || 'me'; } else if (par.length && ka[0] === 'me' && !has.give && !has.take) { how = 'owes'; from = par[0]; to = 'me'; } else if (par[0] === 'me' && ka.length && has.loan) { how = 'owes'; from = 'me'; to = ka[0]; } else if (has.back) { how = 'back'; if (has.got) { from = se[0]; to = ko[0] || 'me'; } else if (!has.give && !/^(?:lautay|chukay)/u.test(toks.find((t) => OWING[5][1].test(t.toLowerCase())).toLowerCase())) return null; else { from = ne[0] || 'me'; to = ko[0] || se[0] || ka[0] || (ne[0] && ne[0] !== 'me' ? 'me' : null); } } else if (has.take && se.length) { how = 'lent'; from = se[0]; to = ne[0] || other(se[0], null); } else if (has.loan && has.give && ko.length) { how = 'lent'; from = ne[0] || other(ko[0], null); to = ko[0]; }
  if (!from || !to || from === to) return null;
  const name = (x) => (x === 'me' ? 'I' : x), on = day ? `${(day[1] || day[2]).replace(/kal/iu, 'yesterday')} ` : '';
  if (how === 'owes') return `${on}${name(from)} ${from === 'me' ? 'owe' : 'owes'} ${to} ${amount}`;
  if (how === 'back') return on + (to === 'me' ? `${from} paid me back ${amount}` : `${name(from)} paid back ${to} ${amount}`);
  return on + (to === 'me' ? `I borrowed ${amount} from ${from}` : `${name(from)} lent ${to} ${amount}`);
}
// Who owes whom, in one plain shape: "Rahul ko 500 udhaar diye" is my loan to him, "Rahul se 500 lene hain" he owes me.
function plainLoans(text, re) {
  // "sabko 200 udhaar diya", "mujhe sabse 200 lene hain": everyone, each of them.
  const SUM = '((?:₹|rs\\.?)?\\s*\\d[\\d,.]*)(?:\\s*(?:rupaye|rupay|rupees|rs))?\\s+', ALL_OF = 'sab(?:hi)?\\s*';
  for (const [x, to] of [[`(?:maine\\s+)?${ALL_OF}ko\\s+${SUM}udhaa?r\\s+diy[ae]`, 'I lent everyone $1'], [`${ALL_OF}ne\\s+mujh\\s*se\\s+${SUM}udhaa?r\\s+liy[ae]`, 'I lent everyone $1'], [`(?:(?:maine|main\\s+ne|i)\\s+)?${ALL_OF}se\\s+${SUM}udhaa?r\\s+(?:liy[ae]|lie|li)`, 'I owe everyone $1'],
    [`mujhe\\s+${ALL_OF}se\\s+${SUM}len[ae]\\s+hai?n?`, 'everyone owes me $1'], [`${ALL_OF}ko\\s+mujhe\\s+${SUM}den[ae]\\s+hai?n?`, 'everyone owes me $1'], [`mujhe\\s+${ALL_OF}ko\\s+${SUM}den[ae]\\s+hai?n?`, 'I owe everyone $1']]) text = text.replace(new RegExp(`^\\s*${x}\\s*$`, 'iu'), to);
  const day = '^(\\s*(?:(?:kal|aaj|today|yesterday)[\\s,]+)?)', end = '(?:\\s+(?:hai|hain|the|thi|tha))?(?=\\s*(?:$|[.,;]|today|yesterday|kal|aaj))';
  const owed = '(?:udhaa?r|loan|karz\\p{L}*)', gave = '(?:diy[ae]|di|de\\s+diy[ae])', took = '(?:liy[ae]|lie|li|le\\s+liy[ae])', I = '(?:(?:i|main\\s+ne|maine|main|humne)\\s+)?', fromMe = '(?:mujhse|mujh\\s+se|mere\\s+se)', a = '(?:₹|rs\\.?)?\\s*(\\d[\\d,]*(?:\\.\\d+)?)(?:\\s*(?:rupees|rupay?e|rs))?';
  const loan = `(?:${a}\\s+${owed}|${owed}\\s+(?:${gave}\\s+|${took}\\s+)?${a})`, must = '(?:still\\s+)?(?:(?:has|have|needs?|got|ought|should|must|had)(?:\\s+to)?|(?:is|am|has|have)\\s+(?:supposed|yet|due)\\s+to)\\s+(?:give|pay|return)(?:\\s+back)?';
  const when = (d) => d.replace(/kal/iu, 'yesterday'), say = (src, to) => { text = text.replace(re(src), (m, d, ...v) => `${when(d)}${to(...v)}`); };
  text = text.replace(/\bloaned\b/giu, 'lent').replace(/\b(?:has|have|had)\s+(?=(?:already\s+)?(?:borrowed|lent|returned|repaid|taken)\b)/giu, '').replace(/\btaken\b/giu, 'took');
  say(`${day}(?:(?:i\\s+)?(?:have|has|need|want)\\s+to|i\\s+(?:should|must)|need\\s+to)\\s+(?:take|collect|get|receive)\\s+(?:back\\s+)?${a}\\s+(?:back\\s+)?from\\s+#P${end}`, (n, x) => `${x} owes me ${n}`);
  say(`${day}#P\\s+${must}\\s+${a}\\s+(?:back\\s+)?to\\s+(me|#P)${end}`, (x, n, y) => `${x} owes ${y} ${n}`);
  say(`${day}#P\\s+gave\\s+(me|#P)\\s+a\\s+loan\\s+of\\s+${a}${end}`, (x, y, z, n) => (/^me$/iu.test(y) ? `I borrowed ${n} from ${x}` : `${x} lent ${y} ${n}`));
  say(`${day}(?:i\\s+)?gave\\s+(?:${a}\\s+to\\s+#P|#P\\s+${a})\\s+(?:as|on)\\s+(?:a\\s+)?loan${end}`, (n, x, y, k) => `I lent ${x || y} ${n || k}`);
  say(`${day}(?:i\\s+am|i['’]?m)\\s+owed\\s+${a}\\s+(?:by|from)\\s+#P${end}`, (n, x) => `${x} owes me ${n}`);
  say(`${day}#P\\s+(?:hasn['’]?t|has\\s+not|didn['’]?t|did\\s+not)\\s+(?:yet\\s+)?(?:paid|pay|returned?|given?|give)\\s+(?:me\\s+)?(?:back\\s+)?(?:my\\s+|the\\s+)?${a}(?:\\s+back)?(?:\\s+yet)?${end}`, (x, n) => `${x} owes me ${n}`);
  say(`${day}#P\\s+${must}\\s+my\\s+${a}(?:\\s+back)?${end}`, (x, n) => `${x} owes me ${n}`);
  say(`${day}(?:a\\s+)?loan\\s+(?:of\\s+)?(?:${a}\\s+(to|from)\\s+#P|(to|from)\\s+#P\\s+(?:of\\s+)?${a})${end}`, (n, w, x, v, y, k) => (/to/iu.test(w || v) ? `I lent ${x || y} ${n || k}` : `I borrowed ${n || k} from ${x || y}`));
  say(`${day}#P\\s+(?:paid\\s+off|cleared)\\s+(?:his|her|the|their)\\s+(?:debt|loan|dues?)\\s+(?:of\\s+)?${a}${end}`, (x, n) => `${x} paid me back ${n}`);
  say(`${day}#P\\s+${a}\\s+(?:and|aur)\\s+(me|i|#P)\\s+${a}\\s+paid(?=\\s)`, (x, n, y, z, k) => `${x} paid ${n} and ${/^(?:me|i)$/iu.test(y) ? 'I' : y} paid ${k}`);
  say(`${day}(?:i\\s+)?paid\\s+#P\\s+(?:his|her|their)\\s+${a}${end}`, (x, n) => `I paid back ${x} ${n}`);
  say(`${day}#P\\s+still\\s+owes\\s+(me|#P)\\s+${a}${end}`, (x, y, z, n) => `${x} owes ${y} ${n}`);
  say(`${day}i\\s+still\\s+owe\\s+#P\\s+${a}${end}`, (x, n) => `I owe ${x} ${n}`);
  say(`${day}#P\\s+${must}\\s+(me|#P)\\s+${a}${end}`, (x, y, z, n) => `${x} owes ${y} ${n}`);
  say(`${day}i\\s+${must}\\s+(?:#P\\s+${a}|${a}\\s+to\\s+#P)${end}`, (x, n, k, y) => `I owe ${x || y} ${n || k}`);
  say(`${day}(?:i\\s+)?gave\\s+(?:#P\\s+a\\s+loan\\s+of\\s+${a}|a\\s+loan\\s+of\\s+${a}\\s+to\\s+#P)${end}`, (x, n, k, y) => `I lent ${x || y} ${n || k}`);
  say(`${day}#P\\s+(?:borrowed|took)\\s+(?:a\\s+loan\\s+of\\s+)?${a}\\s+from\\s+(?:me|#P)${end}`, (x, n, y) => `${y || 'I'} lent ${x} ${n}`);
  say(`${day}#P\\s+(?:lent|loaned)\\s+(?:me\\s+${a}|${a}\\s+to\\s+me)${end}`, (x, n, k) => `I borrowed ${n || k} from ${x}`);
  say(`${day}#P\\s+loaned\\s+#P\\s+${a}${end}`, (x, y, n) => `${x} lent ${y} ${n}`);
  say(`${day}(?:i\\s+)?took\\s+(?:a\\s+loan\\s+of\\s+)?${a}\\s+from\\s+#P${end}`, (n, x) => `I borrowed ${n} from ${x}`);
  say(`${day}(?:${I}#P\\s+k[aei]\\s+${a}\\s+(?:maine|main\\s+ne)\\s+${gave}|(?:i\\s+)?paid\\s+#P\\s+k[aei]\\s+${a}|${a}\\s+on\\s+behalf\\s+of\\s+#P)${end}`, (x, n, y, k, j, z) => `I paid ${n || k || j} for ${x || y || z}`);
  say(`${day}#P\\s+ne\\s+mer[aei]\\s+${a}\\s+${gave}${end}`, (x, n) => `${x} paid ${n} for me`);
  say(`${day}mer[aei]\\s+(\\p{L}+)\\s+${a}\\s+#P\\s+ne\\s+(?:${gave}|${took})${end}`, (w, n, x) => `${x} bought ${w} for me ${n}`);
  say(`${day}#P\\s+bought\\s+me\\s+(?:an?\\s+|the\\s+|some\\s+)?(\\p{L}+)\\s+(?:for\\s+)?${a}${end}`, (x, w, n) => `${x} bought ${w} for me ${n}`);
  say(`${day}#P\\s+k[aei]\\s+${a}\\s+#P\\s+ne\\s+${gave}${end}`, (x, n, y) => `${y} paid ${n} for ${x}`);
  return text;
}
// Said one after another, "without Vikram", "Amit paid": who paid comes before who shares, so neither takes the other's name.
function payerFirst(text, re) {
  const parts = text.split(/\s*,\s*/);
  if (parts.length < 2) return text;
  for (let i = 1; i < parts.length; i++) parts[i] = parts[i].replace(/^i\s+(?:didn['’]?t|did\s+not)\s+pay\s+(?=\p{L})/iu, '').replace(/^(\p{L}+)\s+tha\s+(\p{L}+)\s+nahi$/iu, (m, is, not) => (parts[0].toLowerCase().includes(not.toLowerCase()) ? `not ${not} ${is}` : m))
    .replace(re('^#P[\'’]s\\s+(?:card|wallet|pocket|phone\\s*pe|gpay)$'), (m, who) => `${who} paid`).replace(/\s+(?:were|was)\s+there$/iu, '').replace(/^((?:only|just|sirf)\s+)(?:the\s+)?(?:boys|girls|guys)\s+(?=\p{L})/iu, '$1')
    .replace(re('^#P\\s+ke\\s+paise(?:\\s+(?:the|lage))?$'), (m, who) => `${who} paid`)
    .replace(/^(?:sorry|i\s+mean|matlab)\s+(\p{L}+)$/iu, (m, is) => { const was = CAT_OF[is.toLowerCase()] && parts[0].split(/[^\p{L}]+/u).filter((w) => CAT_OF[w.toLowerCase()]); return was?.length === 1 && was[0].toLowerCase() !== is.toLowerCase() ? `not ${was[0]} ${is}` : m; });
  // "Amit paid", then "no, Sneha": a name alone after the payer.
  for (let i = 2; i < parts.length; i++) if (re('^(?:i|me|#P)\\s+paid$').test(parts[i - 1])) parts[i] = parts[i].replace(re('^(?:no|sorry|nahi)\\s+#P$'), (m, who) => `${who} paid`);
  const payer = re('^(?:(?:i|me|#P)\\s+paid|maine\\s+(?:diy[ae]|pay\\s+kiy[ae])|#P\\s+ne\\s+(?:diy[ae]|pay\\s+kiy[ae])(?:\\s+(?:tha|the))?|paid\\s+by\\s+(?:me|#P))[.]?$'), share = re('^(?:(?:not|without|except|remove|only|sirf|just|with|for|between)\\s.*|(?:me|i|main|#P)\\s+(?:and|aur)\\s+(?:me|main|#P)|.*\\s(?:wasn[\'’]?t|was\\s+not|didn[\'’]?t|doesn[\'’]?t|does\\s+not|skipped|nahi|ko\\s+(?:hata|chhod|nikal)\\p{L}*)(?:\\s.*)?)$');
  const is = (r, x) => { r.lastIndex = 0; return r.test(x); };
  // "Amit paid 1200 for dinner", then "no, Sneha paid": the payer said last is the one, and the first is gone.
  const later = re('^(?:(?:no|nahi|sorry|actually|wait|oh)\\s+)*((?:i|me|#P)\\s+paid|maine\\s+diy[ae]|#P\\s+ne\\s+diy[ae]|paid\\s+by\\s+(?:me|#P))[.]?$'), first = re('^(?:i|#P)\\s+paid\\s+((?:₹|rs\\.?)?\\s*\\d[\\d.]*(?:\\s*(?:rupees|rs))?)\\s+for\\s+(?:the\\s+|a\\s+)?(\\p{L}+(?:\\s+\\p{L}+)?)(?=$|\\s+(?:with|for|except|without|only)\\s)');
  const last = parts.reduce((p, x, k) => (k && is(later, x) ? k : p), -1);
  if (last > 0 && is(first, parts[0])) { first.lastIndex = later.lastIndex = 0; parts[0] = parts[0].replace(first, (...m) => `${m[m.length - 3]} ${m[m.length - 4]}`); parts[last] = parts[last].replace(later, (...m) => m[1]); for (let k = last - 1; k > 0; k--) if (is(later, parts[k])) parts.splice(k, 1); }
  for (let i = 1; i < parts.length; i++) {
    const before = parts.slice(0, i).join(', ');
    if (/\bpaid\b|\b(?:ne|maine)\s/iu.test(before)) parts[i] = parts[i].replace(/^paid\s+by\s+(.+)$/iu, (m, who) => (/^me$/iu.test(who) ? 'I paid' : `${who} paid`)); // the payer said last is the one
    if (/\d/.test(before)) parts[i] = parts[i].replace(/^((?:₹|rs\.?)?\s*\d[\d.]*(?:\s*(?:rupees|rs))?)\s+(?:tha|thi|the|hua|hue)$/iu, 'actually $1');
  }
  for (let i = 2; i < parts.length; i++) {
    if (!is(payer, parts[i])) continue;
    let at = i;
    while (at > 1 && !/\d/.test(parts[at - 1]) && !is(payer, parts[at - 1]) && is(share, parts[at - 1])) at--;
    // "paid by Amit, not Amit, Sneha paid" corrects the payer.
    const before = ` ${parts.slice(0, at).join(' ').toLowerCase()} `;
    if (at === i || parts.slice(at, i).some((x) => /^not\s/iu.test(x) && before.includes(` ${x.slice(4).trim().toLowerCase()} `))) continue;
    parts.splice(at, 0, parts.splice(i, 1)[0]);
  }
  return parts.join(', ');
}
// The same in Hindi: who ate it, who sells it, how many we were.
function plainHindi(text, re) {
  const N = '((?:₹|rs\\.?)?\\s*\\d[\\d,.]*)(?:\\s*(?:rupaye|rupay|rupees|rs))?', ate = '(?:kha+(?:y[aei]|i|e)?|pi(?:y[aei])?|pee|dekh[iea])', who = '(main|mai|maine|me|#P)', me = (x) => (/^(?:main|mai|maine|me)$/iu.test(x) ? 'me' : x);
  return text
    .replace(/(\p{L}{3,})\s+wa+l[aei]\s+(?:ne|ko)\s+(?=(?:₹|rs\.?)?\s*\d)/giu, '$1 ').replace(new RegExp(`^(\\p{L}{3,}\\s+)${N}\\s+liy[ae]\\s*$`, 'iu'), '$1$2')
    .replace(/(\d{1,2})\s+log\s+(\d{2,5})\s+\2(?:\s+(?:rupaye|rupay|rupees|rs))?\s*$/iu, (m, n, each) => `${n * each}`)
    .replace(/(\s)(?:\d{1,2}|do|teen|cha+r|pa+nch)\s+(?:log(?:on|o)?|ra+t(?:on)?|din(?:on)?)\s+k[aei]\s+(?:liye\s+)?(?=(?:₹|rs\.?)?\s*\d)/giu, '$1')
    .replace(re('^(?:humne|hum\\s+sab\\s*ne|sab\\s*ne|sabhi\\s+ne)\\s+(?:mil\\s*(?:ke|kar)\\s+)?(\\p{L}+(?:\\s+\\p{L}+)?)\\s+(?:kiy[ae]|kha+y[aei]|piy[aei]|pi|dekh[iea]|ki)\\s+(.*(?:#P\\s+ne\\s+(?:pay\\s+kiy[ae]|(?:de\\s+)?diy[ae]|bhar[ae]|pais[ae]\\s+diy[ae])|paid\\s+by\\s+#P))\\s*$'), (m, thing, rest) => `${thing} ${rest}`)
    .replace(re(`${N}\\s+(?:sirf|only)\\s+#P\\s+ne\\s+k(?:i|iya|iye)\\s*$`), (m, n, p) => `${n} only for ${p}`)
    .replace(re(`^hum\\s+(?:do|teen|cha+r|\\d)\\s+(?:log\\s+)?(?:(?:gay[ei]|the|thay)\\s+)+(\\p{L}+)\\s+${who}\\s+aur\\s+${who}\\s+${N}\\s*$`), (m, thing, a, x, b, y, n) => `${thing} ${n} only for ${me(a)} and ${me(b)}`)
    .replace(re(`${N}\\s+(?:k[aei]\\s+)?(?:,\\s*)?pais[ae]\\s+#P\\s+ne\\s+(?:de\\s+)?diy[ae]\\s*$`), (m, n, p) => `${n} paid by ${p}`)
    .replace(re(`^(?:sirf\\s+)?${who}\\s+aur\\s+${who}\\s+ne\\s+(\\p{L}+(?:\\s+\\p{L}+)?)\\s+${ate}\\s+${N}(?:\\s+k[aei])?\\s*$`), (m, a, x, b, y, thing, n) => `${thing} ${n} only for ${me(a)} and ${me(b)}`)
    .replace(re(`^(.*\\p{L})\\s+${N}(?:\\s+k[aei])?\\s+(?:sirf\\s+)?#P\\s+ne\\s+(?:akele\\s+)?${ate}\\s*$`), (m, thing, n, p) => `${thing} ${n} only for ${p}`)
    .replace(re(`^hum\\s+(?:do|teen|cha+r|\\d)\\s+(?:log\\s+)?(?:the|thay)\\s+#P\\s*(?:,\\s*|\\s)(?:aur\\s+)?(?:#P\\s+)?(?:aur\\s+)?(?:main|mai|me)\\s*,?\\s+(\\p{L}.*?)\\s+${N}\\s*$`), (m, a, b, thing, n) => `${thing} ${n} only for ${a}${b ? ` and ${b}` : ''} and me`);
}
// Small everyday turns of phrase, put the plain way round.
/** Loans and shares of several people at once: "everyone has to give me 250", "Amit and Sneha owe me 400", "I owe Amit and Sneha 200 each". */
function plainMany(text, re, sizeWith) {
  const n = '((?:₹|rs\\.?)?\\s*\\d[\\d,.]*)(?:\\s*(?:rupees|rupaye|rupay|rs))?', num = (x) => +x.replace(/[^\d.]/g, '').replace(/\.$/, ''), all = '(?:everyone|everybody|all\\s+of\\s+(?:them|you)|sab(?:hi)?(?:\\s+log)?|each\\s+(?:person|one|of\\s+(?:them|you)))', why = '(?:\\s+(?:back\\s+)?for\\s+(?:the\\s+)?(\\p{L}+))?', end = '\\s*[.]?\\s*$', must = '(?:has|have|needs?|had)\\s+to|should|must|will|shall';
  const say = (src, to) => { text = text.replace(re(`^\\s*${src}${end}`), (m, ...v) => to(...v)); }, of = (w) => (w ? ` for ${w}` : '');
  say(`${all}\\s+(?:${must})\\s+(?:give|pay|send)\\s+me\\s+${n}(?:\\s+each)?${why}`, (x, w) => `everyone owes me ${x}${of(w)}`);
  say(`(?:i\\s+)?(?:have\\s+to\\s+|need\\s+to\\s+|need\\s+|want\\s+|will\\s+)?(?:collect|take|get|need|want)?\\s*${n}(?:\\s+each)?\\s+from\\s+${all}${why}`, (x, w) => `everyone owes me ${x}${of(w)}`);
  say(`${all}\\s+(?:log\\s+)?mujhe\\s+${n}\\s+(?:denge|dega|de\\s+do|dena)`, (x) => `everyone owes me ${x}`);
  say(`#P\\s+(?:will|shall)\\s+(?:give|pay|send|return)\\s+(?:me\\s+(?:back\\s+)?${n}|(?:back\\s+)?${n}\\s+to\\s+me)${why}`, (p, x, y, w) => `${p} owes me ${x || y}${of(w)}`);
  say(`(i|#P)\\s+(?:will|shall)\\s+pay\\s+${n}\\s+for\\s+(?:the\\s+)?(\\p{L}+)`, (p, who, x, w) => `${p} paid ${x || who} for ${w}`);
  say(`(?:i|we)\\s+need(?:ed)?\\s+${n}(?:\\s+more)?\\s+for\\s+(?:the\\s+)?(\\p{L}+)`, (x, w) => `${w} ${x}`);
  say(`${all}\\s+(?:gave|lent)\\s+#P\\s+${n}(?:\\s+each)?`, (p, x) => `${p} owes everyone ${x}`);
  say(`mujhe\\s+#P\\s+ko\\s+${n}\\s+(?:[vw]apas\\s+|lauta\\w*\\s+)?(?:karne|dene|lautane|dena|karna)(?:\\s+hai?n?)?`, (p, x) => `I owe ${p} ${x}`);
  const list = (l) => [...l.matchAll(re('#P'))].map((m) => m[1]), many = (l) => list(l).length > 1, sum = (l, x, each) => (each ? num(x) * list(l).length : num(x)), plus = (l) => list(l).join(', ').replace(/, ([^,]*)$/, ' and $1');
  const owe = (l, x, each, w) => many(l) && `${w || 'loan'} ${sum(l, x, each)} paid by me for ${plus(l)}`, due = (l, x, each) => many(l) && `loan ${sum(l, x, each)} paid by ${plus(l)} only for me`;
  const sayList = (src, to) => { text = text.replace(re(`^\\s*${src}${end}`), (m, ...v) => to(...v) || m); }, I = '(?:(?:maine|main\\s+ne)\\s+)?', give = '(?:diy[ae]|di|de\\s+diy[ae])', take = '(?:liy[ae]|li|le\\s+liy[ae])', due2 = '(?:hai?n?|the|tha)', lend = '(?:udhaa?r|loan)';
  sayList(`#L\\s+(?:owe|${must})\\s+(?:(?:give|pay)\\s+)?me\\s+${n}(\\s+each)?${why}`, owe);
  sayList(`(?:i\\s+)?(?:lent|gave)\\s+#L\\s+${n}(\\s+each)?(?:\\s+(?:as\\s+a\\s+)?loan)?${why}`, owe);
  sayList(`#L\\s+ko\\s+mujhe\\s+${n}(\\s+each)?\\s+den[ae]\\s+${due2}`, owe);
  sayList(`mujhe\\s+#L\\s+se\\s+${n}(\\s+each)?\\s+len[ae]\\s+${due2}`, owe);
  sayList(`${I}#L\\s+ko\\s+${n}(\\s+each)?\\s+${lend}\\s+${give}`, owe);
  say(`(?:i\\s+)?lent\\s+(?:#P\\s+${n}\\s+(?:and|aur)\\s+#P\\s+${n}|${n}\\s+to\\s+#P\\s+(?:and|aur)\\s+${n}\\s+to\\s+#P)`, (p, x, q, y, x2, p2, y2, q2) => `loan ${num(x || x2) + num(y || y2)} paid by me, ${p || p2} ${num(x || x2)} ${q || q2} ${num(y || y2)}`);
  sayList(`i\\s+(?:owe|(?:${must})\\s+(?:give|pay))\\s+#L\\s+${n}(\\s+each)?`, due);
  sayList(`#L\\s+lent\\s+me\\s+${n}(\\s+each)?`, due);
  sayList(`mujhe\\s+#L\\s+ko\\s+${n}(\\s+each)?\\s+(?:[vw]apas\\s+|lauta\\w*\\s+)?(?:den[ae]|karn[ae]|lautane)\\s+${due2}`, due);
  sayList(`(?:#L\\s+ne\\s+mujhe\\s+${n}(\\s+each)?\\s+${lend}\\s+${give}|${I}#L\\s+se\\s+${n}(\\s+each)?\\s+${lend}\\s+${take})`, (l, x, each, l2, x2, each2) => due(l || l2, x || x2, each || each2));
  say(`i\\s+(?:owe\\s+#P\\s+${n}\\s+(?:and|aur)\\s+#P\\s+${n}|borrowed\\s+${n}\\s+from\\s+#P\\s+(?:and|aur)\\s+${n}\\s+from\\s+#P)`, (p, x, q, y, x2, p2, y2, q2) => `loan ${num(x || x2) + num(y || y2)} paid by ${p || p2} ${num(x || x2)} and ${q || q2} ${num(y || y2)} only for me`);
  say(`${all}\\s+pays\\s+${n}\\s+for\\s+(?:the\\s+)?(\\p{L}+)`, (x, w) => `${w} ${x} each`);
  say(`har\\s+(?:ek|kisi|bande)\\s+k[aei]\\s+${n}\\s+(\\p{L}+(?:\\s+(?!k[aei]\\b)\\p{L}+)?)(?:\\s+k[aei])?`, (x, w) => `${w} ${x} each`);
  text = text.replace(re(`^(.*?\\d.*?)[\\s,]+(?:(?:he|she|they)\\s+|#P\\s+)(?:won['’]?t|will\\s+not|shouldn['’]?t|should\\s+not|doesn['’]?t\\s+have\\s+to)\\s+(?:pay|share|be\\s+paying)${end}`), (m, head, who) => { const named = who || [...head.matchAll(re('#P'))].map((x) => x[1]).filter((x, i, l) => l.indexOf(x) === i)[0]; return named ? `${who ? head : head.replace(re('#P\\s+(?=\\p{L}+)'), '')} except ${named}` : m; });
  text = text.replace(re(`[\\s,]+(?:(?:please\\s+)?(?:don['’]?t|do\\s+not|dont|no\\s+need\\s+to)\\s+(?:charge|count|include|add|bill|ask)|skip|ignore|leave)\\s+#L(?:\\s+(?:for\\s+(?:this|it|that)|out|in\\s+(?:this|it)))?${end}`), (m, l) => ` except ${plus(l)}`);
  text = text.replace(re(`[\\s,]+#L\\s+se\\s+(?:mat|na|nahi)\\s+len[ae]${end}`), (m, l) => ` except ${plus(l)}`);
  text = text.replace(re(`[\\s,]+#L\\s+(?:(?:do(?:es)?\\s*n['’]?t|do(?:es)?\\s+not|does?nt)\\s+(?:owe|pay)(?:\\s+(?:anything|any|for\\s+(?:this|it)))?|owes?\\s+nothing|pays?\\s+nothing)${end}`), (m, l) => ` except ${plus(l)}`);
  // One friend's share: "only 100 for Amit", "Amit had extra 200". The others share the rest.
  const first = text.match(/\d[\d,]*(?:\.\d+)?/u), total = first ? num(first[0]) : 0, rest = '(?:[\\s,]+(?:and\\s+|the\\s+)*(?:rest|remaining|others?|baa?ki)(?:\\s+(?:is\\s+|are\\s+)?(?:split\\s+|divided?\\s+)?(?:equal(?:ly)?|sab|all|everyone|barabar|same))?)?';
  const share = (src, pick) => { text = text.replace(re(`^(.*?\\d[\\d,.]*)[\\s,]+(?:so\\s+|but\\s+)?${src}${end}`), (m, head, ...v) => { const [who, x] = pick(v), all = x < total ? x : 0; return all && (head.match(/\d[\d,.]*/gu) || []).length === 1 ? `${head} ${who} ${+all.toFixed(2)} and rest equal` : m; }); };
  share(`only\\s+${n}\\s+(?:for|from)\\s+#P${rest}`, (v) => [v[1], num(v[0])]);
  share(`#P\\s+(?:${must}|pays|gives|owes)\\s*(?:give\\s+|pay\\s+)?only\\s+${n}${rest}`, (v) => [v[0], num(v[1])]);
  share(`#P[’']s\\s+(?:share|part)\\s+(?:is\\s+|was\\s+)?(?:only\\s+)?${n}${rest}`, (v) => [v[0], num(v[1])]);
  const two = `#P\\s+(?:${must}|pays|gives|owes)\\s*(?:give\\s+|pay\\s+)?only\\s+${n}`; // "Amit pays only 500 and Sneha pays only 100"
  text = text.replace(re(`^(\\D*\\d[\\d,.]*)[\\s,]+${two}[\\s,]+(?:and\\s+|aur\\s+)?${two}${rest}${end}`), (m, head, p, x, q, y) => (num(x) + num(y) < total ? `${head} ${p} ${num(x)} ${q} ${num(y)} and rest equal` : m));
  const more = (x, who) => { const count = sizeWith([who]); return x < total && count > 1 ? (total - x) / count + x : 0; };
  share(`#P\\s+(?:had|has|took|ate|ordered|pays|owes|(?:${must})\\s+(?:pay|give))\\s+(?:an?\\s+)?(?:extra\\s+${n}|${n}\\s+(?:extra|more))`, (v) => [v[0], more(num(v[1] || v[2]), v[0])]);
  share(`(?:${n}\\s+(?:extra|more)|extra\\s+${n})\\s+(?:for|from)\\s+#P`, (v) => [v[2], more(num(v[0] || v[1]), v[2])]);
  share(`#P\\s+k[aei]\\s+(?:${n}\\s+(?:extra|zyada)|(?:extra|zyada)\\s+${n})`, (v) => [v[0], more(num(v[1] || v[2]), v[0])]);
  text = text.replace(re(`[\\s,]+(?:two|three|four|five|\\d)\\s+shares\\s+(me|#P)\\s+(one|two|three|four|\\d)\\s+(me|#P)\\s+(one|two|three|four|\\d)(?:\\s+shares?)?${end}`), (m, a, a2, x, b, b2, y) => { const d = (w) => ({ one: 1, two: 2, three: 3, four: 4 })[w.toLowerCase()] || w; return ` ${a} ${d(x)} share ${b} ${d(y)} shares`; });
  // "only boys had beer me Amit Vikram 960, "we three went to spa 4500 me Sneha Vikram"
  text = text.replace(re(`^\\s*(?:only\\s+(?:the\\s+)?\\p{L}+\\s+had\\s+(?:the\\s+)?(\\p{L}+)|we\\s+(?:two|three|both|[23])\\s+(?:went\\s+(?:to|for)|did|had)\\s+(?:the\\s+|an?\\s+)?(\\p{L}+))\\s+(?:${n}\\s+)?me\\s+(?:and\\s+|aur\\s+)?#P(?:\\s+(?:and\\s+|aur\\s+)?#P)?(?:\\s+${n})?${end}`), (m, w1, w2, x, p, q, y) => (!x === !y ? m : `${w1 || w2} ${x || y} only for me${q ? `, ${p} and ${q}` : ` and ${p}`}`));
  // Three or more who paid together: "dinner 900 paid by Rahul, Priya and Deepak".
  text = text.replace(re(`\\bpaid\\s+by\\s+#L(?=\\s+only\\s+for\\s+me\\s*$|\\s*[.]?\\s*$)`), (m, l) => (list(l).length > 2 ? `${plus(l)} paid` : m));
  return text.replace(/^\s*(?:maine\s+)?sab\s*ko\s+(\d[\d,.]*)\s+(?:diye|diya|de\s+diye)\s*$/iu, 'I paid everyone $1');
}
/** How many share the bill: the group, and anyone named who is not in it. */
function sizeWith(who, people, members) {
  const low = (x) => fromHindi(x).toLowerCase().trim();
  return members.length + who.filter((w) => !/^(?:me|myself)$/i.test(w) && !people.some((p) => members.includes(p.id) && [low(p.name), low(p.name).split(/\s+/)[0]].includes(low(w)))).length;
}
/** A part of the bill that only some shared: "dinner 1200 including 400 drinks for Vikram". They pay it on top of their equal share of the rest. */
function partOf(text, people, members) {
  text = text.replace(/\bisme(?:in)?\s+se\s+(\d[\d,]*)\s+(\p{L}+)\s+(?:sirf\s+)?(\p{L}[^\d]*?)\s+k[aei]\s*$/iu, 'including $1 $2 for $3');
  const m = /\d.*\d/u.test(text) && text.match(/^(\D*?(\d[\d,]*)[^\d]*?)[\s,]+(?:(?:including|incl|of\s+which|out\s+of\s+which|isme(?:in)?(?:\s+se)?)\s+(?:₹|rs\.?)?\s*(\d[\d,]*)\s+(?:\p{L}+\s+){0,2}?(?:only\s+|sirf\s+)?for\s+|\p{L}+\s+(?:₹|rs\.?)?\s*(\d[\d,]*)\s+(?:of|out\s+of|from|in)\s+(?:that|it|this)\s+(?:is\s+|was\s+|were\s+)?(?:only\s+|just\s+)?for\s+)(\D+?)\s*[.]?\s*$/iu);
  if (!m) return text;
  const total = +m[2].replace(/,/g, ''), part = +(m[3] || m[4]).replace(/,/g, ''), who = m[5].trim().split(/\s*,\s*(?:and\s+|aur\s+)?|\s+(?:and|aur)\s+/iu).filter(Boolean), { re } = patternsOf(people);
  const count = sizeWith(who, people, members);
  if (count < 2 || part >= total || !who.length || who.length >= count || !who.every((w) => re('^(?:me|myself|#P)$').test(w))) return text;
  const each = +((total - part) / count + part / who.length).toFixed(2);
  return `${m[1]} ${who.map((w) => `${w} ${each}`).join(' ')} and rest equal`;
}
function plainEveryday(text, re) {
  return text
    .replace(/(^|[,;.]\s*)we\s+(?=gave\s+(?:₹|rs\.?)?\s*\d)/iu, '$1')
    .replace(/(\p{L}{3,}\s+)(\d{1,2})\s+for\s+(?=(?:₹|rs\.?)?\s*(\d+)(?![\d.,]*\s*(?:%|(?!(?:from|at|paid|by|in|on|only|with|split|for)\s)\p{L})))/giu, (m, thing, n, total) => (+total > +n && +total >= 10 && !/^(?:paid|for|gave|spent|cost|was|by|bill|only|rupees|rate)\s/iu.test(thing) ? thing : m)) // "samosa 4 for 80"
    .replace(re('\\bpaid\\s+(?:at|in|on|during|with|using)\\s+(?:the\\s+)?(?!\\d)\\p{L}+\\s+by\\s+(me|#P)'), (m, who) => `paid by ${who}`)
    .replace(re('#P[\'’]s\\s+(\\p{L}+)\\s+((?:₹|rs\\.?)?\\s*\\d[\\d,.]*)\\s+i\\s+(?:bought|paid|got|took)\\s*$'), (m, who, thing, n) => `${thing} ${n} paid by me for ${who}`)
    .replace(re('\\s+(?:only|sirf|just)\\s+#P\\s+(?:aur|and)\\s+#P\\s+(?:ne\\s+ki(?:ya|ye|i)?|did(?:\\s+(?:it|that))?|went|gaye|the)\\s*$'), (m, a, b) => ` only for ${a} and ${b}`)
    .replace(re('\\bfrom\\s+#P[\'’]s\\s+(?:pocket|wallet|card|money|account)'), (m, who) => `paid by ${who}`)
    .replace(re('(\\d)[\\s,]+#P[\\s,.]+#P\\s+(?:paid|ne\\s+(?:diy[ae]|di))\\s*[.]?\\s*$'), (m, n, a, b) => (a.toLowerCase() === b.toLowerCase() ? `${n} paid by ${b}` : m))
    .replace(/(\s)\d{1,2}\s+(?:glass(?:es)?|plates?|bottles?|cups?|packets?|pieces?|pcs)\s+for\s+(?=(?:₹|rs\.?)?\s*\d{2})/giu, '$1')
    .replace(re('\\s+#P\\s+(?:did\\s+the\\s+booking|had\\s+(?:the\\s+)?(?:cash|change))\\s*$'), (m, who) => ` paid by ${who}`)
    .replace(re('\\s+#P\\s+k[ie]\\s+(?:taraf|jeb|pocket)\\s+se(?=\\s|$)'), (m, who) => ` paid by ${who}`)
    .replace(re('\\s+#P\\s+was\\s+(?:sick|ill|asleep|sleeping|unwell)(?:\\s+so\\s+(?:he|she|they)\\s+(?:didn[\'’]?t|did\\s+not)\\s+\\p{L}+)?\\s*$'), (m, who) => ` except ${who}`)
    .replace(re('\\bput\\s+(?:it|that)\\s+on\\s+(?:him|her|them)\\s*$'), '')
    .replace(re('(\\s+for\\s+the\\s+\\p{L}+\\s+of\\s+us)\\s+#P\\s+paid\\s*$'), (m, a, who) => ` paid by ${who}`)
    .replace(re('\\s+#P\\s+(?:cleared|settled|handled)\\s+(?:it|that)\\s*$'), (m, who) => ` paid by ${who}`)
    .replace(re('\\s+#P\\s+sat\\s+(?:it\\s+)?out\\s*$'), (m, who) => ` except ${who}`)
    .replace(re('\\bfor\\s+#P\\s+((?:₹|rs\\.?)?\\s*\\d[\\d,.]*)\\s+from\\s+(me|#P)\\s*$'), (m, a, n, by) => `${n} paid by ${by} for ${a}`)
    .replace(re('^\\s*#P\\s+bought\\s+(?:herself|himself)\\s+(?:an?\\s+|the\\s+)?(.+?)\\s+((?:₹|rs\\.?)?\\s*\\d[\\d,.]*)(?:\\s+(i|#P)\\s+paid)?\\s*$'), (m, who, thing, n, by) => `${thing} ${n} paid by ${!by ? who : /^i$/iu.test(by) ? 'me' : by} only for ${who}`)
    .replace(/^\s*i\s+topped\s+up\s+/iu, 'i paid for ')
    .replace(/\s+i\s+had\s+(?:the\s+)?(?:change|cash)\s*$/iu, ' paid by me')
    .replace(re('^(.*\\d.*\\bfor\\s+(?:everyone|all|us)\\b.*?|.*?)[\\s,]+my\\s+treat\\s*$'), (m, a) => `my treat ${a.replace(/\s+for\s+(?:everyone|all|us)\b/iu, '')}`)
    .replace(/\s+(?:including|inclusive\s+of|with)\s+(?:all\s+)?(?:tax(?:es)?|gst)(?=\s|$)/iu, '')
    .replace(re('(\\bpaid\\s+by\\s+(?:me|#P))\\s+not\\s+#P\\s*$'), (m, by, a, b) => `${by} except ${b}`);
}
/** Patterns where #P is a friend of this group and #N an amount. */
function patternsOf(people) {
  const names = people.flatMap((p) => { const n = fromHindi(p.name).trim(); return [n, n.split(/\s+/)[0]]; }).filter((n) => n.length > 1).sort((a, b) => b.length - a.length);
  const P = `(${[...new Set(names)].map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') || '(?!)'})(?![\\p{L}\\p{N}])`, N = '(?:₹|rs\\.?)?\\s*(\\d[\\d,]*(?:\\.\\d+)?)', mine = patternsFor(P, N), re = (x) => { const r = mine(x); r.lastIndex = 0; return r; };
  return { names, P, N, re };
}
/**
 * Money between one person and "us" is a payment to the one who speaks: "Deepak gave us 500", "humne Deepak ko 500 diye".
 * Only when nothing else is said: "gave us 500 for petrol" is a purchase.
 */
function paidUs(text, re) {
  const sum = '₹?\\s*#N\\s*(?:rs\\.?|rupees|rupaye|rupay|bucks|₹)?', way = '\\s*(?:(?:back|wapas|today|aaj|kal|yesterday|now|cash|in|by|via|on|upi|gpay|phonepe|paytm)\\b\\s*)*[.!]*\\s*$';
  const back = '(?:\\s+(?:back|wapas))?', gave = '(?:gave|paid|sent|returned|transferred|repaid)', diye = '(?:wapas\\s+)?(?:diy[ea]|de\\s+diy[ea]|lauta(?:y[ea])?|bhej[ea]|transfer\\s+kiy[ea])', us = '(?:hume|hame|humein|hamein|humko|hamko|hum\\s+ko)';
  const toMe = (m, who, n) => `${who} paid me ${n}`, toThem = (m, who, n) => `I paid ${who} ${n}`;
  return text
    .replace(re(`^\\s*#P\\s+${gave}\\s+us${back}\\s+${sum}${way}`), toMe)
    .replace(re(`^\\s*#P\\s+${gave}${back}\\s+${sum}\\s*${back}\\s+to\\s+us${way}`), toMe)
    .replace(re(`^\\s*#P\\s+ne\\s+${us}\\s+${sum}\\s*${diye}(?:\\s+(?:hai|hain|the))?${way}`), toMe)
    .replace(re(`^\\s*we(?:\\s+have)?\\s+${gave}${back}\\s+(?:to\\s+)?#P${back}\\s+${sum}${way}`), toThem)
    .replace(re(`^\\s*(?:humne|hamne|hum\\s+ne)\\s+#P\\s+ko\\s+${sum}\\s*${diye}(?:\\s+(?:hai|hain|the))?${way}`), toThem)
    .replace(re(`^\\s*(?:maine\\s+)?#P\\s+ko\\s+${sum}\\s*(?:cash\\s+|wapas\\s+)?${diye}(?:\\s+(?:hai|hain|the))?${way}`), toThem)
    .replace(re(`^\\s*${sum}\\s*#P\\s+ko\\s+(?:wapas\\s+)?${diye}(?:\\s+(?:hai|hain|the))?${way}`), (m, n, who) => toThem(m, who, n))
    .replace(re(`^\\s*(?:maine\\s+)?(?:paytm|gpay|phonepe|upi|transfer)\\s+(?:kiy[ea]|kar\\s+diy[ea])\\s+${sum}\\s*#P\\s+ko${way}`), (m, n, who) => toThem(m, who, n))
    .replace(re(`^\\s*(?:cash\\s+)?${sum}\\s*(?:cash\\s+)?(?:was\\s+)?(?:given|paid|sent|returned|transferred)(?:\\s+back)?\\s+to\\s+#P${way}`), (m, n, who) => toThem(m, who, n))
    .replace(re(`^\\s*i\\s+owed?\\s+#P\\s+${sum}\\s*,?\\s*(?:and|but)\\s+(?:i\\s+)?(?:have\\s+)?(?:paid|gave|returned|sent)\\s+(?:(?:him|her|them|it)\\b\\s*)*${way}`), toThem)
    .replace(re(`^\\s*#P\\s+${gave}\\s+me\\s+(?:back\\s+)?(?:the\\s+|my\\s+)?${sum}\\s*(?:(?:that\\s+)?(?:he|she|they)\\s+owed(?:\\s+me)?)${way}`), toMe)
    .replace(re(`^\\s*#P(?:[’']?s|\\s+k[aei])\\s+${sum}\\s*(?:(?:is|was|has\\s+been)\\s+)?(?:received|aa?\\s+ga(?:y[ae]|ye)|mil\\s+ga(?:y[ae]|ye)|came|credited)${way}`), toMe);
}
/** What one person is to pay, said after the bill or of a saved one (`base`), is a share: "dinner 1200, Zoya should pay 600". */
function willPay(text, re, base) {
  const first = text.match(/\d[\d,]*(?:\.\d+)?/u), num = (n) => +n.replace(/,/g, '');
  return text.replace(re("#P\\s+(?:(?:should|will|must|has\\s+to|have\\s+to|needs?\\s+to|ought\\s+to)\\s+(?:only\\s+)?(?:pay|give)|owes?)\\s+(?:only\\s+|just\\s+|me\\s+)?#N(?=\\s*(?:[,.;]|$|and\\b))"), (m, who, n, at) => (base ? num(n) < base : first && at > first.index && num(n) < num(first[0])) ? `${who} had ${n}` : m);
}
/**
 * Two who paid, with the word said once: "Deepak paid 600 and Zoya only 400". The second is a payer when both make the bill,
 * or when no bill is named: "Deepak paid 300 and Zoya 700 for dinner". Otherwise that amount is a share.
 */
function twoPaid(text, re) {
  text = willPay(text, re)
    .replace(re('^([^\\d]*(\\d[\\d,]*)[^\\d,]*),\\s*#N\\s+for\\s+#P\\s*[.!]*$'), (m, bill, all, n, who) => (+n.replace(/,/g, '') < +all.replace(/,/g, '') ? `${bill}, ${who} had ${n}` : m))
    .replace(re('(#P)\\s+(paid|gave)\\s*,?\\s*not\\s+(?:me|i)(?=\\s*(?:[,.;]|$))'), '$1 $3');
  const few = '(?:(?:only|just|sirf)\\s+)?', sum = '#N(?:\\s*(?:rs\\.?|rupees|bucks))?', num = (n) => +n.replace(/,/g, '');
  const both = (src, m, at, a, b) => { const other = (src.slice(0, at) + src.slice(at + m.length)).match(/\d[\d,]*(?:\.\d+)?/gu) || []; return other.length ? other.length === 1 && num(other[0]) === num(a) + num(b) : null; };
  text = text.replace(re(`(?:#P|(i))\\s+(?:paid|gave)\\s+${few}${sum}(\\s*,\\s*|\\s+(?:and|aur)\\s+)(?:#P|(me|i))\\s+(only\\s+|just\\s+|sirf\\s+)?${sum}(?![\\p{L}\\d])`), (m, p1, i1, a, mid, p2, i2, little, b, at, src) => {
    const sure = both(src, m, at, a, b);
    if (!(sure ?? (!little && !/,/u.test(mid) && !/\b(?:rest|ba+ki|each|had|ate|owes?|share)\b/iu.test(src) && /^\s*(?:$|[,.;]|(?:for|on|in|towards|ke|ka)\s)/iu.test(src.slice(at + m.length))))) // "Zoya 2 beers" is no payment
      return m;
    return `${p1 || 'I'} paid ${a} and ${p2 || 'I'} paid ${b}`;
  });
  text = text.replace(re(`${sum}\\s+(?:paid\\s+)?by\\s+(?:#P|(me))(\\s*,\\s*|\\s+(?:and|aur)\\s+)(?:only|just|sirf)\\s+${sum}\\s+by\\s+(?:#P|(me))(?![\\p{L}])`), (m, a, p1, i1, mid, b, p2, i2, at, src) => (both(src, m, at, a, b) ? `${p1 || 'I'} paid ${a} and ${p2 || 'I'} paid ${b}` : m));
  // "Deepak paid only 300, rest by me": how little it was changes nothing.
  return /\b(?:(?:rest|ba+ki|remaining)\s+(?:was\s+)?(?:paid\s+)?(?:by|from|maine|i)|(?:paid|gave)\s+(?:the\s+)?rest)\b/iu.test(text) ? text.replace(re(`(?:#P|(i))\\s+paid\\s+(?:only|just|sirf)\\s+${sum}`), (m, p1, i1, a) => `${p1 || 'I'} paid ${a}`) : text;
}
/** "Two cabs 300 and 400" is one expense of 700, when there are as many amounts as things. */
function sumOfFew(text) {
  const few = { two: 2, do: 2, three: 3, teen: 3, four: 4, char: 4 };
  return text.replace(/(^|[\s,])([2-4]|two|do|three|teen|four|char)\s+(\p{L}+s)\s+((?:₹\s*)?\d[\d,]*(?:(?:\s*,\s*|\s+(?:and|aur)\s+|\s*,\s*and\s+)(?:₹\s*)?\d[\d,]*){1,3})(?![\d.]|\s*(?:each|per|for|by|from|people|persons|nights|days|\p{L}+\s+\d))/giu, (m, b, n, what, list) => {
    const each = (list.match(/\d[\d,]*\d|\d/gu) || []).map((x) => +x.replace(/,/g, ''));
    return each.length === (few[n.toLowerCase()] || +n) && each.every((x) => x >= 20) ? `${b}${what} ${each.reduce((a, x) => a + x, 0)}` : m;
  });
}
/**
 * Said without the small words: "1600 with Deepak 50 50" is 50-50, "two cabs 300 and 400" is 700 for cabs,
 * and "massage 2500, Zoya ka personal" is only for Zoya.
 */
function shortSaid(text, re) {
  const num = (x) => +x.replace(/,/g, ''), all = (text.match(/\d[\d,]*(?:\.\d+)?/gu) || []).map(num);
  if (all.length === 3 && Math.max(...all) > 100) text = text.replace(/(^|[^\d,.\/-])([1-9]\d)\s+([1-9]\d)(?=\s*(?:[,.;]|$|\p{L}))/u, (m, b, x, y) => (+x + +y === 100 ? `${b}${x}-${y}` : m)).replace(/^\s*(\d\d-\d\d)\s+(.+)$/u, '$2 $1');
  text = sumOfFew(text);
  return text.replace(re('[\\s,]+#P(?:\\s+k[aei]|[’\']?s)\\s+personal(?:\\s+(?:expense|kharcha|hai|tha))*(?=\\s*(?:[,.;]|$))'), ' only for $1')
    .replace(re('[\\s,]+personal(?:\\s+(?:expense|kharcha))?(?:\\s+(?:of|for))?\\s+#P(?=\\s*(?:[,.;]|$))'), ' only for $1');
}
/** More on a bill already named, in Hindi word order: "dinner 1200, 100 aur jodo". With `base` the bill is the saved one. */
const plusMore = (text, base) => text.replace(/(^|\d[^\d]*?[\s,.]+)(?:aur\s+)?((?:₹\s*)?\d[\d,]*(?:\.\d+)?)\s*(?:rs\.?|rupees|rupaye)?\s+(?:aur\s+|more\s+)?(?:jod(?:o|na|\s+d(?:o|ena|ijiye))?|add\s+kar(?:o|na|\s+d(?:o|ena))?|badha(?:o|\s+d(?:o|ena))?)(?=\s*(?:[,.;]|$))/iu, (m, before, n) => (before || base ? `${before}plus ${n}` : m));
/** What is said of the whole bill after it: "1200, double it", "1200, Deepak paid half". Only when one amount is named. */
function ofTheBill(text, re) {
  const all = text.match(/\d(?:[\d,]*\d)?(?:\.\d+)?/gu) || [], sum = all.length === 1 && Math.round(+all[0].replace(/,/g, '') * 100);
  if (!sum) return text;
  const end = '\\s*[.!]*\\s*$', half = '(?:half|aadha|adha)(?:\\s+(?:of\\s+(?:it|the\\s+bill|that)|(?:the\\s+)?(?:bill|amount)))?', times = (x) => text.replace(all[0], String(Math.round(sum * x) / 100));
  const cut = (x, tail) => times(x).replace(tail, '');
  const twice = /\d[^\d]*?(\s*,\s*(?:(?:make|do)\s+it\s+double|double\s+(?:it|that|kar(?:o|\s+do)?))[\s.!]*)$/iu, less = /\d[^\d]*?(\s*,\s*(?:make\s+it\s+half|(?:halve|half)\s+it|(?:half|aadha|adha)\s+kar(?:o|\s+do)?)[\s.!]*)$/iu;
  if (twice.test(text)) return cut(2, text.match(twice)[1]);
  if (less.test(text)) return cut(0.5, text.match(less)[1]);
  const one = Math.floor(sum / 2), both = (m, before, who) => (/\b(?:paid|ne)\b/iu.test(before) || before.search(/\d/u) < 0 ? m : `${before}I paid ${(sum - one) / 100} and ${who} paid ${one / 100}`);
  return text.replace(re(`^(.*[\\s,])#P\\s+(?:has\\s+)?(?:paid|gave)\\s+(?:only\\s+)?${half}${end}`), both)
    .replace(re(`^(.*[\\s,])${half}\\s+(?:(?:is|was)\\s+)?paid\\s+by\\s+#P${end}`), both)
    .replace(re(`^(.*[\\s,])${half}\\s+#P\\s+(?:paid|ne\\s+(?:paid|diy[ea]|pay\\s+kiy[ea]))${end}`), both)
    .replace(re(`^(.*[\\s,])#P\\s+ne\\s+${half}\\s+(?:paid|diy[ea]|pay\\s+kiy[ea])${end}`), both);
}
/** A treat for one, shared by the others: "cake 900 for Amit's birthday, split by others" is the cake, except Amit. */
function byOthers(text, re) {
  const rest = '(?:the\\s+)?(?:others?|(?:the\\s+)?rest(?:\\s+of\\s+(?:us|them))?|remaining|baaki(?:\\s+(?:sab|log|sabhi))?)';
  const said = `[\\s,.;]+(?:and\\s+|aur\\s+)?(?:(?:split|shared?|divided?|paid)\\s+(?:equally\\s+)?(?:by|between|among|amongst|with)\\s+${rest}|${rest}\\s+(?:(?:will|to)\\s+)?(?:pay|share|split|denge|dega|de\\s+denge|share\\s+karenge))[\\s.]*$`;
  text = text.replace(/\b(?:me|i)\s+(?:and|aur)\s+(?:the\s+)?others\b/giu, 'everyone');
  const end = text.match(re(said)); if (!end) return text;
  const head = text.slice(0, -end[0].length), treat = 'birthday|bday|gift|present|cake|farewell|party|treat|anniversary|wedding';
  if (!new RegExp(`\\b(?:${treat})\\b`, 'iu').test(head)) return text;
  const out = [];
  let left = head.replace(re(`(?:^|\\s+)(?:for\\s+)?#P(?:[’']?s|\\s+k[aei])\\s+(?=(?:${treat})(?![\\p{L}]))`), (m, who) => { out.push(who); return ' '; });
  if (!out.length) left = head.replace(re('\\s+for\\s+#P(?=\\s*(?:[,.;]|$))'), (m, who) => { out.push(who); return ''; });
  return out.length === 1 ? `${left.trim()}, except ${out[0]}` : text;
}
/** "Nothing for Zoya" and "Zoya had nothing" leave that person out of the bill: "dinner 900 except Zoya". */
function noShare(text, re) {
  const one = '(?:#P|(me|mera|mere|mujhe|maine|i))', who = `${one}(?:\\s+(?:and|aur|or|ya)\\s+${one})?`, none = '(?:nothing|zero|nil|0|kuch\\s+(?:bhi\\s+)?nahi+n?)', join = '(?:^|[\\s,.;]+)(?:(?:so|and|aur|but|to|toh)\\s+)?', end = '(?=\\s*(?:[,.;]|$|(?:and|aur|but)\\s))';
  const out = [];
  let rest = text;
  for (const said of [`${none}\\s+(?:for|from|by|to)\\s+${who}`, `${who}(?:\\s+(?:ka|ke|ki|ke\\s+liye|ne|had|has|ate|eats|drank|took|pays|owes))?\\s+${none}(?:\\s+(?:khaya|khayi|liya|piya|dega|degi|denge|dena|hai|tha))?`]) {
    rest = rest.replace(re(join + said + end), (m, ...v) => { out.push(...v.slice(0, 4).filter(Boolean).map((x) => (/^(?:mer[ae]|mujhe|maine|i)$/iu.test(x) ? 'me' : x))); return ''; });
  }
  // Only beside a bill: "Zoya ne kuch nahi diya" alone says nothing about one. Where "the rest" is named, a 0 is a share like any other.
  if (!out.length || !/\d/u.test(rest) || !/\p{L}/u.test(rest) || (/\b0\b/u.test(text) && /\b(?:rest|ba+ki)\b/iu.test(text))) return text;
  return `${rest.replace(/^[\s,.;]+|[\s,.;]+$/gu, '')}, except ${out.join(' and ')}`;
}
/** A smaller share said after the bill: "dinner 1000, only 100 for Deepak" is "dinner 1000, Deepak only 100". The rest is shared by the others. */
function smallShare(text, re, everyone) {
  const only = '(?:only|just|sirf)', sum = '₹?\\s*#N(?:\\s*(?:rs\\.?|rupees|rupaye|bucks))?', end = '(?:\\s+(?:because|since|as|kyunki|kyuki)\\s+(?:he|she|they|wo|woh)\\s+[^,.;\\d]*)?(?=\\s*(?:[,.;]|$))', join = '(?:^|[\\s,.;]+)(?:(?:so|and|aur|but|to|toh)\\s+)?', num = (n) => +n.replace(/,/g, '');
  let said = '';
  const one = '(?:#P|(me|mera|mere))', list = `${one}(?:\\s+(?:and|aur)\\s+${one})?`, each = '(?:\\s+(?:each|per\\s+head|per\\s+person))?';
  const put = (from, read) => {
    if (said) return;
    text = text.replace(re(join + from + end), (m, ...v) => {
      const at = v.find((x) => typeof x === 'number'), src = v[v.indexOf(at) + 1], before = src.slice(0, at), after = src.slice(at + m.length), { who, n } = read(v, before, m);
      // "tip only 100 for Amit" is an amount of its own, not a part of the bill.
      if (!/^[\s]*[,.;]|^\s+(?:so|but|to|toh)\s/iu.test(m) && /\p{L}\s*$/u.test(before) && !re('(?:#P|me|late|early|less|little|sirf)\\s*$').test(before)) return m;
      const bill = (before.replace(/\b\d+\s*(?:nights?|days?|people|persons?|log|plates?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\p{L}*)\b/giu, ' ').match(/\d[\d,]*(?:\.\d+)?/gu) || []).map(num), to = who.map((x, i) => [x, [].concat(n)[i] ?? n]).filter(([x]) => x).map(([x, part]) => [/^mer[ae]$/iu.test(x) ? 'me' : x, part]), names = to.map(([x]) => x);
      if (!names.length || bill.length !== 1 || bill[0] <= to.reduce((a, [, part]) => a + num(part), 0)) return m;
      const has = (l, x) => l.some((y) => y.toLowerCase() === x.toLowerCase()), some = restOf(`${before} ${after}`).filter((x) => !has(names, x));
      said = `, ${to.map((x) => x.join(' ')).join(', ')}${/^[\s,.;]*(?:and\s+|aur\s+)?(?:the\s+)?(?:rest|ba+ki)/iu.test(after) ? '' : `, rest ${some.length ? some.join(' and ') : 'equal'}`}`;
      return said;
    });
  };
  // Who shares the bill, when the words before say so: "for me, Deepak and Zoya", "split with Amit", "except Amit".
  const restOf = (before) => {
    const all = '((?:#P|me|myself)(?:(?:\\s*,\\s*(?:and\\s+)?|\\s+(?:and|aur)\\s+)(?:#P|me|myself))*)', names = (l) => l.split(/\s*,\s*(?:and\s+)?|\s+(?:and|aur)\s+/iu).map((x) => (/^(?:me|myself|i)$/iu.test(x) ? 'me' : x));
    const not = before.match(re(`(?:except|without|minus|not)\\s+(?:for\\s+)?${all}`)), yes = before.match(re(`(?:for|between|among|with)\\s+${all}(?![\\p{L}\\p{M}])`));
    const list = (m) => names(m[0].replace(/^\S+\s+(?:for\s+)?/u, ''));
    if (not) { const out = list(not).map((x) => x.toLowerCase()); return everyone.filter((x) => !out.includes(x.toLowerCase())); }
    if (!yes) return [];
    const inn = list(yes); return /^with/iu.test(yes[0]) && !inn.includes('me') ? ['me', ...inn] : inn;
  };
  // "him" is the one person named before who did not pay.
  const him = (before) => {
    const paid = [...before.matchAll(re('(?:paid\\s+by\\s+#P|#P\\s+(?:paid|ne)(?![\\p{L}]))'))].map((m) => (m[1] || m[2]).toLowerCase());
    const named = [...new Set([...before.matchAll(re('(?:^|[^\\p{L}\\p{M}])#P(?![\\p{L}\\p{M}])'))].map((m) => m[1]).filter((x) => !/^(?:me|i|my)$/iu.test(x) && !paid.includes(x.toLowerCase())))];
    return named.length === 1 ? named : [];
  };
  // One for each: "only 100 for Deepak and 200 for Zoya", "Deepak ka sirf 100 aur Zoya ka 200". In a pair the amount is the part with digits.
  const pair = `(?:(?:${only}\\s+)?${sum}\\s+(?:(?:for|from|by)\\s+${one}|${one}\\s+(?:ke\\s+liye|ka|ke|ki))|${one}(?:\\s+(?:ke\\s+liye|had|ate|pays|ka|ke|ki))?\\s+(?:${only}\\s+)?${sum})`;
  put(`(?=[^,.;]*${only})${pair}(?:(?:\\s*,\\s*(?:and\\s+|aur\\s+)?|\\s+(?:and|aur)\\s+)${pair}){1,3}`, (v, before, m) => {
    const words = [...m.matchAll(re(`${one}|${sum}`))].map((x) => x[3] || x[1] || x[2]), isNum = (x) => /^\d/u.test(x);
    return { n: words.filter(isNum), who: words.filter((x) => !isNum(x)) };
  });
  put(`${only}\\s+${sum}${each}\\s+(?:for|from|by)\\s+${list}`, (v) => ({ n: v[0], who: v.slice(1, 5) }));
  put(`${only}\\s+${sum}\\s+(?:for|from)\\s+(?:him|her|them)`, (v, before) => ({ n: v[0], who: him(before) }));
  put(`${only}\\s+${sum}\\s+${list}\\s+(?:ke\\s+liye|ka|ke|ki)`, (v) => ({ n: v[0], who: v.slice(1, 5) }));
  put(`${list}\\s+(?:ke\\s+liye\\s+|had\\s+|ate\\s+|ka\\s+)?${only}\\s+${sum}${each}`, (v) => ({ n: v[4], who: v.slice(0, 4) }));
  // Why it is less is not part of what was bought: "Deepak came late".
  return said ? text.replace(re('(?:^|[,.;]\\s*)#P\\s+(?:came\\s+late|joined\\s+late|ate\\s+(?:less|little|very\\s+little)|had\\s+less|left\\s+early|was\\s+late)(?=\\s*[,.;])'), '').replace(/^[\s,.;]+/u, '').replace(/[,.;]?\s*,?\s*rest\s+equal(?:ly)?(?=.*rest\s+equal)/iu, '') : text;
}
function plainPeople(text, people) {
  const { names, P, N, re } = patternsOf(people);
  const num = (n) => +n.replace(/,/g, ''), fund = /\b(?:fund|kitty|pool|pot)\b/iu.test(text), taken = /\b(?:got|get|received|took|collected|borrowed|cash|mila|liy[ae]|back)\b/iu.test(text);
  let treat = null;
  text = plainEveryday(plainHindi(payerFirst(paidUs(text, re), re), re), re);
  const counted = hindiDigits(text), owed = hindiOwing(counted, names) || plainLoans(plainPayBack(counted, re, names.some((n) => /^kal$/iu.test(n))), re);
  text = hindiPeople(owed === counted ? text : owed, names, re);
  text = text
    .replace(/([,.;]\s*)?\bi\s+(?:think|guess)\b/giu, (m, p) => (p ? m : ''))
    .replace(/\b(?:around|about|roughly|approx(?:imately)?|nearly|almost|maybe|probably)\s+(?=₹?\s*\d)/giu, '')
    .replace(re('#N\\s*(?:rupees|rs\\.?|bucks)\\s+(?=each\\b|per\\b)'), ' $1 ')
    .replace(rx(`\\b${COUNT}\\s+of\\s+us\\s+(?=₹?\\s*\\d{2})`, 'giu'), '')
    .replace(re('#N\\s+for\\s+#P\\s*(?:,|and|aur)\\s*#N\\s+for\\s+#P'), ' $2 had $1, $4 had $3')
    // "3 plates momo 80 each" is 240. "5 people 200 each" is not a count of things.
    .replace(re(`\\b${COUNT}\\s+(?!people|persons?|friends|guys|log|of\\b|nights?|days?|hours?)(\\p{L}+s(?:\\s+\\p{L}+){0,3})\\s+(?:at\\s+|for\\s+)?#N\\s+each\\b`), (m, n, what, each) => `${what} ${worth(n.toLowerCase()) * num(each)}`)
    .replace(re(`#N\\s+(?:each|per\\s+(?:person|head))\\s+(?:for\\s+${COUNT}(?:\\s+(?:people|persons|friends|log|of\\s+us))?|${COUNT}\\s+(?:people|persons|friends|log))(?=\\s+\\p{L}|\\s*[,.]|\\s*$)`), (m, n, a, b) => `${num(n) * worth((a || b).toLowerCase())} for ${worth((a || b).toLowerCase())} people`)
    .replace(rx(`\\bfor\\s+${COUNT}\\s+(?=₹?\\s*\\d{2})`, 'giu'), '')
    .replace(/\s+(?:with|from|using|on)\s+(?:his|her|their)\s+(?:own\s+)?(?:(?:credit|debit)\s+)?(?:card|phone|account|upi|gpay|phonepe|cash)\b/giu, '')
    .replace(re('#P\\s+k[aei]\\s+hi\\s+(?:hai|tha|the|thi)\\b'), 'only $1')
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

// "Rahul Mehta", "Rahul ji", "Priya didi" as one word while a rule that takes one word for a name runs.
const TIE = '\uA78F'; // a letter nobody writes
const untie = (text) => text.split(TIE).join(' ');
const namesOf = kept((all) => {
  const words = all.split('\n').map((n) => n.split(/\s+/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).filter((w) => w.length);
  const full = words.filter((w) => w.length > 1).map((w) => w.join('\\s+')).sort((a, b) => b.length - a.length), first = [...new Set(words.map((w) => w[0]))];
  return new RegExp(`(^|[^\\p{L}])(${[...full, `(?:${first.join('|')})\\s+(?:ji|jee|bhai|bhaiy+a|didi|sir|bro)`].join('|')})(?![\\p{L}])`, 'giu');
}, 20);
const tie = (text, people) => { const names = people.map((p) => fromHindi(p.name || '').trim()).filter((n) => n.length > 1); return names.length ? text.replace(namesOf(names.join('\n')), (m, before, n) => before + n.trim().replace(/\s+/g, TIE)) : text; };

// "2 tickets 900", "900 for 3 beers", "2 kg fish 640": how many there were is not the amount. "3 beers 180 each" still needs its 3.
const NO_THING = '(?:sau|hazaa?r|hajaa?r|hundred|thousand|lakhs?|lacs?|crores?|people|persons?|log|logo|ways|heads|pax|friends|members|guys|adults|kids|of|nights?|days?|hours?|minutes?|months?|weeks?|am|pm|baje|km|paid|each|per|for|to|by|with|from|and|aur|or|on|in|at|is|was|k[aeio]|n[ae]|se|me|main|maine|diy[ae]|di|percent|st|nd|rd|th|jan\\p{L}*|feb\\p{L}*|mar|march|apr\\p{L}*|may|june?|july?|aug\\p{L}*|sep\\p{L}*|oct\\p{L}*|nov\\p{L}*|dec\\p{L}*|hundred|thousand|lakhs?|k|rupees?|rs|plus|extra|tip|more)';
const FEW = '(1[0-2]|[1-9]|one|two|three|four|five|six|seven|eight|nine|ten)', UNIT = '(?:(?:kgs?|kilos?|lit(?:re|er)s?|dozen|grams?|ml)\\s+)?', OWN = `(?!${NO_THING}(?!\\p{L}))\\p{L}+`;
const COUNT_FIRST = new RegExp(`(^|[,;.]\\s*|(?:^|\\s)(?:got|bought|ordered|(?:we|i)\\s+(?:had|ate|drank)|took|booked|buy|get|need|the|these|our|we|i|ne|maine|and|aur|then|phir|for|a|of)\\s+)${FEW}\\s+${UNIT}(?=(${OWN}(?:\\s+(?!and\\s|aur\\s|then\\s|phir\\s)\\p{L}+){0,3}(?:,\\s+(?:it\\s+was|total|for|cost)(?:\\s+\\p{L}+)?)?)\\s+₹?(\\d{2,7})(?![\\d%])(\\s+\\p{L}+)?)`, 'giu');
const COUNT_LAST = new RegExp(`((?:^|\\s)₹?(\\d{2,7})\\s+(?:for|ke|me|mein|ka|ki|on)\\s+(?:the\\s+)?)${FEW}\\s+${UNIT}(?=(${OWN}))`, 'giu');
const COUNT_AFTER = new RegExp(`((?:^|\\s)(${OWN}))\\s+${FEW}(?=\\s+₹?(\\d{2,7})(?![\\d%]))`, 'giu');
const COUNT_SPAN = new RegExp(`(^|\\s)${FEW}\\s+(nights?|days?|kms?|baje|hours?|hrs?)(?=\\s|$)`, 'giu');
// "beer 2 bottles 640", and "3 nights stay 1600" unless a price for one night or day is said.
const COUNT_PIECES = new RegExp(`((?:^|\\s)(${OWN}))\\s+${FEW}\\s+(?:pieces?|pcs|plates?|bottles?|packets?|cups?|glass(?:es)?|box(?:es)?|cans?|pegs?|bowls?|scoops?)(?=\\s+₹?(\\d{2,7})(?![\\d%])(?!\\s*(?:each|per|a\\s+piece|ka\\s+ek)(?!\\p{L})))`, 'giu');
const SPAN_FIRST = new RegExp(`^\\s*${FEW}\\s+(?=(?:nights?|days?|din|raa?t|hours?|hrs?)\\s+(?!(?:at|for|@|of|x)\\s)\\p{L})`, 'iu');
// "3 nights hotel 1600 per night", "hotel 1500 a night for 3 nights", "2 nights at 1500": the price times the nights.
const UNITS = 'nights?|days?|hours?|hrs?|kgs?|kilos?|lit(?:re|er)s?|plates?|bottles?', RATE = `₹?(\\d[\\d,]*)\\s*(?:rs\\s+|rupees\\s+)?(?:/\\s*|per\\s+|an?\\s+|every\\s+)(night|day|hour|hr|kg|kilo|lit(?:re|er)|plate|bottle)(?!\\p{L})`;
// "3 pizza 300 each", "thali 300 x 4"; in "4 x thali 1200" and "thali x 4 1200" the 1200 is all of it.
const EACH_OF = new RegExp(`(^|[,;.]\\s*|\\s(?:and|aur|got|had|ordered|bought)\\s+)${FEW}\\s+(?:x\\s+)?(${OWN}(?:\\s+${OWN}){0,2})\\s+(?:at\\s+)?₹?(\\d{2,7})\\s+each(?!\\p{L}|\\s+(?:for|to|by)\\s)`, 'giu');
const PRICE_X = new RegExp(`(^|\\s)₹?(\\d{2,7})\\s*[x×*]\\s*${FEW}(?=[\\s,.]|$)(?!\\s+₹?\\d)`, 'giu'), X_PRICE = new RegExp(`(^|\\s)${FEW}\\s*[x×*]\\s*₹?(\\d{2,7})(?![\\d%])`, 'giu');
const X_THING = new RegExp(`(^|\\s)${FEW}\\s*[x×*]\\s*(?=${OWN}(?:\\s+${OWN}){0,2}\\s+₹?\\d{2,7})`, 'giu'), THING_X = new RegExp(`(\\p{L})\\s*[x×*]\\s*${FEW}(?=\\s+₹?\\d{2,7})`, 'giu');
const TIMES_FIRST = new RegExp(`(^|\\s)${FEW}\\s+(${UNITS})((?:\\s+[^\\d\\s]+){0,5}?)[\\s,]+${RATE}`, 'iu');
const TIMES_LAST = new RegExp(`(^|\\s)${RATE}[\\s,]+(?:for\\s+|x\\s+)?${FEW}\\s+(${UNITS})(?!\\p{L})`, 'iu');
const TIMES_AT = new RegExp(`(^|\\s)${FEW}\\s+(nights?|days?|hours?|hrs?)\\s+(?:at|@|x)\\s+₹?(\\d{3,7})(?![\\d%])(?!\\s*(?:total|in\\s+all|am|pm))`, 'iu');
function perNight(text) {
  const by = (n, price) => worth(n.toLowerCase()) * +price.replace(/,/g, ''), same = (a, b) => a[0].toLowerCase() === b[0].toLowerCase();
  return text
    // "dinner at 9 1500" says when, "3 nights 1600 each" is 1600 for each person.
    .replace(/\bat\s+(?:1[0-2]|[1-9])\s+(?=₹?\d{3,7}(?![\d%]))/giu, '')
    .replace(new RegExp(`^\\s*${FEW}\\s+(nights?|days?)\\s+(?=(?:\\p{L}+\\s+){0,3}₹?\\d{3,7}\\s+each(?!\\p{L}))`, 'iu'), '$2 ')
    .replace(new RegExp(`(^|\\s)(?:for\\s+)?${FEW}\\s+(?:people|persons?|log)\\s+(?:at\\s+)?₹?(\\d{2,7})\\s+each(?=[\\s,.]*$)`, 'iu'), (m, before, n, price) => `${before}${by(n, price)} for ${worth(n.toLowerCase())} people`)
    .replace(EACH_OF, (m, before, n, what, price) => (/^(?:1|one)$/iu.test(n) ? m : `${before}${what} ${by(n, price)}`))
    .replace(PRICE_X, (m, before, price, n) => `${before}${by(n, price)}`).replace(X_PRICE, (m, before, n, price) => (+price < 20 ? m : `${before}${by(n, price)}`))
    .replace(X_THING, '$1').replace(THING_X, '$1')
    .replace(TIMES_FIRST, (m, before, n, unit, what, price, per) => (same(unit, per) ? `${before}${what.trim() || 'stay'} ${by(n, price)}` : m))
    .replace(TIMES_LAST, (m, before, price, per, n, unit) => (same(unit, per) ? `${before}${by(n, price)}` : m))
    .replace(TIMES_AT, (m, before, n, unit, price) => `${before}${by(n, price)}`);
}
const COUNT_LIST = new RegExp(`((\\d{2,7})\\s+for\\s+[^\\d]*?(?:\\d{1,2}\\s+)?[^\\d]*?\\s(?:and|aur)\\s+)${FEW}\\s+(?=${OWN}(?:\\s+[^\\d]*)?$)`, 'iu');
const HAS_FEW = new RegExp(`(?:^|\\s)${FEW}\\s`, 'iu');
// Sounds people make while they think. In "Rahul uh ko chhodke" one would hide who is left out.
const SOUND = '(?:u+h+|u+m+|u+h+m+|e+r+m+|e+rr*|h+m+|a+h+|m+hm+|mm+|अं+|उम्म+|हम्म+|उह|अह)';
const PAUSE_SOUND = new RegExp(`(^|[^\\s,.…])?([\\s,.…]+|^)${SOUND}(?:[\\s,.…]+${SOUND})*(?:([\\s,.…]+)(?=\\S)|[\\s,.…]*$)`, 'giu');
// Words that fill a gap. "800 matlab 900" corrects a price, and "yaar ne diye" is about a person: those stay.
const FILLER = /(^|[\s,])(yaa?r|यार|you\s+know|basically|like|matlab|मतलब)(?![\p{L}\p{M}])(?:\s*,)?/giu;
const dropFillers = (text, isName) => text.replace(FILLER, (m, before, word, at, all) => {
  const prior = all.slice(0, at), next = all.slice(at + m.length);
  if (/^(?:yaa?r|यार)$/iu.test(word) && /^\s+(?:ne|ko|ke|ka|ki|se|ने|को|के|का|की|से)(?![\p{L}\p{M}])/iu.test(next) && !isName(prior.trim().split(/\s+/).pop())) return m;
  return /^(?:matlab|मतलब)$/iu.test(word) && /\d/.test(prior) && /^\s*\d/.test(next) ? m : before;
}).replace(/^\s*(?:toh|तो)\s+(?=\S)/iu, '').replace(/\s{2,}/g, ' ').trim();
// A word said twice by accident. These mean something doubled: "aadha aadha", "alag alag", "do do", "tuk tuk".
const DOUBLED = /(^|[\s,])([\p{L}\p{M}]+(?:\s+[\p{L}\p{M}]+)?)(?:\s+\2)+(?![\p{L}\p{M}\d])/giu;
const MEANT_TWICE = new Set('no na nahi nahin ना नहीं aadha aadhe adha half fifty alag अलग apna apne apni अपना अपने ek do एक दो sau सौ tuk bora chow'.split(' '));
const once = (text, isName) => text.replace(DOUBLED, (m, before, what, at, all) => {
  const words = what.toLowerCase().split(/\s+/);
  if (words.some((w) => MEANT_TWICE.has(w)) || (words.length > 1 && words.some((w) => /^(?:and|aur|or|ya|और|या)$/u.test(w)))) return m;
  // "paid by Rahul Rahul ko chhodkar" and "me and Rahul Rahul paid" are two thoughts.
  return isName(what) && /(?:^|\s)(?:by|with|for|from|to|and|aur|or|except|without|और)$/iu.test(all.slice(0, at)) ? m : before + what;
}).replace(/(^|[^\d.,])(\d{2,})(?:\s+\2)+(?![\d.,]*\d|\s*%)/g, (m, before, n) => (n === '50' ? m : before + n));
// "sab ne 200 200 diye taxi ke": Hindi says an amount twice for "each".
const eachTwice = (said) => {
  if (!/(\d{2,})\s+\1(?!\d)/u.test(said)) return said;
  const text = fromHindi(said), out = text.replace(/^\s*sab(?:hi)?\s*(?:logo?n?\s*)?ne\s+(?:₹|rs\.?)?\s*(\d{2,})\s+\1\s+(?:rupa[iy]e\s+)?(?:diy[ae]|de\s+diye|milaye)(?:\s+(\p{L}+)\s+(?:k[aei]|ke\s+liye))?\s*[.]?\s*$/iu, (m, n, thing) => `we all gave ${n} each${thing ? ` for ${thing}` : ''}`).replace(/^(.*(?:\baur|\band|,)\s+\p{L}+\s+(?:ko|ne|se)\s+)(\d{2,})\s+\2(?=\s+(?:den|diy|len|liy|udh|loan|[vw]apas))/iu, '$1$2 each');
  return out === text ? said : out;
};
/** What was said, without pause sounds, fillers, stutters and a closing "bas". */
function heardText(text, people = []) {
  let out = eachTwice(String(text || ''));
  const firsts = new Set(people.map((p) => fromHindi(p.name || '').trim().toLowerCase().split(/\s+/)[0])), isName = (w) => firsts.has(fromHindi(w || '').toLowerCase());
  const named = people.some((p) => new RegExp(`^${SOUND}(?!\\p{L})`, 'iu').test((p.name || '').trim()));
  // A comma only before the sound was meant: "by Rahul, um remove Priya". One after it is the pause, unless an amount came first: "2, um, rooms".
  if (!named) out = out.replace(PAUSE_SOUND, (m, last, before, after, at, all) => (last || '') + (last && after ? ((/[,.]/.test(after) ? /\d\d$/.test(all.slice(0, at + 1)) : /[,.]/.test(before)) ? (/[.…]/.test(before) ? '. ' : ', ') : ' ') : ''));
  if (!people.some((p) => /^(?:yaa?r|यार|like|matlab)(?!\p{L})/iu.test(p.name || ''))) out = dropFillers(out, isName);
  out = once(out, isName);
  const bare = out.replace(/[\s,]+(?:bas|बस)[\s.!।]*$/iu, '');
  return bare !== out && (fromHindi(bare).toLowerCase().match(/\p{L}+/gu) || []).some((w) => CAT_OF[w]) ? bare : out;
}
// A friend called Das (ten) or Sham (evening) gets a stand-in name while the sentence is read.
const STAND_IN = ['Zorvik', 'Zelmuk', 'Zubrat'];
const AS_NUMBER = /^\s+(?:sau|hazaa?r|hajaa?r|lakh|crore|rupa[iy]e|rupees?|rs|log|logo|people|minutes?|din|days?|baje|plates?|kilo|kg|percent|%|bottles?|tickets?|ka\s+(?:tip|note))(?!\p{L})/iu;
const AS_EVENING = /^\s+(?:k[aie]\s+(?:chai|tea|coffee|nasht[ae]|snacks?|cruise|show|aarti|khana|time)|ko(?!\s+(?:chh?od|hata|nika|mat|bhi|add|jod|remove|\d|dena|diy))|m(?:ein|e))(?!\p{L})/iu, THE_EVENING = /(?:^|\s)(?:kal|aaj|parso|roz|is|us|subah)\s+$/iu;
// "shaam ko dinner 900" says when, not for whom.
const DAY_PART = /(^|[\s,])((?:subah|dopa?ha?r|dopeher|dophar|sha*m|ra*t)|(?:सुबह|दोपहर|शाम|रात))\s+(?:ko|को)(?=\s|$)(?!\s+(?:chh?od|hata|nika))/giu;
function standIns(text, people) {
  const used = [], word = (p) => fromHindi(p.name || '').trim().split(/\s+/)[0];
  const others = people.map((p) => {
    const w = word(p).toLowerCase(), time = /^sha+m$/.test(w);
    if (!(w in HN || time) || used.length === STAND_IN.length) return p;
    const name = STAND_IN[used.length], re = new RegExp(`(^|[^\\p{L}])(${w})(?!\\p{L})`, 'giu');
    used.push(word(p));
    text = fromHindi(text).replace(re, (m, before, said, at, all) => { 
      const next = all.slice(at + m.length), prior = all.slice(0, at) + before;
      if (!time) return AS_NUMBER.test(next) ? m : before + name;
      return !/^\s+(?:ne|aur|and)(?!\p{L})/iu.test(next) && !/(?:^|\s)(?:aur|and|by|with|for)\s+$/iu.test(prior) && (AS_EVENING.test(next) || THE_EVENING.test(prior)) ? `${before}shaam` : before + name;
    });
    return { ...p, name: name + fromHindi(p.name).trim().slice(word(p).length) };
  });
  const firsts = people.map((p) => word(p).toLowerCase());
  text = text.replace(DAY_PART, (m, before, part) => (firsts.includes(fromHindi(part).toLowerCase()) && !used.length ? m : before + part));
  return used.length ? { text, people: others, back: (t) => used.reduce((x, w, i) => x.replace(new RegExp(STAND_IN[i], 'giu'), w), String(t)) } : { text, people, back: (t) => t };
}
// Numbers that are part of a name: \"7 Eleven 340\", "chicken 65 280". They are hidden while the rules look for the price.
const IN_NAMES = [
  /(^|[\s,])((?:7|seven)[\s-]*(?:eleven|11)|(?:24|twenty[\s-]four)\s*(?:x\s*7|\/\s*7|[\s-]seven)|(?:(?:100|(?:one\s+)?hundred)\s+pipers)|(?:99|ninety[\s-]nine)\s+(?:pancakes?|stores?)|nh\s*-?\s*\d{1,3}|\d{1,2}\s+years?(?:\s+old)?)(?![\p{L}\d])/giu,
  /((?:^|[\s,])(?:coke|cola|pepsi|thums\s+up|sprite)\s+)(zero)(?!\p{L})/giu,
  /((?:^|[\s,])(?:route|studio|area|motel|level|tower|wing)\s+|(?:^|[\s,])club\s+(?=\d\s))(\d{1,2})(?=\s+[\p{L}\d₹]|\s*$)/giu,
  /((?:^|[\s,])indigo\s+)(6\s?e)(?![\p{L}\d]|[\s-]*\d{2,4}\s(?:.*\s)?\d)/giu,
];
const TABLETS = /(^|[\s,])(\d{1,3}\s*(?:tablets?|tabs?|capsules?))(?!\p{L})/giu;
// "chicken 65" and "dolo 650" may also be a thing and its price, so they are names only right beside another number.
const MAYBE_NAMES = /((?:^|[\s,])(?:chicken|paneer|gobh?i|prawns?|fish|mushroom|egg|corn|aloo|veg)\s+)(65|sixty[\s-]five)(?!\s*(?:rs|rupees?|each|\/-|%)|[\p{L}\d])|((?:^|[\s,])(?:dolo|crocin|calpol|paracetamol|combiflam|azithral|oyo)\s+)(\d{3})(?!\s*(?:rs|rupees?|each|\/-|%)|[\p{L}\d.,])/giu;
const PRICE = `(?:₹\\s*|rs\\.?\\s*)?(?:\\d|(?:${[...Object.keys(ONES), ...Object.keys(TENS), ...Object.keys(HMULT), 'hundred', 'dedh', 'dhai', 'saade'].join('|')})(?!\\p{L}))`;
const PRICE_NEXT = new RegExp(`^\\s+(?:(?:ka|ke|ki|for|was|is|cost)\\s+)?${PRICE}`, 'iu'), PRICE_BEFORE = /\d\s*(?:rs|rupees?)?\s+(?:for|at|on|from|ka|ke|ki)\s*$/iu, ANY_PRICE = new RegExp(`(?:^|[^\\p{L}])${PRICE}`, 'iu');
const HIDDEN = ['qnba', 'qnbb', 'qnbc', 'qnbd'];
for (const w of HIDDEN) CAT_OF[w] = 'food'; // a thing, never a person
function hideNames(text) {
  const kept = [], hide = (m, before, name) => (kept.length < HIDDEN.length ? `${before}${HIDDEN[kept.push(name) - 1]}` : m);
  let out = IN_NAMES.reduce((t, re) => t.replace(re, hide), text);
  if (!/(?:^|\s)(?:each|per|apiece)(?!\p{L})/iu.test(out)) out = out.replace(TABLETS, hide);
  out = out.replace(MAYBE_NAMES, (m, a, b, c, d, at, all) => (PRICE_NEXT.test(all.slice(at + m.length)) || PRICE_BEFORE.test(all.slice(0, at + (all[at] === ' ' ? 1 : 0))) ? hide(m, a ?? c, b ?? d) : m));
  if (!kept.length || !ANY_PRICE.test(out)) return { text, back: (t) => t }; // the only number is the price
  return { text: out, back: (t) => String(t).replace(/qnb([a-d])/giu, (m, k) => kept[k.toLowerCase().charCodeAt(0) - 97] ?? m) };
}
// \"two beers three hundred\": the price in words becomes digits first, so the rules for "2 beers 300" see it.
const ONE_TEN = `(?:${[...Object.keys(ONES), ...Object.keys(TENS)].join('|')})`, HUNDREDS_IN = '(?:hundred|thousand|lakhs?|lac)', UNDER_TEN = `(?:${Object.keys(ONES).slice(1, 10).join('|')})`;
// In "three hundred and three pizzas" the second three counts the pizzas.
const MORE_OF_IT = `(?:(?:${Object.keys(TENS).join('|')})(?:[\\s-]+${UNDER_TEN})?|(?!${UNDER_TEN}\\s+(?!${HUNDREDS_IN}|${Object.keys(TENS).join('|')})\\p{L})${ONE_TEN}|${HUNDREDS_IN})`;
// "for two five hundred": two people, 500.
const BIG_WORDS = new RegExp(`(^|[\\s,;])(?!${UNDER_TEN}\\s+(?:${Object.keys(ONES).slice(1).join('|')})\\s+${HUNDREDS_IN})((?:${ONE_TEN}[\\s-]+)+${HUNDREDS_IN}(?:[\\s-]+(?:and[\\s-]+)?${MORE_OF_IT})*)(?=[\\s,;.]|$)`, 'giu');
const TEN_WORDS = new RegExp(`(^|[\\s,;])((?:(?:${Object.keys(ONES).slice(1).join('|')})[\\s-]+)?(?:${Object.keys(TENS).join('|')})(?:[\\s-]+(?:${Object.keys(ONES).slice(1, 10).join('|')}))?)(?=[\\s,;.]|$)`, 'giu');
const TENS_NEAR = new RegExp(`^[\\s-]+(?:${Object.keys(TENS).join('|')}|percent|per\\s+cent)(?!\\p{L})`, 'iu'), TENS_BEFORE = new RegExp(`(?:^|[\\s-])(?:${Object.keys(TENS).join('|')})$`, 'iu');
const PAUSED = new RegExp(`((?:^|\\s)(?:${Object.keys(TENS).join('|')}))\\.\\s+(?=${UNDER_TEN}\\s+${HUNDREDS_IN})`, 'giu'); // "twenty. Five hundred" is one number
const HALVES = new RegExp(`(\\b(?:saade|sade|sava|sawa|paune|pone)\\s+)(${UNDER_TEN})(?!\\p{L})`, 'giu'), BEFORE_MULT = new RegExp(`(^|[\\s,;])(${ONE_TEN})(?=\\s+(?:crores?|hazaa?r|hajaa?r|sau)(?!\\p{L}))`, 'giu');
function priceInDigits(text) {
  const digits = (m, before, words) => before + wordsToNumbers(words.toLowerCase()).trim();
  const out = text.replace(PAUSED, '$1 ').replace(HALVES, digits).replace(BEFORE_MULT, digits).replace(BIG_WORDS, digits);
  return out.replace(TEN_WORDS, (m, before, words, at, all) => {
    if (TENS_NEAR.test(all.slice(at + m.length)) || TENS_BEFORE.test(all.slice(0, at))) return m; // "fifty fifty" is a split
    return words.split(/[\s-]/)[0].toLowerCase() in ONES && !HAS_FEW.test(all.slice(0, at) + ' ') ? m : digits(m, before, words); // "cab one fifty" has no count
  });
}
const FEW_ROOMS = '(?:[1-9]|one|two|three|four|five|six)';
function dropCounts(text, people) {
  if (!/\d{2}/.test(text) || !HAS_FEW.test(text) || /\b(?:each|apiece|per|wal[aei]|ek\s+ka|ek\s+ki|x)\b/iu.test(text)) return text;
  const named = new Set(people.map((p) => fromHindi(p.name || '').trim().toLowerCase().split(/\s+/)[0])), name = (w) => named.has(w.toLowerCase().split(' ')[0]);
  const more = (big, n) => +big >= 20 && +big >= 2 * worth(n.toLowerCase());
  const biggest = Math.max(...(text.match(/\d+(?:\.\d+)?/g) || [0]).map(Number));
  return text
    // "hostel 3600 me and Zoya one room": how many they took, not an amount for Zoya.
    .replace(rx(`([\\p{L}\\p{M}]+\\s+(?:(?:in|took|shared|ek\\s+hi)\\s+)?)(${FEW_ROOMS})\\s+((room|bed|tent|hut|villa|cottage|cab|taxi|auto|car|bike|scooter|boat|table)s?|scooty|scooties)((?:\\s+(?:for\\s+)?${FEW_ROOMS}\\s+(?:nights?|days?))?)(?=\\s*(?:[,.;]|$)|\\s+for\\s)`, 'giu'), (m, who, n, what, one, stay, at, all) => {
      const w = who.trim().split(/\s+/), first = w[0].toLowerCase();
      if (biggest < 20 || !more(biggest, n) || !(name(first) || /^(?:me|myself|i|us)$/u.test(first))) return m;
      return `${who.trim()}${one && new RegExp(`\\b${one}s?\\b`, 'iu').test(all.slice(0, at)) ? '' : ` ${what}`}`;
    })
    // "cab 5 km 300", "auto 8 baje 120", "2 nights 6000"
    .replace(SPAN_FIRST, (m, n) => (biggest < 20 || !more(biggest, n) ? m : ''))
    .replace(COUNT_SPAN, (m, before, n, unit) => (biggest < 20 || !more(biggest, n) ? m : /^(?:1|one)$/iu.test(n) ? before : /^\d+\s+(?:night|day)s?\s+\d/iu.test(text.trim()) ? `${before}${unit}` : /^(?:night|day)/iu.test(unit) ? m : before))
    // "bill 2400 for 3 pizzas and 2 beers"
    .replace(COUNT_PIECES, (m, before, what, n, big) => (!more(big, n) || name(what) ? m : before))
    .replace(COUNT_LIST, (m, before, big, n) => (more(big, n) ? before : m))
    .replace(COUNT_FIRST, (m, before, n, what, big, after) => (!more(big, n) || name(what) || CAT_OF[(after || '').trim().toLowerCase()] ? m : before))
    .replace(COUNT_LAST, (m, before, big, n, what) => (!more(big, n) || name(what) ? m : before))
    .replace(COUNT_AFTER, (m, before, what, n, big) => (!more(big, n) || name(what) || (!CAT_OF[what.toLowerCase()] && !/s$/iu.test(what)) ? m : before));
}

// Numbers that name a place, a time, a size or people. They go only when an amount is left: "room 500" is a price, "room 28 dinner 900" has one.
const PLACES = 'room|flat|gate|table|seat|floor|platform|terminal|sector|size|day|berth|coach|locker|door|block|exit|counter';
const NAMING = [
  [new RegExp(`(^|[\\s,;])((?:${PLACES}|bus|train)(?=\\s+n)|${PLACES})\\s+(?:(?:no|num|number)\\.?\\s*\\d{1,5}|\\d{1,2})(?![\\d,.%]*\\d|\\s?(?:k|hundred|thousand|lakhs?|sau|hazaa?r|rs|rupees?|each|per|by|paid|days?)(?!\\p{L}))(?=[\\s,;.]|$)`, 'giu'), '$1$2'],
  [/(^|[\s,;])(?:(?:at|around|by)\s+)?\d{1,2}(?:[:.]\d{2})?\s?(?:[ap]\.?m\.?|o['’]?\s?clock|baje)(?=[\s,;.]|$)/giu, '$1'],
  [/(^|[\s,;])at\s+\d{1,2}[:.][0-5]\d(?=[\s,;]|$)/giu, '$1'],
  [/(^|[\s,;])\d{1,2}(?:st|nd|rd|th)(?=[\s,;.]|$)/giu, '$1'],
  [/(^|[\s,;])\d{1,4}\s?(?:kms?|kilometers?|kilometres?|ml|mins?|minutes?|gb|mb|g|gm|bhk|adults?|kids?|child(?:ren)?|bachche)(?=[\s,;.]|$)/giu, '$1'],
  [/(^|[\s,;])\d{1,2}\s?(?:lit(?:re|er)s?|kgs?|kilos?)(?=[\s,;.]|$)(?!.*(?:\/|\b(?:per|an?|each))\s*(?:kg|kilo|lit|$))/giu, '$1'],
  // "6E 204", "train 12951", "SPF 50": the name of a flight, a train, a cream.
  [/(^|[\s,;])(?:6e|ai|uk|qp|sg|ix|i5)[\s-]?\d{2,4}(?=\s)(?!\s+(?:and|aur)\s)/giu, '$1'],
  [/(^|[\s,;])(train\s+(?!\d{3}00\s)\d{5}|spf\s+\d{2})(?=\s)(?!\s+(?:and|aur)\s)/giu, '$1'],
];
const PEOPLE_SAID = /(^|[\s,;])(?:for\s+)?(?:the\s+)?(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)\s+of\s+us(?=[\s,;.]|$)/iu;
const HAS_AMOUNT = /\d{2}|\d\s?(?:k|hundred|thousand|lakhs?|sau|hazaa?r)(?!\p{L})/iu;
function dropNaming(text) {
  text = text.replace(/(^|\s)7\s?up(?!\p{L})/giu, '$1SevenUp');
  if (!/\d.*\d/u.test(text)) return text;
  for (const [re, keep] of NAMING) {
    const bare = text.replace(re, '$1');
    if (bare === text || !HAS_AMOUNT.test(bare)) continue;
    // The word stays when nothing else says what it was for.
    text = keep === '$1' || (bare.toLowerCase().match(/\p{L}+/gu) || []).some((w) => CAT_OF[w]) ? bare : text.replace(re, keep);
  }
  return text;
}
// "3 of us had dinner 1500" and "paid 900 for dinner for 3" say between how many.
function peopleSaid(text, people) {
  text = text.replace(/(?:(?:for|between)\s+)?(?:the\s+)?(?:\d|two|three|four|five|six)\s+of\s+us[\s,]+(?:not\s+counting|leaving\s+out|without|excluding|except|minus)\s+/iu, ' except ').trim();
  // "lunch 1800, three of us, not Priya": everyone but Priya.
  text = text.replace(/[\s,]+(?:for\s+)?(?:\d|two|three|four|five|six)\s+of\s+us[\s,]+not\s+(?=\p{L}+[\s.]*$)/iu, ' except ');
  text = text.replace(/\s+for\s+(\d{1,2})[\s.]*$/iu, (m, n) => (+n > 1 && +n < 20 && HAS_AMOUNT.test(text.slice(0, -m.length)) && /\bfor\b/iu.test(text.slice(0, -m.length)) ? ` for ${n} people` : m));
  const p = text.match(PEOPLE_SAID), rest = p && text.replace(PEOPLE_SAID, '$1').trim();
  if (!p || !HAS_AMOUNT.test(rest)) return text.trim();
  const named = people.some((x) => { const w = fromHindi(x.name || '').trim().split(/\s+/)[0].toLowerCase(); return w && new RegExp(`(?:with|and|aur|me|for|us)\\s+${w.replace(/[^\p{L}\d]/gu, '.')}(?!\\p{L})`, 'iu').test(text); });
  if (named) return /for\s/iu.test(p[0]) ? text : rest;
  // Right after the amount it belongs to, so that a second expense in the same sentence is not touched.
  const say = ` for ${worth(p[2].toLowerCase())} people`, head = text.slice(0, p.index), tail = text.slice(p.index + p[0].length);
  return HAS_AMOUNT.test(head) ? `${head}${say}${tail}` : `${head}${p[1]}${tail.replace(/\d{2,}(?:\.\d+)?/u, (n) => n + say)}`.trim();
}

// "We stopped for breakfast 640, Deepak paid": we is who was there, and everyone shares anyway. "We paid", "we split" keep their we.
const WE_DID = /(^|[,;.]\s*|\s(?:and|aur|then|phir)\s+)(?:we\s+all|we|all\s+of\s+us|hum\s+sab|hum\s+log)\s+(?=(?!all|paid|pay|gave|give|spent|split|shared?|divided?|owed?|both|two|three|four|five|will|should|n[ae]|k[aeio]|had|and|aur|dono|teen|cha+r)\p{L}+)/giu;
const WE_ALL_HAD = /(^|[,;.]\s*)(?:we\s+all|all\s+of\s+us)\s+(?=had\s)/giu;
// "Priya's medicine 240" is for Priya. "Priya's birthday dinner", "Rahul's car petrol" are not only for them, "Rahul's card" is how it was paid.
const SHARED_THING = '(?:share|part|card|upi|gpay|account|side|turn|treat|birthday|bday|party|farewell|wedding|anniversary|house|home|place|car|bike|scooter|room|flat|friend|family|idea|name|half|hissa|hisse|personal|expenses?|kharcha|kharche|bina|bagair|ala?[wv]a|si[wv]a|liye|sa+th|paas|ba+d|pehle|beech)';
// "Priya's ticket 900 and mine 800": one ticket expense of 1700, 900 of it Priya's.
function eachOwn(text, names) {
  const whose = `(?:${names})(?:['’]?s|\\s+k[aei])|mine|my|mer[aei]`, amount = '₹?\\s*\\d[\\d,]*(?:\\.\\d+)?';
  const m = text.match(new RegExp(`^\\s*(${whose})\\s+(?!(?:share|part|half|hissa|hisse|card|upi|gpay|account)(?!\\p{L}))((?:\\p{L}+\\s+){1,2}?)(?:was\\s+)?(${amount})((?:\\s*(?:,|\\band\\b|\\baur\\b)*\\s*(?:and\\s+|aur\\s+)?(?:${whose})\\s+(?:was\\s+)?${amount})+)(\\s+paid\\s+by\\s+\\p{L}+)?\\s*$`, 'iu'));
  if (!m) return text;
  const rest = [...m[4].matchAll(new RegExp(`(${whose})\\s+(?:was\\s+)?(${amount})`, 'giu'))].map((x) => [x[1], x[2]]);
  const had = [[m[1], m[3]], ...rest].map(([w, n]) => [/^m(?:ine|y|er[aei])$/iu.test(w) ? 'I' : w.replace(/(?:['’]?s|\s+k[aei])$/iu, ''), +n.replace(/[^\d.]/g, '')]);
  if (new Set(had.map(([w]) => w.toLowerCase())).size < had.length) return text;
  return `${m[2]}${+had.reduce((t, [, n]) => t + n, 0).toFixed(2)}${m[5] || ''}, ${had.map(([w, n]) => `${w} had ${n}`).join(', ')}`;
}
function plainStory(text, people) {
  // "dinner 900 1500 not 900"
  text = text.replace(/(^|\D)(\d[\d.]*)(\D*?)[\s,]+(\d[\d.]*)\s+(?:not|nahin?)\s+\2(?![\d.]*\d)/iu, '$1$2$3, actually $4');
  text = text.replace(WE_DID, '$1').replace(WE_ALL_HAD, '$1we ');
  // "we paid 900 for lunch" does not say who: the speaker, until told otherwise. "we paid 300 each" does.
  if (!/\beach\b/iu.test(text)) text = text.replace(/^\s*we\s+(?:all\s+)?(?=(?:paid|spent)\s+(?:₹\s*)?\d)/iu, '');
  const names = people.map((p) => fromHindi(p.name || '').trim().split(/\s+/)[0]).filter((n) => n.length > 1).map((n) => n.replace(/[^\p{L}\d]/gu, '.')).join('|');
  if (!names) return text;
  const own = new RegExp(`^\\s*(?:(paid)\\s+for\\s+)?(${names})(?:['’]?s|\\s+k[aei])\\s+(?!${SHARED_THING}(?!\\p{L}))((?!phone\\s+(?:₹?\\d|se|was))(?:\\p{L}+\\s+){1,3}?)(?:was\\s+|for\\s+)?(₹?\\d[\\d,.]*)(?=\\s*(?:$|[,.]?\\s*paid\\s+by\\s|\\p{L}+\\s+(?:paid|n[ae])(?!\\p{L})))`, 'iu');
  text = eachOwn(text, names)
    // "one scooter 400 each": the 400 is the amount.
    .replace(/^\s*(?:one|1)\s+(?=\p{L}+\s+₹?\d[\d,.]*\s+each(?!\p{L}))/iu, '')
    // "Rahul's car petrol 1500", "Priya's mom's gift 900": a cost of the trip, not Rahul's or Priya's own.
    .replace(new RegExp(`^\\s*(?:${names})(?:['’]?s|\\s+k[aei])\\s+(?=(?:car|bike|scooter|scooty|room|friend)\\s+(?!(?:was|for|ka|ki|ke)\\s)\\p{L}+\\s+₹?\\d)`, 'iu'), '')
    .replace(new RegExp(`^\\s*(?:${names})['’]?s\\s+(mom|mum|mother|dad|father|brother|sister|wife|husband|son|daughter|friend|cousin|uncle|aunt)['’]?s\\s+(?=\\p{L}+\\s+₹?\\d)`, 'iu'), '$1 ')
    // "Rahul broke a glass 300 he paid": Rahul paid, everyone shares.
    .replace(new RegExp(`^\\s*(${names})\\s+(?!(?:k[aeio]|n[ae]|and|aur|or|paid)\\s)((?:(?!\\s(?:and|aur|i|we|me)\\s)[^\\d])*\\d[\\d,.]*(?:\\s+\\p{L}+)?)[\\s,.]+s?he\\s+paid\\s*$`, 'iu'), '$2 paid by $1');
  // "Rahul had already paid 1500", "Rahul is paying", "Rahul had to pay": Rahul paid.
  text = text.replace(/(\p{L})\s+(?:(?:had|has|have|will|is|was)\s+)?(?:(?:already|just|also|actually|only|finally|then|later|even|kindly|quickly|recently|again|now)\s+)+paid(?!\p{L}|\s+(?:by|back|me|him|her|to)\s)/giu, '$1 paid')
    .replace(new RegExp(`(^|[\\s,])(i|${names})\\s+(?:(?:is|am|was|will\\s+be)\\s+paying|ended\\s+up\\s+paying|ha[ds]\\s+to\\s+pay)(?!\\p{L}|\\s+(?:back|me|him|her|to|${names})(?!\\p{L}))`, 'giu'), '$1$2 paid')
    .replace(new RegExp(`^\\s*(${names})['’]?s\\s+turn(?:\\s+to\\s+pay)?(?:\\s+for)?[\\s,.]+(\\D+?\\s₹?\\d[\\d,.]*)\\s*$`, 'iu'), '$2 paid by $1')
    // "Rahul paid my entry 200", "Rahul ne meri ticket li 900", "I paid Rahul's cab 700": one person's own.
    .replace(new RegExp(`^\\s*(${names})\\s+(?:paid\\s+(?:for\\s+)?my|n[ae]\\s+mer[aei])\\s+(?!(?:share|part|half|hissa|hisse|card|upi|account|friends?|bill|paise)(?!\\p{L}))((?:(?!(?:and|aur)\\s)\\p{L}+\\s+){1,3}?)(?:(?:li|liy[ae]|kiy[ae]|kara|kari|karay[ai]|bhara)\\s+)?(₹?\\d[\\d,.]*)(?:\\s+(?:diy[ae]|kiy[ae]|ka|ki))?\\s*$`, 'iu'), '$2$3 for me paid by $1')
    .replace(new RegExp(`^\\s*i\\s+paid\\s+(?:for\\s+)?(${names})['’]?s\\s+(?!(?:share|part|half|hissa|hisse|card|upi|account|friends?|bill|debt|loan)(?!\\p{L}))((?:(?!(?:and|aur)\\s)\\p{L}+\\s+){1,3}?)(₹?\\d[\\d,.]*)\\s*$`, 'iu'), '$2$3 for $1')
    .replace(new RegExp(`(\\sand\\s+\\p{L}+)\\s+only\\s+(${names})\\s+paid\\s*$`, 'iu'), '$1 paid by $2')
    .replace(new RegExp(`\\s+on\\s+behalf\\s+of\\s+(${names})\\s*$`, 'iu'), ' for $1')
    .replace(new RegExp(`^\\s*(${names})\\s+ki\\s+taraf\\s+se\\s+maine\\s+(?:diy[ae]\\s+)?(.*?\\d.*?)(?:\\s+(?:diy[ae]|kiy[ae]))?\\s*$`, 'iu'), '$2 for $1')
    // "Rahul is vegetarian so chicken 600 without him"
    .replace(new RegExp(`^\\s*(${names})\\s+(?:is|was|has|had)\\s+[^\\d,]*?(?:,|\\bso\\b)\\s*(.*\\d.*?)\\s+without\\s+(?:him|her|them)\\s*$`, 'iu'), '$2 without $1');
  // "Rahul transferred 5000 to the hotel", "Rahul tipped the driver 200": paid to a stranger, for everyone.
  const stranger = (x) => /^(?:the|our)\s/iu.test(x) || x.toLowerCase().split(/\s+/).some((w) => CAT_OF[w]), by = (who) => (/^i$/iu.test(who) ? '' : ` paid by ${who}`);
  text = text.replace(new RegExp(`^\\s*(i|${names})\\s+(?:transferred|sent|wired)\\s+(₹?\\d[\\d,.]*)\\s+to\\s+(\\D+?)\\s*$`, 'iu'), (m, who, n, x) => (stranger(x) ? `${x.replace(/^(?:the|our)\s+/iu, '')} ${n}${by(who)}` : m))
    .replace(new RegExp(`^\\s*(i|${names})\\s+tipped\\s+(?:(?:the|our)\\s+(\\D+?)\\s+)?(₹?\\d[\\d,.]*)\\s*$`, 'iu'), (m, who, x, n) => `${x ? `${x} ` : ''}tip ${n}${by(who)}`);
  // "Rahul bought me a coffee 180": Rahul paid, it is only mine.
  text = text.replace(new RegExp(`^\\s*(i|${names})\\s+(?:bought|got)\\s+(me|${names})\\s+(?!(?:and|aur|from|to|for)\\s)((?:\\p{L}+\\s+){1,4})(?:for\\s+|worth\\s+)?(₹?\\d[\\d,.]*)\\s*$`, 'iu'), (m, by, whom, what, n) => (by.toLowerCase() === whom.toLowerCase() || (/^i$/iu.test(by) && /^me$/iu.test(whom)) ? m : `${what}${n} for ${whom}${/^i$/iu.test(by) ? '' : ` paid by ${by}`}`))
    // "spent 1200 on dinner Priya paid", "hotel payment 7000 I did".
    .replace(new RegExp(`^\\s*(?:we\\s+)?spent\\s+(₹?\\d[\\d,.]*k?)\\s+(?:on|for)\\s+(\\D+?)\\s+(?:and\\s+)?(${names})\\s+paid(?:\\s+(?:it|for\\s+it))?\\s*$`, 'iu'), '$2 $1 paid by $3')
    .replace(new RegExp(`(\\d)\\s+(i|${names})\\s+did(?:\\s+(?:it|that))?\\s*$`, 'iu'), (m, d, who) => (/^i$/iu.test(who) ? d : `${d} paid by ${who}`))
    .replace(new RegExp(`(\\d)\\s+(${names})\\s+k[aei]\\s*$`, 'iu'), '$1 for $2');
  // "without Priya 3000 Rahul paid": Rahul is not left out too.
  if (/\b(?:without|except|minus)\b/iu.test(text) && (text.match(/\d+/g) || []).length === 1) text = text.replace(new RegExp(`(\\d)\\s+(${names})\\s+paid\\s*$`, 'iu'), '$1, paid by $2');
  return text
    .replace(own, (m, paid, who, what, n) => (what.toLowerCase().trim().split(/\s+/).some((w) => new RegExp(`^(?:${names}|n[ae]|k[aeio]|ko|and|aur|for|to|paid|had|owes?)$`, 'iu').test(w)) ? m : `${what}${n} for ${who}`))
    .replace(new RegExp(`\\s(${names})['’]?s\\s+(?:personal|own)\\s*$`, 'iu'), ' for $1')
    .replace(new RegExp(`(\\d)\\s+(${names})['’]?s\\s+(?:phone|card|upi|gpay|account)\\s*$`, 'iu'), '$1 paid by $2');
}

// What people say around an expense: "okay so ...", "please add ...", "... likh do", "... thanks". Only at the two ends.
const EXPENSE = '(?:expenses?|kharch[ae])';
const OPENING = new RegExp(`^\\s*(?:${['ok(?:ay)?', 'so', 'u+h*m+', 'u+h+', 'hm+', 'hey', 'hello', 'hi', 'well', 'listen', 'please', 'and', 'aur', 'ac+h+a+', 'arr?e+y?', 'ya+r', 'ha+n', 'dekho', 'suno', 'bha+i', 'matlab', 'i\\s+think', 'hisa+b', 'note(?:\\s+(?:down|that|karo))?', 'likh(?:o|na|\\s+(?:do|lo))',
  `(?:add|new|create)\\s+(?:an?\\s+|one\\s+|new\\s+|this\\s+)*${EXPENSE}(?:\\s+(?:of|for))?`, `(?:ek\\s+)?(?:nay?a\\s+)?${EXPENSE}\\s+(?:likho|likh\\s+(?:do|lo)|add\\s+kar(?:o|\\s+(?:do|lo)))`].join('|')})(?![\\p{L}\\d'’])[\\s,.!:]*(?=[^\\s,.!])`, 'iu');
const CLOSING = /(\p{L}+|[^\s,.!])[\s,.!]+(?:please|ok(?:ay)?|thanks|thank\s+you|ba+s|na|ya+r|bha+i|bro|right|done|th(?:ee|i)k\s+hai|that(?:['’]?s|\s+is)\s+(?:it|all)|hai\s+na|ha+n|likh(?:o|na|\s+(?:do|lo|dena|lena))|(?:add|note)\s+kar(?:o|na|\s+(?:do|lo|dena|lena)))[\s,.!]*$/iu;
// "paid by bhai", "Amit ko add karo", "40 ki bas": there the last words are not talk.
const LEADS_ON = /(?:^|[^\p{L}])(?:(?:by|with|for|and|aur|or|to|from|of|on|the|a|an|my|mer[aei]|k[aeio])\s+(?:ba+s|bha+i|bro|ya+r)|(?:ko|bhi|bhee)\s+(?:add|note)\s+kar\p{L}*(?:\s+\p{L}+)?)[\s,.!]*$/iu;
function plainEnds(text, people, base) {
  const named = new Set(people.map((p) => fromHindi(p.name || '').trim().toLowerCase().split(/\s+/)[0]));
  for (let m; (m = text.match(OPENING)) && !named.has(m[0].trim().toLowerCase().split(/[\s,.!:]+/)[0]); ) text = text.slice(m[0].length);
  // "add dinner 500" is an expense. "add Amit" and "add Amit to dinner 500" bring a person in.
  const add = base == null && text.match(/^\s*add\s+(?=(\p{L}+|\d+)(?:\s+(\p{L}+))?.*(?:\d|\b(?:hundred|thousand|fifty|sixty|seventy|eighty|ninety|twenty|thirty|forty|sau|hazaa?r|lakh)\b)|\d)/iu);
  if (add && (!/^(?:to|too|also|and|aur|in|ko|bhi)$/iu.test(add[2] || '') || /\b(?:paid|pay|gave|spent|had|n[ae]|di|diy[ae])\b/iu.test(text))) text = text.slice(add[0].length);
  for (let m; (m = text.match(CLOSING)) && (!LEADS_ON.test(text) || /\b(?:book|pay)\s+k[ie]\s+\p{L}+[\s,.!]*$/iu.test(text)) && !named.has(m[0].slice(m[1].length).trim().toLowerCase().replace(/^[\s,.!]+/, '').split(/[\s,.!]+/)[0]); ) text = text.slice(0, m.index) + m[1];
  return text;
}

// Uneven shares said after the total: "Rahul 40% rest me", "60 40 with Rahul", "Rahul double", "Rahul 100 baaki sab barabar".
// Every word must be understood and the shares must add up, else the other rules read the sentence.
const SHARE_ME = new Set(['me', 'i', 'my', 'mine', 'mera', 'meri', 'mere', 'main', 'mujhe', 'myself']), SHARE_REST = new Set(['rest', 'baaki', 'baki', 'remaining', 'others', 'other', 'remainder']);
const SHARE_ALL = new Set(['equal', 'equally', 'barabar', 'everyone', 'everybody', 'all', 'sab', 'sabka', 'sabhi', 'log', 'evenly']), SHARE_SMALL = { a: 1, one: 1, ek: 1, two: 2, do: 2, three: 3, teen: 3 };
const SHARE_FILL = new Set(['owes', 'owe', 'pays', 'pay', 'ate', 'had', 'has', 'have', 'ka', 'ki', 'ke', 'is', 'was', 'were', 'will', 'dega', 'degi', 'denge', 'dunga', 'gets', 'get', 'takes', 'take', 'the', 'split', 'divided', 'divide', 'it', 'with', 'saath', 'between', 'among', 'beech', 'mein', 'and', 'aur', 'of', 'us', 'to', 'hai', 'as', 'much', 'ne', 'khaya', 'khaye', 'khayi', 'khai', 'hum', 'teeno', 'dono']);
const SHARE_PART = /^(?:shares?|parts?|portions?|hiss[ae])$/u, SHARE_OF = { half: 2, aadha: 2, aadhi: 2, adha: 2, third: 3, thirds: 3, tihai: 3, fourth: 4, fourths: 4, quarter: 4, quarters: 4, chauthai: 4 }, SHARE_TIMES = { double: 2, twice: 2, dugna: 2, triple: 3 };
const PAY_WORDS = new Set(['paid', 'gave', 'put', 'contributed', 'diya', 'diye', 'di', 'ne', 'maine', 'by', 'from', 'cash', 'card', 'upi', 'gpay']), PAY_FILL = new Set(['the', 'and', 'aur', 'mein', 'se', 'in', 'we', 'half', 'dono', 'kiya', 'kiye', 'was', 'were', 'it', 'most', 'just']);
function sharesIn(toks, find, paying) {
  const items = [], flags = {};
  if (paying && toks.some((w) => /^(?:mine|my|mer[aei]|only|sirf)$/u.test(w))) return null;
  for (let i = 0; i < toks.length; i++) {
    const w = toks[i], next = toks[i + 1], who = SHARE_ME.has(w) || (paying && w === 'maine') ? { id: 'me', n: 1 } : find(toks, i);
    if (who) { items.push({ who: who.id }); i += who.n - 1; continue; }
    const n = /^\d/.test(w) ? +w : next in SHARE_OF || SHARE_PART.test(next || '') ? SHARE_SMALL[w] : undefined;
    if (n !== undefined) {
      if (next === '%' || next === 'percent') { items.push({ kind: 'pct', n }); i++; } else if (next in SHARE_OF) { items.push({ kind: 'part', n: n / SHARE_OF[next] }); i++; } else if (SHARE_PART.test(next || '')) { items.push({ kind: 'weight', n }); i++; } else items.push({ kind: 'num', n });
    } else if (w in SHARE_OF) items.push({ kind: 'part', n: 1 / SHARE_OF[w] });
    else if (w in SHARE_TIMES) items.push({ kind: 'weight', n: SHARE_TIMES[w] });
    else if (SHARE_REST.has(w)) items.push({ rest: true });
    else if (SHARE_ALL.has(w)) items.push({ all: true });
    else if (w === 'each') items.push({ each: true });
    else if (w === 'only' || w === 'sirf') flags.only = true;
    else if (w === 'ratio' || w === ':') flags.ratio = true;
    else if (SHARE_PART.test(w)) flags.part = true;
    else if (paying && w === 'both') flags.both = true;
    else if (!(paying ? PAY_WORDS.has(w) || PAY_FILL.has(w) : SHARE_FILL.has(w)) && !(items[items.length - 1]?.who && /^(?:ji|bhai|bhaiya|didi|uncle|aunty|sir|madam)$/u.test(w))) return null;
  }
  return { items, flags };
}
function sharesOf({ items, flags }, total, payer, ctx, equal) {
  const id = (w) => (w === 'me' ? ctx.me : w), nums = items.filter((x) => x.kind), people = items.filter((x) => x.who).map((x) => id(x.who));
  if (!nums.length && items.length && items.every((x) => x.all)) return equal && { mode: 'equal', parts: Object.fromEntries(ctx.members.map((m) => [m, ctx.weights?.[m] || 1])) };
  if (!nums.length || new Set(people).size !== people.length) return null;
  const said = new Map(); let rest = null, restValue = null;
  const pair = nums.length === 2 && items[0].kind && items[1].kind && items.slice(2).every((x) => x.who);
  if (pair) {
    const ids = people.length === 1 && payer === ctx.me && people[0] !== ctx.me ? [ctx.me, people[0]] : people, sum = nums[0].n + nums[1].n;
    if (ids.length !== 2) return null;
    if (nums.every((x) => x.kind === 'num')) { const kind = sum === 100 ? 'pct' : flags.ratio ? 'weight' : 'num'; nums.forEach((x) => { x.kind = kind; }); }
    ids.forEach((p, i) => said.set(p, nums[i]));
  } else {
    const valueFirst = !!items[0].kind; let open = [], value = null;
    const close = () => { if (!open.length && !value) return true; if (!open.length || !value) return false; for (const p of open) said.set(p, value); open = []; value = null; return true; };
    for (let i = 0; i < items.length; i++) {
      const x = items[i];
      if (x.rest) {
        if (rest && !rest.length && (items[i - 1].rest || items[i - 1].all)) continue; // "others share the rest"
        if (rest || !close()) return null;
        rest = [];
        while (items[i + 1] && !items[i + 1].kind && !items[i + 1].rest && !items[i + 1].each) { i++; if (items[i].who) rest.push(id(items[i].who)); }
        if (items[i + 1]?.kind) { restValue = items[++i]; if (items[i + 1]?.each) i++; if (i < items.length - 1) return null; }
      } else if (x.kind) {
        if (value) return null;
        value = x;
        if (!valueFirst) { const each = items[i + 1]?.each; if (each) i++; if (open.length > 1 && !each) return null; if (!close()) return null; }
      } else if (x.who) { open.push(id(x.who)); if (valueFirst && !close()) return null; } else return null;
    }
    if (open.length && !value && !rest && [...said.values()].some((x) => x.kind === 'weight')) for (const p of open) said.set(p, { kind: 'weight', n: 1 }); else if (!close()) return null;
  }
  const others = () => ctx.members.filter((m) => !said.has(m)), values = [...said.values()];
  if (rest && !rest.length) rest = others();
  if (rest && (!rest.length || rest.some((p) => said.has(p)))) return null;
  if (values.some((x) => x.kind === 'weight')) {
    if (values.some((x) => x.kind !== 'weight' && !(x.kind === 'num' && x.n < 20)) || (restValue && restValue.n >= 20)) return null;
    if (!rest && said.size === 1) rest = others();
    const parts = Object.fromEntries([...said].map(([p, x]) => [p, x.n]));
    for (const p of rest || []) parts[p] = restValue?.n || 1;
    return { mode: 'shares', parts };
  }
  const paise = (x) => Math.round(x.kind === 'pct' ? total * x.n / 100 : x.kind === 'part' ? total * x.n : x.n * 100), parts = Object.fromEntries([...said].map(([p, x]) => [p, paise(x)])), left = total - Object.values(parts).reduce((a, b) => a + b, 0);
  if (!rest && Math.abs(left) > 2) {
    if (said.size !== 1) return null;
    if (flags.only) rest = others(); else if (flags.part || values[0].kind === 'part') { if (said.has(payer)) return null; rest = [payer]; } else return null;
  }
  if (!rest) { if (values.every((x) => x.kind === 'pct')) return { mode: 'percent', parts: Object.fromEntries([...said].map(([p, x]) => [p, x.n])) }; parts[[...said.keys()].pop()] += left; return { mode: 'exact', parts }; }
  if (left <= 0 || (restValue && Math.abs(paise(restValue) * rest.length - left) > 2)) return null;
  return { mode: 'exact', parts: { ...parts, ...computeOwed(left, { mode: 'shares', parts: Object.fromEntries(rest.map((p) => [p, ctx.weights?.[p] || 1])) }) } };
}
// Who paid how much of it: "I paid 600 and Rahul 400", "700 by Rahul, 300 by Priya", "Rahul and I paid half half".
function paidBy({ items, flags }, total, ctx) {
  const people = [...new Set(items.filter((x) => x.who).map((x) => (x.who === 'me' ? ctx.me : x.who)))], nums = items.filter((x) => x.kind);
  if (people.length < 2 || items.some((x) => x.all)) return null;
  const halves = people.length === 2 && nums.length === 2 && nums.every((x) => x.n === 0.5);
  if ((halves || (flags.both && !nums.length)) && !items.some((x) => x.rest)) return computeOwed(total, { mode: 'equal', parts: Object.fromEntries(people.map((p) => [p, 1])) });
  const split = sharesOf({ items, flags: {} }, total, null, { ...ctx, members: [] });
  return split && split.mode !== 'shares' && Object.keys(split.parts).length === people.length ? computeOwed(total, split) : null;
}
// The words before the shares are read with `head`, which does not look for shares again: a row of numbers would double the work with each one.
function unevenShares(text, ctx) {
  text = hindiDigits(text);
  if (!/(?:%|percent|rest|ba+ki|remaining|others?|half|a+dh[ai]|third|tihai|fourth|quarter|chauthai|double|twice|dugna|triple|shares?|parts?|hiss[ae]|ratio|only|sirf|both|paid\s+by\s+\p{L}+[\s,]+(?:sab|all|every|equal)|\d\s*[-\/:\s]\s*\d|\d.*\d.*\d)/iu.test(text)) return null;
  text = peopleSaid(plainEnds(wholeNumbers(dropNaming(priceInDigits(text))), ctx.people, ctx.base), ctx.people);
  text = text.replace(/^(.*?)[\s,]+(today|yesterday|kal|aaj)[\s.]*$/iu, (m, t, d) => (ctx.people.some((p) => fromHindi(p.name).toLowerCase().startsWith('kal')) ? m : `${d} ${t}`)); // the day goes first, so the shares end the sentence
  const all = [...text.matchAll(/\d+(?:\.\d+)?|[%:]|\p{L}+/gu)], toks = all.map((m) => m[0].toLowerCase()), first = toks.findIndex((t) => /^\d/.test(t));
  if (first < 0) return null;
  const names = ctx.people.flatMap((p) => { const w = fromHindi(p.name).toLowerCase().trim().split(/\s+/); return w.length > 1 ? [[w, p.id], [[w[0]], p.id]] : [[w, p.id]]; }).sort((a, b) => b[0].length - a[0].length);
  const find = (t, i) => { const hit = names.filter(([w]) => w.every((x, k) => t[i + k] === x)), best = hit.filter(([w]) => w.length === hit[0][0].length); return best.length === 1 ? { id: best[0][1] === ctx.me ? 'me' : best[0][1], n: best[0][0].length } : null; };
  for (let i = first + 1; i < toks.length; i++) {
    if (/^(?:by|for|at|from|paid|gave)$/u.test(toks[i - 1])) continue;
    const tail = toks.slice(i), loose = i && toks[i - 2] !== 'by' && (SHARE_ME.has(toks[i - 1]) || find(toks, i - 1)); // "I | paid 70": the payer is outside
    const paying = !loose && tail.some((t) => PAY_WORDS.has(t)) && sharesIn(tail, find, true);
    const once = /^paid by \S+ [^%]*(?:%|percent|half|third|fourth|quarter)/u.test(tail.join(' ')) && tail.filter((t) => PAY_WORDS.has(t)).length === 2; // "paid by me, 60% Rahul 40%" is how it is shared
    if (paying && !once && paying.items.filter((x) => x.who).length > 1) {
      const head = parseExpense(text.slice(0, all[i].index).replace(/[\s,;.]+$/u, ''), { ...ctx, base: null, head: true }), paid = head.amount && head.kind !== 'settle' && head.slots.paid !== 'ok' && paidBy(paying, head.amount, ctx);
      if (paid) return { ...head, paid, payers: Object.keys(paid), slots: { ...head.slots, paid: 'ok' } };
    }
    const got = sharesIn(tail, find);
    if (!got || !(got.items.some((x) => x.kind) || (got.items.length && got.items.every((x) => x.all)))) continue;
    const head = parseExpense(text.slice(0, all[i].index).replace(/[\s,;.]+$/u, ''), { ...ctx, base: null, head: true }), payers = Object.keys(head.paid);
    if (!head.amount || head.kind === 'settle' || payers.length !== 1) return null;
    const split = sharesOf(got, head.amount, payers[0], { ...ctx, members: [...(ctx.members?.length ? ctx.members : [ctx.me]), ...payers.filter((p) => p.startsWith('new:'))] }, /\bpaid\s+by\s+\p{L}+[\s,]*$/iu.test(text.slice(0, all[i].index)));
    if (split) return { ...head, split, slots: { ...head.slots, who: 'ok', split: 'ok' }, warnings: head.warnings.filter((w) => !/share|split|ratio/iu.test(w)) };
  }
  return null;
}
/** A family is one share, so "both families", "our family" and "Deepak ki family" are read as the person who stands for it. */
function familySaid(text, here, { unit, people, me }) {
  const first = (id) => (people.find((p) => p.id === id)?.name || '').split(' ')[0], many = [...new Set(here.map(unit))].filter((u) => here.filter((id) => unit(id) === u).length > 1);
  const names = people.map((p) => p.name.split(' ')[0]).filter((n) => /^\p{L}[\p{L}\p{M}]+$/u.test(n)).join('|');
  const whole = 'family(?!\\s+(?:pack|dinner|lunch|breakfast|room|ticket|pass|trip)|[\\p{L}\\p{M}])', start = '(^|[^\\p{L}\\p{M}])', swap = (re, by) => { text = text.replace(new RegExp(start + re, 'giu'), by); };
  if (many.length === 2) swap('(?:for\\s+)?(?:both(?:\\s+of)?(?:\\s+the)?|dono|donon)\\s+(?:famil(?:y|ies)|couples?)(?:\\s+(?:ka|ke|ki))?(?![\\p{L}\\p{M}])', `$1for ${many.map((u) => (u === unit(me) ? 'me' : first(u))).join(' and ')}`);
  const mine = `(?:my|our|hamari|humari|meri|apni)\\s+${whole}`;
  swap(mine + '\\s+(?:ka|ki|ke)(?![\\p{L}\\p{M}])', '$1mera');
  swap(mine + '\\s+ne(?![\\p{L}\\p{M}])', '$1maine');
  swap(mine + '\\s+ko(?![\\p{L}\\p{M}])', '$1mujhe');
  swap(mine + '(?=\\s+(?:had|paid|pays|owes?|gave|spent|took|ate|gets?)(?![\\p{L}\\p{M}]))', '$1I');
  swap(mine, '$1me');
  if (names) swap(`(${names})(?:['’]?s|\\s+ki)?\\s+${whole}`, '$1$2');
  return text;
}
/**
 * Read one expense. With `ctx.unit` (person -> the one who stands for their family) a family is one share:
 * whoever of it is named takes its place, and its parts end on that one id. Who paid stays the person who paid.
 */
export function parseExpense(text, ctx) {
  const { unit, ...c } = ctx;
  if (!unit) return parseOne(text, c);
  const here = ctx.members?.length ? ctx.members : [ctx.me], units = [...new Set(here.map(unit))];
  if (units.length < here.length) text = familySaid(text, here, ctx);
  const read = (by) => { const members = units.map((u) => by[u] || u); return { r: parseOne(text, { ...c, members }), members }; };
  let by = { [unit(ctx.me)]: ctx.me }, { r, members } = read(by);
  if (r.kind === 'settle') return r;
  const named = Object.keys(r.split.parts).filter((id) => !members.includes(id) && units.includes(unit(id)));
  if (named.length) { for (const id of named) by = { ...by, [unit(id)]: id }; r = read(by).r; }
  const parts = {};
  for (const id in r.split.parts) { const u = unit(id), v = r.split.parts[id]; parts[u] = r.split.mode === 'equal' ? Math.max(parts[u] || 0, v) : (parts[u] || 0) + v; }
  return { ...r, split: { ...r.split, parts } };
}
function parseOne(text, ctx) {
  const { me } = ctx, members = ctx.members?.length ? ctx.members : [me];
  const as = standIns(heardText(text, ctx.people), ctx.people), { people } = as, hid = hideNames(as.text);
  text = fromHindi(hid.text);
  // The date said last counts: "12 december, no 13 december".
  let dated = null;
  for (let d, n = 0; n < 5 && (d = takeDate(text, ctx.now)); n++) { if (!dated || d.at >= dated.at) dated = d; text = d.text.replace(/[\s,]+(?:no|not|nahin?|actually|sorry|to)[\s,]*$/iu, ''); }
  if (!ctx.base && /\d/.test(text = wholeNumbers(text))) text = partOf(plainMany(text, patternsOf(people).re, (who) => sizeWith(who, people, members)), people, members);
  text = plusMore(text, ctx.base);
  // Of a saved bill: "double it", "Zoya should pay 600".
  if (ctx.base) text = willPay(text, patternsOf(people).re, ctx.base).replace(/^\s*(?:(?:make|do)\s+it\s+(double|half)|(double|half|halve|aadha|adha)\s+(?:it|that|kar(?:o|\s+do)?))[\s.!]*$/iu, (m, a, b) => `make it ${Math.round(ctx.base * 100 * (/^double$/iu.test(a || b) ? 2 : 0.5)) / 100}`);
  if (!ctx.base && !ctx.head) text = ofTheBill(shortSaid(text, patternsOf(people).re), patternsOf(people).re);
  if (!ctx.base && !ctx.head && /\b(?:others?|rest|remaining|baaki)\b/iu.test(text)) text = byOthers(text, patternsOf(people).re);
  if (!ctx.base && !ctx.head && /\b(?:paid|gave|pay|give|owes?|for)\b/iu.test(text)) text = twoPaid(text, patternsOf(people).re);
  if (!ctx.base && !ctx.head && /\b(?:nothing|zero|nil|0|nahi+n?)\b/iu.test(text)) text = noShare(text, patternsOf(people).re);
  if (!ctx.base && !ctx.head && /\b(?:only|just|sirf)\b/iu.test(text)) text = smallShare(text, patternsOf(people).re, people.filter((p) => members.includes(p.id)).map((p) => (p.id === me ? 'me' : p.name.split(' ')[0])));
  const shared = !ctx.base && !ctx.head && unevenShares(text, { ...ctx, people });
  if (shared) return { ...shared, desc: cap1(as.back(hid.back(shared.desc))), ...(dated && { date: dated.time, slots: { ...shared.slots, when: 'ok' } }) };
  // A promise is not a payment: "I will pay back later".
  text = dashStyle(dropCounts(plainStory(perNight(peopleSaid(plainEnds(wholeNumbers(dropNaming(priceInDigits(text))), people, ctx.base), people)), people), people)).replace(/[,.;]?\s*(?:\b(?:i|we|he|she|they)\s+will|\b(?:i|we)[’']ll)\s+(?:pay|return|give|settle|clear|transfer)\b[^,.;]*/gi, '');
  text = untie(plainHinglish(tie(text, people)));
  text = untie(plainFixes(plainSpeech(tie(plainPeople(text, people), people))));
  const norm = normalize(text || '');
  const toks = tokenize(norm, text || '');
  const resolve = makeResolver(people, me, members), toksSaid = toks.map((t) => String(t.v));
  const newNames = new Map(); // lower -> display
  const warnings = [];
  const replaced = []; // amounts taken back by a correction

  // "both of us", "both of them", "hum dono", "dono", "both" -> one marker, never a person name.
  for (let i = 0; i < toks.length; i++) {
    const v = toks[i].v, n1 = toks[i + 1]?.v, n2 = toks[i + 2]?.v;
    if (v === 'both' && n1 === 'of' && (n2 === 'us' || n2 === 'them' || n2 === 'you')) toks.splice(i, 3, { t: 'w', v: '__both' });
    else if ((v === 'hum' || v === 'ham' || v === 'we') && (n1 === 'dono' || n1 === 'donon' || n1 === 'both')) toks.splice(i, 2, { t: 'w', v: '__both' });
    else if (v === 'both' || v === 'dono' || v === 'donon') toks[i] = { t: 'w', v: '__both' };
    else if (v === 'drop' && RIDE.test(toks[i - 1]?.v) && !people.some((p) => p.name.toLowerCase().split(' ')[0] === n1)) toks[i] = { ...toks[i], v: 'dropoff' };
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
      else if (mode === 'add') { added.push(t.v); if (t.v === '*') excluded.clear(); else excluded.delete(t.v); lastP = null; }
      else if (mode === 'owe') { addOwed(t.v); lastP = { id: t.v, role: 'owe' }; }
      else { pending.push(t.v); lastP = { id: t.v, role: 'n' }; }
      continue;
    }
    if (t.t === 'num') {
      const n = Math.round(t.v * 100);
      if (next?.t === 'w' && WAYS.has(next.v)) { ways = t.v; i++; continue; }
      if (total != null && overrideAt >= 0 && i === overrideAt + 1) { for (const p of payers) if (p.amt === total) p.amt = null; replaced.push(total); total = n; continue; } // "actually 1500 paid by Rahul"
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
        if (lastP.role === 'pay') { addPayer(lastP.id).amt = n; if (!(mode === 'pay' && ['and', 'aur'].includes(next?.v) && T[i + 2]?.t === 'p' && T[i + 3]?.t === 'num')) mode = 'n'; }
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
        replaced.push(total); total = n; overrideAt = -9; continue;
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
      // "cab for Rahul, paid 640": Rahul was not the payer, the speaker was.
      if (next?.t === 'num' && lastP && !group) { const id = findPayer(lastP.id) ? lastP.id : me; lastP = { id, role: 'pay' }; addPayer(id).amt = Math.round(next.v * 100); i++; if (total == null && payers.length === 1) {/* total derived later */} }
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
  for (const id of expand(added)) if (!partIds.includes(id) && !excluded.has(id)) partIds.push(id);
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
  // Amounts that were said but explain nothing in the result, in rupees. Counts, dates and corrected amounts are not listed.
  function unusedIn(d) {
    if (d.amount == null || ctx.base != null) return [];
    const near = (a, b) => Math.abs(a - b) < 1, exact = d.split.mode === 'exact' ? Object.values(d.split.parts) : [];
    const known = [d.amount, ...Object.values(d.paid), ...exact, ...replaced], is = (v) => known.some((k) => near(k, v));
    const said = T.map((t, i) => (t.t === 'num' && !/^(?:people|persons?|log|friends|nights?|days?|ways|baje|am|pm|km|min|minutes?|hours?|(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)\p{L}*)$/u.test(T[i + 1]?.v || '') ? Math.round(t.v * 100) : 0)).filter((v) => v >= 2000);
    const many = T.filter((t) => t.t === 'num').map((t) => t.v);
    const pct = T.filter((t) => t.t === 'pct').map((t) => t.v / 100);
    const helps = (v, i) => is(v) || (d.amount % v === 0 && (many.includes(d.amount / v) || T.some((t) => t.t === 'w' && ['each', 'apiece', 'per', 'ek', 'wali', 'wale', 'wala'].includes(t.v)))) || pct.some((p) => is(v * (1 + p)) || is(v * (1 - p)))
      || said.some((w, j) => j !== i && (is(v + w) || is(v - w) || is(w - v) || said.some((z, k) => k !== i && k !== j && (is(v + w + z) || is(v + w - z)))));
    return said.filter((v, i) => !helps(v, i)).map((v) => v / 100);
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
  /** "Everyone" is never a person in the result: "everyone owes me 200" is 200 from each of the others. */
  function everyone(d) {
    const parts = d.split.parts;
    if (!('*' in parts) && !('*' in d.paid)) return d;
    const by = Object.keys(d.paid), to = Object.keys(parts);
    if (by.length === 1 && to.length === 1 && by[0] !== to[0] && d.amount) {
      const owing = to[0] === '*', one = owing ? by[0] : to[0], others = members.filter((id) => id !== one);
      if (others.length) {
        const each = Object.fromEntries(others.map((id) => [id, d.amount])), total = d.amount * others.length;
        return { ...d, kind: undefined, desc: /^(?:|owed?|settlement)$/iu.test(d.desc || '') ? 'Loan' : d.desc, amount: total, paid: owing ? { [one]: total } : each, split: { mode: 'exact', parts: owing ? each : { [one]: total } } };
      }
    }
    const spread = (o, whole) => {
      if (!('*' in o)) return o;
      const { '*': n, ...rest } = o, free = members.filter((id) => !(id in rest)), to = free.length ? free : members;
      to.forEach((id, i) => { rest[id] = (rest[id] || 0) + (whole ? Math.floor(n / to.length) + (i < n % to.length ? 1 : 0) : n / to.length); });
      return rest;
    };
    return { ...d, paid: spread(d.paid, true), split: d.split.mode === 'equal' ? { mode: 'equal', parts: Object.fromEntries([...new Set([...Object.keys(parts).filter((k) => k !== '*'), ...members])].map((id) => [id, 1])) } : { ...d.split, parts: spread(parts, d.split.mode === 'exact') } };
  }
  function finish(d) {
    d = everyone(d);
    if (d.desc) d.desc = cap1(as.back(hid.back(d.desc)));
    const category = categoryOf(d.desc || '');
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
      when: dated || toks.some((t) => t.t === 'date' || t.v === 'yesterday' || t.v === 'kal' || DAYS.includes(t.v)) ? 'ok' : null,
    };
    // "monthly", "every month", "har mahine", "weekly", "har hafte"
    const low = ' ' + (text || '').toLowerCase() + ' ';
    const repeat = /\b(monthly|every month|each month|per month|har mahin[ae]|mahine ka|har month)\b/.test(low) ? 'month' : /\b(weekly|every week|each week|har hafte|har week)\b/.test(low) ? 'week' : null;
    const { meta, ...rest } = d;
    return { ...rest, desc: d.desc || fallback, category, date: dated ? dated.time : parseDate(toks, ctx.now || Date.now()).getTime(), newNames: nn, warnings, unused: unusedIn(d), slots, repeat, onTop, payers: m.payers || [], heard: heardList() };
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
  for (const clause of wholeNumbers(said).split(/[,;\n]+/).map((c) => c.trim()).filter(Boolean)) {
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
const JOINS = /\s*(?:[,;\n]+|[.।](?=\s)|\b(?:and|aur|then|phir|also)\b)\s*/giu;
// A number that is a place or a count, not money.
const LABEL = /\b(?:room|gate|seat|floor|table|platform|flat|people|log|persons?|bags?|nights?|days?|hours?)\b/iu;
// "dinner 900, make it 1500 and cab 340": what starts so changes the expense before it.
const CHANGES = /^(?:make\s+(?:it|that)|change\s+(?:(?:it|that|the\s+amount|amount)\s+)?to|update|correct(?:ion|ed)?|it\s+should|₹?\d[\d.]*\s+(?:not|nahin?)\s+₹?\d|₹?\d[\d.]*\s+(?:tha|thi|hua)(?=\s*(?:[,.]|$)))(?!\p{L})/iu;
const FIXES = /\b(?:no|not|nahin?|actually|sorry|wait|instead|matlab|i mean)\b/iu;
// With `any`, unknown things ("kokum 100") are cut too; without it they are listed in `unsure`, as they may be a new friend's name.
// One date for all of them ("12 december lunch 500 and cab 300") goes with each. With more dates each keeps its own:
// they are cut out as a word without digits, so that no part of a date is taken for an amount.
/**
 * One payer for a list of bills: "Deepak paid cab 300, lunch 900 and tea 60" and "toll 95, parking 50, Deepak paid".
 * Only when the others are a thing and its price. After a comma only: "cab 300, dinner 500 Deepak paid" is about the dinner.
 */
function onePayer(all, { names, re }) {
  if (all.length < 2) return;
  const sum = '(?:₹|rs\\.?)?\\s*\\d[\\d,]*(?:\\.\\d+)?(?:\\s*(?:rs\\.?|rupees|bucks))?', any = new RegExp(`(?:^|[^\\p{L}])(?:${[...names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'i', 'me', 'my', 'mine', 'maine', 'mera', 'paid', 'ne', 'by', 'only', 'just', 'for'].join('|')})(?![\\p{L}\\p{M}])`, 'iu');
  const bare = (x) => new RegExp(`^(?:and\\s+|aur\\s+)?\\p{L}[\\p{L}\\p{M}\\s]*\\s${sum}[\\s,.;]*$`, 'iu').test(x) && !any.test(x), who = (m) => (/^(?:i|maine)$/iu.test(m) ? 'me' : m);
  const last = all.length - 1, first = all[0].match(re(`^\\s*(?:#P|(i))\\s+paid\\s+(?:for\\s+)?(?:the\\s+)?(?=\\p{L}[\\p{L}\\p{M}\\s]*\\s${sum}[\\s,.;]*$)`));
  if (first && all.slice(1).every(bare) && !any.test(all[0].slice(first[0].length))) {
    const by = who(first[0].trim().replace(/\s+paid[^]*$/iu, ''));
    for (let i = 1; i <= last; i++) all[i] = `${all[i].replace(/[\s,.;]+$/u, '')} paid by ${by}`;
    return;
  }
  const end = all[last].match(re('\\s*,\\s*(?:(?:and|all|both|sab|dono)\\s+)*(?:(?:was\\s+|were\\s+)?paid\\s+by\\s+(?:#P|(me))|(?:#P|(i))\\s+paid(?:\\s+(?:for\\s+)?(?:both|all|everything|it\\s+all))?|(?:#P\\s+ne|(maine))\\s+diy[ae])[\\s.]*$'));
  if (!end || !bare(all[last].slice(0, -end[0].length)) || !all.slice(0, last).every(bare)) return;
  const by = who(end[0].match(re('(?:#P|(?:^|\\s)(me|i|maine)(?=\\s|$))'))[0].trim());
  all[last] = all[last].slice(0, -end[0].length);
  for (let i = 0; i <= last; i++) all[i] = `${all[i].replace(/[\s,.;]+$/u, '')} paid by ${by}`;
}
export function splitExpenses(said, ctx, any) {
  const as = standIns(heardText(said, ctx.people), ctx.people), hid = hideNames(as.text), back = (t) => as.back(hid.back(t));
  const latin = fromHindi(hid.text); if (partOf(latin, as.people, ctx.members || []) !== latin) return [back(hid.text)];
  const summed = sumOfFew(hid.text), all = splitSaid(summed, { ...ctx, people: as.people }, any);
  if (summed !== hid.text && all.length === 1) return [back(hid.text)];
  // "Sneha paid 2400 for dinner and 300 for dessert": she paid both.
  const by = all.length > 1 && !/[.।]\s/u.test(hid.text) && all[0].match(/^(?:(?:kal|aaj|today|yesterday)\s+)?(\p{L}+)\s+(paid|gave|spent)\s+(?:₹|rs\.?)?\s*\d[\d,.]*\s+(?:for|on)\s/iu);
  if (by && all.slice(1).every((x) => /^(?:₹|rs\.?)?\s*\d[\d,.]*\s+(?:for|on)\s+(?:the\s+|a\s+)?\p{L}+(?:\s+\p{L}+)?$/iu.test(x))) for (let i = 1; i < all.length; i++) all[i] = `${by[1]} ${by[2]} ${all[i]}`;
  // Dates are set aside while the payer is found: each piece already carries its own.
  const day = '(?:(?:on\\s+)?\\d{1,2}(?:st|nd|rd|th)?\\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\\p{L}*(?:\\s+\\d{4})?|yesterday|last\\s+night|today|kal|aaj|parso|(?:on\\s+|last\\s+)?(?:mon|tues|wednes|thurs|fri|satur|sun)day)(?![\\p{L}\\d])', head = new RegExp(`^\\s*${day}[\\s,]+`, 'iu'), tail = new RegExp(`\\s+${day}[\\s.]*$`, 'iu');
  const dates = all.map((x) => [x.match(head)?.[0] || '', x.match(tail)?.[0] || '']), plain = all.map((x, i) => x.slice(dates[i][0].length, x.length - dates[i][1].length));
  onePayer(plain, patternsOf(as.people));
  plain.forEach((x, i) => { all[i] = dates[i][0] + x + dates[i][1]; });
  // One day said before or after the whole list is the day of each: "yesterday cab 300, dinner 500".
  const end = all.length - 1, one = dates[0][0] || dates[end][1];
  if (end > 0 && one && !/[.।]\s/u.test(hid.text) && dates.every(([a, b], i) => (!a || (i === 0 && a === one)) && (!b || (i === end && b === one))) && !plain.some((x) => new RegExp(`(?:^|\\s)${day}`, 'iu').test(x))) plain.forEach((x, i) => { if (!dates[i][0] && !dates[i][1]) all[i] = `${one.replace(/[\s,.]+/gu, ' ').trim()} ${x.trim()}`; });
  return Object.assign(all.map(back), all.unsure && { unsure: all.unsure.map(back) });
}
function splitSaid(said, ctx, any) {
  const dates = [];
  let text = fromHindi(said);
  for (let d; dates.length < 26 && (d = takeDate(text, ctx.now)); ) {
    const word = 'qdate' + String.fromCharCode(97 + dates.length);
    text = text.replace(d.said, () => word);
    dates.push([word, /^(?:on|date)/iu.test(d.said) ? d.said : 'on ' + d.said.replace(/\s+(?:ko|k[aeio]|wal[aei])$/iu, '')]);
  }
  if (!dates.length) return cutExpenses(said, ctx, any);
  if (dates.length === 1) {
    const bare = text.replace(dates[0][0], ' ').replace(/\s+/gu, ' ').replace(/^[\s,;]+|[\s,;]+$/gu, ''), all = cutExpenses(bare, ctx, any);
    if (all.length === 1) { const one = [said.trim()]; if (all.unsure) one.unsure = all.unsure; return one; }
    return Object.assign(all.map((x) => `${x} ${dates[0][1]}`), all.unsure && { unsure: all.unsure });
  }
  const back = (x) => dates.reduce((t, [w, d]) => t.replace(w, () => d), x), all = cutExpenses(text, ctx, any);
  return Object.assign(all.length === 1 ? [said.trim()] : all.map(back), all.unsure && { unsure: all.unsure.map(back) });
}
// "lunch 600 plus 50 tip" is whole, "plus 50 tip" belongs to what stands before it.
const wholeTop = (r, t) => !r.onTop || (r.category !== 'general' && !/^\s*(?:plus|minus|add|extra|with|less|incl\p{L}*|\d+\s*%)(?!\p{L})/iu.test(t) && (t.split(/\d/u)[0].toLowerCase().match(/\p{L}+/gu) || []).some((w) => CAT_OF[w]));
// "Rahul ko 500 udhaar diye", "Rahul paid 500 for me": one person's money for one other, with the giver said. It stands by itself.
const betweenTwo = (r) => { const by = Object.keys(r.paid), to = Object.keys(r.split.parts); return r.category === 'general' && r.slots.amount === 'ok' && r.slots.paid === 'ok' && !r.newNames.length && by.length === 1 && to.length === 1 && by[0] !== to[0]; };
function cutExpenses(said, ctx, any) {
  if (/\d.*\d/u.test(hindiDigits(fromHindi(said))) && Object.keys(unevenShares(fromHindi(said), { ...ctx, base: null })?.paid || {}).length > 1) return [said.trim()];
  let text = tie(dropCounts(plainStory(perNight(peopleSaid(plainEnds(wholeNumbers(dropNaming(priceInDigits(fromHindi(said)))), ctx.people, ctx.base), ctx.people)), ctx.people), ctx.people), ctx.people).replace(/\b(?:subah|dopa?har|sha+m|ra+t)\s+(?:k[aeio]\s+)?(?=\p{L})/giu, '').replace(/\b(?:uske|iske)\s+ba+d\b/giu, 'phir')
    .replace(/\b(\p{L}+)\s+ne\b((?:(?!\sne\b)[^])*?)\b(?:usi\s+ne|usne)\b/giu, '$1 ne$2$1 ne'), whole = '';
  // "cab 250 aur dinner 1800 dono Rahul ne diye": all of them.
  text = text.replace(/\s+(?:dono|teeno|cha+ro|sab|sa+re)n?\s+(maine|\p{L}+\s+ne)\s+(?:diy[ae]|di|bhar[ae]|kiy[ae]|pay\s+kiy[ae])\s*$/iu, (m, by) => { whole = /^maine$/iu.test(by) ? ' ' : ` ${by} diya`; return ''; });
  text = text.replace(/\s+(?:both|all)\s+(?:were\s+|was\s+)?(?:paid\s+)?by\s+(\p{L}+)\s*$/iu, (m, by) => { whole = ` paid by ${by}`; return ''; });
  // "Pizza 800 and delivery 40 paid by Priya. Cab 280 paid by Rahul": sentences that are each a whole expense are read one by one.
  // "chips 50 aur biscuit. 30": the pause fell between a thing and its price.
  text = text.replace(/((?:[,;]|(?:and|aur|then|phir|also|ba+d))\s+[^\d.।,;]*?(\p{L}+))\s*[.।]\s+(?=\d)/giu, (m, part, last) => (/^(?:paid|me|mere)$/iu.test(last) || ctx.people.some((p) => fromHindi(p.name).toLowerCase().split(/\s+/)[0] === untie(last).toLowerCase().split(' ')[0]) ? m : `${part} `));
  const sentences = text.split(/[.।]\s+/u);
  if (sentences.length > 1) {
    const alone = (t) => { const r = parseExpense(untie(t), { ...ctx, base: null }); return (r.kind === 'settle' || (r.slots.what === 'ok' && r.slots.amount === 'ok' && wholeTop(r, t) && r.category !== 'general')) && r; };
    const parts = [sentences[0]];
    let last = alone(sentences[0]);
    for (const t of sentences.slice(1)) {
      // "petrol 500. Deepak ne dalwaya phir toll 90" first finishes the one before.
      const first = t.split(JOINS)[0], finishes = !/\d/.test(first) && !/^\p{L}+\s+(?:and|aur)\s/iu.test(t);
      const r = !finishes && !new RegExp(`^(?:${FIXES.source})`, 'iu').test(t) && alone(t);
      if (last && r && !near(last.desc.toLowerCase(), r.desc.toLowerCase())) { parts.push(t); last = r; } else { parts[parts.length - 1] += '. ' + t; last = alone(parts[parts.length - 1]) || last; }
    }
    if (parts.length > 1) {
      const each = parts.map((t) => cutExpenses(untie(t), ctx, any)), unsure = each.flatMap((x) => x.unsure || []);
      return Object.assign(each.flat(), unsure.length && { unsure });
    }
  }
  // "hotel 6000 Rahul, dinner 1400 Priya, cab 300 me": each time a thing, its amount and who paid.
  const day = text.match(/^\s*(?:today|yesterday|aaj|kal|last\s+night)[\s,]+/iu)?.[0] || '';
  const named = new Set(['me', 'main', 'maine', ...ctx.people.map((p) => fromHindi(p.name).toLowerCase().split(/\s+/)[0])]), rows = text.slice(day.length).split(/\s*[,;\n]+\s*(?:(?:and|aur)\s+)?|\s+(?:and|aur|phir|then)\s+(?=\p{L}[^\d]*\d)/u).map((x) => x.match(/^(\D*\p{L}\s+₹?\s*\d[\d.]*)\s+(?:by\s+)?(\p{L}+)$/u));
  if (rows.length > 1 && rows.every((r) => r && CAT_OF[r[1].match(/\p{L}+/u)[0].toLowerCase()] && named.has(untie(r[2]).toLowerCase().split(' ')[0]))) return rows.map((r) => untie(`${day}${r[1]} paid by ${/^main/iu.test(r[2]) ? 'me' : r[2]}`));
  const c = { ...ctx, base: null }, cuts = new Map(), read = kept((x) => parseExpense(untie(x), c), 200);
  for (const m of text.matchAll(JOINS)) cuts.set(m.index + m[0].length, { end: m.index, join: true });
  for (const m of text.matchAll(/\p{L}+/gu)) if (CAT_OF[m[0].toLowerCase()] && !cuts.has(m.index)) cuts.set(m.index, { end: m.index });
  for (const m of text.matchAll(/\d+(?:[.,]\d+)*\s+(?:for\s+|ka\s+|ki\s+)?(\p{L}+)/gu)) if (CAT_OF[m[1].toLowerCase()] && !cuts.has(m.index)) cuts.set(m.index, { end: m.index }); // "500 lunch 1200 dinner"
  const out = [], uneven = (r) => r.split.mode !== 'equal' || Object.keys(r.paid).length > 1;
  // Money given back stands by itself too: "dinner 1200 and Rahul returned 500 to me".
  const own = (r, t) => r.kind === 'settle' || betweenTwo(r) || r.slots.what === 'ok' && r.slots.amount === 'ok' && wholeTop(r, t);
  let from = 0;
  const order = [...cuts].sort((a, b) => a[0] - b[0]);
  // The words up to the next joining word: "Amit 300, taxi 200" is not known just because a taxi follows.
  const alone = (at) => { const e = order.find(([x, y]) => x > at && y.join)?.[1].end, t = e && text.slice(at, e), r = t && read(t); return r && own(r, t) ? r : null; };
  for (const [at, { end, join }] of order) {
    if (end <= from) continue;
    const left = text.slice(from, end).trim(), right = text.slice(at).trim();
    // No amount before the next joining word: "sirf mere aur | Rahul ke liye".
    // "... and | Rahul and Priya paid 1000": the two names belong together.
    const pair = right.match(/^(\p{L}+)\s+(?:and|aur)\s+(\p{L}+)\s+(?:paid|gave|owe|n[ae]|k[aeio]|had|spent|bought|booked|took|went)(?!\p{L})/iu), isPair = pair && [pair[1], pair[2]].every((w) => named.has(untie(w).toLowerCase().split(' ')[0]));
    // "for me and Rahul and | Rahul paid 340", "between me and Priya and | Deepak ne ...": the first list is whole.
    const known = (w) => named.has(untie(w).toLowerCase().split(' ')[0]), listed = (t) => { const l = t.match(/\s(?:between|for)\s+((?:\p{L}+\s*(?:,|and|aur)\s*)*\p{L}+)$/iu); return l ? l[1].split(/\s*(?:,|\band\b|\baur\b)\s*/u).filter(Boolean) : []; };
    const list = listed(left);
    if (join && isPair && list.length === 1 && list.every(known) && (/^(?:me|mere)$/iu.test(list[0]) || /\s(?:between|only\s+for)\s+\p{L}+$/iu.test(left) || pair[1].toLowerCase() === pair[2].toLowerCase())) continue;
    const listDone = list.length > 1 && list.every(known);
    if (join && !listDone && [...text.slice(0, end).matchAll(/(?:and|aur)\s+(\p{L}+)$/giu)].some((m) => named.has(untie(m[1]).toLowerCase().split(' ')[0])) && /^\p{L}+\s+(?:paid|gave|owe|n[ae]|k[aeio]|had|spent|bought|booked|took|went)(?!\p{L})/iu.test(right) && named.has(untie(right.match(/^\p{L}+/u)?.[0] || '').toLowerCase().split(' ')[0])) continue;
    const next = order.filter(([x, y]) => x > at && y.join)[isPair ? 1 : 0]?.[1].end;
    if (join && /^(?:a\s+)?half(?!\p{L})/iu.test(right)) continue; // "one and a half lakh"
    if (join && next && read(text.slice(at, next)).slots.amount !== 'ok') continue;
    if (new RegExp(`^(?:${JOINS.source}|\\s)*${FIXES.source}`, 'iu').test(right) || CHANGES.test(right) || new RegExp(`${FIXES.source}[\\s,]*$`, 'iu').test(left)) continue;
    // "scooty 800 Rahul ne | petrol 300 maine": the right side names its own payer.
    const payer = /\d[^\d]*\s\p{L}+\s+ne$/iu.test(left) && /^[^\d]*\d[\d,.]*\s+(?:maine|\p{L}+\s+ne)(?![\p{L}])/iu.test(right);
    if (!join && !payer && !/\b(?:book|pay)\s+k[ie]$/iu.test(left) && /\b(?:for|on|of|the|a|an|my|our|k[aeio]|ne|paid|spent|bought|booked|at|from|in|with)$/iu.test(left)) continue;
    // "900 for movie | tickets and 340 for medicine": the next amount has its own "for", so the thing here is the whole "movie tickets".
    if (!join && /\d\s+(?:for|on)\s+(?:the\s+)?\p{L}+$/iu.test(left) && new RegExp(`^\\p{L}+\\s*(?:${JOINS.source})\\s*(?:₹|rs\\.?)?\\s*\\d[\\d,.]*\\s+(?:for|on)\\s`, 'iu').test(right)) continue;
    // With a third expense after it, the second is judged by its own words.
    const mine = alone(at), piece = mine && mine.category !== 'general' && !mine.onTop ? text.slice(at, order.find(([x, y]) => x > at && y.join)[1].end).trim() : right;
    const a = read(left), b = read(piece);
    if (!own(a, left) || !own(b, piece) || (!join && near(a.desc.toLowerCase(), b.desc.toLowerCase()))) continue;
    // "chai 60, dinner 1500 Deepak ne diya": a thing, its amount and its payer stand by themselves.
    // So do "cab 340 Rahul ke liye" and "cab 340 Deepak didn't come".
    const forWhom = /^\p{L}[^\d]*\d[\d.]*\s+\p{L}+\s+(?:ke\s+liye|ko\s+chhod\p{L}*|didn['’]?t|did\s+not|wasn['’]?t|was\s+not|skipped|nahi)(?!\p{L})/iu.test(piece);
    const complete = (b.slots.paid === 'ok' || forWhom) && a.category !== 'general' && CAT_OF[right.match(/^\p{L}+/u)?.[0].toLowerCase()];
    if (!complete && !uneven(a) && !uneven(b) && !(a.slots.paid === 'ok' && b.slots.paid === 'ok') && uneven(read(`${left}, ${piece}`))) continue;
    const it = mine || b;
    if (it.category === 'general' && it.kind !== 'settle' && !betweenTwo(it) && !any) {
      const both = read(`${left}, ${right}`);
      if (join && !LABEL.test(right) && both.amount === a.amount && !uneven(both)) (out.unsure ||= []).push(text.slice(at, order.find(([x, y]) => x > at && y.join)?.[1].end).trim());
      continue;
    }
    out.push(left.replace(/(\d.*?)(?:\s+(?:and|aur|phir|then))?\s+(?:ek|do|teen|cha+r|pa+nch|one|two|three|four|five|\d)$/iu, '$1')); from = at; // "aur teen | sandwich 270"
  }
  if (!out.length) { const one = [said.trim()]; if (out.unsure) one.unsure = out.unsure.map(untie); return one; }
  out.push(text.slice(from).trim());
  return Object.assign(out.map((x) => untie(x + whole).trim()), out.unsure && { unsure: out.unsure.map(untie) });
}

/**
 * Names typed into one box: "Rahul, Priya and Deepak", "Rahul & Priya", a numbered list. Yourself is left out.
 * @param own your name
 * @param known names already used: one that has an "and" in it stays whole
 */
export function splitNames(text, own = '', known = []) {
  const low = (s) => s.toLowerCase(), have = new Set(known.map(low)), out = [];
  const tidy = (s) => s.replace(/^\s*(?:\d{1,2}[.)]|[-•*])\s*/u, '').replace(/^[\s.]+|[\s.]+$/gu, '').replace(/\s+/gu, ' ');
  for (const part of String(text).split(/[,;\n/+]+|\s(?=\d{1,2}[.)]\s)/u).map(tidy)) {
    for (const n of have.has(low(part)) ? [known.find((k) => low(k) === low(part))] : ` ${part} `.split(/\s(?:and|aur|और)(?=\s)|&/iu).map(tidy)) {
      if (!n || /^(?:me|i|myself|main|mai|you)$/iu.test(n) || low(n) === low(own) || out.some((x) => low(x) === low(n))) continue;
      out.push(n === low(n) ? n.replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase()) : n);
    }
  }
  return out;
}
