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
