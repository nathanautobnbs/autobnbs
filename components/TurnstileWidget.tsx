"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import Script from "next/script";

// Cloudflare Turnstile, the bot check on log in, sign up, forgot password,
// changing a password and the contact and support forms. The site key is
// public (it's in every page's <meta name="turnstile-site-key">, from
// TURNSTILE_SITE_KEY); without one, nothing shows and onToken gets "".
//
// Login, signup and forgot password pass the token to Supabase (its CAPTCHA
// protection, once turned on in Supabase); the support form and password
// change check it on our server (lib/turnstile.ts).

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

export function turnstileSiteKeyFromPage(): string | null {
  if (typeof document === "undefined") return null;
  return document.querySelector<HTMLMetaElement>('meta[name="turnstile-site-key"]')?.content || null;
}

export type TurnstileHandle = { reset: () => void };

const TurnstileWidget = forwardRef<TurnstileHandle, { onToken: (token: string) => void; className?: string }>(function TurnstileWidget(
  { onToken, className = "" },
  ref
) {
  const [siteKey, setSiteKey] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const el = useRef<HTMLDivElement>(null);
  const id = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;

  useEffect(() => {
    setSiteKey(turnstileSiteKeyFromPage());
    if (window.turnstile) setReady(true);
  }, []);

  useEffect(() => {
    if (!siteKey || !ready || !el.current || !window.turnstile || id.current) return;
    id.current = window.turnstile.render(el.current, {
      sitekey: siteKey,
      callback: (token: string) => onTokenRef.current(token),
      "expired-callback": () => onTokenRef.current(""),
      "error-callback": () => onTokenRef.current(""),
    });
    return () => {
      if (id.current) window.turnstile?.remove(id.current);
      id.current = null;
    };
  }, [siteKey, ready]);

  // A token works once: after each attempt the form asks for a fresh one.
  useImperativeHandle(ref, () => ({
    reset: () => {
      onTokenRef.current("");
      if (id.current) window.turnstile?.reset(id.current);
    },
  }));

  if (!siteKey) return null;
  return (
    <>
      <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" strategy="afterInteractive" onReady={() => setReady(true)} />
      <div ref={el} className={`min-h-[65px] ${className}`} />
    </>
  );
});

export default TurnstileWidget;

// Whether a form has to wait for a token (there's a site key on the page).
// Read after mounting, so the server and browser render the same.
export function useTurnstileRequired(): boolean {
  const [required, setRequired] = useState(false);
  useEffect(() => setRequired(!!turnstileSiteKeyFromPage()), []);
  return required;
}
