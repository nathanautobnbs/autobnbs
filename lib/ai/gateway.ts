// Server-only: calls models through Vercel's AI Gateway (same endpoint and
// key as the Walkthrough Builder's photo checks). Used by the Listing
// Optimiser and the Image Refinery.

const AI_GATEWAY_URL = "https://ai-gateway.vercel.sh/v1/chat/completions";
export const TEXT_MODEL = "anthropic/claude-sonnet-5";
// Gemini's image model takes a photo plus instructions and returns an
// edited photo through the same chat endpoint (per Vercel's AI Gateway docs).
export const IMAGE_EDIT_MODEL = "google/gemini-3.1-flash-image-preview";
const TIMEOUT_MS = 90_000;

export class GatewayNotConfiguredError extends Error {}

// Vercel answers 403 until the account has a payment method, regardless
// of the key: an account issue the host's admin has to fix, not a retry.
export class GatewayBillingError extends Error {}

export const GATEWAY_BILLING_MESSAGE =
  "The AI service isn't active yet: Vercel's AI Gateway needs a credit card on the Vercel account. Add one under AI Gateway in the Vercel dashboard, then try again.";

// OpenAI-style message content: plain text, or text and images mixed.
export type ContentPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };

function authHeader(): string {
  const key = process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN;
  if (!key) throw new GatewayNotConfiguredError("AI_GATEWAY_API_KEY is not configured.");
  return `Bearer ${key}`;
}

async function chat(body: Record<string, unknown>): Promise<{ content?: unknown; images?: { image_url?: { url?: string } }[] }> {
  const res = await fetch(AI_GATEWAY_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: authHeader() },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    if (res.status === 403 && /credit card/i.test(text)) {
      throw new GatewayBillingError("AI Gateway needs a credit card on the Vercel account.");
    }
    throw new Error(`AI Gateway request failed (${res.status}): ${text.slice(0, 200)}`);
  }
  const data = await res.json();
  const message = data?.choices?.[0]?.message;
  if (!message) throw new Error("AI Gateway returned an unexpected response.");
  return message;
}

// A JSON answer matching `schema`, from text (and optionally image) input.
export async function generateJson<T>(opts: {
  name: string;
  system: string;
  user: string | ContentPart[];
  schema: Record<string, unknown>;
  temperature: number;
  model?: string;
}): Promise<T> {
  const message = await chat({
    model: opts.model ?? TEXT_MODEL,
    temperature: opts.temperature,
    messages: [
      { role: "system", content: opts.system },
      { role: "user", content: opts.user },
    ],
    response_format: {
      type: "json_schema",
      json_schema: { name: opts.name, strict: true, schema: opts.schema },
    },
  });
  if (typeof message.content !== "string") throw new Error("AI Gateway returned an unexpected response.");
  try {
    return JSON.parse(message.content) as T;
  } catch {
    throw new Error("AI Gateway returned malformed JSON.");
  }
}

// Edits one image following `instructions`. Returns the edited image bytes.
export async function editImage(opts: { instructions: string; imageDataUrl: string }): Promise<Buffer> {
  const message = await chat({
    model: IMAGE_EDIT_MODEL,
    modalities: ["text", "image"],
    temperature: 0.2,
    messages: [
      {
        role: "user",
        content: [
          { type: "image_url", image_url: { url: opts.imageDataUrl } },
          { type: "text", text: opts.instructions },
        ],
      },
    ],
  });
  const url = message.images?.[0]?.image_url?.url;
  const match = typeof url === "string" ? url.match(/^data:image\/[\w+.-]+;base64,(.+)$/) : null;
  if (!match) throw new Error("The AI didn't return an edited photo.");
  return Buffer.from(match[1], "base64");
}
