// Billing → Vision bridge. The POS calls notifySaleConfirmed() once a sale is confirmed by
// the server; vision features (clip recorder, no-bill alert) listen. It can never throw
// into checkout.
export const SALE_CONFIRMED_EVENT = "wineshop:sale-confirmed";
// Vision → Billing: { productId, respond(ok) } asks the POS to add a product the cashier picked.
export const PHOTO_PICK_EVENT = "wineshop:vision-photo-pick";
const recent = [];

export function notifySaleConfirmed(saleId, receipt) {
  try {
    const detail = {
      saleId: String(saleId || ""),
      at: Date.now(),
      items: (receipt?.items || []).slice(0, 100).map((i) => ({
        productId: i.productId || null,
        productName: String(i.productName || "").slice(0, 120),
        barcode: String(i.barcode || "").slice(0, 40),
        quantity: Number(i.quantity) || 0,
      })),
    };
    recent.push(detail.at);
    while (recent.length > 200) recent.shift();
    window.dispatchEvent(new CustomEvent(SALE_CONFIRMED_EVENT, { detail }));
  } catch {
    /* vision is optional; billing must never be affected */
  }
}

/** Times (ms) of sales confirmed on this PC since the page loaded. */
export function recentSaleTimes() {
  return recent.slice();
}
