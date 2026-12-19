// Counter clips are saved to a folder the owner picks on the billing PC (Edge/Chrome
// File System Access). Nothing is uploaded. Layout inside the chosen folder:
//   WineShopPOS Counter/2026-12-19/14-05-32_counter.webm
//   WineShopPOS Counter/2026-12-19/events.jsonl   (one JSON line per bill or counter visit)
// Day folders older than "keep days" are deleted by the app; nothing else is touched.

const DB_NAME = "wineshop_vision_v1";
const STORE = "handles";
export const ROOT_FOLDER = "WineShopPOS Counter";
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function folderPickerSupported() {
  return typeof window !== "undefined" && typeof window.showDirectoryPicker === "function";
}

const pad = (n) => String(n).padStart(2, "0");
/** Local date folder name, e.g. 2026-12-19. */
export function dayFolderName(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
/** Local time file stem, e.g. 14-05-32. */
export function clipStem(date = new Date()) {
  return `${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
}
/** True when a day folder name is older than keepDays (today counts as day 1). */
export function isExpiredDay(name, keepDays, now = new Date()) {
  if (!DAY_RE.test(name)) return false;
  const [y, m, d] = name.split("-").map(Number);
  const day = new Date(y, m - 1, d);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return (today - day) / 86400000 >= keepDays;
}

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idb(mode, fn) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
const handleKey = (shopId) => `clips_${shopId || "unknown"}`;

export async function loadClipFolder(shopId) {
  try { return (await idb("readonly", (s) => s.get(handleKey(shopId)))) || null; } catch { return null; }
}
export async function saveClipFolder(shopId, handle) {
  await idb("readwrite", (s) => s.put(handle, handleKey(shopId)));
}
export async function forgetClipFolder(shopId) {
  try { await idb("readwrite", (s) => s.delete(handleKey(shopId))); } catch { /* ignore */ }
}

/** Asks the owner to pick a folder (needs a click). Returns the handle. */
export async function pickClipFolder(shopId) {
  const handle = await window.showDirectoryPicker({ id: "wineshop-counter-clips", mode: "readwrite", startIn: "videos" });
  await saveClipFolder(shopId, handle);
  return handle;
}

/** "granted" | "prompt" | "denied" | "none". Pass request=true only from a click. */
export async function folderPermission(handle, request = false) {
  if (!handle) return "none";
  try {
    let state = await handle.queryPermission({ mode: "readwrite" });
    if (state === "prompt" && request) state = await handle.requestPermission({ mode: "readwrite" });
    return state;
  } catch {
    return "denied";
  }
}

async function dayDir(handle, day, create) {
  const root = await handle.getDirectoryHandle(ROOT_FOLDER, { create });
  return root.getDirectoryHandle(day, { create });
}

export async function writeClip(handle, startedAt, blob, camera = "counter") {
  const date = new Date(startedAt);
  const dir = await dayDir(handle, dayFolderName(date), true);
  const name = `${clipStem(date)}_${String(camera).replace(/[^a-z0-9_-]/gi, "") || "counter"}.webm`;
  const file = await dir.getFileHandle(name, { create: true });
  const w = await file.createWritable();
  await w.write(blob);
  await w.close();
  return `${dayFolderName(date)}/${name}`;
}

export async function appendEvent(handle, event) {
  const date = new Date(event.at || Date.now());
  const dir = await dayDir(handle, dayFolderName(date), true);
  const file = await dir.getFileHandle("events.jsonl", { create: true });
  const size = (await file.getFile()).size;
  const w = await file.createWritable({ keepExistingData: true });
  await w.seek(size);
  await w.write(`${JSON.stringify(event)}\n`);
  await w.close();
}

/** Deletes day folders older than keepDays. Returns how many were removed. */
export async function pruneOldDays(handle, keepDays, now = new Date()) {
  let removed = 0;
  let root;
  try { root = await handle.getDirectoryHandle(ROOT_FOLDER, { create: false }); } catch { return 0; }
  for await (const [name, entry] of root.entries()) {
    if (entry.kind === "directory" && isExpiredDay(name, keepDays, now)) {
      await root.removeEntry(name, { recursive: true });
      removed += 1;
    }
  }
  return removed;
}

export async function listDays(handle) {
  const out = [];
  let root;
  try { root = await handle.getDirectoryHandle(ROOT_FOLDER, { create: false }); } catch { return out; }
  for await (const [name, entry] of root.entries()) if (entry.kind === "directory" && DAY_RE.test(name)) out.push(name);
  return out.sort().reverse();
}

/** Clips and events of one day, newest first. */
export async function readDay(handle, day) {
  const dir = await dayDir(handle, day, false);
  const clips = [];
  let events = [];
  for await (const [name, entry] of dir.entries()) {
    if (entry.kind !== "file") continue;
    if (name.endsWith(".webm")) {
      const file = await entry.getFile();
      clips.push({ name, size: file.size, file });
    } else if (name === "events.jsonl") {
      const text = await (await entry.getFile()).text();
      events = parseEvents(text);
    }
  }
  clips.sort((a, b) => b.name.localeCompare(a.name));
  return { clips, events };
}

export function parseEvents(text) {
  return String(text || "").split("\n").map((line) => { try { return line.trim() ? JSON.parse(line) : null; } catch { return null; } }).filter(Boolean);
}
