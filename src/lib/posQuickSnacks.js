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
