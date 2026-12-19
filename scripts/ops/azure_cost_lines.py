"""Turn an Azure Cost Management query result into WineShopPOS infrastructure cost lines.

Only the `wineshoppos` resource group counts (the subscription also holds other projects).
Each line says how the cost is split across shops by real usage:
  AI assistant app + its storage       -> AI,      AI_REQUESTS
  invoice scanner apps + their storage -> OCR,     INVOICE_SCANS
  website storage + bandwidth          -> HOSTING, SALES
  dev / QA resources                   -> OTHER,   EQUAL  (labelled Dev/QA, not shop usage)
  anything else in the group           -> OTHER,   EQUAL  (labelled unclassified)
Usage: azure_cost_lines.py <cost.json>  -> prints {"lines": [...]} (never printed in CI logs).
"""
import json
import re
import sys

GROUP = "wineshoppos"


def classify(service, name):
    n = name.lower()
    if re.search(r"dev|qa|juhcypzo", n):
        return "OTHER", "EQUAL", "Azure Dev/QA"
    if n.startswith("wineshoppos-ai") or n.startswith("wspaifn"):
        return "AI", "AI_REQUESTS", "Azure AI assistant"
    if "invoice" in n or n.startswith("wspinv") or n.startswith("wspv3"):
        return "OCR", "INVOICE_SCANS", "Azure invoice scanner"
    if n == GROUP:
        return "HOSTING", "SALES", "Azure website hosting"
    return "OTHER", "EQUAL", "Azure unclassified"


def lines_from(result):
    cols = [c["name"] for c in result["properties"]["columns"]]
    idx = {c: cols.index(c) for c in ("Cost", "ServiceName", "ResourceGroupName", "ResourceId")}
    totals = {}
    for row in result["properties"]["rows"]:
        if str(row[idx["ResourceGroupName"]] or "").lower() != GROUP:
            continue
        cost = float(row[idx["Cost"]] or 0)
        service = str(row[idx["ServiceName"]] or "Azure")
        name = str(row[idx["ResourceId"]] or "").rsplit("/", 1)[-1] or GROUP
        category, basis, label = classify(service, name)
        key = re.sub(r"[^A-Za-z0-9:._-]", "-", f"{category}:{service}:{name}")[:180]
        item = totals.setdefault(key, {"key": key, "category": category, "basis": basis,
                                       "amount": 0.0, "description": f"{label} - {service} ({name})"})
        item["amount"] += cost
    return [dict(v, amount=round(v["amount"], 2)) for v in totals.values() if round(v["amount"], 2) > 0]


if __name__ == "__main__":
    print(json.dumps({"lines": lines_from(json.load(open(sys.argv[1])))}))
