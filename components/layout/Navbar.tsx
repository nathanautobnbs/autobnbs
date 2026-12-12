"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { useSignedIn } from "@/lib/supabase/useSignedIn";
import type { Path } from "@/components/paths/PathBadge";

const navLinks: { href: string; label: string; path?: Path }[] = [
  { href: "/", label: "Home" },
  { href: "/services", label: "Management", path: "management" },
  { href: "/host-tools", label: "Host Tools", path: "host-tools" },
  { href: "/how-it-works", label: "How It Works" },
  { href: "/pricing", label: "Pricing" },
  { href: "/faq", label: "FAQ" },
  { href: "/about", label: "About" },
];

// The two paths keep their colours in the nav: a light pill for Management
// (white, as the header itself is the light brand pink) and the deeper Host
// Tools pink for Host Tools, on hover and on their own pages.
const PATH_PILL: Record<Path, { on: string; hover: string }> = {
  management: { on: "bg-white text-gray-900 shadow-sm", hover: "text-gray-700 hover:bg-white hover:text-gray-900" },
  "host-tools": { on: "bg-host-deep text-gray-900 shadow-sm", hover: "text-gray-700 hover:bg-host-deep hover:text-gray-900" },
};

export default function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  const signedIn = useSignedIn();
  // Host Tools: "Log in" for visitors, straight to the dashboard once logged in.
  // In the demo it's the demo's own dashboard (the made-up account is
  // always "logged in").
  const demo = pathname?.startsWith("/demo/dashboard");
  const account = demo
    ? { href: "/demo/dashboard", label: "Dashboard" }
    : signedIn
      ? { href: "/dashboard", label: "Dashboard" }
      : { href: "/login", label: "Log in" };

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-50 bg-gold-600 transition-all duration-300 ${
        scrolled ? "shadow-lg shadow-gray-900/10" : ""
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 lg:h-20">
          {/* Logo */}
          <Link href="/" className="flex items-center min-h-11">
            <Image
              src="/logoman.png"
              alt="AutoBNBs"
              width={180}
              height={60}
              className="object-contain"
              priority
            />
          </Link>

          {/* Desktop nav */}
          <nav className="hidden xl:flex items-center gap-7">
            {navLinks.map((link) =>
              link.path ? (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`-mx-3 px-3 py-1.5 rounded-full text-sm font-medium transition-colors duration-200 ${
                    pathname === link.href ? PATH_PILL[link.path].on : PATH_PILL[link.path].hover
                  }`}
                >
                  {link.label}
                </Link>
              ) : (
              <Link
                key={link.href}
                href={link.href}
                className={`text-sm font-medium transition-colors duration-200 relative group ${
                  pathname === link.href
                    ? "text-gray-900"
                    : "text-gray-700 hover:text-gray-900"
                }`}
              >
                {link.label}
                <span
                  className={`absolute -bottom-1 left-0 h-px bg-gray-900 transition-all duration-200 ${
                    pathname === link.href ? "w-full" : "w-0 group-hover:w-full"
                  }`}
                />
              </Link>
              )
            )}
          </nav>

          {/* Desktop CTA */}
          <div className="hidden lg:flex items-center gap-5 ml-auto mr-2 xl:ml-0 xl:mr-0">
            <Link
              href={account.href}
              className={`text-sm font-medium transition-colors duration-200 ${
                pathname === account.href ? "text-gray-900" : "text-gray-700 hover:text-gray-900"
              }`}
            >
              {account.label}
            </Link>
            <Link
              href="/contact?interest=management"
              className="inline-flex items-center gap-2 bg-gray-900 text-white font-display font-semibold text-sm px-5 py-2.5 rounded-full shadow-md hover:bg-gray-800 hover:scale-105 transition-all duration-200"
            >
              See What Your Property Can Earn
            </Link>
          </div>

          {/* Mobile menu button */}
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="xl:hidden -mr-[3px] w-11 h-11 flex items-center justify-center text-gray-700 hover:text-gray-900 transition-colors"
            aria-label="Toggle menu"
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>

      {/* Mobile menu */}
      <div
        className={`xl:hidden transition-all duration-300 overflow-hidden ${
          mobileOpen ? "max-h-[36rem] opacity-100" : "max-h-0 opacity-0"
        }`}
      >
        <div className="bg-gold-700 border-t border-gray-900/10 px-4 py-4 flex flex-col gap-1">
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={`px-4 py-3 rounded-lg text-sm font-medium transition-colors ${
                link.path
                  ? pathname === link.href
                    ? PATH_PILL[link.path].on
                    : PATH_PILL[link.path].hover
                  : pathname === link.href
                    ? "bg-gray-900/10 text-gray-900"
                    : "text-gray-700 hover:bg-gray-900/10 hover:text-gray-900"
              }`}
            >
              {link.label}
            </Link>
          ))}
          <Link
            href={account.href}
            className={`px-4 py-3 rounded-lg text-sm font-medium transition-colors ${
              pathname === account.href
                ? "bg-gray-900/10 text-gray-900"
                : "text-gray-700 hover:bg-gray-900/10 hover:text-gray-900"
            }`}
          >
            {account.label}
          </Link>
          <Link
            href="/contact?interest=management"
            className="mt-3 flex items-center justify-center bg-gray-900 text-white font-display font-semibold text-sm px-5 py-3 rounded-full"
          >
            See What Your Property Can Earn
          </Link>
        </div>
      </div>
    </header>
  );
}
