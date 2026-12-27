// Luna's Speak with the free speech model on this PC. The model writes Hindi letters only and
// spells brands its own way, so its guesses are matched by sound with the shop's brands and with
// the sentences Speak knows, and Speak gets those in its own words. Anything else is passed on
// as it was heard.
import { piecesText, readUtterance } from "./counterMic/reading.mjs";
import { soundWeight, spelledSound, spokenSound } from "./counterMic/sounds.mjs";
import { counterWords } from "./counterMic/words.mjs";
import { navigationPhrases } from "./sakshWorkspaceNavigation.mjs";

// What Speak understands -> how people say it.
const SAY = {
  "price of": ["कितने का", "कितने की", "कितने में", "कितने रुपये", "का रेट", "रेट क्या", "का दाम", "का भाव", "की कीमत", "किंमत", "केवढ्याला", "कितीला", "किती रुपयाला", "प्राइस", "व्हाट इज द प्राइस ऑफ", "हाउ मच", "हाउ मच इज"],
  "stock of": ["स्टॉक में", "का स्टॉक", "स्टॉक है", "कितना स्टॉक", "किती स्टॉक", "स्टॉक मध्ये", "इन स्टॉक", "स्टॉक ऑफ", "कितनी बची", "कितने बचे", "शिल्लक", "अवेलेबल", "डू यू हैव"],
  "bill total": ["कितना हुआ", "टोटल बताओ", "टोटल कितना हुआ", "कितने पैसे हुए", "किती झाले", "एकूण किती झाले", "व्हाट इज द टोटल", "बिल टोटल"],
  undo: ["पिछला बदलाव वापस लो", "मागचा बदल मागे घ्या", "अनडू"],
  "cancel draft": ["बिल कैंसल करो", "सब कैंसल करो", "सब कैंसल कर दो", "बिल रद्द करो", "बिल कैंसल कर दो", "बिल रद्द करा", "कैंसल बिल", "कैंसल द बिल"],
  "hey luna": ["हे लूना"],
};
const COUNTS = [["एक", "वन"], ["दो", "टू", "दोन"], ["तीन", "थ्री"], ["चार", "फोर"], ["पाँच", "फाइव"], ["छह", "सिक्स", "सहा"]];
COUNTS.forEach((said, i) => { SAY[`make it ${i + 1}`] = said.map((n) => `मेक इट ${n}`); SAY[`add ${i + 1} more`] = said.flatMap((n) => [`${n} और`, `आणखी ${n}`, `${n} मोर`]); });
const CLOCK = ["बजे", "वाजता"];
const ENGLISH = {
  billing: ["go back to billing", "open billing draft"], purchaseSheet: ["open purchase draft", "go back to purchase"], productSheet: ["open product draft"], expenses: ["open expense form", "open expense draft"],
  countSheet: ["open stock count draft", "switch to stock count"], payrollSheet: ["open payroll draft"], orderSheet: ["open purchase order draft"],
};

const sound = (text) => (/[a-z]/iu.test(text) ? spelledSound(text) : spokenSound(text));

/** Everything Speak listens for: the shop's products and Speak's own sentences. */
export function speakWords(products) {
  const say = [...Object.entries(SAY), ...navigationPhrases().map((p) => [p, [p]]), ...Object.values(ENGLISH).flat().map((p) => [p, [p]])];
  const words = counterWords(products), add = (kind, value, said) => words.push({ kind, value, sound: said, weight: soundWeight(said) });
  // "सात बजे" is a time, not seven of something that sounds like "बजे" (Breezer).
  for (const hour of words.filter((w) => w.kind === "number" && !w.counted && w.value <= 12)) for (const c of CLOCK) add("other", "time", hour.sound + spokenSound(c));
  for (const [value, forms] of say) for (const f of forms) add("say", `say ${value}`, sound(f));
  return words;
}

const name = (l) => [l.family, ...l.details.map((d) => (/^\d+$/u.test(d) ? `${d} ml` : d))].join(" ");

/** One way to read the sentence, in words Speak knows, or "" when it is none of those. */
function sentence({ lines, cues }) {
  const say = cues.filter((c) => c.startsWith("say ")).map((c) => c.slice(4)), asked = say.find((s) => s === "stock of") || say.find((s) => s === "price of"), known = lines.every((l) => l.family);
  if (asked) return lines.length === 1 && known ? `${asked} ${name(lines[0])}` : asked === "price of" && !lines.length ? "how much is it" : "";
  // "फोर टुबोर्ग फॉर मी" sounds like "four more", but it names a product.
  const command = say.find((s) => s !== "hey luna" && !(lines.length && s.startsWith("add ")));
  if (command) return lines.length ? "" : command;
  if (lines.length === 1 && Number.isInteger(lines[0].qty) && lines[0].instead) return `make it ${lines[0].qty}`;
  if (lines.length === 1 && /^\+/u.test(lines[0].qty)) return `add ${lines[0].qty.slice(1)} ${known ? name(lines[0]) : "more"}`;
  if (lines.length === 1 && known && !lines[0].qty) return name(lines[0]) + (lines[0].qty === 0 ? " नहीं है" : "");
  return lines.length && known && lines.every((l) => Number.isInteger(l.qty) && l.qty > 0) ? lines.map((l) => `${l.qty} ${name(l)}`).join(" and ") : "";
}

// The reader expects a quantity with every brand. A question has none, so it gets that back.
const QUESTION = 0.9;
// Two readings this close: Speak shows both and asks.
const CLOSE = 0.2;

/** What Speak should be told about one sentence: { heard, choices } with one text when it is sure, else the best two. */
export function speakText(pieces, words, everyday) {
  const heard = piecesText(pieces), ways = [];
  const readings = readUtterance(pieces, words, everyday).map((r) => ({ ...r, value: r.value + (r.lines.length && r.cues.some((c) => c.endsWith(" of")) ? QUESTION : 0) })).sort((a, b) => b.value - a.value);
  for (const r of readings) {
    const text = (r.cues.includes("say hey luna") ? "hey luna " : "") + (sentence(r) || heard);
    if (!ways.some((w) => w.text === text)) ways.push({ text, value: r.value });
  }
  // The unread text is no real choice next to a sentence that Speak knows.
  const [best, next] = ways[0].text === heard ? ways : ways.filter((w) => w.text !== heard);
  const sure = best.text === heard || !next || best.value - next.value >= CLOSE;
  return { heard, choices: (sure ? [best] : [best, next]).map((w) => w.text) };
}
