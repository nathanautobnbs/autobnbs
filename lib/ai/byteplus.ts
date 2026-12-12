// Server-only: BytePlus ModelArk, used for Seedance walkthrough videos and
// Seedream photo edits. The account is in Asia Pacific (Johor),
// ap-southeast-1, whose API host is ark.ap-southeast.bytepluses.com. Model
// ids live in lib/ai/models.ts; each must be activated for the account in
// the ModelArk console or requests fail with ModelNotOpen.

import { alertProviderFailure } from "./outage";

export const ARK_BASE_URL = "https://ark.ap-southeast.bytepluses.com/api/v3";

export class MissingApiKeyError extends Error {}

// The BytePlus account can't serve the request (bad key, model not
// activated, no balance): something to fix in the console, not a retry.
// The message is safe to show.
export class BytePlusAccountError extends Error {}

// BytePlus's safety filter refused the photo (or what the model made).
// Retrying, or another model, gets the same answer.
export class ContentFilterError extends Error {}
// The model took too long, or the connection to BytePlus dropped.
export class AiTimeoutError extends Error {}
export class AiNetworkError extends Error {}

const CONTENT_FILTER = /SensitiveContent|ContentFilter|Moderation|RiskControl|PolicyViolation|inappropriate/i;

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
  try {
    return await seedreamEditOnce(opts);
  } catch (err) {
    if (isProviderFailure(err)) await alertProviderFailure("BytePlus", err);
    throw err;
  }
}

// Failures that are BytePlus's (or our account's), not the photo's: worth
// telling the admins about. A filtered photo or a slow one isn't.
export function isProviderFailure(err: unknown): boolean {
  return !(err instanceof ContentFilterError) && !(err instanceof AiTimeoutError);
}

async function seedreamEditOnce(opts: {
  model: string;
  prompt: string;
  imageDataUrl: string;
  size: string;
  timeoutMs?: number;
}): Promise<Buffer> {
  let res: Response;
  try {
    res = await fetch(`${ARK_BASE_URL}/images/generations`, {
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
  } catch (err) {
    if (err instanceof MissingApiKeyError) throw err;
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
      throw new AiTimeoutError(`${opts.model} took longer than ${Math.round((opts.timeoutMs ?? 120_000) / 1000)}s.`);
    }
    throw new AiNetworkError(`Couldn't reach BytePlus: ${err instanceof Error ? err.message : err}`);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const code = String(data?.error?.code ?? "");
    const detail = `Seedream request failed (${res.status} ${code}): ${data?.error?.message ?? "no details"}`;
    if (CONTENT_FILTER.test(`${code} ${data?.error?.message ?? ""}`)) {
      console.warn(detail);
      throw new ContentFilterError(detail);
    }
    if (accountProblem(res.status, code)) {
      console.error(detail);
      throw new BytePlusAccountError(
        `BytePlus account couldn't run ${opts.model} (${code || res.status}): ${data?.error?.message ?? "no details"}`
      );
    }
    throw new Error(detail);
  }
  const b64 = data?.data?.[0]?.b64_json;
  if (typeof b64 !== "string") {
    const itemError = data?.data?.[0]?.error;
    if (CONTENT_FILTER.test(`${itemError?.code ?? ""} ${itemError?.message ?? ""}`)) throw new ContentFilterError(itemError?.message ?? "Filtered.");
    throw new Error(itemError?.message || "Seedream didn't return an edited photo.");
  }
  return Buffer.from(b64, "base64");
}
