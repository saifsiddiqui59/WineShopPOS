import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { BarChart3, Camera, CheckCircle2, ImagePlus, Loader2, Search, Share2, Sparkles, Trash2 } from "lucide-react";
import PageHeader from "../components/ui/PageHeader";
import PhotoMatcher from "../components/vision/PhotoMatcher";
import { useVisionSamples } from "../components/vision/useVisionSamples";
import "../components/vision/vision.css";
import { useAuth } from "../context/AuthContext";
import { useShop } from "../context/ShopContext";
import { loadCameraConfig, saveCameraConfig } from "../lib/vision/cameraConfig";
import { DEFAULT_VISION_MODEL, VISION_MODELS, embedImage, photoThumbnail } from "../lib/vision/productEmbedder.js";
import { leaveOneOutAccuracy } from "../lib/vision/productMatch.js";
import { addSample, deleteSample, labelReaderStatus, labelUsage, photoUrls, setShareSettings, shareSettings, sharedStats } from "../lib/vision/productVision.js";

// Owner teaches products for photo-to-bill: 5-10 phone photos per product, from different
// sides and distances. Works anywhere (no shop camera needed). Each photo is stored small in
// the shop's private storage with its vector; billing then suggests products from a photo.
const GOOD_PHOTOS = 5;
const pct = (x) => `${Math.round((x || 0) * 100)}%`;

export default function VisionProductPhotos() {
  const { profile } = useAuth();
  const shopId = profile?.shop_id;
  const { products: allProducts } = useShop();
  const products = useMemo(() => (allProducts || []).filter((p) => p.active), [allProducts]);
  const { samples, loading, error } = useVisionSamples();
  const [query, setQuery] = useState("");
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [busy, setBusy] = useState(null);
  const [message, setMessage] = useState(null);
  const [urls, setUrls] = useState({});
  const [accuracy, setAccuracy] = useState(null);
  const [reader, setReader] = useState(null);
  const [usage, setUsage] = useState(null);
  const [photoBill, setPhotoBill] = useState(() => Boolean(loadCameraConfig(shopId).photoBill));
  const [sharing, setSharing] = useState(null);
  const [shared, setShared] = useState(null);
  const fileRef = useRef(null);
  const canTeach = ["ADMIN", "MANAGER"].includes(String(profile?.role || "").toUpperCase());

  useEffect(() => { labelReaderStatus().then(setReader); labelUsage().then(setUsage); }, []);
  useEffect(() => { setPhotoBill(Boolean(loadCameraConfig(shopId).photoBill)); }, [shopId]);
  useEffect(() => { shareSettings().then(setSharing); sharedStats(DEFAULT_VISION_MODEL).then(setShared); }, [shopId]);

  const counts = useMemo(() => {
    const m = new Map();
    for (const s of samples) if (!s.shared) m.set(s.productId, (m.get(s.productId) || 0) + 1);
    return m;
  }, [samples]);
  const sharedCounts = useMemo(() => {
    const m = new Map();
    for (const s of samples) if (s.shared) m.set(s.productId, (m.get(s.productId) || 0) + 1);
    return m;
  }, [samples]);
  const known = (id) => (counts.get(id) || 0) + (sharedCounts.get(id) || 0);
  const ownPhotos = useMemo(() => samples.filter((s) => !s.shared).length, [samples]);
  const taught = useMemo(() => products.filter((p) => (counts.get(p.id) || 0) + (sharedCounts.get(p.id) || 0) > 0).length, [products, counts, sharedCounts]);
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products
      .filter((p) => !q || `${p.name} ${p.brand} ${p.barcode} ${p.sizeMl}`.toLowerCase().includes(q))
      .filter((p) => !onlyMissing || (counts.get(p.id) || 0) + (sharedCounts.get(p.id) || 0) < GOOD_PHOTOS)
      .sort((a, b) => ((counts.get(a.id) || 0) + (sharedCounts.get(a.id) || 0)) - ((counts.get(b.id) || 0) + (sharedCounts.get(b.id) || 0)) || a.name.localeCompare(b.name))
      .slice(0, 200);
  }, [products, query, onlyMissing, counts, sharedCounts]);
  const selected = products.find((p) => p.id === selectedId) || null;
  const selectedSamples = useMemo(() => samples.filter((s) => s.productId === selectedId && !s.shared), [samples, selectedId]);

  useEffect(() => {
    const paths = selectedSamples.map((s) => s.imagePath).filter((p) => p && !urls[p]);
    if (paths.length) photoUrls(paths).then((m) => setUrls((u) => ({ ...u, ...m })));
  }, [selectedSamples, urls]);

  async function addPhotos(e) {
    const files = [...(e.target.files || [])].slice(0, 20);
    e.target.value = "";
    if (!files.length || !selected) return;
    setMessage(null);
    let done = 0;
    for (const file of files) {
      setBusy({ text: `Teaching ${selected.name}: photo ${done + 1} of ${files.length}…` });
      try {
        const bitmap = await createImageBitmap(file);
        const [{ vector }, blob] = await Promise.all([embedImage(bitmap, { onProgress: () => setBusy({ text: "Loading the free image model (first time only)…" }) }), photoThumbnail(bitmap, 320)]);
        bitmap.close?.();
        await addSample({ shopId, productId: selected.id, model: DEFAULT_VISION_MODEL, vector, blob, source: "TEACH" });
        done += 1;
      } catch (error) {
        setMessage({ kind: "error", text: `Photo ${done + 1}: ${error?.message || "could not be used"}` });
        break;
      }
    }
    setBusy(null);
    if (done) setMessage({ kind: "success", text: `${done} photo${done > 1 ? "s" : ""} taught for ${selected.name}.` });
  }

  async function remove(id) {
    if (!window.confirm("Remove this photo from photo-to-bill?")) return;
    try { await deleteSample(id); } catch (error) { setMessage({ kind: "error", text: error.message }); }
  }

  function runAccuracy() {
    const result = leaveOneOutAccuracy(samples, 3);
    const name = (id) => products.find((p) => p.id === id)?.name || "Unknown";
    const size = (id) => products.find((p) => p.id === id)?.sizeMl;
    setAccuracy({ ...result, confusions: result.confusions.map((c) => ({ ...c, actualName: `${name(c.actual)} ${size(c.actual) || ""}ml`, guessedName: `${name(c.guessed)} ${size(c.guessed) || ""}ml` })) });
  }

  async function toggleSharing(patch) {
    const next = { sharePhotos: sharing?.share_photos !== false, useShared: sharing?.use_shared !== false, ...patch };
    try {
      setSharing(await setShareSettings(next));
      sharedStats(DEFAULT_VISION_MODEL).then(setShared);
    } catch (e) {
      setMessage({ type: "error", text: e?.message || "Could not save the sharing setting." });
    }
  }

  function togglePhotoBill(on) {
    const cfg = loadCameraConfig(shopId);
    saveCameraConfig(shopId, { ...cfg, photoBill: on });
    setPhotoBill(on);
  }

  async function teachFromTry(product, pick) {
    if (!canTeach) return;
    try {
      await addSample({ shopId, productId: product.id, model: pick.model, vector: pick.vector, blob: pick.blob, source: "TEACH" });
      setMessage({ kind: "success", text: `Saved as a photo of ${product.name}.` });
    } catch (error) { setMessage({ kind: "error", text: error.message }); }
  }

  return <div className="vision-page">
    <PageHeader title="Product photos · Photo to bill" subtitle="Teach products from phone photos, so billing can suggest the product from a photo. The cashier always confirms; prices always come from WineShopPOS."/>
    <div className="button-row"><Link className="secondary-button vision-open-billing" to="/admin/hardware/cameras"><Camera size={15}/> CCTV setup</Link></div>
    {message ? <div className={`purchase-message ${message.kind}`}>{message.text}</div> : null}
    {error ? <div className="purchase-message error">{error}</div> : null}

    <div className="vision-grid">
      <section className="panel vision-step">
        <h3><span className="vision-step-no">1</span> How it recognises products</h3>
        <ul className="vision-facts">
          <li><CheckCircle2 size={15}/> <span><strong>Free image model on this device:</strong> {VISION_MODELS[DEFAULT_VISION_MODEL].label}. It compares a photo with the photos you teach. Downloaded once, then works offline.</span></li>
          <li><Sparkles size={15}/> <span><strong>Label reader (cloud AI):</strong> {reader?.configured ? `on (${reader.provider}). Reads brand and ml from the label.` : "not switched on yet. Suggestions use the free model only."}{usage ? ` Used ${usage.today} times today, ${usage.last_30_days} in 30 days.` : ""}</span></li>
          <li><BarChart3 size={15}/> <span><strong>Learns with use:</strong> every product the cashier confirms from a photo is saved as a new example.</span></li>
          <li><Share2 size={15}/> <span><strong>Shared library:</strong> photos taught in other WineShopPOS shops help here too, matched by barcode (or brand, name and ml), and yours help them. Only the photo's fingerprint is shared, never the photo, your shop name, prices or sales.{shared && sharing?.use_shared !== false ? ` Right now ${shared.products_covered} of your products have ${shared.photos} photos from ${shared.shops} other shop${shared.shops === 1 ? "" : "s"}.` : ""}</span></li>
        </ul>
        {canTeach && sharing ? <div className="vision-billing-toggle">
          <label><input type="checkbox" checked={sharing.use_shared !== false} onChange={(e) => toggleSharing({ useShared: e.target.checked })}/> Use photos shared by other shops</label>
          <label><input type="checkbox" checked={sharing.share_photos !== false} onChange={(e) => toggleSharing({ sharePhotos: e.target.checked })}/> Share this shop's product photo fingerprints with other shops</label>
        </div> : null}
        <div className="vision-billing-toggle">
          <label><input type="checkbox" checked={photoBill} onChange={(e) => togglePhotoBill(e.target.checked)}/> Show the "Photo bill" button on this PC's billing screen</label>
        </div>
        <p className="muted-text">{taught} of {products.length} products recognisable · {ownPhotos} own photos{samples.length > ownPhotos ? ` + ${samples.length - ownPhotos} shared` : ""}</p>
      </section>

      <section className="panel vision-step">
        <h3><span className="vision-step-no">2</span> Try a photo</h3>
        <PhotoMatcher products={products} samples={samples} pickLabel={canTeach ? "Correct: save" : "This one"} onPick={teachFromTry}/>
      </section>
    </div>

    <section className="panel vision-step">
      <h3><span className="vision-step-no">3</span> Teach products ({GOOD_PHOTOS}+ photos each: front label, back, angles, near and far, in the shop's light)</h3>
      {!canTeach ? <div className="purchase-message error">Only an owner or manager can teach products.</div> : null}
      <div className="vision-rec-layout">
        <div>
          <div className="vision-teach-search"><Search size={15}/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search product, brand, barcode or ml"/></div>
          <label className="vision-teach-filter"><input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)}/> Only products with fewer than {GOOD_PHOTOS} photos</label>
          <div className="vision-rec-list">
            {loading ? <p className="muted-text">Loading…</p> : list.map((p) => { const n = counts.get(p.id) || 0; const sh = sharedCounts.get(p.id) || 0; return <button type="button" key={p.id} className={p.id === selectedId ? "active" : ""} onClick={() => setSelectedId(p.id)}>
              <strong>{p.name}</strong>
              <small>{p.sizeMl ? `${p.sizeMl} ml · ` : ""}<span className={known(p.id) >= GOOD_PHOTOS ? "vision-ok" : known(p.id) ? "vision-some" : "no-bill"}>{n} photo{n === 1 ? "" : "s"}{sh ? ` + ${sh} shared` : ""}</span></small>
            </button>; })}
          </div>
        </div>
        <div>
          {!selected ? <p className="muted-text">Pick a product on the left.</p> : <>
            <h4 style={{ marginTop: 0 }}>{selected.name} {selected.sizeMl ? `· ${selected.sizeMl} ml` : ""}</h4>
            <div className="button-row">
              <button type="button" className="primary-button" disabled={!canTeach || Boolean(busy)} onClick={() => fileRef.current?.click()}><ImagePlus size={15}/> Add photos</button>
              <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={addPhotos}/>
            </div>
            {busy ? <p className="vision-photo-busy"><Loader2 size={16} className="spin"/> {busy.text}</p> : null}
            <p className="muted-text">On a phone, "Add photos" opens the camera or gallery. Take each photo with only this product in view.</p>
            {sharedCounts.get(selected.id) ? <p className="muted-text">Also recognised from {sharedCounts.get(selected.id)} photo{sharedCounts.get(selected.id) === 1 ? "" : "s"} shared by other shops. A few photos from this shop still help most.</p> : null}
            <div className="vision-teach-photos">
              {selectedSamples.map((s) => <figure key={s.id}>
                {s.imagePath && urls[s.imagePath] ? <img src={urls[s.imagePath]} alt=""/> : <div className="vision-teach-nophoto">photo</div>}
                <figcaption>{s.source === "CONFIRMED" ? "from billing" : "taught"}{canTeach ? <button type="button" className="icon-button" title="Remove" onClick={() => remove(s.id)}><Trash2 size={13}/></button> : null}</figcaption>
              </figure>)}
            </div>
          </>}
        </div>
      </div>
    </section>

    <section className="panel vision-step">
      <h3><span className="vision-step-no">4</span> Accuracy test</h3>
      <p className="muted-text">Hides each taught photo in turn and checks whether the free model still finds the right product from the other photos. Needs at least 2 photos of a product. The label reader, when on, adds to this.</p>
      <button type="button" className="secondary-button" onClick={runAccuracy} disabled={samples.length < 4}><BarChart3 size={15}/> Run accuracy test</button>
      {accuracy ? <div className="vision-accuracy">
        <p><strong>{pct(accuracy.top1)}</strong> right first time · <strong>{pct(accuracy.topK)}</strong> in the top 3 · {accuracy.tested} photos tested</p>
        {accuracy.confusions.length ? <><h4>Most mixed up (add more photos of these, especially the side that differs)</h4><ul>{accuracy.confusions.map((c) => <li key={`${c.actual}-${c.guessed}`}>{c.actualName} looked like {c.guessedName} ({c.count}×)</li>)}</ul></> : null}
      </div> : null}
    </section>
  </div>;
}
