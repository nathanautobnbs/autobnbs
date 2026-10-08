// Server-only: calls a model through Vercel's AI Gateway (same endpoint and
// key as the Walkthrough Builder's photo checks) and returns JSON that
// matches the given schema.

const AI_GATEWAY_URL = "https://ai-gateway.vercel.sh/v1/chat/completions";
export const LISTING_MODEL = "anthropic/claude-sonnet-5";
const TIMEOUT_MS = 45_000;

export class GatewayNotConfiguredError extends Error {}

// Vercel answers 403 until the account has a payment method, regardless
// of the key: an account issue the host's admin has to fix, not a retry.
export class GatewayBillingError extends Error {}

function authHeader(): string {
  const key = process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN;
  if (!key) throw new GatewayNotConfiguredError("AI_GATEWAY_API_KEY is not configured.");
  return `Bearer ${key}`;
}

export async function generateJson<T>(opts: {
  name: string;
  system: string;
  user: string;
  schema: Record<string, unknown>;
  temperature: number;
}): Promise<T> {
  const res = await fetch(AI_GATEWAY_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: authHeader() },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    body: JSON.stringify({
      model: LISTING_MODEL,
      temperature: opts.temperature,
      messages: [
        { role: "system", content: opts.system },
        { role: "user", content: opts.user },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name: opts.name, strict: true, schema: opts.schema },
      },
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    if (res.status === 403 && /credit card/i.test(body)) {
      throw new GatewayBillingError("AI Gateway needs a credit card on the Vercel account.");
    }
    throw new Error(`AI Gateway request failed (${res.status}): ${body.slice(0, 200)}`);
  }
  const data = await res.json();
  const raw = data?.choices?.[0]?.message?.content;
  if (typeof raw !== "string") throw new Error("AI Gateway returned an unexpected response.");
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new Error("AI Gateway returned malformed JSON.");
  }
}
