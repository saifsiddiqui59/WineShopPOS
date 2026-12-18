export const SNACK_PRICES = Object.freeze([5, 10, 15]);

// Fixed-price shortcuts deliberately resolve only designated Product Master
// entries. Never charge an arbitrary product merely because its price matches.
export function snackProductName(price) {
  return "Snacks ₹" + price;
}

export function resolveSnackProduct(products, price) {
  if (!SNACK_PRICES.includes(price)) return { status: "INVALID", product: null };
  const aliases = new Set(["snack", "snacks"].flatMap(name => [
    name + " " + price, name + " ₹" + price, name + " rs " + price, name + " rs" + price
  ]));
  const named = (Array.isArray(products) ? products : []).filter(product =>
    product && aliases.has(String(product.name || "").trim().toLowerCase().replace(/\s+/g, " "))
  );
  const active = named.filter(product => product.active === true);
  if (!active.length) return { status: named.length ? "INACTIVE" : "MISSING", product: null };
  if (active.length !== 1) return { status: "AMBIGUOUS", product: null };
  const product = active[0];
  if (!product.id || Number(product.price) !== price) return { status: "PRICE_MISMATCH", product: null };
  return { status: "READY", product };
}
