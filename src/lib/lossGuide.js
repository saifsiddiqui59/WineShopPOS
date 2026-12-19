// Plain-language meaning and next step for each Loss & Exceptions type. Unknown types get a safe default.
const GUIDE = {
  CASH_VARIANCE: {
    title: "Cash did not match at shift close",
    what: "The cash counted when the shift closed is different from the cash the system expected.",
    next: "Recount the drawer, check refunds and any cash expense that was not entered, then add a note to the shift.",
  },
  STOCK_ADJUSTMENT: {
    title: "Stock changed by hand",
    what: "Stock was increased or reduced manually, outside a sale or purchase.",
    next: "Check the reason given (breakage, count difference) and confirm it with the person who made it.",
  },
  STOCK_CORRECTION: {
    title: "Stock correction",
    what: "A stock count or correction changed the quantity on hand.",
    next: "Compare with the last physical count and confirm the bottles really are missing or found.",
  },
  VOID: {
    title: "Bill voided",
    what: "A completed bill was cancelled.",
    next: "Confirm with the cashier why it was voided and that the customer did not leave with the goods.",
  },
  SALE_VOID: { alias: "VOID" },
  RETURN: {
    title: "Refund or return",
    what: "Money was given back for returned goods.",
    next: "Check the bottles came back to stock and the refund matches the original bill.",
  },
  HIGH_DISCOUNT: {
    title: "Large discount",
    what: "A bill had an unusually large discount.",
    next: "Confirm who approved it and why.",
  },
  NEGATIVE_MARGIN: {
    title: "Sold below cost",
    what: "Something was sold for less than it cost to buy.",
    next: "Check the selling price and the purchase cost on the last invoice.",
  },
};

export function lossGuide(type) {
  const key = String(type || "").toUpperCase();
  let g = GUIDE[key];
  if (g?.alias) g = GUIDE[g.alias];
  if (g) return g;
  return {
    title: key ? key.replaceAll("_", " ").toLowerCase().replace(/^./, (c) => c.toUpperCase()) : "Exception",
    what: "Something unusual that may mean lost money or stock.",
    next: "Open it, check the details, and confirm with the person responsible.",
  };
}

export function severityRank(sev) {
  return { HIGH: 0, MEDIUM: 1, LOW: 2 }[String(sev || "").toUpperCase()] ?? 3;
}
