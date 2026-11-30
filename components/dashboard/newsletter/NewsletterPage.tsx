"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, Loader2, Newspaper } from "lucide-react";
import IssueList from "@/components/newsletter/IssueList";
import { NEWSLETTER_EMAILS_ENABLED } from "@/lib/newsletter/flags";
import { NEWSLETTER_READ_EVENT, type NewsletterResponse, type PublishedIssue } from "@/lib/newsletter/types";

// Dashboard > Newsletter: every published issue, newest first. Opening the
// newest one clears the sidebar's red dot (/api/newsletter/read).

// The sidebar dot: whether the newest issue hasn't been opened yet.
export function useNewsletterUnread(): boolean {
  const [unread, setUnread] = useState(false);
  useEffect(() => {
    let live = true;
    fetch("/api/newsletter/issues")
      .then((r) => (r.ok ? (r.json() as Promise<NewsletterResponse>) : null))
      .then((body) => live && setUnread(!!body?.unread))
      .catch(() => {});
    const clear = () => setUnread(false);
    window.addEventListener(NEWSLETTER_READ_EVENT, clear);
    return () => {
      live = false;
      window.removeEventListener(NEWSLETTER_READ_EVENT, clear);
    };
  }, []);
  return unread;
}

export default function NewsletterPage() {
  const [data, setData] = useState<NewsletterResponse | null>(null);
  const [error, setError] = useState("");
  const [initialOpen] = useState(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("issue")));

  useEffect(() => {
    let live = true;
    fetch("/api/newsletter/issues")
      .then(async (r) => {
        const body = await r.json().catch(() => null);
        if (!r.ok) throw new Error(body?.error || "Couldn't load the newsletter.");
        if (live) setData(body as NewsletterResponse);
      })
      .catch((err) => live && setError(err instanceof Error ? err.message : "Couldn't load the newsletter."));
    return () => {
      live = false;
    };
  }, []);

  const opened = (issue: PublishedIssue) => {
    if (!data?.unread || issue.id !== data.issues[0]?.id) return;
    setData((d) => (d ? { ...d, unread: false } : d));
    window.dispatchEvent(new Event(NEWSLETTER_READ_EVENT));
    fetch("/api/newsletter/read", { method: "POST" }).catch(() => {});
  };

  if (error) {
    return (
      <p role="alert" className="flex items-start gap-2 rounded-2xl bg-red-50 p-4 text-sm text-red-800">
        <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden /> {error}
      </p>
    );
  }
  if (!data) {
    return (
      <p className="flex items-center gap-2 text-sm text-gray-500">
        <Loader2 size={16} className="animate-spin" aria-hidden /> Loading…
      </p>
    );
  }
  if (data.issues.length === 0) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center">
        <Newspaper size={32} className="mx-auto text-gray-400" aria-hidden />
        <p className="mt-3 font-semibold text-gray-900">No issues yet</p>
        <p className="mt-1 text-sm text-gray-600">The first AutoBNBs newsletter will appear here.</p>
      </div>
    );
  }
  return (
    <div className="max-w-3xl space-y-4">
      <IssueList issues={data.issues} initialOpen={initialOpen} newestUnread={data.unread} onOpen={opened} />
      <p className="text-xs text-gray-500">
        Also on the public{" "}
        <Link href="/newsletter" className="underline underline-offset-2">
          newsletter page
        </Link>
        .
        {NEWSLETTER_EMAILS_ENABLED && (
          <>
            {" "}
            Turn the &quot;New issue&quot; emails on or off in{" "}
            <Link href="/dashboard/account#email-settings" className="underline underline-offset-2">
              Email settings
            </Link>
            .
          </>
        )}
      </p>
    </div>
  );
}
