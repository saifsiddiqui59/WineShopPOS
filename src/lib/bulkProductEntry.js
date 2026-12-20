export const OPTIONAL_COLUMNS = [
  ["source", "Source"], ["brand", "Brand"], ["category", "Category"],
  ["abv", "ABV %"], ["purchase", "Purchase Price"], ["mrp", "MRP"],
  ["selling", "Selling Price"], ["minimum", "Low-stock alert at"],
];
export const COLUMN_KEY = "wsp_bulk_product_columns_v1";
export function readColumns(storage) {
  try {
    const value = JSON.parse(storage.getItem(COLUMN_KEY) || "null");
    if (Array.isArray(value)) return OPTIONAL_COLUMNS.map(([key]) => key).filter(key => value.includes(key));
  } catch { /* Preferences are optional. */ }
  return OPTIONAL_COLUMNS.map(([key]) => key);
}
const norm = value => String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
const barcode = value => String(value ?? "").trim();
const size = value => Number(value) || 0;
const nameOf = row => norm(row.productName ?? row.product_name ?? row.name);
const sizeOf = row => size(row.sizeMl ?? row.size_ml);
export function isEnteredRow(row) {
  return Boolean(norm(row.productName) || barcode(row.barcode) || norm(row.brand) ||
    row.categoryId || size(row.sizeMl) || String(row.alcoholPercentage ?? "").trim() ||
    Number(row.purchasePrice) || Number(row.mrp) || Number(row.sellingPrice) ||
    Number(row.minimumStock) !== 5 || Number(row.unitsPerCase) !== 12 ||
    norm(row.subcategory) || row.source === "OCR");
}
export function inspectBulkRows(rows, products) {
  const entered = rows.map((row,index) => ({row,index})).filter(({row}) => isEnteredRow(row));
  const seen = [];
  return entered.map(({row,index}) => {
    const code = barcode(row.barcode), name = nameOf(row), ml = sizeOf(row);
    const sameIdentity = other => Boolean(name && ml > 0 && nameOf(other) === name && sizeOf(other) === ml);
    const matches = products.filter(p => (code && barcode(p.barcode) === code) || sameIdentity(p));
    const earlier = seen.find(x => (code && barcode(x.row.barcode) === code) || sameIdentity(x.row));
    seen.push({row,index});
    if (matches.length) return {row,index,kind: matches.length === 1 ? "EXISTING" : "CONFLICT", matches};
    if (earlier) return {row,index,kind:"REPEATED",previous:earlier.index};
    return {row,index,kind:"NEW"};
  });
}
