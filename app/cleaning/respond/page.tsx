import type { Metadata } from "next";
import { formatDate, formatTime } from "@/lib/cleaning/dates";
import { LinkSecretMissingError, verifyResponseToken, type VerifyResult } from "@/lib/cleaning/responseToken";
import { CLOSED_TEXT, publicJobState, type PublicJobState } from "@/lib/cleaning/publicJob";
import { headers } from "next/headers";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";
import RespondForm from "./RespondForm";

export const metadata: Metadata = {
  title: "Cleaning job",
  robots: { index: false, follow: false },
};

// Always verify against the current time and secret, never a cached render.
export const dynamic = "force-dynamic";

// Opened from the buttons in a cleaning job email. No login: the signed
// token in the link is the proof. Opening the page sends nothing — the
// cleaner has to press the button, because email scanners and link
// previews open links on their own.
export default async function RespondPage({ searchParams }: { searchParams: { t?: string } }) {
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
    // Chat links open /cleaning/chat, never this page.
    if (result.ok && result.payload.action === "chat") result = { ok: false, reason: "invalid" };
  } catch (err) {
    if (!(err instanceof LinkSecretMissingError)) throw err;
    result = "unavailable";
  }
  // A cancelled, finished or past clean shows nothing about it (lib/cleaning/publicJob.ts).
  let state: PublicJobState = "open";
  if (result !== "unavailable" && result.ok) {
    try {
      state = await publicJobState(result.payload.jobId);
    } catch (err) {
      console.error("Respond page: checking the clean failed:", err);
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

  return (
    <section className="pt-28 lg:pt-32 pb-16 bg-navy-800 min-h-screen">
      <div className="max-w-lg mx-auto px-4 sm:px-6">
        {result === "unavailable" || !result.ok ? (
          <div className="glass-card rounded-2xl p-8 text-center">
            <h1 className="font-display font-bold text-2xl text-gray-900 mb-2">
              {result !== "unavailable" && result.reason === "expired" ? "This link has expired" : "This link doesn't work"}
            </h1>
            <p className="text-gray-600 text-sm">
              {result === "unavailable"
                ? "Links can't be checked right now. Please contact your host directly."
                : result.reason === "expired"
                  ? "Please contact your host directly about this clean."
                  : "Please use the button in your email, or contact your host directly."}
            </p>
          </div>
        ) : (
          <RespondForm
            token={searchParams.t!}
            action={result.payload.action as "confirm" | "decline"}
            propertyName={result.payload.propertyName}
            address={result.payload.address}
            when={
              result.payload.time
                ? `${formatDate(result.payload.date)} at ${formatTime(result.payload.time)}`
                : formatDate(result.payload.date)
            }
            hostName={result.payload.hostName}
            cleanDate={result.payload.date}
            cleanTime={result.payload.time}
          />
        )}
      </div>
    </section>
  );
}
