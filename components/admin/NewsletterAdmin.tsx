"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Bold,
  CheckCircle2,
  Eye,
  Heading2,
  Heading3,
  ImagePlus,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Pencil,
  Plus,
  Quote,
  Send,
  Trash2,
  Undo2,
} from "lucide-react";
import { NEWSLETTER_EMAILS_ENABLED } from "@/lib/newsletter/flags";
import { IssueCard } from "@/components/newsletter/IssueList";
import { ISSUE_LIMITS, issueDate, type AdminIssue } from "@/lib/newsletter/types";

// /admin/newsletter: write, preview, publish, edit and unpublish issues
// (/api/admin/newsletter). The preview is the same card readers see on
// /newsletter and in the dashboard.

type Draft = { title: string; summary: string; body: string };
const EMPTY: Draft = { title: "", summary: "", body: "" };

const input = "w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm focus:border-pink-400 focus:outline-none focus:ring-2 focus:ring-pink-100";
const label = "mb-1.5 block text-sm font-semibold text-gray-900";
const secondary =
  "inline-flex min-h-10 items-center gap-2 rounded-full border border-gray-200 bg-white px-4 text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-50";
const primary = "inline-flex min-h-10 items-center gap-2 rounded-full bg-gray-900 px-4 text-sm font-semibold text-white hover:bg-gray-800 disabled:opacity-50";

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error || "Something went wrong. Please try again.");
  return body as T;
}

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export default function NewsletterAdmin() {
  const [issues, setIssues] = useState<AdminIssue[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [tab, setTab] = useState<"write" | "preview">("write");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const body = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const selected = issues?.find((i) => i.id === selectedId) ?? null;
  const saved: Draft = selected ? { title: selected.title, summary: selected.summary, body: selected.body } : EMPTY;
  const dirty = draft.title !== saved.title || draft.summary !== saved.summary || draft.body !== saved.body;

  const load = useCallback(async () => {
    try {
      const { issues } = await api<{ issues: AdminIssue[] }>("/api/admin/newsletter");
      setIssues(issues);
      setLoadError("");
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Couldn't load the issues.");
      setIssues([]);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const open = (issue: AdminIssue | null) => {
    if (dirty && !window.confirm("Discard your unsaved changes?")) return;
    setSelectedId(issue?.id ?? null);
    setDraft(issue ? { title: issue.title, summary: issue.summary, body: issue.body } : EMPTY);
    setTab("write");
    setNotice(null);
    setConfirmPublish(false);
  };

  const replace = (issue: AdminIssue) => {
    setIssues((list) => {
      const rest = (list ?? []).filter((i) => i.id !== issue.id);
      return [issue, ...rest].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    });
    setSelectedId(issue.id);
  };

  // Saves the draft; returns the saved issue (or null if it failed).
  const save = async (quiet = false): Promise<AdminIssue | null> => {
    setBusy("save");
    setNotice(null);
    try {
      const { issue } = selected
        ? await api<{ issue: AdminIssue }>(`/api/admin/newsletter/${selected.id}`, json("PUT", draft))
        : await api<{ issue: AdminIssue }>("/api/admin/newsletter", json("POST", draft));
      replace(issue);
      setDraft({ title: issue.title, summary: issue.summary, body: issue.body });
      if (!quiet) setNotice({ kind: "ok", text: issue.status === "published" ? "Saved. The published issue is updated." : "Draft saved." });
      return issue;
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Couldn't save." });
      return null;
    } finally {
      setBusy(null);
    }
  };

  const action = async (name: "publish" | "unpublish" | "retry_broadcast") => {
    let issue = selected;
    if (name === "publish" && (dirty || !issue)) issue = await save(true);
    if (!issue) return;
    setBusy(name);
    setNotice(null);
    setConfirmPublish(false);
    try {
      const res = await api<{
        issue: AdminIssue;
        emails?: { sent: number; skipped: number; failed: number; done: boolean } | null;
        broadcast?: { status: string; error?: string } | null;
      }>(`/api/admin/newsletter/${issue.id}`, json("POST", { action: name }));
      replace(res.issue);
      setDraft({ title: res.issue.title, summary: res.issue.summary, body: res.issue.body });
      const parts: string[] = [];
      if (name === "unpublish") parts.push("Unpublished. It's off /newsletter and the dashboard until you publish it again.");
      if (name === "publish") parts.push(!NEWSLETTER_EMAILS_ENABLED
          ? "Published on /newsletter and the dashboard. No emails were sent (newsletter emails are off)."
          : res.emails || res.broadcast
          ? "Published."
          : "Published again. Nobody was emailed a second time.");
      if (res.emails) {
        parts.push(
          `Customers emailed: ${res.emails.sent}${res.emails.skipped ? `, ${res.emails.skipped} skipped (emails off or already sent)` : ""}${
            res.emails.failed ? `, ${res.emails.failed} failed (retried hourly)` : ""
          }${res.emails.done ? "" : ". The rest go out within the hour."}`
        );
      }
      if (res.broadcast) parts.push(broadcastText(res.broadcast.status, res.broadcast.error));
      const failed = res.broadcast?.status === "failed" || (res.emails?.failed ?? 0) > 0;
      setNotice({ kind: failed ? "error" : "ok", text: parts.join(" ") });
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "That didn't work." });
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!selected || !window.confirm(`Delete the draft "${selected.title}"? This can't be undone.`)) return;
    setBusy("delete");
    try {
      await api(`/api/admin/newsletter/${selected.id}`, { method: "DELETE" });
      setIssues((list) => (list ?? []).filter((i) => i.id !== selected.id));
      setSelectedId(null);
      setDraft(EMPTY);
      setNotice({ kind: "ok", text: "Draft deleted." });
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Couldn't delete it." });
    } finally {
      setBusy(null);
    }
  };

  // Formatting buttons: wrap the selection, or start lines with a marker.
  const format = (kind: "h2" | "h3" | "ul" | "ol" | "bold" | "link" | "quote") => {
    const el = body.current;
    if (!el) return;
    const { selectionStart: start, selectionEnd: end, value } = el;
    const chosen = value.slice(start, end);
    let insert: string;
    let caret: [number, number];
    if (kind === "bold" || kind === "link") {
      const text = chosen || (kind === "bold" ? "bold text" : "link text");
      insert = kind === "bold" ? `**${text}**` : `[${text}](https://)`;
      caret = kind === "bold" ? [start + 2, start + 2 + text.length] : [start + text.length + 3, start + text.length + 11];
    } else {
      const marker = { h2: "## ", h3: "### ", ul: "- ", ol: "1. ", quote: "> " }[kind];
      const lineStart = value.lastIndexOf("\n", start - 1) + 1;
      const block = value.slice(lineStart, end) || (kind.startsWith("h") ? "Heading" : "");
      const lines = block.split("\n").map((l, i) => (kind === "ol" ? `${i + 1}. ` : marker) + l.replace(/^(#{1,3}|[-*•]|\d+[.)]|>)\s+/, ""));
      insert = lines.join("\n");
      const next = value.slice(0, lineStart) + insert + value.slice(end);
      setDraft((d) => ({ ...d, body: next }));
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(lineStart + insert.length, lineStart + insert.length);
      });
      return;
    }
    const next = value.slice(0, start) + insert + value.slice(end);
    setDraft((d) => ({ ...d, body: next }));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(caret[0], caret[1]);
    });
  };

  const upload = async (file: File) => {
    setBusy("image");
    setNotice(null);
    try {
      const form = new FormData();
      form.set("file", file);
      const { url } = await api<{ url: string }>("/api/admin/newsletter/images", { method: "POST", body: form });
      const alt = file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").replace(/[[\]()]/g, "").trim() || "Picture";
      const el = body.current;
      const at = el?.selectionStart ?? draft.body.length;
      const before = draft.body.slice(0, at);
      const snippet = `${before && !before.endsWith("\n\n") ? (before.endsWith("\n") ? "\n" : "\n\n") : ""}![${alt}](${url})\n\n`;
      setDraft((d) => ({ ...d, body: d.body.slice(0, at) + snippet + d.body.slice(at) }));
      setNotice({ kind: "ok", text: "Picture added. Change the words in the square brackets to describe it (for screen readers)." });
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Couldn't upload the picture." });
    } finally {
      setBusy(null);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const status = selected?.status ?? "draft";
  const previewIssue = {
    id: selected?.id ?? "preview",
    slug: selected?.slug ?? "preview",
    title: draft.title || "Untitled issue",
    summary: draft.summary,
    body: draft.body,
    publishedAt: selected?.publishedAt || new Date().toISOString(),
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
      {/* Issues */}
      <aside className="space-y-3">
        <button type="button" onClick={() => open(null)} className={`${primary} w-full justify-center`}>
          <Plus size={16} aria-hidden /> New issue
        </button>
        {loadError && (
          <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
            {loadError}
          </p>
        )}
        {issues === null ? (
          <p className="flex items-center gap-2 text-sm text-gray-500">
            <Loader2 size={16} className="animate-spin" aria-hidden /> Loading…
          </p>
        ) : issues.length === 0 && !loadError ? (
          <p className="text-sm text-gray-500">No issues yet.</p>
        ) : (
          <ul className="space-y-2">
            {issues.map((i) => (
              <li key={i.id}>
                <button
                  type="button"
                  onClick={() => open(i)}
                  aria-current={i.id === selectedId ? "true" : undefined}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    i.id === selectedId ? "border-gray-900 bg-white shadow-sm" : "border-gray-200 bg-white hover:border-gray-300"
                  }`}
                >
                  <span className="flex items-center gap-2 text-xs">
                    <span
                      className={`rounded-full px-2 py-0.5 font-semibold ${
                        i.status === "published" ? "bg-green-50 text-green-800" : "bg-gray-100 text-gray-700"
                      }`}
                    >
                      {i.status === "published" ? "Published" : i.firstPublishedAt ? "Unpublished" : "Draft"}
                    </span>
                    <span className="text-gray-500">{i.publishedAt ? issueDate(i.publishedAt) : issueDate(i.updatedAt)}</span>
                  </span>
                  <span className="mt-1 block text-sm font-semibold leading-snug text-gray-900">{i.title}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>

      {/* Editor */}
      <section className="min-w-0 rounded-2xl border border-gray-200 bg-white p-4 sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-gray-900">
            {selected ? (status === "published" ? "Edit published issue" : "Edit draft") : "New issue"}
            {dirty && <span className="ml-2 align-middle text-xs font-medium text-amber-700">Unsaved changes</span>}
          </h2>
          <div role="tablist" aria-label="Editor view" className="inline-flex rounded-full bg-gray-100 p-1">
            {(["write", "preview"] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold ${tab === t ? "bg-white text-gray-900 shadow-sm" : "text-gray-600"}`}
              >
                {t === "write" ? <Pencil size={14} aria-hidden /> : <Eye size={14} aria-hidden />}
                {t === "write" ? "Write" : "Preview"}
              </button>
            ))}
          </div>
        </div>

        {tab === "write" ? (
          <div className="space-y-4">
            <div>
              <label htmlFor="issue-title" className={label}>
                Title
              </label>
              <input
                id="issue-title"
                className={input}
                maxLength={ISSUE_LIMITS.title}
                value={draft.title}
                onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                placeholder="e.g. Summer pricing tips"
              />
            </div>
            <div>
              <label htmlFor="issue-summary" className={label}>
                Summary <span className="font-normal text-gray-500">(shown on the list{NEWSLETTER_EMAILS_ENABLED ? " and in the emails" : ""})</span>
              </label>
              <textarea
                id="issue-summary"
                rows={2}
                className={input}
                maxLength={ISSUE_LIMITS.summary}
                value={draft.summary}
                onChange={(e) => setDraft((d) => ({ ...d, summary: e.target.value }))}
              />
            </div>
            <div>
              <label htmlFor="issue-body" className={label}>
                Content
              </label>
              <div className="flex flex-wrap gap-1 rounded-t-xl border border-b-0 border-gray-200 bg-gray-50 p-1.5" role="toolbar" aria-label="Formatting">
                {(
                  [
                    ["h2", Heading2, "Heading"],
                    ["h3", Heading3, "Smaller heading"],
                    ["bold", Bold, "Bold"],
                    ["ul", List, "Bullet list"],
                    ["ol", ListOrdered, "Numbered list"],
                    ["link", Link2, "Link"],
                    ["quote", Quote, "Quote"],
                  ] as const
                ).map(([kind, Icon, name]) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => format(kind)}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-gray-700 hover:bg-white hover:shadow-sm"
                    aria-label={name}
                    title={name}
                  >
                    <Icon size={17} aria-hidden />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => fileInput.current?.click()}
                  disabled={busy === "image"}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-gray-700 hover:bg-white hover:shadow-sm disabled:opacity-50"
                >
                  {busy === "image" ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <ImagePlus size={17} aria-hidden />} Picture
                </button>
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
                />
              </div>
              <textarea
                id="issue-body"
                ref={body}
                rows={18}
                className={`${input} rounded-t-none font-mono text-[13px] leading-6`}
                maxLength={ISSUE_LIMITS.body}
                value={draft.body}
                onChange={(e) => setDraft((d) => ({ ...d, body: e.target.value }))}
                placeholder={"## A heading\n\nA paragraph. A blank line starts the next one.\n\n- A bullet\n- Another bullet\n\n[A link](https://www.autobnbs.com)"}
              />
              <p className="mt-1.5 text-xs text-gray-500">
                ## heading · ### smaller heading · - bullet · 1. numbered · **bold** · *italic* · [text](https://…) · &gt; quote. A blank
                line starts a new paragraph.
              </p>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-stone-50 p-3 sm:p-5">
            <p className="mb-3 text-xs font-medium text-gray-500">As readers see it on /newsletter and in the dashboard:</p>
            <IssueCard issue={previewIssue} open onToggle={() => {}} />
          </div>
        )}

        {notice && (
          <p
            role={notice.kind === "error" ? "alert" : "status"}
            className={`mt-5 flex items-start gap-2 rounded-xl p-3 text-sm ${notice.kind === "error" ? "bg-red-50 text-red-800" : "bg-green-50 text-green-800"}`}
          >
            {notice.kind === "error" ? <AlertCircle size={17} className="mt-0.5 shrink-0" aria-hidden /> : <CheckCircle2 size={17} className="mt-0.5 shrink-0" aria-hidden />}
            {notice.text}
          </p>
        )}

        {selected && <SendStatus issue={selected} />}

        {confirmPublish && (
          <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            {!NEWSLETTER_EMAILS_ENABLED ? (
              <p>
                This shows the issue on /newsletter and in every customer&apos;s dashboard (with a red dot). Newsletter
                emails are off, so nobody is emailed.
              </p>
            ) : selected?.firstPublishedAt ? (
              <p>This puts the issue back on /newsletter and the dashboard. It was emailed before, so nobody is emailed again.</p>
            ) : (
              <>
                <p className="font-semibold">Publishing can&apos;t be unsent. It will:</p>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  <li>show the issue on /newsletter and in every customer&apos;s dashboard (with a red dot);</li>
                  <li>email &quot;New issue: {draft.title || "…"}&quot; to every current Host Tools customer who hasn&apos;t turned newsletter emails off;</li>
                  <li>send a Resend broadcast to everyone in the Newsletter segment (footer subscribers), linking to /newsletter.</li>
                </ul>
              </>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={primary} onClick={() => action("publish")} disabled={!!busy}>
                <Send size={15} aria-hidden /> Yes, publish
              </button>
              <button type="button" className={secondary} onClick={() => setConfirmPublish(false)}>
                Cancel
              </button>
            </div>
          </div>
        )}

        <div className="mt-5 flex flex-wrap gap-2 border-t border-gray-100 pt-5">
          <button type="button" className={secondary} onClick={() => save()} disabled={!!busy || !dirty || !draft.title.trim()}>
            {busy === "save" && <Loader2 size={15} className="animate-spin" aria-hidden />}
            {status === "published" ? "Save changes" : "Save draft"}
          </button>
          {status !== "published" && (
            <button
              type="button"
              className={primary}
              onClick={() => setConfirmPublish(true)}
              disabled={!!busy || !draft.title.trim() || !draft.body.trim()}
            >
              {busy === "publish" ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Send size={15} aria-hidden />}
              {selected?.firstPublishedAt ? "Publish again" : "Publish…"}
            </button>
          )}
          {status === "published" && (
            <>
              <Link href={`/newsletter#${selected!.slug}`} target="_blank" className={secondary}>
                <Eye size={15} aria-hidden /> View live
              </Link>
              <button type="button" className={secondary} onClick={() => action("unpublish")} disabled={!!busy}>
                {busy === "unpublish" ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Undo2 size={15} aria-hidden />} Unpublish
              </button>
            </>
          )}
          {NEWSLETTER_EMAILS_ENABLED && status === "published" && selected?.broadcastError && !selected.broadcastId && (
            <button type="button" className={secondary} onClick={() => action("retry_broadcast")} disabled={!!busy}>
              {busy === "retry_broadcast" && <Loader2 size={15} className="animate-spin" aria-hidden />} Retry the broadcast
            </button>
          )}
          {selected && !selected.firstPublishedAt && (
            <button type="button" className={`${secondary} text-red-700`} onClick={remove} disabled={!!busy}>
              <Trash2 size={15} aria-hidden /> Delete draft
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

function broadcastText(status: string, error?: string): string {
  if (status === "sent") return "Broadcast sent to the Newsletter segment.";
  if (status === "already") return "The broadcast had already gone.";
  if (status === "not_configured") return "No broadcast: RESEND_BROADCAST_API_KEY or RESEND_NEWSLETTER_SEGMENT_ID isn't set.";
  return `The broadcast failed: ${error ?? "unknown error"}. Use "Retry the broadcast".`;
}

function SendStatus({ issue }: { issue: AdminIssue }) {
  if (!issue.firstPublishedAt || !NEWSLETTER_EMAILS_ENABLED) return null;
  return (
    <dl className="mt-5 grid gap-x-6 gap-y-1 rounded-xl bg-gray-50 p-3 text-xs text-gray-600 sm:grid-cols-[auto_1fr]">
      <dt className="font-semibold text-gray-800">First published</dt>
      <dd>{issueDate(issue.firstPublishedAt)}</dd>
      <dt className="font-semibold text-gray-800">Customer emails</dt>
      <dd>{issue.customersEmailedAt ? `All sent (${issueDate(issue.customersEmailedAt)})` : "Still sending (finished hourly)"}</dd>
      <dt className="font-semibold text-gray-800">Broadcast</dt>
      <dd className="break-words">
        {issue.broadcastId ? `Sent (Resend id ${issue.broadcastId})` : issue.broadcastError ? `Failed: ${issue.broadcastError}` : "Not sent"}
      </dd>
    </dl>
  );
}
