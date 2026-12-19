// Group per-product profit rows (profit_by_product) by category or brand, using the shop's product list.
// Pure; numbers are the same figures the product table shows, only added up.

export function groupProfit(rows, products, by) {
  const list = Array.isArray(rows) ? rows : [];
  if (by !== "category" && by !== "brand") return list;
  const index = new Map((Array.isArray(products) ? products : []).map((p) => [p.id, p]));
  const groups = new Map();
  for (const r of list) {
    const p = index.get(r.product_id);
    const raw = by === "category" ? p?.category : p?.brand;
    const name = String(raw || "").trim() || (by === "category" ? "Uncategorised" : "No brand");
    const g = groups.get(name) || { key: `${by}:${name}`, name, products: 0, quantity: 0, revenue: 0, cogs: 0, gross_profit: 0 };
    g.products += 1;
    g.quantity += Number(r.quantity) || 0;
    g.revenue += Number(r.revenue) || 0;
    g.cogs += Number(r.cogs) || 0;
    g.gross_profit += Number(r.gross_profit) || 0;
    groups.set(name, g);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, revenue: round2(g.revenue), cogs: round2(g.cogs), gross_profit: round2(g.gross_profit), margin_pct: g.revenue ? round2((g.gross_profit / g.revenue) * 100) : 0 }))
    .sort((a, b) => b.gross_profit - a.gross_profit);
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}
