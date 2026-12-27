// The words the counter mic listens for: the shop's product names, quantities,
// details such as "strong", polite words, and everyday words that are not products.
import { soundWeight, spelledSound, spokenSound } from "./sounds.mjs";

// How Indian counters say brands whose English spelling misleads.
const SAID = {
  kingfisher: ["किंगफिशर", "केएफ"], tuborg: ["टुबोर्ग", "ट्यूबर्ग"], budweiser: ["बडवाइजर", "बड"], carlsberg: ["कार्ल्सबर्ग"], heineken: ["हेनिकेन", "हाइनेकेन"], hoegaarden: ["होगार्डन"], haywards: ["हेवर्ड्स"], bira: ["बीरा", "बीरा नाइंटी वन"], corona: ["कोरोना"],
  canon: ["कैनन दस हज़ार", "कैनन टेन थाउजेंड", "कैनन"], "royal challenge": ["रॉयल चैलेंज", "आरसी"], "royal stag": ["रॉयल स्टैग", "आरएस"], "old monk": ["ओल्ड मंक"], "magic moments": ["मैजिक मोमेंट्स", "मैजिक मोमेंट"], "mansion house": ["मेंशन हाउस", "एमएच"],
  mcdowells: ["मैकडॉवेल्स", "मैकडॉवेल्स नंबर वन", "नंबर वन"], "imperial blue": ["इम्पीरियल ब्लू", "आईबी"], "blenders pride": ["ब्लेंडर्स प्राइड", "बीपी"], signature: ["सिग्नेचर"], smirnoff: ["स्मिरनॉफ"], bacardi: ["बकार्डी"], morpheus: ["मॉर्फियस"], oaksmith: ["ओकस्मिथ"],
  sula: ["सुला"], fratelli: ["फ्रटेली"], "blue riband": ["ब्लू रिबैंड"], "greater than": ["ग्रेटर दैन"], "london pilsner": ["लंदन पिल्सनर"], "ding dong": ["डिंग डॉन्ग"], dynamite: ["डायनामाइट"], "johnnie walker": ["जॉनी वॉकर"], "jack daniels": ["जैक डेनियल्स"],
  "black dog": ["ब्लैक डॉग"], "chivas regal": ["शिवास रीगल", "शिवास"], teachers: ["टीचर्स"], "100 pipers": ["हंड्रेड पाइपर्स"], "8 pm": ["एट पीएम", "आठ पीएम"], "vat 69": ["वैट सिक्सटी नाइन", "वैट उनहत्तर"], antiquity: ["एंटीक्विटी", "एंटीक्विटी ब्लू"], "officers choice": ["ऑफिसर्स चॉइस"],
  romanov: ["रोमानोव"], breezer: ["ब्रीजर"], "knock out": ["नॉक आउट"], absolut: ["एब्सोल्यूट"], jameson: ["जेम्सन"], "black and white": ["ब्लैक एंड व्हाइट"], "go limlet": ["गो लिमलेट"], "lets go": ["लेट्स गो"]
};

const DETAILS = {
  strong: ["स्ट्रॉन्ग"], classic: ["क्लासिक"], premium: ["प्रीमियम"], ultra: ["अल्ट्रा"], max: ["मैक्स"], magnum: ["मैग्नम"], green: ["ग्रीन"],
  red: ["रेड"], black: ["ब्लैक"], white: ["व्हाइट"], silver: ["सिल्वर"], elephant: ["एलिफेंट"], lager: ["लागर"], shiraz: ["शिराज"],
  chenin: ["शेनिन"], gold: ["गोल्ड"], can: ["कैन"],
  180: ["क्वार्टर", "पव्वा"], 375: ["हाफ", "अद्धा"], 750: ["फुल", "खंबा"], 650: ["बड़ी"], 330: ["छोटी", "पाइंट"],
};
// A detail that only one brand in the shop has can stand for the brand: "अल्ट्रा" is Kingfisher.
// Not "silver": it sounds too much like "Sula" and like everyday "is very".
const NAMING_DETAILS = ["ultra", "magnum", "elephant", "shiraz", "chenin"];
const NAMING_PAIRS = ["ultra max"];

const NUMBERS = {
  1: ["एक", "वन"], 2: ["दो", "दोन", "टू"], 3: ["तीन", "थ्री"], 4: ["चार", "फोर"], 5: ["पाँच", "पाच", "फाइव"], 6: ["छह", "छे", "छ", "सहा", "सिक्स"],
  7: ["सात", "सेवन"], 8: ["आठ", "एट"], 9: ["नौ", "नऊ", "नाइन"], 10: ["दस", "दहा", "टेन"], 11: ["ग्यारह", "अकरा", "इलेवन"], 12: ["बारह", "बारा", "ट्वेल्व"],
  13: ["तेरह", "तेरा"], 14: ["चौदह", "चौदा"], 15: ["पंद्रह", "पंधरा", "फिफ्टीन"], 16: ["सोलह", "सोळा"], 17: ["सत्रह", "सतरा"], 18: ["अठारह", "अठरा", "एटीन"], 20: ["बीस", "वीस", "ट्वेंटी"],
  24: ["चौबीस", "चोवीस"], 25: ["पच्चीस", "पंचवीस"], 30: ["तीस", "थर्टी"], 36: ["छत्तीस"], 48: ["अड़तालीस"],
};
const ENGLISH_NUMBERS = new Set("वन टू थ्री फोर फाइव सिक्स सेवन एट नाइन टेन इलेवन ट्वेल्व फिफ्टीन एटीन ट्वेंटी थर्टी".split(" "));
// "एक दर्जन" is 12 bottles. How many bottles a case holds differs, so "दो पेटी" stays "2 case".
const DOZEN = ["दर्जन", "डजन"], CASE = ["पेटी", "केस", "क्रेट"], HALF = ["आधा", "अर्धा", "हाफ"];
const MORE = ["और", "आणखी"];
// "दो सौ अस्सी" is money, not two bottles.
const MONEY = `एक सौ,दो सौ,तीन सौ,चार सौ,पाँच सौ,छह सौ,सात सौ,आठ सौ,नौ सौ,ग्यारह सौ,बारह सौ,पंद्रह सौ,डेढ़ सौ,ढाई सौ,एक हज़ार,दो हज़ार,शंभर,दीडशे,दोनशे,अडीचशे,तीनशे,चारशे,पाचशे,सहाशे,सातशे,आठशे,नऊशे,
वन हंड्रेड,टू हंड्रेड,थ्री हंड्रेड,फोर हंड्रेड,फाइव हंड्रेड`.split(/,\s*/u);
const TENS = ["चालीस", "पचास", "साठ", "सत्तर", "अस्सी", "नब्बे", "पन्नास", "ऐंशी", "नव्वद", "डेढ़", "ढाई"];
// Numbers inside product names ("Haywards 5000") belong to the name, not to the quantity.
const NAME_NUMBERS = { 5000: ["पाँच हज़ार", "फाइव थाउजेंड"], 10000: ["दस हज़ार", "टेन थाउजेंड"], 69: ["सिक्सटी नाइन"], 91: ["नाइंटी वन"], 1: ["नंबर वन"], 7: ["सेवन"] };
// Words that may stand between the number and the name: "दो ठंडी टुबोर्ग".
const SOFT = ["ठंडी", "ठंडा", "ठंडे", "थंड", "कोल्ड", "चिल्ड", "बोतल", "बॉटल", "पीस", "नग", "वाली", "वाला", "का", "की", "के"];
const CUES = {
  ask: ["कितने", "कितना", "कितनी", "किती", "क्या", "रेट", "भाव", "काय", "हाउ मच", "अवेलेबल", "महंगी"],
  no: ["नहीं", "नाही", "मत", "नको", "खत्म", "नॉट", "रहने दो", "राहू दे", "कैंसल", "हटा दो"],
  make: ["कर दो", "कर देना", "करो", "करा"],
  give: ["देना", "दे दो", "दीजिए", "चाहिए", "निकालो", "निकाल दो", "पैक", "द्या", "पाहिजे", "हवी", "प्लीज", "गिव मी", "वांट"],
};
// Everyday counter words compete with product names, so "सिगरेट देना" is not read as a drink.
const COMMON = `
भैया भाई साहब अंकल दादा भाऊ बेटा यार सुनो अच्छा ठीक हाँ नहीं और साथ फिर पहले बाद अभी आज कल शाम सुबह रात दिन महीना साल मिनट सेकंड घंटा बजे सोमवार मंगलवार बुधवार गुरुवार शुक्रवार शनिवार रविवार
मुझे मेरा मेरी मेरे तुम आप आपका हम हमारा इसका उसका ये वो कौन कहाँ कब कैसे क्यों कितना कितने क्या कुछ सब कोई
करना करो कर दिया दिए दीजिए लेना लो ले जाना जाओ आना आओ आया गया रुको बैठो देखो बोलो बताओ बताना रखो रखना मिलेगा मिलता चलेगा चलो होगा हुआ हुए खोलो बंद चालू निकालो लाओ लाना भेजो पूछो
पैसा पैसे रुपये रुपया सौ हज़ार नोट छुट्टा खुल्ला वापस बाकी उधार टोटल बिल रसीद कैश कार्ड फोनपे गूगल पे यूपीआई पेमेंट स्कैन मशीन बैलेंस हिसाब
पानी सोडा बर्फ गिलास ग्लास बोतल पैकेट नमकीन चिप्स चखना मूंगफली सिगरेट गुटखा माचिस लाइटर समोसा चाय कॉफी खाना थैली बैग डिब्बा माल स्टॉक गाड़ी बाइक पार्किंग पेट्रोल दुकान दरवाज़ा कुर्सी लाइट पंखा कैमरा फोन मोबाइल चार्जर नंबर मालिक स्टाफ ग्राहक लोग आदमी दोस्त पार्टी शादी मैच क्रिकेट स्कोर बारिश गर्मी ठंडी ठंडा ट्रैफिक पुलिस स्कूल छुट्टी घर बाहर अंदर इधर उधर ऊपर नीचे पीछे आगे थोड़ा बहुत जल्दी धीरे बड़ा छोटा नया पुराना अच्छी खराब सस्ता महंगा वाला वाली नमस्ते थैंक्यू सॉरी
मला आम्हाला तुम्ही पाहिजे द्या घ्या आहे नाही नको किती काय कुठे कधी उद्या आता थांबा झाले सुट्टे पैसे गाडी बाजूला दुकान उघडे
प्लीज वेट मनी चेंज टुडे टुमॉरो ओपन क्लोज आउटसाइड पीपल मिनट कम गो हैव नीड वांट थैंक`.trim().split(/\s+/u);

const FAMILY_NAMES = { kf: "kingfisher", "mc dowells": "mcdowells", "johnny walker": "johnnie walker", "jack daniel": "jack daniels", "officer choice": "officers choice", bud: "budweiser" };
const GENERIC = new Set(`beer beers can cans bottle bottles wine whisky whiskey rum vodka gin brandy liquor scotch lager strong premium super extra classic original smooth
light draught draft craft stout ale ipa wheat fine rare aged deluxe select reserve special blend blended malt single matured fortified imported indian xxx no ml ltr pint quarter half full pack nos
red white black green blue silver gold ultra max magnum elephant beverage flavour flavoured`.split(/\s+/u));

const nameTokens = (name) => String(name || "").toLowerCase().replace(/['’`]/gu, "").replace(/&/gu, " and ").replace(/^\s*seagrams\s+/u, "").replace(/\b\d+\s*(?:ml|ltr|l)\b/gu, " ")
  .replace(/[^a-z0-9]+/gu, " ").trim().split(" ").filter(Boolean);

/** The brand a product belongs to: "KF ULTRA LAGER BEER" -> "kingfisher". */
export function productFamily(name) {
  const tokens = nameTokens(name), text = tokens.join(" ");
  for (const known of [...Object.keys(FAMILY_NAMES), ...Object.keys(SAID)]) if (text === known || text.startsWith(`${known} `)) return FAMILY_NAMES[known] || known;
  const own = [];
  for (const t of tokens) { if (own.length === 3 || own.length && (GENERIC.has(t) || /^\d+$/u.test(t))) break; own.push(t); }
  return own.join(" ");
}

const isShort = (sound) => [...sound].filter((c) => !"aeiou".includes(c)).length < 4;
const unique = (list) => [...new Set(list)];

/** Everything to listen for, built once per product list. */
export function counterWords(products) {
  const names = new Map();
  for (const p of products) {
    const family = p.name && p.active !== false ? productFamily(p.name) : "";
    if (family) names.set(family, [...names.get(family) || [], ` ${nameTokens(p.name).join(" ")} `]);
  }
  const words = [], seen = new Set(), families = [...names.keys()];
  const has = (family, detail) => names.get(family).some((n) => n.includes(` ${detail} `));
  const onlyOne = (detail) => families.filter((f) => has(f, detail)).length === 1;
  const brand = (value, sound, details = []) => {
    const key = `${value}|${sound}|${details}`;
    if (sound.length > 2 && !seen.has(key)) { seen.add(key); words.push({ kind: "brand", value, sound, details }); }
  };
  for (const f of families) {
    const said = (SAID[f] || []).map(spokenSound);
    for (const s of unique([...said, ...(/\d/u.test(f) ? [] : [spelledSound(f)])])) brand(f, s);
    const long = said.find((s) => !isShort(s));
    if (long && !/\d/u.test(f)) for (const [number, forms] of Object.entries(NAME_NUMBERS)) if (has(f, number) && !forms.some((x) => said.some((s) => s.includes(spokenSound(x))))) for (const x of forms) brand(f, long + spokenSound(x));
    for (const [detail, forms] of Object.entries(DETAILS)) {
      if (!/^[a-z]/u.test(detail) || !has(f, detail)) continue;
      // Short names (केएफ, बड) are easy to mishear, so also listen for them together with the detail.
      for (const s of said.filter(isShort)) for (const x of forms) brand(f, s + spokenSound(x), [detail]);
      if (NAMING_DETAILS.includes(detail) && onlyOne(detail)) for (const x of forms) if (!isShort(spokenSound(x))) brand(f, spokenSound(x), [detail]);
      for (const [other, otherForms] of Object.entries(DETAILS)) {
        const pair = `${detail} ${other}`;
        if (NAMING_PAIRS.includes(pair) && has(f, pair) && onlyOne(pair)) for (const x of forms) for (const y of otherForms) brand(f, spokenSound(x) + spokenSound(y), [detail, other]);
      }
    }
  }
  for (const [value, forms] of Object.entries(DETAILS)) for (const s of unique(forms.map(spokenSound))) words.push({ kind: "detail", value, sound: s });
  for (const [value, forms] of Object.entries(NUMBERS)) for (const x of forms) words.push({ kind: "number", value: Number(value), sound: spokenSound(x), english: ENGLISH_NUMBERS.has(x) });
  const counted = (value, before, after) => { for (const s of unique(before.flatMap((x) => after.map((y) => spokenSound(x) + spokenSound(y))))) words.push({ kind: "number", value, sound: s, counted: true }); };
  for (const [value, forms] of Object.entries(NUMBERS)) {
    if (Number(value) <= 4) counted(12 * value, forms, DOZEN);
    if (Number(value) <= 5) counted(`${value} case`, forms, CASE);
  }
  counted(6, HALF, DOZEN);
  // "एक और": one more than before.
  for (const value of [1, 2, 3]) counted(`+${value}`, NUMBERS[value], MORE);
  for (const s of unique(MONEY.map(spokenSound))) words.push({ kind: "price", value: "price", sound: s });
  for (const s of unique(SOFT.map(spokenSound))) words.push({ kind: "soft", value: s, sound: s });
  for (const [value, forms] of Object.entries(CUES)) for (const s of unique(forms.map(spokenSound))) words.push({ kind: "cue", value, sound: s });
  for (const s of unique([...COMMON, ...TENS].map(spokenSound))) if ([...s].filter((c) => !"aeiou".includes(c)).length > 1) words.push({ kind: "other", value: s, sound: s });
  return words.map((w) => ({ ...w, weight: soundWeight(w.sound) }));
}

/** The shop's products that fit a heard brand and its details. */
export function matchingProducts(line, products) {
  const wanted = line.details.map((d) => (/^\d+$/u.test(d) ? { size: Number(d) } : { word: d }));
  const family = products.filter((p) => p.active !== false && p.name && productFamily(p.name) === line.family);
  const plain = (p) => nameTokens(p.name).filter((t) => t in DETAILS && !line.details.includes(t)).length;
  const fits = family.filter((p) => wanted.every((w) => (w.size ? Number(p.sizeMl) === w.size : nameTokens(p.name).includes(w.word))));
  const fewest = Math.min(...fits.map(plain));
  return { family, fits: fits.filter((p) => plain(p) === fewest) };
}
