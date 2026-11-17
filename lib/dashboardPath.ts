// Where the dashboard lives: /dashboard, or /demo/dashboard for the made-up
// demo account (lib/demo). Every address the dashboard writes or follows
// goes through here, so the demo never wanders into the real dashboard.

export const DEMO_DASHBOARD = "/demo/dashboard";

export function isDemoDashboard(): boolean {
  return typeof window !== "undefined" && window.location.pathname.startsWith(DEMO_DASHBOARD);
}

export const dashboardBase = () => (isDemoDashboard() ? DEMO_DASHBOARD : "/dashboard");

// "/dashboard?section=billing" -> "/demo/dashboard?section=billing" in the
// demo; anything else unchanged.
export function dashboardPath(path: string): string {
  if (!isDemoDashboard() || !/^\/dashboard(?=$|[/?#])/.test(path)) return path;
  return DEMO_DASHBOARD + path.slice("/dashboard".length);
}

// A dashboard address with the demo prefix taken off ("/dashboard/account"
// for "/demo/dashboard/account"), so both read the same way.
export function withoutDemoPrefix(pathname: string): string {
  return pathname.startsWith(DEMO_DASHBOARD) ? pathname.slice("/demo".length) : pathname;
}
