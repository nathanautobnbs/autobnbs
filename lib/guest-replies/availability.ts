// Server-only: whether AI Guest Replies can run at all. When it can't, the
// dashboard and the marketing pages show it as "Coming soon", with no
// co-host setup steps, until it can again.
//
// - HOSPITABLE_ENABLED=false turns it off by hand.
// - Otherwise it's off while HOSPITABLE_API_TOKEN is missing, or while
//   Hospitable refuses our token (e.g. "Subscription not active", or a
//   401/402/403). One small request checks; the answer is kept for
//   10 minutes, so it comes back on its own once the API works again.
// - A timeout or a Hospitable outage (5xx) keeps the last answer, so a
//   blip doesn't hide the tool.

const PROBE_URL = "https://public.api.hospitable.com/v2/properties?per_page=1";
const CHECK_EVERY_MS = 10 * 60 * 1000;

let last: { at: number; available: boolean } | null = null;
let inFlight: Promise<boolean> | null = null;

export function hospitableForcedOff(): boolean {
  return process.env.HOSPITABLE_ENABLED === "false";
}

async function probe(token: string): Promise<boolean> {
  try {
    const res = await fetch(PROBE_URL, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (res.ok) return true;
    const body = await res.text().catch(() => "");
    if (/subscription (is )?not active|inactive subscription/i.test(body) || [401, 402, 403].includes(res.status)) {
      console.error(`Hospitable API unavailable (${res.status}): ${body.slice(0, 160)}. AI Guest Replies shows as Coming soon.`);
      return false;
    }
    return last?.available ?? true; // 429 / 5xx: keep the last answer
  } catch {
    return last?.available ?? true;
  }
}

export async function guestRepliesAvailable(): Promise<boolean> {
  if (hospitableForcedOff()) return false;
  const token = process.env.HOSPITABLE_API_TOKEN;
  if (!token) return false;
  if (last && Date.now() - last.at < CHECK_EVERY_MS) return last.available;
  inFlight ??= probe(token)
    .then((available) => {
      last = { at: Date.now(), available };
      return available;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}
