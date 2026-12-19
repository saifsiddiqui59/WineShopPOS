// Turns a product photo into a vector with a small open image model running in the
// browser (ONNX Runtime Web, CPU/WebAssembly, no GPU, no API, ₹0). The runtime and the
// model are fetched once from public CDNs and then kept in the browser cache.
// Models are listed in VISION_MODELS so a better one can be swapped in later without
// changing anything else: vectors are stored per model id.
import { l2normalize } from "./productMatch.js";

const ORT_VERSION = "1.31.1";
const ORT_BASE = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;

export const VISION_MODELS = Object.freeze({
  "dinov2-small-q8": {
    id: "dinov2-small-q8",
    label: "DINOv2 small (Meta, Apache-2.0), 24 MB",
    url: "https://huggingface.co/Xenova/dinov2-small/resolve/main/onnx/model_quantized.onnx",
    size: 224,
    resizeShort: 256,
    mean: [0.485, 0.456, 0.406],
    std: [0.229, 0.224, 0.225],
  },
});
export const DEFAULT_VISION_MODEL = "dinov2-small-q8";

let ortPromise = null;
const sessions = new Map();

async function loadOrt() {
  if (!ortPromise) {
    ortPromise = import(/* @vite-ignore */ `${ORT_BASE}ort.wasm.min.mjs`).then((mod) => {
      const ort = mod.default || mod;
      ort.env.wasm.wasmPaths = ORT_BASE;
      // Threads need cross-origin isolation, which the app does not use; one thread is fine.
      ort.env.wasm.numThreads = 1;
      return ort;
    });
    ortPromise.catch(() => { ortPromise = null; });
  }
  return ortPromise;
}

/** Loads (once) and returns { ort, session, model }. onProgress gets "runtime" | "model". */
export async function loadVisionModel(modelId = DEFAULT_VISION_MODEL, onProgress) {
  const model = VISION_MODELS[modelId];
  if (!model) throw new Error(`Unknown vision model ${modelId}`);
  if (!sessions.has(modelId)) {
    const p = (async () => {
      onProgress?.("runtime");
      const ort = await loadOrt();
      onProgress?.("model");
      const session = await ort.InferenceSession.create(model.url, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
      return { ort, session, model };
    })();
    sessions.set(modelId, p);
    p.catch(() => sessions.delete(modelId));
  }
  return sessions.get(modelId);
}

/**
 * Source rectangle for "resize shortest side to resizeShort, then center-crop size",
 * optionally inside a crop box (0..1 fractions) chosen by the user.
 */
export function cropRect(width, height, model, box = null) {
  const bx = box ? box.x * width : 0, by = box ? box.y * height : 0;
  const bw = box ? box.w * width : width, bh = box ? box.h * height : height;
  const side = Math.min(bw, bh) * (model.size / model.resizeShort);
  return { sx: bx + (bw - side) / 2, sy: by + (bh - side) / 2, sw: side, sh: side };
}

/** RGBA pixels (size x size) to a normalised NCHW Float32Array. */
export function toTensorData(rgba, model) {
  const n = model.size * model.size;
  const out = new Float32Array(3 * n);
  for (let i = 0; i < n; i += 1) {
    for (let c = 0; c < 3; c += 1) out[c * n + i] = (rgba[i * 4 + c] / 255 - model.mean[c]) / model.std[c];
  }
  return out;
}

/** Combines the class token and the mean patch token into one normalised vector. */
export function poolTokens(hidden, tokens, dims) {
  const cls = hidden.subarray(0, dims);
  const mean = new Float32Array(dims);
  for (let t = 1; t < tokens; t += 1) for (let d = 0; d < dims; d += 1) mean[d] += hidden[t * dims + d];
  const a = l2normalize(cls), b = l2normalize(mean);
  const out = new Float32Array(dims * 2);
  out.set(a, 0);
  out.set(b, dims);
  return l2normalize(out);
}

/**
 * Vector for one image (img, video, canvas or ImageBitmap). box = optional crop (0..1).
 * Returns { vector, ms }.
 */
export async function embedImage(source, { modelId = DEFAULT_VISION_MODEL, box = null, onProgress } = {}) {
  const { ort, session, model } = await loadVisionModel(modelId, onProgress);
  const width = source.videoWidth || source.naturalWidth || source.width;
  const height = source.videoHeight || source.naturalHeight || source.height;
  if (!width || !height) throw new Error("The photo has no picture yet.");
  const canvas = document.createElement("canvas");
  canvas.width = model.size;
  canvas.height = model.size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const r = cropRect(width, height, model, box);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, r.sx, r.sy, r.sw, r.sh, 0, 0, model.size, model.size);
  const pixels = ctx.getImageData(0, 0, model.size, model.size).data;
  const started = performance.now();
  const input = new ort.Tensor("float32", toTensorData(pixels, model), [1, 3, model.size, model.size]);
  const outputs = await session.run({ [session.inputNames[0]]: input });
  const hidden = outputs.last_hidden_state || outputs[session.outputNames[0]];
  const [, tokens, dims] = hidden.dims;
  const vector = poolTokens(hidden.data, tokens, dims);
  return { vector, ms: Math.round(performance.now() - started) };
}

/** Small JPEG of the photo for storage (keeps re-teaching with a future model possible). */
export async function photoThumbnail(source, maxSide = 320, box = null) {
  const width = source.videoWidth || source.naturalWidth || source.width;
  const height = source.videoHeight || source.naturalHeight || source.height;
  const bx = box ? box.x * width : 0, by = box ? box.y * height : 0;
  const bw = box ? box.w * width : width, bh = box ? box.h * height : height;
  const k = Math.min(1, maxSide / Math.max(bw, bh));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bw * k);
  canvas.height = Math.round(bh * k);
  canvas.getContext("2d").drawImage(source, bx, by, bw, bh, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
}
