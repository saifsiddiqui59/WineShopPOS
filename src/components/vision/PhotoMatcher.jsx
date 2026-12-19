import { useEffect, useRef, useState } from "react";
import { Camera, Cctv, ImagePlus, Loader2, Sparkles } from "lucide-react";
import { DEFAULT_VISION_MODEL, embedImage, photoThumbnail } from "../../lib/vision/productEmbedder.js";
import { matchConfidence, rankProducts } from "../../lib/vision/productMatch.js";
import { blendSuggestions } from "../../lib/vision/labelMatch.js";
import { readLabel } from "../../lib/vision/productVision.js";
import { counterFrameAvailable, grabCounterFrame } from "../../lib/vision/counterFrame.js";

const STAGE = { runtime: "Loading the free image model (first time only)…", model: "Loading the free image model (first time only)…", looking: "Looking at the photo…" };

/**
 * Photo in, top suggestions out. The cashier (or owner) taps the right product:
 * onPick(product, { vector, blob, model }) lets the caller add it to the bill and
 * keep the photo as a new training example.
 */
export default function PhotoMatcher({ products, samples, onPick, pickLabel = "Add", autoFocus = false, useLabelReader = true }) {
  const fileRef = useRef(null);
  const [state, setState] = useState({ phase: "idle" });
  const [preview, setPreview] = useState("");
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function analyse(source) {
    setState({ phase: "working", stage: "looking" });
    try {
      const [thumb, labelBlob] = await Promise.all([photoThumbnail(source, 320), photoThumbnail(source, 768)]);
      setPreview((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(labelBlob); });
      const labelPromise = useLabelReader ? readLabel(labelBlob) : Promise.resolve({ configured: false });
      const { vector, ms } = await embedImage(source, { modelId: DEFAULT_VISION_MODEL, onProgress: (stage) => setState({ phase: "working", stage }) });
      const looks = rankProducts(vector, samples, 8);
      const labelResult = await labelPromise;
      const label = labelResult?.label || null;
      const ranked = blendSuggestions(products, looks, label, 4);
      setState({
        phase: "done",
        ranked,
        confidence: label?.readable ? (ranked[0]?.score >= 0.55 ? "high" : "low") : matchConfidence(looks),
        label,
        labelNote: labelResult?.configured === false ? "" : labelResult?.error || "",
        ms,
        pick: { vector, blob: thumb, model: DEFAULT_VISION_MODEL },
      });
    } catch (error) {
      setState({ phase: "error", message: error?.message || "Could not read the photo." });
    }
  }

  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const bitmap = await createImageBitmap(file);
      await analyse(bitmap);
      bitmap.close?.();
    } catch (error) {
      setState({ phase: "error", message: error?.message || "Could not open that photo." });
    }
  }

  async function fromCounter() {
    const canvas = grabCounterFrame();
    if (!canvas) { setState({ phase: "error", message: "The counter camera has no picture right now." }); return; }
    await analyse(canvas);
  }

  const byId = new Map(products.map((p) => [p.id, p]));
  const busy = state.phase === "working";
  return <div className="vision-photo-matcher">
    <div className="button-row">
      <button type="button" className="primary-button" autoFocus={autoFocus} disabled={busy} onClick={() => fileRef.current?.click()}><Camera size={16}/> Take or choose photo</button>
      {counterFrameAvailable() ? <button type="button" className="secondary-button" disabled={busy} onClick={fromCounter}><Cctv size={16}/> Use counter camera</button> : null}
      <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={onFile}/>
    </div>
    {!samples.length ? <p className="muted-text">No product photos taught yet. Suggestions will come from the label only until products are taught on the Product photos page.</p> : null}
    {busy ? <p className="vision-photo-busy"><Loader2 size={16} className="spin"/> {STAGE[state.stage] || "Working…"}</p> : null}
    {state.phase === "error" ? <div className="purchase-message error">{state.message}</div> : null}
    {state.phase === "done" ? <div className="vision-photo-result">
      {preview ? <img src={preview} alt="Photo being matched"/> : null}
      <div>
        {state.label?.readable ? <p className="vision-photo-label"><Sparkles size={14}/> Label: <strong>{[state.label.brand, state.label.name].filter(Boolean).join(" ")}</strong>{state.label.size_ml ? ` · ${state.label.size_ml} ml` : ""}{state.label.pack !== "OTHER" ? ` · ${state.label.pack.toLowerCase()}` : ""}</p> : null}
        {state.labelNote ? <p className="muted-text">Label reader: {state.labelNote}</p> : null}
        {state.ranked.length ? <>
          <p className="muted-text">{state.confidence === "high" ? "Best match first. Tap the right product." : "Not sure: check the size and tap the right product, or scan the barcode."}</p>
          <div className="vision-photo-options">
            {state.ranked.map((r, i) => { const p = byId.get(r.productId); if (!p) return null; return <button type="button" key={r.productId} className={`vision-photo-option${i === 0 && state.confidence === "high" ? " best" : ""}`} onClick={() => onPick(p, state.pick)}>
              {p.imageUrl ? <img src={p.imageUrl} alt=""/> : <ImagePlus size={28}/>}
              <span><strong>{p.name}</strong><small>{p.sizeMl ? `${p.sizeMl} ml` : ""}{p.barcode ? ` · ${p.barcode}` : ""}</small></span>
              <em>{pickLabel}</em>
            </button>; })}
          </div>
        </> : <p className="muted-text">No match. Teach this product on the Product photos page, or scan its barcode.</p>}
      </div>
    </div> : null}
  </div>;
}
