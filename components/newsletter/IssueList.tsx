"use client";

import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import IssueBody from "./IssueBody";
import { issueDate, type PublishedIssue } from "@/lib/newsletter/types";

// Every published issue, newest first, each opening to its full content:
// the dashboard's Newsletter page and the public /newsletter. The content is
// in the page even while closed, so search engines can read it.

export function IssueCard({
  issue,
  open,
  onToggle,
  isNew,
}: {
  issue: PublishedIssue;
  open: boolean;
  onToggle: () => void;
  isNew?: boolean;
}) {
  const panel = `issue-${issue.slug}-content`;
  return (
    <article id={issue.slug} className="scroll-mt-28 rounded-2xl border border-gray-200 bg-white">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={panel}
        className="flex w-full items-start gap-4 rounded-2xl p-5 text-left hover:bg-gray-50/70 focus:outline-none focus-visible:ring-4 focus-visible:ring-pink-200 sm:p-6"
      >
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-xs font-medium text-gray-500">
            <time dateTime={issue.publishedAt}>{issueDate(issue.publishedAt)}</time>
            {isNew && <span className="rounded-full bg-red-50 px-2 py-0.5 font-semibold text-red-700">New</span>}
          </p>
          <h2 className="mt-1 font-display text-lg font-bold leading-snug text-gray-900 sm:text-xl">{issue.title}</h2>
          {issue.summary && <p className="mt-1.5 text-sm leading-6 text-gray-600">{issue.summary}</p>}
          <span className="mt-3 inline-block text-sm font-semibold text-pink-700">{open ? "Close" : "Read issue"}</span>
        </div>
        <ChevronDown size={20} className={`mt-1 shrink-0 text-gray-400 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      <div id={panel} hidden={!open} className="border-t border-gray-100 px-5 pb-6 pt-5 sm:px-6">
        <IssueBody body={issue.body} />
      </div>
    </article>
  );
}

export default function IssueList({
  issues,
  initialOpen,
  newestUnread,
  onOpen,
}: {
  issues: PublishedIssue[];
  initialOpen?: string | null;
  newestUnread?: boolean;
  onOpen?: (issue: PublishedIssue) => void;
}) {
  const [open, setOpen] = useState<Set<string>>(() => new Set(initialOpen ? [initialOpen] : []));

  // Opened from a link (?issue= or #slug): open it and scroll to it.
  useEffect(() => {
    const slug = initialOpen || (typeof window !== "undefined" ? decodeURIComponent(window.location.hash.slice(1)) : "");
    const issue = slug ? issues.find((i) => i.slug === slug) : undefined;
    if (!issue) return;
    setOpen((s) => new Set(s).add(issue.slug));
    onOpen?.(issue);
    window.setTimeout(() => document.getElementById(issue.slug)?.scrollIntoView({ block: "start" }), 100);
    // Once, for the issues first shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issues.length]);

  return (
    <div className="space-y-4">
      {issues.map((issue, i) => (
        <IssueCard
          key={issue.id}
          issue={issue}
          isNew={i === 0 && newestUnread}
          open={open.has(issue.slug)}
          onToggle={() => {
            const opening = !open.has(issue.slug);
            setOpen((s) => {
              const next = new Set(s);
              if (opening) next.add(issue.slug);
              else next.delete(issue.slug);
              return next;
            });
            if (opening) onOpen?.(issue);
          }}
        />
      ))}
    </div>
  );
}
