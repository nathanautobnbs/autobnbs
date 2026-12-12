// Server-only: what happens when an AI provider (BytePlus or Vercel's AI
// Gateway) fails for a reason that isn't the host's: out of credit, a bad
// or missing key, a model switched off, an outage.
//
// - The host sees AI_UNAVAILABLE (and the route gives back the use, so it
//   isn't counted against their monthly limit).
// - The admins (ADMIN_EMAILS) get an email saying which provider failed, at
//   most one per provider per hour. "Once per hour" is enforced through
//   email_log (sendEmail's `once`), so it holds across server instances.
import { sendEmail } from "@/lib/email/send";
import { escapeHtml } from "@/lib/cleaning/jobEmail";

export type AiProvider = "BytePlus" | "AI Gateway";

export const AI_UNAVAILABLE = "This AI feature is temporarily unavailable. Please try again later.";
export const NOT_COUNTED = "It hasn't been counted against your monthly limit.";

function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean);
}

// Never throws, and never holds up the host's request for long.
export async function alertProviderFailure(provider: AiProvider, err: unknown): Promise<void> {
  const detail = (err instanceof Error ? `${err.name}: ${err.message}` : String(err)).slice(0, 600);
  console.error(`AI provider failure (${provider}): ${detail}`);
  const to = adminEmails();
  if (to.length === 0 || !process.env.RESEND_API_KEY) return;
  const hour = new Date().toISOString().slice(0, 13); // 2026-11-30T05 (UTC)
  const slug = provider === "BytePlus" ? "byteplus" : "ai-gateway";
  const fix =
    provider === "BytePlus"
      ? "Check the balance, API key and model activation in the BytePlus ModelArk console."
      : "Check the credit balance and API key under AI Gateway in the Vercel dashboard.";
  try {
    await Promise.race([
      sendEmail({
        to,
        subject: `${provider} is failing on AutoBNBs`,
        text: `${provider} failed for a host just now:\n\n${detail}\n\n${fix}\n\nHosts see "temporarily unavailable" and the use isn't counted. You'll get at most one of these an hour per provider.`,
        html: `<p><strong>${escapeHtml(provider)}</strong> failed for a host just now:</p><pre style="white-space:pre-wrap">${escapeHtml(detail)}</pre><p>${escapeHtml(fix)}</p><p style="color:#6b7280">Hosts see "temporarily unavailable" and the use isn't counted. You'll get at most one of these an hour per provider.</p>`,
        kind: "admin.ai_provider_failed",
        audience: "admin",
        category: "essential",
        once: `${slug}:${hour}`,
      }),
      new Promise((resolve) => setTimeout(resolve, 5_000)),
    ]);
  } catch (e) {
    console.error("Couldn't send the AI provider alert:", e);
  }
}
