"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUp, Loader2, Mail, MessageCircleQuestion, X } from "lucide-react";
import TurnstileWidget, { turnstileSiteKeyFromPage, type TurnstileHandle } from "@/components/TurnstileWidget";

// The "Ask a question" bubble on the public site and the dashboard. It
// answers from the help pages (/api/help/chat, lib/help/chat.ts) and points
// to Contact support (dashboard) or the contact form (site) when it can't.
// The chat lives only in this page's memory; nothing is saved.

type Source = { path: string; title: string };
type Message = { role: "user" | "assistant"; text: string; sources?: Source[]; handoff?: boolean; error?: boolean };

const MAX_QUESTION = 500;

// Not on cleaners' pages, admin, or the sign-in and sign-up steps.
const HIDDEN = [/^\/cleaning(\/|$)/, /^\/admin(\/|$)/, /^\/(login|signup|forgot-password|reset-password|verify-2fa)(\/|$)/, /^\/auth\//];

const SITE_SUGGESTIONS = ["What's included in Host Tools?", "How much does management cost?", "How do I add AutoBNBs as a co-host?"];
const DASHBOARD_SUGGESTIONS = ["Where do I find my Airbnb iCal link?", "How do usage limits work?", "How do I cancel?"];

// Opens the dashboard's Contact support dialog (components/dashboard/Dashboard.tsx).
export const OPEN_SUPPORT_EVENT = "autobnbs:open-support";

export default function HelpChat() {
  const pathname = usePathname() ?? "/";
  const inDashboard = /^\/(demo\/)?dashboard(\/|$)/.test(pathname);
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [session, setSession] = useState<string | null>(null);
  const [captcha, setCaptcha] = useState("");
  const [needsCaptcha, setNeedsCaptcha] = useState(false);
  const turnstile = useRef<TurnstileHandle>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => setNeedsCaptcha(!!turnstileSiteKeyFromPage()), []);

  // Focus the question box on open, and the button again on close.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) input.current?.focus();
    else if (wasOpen.current) button.current?.focus();
    wasOpen.current = open;
  }, [open]);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [messages, sending]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (HIDDEN.some((r) => r.test(pathname))) return null;

  const waitingForCheck = needsCaptcha && !session && !captcha;

  const ask = async (text: string) => {
    const question = text.trim().slice(0, MAX_QUESTION);
    if (!question || sending || waitingForCheck) return;
    const history = messages.filter((m) => !m.error).map((m) => ({ role: m.role, text: m.text }));
    setMessages((m) => [...m, { role: "user", text: question }]);
    setDraft("");
    setSending(true);
    try {
      const res = await fetch("/api/help/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [...history, { role: "user", text: question }],
          session,
          turnstileToken: captcha,
          area: inDashboard ? "dashboard" : "site",
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        if (body?.code === "captcha") {
          setCaptcha("");
          turnstile.current?.reset();
        }
        throw new Error(body?.error || "Sorry, the help chat couldn't answer just now.");
      }
      if (body.session) setSession(body.session);
      setMessages((m) => [...m, { role: "assistant", text: body.answer, sources: body.sources, handoff: body.handoff }]);
    } catch (err) {
      setMessages((m) => [
        ...m,
        { role: "assistant", text: err instanceof Error ? err.message : "Sorry, the help chat couldn't answer just now.", error: true, handoff: true },
      ]);
    } finally {
      setSending(false);
      input.current?.focus();
    }
  };

  const contact = () => {
    if (inDashboard && !pathname.startsWith("/demo")) {
      window.dispatchEvent(new Event(OPEN_SUPPORT_EVENT));
      setOpen(false);
    }
  };

  const suggestions = inDashboard ? DASHBOARD_SUGGESTIONS : SITE_SUGGESTIONS;

  return (
    <>
      {!open && (
        <button
          ref={button}
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-4 right-4 z-40 inline-flex items-center gap-2 rounded-full bg-gray-900 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-gray-900/20 transition hover:bg-gray-800 focus:outline-none focus-visible:ring-4 focus-visible:ring-pink-300 sm:bottom-6 sm:right-6"
        >
          <MessageCircleQuestion size={18} aria-hidden /> Ask a question
        </button>
      )}

      {open && (
        <div
          role="dialog"
          aria-label="AutoBNBs help"
          className="fixed inset-x-2 bottom-2 z-50 flex max-h-[min(85vh,640px)] flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-[380px]"
        >
          <div className="flex items-center justify-between gap-3 border-b border-gray-100 px-4 py-3">
            <div className="min-w-0">
              <p className="font-display text-base font-semibold text-gray-900">AutoBNBs help</p>
              <p className="text-xs text-gray-500">Answers from our help pages</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-full p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-800"
              aria-label="Close help"
            >
              <X size={18} />
            </button>
          </div>

          <div ref={list} className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
            {messages.length === 0 && (
              <div className="space-y-3">
                <p className="text-sm text-gray-600">
                  Hi! Ask about Host Tools, pricing or our management service. I can&apos;t see your account, but I can point
                  you to the right place.
                </p>
                <div className="flex flex-wrap gap-2">
                  {suggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={sending || waitingForCheck}
                      onClick={() => ask(s)}
                      className="rounded-full border border-gray-200 px-3 py-1.5 text-left text-xs font-medium text-gray-700 hover:border-pink-300 hover:bg-pink-50 disabled:opacity-50"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m, i) =>
              m.role === "user" ? (
                <div key={i} className="ml-8 rounded-2xl rounded-br-md bg-gray-900 px-3.5 py-2.5 text-sm text-white whitespace-pre-wrap break-words">
                  {m.text}
                </div>
              ) : (
                <div key={i} className="mr-4 space-y-2">
                  <div
                    className={`rounded-2xl rounded-bl-md px-3.5 py-2.5 text-sm whitespace-pre-wrap break-words ${
                      m.error ? "bg-red-50 text-red-800" : "bg-gray-100 text-gray-800"
                    }`}
                  >
                    {m.text}
                  </div>
                  {m.sources && m.sources.length > 0 && (
                    <p className="flex flex-wrap gap-x-3 gap-y-1 pl-1 text-xs">
                      <span className="text-gray-500">See:</span>
                      {m.sources.map((s) => (
                        <Link key={s.path} href={s.path} className="font-medium text-pink-700 underline underline-offset-2 hover:text-pink-800">
                          {s.title}
                        </Link>
                      ))}
                    </p>
                  )}
                  {m.handoff &&
                    (inDashboard && !pathname.startsWith("/demo") ? (
                      <button
                        type="button"
                        onClick={contact}
                        className="ml-1 inline-flex items-center gap-1.5 rounded-full border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-800 hover:bg-gray-50"
                      >
                        <Mail size={14} aria-hidden /> Contact support
                      </button>
                    ) : (
                      <Link
                        href="/contact"
                        className="ml-1 inline-flex items-center gap-1.5 rounded-full border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-800 hover:bg-gray-50"
                      >
                        <Mail size={14} aria-hidden /> Contact us
                      </Link>
                    ))}
                </div>
              )
            )}

            {sending && (
              <p className="flex items-center gap-2 text-sm text-gray-500">
                <Loader2 size={15} className="animate-spin" aria-hidden /> Looking that up…
              </p>
            )}
          </div>

          <form
            className="border-t border-gray-100 px-3 pb-3 pt-2"
            onSubmit={(e) => {
              e.preventDefault();
              ask(draft);
            }}
          >
            {needsCaptcha && !session && <TurnstileWidget ref={turnstile} onToken={setCaptcha} className="mb-2" />}
            <div className="flex items-end gap-2">
              <label htmlFor="help-question" className="sr-only">
                Your question
              </label>
              <textarea
                id="help-question"
                ref={input}
                rows={1}
                maxLength={MAX_QUESTION}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    ask(draft);
                  }
                }}
                placeholder="Ask a question…"
                className="max-h-32 min-h-[42px] flex-1 resize-none rounded-xl border border-gray-200 px-3 py-2.5 text-sm focus:border-pink-400 focus:outline-none focus:ring-2 focus:ring-pink-100"
              />
              <button
                type="submit"
                disabled={!draft.trim() || sending || waitingForCheck}
                className="inline-flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl bg-pink-600 text-white hover:bg-pink-700 disabled:opacity-40"
                aria-label="Send"
              >
                <ArrowUp size={18} />
              </button>
            </div>
            <p className="mt-2 text-[11px] leading-snug text-gray-500">
              Please don&apos;t include personal details. Questions go to our AI provider to answer and aren&apos;t saved.{" "}
              <Link href="/privacy#ai" className="underline underline-offset-2">
                Privacy
              </Link>
            </p>
          </form>
        </div>
      )}
    </>
  );
}
