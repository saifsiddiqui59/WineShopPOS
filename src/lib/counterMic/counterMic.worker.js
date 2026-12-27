// All the heavy work of the counter microphone, away from the screen.
import { Customer } from "./customer.mjs";
import everyday from "./everydayWords.json";
import { FRAME, RATE } from "./hearing.mjs";
import { loadHearing } from "./model.js";
import { piecesText } from "./reading.mjs";
import { counterWords, matchingProducts } from "./words.mjs";

const known = new Set(everyday.words);
let hearing = null, words = [], products = [], customer = null, turn = 0, waiting = 0, queue = Promise.resolve();

async function start(list) {
  products = list; words = counterWords(list); customer = new Customer(words, known);
  hearing = await loadHearing((percent) => postMessage({ type: "download", percent }), () => postMessage({ type: "preparing" }));
  postMessage({ type: "ready" });
}

async function listen(frame) {
  const sentence = await hearing.listen(frame);
  if (!sentence) return;
  const began = performance.now(), pieces = await hearing.understand(sentence.frames);
  const lines = customer.add({ ...sentence, pieces }).map((l) => {
    const { family, fits } = matchingProducts(l, products);
    return { ...l, products: (fits.length ? fits : family).map((p) => (p.sizeMl && !/\d\s*ml\b/iu.test(p.name) ? `${p.name} ${p.sizeMl} ml` : p.name)) };
  });
  postMessage({ type: "heard", turn, text: piecesText(pieces), pieces, seconds: (sentence.frames.length * FRAME) / RATE, took: (performance.now() - began) / 1000, behind: (waiting * FRAME) / RATE, lines });
}

onmessage = ({ data }) => {
  if (data.type === "frame") waiting += 1;
  // One thing at a time, in the order it was said.
  queue = queue.then(async () => {
    if (data.type === "start") await start(data.products);
    if (data.type === "customer") { turn = data.turn; customer = new Customer(words, known); hearing.restart(); }
    if (data.type === "frame") { waiting -= 1; await listen(data.frame); }
  }).catch((error) => postMessage({ type: "failed", message: error?.message || String(error) }));
};
