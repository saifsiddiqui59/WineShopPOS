// Data side of photo-to-bill: taught photos (small JPEG in the private product-vision
// bucket) and their vectors, plus the optional cloud label reader.
import { supabase } from "../supabase";
import { packVector, unpackVector } from "./productMatch.js";

const BUCKET = "product-vision";
const LOCAL_DEV = import.meta.env.VITE_SAKSH_ENABLED === "true";
export const SAMPLES_CHANGED_EVENT = "wineshop:vision-samples-changed";
/** Photos from other shops (shared library) score a little below the shop's own photos. */
export const SHARED_WEIGHT = 0.97;

export async function loadSamples(model) {
  const { data, error } = await supabase.rpc("vision_samples_v1", { p_model: model });
  if (error) throw error;
  return (Array.isArray(data) ? data : []).map((s) => {
    try {
      const shared = s.source === "SHARED";
      return { id: shared ? `shared-${s.id}` : s.id, productId: s.product_id, vector: unpackVector(s.vector), imagePath: shared ? "" : s.image_path || "", source: s.source, shared, weight: shared ? SHARED_WEIGHT : 1, createdAt: s.created_at };
    } catch {
      return null;
    }
  }).filter(Boolean);
}

/** Saves one photo + vector. source TEACH (owner/manager) or CONFIRMED (cashier tap at billing). */
export async function addSample({ shopId, productId, model, vector, blob, source = "TEACH" }) {
  let path = null;
  if (blob && shopId && !LOCAL_DEV) {
    path = `${shopId}/${productId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
    const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: false, cacheControl: "86400" });
    if (upErr) path = null; // the vector alone still teaches; the photo is only for re-teaching later
  }
  const { data, error } = await supabase.rpc("vision_sample_add_v1", {
    p_product_id: productId, p_model: model, p_vector: packVector(vector), p_image_path: path, p_source: source,
  });
  if (error) {
    if (path) await supabase.storage.from(BUCKET).remove([path]).catch(() => {});
    throw error;
  }
  const removed = (data?.removed_paths || []).filter(Boolean);
  if (removed.length) supabase.storage.from(BUCKET).remove(removed).catch(() => {});
  window.dispatchEvent(new CustomEvent(SAMPLES_CHANGED_EVENT));
  return { id: data?.id, imagePath: path };
}

export async function deleteSample(id) {
  const { data, error } = await supabase.rpc("vision_sample_delete_v1", { p_id: id });
  if (error) throw error;
  if (data?.image_path) await supabase.storage.from(BUCKET).remove([data.image_path]).catch(() => {});
  window.dispatchEvent(new CustomEvent(SAMPLES_CHANGED_EVENT));
}

export async function photoUrls(paths) {
  const list = paths.filter(Boolean);
  if (!list.length) return {};
  const { data } = await supabase.storage.from(BUCKET).createSignedUrls(list, 3600);
  return Object.fromEntries((data || []).filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl]));
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] || "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** Asks the cloud label reader. Returns { configured, label?, error? }; never throws. */
export async function readLabel(blob) {
  if(LOCAL_DEV)return {configured:false};
  try {
    const { data, error } = await supabase.functions.invoke("vision-label-read", { body: { image: await blobToBase64(blob) } });
    if (error) return { configured: true, error: error.message || "Label reader unavailable" };
    return data || { configured: false };
  } catch (e) {
    return { configured: true, error: e?.message || "Label reader unavailable" };
  }
}

export async function labelReaderStatus() {
  if(LOCAL_DEV)return {configured:false};
  try {
    const { data, error } = await supabase.functions.invoke("vision-label-read", { body: { action: "status" } });
    if (error) return { configured: false };
    return data || { configured: false };
  } catch {
    return { configured: false };
  }
}

export async function labelUsage() {
  const { data, error } = await supabase.rpc("vision_llm_usage_v1");
  return error ? null : data;
}

/** Shared photo library across shops: { share_photos, use_shared }. Defaults on. */
export async function shareSettings() {
  const { data, error } = await supabase.rpc("vision_share_settings_v1");
  if (error) return { share_photos: !LOCAL_DEV, use_shared: !LOCAL_DEV, error: error.message };
  return data || { share_photos: !LOCAL_DEV, use_shared: !LOCAL_DEV };
}

export async function setShareSettings({ sharePhotos, useShared }) {
  const { data, error } = await supabase.rpc("vision_share_settings_set_v1", { p_share_photos: Boolean(sharePhotos), p_use_shared: Boolean(useShared) });
  if (error) throw error;
  window.dispatchEvent(new CustomEvent(SAMPLES_CHANGED_EVENT));
  return data;
}

/** How many of this shop's products other shops' photos already cover. */
export async function sharedStats(model) {
  const { data, error } = await supabase.rpc("vision_shared_stats_v1", { p_model: model });
  if (error) return null;
  return data || null;
}
