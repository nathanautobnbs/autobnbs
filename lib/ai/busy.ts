// Browser side of a busy AI service: a route answers 503 { code: "ai_busy",
// retryAfter } when every model is rate-limited (lib/ai/busyResponse.ts).
// fetchWithBusyRetry sends the request again after that wait, a few times,
// telling the caller so it can show "Busy, retrying…" instead of an error.

export const BUSY_MESSAGE = "Busy, retrying…";
const MAX_RETRIES = 4;

export type BusyInfo = { attempt: number; retryInSeconds: number };

async function isBusy(res: Response): Promise<number | null> {
  if (res.status !== 503) return null;
  const json = await res
    .clone()
    .json()
    .catch(() => null);
  if (json?.code !== "ai_busy") return null;
  const wait = Number(json.retryAfter);
  return Number.isFinite(wait) ? Math.min(Math.max(wait, 5), 60) : 20;
}

// `makeRequest` is called again for each attempt (a FormData body can only
// be sent once). onBusy(info) before each wait, onBusy(null) once it's
// through. The last busy answer is returned if it never gets through.
export async function fetchWithBusyRetry(
  makeRequest: () => Promise<Response>,
  onBusy: (info: BusyInfo | null) => void
): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const res = await makeRequest();
    const wait = await isBusy(res);
    if (wait === null || attempt > MAX_RETRIES) {
      onBusy(null);
      return res;
    }
    onBusy({ attempt, retryInSeconds: wait });
    await new Promise((r) => setTimeout(r, wait * 1000));
  }
}

// A section the server marked busy in its results (the Listing Optimiser
// returns per-section outcomes).
export const isBusyOutcome = (o: unknown): boolean => !!o && typeof o === "object" && (o as { busy?: unknown }).busy === true;
