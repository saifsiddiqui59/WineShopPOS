// Helpers for the Maharashtra FL/BR-II excise stock register page. Pure, no network.

export function registerTotals(rows) {
  const t = { opening: 0, receipts: 0, sales: 0, other: 0, closing: 0, salesLitres: 0, closingLitres: 0 };
  for (const r of Array.isArray(rows) ? rows : []) {
    t.opening += Number(r.opening) || 0;
    t.receipts += Number(r.receipts) || 0;
    t.sales += Number(r.sales) || 0;
    t.other += Number(r.other) || 0;
    t.closing += Number(r.closing) || 0;
    t.salesLitres += Number(r.sales_bulk_litres) || 0;
    t.closingLitres += Number(r.closing_bulk_litres) || 0;
  }
  t.salesLitres = Math.round(t.salesLitres * 1000) / 1000;
  t.closingLitres = Math.round(t.closingLitres * 1000) / 1000;
  return t;
}

const csvCell = (v) => {
  const s = String(v ?? "");
  // Neutralise spreadsheet formulas and quote when needed.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function registerCsv(rows, daily) {
  const head = [...(daily ? ["Date"] : []), "Brand", "Product", "Size (ml)", "Opening (bottles)", "Receipts", "Sales", "Other", "Closing (bottles)", "Receipt TP / invoice", "Sales (bulk L)", "Closing (bulk L)"];
  const body = (Array.isArray(rows) ? rows : []).map((r) => [
    ...(daily ? [r.business_date] : []), r.brand, r.product_name, r.size_ml, r.opening, r.receipts, r.sales, r.other, r.closing, r.receipt_refs, r.sales_bulk_litres, r.closing_bulk_litres,
  ]);
  return [head, ...body].map((line) => line.map(csvCell).join(",")).join("\r\n");
}
