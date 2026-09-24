// Best-effort, in-process rate limiting (ported from surveyor). State lives
// only in this server instance's memory, so it resets on restart and isn't
// shared across instances — a coarse guard, not real abuse protection.
const hits = new Map<string, number[]>();

export function isRateLimited(key: string, options: { windowMs: number; max: number }): boolean {
  const now = Date.now();
  const timestamps = (hits.get(key) ?? []).filter((t) => now - t < options.windowMs);
  if (timestamps.length >= options.max) {
    hits.set(key, timestamps);
    return true;
  }
  timestamps.push(now);
  hits.set(key, timestamps);
  return false;
}
