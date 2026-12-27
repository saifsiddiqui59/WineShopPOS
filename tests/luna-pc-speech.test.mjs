import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { speakText, speakWords } from "../src/lib/lunaPcSpeech.mjs";
import { counterBillInstruction, emptyLiveBill, localBillPriceReply, reviseLiveBill } from "../src/lib/sakshLiveBill.mjs";
import { workspaceNavigation } from "../src/lib/sakshWorkspaceNavigation.mjs";

const everyday = new Set(JSON.parse(readFileSync(new URL("../src/lib/counterMic/everydayWords.json", import.meta.url), "utf8")).words);
const products = [["TUBORG STRONG PREMIUM CAN", 500], ["Kingfisher Premium", 650], ["KF ULTRA LAGER BEER", 650], ["Old Monk", 180], ["Old Monk", 750], ["Breezer Cranberry", 275], ["Johnnie Walker Red Label", 750]]
  .map(([name, sizeMl], i) => ({ id: `p${i}`, name, sizeMl, price: 100 + i, active: true }));
const words = speakWords(products);
// Perfect hearing: one sure guess for every written syllable. "a/b" = two guesses for one syllable.
const say = (text) => text.split(" ").flatMap((word) => (word.match(/(?:\p{L}्)*\p{L}\p{M}*(?:\/(?:\p{L}्)*\p{L}\p{M}*)*/gu) || []).map((part, i) => ({ skip: -9, guesses: part.split("/").map((p, n) => [(i ? "" : "▁") + p, n ? -0.1 : 0]) })));
const speak = (text) => speakText(say(text), words, everyday).choices;

test("orders reach Speak with the shop's own names", () => {
  assert.deepEqual(speak("भैया दो टुबोर्ग स्ट्रॉन्ग देना"), ["2 tuborg strong"]);
  assert.deepEqual(speak("मला तीन अल्ट्रा आणि एक ओल्ड मंक क्वार्टर द्या"), ["3 kingfisher ultra and 1 old monk 180 ml"]);
  const bill = reviseLiveBill(emptyLiveBill(), counterBillInstruction(speak("दो टुबोर्ग और एक ओल्ड मंक")[0], emptyLiveBill(), products, [], true), products);
  assert.deepEqual(bill.rows.map((r) => [r.quantity, r.query]), [[2, "tuborg"], [1, "old monk"]]);
});

test("questions and commands reach Speak in words it knows", () => {
  assert.deepEqual(speak("टुबोर्ग स्ट्रॉन्ग कितने का है"), ["price of tuborg strong"]);
  assert.equal(localBillPriceReply(speak("ओल्ड मंक क्वार्टर किंमत किती")[0], emptyLiveBill(), products), "Old Monk: ₹103.00 each.");
  assert.deepEqual(speak("हाउ मच इज जॉनी वॉकर"), ["price of johnnie walker"]);
  assert.deepEqual(speak("भाई टुबोर्ग स्ट्रॉन्ग कितने में मिलेगी"), ["price of tuborg strong"]);
  assert.deepEqual(speak("ओल्ड मंक स्टॉक में है"), ["stock of old monk"]);
  assert.deepEqual(speak("ओल्ड मंक कितनी बची है"), ["stock of old monk"]);
  assert.deepEqual(speak("टोटल कितना हुआ"), ["bill total"]);
  assert.deepEqual(speak("टोटल बताओ"), ["bill total"]);
  assert.deepEqual(speak("सब कैंसल कर दो"), ["cancel draft"]);
  assert.deepEqual(speak("तीन कर दो"), ["make it 3"]);
  assert.deepEqual(speak("मेक इट थ्री"), ["make it 3"]);
  assert.deepEqual(speak("एक और टुबोर्ग देना"), ["add 1 tuborg"]);
  // Sounds like "four more", but it names a product.
  assert.deepEqual(speak("फोर टुबोर्ग फॉर मी"), ["4 tuborg"]);
  assert.equal(workspaceNavigation(speak("डैश बोर्ड खोलो")[0]), "dashboard");
  assert.equal(workspaceNavigation(speak("गो बैक टू बिलिंग")[0]), "billing");
  assert.deepEqual(speak("हे लूना दो टुबोर्ग"), ["hey luna 2 tuborg"]);
});

test("a doubtful quantity gives two choices, so Speak asks", () => {
  assert.deepEqual(speak("तीन/दोन टुबोर्ग").sort(), ["2 tuborg", "3 tuborg"]);
});

test("everything else stays as it was heard", () => {
  for (const text of ["आज बहुत गर्मी है", "सात बजे तक खुला है क्या", "दो मिनट रुको", "चार बजे आना"]) assert.deepEqual(speak(text), [text]);
  // A case is not a number of bottles, and "not there" is for the cashier to sort out.
  assert.deepEqual(speak("दो पेटी टुबोर्ग"), ["दो पेटी टुबोर्ग"]);
  assert.deepEqual(speak("टुबोर्ग नहीं है"), ["tuborg नहीं है"]);
});
