// Memory-only cache for explicitly public catalogue snapshots.
// Never use for authenticated profile data, bookings, availability or checkout.
export const PUBLIC_CACHE_FRESH_MS = 20000;
export const PUBLIC_CACHE_MAX_MS = 45000;
const allowed = new Set(["home", "hosts", "stays"]);
const entries = new Map();

export function readPublicSnapshot(key, now = Date.now()) {
  const entry = entries.get(key);
  if (!entry) return null;
  const age = now - entry.savedAt;
  if (age < 0 || age >= PUBLIC_CACHE_MAX_MS) {
    entries.delete(key);
    return null;
  }
  return { data: entry.data, fresh: age < PUBLIC_CACHE_FRESH_MS, remainingFreshMs: Math.max(0, PUBLIC_CACHE_FRESH_MS - age) };
}

export function writePublicSnapshot(key, data, now = Date.now()) {
  if (!allowed.has(key) || data == null) return false;
  // Prevent unbounded memory use as the catalogue grows.
  try {
    if (JSON.stringify(data).length > 1000000) {
      entries.delete(key);
      return false;
    }
  } catch {
    entries.delete(key);
    return false;
  }
  entries.set(key, { data, savedAt: now });
  return true;
}

export function invalidatePublicSnapshot(key) {
  entries.delete(key);
}
