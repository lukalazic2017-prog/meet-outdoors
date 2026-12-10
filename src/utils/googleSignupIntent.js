// A short-lived preference for a single OAuth signup in this browser tab.
// This is UI intent, never authorization or evidence of legal consent.
const KEY = "meetoutdoors.googleSignupIntent.v1";
const TTL = 60 * 60 * 1000;

export function rememberGoogleSignupRole(role) {
  if (role !== "host" && role !== "user") return false;
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ role, at: Date.now() }));
    return true;
  } catch { return false; }
}

export function clearGoogleSignupRole() {
  try { window.sessionStorage.removeItem(KEY); } catch { /* storage unavailable */ }
}

export function readGoogleSignupRole() {
  try {
    const value = JSON.parse(window.sessionStorage.getItem(KEY) || "null");
    const age = Date.now() - value?.at;
    if (value && (value.role === "host" || value.role === "user") &&
        Number.isFinite(age) && age >= 0 && age < TTL) return value.role;
  } catch { /* invalid or unavailable */ }
  clearGoogleSignupRole();
  return null;
}
