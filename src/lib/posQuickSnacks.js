export const SNACK_PRICES = Object.freeze([10, 15]);
export function snackProductName(price) { return "Snacks ₹" + price; }
export function isQuickSnack(product) {
  return Boolean(product && SNACK_PRICES.some(price => product.sku === "WSP-SNACK-" + price));
}
export function resolveSnackProduct(products, price) {
  if (!SNACK_PRICES.includes(price)) return { status: "INVALID", product: null };
  const matches=(Array.isArray(products)?products:[]).filter(product=>product?.sku==="WSP-SNACK-"+price);
  if (matches.length!==1) return {status:matches.length?"AMBIGUOUS":"MISSING",product:null};
  const product=matches[0];
  if(!product.active||!product.id||Number(product.price)!==price||product.name!==snackProductName(price))return {status:"INVALID",product:null};
  return {status:"READY",product};
}

// Quick-add buttons on the billing screen and on the floating bill: ₹5, ₹10, ₹15 and ₹20.
// Each button bills a REAL stocked product, so stock, FIFO cost and profit behave exactly
// like bottles. The product is found by a word in its name ("snack" or "cigarette") plus its
// exact selling price, e.g. "Snacks" at 5, "Cigarette Small" at 20. Two matches at one price
// = the button refuses to guess. With no such product the button does not work: the old
// zero-stock "Snacks" rows are never billed by these buttons.
export const QUICK_KEYWORDS = Object.freeze(["snack", "cigarette"]);
export const QUICK_BUTTONS = Object.freeze(
  [5, 10, 15, 20].map((price) => Object.freeze({ price, keywords: QUICK_KEYWORDS, keyword: "Snacks or Cigarette", label: "item" })),
);

// stockProducts: normal products (system snack rows already excluded, and ignored here anyway).
export function resolveQuickButton(stockProducts, button) {
  const words = (Array.isArray(button?.keywords) ? button.keywords : [button?.keyword])
    .map((word) => String(word || "").trim().toLowerCase())
    .filter(Boolean);
  const price = Number(button?.price);
  const matches = (Array.isArray(stockProducts) ? stockProducts : []).filter((product) => {
    if (!product?.id || product.active === false || isQuickSnack(product)) return false;
    if (Number(product.price) !== price) return false;
    const name = String(product.name || "").toLowerCase();
    return words.some((word) => name.includes(word));
  });
  if (matches.length === 1) return { status: "READY", product: matches[0], matches: 1 };
  if (matches.length > 1) return { status: "AMBIGUOUS", product: null, matches: matches.length };
  return { status: "MISSING", product: null, matches: 0 };
}

// Everything one button needs to draw itself. Pure, so it can be tested without React.
// low = stock at or under the product's minimum stock.
export function quickButtonView(stockProducts, button, getStock) {
  const resolved = resolveQuickButton(stockProducts, button);
  const ready = resolved.status === "READY" && Boolean(resolved.product);
  const stock = ready && typeof getStock === "function" ? Number(getStock(resolved.product.id)) || 0 : null;
  const low = ready && stock !== null && stock <= Number(resolved.product.minimumStock || 0);
  return { ...button, ...resolved, stock, low };
}
