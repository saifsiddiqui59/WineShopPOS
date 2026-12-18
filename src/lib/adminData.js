// Do not present unavailable shop data as a confirmed zero count.
export function loadedCount(value) {
  return Array.isArray(value) ? value.length : "Not loaded";
}

// A malformed response is an error, not evidence that the shop has no users.
export function requireUserList(response) {
  if (!Array.isArray(response?.users) || response.users.some(row => !row || typeof row !== "object" || !row.id)) {
    throw new Error("Unable to load shop users: unexpected server response. Please retry.");
  }
  return response.users;
}

 // Display safe actionable errors returned in a FunctionsHttpError response.
 // Do not render arbitrary SQL, internal exceptions, or other sensitive details.
export async function shopUserErrorMessage(error, data) {
  let payload = data;
  if (error?.context && typeof error.context.json === "function") {
    try { payload = await error.context.json(); } catch { /* use safe fallback */ }
  }
  const message = typeof payload?.message === "string" ? payload.message.trim() : "";
  if (/^Shop user limit reached \(\d{1,9}\)$/.test(message)) {
    return message + ". Contact your shop administrator to increase capacity.";
  }
  const allowed = [
    "Name, email and password (8+ chars) are required",
    "Shop Admin can create only MANAGER or CASHIER",
    "Role must be MANAGER or CASHIER",
    "Shop ADMIN role is platform controlled",
    "Shop ADMIN is platform controlled",
    "User not found", "Account disabled", "Admin role required",
    "Invalid session", "SHOP_ACCESS_DISABLED"
  ];
  if (allowed.includes(message)) {
    if (message === "Invalid session") return "Your session has expired. Sign in again.";
    if (message === "SHOP_ACCESS_DISABLED") return "Shop access is disabled. Check your subscription.";
    return message;
  }
  if (/^(?:A user with this email address has already been registered|User already registered)\.?$/i.test(message)) return "An account with this email already exists.";
  if (/^Password should be at least \d{1,3} characters\.?$/i.test(message)) return message;
  if (error?.context?.status === 401) return "Your session has expired. Sign in again.";
  if (error?.context?.status === 403) return "You do not have permission to manage shop users.";
  return "Unable to complete the user management request. Please retry or contact support.";
}
