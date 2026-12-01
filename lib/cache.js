// Tiny in-memory cache so we don't hit outside APIs on every page load.
const store = new Map();

export async function cached(key, ttlMs, fn) {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value;
  const value = await fn();
  store.set(key, { at: Date.now(), value });
  return value;
}
