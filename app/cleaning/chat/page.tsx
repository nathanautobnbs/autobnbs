import type { Metadata } from "next";
import { formatDate, formatTime } from "@/lib/cleaning/dates";
import { LinkSecretMissingError, verifyResponseToken, type VerifyResult } from "@/lib/cleaning/responseToken";
import { CLOSED_TEXT, publicJobState, type PublicJobState } from "@/lib/cleaning/publicJob";
import { headers } from "next/headers";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";
import CleanerChat from "./CleanerChat";

export const metadata: Metadata = {
  title: "Messages",
  robots: { index: false, follow: false },
};

// Always verify against the current time and secret, never a cached render.
export const dynamic = "force-dynamic";

// Opened from the Reply button in a host's message email. No login: the
// signed chat token in the link is the proof, and it only opens this job.
export default async function CleanerChatPage({ searchParams }: { searchParams: { t?: string } }) {
  let result: VerifyResult | "unavailable";
  // Each view checks the link and looks the clean up: limited per visitor.
  const ip = headers().get("x-forwarded-for")?.split(",")[0].trim() || "local";
  if (isRateLimited(`cleaning:link-page:${ip}`, { windowMs: 10 * 60 * 1000, max: 60 })) {
    return (
      <section className="pt-28 lg:pt-32 pb-16 bg-navy-800 min-h-screen">
        <div className="max-w-lg mx-auto px-4 sm:px-6">
          <div className="glass-card rounded-2xl p-8 text-center">
            <h1 className="font-display font-bold text-2xl text-gray-900 mb-2">Too many tries</h1>
            <p className="text-gray-600 text-sm">Please wait a few minutes and open the link again.</p>
          </div>
        </div>
      </section>
    );
  }
  try {
    result = verifyResponseToken(searchParams.t ?? "");
    if (result.ok && result.payload.action !== "chat") result = { ok: false, reason: "invalid" };
  } catch (err) {
    if (!(err instanceof LinkSecretMissingError)) throw err;
    result = "unavailable";
  }
  // A cancelled, finished or past clean's chat (which may hold a door or
  // lockbox code) isn't shown any more (lib/cleaning/publicJob.ts).
  let state: PublicJobState = "open";
  if (result !== "unavailable" && result.ok) {
    try {
      state = await publicJobState(result.payload.jobId);
    } catch (err) {
      console.error("Cleaner chat page: checking the clean failed:", err);
      result = "unavailable";
    }
  }
  if (state !== "open") {
    return (
      <section className="pt-28 lg:pt-32 pb-16 bg-navy-800 min-h-screen">
        <div className="max-w-lg mx-auto px-4 sm:px-6">
          <div className="glass-card rounded-2xl p-8 text-center">
            <h1 className="font-display font-bold text-2xl text-gray-900 mb-2">{CLOSED_TEXT[state].title}</h1>
            <p className="text-gray-600 text-sm">{CLOSED_TEXT[state].body}</p>
          </div>
        </div>
      </section>
    );
  }

  if (result === "unavailable" || !result.ok) {
    const expired = result !== "unavailable" && result.reason === "expired";
    return (
      <section className="pt-28 lg:pt-32 pb-16 bg-navy-800 min-h-screen">
        <div className="max-w-lg mx-auto px-4 sm:px-6">
          <div className="glass-card rounded-2xl p-8 text-center">
            <h1 className="font-display font-bold text-2xl text-gray-900 mb-2">
              {expired ? "This link has expired" : "This link doesn't work"}
            </h1>
            <p className="text-gray-600 text-sm">
              {result === "unavailable"
                ? "Messages can't be opened right now. Please contact your host directly."
                : expired
                  ? "Ask your host to send you a new message, or contact them directly."
                  : "Please use the Reply button in your email, or contact your host directly."}
            </p>
          </div>
        </div>
      </section>
    );
  }

  const p = result.payload;
  return (
    <CleanerChat
      token={searchParams.t!}
      hostName={p.hostName}
      cleanerName={p.cleanerName}
      propertyName={p.propertyName}
      when={p.time ? `${formatDate(p.date)}, ${formatTime(p.time)}` : formatDate(p.date)}
    />
  );
}
