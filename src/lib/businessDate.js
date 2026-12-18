const INDIA_TIME_ZONE = "Asia/Kolkata";

function parts(date = new Date()) {
  const values = {};
  for (const part of new Intl.DateTimeFormat("en-GB", {
    timeZone: INDIA_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date)) {
    if (part.type !== "literal") values[part.type] = part.value;
  }
  return values;
}

export function indiaDateKey(date = new Date()) {
  const p = parts(date);
  return `${p.year}-${p.month}-${p.day}`;
}

export function indiaMonthStartKey(date = new Date()) {
  const p = parts(date);
  return `${p.year}-${p.month}-01`;
}

export const PERIOD_PRESETS = [
  { id: "TODAY", label: "Today" },
  { id: "YESTERDAY", label: "Yesterday" },
  { id: "D7", label: "7D" },
  { id: "D30", label: "30D" },
  { id: "MTD", label: "MTD" },
  { id: "CUSTOM", label: "Custom" },
];

export function shiftDateKey(key, days) {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + Number(days || 0));
  return date.toISOString().slice(0, 10);
}

export function indiaPeriodRange(preset = "TODAY", current = {}) {
  const today = indiaDateKey();

  switch (preset) {
    case "YESTERDAY": {
      const day = shiftDateKey(today, -1);
      return { from: day, to: day };
    }
    case "D7":
      return { from: shiftDateKey(today, -6), to: today };
    case "D30":
      return { from: shiftDateKey(today, -29), to: today };
    case "MTD":
      return { from: indiaMonthStartKey(), to: today };
    case "CUSTOM":
      return {
        from: current.from || today,
        to: current.to || today,
      };
    case "TODAY":
    default:
      return { from: today, to: today };
  }
}

export function indiaPeriodLabel(preset, from, to) {
  switch (preset) {
    case "TODAY": return "Today";
    case "YESTERDAY": return "Yesterday";
    case "D7": return "Last 7 Days";
    case "D30": return "Last 30 Days";
    case "MTD": return "Month to Date";
    default:
      return from === to ? String(from || "") : `${from || ""} → ${to || ""}`;
  }
}

// The period to compare against: for month-to-date, the same days of the previous month; otherwise the
// same number of days immediately before. Returns { from, to, label }.
export function previousPeriod(preset, from, to) {
  if (!from || !to) return null;
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;
  if (!(days > 0)) return null;
  if (preset === "MTD") {
    const [y, m] = from.split("-").map(Number);
    const prevStart = new Date(Date.UTC(m === 1 ? y - 1 : y, m === 1 ? 11 : m - 2, 1));
    const prevMonthEnd = new Date(Date.UTC(y, m - 1, 0));
    const start = prevStart.toISOString().slice(0, 10);
    const end = shiftDateKey(start, days - 1);
    const lastDay = prevMonthEnd.toISOString().slice(0, 10);
    return { from: start, to: end > lastDay ? lastDay : end, label: "same days last month" };
  }
  const prevTo = shiftDateKey(from, -1);
  const label = preset === "TODAY" ? "yesterday" : preset === "YESTERDAY" ? "day before" : `previous ${days} days`;
  return { from: shiftDateKey(prevTo, -(days - 1)), to: prevTo, label };
}

// Percentage change for a card. null when there is nothing fair to compare (previous was zero).
export function percentChange(current, previous) {
  const c = Number(current) || 0;
  const p = Number(previous) || 0;
  if (p === 0) return null;
  return Math.round(((c - p) / Math.abs(p)) * 1000) / 10;
}
