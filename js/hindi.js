// Hindi script to the Hinglish the parser reads: "दीपक ने 500 दिए" becomes "deepak ne 500 diye".
// Known words come from a list; anything else, mostly names, is spelled out by sound.

const NUM = 'शून्य एक दो तीन चार पांच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे'.split(' ');
const WORDS = {
  // who, paid, split
  मैं: 'main', मैंने: 'maine', मैने: 'maine', मेरे: 'mere', मेरा: 'mera', मेरी: 'meri', मुझे: 'mujhe', हम: 'hum', हमने: 'humne', दोनों: 'dono', सब: 'sab', सभी: 'sabhi', सबका: 'sabka', सबके: 'sabke', सबको: 'sabko', सबने: 'sabne', सबमें: 'sabme', उसने: 'usne', उसका: 'uska', उसको: 'usko', उन्होंने: 'unhone',
  ने: 'ne', को: 'ko', के: 'ke', का: 'ka', की: 'ki', से: 'se', में: 'mein', और: 'aur', है: 'hai', था: 'tha', थी: 'thi', भी: 'bhi', लिए: 'liye', लिये: 'liye', साथ: 'saath',
  दिया: 'diya', दिए: 'diye', दिये: 'diye', दी: 'diye', किया: 'kiya', किए: 'kiye', किये: 'kiye', भरा: 'bhara', भरे: 'bhare', चुकाया: 'chukaya', चुकाए: 'chukaye', खर्च: 'kharcha', खर्चा: 'kharcha', खाया: 'khaya', पिया: 'piya', लिया: 'liya',
  बीच: 'beech', बांट: 'baant', बांटो: 'baanto', बराबर: 'barabar', सिर्फ: 'sirf', केवल: 'sirf', छोड़कर: 'chhodkar', छोड़के: 'chhodke', आधा: 'half', प्रतिशत: '%', लोग: 'log', लोगों: 'log',
  नहीं: 'nahi', हटाओ: 'hatao', हटा: 'hata', निकालो: 'nikalo', जोड़ो: 'jodo', नाम: 'naam',
  // money and days
  डॉलर: 'dollar', डालर: 'dollar', यूरो: 'euro', दिरहम: 'dirham', बाट: 'baht', बाहट: 'baht', पाउंड: 'pound', येन: 'yen', रिंगिट: 'ringgit',
  रुपये: 'rupaye', रुपए: 'rupaye', रूपये: 'rupaye', रुपया: 'rupaye', रुपयों: 'rupaye', सौ: 'sau', हजार: 'hazaar', लाख: 'lakh', डेढ़: 'dedh', ढाई: 'dhai', साढ़े: 'saade',
  डबल: 'double', सुबह: 'subah', दोपहर: 'dopahar', शाम: 'shaam', रात: 'raat',
  आज: 'today', कल: 'kal', परसों: 'day before yesterday', सोमवार: 'monday', मंगलवार: 'tuesday', बुधवार: 'wednesday', गुरुवार: 'thursday', शुक्रवार: 'friday', शनिवार: 'saturday', रविवार: 'sunday', इतवार: 'sunday',
  // things people split, so they get their category
  ड्राइवर: 'driver', वेटर: 'waiter', गार्ड: 'guard', गाइड: 'guide', चाय: 'chai', सवा: 'sava', बिना: 'bina', अलावा: 'alawa',
  कार्ड: 'card', फोन: 'phone', पेमेंट: 'payment', ट्रांसफर: 'transfer', पेटीएम: 'paytm', फोनपे: 'phonepe', जीपे: 'gpay', यूपीआई: 'upi', कैश: 'cash', उधार: 'udhaar', लौटाए: 'lautaye', गए: 'gaye', भेजे: 'bheje', बिस्किट: 'biscuit', समोसे: 'samose', पॉपकॉर्न: 'popcorn', आइसक्रीम: 'icecream', सैंडविच: 'sandwich',
  // on a trip
  मैगी: 'maggi', स्कूटर: 'scooter', स्कूटी: 'scooty', बाइक: 'bike', विला: 'villa', रिसॉर्ट: 'resort', हॉस्टल: 'hostel', मसाज: 'massage', क्लब: 'club', कसीनो: 'casino', कैसीनो: 'casino', वाइन: 'wine', व्हिस्की: 'whisky', वोडका: 'vodka', रम: 'rum', दारू: 'daaru', शराब: 'sharab', जूस: 'juice', लस्सी: 'lassi', नींबू: 'nimbu', पान: 'paan', पास्ता: 'pasta', नूडल्स: 'noodles', डोसा: 'dosa', पराठा: 'paratha', परांठा: 'paratha', थाली: 'thali', कोक: 'coke', चिप्स: 'chips', फल: 'fruits', ब्रेड: 'bread', अंडे: 'eggs', चावल: 'rice', दवाइयां: 'medicines', सिगरेट: 'cigarette', हुक्का: 'hookah', स्कूबा: 'scuba', पैरासेलिंग: 'parasailing', क्रूज: 'cruise', नाव: 'boat', बोट: 'boat', फेरी: 'ferry', रिक्शा: 'rickshaw', पंचर: 'puncture', गैस: 'gas', किराने: 'grocery', किराना: 'grocery', सफाई: 'cleaning', इंटरनेट: 'internet', वाईफाई: 'wifi', चप्पल: 'chappal', टोपी: 'hat', जूते: 'shoes', तौलिया: 'towel', फूल: 'flowers', हेलमेट: 'helmet', सनस्क्रीन: 'sunscreen', म्यूजियम: 'museum', सफारी: 'safari', स्पा: 'spa', अस्पताल: 'hospital', जिम: 'gym', वीजा: 'visa', लॉकर: 'locker', नमकीन: 'namkeen', पकोड़े: 'pakode', वड़ा: 'vada', मछली: 'fish', चिकन: 'chicken', मटन: 'mutton', झींगा: 'prawns', नारियल: 'nariyal', पानी: 'paani', बोतल: 'bottle', एंट्री: 'entry', रिचार्ज: 'recharge', शैक: 'shack',
  डिनर: 'dinner', लंच: 'lunch', ब्रेकफास्ट: 'breakfast', नाश्ता: 'breakfast', खाना: 'khana', खाने: 'khana', पिज्जा: 'pizza', बर्गर: 'burger', बिरयानी: 'biryani', कॉफी: 'coffee', स्नैक्स: 'snacks', बीयर: 'beer', बियर: 'beer', पार्टी: 'party', केक: 'cake', मोमोज: 'momos', होटल: 'hotel', रेस्टोरेंट: 'restaurant', कैफे: 'cafe', ढाबा: 'dhaba',
  सब्जी: 'sabzi', दूध: 'milk', राशन: 'ration', टैक्सी: 'taxi', ऑटो: 'auto', कैब: 'cab', ओला: 'ola', उबर: 'uber', बस: 'bus', ट्रेन: 'train', फ्लाइट: 'flight', टिकट: 'ticket', टोल: 'toll', पार्किंग: 'parking', मेट्रो: 'metro', पेट्रोल: 'petrol', डीजल: 'diesel', किराया: 'rent', रेंट: 'rent', बिजली: 'electricity', मूवी: 'movie', फिल्म: 'movie', शॉपिंग: 'shopping', कपड़े: 'clothes', गिफ्ट: 'gift', दवाई: 'medicine', दवा: 'medicine', डॉक्टर: 'doctor', गोवा: 'goa', बिल: 'bill', सिंह: 'singh',
};
// One spelling per word: dots under letters go, and both nasal marks count as one.
const plain = (w) => w.normalize('NFD').replace(/़/g, '').replace(/ँ/g, 'ं').normalize('NFC');
const KNOWN = new Map([...NUM.map((w, i) => [plain(w), i === 1 ? 'ek' : i === 2 ? 'do' : String(i)]), ...Object.entries(WORDS).map(([k, v]) => [plain(k), v])]);
for (const [k, v] of [['छः', '6'], ['छ', '6'], ['छे', '6'], ['पन्द्रह', '15'], ['पच्चिस', '25'], ['चौवालीस', '44'], ['चौआलीस', '44']]) KNOWN.set(k, v);

const CONS = { क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'n', च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'n', ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n', त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n', प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm', य: 'y', र: 'r', ल: 'l', ळ: 'l', व: 'v', श: 'sh', ष: 'sh', स: 's', ह: 'h' };
const DOTTED = { ज: 'z', फ: 'f' };
const VOWEL = { अ: 'a', आ: 'a', इ: 'i', ई: 'ee', उ: 'u', ऊ: 'oo', ऋ: 'ri', ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au', ऑ: 'o', ऍ: 'e' };
const SIGN = { 'ा': 'a', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o', 'ॅ': 'e' };

function spell(word) {
  const syl = []; // {c: consonants, v: vowel, soft: the unwritten "a"}
  for (const ch of word.normalize('NFD')) {
    const last = syl[syl.length - 1];
    if (CONS[ch]) {
      if (last && last.v === null) { last.c += CONS[ch]; last.v = 'a'; last.soft = true; last.raw = ch; last.pair = true; }
      else syl.push({ c: CONS[ch], v: 'a', soft: true, raw: ch });
    } else if (VOWEL[ch]) syl.push({ c: '', v: VOWEL[ch] });
    else if (!last) continue;
    else if (ch === '़') { if (DOTTED[last.raw]) last.c = last.c.slice(0, -CONS[last.raw].length) + DOTTED[last.raw]; }
    else if (ch === '्') { last.v = null; last.soft = false; }
    else if (SIGN[ch]) { last.v = SIGN[ch]; last.soft = false; }
    else if (ch === 'ं' || ch === 'ँ') { last.n = 'n'; last.soft = false; }
  }
  // The unwritten "a" is silent at the end (दीपक, पार्थ) unless a pair needs it (आदित्य, मित्र), and between two sounded syllables (कमरा).
  const end = syl.length - 1;
  if (end > 0 && syl[end].soft && !(syl[end].pair && /[यरवन]/.test(syl[end].raw))) syl[end].v = '';
  for (let i = end - 1; i > 0; i--) if (syl[i].soft && !syl[i].pair && syl[i + 1].v && syl[i - 1].v && !syl[i - 1].n) syl[i].v = '';
  if (syl[end]?.v === 'ee') syl[end].v = 'i';
  return syl.map((s, i) => s.c + (s.v || '') + (s.n ? (/^[pbm]/.test(syl[i + 1]?.c || '') ? 'm' : 'n') : '')).join('');
}

export function fromHindi(text) {
  const s = String(text || '');
  if (!/[ऀ-ॿ]/.test(s)) return s;
  return s.replace(/[०-९]/g, (d) => d.charCodeAt(0) - 0x966).replace(/[।॥]/g, ',')
    .replace(/[ऀ-ॿ]+/g, (w) => KNOWN.get(plain(w)) ?? spell(w)).replace(/(\d) %/g, '$1%');
}
