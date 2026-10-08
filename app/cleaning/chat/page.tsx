import type { Metadata } from "next";
import { formatDate, formatTime } from "@/lib/cleaning/dates";
import { LinkSecretMissingError, verifyResponseToken, type VerifyResult } from "@/lib/cleaning/responseToken";
import CleanerChat from "./CleanerChat";

export const metadata: Metadata = {
  title: "Messages",
  robots: { index: false, follow: false },
};

// Always verify against the current time and secret, never a cached render.
export const dynamic = "force-dynamic";

// Opened from the Reply button in a host's message email. No login: the
// signed chat token in the link is the proof, and it only opens this job.
export default function CleanerChatPage({ searchParams }: { searchParams: { t?: string } }) {
  let result: VerifyResult | "unavailable";
  try {
    result = verifyResponseToken(searchParams.t ?? "");
    if (result.ok && result.payload.action !== "chat") result = { ok: false, reason: "invalid" };
  } catch (err) {
    if (!(err instanceof LinkSecretMissingError)) throw err;
    result = "unavailable";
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
