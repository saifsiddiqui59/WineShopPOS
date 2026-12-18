// Pure helpers for the SaaS owner's per-shop infrastructure cost screen. No network or DOM access here.
export const INFRA_COST_CATEGORIES = [
  { value: "DATABASE", label: "Database (Supabase)" },
  { value: "HOSTING", label: "Hosting (Azure)" },
  { value: "OCR", label: "Invoice OCR" },
  { value: "AI", label: "AI model usage" },
  { value: "STORAGE", label: "File storage" },
  { value: "DOMAIN_EMAIL", label: "Domain and email" },
  { value: "SUPPORT", label: "Support" },
  { value: "OTHER", label: "Other" },
];

export const ALLOCATION_BASES = [
  { value: "EQUAL", label: "Split equally between shops" },
  { value: "SALES", label: "By number of bills" },
  { value: "AI_REQUESTS", label: "By AI requests" },
  { value: "INVOICE_SCANS", label: "By invoice scans" },
];

const cents = (value) => Math.round(Number(value || 0) * 100);

export function monthStartFromInput(value) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(value || "")) ? `${value}-01` : "";
}

export function validateInfraCostForm(form, currentMonthInput) {
  const month = String(form?.month || "");
  if (!monthStartFromInput(month)) return "Choose the month the cost belongs to.";
  if (currentMonthInput && month > currentMonthInput) return "The cost month cannot be in the future.";
  const amount = Number(form?.amount);
  if (!Number.isFinite(amount) || amount <= 0) return "Enter an amount greater than zero.";
  if (Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6) return "Use at most two decimal places.";
  if (!INFRA_COST_CATEGORIES.some((c) => c.value === form?.category)) return "Choose a category.";
  if (!form?.shopId && !ALLOCATION_BASES.some((b) => b.value === form?.basis)) return "Choose how the shared cost is split.";
  return "";
}

export function summarizeShopCosts(rows) {
  const list = Array.isArray(rows) ? rows : [];
  let revenue = 0, direct = 0, shared = 0, total = 0, lossShops = 0;
  for (const row of list) {
    revenue += cents(row.plan_revenue);
    direct += cents(row.direct_cost);
    shared += cents(row.shared_cost);
    total += cents(row.total_cost);
    if (cents(row.margin) < 0) lossShops += 1;
  }
  return {
    shops: list.length,
    revenue: revenue / 100,
    directCost: direct / 100,
    sharedCost: shared / 100,
    totalCost: total / 100,
    margin: (revenue - total) / 100,
    marginPct: revenue > 0 ? Math.round(((revenue - total) / revenue) * 10000) / 100 : null,
    lossShops,
  };
}
