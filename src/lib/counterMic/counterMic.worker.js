// All the heavy work of the counter microphone, away from the screen. The free speech model
// (IndicConformer by AI4Bharat, MIT) runs on this PC: no sound leaves it and nothing is paid.
import { Customer } from "./customer.mjs";
import everyday from "./everydayWords.json";
import { FRAME, RATE, createHearing } from "./hearing.mjs";
import { piecesText } from "./reading.mjs";
import { counterWords, matchingProducts } from "./words.mjs";

const ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/";
const SPEECH = "https://huggingface.co/meetsync/indic-conformer-onnx-sherpa/resolve/e19ba0d2f49c243fe4ce79ae3334526a03e753ae/";
// Silero VAD v6 (MIT), as published with the vad-web package.
const VOICE = "https://cdn.jsdelivr.net/npm/@ricky0123/vad-web@0.0.31/dist/silero_vad_v6.onnx";
const OFFLINE = "The speech model could not be downloaded. Check the internet and press Start again.";
const STORE = "counter-mic-1", SPEECH_MB = 197;

const known = new Set(everyday.words);
let hearing = null, words = [], products = [], customer = null, turn = 0, waiting = 0, queue = Promise.resolve();

/** Downloads once, then reads from the browser's own storage. */
async function download(url, onMegabytes) {
  const store = await caches.open(STORE), saved = await store.match(url);
  if (saved) return saved.arrayBuffer();
  const parts = [];
  let size = 0;
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(OFFLINE);
    const reader = response.body.getReader();
    for (let part = await reader.read(); !part.done; part = await reader.read()) { parts.push(part.value); size += part.value.length; onMegabytes?.(size / 1e6); }
  } catch { throw new Error(OFFLINE); }
  const file = new Blob(parts);
  // A full disk only means that the next start downloads again.
  await store.put(url, new Response(file)).catch(() => {});
  return file.arrayBuffer();
}

async function start(list) {
  products = list; words = counterWords(list); customer = new Customer(words, known);
  const module = await import(/* @vite-ignore */ `${ORT}ort.wasm.min.mjs`).catch(() => { throw new Error(OFFLINE); }), ort = module.default || module;
  ort.env.wasm.wasmPaths = ORT;
  // Threads need cross-origin isolation, which the app does not use.
  ort.env.wasm.numThreads = 1;
  const speechModel = await download(`${SPEECH}model.int8.onnx`, (mb) => postMessage({ type: "download", percent: Math.min(99, Math.round((mb / SPEECH_MB) * 100)) }));
  postMessage({ type: "preparing" });
  const [voiceModel, tokens] = await Promise.all([download(VOICE), download(`${SPEECH}tokens.txt`)]);
  // A damaged download must not stay: the next Start gets a fresh one.
  hearing = await createHearing(ort, { speechModel, voiceModel, tokens: new TextDecoder().decode(tokens) }).catch(async (error) => { await caches.delete(STORE); throw error; });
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
