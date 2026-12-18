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
// selling price, e.g. "Snacks" at 10, "Cigarette Small" at 20. With no such product the button
// does not work: the old zero-stock "Snacks" rows are never billed by these buttons.
export const QUICK_BUTTONS = Object.freeze([
  Object.freeze({ price: 10, keyword: "snack", label: "Snacks" }),
  Object.freeze({ price: 15, keyword: "snack", label: "Snacks" }),
  Object.freeze({ price: 20, keyword: "cigarette", label: "Cigarette" }),
  Object.freeze({ price: 30, keyword: "cigarette", label: "Cigarette" }),
]);

// stockProducts: normal products (system snack rows already excluded, and ignored here anyway).
export function resolveQuickButton(stockProducts, button) {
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
