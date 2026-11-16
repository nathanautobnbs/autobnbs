"use client";

import { usePathname } from "next/navigation";

// The dashboard is an app with its own shell (sidebar and top bar), so the
// marketing site's header and footer stay off it.
const APP_PREFIXES = ["/dashboard", "/demo/dashboard"];

export const isAppPath = (pathname: string | null) =>
  !!pathname && APP_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

export default function SiteChrome({ children }: { children: React.ReactNode }) {
  return isAppPath(usePathname()) ? null : <>{children}</>;
}
