import { onlineRecognition } from "./lunaOnlineSpeech.mjs";

const stopped = (message) => Object.assign(new Error(message), { fatal: true });

/**
 * Speak with the free model on this PC, behind the same interface as the browser's own recogniser:
 * "downloadable" until the model is loaded, install() loads it, and it stays loaded until close().
 */
export function pcRecognition(getProducts, onProgress) {
  let worker = null, loading = null, ready = false, asked = 0;
  const waiting = new Map();
  const close = (message = "The speech model stopped.") => {
    worker?.terminate();
    worker = null; loading = null; ready = false;
    for (const { reject } of waiting.values()) reject(stopped(message));
    waiting.clear();
  };
  const products = () => getProducts().filter((p) => p.active).map(({ name, sizeMl, active }) => ({ name, sizeMl, active }));
  const load = () => loading ??= new Promise((resolve, reject) => {
    worker = new Worker(new URL("./lunaPcSpeech.worker.js", import.meta.url), { type: "module" });
    const fail = (message) => { close(message); reject(new Error(message)); };
    worker.onerror = () => fail("The speech model could not start. Reload the page and try again.");
    worker.onmessage = ({ data }) => {
      if (data.type === "download") onProgress(`Downloading the free speech model, only this once: ${data.percent}% of 197 MB. No audio is being recorded.`);
      if (data.type === "preparing") onProgress("Preparing the speech model. This can take a minute on an older PC. No audio is being recorded.");
      if (data.type === "ready") { ready = true; resolve(true); }
      if (data.type === "failed") fail(data.message);
      if (data.type === "text") { waiting.get(data.id)?.resolve(data.choices); waiting.delete(data.id); }
    };
    worker.postMessage({ type: "start", products: products() });
  });
  const hear = (frames) => new Promise((resolve, reject) => {
    if (!ready) { reject(stopped("The speech model stopped.")); return; }
    waiting.set(asked += 1, { resolve, reject });
    worker.postMessage({ type: "sentence", id: asked, frames });
  });
  // Two choices mean that the model is in doubt: Speak then asks which one was meant.
  const Recognition = onlineRecognition(async (frames) => (await hear(frames)).map((transcript, i, all) => ({ transcript, confidence: all.length > 1 ? 0.5 : 0.9 })));
  Recognition.available = async () => {
    if (ready) worker.postMessage({ type: "products", products: products() });
    return ready ? "available" : "downloadable";
  };
  Recognition.install = load;
  return { Recognition, close };
}
