// A small in-memory cache with expiry, for the Event Finder's Eventfinda
// and geocoding lookups. It holds the promise, so two searches for the
// same thing at once share one lookup. Lives in this server instance only:
// a restart or a new instance starts empty, which only costs a re-fetch.
export function ttlCache<T>(ttlMs: number, maxEntries = 500) {
  const entries = new Map<string, { expires: number; value: Promise<T> }>();

  return function cached(key: string, load: () => Promise<T>): Promise<T> {
    const now = Date.now();
    const hit = entries.get(key);
    if (hit && hit.expires > now) return hit.value;

    if (entries.size >= maxEntries) {
      entries.forEach((e, k) => {
        if (e.expires <= now) entries.delete(k);
      });
      // Still full: drop the oldest (Maps keep insertion order).
      while (entries.size >= maxEntries) entries.delete(entries.keys().next().value as string);
    }

    // Failures aren't cached, so the next search tries again.
    const value = load().catch((err) => {
      entries.delete(key);
      throw err;
    });
    entries.set(key, { expires: now + ttlMs, value });
    return value;
  };
}
