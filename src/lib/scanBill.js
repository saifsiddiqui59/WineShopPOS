// Pure helpers for the floating "mini bill" shown while the POS camera scanner is open.
// Nothing here talks to the database or changes how a bill is priced or saved: it only
// reads the cart that POS.jsx already holds and formats it for a small on-screen chip.

// Holding one bottle in front of the camera must not add it again and again.
export const SAME_CODE_COOLDOWN_MS = 2500;
// Short pause after an accepted scan so the cashier can see the chip update.
export const NEXT_SCAN_DELAY_MS = 900;

const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

export function formatInr(value) {
  const n = Number(value);
  const safe = Number.isFinite(n) ? round2(n) : 0;
  const whole = Math.round(safe * 100) % 100 === 0;
  return `₹${safe.toLocaleString("en-IN", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

// cart rows look like { product: { id, name, price }, quantity, unitPrice? } (see POS.jsx).
// The total uses the same arithmetic as POS: sum(unitPrice * quantity) - discount, never below 0.
export function summarizeScanBill(cart, discount = 0) {
  const rows = Array.isArray(cart) ? cart : [];
  const lines = [];
  let subtotal = 0;
  for (const item of rows) {
    const qty = Number(item?.quantity);
    if (!Number.isFinite(qty) || qty <= 0) continue;
    const unit = Number(item?.unitPrice ?? item?.product?.price);
    const safeUnit = Number.isFinite(unit) ? unit : 0;
    subtotal += safeUnit * qty;
    lines.push({
      id: item?.product?.id ?? `line-${lines.length}`,
      name: String(item?.product?.name || "Item"),
      qty,
      unit: safeUnit,
      amount: round2(safeUnit * qty),
    });
  }
  const disc = Math.max(0, Number(discount) || 0);
  return {
    count: lines.reduce((sum, line) => sum + line.qty, 0),
    total: round2(Math.max(0, subtotal - disc)),
    discount: round2(Math.min(disc, subtotal)),
    lines,
  };
}

export function chipLabel(summary) {
  const count = Number(summary?.count) || 0;
  if (!count) return "No items yet";
  return `${count} ${count === 1 ? "item" : "items"}`;
}

// Decide whether a decoded barcode should be acted on in continuous mode.
// The window slides: a barcode that stays in view keeps being ignored until it has been
// out of view for `cooldown` ms. A different barcode is always accepted straight away.
export function decideScan(last, code, now, cooldown = SAME_CODE_COOLDOWN_MS) {
  const duplicate = Boolean(last) && last.code === code && now - last.at < cooldown;
  return { accept: !duplicate, next: { code, at: now } };
}

// Turns the result object returned by POS processBarcode() into one short line for the chip.
export function describeScanResult(result) {
  if (!result) return { ok: false, text: "Scan was not processed." };
  if (result.ok) return { ok: true, text: `${result.productName || "Item"} added` };
  if (result.status === "PRODUCT_NOT_FOUND") {
    return { ok: false, text: `Not found: ${result.barcode || "unknown barcode"}` };
  }
  if (result.status === "CHECKOUT_LOCKED") {
    return { ok: false, text: "Checkout is locked. Finish the current bill first." };
  }
  return {
    ok: false,
    text: `${result.productName || "Item"} not added. Check stock, price or open shift.`,
  };
}
