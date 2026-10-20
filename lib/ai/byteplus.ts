// Server-only: BytePlus ModelArk, used for Seedance walkthrough videos and
// Seedream photo edits. The account is in Asia Pacific (Johor),
// ap-southeast-1, whose API host is ark.ap-southeast.bytepluses.com. Model
// ids live in lib/ai/models.ts; each must be activated for the account in
// the ModelArk console or requests fail with ModelNotOpen.

export const ARK_BASE_URL = "https://ark.ap-southeast.bytepluses.com/api/v3";

export class MissingApiKeyError extends Error {}

// The BytePlus account can't serve the request (bad key, model not
// activated, no balance): something to fix in the console, not a retry.
// The message is safe to show.
export class BytePlusAccountError extends Error {}

const ACCOUNT_ERRORS = /AuthenticationError|InvalidApiKey|ModelNotOpen|AccessDenied|AccountOverdue|Insufficient|Quota/i;

function accountProblem(status: number, code: string): boolean {
  return status === 401 || status === 403 || ACCOUNT_ERRORS.test(code);
}

export function arkAuthHeader(): string {
  const key = process.env.BYTEPLUS_API_KEY;
  if (!key) throw new MissingApiKeyError("BYTEPLUS_API_KEY is not configured.");
  return `Bearer ${key}`;
}

// Edits one photo with a Seedream model. `size` is "WIDTHxHEIGHT" (pass the
// photo's own aspect ratio so nothing is reframed). Returns the image bytes.
export async function seedreamEdit(opts: {
  model: string;
  prompt: string;
  imageDataUrl: string;
  size: string;
  timeoutMs?: number;
}): Promise<Buffer> {
  const res = await fetch(`${ARK_BASE_URL}/images/generations`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: arkAuthHeader() },
    signal: AbortSignal.timeout(opts.timeoutMs ?? 120_000),
    body: JSON.stringify({
      model: opts.model,
      prompt: opts.prompt,
      image: opts.imageDataUrl,
      size: opts.size,
      response_format: "b64_json",
      watermark: false,
    }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const code = String(data?.error?.code ?? "");
    const detail = `Seedream request failed (${res.status} ${code}): ${data?.error?.message ?? "no details"}`;
    if (accountProblem(res.status, code)) {
      console.error(detail);
      throw new BytePlusAccountError(
        `AI enhance isn't available right now: the BytePlus account couldn't run ${opts.model} (${code || res.status}). Check the API key, model activation and balance in the BytePlus ModelArk console.`
      );
    }
    throw new Error(detail);
  }
  const b64 = data?.data?.[0]?.b64_json;
  if (typeof b64 !== "string") throw new Error(data?.data?.[0]?.error?.message || "Seedream didn't return an edited photo.");
  return Buffer.from(b64, "base64");
}
