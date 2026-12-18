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

// Quick-add buttons on the billing screen (same place the 10/15 snack buttons always were).
// 20 and 30 are new. Each button bills a REAL stocked product, so stock, FIFO cost and profit
// behave exactly like bottles. The product is found by a word in its name plus its exact
// selling price, e.g. "Snacks" at 10, "Cigarette Small" at 20.
export const QUICK_BUTTONS = Object.freeze([
  Object.freeze({ price: 10, keyword: "snack", label: "Snacks" }),
  Object.freeze({ price: 15, keyword: "snack", label: "Snacks" }),
  Object.freeze({ price: 20, keyword: "cigarette", label: "Cigarette" }),
  Object.freeze({ price: 30, keyword: "cigarette", label: "Cigarette" }),
]);

// stockProducts: normal products (system snack rows already excluded).
// legacySnackProducts: the old zero-stock "Snacks ₹10/₹15" rows, used only as a fallback for
// 10 and 15 until a real product exists, so billing keeps working in the meantime.
export function resolveQuickButton(stockProducts, legacySnackProducts, button) {
  const keyword = String(button?.keyword || "").toLowerCase();
  const price = Number(button?.price);
  const matches = (Array.isArray(stockProducts) ? stockProducts : []).filter(
    (product) =>
      product?.id &&
      product.active !== false &&
      !isQuickSnack(product) &&
      Number(product.price) === price &&
      keyword !== "" &&
      String(product.name || "").toLowerCase().includes(keyword),
  );
  if (matches.length === 1) return { status: "READY", source: "STOCK", product: matches[0], matches: 1 };
  if (matches.length > 1) return { status: "AMBIGUOUS", source: null, product: null, matches: matches.length };
  if (SNACK_PRICES.includes(price)) {
    const legacy = resolveSnackProduct(legacySnackProducts, price);
    if (legacy.status === "READY") return { status: "READY", source: "LEGACY", product: legacy.product, matches: 0 };
  }
  return { status: "MISSING", source: null, product: null, matches: 0 };
}

// Everything one button needs to draw itself. Pure, so it can be tested without React.
// stock is only looked up for a real (stocked) product; low = at or under its minimum stock.
export function quickButtonView(stockProducts, legacySnackProducts, button, getStock) {
  const resolved = resolveQuickButton(stockProducts, legacySnackProducts, button);
  const stocked = resolved.status === "READY" && resolved.source === "STOCK" && Boolean(resolved.product);
  const stock = stocked && typeof getStock === "function" ? Number(getStock(resolved.product.id)) || 0 : null;
  const low = stocked && stock !== null && stock <= Number(resolved.product.minimumStock || 0);
  return { ...button, ...resolved, stock, low };
}
