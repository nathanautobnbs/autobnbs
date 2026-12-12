import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { publicSupabaseConfig } from "@/lib/supabase/config";

// Host Tools pages and the API routes behind them need a logged-in host.
// Cleaners have no login, so their routes (/cleaning/respond,
// /cleaning/chat and the APIs those call) stay public: their signed email
// links are what authorise them.
// /subscribe: choosing a plan and paying, once logged in.
const PROTECTED_PAGES = ["/dashboard", "/subscribe"];
// /admin: the session is kept fresh here, but logged-out visitors aren't
// sent to /login: the pages answer 404 to anyone who isn't an admin
// (ADMIN_EMAILS), so they don't give away that they exist. Admins log in
// at /login?next=/admin.
const SESSION_PAGES = ["/admin"];
const PROTECTED_APIS = [
  "/api/cleaning/ical",
  "/api/cleaning/send",
  "/api/cleaning/responses",
  "/api/cleaning/messages",
  "/api/walkthrough",
  "/api/listing",
  "/api/images",
  "/api/events",
  "/api/guest-replies",
  "/api/billing",
  "/api/account",
  "/api/support",
  "/api/admin",
  "/api/reports",
  "/api/newsletter/issues",
  "/api/newsletter/read",
];
// Not listed, so public: /api/hospitable/webhook (Hospitable calls it,
// with the secret in its URL).
// Under a protected prefix but called server to server, with the cron
// secret (which the route checks): the Walkthrough Builder's background
// worker.
const SERVER_APIS = ["/api/walkthrough/drive"];
// Logged-in hosts skip these and go straight to the dashboard.
const AUTH_PAGES = ["/login", "/signup", "/forgot-password"];

const matches = (pathname: string, prefixes: string[]) =>
  prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isProtectedApi = matches(pathname, PROTECTED_APIS) && !matches(pathname, SERVER_APIS);
  const isProtectedPage = matches(pathname, PROTECTED_PAGES);
  const isAuthPage = matches(pathname, AUTH_PAGES);
  const isSessionPage = matches(pathname, SESSION_PAGES);
  // Public pages don't need the session checked here (the Navbar's browser
  // client keeps its own session fresh).
  if (!isProtectedApi && !isProtectedPage && !isAuthPage && !isSessionPage) return NextResponse.next();

  const config = publicSupabaseConfig();
  if (!config) {
    // Without the keys nobody can log in, so protected routes stay shut.
    if (isProtectedApi) {
      return NextResponse.json(
        { error: "Accounts aren't set up yet (Supabase publishable key missing).", code: "auth_not_configured" },
        { status: 503 }
      );
    }
    if (isProtectedPage) return NextResponse.redirect(new URL("/login", request.url));
    return NextResponse.next();
  }

  // Refreshes the session cookie when the access token has expired, so
  // pages and API routes always see a current one.
  let response = NextResponse.next({ request });
  const supabase = createServerClient(config.url, config.key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet, headers) => {
        toSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([key, value]) => response.headers.set(key, value));
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const signedIn = !!data?.claims.sub;

  // Two-step verification is on but this session hasn't passed its code
  // yet: nothing behind the login until it has (lib/supabase/mfa.ts).
  let mfaPending = false;
  if (signedIn && data?.claims.aal !== "aal2") {
    const { data: level } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    mfaPending = level?.nextLevel === "aal2";
  }
  if (mfaPending && isProtectedApi) {
    return NextResponse.json({ error: "Enter your two-step verification code first.", code: "mfa_required" }, { status: 401 });
  }
  if (mfaPending && (isProtectedPage || isSessionPage || isAuthPage)) {
    const verify = new URL("/verify-2fa", request.url);
    verify.searchParams.set("next", isAuthPage ? "/dashboard" : `${pathname}${request.nextUrl.search}`);
    return redirectWithCookies(verify, response);
  }

  if (!signedIn && isProtectedApi) {
    return NextResponse.json({ error: "Please log in again.", code: "unauthenticated" }, { status: 401 });
  }
  if (!signedIn && isProtectedPage) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
    return redirectWithCookies(login, response);
  }
  if (signedIn && isAuthPage) {
    return redirectWithCookies(new URL("/dashboard", request.url), response);
  }
  return response;
}

// A redirect that keeps any refreshed session cookies.
function redirectWithCookies(url: URL, from: NextResponse): NextResponse {
  const redirect = NextResponse.redirect(url);
  from.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  return redirect;
}

export const config = {
  // Everything except static files; public pages return straight away above.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|mp4|txt|xml)$).*)"],
};
