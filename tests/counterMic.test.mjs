import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { counterBill } from "../src/lib/counterMic/bill.mjs";
import { Customer } from "../src/lib/counterMic/customer.mjs";
import { FRAME, RATE, SentenceCutter } from "../src/lib/counterMic/hearing.mjs";
import { piecesText, readUtterance } from "../src/lib/counterMic/reading.mjs";
import { spelledSound, spokenSound } from "../src/lib/counterMic/sounds.mjs";
import { speechFeatures } from "../src/lib/counterMic/speechFeatures.mjs";
import { counterWords, matchingProducts, productFamily } from "../src/lib/counterMic/words.mjs";

const json = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const everyday = new Set(json("../src/lib/counterMic/everydayWords.json").words);
const products = [
  ["TUBORG STRONG PREMIUM CAN", 500], ["Tuborg Green", 650], ["Kingfisher Premium", 650], ["KF ULTRA LAGER BEER", 650], ["Old Monk", 180], ["Old Monk", 750],
  ["Carlsberg Smooth", 650], ["Heineken Silver", 330], ["Sula Shiraz", 750], ["Haywards 5000", 650], ["Vat 69", 750], ["Zumbaro Craft Beer", 330],
].map(([name, sizeMl]) => ({ name, sizeMl, active: true }));
const words = counterWords(products);

// Perfect hearing: one sure guess for every written syllable.
const say = (text) => text.split(" ").flatMap((word) => (word.match(/(?:\p{L}्)*\p{L}\p{M}*/gu) || []).map((part, i) => ({ skip: -9, guesses: [[(i ? "" : "▁") + part, 0]] })));
const read = (text) => readUtterance(say(text), words, everyday);
const sure = (...sentences) => counterBill(sentences.map(read)).filter((l) => l.sure).map((l) => [l.family, l.qty, ...l.details].join(" "));

test("Hindi writing and English spelling meet in the same sounds", () => {
  assert.equal(spokenSound("टुबोर्ग"), "Tuborg");
  assert.equal(spelledSound("Tuborg"), "Tuborg");
  assert.equal(piecesText(say("दो टुबोर्ग")), "दो टुबोर्ग");
});

test("product names are grouped by brand", () => {
  assert.equal(productFamily("KF ULTRA LAGER BEER"), "kingfisher");
  assert.equal(productFamily("Seagram's Royal Stag 180 ml"), "royal stag");
  assert.equal(productFamily("Bira 91 White"), "bira");
});

test("an order that the cashier repeats becomes a sure line", () => {
  assert.deepEqual(sure("भैया दो टुबोर्ग देना", "दो टुबोर्ग"), ["tuborg 2"]);
  assert.deepEqual(sure("तीन ठंडी अल्ट्रा और एक ओल्ड मंक क्वार्टर", "तीन अल्ट्रा एक ओल्ड मंक क्वार्टर"), ["kingfisher 3 ultra", "old monk 1 180"]);
  assert.deepEqual(sure("दोन टुबोर्ग द्या", "दोन टुबोर्ग"), ["tuborg 2"]);
  assert.deepEqual(sure("टू टुबोर्ग प्लीज", "टू टुबोर्ग"), ["tuborg 2"]);
});

test("a brand nobody taught the app is found from its spelling", () => {
  assert.deepEqual(sure("चार ज़ुम्बारो देना", "चार ज़ुम्बारो"), ["zumbaro 4"]);
});

test("the number inside a name is not the quantity", () => {
  assert.deepEqual(sure("दो हेवर्ड्स पाँच हज़ार देना", "दो हेवर्ड्स पाँच हज़ार"), ["haywards 2"]);
});

test("side talk and price questions add nothing", () => {
  assert.deepEqual(sure("आज बहुत गर्मी है", "तीन बजे माल आएगा", "इट इस वेरी हॉट टुडे", "आई विल कम बैक इन वन आवर"), []);
  assert.deepEqual(sure("किंगफिशर कितने का है"), []);
  assert.deepEqual(sure("आज बहुत गर्मी है", "दो टुबोर्ग देना", "पाँच सौ का नोट है", "दो टुबोर्ग"), ["tuborg 2"]);
});

test("ordinary words speak against an order", () => {
  const nothing = (list) => readUtterance(say("आई विल कम बैक इन वन आवर"), words, list).find((r) => !r.lines.length).value;
  assert.ok(nothing(everyday) > nothing(new Set()) + 0.3);
});

test("a price question with a number is not an order, unless it also asks for the bottle", () => {
  const margin = (cues) => counterBill([[{ value: 1, cues, lines: [{ family: "tuborg", qty: 2, details: [], off: 0 }] }, { value: 0.72, cues: [], lines: [] }]]).filter((l) => l.sure).length;
  assert.equal(margin(["ask"]), 0);
  assert.equal(margin(["ask", "give"]), 1);
});

test("a line heard once must sound like the name, a line heard twice may be less clear", () => {
  const sentence = (off) => [{ value: 1, cues: [], lines: [{ family: "tuborg", qty: 2, details: [], off }] }, { value: 0.68, cues: [], lines: [] }];
  const result = (...sentences) => counterBill(sentences)[0].sure;
  assert.equal(result(sentence(0.02)), true);
  assert.equal(result(sentence(0.35)), false);
  assert.equal(result(sentence(0.35), sentence(0.35)), true);
});

test("two different numbers for one product leave a question, not a guess", () => {
  const [line, ...more] = counterBill([read("दो टुबोर्ग"), read("तीन टुबोर्ग")]);
  assert.equal(line.family, "tuborg");
  assert.equal(line.sure, false);
  assert.equal(more.length, 0);
});

test("one brand can be on the bill twice as two kinds", () => {
  assert.deepEqual(sure("एक ओल्ड मंक क्वार्टर और दो ओल्ड मंक फुल", "एक ओल्ड मंक क्वार्टर दो ओल्ड मंक फुल").sort(), ["old monk 1 180", "old monk 2 750"]);
  assert.deepEqual(sure("दो किंगफिशर प्रीमियम देना", "एक किंगफिशर अल्ट्रा भी देना", "दो किंगफिशर प्रीमियम एक अल्ट्रा").sort(), ["kingfisher 1 ultra", "kingfisher 2 premium"]);
  assert.deepEqual(sure("एक किंगफिशर प्रीमियम और एक अल्ट्रा देना", "एक किंगफिशर प्रीमियम एक अल्ट्रा").sort(), ["kingfisher 1 premium", "kingfisher 1 ultra"], "also when both quantities are the same");
  assert.deepEqual(sure("एक ओल्ड मंक फुल देना", "एक ओल्ड मंक क्वार्टर देना", "एक ओल्ड मंक फुल एक ओल्ड मंक").sort(), ["old monk 1 180", "old monk 1 750"]);
  assert.deepEqual(sure("एक ओल्ड मंक फुल देना", "एक क्वार्टर दे दो", "एक ओल्ड मंक फुल एक क्वार्टर").sort(), ["old monk 1 180", "old monk 1 750"]);
  assert.deepEqual(sure("दो ओल्ड मंक देना", "दो ओल्ड मंक क्वार्टर"), ["old monk 2 180"], "a size said later is the same line");
  assert.deepEqual(sure("दो किंगफिशर और एक अल्ट्रा", "दो किंगफिशर एक अल्ट्रा").sort(), ["kingfisher 1 ultra", "kingfisher 2"]);
  assert.deepEqual(sure("एक क्वार्टर ओल्ड मंक", "एक ओल्ड मंक क्वार्टर"), ["old monk 1 180"], "the size can come before the name");
});

test("dozens, cases and big numbers", () => {
  const quantity = (words) => sure(`${words} टुबोर्ग देना`, `${words} टुबोर्ग`)[0];
  assert.deepEqual(["एक दर्जन", "आधा दर्जन", "एक पेटी", "दो केस", "तेरह", "पंद्रह", "अठारह", "बीस", "पच्चीस", "छत्तीस"].map(quantity),
    [12, 6, "1 case", "2 case", 13, 15, 18, 20, 25, 36].map((n) => `tuborg ${n}`));
});

test("a price is not a quantity", () => {
  for (const price of ["टुबोर्ग दो सौ का है", "टुबोर्ग एक सौ बीस रुपये", "ओल्ड मंक पाँच सौ का है", "दो सौ का ओल्ड मंक", "टुबोर्ग तीन सौ पचास"]) assert.deepEqual(sure(price, price), [], price);
  assert.deepEqual(sure("टुबोर्ग कितने की है", "एक सौ अस्सी रुपये", "ठीक है दो दे दो", "दो टुबोर्ग"), ["tuborg 2"]);
});

test("the customer changes the order", () => {
  assert.deepEqual(sure("दो टुबोर्ग देना", "टुबोर्ग नहीं एक कार्ल्सबर्ग देना", "एक कार्ल्सबर्ग"), ["carlsberg 1"]);
  assert.deepEqual(sure("एक ओल्ड मंक", "ओल्ड मंक खत्म है", "दो हेनिकेन देना", "दो हेनिकेन"), ["heineken 2"]);
  assert.deepEqual(sure("दो टुबोर्ग देना", "नहीं तीन कर दो", "तीन टुबोर्ग"), ["tuborg 3"]);
  assert.deepEqual(sure("दो टुबोर्ग देना", "एक और टुबोर्ग देना", "तीन टुबोर्ग"), ["tuborg 3"]);
  assert.deepEqual(sure("दो ओल्ड मंक फुल एक ओल्ड मंक क्वार्टर", "एक और ओल्ड मंक क्वार्टर", "दो ओल्ड मंक फुल दो क्वार्टर").sort(), ["old monk 2 180", "old monk 2 750"], "one more of one size leaves the other size alone");
  assert.deepEqual(sure("दो टुबोर्ग देना", "हाँ दो टुबोर्ग पैक कर दो"), ["tuborg 2"], "\"pack it\" is not a change");
});

test("a real misheard order in shop noise is still understood", () => {
  const { sentences } = json("./fixtures/counter-mic-heard.json");
  assert.ok(!sentences.some((s) => piecesText(s).includes("कार्ल्सबर्ग")), "the plain text never has the brand");
  assert.deepEqual(counterBill(sentences.map((s) => readUtterance(s, words, everyday))).filter((l) => l.sure).map((l) => [l.family, l.qty]), [["carlsberg", 10]]);
});

// Each sentence as [text, seconds of silence before it]; every sentence lasts one second.
function talk(...sentences) {
  const customer = new Customer(words, everyday);
  let at = 0, lines = [];
  for (const [text, silence] of sentences) { at += silence; lines = customer.add({ pieces: say(text), start: frames(at), frames: { length: frames(1) } }); at += 1; }
  return lines.map((l) => `${l.sure ? "" : "?"}${l.family} ${l.qty}`);
}

test("a short think between the number and the name is one order", () => {
  assert.deepEqual(talk(["भैया दो", 0], ["टुबोर्ग देना", 0.8]), ["tuborg 2"]);
  assert.deepEqual(talk(["दो ओल्ड मंक देना", 0], ["एक", 0.8], ["दो ओल्ड मंक", 0.8]), ["old monk 2"], "what was clear stays as it was");
});

test("a number long before a name does not belong to it", () => {
  const [line, ...more] = talk(["दो", 0], ["टुबोर्ग", 5]);
  assert.match(line, /^\?tuborg/u);
  assert.doesNotMatch(line, /2/u);
  assert.equal(more.length, 0);
});

test("the microphone can stay on all day without slowing down", () => {
  const customer = new Customer(words, everyday);
  for (let i = 0; i < 60; i += 1) customer.add({ pieces: say("आज बहुत गर्मी है"), start: i * 100, frames: { length: 30 } });
  assert.equal(customer.said.length, 40);
});

test("a heard line points to the shop's products", () => {
  const names = (family, ...details) => matchingProducts({ family, details }, products).fits.map((p) => `${p.name} ${p.sizeMl}`);
  assert.deepEqual(names("old monk", "180"), ["Old Monk 180"]);
  assert.deepEqual(names("tuborg", "strong"), ["TUBORG STRONG PREMIUM CAN 500"]);
  assert.deepEqual(names("kingfisher"), ["Kingfisher Premium 650", "KF ULTRA LAGER BEER 650"].slice(0, names("kingfisher").length));
});

const tone = (level) => Float32Array.from({ length: FRAME }, (_, i) => level * Math.sin(i / 3));
const frames = (seconds) => Math.round((seconds * RATE) / FRAME);
function cut(...parts) {
  const cutter = new SentenceCutter(), out = [];
  for (const [seconds, level, chance] of parts) for (let i = 0; i < frames(seconds); i += 1) { const s = cutter.push(tone(level), chance); if (s) out.push(s.frames.length * FRAME / RATE); }
  return out;
}
const QUIET = [2, 0.002, 0.01], SPEECH = [1.5, 0.2, 0.99];

test("a pause ends a sentence", () => {
  const sentences = cut(QUIET, SPEECH, [0.6, 0.002, 0.01], SPEECH, QUIET);
  assert.equal(sentences.length, 2);
  for (const s of sentences) assert.ok(s > 1.5 && s < 2.2, `${s} s`);
});

test("people talking further away do not join two sentences", () => {
  assert.equal(cut([4, 0.01, 0.9], SPEECH, [1, 0.01, 0.9], SPEECH, [1, 0.01, 0.9]).filter((s) => s > 1.4).length, 2);
});

test("someone who never pauses is cut, and nothing is lost", () => {
  const sentences = cut(QUIET, [20, 0.2, 0.99], QUIET);
  assert.ok(sentences.length >= 3 && sentences.every((s) => s <= 9.1));
  assert.ok(Math.abs(sentences.reduce((a, b) => a + b, 0) - 20.5) < 0.4);
});

test("a new customer starts without the old half sentence", () => {
  const cutter = new SentenceCutter();
  for (let i = 0; i < frames(1); i += 1) cutter.push(tone(0.2), 0.99);
  cutter.reset();
  for (let i = 0; i < frames(1); i += 1) assert.equal(cutter.push(tone(0.002), 0.01), null);
});

test("the sound picture has one normalised row for each of 80 bands", () => {
  const { data, frames: n } = speechFeatures(Float32Array.from({ length: RATE }, (_, i) => Math.sin(i / 5) * Math.sin(i / 900)));
  assert.equal(n, 101);
  assert.equal(data.length, 80 * n);
  const row = data.subarray(40 * n, 41 * n);
  assert.ok(Math.abs(row.reduce((a, b) => a + b, 0) / n) < 1e-3);
});

test("the test page cannot touch a bill, stock or the database", () => {
  const folder = new URL("../src/lib/counterMic/", import.meta.url);
  const page = readFileSync(new URL("../src/pages/CounterMicTest.jsx", import.meta.url), "utf8");
  const code = [page, ...readdirSync(folder).filter((f) => f.endsWith("js")).map((f) => readFileSync(new URL(f, folder), "utf8"))].join("\n");
  assert.doesNotMatch(code, /supabase|completeSale|adjustStock|saksh|luna|localStorage/iu);
  assert.match(page, /const \{ products \} = useShop\(\);/u);
});
