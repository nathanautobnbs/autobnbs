// Server-only: calls models through Vercel's AI Gateway. Used by the
// Listing Optimiser, the Image Refinery's photo advice, the Walkthrough
// Builder's photo check and AI Guest Replies. Model names live in
// lib/ai/models.ts.
//
// Busy handling: the gateway allows only a few requests a minute per model
// (5 a minute for openai/gpt-5.2 on our account). A rate-limited request
// (429), or a provider outage (5xx, timeout), moves straight on to the next
// model in AI_FALLBACK_MODELS, whose limits are separate. If every model is
// busy, it waits (Retry-After, else 2s, 4s, 8s…) and goes round again, for
// up to `busyBudgetMs`. After that it throws GatewayBusyError, which the
// routes answer with 503 { code: "ai_busy", retryAfter }, and the dashboard
// shows "Busy, retrying…" and tries again on its own (lib/ai/busy.ts).

import { AI_FALLBACK_MODELS } from "./models";
import { alertProviderFailure } from "./outage";

const AI_GATEWAY_URL = "https://ai-gateway.vercel.sh/v1/chat/completions";
const TIMEOUT_MS = 90_000;
const DEFAULT_BUSY_BUDGET_MS = 20_000;

export class GatewayNotConfiguredError extends Error {}

// Vercel answers 403 when the account has no payment method, or when the
// model isn't covered by the free AI Gateway credit: an account issue the
// host's admin has to fix, not a retry. The message is safe to show.
export class GatewayBillingError extends Error {}

// Every model was rate-limited (or down) for longer than the request could
// wait. Not the host's fault and not permanent: try again in retryAfter s.
export class GatewayBusyError extends Error {
  constructor(public retryAfter: number) {
    super("The AI service is busy right now.");
  }
}

export const GATEWAY_BILLING_MESSAGE =
  "The AI service isn't active yet: Vercel's AI Gateway needs a credit card on the Vercel account. Add one under AI Gateway in the Vercel dashboard, then try again.";

export const GATEWAY_MODEL_MESSAGE =
  "This AI feature isn't available on the free AI Gateway credit. Buy AI Gateway credits in the Vercel dashboard, or switch to a free-tier model in lib/ai/models.ts.";

// OpenAI-style message content: plain text, or text and images mixed.
export type ContentPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };

function authHeader(): string {
  const key = process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN;
  if (!key) throw new GatewayNotConfiguredError("AI_GATEWAY_API_KEY is not configured.");
  return `Bearer ${key}`;
}

// A failure worth trying another model for: rate limits and outages.
class TransientError extends Error {
  constructor(message: string, public retryAfter: number | null) {
    super(message);
  }
}

// Seconds to wait, from the Retry-After header or the message ("Retry after 60s").
function retryAfterOf(res: Response, body: string): number | null {
  const header = Number(res.headers.get("retry-after"));
  if (Number.isFinite(header) && header > 0) return header;
  const m = body.match(/retry after (\d+)\s*s/i);
  return m ? Number(m[1]) : null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Message = { content?: unknown; images?: { image_url?: { url?: string } }[] };

async function chatOnce(body: Record<string, unknown>): Promise<Message> {
  let res: Response;
  try {
    res = await fetch(AI_GATEWAY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: authHeader() },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body: JSON.stringify(body),
    });
  } catch (err) {
    if (err instanceof GatewayNotConfiguredError) throw err;
    throw new TransientError(`AI Gateway request to ${String(body.model)} failed: ${err instanceof Error ? err.message : err}`, null);
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    if (res.status === 403 && /credit card/i.test(text)) throw new GatewayBillingError(GATEWAY_BILLING_MESSAGE);
    // A bad, revoked or rotated key: an account problem, not a retry.
    if (res.status === 401) throw new GatewayBillingError(`AI Gateway refused the API key (401): ${text.slice(0, 160)}`);
    // Out of credit (402, or a message saying so).
    if (res.status === 402 || /insufficient (funds|credit|balance)|out of credit|credits? (exhausted|depleted)|no credits/i.test(text)) {
      throw new GatewayBillingError(`AI Gateway credit has run out (${res.status}): ${text.slice(0, 160)}`);
    }
    if (res.status === 403 && /free tier/i.test(text)) {
      console.error(`AI Gateway: ${String(body.model)} isn't covered by the free credit.`);
      throw new GatewayBillingError(GATEWAY_MODEL_MESSAGE);
    }
    if (res.status === 429 || res.status >= 500) {
      throw new TransientError(`AI Gateway ${res.status} from ${String(body.model)}: ${text.slice(0, 160)}`, retryAfterOf(res, text));
    }
    throw new Error(`AI Gateway request failed (${res.status}): ${text.slice(0, 200)}`);
  }
  const data = await res.json();
  const message = data?.choices?.[0]?.message;
  if (!message) throw new TransientError(`AI Gateway returned no message from ${String(body.model)}.`, null);
  return message;
}

// The request on `model`, then each fallback, with backoff between rounds.
// `parse` turns a reply into the result; a reply it rejects (bad JSON) also
// moves on to the next model.
async function withFallback<T>(
  model: string,
  body: Record<string, unknown>,
  parse: (m: Message) => T,
  busyBudgetMs: number,
  fallbacks: readonly string[] = AI_FALLBACK_MODELS
): Promise<T> {
  const models = [model, ...fallbacks.filter((m) => m !== model)];
  const deadline = Date.now() + busyBudgetMs;
  let lastWait: number | null = null;
  let lastError: unknown = null;
  for (let round = 0; ; round++) {
    for (const m of models) {
      try {
        return parse(await chatOnce({ ...body, model: m }));
      } catch (err) {
        // A fallback that isn't on our credit is skipped, not fatal; the main
        // model's billing error is the one to report.
        if (err instanceof GatewayBillingError && m !== model) {
          lastError = err;
          continue;
        }
        if (!(err instanceof TransientError) && !(err instanceof MalformedReplyError)) throw err;
        lastError = err;
        if (err instanceof TransientError && err.retryAfter) lastWait = Math.max(lastWait ?? 0, err.retryAfter);
        if (round === 0 && m === model) console.warn(`AI Gateway: ${model} unavailable, trying fallbacks. ${(err as Error).message}`);
      }
    }
    const backoff = Math.min(2_000 * 2 ** round, 16_000) * (0.75 + Math.random() * 0.5);
    if (Date.now() + backoff > deadline) {
      console.error("AI Gateway: every model busy.", lastError instanceof Error ? lastError.message : lastError);
      throw new GatewayBusyError(Math.min(Math.max(lastWait ?? 20, 5), 60));
    }
    await sleep(backoff);
  }
}

class MalformedReplyError extends Error {}

// A JSON answer matching `schema`, from text (and optionally image) input.
export async function generateJson<T>(opts: {
  name: string;
  system?: string;
  user: string | ContentPart[];
  schema: Record<string, unknown>;
  temperature?: number;
  model: string;
  // How long to keep retrying a busy gateway before giving up (ms).
  busyBudgetMs?: number;
  // Instead of AI_FALLBACK_MODELS (the public help chat keeps off the
  // models the paid tools use).
  fallbacks?: readonly string[];
}): Promise<T> {
  const body = {
    ...(opts.temperature === undefined ? {} : { temperature: opts.temperature }),
    messages: [
      ...(opts.system ? [{ role: "system", content: opts.system }] : []),
      { role: "user", content: opts.user },
    ],
    response_format: {
      type: "json_schema",
      json_schema: { name: opts.name, strict: true, schema: opts.schema },
    },
  };
  return withFallback(
    opts.model,
    body,
    (message) => {
      if (typeof message.content !== "string") throw new MalformedReplyError("AI Gateway returned an unexpected response.");
      try {
        return JSON.parse(message.content) as T;
      } catch {
        throw new MalformedReplyError("AI Gateway returned malformed JSON.");
      }
    },
    opts.busyBudgetMs ?? DEFAULT_BUSY_BUDGET_MS,
    opts.fallbacks
  ).catch(async (err) => {
    // Credit, key, outage or every model busy: tell the admins (at most
    // hourly). A reply that failed our own checks isn't the provider's fault.
    if (!(err instanceof MalformedReplyError)) await alertProviderFailure("AI Gateway", err);
    throw err;
  });
}
