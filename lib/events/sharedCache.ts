// Server-only: a cache shared by every server instance (Next's Data Cache,
// which on Vercel is stored centrally and survives cold starts and new
// deployments' instances), for Eventfinda results. The in-memory ttlCache
// in front of it only saves a round trip; this layer is what keeps us well
// under Eventfinda's rate limit as the number of hosts grows: each area is
// fetched from Eventfinda at most once per CACHE period, whoever asks.
//
// Outside Next (scripts/try-event-finder.ts) there's no Data Cache, so it
// just loads. Failures are never cached.
import { unstable_cache } from "next/cache";

export async function sharedCache<T>(key: string[], ttlSeconds: number, load: () => Promise<T>): Promise<T> {
  let ran = false;
  const run = () => {
    ran = true;
    return load();
  };
  try {
    return await unstable_cache(run, key, { revalidate: ttlSeconds })();
  } catch (err) {
    if (ran) throw err; // the load itself failed
    return load(); // no Data Cache here
  }
}
