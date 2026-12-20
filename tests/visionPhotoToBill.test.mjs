import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { l2normalize, leaveOneOutAccuracy, matchConfidence, packVector, rankProducts, similarity, unpackVector } from "../src/lib/vision/productMatch.js";
import { blendSuggestions, labelScore, words } from "../src/lib/vision/labelMatch.js";
import { VISION_MODELS, cropRect, poolTokens, toTensorData } from "../src/lib/vision/productEmbedder.js";

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const v = (...xs) => l2normalize(Float32Array.from(xs));

test("vectors: normalise, similarity and storage round trip", () => {
  const a = v(3, 4);
  assert.ok(Math.abs(a[0] - 0.6) < 1e-6 && Math.abs(similarity(a, a) - 1) < 1e-6);
  const big = l2normalize(Float32Array.from({ length: 768 }, (_, i) => Math.sin(i)));
  const back = unpackVector(packVector(big));
  assert.equal(back.length, 768);
  assert.ok(Math.abs(similarity(big, back) - 1) < 1e-6);
  assert.equal(packVector(big).length, 4096, "matches the migration's size checks");
});

test("ranking by product uses the best photo and returns top k", () => {
  const samples = [
    { productId: "kf650", vector: v(1, 0, 0) }, { productId: "kf650", vector: v(0.9, 0.1, 0) },
    { productId: "kf330", vector: v(0.7, 0.7, 0) }, { productId: "tub", vector: v(0, 0, 1) },
  ];
  const r = rankProducts(v(1, 0.05, 0), samples, 2);
  assert.deepEqual(r.map((x) => x.productId), ["kf650", "kf330"]);
  assert.equal(r[0].photos, 2);
  assert.equal(matchConfidence(r), "high");
  assert.equal(matchConfidence([{ score: 0.2 }]), "none");
  assert.equal(matchConfidence([{ score: 0.8 }, { score: 0.78 }]), "low");
});

test("accuracy test hides each photo and reports confusions", () => {
  const samples = [
    { productId: "a", vector: v(1, 0) }, { productId: "a", vector: v(0.95, 0.05) },
    { productId: "b", vector: v(0, 1) }, { productId: "b", vector: v(0.9, 0.2) }, // second b photo looks like a
  ];
  const r = leaveOneOutAccuracy(samples, 3);
  assert.equal(r.tested, 4);
  assert.ok(r.top1 < 1 && r.topK === 1);
  assert.equal(r.confusions[0].actual, "b");
});

test("label words and Indian brand shorthand", () => {
  assert.deepEqual(words("KINGFISHER Strong-Premium Beer 650ml"), ["kingfisher", "strong", "650ml"]);
  const kf650 = { id: "1", name: "KF STRONG BEER", brand: "KF", sizeMl: 650 };
  const kf500 = { id: "2", name: "KF STRONG CAN BEER", brand: "KF", sizeMl: 500 };
  const tub = { id: "3", name: "TUBORG STRONG PREMIUM BEER", brand: "TUBORG", sizeMl: 650 };
  const label = { brand: "Kingfisher", name: "Strong", size_ml: 650, pack: "BOTTLE", text: [], readable: true };
  assert.ok(labelScore(kf650, label) > labelScore(kf500, label), "size decides between KF bottle and can");
  assert.ok(labelScore(kf650, label) > labelScore(tub, label), "brand decides");
  assert.ok(labelScore(kf500, { ...label, size_ml: 500, pack: "CAN" }) > labelScore(kf650, { ...label, size_ml: 500, pack: "CAN" }));
});

test("blend: a readable label beats a wrong look-alike, and looks alone still work", () => {
  const products = [
    { id: "kf650", name: "KF ULTRA MAX STRONG BEER", brand: "KF", sizeMl: 650 },
    { id: "kf330", name: "KF ULTRA MAX STRONG BEER", brand: "KF", sizeMl: 330 },
    { id: "hk", name: "HEINEKEN SILVER LAGER BEER", brand: "HEINEKEN", sizeMl: 650 },
  ];
  const looks = [{ productId: "kf330", score: 0.82 }, { productId: "kf650", score: 0.8 }];
  const label = { brand: "Kingfisher", name: "Ultra Max", size_ml: 650, pack: "BOTTLE", text: ["strong"], readable: true };
  assert.equal(blendSuggestions(products, looks, label)[0].productId, "kf650");
  assert.equal(blendSuggestions(products, looks, null)[0].productId, "kf330");
  const onlyLabel = blendSuggestions(products, [], { brand: "Heineken", name: "Silver", size_ml: 650, pack: "BOTTLE", text: [], readable: true });
  assert.equal(onlyLabel[0].productId, "hk", "label alone works before any photo is taught");
});

test("model input: centre crop, ImageNet normalisation, pooled vector", () => {
  const m = VISION_MODELS["dinov2-small-q8"];
  const r = cropRect(1000, 500, m);
  assert.ok(Math.abs(r.sw - 437.5) < 1e-9 && Math.abs(r.sx - 281.25) < 1e-9 && Math.abs(r.sy - 31.25) < 1e-9);
  const box = cropRect(1000, 500, m, { x: 0.5, y: 0, w: 0.5, h: 1 });
  assert.ok(box.sx >= 500, "crop box respected");
  const tensor = toTensorData(new Uint8ClampedArray(m.size * m.size * 4).fill(255), m);
  assert.equal(tensor.length, 3 * m.size * m.size);
  assert.ok(Math.abs(tensor[0] - (1 - 0.485) / 0.229) < 1e-5);
  const hidden = Float32Array.from({ length: 3 * 4 }, (_, i) => i + 1); // 3 tokens x 4 dims
  const pooled = poolTokens(hidden, 3, 4);
  assert.equal(pooled.length, 8);
  assert.ok(Math.abs(similarity(pooled, pooled) - 1) < 1e-6);
});

test("photo to bill never sets prices and only adds through the POS", () => {
  const pos = read("src/pages/POS.jsx");
  assert.match(pos, /const p=active\.find\(\(x\)=>x\.id===e\.detail\?\.productId\);\n\s*const ok=p\?add\(p\):false;/);
  for (const f of ["src/components/vision/PhotoToBill.jsx", "src/components/vision/PhotoMatcher.jsx", "src/lib/vision/labelMatch.js", "supabase/functions/vision-label-read/index.ts"]) {
    assert.ok(!/selling_price|unitPrice|\.price\s*=/.test(read(f)), `${f} does not touch prices`);
  }
  const fn = read("supabase/functions/vision-label-read/index.ts");
  assert.match(fn, /vision_llm_take_v1/, "daily cap checked before calling the model");
  assert.match(fn, /configured: false/, "works without any AI key");
  assert.match(read("src/App.jsx"), /<Route path="hardware\/product-photos" element=\{<VisionProductPhotos\/>\}\/>/);
});

test("shared library: other shops' photos count slightly less than own photos, and are wired end to end", () => {
  const q = l2normalize([1, 0, 0]);
  const same = l2normalize([0.9, 0.1, 0]);
  const ranked = rankProducts(q, [
    { productId: "shared-match", vector: same, weight: 0.97, source: "SHARED", shared: true },
    { productId: "own-match", vector: same, source: "TEACH" },
  ], 2);
  assert.equal(ranked[0].productId, "own-match");
  assert.ok(ranked[1].score < ranked[0].score && ranked[1].score > 0.9 * ranked[0].score);
  const lib = fs.readFileSync(new URL("../src/lib/vision/productVision.js", import.meta.url), "utf8");
  assert.match(lib, /SHARED_WEIGHT = 0\.97/);
  assert.match(lib, /vision_share_settings_set_v1/);
  const page = fs.readFileSync(new URL("../src/pages/VisionProductPhotos.jsx", import.meta.url), "utf8");
  assert.match(page, /Use photos shared by other shops/);
  assert.match(page, /!s\.shared\)/);
  const sql = fs.readFileSync(new URL("../supabase/migrations/20261220090000_vision_shared_library_v1.sql", import.meta.url), "utf8");
  assert.match(sql, /'image_path', null, 'source', 'SHARED'/);
});
