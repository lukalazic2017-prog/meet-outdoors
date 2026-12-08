// This is a short-lived navigation hint only, never an authorization token.
const key = "meetoutdoors.adminLinkRequestedAt";
const maxAge = 60 * 60 * 1000;

export function markAdminLinkRequested() {
  try { localStorage.setItem(key, String(Date.now())); } catch { /* Storage may be unavailable. */ }
}
export function clearAdminLinkRequest() {
  try { localStorage.removeItem(key); } catch { /* Storage may be unavailable. */ }
}
export function hasAdminLinkRequest() {
  try {
    const created = Number(localStorage.getItem(key));
    const age = Date.now() - created;
    return created > 0 && age >= 0 && age < maxAge;
  } catch { return false; }
}
