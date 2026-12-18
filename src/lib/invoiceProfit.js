// Pure helpers for the owner invoice-wise profit report (F02). No network or DOM access here.
export const INVOICE_PROFIT_PAGE_SIZE = 500;
const MAX_PAGES = 20;

const cents = (value) => Math.round(Number(value || 0) * 100);
const fromCents = (value) => value / 100;

export function summarizeInvoiceProfit(rows) {
  const list = Array.isArray(rows) ? rows : [];
  let selling = 0, discount = 0, returns = 0, revenue = 0, cogs = 0, profit = 0, loss = 0;
  for (const row of list) {
    selling += cents(row.selling_value);
    discount += cents(row.invoice_discount);
    returns += cents(row.returns_value);
    revenue += cents(row.net_revenue);
    cogs += cents(row.net_cogs);
    profit += cents(row.gross_profit);
    if (cents(row.gross_profit) < 0) loss += 1;
  }
  return {
    invoices: list.length,
    sellingValue: fromCents(selling),
    invoiceDiscount: fromCents(discount),
    returnsValue: fromCents(returns),
    netRevenue: fromCents(revenue),
    netCogs: fromCents(cogs),
    grossProfit: fromCents(profit),
    marginPct: revenue !== 0 ? Math.round((profit / revenue) * 10000) / 100 : 0,
    lossInvoices: loss,
  };
}

function csvCell(value) {
  let text = String(value ?? "");
  // Stop spreadsheet apps from running a cell that starts like a formula.
  if (/^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export const INVOICE_PROFIT_CSV_HEADERS = [
  "Invoice", "Date", "Lines", "Units", "Selling value", "Bill discount", "Net value",
  "Returns", "Net revenue", "COGS", "Returned COGS", "Net COGS", "Gross profit", "Margin %",
];

export function invoiceProfitCsv(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const lines = list.map((r) => [
    r.invoice_number, r.sale_date, r.line_count, r.units, r.selling_value, r.invoice_discount, r.net_value,
    r.returns_value, r.net_revenue, r.cogs, r.returns_cogs, r.net_cogs, r.gross_profit, r.margin_pct,
  ].map(csvCell).join(","));
  // The BOM lets Excel open the UTF-8 file with the right characters.
  return `\uFEFF${[INVOICE_PROFIT_CSV_HEADERS.join(","), ...lines].join("\r\n")}\r\n`;
}

export async function fetchAllInvoiceProfit(rpc, params, pageSize = INVOICE_PROFIT_PAGE_SIZE) {
  const rows = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const { data, error } = await rpc("invoice_profit_report_v1", { ...params, p_limit: pageSize, p_offset: page * pageSize });
    if (error) throw error;
    const batch = Array.isArray(data) ? data : [];
    rows.push(...batch);
    if (batch.length < pageSize) return { rows, truncated: false };
  }
  return { rows, truncated: true };
}
