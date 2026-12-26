// Rings up N bills through the real DEV sell page (scan -> payment -> Complete Sale -> New Sale)
// and records the data transferred. DEV only: any PROD request is blocked and fails the run.
// Usage: UAT_EMAIL=.. UAT_PASSWORD=.. node scripts/testing/bill-load-test.mjs [bills] [outDir] [firstBillNumber]
import { createRequire } from "node:module";
import fs from "node:fs";
let chromium;
try { ({ chromium } = await import("@playwright/test")); }
catch { ({ chromium } = createRequire(import.meta.url)("playwright")); }

const BASE = "https://wspv5qa3a5e8018.z29.web.core.windows.net";
const DEV = "juhcypzoacauzmtzqnwd", PROD = "uiurgplnsgmawvxhjzzp", PROD_HOST = "wineshoppos.z29.web.core.windows.net";
const BILLS = Number(process.argv[2] || 1), OUT = process.argv[3] || "bill-load-out", START = Number(process.argv[4] || 1);
const { UAT_EMAIL, UAT_PASSWORD } = process.env;
if (!UAT_EMAIL || !UAT_PASSWORD) throw new Error("UAT_EMAIL / UAT_PASSWORD are not set.");
if (!Number.isInteger(BILLS) || BILLS < 1) throw new Error("Bill count must be a whole number.");
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
const report = { startedAt: new Date().toISOString(), target: BILLS, done: 0, units: 0, total: 0, prodRequests: 0, httpErrors: {}, traffic: {}, bills: [] };
const save = () => fs.writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 1));

await page.route("**/*", (route) => {
  const url = route.request().url();
  if (url.includes(PROD) || url.includes(PROD_HOST)) { report.prodRequests++; return route.abort(); }
  return route.continue();
});
const cdp = await page.context().newCDPSession(page);
await cdp.send("Network.enable");
const urls = new Map();
let phase = "load";
const key = (url) => { const u = new URL(url); return u.hostname.includes(DEV) ? `supabase ${u.pathname}` : u.hostname; };
cdp.on("Network.requestWillBeSent", (e) => urls.set(e.requestId, { url: e.request.url, method: e.request.method }));
cdp.on("Network.responseReceived", (e) => {
  if (e.response.status >= 400) { const k = `${e.response.status} ${key(e.response.url)}`; report.httpErrors[k] = (report.httpErrors[k] || 0) + 1; }
});
cdp.on("Network.loadingFinished", (e) => {
  const r = urls.get(e.requestId); urls.delete(e.requestId);
  if (!r || !r.url.startsWith("http")) return;
  const row = ((report.traffic[phase] ||= {})[`${r.method} ${key(r.url)}`] ||= { requests: 0, bytes: 0 });
  row.requests++; row.bytes += e.encodedDataLength;
});
cdp.on("Network.webSocketFrameReceived", (e) => {
  const row = ((report.traffic[phase] ||= {})["realtime frames"] ||= { requests: 0, bytes: 0 });
  row.requests++; row.bytes += e.response.payloadData.length;
});

try {
  await page.goto(`${BASE}/#/login`);
  await page.locator('input[type="email"]').fill(UAT_EMAIL);
  await page.locator('input[type="password"]').fill(UAT_PASSWORD);
  const products = page.waitForResponse((r) => r.url().includes(DEV) && r.url().includes("/rpc/get_products") && r.ok(), { timeout: 60000 });
  await page.locator("form.auth-card button.primary-button").click();
  // Right after login the database can briefly reject the new token ("JWT issued at future").
  // The app then shows a Retry button; press it like a cashier would, and count it.
  const signedIn = (async () => {
    const retry = page.getByRole("button", { name: "Retry", exact: true });
    for (let i = 0; i < 5; i++) {
      if (await Promise.race([products.then(() => true, () => true), retry.waitFor({ timeout: 60000 }).then(() => false, () => true)])) return;
      report.loginRetries = (report.loginRetries || 0) + 1;
      await page.waitForTimeout(2000);
      await retry.click();
      await page.waitForTimeout(1000);
    }
  })();
  signedIn.catch(() => {});
  // Fail fast with the app's own reason when the account is blocked (ended trial, inactive shop).
  products.catch(() => {});
  const blocked = page.getByText(/trial expired|subscription inactive/i).first();
  if (await Promise.race([products.then(() => false), blocked.waitFor({ timeout: 60000 }).then(() => true, () => false)])) throw new Error("The app blocked this login: trial ended or access paused.");
  await signedIn;
  const catalog = await (await products).json();
  const stock = await page.waitForResponse((r) => r.url().includes("/rest/v1/inventory") && r.ok(), { timeout: 15000 }).then((r) => r.json()).catch(() => null);
  await page.goto(`${BASE}/#/pos`);
  await page.getByRole("heading", { name: "Fast POS Billing" }).waitFor({ timeout: 30000 });
  const dialog = page.getByRole("dialog", { name: "Start your shift before making any bill" });
  // The dialog covers the page until the shift check finishes; wait for its real state.
  await page.getByText("Checking your current shift...").waitFor({ state: "hidden", timeout: 30000 });
  if (await dialog.isVisible()) {
    await page.screenshot({ path: `${OUT}/00-start-shift.jpg`, type: "jpeg", quality: 70 });
    await dialog.getByLabel("Opening Cash").fill("0");
    await dialog.getByRole("button", { name: "Start Shift" }).click();
    await dialog.waitFor({ state: "hidden", timeout: 30000 });
  } else if (process.env.CONTINUE_OPEN_SHIFT !== "1") {
    // Set only after checking that the open shift was started by this test.
    throw new Error("A shift is already open on this login; not adopting it.");
  }

  const left = new Map((stock || []).map((s) => [s.product_id, Number(s.quantity) - Number(s.reserved_quantity || 0)]));
  const sellable = catalog.filter((p) => p.active !== false && p.barcode && Number(p.selling_price ?? p.price) > 0)
    .map((p) => ({ id: p.id ?? p.product_id, name: p.product_name ?? p.name, barcode: String(p.barcode) }));
  report.sellable = sellable.length;
  let cursor = START * 7;
  const next = () => {
    for (let i = 0; i < sellable.length; i++) {
      const p = sellable[cursor++ % sellable.length];
      if (!stock || (left.get(p.id) || 0) > 0) { left.set(p.id, (left.get(p.id) || 0) - 1); return p; }
    }
    throw new Error("No stock left to sell.");
  };

  phase = "bills";
  for (let n = START; n < START + BILLS; n++) {
    const t0 = Date.now(), units = 1 + (n % 3 === 0) + (n % 10 === 0);
    for (let u = 1; u <= units; u++) {
      const p = next();
      await page.keyboard.type(p.barcode, { delay: 12 });
      await page.keyboard.press("Enter");
      await page.locator(".pos-v5h-cart-header > strong").filter({ hasText: new RegExp(`^${u} item`) }).waitFor({ timeout: 10000 });
    }
    const method = ["CASH", "UPI", "CASH", "UPI", "CARD"][n % 5];
    await page.getByRole("button", { name: method, exact: true }).first().click();
    if (method !== "CASH") await page.getByLabel("Payment Reference").fill(`LOADTEST-${n}`);
    const complete = page.getByRole("button", { name: /^Complete Sale/ }).first();
    const amount = Number((await complete.innerText()).replace(/[^\d.]/g, ""));
    if (n === START || n % 100 === 0) await page.screenshot({ path: `${OUT}/bill-${String(n).padStart(4, "0")}-cart.jpg`, type: "jpeg", quality: 70 });
    await complete.click();
    await page.getByRole("heading", { name: /SALE COMPLETED/ }).waitFor({ timeout: 45000 });
    if (n === START || n % 100 === 0) await page.screenshot({ path: `${OUT}/bill-${String(n).padStart(4, "0")}-receipt.jpg`, type: "jpeg", quality: 70 });
    await page.getByRole("button", { name: "New Sale", exact: true }).first().click();
    await page.locator(".pos-v5h-cart-empty").waitFor({ timeout: 10000 });
    report.done++; report.units += units; report.total += amount;
    report.bills.push([n, units, method, amount, Date.now() - t0]);
    if (n === START || n % 25 === 0) { save(); console.log(`bill ${n} (${report.done}/${BILLS}) total ${report.total} last ${Date.now() - t0}ms`); }
  }
  await page.waitForTimeout(5000);
  // Past bills as the app holds them: read them from the backup file an owner downloads in Settings.
  phase = "backup";
  await page.goto(`${BASE}/#/admin/settings`);
  await page.reload();
  const button = page.getByRole("button", { name: "Export JSON Snapshot" });
  await button.waitFor({ timeout: 30000 });
  await page.waitForTimeout(8000);
  const download = page.waitForEvent("download");
  await button.click();
  const { data } = JSON.parse(fs.readFileSync(await (await download).path(), "utf8"));
  report.backup = { bills: data.sales.length, withItems: data.sales.filter((r) => r.items.length).length, withPayment: data.sales.filter((r) => r.paymentMethod).length };
  console.log(`backup: ${JSON.stringify(report.backup)}`);
  if (report.prodRequests) throw new Error(`${report.prodRequests} request(s) to PROD were attempted and blocked.`);
} catch (error) {
  report.error = String(error?.message || error).replaceAll(UAT_EMAIL, "[email]").replaceAll(UAT_PASSWORD, "[password]");
  const field = page.locator('input[type="email"]');
  if (!(await field.count())) await page.screenshot({ path: `${OUT}/error.jpg`, type: "jpeg", quality: 70 }).catch(() => {});
  process.exitCode = 1;
} finally {
  report.finishedAt = new Date().toISOString(); save();
  console.log(report.error || `done: ${report.done} bills, ${report.units} units, Rs ${report.total}`);
  await browser.close();
}
