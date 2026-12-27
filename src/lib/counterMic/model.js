// The free speech model (IndicConformer by AI4Bharat, MIT), for a worker. It is downloaded once
// and runs on this PC: no sound leaves it and nothing is paid.
import { createHearing } from "./hearing.mjs";

const ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/";
const SPEECH = "https://huggingface.co/meetsync/indic-conformer-onnx-sherpa/resolve/e19ba0d2f49c243fe4ce79ae3334526a03e753ae/";
// Silero VAD v6 (MIT), as published with the vad-web package.
const VOICE = "https://cdn.jsdelivr.net/npm/@ricky0123/vad-web@0.0.31/dist/silero_vad_v6.onnx";
const OFFLINE = "The speech model could not be downloaded. Check the internet and try again.";
const STORE = "counter-mic-1", SPEECH_MB = 197;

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

/** Loads the model; onPercent follows the first download, onLoaded says that the slow start on this PC begins. */
export async function loadHearing(onPercent, onLoaded) {
  const module = await import(/* @vite-ignore */ `${ORT}ort.wasm.min.mjs`).catch(() => { throw new Error(OFFLINE); }), ort = module.default || module;
  ort.env.wasm.wasmPaths = ORT;
  // Threads need cross-origin isolation, which the app does not use.
  ort.env.wasm.numThreads = 1;
  const speechModel = await download(`${SPEECH}model.int8.onnx`, (mb) => onPercent(Math.min(99, Math.round((mb / SPEECH_MB) * 100))));
  onLoaded();
  const [voiceModel, tokens] = await Promise.all([download(VOICE), download(`${SPEECH}tokens.txt`)]);
  // A damaged download must not stay: the next start gets a fresh one.
  return createHearing(ort, { speechModel, voiceModel, tokens: new TextDecoder().decode(tokens) }).catch(async (error) => { await caches.delete(STORE); throw error; });
}
